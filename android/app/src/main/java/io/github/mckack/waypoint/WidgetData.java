package io.github.mckack.waypoint;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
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
        TaxiWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, TaxiWidget.class)));
        arm(c);
    }

    static final Class<?>[] ALL = { ClockWidget.class, RateWidget.class, NextWidget.class, MapWidget.class, StayWidget.class, PhraseWidget.class, TaxiWidget.class };

    /** The 15-minute refresh tick (WidgetTick) while any widget is on the home screen; set once, until a reboot or no widgets */
    static void arm(Context c) {
        Context app = c.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        boolean any = false;
        for (Class<?> k : ALL) if (m.getAppWidgetIds(new ComponentName(app, k)).length > 0) { any = true; break; }
        Intent i = new Intent(app, WidgetTick.class);
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        PendingIntent old = PendingIntent.getBroadcast(app, 0, i, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (!any) { if (old != null) { am.cancel(old); old.cancel(); } return; }
        if (old != null) return;
        PendingIntent pi = PendingIntent.getBroadcast(app, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.setInexactRepeating(AlarmManager.RTC, System.currentTimeMillis() + AlarmManager.INTERVAL_FIFTEEN_MINUTES, AlarmManager.INTERVAL_FIFTEEN_MINUTES, pi);
    }
}
