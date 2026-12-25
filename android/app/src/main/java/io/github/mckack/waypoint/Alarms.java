package io.github.mckack.waypoint;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import java.io.File;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The trips' alarms (sent by the page, src/alarm.js): {id, hm 'HH:MM', date 'YYYY-MM-DD' or '' = every day, tz, label, trip, tone}.
 * Only the next ring is set with Android (setAlarmClock); after it rings, on boot, after an update and when the clock changes, the next
 * one is worked out again. Snoozes are kept apart with a fixed time. Sounds are WAV files in filesDir/alarm/<tone>.wav.
 */
final class Alarms {
    private Alarms() {}
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alarms", Context.MODE_PRIVATE); }
    static File dir(Context c) { File d = new File(c.getFilesDir(), "alarm"); if (!d.isDirectory()) d.mkdirs(); return d; }
    static File sound(Context c, String tone) { return new File(dir(c), tone.replaceAll("[^a-z0-9-]", "") + ".wav"); }

    static JSONArray list(Context c, String key) { try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (Exception e) { return new JSONArray(); } }

    /** The next time (ms) this alarm rings after `after`, or 0 */
    static long next(JSONObject a, long after) {
        try {
            if (a.has("at")) { long at = a.getLong("at"); return at > after ? at : 0; } // a snooze
            ZoneId z; try { z = ZoneId.of(a.optString("tz", "UTC")); } catch (Exception e) { z = ZoneId.systemDefault(); }
            LocalTime t = LocalTime.parse(a.getString("hm"));
            String date = a.optString("date", "");
            if (!date.isEmpty()) { long at = ZonedDateTime.of(LocalDate.parse(date), t, z).toInstant().toEpochMilli(); return at > after ? at : 0; }
            ZonedDateTime base = Instant.ofEpochMilli(after).atZone(z), n = ZonedDateTime.of(base.toLocalDate(), t, z);
            if (!n.toInstant().isAfter(base.toInstant())) n = ZonedDateTime.of(base.toLocalDate().plusDays(1), t, z);
            return n.toInstant().toEpochMilli();
        } catch (Exception e) { return 0; }
    }

    private static PendingIntent ringIntent(Context c) {
        return PendingIntent.getBroadcast(c, 81, new Intent(c, AlarmRing.class).setAction(AlarmRing.RING), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Sets the next ring with Android; returns its time or 0 */
    static long schedule(Context c) {
        long after = Math.max(System.currentTimeMillis(), prefs(c).getLong("last", 0) + 1000), best = 0; JSONObject due = null;
        JSONArray snz = list(c, "snooze"), keep = new JSONArray();
        for (int i = 0; i < snz.length(); i++) { JSONObject a = snz.optJSONObject(i); if (a != null && next(a, after) > 0) keep.put(a); }
        JSONArray all = list(c, "list");
        for (JSONArray l : new JSONArray[] { all, keep }) for (int i = 0; i < l.length(); i++) {
            JSONObject a = l.optJSONObject(i); long n = a == null ? 0 : next(a, after);
            if (n > 0 && (best == 0 || n < best)) { best = n; due = a; }
        }
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences.Editor e = prefs(c).edit().putString("snooze", keep.toString());
        if (due == null) { am.cancel(ringIntent(c)); e.remove("due").apply(); return 0; }
        try { due = new JSONObject(due.toString()).put("ring", best); } catch (Exception ignored) {}
        e.putString("due", due.toString()).apply();
        PendingIntent show = PendingIntent.getActivity(c, 82, new Intent(Intent.ACTION_VIEW, Uri.parse("io.github.mckack.waypoint://open?view=settings"), c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, ringIntent(c));
        else am.setAlarmClock(new AlarmManager.AlarmClockInfo(best, show), ringIntent(c));
        return best;
    }

    /** The alarm that is ringing now (taken off the schedule), or null */
    static JSONObject take(Context c) {
        try { JSONObject d = new JSONObject(prefs(c).getString("due", "")); prefs(c).edit().putLong("last", d.optLong("ring")).remove("due").apply(); return d; }
        catch (Exception e) { return null; }
    }

    static void snooze(Context c, JSONObject a, long ms) {
        try {
            JSONArray s = list(c, "snooze"); JSONObject o = new JSONObject(a.toString()); o.remove("ring"); o.put("at", System.currentTimeMillis() + ms); s.put(o);
            prefs(c).edit().putString("snooze", s.toString()).apply();
        } catch (Exception ignored) {}
        schedule(c);
    }
}
