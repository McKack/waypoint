package io.github.mckack.waypoint;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.TextView;
import org.json.JSONObject;

/** A small dialog over the home screen: type any amount for a currency widget, see it converted live, save it to the widget. */
public class RateInput extends Activity {
    int id;
    double r;
    String toSym;
    TextView out, tax;
    boolean sw, jpy;
    double rate;
    String yen, homeSym;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        JSONObject d = WidgetData.get(this);
        rate = d.optDouble("rate", 0);
        if (id == -1 || rate <= 0) { finish(); return; }
        SharedPreferences p = WidgetData.prefs(this);
        sw = p.getBoolean("swap_" + id, false);
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        r = sw ? 1 / rate : rate;
        jpy = "JPY".equals(cur);
        yen = d.optString("curSym", cur);
        homeSym = d.optString("homeSym", home);
        toSym = sw ? d.optString("curSym", cur) : d.optString("homeSym", home);
        String toCode = sw ? cur : home;
        setContentView(R.layout.rate_input);
        ((TextView) findViewById(R.id.label)).setText("Amount in " + (sw ? home : cur));
        ((TextView) findViewById(R.id.code)).setText(toCode);
        EditText in = findViewById(R.id.amount);
        out = findViewById(R.id.out);
        tax = findViewById(R.id.tax);
        View ok = findViewById(R.id.ok);
        double amt = RateWidget.amount(this, id, r);
        in.setText(amt == Math.floor(amt) ? String.valueOf((long) amt) : String.valueOf(amt));
        getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(32), dp(380)), WindowManager.LayoutParams.WRAP_CONTENT);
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
        out.setText(v > 0 ? "≈ " + RateWidget.money(toSym, v * r) : "");
        // Japan: shop prices include 10% consumption tax, so the tax is 1/11 of the price
        if (!jpy || v <= 0) { tax.setVisibility(View.GONE); return; }
        double y = sw ? v * r : v, back = y / 11, net = y - back;
        tax.setText("Without tax  " + RateWidget.money(yen, net) + " · " + RateWidget.money(homeSym, net * rate)
            + "\nTax back (10%)  " + RateWidget.money(yen, back) + " · " + RateWidget.money(homeSym, back * rate)
            + (net < 5000 ? "\nTax-free starts at " + RateWidget.money(yen, 5000) + " before tax, one shop, one day" : ""));
        tax.setVisibility(View.VISIBLE);
    }

    static double parse(String s) {
        try { return Double.parseDouble(s.replace(",", ".").replace(" ", "")); } catch (Exception e) { return 0; }
    }

    int dp(int x) { return Math.round(x * getResources().getDisplayMetrics().density); }
}
