# Waypoko (repo, app id and file names still say waypoint)

A personal travel app. It started as a Narita T1 arrival guide for a Japan trip and grew into a general trip app. It ships as an Android app (Capacitor, repo McKack/waypoint); the web version is retired and GitHub Pages only serves a landing page (site/). The app's HTML still runs in a desktop browser for testing (Leaflet fallback map, no Google sign-in) and can still run as a Claude artifact. It must stay free to run: no paid APIs.

## Layout

```
build.py              builds dist/ (the app: index.html + static assets, Capacitor's webDir). `--check` also runs node --check;
                      `--site` also builds public/ (the website: site/ + privacy.html, terms.html, a few icons)
site/                 the website: index.html (landing page, Pexels photos in site/img, credited in the footer), e.html (a sent entry: shows it, opens ://entry?d=), join.html (invite links
                      join.html#CODE → io.github.mckack.waypoint://join?code= or the download), or.html (OpenRouter sign-in relay),
                      sw.js (kill switch: deletes the retired web app's caches and unregisters itself)
src/shell.html        page shell: head, icon sprite, header, nav, dialogs, with /*CSS*/ and /*JS*/ slots
src/plans/*.svg       Narita floor plans, inlined into data.js at /*PLAN_1F*/ and /*PLAN_B1F*/
src/data.js           AIRPORTS, DEFAULT_TRIP/PEOPLE/ITEMS (empty: no personal data), CATS (entry types + fields), DIET/ALLERGY,
                      PERSON_FIELDS, GUIDE (Narita steps/plans/fares/areas), CUSTOMS, FARES, SOS, SIZES
src/speak.js          phrasebook: SPEAK_CATS, SPEAK_RAW, SPEAK
src/learn.js          flashcard decks: kana (hiragana+katakana+voiced) and kanji & signs
src/tap.js            one popover (#pop, Popover API, moved into the open <dialog>) for tappable Japanese words (.jw), prices (.price) and
                      (i) notes (`info(html)`); tapEnhance wraps text via MutationObserver; daily ECB rate (fxRefresh, store fx)
src/trips.js          several trips per device: open trip in trip/items/people stores, others in store 'library'
src/map.js            the home view: map, panel (trip overview or a place), search, favourites, placing entries
src/app.js            the app: state, views, sheets, trip files, photos, cloud sync, calendar, scan, address lookup, map, routing, events, BOOT
src/weather.js        header clock + weather chip and popover: MET Norway locationforecast (api.met.no, keyless, CORS, CC BY 4.0;
                      at most hourly, store `wx`, spot = current/next stay rounded to 0.01°). Weather where plans go: `wxStops` (entry field `stops`, else `WX_SPOTS` names in data.js,
                      else the entry's spot) → `wxPlan`/`wxWarn` for the coming 9 days, from locationforecast/complete, store `wxp` (24 spots, hourly); views (Mount Fuji) judged from low cloud + fog
src/assist.js         the Travel Agent (AI assistant; mascot = symbol #i-agent, `mascot()`: a suitcase with a sparkle, colours from CSS vars (--mb/--ma/…) set per html[data-icon] = the app icon look; the sparkle bobs while html.aibusy); chat attachments (paperclip: `aiAttach` → `docText`,
                      text sent inside the user message, `show`/`files` for display); `readDoc(prompt, blob, text)` = text model (`textJSON`) when
                      there is text, else `visionJSON(prompt, blob)` for reading photos (Claude sample, own key, or free OpenRouter
                      image models from /models with input_modalities image, last working one in store `ai:or:visok`)
src/share.js          shared trips: trip code (16 chars Crockford base32, 80 bits, `trip.share`) → PBKDF2 → secp256k1 key +
                      AES-GCM + HMAC; one NIP-78 kind 30078 event per entry ('t', 'i:<id>', 'p:<id>', deletions x:1) on public Nostr relays
                      (`SH_RELAYS`); per relay it sends what the relay lacks or has older (by `updated`), newest `updated` wins on receive;
                      vendor/secp256k1.js = noble-secp256k1 3.3 schnorr (esbuild IIFE, global `Secp`, MIT). Join: sheet, #join=CODE or the app link ://join?code=
src/google.js         Drive app-data backup, "Waypoint" calendar and task list sync (sign-in: Android only, nGoogleToken)
src/gmerge.js         no duplicates in Google: `gOthers` looks for each entry in the calendars the user can edit (scopes calendar.events + calendar.calendarlist.readonly, optional,
                      store g:wide / g:wideNo / g:mergeOn), `gmScore` (same day + name words, flight number, or booking code; tolerates the right clock time in the wrong zone),
                      links it (gxc/gxe/gxh/gxs/gxd on the entry), fills it in (`gmPatch`: wrong zone, place, a "From Waypoko:" block; codes only in the primary calendar) and deletes
                      only Waypoko's own copy. Gmail events are linked, never edited. Link gone → match again, else own copy returns. `gOtherTasks`: same for to-dos (gtl = list id)
src/conflicts.js      entries that disagree: `cfAll()` (same thing on two dates/times, twice, two things at once, overlapping stays; Google Calendar's version from
                      store `conf`, filled by `cfScan` in gOthers) → `cfHTML(id)` above the entry → `cfSheet`/`cfPick`. Merges keep codes, notes, photos; two different QR codes
                      keep both entries. "Both are right" = `okc` on the entry. Picking ours links the event with `gxh: ''`, so the next sync corrects it
src/photo.js          photos on entries: `photoCopy` (max 1080 px shortest side, JPEG .75, made from the picked file; reading text and QR uses the bigger copy) and the viewer `#photo`
                      (100% = fits the screen, pinch / double tap / buttons, share, download via AppInfo.savePhoto → Pictures/Waypoko)
src/today.js          the Today tab's day: weather card (`tdWeather`), Up next with Directions/Ticket/Show driver, today + the next day with plans (`tdDays`), "Worth a look" (`tdAhead`)
src/glyphs.js         made by scripts/make-glyphs.js (word list + Lucide drawings, ISC): the big tilted glyph (`glyphHTML`) behind the title of a place without a photo
src/brief.js          heads-ups from the avatar (`#aib`, bottom right on every page; speech bubble `#brief`): `brDaily` (one brief each morning and evening), `brNudges`
                      (leave by, flights, starts within the hour, weather, due to-dos, conflicts), all heuristic; said once each (store `brief`), hot ones at most every 10 s, others every
                      3 min, only while the app is open and nothing is in the way (`brQuiet`). `brWord` lets a set-up provider reword the brief only (numbers and the name must survive, 6 s).
                      Stores `heads`, `headsAI`. The dot = something said and not read; the chat's "Right now" lists the first 3. `toast()` (#snack, a manual popover) comes from the same corner
src/taxi.js           Taxi number: digits said in the trip language (`NUM_SAY`, `numSay` '520' → 'go-ni-zero'), sheet (type it, or a screenshot through nOcr), `taxiCard` on Today, `TX.ride` from the app.
                      Android side: TaxiListener (NotificationListenerService, only the packages in `APPS`) → RideText (plain-Java parser: JP/KR/other plates, car no., reference) → RideData
                      (kept 2 h in prefs `ride`, own notification "Taxi 520 · Say “go-ni-zero”", digits from widgetSync). Plugin Access: state/ask/open/ride/rideClear/read.
                      Test on a phone: a shell notification tagged waypoko-test… counts as "GO (test)" (only adb can post as the shell):
                      adb shell "cmd notification post -S bigtext -t 'まもなく到着します' waypoko-test-1 '日本交通 無線番号 520 / 品川 500 あ 5-20 / 予約番号 A1B2C3'", then '配車をキャンセルしました' clears it.
                      adb grants: pm grant … POST_NOTIFICATIONS; cmd notification allow_listener io.github.mckack.waypoint/io.github.mckack.waypoint.TaxiListener
                      Permissions: `PERMS` is the one list; `permCheck` shows the ones not in store `permSeen` once (after the first trip, or "New in this update"); Settings → Permissions.
                      The notification reader is NOT in the normal APK: Play Protect blocked installing build 55 because of it (owner's phone). CI builds a second APK with it, waypoint-adb.apk (WP_TAXI_READER=1, same release and key, for `adb install -r`)
                      (android/app/src/reader/AndroidManifest.xml). `Access.state().reader` tells the page; `permList()` hides those
                      two permissions without it. Never add a notification listener, SMS or accessibility service to the main manifest. Instead: share or pick a taxi app screenshot (`taxiShot`)
src/alarm.js          trip alarms: trip.alarms ({id, hm in the trip's time zone, date or '' = every day, label, on}) and trip.tone (`TONES`, Gentle when unset: gentle, school = the Westminster
                      chime Japanese schools use, marimba, koto, birds, classic). Sounds are synthesized here (`SCORES` + `toneVoice`: additive bell/mallet/soft, Karplus-Strong pluck,
                      22.05 kHz) → WAV (`toneB64`); bump TONE_VER when a sound changes. Settings → Alarms (`alarmHTML`), preview with Web Audio (`tonePlay`). `alarmSync` (on saveTrip,
                      setLib, app open) sends every trip's alarms to plugin Alarm; it answers which sound files it lacks and gets them. Android: Alarms.java (only the next ring, setAlarmClock;
                      daily ones worked out again in the trip's zone after each ring, on boot, update, clock change; snoozes 9 min) → AlarmRing → AlarmService (FGS mediaPlayback,
                      MediaPlayer USAGE_ALARM on a loop, volume from 12% up over ~30 s, vibration, stops after 10 min) + AlarmActivity over the lock screen (Stop / Snooze).
                      POST_NOTIFICATIONS is in the main manifest for this; full-screen permission (Android 14+) = permission row `full`
src/flags.js          made by scripts/make-flags.js: `TZ_CC` time zone → country; flags in icons/flags (circle-flags, MIT, licence file there), shown by `headFlag` (weather.js)
src/offline.js        offline map: OMap (MapLibre adapter with NMap's API), wpc:// protocol over Cache Storage 'wp-map' (gzip via
                      CompressionStream), "Save map for offline" in Settings (store `offmap`), used when offline and saved
src/entry.js          entries in and out: "Send" on an entry = readable text + link e.html#<1 + base64url deflate-raw JSON of E_KEYS> (fragment only);
                      (+) → Paste text, text shared to the app and ://entry?d= all go to `readText`: Waypoint links → `importSheet` (several → `bulkSheet`:
                      each row's best matches by `likeness` shown as `matchPct` (≥60% preselected), merged with `fillPlan`: blanks filled, codes/notes added, nothing replaced), map links → `sharedPlace`, anything else → `quickParse` (codes, flight no, address, phone, date) merged
                      with the model's `extractInfo` into the scan form. "Add to an entry already there" (scan form, shared entry, place card `data-pmerge`,
                      "Add info" on an entry) → `pickMerge` (ranked by `likeness`) → `mergeSheet` (fill blanks ticked, replacements unticked, codes/notes added)
                      Change type: the type chip on an entry (`data-typesheet` → `typeSheet` → `retype`) or the editor's Type box (`data-edtype` → `edRetype`);
                      `convertEntry` maps fields with `adapt`; dates the new type can't show stay hidden (`WHEN_KEYS`) so changing back restores them
src/discover.js       Discover tab: Wikivoyage listings for the trip city (+ added cities, store `dcity:<trip>`), cached `wv:<city>` 7 days (an old copy is used offline). Pictures: title gradient (`artStyle`, hash of first/middle/last letter + length) →
                      250 px copy in Cache Storage 'wp-img' (max 900, prefetched one at a time) → 500 px. Wikimedia only serves fixed widths (250, 500, 960…; others get 400)
src/sense.js          on-device understanding (opt-in, Settings → Travel Agent, store `sense`): Transformers.js 3.5.1 (vendor/transformers, Apache-2.0, wasm bundled)
                      + Xenova/multilingual-e5-small q8 (~120 MB from huggingface.co, browser cache), same setup as the owner's HMS/pubbi apps. "query: " prefix,
                      mean pooling; cosine shown as % (`sensePct`, .80→0 %, .97→100 %). `senseIntent` (money/phrase/flight/stay/today/tomorrow/task, EN+NB),
                      `senseSpeak` (phrasebook, `SENSE_NB` glossary first), `senseEntries`. Used by `localAnswer` and the phrasebook search ("Close in meaning").
                      Tests: `self.wpHfHost` points the model host at a local copy; `self.wpDebug` (end of assist.js) exposes senseLoad, localAnswer, readText…
                      (native.js, trips.js, tap.js, weather.js, conflicts.js, photo.js, today.js, glyphs.js, map.js, offline.js, discover.js, sense.js, assist.js, google.js, gmerge.js, share.js, entry.js, perf.js, brief.js, taxi.js, alarm.js, flags.js are inserted by build.py before the `// ============ BOOT ============` marker)
src/app.css, views.css styles (concatenated)
vendor/               Transformers.js 3.5.1 (vendor/transformers, for sense.js), Leaflet 1.9.4, MapLibre GL 5.24.2 (vendor/maplibre), jsQR 1.4.0, qrcode-generator 1.4.4, pdf.js 6.5 (vendor/pdfjs, Apache-2.0,
                      loaded with import() only when a PDF is picked: `pdfPage` renders page 1 to a JPEG) (vendored: no CDNs)
icons/                app icons from scripts/make-icons.js (the Travel Agent suitcase with its sparkle, same art as #i-agent; six looks navy (default),
                      midnight, sunset, forest, white, purple; navy/midnight/forest outlined, the rest filled; previews icons/app/<look>.png), pins (icons/pins), favicon
privacy.html, terms.html              policies (on the website and in the app; Google's OAuth branding links them);
                      keep them in step when the app starts sending data somewhere new. icons/google-logo-120.png = consent-screen logo
.github/workflows/pages.yml           builds and deploys public/ (the landing site) to GitHub Pages on push to the default branch
.github/workflows/android.yml         only runs for a commit message with `[apk]` or Run workflow (save CI: batch changes per build); builds the signed APK and replaces the "android" release (releases/download/android/waypoint.apk);
                      skips until the WP_KEYSTORE_B64 / WP_KEYSTORE_PASS secrets exist
package.json, capacitor.config.json   Capacitor 9 (needs Node 24); `npm run apk`. postinstall runs scripts/patch-maps.js (adds POI taps and long
                      presses to @capacitor/google-maps on Android, sent as onMapClick with `poi`/`longPress`). appId io.github.mckack.waypoint; server.hostname is
                      mckack.github.io so the Google map key's referrer lock and the origin match the website
android/              Capacitor Android project (committed; assets/public is generated by `npx cap sync`). Own Java in
                      app/src/main/java/io/github/mckack/waypoint: WidgetBridge + WidgetData (SharedPreferences). Widgets are one
                      cell tall (resize sideways only, 3×1 default, text autosizes; RemoteViews: no plain <View>): ClockWidget
                      (TextClock, destination | home ± hours; weather icon + temperature for both places from MET Norway (home spot: homeCity looked up once with Photon, store homeLL, sent as hLat/hLng),
                      keyless, at most every 50 min, spot = stay rounded to 0.01° sent as wLat/wLng; condition word from ≥250 dp wide), RateWidget (trip amount | swap | home amount; tap the left amount to
                      type any amount in RateInput (layout rate_input.xml in the widget colours, frameless dialog theme AppTheme.Input, "Convert" button); swap and amount kept per widget id; fetches the ECB rate itself at most
                      daily), NextWidget (next itinerary row from `next` in widgetSync, picks the first still ahead, redraws every 30 min),
                      MapWidget (3×2 default, resizable; stitches OSM tiles in Java around `pins`/`stay` from widgetSync, pins
                      from assets icons/pins, tiles cached 7 days in cacheDir/tiles, picture redrawn only when the key changes).
                      StayWidget (`stayCard`: tonight's or the next stay, local-script name/address; tap = driver card),
                      PhraseWidget (`phrases` from SPEAK for Japan trips, one per day; tap = app says it).
                      TaxiWidget (resizes both ways, 3×2 default: `taxi` = store `drv`, places shown with driverSheet (`driverRecent`,
                      newest first, max 8); rows that fit the height; tap = DriverCard, a dialog activity over the home screen).
                      Freshness: WidgetTick (15-min inexact RTC alarm armed by `WidgetData.arm` while any widget exists, plus time zone /
                      clock / locale changes) redraws all and refetches stale data: weather >30 min (failures retry after 10 min, last
                      value shown up to 12 h), rate >6 h (retry 15 min). The app refreshes rate, weather and widget data every 10 min while open.
                      Widgets open entries with io.github.mckack.waypoint://open?id=… , ?view=…, ?driver=<stay id> or ?say=<phrase index> (ClockWidget.openApp(c, req, link);
                      handled by nOnAppUrl in native.js → openDetail),
                      App icon looks: activity-aliases .Icon<Look> (only one enabled; MainActivity has no LAUNCHER filter), switched by
                      AppInfo.setIcon from Settings → App icon (`setAppIcon`, store `appIcon`).
                      PhotoChromeClient (set in MainActivity): a photo input (accept image/* only) opens one menu with camera + gallery;
                      other inputs ("File": image/*,application/pdf) open the system file picker (folders, Drive).
                      GoogleAuth (Android Authorization API: Google blocks web sign-in in WebViews). Release key: private/
                      waypoint-release.jks (gitignored; same key forever or updates won't install). Local build needs
                      ANDROID_HOME and WP_KEYSTORE / WP_KEYSTORE_PASS / WP_VERSION_CODE
src/native.js         the web side of the app build (vendor/capacitor-core.js, Capacitor's core with registerPlugin, is loaded by
                      shell.html only when the app injected window.Capacitor; test with the real native-bridge.js + PluginHeaders,
                      not a mock registerPlugin): NATIVE flag, widgetSync(), nSpeak (TextToSpeech plugin, no speechSynthesis
                      in WebView), nSaveFile (Filesystem + Share for backups), nGoogleToken (silent renewal works natively),
                      NMap: a small Leaflet-like adapter over @capacitor/google-maps (vendor/capacitor-google-maps.js, pins
                      icons/pins/*.png from scripts/make-pins.js). The native map is drawn under a transparent WebView (html.nmap).
                      The app is Google-map only when the APK has a Maps SDK key (secret WP_MAPS_KEY → manifest placeholder,
                      AppInfo plugin reports mapsKey); otherwise it falls back to Leaflet + OSM. Bundled tiles are left out of the APK.
                      Maps SDK for Android is free and unlimited; the website keeps Leaflet (Google's web map tiles are billed)
dist/                 build output (gitignored)
private/              real trip files (gitignored): load them in Settings → Data
```

Test locally: `python3 build.py --check && (cd dist && python3 -m http.server 8765)` and open http://127.0.0.1:8765.

## Performance rules (measured Dec 2026: 6x CPU slowdown, 90-entry trip)

- Nothing may run per frame except `slide()` while dragging; move things with `translate`/`opacity` only. Don't measure (offsetHeight, getBoundingClientRect, getComputedStyle) during a drag: `measure()` keeps the sizes.
- Don't set custom properties on the root or the drawer for movement: they restyle everything below. No endless animations in lists (spinners), no backdrop-filter or full-screen CSS blur in the app.
- Date formatters are kept (`dtf`), `wallToIso` and `jpUnits` too. `model()` is worked out once inside `render()` (`modelHold`). Read-only store reads that happen often use `store.peek` (never change what it returns).
- `renderPanel` on the same page swaps only the children whose HTML changed (`patchKids`, pages in `PATCHED`; not pages with form controls). Cards below the screen use `content-visibility:auto`.
- touchmove listeners that may cancel a scroll go through `moveListener`, so scrolling doesn't wait for script when it can't be a drag.
- Anything that `render()` retries (weather, rate, guide) needs a pause after a failure, or being offline becomes a loop.
- `NMap.setMarkers` / `setUser` skip the native call when nothing changed.
- src/perf.js: Settings → Smoothness records 20 s on the phone (Android FrameMetrics via `AppInfo.frames`, long animation frames), store `perf`, "Copy result". Browser traces can't show what the native map costs.

## Architecture notes

- One IIFE-style script; `V.<view>` functions return HTML strings; `render()` swaps `#main`. Views: map (tab name "Today": map + panel with `overviewHTML`), plan (Itinerary), guide, local, money, settings. `#today` redirects to `#map`. Hash routing (`TITLES` lists valid views). Local sub-tabs: speak, learn (Japan only), help, customs, sizes (Japan only), fares.
- Events: one delegated click handler. Any new `data-*` action must be added to the `ACT` selector string.
- Bottom sheets: `#sheet`, `#ai`, `#mapdlg`, and the photo viewer `#photo` (`<dialog>`). `attachSheetDrag` gives drag/flick-to-close and adds `html.lock` to stop background scroll.
- Desktop (≥900px): nav becomes a left rail (`--rail`); on the map the panel docks left (`--side`, no snapping) and the map fills the rest. `desk()` in map.js.
- Empty device: `blank()` shows only the welcome screen (Continue with Google first, then Plan a new trip / Import a trip), no header or nav. DEFAULT_TRIP is neutral (UTC, EUR); its id stays `japan-2026` for the Claude db path.
- Rows of chips/tabs (`.chips`, `.qrow`) get ‹ › arrows when they overflow (`hsEnhance`, MutationObserver); buttons in `.btns` share the row.
- Header, footer and FAB hide on scroll down and reveal on scroll up (`html.barsoff`).
- Theme: oklch tokens with `light-dark()`, a per-trip hue (`--h`), glass only on chrome (header, nav), Material 3 style tonal surfaces, system font.
- Times are stored as ISO with offset; `wallToIso` / `isoToWall`; airport time zones come from `AIRPORTS`.
- Reading documents: `docText(file, blob)` = PDF text (`pdfText`, pdf.js), text files, or on-device OCR (`nOcr` → AppInfo.ocr, ML Kit via Play services,
  Latin or Japanese model, `com.google.mlkit.vision.DEPENDENCIES` ocr,ocr_ja). Scans and receipts send that text to a text model first (free text models
  are far more reliable than free vision models), then fall back to the picture.
- Expenses: entries with cat `expense` (amount, cur = trip or home currency, date, kind). Money tab lists them with totals in both currencies; the add sheet has Photo (camera or gallery) and File (PDF or image; PDFs go through `downscale` → `pdfPage`); "Receipt photo" (or the (+) photo choice "A receipt") reads the total with `visionJSON`, then opens the editor prefilled with the photo attached (`edPreset`).
- Prices: `price()` and any trip-currency amount in text (`moneyRegex`) show the local amount; tapping one opens a popover with the home-currency value. No global currency toggle (it made pages jump). `rate()` = live ECB rate from Frankfurter (store `fx`, refreshed at most daily) unless `trip.rateManual`.
- Japanese text anywhere (outside buttons, inputs, the flashcards) is split into words (`jpUnits`: Intl.Segmenter + okurigana merge) and made tappable: phrasebook/kanji deck first, then Jotoba (jotoba.de, keyless, CORS ok; cached in store `jd`); multi-kanji words list each kanji as a chip.
- Less noise: secondary explanations go in `info()` (i) buttons next to headings instead of `.sub`/`.fine` text. Keep `.fine` for attribution and in-sheet instructions.
- Flashcards keep a fixed size: answer lines live in a fixed-height `.ans`, all three choices stay (others dimmed), the Next row is reserved with visibility:hidden.
- Flashcards: three choices, Web Audio ding/fail tones, score per card in localStorage (`fc:<deck>`); a miss sets -1 so it comes back first.
  Game layer: combo counter (tiers at 2/5/10/25/50/100, capped at 100; badge wobbles and shakes harder per tier), rising pitch, milestone fanfare
  and confetti (`FC_MILES`), points and levels, daily streak and best combo in store `fc:game`, vibration (VIBRATE permission); a right answer auto-advances after 1.5 s.
- Speech: `speak(text)` (nSpeak in the app). Lines to show someone (driver card, food card) use `sayLine()` with a listen button (`data-jsay`); the driver card also has "Say it all" (name and address). Opening a word's breakdown (`jwPop`) says the word; phrasebook tokens say themselves. The taxi widget's DriverCard has its own "Say it" (Android TextToSpeech, `lang` from `drv`).
- Phrasebook token format: `written|kana as spoken|romaji|literal` joined by `;`, `○○` marks a slot. Optional 5th field: fast-speech variants `jp|kana|romaji|note` joined by `;;`.

## Map home view (src/map.js)

- Changing page: `pageSwap(snap, render)` drops the drawer away (.16 s), puts the new page in and slides it back up; the snap is worked out then (a place opened from a page sets mSel just after). `dragging()` drops a drag older than 0.9 s whose finger-up never came, so content is never held back.
- Every view is a page in the drawer: the map is made once (render() keeps #mpanel), pages open the drawer, #map brings it back open or closed as it was there (`route()`). History: dialogs push `{wp:'dlg'}`, an open place `{wp:'place'}` (`placeState`); a place opened from a page is one entry, so Back returns to the page. In the app, `mapTouchArea()` tells the patched maps plugin (setTouchArea) where the map is visible, so touches on the drawer and bars scroll natively.
- Layout: full-screen map; one pill at the top (`.tripbar`: flag = Your trips, place + time + weather, settings), the search box below it; bottom right from below: the Travel Agent (`#aib`), the filter button (`#mfb`, menu `#mmenu` = `menuHTML`: what to show with counts, fit the trip, map style, drawer) and centre on me; a draggable panel (`#mpanel`, two states, `closed` or `open`, in `mSnap`, stored for the map view only; open = the whole page; no heights in between, owner's rule; anything about the map closes it: `mapShow()`, `selectPlace(pl, fly, show)`, picking a route; `mapPad()` keeps the map from shifting when it opens) that shows `overviewHTML()` or the selected place (`placeCardHTML`). `--ph` (panel height) positions the side buttons and attribution. The panel can be hidden: `closed` on phones (a strip above the nav, "Show <page or place>"; tap, drag or the current tab opens it) and `html.mhide` + store `mSideHide` on desktop; the menu's `data-mhide` row toggles both (`togglePanel`, `applySide`). `render(true)` on this view only refreshes markers and the panel, so the Leaflet map survives data updates.
- Japan: `jpAddr()` text goes to GSI address search (`gsi()`, msearch.gsi.go.jp, free, no key; rejects hits in another town; 番/号 = exact, else approx) before Nominatim, in `autoLocate` and search (GSI hit listed first; English address by reverse lookup). Photon drops `lang=en` for Japanese queries. Map style (`data-mstyle` in the filter menu, store `mapStyle`, Japan trips only) uses GSI 地理院タイル (Japanese labels); credit 出典：国土地理院.
- Map engines: Google's native map in the app (NMap); OMap (offline.js) when offline with a saved map; otherwise Leaflet with `wpTiles()` (OpenStreetMap standard tiles; GSI for the jp style). CARTO's online basemaps need a key, so don't use them; OSM tiles must not be prefetched (use OpenFreeMap for offline).
- Discover (src/discover.js, nav tab; the Narita guide is view `narita`, linked from Discover on Japan trips; old #guide redirects).
- Directions (`routeTo`, `mRoute`): Transit / Walk / Drive from you (or the current stay). Transit: Transitous (api.transitous.org/api/v5/plan, keyless, CORS, covers Japan; legGeometry polyline precision 6), up to 4 itineraries with coloured legs and steps. Walk/drive: OSRM on routing.openstreetmap.de (profiles routed-foot / routed-car). Leaflet polylines or `NMap.setRoute(segs)`. "Step by step" opens Google Maps. No free keyless traffic data; ODPT train status is keyless only for Toei (JR/Metro need a key).
- Shared files: a PDF or image shared to the app is copied to cacheDir/shared by MainActivity → ://sharefile?path=… → `sharedFile` → `handlePhoto`.
- Shared places (Android share sheet, "Add to Waypoint"): MainActivity turns ACTION_SEND text into io.github.mckack.waypoint://share?text=…; `readText` sends map links to `sharedPlace()`, which reads name/address lines and the link, `AppInfo.resolve` follows maps.app.goo.gl natively (skips EU consent via `continue`, else reads `center=` from the page), `gmapsLL` takes !3d!4d / @lat,lng / q=; then `tapPick` with the name. No coordinates: the name goes into search.
- Tapping the map (`tapPick`): a Google POI (app map) is used as is; otherwise the nearest named OSM POI within ~30 px (Nominatim reverse `layer=poi,…`); nothing there closes the open place or drops a pin. Long-press drops a pin.
- Place photos (`placeImage`, `imgBlock`): OSM extratags image / wikipedia / wikidata (P18), else a Wikipedia geosearch hit within 150 m whose title matches the name (en, then trip language with the local name); free images only, credited, cached in store `pimg` 30 days.
- As the drawer grows, `panelChrome(h)` sets `html.mside-off` (side buttons fade once they'd reach the search bar) and `html.msearch-off` (search bar slides up once covered). Nav space comes from `navSpace()` (layout size, not position, since the nav hides on scroll).
- Glass look for the drawer, search bar, nav, chips and buttons (app): no map picture (too delayed). Four soft colour spots (views.css, `html.nmap`). For the drawer,
  search bar and nav they're a tiny canvas (`.gl>canvas`, 1/8 size, drawn once per theme by `glassDraw`, repeats every 320 px) stretched and slid by the GPU. It follows the map:
  the patched plugin sends `wpCam` about 10 times a second while the camera moves, `glassMove` animates between samples (Web Animations, compositor only). Never per frame in script,
  never on scroll (owner's rule). Switch: Settings → Smoothness, store `glassMove`. `.lg` = the floating buttons and pills with it: `.gl` inside plus a lit rim (`::after`); each shows its own part of one pattern.
- Frosted map (app): a WebView can't blur the native map under it, so while #sheet or #ai is open `mShot` fades in `#mshot`: a small JPEG from `wpSnapshot` (added to the maps plugin by
  patch-maps.js), blurred once on a small canvas, no live blur (`dialog::backdrop` has none in the app). A failure is stored in `mshotErr` and shown in Settings (offline map card).
- Resting map (app, patch-maps.js, setting `mapRest`): about 1 s after the map settles and has drawn everything, its renderer is paused; the last frame stays as a still picture. A touch,
  a camera change or `NMap.wake()` (called by `ready()` before every change) resumes it. The plugin asks the page once per gesture who gets the touch, not once per touch event.
- Drawer performance: the panel is always full height and slides with the CSS `translate` property (`slide(h)`), moves are applied once per animation frame, side buttons move by `translate` too; content gets bottom padding for the off-screen part. `renderPanel` waits while `mDrag` (a redraw under the finger cancels the touch) and skips identical HTML.
- The drawer drags from its content too (touch on `#mpbody`): mode decided after 8 px; drag when going up and not full, or down while scrolled to the top. In the app (`html.nmap`) the content is scrolled in JS with a glide: the Google Maps plugin takes every WebView touch first (isMapInFocus round trip) and the WebView's own scroll fails. A short swipe (>36 px) moves one snap that way; snap speed is the recent finger speed.
- Itinerary travel times (`tlegPairs`, `tlegHTML`, `tlegFill` in map.js): between timed stops of a day (the stay you're in → first plan, then plan → plan),
  walk under 1.2 km (OSRM) else Transitous with arriveBy (same weekday/time in the coming week: it only has current timetables) → "35 min by Ginza · leave by 09:20";
  store `tleg` 7 days, fetched one at a time after the page draws; the row links to Google Maps directions.
- Google Maps saved places (entry.js `gmImport`, Settings → Data): a Takeout zip (`unzip`: central directory + DecompressionStream), a list CSV or "Saved Places.json";
  pick lists, coordinates from the URL (`gmapsLL`, also /maps/search/lat,lng) else Photon near `tripCentre()`; places over 1,000 km from the trip are dropped; then `bulkSheet`.
- Booking emails: `flightLegs(t)` reads every flight leg in a paste (number, airport pair or codes, times, `dateIn` dates, +1 days) → `bulkSheet` when 2 or more.
- Search phrases (`parseQ`): "near me"/"nearby" (1.2 km around you, else 3 km), "open now" and kinds of place (`QKINDS`: ramen, café, konbini, pharmacy, ATM, toilets, …) go to Overpass (`overpass()`, servers in `OVP` with fallback, last good one in store `ovp`); `hoursNow()` reads simple opening_hours (days, spans, overnight, off, 24/7; else unknown). Hours show in rows and as a chip on the place card.
- Search as you type: Photon (photon.komoot.io, OSM data; Nominatim's policy forbids autocomplete), debounced 280 ms, biased to the origin, then sorted purely by distance from the user (if located in the last 15 min) or the map centre. No hits: tries the first 3, 2, then 1 words (`shorter`) and says which it used.
- On selection, Nominatim `lookup` (via `osm()`, ≤1 request/s) fills the full English address and the local-script name and address for the driver card. Long-press (contextmenu) drops a pin and reverse-geocodes it.
- Placing entries: `autoLocate()` geocodes stays, plans and places that have an address but no `lat`/`lng` (once per session; failures remembered in store `geofail`), marking `geo: 'auto'` or `'approx'`. Geocoding asks Photon first (`photon1`, biased to `tripCentre()`, hits over 1,000 km away ignored), Nominatim only after (its 1 request/s queue was the bottleneck); "Find address" does the same, then one Nominatim `lookup` for the full address. Entries without an address are listed under "Not on the map yet"; tapping one sets `mFor` so the next search result or map tap can be used as its spot (`geo: 'set'`). "Move the pin" does the same for placed entries.
- Back after 30 min (`cameBack`, store `away`): zooms the map in on you and closes the drawer; not when opened through any link or widget (`nLinkAt`; every widget sends at least ://open), never asks for permission (`locAllowed`, AppInfo.info `loc`), and stops if the screen was touched or a dialog is open (then only the map behind it moves).
- First view frames the pins within 1,000 km of the current or next stay (`nearby()`), so stopovers don't zoom out to the world.
- Blank start: "Plan a new trip" (`planTripSheet`/`createTrip` in trips.js: name, city, time zone, currencies; rate from api.frankfurter.dev, free ECB rates) or "Import a trip".
- Places of interest (one type, star icon; formerly places to visit + favourites): every `place` entry, plus any other entry starred with `fav: true` (`isSaved`). Map filter "Places" (`fav`). Starring a place that isn't in the trip creates a place with `src: 'fav'`; unstarring deletes that, unflags a starred booking, and asks before removing a place entry that existed before.
- Add to trip: any trip on the device (open trip preselected), as a place, a dated plan or a stay (check-in 15:00, check-out 11:00, trip time zone).
- The Guide links to Narita on this map (`mapFlyTo`); it no longer has its own map.

## Running inside Claude (current host)

The original artifact uses `window.claude.use(...)` capabilities, which resolve to null outside Claude, so every feature must degrade gracefully:
- `db`: trip doc `trips/japan-2026`, collections `trips/japan-2026/items` and `trips/japan-2026/people`, `checks/nrt-t1-arrival`. Without it the app uses localStorage.
- `mcp`: Google Calendar (list/create/update/delete_event) for two-way calendar sync; Parallel Search `web_search` for address lookup.
- `sample`: Claude inference for ticket-scan extraction, address lookup and the "Claude" assistant provider.
- `assets`: photo uploads for scans.

Standalone replacements (`inClaude` is false):
- Storage: localStorage. Trip files / backups (`*.waypoint.json`, `{waypoint:1, trip, people, items, library, prefs}`: the open trip at the top, other trips in `library`, prefs = checks, fc:*, theme, cur, keepPhoto, mapStyle; never AI keys, chats or photos) in Settings → Data for backup and moving between phones; on phones Save uses the share sheet. Loading one replaces trip, travellers and entries (on-device photos are kept by entry id).
- Photos: IndexedDB (`waypoint` / `photos`), stored as `{id, local:true}`; not included in trip files.
- Address lookup: OpenStreetMap Nominatim (`findAddressOSM`, ≤1 request/s, attribution shown); local-script address from a second `lookup` call in the trip language.
- Google (src/google.js): sign-in through Android's Authorization API (GoogleAuth plugin); the web GIS flow, client ID override and web map key are gone. Project waypoint-313305. Scopes: drive.appdata (one file `waypoint.json` in appDataFolder = backupData() + `tomb` + calendar/list ids), calendar.app.created (a "Waypoko" calendar, renamed from "Waypoint" on sync; events carry `extendedProperties.private.wp` = entry id), tasks (the "Waypoko" list, old "Waypoint" list found and renamed), plus the optional calendar.events + calendar.calendarlist.readonly for gmerge.js. Merge: per entry/traveller by `updated`, trip settings by `trip.updated`; deletions are tombstones in store `tomb` (`tombAdd`, kept 90 days; `untomb` on import). Link fields on items: gev/gevu/gcalh, gtask/gtu/gtaskh, noCal (event deleted in Google). Plans edited in Google update the entry; events/tasks made in Google become plans/to-dos in the open trip. Tokens last 1 h and can't refresh silently, so after that "Sync now" reconnects. Sync is batched: 20 s after the last change and at least 60 s apart (`gSchedule`), at once when the app goes to the background with changes pending, on open and every 5 min. `gApi` retries 429/5xx/rate-limit 403s with back-off (then pauses sync 2 to 30 min); Calendar and Tasks fail separately from the Drive backup (`G.partOff`); an entry Google rejects (400) is skipped and named (`gSkip`), not retried until it changes. Background failures don't toast.
- Not yet: photo text extraction (needs a model; QR decoding works offline). Shared trips with other people: src/share.js (Nostr relays, no accounts). Photos are not shared.

## Travel Agent (AI assistant, src/assist.js)

Providers, all chosen to be allowed under each provider's terms:
- `openrouter` (default outside Claude): OAuth PKCE sign-in giving a user-owned key; lists free models with tool support. The website uses its own URL as the callback; the Android app uses `or.html` on the website, which hands the code back via `io.github.mckack.waypoint://openrouter?code=` (intent filter on MainActivity, Capacitor App plugin `appUrlOpen` / `getLaunchUrl` in `nOnAppUrl`); the app keeps the PKCE verifier.
- Removed: the on-device model (Qwen2.5 0.5B via transformers.js) failed on phones and was too weak for tool use; its cached files are deleted once on upgrade.
- `byok`: user's own key, OpenAI-compatible or Anthropic (browser header `anthropic-dangerous-direct-browser-access`).
- `claude`: only inside Claude, through `sample`.
Tools: find_entries (lines start with [id]), find_phrases, convert_currency, propose_todo, propose_booking, propose_stay, propose_flight (with codes), propose_place, propose_edit, mark_done, show_on_map, set_location. No model (not set up, or every model failed): `localAnswer` answers from the trip with the same tools by simple rules (currency, phrasebook, flights/stays ahead, today/tomorrow, keyword search, else the snapshot) and says it came without the AI. Everything that changes data waits for the user: cards in `AI.pending` (new entries, or `{act: edit|done|map|loc, ref}`), applied by `aiApply`.
Deliberately excluded: Claude.ai subscription login or OAuth tokens (Anthropic terms forbid third-party apps using them), ChatGPT plan sign-in (loopback-only redirect: a possible desktop build later), OpenCode Zen (terms limit it to own internal use).
Keys and chats stay in localStorage only, never synced.

## Rules

- Never commit secrets. Credit map data (OpenStreetMap, OpenFreeMap/OpenMapTiles, GSI) wherever a map is shown.
- Personal repo only (McKack). Don't use SÁL / salnorth-org repos for this.
- The repo and site are public. Never commit personal data: names, booking codes, ticket or e-ticket numbers, hotel bookings. Real trip data lives in trip files (private/ is gitignored). Don't hardcode a hotel or flight in GUIDE either; derive it from the trip's entries (see `hotelStay()`).
- Owner's preferences: evidence-tiered answers; don't run tests after every small change, only for structural changes or when something errors; terminal steps one at a time when debugging.
- UI copy: plain, short, sentence case. All numbered examples (counters etc.) run 1 to 3.

## Testing

Playwright with Chromium headless at 390×844 (iPhone-sized), loading dist/ from a local http server, checking `pageerror` and screenshots. Load a trip file from private/ via `input[data-importfile]` to test with real data. To run the app's native paths (NATIVE, NMap) in the browser: serve an empty vendor/capacitor-core.js via page.route, and in addInitScript set window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: name => Proxy of async methods } (AppInfo.info → { mapsKey: true }) and window.capacitorCapacitorGoogleMaps = { GoogleMap: { create: async () => Proxy of async methods } }. Browser-only tests miss app-only crashes. A mock OpenAI-compatible SSE server on 127.0.0.1 was used to test the assistant's tool loop.

## Open ideas (not started)

- Test the OpenRouter sign-in relay (or.html → app) on a phone.
- iPhone build and widgets (needs a Mac with Xcode).
- Standalone replacements for db / calendar / geocoding (see above).
