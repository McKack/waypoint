// Renders the app icons. Run: node scripts/make-icons.js   (needs Playwright)
// Six looks users can pick in Settings (Android activity-aliases .Icon<Name>); navy is the default and is also used for
// the plain ic_launcher, the splash screens, the website icons and icons/app/<name>.png (previews for the picker).
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..'), res = path.join(root, 'android/app/src/main/res');
// The Travel Agent (src/shell.html symbol #i-agent: a suitcase with a sparkle) on the look's colour. Navy, midnight and
// forest use the app's dark-mode mascot (outlined body); the others a filled body that stands out from the background.
const LOOKS = {
  navy: { l: 'Navy', bg: '#14284b', body: '#14284b', rim: '#9fd3ff', band: '#9fd3ff', eye: '#fff', star: '#9fd3ff' },
  midnight: { l: 'Midnight', bg: '#15161f', body: '#24263a', rim: '#ffc83d', band: '#ffc83d', eye: '#fff', star: '#ffc83d' },
  sunset: { l: 'Sunset', bg: '#ff7a45', body: '#232a6b', band: '#ffe3a3', eye: '#fff', star: '#fff' },
  forest: { l: 'Forest', bg: '#123d33', body: '#123d33', rim: '#d9a441', band: '#d9a441', eye: '#f3e9d2', star: '#d9a441' },
  white: { l: 'White', bg: '#f6f6fb', body: '#3d42d6', band: '#ff7a45', eye: '#fff', star: '#ff7a45' },
  purple: { l: 'Purple', bg: '#7b4ff0', body: '#fff', band: '#ffd23d', eye: '#7b4ff0', star: '#ffd23d' },
};
const art = (o, withBg) => `${withBg ? `<rect width="1024" height="1024" fill="${o.bg}"/>` : ''}
<g transform="translate(512 520) scale(15.5) translate(-25.2 -24.8)">
<path d="M15 15v-3a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3" fill="none" stroke="${o.rim || o.body}" stroke-width="3"/>
<rect x="4" y="15" width="34" height="28" rx="7" fill="${o.body}"/><rect x="4" y="33" width="34" height="4" fill="${o.band}"/>
${o.rim ? `<rect x="4" y="15" width="34" height="28" rx="7" fill="none" stroke="${o.rim}" stroke-width="2.8"/>` : ''}
<circle cx="15" cy="23" r="2.6" fill="${o.eye}"/><circle cx="27" cy="23" r="2.6" fill="${o.eye}"/>
<path d="M18.5 28.2q2.5 2 5 0" fill="none" stroke="${o.eye}" stroke-width="2.4" stroke-linecap="round"/>
<path d="M41 6.5L42.65 10.35L46.5 12L42.65 13.65L41 17.5L39.35 13.65L35.5 12L39.35 10.35z" fill="${o.star}"/></g>`;
const svg = (inner, { rx, view = '0 0 1024 1024', size = 1024 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${size}" height="${size}">${rx != null ? `<clipPath id="c"><rect x="${view.split(' ')[0]}" y="${view.split(' ')[1]}" width="${view.split(' ')[2]}" height="${view.split(' ')[3]}" rx="${rx}"/></clipPath><g clip-path="url(#c)">${inner}</g>` : inner}</svg>`;
const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const shot = async (markup, w, h, out, round) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;${round ? 'border-radius:50%;overflow:hidden' : ''}">${markup}</div></body>`);
    await p.screenshot({ path: out, omitBackground: true });
  };
  fs.mkdirSync(path.join(root, 'icons/app'), { recursive: true });
  let colors = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n';
  for (const [k, o] of Object.entries(LOOKS)) {
    colors += `    <color name="icon_${k}_bg">${o.bg}</color>\n`;
    const xml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/icon_${k}_bg"/>\n    <foreground android:drawable="@mipmap/ic_launcher_${k}_fg"/>\n</adaptive-icon>\n`;
    fs.writeFileSync(path.join(res, `mipmap-anydpi-v26/ic_launcher_${k}.xml`), xml);
    // Adaptive icons show only the middle 72 of 108 dp, so the art is shrunk to that area (the launcher's mask trims the line ends)
    const fg = `<g transform="translate(512 512) scale(.667) translate(-512 -512)">${art(o, false)}</g>`, crop = {};
    for (const [d, s] of Object.entries(D)) {
      const dir = path.join(res, 'mipmap-' + d);
      await shot(svg(fg, { size: 108 * s }), 108 * s, 108 * s, path.join(dir, `ic_launcher_${k}_fg.png`));
      await shot(svg(art(o, true), { rx: 230, size: 48 * s }), 48 * s, 48 * s, path.join(dir, `ic_launcher_${k}.png`));
      if (k === 'navy') {
        await shot(svg(fg, { size: 108 * s }), 108 * s, 108 * s, path.join(dir, 'ic_launcher_foreground.png'));
        await shot(svg(`<rect width="1024" height="1024" fill="${o.bg}"/>`, { size: 108 * s }), 108 * s, 108 * s, path.join(dir, 'ic_launcher_bg.png'));
        await shot(svg(art(o, true), { rx: 230, size: 48 * s }), 48 * s, 48 * s, path.join(dir, 'ic_launcher.png'));
        await shot(svg(art(o, true), { size: 48 * s }), 48 * s, 48 * s, path.join(dir, 'ic_launcher_round.png'), true);
      }
    }
    await shot(svg(art(o, true), { rx: 230, size: 128 }), 128, 128, path.join(root, `icons/app/${k}.png`));
  }
  fs.writeFileSync(path.join(res, 'values/icon_colors.xml'), colors + '</resources>\n');
  // website + splash: navy
  const navy = LOOKS.navy, tile = s => svg(art(navy, true), { rx: 230, size: s });
  fs.writeFileSync(path.join(root, 'icons/icon.svg'), tile(1024));
  for (const [f, s, full] of [['icon-512.png', 512], ['icon-192.png', 192], ['icon-maskable-512.png', 512, 1], ['apple-touch-icon.png', 180, 1], ['favicon-64.png', 64]])
    await shot(full ? svg(art(navy, true), { size: s }) : tile(s), s, s, path.join(root, 'icons', f));
  for (const d of fs.readdirSync(res).filter(d => d.startsWith('drawable'))) {
    const f = path.join(res, d, 'splash.png'); if (!fs.existsSync(f)) continue;
    const h = fs.readFileSync(f), w = h.readUInt32BE(16), H = h.readUInt32BE(20), s = Math.round(Math.min(w, H) * .28);
    await p.setViewportSize({ width: w, height: H });
    await p.setContent(`<body style="margin:0;background:#13131c;display:grid;place-items:center;height:100vh">${tile(s)}</body>`);
    await p.screenshot({ path: f });
  }
  await b.close();
})();
