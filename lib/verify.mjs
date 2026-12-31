// Checks each price on the shop's own product page, because the shopping listings we
// search can lag behind (a shop cuts or raises a price, or sells out, before the listing
// catches up). Where a shop's page can be read, its price and stock replace the listing's.
// Some shops block automated visits; their prices stay as listed and are labelled so.

import crypto from 'node:crypto';
import { byTotal, deliveryFromNote } from './delivery.mjs';
import { sizeInStock, shopifySize } from './wear.mjs';
import { isTradeSite } from './retailers.mjs';

const round2 = (n) => Math.round(n * 100) / 100;

function num(v) {
  let t = String(v ?? '').replace(/[^\d.,]/g, '');
  // "1.234,56" or "12,99" (comma decimals) as well as "1,234.56".
  if (t.lastIndexOf(',') > t.lastIndexOf('.') && /,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? round2(n) : null;
}

function* walk(node) {
  if (Array.isArray(node)) { for (const x of node) yield* walk(x); return; }
  if (!node || typeof node !== 'object') return;
  yield node;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item', 'hasVariant', 'isVariantOf', 'offers']) if (node[k]) yield* walk(node[k]);
}

// Some shops write the type out in full ("http://schema.org/Product"), as Snow+Rock and
// Cotswold Outdoor do.
const isType = (n, t) => [].concat(n['@type'] || []).some((x) => String(x).toLowerCase().replace(/^(?:https?:\/\/(?:www\.)?schema\.org\/|schema:)/, '') === t);
const LD_PRODUCT = /"@type"\s*:\s*\[?\s*"(?:https?:\\?\/\\?\/(?:www\.)?schema\.org\\?\/)?(Product|ProductGroup)"/i;

function stockFrom(av) {
  const s = String(av || '').toLowerCase();
  if (!s) return null;
  if (/outofstock|soldout|discontinued/.test(s)) return false;
  if (/instock|limitedavailability|onlineonly|preorder|presale/.test(s)) return true;
  return null;
}

// Shops' structured data is often slightly broken: wrapped in an HTML comment or CDATA,
// or with raw line breaks inside strings. Cleaned up before reading.
function parseLd(raw) {
  const t = String(raw).trim().replace(/^<!--|-->$/g, '').replace(/^\/\/<!\[CDATA\[|\/\/\]\]>$/g, '').trim();
  try { return JSON.parse(t); } catch { /* try again below */ }
  try { return JSON.parse(t.replace(/[\r\n\t]+/g, ' ')); } catch { return null; }
}

// The cheapest UK delivery rate the page publishes (schema.org shippingDetails), or null.
function shippingFrom(details, want = 'GBP', wantCountry = 'GB') {
  let best = null;
  for (const d of [].concat(details || [])) {
    if (!d || typeof d !== 'object') continue;
    const dest = [].concat(d.shippingDestination || []).map((x) => String((x && (x.addressCountry?.name || x.addressCountry)) || '').toUpperCase());
    if (dest.length && !dest.some((c) => c === '' || (want === 'GBP' ? (c === 'GB' || c === 'UK' || c === 'UNITED KINGDOM') : c === wantCountry))) continue;
    const rate = [].concat(d.shippingRate || [])[0];
    if (!rate) continue;
    const cur = String(rate.currency || want).toUpperCase();
    if (cur !== want) continue;
    const v = Number(String(rate.value ?? rate.price ?? '').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(v) || v < 0 || v > 60) continue;
    if (best === null || v < best) best = Math.round(v * 100) / 100;
  }
  return best;
}

// The page's own structured product data (schema.org), which most large shops publish.
function fromJsonLd(html, want = 'GBP', country = 'GB') {
  const found = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const data = parseLd(m[1]);
    if (!data) continue;
    for (const node of walk(data)) {
      const kinds = isType(node, 'productgroup') && !node.offers ? [].concat(node.hasVariant || []).filter((v) => v && v.offers) : [];
      if (!(isType(node, 'product') || isType(node, 'productgroup')) || !(node.offers || kinds.length)) continue;
      // Sold in several sizes or colours: every one's price is read, and chooseLivePrice only
      // uses it when they agree or the link says which one it is.
      for (const kind of kinds.length ? kinds : [node]) for (const offer of [].concat(kind.offers)) {
        for (const o of walk(offer)) {
          const cur = String(o.priceCurrency || [].concat(o.priceSpecification || [])[0]?.priceCurrency || want).toUpperCase();
          if (cur !== want) continue;
          // A range (lowPrice to highPrice) is not one item's price; only an offer with a
          // single price, or a range whose ends are equal, counts.
          const spec = [].concat(o.priceSpecification || []).find((x) => x && x.price != null && !/strikethrough|listprice|msrp/i.test(String(x.priceType || '')));
          const low = num(o.lowPrice), high = num(o.highPrice);
          const price = num(o.price) || num(spec?.price) || (low && (!high || high === low) ? low : null);
          // Trade shops sometimes publish prices before VAT: the shopper pays 20% more.
          const exVat = [o, spec].some((x) => x && (x.valueAddedTaxIncluded === false || String(x.valueAddedTaxIncluded) === 'false'));
          const paid = price && exVat && want === 'GBP' ? round2(price * 1.2) : price; // UK VAT; abroad, shown as the shop shows it
          if (paid) {
            found.push({
              price: paid,
              inStock: stockFrom(o.availability),
              deliveryCost: shippingFrom(o.shippingDetails, want, country),
              wasPrice: num([].concat(o.priceSpecification || []).find((x) => x && /strikethrough|listprice/i.test(String(x.priceType || '')))?.price),
              lowStock: /limitedavailability/i.test(String(o.availability || '')),
              gtin: [o.gtin13, o.gtin12, o.gtin14, o.gtin8, o.gtin, kind.gtin13, kind.gtin12, kind.gtin14, kind.gtin8, kind.gtin].filter(Boolean).map(String),
              id: [o.sku, o.mpn, o.gtin13, o.gtin, kind.sku, kind.productID, kind.mpn].filter(Boolean).map(String),
              ref: [o.url, o.sku, o.gtin13, o.gtin, o.gtin12, o.mpn, kind.sku, kind.productID, kind.gtin13, kind.gtin, kind.gtin12].filter(Boolean).map(String),
            });
          }
        }
      }
      if (found.length) return found; // the first product on the page is the one being sold
    }
  }
  return found;
}

function fromAmazon(html) {
  const at = html.indexOf('corePrice');
  const text = at >= 0 ? html.slice(at, at + 20000) : '';
  const price = num((/a-offscreen">\s*[^\d<]{0,4}([\d.,]+)\s*[^\d<]{0,4}</.exec(text) || [])[1]) ||
    num((/"priceAmount"\s*:\s*([\d.]+)/.exec(html) || [])[1]);
  if (!price) return [];
  const avail = (/id="availability"[\s\S]{0,400}?<span[^>]*>\s*([^<]+?)\s*</.exec(html) || [])[1] || '';
  const inStock = /in stock|left in stock/i.test(avail) ? true : /unavailable|out of stock/i.test(avail) ? false : null;
  return [{ price, inStock }];
}

function fromMeta(html, want = 'GBP') {
  const found = [];
  const amount = /<meta[^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount)["'][^>]*content=["']([^"']+)/i.exec(html) ||
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:product:price:amount|og:price:amount)["']/i.exec(html);
  const currency = (/(?:product:price:currency|og:price:currency)["'][^>]*content=["']([A-Za-z]{3})/i.exec(html) || [])[1];
  if (amount && (!currency || currency.toUpperCase() === want)) { const p = num(amount[1]); if (p) found.push({ price: p, inStock: null }); }
  return found;
}

// schema.org microdata (itemprop="price"), which older and smaller UK shops use instead
// of JSON. Only read when the page states pounds, or states no currency at all.
function fromMicrodata(html, want = 'GBP') {
  const found = [];
  const currency = (/itemprop=["']priceCurrency["'][^>]*content=["']([A-Za-z]{3})/i.exec(html) || /content=["']([A-Za-z]{3})["'][^>]*itemprop=["']priceCurrency["']/i.exec(html) || [])[1];
  if (currency && currency.toUpperCase() !== want) return found;
  const avail = (/itemprop=["']availability["'][^>]*(?:content|href)=["']([^"']+)/i.exec(html) || [])[1];
  for (const m of html.matchAll(/<[^>]+itemprop=["']price["'][^>]*>/gi)) {
    const tag = m[0];
    // Written in the tag, or as the text just after it: <span itemprop="price">14.29</span>.
    const content = (/content=["']([^"']+)["']/i.exec(tag) || [])[1] ?? (/^\s*(?:£|&pound;|&#163;|&#xA3;|[$€])?\s*(\d[\d.,]*)\s*</i.exec(html.slice(m.index + tag.length, m.index + tag.length + 60)) || [])[1];
    const p = num(content);
    if (p) found.push({ price: p, inStock: stockFrom(avail) });
    if (found.length >= 3) break;
  }
  return found;
}

// Game, Sports Direct, House of Fraser, Flannels and the other Frasers Group shops share one
// website system. Where a page has no structured product data, it still carries every colour
// and size with its price and stock. The price is what everyone pays, never the Frasers Plus
// members' price, and the higher price beside it is not used: it is often only the RRP.
const unescapeHtml = (s) => String(s).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d))).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function frasersVariants(html) {
  const m = /class=["']ProductDetailsVariants\b[^>]*?\sdata-variants="([^"]+)"/.exec(String(html || ''));
  if (!m) return [];
  try { const v = JSON.parse(unescapeHtml(m[1])); return Array.isArray(v) ? v.filter(Boolean) : []; } catch { return []; }
}
function fromFrasers(html, want = 'GBP') {
  const list = frasersVariants(html);
  if (!list.length) return [];
  const currency = (/"currency(?:Code)?"\s*:\s*"([A-Z]{3})"/.exec(html) || [])[1];
  if (currency !== want) return [];
  const found = [];
  for (const v of list) {
    const sizes = (v.SizeVariants || []).filter(Boolean);
    const inStock = v.IsBuyable === false ? false : sizes.length ? sizes.some((s) => s.InStock === true || s.PreOrderable === true) : null;
    const each = sizes.map((s) => num(s.ProdSizePrices && s.ProdSizePrices.SellPriceRaw));
    const main = num(v.ProdVarPrices && v.ProdVarPrices.SellPriceRaw);
    const prices = [...new Set((each.length && each.every(Boolean) ? each : [main]).filter(Boolean))];
    for (const price of prices) found.push({ price, inStock, id: [v.ColVarId].filter(Boolean).map(String), ref: [v.ColVarId].filter(Boolean).map(String) });
  }
  return found;
}
// Their page title leaves out the brand and the console ("FC 27"), so those are added.
function frasersName(html) {
  const list = frasersVariants(html);
  if (!list.length) return null;
  const get = (k) => { const m = new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(html); try { return m ? JSON.parse(`"${m[1]}"`) : ''; } catch { return ''; } };
  const name = get('productName');
  return name ? [get('productBrand'), name, list.length === 1 ? list[0].ColourName : ''].filter(Boolean).join(' ').trim() : null;
}

// ASOS leaves the price out of its structured product data; it is in the page's own data.
function fromAsos(html, want = 'GBP') {
  const m = /"productPrice"\s*:\s*\{\s*"current"\s*:\s*\{\s*"value"\s*:\s*([\d.]+)/.exec(html);
  if (!m) return [];
  const near = html.slice(m.index, m.index + 2500);
  if ((/"currency"\s*:\s*"([A-Z]{3})"/.exec(near) || [])[1] !== want) return [];
  if (/"hasMultiplePricesInStock"\s*:\s*true/.test(near)) return []; // sizes at different prices: no guess
  const stock = (/"hasMultiplePricesInStock"[^{}]*?"isInStock"\s*:\s*(true|false)/.exec(near) || [])[1];
  const price = num(m[1]);
  return price ? [{ price, inStock: stock ? stock === 'true' : null }] : [];
}

// Shopify shops (most small specialist UK shops) publish every product as JSON at the
// product's address plus ".js", free to fetch and never blocked like the page can be.
export function shopifyJsonUrl(url) {
  try {
    const u = new URL(url);
    const m = /^(.*\/products\/[^/?#.]+)/.exec(u.pathname);
    if (!m) return null;
    return u.origin + m[1] + '.js';
  } catch { return null; }
}
export const looksShopify = (html) => /cdn\.shopify\.com|Shopify\.theme|shopify-section/i.test(String(html || ''));

// Reads a Shopify product JSON (.js prices are in pence; .json prices are pounds as text).
// Each variant is one entry, tagged with its id so a link to one variant picks its price.
export function readShopifyProduct(json) {
  let data = json;
  if (typeof json === 'string') { try { data = JSON.parse(json); } catch { return []; } }
  const product = data && (data.product || data);
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const pence = !(data && data.product); // the .js shape
  const found = [];
  for (const v of variants) {
    const raw = v.price;
    const price = pence && typeof raw === 'number' ? Math.round(raw) / 100 : num(raw);
    if (!price) continue;
    found.push({ price, inStock: typeof v.available === 'boolean' ? v.available : null, ref: [String(v.id || ''), String(v.sku || '')].filter(Boolean) });
  }
  return found;
}

// The product photo the shop's page publishes: its structured data first, then the
// page's sharing preview image.
export function readShopImage(html, base) {
  const abs = (v) => { try { const u = new URL(String(v), base); return u.protocol === 'https:' ? u.href : null; } catch { return null; } };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    for (const node of walk(data)) {
      if (!isType(node, 'product') || !node.image) continue;
      const first = [].concat(node.image)[0];
      const src = abs(typeof first === 'object' ? first.url || first.contentUrl : first);
      if (src) return src;
    }
  }
  const og = /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*content=["']([^"']+)/i.exec(html) ||
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i.exec(html);
  return og ? abs(og[1].replace(/&amp;/g, '&')) : null;
}

// The product's name as the page states it (structured data, then the sharing title).
export function readPageName(html) {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const data = parseLd(m[1]);
    if (!data) continue;
    for (const node of walk(data)) if ((isType(node, 'product') || isType(node, 'productgroup')) && typeof node.name === 'string' && node.name.trim()) return node.name.trim();
  }
  const frasers = frasersName(html);
  if (frasers) return frasers;
  const og = /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i.exec(html);
  if (og) return og[1].trim();
  const t = /<title[^>]*>([^<]{3,300})<\/title>/i.exec(html);
  return t ? t[1].trim() : null;
}

// True when the page says plainly that it sells one product (rather than listing many).
export function looksLikeProductPage(html) {
  return LD_PRODUCT.test(html) || /<meta[^>]+(?:property|name)=["']og:type["'][^>]*content=["'](?:og:)?product/i.test(html)
    || /itemtype=["']https?:\/\/schema\.org\/Product["']/i.test(html) || /(?:product|og):price:amount/i.test(html);
}

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'buy', 'new', 'uk', 'free', 'delivery', 'pack', 'black', 'white', 'grey', 'silver', 'in', 'of', 'a', 'to', 'by']);
const words = (t) => String(t || '').toLowerCase().replace(/&amp;/g, '&').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
// Whether the page's product is the one we listed. Product codes (letters with numbers)
// must agree where both sides have them; otherwise most of the listed words must appear.
export function samePageProduct(listedTitle, pageName) {
  const a = words(listedTitle), b = new Set(words(pageName));
  if (!a.length || !b.size) return true; // nothing to compare: do not judge
  const codes = a.filter((w) => /\d/.test(w) && /[a-z]/.test(w) && w.length >= 4);
  const pageCodes = [...b].filter((w) => /\d/.test(w) && /[a-z]/.test(w) && w.length >= 4);
  const hit = a.filter((w) => b.has(w)).length / a.length;
  if (codes.length && pageCodes.length) {
    const flat = [...b].join('');
    // "AF400UK" on one side and "AF400 UK" on the other still match.
    if (codes.some((c) => b.has(c) || flat.includes(c) || pageCodes.some((pc) => pc.length >= 4 && c.includes(pc)))) return true;
    return hit >= 0.85; // different model numbers: only the same if nearly every word agrees
  }
  return hit >= 0.4;
}

// The same page is read twice when its price was shown early (lib/early.mjs), so the last few
// answers are kept: big pages take a small server a while.
const readBefore = new Map();
export function readShopPrice(html, url, want = 'GBP', country = 'GB') {
  const text = String(html || '');
  // Told apart by everything in the page, so a price that changes is never served from here.
  const key = `${want} ${country} ${url} ${crypto.createHash('sha1').update(text).digest('base64')}`;
  if (readBefore.has(key)) return readBefore.get(key).map((f) => ({ ...f }));
  const found = readPage(text, url, want, country);
  readBefore.set(key, found.map((f) => ({ ...f })));
  if (readBefore.size > 80) readBefore.delete(readBefore.keys().next().value);
  return found;
}
function readPage(html, url, want, country) {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* ignore */ }
  if (/(^|\.)amazon\.[a-z.]+$/.test(host) && (want === 'GBP' ? /amazon\.co\.uk$/.test(host) : !/amazon\.co\.uk$/.test(host))) return fromAmazon(html);
  const ld = fromJsonLd(html, want, country);
  if (ld.length) return ld;
  // Microdata and sharing tags only when the page has no structured JSON product data:
  // they are less precise, and mixing them in could add prices of other items.
  if (/(^|\.)asos\.com$/.test(host)) return fromAsos(html, want);
  const fr = fromFrasers(html, want);
  if (fr.length) return fr;
  const md = fromMicrodata(html, want);
  return md.length ? md : fromMeta(html, want);
}

// Picks the shop's price for this listing, only when there is no doubt which item it
// belongs to. A page can carry several prices (other sizes, related products): then the
// one whose product code appears in our link is used; failing that, the listed price is
// confirmed if the page shows it; otherwise we say we could not check rather than guess.
export function chooseLivePrice(found, listed, url = '') {
  // With no listed price, accept the page's price only when the page shows just one.
  const plausible = listed == null ? found : found.filter((f) => f.price >= listed * 0.5 && f.price <= listed * 1.6);
  if (!plausible.length) return null;
  // One price for them all: in stock if any size is, so a shop is not dropped because its
  // first size has sold out.
  const agreed = (list) => (new Set(list.map((f) => f.price)).size === 1 ? list.find((f) => f.inStock !== false) || list[0] : null);
  const all = agreed(plausible);
  if (all) return all;

  let link = String(url);
  try { link = decodeURIComponent(link); } catch { /* a stray % in the link */ }
  link = link.toLowerCase();
  const split = (list) => (list || []).flatMap((r) => String(r).toLowerCase().split(/[^a-z0-9]+/)).filter((c) => c.length >= 5 && /\d/.test(c)); // product codes, not words like the shop's name
  // The size picked in the link (?variation=123) first, then the product's own code, then any
  // code in its web address. Every size of one product can share an address, so that is last.
  const picked = /[?#]/.test(link) ? link.slice(link.search(/[?#]/)) : '';
  for (const [key, where] of [['id', picked], ['id', link], ['ref', link]]) {
    const hit = where && agreed(plausible.filter((f) => split(f[key]).some((c) => where.includes(c))));
    if (hit) return hit;
  }

  return listed == null ? null : plausible.find((f) => f.price === listed) || null;
}

async function mapLimit(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i]); }
  }));
}

// Updates the offers in place, then re-orders each product's shops by the checked prices.
// fetchPage(url) resolves to HTML, or throws when the shop refuses or is too slow.
// softMs: after this long, slow pages are only waited for if they could still be the
// cheapest. A shop listed dearer than prices already checked keeps its listed price.
export async function verifyPrices(result, { fetchPage, concurrency = 16, budgetMs = 10000, softMs = null, market = null } = {}) {
  const want = market && !market.home ? market.currency : 'GBP';
  const country = market && !market.home ? market.country : 'GB';
  // Results saved before companies-only sites were left out may still hold one.
  for (const g of result.groups) g.offers = g.offers.filter((o) => !isTradeSite(o.url));
  const offers = result.groups.flatMap((g) => g.offers);
  const deadline = Date.now() + budgetMs;
  const timed = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), Math.max(500, deadline - Date.now())))]);
  // The size the shopper typed: is it in stock on this shop's own page? true, false, or
  // null when the page does not say. A shop that has sold out of it is left out.
  const size = result.size || null;
  const checkSize = async (o, html) => {
    if (!size) return;
    let ok = html ? sizeInStock(html, size) : null, price = null;
    if (shopifyJsonUrl(o.url) && (!html || looksShopify(html)) && Date.now() < deadline) {
      try { const s = shopifySize(await timed(fetchPage(shopifyJsonUrl(o.url))), size); if (s.ok !== null) ok = s.ok; price = s.price; } catch { /* keep what the page said */ }
    }
    o.sizeOk = ok;
    if (ok === false) { o.check = 'no-size'; return; }
    // Some sizes cost more: the price shown is the one for that size.
    if (price > 0 && o.price > 0 && price !== o.price && o.check !== 'out-of-stock') { o.price = price; o.check = 'updated'; }
  };
  const shopifyPrices = async (url) => {
    try { return readShopifyProduct(await timed(fetchPage(shopifyJsonUrl(url)))); } catch { return []; }
  };
  // Not used when a size was typed: whether a shop has it is only on the shop's own page.
  const soft = softMs != null && !size ? Date.now() + softMs : Infinity;
  const groupOf = new Map(result.groups.flatMap((g) => g.offers.map((o) => [o, g])));
  const waiting = new Map(); // offer -> stops waiting for its page
  const letGo = () => {
    if (Date.now() < soft) return;
    for (const [o, go] of [...waiting]) {
      const seen = groupOf.get(o).offers.filter((x) => (x.check === 'confirmed' || x.check === 'updated') && x.price > 0).map((x) => x.price);
      if (seen.length >= 2 && (o.filled || (o.listedPrice > 0 && o.listedPrice >= Math.min(...seen)))) { waiting.delete(o); go(); }
    }
  };
  const softTimer = soft < Infinity ? setTimeout(letGo, softMs + 5) : null;
  const checkOne = async (o) => {
    o.listedPrice = o.price;
    o.check = 'listed';
    o.why = 'slow'; // why its own page gave no price, for the owner's page; cleared when it does
    if (Date.now() > deadline) return;
    try {
      let timer;
      const html = await Promise.race([
        fetchPage(o.url),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('slow')), Math.max(500, deadline - Date.now())); }),
        new Promise((_, rej) => { waiting.set(o, () => rej(Object.assign(new Error('slow'), { letGo: true }))); letGo(); }),
      ]).finally(() => { clearTimeout(timer); waiting.delete(o); });
      // A search or category page, not the product's own page: never shown.
      if (/"@type"\s*:\s*"(SearchResultsPage|CollectionPage|ItemList)"/.test(html) && !LD_PRODUCT.test(html)) { o.check = 'dead'; return; }
      // A page that is not this product (the shop sent us somewhere else): never shown,
      // because the button must take the shopper to the thing itself.
      const pageName = readPageName(html);
      if (o.title && pageName && looksLikeProductPage(html) && !samePageProduct(o.title, pageName)) { o.check = 'dead'; o.wrongPage = true; return; }
      if (!o.image) o.image = readShopImage(html, o.url);
      let found = readShopPrice(html, o.url, want, country);
      // Nothing readable on a Shopify page: ask Shopify's product JSON instead.
      if (!found.length && looksShopify(html) && shopifyJsonUrl(o.url)) found = await shopifyPrices(o.url);
      const live = chooseLivePrice(found, o.price, o.url);
      // The page loaded but shows no product and no price: a category, search or landing
      // page that slipped through. Not shown in the comparison.
      if (!live && !found.length && !looksLikeProductPage(html)) { o.check = 'dead'; o.notProduct = true; return; }
      o.why = 'no price on its page';
      if (!live) { await checkSize(o, html); return; }
      o.check = o.price == null ? 'confirmed' : live.price === o.price ? 'confirmed' : 'updated';
      o.price = live.price;
      if (typeof live.deliveryCost === 'number') o.deliveryCost = live.deliveryCost;
      // A sale: the shop's own "was" price, only when it is genuinely higher (and not absurd).
      if (live.wasPrice && live.wasPrice > live.price * 1.02 && live.wasPrice < live.price * 4) o.wasPrice = live.wasPrice;
      if (live.lowStock) o.lowStock = true;
      const code = (live.gtin || []).map((r) => String(r).replace(/\D/g, '')).find((r) => /^\d{8}$|^\d{12,14}$/.test(r));
      if (code) o.barcode = code.padStart(14, '0');
      else if (o.deliveryCost == null && o.delivery) o.deliveryCost = deliveryFromNote(o.delivery, o.price, want);
      if (live.inStock === false) o.check = 'out-of-stock';
      await checkSize(o, html);
    } catch (e) {
      // The shop says this page does not exist: a broken link is never shown.
      if (e && e.gone) { o.check = 'dead'; return; }
      if (e && e.letGo) { o.why = 'not waited for'; return; }
      const code = String((e && e.message) || '').match(/responded (\d+)/);
      o.why = code ? `refused (${code[1]})` : /slow|timeout|abort/i.test(`${e && e.name} ${e && e.message}`) ? 'slow' : 'no answer';
      // Blocked or slow. A specialist shop's /products/ link may still be Shopify, whose
      // product JSON is rarely blocked: one extra cheap request, never a paid lookup.
      if (shopifyJsonUrl(o.url) && Date.now() < deadline) {
        const live = chooseLivePrice(await shopifyPrices(o.url), o.price, o.url);
        if (live) {
          o.check = o.price == null || live.price === o.price ? 'confirmed' : 'updated';
          o.price = live.price;
          if (live.inStock === false) o.check = 'out-of-stock';
          await checkSize(o, null);
        }
      }
      /* otherwise keep the listed price, labelled as such */
    }
  };
  await mapLimit(offers, concurrency, (o) => checkOne(o).finally(letGo));
  clearTimeout(softTimer);

  // The same barcode under two product headings is the same product: join them, keeping
  // one offer per shop (its lower price), so shoppers compare every shop in one place.
  const st = (result.sourceStats ||= {});
  const byCode = new Map();
  for (const g of result.groups) {
    const code = g.offers.map((o) => o.barcode).find(Boolean);
    if (!code) continue;
    const home = byCode.get(code);
    if (!home) { byCode.set(code, g); continue; }
    for (const o of g.offers) {
      const same = home.offers.find((x) => x.retailer === o.retailer);
      if (!same) home.offers.push(o);
      else if (o.price > 0 && !(same.price <= o.price)) home.offers[home.offers.indexOf(same)] = o;
    }
    g.offers = [];
    st.joinedByBarcode = (st.joinedByBarcode || 0) + 1;
  }

  // Shops without the size asked for, counted (never named) so the page can say so.
  if (size) {
    const out = new Set(result.sizeOutAt || []);
    for (const g of result.groups) for (const o of g.offers) if (o.check === 'no-size') out.add(`${o.retailer}|${o.url}`);
    result.sizeOutAt = [...out];
  }
  // Why each shop was left out, for the owner's page only (never sent to shoppers, as the
  // names could give away the locked shop).
  const before = result.groups.flatMap((g) => g.offers);
  // Sold-out offers are dropped: the point is that the shopper can actually buy it.
  // How many shops' pages could not be read, by reason. Counts only, no names.
  st.unread = {};
  for (const o of before) { if (o.check === 'listed') st.unread[o.why] = (st.unread[o.why] || 0) + 1; else delete o.why; }
  if (result.trail) result.trail.unread = before.filter((o) => o.check === 'listed').map((o) => `${o.retailer}: ${o.why}`).slice(0, 40);
  st.droppedNoPrice = 0; st.droppedOutOfStock = 0; st.droppedOddPrice = 0;
  for (const g of result.groups) {
    for (const o of g.offers) { if (o.check === 'out-of-stock') st.droppedOutOfStock++; else if (o.check === 'no-size') st.droppedNoSize = (st.droppedNoSize || 0) + 1; else if (!(o.price > 0)) st.droppedNoPrice++; }
    // No price from either the search or the shop's page: shown separately as a link
    // ("also sold at"), never in the price comparison.
    for (const o of g.offers) if (o.check !== 'out-of-stock' && o.check !== 'no-size' && o.check !== 'dead' && !(o.price > 0)) (result.alsoAt ||= []).push({ retailer: o.retailer, url: o.url, title: o.title, tier: o.tier });
    g.offers = g.offers.filter((o) => o.check !== 'out-of-stock' && o.check !== 'no-size' && o.check !== 'dead' && o.price > 0);
    // A price we could not confirm that is far below the others is almost always a
    // misread or a different item (a case, a refill, a used one): showing it as the
    // cheapest would mislead, so it is left out.
    const checked = g.offers.filter((o) => o.check === 'confirmed' || o.check === 'updated').map((o) => o.price);
    const ref = checked.length ? checked : g.offers.map((o) => o.price);
    const mid = [...ref].sort((a, b) => a - b)[Math.floor(ref.length / 2)];
    // A price we could not check that undercuts every checked price is far more likely to
    // be out of date or for a different version than a real bargain, so it is not shown
    // as the cheapest: it is left out rather than mislead.
    if (checked.length) {
      const lowChecked = Math.min(...checked), before = g.offers.length;
      g.offers = g.offers.filter((o) => o.check === 'confirmed' || o.check === 'updated' || o.price >= lowChecked * 0.97);
      st.droppedUnchecked = (st.droppedUnchecked || 0) + before - g.offers.length;
    }
    if (g.offers.length >= 2) {
      const before = g.offers.length;
      g.offers = g.offers.filter((o) => (o.check === 'confirmed' || o.check === 'updated') || (o.price >= mid * 0.6 && o.price <= mid * 1.6));
      st.droppedOddPrice += before - g.offers.length;
    }
    g.offers.sort(byTotal);
    // Every shop's offer shows the product photo, even where only one shop's page had it.
    const photo = g.offers.find((o) => o.image)?.image;
    if (photo) for (const o of g.offers) if (!o.image) o.image = photo;
  }
  const kept = new Set(result.groups.flatMap((g) => g.offers));
  if (result.trail) result.trail.dropped = [...(result.trail.dropped || []), ...before.filter((o) => !kept.has(o)).map((o) => `${o.retailer}: ${o.check === 'listed' ? (o.price > 0 ? 'price not checked and out of line' : 'no price') : o.check}`)].slice(0, 40);
  result.groups = result.groups.filter((g) => g.offers.length);
  // One "also sold at" link per shop, and none for a shop already in the price comparison.
  if (result.alsoAt) {
    const priced = new Set(result.groups.flatMap((g) => g.offers.map((o) => o.retailer)));
    const seen = new Set();
    result.alsoAt = result.alsoAt.filter((o) => !priced.has(o.retailer) && !seen.has(o.retailer) && seen.add(o.retailer));
  }
  result.checkedAt = Date.now();
  return result;
}
