package io.github.mckack.waypoint;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tells the web app what this build has: mapsKey = a Google Maps SDK key was built in (WP_MAPS_KEY).
 * resolve: follows a shared Google Maps short link (maps.app.goo.gl, goo.gl/maps) to the full address, which the web
 * view can't do (no CORS), and if that has no coordinates, reads them from the page (its preview image's map centre).
 */
@CapacitorPlugin(name = "AppInfo")
public class AppInfo extends Plugin {
    @PluginMethod
    public void info(PluginCall call) {
        JSObject o = new JSObject();
        String key = "";
        try {
            ApplicationInfo ai = getContext().getPackageManager().getApplicationInfo(getContext().getPackageName(), PackageManager.GET_META_DATA);
            if (ai.metaData != null) key = ai.metaData.getString("com.google.android.geo.API_KEY", "");
        } catch (Exception ignored) {}
        o.put("mapsKey", key != null && key.length() > 10);
        o.put("loc", getContext().checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || getContext().checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED);
        call.resolve(o);
    }

    /**
     * ocr: reads the text in a picture on the phone (ML Kit through Google Play services: free, offline once its
     * model is downloaded). data = base64 JPEG/PNG, ja = use the Japanese model (it reads Latin text too).
     */
    @PluginMethod
    public void ocr(PluginCall call) {
        String data = call.getString("data", "");
        boolean ja = Boolean.TRUE.equals(call.getBoolean("ja", false));
        Bitmap bmp;
        try {
            byte[] b = Base64.decode(data.replaceFirst("^data:[^,]*,", ""), Base64.DEFAULT);
            bmp = BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) { bmp = null; }
        if (bmp == null) { call.reject("Not a picture"); return; }
        TextRecognizer r = TextRecognition.getClient(ja ? new JapaneseTextRecognizerOptions.Builder().build() : TextRecognizerOptions.DEFAULT_OPTIONS);
        r.process(InputImage.fromBitmap(bmp, 0))
            .addOnSuccessListener(t -> { JSObject o = new JSObject(); o.put("text", t.getText()); call.resolve(o); r.close(); })
            .addOnFailureListener(e -> { call.reject(e.getMessage() != null ? e.getMessage() : "Text reader not ready"); r.close(); });
    }

    /**
     * savePhoto: puts a photo in the phone's gallery, in Pictures/Waypoko. data = base64, name = file name, type = its MIME type.
     * Needs no permission from Android 10; older phones get {old: true} and the app opens the share sheet instead.
     */
    @PluginMethod
    public void savePhoto(PluginCall call) {
        if (android.os.Build.VERSION.SDK_INT < 29) { JSObject o = new JSObject(); o.put("old", true); call.resolve(o); return; }
        new Thread(() -> {
            android.content.ContentResolver cr = getContext().getContentResolver();
            android.net.Uri u = null;
            try {
                byte[] b = Base64.decode(call.getString("data", "").replaceFirst("^data:[^,]*,", ""), Base64.DEFAULT);
                if (b.length == 0) throw new java.io.IOException("empty");
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, call.getString("name", "Photo.jpg"));
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, call.getString("type", "image/jpeg"));
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/Waypoko");
                v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
                u = cr.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new java.io.IOException("no place to save");
                try (java.io.OutputStream out = cr.openOutputStream(u)) { out.write(b); }
                v.clear(); v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0); cr.update(u, v, null, null);
                call.resolve(new JSObject());
            } catch (Exception e) {
                if (u != null) try { cr.delete(u, null, null); } catch (Exception ignored) {}
                call.reject("Couldn't save the photo");
            }
        }).start();
    }

    static final String[] LOOKS = { "navy", "midnight", "sunset", "forest", "white", "purple" };

    /** icon: which app icon look is on (the enabled launcher alias). */
    @PluginMethod
    public void icon(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        String on = "navy";
        for (String k : LOOKS) {
            int st = pm.getComponentEnabledSetting(alias(k));
            boolean enabled = st == PackageManager.COMPONENT_ENABLED_STATE_ENABLED || (st == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && k.equals("navy"));
            if (enabled) { on = k; break; }
        }
        JSObject o = new JSObject(); o.put("name", on); call.resolve(o);
    }

    /** setIcon: switches the launcher icon. The launcher may take a moment, and moves or removes a pinned shortcut. */
    @PluginMethod
    public void setIcon(PluginCall call) {
        String want = call.getString("name", "navy");
        boolean known = false; for (String k : LOOKS) if (k.equals(want)) known = true;
        if (!known) { call.reject("Unknown icon"); return; }
        PackageManager pm = getContext().getPackageManager();
        // enable the new one first, so the app never has no launcher entry
        pm.setComponentEnabledSetting(alias(want), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        for (String k : LOOKS) if (!k.equals(want))
            pm.setComponentEnabledSetting(alias(k), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        call.resolve();
    }

    private android.content.ComponentName alias(String k) {
        return new android.content.ComponentName(getContext().getPackageName(), "io.github.mckack.waypoint.Icon" + Character.toUpperCase(k.charAt(0)) + k.substring(1));
    }

    @PluginMethod
    public void resolve(PluginCall call) {
        String start = call.getString("url", "");
        if (!start.matches("^https://(maps\\.app\\.goo\\.gl|goo\\.gl/maps|maps\\.google\\.[a-z.]+|(www\\.)?google\\.[a-z.]+/maps)/.*")) { call.reject("Not a Google Maps link"); return; }
        new Thread(() -> {
            try {
                String url = start; HttpURLConnection h = null;
                for (int hop = 0; hop < 6; hop++) {
                    h = (HttpURLConnection) new URL(url).openConnection();
                    h.setInstanceFollowRedirects(false); h.setConnectTimeout(10000); h.setReadTimeout(10000);
                    h.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36");
                    int code = h.getResponseCode();
                    if (code >= 300 && code < 400 && h.getHeaderField("Location") != null) { url = new URL(new URL(url), h.getHeaderField("Location")).toString(); h.disconnect(); continue; }
                    break;
                }
                // In Europe Google first asks for cookie consent; the place's own address is in its "continue" parameter
                boolean swapped = false;
                if (url.contains("consent.google.")) { String c = android.net.Uri.parse(url).getQueryParameter("continue"); if (c != null) { url = c; swapped = true; } }
                JSObject o = new JSObject(); o.put("url", url);
                if (!url.matches(".*(@-?\\d+\\.\\d+,-?\\d+\\.\\d+|!3d-?\\d+\\.\\d+!4d|[?&](q|ll|query)=-?\\d+\\.\\d+,).*") && h != null && !swapped && h.getResponseCode() == 200) {
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), "UTF-8"))) { String l; while ((l = r.readLine()) != null && sb.length() < 600000) sb.append(l).append('\n'); }
                    String page = sb.toString();
                    Matcher m = Pattern.compile("center=(-?\\d+\\.\\d+)(?:%2C|,)(-?\\d+\\.\\d+)").matcher(page);
                    if (m.find()) { o.put("lat", Double.parseDouble(m.group(1))); o.put("lng", Double.parseDouble(m.group(2))); }
                    Matcher t = Pattern.compile("<meta (?:content=\"([^\"]*)\" (?:property|itemprop)=\"(?:og:title|name)\"|(?:property|itemprop)=\"(?:og:title|name)\" content=\"([^\"]*)\")").matcher(page);
                    if (t.find()) o.put("title", android.text.Html.fromHtml(t.group(1) != null ? t.group(1) : t.group(2), 0).toString());
                }
                if (h != null) h.disconnect();
                call.resolve(o);
            } catch (Exception e) { call.reject("Couldn't open the link"); }
        }).start();
    }

    // Smoothness test: frame times of the app's window while it's on. {on: true} starts, {on: false} stops and returns
    // {n, late, p50, p95, max, gpu95 (ms), hz}. late = over the frame's own deadline (Android 12+), else over one screen refresh.
    private android.view.Window.OnFrameMetricsAvailableListener frameL;
    private android.os.HandlerThread frameT;
    private final java.util.ArrayList<long[]> frameTimes = new java.util.ArrayList<>();

    @PluginMethod
    public void frames(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            android.view.Window w = getActivity().getWindow();
            if (frameL != null) { try { w.removeOnFrameMetricsAvailableListener(frameL); } catch (Exception ignored) {} frameL = null; frameT.quitSafely(); }
            float hz = w.getDecorView().getDisplay() != null ? w.getDecorView().getDisplay().getRefreshRate() : 60f;
            if (on) {
                synchronized (frameTimes) { frameTimes.clear(); }
                boolean s = android.os.Build.VERSION.SDK_INT >= 31;
                long refresh = (long) (1e9 / hz);
                frameT = new android.os.HandlerThread("frames"); frameT.start();
                frameL = (win, m, dropped) -> {
                    long t = m.getMetric(android.view.FrameMetrics.TOTAL_DURATION);
                    long limit = s ? m.getMetric(android.view.FrameMetrics.DEADLINE) : refresh, gpu = s ? m.getMetric(android.view.FrameMetrics.GPU_DURATION) : 0;
                    synchronized (frameTimes) { if (frameTimes.size() < 6000) frameTimes.add(new long[] { t, limit > 0 ? limit : refresh, gpu }); }
                };
                w.addOnFrameMetricsAvailableListener(frameL, new android.os.Handler(frameT.getLooper()));
                call.resolve(); return;
            }
            JSObject o = new JSObject();
            synchronized (frameTimes) {
                int n = frameTimes.size(), late = 0; long[] t = new long[n], g = new long[n];
                for (int i = 0; i < n; i++) { long[] f = frameTimes.get(i); t[i] = f[0]; g[i] = f[2]; if (f[0] > f[1]) late++; }
                java.util.Arrays.sort(t); java.util.Arrays.sort(g);
                o.put("n", n); o.put("late", late); o.put("hz", Math.round(hz));
                if (n > 0) { o.put("p50", ms(t[n / 2])); o.put("p95", ms(t[n * 95 / 100])); o.put("max", ms(t[n - 1])); o.put("gpu95", ms(g[n * 95 / 100])); }
            }
            call.resolve(o);
        });
    }

    private static double ms(long ns) { return Math.round(ns / 1e5) / 10.0; }
}
