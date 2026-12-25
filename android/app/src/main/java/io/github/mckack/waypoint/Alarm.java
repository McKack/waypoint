package io.github.mckack.waypoint;

import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.Iterator;
import org.json.JSONArray;
import org.json.JSONObject;

/** The page's alarms (src/alarm.js) → Alarms. set({alarms, tones: {tone id: WAV base64}}) → {next, missing: tone ids without a sound file} */
@CapacitorPlugin(name = "Alarm")
public class Alarm extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        JSArray list = call.getArray("alarms", new JSArray());
        JSObject tones = call.getObject("tones", new JSObject());
        for (Iterator<String> k = tones.keys(); k.hasNext(); ) {
            String id = k.next();
            File f = Alarms.sound(getContext(), id), tmp = new File(f.getPath() + ".tmp");
            try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(Base64.decode(tones.getString(id), Base64.DEFAULT)); } catch (Exception e) { continue; }
            tmp.renameTo(f);
        }
        Alarms.prefs(getContext()).edit().putString("list", list.toString()).apply();
        JSONArray miss = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject a = list.optJSONObject(i); String t = a == null ? "" : a.optString("tone", "");
            if (!t.isEmpty() && !Alarms.sound(getContext(), t).isFile() && !miss.toString().contains("\"" + t + "\"")) miss.put(t);
        }
        JSObject r = new JSObject();
        r.put("next", Alarms.schedule(getContext()));
        r.put("missing", miss);
        call.resolve(r);
    }
}
