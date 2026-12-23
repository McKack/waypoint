package io.github.mckack.waypoint;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.ComponentName;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * Destination and home time, with the weather where you're staying and at home. TextClock keeps ticking by itself; the widget
 * redraws when the trip changes and on the 15-minute tick (WidgetTick); weather is fetched when over 30 minutes old (MET Norway, the forecasts behind yr.no: free, no key,
 * CC BY 4.0; it asks apps to identify themselves in the User-Agent and not to fetch more often than the data changes).
 */
public class ClockWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); draw(c, m, ids); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, new int[] { id }); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = WidgetData.get(c);
        String dest = d.optString("dest", ""), destTz = d.optString("destTz", TimeZone.getDefault().getID());
        String home = d.optString("home", "Home"), homeTz = d.optString("homeTz", TimeZone.getDefault().getID());
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_clock);
            v.setTextViewText(R.id.city1, dest.isEmpty() ? c.getString(R.string.widget_open_app) : dest);
            v.setString(R.id.time1, "setTimeZone", destTz);
            v.setTextViewText(R.id.city2, home + " · " + shortDiff(homeTz, destTz));
            v.setString(R.id.time2, "setTimeZone", homeTz);
            // The condition in words only when there's room: about 4 cells or wider (destination), 5 or wider (home too)
            int wdp = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
            showWx(v, weather(c, d, "wx", "wLat", "wLng"), R.id.wxicon, R.id.wx, wdp >= 250);
            showWx(v, weather(c, d, "wxh", "hLat", "hLng"), R.id.wxicon2, R.id.wx2, wdp >= 330);
            v.setOnClickPendingIntent(R.id.root, openApp(c, 1));
            m.updateAppWidget(id, v);
        }
        fetchWeather(c, d, "wx", "wLat", "wLng");
        fetchWeather(c, d, "wxh", "hLat", "hLng");
    }

    static void showWx(RemoteViews v, JSONObject wx, int icon, int text, boolean word) {
        if (wx == null) { v.setViewVisibility(icon, View.GONE); v.setViewVisibility(text, View.GONE); return; }
        String code = wx.optString("sym", "");
        v.setImageViewResource(icon, wxIcon(code)); v.setViewVisibility(icon, View.VISIBLE);
        double t = wx.optDouble("t"); if (fahrenheit()) t = t * 9 / 5 + 32;
        v.setTextViewText(text, Math.round(t) + "°" + (word ? " " + wxWord(code) : ""));
        v.setViewVisibility(text, View.VISIBLE);
    }

    /** The last weather fetched for this spot (key wx = destination, wxh = home). Kept up to 12 hours if newer fetches fail, rather than going blank */
    static JSONObject weather(Context c, JSONObject d, String key, String la, String ln) {
        try {
            JSONObject w = new JSONObject(WidgetData.prefs(c).getString(key, "{}"));
            if (!w.has("t") || System.currentTimeMillis() - w.optLong("at") > 12 * 3600 * 1000L) return null;
            if (Math.abs(w.optDouble("lat") - d.optDouble(la, 999)) > 0.05 || Math.abs(w.optDouble("lng") - d.optDouble(ln, 999)) > 0.05) return null;
            return w;
        } catch (Exception e) { return null; }
    }

    private static final java.util.Set<String> fetching = java.util.Collections.synchronizedSet(new java.util.HashSet<>());
    private static final java.util.Map<String, Long> tried = new java.util.concurrent.ConcurrentHashMap<>();
    /** Current temperature and weather symbol from MET Norway when ours is over 30 minutes old (their forecasts update about
     *  that often); after a failure, tries again in 10 minutes. Redraws the clocks when it arrives */
    static void fetchWeather(Context c, JSONObject d, String key, String la, String ln) {
        if (!d.has(la) || !d.has(ln) || fetching.contains(key)) return;
        double lat = d.optDouble(la), lng = d.optDouble(ln);
        try {
            JSONObject w = new JSONObject(WidgetData.prefs(c).getString(key, "{}"));
            if (System.currentTimeMillis() - w.optLong("at") < 30 * 60 * 1000L && Math.abs(w.optDouble("lat") - lat) < 0.05 && Math.abs(w.optDouble("lng") - lng) < 0.05) return;
        } catch (Exception ignored) {}
        Long t0 = tried.get(key); if (t0 != null && System.currentTimeMillis() - t0 < 10 * 60 * 1000L) return;
        tried.put(key, System.currentTimeMillis());
        fetching.add(key);
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=" + lat + "&lon=" + lng).openConnection();
                h.setRequestProperty("User-Agent", "Waypoint-Android/1.0 github.com/McKack/waypoint");
                h.setConnectTimeout(10000); h.setReadTimeout(10000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream()))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                JSONObject now = new JSONObject(sb.toString()).getJSONObject("properties").getJSONArray("timeseries").getJSONObject(0).getJSONObject("data");
                JSONObject n1 = now.optJSONObject("next_1_hours"); if (n1 == null) n1 = now.optJSONObject("next_6_hours");
                String sym = n1 != null ? n1.getJSONObject("summary").optString("symbol_code", "") : "";
                JSONObject w = new JSONObject().put("t", now.getJSONObject("instant").getJSONObject("details").getDouble("air_temperature")).put("sym", sym)
                    .put("at", System.currentTimeMillis()).put("lat", lat).put("lng", lng);
                WidgetData.prefs(app).edit().putString(key, w.toString()).apply();
                AppWidgetManager m = AppWidgetManager.getInstance(app);
                int[] ids = m.getAppWidgetIds(new ComponentName(app, ClockWidget.class));
                fetching.remove(key);
                draw(app, m, ids);
            } catch (Exception ignored) { } finally { fetching.remove(key); }
        }).start();
    }

    static boolean fahrenheit() { String cc = Locale.getDefault().getCountry(); return cc.equals("US") || cc.equals("LR") || cc.equals("MM") || cc.equals("BS") || cc.equals("BZ") || cc.equals("KY") || cc.equals("PW"); }

    /** MET Norway symbol codes, e.g. partlycloudy_day, lightrainshowers_night, clearsky_polartwilight */
    static int wxIcon(String c) {
        if (c.contains("thunder")) return R.drawable.wx_storm;
        if (c.contains("snow") || c.contains("sleet")) return R.drawable.wx_snow;
        if (c.contains("rain")) return R.drawable.wx_rain;
        if (c.startsWith("fog")) return R.drawable.wx_fog;
        if (c.startsWith("clearsky")) return c.endsWith("_day") ? R.drawable.wx_clear : R.drawable.wx_night;
        return R.drawable.wx_cloud;
    }
    static String wxWord(String c) {
        if (c.contains("thunder")) return "Thunder"; if (c.contains("sleet")) return "Sleet"; if (c.contains("snow")) return "Snow";
        if (c.contains("showers")) return "Showers"; if (c.startsWith("heavyrain")) return "Heavy rain"; if (c.startsWith("lightrain")) return "Light rain"; if (c.contains("rain")) return "Rain";
        if (c.startsWith("fog")) return "Fog"; if (c.startsWith("cloudy")) return "Cloudy"; if (c.startsWith("partlycloudy")) return "Partly cloudy"; if (c.startsWith("fair")) return "Fair";
        if (c.startsWith("clearsky")) return "Clear"; return "";
    }

    /** "+8 h", "−2½ h" or "same time": home compared with the destination */
    static String shortDiff(String a, String b) {
        long now = System.currentTimeMillis();
        int mins = (TimeZone.getTimeZone(a).getOffset(now) - TimeZone.getTimeZone(b).getOffset(now)) / 60000;
        if (mins == 0) return "same time";
        int h = Math.abs(mins) / 60, r = Math.abs(mins) % 60;
        return (mins > 0 ? "+" : "−") + h + (r == 30 ? "½" : r != 0 ? ":" + String.format("%02d", r) : "") + " h";
    }

    static PendingIntent openApp(Context c, int req) { return openApp(c, req, null); }

    /** Opens the app; with a link like io.github.mckack.waypoint://open?id=… the app shows that entry (see nOnAppUrl in native.js) */
    static PendingIntent openApp(Context c, int req, String link) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // Without a link of its own it still says it came from a widget: then the app doesn't jump to where you are
        i.setAction(Intent.ACTION_VIEW).setData(android.net.Uri.parse(link != null ? link : "io.github.mckack.waypoint://open"));
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static String entryLink(String id) { return "io.github.mckack.waypoint://open?id=" + android.net.Uri.encode(id); }
}
