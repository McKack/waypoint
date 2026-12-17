package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.NumberFormat;
import java.util.Locale;
import org.json.JSONObject;

/**
 * One conversion between the trip currency and the home currency, at the daily ECB rate (Frankfurter, free, no key).
 * Tap the left amount to type any amount (RateInput); the middle button swaps the two sides.
 * The app sends the rate whenever it opens; the widget also fetches it itself when it's over 6 hours old.
 */
public class RateWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { WidgetData.arm(c);
        draw(c, m, ids);
        refresh(c);
    }

    private static volatile long tried = 0;
    /** Fetches the ECB rate when it's over 6 hours old (ECB publishes once a working day); after a failure, tries again in 15 minutes */
    static void refresh(Context c) {
        JSONObject d = WidgetData.get(c);
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        long now = System.currentTimeMillis();
        boolean stale = now - WidgetData.fetchedAt(c) > 6L * 3600 * 1000;
        if (!d.optBoolean("live", true) || cur.length() != 3 || home.length() != 3 || cur.equals(home) || !stale || now - tried < 15 * 60 * 1000L) return;
        tried = now;
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("https://api.frankfurter.dev/v1/latest?base=" + cur + "&symbols=" + home).openConnection();
                h.setConnectTimeout(10000); h.setReadTimeout(10000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream()))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                JSONObject j = new JSONObject(sb.toString());
                double v = j.getJSONObject("rates").getDouble(home);
                if (v > 0) {
                    WidgetData.put(app, "rate", v); WidgetData.put(app, "rateDate", j.optString("date", ""));
                    WidgetData.setFetchedAt(app, System.currentTimeMillis());
                    AppWidgetManager m = AppWidgetManager.getInstance(app);
                    draw(app, m, m.getAppWidgetIds(new android.content.ComponentName(app, RateWidget.class)));
                }
            } catch (Exception ignored) {}
        }).start();
    }

    static final String SWAP = "io.github.mckack.waypoint.RATE_SWAP";

    /** The amount typed for this widget and side, else a round amount that suits the currency (¥1,000 or 10 kr) */
    static double amount(Context c, int id, double r) {
        SharedPreferences p = WidgetData.prefs(c);
        float a = p.getFloat("amt_" + id + (p.getBoolean("swap_" + id, false) ? "s" : ""), 0);
        return a > 0 ? a : Math.pow(10, Math.max(0, Math.round(Math.log10(1 / r)) + 2));
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        int id = i.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, -1);
        if (id != -1 && SWAP.equals(a)) {
            SharedPreferences p = WidgetData.prefs(c);
            p.edit().putBoolean("swap_" + id, !p.getBoolean("swap_" + id, false)).apply();
            draw(c, AppWidgetManager.getInstance(c), new int[] { id });
            return;
        }
        super.onReceive(c, i);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = WidgetData.prefs(c).edit();
        for (int id : ids) e.remove("swap_" + id).remove("amt_" + id).remove("amt_" + id + "s");
        e.apply();
    }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = WidgetData.get(c);
        double rate = d.optDouble("rate", 0);
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        String sym = d.optString("curSym", cur), hs = d.optString("homeSym", home);
        boolean ok = rate > 0 && cur.length() == 3 && home.length() == 3 && !cur.equals(home);
        SharedPreferences p = WidgetData.prefs(c);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_rate);
            if (!ok) {
                v.setTextViewText(R.id.amt1, c.getString(R.string.widget_open_app)); v.setTextViewText(R.id.code1, "");
                v.setTextViewText(R.id.amt2, ""); v.setTextViewText(R.id.code2, "");
                v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 2));
                m.updateAppWidget(id, v); continue;
            }
            boolean sw = p.getBoolean("swap_" + id, false);
            // left = the currency you count in (trip currency unless swapped); r = how much of the right one 1 of the left buys
            double r = sw ? 1 / rate : rate;
            double amt = amount(c, id, r);
            v.setTextViewText(R.id.amt1, money(sw ? hs : sym, amt));
            v.setTextViewText(R.id.code1, (sw ? home : cur));
            v.setTextViewText(R.id.amt2, money(sw ? sym : hs, amt * r));
            String date = d.optString("rateDate", "");
            v.setTextViewText(R.id.code2, (sw ? cur : home) + (date.length() >= 10 ? " · " + date.substring(8, 10) + "/" + date.substring(5, 7) : ""));
            Intent in = new Intent(c, RateInput.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            v.setOnClickPendingIntent(R.id.left, PendingIntent.getActivity(c, 7000 + id, in, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            v.setOnClickPendingIntent(R.id.swap, act(c, SWAP, id));
            v.setOnClickPendingIntent(R.id.right, ClockWidget.openApp(c, 2, "io.github.mckack.waypoint://open?view=money"));
            m.updateAppWidget(id, v);
        }
    }

    static PendingIntent act(Context c, String action, int id) {
        Intent i = new Intent(c, RateWidget.class).setAction(action).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        return PendingIntent.getBroadcast(c, id * 2 + 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** ¥1,000 / €10 / $5.50, but 69 kr / 120 Kč for symbols made of letters */
    static String money(String sym, double x) {
        NumberFormat nf = NumberFormat.getNumberInstance(Locale.UK);
        nf.setMaximumFractionDigits(x < 10 ? 2 : 0); nf.setMinimumFractionDigits(x < 10 && x != Math.floor(x) ? 2 : 0);
        String n = nf.format(x < 10 ? x : Math.round(x));
        if (sym == null || sym.isEmpty()) return n;
        return sym.length() == 1 && !Character.isLetter(sym.charAt(0)) ? sym + n : n + " " + sym;
    }

    static String fmt(double v) {
        if (v >= 100) return String.valueOf(Math.round(v));
        if (v >= 1) return String.format(Locale.UK, "%.2f", v);
        return String.format(Locale.UK, "%.3g", v);
    }
}
