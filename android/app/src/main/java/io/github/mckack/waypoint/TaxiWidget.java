package io.github.mckack.waypoint;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Places you recently showed a taxi driver in the app (`taxi` from widgetSync, newest first). It shows as many rows as
 * fit the widget's height; tapping one opens DriverCard over the home screen, so the app doesn't have to start.
 */
public class TaxiWidget extends AppWidgetProvider {
    static final int MAX = 6;
    static final int[] ROW = { R.id.r0, R.id.r1, R.id.r2, R.id.r3, R.id.r4, R.id.r5 };
    static final int[] NAME = { R.id.n0, R.id.n1, R.id.n2, R.id.n3, R.id.n4, R.id.n5 };
    static final int[] ADDR = { R.id.a0, R.id.a1, R.id.a2, R.id.a3, R.id.a4, R.id.a5 };
    static final int[] DIV = { R.id.d0, R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5 };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); draw(c, m, ids); }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, new int[] { id }); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONArray list = WidgetData.get(c).optJSONArray("taxi");
        int n = list == null ? 0 : Math.min(MAX, list.length());
        for (int id : ids) {
            // Phones report the portrait height as the max height; about 46 dp a row after the 30 dp header
            Bundle o = m.getAppWidgetOptions(id);
            int h = Math.max(o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0), o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0));
            int fit = h <= 0 ? 2 : Math.max(1, Math.min(MAX, (h - 30) / 46));
            boolean head = h <= 0 || h >= 100;
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_taxi);
            v.setViewVisibility(R.id.head, head ? View.VISIBLE : View.GONE);
            if (!head) fit = 1;
            v.setViewVisibility(R.id.empty, n == 0 ? View.VISIBLE : View.GONE);
            for (int i = 0; i < MAX; i++) {
                JSONObject p = i < n && i < fit ? list.optJSONObject(i) : null;
                v.setViewVisibility(ROW[i], p == null ? View.GONE : View.VISIBLE);
                v.setViewVisibility(DIV[i], p == null || i == 0 ? View.GONE : View.VISIBLE);
                if (p == null) continue;
                String name = p.optString("name", ""), local = p.optString("local", ""), addr = p.optString("addrLocal", "");
                if (addr.isEmpty()) addr = p.optString("addr", "");
                String title = local.isEmpty() ? name : local;
                String sub = !local.isEmpty() && !name.isEmpty() && !name.equals(local) ? name + (addr.isEmpty() ? "" : " · " + addr) : addr;
                v.setTextViewText(NAME[i], title);
                v.setTextViewText(ADDR[i], sub);
                v.setViewVisibility(ADDR[i], sub.isEmpty() ? View.GONE : View.VISIBLE);
                Intent t = new Intent(c, DriverCard.class).putExtra("i", i).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                v.setOnClickPendingIntent(ROW[i], PendingIntent.getActivity(c, 7000 + id * 10 + i, t, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            }
            v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 7));
            m.updateAppWidget(id, v);
        }
    }
}
