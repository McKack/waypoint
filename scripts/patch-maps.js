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
