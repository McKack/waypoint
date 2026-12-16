package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONObject;

/** Shared state for the widgets: the JSON the app last sent, plus a rate the widget fetched itself. */
final class WidgetData {
    private static final String PREFS = "waypoint_widgets";
    private WidgetData() {}

    static void save(Context c, String json) {
        prefs(c).edit().putString("data", json).apply();
    }

    static JSONObject get(Context c) {
        try { return new JSONObject(prefs(c).getString("data", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void put(Context c, String key, Object value) {
        try { JSONObject o = get(c); o.put(key, value); save(c, o.toString()); } catch (Exception ignored) {}
    }

    static long fetchedAt(Context c) { return prefs(c).getLong("fetched", 0); }
    static void setFetchedAt(Context c, long t) { prefs(c).edit().putLong("fetched", t).apply(); }

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        ClockWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, ClockWidget.class)));
        RateWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, RateWidget.class)));
        NextWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, NextWidget.class)));
        MapWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, MapWidget.class)));
        StayWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, StayWidget.class)));
        PhraseWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, PhraseWidget.class)));
    }
}
