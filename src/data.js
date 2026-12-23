// ============ BUILT-IN DATA ============
// Defaults for a fresh install. Real trips are loaded from a trip file (Settings → Data) and kept on the device.
// Keep personal details (names, booking codes, ticket numbers) out of this file: it is served publicly.
const AIRPORTS = {
  TOS: ['Tromsø', 'Europe/Oslo'], BGO: ['Bergen', 'Europe/Oslo'], OSL: ['Oslo', 'Europe/Oslo'], TRD: ['Trondheim', 'Europe/Oslo'], SVG: ['Stavanger', 'Europe/Oslo'], BOO: ['Bodø', 'Europe/Oslo'],
  AMS: ['Amsterdam', 'Europe/Amsterdam'], CPH: ['Copenhagen', 'Europe/Copenhagen'], ARN: ['Stockholm', 'Europe/Stockholm'], HEL: ['Helsinki', 'Europe/Helsinki'],
  LHR: ['London', 'Europe/London'], CDG: ['Paris', 'Europe/Paris'], FRA: ['Frankfurt', 'Europe/Berlin'], MUC: ['Munich', 'Europe/Berlin'], PRG: ['Prague', 'Europe/Prague'], IST: ['Istanbul', 'Europe/Istanbul'],
  DOH: ['Doha', 'Asia/Qatar'], DXB: ['Dubai', 'Asia/Dubai'], NRT: ['Tokyo', 'Asia/Tokyo'], HND: ['Tokyo', 'Asia/Tokyo'], KIX: ['Osaka', 'Asia/Tokyo'], ITM: ['Osaka', 'Asia/Tokyo'],
  NGO: ['Nagoya', 'Asia/Tokyo'], FUK: ['Fukuoka', 'Asia/Tokyo'], CTS: ['Sapporo', 'Asia/Tokyo'], OKA: ['Okinawa', 'Asia/Tokyo'], ICN: ['Seoul', 'Asia/Seoul'], TPE: ['Taipei', 'Asia/Taipei'], HKG: ['Hong Kong', 'Asia/Hong_Kong'], SIN: ['Singapore', 'Asia/Singapore'], BKK: ['Bangkok', 'Asia/Bangkok']
};
const DEFAULT_TRIP = {
  id: 'japan-2026', name: 'My trip', place: '', tz: 'UTC', lang: 'en', hue: 268, accent: 38,
  cur: 'EUR', curSym: '€', home: 'EUR', homeSym: '€', homeCity: 'Home', homeTz: 'UTC', rate: 1, ref: ''
};
const DEFAULT_PEOPLE = [];
const DEFAULT_ITEMS = [];

// What can be added, and how each kind is edited
const CATS = {
  flight: { l: 'Flights', one: 'flight', icon: 'plane', fields: [
    ['no', 'Flight number', 'text', 'AB 123'], ['by', 'Airline · aircraft', 'text'],
    ['from', 'From (airport code)', 'iata', 'NRT'], ['to', 'To (airport code)', 'iata', 'CDG'],
    ['dep', 'Departure, local time', 'dt-from'], ['arr', 'Arrival, local time', 'dt-to'],
    ['fromT', 'Departure terminal', 'text'], ['toT', 'Arrival terminal', 'text'],
    ['status', 'Status', 'select', [['', 'Scheduled'], ['cancelled', 'Cancelled']]], ['tag', 'Label (e.g. Delayed, Rebooked)', 'text'],
    ['codes', 'Booking codes & tickets', 'codes'], ['note', 'Note', 'textarea']] },
  stay: { l: 'Stays', one: 'stay', icon: 'bed', fields: [
    ['name', 'Name', 'text'], ['local', 'Name in local script', 'text'], ['addr', 'Address', 'text'], ['addrLocal', 'Address in local script (for drivers)', 'text'],
    ['near', 'Nearest station', 'text'], ['tel', 'Phone', 'tel'], ['in', 'Check-in', 'dt'], ['out', 'Check-out', 'dt'],
    ['codes', 'Confirmation codes', 'codes'], ['note', 'Note', 'textarea']] },
  plan: { l: 'Tickets & bookings', one: 'booking', icon: 'ticket', fields: [
    ['name', 'Name', 'text'], ['date', 'Date', 'date'], ['time', 'Time', 'time'], ['place', 'Place or address', 'text'], ['addrLocal', 'Address in local script (for drivers)', 'text'], ['near', 'Nearest station', 'text'], ['stops', 'Tour stops (to check the weather there)', 'text', 'Lake Kawaguchi, Oshino Hakkai'],
    ['price', 'Price (local currency)', 'num'], ['codes', 'Ticket codes', 'codes'], ['note', 'Note', 'textarea']] },
  place: { l: 'Places of interest', one: 'place of interest', icon: 'star', fields: [
    ['name', 'Name', 'text'], ['area', 'Area', 'text'], ['addr', 'Address', 'text'], ['addrLocal', 'Address in local script (for drivers)', 'text'], ['near', 'Nearest station', 'text'], ['why', 'Why go', 'textarea'], ['price', 'Typical price (local)', 'num'], ['when', 'Best time', 'text']] },
  task: { l: 'To-dos', one: 'to-do', icon: 'check', fields: [
    ['name', 'What to do', 'text'], ['due', 'Due', 'date'], ['who', 'Who', 'who'], ['note', 'Note', 'textarea']] },
  expense: { l: 'Expenses', one: 'expense', icon: 'receipt', fields: [
    ['name', 'What', 'text', 'Lunch'], ['amount', 'Amount', 'num'], ['cur', 'Currency', 'cur'], ['date', 'Date', 'date'],
    ['kind', 'Type', 'select', [['food', 'Food & drink'], ['transport', 'Transport'], ['stay', 'Stays'], ['fun', 'Tickets & fun'], ['shop', 'Shopping'], ['other', 'Other']]], ['note', 'Note', 'textarea']] },
  note: { l: 'Notes & documents', one: 'note', icon: 'doc', fields: [
    ['name', 'Title', 'text'], ['text', 'Text', 'textarea'], ['codes', 'Numbers & codes', 'codes']] }
};

// Traveller profile
const DIET = {
  vegetarian: ['Vegetarian', 'ベジタリアンです。肉と魚(だしを含む)は食べられません。'],
  vegan: ['Vegan', 'ヴィーガンです。肉・魚・卵・乳製品(だしを含む)は食べられません。'],
  pescatarian: ['No meat, fish OK', '肉は食べられませんが、魚は食べられます。'],
  nofish: ['No fish or seafood', '魚介類(だしを含む)が食べられません。'],
  nopork: ['No pork', '豚肉(豚骨スープ・ラードを含む)が食べられません。'],
  nobeef: ['No beef', '牛肉が食べられません。'],
  halal: ['Halal', 'ハラールの食事が必要です。豚肉とアルコール(みりん・料理酒を含む)は食べられません。'],
  gluten: ['Gluten-free', '小麦(グルテン)が食べられません。'],
  dairy: ['No dairy', '乳製品が食べられません。'],
  noalcohol: ['No alcohol', 'アルコールは飲めません。'],
  nospicy: ['Not spicy', '辛いものが苦手です。']
};
const ALLERGY = {
  peanut: ['Peanuts', '落花生(ピーナッツ)'], nuts: ['Tree nuts', 'ナッツ類'], egg: ['Egg', '卵'], milk: ['Milk', '乳'], wheat: ['Wheat', '小麦'],
  buckwheat: ['Buckwheat (soba)', 'そば'], shrimp: ['Shrimp', 'えび'], crab: ['Crab', 'かに'], shellfish: ['Shellfish', '貝類'], fish: ['Fish', '魚'], soy: ['Soy', '大豆'], sesame: ['Sesame', 'ごま']
};
const PERSON_FIELDS = [
  ['name', 'Full name (as on passport)', 'text'], ['short', 'What to call them', 'text'],
  ['role', 'Traveller type', 'select', [['adult', 'Adult'], ['child', 'Child'], ['infant', 'Infant']]],
  ['phone', 'Mobile number', 'tel'], ['nationality', 'Nationality', 'text'], ['passportExp', 'Passport expires', 'date'],
  ['diet', 'Food preferences', 'multi', DIET], ['allergy', 'Allergies', 'multi', ALLERGY], ['allergyOther', 'Other allergies (in English)', 'text'],
  ['medical', 'Medical notes (medicines, conditions) for emergencies', 'textarea'],
  ['emergName', 'Emergency contact', 'text'], ['emergPhone', 'Emergency contact phone', 'tel'],
  ['insurer', 'Travel insurance company', 'text'], ['policy', 'Insurance policy number', 'text'], ['insPhone', 'Insurance emergency phone', 'tel'],
  ['embassy', 'Embassy or consulate phone', 'tel'], ['ff', 'Frequent flyer number', 'text'],
  ['seat', 'Seat preference', 'select', [['', 'No preference'], ['window', 'Window'], ['aisle', 'Aisle']]]
];

// Airport arrival guide for this trip
const PLAN_1F = `/*PLAN_1F*/`;
const PLAN_B1F = `/*PLAN_B1F*/`;
const GUIDE = {
  id: 'nrt-t1-arrival', title: 'Narita T1 arrival', sub: 'North Wing → trains on B1F',
  steps: [
    { w: '1F · North Wing', t: 'Exit customs', p: 'SkyTeam flights arrive at the North Wing. After customs, turn toward the Central Building and stay on 1F.' },
    { w: '1F · North Wing', t: 'Ship big bags (optional)', p: 'TA-Q-BIN (Yamato, black cat logo) sends suitcases straight to the hotel.', tip: 'Delivery is usually the next day, so keep tonight’s things with you.' },
    { w: '1F · Central', t: 'SIM or pocket Wi-Fi (optional)', p: 'Telecom counters in the arrivals lobby.', tip: 'Skip if your eSIM is already working.' },
    { w: '1F · Central', t: 'Get yen from an ATM', p: 'Seven Bank and JP Bank ATMs take foreign cards.', tip: 'If the ATM offers to charge you in NOK or EUR, decline and choose yen.' },
    { w: '1F → B1F', t: 'Go down to the station', p: 'Follow the overhead “Railways / Train” signs to the escalators.' },
    { w: 'B1F · Station', t: 'Buy train tickets', p: 'JR East Travel Service Center for Narita Express and Shinkansen seats, or the Keisei counter for the Skyliner.', tip: 'You can book Shinkansen seats for later in the trip here too.' },
    { w: 'B1F · Station', t: 'Get an IC card', p: 'Welcome Suica (JR) or PASMO Passport (Keisei) for metro, buses and convenience stores.', tip: 'iPhone: you can add Suica or PASMO in Apple Wallet instead.' }
  ],
  plans: [{ label: '1F arrivals', svg: PLAN_1F }, { label: 'B1F trains', svg: PLAN_B1F }],
  links: [{ l: 'Official 1F map', u: 'https://www.narita-airport.jp/en/map?terminal=1&floor=1F' }, { l: 'Official B1F map', u: 'https://www.narita-airport.jp/en/map?terminal=1&floor=B1F' }],
  onward: [
    { t: 'Narita Express + taxi', d: 'N’EX to Tokyo Station (~53 min), then a short taxi to the hotel. Easiest with luggage.', lo: 3070, hi: 3250, x: '+ taxi' },
    { t: 'Skyliner + metro', d: 'Skyliner to Keisei Ueno (~41 min), then Hibiya Line toward Ginza.', lo: 2750 },
    { t: 'Keisei Access / Main Line', d: 'Cheapest rail option, slower with more changes. 75–90 min.', lo: 1350 },
    { t: 'Taxi or limousine bus', d: 'About 65 km on the expressway, 60–90 min depending on traffic.' }
  ],
  map: { areas: [
    { k: 'nrt', l: 'Narita T1', c: [35.7652, 140.3866], z: 16 },
    { k: 'ginza', l: 'Ginza', c: [35.6728, 139.7752], z: 16 },
    { k: 'route', l: 'Airport → city', b: [[35.62, 139.72], [35.80, 140.42]] }],
    nrtBounds: [[35.752, 140.372], [35.778, 140.402]] }
};
const CUSTOMS = [
  { t: 'Taxis', lvl: 'manners', d: 'The rear doors open and close automatically. Let the driver handle them. No tipping, anywhere.' },
  { t: 'Trains', lvl: 'manners', d: 'Phone on silent, no calls. Backpack on your front or on the rack when it’s crowded. Carry trash until you find a bin, often beside vending machines.' },
  { t: 'Paying', lvl: 'tip', d: 'IC card for trains, buses, konbini and lockers. Cash for small restaurants, shrines and rural buses. Put money in the tray rather than handing it over.' },
  { t: 'Escalators & shoes', lvl: 'manners', d: 'Stand left in Tokyo, right in Osaka. Shoes off on tatami and where you see a step up with slippers.' },
  { t: 'Prescription pharmacy vs drugstore', lvl: 'tip', d: 'A 薬局 marked 処方箋受付 or 調剤 only fills prescriptions, often on an upper floor near clinics. For painkillers, plasters and stomach medicine, go to a ドラッグストア. See Speak → Medicines for the words.' },
  { t: 'Fast trains need two tickets', lvl: 'rule', d: 'N’EX, Skyliner and Shinkansen = base fare (or IC tap) + a limited express / seat ticket. N’EX and Skyliner are all-reserved.' },
  { t: 'Seat lamps on JR East limited expresses', lvl: 'tip', d: 'Above the seat: green = reserved, yellow = reserved from an upcoming stop, red = not reserved.' },
  { t: 'Big suitcases on the Shinkansen', lvl: 'rule', d: 'Bags over 160 cm (L+W+H) need a seat with an oversized baggage area on the Tokaido, Sanyo and Kyushu lines. Book it with the seat.' }
];
// Approximate clothing and shoe sizes, Japan ↔ Norway (Norway uses EU sizing). Brands vary.
const SIZES = [
  { t: 'Women’s clothing', d: 'Japanese letters run about one size small. The numbers (号, gō) are the Japanese standard; 9 is a medium.', h: ['Japan', 'Japan #', 'Norway', 'Norway #'], rows: [['XS', '5', 'XXS', '32'], ['S', '7', 'XS', '34'], ['M', '9', 'S', '36'], ['L', '11', 'M', '38'], ['XL / LL', '13', 'L', '40'], ['XXL / 3L', '15', 'XL', '42']] },
  { t: 'Men’s clothing', d: 'Also about one size small. LL means XL, 3L means XXL. Norwegian numbers are EU jacket sizes.', h: ['Japan', 'Norway', 'Norway #'], rows: [['S', 'XS', '44'], ['M', 'S', '46'], ['L', 'M', '48–50'], ['LL', 'L', '52'], ['3L', 'XL', '54'], ['4L', 'XXL', '56']] },
  { t: 'Shoes', d: 'Japan labels shoes in centimetres of foot length. Measure heel to toe and round up half a size.', h: ['Japan (cm)', 'Norway (EU)'], rows: [['22.5', '35½–36'], ['23', '36½'], ['23.5', '37'], ['24', '38'], ['24.5', '38½'], ['25', '39½'], ['25.5', '40'], ['26', '41'], ['26.5', '42'], ['27', '42½'], ['27.5', '43'], ['28', '44'], ['28.5', '44½'], ['29', '45']] },
  { t: 'Bras', d: 'Band sizes are the same as in Norway (65, 70, 75…). Cups also use the same letters but can run a little small.', h: [], rows: [] }
];
const FARES = [
  { t: 'Central Tokyo metro / JR', lo: 180, hi: 330, x: 'per ride', d: 'Tap your IC card. Most central sights are a short metro ride apart.' },
  { t: 'Tokyo ↔ Kyoto / Osaka', lo: 13300, hi: 14700, d: 'Tokaido Shinkansen Nozomi, about 2h15–2h30. Overnight highway buses are cheapest.', alt: [4500, 9000] },
  { t: 'Osaka ↔ Universal Studios', lo: 190, hi: 350, d: 'JR Yumesaki Line from Nishikujō to Universal City.' },
  { t: 'Back to Narita T1 (Jan 15)', lo: 1350, hi: 3250, d: 'N’EX from Tokyo Station (~53 min) or Skyliner from Ueno (~41 min). The airport bus is the cheap one-seat ride.' }
];
const SOS = [
  { n: '110', l: 'Police', tel: '110' },
  { n: '119', l: 'Ambulance & fire', tel: '119' },
  { n: '050-3816-2787', l: 'Japan Visitor Hotline · 24 h, English', tel: '+81503816 2787'.replace(' ', '') }
];

// Day-trip spots, for the weather where a tour goes rather than where it leaves from: [words in the entry, name, lat, lng, view]
const FUJI = 'Mount Fuji';
const WX_SPOTS = [
  [/kawaguchi|arakura|chureito|河口湖/i, 'Lake Kawaguchi', 35.51, 138.76, FUJI], [/oshino|忍野/i, 'Oshino Hakkai', 35.46, 138.83, FUJI], [/yamanaka/i, 'Lake Yamanaka', 35.42, 138.87, FUJI],
  [/fuji.{0,12}(5th|fifth)|(5th|fifth) station|五合目/i, 'Fuji 5th Station', 35.4, 138.73, FUJI], [/hakone|owakudani|ashinoko|箱根/i, 'Hakone', 35.23, 139.02, FUJI], [/gotemba|御殿場/i, 'Gotemba', 35.31, 138.93, FUJI],
  [/(mt\.?|mount) ?fuji|fuji ?(san|tour|day|five lakes)|富士山/i, 'the Fuji lakes', 35.5, 138.77, FUJI], [/chuzenji|kegon|中禅寺/i, 'Lake Chuzenji', 36.74, 139.5], [/nikko|日光/i, 'Nikko', 36.75, 139.6],
  [/kamakura|鎌倉/i, 'Kamakura', 35.32, 139.55], [/enoshima|江の島/i, 'Enoshima', 35.3, 139.48], [/takao|高尾山/i, 'Mount Takao', 35.63, 139.24], [/shirakawa|白川郷/i, 'Shirakawa-go', 36.26, 136.91],
  [/takayama|高山市/i, 'Takayama', 36.14, 137.25], [/kanazawa|金沢/i, 'Kanazawa', 36.56, 136.66], [/karuizawa|軽井沢/i, 'Karuizawa', 36.35, 138.63], [/snow monkey|jigokudani|地獄谷/i, 'Jigokudani', 36.73, 138.46],
  [/kusatsu|草津/i, 'Kusatsu', 36.62, 138.6], [/\bnara\b|奈良/i, 'Nara', 34.68, 135.84], [/arashiyama|嵐山/i, 'Arashiyama', 35.01, 135.67], [/amanohashidate|天橋立/i, 'Amanohashidate', 35.57, 135.19],
  [/himeji|姫路/i, 'Himeji', 34.84, 134.69], [/koyasan|(mt\.?|mount) ?koya|高野山/i, 'Koyasan', 34.21, 135.58], [/miyajima|itsukushima|宮島/i, 'Miyajima', 34.3, 132.32]
];
