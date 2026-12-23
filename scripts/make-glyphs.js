// Writes src/glyphs.js: which big glyph sits behind the title of a place without a photo, and the line drawings themselves.
// Drawings: Lucide (lucide.dev, ISC licence), plus our own for Japan (OWN). Run: node scripts/make-glyphs.js <lucide-static/icons folder>
const fs = require('fs'), path = require('path'), dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/make-glyphs.js <lucide-static/icons>'); process.exit(1); }
const OWN = {
  torii: '<path d="M2 4c3 1.3 17 1.3 20 0"/><path d="M4.5 9.5h15"/><path d="M12 5v4.5"/><path d="M7.5 5 6.5 21"/><path d="m16.5 5 1 16"/>',
  pagoda: '<path d="M12 1.5V5"/><path d="M4.5 9c3.5-.5 6-2 7.500-4 1.500 2 4 3.500 7.500 4z"/><path d="M7.500 9v3.500M16.500 9v3.500"/><path d="M3 16c4-.5 6-1.500 7-3.500h4c1 2 3 3 7 3.500z"/><path d="M6.500 16v6M17.500 16v6M4 22h16"/><path d="M10 22v-3a2 2 0 0 1 4 0v3"/>',
  sushi: '<path d="M3 13c0-4 4-7 9-7s9 3 9 7c-3 1.500-15 1.500-18 0z"/><path d="M4 14v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2"/><path d="m8 7-1.500 6.500M13 6l-1.500 8M18 8l-1.500 5.500"/>',
  onigiri: '<path d="M9.500 4.500a3 3 0 0 1 5 0l6 10.500a3.300 3.300 0 0 1-3 5h-11a3.300 3.300 0 0 1-3-5z"/><path d="M8.500 20v-6h7v6"/>'
};
// [glyph, words, kinds?, 'n' = only when it's in the name]. First hit in the name wins, then the earliest word in the description.
const RULES = `
cat|cat caf[eé]s?|neko caf[eé]
bird|owl caf[eé]s?
sushi|sushi|zushi|sashimi|kaiten|寿司|鮨|すし
soup|ramen|tsukemen|noodles?|soba|udon|pho|soup|ラーメン|そば|うどん|つけ麺
onigiri|onigiri|rice balls?|bento|おにぎり
beef|yakiniku|wagyu|steak|steakhouse|beef|barbecue|bbq|gyukatsu|焼肉
ham|tonkatsu|pork|katsu|とんかつ
drumstick|yakitori|chicken|karaage|kfc|焼き鳥
fish|fish|eel|unagi|seafood|tuna|fugu|crab|oysters?|tempura|うなぎ|天ぷら
shrimp|shrimps?|prawns?|ebi
pizza|pizza|pizzeria|italian|pasta|trattoria
hamburger|burgers?|hamburgers?|mcdonald'?s|mos burger
sandwich|sandwich(es)?|kebabs?|doner|deli|subway sandwiches|turkish|bosphorus
egg-fried|okonomiyaki|monja(yaki)?|omurice|omelettes?|eggs?|brunch|breakfast|pancakes?|お好み焼き
cooking-pot|shabu[- ]?shabu|sukiyaki|hot ?pot|nabe|oden|stew|curry|curries|korean|indian|nepalese|鍋|カレー
vegan|vegan|vegetarian|plant[- ]based
salad|salads?|organic
ice-cream-cone|ice ?cream|gelato|soft serve|creamery
cake-slice|cakes?|patisserie|desserts?|sweets?|parfaits?|wagashi|mochi|dango|dorayaki
croissant|bakery|bakeries|bread|boulangerie|パン
cookie|cookies?|biscuits?|senbei
candy|candy|candies|chocolates?|confectionery
leaf|tea ?house|tea ?room|tea ceremony|matcha|green tea|teas?|茶
coffee|coffee|cafes?|cafés?|espresso|roasters?|kissaten|starbucks|喫茶|珈琲
beer|beers?|breweries|brewery|pubs?|izakaya|taproom|ales?|居酒屋|ビール
wine|wines?|winery|sake|bistro
martini|bars?|cocktails?|whisk(e)?y|lounge|gin|nightlife|酒場
music|nightclubs?|clubs?|dj|dance|live house|concerts?|jazz
mic-vocal|karaoke|カラオケ
torii|shrines?|jingu|jinja|taisha|torii|inari|hachimangu|tenmangu|神社|神宮
pagoda|temples?|pagoda|buddh(a|ist|ism)|zen|daibutsu|[a-z]+-(ji|dera|in)|寺
church|church|cathedral|chapel|basilica|abbey
castle|castle|fortress|imperial palace|palace|城|皇居
tower-control|tower|skytree|observatory|observation (deck|floor)|sky ?deck|タワー
fish-symbol|aquariums?|水族館
paw-print|zoo|safari|wildlife|animals?|monkeys?|deer|動物園
cat|cat|cats|neko|maneki
dog|dogs?|hachiko|akita|shiba
bird|birds?|owls?|penguins?
rocket|space|rockets?|planetarium|astronom(y|ical)
flask-conical|science|miraikan|innovation|laboratory
train-front|railway museum|trains?|railways?|shinkansen|monorail
plane|aviation|airplanes?|aircraft|airport|空港
ship|cruises?|ferry|ferries|ships?|boats?|harbou?r|port|pier
waves|beach|river|lake|sea|bay|waterfalls?|falls|surf(ing)?|swimming|pool|island|湖|海
bath|onsen|sento|hot springs?|spa|baths?|bathhouse|sauna|温泉|銭湯
mountain|mount|mountains?|mt|fuji|hik(e|ing)|trek(king)?|trail|peak|山
snowflake|ski(ing)?|snow|snowboard(ing)?|ice skating
flower-2|gardens?|flowers?|cherry blossoms?|sakura|hanami|botanical|gyoen|庭園
trees|park|forest|woods|picnic|bamboo|nature|公園
swords|samurai|swords?|ninja|kendo|martial arts|katana|aikido|judo|karate
person-standing|sumo|kokugikan|相撲
goal|football|soccer|rugby
trophy|baseball|stadium|dome|arena|olympics?|sports?
bike|bicycles?|cycling|bikes?|go-?karts?
gamepad-2|games?|gaming|arcades?|nintendo|sega|pokemon|pokémon|video games?|pachinko|akihabara
roller-coaster|theme park|amusement park|disney(land|sea)?|universal studios|roller ?coasters?|joypolis|fuji-q
ferris-wheel|ferris wheel|funfair|playground
ghost|ghosts?|haunted|yokai
bot|robots?|gundam|anime|manga|ghibli|アニメ
drama|kabuki|theat(re|er)s?|noh|bunraku|opera|ballet|歌舞伎
clapperboard|cinemas?|movies?|films?
palette|art|arts|galler(y|ies)|paintings?|hokusai|ukiyo-e|prints?|design|teamlab|mori|美術館
camera|photos?|photography|photographic|cameras?
drum|festivals?|matsuri|taiko|parade|祭
crown|imperial|emperor|royal|nobility
scissors|crafts?|origami|calligraphy|workshops?|kimono|textiles?|tailor
amphora|pottery|ceramics?|porcelain|antiques?|lacquer(ware)?
chef-hat|knives|knife|kitchenware|kappabashi|cooking (class|school)
cpu|electronics?|yodobashi|bic camera|yamada|computers?|gadgets?
disc-3|records?|vinyl|cds?
book-open|books?|bookstores?|bookshops?|literature|stationery|本屋
library|library|libraries|図書館
toy-brick|toys?|legos?|figurines?|figures|hobby|models?
shirt|cloth(es|ing)|fashion|uniqlo|vintage|thrift|shoes|boutiques?|t-shirts?
gem|jewel(le)?ry|pearls?|gems?|watches
store|market|markets|100[- ]?yen|daiso|don quijote|donki|convenience|konbini|supermarket|shotengai|arcade street|市場
shopping-bag|shops?|shopping|mall|department store|outlets?|mitsukoshi|takashimaya|isetan|parco|souvenirs?
scroll|history|historical|edo|samurai residence|archives?|folk|heritage
shield|war|military|memorial|peace
graduation-cap|university|college|school|campus
bridge|bridge|bashi|橋
telescope|view|views|viewpoint|panoramic?|lookout
moon|cemetery|cemeteries|graves?|tombs?|墓地
hotel|hotel|ryokan|hostel|inn|ホテル|旅館
landmark|museums?|national diet|parliament|government|hall|statue|monument|博物館
building-2|buildings?|skyscrapers?|architecture|roppongi hills|city hall
footprints|walks?|walking|streets?|dori|alley|yokocho|district|crossing|stroll|横丁
utensils|restaurants?|dining|food|eatery|grill|kitchen|diner|buffet|cuisine|食堂`.trim().split('\n').map(l => { const [g, ...w] = l.split('|'); let s = w.join('|'); return [g, s]; });
const kinds = { see: 'landmark', do: 'ticket', eat: 'utensils', drink: 'beer', buy: 'shopping-bag', stay: 'hotel', flight: 'plane', plan: 'ticket', place: 'map-pin' };
const svg = n => OWN[n] || fs.readFileSync(path.join(dir, n + '.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[\s\S]*?>/, '').replace('</svg>', '').replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>').trim();
const names = [...new Set([...RULES.map(r => r[0]), ...Object.values(kinds)])];
// Latin words need word edges; Japanese ones don't
const src = RULES.map(([g, w]) => { const parts = []; let d = 0, c = ''; for (const ch of w) { if (ch === '(') d++; if (ch === ')') d--; if (ch === '|' && !d) { parts.push(c); c = ''; } else c += ch; } parts.push(c);
  const ja = parts.filter(p => /[^\x00-\u024f]/.test(p)), la = parts.filter(p => !ja.includes(p)); return `  ['${g}', /${[la.length && `(?<![a-zà-ÿ])(${la.join('|')})(?![a-zà-ÿ])`, ...ja].filter(Boolean).join('|')}/i]`; }).join(',\n');
fs.writeFileSync(path.join(__dirname, '../src/glyphs.js'), `// ============ GLYPHS ============
// Made by scripts/make-glyphs.js (edit the list there). Drawings from Lucide (lucide.dev), ISC License, Copyright (c) Lucide Icons
// and Contributors: permission to use, copy, modify and distribute for any purpose with or without fee is granted, provided this
// notice appears in all copies; provided "as is", without warranty. torii, pagoda, sushi and onigiri are our own.
const GLYPH_RULES = [
${src}
];
const GLYPH_KIND = ${JSON.stringify(kinds)};
const GLYPH = {
${names.map(n => `  '${n}': '${svg(n)}'`).join(',\n')}
};
`);
console.log(names.length + ' glyphs, ' + fs.statSync(path.join(__dirname, '../src/glyphs.js')).size + ' bytes');
