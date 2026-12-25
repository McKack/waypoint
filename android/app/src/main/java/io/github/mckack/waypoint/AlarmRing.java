package io.github.mckack.waypoint;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** An alarm's time has come (from setAlarmClock): start the ringing and set the next one. Boot, updates and clock changes: set the next one again. */
public class AlarmRing extends BroadcastReceiver {
    static final String RING = "io.github.mckack.waypoint.RING";

    @Override
    public void onReceive(Context c, Intent i) {
        if (RING.equals(i.getAction())) {
            JSONObject a = Alarms.take(c);
            if (a != null) AlarmService.start(c, a);
        }
        Alarms.schedule(c);
    }
}
