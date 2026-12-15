# Waypoint

A personal travel app (PWA). It started as a Narita T1 arrival guide for a Japan trip and grew into a general trip app. It runs as a free standalone web app (GitHub Pages, repo McKack/waypoint) and can still run as a Claude artifact; possibly native later. It must stay free to run: no paid APIs.

## Layout

```
build.py              builds dist/ (index.html + static assets). `python3 build.py --check` also runs node --check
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
src/assist.js         AI assistant
src/google.js         Google sign-in, Drive app-data backup, "Waypoint" calendar and task list sync (web version)
                      (trips.js, map.js, assist.js, google.js are inserted by build.py before the `// ============ BOOT ============` marker)
src/app.css, views.css styles (concatenated)
vendor/               Leaflet 1.9.4, jsQR 1.4.0, qrcode-generator 1.4.4 (vendored: no CDNs except transformers.js and Google's own sign-in script)
tiles/{z}/{x}/{y}.webp offline Carto Voyager @2x tiles, Tokyo/Narita, zoom 10–16 (+ Narita overlay)
icons/, manifest.webmanifest, sw.js   PWA (sw.js only registers when not inside an iframe; bump its cache name on releases;
                      only / and index.html are cached as the offline app page)
privacy.html, terms.html              static pages for Google's OAuth branding (linked from the welcome screen and Settings → Google);
                      keep them in step when the app starts sending data somewhere new. icons/google-logo-120.png = consent-screen logo
.github/workflows/pages.yml           builds and deploys dist/ to GitHub Pages on push to main
dist/                 build output (gitignored)
private/              real trip files (gitignored): load them in Settings → Data
```

Test locally: `python3 build.py --check && (cd dist && python3 -m http.server 8765)` and open http://127.0.0.1:8765.

## Architecture notes

- One IIFE-style script; `V.<view>` functions return HTML strings; `render()` swaps `#main`. Views: map (home: map + panel; `overviewHTML` is the old Today content), plan (Itinerary), guide, local, money, settings. `#today` redirects to `#map`. Hash routing (`TITLES` lists valid views). Local sub-tabs: speak, learn (Japan only), help, customs, sizes (Japan only), fares.
- Events: one delegated click handler. Any new `data-*` action must be added to the `ACT` selector string.
- Bottom sheets: `#sheet`, `#ai`, `#mapdlg` (`<dialog>`). `attachSheetDrag` gives drag/flick-to-close and adds `html.lock` to stop background scroll.
- Desktop (≥900px): nav becomes a left rail (`--rail`); on the map the panel docks left (`--side`, no snapping) and the map fills the rest. `desk()` in map.js.
- Empty device: `blank()` shows only the welcome screen (Plan a new trip / Import a trip / Restore from Google Drive), no header or nav. DEFAULT_TRIP is neutral (UTC, EUR); its id stays `japan-2026` for the Claude db path.
- Rows of chips/tabs (`.chips`, `.mchips`, `.qrow`) get ‹ › arrows when they overflow (`hsEnhance`, MutationObserver); buttons in `.btns` share the row.
- Header, footer and FAB hide on scroll down and reveal on scroll up (`html.barsoff`).
- Theme: oklch tokens with `light-dark()`, a per-trip hue (`--h`), glass only on chrome (header, nav), Material 3 style tonal surfaces, system font.
- Times are stored as ISO with offset; `wallToIso` / `isoToWall`; airport time zones come from `AIRPORTS`.
- Prices: `price()` and any trip-currency amount in text (`moneyRegex`) show the local amount; tapping one opens a popover with the home-currency value. No global currency toggle (it made pages jump). `rate()` = live ECB rate from Frankfurter (store `fx`, refreshed at most daily) unless `trip.rateManual`.
- Japanese text anywhere (outside buttons, inputs, the flashcards) is split into words (`jpUnits`: Intl.Segmenter + okurigana merge) and made tappable: phrasebook/kanji deck first, then Jotoba (jotoba.de, keyless, CORS ok; cached in store `jd`); multi-kanji words list each kanji as a chip.
- Less noise: secondary explanations go in `info()` (i) buttons next to headings instead of `.sub`/`.fine` text. Keep `.fine` for attribution and in-sheet instructions.
- Flashcards keep a fixed size: answer lines live in a fixed-height `.ans`, all three choices stay (others dimmed), the Next row is reserved with visibility:hidden.
- Flashcards: three choices, Web Audio ding/fail tones, score per card in localStorage (`fc:<deck>`); a miss sets -1 so it comes back first.
- Phrasebook token format: `written|kana as spoken|romaji|literal` joined by `;`, `○○` marks a slot. Optional 5th field: fast-speech variants `jp|kana|romaji|note` joined by `;;`.

## Map home view (src/map.js)

- Layout: full-screen Leaflet map; search box and filter chips (All, Today, Stays, Plans, Places, Favourites) on top; a draggable panel (`#mpanel`, snaps peek / half / full, stored in `mSnap`) that shows `overviewHTML()` or the selected place (`placeCardHTML`). `--ph` (panel height) positions the side buttons and attribution. The panel can be hidden: a `hidden` snap on phones (drag below peek; tap the "Show trip" handle to restore) and `html.mhide` + store `mSideHide` on desktop; the `data-mhide` side button toggles both (`togglePanel`, `applySide`). `render(true)` on this view only refreshes markers and the panel, so the Leaflet map survives data updates.
- Japan: `jpAddr()` text goes to GSI address search (`gsi()`, msearch.gsi.go.jp, free, no key; rejects hits in another town; 番/号 = exact, else approx) before Nominatim, in `autoLocate` and search (GSI hit listed first; English address by reverse lookup). Photon drops `lang=en` for Japanese queries. Map style toggle (`data-mstyle`, store `mapStyle`, Japan trips only) uses GSI 地理院タイル (Japanese labels); credit 出典：国土地理院.
- Google map style (`mapStyles()`: std, jp in Japan, google when a key is set): Map Tiles API 2D roadmap tiles (`gTileSession`, session in store `g:tiles`, key in `GOOGLE_MAPS_KEY` or store `g:mapkey`, set in Settings → Google). Policy: Google Maps logo (icons/google-maps.svg, official asset) bottom-left and the viewport copyright (`gCopyright`) in the attribution; no caching or prefetching of Google tiles. Needs billing on the project; `scripts/google-setup.sh` (run in Cloud Shell) makes a site-locked key.
- Tiles: `wpTiles()` tries the bundled tiles (z10–17, CARTO Voyager, downloaded earlier) then OpenStreetMap's standard tiles online, then a blank tile. CARTO's online basemaps now return "API key required" watermarks, so don't use them.
- Search as you type: Photon (photon.komoot.io, OSM data; Nominatim's policy forbids autocomplete), debounced 280 ms, biased to the origin, then sorted purely by distance from the user (if located in the last 15 min) or the map centre.
- On selection, Nominatim `lookup` (via `osm()`, ≤1 request/s) fills the full English address and the local-script name and address for the driver card. Long-press (contextmenu) drops a pin and reverse-geocodes it.
- Placing entries: `autoLocate()` geocodes stays, plans and places that have an address but no `lat`/`lng` (once per session; failures remembered in store `geofail`), marking `geo: 'auto'` or `'approx'`. Entries without an address are listed under "Not on the map yet"; tapping one sets `mFor` so the next search result or map tap can be used as its spot (`geo: 'set'`). "Move the pin" does the same for placed entries.
- First view frames the pins within 1,000 km of the current or next stay (`nearby()`), so stopovers don't zoom out to the world.
- Blank start: "Plan a new trip" (`planTripSheet`/`createTrip` in trips.js: name, city, time zone, currencies; rate from api.frankfurter.dev, free ECB rates) or "Import a trip".
- Favourites are `place` entries with `fav: true`. Starring a place that isn't in the trip creates one with `src: 'fav'`; unstarring deletes it again, but only unflags entries that existed before.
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
- Google (src/google.js): Google Identity Services token client in the browser, no server. Uses the built-in OAuth client ID `GOOGLE_CLIENT_ID` (Web application, origin https://mckack.github.io, project waypoint-313305), so users only sign in; a self-hosted copy can override it in Settings (store `g:client`, button shown only when set). Scopes: drive.appdata (one file `waypoint.json` in appDataFolder = backupData() + `tomb` + calendar/list ids), calendar.app.created (a "Waypoint" calendar; events carry `extendedProperties.private.wp` = entry id), tasks (only the "Waypoint" list). Merge: per entry/traveller by `updated`, trip settings by `trip.updated`; deletions are tombstones in store `tomb` (`tombAdd`, kept 90 days; `untomb` on import). Link fields on items: gev/gevu/gcalh, gtask/gtu/gtaskh, noCal (event deleted in Google). Plans edited in Google update the entry; events/tasks made in Google become plans/to-dos in the open trip. Tokens last 1 h and can't refresh silently, so after that "Sync now" reconnects. Sync runs on open, 4 s after changes (store.set hook), on return to the tab and every 5 min.
- Not yet: photo text extraction (needs a model; QR decoding works offline), cross-device sync.

## AI assistant (src/assist.js)

Providers, all chosen to be allowed under each provider's terms:
- `local` (default): Qwen2.5-0.5B-Instruct (Apache 2.0) via transformers.js 3.8.1 in a Blob worker, WebGPU q4f16 or wasm q4. Download (about 0.5 GB) only after the user confirms the consent card. Retrieval over phrases and entries, no tool use. Not yet tested on a real device.
- `openrouter`: OAuth PKCE sign-in giving a user-owned key; lists free models with tool support. Needs the app hosted at a real URL for the callback.
- `byok`: user's own key, OpenAI-compatible or Anthropic (browser header `anthropic-dangerous-direct-browser-access`).
- `claude`: only inside Claude, through `sample`.
Tools: find_entries, find_phrases, convert_currency, propose_todo, propose_booking, propose_place. Proposals need the user to tap Add.
Deliberately excluded: Claude.ai subscription login or OAuth tokens (Anthropic terms forbid third-party apps using them), ChatGPT plan sign-in (loopback-only redirect: a possible desktop build later), OpenCode Zen (terms limit it to own internal use).
Keys and chats stay in localStorage only, never synced.

## Rules

- Never commit secrets. The Carto key is not in the code; tiles are already downloaded. Use Carto/OSM attribution.
- Personal repo only (McKack). Don't use SÁL / salnorth-org repos for this.
- The hosted site is public. Never commit personal data: names, booking codes, ticket or e-ticket numbers, hotel bookings. Real trip data lives in trip files (private/ is gitignored). Don't hardcode a hotel or flight in GUIDE either; derive it from the trip's entries (see `hotelStay()`).
- Owner's preferences: evidence-tiered answers; don't run tests after every small change, only for structural changes or when something errors; terminal steps one at a time when debugging.
- UI copy: plain, short, sentence case. All numbered examples (counters etc.) run 1 to 3.

## Testing

Playwright with Chromium headless at 390×844 (iPhone-sized), loading dist/ from a local http server, checking `pageerror` and screenshots. Load a trip file from private/ via `input[data-importfile]` to test with real data. A mock OpenAI-compatible SSE server on 127.0.0.1 was used to test the assistant's tool loop.

## Open ideas (not started)

- Test OpenRouter sign-in and the on-device model on a phone.
- Standalone replacements for db / calendar / geocoding (see above).
- Discover tab for Kyoto/Osaka. Offline caching of online map tiles in sw.js.
- Money tab icon follows the trip currency (currently ¥).
