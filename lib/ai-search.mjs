// Finds prices by having Claude search the live web for each product.
// Claude searches UK shops, reads their pages and reports each offer it found as JSON.
// Offers are then kept only when the link lands on a retailer in the allow-list
// (lib/retailers.mjs), grouped by product, and sorted cheapest first, so the paywall in
// lib/paywall.mjs can lock the cheapest one exactly as before.

import { wearKind, wornSize, readSize, wearChoices, wearClash, aboutUk, saidAbout, withSaid, FASHION_CATEGORY } from './wear.mjs';
import { deliveryFromNote, deliveryValue, byTotal } from './delivery.mjs';
import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { retailerForUrl, isBlocked, isBlockedAbroad, isTradeSite, fakeLooking } from './retailers.mjs';
import { cleanUrl } from './parse.mjs';
import { tidyName } from './link.mjs';
import { categorise, categoryByName, CATEGORY_NAMES, ALL_CATEGORIES } from './categories.mjs';
import { tokens, relevance } from './offers.mjs';
import { ALL_CATEGORIES as CATS_FOR_BRANDS } from './categories.mjs';
import { vagueCheck, clearSearch } from './vague.mjs';
import { createTracker } from './costs.mjs';
import { LEVELS, levelByName, DEFAULT_LEVEL } from './levels.mjs';

// Haiku is the cheapest Claude model; reading search results is well within what it does well.
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const MAX_SEARCHES = Number(process.env.CLAUDE_MAX_SEARCHES || 4);

const SYSTEM = `You find the current UK prices of a product that a shopper typed in.

Use web search to look the product up at several different UK retailers (for example Amazon UK, Argos, Currys, John Lewis, AO, Very, Tesco, Boots, the brand's own UK shop, and specialist shops for the category). Your searches only return pages from UK shops that sell this kind of product. You have at most 4 searches: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis". Aim for 5 to 10 offers from different retailers: report every shop in the results that sells the product, at least 4 if they exist. Be quick: do not open pages, just report what the search results show. Word your search so results show prices, for example "<product> £" or "<product> price UK", and prefer results that show a price.

Matching the right product matters more than anything else:
- Match exactly what was typed: same brand, model, model number, generation, size, capacity and colour where given. Never swap in an older or newer model, a different size, a bundle, or a cheaper look-alike.
- Never report accessories (cases, covers, chargers, cables, straps, refills, spare parts, "compatible with" items) unless the shopper asked for one.
- If the shopper's spelling is off, work out the product they clearly mean.
- If the exact product is not sold at these shops, report the closest real products they do sell (for example the same brand's nearest scent or model), rather than nothing.

Rules:
- Only UK retailers selling new items, priced in pounds sterling.
- Only well-known, long-established shops. Never a shop you do not know, or a site named after the brand or product (such as "essentialshoodie" or "nike-outlet"): those are often fake.
- Never include eBay, marketplaces, auction sites, second-hand or refurbished listings, or price-comparison sites.
- Every offer must have the retailer's own product page address for this exact item (never a search results page, category page, brand page or comparison site), Always give the price when the search result or snippet shows one, as most shops' pages cannot be read afterwards; otherwise give null and the shop's page will be read for it. Never guess or estimate a price. Give the price for exactly this item as shown now; if the result only shows a range, a "from" price, a different size or colour's price, or a price that is not clearly this item's, give null.
- Put every offer for the same product under ONE product, even if the shops word the title differently. Only split into separate products when the model or size is genuinely different. If the search is broad, return up to 4 products that best match it.

When you are done, reply with only this JSON and nothing else, on one line with no spaces or line breaks between items, the cheapest offers first:
{"products":[{"name":"short product name (no notes or comments)","offers":[{"retailer":"Retailer name","price":123.45,"url":"https://...","title":"title on the retailer page","deliveryCost":"UK standard delivery cost in pounds for this item as a number (0 if free)","delivery":"only when the cost depends on something, e.g. Free over £50"}]}]}
Leave out deliveryCost and delivery when the results do not show them.
If you found nothing reliable, reply {"products":[]}.`;

// In the UK Claude answers in shorthand: the shop's address and the price, and nothing it
// would only be copying out. Long links and titles were most of every reply, so most of the
// writing time. They are filled in from the web search's own results (fillShort), which also
// means a link can never be made up. SHORT_REPLY=0 goes back to the long form.
// So do 4 replies in a row with nothing usable in them.
let shortMisses = 0;
const SHORT_REPLY = () => process.env.SHORT_REPLY !== '0' && shortMisses < 4;
const SHORT_FORM = `When you are done, reply with only this JSON and nothing else, on one line with no spaces or line breaks between items, the cheapest offers first:
{"products":[{"name":"short product name (no notes or comments)","offers":[{"s":"argos.co.uk","p":123.45,"d":3.95}]}]}
"s" is the web address of the shop whose result you mean, without "www." or anything after the first slash. "p" is the price, or null. "d" is UK standard delivery in pounds (0 if free): leave it out when the results do not show it. When the results hold more than one page from that shop, add "u": the last part of the right page's address, copied exactly, for example {"s":"amazon.co.uk","p":99,"u":"dp/B0CX23V2ZK"}. Never write full links, titles or shop names.
If you found nothing reliable, reply {"products":[]}.`;
const LONG_FORM = SYSTEM.slice(SYSTEM.indexOf('When you are done, reply with only this JSON'));
const SYSTEM_SHORT = SYSTEM.replace(LONG_FORM, () => SHORT_FORM)
  .replace("- Every offer must have the retailer's own product page address for this exact item (never", "- Every offer must be a search result that is the retailer's own product page for this exact item (never");

// Shorthand offers become full ones: the link and title are those of the page the web search
// returned for that shop. One that matches no page is dropped.
export function fillShort(data, pages) {
  if (!data || !Array.isArray(data.products)) return data;
  const list = pages.map((p) => { const url = cleanUrl(String(p.url || '')); return { url, host: url ? hostOf(url) : '', title: p.title || '' }; }).filter((p) => p.url);
  for (const p of data.products) {
    if (!p || !Array.isArray(p.offers)) continue;
    const name = String(p.name || ''), want = keyTokens(plainName(name));
    p.offers = p.offers.map((o) => {
      if (!o || o.url || !o.s) return o;
      const s = String(o.s).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
      let same = s ? list.filter((x) => x.host === s || x.host.endsWith('.' + s) || s.endsWith('.' + x.host)) : [];
      const tail = String(o.u || '').toLowerCase().replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '').replace(/^\/+|\/+$/g, '');
      if (tail.length >= 4) { const exact = same.filter((x) => x.url.toLowerCase().includes(tail)); if (exact.length) same = exact; }
      if (same.length > 1) {
        const own = same.filter((x) => !isListingUrl(x.url));
        if (own.length) same = own;
        const fit = (x) => relevance(want, plainName(x.title + ' ' + urlWords(x.url)));
        same = [...same].sort((a, b) => fit(b) - fit(a)); // ties keep the search's own order
      }
      const page = same[0];
      if (!page) return null;
      // A cut-off or empty title says too little: the product's name stands in when the
      // page's own address says it is that product.
      const said = pageTitle(page.title);
      const title = said && (!want.length || relevance(want, plainName(said)) >= 0.5 || relevance(want, urlWords(page.url)) < 0.5) ? said : name;
      return { retailer: page.host, price: o.p ?? o.price ?? null, url: page.url, title, ...(o.d !== undefined && o.d !== null ? { deliveryCost: o.d } : {}), ...(o.delivery ? { delivery: o.delivery } : {}) };
    }).filter(Boolean);
  }
  return data;
}

// Outside the UK the same instructions are used, rewritten for that country's shops,
// currency and delivery.
export const shortSystem = () => SYSTEM_SHORT; // for tests
export function systemFor(market) {
  if (!market || market.home) return SYSTEM;
  const where = market.name, cur = market.currency;
  return SYSTEM
    .replace('You find the current UK prices of a product that a shopper typed in.', `You find the current prices in ${where} of a product that a shopper in ${where} typed in.`)
    .replace(/Use web search to look the product up at several different UK retailers \(for example [^)]*\)\. Your searches only return pages from UK shops that sell this kind of product\./, `Use web search to look the product up at several different retailers that sell to shoppers in ${where}${market.examples ? ` (for example ${market.examples}, the brand's own shop for ${where}, and specialist shops for the category)` : " (the country's big retailers, the brand's own shop for that country, and specialist shops for the category)"}.`)
    .replace('for example "<product> £" or "<product> price UK"', `for example "<product> price ${where.replace(/^the /, '')}"`)
    .replace('- Only UK retailers selling new items, priced in pounds sterling.', `- Only retailers that sell new items to shoppers in ${where}, priced in ${cur}, and that deliver to ${where}. Use the shop's version for ${where} (its local website or country section), never another country's site.`)
    .replace('"deliveryCost":"UK standard delivery cost in pounds for this item', `"deliveryCost":"standard delivery cost to ${where} in ${cur} for this item`)
    .replace('"price":123.45', `"price":123.45 (in ${cur})`);
}

const BLOCK_ABROAD = ['idealo.de', 'idealo.fr', 'idealo.es', 'idealo.it', 'geizhals.de', 'pricerunner.se', 'pricerunner.dk', 'kelkoo.com', 'shopping.google.com', 'pricegrabber.com', 'shopzilla.com', 'ebay.de', 'ebay.fr', 'ebay.com.au', 'ebay.ca', 'kleinanzeigen.de', 'leboncoin.fr', 'wallapop.com', 'marktplaats.nl', 'craigslist.org', 'mercari.com'];
export function blockedFor(market) {
  if (!market || market.home) return OPEN_BLOCKED;
  // Amazon.com is the US shop: fine for shoppers in the US, never for anyone else.
  return [...new Set([...OPEN_BLOCKED.filter((d) => !(market.country === 'US' && d === 'amazon.com')), ...BLOCK_ABROAD])];
}

// For open-web searches: never marketplaces, second-hand or comparison sites.
const OPEN_BLOCKED = ['ebay.co.uk', 'ebay.com', 'etsy.com', 'amazon.com', 'aliexpress.com', 'temu.com', 'wish.com', 'shein.co.uk', 'vinted.co.uk', 'depop.com', 'gumtree.com', 'facebook.com', 'onbuy.com', 'fruugo.co.uk', 'idealo.co.uk', 'pricespy.co.uk', 'pricerunner.com', 'reddit.com', 'youtube.com', 'pinterest.com', 'wikipedia.org'];

// Brand names people type in many ways. When one is in the search, it is searched as the
// brand and every result must be that brand: "offwhite jumper" never returns a cream
// jumper from another label.
// Off-White the label, not off-white the colour: written in capitals, with "c/o Virgil",
// or leading the title and not followed straight away by a plain description of the
// garment ("Off-White Cable Knit Jumper" from a high-street shop is the colour).
const OFF_WHITE_TITLE = /OFF[ -]?WHITE|Off-White™|OffWhite|c\/o\s?[Vv]irgil|^\W*Off-White(?!\s+(?:cable|chunky|ribbed|knit|knitted|wool|cotton|linen|crew|v-neck|roll|turtle|textured|jumper|cardigan|sweater|hoodie|t-shirt|tee|shirt|dress|trousers|jeans|button|fluffy|oversized|fleece|borg|teddy|mens|womens|ladies)\b)/;
const BRANDS = [
  ['Off-White', /\boff[\s-]?white\b/i, OFF_WHITE_TITLE], ['Stone Island', /\bstone[\s-]?island\b/i], ['C.P. Company', /\bc\.?\s?p\.?\s?company\b|\bcp\s?comp/i],
  ['Palace', /\bpalace\b/i], ['Supreme', /\bsupreme\b/i], ['Corteiz', /\bcorteiz|crtz\b/i], ['Trapstar', /\btrapstar\b/i],
  ['Moncler', /\bmoncler\b/i], ['Canada Goose', /\bcanada\s?goose\b/i], ['The North Face', /\bnorth\s?face\b|\btnf\b/i],
  ['Ralph Lauren', /\bralph\s?lauren\b/i], ['Fear of God Essentials', /\bessentials\b|\bfear\s?of\s?god\b/i], ['Represent', /\brepresent\b/i],
  ['Balenciaga', /\bbalenciaga\b/i], ['Gucci', /\bgucci\b/i], ['Prada', /\bprada\b/i], ['Burberry', /\bburberry\b/i],
  ['Arc\'teryx', /\b(arc'?\s?teryx|arcteryx|arteryx|arc\s?terix|arcterix)\b/i], ['Carhartt', /\bcarhartt\b/i], ['Stussy', /\bst[uü]ssy\b/i], ['Hugo Boss', /\bhugo\s?boss\b/i],
  ['Lacoste', /\blacoste\b/i], ['Polo Ralph Lauren', /\bpolo\s?ralph\b/i], ['Amiri', /\bamiri\b/i], ['Rhude', /\brhude\b/i],
  ['Hellstar', /\bhellstar\b/i], ['Sp5der', /\bsp5der|spider\s?worldwide\b/i], ['Broken Planet', /\bbroken\s?planet\b/i], ['Syna World', /\bsyna\b/i],
  ['Topps', /\btopps\b/i], ['Panini', /\bpanini\b/i], ['Pokémon', /\bpok[eé]mon\b/i],
  ['Louis Vuitton', /\blouis\s?vuitton\b|\blv\b/i, /louis\s?vuitton/i], ['Dior', /\bdior\b/i], ['Chanel', /\bchanel\b/i], ['Versace', /\bversace\b/i],
  ['Fendi', /\bfendi\b/i], ['Givenchy', /\bgivenchy\b/i], ['Valentino', /\bvalentino\b/i], ['Saint Laurent', /\bsaint\s?laurent\b|\bysl\b/i, /saint\s?laurent|\bysl\b/i],
  ['Bottega Veneta', /\bbottega\b/i], ['Loewe', /\bloewe\b/i], ['Celine', /\bc[eé]line\b/i], ['Alexander McQueen', /\bmc\s?queen\b/i],
  ['Balmain', /\bbalmain\b/i], ['Dsquared2', /\bdsquared2?\b/i], ['Moose Knuckles', /\bmoose\s?knuckles\b/i], ['Barbour', /\bbarbour\b/i],
  ['Belstaff', /\bbelstaff\b/i], ['Patagonia', /\bpatagonia\b/i], ['Aimé Leon Dore', /\baim[eé]\s?leon\s?dore\b|\bald\b/i, /aim[eé]\s?leon\s?dore/i],
  ['Kith', /\bkith\b/i], ['Bape', /\bbape\b|\ba bathing ape\b/i], ['Chrome Hearts', /\bchrome\s?hearts\b/i], ['Vivienne Westwood', /\bvivienne\s?westwood\b/i],
  ['Air Jordan', /\bjordans?\b/i, /\bjordan\b/i], ['New Balance', /\bnew\s?balance\b/i], ['Converse', /\bconverse\b/i], ['Dr. Martens', /\bdr\.?\s?martens?\b|\bdoc\s?martens?\b|\bdocs\b/i, /martens/i],
  ['Yu-Gi-Oh!', /\byu-?gi-?oh\b/i], ['Magic: The Gathering', /\bmagic the gathering\b|\bmtg\b/i, /magic|\bmtg\b/i],
];
// Brand regexes that are also everyday words (Off-White the label vs off-white the colour)
// have a stricter title pattern; for those, the shop's link is not trusted as proof
// either, because "/off-white-jumper" is just as likely to be the colour.
const urlWords = (url) => { try { return decodeURIComponent(new URL(url).pathname).replace(/[-_/+.]+/g, ' '); } catch { return ''; } };
// Designer shops only sell labels, so there "Off-White" in a title is always the label.
const DESIGNER_SHOPS = new Set([...(CATS_FOR_BRANDS.find((c) => /designer/i.test(c.name))?.shops || []),
  'off---white.com', 'ssense.com', 'mytheresa.com', 'brownsfashion.com', 'cettire.com', 'luisaviaroma.com', 'italist.com', 'giglio.com', 'antonioli.eu', 'thedoublef.com', 'reversible.com', 'zalando.co.uk', 'matchesfashion.com', 'thehipstore.co.uk', 'footasylum.com', 'jdsports.co.uk', 'flannels.com', 'cruisefashion.com', 'vestiairecollective.com']);
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
export function brandMatches(brand, title, url = '') {
  if (brand.titleRe.test(title)) return true;
  const h = hostOf(url);
  if (brand.titleRe !== brand.re && [...DESIGNER_SHOPS].some((d) => h === d || h.endsWith('.' + d)) && brand.re.test(title + ' ' + urlWords(url))) return true;
  return brand.titleRe === brand.re && brand.re.test(urlWords(url));
}

// Kinds of item, with the words shops use for each. When the search names a kind, the
// offer must be that kind.
const KINDS = [
  ['jumper', 'jumper', 'jumpers', 'sweater', 'sweaters', 'knit', 'knitted', 'knitwear', 'sweatshirt', 'sweatshirts', 'crewneck', 'crew neck', 'pullover', 'cardigan'],
  ['hoodie', 'hoodie', 'hoodies', 'hoody', 'hooded', 'hood'],
  ['t-shirt', 'tshirt', 't-shirt', 't shirt', 'tee', 'tees', 't-shirts', 'tshirts'],
  ['trainers', 'trainer', 'trainers', 'sneaker', 'sneakers', 'shoe', 'shoes', 'runner', 'runners'],
  ['jacket', 'jacket', 'jackets', 'coat', 'coats', 'parka', 'puffer', 'gilet', 'overshirt', 'windbreaker', 'bomber'],
  ['jeans', 'jeans', 'jean', 'denim'],
  ['tracksuit', 'tracksuit', 'tracksuits', 'track suit', 'joggers', 'jogger', 'track pants', 'trackpants', 'sweatpants'],
  ['shorts', 'shorts', 'short'],
  ['cap', 'cap', 'caps', 'hat', 'hats', 'beanie', 'bucket hat'],
  ['bag', 'bag', 'bags', 'handbag', 'tote', 'backpack', 'rucksack', 'crossbody', 'pouch', 'clutch', 'holdall'],
  ['perfume', 'perfume', 'parfum', 'eau de parfum', 'eau de toilette', 'edp', 'edt', 'fragrance', 'cologne', 'aftershave', 'extrait'],
];
const KIND_INDEX = KINDS.map(([name, ...words]) => ({ name, words, re: new RegExp('(^|[^a-z])(' + words.map((w) => w.replace(/[-\s]/g, '[-\\s]?')).join('|') + ')($|[^a-z])', 'i') }));
export function kindIn(query) {
  const q = String(query || '').toLowerCase();
  return KIND_INDEX.find((k) => k.re.test(q)) || null;
}
export function kindMatches(query, text) {
  const k = kindIn(query);
  return !k || k.re.test(String(text || ''));
}

// Typing slips ("balenciga", "moncleer", "stone iland", "nort face"): a word, or two or
// three words run together, within one or two letters of a brand's name counts as it.
// Short brand names and ones close to everyday words ("palace"/"place",
// "barbour"/"harbour") must be typed right.
const NO_FUZZY = new Set(['Palace', 'Supreme', 'Represent', 'Converse', 'Barbour', 'Kith', 'Dior', 'Gucci', 'Prada', 'Fendi', 'Loewe', 'Celine', 'Amiri', 'Rhude', 'Topps', 'Panini', 'Air Jordan', 'Fear of God Essentials', 'Bape', 'Syna World', 'Magic: The Gathering', 'Dr. Martens', 'Polo Ralph Lauren', 'Lacoste', 'Chanel', 'Sp5der']);
const brandKey = (s) => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const FUZZY_BRANDS = BRANDS.filter(([name]) => !NO_FUZZY.has(name)).map((b) => ({ b, key: brandKey(b[0].replace(/^The /, '')) })).filter((x) => x.key.length >= 6);
export function editDistance(a, b, max = 3) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
    }
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}
function fuzzyBrand(query) {
  const words = String(query || '').toLowerCase().split(/[^a-z0-9']+/).map(brandKey).filter(Boolean);
  let best = null;
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const w = words.slice(i, i + n).join('');
      if (w.length < 5) continue;
      for (const { b, key } of FUZZY_BRANDS) {
        if (w !== key && w.startsWith(key)) continue; // "patagonian" is a word of its own
        const allow = key.length >= 9 ? 2 : 1;
        const d = editDistance(w, key, allow);
        if (d <= allow && (!best || d < best.d)) best = { b, d };
      }
    }
  }
  return best ? best.b : null;
}
export function brandIn(query) {
  const hit = BRANDS.find(([, re]) => re.test(query)) || fuzzyBrand(query);
  return hit ? { name: hit[0], re: hit[1], titleRe: hit[2] || hit[1] } : null;
}

let client;
const getClient = () => (client ||= new Anthropic());

// Short jobs that need no searching (planning a search, picking a kind of shop) run with
// thinking off and low effort. Left alone, Haiku 5.5 thinks first, which is slow and can use
// up the whole reply before the answer. If a model refuses the setting, it is asked again
// without it.
async function askPlain(params, options) {
  try {
    return await getClient().messages.create({ ...params, thinking: { type: 'disabled' }, output_config: { effort: 'low' } }, options);
  } catch (e) {
    if (!e || e.status !== 400) throw e;
    return getClient().messages.create(params, options);
  }
}
// Search results go straight to Claude. Newer versions of the search tool have Claude write
// and run code to sift them first, which takes longer. SEARCH_DIRECT=0 goes back to that.
let directResults = process.env.SEARCH_DIRECT !== '0';
const searchTool = (rest) => ({ type: 'web_search_20260318', name: 'web_search', ...(directResults ? { allowed_callers: ['direct'] } : {}), ...rest });
export function setClientForTests(c) { client = c; } // offline tests only: a fake with no network

// Claude's reply should be pure JSON, but sometimes comes wrapped in a code fence or with
// a sentence before or after it, or cut short. Tries the whole reply, then each balanced
// {...} block that holds "products", then a cut-short reply trimmed back to its last
// complete offer.
export function parseJson(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  const tryParse = (x) => { try { return JSON.parse(x); } catch { return null; } };
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1) return null;
  if (end > start) { const whole = tryParse(t.slice(start, end + 1)); if (whole) return whole; }
  // Each balanced block, outermost first.
  for (let i = t.indexOf('{'); i !== -1; i = t.indexOf('{', i + 1)) {
    let depth = 0, inStr = false, esc = false;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        const j2 = tryParse(t.slice(i, j + 1));
        if (j2 && Array.isArray(j2.products)) return j2;
        break;
      }
    }
  }
  // Cut short: close the JSON after the last complete offer.
  const cut = t.slice(start);
  for (let k = cut.lastIndexOf('}'); k > 0; k = cut.lastIndexOf('}', k - 1)) {
    for (const tail of [']}]}', ']}]}]}', '}]}', ']}']) {
      const j3 = tryParse(cut.slice(0, k + 1) + tail);
      if (j3 && Array.isArray(j3.products)) return j3;
    }
    if (cut.length - k > 4000) break;
  }
  return null;
}

// A price as Claude reported it: a number, or text such as "£1,299.99". Ranges and "from"
// prices are not this item's price, so they count as no price (the shop's page is read).
export function parsePrice(v, currency = 'GBP') {
  if (typeof v === 'number') return v > 0 && v < 10000000 ? Math.round(v * 100) / 100 : null;
  const s = String(v ?? '').trim().toLowerCase();
  if (!s || /\bfrom\b|\bto\b|\bup to\b|\d\s*[-–—]\s*[£$€]?\d|\/\s*mo|per month|\bwas\b/.test(s)) return null;
  if (currency === 'GBP') {
    if (/[$€]|usd|eur\b/.test(s)) return null;
    const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?/.exec(s);
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, '') + (m[2] || ''));
    return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
  }
  // Another currency: a price in pounds (or plainly in another currency) is not this market's.
  if (/£|gbp/.test(s)) return null;
  if (currency !== 'EUR' && /€|\beur\b/.test(s)) return null;
  if (currency === 'EUR' && /\$|usd/.test(s)) return null;
  const m = /\d[\d.,\s\u00a0']*/.exec(s);
  if (!m) return null;
  let t = m[0].replace(/[\s\u00a0']/g, '').replace(/[.,]$/, '');
  // "1.234,56" / "12,99" (comma decimals) or "1,234.56" (point decimals).
  const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
  if (lastComma > lastDot && /,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) && n > 0 && n < 10000000 ? Math.round(n * 100) / 100 : null;
}

const idFor = (url) => crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);

// Turns Claude's reply into the result shape the rest of the site expects.
const ACCESSORY = /\b(case|cover|covers|skin|protector|charger|cable|strap|band|refill|replacement|spare|compatible|for use with|adapter|holder|stand|mount|sleeve|pouch)\b/i;
const STOP = new Set(['the', 'a', 'an', 'and', 'for', 'with', 'of', 'in', 'new', 'uk', 'buy', 'cheap', 'cheapest', 'best', 'price']);
const keyTokens = (s) => tokens(s).filter((t) => !STOP.has(t));

// Shops write "Grand Theft Auto VI" where shoppers type "gta 6": Roman numerals become
// numbers and well-known short names are spelt out before titles are compared.
const ROMAN = { XVI: 16, XV: 15, XIV: 14, XIII: 13, XII: 12, XI: 11, IX: 9, VIII: 8, VII: 7, VI: 6, V: 5, IV: 4, III: 3, II: 2 };
const ABBR = { gta: 'grand theft auto', cod: 'call of duty', rdr: 'red dead redemption', rdr2: 'red dead redemption 2', botw: 'breath of the wild', totk: 'tears of the kingdom', mk: 'mario kart', ac: 'assassins creed', tlou: 'the last of us', gow: 'god of war', ps: 'playstation', nsw: 'nintendo switch' };
export function plainName(s) {
  return String(s || '')
    .replace(/\b(XVI|XV|XIV|XIII|XII|XI|IX|VIII|VII|VI|V|IV|III|II)\b/g, (m) => String(ROMAN[m]))
    .replace(/\b(gta|cod|rdr2?|botw|totk|tlou|gow)\s?(\d+)\b/gi, (m, a, n) => ABBR[a.toLowerCase()] + ' ' + n)
    .replace(/\b(gta|cod|rdr2?|botw|totk|tlou|gow)\b/gi, (m) => ABBR[m.toLowerCase()]);
}

// Drops offers that are clearly a different thing from what was asked for.
export function rightThing(query, productName, title, url = '', relaxed = false) {
  query = plainName(query); productName = plainName(productName); title = plainName(title);
  const asked = String(query).toLowerCase();
  const brand = brandIn(query);
  if (brand && !brandMatches(brand, title, url)) return false;
  // The kind of item typed ("jumper", "hoodie", "trainers") must be the kind sold, so a
  // search for a jumper never shows a T-shirt of the same brand.
  if (!kindMatches(query, title + ' ' + urlWords(url))) return false;
  // An accessory "for" the product (e.g. "Case for AirPods 4"), not the product itself.
  // "AirPods 4 with Charging Case" is still the product, so only these patterns count.
  const t = String(title).toLowerCase();
  if (!ACCESSORY.test(asked) && (/\b(compatible with|for use with|replacement)\b/.test(t) || new RegExp('^\\W*(\\w+\\s+){0,3}' + ACCESSORY.source + '[^,]*\\bfor\\b', 'i').test(t))) return false;
  const pn = keyTokens(String(productName).replace(/\([^)]*\)/g, ' '));
  if (!relaxed && pn.length && relevance(pn, title) < 0.5) return false;
  // Numbers in the search (the 5 in "ps5", the 4 in "airpods 4") must be in the title.
  const runs = (x) => String(x).match(/\d+/g) || [];
  const have = new Set([...runs(title), ...runs(productName)]); // shops often leave set numbers out
  return runs(query).every((n) => have.has(n));
}

// A shop's search or category page lists many products; the link must be the product's
// own page so the shopper lands on the thing itself.
export function isListingUrl(url) {
  let u; try { u = new URL(url); } catch { return true; }
  const p = u.pathname.toLowerCase();
  const q = u.search.toLowerCase();
  if (/[?&](q|query|search|searchterm|text|keyword|keywords|k|term|st|w)=/.test(q)) return true;
  if (/(^|\/)(search|searchresults|search-results|results|s|browse|category|categories|plp|catalogsearch|brands?|shop-all|list|listing)(\/|$|\.)/.test(p)) return true;
  // Category and department pages under their usual short names (Amazon /b and /s, /c/ and
  // /l/ at many shops). Only when nothing after that part looks like one product: product
  // addresses almost always carry a number (a product code or ID).
  const segs = p.split('/').filter(Boolean);
  const at = segs.findIndex((x) => /^(c|b|l|dept|department|departments|stores|sale|offers|deals)$/.test(x));
  if (at >= 0 && !segs.slice(at + 1).some((x) => /\d/.test(x)) && !/\/(p|dp|product|products|item|gp\/product)\//.test(p)) return true;
  if (/[?&](node|categoryid|dept)=/.test(q) && !/\/(p|dp|product|products|item)\//.test(p)) return true;
  if (/\/collections\/[^/]+\/?$/.test(p)) return true; // Shopify collection, not /collections/x/products/y
  if (p === '/' || p === '') return true;
  return false;
}

export function toResult(query, data, _unused = [], { relaxed = false, market = null, size = null, typed = query } = {}) {
  const home = !market || market.home;
  const cur = home ? 'GBP' : market.currency;
  const abroadBrand = home ? null : (brandIn(query) || {}).name;
  const groups = [];
  // How many offers Claude reported, and why any were left out (shown for checking).
  const stats = { wrongProduct: 0, offersFound: 0, noPriceOrLink: 0, notOnApprovedList: [], sameShopTwice: 0 };
  for (const p of data?.products || []) {
    const seen = new Set();
    const offers = [];
    // Offers with a price first, so when one shop turns up twice the priced one is kept.
    const ordered = [...(p.offers || [])].sort((x, y) => (parsePrice(y.price, cur) ? 1 : 0) - (parsePrice(x.price, cur) ? 1 : 0));
    for (const o of ordered) {
      stats.offersFound++;
      const price = parsePrice(o.price, cur); // no price yet: read from the shop's page afterwards
      const url = cleanUrl(String(o.url || ''));
      if (!url) { stats.noPriceOrLink++; continue; }
      if (isTradeSite(url)) { stats.notOnApprovedList.push(new URL(url).hostname); continue; } // shops for companies only (business.currys.co.uk)
      if (isListingUrl(url)) { stats.listingPage = (stats.listingPage || 0) + 1; continue; }
      if (!rightThing(query, p.name || query, String(o.title || p.name || ''), url, relaxed)) { stats.wrongProduct = (stats.wrongProduct || 0) + 1; continue; }
      // Women's when men's was typed, or a page for one other size.
      if (!relaxed && wearClash(typed, String(o.title || '') + ' ' + (p.name || ''), null) || wearClash('', o.title, size)) { stats.wrongProduct++; continue; }
      let shop = home ? retailerForUrl(url) : null;
      if (!home) {
        // Abroad: any shop that is not blocked, except UK shops (they price in pounds).
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
        if (!isBlockedAbroad(url) && !fakeLooking(url, abroadBrand) && !/\.uk$/.test(host) && !blockedFor(market).some((d) => host === d || host.endsWith('.' + d))) {
          shop = { name: String(o.retailer || host).slice(0, 40), tier: 'shop' };
        }
      }
      if (!shop) { stats.notOnApprovedList.push(new URL(url).hostname); continue; } // in the UK only shops we have checked: never one just because it ends in .uk
      if (seen.has(shop.name)) { stats.sameShopTwice++; continue; } // one offer per shop
      seen.add(shop.name);
      offers.push({
        id: idFor(url),
        retailer: shop.name,
        tier: shop.tier || 'trusted',
        title: String(o.title || p.name || query).slice(0, 200),
        price,
        url,
        image: /^https:\/\//.test(o.image || '') ? o.image : null,
        logo: null,
        delivery: o.delivery ? String(o.delivery).slice(0, 80) : null,
        deliveryCost: deliveryValue(o.deliveryCost, cur, price) ?? deliveryFromNote(o.delivery, price, cur),
      });
    }
    if (!offers.length) continue;
    offers.sort((a, b) => (a.price == null) - (b.price == null) || byTotal(a, b));
    groups.push({ key: offers[0].id, label: tidyName(String(p.name || query).replace(/\s*\([^)]*(match|found)[^)]*\)/gi, '')).slice(0, 120), size: null, offers });
  }
  // Closest match to the search first, then products compared across the most shops.
  const qt = keyTokens(query);
  const brand = brandIn(query);
  const score = (g) => (qt.length ? relevance(qt, g.label) : 1) * 10 + (brand && brand.titleRe.test(g.label) ? 2 : 0) +
    Math.min(g.offers.filter((o) => o.price).length, 6) + Math.min(g.offers.length, 6) * 0.5;
  groups.sort((a, b) => score(b) - score(a));
  return {
    query,
    exact: groups.length > 0,
    closestOnly: false,
    groups,
    refinements: [],
    listingsSeen: groups.reduce((n, g) => n + g.offers.length, 0),
    sourceStats: stats,
    fetchedAt: Date.now(),
  };
}

// onPart gets the offers written so far, each time another one is finished, and onPages the
// pages a web search found, so nothing waits for the end of the reply.
async function askClaude(query, shops, searches, aborts = [], { model = MODEL, tracker = null, used = null, exclude = [], hint = '', market = null, onPart = null, onPages = null, pages = null } = {}) {
  const home = !market || market.home;
  const messages = [{ role: 'user', content: `Find the best current ${home ? 'UK ' : ''}prices${home ? '' : ` in ${market.name} (${market.currency})`} for: ${query}${hint ? `\n${hint}` : ''}` }];
  const country = home ? 'GB' : market.country;
  const where = { user_location: { type: 'approximate', country } };
  const short = home && SHORT_REPLY();
  const tools = [
    shops
      ? searchTool({ max_uses: searches, allowed_domains: shops, ...where })
      : searchTool({ max_uses: searches, blocked_domains: [...new Set([...blockedFor(market), ...exclude])].slice(0, 60), ...where }),
  ];
  let response;
  const seenUrls = new Set(); // every page the web search really returned
  const mine = []; // the same pages with their titles, for shorthand replies
  const notePages = (b) => {
    if (!b || b.type !== 'web_search_tool_result' || !Array.isArray(b.content)) return [];
    const urls = b.content.map((r) => r && r.url).filter(Boolean);
    for (const u of urls) seenUrls.add(urlKey(u));
    for (const r of b.content) if (r && r.url) mine.push({ url: r.url, title: String(r.title || '') });
    if (pages) for (const r of b.content) if (r && r.url) pages.push({ url: r.url, title: String(r.title || '') });
    return urls;
  };
  // Only keep links the search actually found. A link Claude wrote from memory or pieced
  // together is often a "page not found", so it is never shown.
  const onlySeen = (data) => {
    if (short) fillShort(data, mine);
    if (data && seenUrls.size) {
      for (const p of data.products || []) p.offers = (p.offers || []).filter((o) => o && seenUrls.has(urlKey(o.url)));
    }
    return data;
  };
  const count = (data) => (data?.products || []).reduce((n, p) => n + (p.offers || []).length, 0);
  // Long searches can pause part-way; send the reply back to let Claude carry on.
  let usedHere = 0;
  for (let turn = 0; turn < 3; turn++) {
    // A continued turn is a new request: only the searches not yet used are allowed.
    tools[0].max_uses = searches - usedHere;
    if (turn > 0 && tools[0].max_uses <= 0) break;
    const stream = getClient().messages.stream({
      model,
      max_tokens: 8000,
      output_config: { effort: 'low' },
      system: (short ? SYSTEM_SHORT : systemFor(market)).replace('You have at most 4 searches: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis".', searches === 1 ? 'You have exactly 1 search: search for the product name on its own, which returns product pages from several shops at once.' : `You have at most ${searches} searches: search for the product name on its own first, then, if fewer than 4 shops came up, search the product name together with the name of a shop that is missing.`),
      tools,
      messages,
    }, { maxRetries: 1 });
    aborts.push(() => stream.abort());
    if (typeof stream.on === 'function') {
      let written = '', got = 0;
      stream.on('contentBlock', (b) => {
        try { const urls = notePages(b); if (urls.length && onPages) onPages(urls); } catch { /* a head start only */ }
      });
      stream.on('text', (more) => {
        written += more;
        if (!onPart || !seenUrls.size || !more.includes('}')) return;
        try {
          const data = onlySeen(parseJson(written));
          const n = count(data);
          if (n > got) { got = n; onPart(data); }
        } catch { /* the whole reply is read at the end */ }
      });
    }
    const timer = setTimeout(() => stream.abort(), 30000); // never keep the shopper waiting
    try { response = await stream.finalMessage(); } catch (e) {
      if (e && e.status === 400 && tools[0].allowed_callers) { directResults = false; delete tools[0].allowed_callers; turn--; continue; }
      // Cancelled or failed part-way: still count what it had used so far.
      let part = null;
      try { part = stream.currentMessage; } catch { /* nothing streamed yet */ }
      if (part && part.usage && tracker) {
        // The number of searches only comes at the very end, so count the ones seen.
        const ran = Math.max((part.usage.server_tool_use && part.usage.server_tool_use.web_search_requests) || 0, (part.content || []).filter((b) => b.type === 'web_search_tool_result').length);
        tracker.add(model, { ...part.usage, server_tool_use: { web_search_requests: ran } }, { partial: true });
      }
      if (used) used.aborted = true; // how many searches it ran is not known for sure
      throw e;
    } finally { clearTimeout(timer); }
    if (tracker) tracker.add(model, response.usage);
    const ran = (response.usage && response.usage.server_tool_use && response.usage.server_tool_use.web_search_requests) || 0;
    usedHere += ran;
    if (used) used.n += ran;
    response.content.forEach(notePages);
    if (response.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: response.content });
  }
  if (response.stop_reason === 'refusal') return null;
  const data = parseJson(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  const all = count(data);
  onlySeen(data);
  if (data) data.madeUpLinks = all - count(data);
  if (short && mine.length >= 4) shortMisses = count(data) ? 0 : shortMisses + 1;
  return data;
}

// The same page however the link is written: no https/www, query string or trailing slash.
export function urlKey(u) {
  try { const x = new URL(String(u)); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return ''; }
}

// Words that say which colour or size a listing is, not which product it is. Two shops
// often word the same product differently ("Nike Air Max 90 - White/Black, UK 9" and
// "Nike Air Max 90 Trainers"), so these are ignored when deciding if they are the same.
const COLOURS = new Set('black white grey gray red blue navy green yellow orange pink purple brown beige cream ivory gold silver khaki olive tan burgundy maroon teal charcoal multi multicolour multicolor stone sand natural clear rose mint lilac'.split(' '));
const SIZES = /^(xxs|xs|s|m|l|xl|xxl|xxxl|2xl|3xl|small|medium|large|uk\d{1,2}|eu\d{2}|size|sizes|mens|men|womens|women|ladies|unisex|kids|junior|adult|trainers?|sneakers?|shoes?)$/;
export function nameKey(name) {
  // Words in brackets are ignored ("(Black)", "(UK plug)"), but not ones with a number in
  // them: "(PS5)", "(1.2L)" and "(2nd generation)" say which product it is.
  const words = keyTokens(String(name || '').replace(/[\u2122\u00ae\u00a9]/g, ' ').replace(/\(([^)]*)\)/g, (m, inner) => (/\d/.test(inner) ? ' ' + inner + ' ' : ' ')).replace(/\bplay\s?station\s*(?=\d)/gi, 'ps').replace(/(\d)\s*(?:litres?|liters?|ltrs?|lt)\b/gi, '$1l').replace(/(\d)\s*(?:-?\s?inch(?:es)?\b|["\u201d\u2033])/gi, '$1inch').replace(/\bh2\.?o\b/gi, 'h2.0').replace(/\b(uk|eu|us|size)\s*\d{1,2}(\.5)?\b/gi, ' ').replace(/[\/|,]+/g, ' '))
    .filter((w) => !COLOURS.has(w) && !SIZES.test(w));
  // Model codes: words mixing letters and digits ("wh-1000xm5", "sm-s928b", "a2894"), or
  // plain numbers that are not a quantity (sizes like 100ml stay: a different size is a
  // different product).
  const codes = words.filter((w) => /\d/.test(w)).map((w) => w.replace(/[^a-z0-9]/g, '')).sort();
  return { words, codes };
}
export function sameName(a, b) {
  const x = nameKey(a), y = nameKey(b);
  // Every model code in one name must be in the other, however it is spaced ("FC27" and
  // "FC 27", "WH-1000XM5" and "WH1000XM5"), and saying it twice makes no difference.
  const has = (c, o) => o.codes.includes(c) || (/[a-z]/.test(c) ? o.words.join('').replace(/[^a-z0-9]/g, '').includes(c) : o.codes.some((d) => /^[a-z]+\d+$/.test(d) && d.replace(/^[a-z]+/, '') === c));
  if (!x.codes.every((c) => has(c, y)) || !y.codes.every((c) => has(c, x))) return false;
  if (!x.words.length || !y.words.length) return false;
  // With a shared model code, a looser word match is enough.
  const need = x.codes.length ? 0.5 : 0.6;
  return relevance(x.words, y.words.join(' ')) >= need || relevance(y.words, x.words.join(' ')) >= need;
}

// Puts the products two searches found into one list, joining the same product, and
// joining products within one reply that are really the same item worded differently.
export function merge(a, b) {
  const products = [];
  for (const p of [...(a?.products || []), ...(b?.products || [])]) {
    if (!p || !p.offers) continue;
    const same = products.find((x) => sameName(x.name, p.name));
    if (same) {
      const urls = new Set(same.offers.map((o) => cleanUrl(String(o.url || ''))));
      same.offers.push(...p.offers.filter((o) => !urls.has(cleanUrl(String(o.url || '')))));
    } else products.push({ ...p, offers: [...p.offers] });
  }
  return { products };
}

// Works out what kind of shop sells this. Known words decide it for free; when the
// words don't settle it (brands, unusual items), a tiny no-search Claude call picks the
// category, which costs a fraction of a penny and saves searching the wrong shops.
const categoryMemo = new Map();
export async function smartCategory(query, tracker = null) {
  const quick = categorise(query);
  if (quick.name !== 'General') return quick;
  const k = query.toLowerCase().trim();
  if (categoryMemo.has(k)) return categoryMemo.get(k);
  let picked = quick;
  try {
    const r = await askPlain({
      model: MODEL,
      max_tokens: 40,
      system: `Pick which kind of UK shop sells what the shopper typed. Reply with exactly one of: ${CATEGORY_NAMES.join('; ')}; General.`,
      messages: [{ role: 'user', content: query }],
    }, { timeout: 8000, maxRetries: 0 });
    if (tracker) tracker.add(MODEL, r.usage);
    const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    picked = categoryByName(text.replace(/[.\n]/g, '')) || quick;
  } catch { /* fall back to general shops */ }
  if (categoryMemo.size > 2000) categoryMemo.clear();
  categoryMemo.set(k, picked);
  return picked;
}

const ENOUGH = Number(process.env.SHOPS_ENOUGH || 4);

// Before any paid web search, a tiny no-search Claude call (a fraction of a penny) plans
// it: what the product really is (fixing spelling and half-remembered names), which kind
// of shop sells it, and which of those shops are most likely to stock it. Plans are
// remembered, so the same search is never planned twice.
const planMemo = new Map(), planPending = new Map();
// Plans are also kept in the store for PLAN_CACHE_DAYS (default 7), so a restart or
// redeploy does not pay for the planner's web look-up again (about 0.8p each).
let planStore = null;
export function setPlanStore(store) { planStore = store; }
const PLAN_DAYS = () => Number(process.env.PLAN_CACHE_DAYS || 7);
const planStoreKey = (k) => `plan:${k.slice(0, 160)}`;
const PLAN_SYSTEM = `You plan a UK shopping price search. The shopper typed a product, maybe misspelt, vague or without the usual keywords.
Shop categories and the shops in each:
${ALL_CATEGORIES.map((c) => `- ${c.name}: ${c.shops.join(', ')}`).join('\n')}
Reply with only JSON: {"specialist":["up to 8 domains of long-established, well-known UK specialist shops for this kind of item that are NOT in the lists above (designer boutiques, collectables, sports memorabilia, the brand's own official UK shop); never a site you are not sure is real, or one named after the product; empty if the lists cover it"],"category":"one category name from the list","product":"what the shopper means, correctly spelt, as UK shops would word it. Keep it exactly as broad as they typed: if they named a brand and a type of item (\"stone island jumper\"), keep it that broad; never invent a specific model, size, year or number they did not type; if it does not exist exactly, the nearest real product","shops":["up to 10 shop domains copied from the lists above, the ones most likely to sell this exact product first; specialists before general shops"],"known":true or false (false when you are not sure exactly what this product is, for example it may be newer than you know or an unfamiliar short name),"vague":true or false (true when the search covers many different products or models a shopper would choose between, e.g. "iphone", "nike trainers", "tv", "perfume", "laptop"),"suggestions":["if vague, up to 6 more specific searches UK shoppers commonly make, current popular models first, e.g. iphone -> iPhone 16, iPhone 16 Pro, iPhone 16 Pro Max, iPhone 15; otherwise empty"],"choices":[{"ask":"one or two words, e.g. Colour, Size, Storage","options":["2 to 5 short real options"]}]}
"choices" holds up to 2 things a shopper would still pick that change what they get or pay (storage, size, colour), true for this product or for all the suggestions. Leave out anything the shopper already typed. Use [] when there is nothing worth choosing.
When words could be a brand or label (Off-White, Palace, Stone Island, Supreme, Corteiz, Trapstar, Nike, Topps, Panini...), read them as the brand, not a colour or description: "offwhite jumper" means an Off-White brand jumper. Signed or collectable items (signed shirts, football cards, autographs) go to specialist memorabilia and card shops.
Example: "tom ford oud" -> {"category":"Beauty and health","product":"Tom Ford Oud Wood Eau de Parfum","shops":["theperfumeshop.com","thefragranceshop.co.uk","boots.com","johnlewis.com","selfridges.com","notino.co.uk","lookfantastic.com","superdrug.com"],"vague":false,"suggestions":[]}`;
// Up to 2 short lists of buttons ("Storage": 128GB, 256GB), cleaned up; [] if unusable.
export function cleanChoices(list, query = '') {
  const typed = String(query).toLowerCase();
  return (Array.isArray(list) ? list : []).map((c) => ({
    ask: String((c && c.ask) || '').replace(/[?:]+\s*$/, '').trim().slice(0, 20),
    options: [...new Set((Array.isArray(c && c.options) ? c.options : []).map((x) => String(x).trim()).filter((x) => x && x.length <= 24))].slice(0, 5),
  })).filter((c) => c.ask && c.options.length >= 2 && !c.options.some((o) => typed.includes(o.toLowerCase()))).slice(0, 2);
}
// The page asks for a plan (to offer choices) just before the search needs the same one:
// both share a single call.
export function planSearch(query, tracker = null) {
  const k = query.toLowerCase().trim();
  if (planMemo.has(k)) return Promise.resolve(planMemo.get(k));
  if (planPending.has(k)) return planPending.get(k);
  const p = makePlan(query, k, tracker).finally(() => planPending.delete(k));
  planPending.set(k, p);
  return p;
}
async function makePlan(query, k, tracker) {
  const began = Date.now();
  if (planStore) {
    const kept = await planStore.get(planStoreKey(k)).catch(() => null);
    if (kept && kept.plan && Date.now() - kept.at < PLAN_DAYS() * 86400000) {
      if (planMemo.size > 2000) planMemo.clear();
      planMemo.set(k, kept.plan);
      return kept.plan;
    }
  }
  const free = categorise(query); // no call: only used if the planner fails
  let plan = { category: free.name, product: query, shops: free.shops, specialist: [] };
  let planned = false;
  let researched = false;
  try {
    const ask = brandIn(query) ? `${query}\n(The shopper means the brand ${brandIn(query).name}.)` : query;
    // PLAN_RESEARCH: "auto" (default) looks a search up on the web first only when the
    // planner does not know the product, or the search is vague and needs today's models;
    // "always" does it every time (slower, about 0.8p more); "off" never.
    const mode = (process.env.PLAN_RESEARCH || 'auto').toLowerCase();
    let j = null;
    // Plainly vague ("iphone"): go straight to the web look-up.
    const straight = mode === 'always' || (mode === 'auto' && vagueCheck(query).vague);
    if (!straight) {
      const r = await askPlain({
        model: MODEL,
        max_tokens: 1000,
        system: PLAN_SYSTEM,
        messages: [{ role: 'user', content: ask }],
      }, { timeout: 10000, maxRetries: 1 });
      if (tracker) tracker.add(MODEL, r.usage);
      j = parseJson(r.content.filter((x) => x.type === 'text').map((x) => x.text).join(''));
    }
    if (straight || (mode === 'auto' && (!j || j.known === false || j.vague === true))) {
      researched = true;
      try {
        const rr = await getClient().messages.create({
          model: MODEL,
          max_tokens: 3000,
          output_config: { effort: 'low' },
          system: PLAN_SYSTEM + '\nYou may use one web search first to find out exactly what this product is (its full UK name and what kind of item it is). Then reply with only the JSON, setting "known" to true.',
          tools: [searchTool({ max_uses: 1, blocked_domains: OPEN_BLOCKED, user_location: { type: 'approximate', country: 'GB' } })],
          messages: [{ role: 'user', content: ask }],
        }, { timeout: mode === 'always' ? 25000 : 15000, maxRetries: 0 });
        if (tracker) tracker.add(MODEL, rr.usage);
        const j2 = parseJson(rr.content.filter((x) => x.type === 'text').map((x) => x.text).join(''));
        if (j2 && j2.category) j = j2;
      } catch (e) { plan.researchError = String(e.status || e.message).slice(0, 80); }
    }
    const cat = ALL_CATEGORIES.find((c) => c.name.toLowerCase() === String(j?.category || '').toLowerCase());
    const known = new Set(ALL_CATEGORIES.flatMap((c) => c.shops));
    const picked = [...new Set((j?.shops || []).map((d) => String(d).toLowerCase().replace(/^www\./, '')).filter((d) => known.has(d)))];
    if (cat) {
      // The planner's picks first, then the rest of that category's shops as back-up.
      const shops = [...picked, ...cat.shops.filter((d) => !picked.includes(d))];
      const specialist = [...new Set((j.specialist || []).map((d) => String(d).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && retailerForUrl('https://' + d) && !cat.shops.includes(d)))].slice(0, 8); // only shops on our checked list
      plan = { category: cat.name, product: String(j.product || query).slice(0, 120), shops, specialist, choices: cleanChoices(j.choices, query) };
      planned = true;
      if (typeof j.vague === 'boolean') {
        plan.vague = j.vague;
        plan.suggestions = j.vague ? (Array.isArray(j.suggestions) ? j.suggestions : []).map((x) => String(x).trim().slice(0, 60)).filter(Boolean).slice(0, 6) : [];
      }
    }
  } catch (e) { plan.error = String(e.status || e.message).slice(0, 80); }
  if (!planned && free.name === 'General') {
    const c = await smartCategory(query, tracker).catch(() => free);
    plan.category = c.name; plan.shops = c.shops;
  }
  if (researched) plan.researched = true;
  // Free local fallback when the planner failed or said nothing about vagueness.
  if (typeof plan.vague !== 'boolean' || (plan.vague && !plan.suggestions.length)) {
    const v = vagueCheck(query);
    if (typeof plan.vague !== 'boolean') plan.vague = v.vague;
    if (plan.vague && !(plan.suggestions || []).length) plan.suggestions = v.suggestions;
  }
  plan.began = began; plan.at = Date.now();
  if (planMemo.size > 2000) planMemo.clear();
  planMemo.set(k, plan);
  // Only a plan that worked is kept for days; a failed one is retried next time.
  if (planStore && !plan.error && !plan.researchError) planStore.set(planStoreKey(k), { at: Date.now(), plan }).catch(() => {});
  return plan;
}

// A hard cap on paid web searches for one whole search. Each lookup reserves its
// searches before it starts (so lookups running side by side can never go over the cap)
// and hands back what it did not use.
export function searchBudget(cap) {
  let left = Math.max(0, cap);
  return {
    take(n) { const g = Math.max(0, Math.min(n, left)); left -= g; return g; },
    giveBack(n) { left += Math.max(0, n); },
    get left() { return left; },
  };
}

// The lookups for one level: the whole web first, then the category's big shops in
// lookups side by side, then (niche items only) the planner's specialist shops. Quick and
// Standard run every one of them at the same time.
export function wavePlan(level, plan) {
  const per = Number(process.env.SHOPS_PER_LOOKUP || 10);
  const shops = plan.shops || [];
  const waves = [[{ shops: null, uses: level.open }]];
  const lookups = [];
  for (let i = 0; i < level.lookups; i++) {
    const slice = shops.slice(i * per, (i + 1) * per);
    if (slice.length) lookups.push({ shops: slice, uses: level.lookupUses });
  }
  if (lookups.length) { if (level.together) waves[0].push(...lookups); else waves.push(lookups); }
  if ((plan.specialist || []).length && level.specialist > 0) {
    const lk = { shops: plan.specialist, uses: level.specialist };
    if (level.together) waves[0].push(lk); else waves.push([lk]);
  }
  return waves;
}

// ---------- the check (Deep and Ultimate) ----------
// A stronger model sees only a short summary of each offer (never pages, no web search)
// and names offers that are the wrong product or have a price that looks wrong.
const CHECK_SYSTEM = `You check a UK price comparison before it is shown to a shopper. You get what the shopper searched for and a list of offers found at shops, each with an id, the product it was grouped under, the shop, the shop's title and the price in pounds.
Name every offer that is clearly NOT the product searched for (a different model, size or generation, an accessory, a bundle, a refurbished or used item), and every offer whose price is clearly wrong for that product (far too low or too high compared with the other shops, a price that looks like a deposit, a monthly payment or a different quantity).
Be careful: different wording of the same product is fine. If unsure, keep the offer.
Reply with only JSON: {"drop":[{"id":"offer id","why":"wrong product" or "suspicious price"}]}. An empty list is a good answer.`;

export function checkSummary(query, result) {
  return {
    searched: query,
    offers: result.groups.flatMap((g) => g.offers.map((o) => ({ id: o.id, product: g.label, shop: o.retailer, title: String(o.title || '').slice(0, 140), price: o.price }))).slice(0, 80),
  };
}

export function parseVerdict(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  const tryParse = (x) => { try { return JSON.parse(x); } catch { return null; } };
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  let j = s !== -1 && e > s ? tryParse(t.slice(s, e + 1)) : null;
  if (!j) { const m = /\{\s*"drop"\s*:\s*\[[\s\S]*?\]\s*\}/.exec(t); j = m ? tryParse(m[0]) : null; }
  if (!j || !Array.isArray(j.drop)) return null;
  return j.drop.map((d) => (typeof d === 'string' ? { id: d, why: '' } : { id: String((d && d.id) || ''), why: String((d && d.why) || '').slice(0, 40) })).filter((d) => d.id);
}

// Drops the named offers. Never empties the whole comparison: if every offer would go, the
// check is ignored, because that is far more likely a confused check than a bad search.
export function applyVerdict(result, drop) {
  if (!drop || !drop.length) return 0;
  const ids = new Set(drop.map((d) => d.id));
  const total = result.groups.reduce((n, g) => n + g.offers.length, 0);
  const gone = result.groups.reduce((n, g) => n + g.offers.filter((o) => ids.has(o.id)).length, 0);
  if (!gone || gone >= total) return 0;
  for (const g of result.groups) g.offers = g.offers.filter((o) => !ids.has(o.id));
  result.groups = result.groups.filter((g) => g.offers.length);
  for (const g of result.groups) { g.offers.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)); g.key = g.offers[0].id; }
  result.listingsSeen = result.groups.reduce((n, g) => n + g.offers.length, 0);
  return gone;
}

async function checkOffers(query, result, model, tracker) {
  const summary = checkSummary(query, result);
  if (summary.offers.length < 2) return { checked: false };
  try {
    const r = await getClient().messages.create({
      model,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      system: CHECK_SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(summary) }],
    }, { timeout: 25000, maxRetries: 0 });
    if (tracker) tracker.add(model, r.usage);
    const drop = parseVerdict(r.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
    if (!drop) return { checked: false, error: 'unreadable reply' };
    return { checked: true, dropped: applyVerdict(result, drop), reasons: drop.slice(0, 20) };
  } catch (e) {
    return { checked: false, error: String(e.status || e.message).slice(0, 80) };
  }
}

// Distinct shops (by web address) with a price in the best-matching group.
// The web search returns a page for each shop that has the product, but Claude's reply
// sometimes leaves some of them out (for FC 27 on PS5, Smyths and John Lewis). The ones it
// skipped are added here without a price: the price is then read from the shop's own page,
// or the shop is listed as "also sold at". No extra lookups, so no extra cost.
const pageTitle = (t) => String(t || '').split(' | ')[0].replace(/^buy\s+/i, '').replace(/\s+(from|at|in)\s+(the\s+)?[\w&' ]+(online shop|uk)$/i, '').replace(/\s+-\s+[\w. ]+\.(net|com|co\.uk)$/i, '').trim();
export function addSkipped(result, pages, query, { size = null, max = 8, typed = query } = {}) {
  const g = result.groups[0];
  if (!g) return 0;
  const shops = new Set(g.offers.map((o) => o.retailer));
  let added = 0;
  for (const p of pages) {
    if (added >= max) break;
    const url = cleanUrl(p.url), title = pageTitle(p.title);
    if (!url || !title || isListingUrl(url) || isBlocked(url) || isTradeSite(url)) continue;
    const shop = retailerForUrl(url);
    if (!shop || shops.has(shop.name)) continue; // only shops on the hand-checked list
    if (!rightThing(query, title, title, url) || !sameName(g.label, title)) continue;
    if (wearClash(String(typed).toLowerCase(), title, null) || wearClash('', title, size)) continue;
    shops.add(shop.name);
    g.offers.push({ id: idFor(url), retailer: shop.name, tier: shop.tier || 'trusted', title: title.slice(0, 200), price: null, url, image: null, logo: null, delivery: null, deliveryCost: null, filled: true });
    added++;
  }
  return added;
}
export function shopHosts(result) {
  const hosts = new Set();
  for (const o of (result.groups[0]?.offers || [])) {
    if (!(o.price > 0)) continue;
    try { hosts.add(new URL(o.url).hostname.replace(/^www\./, '')); } catch { hosts.add(String(o.retailer || '').toLowerCase()); }
  }
  return hosts;
}
export const hasPrice = (r) => Boolean(r && (r.groups || []).some((g) => g.offers.some((o) => o.price > 0)));
// Checking each shop's page later drops some offers (dead links, wrong item, no price),
// so gathering aims a little past the target.
const SHOPS_BUFFER = Number(process.env.SHOPS_BUFFER || 2);

// Once enough shops have a price, lookups still running get this much longer and are then
// stopped, and so is the bargain hunt after the prices are checked. What they had already
// written is kept.
const GRACE_MS = () => Number(process.env.LOOKUP_GRACE_MS || 2500);
const BARGAIN_WAIT_MS = () => Number(process.env.BARGAIN_WAIT_MS || 2500);
// The clock for Quick and Standard: the shopper should have an answer about this long after
// pressing the button (0 turns it off). It never ends a search that has found too little:
// late on, 4 shops with a price are enough to stop looking, then 3, then 2.
const TARGET_MS = () => Number(process.env.SEARCH_TARGET_MS ?? 11500);
const CLOCK = [[0.74, Infinity], [0.86, 3], [1, 2]];
const LAST_CALL = 0.86;
const LAST_TRY_MS = () => Number(process.env.LAST_TRY_MS || 6500); // one more look when next to nothing was found
const HEAD_START_PAGES = 12; // pages opened straight from the search results, before Claude's reply

// verify(result) checks prices on the shops' pages. warm(result) and glance(url) start
// loading pages early (free), and onFound(n) hears how many shops have a price so far.
export async function aiSearch(query, { level: levelName = DEFAULT_LEVEL, verify = null, warm = null, glance = null, onFound = null, pagesRead = null, market = null } = {}) {
  const home = !market || market.home;
  const level = levelByName(levelName) || levelByName(DEFAULT_LEVEL) || LEVELS[0];
  let started = Date.now();
  const errors = [], times = {};
  const allPages = [], allAsked = []; // every page the web searches returned, and the shops asked
  const tracker = createTracker();
  const budget = searchBudget(level.maxSearches);
  const ENOUGH_HERE = level.enough;
  try {
    // A shoe or clothes size ("size 9") is not part of the product's name: shops' titles
    // hardly ever say it. It is taken off, the product is searched for, and each shop's own
    // page is then checked for that size (verifyPrices reads result.size).
    let size = home ? wornSize(query) : null;
    // Trusted shops' product pages in the search results start loading straight away.
    let glances = 0;
    const onPages = glance && home ? (urls) => {
      for (const u of urls) {
        if (glances >= HEAD_START_PAGES) return;
        const url = cleanUrl(String(u));
        if (url && !isListingUrl(url) && retailerForUrl(url)) { glances++; glance(url); }
      }
    } : null;
    const planning = planSearch(size ? size.rest : query, tracker);
    const bargainUses = Math.max(0, Math.round(Number(process.env.BARGAIN_SEARCHES ?? 1)));
    const huntWords = (more = '') => `Look only for the SAME product (same size and pack) for LESS than the big shops charge, including delivery, at other well-known UK shops: specialist, sports, outdoor, hobby and trade retailers with a long-standing name. Never a shop you do not know, or one named after the brand or product: those are often fake. Give the cheapest first, at most 6 offers.${more ? '\n' + more : ''}`;
    // A search that plainly names one product does not wait for the plan (about 2 seconds):
    // the whole-web lookup starts now, side by side with it. When known words also say what
    // kind of shop sells it, so do the lookups at those shops and the bargain hunt.
    const aheads = [];
    const freely = categorise(query, { lean: true });
    if (home && !size && wearKind(query) === null && clearSearch(query)) {
      const go = (lk, grant, more = {}) => {
        if (!(grant > 0)) return;
        const a = { lk, grant, used: { n: 0, aborted: false }, aborts: [], part: null, onPart: null };
        a.promise = askClaude(query, lk.shops, grant, a.aborts, { model: level.model, tracker, used: a.used, market, onPages, pages: allPages, onPart: (d) => { a.part = d; if (a.onPart) a.onPart(d); }, ...more });
        a.promise.catch(() => {}); // handled with the other lookups below
        aheads.push(a);
      };
      const known = level.together && process.env.EARLY_LOOKUPS !== '0' && freely.name !== 'General';
      const first = known ? wavePlan(level, { shops: freely.shops })[0] : [{ shops: null, uses: level.open }];
      for (const lk of first) go(lk, budget.take(lk.uses));
      if (known) go({ shops: null, hunt: true }, bargainUses, { hint: huntWords(), exclude: first.flatMap((lk) => lk.shops || []) });
    }
    const plan = await planning;
    // The page may have waited for this plan just before it asked for the search: that
    // wait counts too.
    if (plan.at && plan.at <= started && started - plan.at < 3000) started = plan.began;
    const since = () => Date.now() - started;
    times.plan = since();
    const target = level.together ? TARGET_MS() : 0;
    const left = () => (target > 0 ? target - since() : Infinity);
    // How long the check of shops' own pages may take. After a moment it only waits for
    // pages that could still turn out to be the cheapest.
    const checkFor = () => (target > 0 ? { budgetMs: Math.round(Math.min(10000, Math.max(1500, left() - 300))), softMs: 1200 } : {});
    if (!size && home && FASHION_CATEGORY.test(plan.category)) size = readSize(query);
    const worn = home && (wearKind(query) !== null || Boolean(size));
    const category = { name: plan.category, shops: plan.shops };
    // A broad search ("arcteryx jacket") covers many models, each sold by only one or two
    // shops, so like-for-like prices are thin. Compare the most popular model instead and
    // offer the others as one-tap searches.
    // Shoes and clothes are the exception: nobody wants one pair picked for them, so a broad
    // search ("any trainers size 9") brings back several different ones instead.
    const several = worn && Boolean(plan.vague);
    const pick = !several && plan.vague && (plan.suggestions || []).length ? plan.suggestions[0] : null;
    const bare = (t) => { const s = size && readSize(t); return s ? s.rest : t; }; // the planner may have left the size in
    const term = pick || bare(plan.product || query);
    const wearHint = [
      size ? `The shopper needs ${size.kids ? "kids' " : ''}size ${size.label.replace(/^Size /, '')}${aboutUk(size, query) ? ` (about ${aboutUk(size, query)}, but brands differ)` : ''}. One product page usually covers every size, so do not expect the size in the title: give the page for the right product, colour and person (men's, women's or kids'). Leave a shop out only if the results say that size is sold out there.` : '',
      several ? 'The shopper has not chosen a model. Return 5 or 6 DIFFERENT popular current ones that fit what they typed, each as its own product with every shop you saw selling it. Do not return just one model.' : '',
    ].filter(Boolean).join('\n');
    // Shops are searched in waves, the likeliest first. As soon as the best match is
    // found at ENOUGH_HERE shops, searching stops and lookups still running are cancelled.
    // Outside the UK there is no hand-checked shop list: the whole web is searched (for
    // shops in that country), then searched again for shops not yet found. Same budget.
    // Plans kept from before may still name shops we have not checked.
    plan.specialist = home ? (plan.specialist || []).filter((d) => retailerForUrl('https://' + d)) : [];
    const plannedWaves = home ? wavePlan(level, plan)
      : [[{ shops: null, uses: level.open }], ...(level.lookups > 0 ? [[{ shops: null, uses: Math.max(1, Math.min(4, level.lookups * level.lookupUses)), more: true }]] : [])];
    const niche = (plan.specialist || []).length > 0;
    let merged = { products: [] };
    // If the strict checks leave nothing, show the closest products (same brand and kind
    // of item) rather than an empty page, marked as closest matches.
    const finish = () => {
      let r = toResult(term, merged, plan.specialist || [], { market, size, typed: query });
      if (!r.groups.length) {
        const loose = toResult(term, merged, plan.specialist || [], { relaxed: true, market, size, typed: query });
        if (loose.groups.length) { r = loose; r.closestOnly = true; r.exact = false; }
      }
      r.query = query;
      if (size) r.size = { unit: size.unit, value: size.value, label: size.label, about: aboutUk(size, query) };
      return r;
    };
    let result = finish();
    let anyOk = false;
    // Shops with a price so far. Trusted shops' pages in the search results are opened early,
    // and one whose price has been read counts too, once Claude has said what the product is:
    // it joins the list before prices are checked (addSkipped).
    const priced = () => {
      const have = shopHosts(result);
      if (pagesRead && home && level.together && verify && result.groups[0]) for (const x of pagesRead() || []) if (sameName(result.groups[0].label, x.title)) have.add(hostOf(x.url));
      return have.size;
    };
    const enough = () => (several ? result.groups.length >= 8 : priced() >= ENOUGH_HERE + SHOPS_BUFFER);
    const plenty = () => (several ? result.groups.length >= 5 : priced() >= ENOUGH_HERE);
    // The early lookups are only any use if the plan agrees on what was typed.
    if (aheads.length && (pick || wearHint)) { for (const a of aheads) { a.aborts.forEach((x) => x()); if (!a.lk.hunt) budget.giveBack(a.grant); } aheads.length = 0; }
    // Big shops are being asked already: only what the plan adds to them is still to do.
    if (aheads.some((a) => a.lk.shops)) {
      const asking = new Set(aheads.flatMap((a) => a.lk.shops || []));
      const rest = plan.category !== freely.name ? (plan.shops || []).filter((d) => !asking.has(d)).slice(0, 10) : [];
      plannedWaves[0] = [...aheads.filter((a) => !a.lk.hunt).map((a) => a.lk), ...plannedWaves[0].filter((lk) => lk.shops && lk.shops === plan.specialist), ...(rest.length ? [{ shops: rest, uses: level.lookupUses }] : [])];
    }
    // Bargain hunt: one extra whole-web look (about 1p) aimed only at undercutting the
    // cheapest price found so far, at shops not already in the comparison. On Quick and
    // Standard it starts as soon as two shops have a price, otherwise while prices are
    // being checked. Its finds are checked like every other offer.
    const huntAborts = [];
    let huntPart = null, huntCut = false;
    const loadPages = (data) => { if (glance) for (const p of data.products || []) for (const o of p.offers || []) { const url = cleanUrl(String(o.url || '')); if (url && !isListingUrl(url)) glance(url); } };
    const hunt = (alsoSkip = []) => {
      const low = result.groups[0] && result.groups[0].offers[0];
      if (several || !(bargainUses > 0 && low && low.price > 0)) return null; // several products: no single one to undercut
      const hint = `We already have it for ${home ? '£' + low.price.toFixed(2) : low.price.toFixed(2) + ' ' + market.currency} at ${low.retailer}. Look only for the SAME product (same size and pack) for LESS, including delivery, at other well-known ${home ? 'UK shops' : `shops that deliver to ${market.name}`}: specialist, sports, outdoor, hobby and trade retailers with a long-standing name. Never a shop you do not know, or one named after the brand or product: those are often fake. Skip shops already listed. If nothing is cheaper, return an empty products list.${wearHint ? '\n' + wearHint : ''}`;
      return askClaude(term, null, bargainUses, huntAborts, { model: level.model, tracker, used: { n: 0, aborted: false }, exclude: [...shopHosts(result), ...alsoSkip], hint, market, onPages, pages: allPages, onPart: (d) => { huntPart = d; loadPages(d); } })
        .catch((e) => { if (!huntCut) errors.push('bargain ' + String(e.status || e.name)); return huntPart; });
    };
    // On Quick and Standard in the UK it runs beside the other lookups from the start, at
    // shops they are not looking at, instead of waiting for a price to beat.
    const huntFirst = home && level.together && !several && bargainUses > 0;
    const huntHint = huntWords(wearHint);
    const huntHosts = new Set(), otherHosts = new Set();
    let hurried = false; // the clock stopped lookups that were still running
    let hunting = null;
    for (let w = 0; w < plannedWaves.length && !enough() && (budget.left > 0 || (w === 0 && aheads.length)); w++) {
      const aborts = [];
      const early = (lk) => (w === 0 ? aheads.find((a) => a.lk === lk || (!lk.shops && !a.lk.shops && Boolean(lk.hunt) === Boolean(a.lk.hunt))) : null);
      const callFor = (lk, fresh) => { const a = early(lk); return a ? { lk, grant: a.grant, used: a.used, ahead: a } : { lk, grant: fresh(), used: { n: 0, aborted: false } }; };
      let calls = plannedWaves[w].map((lk) => callFor(lk, () => budget.take(lk.uses)));
      calls = calls.filter((c) => c.grant > 0);
      if (w === 0 && huntFirst) calls.push(callFor({ shops: null, hunt: true }, () => bargainUses));
      const before = merged;
      const parts = calls.map(() => null); // what each lookup has found so far
      const joinTo = w > 0 && !several && result.groups[0] ? result.groups[0].label : null;
      const beingSearched = calls.flatMap((c) => c.lk.shops || []);
      allAsked.push(...beingSearched);
      let done = 0, cut = false, grace = null;
      const stop = () => { if (since() >= target * CLOCK[0][0] && target > 0 && done < calls.length) hurried = true; cut = true; aborts.forEach((x) => x()); };
      // The bargain hunt often finds the cheapest price, so looking only stops once it has
      // had its say, or BARGAIN_WAIT_MS later, or when the time is nearly up.
      const huntAt = calls.findIndex((c) => c.lk.hunt);
      let stopping = null, lastWords = null, huntOver = huntAt < 0;
      const stopSoon = () => {
        if (cut) return;
        if (huntOver || !(target > 0) || since() >= target * LAST_CALL) return stop();
        stopping ||= setTimeout(stop, BARGAIN_WAIT_MS());
        if (parts[huntAt]) lastWords ||= setTimeout(stop, 700); // time for its next offer or two
      };
      const took = (i, f, whole) => {
        if (cut || !f) return;
        if (joinTo && (f.products || [])[0]) f.products[0].name = joinTo;
        if (calls[i].lk.hunt && result.groups[0] && (f.products || [])[0]) f.products[0].name = result.groups[0].label;
        for (const p of f.products || []) for (const o of p.offers || []) (calls[i].lk.hunt ? huntHosts : otherHosts).add(hostOf(String(o.url || '')));
        if (w === 0) for (const p of (f.products || [])) for (const o of (p.offers || [])) o.open = true; // whole-web wave
        parts[i] = f;
        merged = parts.reduce((m, x) => (x ? merge(m, x) : m), before);
        result = finish();
        // Shops' pages start loading now, while other lookups are still running, so the
        // price check that follows finds them ready. Page visits are free.
        if (warm) warm(result);
        const n = shopHosts(result).size;
        if (n && !times.firstShop) times.firstShop = since();
        if (onFound) onFound(n);
        if (whole && enough() && !level.together) return stop();
        if (level.together && !huntFirst && !hunting && n >= 2) hunting = hunt(beingSearched);
        if (stopping && i === huntAt) stopSoon();
        overdue();
      };
      // The clock: the later it gets, the fewer shops are needed to stop looking.
      const overdue = () => {
        if (!(target > 0) || cut) return;
        const n = several ? result.groups.length : priced();
        for (const [part, need] of CLOCK) if (since() >= target * part && n >= Math.min(need, several ? 5 : ENOUGH_HERE)) return stopSoon();
      };
      const clocks = target > 0 ? CLOCK.map(([part]) => setTimeout(overdue, Math.max(0, target * part - since()) + 5)) : [];
      // Quick and Standard: with enough shops found, the lookups still running get a little
      // longer to finish what they are writing (less when there are plenty), then stop.
      const hurry = () => {
        if (!level.together || cut || !done || done >= calls.length || !plenty()) return;
        const wait = enough() ? GRACE_MS() / 2 : GRACE_MS();
        if (grace && grace.wait <= wait) return;
        if (grace) clearTimeout(grace.timer);
        grace = { wait, timer: setTimeout(stopSoon, wait) };
      };
      await Promise.all(calls.map((c, i) => {
        const onPart = (d) => { took(i, d); hurry(); };
        if (c.ahead) {
          aborts.push(...c.ahead.aborts);
          c.ahead.onPart = onPart;
          if (c.ahead.part) onPart(c.ahead.part);
        }
        return (c.ahead ? c.ahead.promise : askClaude(term, c.lk.shops, c.grant, aborts, { model: level.model, tracker, used: c.used, market, hint: c.lk.hunt ? huntHint : wearHint, exclude: c.lk.hunt ? beingSearched : c.lk.more ? [...shopHosts(result)] : [], onPart, onPages, pages: allPages }))
          .then((f) => { if (f) { anyOk = true; took(i, f, true); } })
          .catch((e) => {
            if (parts[i]) anyOk = true; // cut short, but the offers it had written count
            if (!cut) errors.push((c.lk.hunt ? 'bargain ' : '') + String((e.status || e.name) + ' ' + (e.error?.error?.message || e.message || '')).slice(0, 120));
          })
          // Unused searches go back to the budget; a cancelled lookup keeps its whole share,
          // since how many it ran is not known for sure.
          .finally(() => { done++; if (i === huntAt) { huntOver = true; if (stopping) stopSoon(); } hurry(); if (!c.used.aborted && !c.lk.hunt) budget.giveBack(c.grant - c.used.n); });
      }));
      for (const t of [grace && grace.timer, stopping, lastWords, ...clocks]) clearTimeout(t);
    }
    times.looked = since();
    if (!anyOk && errors.length) throw new Error('price search failed: ' + errors.join(' | '));
    if (!hunting && !huntFirst) hunting = hunt();
    // Check prices on the shops' own pages; if too few shops survive and searches are
    // left, one more whole-web lookup looks for shops not already found. Against the clock,
    // that is only started with time for it to help, unless there is next to nothing.
    let topUp = null, topPart = null, topCut = false, topTimer = null;
    result.trail = { asked: [...new Set(allAsked)], pages: [...new Set(allPages.map((p) => hostOf(p.url)))], said: result.groups.flatMap((g) => g.offers.map((o) => hostOf(o.url) + (o.price > 0 ? ' ' + o.price : ''))) };
    if (home && !several && verify) result.sourceStats.added = addSkipped(result, allPages, term, { size, typed: query });
    if (verify && result.groups.length) {
      await verify(result, checkFor());
      result.verified = true;
      const have = shopHosts(result);
      const thin = several ? !result.groups.length : have.size < 2;
      if ((several ? result.groups.length < 4 : have.size < ENOUGH_HERE) && budget.left > 0 && (thin || left() > 5500)) {
        const grant = budget.take(Math.min(budget.left, 3));
        const used = { n: 0, aborted: false };
        const aborts = [];
        // Shops on our own list that have not been asked yet come first: most of what the
        // open web returns is not on the list and would be left out.
        const asked = new Set(allAsked), fresh = home ? (plan.shops || []).filter((d) => !asked.has(d)).slice(0, 10) : [];
        topUp = askClaude(term, fresh.length >= 4 ? fresh : null, grant, aborts, { model: level.model, tracker, used, exclude: several ? [] : [...have], hint: wearHint, market, onPages, pages: allPages, onPart: (d) => { topPart = d; loadPages(d); } })
          .catch((e) => { if (!topCut) errors.push('top-up ' + String(e.status || e.name)); return topPart; })
          .finally(() => budget.giveBack(grant - used.n));
        // With next to nothing found it gets a little longer than the clock, but never for ever.
        if (target > 0) topTimer = setTimeout(() => { topCut = true; aborts.forEach((x) => x()); }, thin ? Math.max(left(), LAST_TRY_MS()) : left());
      }
    }
    // No shop's price was known until its page was read: hunt now instead.
    if (!hunting && !huntFirst) hunting = hunt();
    // With enough shops checked, a slow hunt is not worth much more of a wait.
    let patience = null;
    if (hunting && verify && !topUp && shopHosts(result).size >= ENOUGH_HERE) patience = setTimeout(() => { huntCut = true; huntAborts.forEach((x) => x()); }, BARGAIN_WAIT_MS());
    const [extra, bargain] = await Promise.all([topUp, hunting]);
    clearTimeout(patience); clearTimeout(topTimer);
    const before = shopHosts(result).size;
    let grew = false;
    for (const f of [extra, bargain]) {
      if (!f || !(f.products || []).some((p) => (p.offers || []).length)) continue;
      if (result.groups[0] && !several) f.products[0].name = result.groups[0].label;
      for (const p of f.products) for (const o of (p.offers || [])) o.open = true;
      merged = merge(merged, f);
      grew = true;
    }
    if (grew) {
      result = finish();
      if (verify) { await verify(result, checkFor()); result.verified = true; }
    }
    // No price at all is the worst answer, so look once more across the whole web (about
    // 1p, only when this happens) for shops that show their price.
    const rescueUses = Math.max(0, Math.round(Number(process.env.RESCUE_SEARCHES ?? 1)));
    if (verify && rescueUses > 0 && !hasPrice(result)) {
      const hint = `Shops we already tried did not show a price. Find ${home ? 'big UK shops' : `shops that deliver to ${market.name}`} selling it with the price clearly shown in the search results, and give up to 6 offers. If the search covers several models, choose popular current ones.${wearHint ? '\n' + wearHint : ''}`;
      const aborts = [];
      let part = null;
      const last = target > 0 ? setTimeout(() => aborts.forEach((x) => x()), LAST_TRY_MS()) : null;
      const f = await askClaude(term, null, rescueUses, aborts, { model: level.model, tracker, used: { n: 0, aborted: false }, hint, market, onPages, onPart: (d) => { part = d; loadPages(d); } }).catch((e) => { errors.push('rescue ' + String(e.status || e.name)); return part; }).finally(() => clearTimeout(last));
      if (f && (f.products || []).some((p) => (p.offers || []).length)) {
        for (const p of f.products) for (const o of (p.offers || [])) o.open = true;
        const old = result;
        merged = merge(merged, f);
        result = finish();
        await verify(result, target > 0 ? { budgetMs: 4000, softMs: 1200 } : {});
        result.verified = true;
        if (!hasPrice(result) && (old.alsoAt || []).length > (result.alsoAt || []).length) result = old;
      }
      result.sourceStats.rescue = { found: hasPrice(result) };
    }
    if (extra) result.sourceStats.topUp = true;
    if (hunting) result.sourceStats.bargain = { added: bargain && grew ? Math.max(0, shopHosts(result).size - before) : 0 };
    if (huntFirst) result.sourceStats.bargain = { added: [...shopHosts(result)].filter((h) => huntHosts.has(h) && !otherHosts.has(h)).length };
    if (level.checkModel && result.groups.length) {
      const chk = await checkOffers(size ? `${size.rest} (they need ${size.label}; most titles do not name the size, so never drop an offer for that)` : query, result, level.checkModel, tracker);
      result.sourceStats.check = { model: level.checkModel, ...chk };
    }
    result.sourceStats.category = category.name;
    result.sourceStats.searchedFor = term;
    result.sourceStats.niche = niche;
    result.sourceStats.level = level.name;
    result.sourceStats.searchCap = level.maxSearches;
    result.vague = Boolean(plan.vague);
    const said = worn ? saidAbout(query) : '';
    result.suggestions = (plan.suggestions || []).map((s) => withSaid(s, said));
    const colours = ((plan.choices || []).find((c) => /colou?r/i.test(c.ask)) || {}).options || [];
    result.choices = worn ? wearChoices(query, { kind: wearKind(query) || (FASHION_CATEGORY.test(plan.category) ? 'clothes' : null), colours }) : plan.choices || [];
    if (pick) result.compared = pick;
    if (plan.error) result.sourceStats.planError = plan.error;
    result.sourceStats.searchErrors = errors;
    result.sourceStats.searchSeconds = Math.round(since() / 1000);
    // Few shops because time ran out: kept only for a short while, so the next person who asks
    // gets a fresh go at it.
    if (hurried && !several && shopHosts(result).size < ENOUGH_HERE + 1) result.short = true;
    result.sourceStats.times = { ...times, total: since() }; // milliseconds, for the owner's page
    result.level = level.name;
    result.cost = tracker.totals();
    return result;
  } catch (e) {
    e.cost = tracker.totals(); // a failed search still cost money
    throw e;
  }
}

// Adds products from partner shops' own product feeds (lib/awin.mjs) to a UK result.
// A feed product joins a product already found when the barcode matches or it is clearly
// the same thing; otherwise products the search clearly asked for become new entries.
// Offers stay sorted cheapest first: being a partner never moves a shop up.
export function addFeedOffers(result, hits, query, { maxNewGroups = 4 } = {}) {
  if (!result || !Array.isArray(result.groups) || !hits || !hits.length || result.feedAdded) return 0;
  result.feedAdded = true;
  let added = 0;
  const toOffer = (h) => {
    const known = retailerForUrl(h.url);
    if (!known) return null; // only shops on our list or approved partners
    return {
      id: idFor(h.url), retailer: known.name, tier: known.partner ? 'partner' : 'established',
      title: h.name, price: h.price, url: h.url, image: h.image, logo: null,
      delivery: h.deliveryCost === 0 ? 'Free delivery' : null, deliveryCost: h.deliveryCost,
      gtin: h.gtin || undefined, lowStock: h.lowStock || undefined, source: 'feed',
    };
  };
  const fresh = [];
  for (const h of hits) {
    if (!rightThing(query, query, h.name, h.url)) continue;
    const o = toOffer(h);
    if (!o) continue;
    let g = result.groups.find((x) => h.gtin && x.offers.some((y) => y.gtin && y.gtin === h.gtin));
    if (!g) g = result.groups.find((x) => sameName(x.label, h.name) || rightThing(x.label, x.label, h.name, h.url) && relevance(keyTokens(x.label), h.name) >= 0.8);
    if (g) {
      if (g.offers.some((y) => y.retailer === o.retailer)) continue;
      g.offers.push(o);
      added++;
    } else fresh.push(o);
  }
  // Feed products that matched nothing found by the search: group by barcode or name.
  const newGroups = [];
  for (const o of fresh) {
    let g = newGroups.find((x) => (o.gtin && x.offers.some((y) => y.gtin === o.gtin)) || sameName(x.label, o.title));
    if (!g) {
      if (newGroups.length >= maxNewGroups) continue;
      g = { key: o.id, label: tidyName(o.title).slice(0, 120), size: null, offers: [] };
      newGroups.push(g);
    }
    if (g.offers.some((y) => y.retailer === o.retailer)) continue;
    g.offers.push(o);
    added++;
  }
  result.groups.push(...newGroups);
  for (const g of result.groups) g.offers.sort((a, b) => (a.price == null) - (b.price == null) || byTotal(a, b));
  return added;
}
