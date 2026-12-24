package io.github.mckack.waypoint;

import java.text.Normalizer;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds a taxi's number, plate and booking reference in the text of a notification or a screenshot. Plain Java: no Android in here. */
final class RideText {
    private RideText() {}

    private static final String SEP = "[\\s:：#は-]*(?:is\\s+|no\\.?\\s*|番号\\s*)?[\\s:：#]*";
    // 品川 500 あ 12-34, 足立 330 い ・5-20, 練馬 301 か ・・・1
    private static final Pattern PLATE_JA = Pattern.compile("([\\u4e00-\\u9fff\\u3041-\\u3096\\u30a1-\\u30fa]{1,4})\\s*(\\d[0-9A-Z]{1,2})\\s*([\\u3041-\\u3096])\\s*([・･.\\s]{0,6}\\d{1,2}(?:\\s?-\\s?\\d{2}|\\d{0,2}))(?!\\d)");
    private static final Pattern PLATE_KO = Pattern.compile("(?<!\\d)((?:[가-힣]{2}\\s?)?\\d{2,3}\\s?[가-힣]\\s?\\d{4})(?!\\d)");
    private static final Pattern PLATE_WORD = Pattern.compile("(?i)(?:licen[sc]e(?: plate)?|number plate|plate|ナンバー(?:プレート)?|車両ナンバー)" + SEP + "([A-Z0-9][A-Z0-9 -]{1,9}[0-9A-Z])(?![a-z])");
    private static final Pattern CAR = Pattern.compile("(?i)(?:無線番号|無線|車両番号|車番|号車番号|(?:taxi|car|cab|vehicle|radio)\\s*(?:number|no\\.?|#))" + SEP + "([A-Z]{0,2}-?\\d{1,6})(?![\\d:]|\\s*[分円])");
    private static final Pattern CAR_JA = Pattern.compile("(?<!\\d)(\\d{1,5})\\s*号車");
    private static final Pattern REF = Pattern.compile("(?i)(?:予約番号|受付番号|注文番号|配車番号|整理番号|確認番号|(?:booking|order|ride|trip|reservation)\\s*(?:id|number|no\\.?|code|ref(?:erence)?)|reference(?:\\s*(?:number|no\\.?))?|\\bpin(?:\\s*code)?)" + SEP + "([A-Z0-9][A-Z0-9-]{1,15})");
    // AB 12345, ABC-1234, 1ABC234: only looked for in messages from a taxi app
    private static final Pattern PLATE_ANY = Pattern.compile("(?<![A-Za-z0-9])([A-Z]{1,3}[ -]?\\d{1,4}[ -]?[A-Z]{1,3}|[A-Z]{2,3}[ -]?\\d{3,5}|\\d{1,3}[ -]?[A-Z]{2,3}[ -]?\\d{2,4})(?![A-Za-z0-9])");
    private static final Pattern MONEY = Pattern.compile("^(?:JPY|USD|EUR|GBP|NOK|SEK|DKK|KRW|CNY|HKD|TWD|THB|SGD|MYR|IDR|VND|PHP|AUD|NZD|CAD|CHF|INR|AED|TRY|MXN|BRL|ZAR|PLN|CZK|HUF|RM|RP|NT|KR)[ -]?\\d.*");
    private static final Pattern OVER = Pattern.compile("(?i)キャンセル(?:しました|され|となりました|が完了)|降車|ご(?:利用|乗車)(?:いただき)?ありがとう|お支払いが完了|領収書|(?:ride|trip|booking|order)?\\s*(?:was |has been |is )?cancell?ed|receipt|rate your|thanks? (?:you )?for riding|trip (?:is )?complete");

    static String norm(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFKC).replaceAll("[‐‑‒–—−ー](?=\\s?\\d)", "-").replaceAll("[ \\t\\u3000]+", " ");
    }

    static boolean over(String text) { return OVER.matcher(norm(text)).find(); }

    /** {num: what to say, plate, car, ref}; only what was found. num = the car's own number, else the plate's last figures. */
    static Map<String, String> read(String text, boolean fromTaxiApp) {
        String s = norm(text);
        Map<String, String> o = new LinkedHashMap<>();
        String num = "";
        Matcher m = PLATE_JA.matcher(s);
        if (m.find()) {
            String last = m.group(4).trim().replaceAll("\\s", "");
            o.put("plate", m.group(1) + " " + m.group(2) + " " + m.group(3) + " " + last);
            num = last.replaceAll("\\D", "");
        } else if ((m = PLATE_KO.matcher(s)).find()) {
            o.put("plate", m.group(1).trim()); num = m.group(1).substring(m.group(1).length() - 4);
        } else if ((m = PLATE_WORD.matcher(s)).find() && m.group(1).matches(".*\\d.*")) {
            o.put("plate", m.group(1).trim()); num = m.group(1).trim();
        } else if (fromTaxiApp) {
            m = PLATE_ANY.matcher(s);
            while (m.find()) if (!MONEY.matcher(m.group(1)).matches()) { o.put("plate", m.group(1).trim()); num = m.group(1).trim(); break; }
        }
        m = CAR.matcher(s);
        if (m.find() || (m = CAR_JA.matcher(s)).find()) { o.put("car", m.group(1)); num = m.group(1); }
        m = REF.matcher(s);
        while (m.find()) if (m.group(1).matches(".*\\d.*")) { o.put("ref", m.group(1)); break; }
        if (!num.isEmpty()) o.put("num", num);
        else if (o.containsKey("ref")) o.put("num", o.get("ref"));
        return o;
    }
}
