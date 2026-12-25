package io.github.mckack.waypoint;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import java.lang.ref.WeakReference;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import org.json.JSONObject;

/** A ringing alarm, over the lock screen: the time, its name and trip, Snooze and Stop. */
public class AlarmActivity extends Activity {
    private static WeakReference<AlarmActivity> open = new WeakReference<>(null);

    static void close() { AlarmActivity a = open.get(); if (a != null) a.finish(); }

    /** The alarm's time as the phone shows it now (the alarm itself is in the trip's time zone) */
    static String clock(JSONObject a) {
        long ring = a.optLong("ring", a.optLong("at", System.currentTimeMillis()));
        return DateTimeFormatter.ofPattern("HH:mm").format(Instant.ofEpochMilli(ring).atZone(ZoneId.systemDefault()));
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        setShowWhenLocked(true); setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.alarm_screen);
        open = new WeakReference<>(this);
        JSONObject a = AlarmService.ringing;
        if (a == null) { finish(); return; }
        ((TextView) findViewById(R.id.al_time)).setText(clock(a));
        ((TextView) findViewById(R.id.al_label)).setText(a.optString("label", "Alarm"));
        String trip = a.optString("trip", "");
        TextView t = findViewById(R.id.al_trip); t.setText(trip); t.setVisibility(trip.isEmpty() ? View.GONE : View.VISIBLE);
        ((TextView) findViewById(R.id.al_snooze)).setText("Snooze " + AlarmService.SNOOZE_MIN + " min");
        findViewById(R.id.al_snooze).setOnClickListener(v -> { startService(AlarmService.act(this, AlarmService.SNOOZE)); finish(); });
        findViewById(R.id.al_stop).setOnClickListener(v -> { startService(AlarmService.act(this, AlarmService.STOP)); finish(); });
    }

    @Override
    protected void onDestroy() { if (open.get() == this) open = new WeakReference<>(null); super.onDestroy(); }
}
