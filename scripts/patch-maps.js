// Adds two things @capacitor/google-maps doesn't pass on, on Android: taps on Google's own place icons (POIs)
// and long presses. Both arrive in the web app as onMapClick events, with `poi: {name, placeId}` or `longPress: true`.
// Runs after npm install (postinstall); safe to run twice.
const fs = require('fs'), path = require('path');
const f = path.join(__dirname, '../node_modules/@capacitor/google-maps/android/src/main/java/com/capacitorjs/plugins/googlemaps/CapacitorGoogleMap.kt');
if (!fs.existsSync(f)) process.exit(0);
let s = fs.readFileSync(f, 'utf8');
if (s.includes('onPoiClick')) process.exit(0);
const rep = (a, b) => { if (!s.includes(a)) { console.error('patch-maps: not found: ' + a.slice(0, 60)); process.exit(1); } s = s.replace(a, b); };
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
