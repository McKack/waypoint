package io.github.mckack.waypoint;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.NumberFormat;
import java.util.Locale;
import org.json.JSONObject;

/**
 * Three ready-made conversions in the trip currency, at the daily ECB rate (Frankfurter, free, no key).
 * The app sends the rate whenever it opens; the widget also fetches it itself at most once a day.
 */
public class RateWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c, m, ids);
        JSONObject d = WidgetData.get(c);
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        boolean stale = System.currentTimeMillis() - WidgetData.fetchedAt(c) > 20L * 3600 * 1000;
        if (!d.optBoolean("live", true) || cur.length() != 3 || home.length() != 3 || cur.equals(home) || !stale) return;
        final PendingResult pr = goAsync();
        new Thread(() -> {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("https://api.frankfurter.dev/v1/latest?base=" + cur + "&symbols=" + home).openConnection();
                h.setConnectTimeout(10000); h.setReadTimeout(10000);
                StringBuilder sb = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream()))) { String l; while ((l = r.readLine()) != null) sb.append(l); }
                JSONObject j = new JSONObject(sb.toString());
                double v = j.getJSONObject("rates").getDouble(home);
                if (v > 0) {
                    WidgetData.put(c, "rate", v); WidgetData.put(c, "rateDate", j.optString("date", ""));
                    WidgetData.setFetchedAt(c, System.currentTimeMillis());
                    draw(c, m, ids);
                }
            } catch (Exception ignored) {
            } finally { pr.finish(); }
        }).start();
    }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = WidgetData.get(c);
        double rate = d.optDouble("rate", 0);
        String sym = d.optString("curSym", d.optString("cur", "")), hs = d.optString("homeSym", d.optString("homeCur", ""));
        String cur = d.optString("cur", ""), home = d.optString("homeCur", "");
        // Round amounts that make sense for the currency: ¥1,000 / ¥5,000 / ¥10,000, or 10 / 50 / 100
        double base = rate <= 0 ? 1 : Math.pow(10, Math.max(0, Math.round(Math.log10(1 / rate)) + 2));
        double[] amts = { base, base * 5, base * 10 };
        NumberFormat nf = NumberFormat.getNumberInstance(Locale.UK);
        int[][] rows = { { R.id.a1, R.id.b1 }, { R.id.a2, R.id.b2 }, { R.id.a3, R.id.b3 } };
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_rate);
            boolean ok = rate > 0 && !cur.isEmpty() && !cur.equals(home);
            v.setTextViewText(R.id.title, ok ? cur + " → " + home : c.getString(R.string.widget_open_app));
            for (int i = 0; i < 3; i++) {
                v.setTextViewText(rows[i][0], ok ? sym + nf.format(Math.round(amts[i])) : "");
                double x = amts[i] * rate;
                nf.setMaximumFractionDigits(x < 10 ? 2 : 0);
                v.setTextViewText(rows[i][1], ok ? nf.format(x) + " " + hs : "");
                nf.setMaximumFractionDigits(0);
            }
            String date = d.optString("rateDate", "");
            v.setTextViewText(R.id.foot, ok ? "1 " + cur + " = " + fmt(rate) + " " + home + (date.isEmpty() ? "" : " · " + date) : "");
            v.setOnClickPendingIntent(R.id.root, ClockWidget.openApp(c, 2));
            m.updateAppWidget(id, v);
        }
    }

    static String fmt(double v) {
        if (v >= 100) return String.valueOf(Math.round(v));
        if (v >= 1) return String.format(Locale.UK, "%.2f", v);
        return String.format(Locale.UK, "%.3g", v);
    }
}
