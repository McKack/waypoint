package io.github.mckack.waypoint;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Waypoint's own plugins (the npm ones register themselves)
        registerPlugin(WidgetBridge.class);
        registerPlugin(GoogleAuth.class);
        registerPlugin(AppInfo.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
