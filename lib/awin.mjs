// Awin: keeps Shrewd's list of partner shops up to date, and reads their product feeds.
//
// 1. Joined programmes (needs AWIN_API_TOKEN, made in Awin under Account > API credentials).
//    Once a day we ask Awin which shops have approved us, and use that list both to turn
//    links into Awin links and to let those shops' prices show in results.
// 2. Product feeds (needs AWIN_FEED_KEY, the "API key" shown in Awin's Create-a-Feed
//    page under Toolbox). Once a day we download the feeds of joined UK shops and keep a
//    compact index in memory: name, price, delivery, stock, barcode, link, photo. Searches
//    look in it for free and add matching products to the results, with the shop's own
//    current price. Ranking is never changed: everything is still cheapest first.
//
// Neither costs anything per search. Everything here fails quietly: with no token, or
// if Awin is down, the site carries on as before.

import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { setSyncedMerchants, awinPublisher } from './affiliate.mjs';
import { addPartnerShops, isBlocked } from './retailers.mjs';

const DAY = 24 * 3600 * 1000;
const hostOf = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  try { return new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
};

// ---------- 1. joined programmes ----------
export function programmesToShops(list) {
  const shops = [];
  for (const p of Array.isArray(list) ? list : []) {
    const host = hostOf(p.displayUrl || p.clickThroughUrl);
    const id = String(p.id || '');
    if (!host || !/^\d+$/.test(id) || /awin1\.com$/.test(host)) continue;
    if (isBlocked('https://' + host + '/')) continue; // never AliExpress, Temu, key sellers...
    const region = p.primaryRegion && p.primaryRegion.countryCode;
    shops.push({ host, id, name: String(p.name || host), region: region || null });
  }
  return shops;
}

export async function syncProgrammes({ env = process.env, fetchImpl = globalThis.fetch, store = null } = {}) {
  const token = String(env.AWIN_API_TOKEN || '').trim();
  const pub = awinPublisher(env);
  let shops = null;
  if (token && pub) {
    try {
      const r = await fetchImpl(`https://api.awin.com/publishers/${pub}/programmes?relationship=joined`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) shops = programmesToShops(await r.json());
      else console.error('Awin programmes:', r.status);
    } catch (err) { console.error('Awin programmes failed:', err.message); }
  }
  // Keep the last good list across restarts, so a bad day at Awin changes nothing.
  if (shops && shops.length && store) await store.set('awin-programmes', { at: Date.now(), shops }).catch(() => {});
  if (!shops && store) { const saved = await store.get('awin-programmes').catch(() => null); if (saved && saved.shops) shops = saved.shops; }
  if (!shops) return 0;
  setSyncedMerchants(new Map(shops.map((s) => [s.host, s.id])));
  addPartnerShops(shops.filter((s) => !s.region || s.region === 'GB'));
  return shops.length;
}

// ---------- 2. product feeds ----------
// A small CSV reader that copes with quoted fields, commas and new lines inside quotes.
export function* csvRows(text) {
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      yield row; row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); yield row; }
}

const COLUMNS = ['aw_deep_link', 'product_name', 'merchant_id', 'merchant_name', 'search_price', 'merchant_deep_link', 'aw_image_url', 'merchant_image_url', 'in_stock', 'stock_quantity', 'delivery_cost', 'ean', 'product_GTIN', 'currency', 'rrp_price', 'is_for_sale'];

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || [];
const STOP = new Set(['the', 'and', 'for', 'with', 'of', 'in', 'a', 'an', 'to', 'by', 'uk', 'new', 'buy', 'cheap', 'cheapest', 'best', 'price', 'deal', 'deals']);

// Turns one feed row into a compact product, or null when it cannot be shown.
export function feedProduct(rec) {
  const price = Number(String(rec.search_price || '').replace(/[^\d.]/g, ''));
  const url = String(rec.merchant_deep_link || '').trim();
  const name = String(rec.product_name || '').replace(/\s+/g, ' ').trim();
  if (!name || !(price > 0) || !/^https:\/\//i.test(url) || isBlocked(url)) return null;
  if (rec.currency && rec.currency !== 'GBP') return null;
  if (rec.is_for_sale === '0' || rec.in_stock === '0' || rec.in_stock === 'no') return null;
  const dc = rec.delivery_cost === '' || rec.delivery_cost == null ? null : Number(String(rec.delivery_cost).replace(/[^\d.]/g, ''));
  const img = String(rec.merchant_image_url || rec.aw_image_url || '');
  const gtin = String(rec.ean || rec.product_GTIN || '').replace(/\D/g, '');
  const qty = Number(rec.stock_quantity);
  return {
    name: name.slice(0, 200),
    price: Math.round(price * 100) / 100,
    url,
    mid: String(rec.merchant_id || ''),
    shop: String(rec.merchant_name || '').slice(0, 40),
    image: /^https:\/\//i.test(img) ? img : null,
    deliveryCost: Number.isFinite(dc) && dc >= 0 && dc < 60 ? Math.round(dc * 100) / 100 : null,
    gtin: gtin.length >= 8 && gtin.length <= 14 ? gtin : null,
    lowStock: Number.isFinite(qty) && qty > 0 && qty <= 3,
  };
}

// In-memory index: products plus word -> product numbers.
export function createFeedIndex({ max = 80000 } = {}) {
  let items = [], byWord = new Map(), builtAt = 0;
  function build(products) {
    const list = [], map = new Map();
    for (const p of products) {
      if (list.length >= max) break;
      const n = list.push(p) - 1;
      for (const w of new Set(words(p.name))) {
        if (STOP.has(w) || w.length < 2) continue;
        let a = map.get(w);
        if (!a) map.set(w, (a = []));
        a.push(n);
      }
    }
    items = list; byWord = map; builtAt = Date.now();
  }
  // Products whose name has every meaningful word of the search (numbers included).
  function search(query, limit = 40) {
    const qw = [...new Set(words(query).filter((w) => !STOP.has(w) && w.length >= 2))];
    if (!qw.length || !items.length) return [];
    const lists = qw.map((w) => byWord.get(w) || []).sort((a, b) => a.length - b.length);
    if (!lists[0].length) return [];
    const rest = lists.slice(1).map((l) => new Set(l));
    const hits = lists[0].filter((n) => rest.every((s) => s.has(n))).map((n) => items[n]);
    // Shortest names first: closest to exactly what was typed, not bundles and add-ons.
    return hits.sort((a, b) => a.name.length - b.name.length).slice(0, limit);
  }
  return { build, search, size: () => items.length, builtAt: () => builtAt };
}

export const feeds = createFeedIndex({ max: Number(process.env.AWIN_FEED_MAX) || 80000 });

export function parseFeedList(text) {
  const rows = [...csvRows(String(text || ''))];
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  const out = [];
  for (const r of rows) {
    const get = (n) => (col(n) >= 0 ? String(r[col(n)] || '').trim() : '');
    const status = get('membership status').toLowerCase();
    if (status && status !== 'active' && status !== 'joined') continue;
    const region = get('primary region').toUpperCase();
    if (region && region !== 'GB' && region !== 'UK') continue;
    const lang = get('language').toLowerCase();
    if (lang && !lang.startsWith('en')) continue;
    const fid = get('feed id');
    if (/^\d+$/.test(fid)) out.push({ fid, mid: get('advertiser id'), products: Number(get('no of products')) || 0 });
  }
  return out;
}

async function downloadFeeds(key, fids, fetchImpl, perFeedMax) {
  const url = `https://productdata.awin.com/datafeed/download/apikey/${encodeURIComponent(key)}/language/en/fid/${fids.join(',')}/columns/${COLUMNS.join(',')}/format/csv/delimiter/%2C/compression/gzip/adultcontent/0/`;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!r.ok || !r.body) throw new Error('feed download ' + r.status);
  const products = [];
  const perShop = new Map();
  let head = null, buf = '';
  const gunzip = Readable.fromWeb(r.body).pipe(zlib.createGunzip());
  for await (const chunk of gunzip) {
    buf += chunk.toString('utf8');
    const cut = buf.lastIndexOf('\n');
    if (cut < 0) continue;
    // Only cut on a new line outside quotes: count quotes up to the cut.
    let text = buf.slice(0, cut + 1);
    if ((text.match(/"/g) || []).length % 2) continue;
    buf = buf.slice(cut + 1);
    for (const row of csvRows(text)) {
      if (!head) { head = row.map((h) => h.trim()); continue; }
      if (row.length < 3) continue;
      const rec = {};
      head.forEach((h, i) => { rec[h] = row[i]; });
      const p = feedProduct(rec);
      if (!p) continue;
      const c = perShop.get(p.mid) || 0;
      if (c >= perFeedMax) continue;
      perShop.set(p.mid, c + 1);
      products.push(p);
    }
  }
  return products;
}

export async function syncFeeds({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const key = String(env.AWIN_FEED_KEY || '').trim();
  if (!key || env.AWIN_FEEDS === 'off') return 0;
  try {
    const listRes = await fetchImpl(`https://productdata.awin.com/datafeed/list/apikey/${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(30000) });
    if (!listRes.ok) { console.error('Awin feed list:', listRes.status); return 0; }
    const list = parseFeedList(await listRes.text());
    if (!list.length) return 0;
    const perFeedMax = Number(env.AWIN_FEED_PER_SHOP) || 8000;
    const all = [];
    // A few feeds per download, so one huge feed cannot stop the rest.
    for (let i = 0; i < list.length; i += 10) {
      const part = list.slice(i, i + 10).map((f) => f.fid);
      try { all.push(...(await downloadFeeds(key, part, fetchImpl, perFeedMax))); } catch (err) { console.error('Awin feeds', part.join(','), err.message); }
    }
    if (all.length) feeds.build(all);
    return all.length;
  } catch (err) {
    console.error('Awin feeds failed:', err.message);
    return 0;
  }
}

// The joined shops now and then every hour, so a new partner's links are used the same day
// (AWIN_SYNC_MINUTES). The product lists are large, so those stay at once a day.
export function startAwin({ store, env = process.env } = {}) {
  const run = async () => {
    const shops = await syncProgrammes({ env, store });
    const products = await syncFeeds({ env });
    console.log(`Awin: ${shops} joined shops, ${products} feed products`);
  };
  setTimeout(() => run().catch(() => {}), 5000).unref();
  setInterval(() => run().catch(() => {}), DAY).unref();
  const mins = Math.max(15, Number(env.AWIN_SYNC_MINUTES) || 60);
  setInterval(() => syncProgrammes({ env, store }).catch(() => {}), mins * 60 * 1000).unref();
}
