// Finds prices by having Claude search the live web for each product.
// Claude searches UK shops, reads their pages and reports each offer it found as JSON.
// Offers are then kept only when the link lands on a retailer in the allow-list
// (lib/retailers.mjs), grouped by product, and sorted cheapest first, so the paywall in
// lib/paywall.mjs can lock the cheapest one exactly as before.

import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { retailerForUrl, isBlocked } from './retailers.mjs';
import { cleanUrl } from './parse.mjs';
import { categorise, categoryByName, CATEGORY_NAMES, ALL_CATEGORIES } from './categories.mjs';
import { tokens, relevance } from './offers.mjs';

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
- Never include eBay, marketplaces, auction sites, second-hand or refurbished listings, or price-comparison sites.
- Every offer must have the retailer's own product page address (not a search page, not a comparison site), Always give the price when the search result or snippet shows one, as most shops' pages cannot be read afterwards; otherwise give null and the shop's page will be read for it. Never guess or estimate a price. Give the price for exactly this item as shown now; if the result only shows a range, a "from" price, a different size or colour's price, or a price that is not clearly this item's, give null.
- Put every offer for the same product under ONE product, even if the shops word the title differently. Only split into separate products when the model or size is genuinely different. If the search is broad, return up to 4 products that best match it.

When you are done, reply with only this JSON and nothing else:
{"products":[{"name":"short product name (no notes or comments)","offers":[{"retailer":"Retailer name","price":123.45,"url":"https://...","title":"title on the retailer page","delivery":"delivery note or null","image":"product image address or null"}]}]}
If you found nothing reliable, reply {"products":[]}.`;

// For open-web searches: never marketplaces, second-hand or comparison sites.
const OPEN_BLOCKED = ['ebay.co.uk', 'ebay.com', 'etsy.com', 'amazon.com', 'aliexpress.com', 'temu.com', 'wish.com', 'shein.co.uk', 'vinted.co.uk', 'depop.com', 'gumtree.com', 'facebook.com', 'onbuy.com', 'fruugo.co.uk', 'idealo.co.uk', 'pricespy.co.uk', 'pricerunner.com', 'reddit.com', 'youtube.com', 'pinterest.com', 'wikipedia.org'];

// Brand names people type in many ways. When one is in the search, it is searched as the
// brand and every result must be that brand: "offwhite jumper" never returns a cream
// jumper from another label.
const BRANDS = [
  ['Off-White', /\boff[\s-]?white\b/i, /\b[Oo]ff-[Ww]hite\b|\b[Oo]ff[Ww]hite\b|OFF[ -]WHITE|OFFWHITE|c\/o [Vv]irgil/], ['Stone Island', /\bstone[\s-]?island\b/i], ['C.P. Company', /\bc\.?\s?p\.?\s?company\b|\bcp\s?comp/i],
  ['Palace', /\bpalace\b/i], ['Supreme', /\bsupreme\b/i], ['Corteiz', /\bcorteiz|crtz\b/i], ['Trapstar', /\btrapstar\b/i],
  ['Moncler', /\bmoncler\b/i], ['Canada Goose', /\bcanada\s?goose\b/i], ['The North Face', /\bnorth\s?face\b|\btnf\b/i],
  ['Ralph Lauren', /\bralph\s?lauren\b/i], ['Fear of God Essentials', /\bessentials\b|\bfear\s?of\s?god\b/i], ['Represent', /\brepresent\b/i],
  ['Balenciaga', /\bbalenciaga\b/i], ['Gucci', /\bgucci\b/i], ['Prada', /\bprada\b/i], ['Burberry', /\bburberry\b/i],
  ['Arc\'teryx', /\barc'?\s?teryx\b/i], ['Carhartt', /\bcarhartt\b/i], ['Stussy', /\bst[uü]ssy\b/i], ['Hugo Boss', /\bhugo\s?boss\b/i],
  ['Lacoste', /\blacoste\b/i], ['Polo Ralph Lauren', /\bpolo\s?ralph\b/i], ['Amiri', /\bamiri\b/i], ['Rhude', /\brhude\b/i],
  ['Hellstar', /\bhellstar\b/i], ['Sp5der', /\bsp5der|spider\s?worldwide\b/i], ['Broken Planet', /\bbroken\s?planet\b/i], ['Syna World', /\bsyna\b/i],
  ['Topps', /\btopps\b/i], ['Panini', /\bpanini\b/i], ['Pokémon', /\bpok[eé]mon\b/i],
];
export function brandIn(query) {
  const hit = BRANDS.find(([, re]) => re.test(query));
  return hit ? { name: hit[0], re: hit[1], titleRe: hit[2] || hit[1] } : null;
}

let client;
const getClient = () => (client ||= new Anthropic());

function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

const idFor = (url) => crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);

// Turns Claude's reply into the result shape the rest of the site expects.
const ACCESSORY = /\b(case|cover|covers|skin|protector|charger|cable|strap|band|refill|replacement|spare|compatible|for use with|adapter|holder|stand|mount|sleeve|pouch)\b/i;
const STOP = new Set(['the', 'a', 'an', 'and', 'for', 'with', 'of', 'in', 'new', 'uk', 'buy', 'cheap', 'cheapest', 'best', 'price']);
const keyTokens = (s) => tokens(s).filter((t) => !STOP.has(t));

// Drops offers that are clearly a different thing from what was asked for.
function rightThing(query, productName, title) {
  const asked = String(query).toLowerCase();
  const brand = brandIn(query);
  if (brand && !brand.titleRe.test(title)) return false;
  // An accessory "for" the product (e.g. "Case for AirPods 4"), not the product itself.
  // "AirPods 4 with Charging Case" is still the product, so only these patterns count.
  const t = String(title).toLowerCase();
  if (!ACCESSORY.test(asked) && (/\b(compatible with|for use with|replacement)\b/.test(t) || new RegExp('^\\W*(\\w+\\s+){0,3}' + ACCESSORY.source + '[^,]*\\bfor\\b', 'i').test(t))) return false;
  const pn = keyTokens(String(productName).replace(/\([^)]*\)/g, ' '));
  if (pn.length && relevance(pn, title) < 0.5) return false;
  // Numbers in the search (the 5 in "ps5", the 4 in "airpods 4") must be in the title.
  const runs = (x) => String(x).match(/\d+/g) || [];
  const have = new Set([...runs(title), ...runs(productName)]); // shops often leave set numbers out
  return runs(query).every((n) => have.has(n));
}

export function toResult(query, data, extraShops = []) {
  const groups = [];
  // How many offers Claude reported, and why any were left out (shown for checking).
  const stats = { wrongProduct: 0, offersFound: 0, noPriceOrLink: 0, notOnApprovedList: [], sameShopTwice: 0 };
  for (const p of data?.products || []) {
    const seen = new Set();
    const offers = [];
    for (const o of p.offers || []) {
      stats.offersFound++;
      const n = Math.round(Number(o.price) * 100) / 100;
      const price = n > 0 ? n : null; // no price yet: read from the shop's page afterwards
      const url = cleanUrl(String(o.url || ''));
      if (!url) { stats.noPriceOrLink++; continue; }
      if (!rightThing(query, p.name || query, String(o.title || p.name || ''))) { stats.wrongProduct = (stats.wrongProduct || 0) + 1; continue; }
      let shop = retailerForUrl(url);
      if (!shop && !isBlocked(url)) {
        // Specialist shops not on our hand-checked list: allowed when they are UK shops
        // (.uk address) or ones the planner named for this kind of item.
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
        if (o.open || /\.uk$/.test(host) || extraShops.some((d) => host === d || host.endsWith('.' + d))) {
          shop = { name: String(o.retailer || host).slice(0, 40), tier: 'specialist' };
        }
      }
      if (!shop) { stats.notOnApprovedList.push(new URL(url).hostname); continue; } // allow-listed shops only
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
      });
    }
    if (!offers.length) continue;
    offers.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    groups.push({ key: offers[0].id, label: String(p.name || query).replace(/\s*\([^)]*(match|found)[^)]*\)/gi, '').slice(0, 120), size: null, offers });
  }
  // Closest match to the search first, then products compared across the most shops.
  const qt = keyTokens(query);
  const score = (g) => (qt.length ? relevance(qt, g.label) : 1) * 10 + Math.min(g.offers.length, 6);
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

async function askClaude(query, shops, searches, aborts = []) {
  const messages = [{ role: 'user', content: `Find the best current UK prices for: ${query}` }];
  const tools = [
    shops
      ? { type: 'web_search_20260318', name: 'web_search', max_uses: searches, allowed_domains: shops, user_location: { type: 'approximate', country: 'GB' } }
      : { type: 'web_search_20260318', name: 'web_search', max_uses: searches, blocked_domains: OPEN_BLOCKED, user_location: { type: 'approximate', country: 'GB' } },
  ];
  let response;
  // Long searches can pause part-way; send the reply back to let Claude carry on.
  for (let turn = 0; turn < 3; turn++) {
    const stream = getClient().messages.stream({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: 'low' },
      system: SYSTEM.replace('You have at most 4 searches: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis".', searches === 1 ? 'You have exactly 1 search: search for the product name on its own, which returns product pages from several shops at once.' : `You have at most ${searches} searches: search for the product name on its own first, then, if fewer than 4 shops came up, search the product name together with the name of a shop that is missing.`),
      tools,
      messages,
    }, { maxRetries: 1 });
    aborts.push(() => stream.abort());
    const timer = setTimeout(() => stream.abort(), 30000); // never keep the shopper waiting
    try { response = await stream.finalMessage(); } finally { clearTimeout(timer); }
    if (response.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: response.content });
  }
  if (response.stop_reason === 'refusal') return null;
  return parseJson(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

// Puts the products two searches found into one list, joining the same product.
function merge(a, b) {
  const products = [...(a?.products || [])].map((p) => ({ ...p, offers: [...(p.offers || [])] }));
  for (const p of b?.products || []) {
      const nums = (n) => keyTokens(n).filter((t) => /\d/.test(t)).sort().join(' ');
    const same = products.find((x) => nums(x.name) === nums(p.name) && (relevance(keyTokens(x.name), p.name) >= 0.6 || relevance(keyTokens(p.name), x.name) >= 0.6));
    if (same) same.offers.push(...(p.offers || []));
    else products.push(p);
  }
  return { products };
}

// Works out what kind of shop sells this. Known words decide it for free; when the
// words don't settle it (brands, unusual items), a tiny no-search Claude call picks the
// category, which costs a fraction of a penny and saves searching the wrong shops.
const categoryMemo = new Map();
export async function smartCategory(query) {
  const quick = categorise(query);
  if (quick.name !== 'General') return quick;
  const k = query.toLowerCase().trim();
  if (categoryMemo.has(k)) return categoryMemo.get(k);
  let picked = quick;
  try {
    const r = await getClient().messages.create({
      model: MODEL,
      max_tokens: 20,
      system: `Pick which kind of UK shop sells what the shopper typed. Reply with exactly one of: ${CATEGORY_NAMES.join('; ')}; General.`,
      messages: [{ role: 'user', content: query }],
    }, { timeout: 8000, maxRetries: 0 });
    const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    picked = categoryByName(text.replace(/[.\n]/g, '')) || quick;
  } catch { /* fall back to general shops */ }
  if (categoryMemo.size > 2000) categoryMemo.clear();
  categoryMemo.set(k, picked);
  return picked;
}

const ENOUGH = Number(process.env.SHOPS_ENOUGH || 2);

// Before any paid web search, a tiny no-search Claude call (a fraction of a penny) plans
// it: what the product really is (fixing spelling and half-remembered names), which kind
// of shop sells it, and which of those shops are most likely to stock it. Plans are
// remembered, so the same search is never planned twice.
const planMemo = new Map();
const PLAN_SYSTEM = `You plan a UK shopping price search. The shopper typed a product, maybe misspelt, vague or without the usual keywords.
Shop categories and the shops in each:
${ALL_CATEGORIES.map((c) => `- ${c.name}: ${c.shops.join(', ')}`).join('\n')}
Reply with only JSON: {"specialist":["up to 8 domains of real UK-facing specialist shops for this kind of item that are NOT in the lists above (designer boutiques, collectables, sports memorabilia, niche brands' own UK shops); empty if the lists cover it"],"category":"one category name from the list","product":"what the shopper means, correctly spelt, as UK shops would word it. Keep it exactly as broad as they typed: if they named a brand and a type of item (\"stone island jumper\"), keep it that broad; never invent a specific model, size, year or number they did not type; if it does not exist exactly, the nearest real product","shops":["up to 12 shop domains copied from the lists above, the ones most likely to sell this exact product first; specialists before general shops"]}
When words could be a brand or label (Off-White, Palace, Stone Island, Supreme, Corteiz, Trapstar, Nike, Topps, Panini...), read them as the brand, not a colour or description: "offwhite jumper" means an Off-White brand jumper. Signed or collectable items (signed shirts, football cards, autographs) go to specialist memorabilia and card shops.
Example: "tom ford oud" -> {"category":"Beauty and health","product":"Tom Ford Oud Wood Eau de Parfum","shops":["theperfumeshop.com","thefragranceshop.co.uk","boots.com","johnlewis.com","selfridges.com","notino.co.uk","lookfantastic.com","superdrug.com"]}`;
export async function planSearch(query) {
  const k = query.toLowerCase().trim();
  if (planMemo.has(k)) return planMemo.get(k);
  const fallback = await smartCategory(query).catch(() => categorise(query));
  let plan = { category: fallback.name, product: query, shops: fallback.shops, specialist: [] };
  try {
    const r = await getClient().messages.create({
      model: MODEL,
      max_tokens: 400,
      system: PLAN_SYSTEM,
      messages: [{ role: 'user', content: brandIn(query) ? `${query}\n(The shopper means the brand ${brandIn(query).name}.)` : query }],
    }, { timeout: 10000, maxRetries: 1 });
    const j = parseJson(r.content.filter((x) => x.type === 'text').map((x) => x.text).join(''));
    const cat = ALL_CATEGORIES.find((c) => c.name.toLowerCase() === String(j?.category || '').toLowerCase());
    const known = new Set(ALL_CATEGORIES.flatMap((c) => c.shops));
    const picked = [...new Set((j?.shops || []).map((d) => String(d).toLowerCase().replace(/^www\./, '')).filter((d) => known.has(d)))];
    if (cat) {
      // The planner's picks first, then the rest of that category's shops as back-up.
      const shops = [...picked, ...cat.shops.filter((d) => !picked.includes(d))];
      const specialist = [...new Set((j.specialist || []).map((d) => String(d).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !isBlocked('https://' + d)))].slice(0, 8);
      plan = { category: cat.name, product: String(j.product || query).slice(0, 120), shops, specialist };
    }
  } catch (e) { plan.error = String(e.status || e.message).slice(0, 80); }
  if (planMemo.size > 2000) planMemo.clear();
  planMemo.set(k, plan);
  return plan;
}

export async function aiSearch(query) {
  const started = Date.now();
  const errors = [];
  const plan = await planSearch(query);
  const category = { name: plan.category, shops: plan.shops };
  const term = plan.product || query;
  // Shops are searched in small waves, the likeliest shops first. As soon as the best
  // match is found at ENOUGH shops, searching stops and any lookups still running are
  // cancelled, so each search only costs as much as it needs.
  const perWave = Number(process.env.CLAUDE_PARALLEL || 1);
  // Niche items (designer, collectables, small brands: the planner named specialist
  // shops for them) get one extra lookup at those specialist shops; everyday items stay at 2.
  const niche = (plan.specialist || []).length > 0;
  const waves = Number(process.env.CLAUDE_WAVES || 2) + (niche ? 1 : 0);
  const parts = perWave * waves;
  const per = Number(process.env.SHOPS_PER_LOOKUP || 10);
  const shares = Array.from({ length: parts }, (_, i) => category.shops.slice(i * per, (i + 1) * per));
  if (niche) shares.splice(perWave, perWave, ...Array.from({ length: perWave }, () => plan.specialist));
  let merged = { products: [] };
  const finish = () => { const r = toResult(term, merged, plan.specialist || []); r.query = query; return r; };
  let result = finish();
  let anyOk = false;
  const enough = () => (result.groups[0]?.offers.filter((o) => o.price > 0).length || 0) >= ENOUGH;
  for (let w = 0; w < waves && !enough(); w++) {
    // After the first wave, look for the exact product already found, at the shops not yet tried.
    const target = w > 0 && result.groups[0] ? result.groups[0].label : term;
    const aborts = [];
    await Promise.all(shares.slice(w * perWave, (w + 1) * perWave).filter((x) => x.length).map((shops) =>
      // Last wave with little found: search the whole web (minus marketplaces) instead.
      askClaude(target, w === waves - 1 ? null : shops, 1, aborts).then((f) => {
        if (!f) return;
        anyOk = true;
        if (target !== term) for (const p of (f.products || [])) p.name = target;
        if (w === waves - 1) for (const p of (f.products || [])) for (const o of (p.offers || [])) o.open = true; // whole-web wave
        merged = merge(merged, target !== term ? { products: (f.products || []).slice(0, 1) } : f);
        result = finish();
        if (enough()) aborts.forEach((a) => a()); // got 3: cancel the rest
      }).catch((e) => { if (e.name !== 'APIUserAbortError' || !enough()) errors.push(String((e.status || e.name) + ' ' + (e.error?.error?.message || e.message || '')).slice(0, 120)); })));
  }
  if (!anyOk && errors.length) throw new Error('price search failed: ' + errors.join(' | '));
  result.sourceStats.category = category.name;
  result.sourceStats.searchedFor = term;
  result.sourceStats.niche = niche;
  if (plan.error) result.sourceStats.planError = plan.error;
  result.sourceStats.searchErrors = errors;
  result.sourceStats.searchSeconds = Math.round((Date.now() - started) / 1000);
  return result;
}
