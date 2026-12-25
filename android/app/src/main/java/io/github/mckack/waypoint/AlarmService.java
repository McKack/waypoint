package io.github.mckack.waypoint;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import java.io.File;
import org.json.JSONObject;

/**
 * Plays a ringing alarm: the trip's synthesized sound on a loop through the alarm volume, starting soft and growing over half a minute,
 * with vibration, a notification (Stop, Snooze) and AlarmActivity over the lock screen. Stops by itself after 10 minutes.
 */
public class AlarmService extends Service {
    static final String CHANNEL = "alarm", STOP = "stop", SNOOZE = "snooze";
    static final int ID = 81, SNOOZE_MIN = 9;
    static JSONObject ringing; // read by AlarmActivity
    private MediaPlayer mp;
    private Vibrator vib;
    private float vol;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable ramp = new Runnable() { public void run() { if (mp == null) return; vol = Math.min(1f, vol + .03f); try { mp.setVolume(vol, vol); } catch (Exception ignored) {} if (vol < 1f) h.postDelayed(this, 1000); } };
    private final Runnable timeout = this::end;

    static void start(Context c, JSONObject a) {
        Intent i = new Intent(c, AlarmService.class).putExtra("a", a.toString());
        try { c.startForegroundService(i); } catch (Exception e) { try { c.startService(i); } catch (Exception ignored) {} }
    }
    static Intent act(Context c, String what) { return new Intent(c, AlarmService.class).setAction(what); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String what = i == null ? null : i.getAction();
        if (STOP.equals(what)) { end(); return START_NOT_STICKY; }
        if (SNOOZE.equals(what)) { if (ringing != null) Alarms.snooze(this, ringing, SNOOZE_MIN * 60000L); end(); return START_NOT_STICKY; }
        JSONObject a; try { a = new JSONObject(i.getStringExtra("a")); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        ringing = a;
        Notification n = note(a);
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(ID, n);
        play(a);
        // Without the lock screen permission the notification only peeks: try to open the alarm screen too
        try { startActivity(new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)); } catch (Exception ignored) {}
        h.removeCallbacks(timeout); h.postDelayed(timeout, 10 * 60000L);
        return START_NOT_STICKY;
    }

    private Notification note(JSONObject a) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Alarms", NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(null, null); ch.enableVibration(false); ch.setBypassDnd(true); ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
        int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent screen = PendingIntent.getActivity(this, 83, new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION), f);
        String trip = a.optString("trip", "");
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.w_bell)
            .setContentTitle(a.optString("label", "Alarm")).setContentText(AlarmActivity.clock(a) + (trip.isEmpty() ? "" : " · " + trip))
            .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true)
            .setFullScreenIntent(screen, true).setContentIntent(screen)
            .addAction(new Notification.Action.Builder(null, "Snooze " + SNOOZE_MIN + " min", PendingIntent.getService(this, 84, act(this, SNOOZE), f)).build())
            .addAction(new Notification.Action.Builder(null, "Stop", PendingIntent.getService(this, 85, act(this, STOP), f)).build())
            .build();
    }

    private void play(JSONObject a) {
        quiet();
        File f = Alarms.sound(this, a.optString("tone", ""));
        Uri u = f.isFile() ? Uri.fromFile(f) : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            mp.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            mp.setDataSource(this, u); mp.setLooping(true); mp.prepare();
            vol = .12f; mp.setVolume(vol, vol); mp.start(); h.postDelayed(ramp, 1000);
        } catch (Exception e) { quiet(); }
        vib = getSystemService(Vibrator.class);
        if (vib != null && vib.hasVibrator()) vib.vibrate(VibrationEffect.createWaveform(new long[] { 0, 600, 900 }, 0),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
    }

    private void quiet() {
        h.removeCallbacks(ramp);
        if (mp != null) { try { mp.stop(); } catch (Exception ignored) {} mp.release(); mp = null; }
        if (vib != null) { vib.cancel(); vib = null; }
    }

    private void end() {
        quiet(); h.removeCallbacks(timeout); ringing = null;
        AlarmActivity.close();
        stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
    }

    @Override public void onDestroy() { quiet(); super.onDestroy(); }
}
