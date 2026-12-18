package io.github.mckack.waypoint;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;

/**
 * A photo-only file input (accept="image/*", no capture) opens one menu with the camera and the gallery,
 * instead of the plain picker the WebView gives. Other inputs (the "File" input: images and PDFs) open the system
 * file picker with folders and Drive; capture and multiple-file inputs go to Capacitor's own chooser.
 */
public class PhotoChromeClient extends BridgeWebChromeClient {

    private final Bridge bridge;
    private final ActivityResultLauncher<Intent> launcher;
    private ValueCallback<Uri[]> cb;
    private File shot;
    private Uri shotUri;

    public PhotoChromeClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
        launcher = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), r -> {
            ValueCallback<Uri[]> c = cb; cb = null;
            if (c == null) return;
            java.util.ArrayList<Uri> got = new java.util.ArrayList<>();
            Intent d = r.getData();
            if (r.getResultCode() == android.app.Activity.RESULT_OK) {
                if (d != null && d.getClipData() != null) for (int k = 0; k < d.getClipData().getItemCount(); k++) got.add(d.getClipData().getItemAt(k).getUri());
                else if (d != null && d.getData() != null) got.add(d.getData());
                if (got.isEmpty() && shot != null && shot.length() > 0) got.add(shotUri);
            }
            c.onReceiveValue(got.isEmpty() ? null : got.toArray(new Uri[0]));
        });
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        String[] types = params.getAcceptTypes();
        boolean images = types.length > 0;
        for (String t : types) if (!t.startsWith("image/")) images = false;
        boolean many = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
        if (params.isCaptureEnabled() || (params.getMode() != FileChooserParams.MODE_OPEN && !many) || types.length == 0 || types[0].isEmpty()) {
            return super.onShowFileChooser(view, callback, params);
        }
        try {
            if (cb != null) cb.onReceiveValue(null);
            cb = callback; shot = null; shotUri = null;
            if (images && !many) {
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                Intent chooser = Intent.createChooser(pick, "Photo");
                Intent cam = camera();
                if (cam != null) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { cam });
                launcher.launch(chooser);
            } else {
                // The system file picker (folders, Drive, Downloads), limited to the accepted types
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
                java.util.ArrayList<String> mt = new java.util.ArrayList<>();
                for (String t : types) {
                    if (t.startsWith(".")) { String m = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1)); if (m != null) mt.add(m); }
                    else mt.add(t);
                }
                pick.putExtra(Intent.EXTRA_MIME_TYPES, mt.toArray(new String[0]));
                if (many) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                launcher.launch(pick);
            }
            return true;
        } catch (Exception e) {
            cb = null;
            return super.onShowFileChooser(view, callback, params);
        }
    }

    private Intent camera() {
        try {
            File dir = bridge.getActivity().getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            if (dir == null) return null;
            File[] old = dir.listFiles((d, n) -> n.startsWith("shot_"));
            if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
            shot = File.createTempFile("shot_", ".jpg", dir);
            Uri u = shotUri = FileProvider.getUriForFile(bridge.getActivity(), bridge.getContext().getPackageName() + ".fileprovider", shot);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u);
            i.setClipData(ClipData.newRawUri("", u));
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return i;
        } catch (Exception e) {
            shot = null; shotUri = null;
            return null;
        }
    }
}
