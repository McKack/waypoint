package io.github.mckack.waypoint;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import java.util.TimeZone;
import org.json.JSONObject;

/** Destination and home time. TextClock keeps ticking by itself; the widget only redraws when the trip changes. */
public class ClockWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); }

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
            v.setOnClickPendingIntent(R.id.root, openApp(c, 1));
            m.updateAppWidget(id, v);
        }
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
