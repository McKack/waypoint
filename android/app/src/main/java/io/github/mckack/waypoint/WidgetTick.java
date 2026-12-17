package io.github.mckack.waypoint;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Keeps the widgets fresh while the app is closed: an inexact alarm about every 15 minutes (not a wake-up alarm, so it
 * waits while the phone sleeps), plus time zone, clock and language changes. Each tick redraws every widget from the
 * last data and lets them fetch what has gone stale (weather, exchange rate); a failed fetch keeps the last good value.
 */
public class WidgetTick extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        WidgetData.updateAll(c);
        RateWidget.refresh(c);
    }
}
