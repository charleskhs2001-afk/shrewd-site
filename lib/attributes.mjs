// Reads filterable attributes (colour, size, storage, model variant, screen size) from
// listing titles. Used server-side so a locked offer's title never reaches the page:
// only these generic values do.

const COLOURS = ['black', 'white', 'grey', 'silver', 'gold', 'rose gold', 'space grey', 'midnight', 'starlight', 'blue', 'navy',
  'red', 'pink', 'purple', 'green', 'olive', 'khaki', 'yellow', 'orange', 'brown', 'beige', 'cream', 'tan', 'titanium', 'graphite'];
const COLOUR_ALIAS = { gray: 'grey', 'space gray': 'space grey' };
const MODELS = ['pro max', 'pro', 'max', 'plus', 'mini', 'air', 'ultra', 'lite', 'se'];

const uniq = (a) => a.filter((x, i) => a.indexOf(x) === i);

export function extractAttrs(title) {
  const t = ' ' + String(title || '').split(' | ')[0].toLowerCase().replace(/[“”″]/g, '"').replace(/[(),/]+/g, ' ') + ' ';
  const out = { colour: [], storage: [], model: [], screen: [], size: [] };

  let ct = t;
  for (const [a, b] of Object.entries(COLOUR_ALIAS)) ct = ct.split(a).join(b);
  for (const c of COLOURS.slice().sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`[^a-z]${c}[^a-z]`);
    if (re.test(ct)) { out.colour.push(c); ct = ct.replace(re, ' '); }
  }

  let m;
  const st = /(\d{2,4})\s?(gb|tb)\b/g;
  while ((m = st.exec(t))) {
    const n = Number(m[1]);
    if (m[2] === 'tb' ? n <= 8 : n >= 16 && n <= 2048 && [16, 32, 64, 128, 256, 512, 1024, 2048].indexOf(n) >= 0) out.storage.push(n + m[2].toUpperCase());
  }
  // RAM is listed beside storage ("8GB RAM 256GB"): drop values written as RAM.
  const ram = t.match(/(\d+)\s?gb\s+(ram|memory)/);
  if (ram && out.storage.length > 1) out.storage = out.storage.filter((s) => s !== ram[1] + 'GB');

  // Variants only mean something for electronics ("Air Max" trainers are not a Max model).
  const tech = out.storage.length || /iphone|ipad|macbook|galaxy|pixel|phone|laptop|tablet|airpods|watch|surface|kindle|xbox|ps5|playstation|switch|imac/.test(t);
  if (tech) for (const v of MODELS) {
    if (new RegExp(`[^a-z]${v.replace(' ', '\\s+')}[^a-z]`).test(t)) {
      if (out.model.some((x) => x.indexOf(v) >= 0)) continue; // "pro max" already covers "pro"/"max"
      out.model.push(v);
    }
  }
  // One variant per product: the most specific one.
  if (out.model.length > 1) out.model = [out.model[0]];

  const sc = /(\d{1,2}(?:\.\d)?)\s?(?:"|-?\s?inch(?:es)?\b|in\b)/g;
  while ((m = sc.exec(t))) { const n = Number(m[1]); if (n >= 5 && n <= 100) out.screen.push(m[1] + '"'); }

  const ml = t.match(/(\d{1,4})\s?ml\b/);
  if (ml) out.size.push(ml[1] + 'ml');
  const shoe = t.match(/uk\s?size\s?(\d{1,2}(?:\.5)?)|\buk\s?(\d{1,2}(?:\.5)?)\b|size\s(\d{1,2}(?:\.5)?)\b/);
  if (shoe) out.size.push('UK ' + (shoe[1] || shoe[2] || shoe[3]));
  const cl = t.match(/[^a-z](xxs|xs|s|m|l|xl|xxl|xxxl|small|medium|large|x-large)[^a-z]/);
  if (cl && /size|\bmen|women|jumper|shirt|hoodie|jacket|dress|top|coat|trousers|t-shirt/.test(t)) {
    const map = { small: 'S', medium: 'M', large: 'L', 'x-large': 'XL' };
    // A lone "s" or "m" is risky; only trust it after "size".
    if (cl[1].length > 1 || /size\s?[sml]\b/.test(t)) out.size.push(map[cl[1]] || cl[1].toUpperCase());
  }

  for (const k of Object.keys(out)) out[k] = uniq(out[k]);
  return out;
}

// Union over every offer title in a group. Values only: never the shop or the title.
export function groupAttrs(titles) {
  const acc = {};
  for (const title of titles) {
    const a = extractAttrs(title);
    for (const k of Object.keys(a)) for (const v of a[k]) { acc[k] = acc[k] || []; if (acc[k].indexOf(v) < 0) acc[k].push(v); }
  }
  return acc;
}
