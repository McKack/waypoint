package io.github.mckack.waypoint;

import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Tells the web app what this build has: mapsKey = a Google Maps SDK key was built in (WP_MAPS_KEY). */
@CapacitorPlugin(name = "AppInfo")
public class AppInfo extends Plugin {
    @PluginMethod
    public void info(PluginCall call) {
        JSObject o = new JSObject();
        String key = "";
        try {
            ApplicationInfo ai = getContext().getPackageManager().getApplicationInfo(getContext().getPackageName(), PackageManager.GET_META_DATA);
            if (ai.metaData != null) key = ai.metaData.getString("com.google.android.geo.API_KEY", "");
        } catch (Exception ignored) {}
        o.put("mapsKey", key != null && key.length() > 10);
        call.resolve(o);
    }
}
