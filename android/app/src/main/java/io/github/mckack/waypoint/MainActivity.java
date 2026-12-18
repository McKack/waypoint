package io.github.mckack.waypoint;

import android.content.Intent;
import android.net.Uri;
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
        Intent s = fromShare(getIntent()); if (s != null) setIntent(s);
        super.onCreate(savedInstanceState);
        // Photo inputs: one menu with the camera and the gallery
        bridge.getWebView().setWebChromeClient(new PhotoChromeClient(bridge));
        EdgeToEdge.enable(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        Intent s = fromShare(intent);
        super.onNewIntent(s != null ? s : intent);
    }

    /**
     * Text shared to Waypoint (a place from Google Maps: its name, maybe the address, and a link) becomes
     * io.github.mckack.waypoint://share?text=…, which the web app gets like any other link into the app (nOnAppUrl).
     */
    static Intent fromShare(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return null;
        CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (t == null || t.length() == 0) return null;
        String subj = i.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = (subj != null && !subj.isEmpty() && !t.toString().contains(subj) ? subj + "\n" : "") + t;
        Uri u = Uri.parse("io.github.mckack.waypoint://share").buildUpon().appendQueryParameter("text", text).build();
        return new Intent(Intent.ACTION_VIEW, u).setPackage(i.getPackage()).addFlags(i.getFlags());
    }
}
