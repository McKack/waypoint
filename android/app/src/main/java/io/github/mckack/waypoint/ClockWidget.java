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
 * Destination and home time, with the weather where you're staying. TextClock keeps ticking by itself; the widget
 * redraws when the trip changes and hourly for the weather (MET Norway, the forecasts behind yr.no: free, no key,
 * CC BY 4.0; it asks apps to identify themselves in the User-Agent and to fetch at most about hourly).
 */
public class ClockWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); }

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
            JSONObject wx = weather(c, d);
            if (wx != null) {
                String code = wx.optString("sym", "");
                // The condition in words only when there's room: about 4 cells or wider
                int wdp = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                v.setImageViewResource(R.id.wxicon, wxIcon(code)); v.setViewVisibility(R.id.wxicon, View.VISIBLE);
                double t = wx.optDouble("t"); if (fahrenheit()) t = t * 9 / 5 + 32;
                v.setTextViewText(R.id.wx, Math.round(t) + "°" + (wdp >= 250 ? " " + wxWord(code) : ""));
                v.setViewVisibility(R.id.wx, View.VISIBLE);
            }
            v.setOnClickPendingIntent(R.id.root, openApp(c, 1));
            m.updateAppWidget(id, v);
        }
        fetchWeather(c, d);
    }

    /** The last weather fetched for this spot, if it's under 3 hours old */
    static JSONObject weather(Context c, JSONObject d) {
        try {
            JSONObject w = new JSONObject(WidgetData.prefs(c).getString("wx", "{}"));
            if (!w.has("t") || System.currentTimeMillis() - w.optLong("at") > 3 * 3600 * 1000L) return null;
            if (Math.abs(w.optDouble("lat") - d.optDouble("wLat", 999)) > 0.05 || Math.abs(w.optDouble("lng") - d.optDouble("wLng", 999)) > 0.05) return null;
            return w;
        } catch (Exception e) { return null; }
    }

    private static volatile boolean fetching;
    /** Current temperature and weather symbol from MET Norway, at most every 50 minutes; redraws the clocks when it arrives */
    static void fetchWeather(Context c, JSONObject d) {
        if (!d.has("wLat") || !d.has("wLng") || fetching) return;
        double lat = d.optDouble("wLat"), lng = d.optDouble("wLng");
        try {
            JSONObject w = new JSONObject(WidgetData.prefs(c).getString("wx", "{}"));
            if (System.currentTimeMillis() - w.optLong("at") < 50 * 60 * 1000L && Math.abs(w.optDouble("lat") - lat) < 0.05 && Math.abs(w.optDouble("lng") - lng) < 0.05) return;
        } catch (Exception ignored) {}
        fetching = true;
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
                WidgetData.prefs(app).edit().putString("wx", w.toString()).apply();
                AppWidgetManager m = AppWidgetManager.getInstance(app);
                int[] ids = m.getAppWidgetIds(new ComponentName(app, ClockWidget.class));
                fetching = false;
                draw(app, m, ids);
            } catch (Exception ignored) { } finally { fetching = false; }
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
        if (link != null) i.setAction(Intent.ACTION_VIEW).setData(android.net.Uri.parse(link));
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static String entryLink(String id) { return "io.github.mckack.waypoint://open?id=" + android.net.Uri.encode(id); }
}
