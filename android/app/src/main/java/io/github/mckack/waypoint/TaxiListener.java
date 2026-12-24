package io.github.mckack.waypoint;

import android.app.Notification;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.RemoteViews;
import android.widget.TextView;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Reads the notifications of taxi apps (only the ones in APPS; everything else is dropped at once, unread and unstored) to find
 * the car's number. Runs only after you turn on notification access for Waypoko in Android's settings. Nothing leaves the phone.
 */
public class TaxiListener extends NotificationListenerService {
    static final Map<String, String> APPS = new HashMap<>();
    static {
        APPS.put("com.dena.automotive.taxibell", "GO");
        APPS.put("jp.sride.userapp", "S.RIDE");
        APPS.put("com.didiglobal.passenger", "DiDi");
        APPS.put("app.newmo.passenger", "newmo");
        APPS.put("com.ubercab", "Uber");
        APPS.put("com.kakao.taxi", "Kakao T");
        APPS.put("com.kakaomobility.kride", "k.ride");
        APPS.put("com.grabtaxi.passenger", "Grab");
        APPS.put("com.gojek.app", "Gojek");
        APPS.put("ee.mtakso.client", "Bolt");
        APPS.put("taxi.android.client", "FREENOW");
        APPS.put("me.lyft.android", "Lyft");
    }

    @Override
    public void onListenerConnected() {
        // A taxi ordered before access was given
        try { StatusBarNotification[] l = getActiveNotifications(); if (l != null) for (StatusBarNotification n : l) onNotificationPosted(n); } catch (Exception ignored) {}
    }

    @Override
    public void onNotificationPosted(StatusBarNotification s) {
        String app = s == null ? null : APPS.get(s.getPackageName());
        // Test rides: only adb can post as the shell, e.g. adb shell cmd notification post -t "GO" waypoko-test "車両番号 520"
        if (app == null && s != null && "com.android.shell".equals(s.getPackageName()) && s.getTag() != null && s.getTag().startsWith("waypoko-test")) app = "GO (test)";
        if (app == null) return;
        try { RideData.heard(this, s.getPackageName(), app, text(s.getNotification()), s.getPostTime()); } catch (Exception ignored) {}
    }

    private String text(Notification n) {
        Set<String> out = new LinkedHashSet<>();
        Bundle x = n.extras;
        if (x != null) {
            for (String k : new String[] { Notification.EXTRA_TITLE, Notification.EXTRA_TITLE_BIG, Notification.EXTRA_TEXT, Notification.EXTRA_BIG_TEXT, Notification.EXTRA_SUB_TEXT, Notification.EXTRA_INFO_TEXT, Notification.EXTRA_SUMMARY_TEXT, "android.shortCriticalText" }) add(out, x.getCharSequence(k));
            CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null) for (CharSequence l : lines) add(out, l);
            Parcelable[] ms = x.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (ms != null) for (Parcelable m : ms) if (m instanceof Bundle) add(out, ((Bundle) m).getCharSequence("text"));
        }
        add(out, n.tickerText);
        // Live ride cards are often drawn with the app's own layout: read the text in that
        views(out, n.bigContentView); views(out, n.contentView);
        return String.join("\n", out);
    }

    private static void add(Set<String> out, CharSequence t) { if (t != null && !t.toString().trim().isEmpty()) out.add(t.toString().trim()); }

    private void views(Set<String> out, RemoteViews r) {
        if (r == null) return;
        try { walk(out, r.apply(this, new FrameLayout(this))); } catch (Throwable ignored) {}
    }

    private static void walk(Set<String> out, View v) {
        if (v.getVisibility() != View.VISIBLE) return;
        if (v instanceof TextView) add(out, ((TextView) v).getText());
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) walk(out, ((ViewGroup) v).getChildAt(i));
    }
}
