package io.github.mckack.waypoint;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Waypoko's own plugins (the npm ones register themselves)
        registerPlugin(WidgetBridge.class);
        registerPlugin(GoogleAuth.class);
        registerPlugin(AppInfo.class);
        registerPlugin(Access.class);
        registerPlugin(Alarm.class);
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
     * Text shared to Waypoko (a place from Google Maps: its name, maybe the address, and a link) becomes
     * io.github.mckack.waypoint://share?text=…, which the web app gets like any other link into the app (nOnAppUrl).
     */
    Intent fromShare(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return null;
        Intent f = fromSharedFile(i); if (f != null) return f;
        CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (t == null || t.length() == 0) return null;
        String subj = i.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = (subj != null && !subj.isEmpty() && !t.toString().contains(subj) ? subj + "\n" : "") + t;
        Uri u = Uri.parse("io.github.mckack.waypoint://share").buildUpon().appendQueryParameter("text", text).build();
        return new Intent(Intent.ACTION_VIEW, u).setPackage(i.getPackage()).addFlags(i.getFlags());
    }

    /**
     * A PDF or picture shared to Waypoko (an e-ticket from an email or a booking app): copied into the app's cache as
     * shared/<name>, then io.github.mckack.waypoint://sharefile?path=shared/…&type=…&name=…; the web app reads it with the
     * Filesystem plugin and opens it like a picked file.
     */
    Intent fromSharedFile(Intent i) {
        String type = i.getType();
        if (type == null || !(type.startsWith("image/") || type.equals("application/pdf"))) return null;
        Uri src = i.getParcelableExtra(Intent.EXTRA_STREAM);
        if (src == null) return null;
        String name = "shared" + (type.equals("application/pdf") ? ".pdf" : ".jpg");
        try (android.database.Cursor c = getContentResolver().query(src, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0).replaceAll("[^\\w.\\- ]", "_");
        } catch (Exception ignored) {}
        java.io.File dir = new java.io.File(getCacheDir(), "shared");
        dir.mkdirs();
        java.io.File[] old = dir.listFiles(); if (old != null) for (java.io.File o : old) o.delete();
        java.io.File out = new java.io.File(dir, name);
        try (java.io.InputStream in = getContentResolver().openInputStream(src); java.io.OutputStream os = new java.io.FileOutputStream(out)) {
            if (in == null) return null;
            byte[] buf = new byte[65536]; int n; long total = 0;
            while ((n = in.read(buf)) > 0) { os.write(buf, 0, n); total += n; if (total > 40L * 1024 * 1024) return null; }
        } catch (Exception e) { return null; }
        Uri u = Uri.parse("io.github.mckack.waypoint://sharefile").buildUpon().appendQueryParameter("path", "shared/" + name)
            .appendQueryParameter("type", type).appendQueryParameter("name", name).build();
        return new Intent(Intent.ACTION_VIEW, u).setPackage(i.getPackage()).addFlags(i.getFlags());
    }
}
