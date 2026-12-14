// ============ LEARN: flashcards for Japanese trips ============
const ROMA = ['a','i','u','e','o','ka','ki','ku','ke','ko','sa','shi','su','se','so','ta','chi','tsu','te','to','na','ni','nu','ne','no','ha','hi','fu','he','ho','ma','mi','mu','me','mo','ya','yu','yo','ra','ri','ru','re','ro','wa','wo','n'];
const DROMA = ['ga','gi','gu','ge','go','za','ji','zu','ze','zo','da','ji','zu','de','do','ba','bi','bu','be','bo','pa','pi','pu','pe','po'];
const KANA_NOTES = { は: 'Said “wa” when it’s the topic particle.', へ: 'Said “e” when it means “toward”.', を: 'Said “o”; only used as the object particle.', ん: 'The only kana that is a lone consonant.', ぢ: 'Rare; sounds the same as じ.', づ: 'Rare; sounds the same as ず.', ヲ: 'Almost never seen outside old signs and games.', ン: 'Compare with ソ: ン is drawn upward, ソ downward.', ソ: 'Compare with ン: ソ’s long stroke goes downward.', シ: 'Compare with ツ: シ’s dots stack on the left.', ツ: 'Compare with シ: ツ’s dots sit on top.' };
const mkKana = (chars, roma, kind) => [...chars].map((c, i) => ({ k: c, r: roma[i], kana: c, m: kind, n: KANA_NOTES[c] || '' }));
const KANJI_RAW = [
 '入|いり / にゅう|iri / nyū|enter|入口 iriguchi = entrance', '出|で / しゅつ|de / shutsu|go out, exit|出口 deguchi = exit', '口|くち / ぐち|kuchi / guchi|mouth, opening|改札口 = ticket gate',
 '男|おとこ|otoko|man|On toilets and baths', '女|おんな|onna|woman|On toilets and baths', '押|おす|osu|push|On doors', '引|ひく|hiku|pull|On doors; 割引 = discount',
 '上|うえ / じょう|ue / jō|up, above|上り = inbound train', '下|した / か|shita / ka|down, below|地下 chika = underground', '左|ひだり|hidari|left|', '右|みぎ|migi|right|', '中|なか / ちゅう|naka / chū|middle, inside|営業中 = open now', '前|まえ|mae|front, before|駅前 = in front of the station', '後|うしろ / ご|ushiro / go|behind, after|午後 gogo = afternoon',
 '北|きた|kita|north|北口 = north exit', '南|みなみ|minami|south|南口 = south exit', '東|ひがし / とう|higashi / tō|east|東京 Tōkyō = “eastern capital”', '西|にし|nishi|west|西口 = west exit',
 '駅|えき|eki|station|東京駅 = Tokyo Station', '線|せん|sen|line|銀座線 = Ginza Line', '番|ばん|ban|number|3番線 = track 3', '階|かい|kai|floor|8階 = 8th floor', '館|かん|kan|building, hall|美術館 = art museum', '店|みせ / てん|mise / ten|shop|本店 = main store', '屋|や|ya|shop, house|ラーメン屋 = ramen shop',
 '円|えん|en|yen, circle|千円 = ¥1,000', '税|ぜい|zei|tax|税込 = tax included', '無|む|mu|none|無料 = free', '料|りょう|ryō|fee, material|料金 = fare', '金|きん / かね|kin / kane|gold, money|現金 = cash', '安|やす|yasu|cheap, calm|安い = cheap', '高|たか|taka|high, expensive|高い = expensive',
 '大|おお / だい|ō / dai|big|大人 = adult', '小|ちい / しょう|chii / shō|small|小人 = child (tickets)', '人|ひと / にん|hito / nin|person|二人 = two people',
 '日|ひ / にち|hi / nichi|day, sun|日本 = Japan', '月|つき / げつ|tsuki / getsu|month, moon|月曜 = Monday', '年|ねん|nen|year|', '時|じ|ji|hour, o’clock|時間 = time', '分|ふん / ぷん|fun / pun|minute|5分 = 5 minutes', '今|いま|ima|now|今日 kyō = today', '本|ほん|hon|book, origin|日本 = Japan',
 '山|やま / さん|yama / san|mountain|富士山 = Mt Fuji', '川|かわ|kawa|river|', '水|みず / すい|mizu / sui|water|水曜 = Wednesday', '火|ひ / か|hi / ka|fire|火曜 = Tuesday', '木|き / もく|ki / moku|tree|木曜 = Thursday', '土|つち / ど|tsuchi / do|earth, soil|土曜 = Saturday',
 '休|やす|yasu|rest|定休日 = regular day off', '営|えい|ei|operate|営業中 = open', '禁|きん|kin|forbid|禁煙 = no smoking', '止|と / し|to / shi|stop|止まれ tomare = STOP (road sign)', '危|あぶ / き|abu / ki|danger|危ない = dangerous', '注|ちゅう|chū|pour, attention|注意 = caution',
 '開|ひら / かい|hira / kai|open|開く = it opens', '閉|し / へい|shi / hei|close|閉まる = it closes', '売|う|u|sell|売り切れ = sold out', '買|か|ka|buy|', '食|た / しょく|ta / shoku|eat|食券 = meal ticket', '飲|の / いん|no / in|drink|飲み物 = drinks',
 '薬|くすり / やく|kusuri / yaku|medicine|薬局 = pharmacy', '病|びょう|byō|illness|病院 = hospital', '院|いん|in|institution|病院 = hospital', '医|い|i|medicine, doctor|医者 = doctor', '車|くるま / しゃ|kuruma / sha|car, vehicle|電車 = train',
 '道|みち / どう|michi / dō|road, way|北海道 = Hokkaido', '通|とお / つう|tō / tsū|pass, avenue|〜通り = … Street', '町|まち / ちょう|machi / chō|town|新富町 = Shintomichō', '区|く|ku|ward|中央区 = Chūō ward', '都|と|to|capital|東京都 = Tokyo Metropolis', '京|きょう|kyō|capital|京都 = Kyoto',
 '寺|てら / じ|tera / ji|temple|清水寺 = Kiyomizu-dera', '神|かみ / じん|kami / jin|god|神社 = shrine', '社|しゃ|sha|shrine, company|会社 = company', '湯|ゆ|yu|hot water|ゆ on a curtain = bath house', '酒|さけ|sake|alcohol|日本酒 = sake', '茶|ちゃ|cha|tea|お茶 = tea',
 '肉|にく|niku|meat|豚肉 = pork', '魚|さかな|sakana|fish|', '米|こめ / べい|kome / bei|rice (uncooked)|', '赤|あか|aka|red|', '青|あお|ao|blue|', '白|しろ|shiro|white|', '黒|くろ|kuro|black|',
 '一|いち|ichi|one|', '二|に|ni|two|', '三|さん|san|three|', '四|よん / し|yon / shi|four|', '五|ご|go|five|', '六|ろく|roku|six|', '七|なな / しち|nana / shichi|seven|', '八|はち|hachi|eight|', '九|きゅう|kyū|nine|', '十|じゅう|jū|ten|', '百|ひゃく|hyaku|hundred|', '千|せん|sen|thousand|', '万|まん|man|ten thousand|一万円 = ¥10,000'
];
const DECKS = {
  kana: { l: 'Kana', sub: 'Hiragana and katakana', cards: [...mkKana('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん', ROMA, 'hiragana'), ...mkKana('アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン', ROMA, 'katakana'), ...mkKana('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ', DROMA, 'hiragana'), ...mkKana('ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ', DROMA, 'katakana')] },
  kanji: { l: 'Kanji & signs', sub: 'Streets, stations, shop windows', cards: KANJI_RAW.map(s => { const [k, kana, r, m, n] = s.split('|'); return { k, kana: kana.split(' / ')[0], kanaAll: kana, r, m, n }; }) }
};
