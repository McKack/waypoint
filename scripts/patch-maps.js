// Patches @capacitor/google-maps on Android. Runs after npm install (postinstall); safe to run twice.
// 1. Taps on Google's own place icons (POIs) and long presses: both arrive in the web app as onMapClick events,
//    with `poi: {name, placeId}` or `longPress: true`.
// 2. setTouchArea({top, bottom, left, right} in CSS px, or {all: true}): the plugin normally takes every touch on the
//    page, asks the page whether the map is under the finger and hands the touch back later, which breaks the
//    WebView's own scrolling. With a touch area set, a gesture that starts outside it goes straight to the page.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../node_modules/@capacitor/google-maps/android/src/main/java/com/capacitorjs/plugins/googlemaps/');
if (!fs.existsSync(dir)) process.exit(0);
let s, f;
const rep = (a, b) => { if (!s.includes(a)) { console.error('patch-maps: not found: ' + a.slice(0, 60)); process.exit(1); } s = s.replace(a, b); };
f = dir + 'CapacitorGoogleMap.kt'; s = fs.readFileSync(f, 'utf8');
if (!s.includes('onPoiClick')) {
rep('        OnMapClickListener,\n', '        OnMapClickListener,\n        OnPoiClickListener,\n        OnMapLongClickListener,\n');
rep('this@CapacitorGoogleMap.googleMap?.setOnMapClickListener(this@CapacitorGoogleMap)',
  'this@CapacitorGoogleMap.googleMap?.setOnMapClickListener(this@CapacitorGoogleMap)\n            this@CapacitorGoogleMap.googleMap?.setOnPoiClickListener(this@CapacitorGoogleMap)\n            this@CapacitorGoogleMap.googleMap?.setOnMapLongClickListener(this@CapacitorGoogleMap)');
rep('    override fun onMarkerClick(marker: Marker): Boolean {', `    override fun onPoiClick(poi: PointOfInterest) {
        val data = JSObject()
        data.put("mapId", this@CapacitorGoogleMap.id)
        data.put("latitude", poi.latLng.latitude)
        data.put("longitude", poi.latLng.longitude)
        val p = JSObject()
        p.put("name", poi.name)
        p.put("placeId", poi.placeId)
        data.put("poi", p)
        delegate.notify("onMapClick", data)
    }

    override fun onMapLongClick(point: LatLng) {
        val data = JSObject()
        data.put("mapId", this@CapacitorGoogleMap.id)
        data.put("latitude", point.latitude)
        data.put("longitude", point.longitude)
        data.put("longPress", true)
        delegate.notify("onMapClick", data)
    }

    override fun onMarkerClick(marker: Marker): Boolean {`);
fs.writeFileSync(f, s);
console.log('patch-maps: POI taps and long presses added');
}

f = dir + 'CapacitorGoogleMapsPlugin.kt'; s = fs.readFileSync(f, 'utf8');
if (!s.includes('setTouchArea')) {
  rep('                    override fun onTouch(v: View?, event: MotionEvent?): Boolean {\n                        if (event != null) {\n',
    '                    override fun onTouch(v: View?, event: MotionEvent?): Boolean {\n                        if (event != null) {\n' +
    '                            if (event.actionMasked == MotionEvent.ACTION_DOWN) wpPass = wpArea != null && !wpArea!!.contains(event.x, event.y)\n' +
    '                            if (wpPass && event.source != -1) return v?.onTouchEvent(event) ?: true\n');
  rep('    @PluginMethod\n    fun enableTouch(call: PluginCall) {', `    private var wpArea: RectF? = null
    private var wpPass = false

    @PluginMethod
    fun setTouchArea(call: PluginCall) {
        if (call.getBoolean("all", false) == true) { wpArea = null; call.resolve(); return }
        val d = bridge.webView.resources.displayMetrics.density
        wpArea = RectF(((call.getFloat("left") ?: 0f) * d), ((call.getFloat("top") ?: 0f) * d), ((call.getFloat("right") ?: 0f) * d), ((call.getFloat("bottom") ?: 0f) * d))
        call.resolve()
    }

    @PluginMethod
    fun enableTouch(call: PluginCall) {`);
  fs.writeFileSync(f, s);
  console.log('patch-maps: setTouchArea added');
}

// 3. wpSnapshot({id, scale}): a small JPEG of the map (base64), for the web app's frosted glass and blur over the
//    native map (the WebView can't blur what's drawn beneath it).
f = dir + 'CapacitorGoogleMap.kt'; s = fs.readFileSync(f, 'utf8');
if (!s.includes('wpSnapshot')) {
  rep('    override fun onMarkerClick(marker: Marker): Boolean {', `    fun wpSnapshot(scale: Int, cb: (String?) -> Unit) {
        val gm = googleMap
        if (gm == null) { cb(null); return }
        gm.snapshot { bmp ->
            if (bmp == null) { cb(null) } else {
                val small = android.graphics.Bitmap.createScaledBitmap(bmp, maxOf(1, bmp.width / scale), maxOf(1, bmp.height / scale), true)
                val out = java.io.ByteArrayOutputStream()
                small.compress(android.graphics.Bitmap.CompressFormat.JPEG, 72, out)
                cb(android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP))
            }
        }
    }

    override fun onMarkerClick(marker: Marker): Boolean {`);
  fs.writeFileSync(f, s);
  f = dir + 'CapacitorGoogleMapsPlugin.kt'; s = fs.readFileSync(f, 'utf8');
  rep('    @PluginMethod\n    fun enableTouch(call: PluginCall) {', `    @PluginMethod
    fun wpSnapshot(call: PluginCall) {
        val map = maps[call.getString("id") ?: ""]
        if (map == null) { call.reject("Map not found"); return }
        val scale = call.getInt("scale") ?: 6
        CoroutineScope(Dispatchers.Main).launch {
            map.wpSnapshot(scale) { d -> if (d == null) call.reject("No snapshot") else { val o = JSObject(); o.put("data", d); call.resolve(o) } }
        }
    }

    @PluginMethod
    fun enableTouch(call: PluginCall) {`);
  fs.writeFileSync(f, s);
  console.log('patch-maps: wpSnapshot added');
}

// 4. A map that rests: wpWake({id}) before the web app changes something on the map, wpRest({id, on}) to switch the feature off.
//    About a second after the map has come to rest, and once everything on it is drawn, its renderer is paused; the last frame
//    stays on the screen as a still picture. A touch, a camera change or wpWake starts it again (the same frame, so no flash).
// 5. Dragging the map: the plugin asks the page about every single touch event ("is the map under this finger?") and waits for
//    the answer. Once per gesture is enough: after the answer to the finger-down, the rest goes straight to the map or the page.
f = dir + 'CapacitorGoogleMap.kt'; s = fs.readFileSync(f, 'utf8');
if (!s.includes('wpWake')) {
  rep('    fun onResume() {\n        mapView.onResume()\n    }', `    private var wpOn = true
    private var wpResting = false
    private var wpFinger = false
    private var wpHost = true
    private var wpGen = 0
    private val wpHandler = android.os.Handler(android.os.Looper.getMainLooper())

    // All of these run on the main thread
    fun wpWake() {
        if (wpResting) { wpResting = false; if (wpHost) mapView.onResume() }
        wpRestSoon()
    }

    fun wpRest(on: Boolean) { wpOn = on; wpWake() }

    fun wpTouch(down: Boolean) { wpFinger = down; wpWake() }

    fun wpDispatch(event: MotionEvent) {
        val b = getMapBounds()
        event.setLocation(event.x - b.left, event.y - b.top)
        mapView.dispatchTouchEvent(event)
    }

    private fun wpRestSoon() {
        val g = ++wpGen
        if (!wpOn || wpResting || wpFinger) return
        wpHandler.postDelayed({
            if (g == wpGen) googleMap?.setOnMapLoadedCallback {
                if (g == wpGen && wpHost && !wpResting) { wpResting = true; mapView.onPause() }
            }
        }, 1000)
    }

    fun onResume() {
        wpHost = true
        wpResting = false
        mapView.onResume()
        wpRestSoon()
    }`);
  rep('    fun onPause() {\n        mapView.onPause()\n    }', `    fun onPause() {
        wpHost = false
        wpGen++
        if (!wpResting) mapView.onPause()
    }`);
  rep('    override fun onCameraIdle() {\n', '    override fun onCameraIdle() {\n        wpRestSoon()\n');
  rep('    override fun onCameraMoveStarted(reason: Int) {\n', '    override fun onCameraMoveStarted(reason: Int) {\n        wpGen++\n');
  rep('        if (gm == null) { cb(null); return }\n', '        if (gm == null) { cb(null); return }\n        wpWake()\n');
  rep('                        mapView.onDestroy()\n                        googleMap = null', '                        wpGen++\n                        mapView.onDestroy()\n                        googleMap = null');
  fs.writeFileSync(f, s);
  f = dir + 'CapacitorGoogleMapsPlugin.kt'; s = fs.readFileSync(f, 'utf8');
  rep(`                                    if (event.action == MotionEvent.ACTION_DOWN) {
                                        if (cachedTouchEvents[id] == null) {
                                            cachedTouchEvents[id] = mutableListOf()
                                        }

                                        cachedTouchEvents[id]?.clear()
                                    }
`, `                                    val act = event.actionMasked
                                    if (act == MotionEvent.ACTION_DOWN) {
                                        val q = cachedTouchEvents.getOrPut(id) { mutableListOf() }
                                        // A tap still waiting for its answer is kept, so a quick double tap arrives whole
                                        if (q.isNotEmpty() && event.eventTime - q.last().eventTime > 600) q.clear()
                                        wpFocus = 0
                                        map.wpTouch(true)
                                    } else if (act == MotionEvent.ACTION_UP || act == MotionEvent.ACTION_CANCEL) {
                                        map.wpTouch(false)
                                    }
                                    if (wpFocus == 1) { map.wpDispatch(MotionEvent.obtain(event)); return true }
                                    if (wpFocus == 2) return v?.onTouchEvent(event) ?: true
`);
  rep('                                    cachedTouchEvents[id]?.add(motionEvent)\n', '                                    cachedTouchEvents[id]?.add(motionEvent)\n                                    if (act != MotionEvent.ACTION_DOWN) return true\n');
  rep(`            val events = cachedTouchEvents[id]
            if (events != null) {
                while(events.isNotEmpty()) {
                    val event = events.first()
                    if (focus) {
                        map.dispatchTouchEvent(event)
                    } else {
                        this.bridge.webView.onTouchEvent(event)
                    }
                    events.removeAt(0)
                }
            }
`, `            CoroutineScope(Dispatchers.Main).launch {
                val events = cachedTouchEvents[id]
                while (events != null && events.isNotEmpty()) {
                    val event = events.removeAt(0)
                    if (focus) map.wpDispatch(event) else bridge.webView.onTouchEvent(event)
                }
                wpFocus = if (focus) 1 else 2
            }
`);
  rep('    private var wpPass = false\n', '    private var wpPass = false\n    private var wpFocus = 0 // this gesture: 0 = asking the page, 1 = the map\'s, 2 = the page\'s\n');
  rep('    @PluginMethod\n    fun wpSnapshot(call: PluginCall) {', `    @PluginMethod
    fun wpWake(call: PluginCall) {
        CoroutineScope(Dispatchers.Main).launch { maps[call.getString("id") ?: ""]?.wpWake(); call.resolve() }
    }

    @PluginMethod
    fun wpRest(call: PluginCall) {
        CoroutineScope(Dispatchers.Main).launch { maps[call.getString("id") ?: ""]?.wpRest(call.getBoolean("on", true) != false); call.resolve() }
    }

    @PluginMethod
    fun wpSnapshot(call: PluginCall) {`);
  fs.writeFileSync(f, s);
  console.log('patch-maps: resting map and one question per gesture added');
}

// 6. wpCam: while the map moves, its position about ten times a second, so the page's glass can slide along with it. Goes nowhere
//    when the page isn't listening.
f = dir + 'CapacitorGoogleMap.kt'; s = fs.readFileSync(f, 'utf8');
if (!s.includes('wpCam')) {
  rep('    override fun onCameraMove() {\n', `    private var wpCamAt = 0L

    override fun onCameraMove() {
        val t = android.os.SystemClock.uptimeMillis()
        if (t - wpCamAt >= 95) {
            wpCamAt = t
            googleMap?.cameraPosition?.let {
                val data = JSObject()
                data.put("mapId", this@CapacitorGoogleMap.id)
                data.put("latitude", it.target.latitude)
                data.put("longitude", it.target.longitude)
                data.put("zoom", it.zoom)
                delegate.notify("wpCam", data)
            }
        }
`);
  fs.writeFileSync(f, s);
  console.log('patch-maps: camera samples added');
}
