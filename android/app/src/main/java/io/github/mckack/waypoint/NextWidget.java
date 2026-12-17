package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The next plan, flight, check-in or check-out. The app sends the next few rows of the itinerary; the widget shows the
 * first one still ahead, and redraws itself every 30 minutes so "in 2 h" stays about right while the app is closed.
 */
public class NextWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); draw(c, m, ids); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = WidgetData.get(c);
        long now = System.currentTimeMillis();
        String tripTz = d.optString("destTz", TimeZone.getDefault().getID());
        JSONObject next = null;
        JSONArray list = d.optJSONArray("next");
        String today = ymd(now, tripTz);
        for (int i = 0; list != null && i < list.length(); i++) {
            JSONObject x = list.optJSONObject(i); if (x == null) continue;
            String day = x.optString("day", "");
            if (!day.isEmpty() ? day.compareTo(today) >= 0 : x.optLong("ms", 0) > now) { next = x; break; }
        }
        String what, when, link = null; int icon = R.drawable.w_event;
        long start = d.optLong("start", 0), end = d.optLong("end", 0);
        if (next != null) {
            what = next.optString("t", "");
            if (!next.optString("id", "").isEmpty()) link = ClockWidget.entryLink(next.optString("id"));
            String tz = next.optString("tz", tripTz), day = next.optString("day", "");
            if (!day.isEmpty()) when = dayWord(day, today, tz);
            else {
                long ms = next.optLong("ms", 0);
                String hm = fmt("HH:mm", ms, tz), dw = dayWord(ymd(ms, tz), ymd(now, tz), tz);
                when = (dw.equals("Today") ? "" : dw + ", ") + hm + " · " + until(ms - now);
            }
            String ic = next.optString("ic", "");
            icon = ic.equals("fl") ? R.drawable.w_flight : ic.equals("act") ? R.drawable.w_ticket : ic.equals("stay") ? R.drawable.w_stay : R.drawable.w_event;
        } else {
            what = list == null ? c.getString(R.string.widget_open_app) : c.getString(R.string.widget_nothing);
            when = start > now ? "Trip starts " + until(start - now) : end > 0 && end < now ? "Trip complete" : "Up next";
        }
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_next);
            v.setTextViewText(R.id.what, what);
            v.setTextViewText(R.id.when, when);
            v.setImageViewResource(R.id.icon, icon);
            v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 3, link));
            m.updateAppWidget(id, v);
        }
    }

    static String fmt(String p, long ms, String tz) {
        SimpleDateFormat f = new SimpleDateFormat(p, Locale.UK); f.setTimeZone(TimeZone.getTimeZone(tz)); return f.format(new Date(ms));
    }
    static String ymd(long ms, String tz) { return fmt("yyyy-MM-dd", ms, tz); }

    /** Today, Tomorrow, or "Wed 16 Dec" */
    static String dayWord(String day, String today, String tz) {
        if (day.equals(today)) return "Today";
        try {
            SimpleDateFormat p = new SimpleDateFormat("yyyy-MM-dd", Locale.UK); p.setTimeZone(TimeZone.getTimeZone("UTC"));
            long a = p.parse(day).getTime(), b = p.parse(today).getTime();
            if (a - b == 86400000L) return "Tomorrow";
            SimpleDateFormat o = new SimpleDateFormat("EEE d MMM", Locale.UK); o.setTimeZone(TimeZone.getTimeZone("UTC"));
            return o.format(new Date(a));
        } catch (Exception e) { return day; }
    }

    /** in 45 min, in 5 h, in 3 days */
    static String until(long ms) {
        long m = Math.max(0, ms / 60000);
        if (m < 1) return "now";
        if (m < 60) return "in " + m + " min";
        if (m < 48 * 60) return "in " + Math.round(m / 60.0) + " h";
        return "in " + Math.round(m / 1440.0) + " days";
    }
}
