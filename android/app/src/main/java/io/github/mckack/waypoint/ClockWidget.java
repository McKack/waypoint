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
 * redraws when the trip changes and hourly for the weather (Open-Meteo: free, no key, CC BY 4.0, fetched at most every 50 min).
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
                int code = wx.optInt("code", -1); boolean day = wx.optBoolean("day", true);
                // The condition in words only when there's room: about 4 cells or wider
                int wdp = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
                v.setImageViewResource(R.id.wxicon, wxIcon(code, day)); v.setViewVisibility(R.id.wxicon, View.VISIBLE);
                v.setTextViewText(R.id.wx, Math.round(wx.optDouble("t")) + "°" + (wdp >= 250 ? " " + wxWord(code) : ""));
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
    /** Current temperature and weather code from Open-Meteo, at most every 50 minutes; redraws the clocks when it arrives */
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
                String f = fahrenheit() ? "&temperature_unit=fahrenheit" : "";
                HttpURLConnection h = (HttpURLConnection) new URL("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lng + "&current=temperature_2m,weather_code,is_day" + f).openConnection();
                h.setConnectTimeout(10000); h.setReadTimeout(10000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream()))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                JSONObject cur = new JSONObject(sb.toString()).getJSONObject("current");
                JSONObject w = new JSONObject().put("t", cur.getDouble("temperature_2m")).put("code", cur.optInt("weather_code", -1)).put("day", cur.optInt("is_day", 1) == 1)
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

    /** WMO weather codes, as Open-Meteo gives them */
    static int wxIcon(int c, boolean day) {
        if (c <= 1) return day ? R.drawable.wx_clear : R.drawable.wx_night;
        if (c <= 3) return R.drawable.wx_cloud;
        if (c == 45 || c == 48) return R.drawable.wx_fog;
        if ((c >= 71 && c <= 77) || c == 85 || c == 86) return R.drawable.wx_snow;
        if (c >= 95) return R.drawable.wx_storm;
        return R.drawable.wx_rain;
    }
    static String wxWord(int c) {
        if (c == 0) return "Clear"; if (c <= 2) return "Partly cloudy"; if (c == 3) return "Cloudy";
        if (c == 45 || c == 48) return "Fog"; if (c >= 51 && c <= 57) return "Drizzle"; if (c >= 61 && c <= 67) return "Rain";
        if (c >= 71 && c <= 77) return "Snow"; if (c >= 80 && c <= 82) return "Showers"; if (c == 85 || c == 86) return "Snow showers";
        if (c >= 95) return "Storm"; return "";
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
