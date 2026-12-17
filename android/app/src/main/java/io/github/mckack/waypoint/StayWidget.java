package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Where you sleep tonight (or the next stay): its name and local-script address. A tap opens the driver card in the app. */
public class StayWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); draw(c, m, ids); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = WidgetData.get(c), s = d.optJSONObject("stayCard");
        long now = System.currentTimeMillis();
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_stay);
            if (s == null || s.optLong("o", 0) < now) {
                v.setTextViewText(R.id.when, "Stay");
                v.setTextViewText(R.id.name, d.has("next") ? c.getString(R.string.widget_no_stay) : c.getString(R.string.widget_open_app));
                v.setViewVisibility(R.id.addr, View.GONE);
                v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 5));
            } else {
                String tz = s.optString("tz", d.optString("destTz", "UTC"));
                long in = s.optLong("i", 0), out = s.optLong("o", 0);
                String today = NextWidget.ymd(now, tz);
                String when = in > now
                    ? "Next stay · " + NextWidget.dayWord(NextWidget.ymd(in, tz), today, tz) + " " + NextWidget.fmt("HH:mm", in, tz)
                    : "Tonight · out " + NextWidget.dayWord(NextWidget.ymd(out, tz), today, tz) + " " + NextWidget.fmt("HH:mm", out, tz);
                String local = s.optString("local", ""), name = s.optString("name", ""), addr = s.optString("addr", "");
                v.setTextViewText(R.id.when, when);
                v.setTextViewText(R.id.name, local.isEmpty() ? name : local + "  " + name);
                v.setTextViewText(R.id.addr, addr);
                v.setViewVisibility(R.id.addr, addr.isEmpty() ? View.GONE : View.VISIBLE);
                v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 5, "io.github.mckack.waypoint://open?driver=" + android.net.Uri.encode(s.optString("id"))));
            }
            m.updateAppWidget(id, v);
        }
    }
}
