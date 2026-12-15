package io.github.mckack.waypoint;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The web app sends the open trip's place, time zones, currencies and rate; the widgets draw from it. */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridge extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        String data = call.getString("data", "{}");
        WidgetData.save(getContext(), data);
        WidgetData.updateAll(getContext());
        call.resolve();
    }
}
