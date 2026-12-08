// Finds prices by having Claude search the live web for each product.
// Claude searches UK shops, reads their pages and reports each offer it found as JSON.
// Offers are then kept only when the link lands on a retailer in the allow-list
// (lib/retailers.mjs), grouped by product, and sorted cheapest first, so the paywall in
// lib/paywall.mjs can lock the cheapest one exactly as before.

import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { retailerForUrl } from './retailers.mjs';
import { cleanUrl } from './parse.mjs';
import { categorise } from './categories.mjs';
import { tokens, relevance } from './offers.mjs';

// Haiku is the cheapest Claude model; reading search results is well within what it does well.
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const MAX_SEARCHES = Number(process.env.CLAUDE_MAX_SEARCHES || 4);

const SYSTEM = `You find the current UK prices of a product that a shopper typed in.

Use web search to look the product up at several different UK retailers (for example Amazon UK, Argos, Currys, John Lewis, AO, Very, Tesco, Boots, the brand's own UK shop, and specialist shops for the category). Your searches only return pages from UK shops that sell this kind of product. You have at most 4 searches: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis". Aim for 5 to 10 offers from different retailers. Be quick: do not open pages, just report what the search results show.

Rules:
- Only UK retailers selling new items, priced in pounds sterling.
- Never include eBay, marketplaces, auction sites, second-hand or refurbished listings, or price-comparison sites.
- Every offer must have the retailer's own product page address (not a search page, not a comparison site), Give the price when the search result shows one; otherwise give null and the shop's page will be read for it. Never guess or estimate a price.
- Put every offer for the same product under ONE product, even if the shops word the title differently. Only split into separate products when the model or size is genuinely different. If the search is broad, return up to 4 products that best match it.

When you are done, reply with only this JSON and nothing else:
{"products":[{"name":"short product name","offers":[{"retailer":"Retailer name","price":123.45,"url":"https://...","title":"title on the retailer page","delivery":"delivery note or null","image":"product image address or null"}]}]}
If you found nothing reliable, reply {"products":[]}.`;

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
export function toResult(query, data) {
  const groups = [];
  // How many offers Claude reported, and why any were left out (shown for checking).
  const stats = { offersFound: 0, noPriceOrLink: 0, notOnApprovedList: [], sameShopTwice: 0 };
  for (const p of data?.products || []) {
    const seen = new Set();
    const offers = [];
    for (const o of p.offers || []) {
      stats.offersFound++;
      const n = Math.round(Number(o.price) * 100) / 100;
      const price = n > 0 ? n : null; // no price yet: read from the shop's page afterwards
      const url = cleanUrl(String(o.url || ''));
      if (!url) { stats.noPriceOrLink++; continue; }
      const shop = retailerForUrl(url);
      if (!shop) { stats.notOnApprovedList.push(new URL(url).hostname); continue; } // allow-listed shops only
      if (seen.has(shop.name)) { stats.sameShopTwice++; continue; } // one offer per shop
      seen.add(shop.name);
      offers.push({
        id: idFor(url),
        retailer: shop.name,
        tier: 'trusted',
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
    groups.push({ key: offers[0].id, label: String(p.name || query).slice(0, 120), size: null, offers });
  }
  // Products compared across the most shops first.
  groups.sort((a, b) => b.offers.length - a.offers.length);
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

async function askClaude(query, shops, searches) {
  const messages = [{ role: 'user', content: `Find the best current UK prices for: ${query}` }];
  const tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: searches, allowed_domains: shops, user_location: { type: 'approximate', country: 'GB' } },
  ];
  let response;
  // Long searches can pause part-way; send the reply back to let Claude carry on.
  for (let turn = 0; turn < 3; turn++) {
    response = await getClient().messages.stream({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: 'low' },
      system: SYSTEM.replace('You have at most 4 searches: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis".', searches === 1 ? 'You have exactly 1 search: search for the product name on its own, which returns product pages from several shops at once.' : `You have at most ${searches} searches.`),
      tools,
      messages,
    }).finalMessage();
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
    const pt = tokens(p.name);
    const same = products.find((x) => relevance(tokens(x.name), p.name) >= 0.7 && relevance(pt, x.name) >= 0.7);
    if (same) same.offers.push(...(p.offers || []));
    else products.push(p);
  }
  return { products };
}

export async function aiSearch(query) {
  // Only search the shops that sell this kind of thing (see lib/categories.mjs).
  const category = categorise(query);
  // Several one-search lookups run side by side, each over a share of the shops: the
  // wait is that of a single search, and between them they reach more shops.
  const parts = Number(process.env.CLAUDE_PARALLEL || 3);
  const shares = Array.from({ length: parts }, () => []);
  category.shops.forEach((d, i) => shares[i % parts].push(d));
  const started = Date.now();
  const found = await Promise.all(shares.map((shops) => askClaude(query, shops, 1).catch(() => null)));
  if (found.every((f) => f === null)) throw new Error('price search failed');
  const result = toResult(query, found.reduce((acc, f) => merge(acc, f), { products: [] }));
  result.sourceStats.category = category.name;
  result.sourceStats.searchSeconds = Math.round((Date.now() - started) / 1000);
  return result;
}
