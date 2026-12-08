// Finds prices by having Claude search the live web for each product.
// Claude searches UK shops, reads their pages and reports each offer it found as JSON.
// Offers are then kept only when the link lands on a retailer in the allow-list
// (lib/retailers.mjs), grouped by product, and sorted cheapest first, so the paywall in
// lib/paywall.mjs can lock the cheapest one exactly as before.

import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { retailerForUrl } from './retailers.mjs';
import { cleanUrl } from './parse.mjs';

// Haiku is the cheapest Claude model; reading search results is well within what it does well.
const MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5';
const MAX_SEARCHES = Number(process.env.CLAUDE_MAX_SEARCHES || 4);

const SYSTEM = `You find the current UK prices of a product that a shopper typed in.

Use web search to look the product up at several different UK retailers (for example Amazon UK, Argos, Currys, John Lewis, AO, Very, Tesco, Boots, the brand's own UK shop, and specialist shops for the category). Your searches only return pages from major UK shops. You have at most 4 searches and can open at most 4 pages, so make each count: search for the product name on its own first (this returns product pages from many shops at once), then search again naming shops that are missing, for example "<product> Argos" or "<product> John Lewis". Aim for 5 to 10 offers from different retailers. Search results often show the price in the snippet; when they do not, open the retailer's page to read it.

Rules:
- Only UK retailers selling new items, priced in pounds sterling.
- Never include eBay, marketplaces, auction sites, second-hand or refurbished listings, or price-comparison sites.
- Every offer must have the retailer's own product page address (not a search page, not a comparison site), and a price you saw for that page, in a search result or on the page itself. Never guess or estimate a price.
- Put every offer for the same product under ONE product, even if the shops word the title differently. Only split into separate products when the model or size is genuinely different. If the search is broad, return up to 4 products that best match it.

When you are done, reply with only this JSON and nothing else:
{"products":[{"name":"short product name","offers":[{"retailer":"Retailer name","price":123.45,"url":"https://...","title":"title on the retailer page","delivery":"delivery note or null","image":"product image address or null"}]}]}
If you found nothing reliable, reply {"products":[]}.`;

// Big UK shops on the approved list. Searching only these means every result Claude
// sees is a usable shop page instead of a blog, a marketplace or an unknown seller.
const SHOPS = ('amazon.co.uk argos.co.uk currys.co.uk johnlewis.com ao.com very.co.uk boots.com tesco.com ' +
  'sainsburys.co.uk asda.com superdrug.com selfridges.com next.co.uk marksandspencer.com halfords.com ' +
  'screwfix.com toolstation.com wickes.co.uk diy.com dunelm.com ikea.com apple.com samsung.com dyson.co.uk ' +
  'ninjakitchen.co.uk sharkclean.co.uk richersounds.com box.co.uk ebuyer.com scan.co.uk laptopsdirect.co.uk ' +
  'game.co.uk smythstoys.com jdsports.co.uk sportsdirect.com nike.com adidas.co.uk lookfantastic.com ' +
  'cultbeauty.co.uk matalan.co.uk hughes.co.uk appliancesdirect.co.uk wilko.com lakeland.co.uk ' +
  'houseoffraser.co.uk costco.co.uk hp.com dell.com lenovo.com sony.co.uk bose.co.uk sonos.com').split(' ');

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
      const price = Math.round(Number(o.price) * 100) / 100;
      const url = cleanUrl(String(o.url || ''));
      if (!url || !(price > 0)) { stats.noPriceOrLink++; continue; }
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
    sourceStats: stats,
    fetchedAt: Date.now(),
  };
}

export async function aiSearch(query) {
  const messages = [{ role: 'user', content: `Find the best current UK prices for: ${query}` }];
  const tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: MAX_SEARCHES, allowed_domains: SHOPS, user_location: { type: 'approximate', country: 'GB' } },
    // Opening a page costs only the words read; the cap keeps that to well under 1p.
    { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 4, max_content_tokens: 8000, allowed_domains: SHOPS },
  ];

  let response;
  // Long searches can pause part-way; send the reply back to let Claude carry on.
  for (let turn = 0; turn < 4; turn++) {
    response = await getClient().messages.stream({
      model: MODEL,
      max_tokens: 8000,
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
