// Finds prices by having Claude search the live web for each product.
// Claude searches UK shops, reads their pages and reports each offer it found as JSON.
// Offers are then kept only when the link lands on a retailer in the allow-list
// (lib/retailers.mjs), grouped by product, and sorted cheapest first, so the paywall in
// lib/paywall.mjs can lock the cheapest one exactly as before.

import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { retailerForUrl } from './retailers.mjs';
import { cleanUrl } from './parse.mjs';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const MAX_SEARCHES = Number(process.env.CLAUDE_MAX_SEARCHES || 8);

const SYSTEM = `You find the current UK prices of a product that a shopper typed in.

Use web search to look the product up at several different UK retailers (for example Amazon UK, Argos, Currys, John Lewis, AO, Very, Tesco, Boots, the brand's own UK shop, and specialist shops for the category). Open retailer pages where needed to read the actual current price. Aim for 5 to 12 offers from different retailers.

Rules:
- Only UK retailers selling new items, priced in pounds sterling.
- Never include eBay, marketplaces, auction sites, second-hand or refurbished listings, or price-comparison sites.
- Every offer must have the retailer's own product page address (not a search page, not a comparison site), and a price you saw on that page or in a search result for that page. Never guess or estimate a price.
- Group offers of exactly the same product (same model, size, colour where it matters to price) together. If the search is broad, return up to 4 products that best match it.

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
  for (const p of data?.products || []) {
    const seen = new Set();
    const offers = [];
    for (const o of p.offers || []) {
      const price = Math.round(Number(o.price) * 100) / 100;
      const url = cleanUrl(String(o.url || ''));
      if (!url || !(price > 0)) continue;
      const shop = retailerForUrl(url);
      if (!shop || seen.has(shop.name)) continue; // allow-listed shops only, one offer each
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
    offers.sort((a, b) => a.price - b.price);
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
    fetchedAt: Date.now(),
  };
}

export async function aiSearch(query) {
  const messages = [{ role: 'user', content: `Find the best current UK prices for: ${query}` }];
  const tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: MAX_SEARCHES, user_location: { type: 'approximate', country: 'GB' } },
    { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: MAX_SEARCHES },
  ];

  let response;
  // Long searches can pause part-way; send the reply back to let Claude carry on.
  for (let turn = 0; turn < 4; turn++) {
    response = await getClient().beta.messages.stream({
      model: MODEL,
      // If the model declines a request, the API retries it on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      max_tokens: 32000,
      output_config: { effort: 'medium' },
      system: SYSTEM,
      tools,
      messages,
    }).finalMessage();
    if (response.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: response.content });
  }

  if (response.stop_reason === 'refusal') return toResult(query, null);
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return toResult(query, parseJson(text));
}
