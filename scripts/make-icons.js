// Renders the app icons. Run: node scripts/make-icons.js   (needs Playwright)
// Six looks users can pick in Settings (Android activity-aliases .Icon<Name>); navy is the default and is also used for
// the plain ic_launcher, the splash screens, the website icons and icons/app/<name>.png (previews for the picker).
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..'), res = path.join(root, 'android/app/src/main/res');
const PLANE = 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z';
const LOOKS = {
  navy: { l: 'Navy', bg: '#14284b', plane: '#fff', line: '#9fd3ff', w: 26, dash: '40 38' },
  midnight: { l: 'Midnight', bg: '#15161f', plane: '#fff', line: '#ffc83d', w: 24, dash: '0 50' },
  sunset: { l: 'Sunset', bg: '#ff7a45', disc: '#232a6b', plane: '#fff', line: '#ffe3a3', w: 36, dash: '0 72' },
  forest: { l: 'Forest', bg: '#123d33', plane: '#f3e9d2', line: '#d9a441', w: 26, dash: '0 54' },
  white: { l: 'White', bg: '#f6f6fb', plane: '#3d42d6', line: '#ff7a45', w: 32, dash: '0 72' },
  purple: { l: 'Purple', bg: '#7b4ff0', plane: '#fff', line: '#ffd23d', w: 52, dash: '0 92' },
};
// The art on a 1024 canvas: solid line behind the plane, dots or dashes ahead of it, along its heading
const art = (o, withBg) => `${withBg ? `<rect width="1024" height="1024" fill="${o.bg}"/>` : ''}
${o.disc ? `<circle cx="512" cy="512" r="300" fill="${o.disc}"/>` : ''}
<path d="M40 984 L512 512" fill="none" stroke="${o.line}" stroke-width="${o.w}" stroke-linecap="round"/>
<path d="M736 288 L1000 24" fill="none" stroke="${o.line}" stroke-width="${o.w}" stroke-linecap="round" stroke-dasharray="${o.dash}"/>
<g transform="translate(512 512) scale(19) translate(-12 -12)"><path d="${PLANE}" fill="${o.disc || o.bg}" stroke="${o.disc || o.bg}" stroke-width="3" stroke-linejoin="round"/><path d="${PLANE}" fill="${o.plane}" stroke="${o.plane}" stroke-width=".6" stroke-linejoin="round"/></g>`;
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
