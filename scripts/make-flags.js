// Copies the flat round flags (circle-flags, MIT, github.com/HatScripts/circle-flags) of every country with a time zone to icons/flags
// and writes src/flags.js: which country a time zone is in. Run: node scripts/make-flags.js <circle-flags package folder>
const fs = require('fs'), path = require('path'), pkg = process.argv[2], ZI = '/usr/share/zoneinfo/';
if (!pkg) { console.error('usage: node scripts/make-flags.js <circle-flags package>'); process.exit(1); }
const out = path.join(__dirname, '../icons/flags'); fs.mkdirSync(out, { recursive: true });
const zone = {}, by = {};
for (const l of fs.readFileSync(ZI + 'zone.tab', 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const [cc, , tz] = l.split('\t'); zone[tz] = cc.toLowerCase(); }
// Older names for the same zones (Android still says Asia/Calcutta)
for (const l of fs.readFileSync(ZI + 'tzdata.zi', 'utf8').split('\n')) { const m = /^L (\S+) (\S+)$/.exec(l); if (m && m[2].includes('/') && !/^(Etc|US|Canada|Brazil|Mexico|Chile|SystemV)\//.test(m[2]) && !zone[m[2]] && zone[m[1]]) zone[m[2]] = zone[m[1]]; }
for (const [tz, cc] of Object.entries(zone)) (by[cc] = by[cc] || []).push(tz);
let n = 0; const none = [];
for (const cc of Object.keys(by)) { const f = path.join(pkg, 'flags', cc + '.svg'); if (fs.existsSync(f)) { fs.copyFileSync(f, path.join(out, cc + '.svg')); n++; } else { none.push(cc); delete by[cc]; } }
fs.copyFileSync(path.join(pkg, 'LICENSE.md'), path.join(out, 'LICENSE.md'));
fs.writeFileSync(path.join(__dirname, '../src/flags.js'), `// Made by scripts/make-flags.js: country code:its time zones. Flags: icons/flags (circle-flags, MIT License, Copyright (c) HatScripts)
const TZ_CC = Object.fromEntries('${Object.keys(by).sort().map(cc => cc + ':' + by[cc].join(',')).join(';')}'.split(';').flatMap(l => { const [c, z] = l.split(':'); return z.split(',').map(t => [t, c]); }));
`);
console.log(n + ' flags', none.length ? 'missing: ' + none : '');
