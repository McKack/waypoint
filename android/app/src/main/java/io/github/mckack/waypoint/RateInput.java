package io.github.mckack.waypoint;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;

/** A small dialog over the home screen: type any amount for a currency widget, see it converted live, save it to the widget. */
public class RateInput extends Activity {
    int id;
    double r;
    String toSym;
    TextView out;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        JSONObject d = WidgetData.get(this);
        double rate = d.optDouble("rate", 0);
        if (id == -1 || rate <= 0) { finish(); return; }
        SharedPreferences p = WidgetData.prefs(this);
        boolean sw = p.getBoolean("swap_" + id, false);
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        r = sw ? 1 / rate : rate;
        toSym = sw ? d.optString("curSym", cur) : d.optString("homeSym", home);
        setTitle("Amount in " + (sw ? home : cur));

        int pad = dp(20);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, dp(8), pad, dp(12));
        EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        in.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        in.setImeOptions(EditorInfo.IME_ACTION_DONE);
        in.setSelectAllOnFocus(true);
        double amt = RateWidget.amount(this, id, r);
        in.setText(amt == Math.floor(amt) ? String.valueOf((long) amt) : String.valueOf(amt));
        out = new TextView(this);
        out.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        out.setPadding(0, dp(8), 0, dp(8));
        Button ok = new Button(this);
        ok.setText("Show on widget");
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.END;
        box.addView(in); box.addView(out); box.addView(ok, lp);
        setContentView(box);
        getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(32), dp(360)), WindowManager.LayoutParams.WRAP_CONTENT);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);

        in.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int a, int c, int e) {}
            public void onTextChanged(CharSequence s, int a, int c, int e) {}
            public void afterTextChanged(Editable s) { show(s.toString()); }
        });
        show(in.getText().toString());
        Runnable save = () -> {
            double v = parse(in.getText().toString());
            if (v > 0) {
                WidgetData.prefs(this).edit().putFloat("amt_" + id + (sw ? "s" : ""), (float) v).apply();
                RateWidget.draw(this, AppWidgetManager.getInstance(this), new int[] { id });
            }
            finish();
        };
        ok.setOnClickListener(v -> save.run());
        in.setOnEditorActionListener((v, a, e) -> {
            if (a == EditorInfo.IME_ACTION_DONE || (e != null && e.getKeyCode() == KeyEvent.KEYCODE_ENTER)) { save.run(); return true; }
            return false;
        });
        in.requestFocus();
    }

    void show(String s) {
        double v = parse(s);
        out.setText(v > 0 ? "= " + RateWidget.money(toSym, v * r) : "");
    }

    static double parse(String s) {
        try { return Double.parseDouble(s.replace(",", ".").replace(" ", "")); } catch (Exception e) { return 0; }
    }

    int dp(int x) { return Math.round(x * getResources().getDisplayMetrics().density); }
}
