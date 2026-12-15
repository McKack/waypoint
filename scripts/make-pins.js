// Renders the map pins as PNGs for the Android app's native Google map (it can't draw HTML pins).
// Run: node scripts/make-pins.js   (needs Playwright). Output: icons/pins/*.png at 3x.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const shell = fs.readFileSync(path.join(root, 'src/shell.html'), 'utf8');
const sprite = shell.match(/<svg[^>]*style="display:none"[\s\S]*?<\/svg>/) || shell.match(/<svg[^>]*width="0"[\s\S]*?<\/svg>/);
const KINDS = { plan: ['ticket', 'oklch(.5 .15 290)', '#fff'], place: ['pin', 'oklch(.5 .15 290)', '#fff'], stay: ['bed', 'oklch(.5 .13 250)', '#fff'], fav: ['star', 'oklch(.8 .15 80)', 'oklch(.3 .07 60)'], res: ['pin', 'oklch(.58 .2 27)', '#fff'] };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 3 });
  const one = async (file, size, html) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0;background:transparent">${sprite ? sprite[0] : ''}<div style="width:${size}px;height:${size}px;display:grid;place-items:center">${html}</div></body></html>`);
    await p.screenshot({ path: path.join(root, 'icons/pins', file), omitBackground: true });
  };
  for (const [k, [icon, bg, fg]] of Object.entries(KINDS)) for (const sel of [false, true]) {
    const s = sel ? 40 : 32, i = sel ? 18 : 14;
    await one(`${k}${sel ? '-sel' : ''}.png`, s + 8, `<span style="display:grid;place-items:center;width:${s}px;height:${s}px;border-radius:50%;background:${bg};color:${fg};border:2.5px solid #fff;box-sizing:border-box;box-shadow:0 2px 5px rgba(0,0,0,.35)"><svg width="${i}" height="${i}" style="fill:${k === 'fav' ? 'currentColor' : 'none'};stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round"><use href="#i-${icon}"/></svg></span>`);
  }
  await one('you.png', 26, '<span style="width:18px;height:18px;border-radius:50%;background:#2f7cf6;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>');
  await b.close();
})();
