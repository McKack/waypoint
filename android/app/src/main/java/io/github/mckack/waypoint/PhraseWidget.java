package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** A Japanese phrase from the phrasebook, a new one each day. The play button opens the app and says it. */
public class PhraseWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c); draw(c, m, ids); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONArray list = WidgetData.get(c).optJSONArray("phrases");
        Calendar k = Calendar.getInstance();
        int day = k.get(Calendar.YEAR) * 400 + k.get(Calendar.DAY_OF_YEAR);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_phrase);
            if (list == null || list.length() == 0) {
                v.setTextViewText(R.id.jp, "今日の一言");
                v.setTextViewText(R.id.sub, list == null ? c.getString(R.string.widget_open_app) : c.getString(R.string.widget_no_phrases));
                v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 6));
            } else {
                // a step that shares no factor with most list lengths, so neighbouring days aren't neighbouring phrases
                JSONObject p = list.optJSONObject((int) (((long) day * 37) % list.length()));
                v.setTextViewText(R.id.jp, p.optString("jp"));
                v.setTextViewText(R.id.sub, p.optString("ro") + " · " + p.optString("m"));
                String link = "io.github.mckack.waypoint://open?say=" + p.optInt("i");
                v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 6, link));
                v.setOnClickPendingIntent(R.id.play, ClockWidget.openApp(c, 6, link));
            }
            m.updateAppWidget(id, v);
        }
    }
}
