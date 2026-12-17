package io.github.mckack.waypoint;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Locale;

/** "Show this to the driver" over the home screen, for a place from the taxi widget. Keeps the screen on while it shows. */
public class DriverCard extends Activity {
    TextToSpeech tts; boolean ttsOk; String pending;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        JSONArray list = WidgetData.get(this).optJSONArray("taxi");
        JSONObject p = list == null ? null : list.optJSONObject(getIntent().getIntExtra("i", -1));
        if (p == null) { finish(); return; }
        setContentView(R.layout.driver_card);
        String name = p.optString("name", ""), local = p.optString("local", ""), addr = p.optString("addr", ""), addrLocal = p.optString("addrLocal", ""), tel = p.optString("tel", "");
        set(R.id.local, local.isEmpty() ? name : local);
        set(R.id.name, local.isEmpty() || local.equals(name) ? "" : name);
        set(R.id.addrLocal, addrLocal.isEmpty() ? addr : addrLocal);
        set(R.id.addr, addrLocal.isEmpty() ? "" : addr);
        set(R.id.tel, tel.isEmpty() ? "" : "☎ " + tel);
        boolean ja = p.optBoolean("ja", false);
        findViewById(R.id.please).setVisibility(ja ? View.VISIBLE : View.GONE);
        findViewById(R.id.pleaseEn).setVisibility(ja ? View.VISIBLE : View.GONE);
        String q = (name.isEmpty() ? "" : name + ", ") + (addr.isEmpty() ? addrLocal : addr);
        View maps = findViewById(R.id.maps);
        if (q.trim().isEmpty()) maps.setVisibility(View.GONE);
        else maps.setOnClickListener(v -> {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/search/?api=1&query=" + Uri.encode(q)))); } catch (Exception ignored) {}
            finish();
        });
        // Say it: the name, the address and "To here, please" read aloud in the trip's language (Android's text-to-speech)
        String lang = p.optString("lang", ja ? "ja-JP" : "");
        String sep = ja ? "。" : ", ", all = (local.isEmpty() ? name : local) + sep + (addrLocal.isEmpty() ? addr : addrLocal) + (ja ? "。ここまでお願いします。" : "");
        findViewById(R.id.say).setOnClickListener(v -> say(all, lang));
        findViewById(R.id.done).setOnClickListener(v -> finish());
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(24), dp(440)), WindowManager.LayoutParams.WRAP_CONTENT);
    }

    void say(String text, String lang) {
        if (tts == null) {
            pending = text;
            tts = new TextToSpeech(this, st -> {
                ttsOk = st == TextToSpeech.SUCCESS;
                if (!ttsOk) return;
                Locale loc = lang.isEmpty() ? Locale.getDefault() : Locale.forLanguageTag(lang.length() == 2 && lang.equals("ja") ? "ja-JP" : lang);
                tts.setLanguage(loc); tts.setSpeechRate(.9f);
                if (pending != null) { tts.speak(pending, TextToSpeech.QUEUE_FLUSH, null, "wp"); pending = null; }
            });
        } else if (ttsOk) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "wp");
        else pending = text;
    }

    @Override
    protected void onDestroy() { if (tts != null) tts.shutdown(); super.onDestroy(); }

    void set(int id, String s) { TextView t = findViewById(id); t.setText(s); t.setVisibility(s.isEmpty() ? View.GONE : View.VISIBLE); }

    int dp(int x) { return Math.round(x * getResources().getDisplayMetrics().density); }
}
