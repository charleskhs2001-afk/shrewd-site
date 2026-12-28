// Shoes and clothes come in sizes. This reads the size a shopper typed ("size 9", "uk 9.5",
// "size m", "waist 32", "age 7-8"), offers the choices worth tapping (who for, size,
// colour), and tells from a shop's own page whether that size is in stock.
// All local: no network, no paid call.

const FOOT = /\b(shoes?|trainers?|sneakers?|boots?|heels|stilettos?|sandals?|loafers?|brogues?|slippers?|plimsolls?|wellies|wellingtons?|espadrilles?|moccasins?|clogs?|mules|flip[- ]?flops?|crocs|uggs?|cleats|air force(?: 1| one)?|af1s?|air max|vapormax|dunks?(?: low| high)?|air jordans?|jordans|jordan \d{1,2}|pegasus|vomero|sambas?|gazelles?|campus 00s|stan smiths?|ultra ?boosts?|spezials?|yeezys?|foam runners?|old skool|chuck taylors?|converse|hoka|cloudmonster|on cloud|birkenstocks?|do?c?\.? ?martens|timberlands?|gel[- ](?:kayano|nimbus|1130|nyc|cumulus)|(?:new balance|nb) ?\d{3,4}r?)\b/i;
const CLOTH = /\b(jumpers?|sweaters?|sweatshirts?|hoodies?|hoody|cardigans?|t[- ]?shirts?|tees?|shirts?|polo shirts?|polos|blouses?|jackets?|coats?|parkas?|gilets?|puffers?|blazers?|suits?|jeans|trousers|chinos|joggers|tracksuits?|leggings|shorts|skirts?|dress(?:es)?|jumpsuits?|playsuits?|dungarees|pyjamas|swimsuits?|bikinis?|wetsuits?|bras?|boxers|football (?:shirt|kit)|school uniform|fleeces?)\b/i;
// Things about shoes and clothes that are not worn: no size to choose, and never an answer
// to a search for the shoes themselves.
const CARE = /\b(racks?|polish|horns?|cleaners?|cleaning|laces?|shoelaces?|insoles?|storage|repairs?|glue|cabinets?|dryers?|deodori[sz]ers?|sprays?|protectors?|protector spray|trees?|box|boxes|organi[sz]ers?|hangers?|stands?|hooks?|carriers?|steamers?|brush(?:es)?|soles?|heel grips?|stickers?|patches|patterns?|keyrings?|charms?|crease)\b/i;
const NOT_WORN = /\b(pokemon|pok[eé]mon|lego|funko|doll|barbie|car boot|boot liner|no ?7|boots (?:advantage|gift card|pharmacy|voucher)|balance trainer|turbo trainer|cross trainer|elliptical|bike trainer|life jacket|cylinder jacket|dust jacket|coat of|mug|poster|dressing table|blankets?|throws?|bedding|duvets?|jump(?:er)? (?:leads?|cables?)|golf tees?|dogs?|puppy|cats?|book|dvd|blu-?ray|vinyl|album|puzzle|game|fabric|costume)\b/i;
const FASHION_BRAND = /\b(nike|adidas|puma|reebok|asics|salomon|vans|new balance|skechers|clarks|veja|fila|under armour|mizuno|brooks|saucony|merrell|kickers|geox|kurt geiger|gucci|prada|balenciaga|stone island|moncler|north face|ralph lauren|lacoste|levi'?s|superdry|zara|asos|carhartt|patagonia|barbour|berghaus)\b/i;
export const FASHION_CATEGORY = /^(fashion and shoes|designer and streetwear)$/i;

export const isShoeCare = (text) => CARE.test(String(text || '')) && FOOT.test(String(text || ''));

// "shoes", "clothes" or null.
export function wearKind(text) {
  const t = String(text || '');
  if (NOT_WORN.test(t)) return null;
  const foot = FOOT.test(t), cloth = CLOTH.test(t);
  if ((foot || cloth) && CARE.test(t)) return null;
  return foot ? 'shoes' : cloth ? 'clothes' : null;
}

const LETTER = { small: 'S', medium: 'M', large: 'L', 'x-small': 'XS', 'extra small': 'XS', 'x-large': 'XL', 'x large': 'XL', 'extra large': 'XL', '2xl': 'XXL', '3xl': 'XXXL', 'xx-large': 'XXL' };
const letter = (s) => { const k = String(s).toLowerCase().trim(); return LETTER[k] || k.toUpperCase(); };
const half = (s) => String(s).replace(/\s*(?:½|1\/2)/, '.5').replace(/\.0$/, '');
const LETTERS = 'xxs|xs|s|m|l|xl|xxl|xxxl|[2-3]xl|x-?small|small|medium|large|x-?large|x large|xx-large|extra small|extra large';
const NUM = '\\d{1,2}(?:\\.[05]|\\s?½| 1/2)?';
const SHAPES = [
  // [pattern, unit, whether it can stand without the word "size"]
  [new RegExp(`\\b(?:uk\\s*(?:size\\s*)?|size\\s*uk\\s*)(${NUM})(?![\\d.])`, 'i'), 'UK'],
  [new RegExp(`\\b(${NUM})\\s*uk\\b`, 'i'), 'UK'],
  [/\b(?:eu|eur)\s*(?:size\s*)?(\d{2}(?:\.5)?)(?![\d.])/i, 'EU'],
  [/\b(\d{2}(?:\.5)?)\s*eur?\b/i, 'EU'],
  [new RegExp(`\\bus\\s*(?:size\\s*)?(${NUM})(?![\\d.])`, 'i'), 'US'],
  [/\b(?:aged?\s*)(\d{1,2}\s?-\s?\d{1,2})(?:\s*(?:years?|yrs?|y))?\b/i, 'AGE'],
  [/\b(\d{1,2}\s?-\s?\d{1,2})\s*(?:years?|yrs?)\b/i, 'AGE'],
  [/\b(?:waist\s*|w)(\d{2})(?:\s*(?:l|leg\s*)\d{2})?\b/i, 'W'],
  [/\b(\d{2})(?:"|\s*inch)?\s*waist\b/i, 'W'],
  [new RegExp(`\\bsizes?\\s*(${LETTERS})\\b`, 'i'), 'LETTER'],
  [new RegExp(`\\bsizes?\\s*(${NUM})(?![\\d.])`, 'i'), 'UK'],
  [/\b(xxs|xs|xl|xxl|xxxl|[2-3]xl|small|medium|large|x-large|extra large)\b/i, 'LETTER'],
];

// The size in a search and the search without it, or null when none was typed.
export function readSize(query) {
  const q = String(query || '').replace(/\s+/g, ' ').trim();
  for (const [re, unit] of SHAPES) {
    const m = re.exec(q);
    if (!m) continue;
    let value = unit === 'LETTER' ? letter(m[1]) : unit === 'AGE' ? m[1].replace(/\s/g, '') : half(m[1]);
    const n = Number(value);
    if ((unit === 'UK' || unit === 'US') && !(n >= 1 && n <= 32)) continue;
    if (unit === 'UK' && n > 32) continue;
    const kids = /\b(kids?|child(?:ren)?s?|boys?|girls?|infants?|toddlers?|junior)\b/i.test(q);
    const rest = (q.slice(0, m.index) + ' ' + q.slice(m.index + m[0].length)).replace(/\b(?:in|size|sizes)\s*$/i, '').replace(/\s+,/g, ',').replace(/\s+/g, ' ').replace(/^[\s,-]+|[\s,-]+$/g, '');
    if (rest.length < 2) return null;
    const label = unit === 'LETTER' ? `Size ${value}` : unit === 'AGE' ? `Age ${value}` : unit === 'W' ? `Waist ${value}` : `${unit} ${value}`;
    return { unit, value, label, rest, kids };
  }
  return null;
}

// The size, but only when the search is for something worn ("size 5 football" is a ball).
export function wornSize(query, category = '') {
  const s = readSize(query);
  if (!s) return null;
  if (wearKind(query) || FASHION_CATEGORY.test(category)) return s;
  if (FASHION_BRAND.test(query) && !CARE.test(query) && !/\bfootball\b(?! (?:boots|shirt|kit))|\bball\b|\bbag\b/i.test(query)) return s;
  return null;
}
export const withoutSize = (query) => { const s = wornSize(query); return s ? s.rest : String(query || ''); };

// ---------- choices to tap ----------
const WHO = ["Men's", "Women's", "Kids'"];
const WHO_TYPED = /\b(m[ae]ns?|men'?s|wom[ae]ns?|women'?s|lad(?:y|ies)'?s?|kids?'?|child(?:ren)?'?s?|boys?'?|girls?'?|infants?|toddlers?|juniors?|unisex)\b/i;
const whoIn = (q) => (/\b(wom[ae]ns?|women'?s|lad(?:y|ies)'?s?)\b/i.test(q) ? WHO[1] : /\b(kids?'?|child(?:ren)?'?s?|boys?'?|girls?'?|infants?|toddlers?|juniors?)\b/i.test(q) ? WHO[2] : /\b(m[ae]ns?|men'?s)\b/i.test(q) ? WHO[0] : '');
const COLOURS = ['Black', 'White', 'Grey', 'Blue', 'Red', 'Green', 'Pink', 'Brown'];
const COLOUR_TYPED = /\b(black|white|gr[ea]y|blue|navy|red|green|olive|khaki|pink|brown|tan|beige|cream|purple|yellow|orange|gold|silver|burgundy|multi)\b/i;
const SHOE_SIZES = {
  '': ['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'],
  [WHO[0]]: ['6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '12', '13'],
  [WHO[1]]: ['3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8'],
  [WHO[2]]: ['8', '9', '10', '11', '12', '13', '1', '2', '3', '4', '5'],
};
// The same in European and American sizes. They are never turned into UK ones, because each
// brand converts them differently: the size tapped is the size looked for.
const SHOE_EU = {
  '': ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'],
  [WHO[0]]: ['40', '40.5', '41', '42', '42.5', '43', '44', '44.5', '45', '45.5', '46', '47'],
  [WHO[1]]: ['35.5', '36', '36.5', '37', '37.5', '38', '38.5', '39', '40', '40.5', '41', '42'],
  [WHO[2]]: ['25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38'],
};
const SHOE_US = {
  '': ['5', '6', '7', '8', '9', '10', '11', '12', '13'],
  [WHO[0]]: ['7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12', '13', '14'],
  [WHO[1]]: ['5', '5.5', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10', '11'],
  [WHO[2]]: ['9', '10', '11', '12', '13', '1', '2', '3', '4', '5', '6'],
};
// Roughly what an adult EU or US size is in UK sizes, only ever shown as "about".
const EU_UK = { 35: 3, 36: 3.5, 37: 4, 38: 5, 39: 6, 40: 6.5, 41: 7, 42: 8, 43: 9, 44: 9.5, 45: 10.5, 46: 11, 47: 12, 48: 13 };
export function aboutUk(size, query = '') {
  const n = Number(size && size.value), who = whoIn(String(query || ''));
  if (!(n > 0) || who === WHO[2]) return null;
  const uk = size.unit === 'EU' ? (EU_UK[Math.floor(n)] + EU_UK[Math.ceil(n)]) / 2 : size.unit === 'US' && who ? n - (who === WHO[1] ? 2 : 1) : null;
  return uk >= 2 && uk <= 15 ? `UK ${Math.floor(uk * 2) / 2}` : null;
}
const LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const DRESS_SIZES = ['6', '8', '10', '12', '14', '16', '18', '20'];
const AGES = ['2-3', '3-4', '5-6', '7-8', '9-10', '11-12', '13-14'];
const WAISTS = ['28', '30', '32', '34', '36', '38', '40'];
const TROUSERS = /\b(jeans|trousers|chinos)\b/i;
const DRESSY = /\b(dress(?:es)?|skirts?|blouses?|jumpsuits?|playsuits?)\b/i;

// Every list is { key, ask, options }. Sizes change with who it is for ("by"), and each
// says how it is written in the search ("before").
export function wearChoices(query, { kind = wearKind(query), colours = [] } = {}) {
  if (!kind) return [];
  const q = String(query || '');
  const out = [];
  const who = whoIn(q);
  if (!WHO_TYPED.test(q) && !DRESSY.test(q)) out.push({ key: 'who', ask: 'Who for', options: WHO });
  if (!readSize(q)) {
    if (kind === 'shoes') out.push({ key: 'size', ask: 'UK size', small: true, before: 'size ', options: SHOE_SIZES[who], units: [['UK', 'size ', SHOE_SIZES], ['EU', 'EU ', SHOE_EU], ['US', 'US ', SHOE_US]].map(([name, before, by]) => ({ name, before, options: by[who], ...(who ? {} : { by }) })) });
    else {
      const men = TROUSERS.test(q) ? WAISTS : LETTER_SIZES;
      const by = { '': DRESSY.test(q) ? DRESS_SIZES : LETTER_SIZES, [WHO[0]]: men, [WHO[1]]: DRESS_SIZES, [WHO[2]]: AGES };
      const before = { '': 'size ', [WHO[0]]: men === WAISTS ? 'waist ' : 'size ', [WHO[1]]: 'size ', [WHO[2]]: 'age ' };
      out.push({ key: 'size', ask: 'Size', small: true, before: before[who], options: by[who], ...(who ? {} : { by, beforeBy: before }) });
    }
  }
  if (!COLOUR_TYPED.test(q)) out.push({ key: 'colour', ask: 'Colour', options: colours.length >= 2 ? colours.slice(0, 8) : COLOURS });
  return out;
}

// A plain word on its own ("shoes", "mens boots", "black jacket"): kinds to choose from,
// known straight away without asking the planner.
const KINDS_OF = [
  [/^(shoes?|footwear)$/, ['Trainers', 'Running shoes', 'Smart shoes', 'Boots', 'Football boots', 'School shoes', 'Heels', 'Sandals']],
  [/^(trainers?|sneakers?)$/, ['Nike Air Force 1', 'Adidas Samba', 'New Balance 530', 'Nike Air Max 90', 'Adidas Gazelle', 'Nike Dunk Low', 'Converse Chuck Taylor', 'Asics Gel-1130']],
  [/^running shoes?$/, ['Nike Pegasus', 'Asics Gel-Nimbus', 'Brooks Ghost', 'Hoka Clifton', 'Adidas Ultraboost', 'New Balance 1080']],
  [/^football boots?$/, ['Nike Mercurial', 'Nike Phantom', 'Adidas Predator', 'Adidas F50', 'Puma Future', 'New Balance Tekela']],
  [/^boots?$/, ['Dr. Martens 1460', 'Chelsea boots', 'Walking boots', 'Timberland 6 inch boots', 'UGG Classic Mini', 'Football boots']],
  [/^(jackets?|coats?)$/, ['Puffer jacket', 'Waterproof jacket', 'Fleece jacket', 'Denim jacket', 'Leather jacket', 'Wool coat', 'Parka']],
  [/^dress(es)?$/, ['Midi dress', 'Maxi dress', 'Party dress', 'Summer dress', 'Wedding guest dress', 'Work dress']],
  [/^jeans$/, ["Levi's 501", 'Straight jeans', 'Slim jeans', 'Skinny jeans', 'Baggy jeans', 'Mom jeans']],
  [/^(clothes|clothing)$/, ['Hoodie', 'Jumper', 'T-shirt', 'Jeans', 'Jacket', 'Dress', 'Tracksuit']],
];
export function kindsOf(query) {
  const bare = withoutSize(query).toLowerCase().replace(new RegExp(WHO_TYPED.source, 'gi'), ' ').replace(new RegExp(COLOUR_TYPED.source, 'gi'), ' ').replace(/[^a-z ]+/g, ' ').replace(/\bs\b/g, ' ').replace(/\b(a|an|any|all|new|some|good|nice|best|cheap|cheapest|random|pairs? of|of|for|in)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const hit = KINDS_OF.find(([re]) => re.test(bare));
  return hit ? hit[1] : null;
}
// Kinds that open a second list ("Trainers" -> Nike Air Force 1, Adidas Samba...).
export const moreKinds = (list) => {
  const out = {};
  for (const x of list || []) { const more = kindsOf(x); if (more && !more.includes(x)) out[x] = more; }
  return out;
};
// What was already said about it ("mens", "black", "size 9"), so a chosen kind keeps it.
export function saidAbout(query) {
  const q = String(query || '');
  const s = wornSize(q);
  const who = whoIn(q), colour = (COLOUR_TYPED.exec(q) || [''])[0];
  return [who.toLowerCase(), colour.toLowerCase(), s ? (s.unit === 'LETTER' ? `size ${s.value}` : s.unit === 'AGE' ? `age ${s.value}` : s.unit === 'W' ? `waist ${s.value}` : s.unit === 'UK' ? `size ${s.value}` : `${s.unit} ${s.value}`) : ''].filter(Boolean).join(' ');
}

// "Nike Air Force 1" and "men's black size 9" together, without saying anything twice.
export function withSaid(name, said) {
  const have = ` ${String(name).toLowerCase().replace(/['’]/g, '')} `;
  const add = String(said || '').split(/\s+(?!\d)/).filter((w) => w && !have.includes(` ${w.toLowerCase().replace(/['’]/g, '')} `));
  return [name].concat(add).join(' ');
}

// Whether a shop's title is for someone else ("women's" when men's was typed) or names
// another size ("... UK 8" when size 9 was typed). Titles that cover a range never clash.
export function wearClash(query, title, size = null) {
  const q = String(query || ''), t = String(title || '');
  const want = whoIn(q), got = whoIn(t);
  if (want && got && want !== got && !/\bunisex\b/i.test(t)) {
    const both = want === WHO[0] ? /\bm[ae]n'?s?\b/i : want === WHO[1] ? /\b(wom[ae]n'?s?|ladies)\b/i : /\b(kids?|child|boys?|girls?|junior|youth|infant|toddler)/i;
    if (!both.test(t)) return true;
  }
  if (!size || /\d\s*(?:-|–|to|\/|,)\s*\d/.test(t)) return false;
  const named = readSize(t);
  return Boolean(named && named.unit === size.unit && named.unit !== 'LETTER' && Number(named.value) !== Number(size.value));
}

// The sizes either side, for "sold out in 9: try 8.5 or 9.5".
export function nearSizes(size) {
  if (!size) return [];
  if (size.unit === 'LETTER') { const i = LETTER_SIZES.indexOf(size.value); return i < 0 ? [] : [LETTER_SIZES[i - 1], LETTER_SIZES[i + 1]].filter(Boolean).map((v) => `size ${v}`); }
  const n = Number(size.value);
  if (!(n > 0) || size.unit === 'AGE') return [];
  if (size.unit === 'W') return [`waist ${n - 2}`, `waist ${n + 2}`];
  const step = size.unit === 'UK' && n > 13 ? 2 : size.unit === 'EU' ? 1 : 0.5;
  return [n - step, n + step].filter((x) => x > 0).map((x) => (size.unit === 'UK' ? `size ${x}` : `${size.unit} ${x}`));
}

// ---------- is that size in stock ----------
// Whether a shop's label for a size ("UK 9 / EU 43", "9", "9½ UK", "Medium", "32W 34L")
// is the size asked for: true, false, or null when it cannot be compared.
export function sizeIs(labelText, want) {
  const t = String(labelText || '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&frac12;|½|(?<=\d) 1\/2/g, '.5').replace(/\s?(?:⅓|(?<=\d )1\/3)/g, '.3').replace(/\s?(?:⅔|(?<=\d )2\/3)/g, '.7').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 60) return null;
  const same = (a) => Number(a) === Number(want.value);
  if (want.unit === 'LETTER') {
    const m = new RegExp(`^(?:size\\s*|uk\\s*)?(${LETTERS})(?:\\b|$)`, 'i').exec(t);
    return m ? letter(m[1]) === want.value : null;
  }
  if (want.unit === 'AGE') { const m = /(\d{1,2})\s?(?:-|to|\/)\s?(\d{1,2})/.exec(t); return m ? `${m[1]}-${m[2]}` === want.value : null; }
  if (want.unit === 'W') { const m = /(?:^|\b)(?:w\s*)?(\d{2})(?=\s*(?:"|w|r\b|s\b|l\b|\/|x|in|$|\s))/i.exec(t); return m ? same(m[1]) : null; }
  const tagged = new RegExp(`\\b${want.unit}\\s*(?:size\\s*)?(?:(?:[ckmw]|men'?s|women'?s)\\s*)?(\\d{1,2}(?:\\.\\d)?)(?![\\d.])|\\b(\\d{1,2}(?:\\.\\d)?)\\s*(?:\\(?\\s*)${want.unit}\\b`, 'i').exec(t);
  if (tagged) return same(tagged[1] || tagged[2]);
  if (/\b(uk|eu|eur|us|usa|cm|jp|fr|it)\b/i.test(t)) return null; // only another country's size
  const bare = /^(?:size\s*)?(\d{1,2}(?:\.\d)?)(?:\s*(?:\(.*\)|[-–:].*|standard|regular|wide|narrow|d|m))?$/i.exec(t);
  if (!bare) return null;
  const n = Number(bare[1]);
  // On a UK shop a plain number is a UK size, except the 30s and 40s, which are European.
  if (want.unit === 'UK' && n > 32) return null;
  if (want.unit === 'EU' && n < 30) return null;
  if (want.unit === 'US') return null;
  return same(n);
}

const NO = /sold[\s_-]?out|out[\s_-]?of[\s_-]?stock|outofstock|unavailable|not[\s_-]?available|no[\s_-]?stock|notify me|email me when|coming soon/i;
const strip = (h) => String(h).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const flagOf = (v) => (v === true || v === 'true' || v === 1 ? true : v === false || v === 'false' || v === 0 ? false : null);

// Sums up what was seen: in stock if any match is; sold out if every match is, or if a
// full list of sizes leaves it out.
function verdict(seen, { full = false } = {}) {
  const hits = seen.filter((x) => x.is === true);
  if (hits.some((x) => x.ok === true)) return true;
  if (hits.length && hits.every((x) => x.ok === false)) return false;
  if (full && !hits.length && seen.filter((x) => x.is === false).length >= 3) return false;
  return null;
}

// Shopify's product JSON lists every size with its own price and stock.
export function shopifySize(json, want) {
  let d = json;
  if (typeof json === 'string') { try { d = JSON.parse(json); } catch { return { ok: null }; } }
  const p = d && (d.product || d);
  const vs = Array.isArray(p && p.variants) ? p.variants : [];
  if (!vs.length) return { ok: null };
  const names = (p.options || []).map((o) => String((o && o.name) || o || ''));
  const at = names.findIndex((n) => /size|waist/i.test(n));
  const pence = !(d && d.product);
  const seen = vs.map((v) => {
    const labels = at >= 0 ? [v['option' + (at + 1)]] : [v.option1, v.option2, v.option3].filter(Boolean);
    const said = labels.map((l) => sizeIs(l, want));
    return { is: said.includes(true) ? true : said.includes(false) ? false : null, ok: typeof v.available === 'boolean' ? v.available : null, price: pence && typeof v.price === 'number' ? Math.round(v.price) / 100 : Number(v.price) || null };
  });
  const ok = verdict(seen, { full: true });
  const buy = seen.filter((x) => x.is === true && x.ok !== false && x.price > 0).map((x) => x.price);
  return { ok, price: ok !== false && buy.length ? Math.min(...buy) : null };
}

function fromStructured(html, want) {
  const seen = [];
  const stock = (a) => { const s = String(a || '').toLowerCase(); return !s ? null : /outofstock|soldout|discontinued/.test(s) ? false : /instock|limited|onlineonly|preorder/.test(s) ? true : null; };
  const look = (n, depth) => {
    if (!n || typeof n !== 'object' || depth > 9 || seen.length > 400) return;
    if (Array.isArray(n)) { for (const x of n) look(x, depth + 1); return; }
    const size = n.size && typeof n.size === 'object' ? n.size.name : n.size;
    const item = n.itemOffered && typeof n.itemOffered === 'object' ? n.itemOffered : null;
    const lab = size || (item && item.size) || null;
    if (lab != null) {
      const offers = [].concat(n.offers || (n.availability ? n : []));
      for (const o of offers.length ? offers : [null]) seen.push({ is: [].concat(lab).map((l) => sizeIs(l, want)).find((x) => x !== null) ?? null, ok: o ? stock(o.availability) : null });
    }
    for (const k of Object.keys(n)) if (n[k] && typeof n[k] === 'object') look(n[k], depth + 1);
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { look(JSON.parse(m[1].trim().replace(/[\r\n\t]+/g, ' ')), 0); } catch { /* unreadable: ignored */ }
  }
  return verdict(seen, { full: true });
}

// Sizes in a page's own data: {"size":"9","inStock":false} in either order.
function fromData(html, want) {
  const seen = [];
  const text = html.length > 1500000 ? html.slice(0, 1500000) : html;
  const src = /\\"(?:size|inStock)/.test(text) ? text.replace(/\\"/g, '"') : text;
  const NAME = '"(?:size|sizeName|displaySize|sizeLabel|label|name|value|title|displayName|localizedSize|localizedLabel)"\\s*:\\s*"([^"]{1,30})"';
  const FLAG = '"(inStock|isInStock|in_stock|available|isAvailable|is_available|availableForSale|purchasable|isOutOfStock|outOfStock|soldOut|isSoldOut|availability|stockStatus|availabilityStatus|stockLevelStatus)"\\s*:\\s*("?[A-Za-z_ /:.]{2,40}"?)';
  const ok = (key, raw) => {
    const v = String(raw).replace(/"/g, '').trim();
    const f = flagOf(v);
    if (f !== null) return /out|sold/i.test(key) ? !f : f;
    return NO.test(v) || /^(oos|none)$/i.test(v) ? false : /in[\s_-]?stock|available|low/i.test(v) ? true : null;
  };
  for (const m of src.matchAll(new RegExp(`${NAME}[^{}\\[\\]]{0,260}?${FLAG}`, 'g'))) seen.push({ is: sizeIs(m[1], want), ok: ok(m[2], m[3]) });
  for (const m of src.matchAll(new RegExp(`${FLAG}[^{}\\[\\]]{0,260}?${NAME}`, 'g'))) seen.push({ is: sizeIs(m[3], want), ok: ok(m[1], m[2]) });
  return verdict(seen.filter((x) => x.ok !== null));
}

// The size buttons or drop-down a shopper would see.
function fromButtons(html, want) {
  const lists = [];
  for (const m of html.matchAll(/<select\b[^>]*>([\s\S]*?)<\/select>/gi)) {
    const seen = [];
    for (const o of m[1].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)) {
      const text = strip(o[2]);
      const is = sizeIs(text.replace(/\s*[-–(|:,].*$/, '') || text, want) ?? sizeIs(text, want);
      if (is !== null) seen.push({ is, ok: !(/\bdisabled\b/i.test(o[1]) || NO.test(text) || NO.test(o[1])) });
    }
    if (seen.length >= 2) lists.push(verdict(seen));
  }
  if (lists.some((x) => x !== null)) return lists.find((x) => x !== null);
  const seen = [];
  for (const m of html.matchAll(/<(button|label|li|a|input)\b([^>]{0,900})>(?:([\s\S]{0,260}?)<\/\1>)?/gi)) {
    if (!/size/i.test(m[2])) continue;
    const said = (/(?:aria-label|data-size|data-value|title|value)=["']([^"']{1,60})["']/i.exec(m[2]) || [])[1] || '';
    const inner = strip(m[3] || '');
    const is = [inner, said, said.replace(/^(?:select\s*)?size[:\s]*/i, ''), said.replace(/\s*[-–,(].*$/, '')].map((x) => sizeIs(x, want)).find((x) => x !== null);
    if (is === undefined) continue;
    seen.push({ is, ok: !(/\bdisabled(?:=["']?(?:disabled|true|)["']?)?(?=[\s>/]|$)/i.test(m[2].replace(/aria-disabled=["']false["']/i, '')) || NO.test(m[2]) || NO.test(inner)) });
  }
  return seen.filter((x) => x.is !== null).length >= 3 ? verdict(seen) : null;
}

// true: that size is in stock; false: it is sold out or not made; null: the page does not say.
export function sizeInStock(html, want) {
  if (!want || !html) return null;
  for (const read of [fromStructured, fromData, fromButtons]) {
    let v = null;
    try { v = read(String(html), want); } catch { v = null; }
    if (v !== null) return v;
  }
  return null;
}
