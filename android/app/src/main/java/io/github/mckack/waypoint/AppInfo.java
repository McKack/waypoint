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
}
