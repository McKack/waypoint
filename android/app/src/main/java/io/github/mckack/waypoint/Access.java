package io.github.mckack.waypoint;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Map;

/** What Waypoko is allowed to use (Settings → Permissions), and the taxi its notification reader found. */
@CapacitorPlugin(name = "Access", permissions = {
    @Permission(alias = "loc", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
    @Permission(alias = "post", strings = { "android.permission.POST_NOTIFICATIONS" })
})
public class Access extends Plugin {
    private boolean has(String p) { return getContext().checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private JSObject state() {
        JSObject o = new JSObject();
        o.put("loc", has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION));
        o.put("post", RideData.mayPost(getContext()));
        String on = Settings.Secure.getString(getContext().getContentResolver(), "enabled_notification_listeners");
        boolean taxi = false;
        if (on != null) for (String s : on.split(":")) { ComponentName c = ComponentName.unflattenFromString(s); if (c != null && c.getPackageName().equals(getContext().getPackageName())) taxi = true; }
        o.put("taxi", taxi);
        boolean reader = false; // is the notification reader in this build at all?
        try { getContext().getPackageManager().getServiceInfo(new ComponentName(getContext(), TaxiListener.class), PackageManager.MATCH_DISABLED_COMPONENTS); reader = true; } catch (PackageManager.NameNotFoundException ignored) {}
        o.put("reader", reader);
        if (Build.VERSION.SDK_INT >= 34) o.put("full", getContext().getSystemService(android.app.NotificationManager.class).canUseFullScreenIntent()); // alarms over the lock screen
        return o;
    }

    @PluginMethod
    public void state(PluginCall call) { call.resolve(state()); }

    /** ask: Android's own question for loc or post. Resolves with the state after the answer. */
    @PluginMethod
    public void ask(PluginCall call) {
        String k = call.getString("k", "");
        if (k.equals("post") && Build.VERSION.SDK_INT < 33 || !(k.equals("post") || k.equals("loc"))) { call.resolve(state()); return; }
        requestPermissionForAlias(k, call, "asked");
    }

    @PermissionCallback
    private void asked(PluginCall call) { call.resolve(state()); }

    /** open: a page in Android's settings. what = taxi (notification access), full (alarms over the lock screen) or app (Waypoko's app info). */
    @PluginMethod
    public void open(PluginCall call) {
        Intent app = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        if ("full".equals(call.getString("what")) && Build.VERSION.SDK_INT >= 34) try { getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.fromParts("package", getContext().getPackageName(), null))); call.resolve(); return; } catch (Exception ignored) {}
        Intent[] tries = "taxi".equals(call.getString("what")) ? new Intent[] {
            Build.VERSION.SDK_INT >= 30 ? new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), TaxiListener.class).flattenToString()) : null,
            new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS), app } : new Intent[] { app };
        for (Intent i : tries) if (i != null) try { getActivity().startActivity(i); call.resolve(); return; } catch (Exception ignored) {}
        call.reject("Couldn't open settings");
    }

    /** ride: {ride: {num, plate, car, ref, app, text, at, id}} or {} */
    @PluginMethod
    public void ride(PluginCall call) {
        JSObject o = new JSObject();
        org.json.JSONObject r = RideData.get(getContext());
        if (r != null) o.put("ride", r);
        call.resolve(o);
    }

    @PluginMethod
    public void rideClear(PluginCall call) { RideData.clear(getContext()); call.resolve(); }

    /** read: the taxi's number in any text (a screenshot of the taxi app, read on the phone) */
    @PluginMethod
    public void read(PluginCall call) {
        JSObject o = new JSObject();
        for (Map.Entry<String, String> e : RideText.read(call.getString("text", ""), true).entrySet()) o.put(e.getKey(), e.getValue());
        call.resolve(o);
    }
}
