package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Bundle;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * A small map around what's next (and where you're staying), drawn from OpenStreetMap's standard tiles.
 * Tiles are cached for a week and the picture is only redrawn when the pins or the widget size change,
 * as OpenStreetMap's tile policy asks; the attribution sits in the corner. Tapping opens the entry in the app.
 */
public class MapWidget extends AppWidgetProvider {
    private static final String UA = "Waypoint-Android/1.0 (+https://github.com/McKack/waypoint)";
    private static final long WEEK = 7L * 24 * 3600 * 1000;

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); drawAsync(c, m, ids, goAsync()); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { drawAsync(c, m, new int[] { id }, goAsync()); }

    static void draw(Context c, AppWidgetManager m, int[] ids) { drawAsync(c, m, ids, null); }

    static void drawAsync(Context c, AppWidgetManager m, int[] ids, PendingResult pr) {
        if (ids == null || ids.length == 0) { if (pr != null) pr.finish(); return; }
        new Thread(() -> {
            try { for (int id : ids) drawOne(c, m, id); }
            catch (Exception ignored) {}
            finally { if (pr != null) pr.finish(); }
        }).start();
    }

    static final class Pin { String id, kind, t; double lat, lng; long ms; String day; boolean stay; }

    static void drawOne(Context c, AppWidgetManager m, int id) throws Exception {
        JSONObject d = WidgetData.get(c);
        long now = System.currentTimeMillis();
        String tz = d.optString("destTz", java.util.TimeZone.getDefault().getID());
        String today = NextWidget.ymd(now, tz);
        List<Pin> pins = new ArrayList<>();
        JSONArray arr = d.optJSONArray("pins");
        for (int i = 0; arr != null && i < arr.length(); i++) {
            Pin p = pin(arr.optJSONObject(i)); if (p == null) continue;
            if (p.day.isEmpty() ? p.ms > 0 && p.ms <= now : p.day.compareTo(today) < 0) continue; // already past
            pins.add(p);
        }
        Pin stay = pin(d.optJSONObject("stay"));
        if (stay != null) { stay.stay = true; stay.kind = "stay"; }
        Pin focus = !pins.isEmpty() ? pins.get(0) : stay;

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_map);
        if (focus == null) {
            v.setTextViewText(R.id.label, c.getString(R.string.widget_map_empty));
            v.setImageViewBitmap(R.id.map, null);
            v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 4, "io.github.mckack.waypoint://open?view=map"));
            m.updateAppWidget(id, v); return;
        }
        // What's shown: the focus, up to two more nearby, and the stay if it's close enough to fit
        List<Pin> show = new ArrayList<>(); show.add(focus);
        for (Pin p : pins) if (p != focus && show.size() < 3 && km(p, focus) < 4) show.add(p);
        if (stay != null && focus != stay && km(stay, focus) < 4) show.add(stay);

        // Size of the widget in dp (portrait: min width × max height), drawn at up to 2× for sharp tiles
        Bundle o = m.getAppWidgetOptions(id);
        float dens = c.getResources().getDisplayMetrics().density, sc = Math.min(2f, Math.max(1f, Math.round(dens) >= 2 ? 2f : 1f));
        int wdp = Math.max(110, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)), hdp = Math.max(40, o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 160));
        int w = Math.min(900, Math.round(wdp * sc)), h = Math.min(700, Math.round(hdp * sc));

        // Zoom: fit what's shown with some margin, between street (17) and city (12) level
        int zl = 16;
        for (; zl > 12; zl--) {
            double[] a = box(show, zl + (sc >= 2 ? 1 : 0));
            if (a[2] - a[0] < w * 0.7 && a[3] - a[1] < h * 0.6) break;
        }
        int z = zl + (sc >= 2 ? 1 : 0); // tile zoom: at 2× one level deeper, each 256-px tile covers 128 dp
        double[] b = box(show, z);
        double cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2 + h * 0.08; // a little room for the label at the bottom

        String key = z + "|" + w + "x" + h + "|" + Math.round(cx) + "," + Math.round(cy) + "|" + ids(show) + "|" + (c.getResources().getConfiguration().uiMode & 0x30);
        File out = new File(c.getFilesDir(), "map_" + id + ".png");
        Bitmap bmp = null;
        if (key.equals(WidgetData.prefs(c).getString("mapkey_" + id, "")) && out.exists()) bmp = BitmapFactory.decodeFile(out.getPath());
        if (bmp == null) {
            bmp = render(c, show, focus, z, cx, cy, w, h, sc);
            try (FileOutputStream f = new FileOutputStream(out)) { bmp.compress(Bitmap.CompressFormat.PNG, 100, f); }
            WidgetData.prefs(c).edit().putString("mapkey_" + id, key).apply();
        }
        v.setImageViewBitmap(R.id.map, bmp);
        String when;
        if (focus.stay) when = "Your stay";
        else if (!focus.day.isEmpty()) when = NextWidget.dayWord(focus.day, today, tz);
        else {
            String dw = NextWidget.dayWord(NextWidget.ymd(focus.ms, tz), today, tz);
            when = (dw.equals("Today") ? "" : dw + ", ") + NextWidget.fmt("HH:mm", focus.ms, tz);
        }
        v.setTextViewText(R.id.label, when + " · " + focus.t);
        v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 4, ClockWidget.entryLink(focus.id)));
        m.updateAppWidget(id, v);
    }

    static Pin pin(JSONObject j) {
        if (j == null || !j.has("lat") || !j.has("lng")) return null;
        Pin p = new Pin();
        p.id = j.optString("id", ""); p.kind = j.optString("kind", "plan"); p.t = j.optString("t", "");
        p.lat = j.optDouble("lat"); p.lng = j.optDouble("lng"); p.ms = j.optLong("ms", 0); p.day = j.optString("day", "");
        return Double.isNaN(p.lat) || Double.isNaN(p.lng) ? null : p;
    }

    static String ids(List<Pin> ps) { StringBuilder s = new StringBuilder(); for (Pin p : ps) s.append(p.id).append(','); return s.toString(); }

    static double km(Pin a, Pin b) {
        double r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
        return Math.sqrt(x * x + y * y) * 6371;
    }

    /** Web Mercator pixel position at zoom z (256-px tiles) */
    static double px(double lng, int z) { return (lng + 180) / 360 * 256 * (1 << z); }
    static double py(double lat, int z) { double s = Math.sin(Math.toRadians(lat)); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * (1 << z); }

    /** [minX, minY, maxX, maxY] of the pins in pixels at zoom z */
    static double[] box(List<Pin> ps, int z) {
        double[] a = { Double.MAX_VALUE, Double.MAX_VALUE, -Double.MAX_VALUE, -Double.MAX_VALUE };
        for (Pin p : ps) { double x = px(p.lng, z), y = py(p.lat, z); a[0] = Math.min(a[0], x); a[1] = Math.min(a[1], y); a[2] = Math.max(a[2], x); a[3] = Math.max(a[3], y); }
        return a;
    }

    static Bitmap render(Context c, List<Pin> show, Pin focus, int z, double cx, double cy, int w, int h, float sc) {
        Bitmap map = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(map);
        g.drawColor(Color.rgb(242, 239, 233));
        double left = cx - w / 2.0, top = cy - h / 2.0;
        int n = 1 << z;
        for (int ty = (int) Math.floor(top / 256); ty <= (int) Math.floor((top + h) / 256); ty++) {
            if (ty < 0 || ty >= n) continue;
            for (int tx = (int) Math.floor(left / 256); tx <= (int) Math.floor((left + w) / 256); tx++) {
                Bitmap t = tile(c, z, ((tx % n) + n) % n, ty);
                if (t != null) g.drawBitmap(t, (float) (tx * 256 - left), (float) (ty * 256 - top), null);
            }
        }
        // Night mode: dim the map a little so it doesn't glare
        if ((c.getResources().getConfiguration().uiMode & 0x30) == 0x20) g.drawColor(Color.argb(70, 0, 0, 0));
        // Pins: the app's own pin images (the focus one larger), stay first so the others sit on top
        for (int pass = 0; pass < 2; pass++)
            for (Pin p : show) {
                if ((pass == 0) != p.stay) continue;
                boolean f = p == focus;
                Bitmap ic = asset(c, "public/icons/pins/" + p.kind + (f ? "-sel" : "") + ".png");
                float s = (f ? 34 : 28) * sc, x = (float) (px(p.lng, z) - left), y = (float) (py(p.lat, z) - top);
                if (ic != null) g.drawBitmap(ic, null, new RectF(x - s / 2, y - s / 2, x + s / 2, y + s / 2), new Paint(Paint.FILTER_BITMAP_FLAG));
            }
        // Attribution, as OpenStreetMap requires
        Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG); tp.setTextSize(9 * sc); tp.setColor(Color.argb(200, 60, 60, 60));
        String at = "© OpenStreetMap";
        float tw = tp.measureText(at), pad = 3 * sc;
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG); bg.setColor(Color.argb(170, 255, 255, 255));
        g.drawRoundRect(new RectF(w - tw - pad * 3 - 8 * sc, 6 * sc, w - 8 * sc, 6 * sc + tp.getTextSize() + pad * 2), 6 * sc, 6 * sc, bg);
        g.drawText(at, w - tw - pad * 1.5f - 8 * sc, 6 * sc + pad + tp.getTextSize() * 0.85f, tp);
        // Round the corners like the other widgets
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Paint rp = new Paint(Paint.ANTI_ALIAS_FLAG); rp.setShader(new BitmapShader(map, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        new Canvas(out).drawRoundRect(new RectF(0, 0, w, h), 24 * sc, 24 * sc, rp);
        return out;
    }

    static Bitmap asset(Context c, String path) {
        try (InputStream in = c.getAssets().open(path)) { return BitmapFactory.decodeStream(in); } catch (Exception e) { return null; }
    }

    /** One OpenStreetMap tile, from the week-long cache or the tile server */
    static Bitmap tile(Context c, int z, int x, int y) {
        File dir = new File(c.getCacheDir(), "tiles"); dir.mkdirs();
        File f = new File(dir, z + "_" + x + "_" + y + ".png");
        if (f.exists() && System.currentTimeMillis() - f.lastModified() < WEEK) { Bitmap b = BitmapFactory.decodeFile(f.getPath()); if (b != null) return b; }
        try {
            HttpURLConnection h = (HttpURLConnection) new URL("https://tile.openstreetmap.org/" + z + "/" + x + "/" + y + ".png").openConnection();
            h.setRequestProperty("User-Agent", UA); h.setConnectTimeout(8000); h.setReadTimeout(8000);
            if (h.getResponseCode() != 200) return f.exists() ? BitmapFactory.decodeFile(f.getPath()) : null;
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) { byte[] b = new byte[8192]; int r; while ((r = in.read(b)) > 0) bo.write(b, 0, r); }
            byte[] buf = bo.toByteArray();
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(buf); }
            return BitmapFactory.decodeByteArray(buf, 0, buf.length);
        } catch (Exception e) { return f.exists() ? BitmapFactory.decodeFile(f.getPath()) : null; }
    }
}
