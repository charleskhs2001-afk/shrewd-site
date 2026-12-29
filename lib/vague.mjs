// Free, local check for vague searches ("iphone", "tv", "perfume") with suggestions for
// a more specific search. The planner usually decides this; this is the fallback.

const LISTS = [
  [/^i-?phones?$/, ['iPhone 16', 'iPhone 16 Pro', 'iPhone 16 Pro Max', 'iPhone 16e', 'iPhone 15', 'iPhone 15 Pro']],
  [/^(apple )?ipads?$/, ['iPad 11th generation', 'iPad Air M3', 'iPad Pro M4', 'iPad mini']],
  [/^(samsung|samsung phone|galaxy)$/, ['Samsung Galaxy S25', 'Samsung Galaxy S25 Ultra', 'Samsung Galaxy A56', 'Samsung Galaxy Z Flip7']],
  [/^(phone|phones|mobile|mobile phone|smartphone)s?$/, ['iPhone 16', 'Samsung Galaxy S25', 'Google Pixel 9', 'Samsung Galaxy A56']],
  [/^(nike )?(trainers?|sneakers?|shoes)$|^nike$/, ['Nike Air Force 1', 'Nike Air Max 90', 'Nike Dunk Low', 'Nike Air Max 270', 'Nike Pegasus 41', 'Nike Court Vision']],
  [/^adidas( trainers?| shoes)?$/, ['Adidas Samba', 'Adidas Gazelle', 'Adidas Campus 00s', 'Adidas Ultraboost', 'Adidas Stan Smith']],
  [/^(tv|tvs|television|smart tv)$/, ['43 inch 4K TV', '55 inch 4K TV', '65 inch OLED TV', 'Samsung 55 inch QLED TV', 'LG C4 OLED 55 inch']],
  [/^(perfume|fragrance|aftershave|cologne)s?$/, ['Dior Sauvage', 'Chanel Coco Mademoiselle', 'YSL Libre', 'Paco Rabanne 1 Million', 'Lancome La Vie Est Belle']],
  [/^(jumper|sweater|hoodie|jumpers)s?$/, ['Men\'s crew neck jumper', 'Women\'s cable knit jumper', 'Nike hoodie', 'Ralph Lauren jumper', 'Merino wool jumper']],
  [/^(laptop|laptops|notebook|computer)$/, ['MacBook Air M3', 'MacBook Pro 14 inch', 'Lenovo IdeaPad Slim 5', 'HP Pavilion 15', 'Chromebook', 'Gaming laptop RTX 4060']],
  [/^(headphones|earbuds|earphones)$/, ['AirPods Pro 2', 'Sony WH-1000XM5', 'AirPods 4', 'Bose QuietComfort Ultra', 'Samsung Galaxy Buds3']],
  [/^(watch|smartwatch|smart watch)$/, ['Apple Watch Series 10', 'Apple Watch SE', 'Samsung Galaxy Watch7', 'Garmin Forerunner 265', 'Casio G-Shock']],
  [/^(console|games console)$/, ['PS5 Slim', 'PS5 Pro', 'Xbox Series X', 'Nintendo Switch 2']],
  [/^(lego)$/, ['Lego Technic', 'Lego Star Wars', 'Lego Harry Potter', 'Lego City', 'Lego Icons']],
];
const GENERIC = /^(trainers?|shoes?|boots?|jackets?|coats?|dress(es)?|jeans|bags?|handbags?|tablets?|cameras?|speakers?|kettles?|toasters?|hoovers?|vacuum|fridge|blender|air fryer|monitor|printer|mattress|sofa|watch(es)?|jewellery|necklace|toys?|gifts?)$/;

export function vagueCheck(query) {
  const q = String(query || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const words = q.split(' ').filter(Boolean);
  for (const [re, list] of LISTS) if (re.test(q)) return { vague: true, suggestions: list.slice(0, 6) };
  if (!words.length || words.length > 2 || /\d/.test(q)) return { vague: false, suggestions: [] };
  const last = words[words.length - 1];
  if (GENERIC.test(last) || GENERIC.test(q)) return { vague: true, suggestions: [] };
  return { vague: false, suggestions: [] };
}

// True only for a search that plainly names one product ("ninja af400uk", "dyson v15
// detect"), so there is nothing to ask first and the search can start at once.
const SIZE_WORD = /^\d+([.,]\d+)?(gb|tb|ml|cl|cm|mm|kg|g|w|kw|l|in|inch|hz|mah|v|m|oz|p|k|pk|pack|pcs|piece|x)$/;
const OPEN_ENDED = /\b(under|below|less|than|cheap\w*|best|good|top|for|gifts?|presents?|years?|old|age|inch|tvs?|televisions?|laptops?|phones?|tablets?|monitors?|sets?|toys?|books?|any|or)\b|£|"/;
const MANY_SIZES = /\b(iphone|ipad|galaxy|pixel|macbook|surface)\b/; // the storage changes the price
export function clearSearch(query) {
  const q = String(query || '').toLowerCase().trim().replace(/\s+/g, ' ');
  const words = q.split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 12 || vagueCheck(q).vague || OPEN_ENDED.test(q)) return false;
  if (MANY_SIZES.test(q) && !/\d\s?(gb|tb)\b/.test(q)) return false;
  const code = words.some((w) => w.length >= 5 && /[a-z]/.test(w) && /\d/.test(w) && /^[a-z0-9-]+$/.test(w) && !SIZE_WORD.test(w));
  return code || (words.length >= 3 && words.some((w) => /\d/.test(w) && !SIZE_WORD.test(w)));
}
