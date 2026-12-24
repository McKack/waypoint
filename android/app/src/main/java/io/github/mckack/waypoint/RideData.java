package io.github.mckack.waypoint;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** The taxi you've ordered, as far as its app's notifications tell: kept on the phone for two hours, shown in the app and as a notification. */
final class RideData {
    private RideData() {}
    static final long KEEP = 2 * 3600_000L;
    static final int ID = 71;
    static final String CHANNEL = "taxi";

    static JSONObject get(Context c) {
        try {
            JSONObject o = new JSONObject(WidgetData.prefs(c).getString("ride", "{}"));
            if (System.currentTimeMillis() - o.optLong("at") < KEEP) return o;
        } catch (Exception ignored) {}
        return null;
    }

    static void clear(Context c) {
        WidgetData.prefs(c).edit().remove("ride").apply();
        try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(ID); } catch (Exception ignored) {}
    }

    /** A taxi app said something. Later messages rarely repeat the number, so what's known is kept until the ride is over. */
    static void heard(Context c, String pkg, String app, String text, long at) {
        if (text.trim().isEmpty() || System.currentTimeMillis() - at > KEEP) return;
        JSONObject old = get(c);
        boolean same = old != null && pkg.equals(old.optString("pkg"));
        if (same && at < old.optLong("at")) return;
        Map<String, String> f = RideText.read(text, true);
        // Over: forget the car. An app that wasn't the one with the ride (an advert, say) can't end it
        if (f.get("plate") == null && f.get("car") == null && RideText.over(text)) { if (same) clear(c); return; }
        if (old != null && !same && f.isEmpty()) return;
        try {
            boolean other = same && differs(old, f, "plate") || same && differs(old, f, "car");
            JSONObject o = same && !other ? new JSONObject(old.toString()) : new JSONObject();
            String was = o.optString("num");
            o.put("pkg", pkg); o.put("app", app); o.put("at", at); o.put("text", text.length() > 600 ? text.substring(0, 600) : text);
            // A reference alone never replaces the car's number
            for (Map.Entry<String, String> e : f.entrySet()) if (!(e.getKey().equals("num") && !was.isEmpty() && f.get("car") == null && (f.get("plate") == null || o.has("car")))) o.put(e.getKey(), e.getValue());
            if (!o.has("id")) o.put("id", at);
            WidgetData.prefs(c).edit().putString("ride", o.toString()).apply();
            String num = o.optString("num");
            if (!num.isEmpty() && !num.equals(was)) show(c, o);
        } catch (Exception ignored) {}
    }

    private static boolean differs(JSONObject o, Map<String, String> f, String k) { return f.get(k) != null && o.has(k) && !f.get(k).equals(o.optString(k)); }

    /** 520 → "go-ni-zero", with the readings of the digits the app sent for the trip's language ("" when it has none). */
    static String say(Context c, String num) {
        JSONArray d = WidgetData.get(c).optJSONArray("digits");
        if (d == null || d.length() != 10) return "";
        StringBuilder b = new StringBuilder();
        for (char ch : num.toCharArray()) {
            if (!Character.isLetterOrDigit(ch)) continue;
            if (b.length() > 0) b.append('-');
            b.append(ch >= '0' && ch <= '9' ? d.optString(ch - '0') : String.valueOf(ch));
        }
        return b.toString();
    }

    static boolean mayPost(Context c) {
        return Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static void show(Context c, JSONObject o) {
        if (!mayPost(c)) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Your taxi", NotificationManager.IMPORTANCE_DEFAULT));
        String num = o.optString("num"), say = say(c, num), plate = o.optString("plate");
        String body = say.isEmpty() ? plate : plate.isEmpty() ? "Say “" + say + "”" : "Say “" + say + "” · " + plate;
        Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("io.github.mckack.waypoint://open?taxi=1")).setClass(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification n = new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.w_taxi).setContentTitle("Taxi " + num).setContentText(body)
            .setContentIntent(PendingIntent.getActivity(c, 71, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .setAutoCancel(true).setTimeoutAfter(45 * 60_000L).build();
        nm.notify(ID, n);
    }
}
