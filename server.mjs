// Price comparison site server. Needs Node.js 18 or newer and nothing else:
//   node server.mjs
// Settings come from a .env file next to this one (see .env.example).

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

import { runSearch, searchUrl } from './lib/search.mjs';
import { aiSearch, setPlanStore, planSearch, hasPrice } from './lib/ai-search.mjs';
import { createEarly, earlyWorks } from './lib/early.mjs';
import { queryKey, closestKey } from './lib/query-key.mjs';
import { verifyPrices, readShopPrice, chooseLivePrice } from './lib/verify.mjs';
import { parseSearch, looksBlocked } from './lib/parse.mjs';
import { affiliateUrl, affiliateOn, allMerchants, isAwinShop } from './lib/affiliate.mjs';
import { retailerForUrl, onlyRealShops } from './lib/retailers.mjs';
import { addFeedOffers } from './lib/ai-search.mjs';
import { present, unlockCost } from './lib/paywall.mjs';
import { createPayments } from './lib/payments.mjs';
import { RETAILERS } from './lib/retailers.mjs';
import { createStore } from './lib/store.mjs';
import { createAccounts } from './lib/accounts.mjs';
import { createPopular, cleanQuery } from './lib/popular.mjs';
import { createHistory } from './lib/history.mjs';
import { createDeals, dealFromResult, dealPageHtml, dealsIndexHtml, weekly, slugify } from './lib/deals.mjs';
import { pastedLink, readProductName, shopName, privateIp } from './lib/link.mjs';
import dns from 'node:dns/promises';
import { marketFor, validCountry, HOME } from './lib/markets.mjs';
import { refreshRates } from './lib/fx.mjs';
import { partnerTipFor } from './lib/partner-tips.mjs';
import { botReply, wantsHuman, fallbackReply } from './lib/bot-chat.mjs';
import { identifyPhoto, parsePhoto } from './lib/photo.mjs';
import { usageCost } from './lib/costs.mjs';
import { categorise } from './lib/categories.mjs';
import { startAwin, feeds } from './lib/awin.mjs';
import { countryOfIp, countryOfLanguage } from './lib/geo.mjs';
import { LEVELS, levelByName, publicLevels, DEFAULT_LEVEL, VISITOR_LEVEL } from './lib/levels.mjs';
import { wearKind, wornSize, readSize, wearChoices, kindsOf, moreKinds, saidAbout, withoutSize } from './lib/wear.mjs';
import { clearSearch } from './lib/vague.mjs';
import { createPicks } from './lib/picks.mjs';
import { buildCatalogue, splitCharge, planOf, cleanSale, nextMonth, PLAN_KINDS, PACK_KINDS, startsFree, weekOf, creditsFor } from './lib/credits.mjs';
import { createSaved, onlyConfirmed } from './lib/saved.mjs';
import { huntDay, huntSpot, stayCredits, monthsStayed, rareFor, beatBy, RARE, COIN_CARD } from './lib/gold.mjs';
import { createCostLog, createTracker } from './lib/costs.mjs';
import { createVisitLog } from './lib/visits.mjs';
import { unlockRule } from './lib/unlock-price.mjs';
import { createMailer, verifyCodeEmail, priceDropEmail, freeMonthEmail } from './lib/email.mjs';
import { providerConfig, enabledProviders, pkcePair, authorizeUrl, exchangeCode, decodeJwt, emailFromClaims } from './lib/oauth.mjs';
import { worthEmail, watchLimit, dueWatches, maskEmail, createDeviceLock } from './lib/watch-rules.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const CACHE_DIR = path.join(DATA, 'cache');

// ---------- settings ----------
if (existsSync(path.join(ROOT, '.env'))) {
  for (const line of readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}
const env = (k, d = '') => process.env[k] ?? d;
const PORT = Number(env('PORT', '3000'));
// The site's public address. Render provides RENDER_EXTERNAL_URL automatically; set
// PUBLIC_URL yourself when using your own domain.
const PUBLIC_URL = (env('PUBLIC_URL') || env('RENDER_EXTERNAL_URL') || `http://localhost:${PORT}`).trim().replace(/\/+$/, '');
if (!/^https?:\/\/[^/]+$/.test(PUBLIC_URL)) {
  console.error(`PUBLIC_URL must look like https://example.com (got "${PUBLIC_URL}").`);
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' || env('RENDER')) {
  if (PUBLIC_URL.includes('localhost')) console.warn('Warning: PUBLIC_URL is not set, so payments will return to localhost.');
  if (!env('SESSION_SECRET')) console.warn('Warning: SESSION_SECRET is not set; paid access will reset on every deploy.');
}
const SITE_NAME = env('SITE_NAME', 'Shrewd');
const UNLOCK_PENCE = Number(env('UNLOCK_PENCE', '200'));
const LOOK_PENCE = Math.max(30, Math.round(Number(env('LOOK_PENCE', '79')) || 79)); // the Gold look on its own, one payment (Stripe's minimum is 30p); Gold members have it included
const SUBSCRIPTION_PENCE = Number(env('SUBSCRIPTION_PENCE', '599'));
// Each fresh search costs money, so a result is reused for a day; the price check on
// the shops' own pages still runs when it is first found.
const CACHE_MS = Number(env('SEARCH_CACHE_HOURS', '24')) * 3600 * 1000;
const ALLOW_VERIFIED_UK = env('ALLOW_VERIFIED_UK', '0') === '1'; // off: only shops on our own checked list
const TRUST_PROXY = env('TRUST_PROXY') === '1';
const SECURE = PUBLIC_URL.startsWith('https://');

mkdirSync(CACHE_DIR, { recursive: true });

function loadSecret() {
  if (env('SESSION_SECRET')) return env('SESSION_SECRET');
  const file = path.join(DATA, 'secret.txt');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const s = crypto.randomBytes(32).toString('hex');
  writeFileSync(file, s);
  return s;
}
const SECRET = loadSecret();

// User accounts (see lib/store.mjs: without UPSTASH_REDIS_REST_URL/TOKEN or STORE_FILE on a
// lasting disk, accounts are kept in data/store.json and lost on every Render redeploy).
const store = createStore(process.env, DATA);
const accounts = createAccounts(store);
const popular = createPopular();
const priceHistory = createHistory(store);
const deals = createDeals(store);
const costLog = createCostLog(store);
const visitLog = createVisitLog(store, SECRET);
const picks = createPicks(store, { weeklyPence: Number(env('PICKS_WEEKLY_PENCE', '50')) });
// How long the shops found for a search are remembered (SEARCH_KEEP_DAYS, 0 turns it off).
// Their prices are always checked again before anyone sees them.
const KEEP_MS = Math.max(0, Number(env('SEARCH_KEEP_DAYS', '7'))) * 24 * 3600 * 1000;
const saved = createSaved(store, { keepMs: KEEP_MS });
if (KEEP_MS && store.persistent) saved.load();
const CATALOGUE = buildCatalogue(process.env);
setPlanStore(store);
// Which plans are on sale, and whether the first month is free: the owner's switches.
let sale = cleanSale(null);
store.get('sale').then((x) => { if (x) sale = cleanSale(x); }).catch(() => {});
// Email (Resend) and Google/Microsoft sign-in are each off until their settings are set.
const mailer = createMailer(process.env);
const deviceLock = createDeviceLock(store, {
  hash: (d) => crypto.createHmac('sha256', SECRET).update('devlock:' + d).digest('hex').slice(0, 32),
  enabled: env('DEVICE_LOCK').toLowerCase() !== 'off',
});
if ((process.env.NODE_ENV === 'production' || env('RENDER')) && !store.persistent) {
  console.warn('Warning: accounts are stored on this server\'s disk and will be lost on the next deploy. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to keep them.');
}

const payments = createPayments({
  secretKey: env('STRIPE_SECRET_KEY'),
  // Until a Stripe key is added, Unlock reveals the price free of charge (no money is taken).
  // Set FREE_UNLOCKS to 0 in Render to switch that off.
  fake: env('DEV_FAKE_PAYMENTS') === '1' || (!env('STRIPE_SECRET_KEY') && env('FREE_UNLOCKS', '1') !== '0'),
  siteName: SITE_NAME,
  unlockPence: UNLOCK_PENCE,
  subscriptionPence: SUBSCRIPTION_PENCE,
  catalogue: CATALOGUE,
});

// ---------- price source ----------
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

// Look like an ordinary UK browser visit. The cookie sets the UK market and skips the
// cookie-consent page, which otherwise has no products on it.
const BROWSER_HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'en-GB,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Upgrade-Insecure-Requests': '1',
  Cookie: 'BCP=AD=1&AL=1&SM=1; _EDGE_S=mkt=en-gb; _EDGE_CD=m=en-gb; SRCHHPGUSR=SRCHLANG=en',
};

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: BROWSER_HEADERS,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`source responded ${res.status}`);
  const html = await res.text();
  if (process.env.DEBUG_SOURCE) console.log('source', res.url.slice(0, 160), html.length, (html.match(/<title>([^<]*)/) || [])[1], (html.match(/br-oboSnOptLk|br-card|sh-buying-option/g) || []).length, [...new Set((html.match(/class="[^"]{3,40}"/g) || []).map((c) => c.slice(7, -1)))].slice(40, 160).join(' '), /captcha|challenge|unusual traffic/i.test(html), (html.match(/br_errorTitle[^>]*>([\s\S]{0,300})/) || [])[1], (html.match(/br-subtitle[^>]*>([\s\S]{0,300})/) || [])[1]);
  return html;
}

// A shop's own product page, to confirm the price. Only public https addresses, and every
// redirect is checked the same way, so the server can never be pointed at its own network.
// (IPv6 addresses always appear in brackets in a URL, so "[" covers all of them.)
const PRIVATE_HOST = /^(localhost|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)|\.localhost$|\.local$|\.internal$/i;
function publicHttps(u) {
  if (/\.$/.test(u.hostname) && PRIVATE_HOST.test(u.hostname.replace(/\.+$/, ''))) return false;
  return u.protocol === 'https:' && !PRIVATE_HOST.test(u.hostname) && !/^\d+$/.test(u.hostname) && !u.hostname.includes(':');
}
// A name such as 127.0.0.1.nip.io passes the text check but points inside, so every
// address the name resolves to must be public too (checked again on each redirect).
async function publicHost(u) {
  if (!publicHttps(u)) return false;
  try {
    const found = await dns.lookup(u.hostname.replace(/\.$/, ''), { all: true });
    return found.length > 0 && !found.some((f) => privateIp(f.address));
  } catch { return false; }
}
async function fetchPage(url) {
  let u = new URL(url);
  const startPath = u.pathname;
  for (let hop = 0; hop < 4; hop++) {
    if (!(await publicHost(u))) throw new Error('refused');
    const res = await fetch(u, {
      headers: BROWSER_HEADERS,
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      u = new URL(res.headers.get('location'), u);
      // A product link that redirects to the shop's home page means the product is gone.
      if (startPath.length > 1 && (u.pathname === '/' || u.pathname === '' || /(^|\/)(search|searchresults|browse|category)(\/|$)|[?&](q|query|searchterm|text)=/i.test(u.pathname + u.search))) throw Object.assign(new Error('product gone'), { gone: true });
      continue;
    }
    if (res.status === 404 || res.status === 410) throw Object.assign(new Error(`shop responded ${res.status}`), { gone: true });
    if (!res.ok) throw new Error(`shop responded ${res.status}`);
    const text = await res.text();
    return text.length > 6_000_000 ? text.slice(0, 6_000_000) : text;
  }
  throw new Error('too many redirects');
}

// ---------- search cache (memory + disk, so restarts stay warm) ----------
// Different spellings of the same search share one key; see lib/query-key.mjs.
function normalise(q) {
  const key = queryKey(q);
  if (memory.has(key) && fresh(memory.get(key))) return key;
  const kept = saved.keys().filter((k) => !k.includes('#'));
  if (kept.includes(key)) return key;
  const near = closestKey(key, [...memory.keys()].filter((k) => fresh(memory.get(k))).concat(kept));
  return near || key;
}
const cacheFile = (key) => path.join(CACHE_DIR, crypto.createHash('sha1').update(key).digest('hex') + '.json');
const memory = new Map();   // key -> result
const inflight = new Map(); // key -> promise
const recentFail = new Map(); // key -> time a search failed
const jobCharges = new Map(); // key -> charges taken for the running search, refunded if it fails
const offerIndex = new Map(); // offer id -> offer (for checkout and photos)
const stages = new Map(); // key -> 'finding' | 'checking', so the page can show where a search really is
const earlyPrices = new Map(); // key -> the first prices read, shown while that search runs (lib/early.mjs)
const shopsSoFar = new Map(); // key -> how many shops have shown a price so far in the running search

// Keeps memory use flat however many different searches people make.
function remember(key, result) {
  memory.delete(key);
  memory.set(key, result);
  if (memory.size > 1500) for (const k of [...memory.keys()].slice(0, 300)) memory.delete(k);
}

function index(result) {
  for (const g of result.groups) {
    // What the cheapest shop costs to unlock, kept with it so checkout charges the price shown.
    if (g.offers[0]) g.offers[0].unlockPence = unlockCost(g.offers, result.currency || 'GBP');
    for (const o of g.offers) { o.shownAt ||= result.checkedAt || result.fetchedAt; offerIndex.set(o.id, o); }
  }
  if (offerIndex.size > 50000) {
    for (const k of [...offerIndex.keys()].slice(0, 10000)) offerIndex.delete(k);
  }
}

// How long a result is reused: SEARCH_CACHE_HOURS (default 24) for results with prices,
// SEARCH_CACHE_EMPTY_MINUTES (default 30) for results with none. A popular search (3 or
// more different people in the last 24 hours) keeps its result for
// SEARCH_CACHE_POPULAR_HOURS (default 24), but never for less than the normal time.
const EMPTY_CACHE_MS = Number(env('SEARCH_CACHE_EMPTY_MINUTES', '30')) * 60 * 1000;
const POPULAR_CACHE_MS = Math.max(CACHE_MS, Number(env('SEARCH_CACHE_POPULAR_HOURS', '24')) * 3600 * 1000);
const isPopularNow = (r) => Boolean(r && r.query) && popular.recent(queryKey(r.query), 24 * 3600 * 1000) >= 3;
const fresh = (r) => {
  if (!r) return false;
  const age = Date.now() - r.fetchedAt;
  if (!r.groups.length || r.short) return age < EMPTY_CACHE_MS; // r.short: time ran out with only a few shops found
  if (age < CACHE_MS) return true;
  return POPULAR_CACHE_MS > CACHE_MS && age < POPULAR_CACHE_MS && isPopularNow(r);
};

// A fresh result for this search at this level, or at any higher level (a Deep result
// answers a Quick request just as well, at no cost). Returns { key, result } or null.
async function freshAtOrAbove(baseKey, levelName) {
  const own = levelKey(baseKey, levelName);
  const r = await readCache(own);
  if (fresh(r)) return { key: own, result: r };
  const i = LEVELS.findIndex((l) => l.name === levelName);
  for (const l of LEVELS.slice(i + 1).reverse()) {
    const k = levelKey(baseKey, l.name);
    const hr = await readCache(k);
    if (fresh(hr) && hr.groups.length) return { key: k, result: hr };
  }
  return null;
}

async function readCache(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    const r = onlyRealShops(JSON.parse(await readFile(cacheFile(key), 'utf8')));
    if (!r) return null;
    remember(key, r);
    index(r);
    return r;
  } catch {
    // Not on this server's disk (wiped at every restart): the lasting store may have it.
    const r = onlyRealShops(KEEP_MS && store.persistent ? await saved.get(key).catch(() => null) : null);
    if (r) { remember(key, r); index(r); }
    return r;
  }
}

// Each level is its own result: a Deep search is never answered with a Quick one.
// Standard keeps the plain key, so results cached before levels existed still count.
const levelKey = (key, level) => (!level || level === DEFAULT_LEVEL ? key : `${key}#${level}`);

// A saved result is reused, but shops change prices during the day. When its prices are
// older than PRICE_RECHECK_MINUTES (default 10), they are checked again on the shops' own
// pages before it is shown. Free: no paid search, only page visits.
const RECHECK_MS = Number(env('PRICE_RECHECK_MINUTES', '10')) * 60 * 1000;
const rechecking = new Map();
async function recheck(key, r, now = false) {
  if (!RECHECK_MS || !r || !r.groups || !r.groups.length || !r.checkedAt) return r;
  if (!now && Date.now() - (r.checkedAt || r.fetchedAt || 0) < RECHECK_MS) return r;
  if (rechecking.has(key)) return rechecking.get(key);
  const p = (async () => {
    try {
      const copy = structuredClone(r);
      await verifyPrices(copy, { fetchPage, budgetMs: 6000, market: marketFor(copy.country) });
      if (!copy.groups.length) return r; // every shop failed this time: keep what we had
      copy.recheckedAt = Date.now();
      remember(key, copy);
      writeFile(cacheFile(key), JSON.stringify(copy)).catch(() => {});
      return copy;
    } catch { return r; } finally { rechecking.delete(key); }
  })();
  rechecking.set(key, p);
  return p;
}

// A search found more than a day ago: the shops are known, so only their prices need
// checking. Shown only with prices seen on the shops' own pages just now; if too few could
// be read, null, and the whole search is done again.
const knownBusy = new Map(), knownThin = new Map();
async function knownFor(baseKey, levelName) {
  if (!KEEP_MS) return null;
  const i = LEVELS.findIndex((l) => l.name === levelName);
  for (const l of [LEVELS[i], ...LEVELS.slice(i + 1).reverse()]) {
    const key = levelKey(baseKey, l.name);
    const r = await readCache(key);
    if (!r || !r.groups || !r.groups.length || r.closestOnly || r.short || Date.now() - r.fetchedAt > KEEP_MS || Date.now() - (knownThin.get(key) || 0) < 3600 * 1000) continue;
    if (r.knownAt && Date.now() - r.knownAt < RECHECK_MS) return r;
    if (knownBusy.has(key)) return knownBusy.get(key);
    const p = (async () => {
      try {
        const copy = structuredClone(r);
        await verifyPrices(copy, { fetchPage, budgetMs: 6000, market: marketFor(copy.country) });
        const good = onlyConfirmed(copy);
        if (!good) { if (knownThin.size > 2000) knownThin.clear(); knownThin.set(key, Date.now()); return null; }
        good.knownAt = good.recheckedAt = Date.now();
        remember(key, good); index(good);
        return good;
      } catch { return null; } finally { knownBusy.delete(key); }
    })();
    knownBusy.set(key, p);
    return p;
  }
  return null;
}

// While people are on the site, the prices of the most asked-for searches are kept checked,
// so those answer at once. Free: page visits only, a few searches at a time.
// The first visit after a quiet spell (every morning) starts it straight away.
let lastVisit = 0;
function noteVisit() {
  const quiet = Date.now() - lastVisit > 20 * 60 * 1000;
  lastVisit = Date.now();
  if (quiet) setTimeout(() => keepWarm().catch(() => {}), 2000).unref();
  if (Date.now() - picksAt > 30 * 60 * 1000) { picksAt = Date.now(); setTimeout(() => refreshPicks().catch(() => {}), 4000).unref(); }
}

// ---------- Shrewd's own picks (lib/picks.mjs) ----------
// Only with a lasting store: without one, every restart would search for them all again.
let picksAt = 0;
const picksOn = () => Boolean(process.env.ANTHROPIC_API_KEY && KEEP_MS && store.persistent && env('PICKS_ON', '1') !== '0');
async function refreshPicks() {
  if (!picksOn()) return;
  const n = await picks.refresh({
    ageOf: async (key) => { const r = await readCache(key); return r && r.groups && r.groups.length && !r.closestOnly && !r.short ? Date.now() - r.fetchedAt : null; },
    run: async (p) => { const r = await getSearch(p.q, DEFAULT_LEVEL, { costLevel: 'picks', renew: true }); if (r && r.groups && r.groups.length) await deals.approve(p.key, p.q, 'pick'); return r; },
  });
  if (n) weekCache = null;
}
// The saved result for a pick, with its prices checked again if they are not from the last
// few minutes. Null when there is none, and the search then runs like any other.
const pickButtons = () => picks.buttons(async (key) => {
  const r = await readCache(key);
  if (!r || !r.groups || !r.groups.length || r.closestOnly || Date.now() - r.fetchedAt > KEEP_MS) return null;
  const d = dealFromResult(r); // the lowest price, never which shop
  return d ? { from: Date.now() - Math.max(r.checkedAt || 0, r.knownAt || 0) < 24 * 3600 * 1000 ? d.low : 0 } : null;
});
async function pickResult(key) {
  const r = await readCache(key);
  if (!r || !r.groups || !r.groups.length || r.closestOnly) return null;
  return fresh(r) ? recheck(key, r) : knownFor(key, DEFAULT_LEVEL);
}
async function keepWarm() {
  if (!RECHECK_MS || Date.now() - lastVisit > 20 * 60 * 1000) return;
  let left = 8;
  // The buttons on the front page first, so a tap on one is answered at once.
  if (picksOn()) for (const b of await pickButtons()) {
    const key = picks.keyOf(b.q), r = await readCache(key);
    if (r && Date.now() - Math.max(r.checkedAt || 0, r.knownAt || 0) >= RECHECK_MS * 0.8) { left--; await (fresh(r) ? recheck(key, r, true) : knownFor(key, DEFAULT_LEVEL)); }
  }
  for (const text of popular.list(12, (k) => !/@[A-Z]{2}$/.test(k))) {
    for (const l of LEVELS) {
      const key = levelKey(queryKey(text), l.name), r = await readCache(key);
      if (left && fresh(r) && Date.now() - (r.checkedAt || r.fetchedAt || 0) >= RECHECK_MS * 0.8) { left--; await recheck(key, r, true); }
    }
  }
}
setInterval(() => keepWarm().catch(() => {}), 5 * 60 * 1000).unref();

// costLevel: the name the cost log uses (the price-drop checker logs as 'watch').
async function getSearch(query, level = DEFAULT_LEVEL, { costLevel = null, market = marketFor(HOME), again = false, renew = false } = {}) {
  const key = levelKey(marketKey(query, market), level);
  const cached = await readCache(key);
  if (!renew && fresh(cached)) return recheck(key, cached);
  const base = marketKey(query, market);
  const higher = renew ? null : await freshAtOrAbove(base, level);
  if (higher) return recheck(higher.key, higher.result);
  if (!costLevel && !again) {
    if (!inflight.has(key)) stages.set(key, 'checking');
    const known = await knownFor(base, level);
    if (known) {
      // Answer now with today's prices, and look for new shops in the background.
      if (!inflight.has(key)) getSearch(query, level, { market, again: true }).catch(() => {});
      return known;
    }
  }
  if (inflight.has(key)) return inflight.get(key);
  const logLevel = costLevel || level;
  stages.set(key, 'finding');
  const p = (async () => {
    try {
      // With an Anthropic API key, Claude searches the live web; otherwise the old Bing route.
      let result;
      if (process.env.ANTHROPIC_API_KEY) {
        try {
          // Partner shops' product feeds (UK only, free): added before the price check, so
          // their prices are checked on the shop's own page like everyone else's.
          const withFeeds = (r) => { if (market.home) addFeedOffers(r, feeds.search(withoutSize(query)), withoutSize(query)); };
          // Prices are checked twice when extra shops turn up: each page is only visited once.
          const pages = new Map();
          const fetchOnce = (u) => { if (!pages.has(u)) pages.set(u, fetchPage(u)); return pages.get(u); };
          const warm = (r) => { for (const g of r.groups) for (const o of g.offers) fetchOnce(o.url).catch(() => {}); };
          const early = market.home && env('EARLY_PRICES', '1') !== '0' && earlyWorks(query) ? createEarly(query.trim().slice(0, 120)) : null;
          const look = (u) => fetchOnce(u).then((html) => {
            if (early && !stages.has(key)) return; // already finished
            if (early && early.page(u, html)) { const now = early.now(); if (now) earlyPrices.set(key, now); }
          }).catch(() => {});
          const glance = (u) => { look(u); };
          const onFound = (n) => shopsSoFar.set(key, n);
          result = await aiSearch(query.trim().slice(0, 120), { level, market, warm, glance, onFound, pagesRead: early ? early.pages : null, verify: (r, limits) => { withFeeds(r); stages.set(key, 'checking'); return verifyPrices(r, { fetchPage: fetchOnce, market, ...limits }).catch(() => {}); } });
          withFeeds(result); // what was typed, for Claude to read
        } catch (err) {
          if (err.cost) costLog.record({ level: logLevel, query, cost: err.cost, failed: true });
          throw err;
        }
        const ss = result.sourceStats || {};
        costLog.record({ level: logLevel, query, cost: result.cost, found: {
          shops: (result.groups[0] ? result.groups[0].offers.length : 0), products: result.groups.length, noPrice: (result.alsoAt || []).length,
          claudeOffers: ss.offersFound || 0, wrongItem: ss.wrongProduct || 0, notAllowed: (ss.notOnApprovedList || []).length, leftOut: [...new Set(ss.notOnApprovedList || [])].slice(0, 6), closest: Boolean(result.closestOnly),
          errors: (ss.searchErrors || []).length, added: ss.added || 0, dropped: ((result.trail && result.trail.dropped) || []).slice(0, 8), unread: ((result.trail && result.trail.unread) || []).slice(0, 10) }, times: ss.times, short: Boolean(result.short) });
        const checkStart = Date.now();
        if (!result.verified) { stages.set(key, 'checking'); await verifyPrices(result, { fetchPage, market }).catch(() => {}); }
        result.sourceStats.priceCheckSeconds = Math.round((Date.now() - checkStart) / 1000);
        const all = result.groups.flatMap((g) => g.offers);
        result.sourceStats = { ...result.sourceStats, pricesConfirmedOnShopPage: all.filter((o) => o.check === 'confirmed' || o.check === 'updated').length, pricesShown: all.length, withPhoto: all.filter((o) => o.image).length };
      } else {
        result = await runSearch(query.trim().toLowerCase().slice(0, 120), { fetchHtml, fetchPage, allowVerified: ALLOW_VERIFIED_UK });
      }
      result.query = query.trim().slice(0, 120);
      result.country = market.country;
      result.currency = market.currency;
      // An empty result is often a one-off bad response from the source: never keep it,
      // or every visitor sees "nothing found" for that search until the cache expires.
      // (Shops found without readable prices are a real answer, and are kept.)
      if (!result.groups?.length && !result.alsoAt?.length) {
        console.warn('search empty:', key, 'listings seen:', result.listingsSeen);
        return result;
      }
      remember(key, result);
      index(result);
      writeFile(cacheFile(key), JSON.stringify(result)).catch(() => {});
      if (KEEP_MS && store.persistent) saved.put(key, result).catch(() => {});
      return result;
    } catch (err) {
      if (cached) return cached; // stale prices beat no prices; fetchedAt shows their age
      throw err;
    } finally {
      inflight.delete(key);
      stages.delete(key);
      shopsSoFar.delete(key);
      earlyPrices.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

// ---------- visitor access (signed cookie, nothing stored server-side) ----------
const COOKIE = 'access';
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');

function readAccessCookie(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return { s: [] };
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return { s: [] };
  // Compare as bytes: odd characters in a tampered cookie must be rejected, not crash the request.
  const got = Buffer.from(sig);
  const want = Buffer.from(sign(body));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return { s: [] };
  try {
    const v = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return { s: Array.isArray(v.s) ? v.s.slice(-40) : [], sub: v.sub || null, cust: v.cust || null, own: v.own || null, uid: typeof v.uid === 'string' ? v.uid : null, ux: typeof v.ux === 'number' ? v.ux : null, ...(v.pk ? { pk: v.pk } : {}), ...(v.cap ? { cap: 1 } : {}), ...(v.lk ? { lk: 1 } : {}) };
  } catch {
    return { s: [] };
  }
}

function accessCookieHeader(value) {
  const body = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${COOKIE}=${body}.${sign(body)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${400 * 24 * 3600}${SECURE ? '; Secure' : ''}`;
}

// ---------- owner login ----------
// The owner's username and password live only in Render's settings (OWNER_LOGIN_USER and
// OWNER_LOGIN_PASSWORD), never in the code. Logging in marks this browser as the owner's,
// which unlocks every lowest price. Changing the password logs out every owner browser.
const ownerToken = () => {
  const u = env('OWNER_LOGIN_USER'), p = env('OWNER_LOGIN_PASSWORD');
  return u && p ? crypto.createHmac('sha256', SECRET).update(`owner:${u}:${p}`).digest('base64url').slice(0, 32) : null;
};
const isOwner = (cookie) => {
  const t = ownerToken();
  return Boolean(t && cookie.own && cookie.own.length === t.length && crypto.timingSafeEqual(Buffer.from(cookie.own), Buffer.from(t)));
};
const sameText = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const loginTries = new Map(); // ip -> { n, since }
function loginAllowed(ip) {
  const now = Date.now();
  const t = loginTries.get(ip);
  if (!t || now - t.since > 15 * 60 * 1000) { loginTries.set(ip, { n: 1, since: now }); return true; }
  t.n += 1;
  if (loginTries.size > 5000) loginTries.clear();
  return t.n <= 5; // five tries per 15 minutes
}

const liveUid = (cookie) => Boolean(cookie.uid && !(cookie.ux && cookie.ux < Date.now()));

async function getAccess(req) {
  const cookie = readAccessCookie(req);
  const unlocks = [];
  // Look up all of this visitor's payments at once rather than one after another.
  const sessions = await Promise.all(cookie.s.map((id) => payments.getSession(id).catch(() => null)));
  for (const s of sessions) {
    if (s?.paid && s.kind === 'unlock') unlocks.push(payments.snapshot(s));
  }
  // A deleted account (or a store wiped by a redeploy) simply means "logged out".
  // Without "Stay logged in", the login lasts SHORT_LOGIN_MS (ux is when it ends).
  const live = liveUid(cookie);
  const account = live ? await accounts.get(cookie.uid).catch(() => null) : null;
  // Membership comes from the account (any device) or from this browser's cookie.
  let sub = null;
  if (account?.sub && await payments.subscriptionActive(account.sub)) sub = account.sub;
  else if (await payments.subscriptionActive(cookie.sub)) sub = cookie.sub;
  const subscriber = isOwner(cookie) || Boolean(sub);
  const cust = (sub && sub === account?.sub ? account.cust : null) || cookie.cust || account?.cust || null;
  // Lite, Plus, Pro or Gold. Memberships bought before plans existed (£5.99) count as Plus.
  const planKind = !sub ? null : sub === account?.sub ? accounts.planKindOf(account) : planOf(cookie.pk);
  const capped = Boolean(sub && (sub === account?.sub ? account.capped : cookie.cap)); // joined without unlimited searches
  const look = isOwner(cookie) || planKind === 'gold' || Boolean(cookie.lk || account?.look); // has the Gold look (Gold members have it while they stay)
  return { cookie, account, sub, cust, planKind, capped, subscriber, look, unlocks, unlocked: new Set(unlocks.map((u) => u.id)) };
}

// Rate limits for account log in and sign up, per 15 minutes: 30 tries per internet
// connection (a whole school class shares one), and 8 wrong passwords per email address
// (so one account cannot be guessed at from many connections).
const accountTries = new Map();
function accountAttemptAllowed(key, max = 30, add = 1) {
  const now = Date.now();
  let t = accountTries.get(key);
  if (!t || now - t.since > 15 * 60 * 1000) { t = { n: 0, since: now }; accountTries.set(key, t); }
  if (accountTries.size > 20000) accountTries.clear();
  t.n += add;
  return t.n <= max;
}
const emailTriesKey = (e) => `e:${String(e || '').trim().toLowerCase().slice(0, 254)}`;
const emailLocked = (e) => !accountAttemptAllowed(emailTriesKey(e), 8, 0);
const accountView = (a) => (a ? {
  email: a.email, since: a.created || null,
  verified: !needsVerify(a), hasPassword: accounts.hasPassword(a), priceEmails: accounts.priceEmailsOn(a),
  providers: Array.isArray(a.providers) ? a.providers : [],
} : null);
const SHORT_LOGIN_MS = 12 * 3600 * 1000;
// What the browser sees of a watched item: never the shop, so the paywall still holds.
const watchView = (w) => ({ q: w.q, country: w.country || HOME, currency: marketFor(w.country || HOME).currency, key: w.key, label: w.label, price: w.price, was: typeof w.was === 'number' ? w.was : null, seen: w.seen || null });
// Each country has its own popular list: keys from abroad end in @XX (see marketKey).
const popularSearches = (n, market) => {
  const tag = market && !market.home ? '@' + market.country : '';
  return popular.list(n, (k) => (tag ? k.endsWith(tag) : !/@[A-Z]{2}$/.test(k)) && fresh(memory.get(k)));
};

// ---------- small helpers ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, {
    'Content-Length': buf.length,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // No other site may show Shrewd inside a frame (stops click-jacking tricks).
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "frame-ancestors 'self'",
    'Permissions-Policy': 'geolocation=(), microphone=(), payment=(self "https://js.stripe.com" "https://checkout.stripe.com")',
    ...(SECURE ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    ...headers,
  });
  res.end(buf);
}
const json = (res, status, obj, headers = {}) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...headers });
const redirect = (res, to, headers = {}) => send(res, 303, '', { Location: to, ...headers });

function readBody(req, max = 10000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new Error('too large')); req.destroy(); } else parts.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown';

// Which country's shops to search: the shopper's own choice (sent by the page) first, then
// the country of their internet address, then their browser's language, then the UK.
// Only used to choose shops and currency, so a wrong guess costs nothing and can be changed.
function marketOf(req, url) {
  const chosen = validCountry(url && url.searchParams.get('country'));
  if (chosen) return marketFor(chosen);
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  const cf = validCountry(req.headers['cf-ipcountry']);
  return marketFor(cf || validCountry(countryOfIp(ip)) || validCountry(countryOfLanguage(req.headers['accept-language'])) || HOME);
}
// Searches outside the UK are saved separately per country ("air fryer@US").
const marketKey = (q, market) => normalise(q) + (market && !market.home ? '@' + market.country : '');

// Limits brand-new lookups per visitor so nobody can use the site to hammer the price source.
const buckets = new Map();
function allowLookup(ip) {
  const now = Date.now();
  const b = buckets.get(ip) || { count: 0, since: now };
  if (now - b.since > 5 * 60 * 1000) { b.count = 0; b.since = now; }
  b.count += 1;
  buckets.set(ip, b);
  if (buckets.size > 20000) buckets.clear();
  return b.count <= 30;
}

// The same limit, counted apart, for asking what a vague search could mean.
const optionBuckets = new Map();
function allowOptions(ip) {
  const now = Date.now();
  let b = optionBuckets.get(ip);
  if (!b || now - b.since > 5 * 60 * 1000) b = { count: 0, since: now };
  b.count += 1;
  if (optionBuckets.size > 20000) optionBuckets.clear();
  optionBuckets.set(ip, b);
  return b.count <= 40;
}

// Credits. Every search costs its level's credits (lib/levels.mjs), including ones
// answered from the cache; a search that fails is refunded. A free account's credits start
// again every Monday, everyone else's on the 1st (see lib/credits.mjs); bought pack credits are
// used only after those run out, and never expire. The page asks for the same search
// several times while it runs; that is charged once.
const MONTHLY = CATALOGUE.monthly;
// Kept for older pages that still read these names.
const FREE_PER_WEEK = CATALOGUE.weekly.free;
const GUEST_PER_MONTH = MONTHLY.visitor, MEMBER_PER_MONTH = MONTHLY.plus;
const usage = new Map(); // "period:who" -> credits used, counted for the month and the week
// Visitors' credits are counted for both the internet connection and the device (a
// long-lasting cookie), so neither refreshing, a private window nor switching wifi
// gets around the limit on its own.
function deviceId(req) {
  const m = /(?:^|;\s*)shrewd_dev=([a-f0-9]{32})/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
const newDeviceCookie = () => `shrewd_dev=${crypto.randomBytes(16).toString('hex')}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure`;
const counted = new Map(); // "who|search|level" -> { at, charge }, so repeat requests for one search are charged once

// Who a search is charged to, and what they have left.
//  - Members (account or this browser): their subscription (and account).
//  - Logged-in free accounts: the account AND this device/connection, taking the higher
//    count, so making extra accounts on one device does not give extra free credits,
//    while the account's count follows the person to a new device.
//  - Logged out: the internet connection and the device cookie.
// An account still waiting for its email code (only while email is switched on) gets a
// visitor's allowance: one Quick credit a month, and no credit packs.
const needsVerify = (acct) => Boolean(mailer.enabled && acct && !accounts.isVerified(acct));
function allowanceState(req, access, now = new Date()) {
  const member = Boolean(access.subscriber && access.sub);
  const acct = access.account;
  const unverified = !member && needsVerify(acct);
  const dev = deviceId(req);
  const whos = member ? [`m:${access.sub}`] : [`f:${clientIp(req)}`, ...(dev ? [`d:${dev}`] : [])];
  const month = now.toISOString().slice(0, 7), week = weekOf(now);
  const monthOf = (w) => `${month}:${w}`, weekKey = (w) => `${week}:${w}`;
  const ac = acct ? accounts.counts(acct, now) : { m: 0, w: 0, d: 0 };
  // A member's account count only matters if they are a member through that account.
  const useAcct = acct && (!member || access.sub === acct.sub);
  const m = Math.max(useAcct ? ac.m : 0, ...whos.map((w) => usage.get(monthOf(w)) || 0));
  const plan = member ? (access.planKind || 'plus') : acct ? 'free' : 'visitor';
  // Members who joined while unlimited searches were off have "capped"; everyone else keeps them.
  const held = member && access.capped && !sale.unlimited;
  // Free accounts count by the week (from Monday), everyone else by the month.
  const period = plan === 'free' && !unverified ? 'week' : 'month';
  const used = period === 'month' ? m : Math.max(ac.w, ...whos.map((w) => usage.get(weekKey(w)) || 0));
  // Invite bonuses add to this month's (or week's) credits for the account that earned them.
  const bonus = acct && useAcct ? accounts.bonusFor(acct, now, period) : 0;
  // Gold: more credits the longer they stay.
  const stay = plan === 'gold' && useAcct ? stayCredits(acct.goldSince, now.getTime()) : 0;
  const perMonth = unverified ? MONTHLY.visitor : (period === 'week' ? FREE_PER_WEEK : held && CATALOGUE.plans[plan] ? creditsFor(CATALOGUE.plans[plan], false) : MONTHLY[plan] || 0) + bonus + stay;
  const monthlyLeft = Math.max(0, perMonth - used);
  const pack = acct ? accounts.packCredits(acct) : 0;
  const unlimited = member && !held && plan === 'pro' && Boolean(CATALOGUE.plans.pro.unlimited);
  const openLevels = (member && !held && CATALOGUE.plans[plan] && CATALOGUE.plans[plan].openLevels) || [];
  return { member, plan, unlimited, openLevels, unverified, guest: plan === 'visitor', whos, month, week, period, monthOf, weekKey, m, useAcct, perMonth, monthlyLeft, pack, left: monthlyLeft + pack };
}

function allowanceView(req, access) {
  if (isOwner(access.cookie)) return null;
  const a = allowanceState(req, access);
  if (a.unlimited) return { plan: a.plan, member: true, guest: false, unlimited: true, left: null, packCredits: a.pack, levels: LEVELS.map((l) => l.name) };
  return {
    plan: a.plan, member: a.member, guest: a.guest, ...(a.unverified ? { unverified: true } : {}), ...(a.openLevels.length ? { openLevels: a.openLevels } : {}),
    left: a.left, monthlyLeft: a.monthlyLeft, packCredits: a.pack, perMonth: a.perMonth, period: a.period, // perMonth and monthlyLeft are for the week on a free account
    leftThisMonth: a.left, // older pages
    levels: a.guest || a.unverified ? [VISITOR_LEVEL] : LEVELS.map((l) => l.name),
  };
}

const noAds = (access) => isOwner(access.cookie) || access.planKind === 'pro' || access.planKind === 'gold';
// What a Gold member's page needs: today's coin and where it is hidden, and how their
// credits grow. The owner sees it too, to try it (no credit is added).
function goldView(access) {
  const owner = isOwner(access.cookie), acct = access.account;
  if (access.planKind !== 'gold' && !owner) return null;
  const day = huntDay(), found = !owner && Boolean(!acct || acct.coinDay === day);
  const since = (acct && acct.goldSince) || null;
  return { coin: found ? null : huntSpot(acct ? acct.id : 'owner', day), found: Boolean(acct && !owner && acct.coinDay === day), coins: (acct && acct.coins) || 0, card: COIN_CARD, since, extra: stayCredits(since), base: creditsFor(CATALOGUE.plans.gold, sale.unlimited || (!owner && !access.capped)),
    months: monthsStayed(since), rare: owner ? Object.keys(RARE) : rareFor(since), beat: acct && acct.beat ? { total: acct.beat.total, n: acct.beat.n } : null };
}
// A plan as it is sold today: no unlimited searches while that switch is off.
const openNow = (k) => (sale.unlimited ? CATALOGUE.plans[k].openLevels || null : null);
const upgradeOptions = () => ({
  plans: sale.plans.map((k) => ({ id: k, name: CATALOGUE.plans[k].name, price: CATALOGUE.plans[k].pricePence / 100, credits: creditsFor(CATALOGUE.plans[k], sale.unlimited), ...(sale.unlimited && CATALOGUE.plans[k].unlimited ? { unlimited: true } : {}), ...(openNow(k) ? { openLevels: openNow(k) } : {}), ...(CATALOGUE.plans[k].gold ? { gold: true } : {}) })),
  packs: PACK_KINDS.map((k) => ({ id: k, name: CATALOGUE.packs[k].name, price: CATALOGUE.packs[k].pricePence / 100, credits: CATALOGUE.packs[k].credits })),
});

// Charges a search's credits. Returns { ok, fresh } (fresh: charged by this request),
// or { ok: false, ... } saying why.
async function useAllowance(req, access, searchKey, level) {
  if (isOwner(access.cookie)) return { ok: true };
  const a = allowanceState(req, access);
  if (a.guest && level.name !== VISITOR_LEVEL && !level.firstFree) return { ok: false, guest: true, why: 'level', need: level.credits, have: a.left };
  if (a.unverified && level.name !== VISITOR_LEVEL) return { ok: false, unverified: true, plan: a.plan, why: 'verify', need: level.credits, have: a.left };
  const first = a.useAcct ? `a:${access.account.id}` : a.whos[0];
  const ck = (w) => `${w}|${searchKey}|${level.name}`;
  const seen = counted.get(ck(first));
  if (seen && Date.now() - seen.at < 30 * 60 * 1000) return { ok: true };
  const split = splitCharge(a.unlimited || a.openLevels.includes(level.name) ? 0 : level.credits, a.monthlyLeft, a.pack); // unlimited: nothing is taken
  if (!split.ok) return { ok: false, member: a.member, guest: a.guest, unverified: a.unverified, plan: a.plan, open: a.openLevels.length > 0, why: 'credits', need: split.need, have: split.have };
  if (usage.size > 50000) usage.clear();
  if (counted.size > 50000) counted.clear();
  const charge = { at: Date.now(), month: a.month, week: a.week, whos: a.whos, acct: access.account ? access.account.id : null, useAcct: Boolean(a.useAcct), monthly: split.monthly, pack: split.pack, refunded: false };
  for (const w of a.whos) {
    for (const k of [a.monthOf(w), a.weekKey(w)]) usage.set(k, (usage.get(k) || 0) + split.monthly);
    counted.set(ck(w), charge);
  }
  if (access.account && (split.monthly || split.pack)) {
    counted.set(ck(`a:${access.account.id}`), charge);
    // If the store is unreachable, still allow the search; the device count still applies.
    // If the store is unreachable, monthly credits still count on the device; bought pack
    // credits cannot be tracked without the store, so such a search is refused instead.
    const spent = await accounts.spend(access.account, { monthly: a.useAcct ? split.monthly : 0, pack: split.pack })
      .then(() => true, (err) => { console.error('account credits failed:', err.message); return false; });
    if (!spent && split.pack > 0) {
      charge.acct = null; // nothing was taken from the account, so nothing to give back there
      await refundAllowance(charge);
      return { ok: false, why: 'store' };
    }
  }
  return { ok: true, fresh: true, charge };
}

// Gives back a search's credits when it failed. Each charge is refunded at most once.
async function refundAllowance(charge) {
  if (!charge || charge.refunded) return;
  charge.refunded = true;
  for (const w of charge.whos) {
    for (const k of [`${charge.month}:${w}`, `${charge.week}:${w}`]) if (usage.has(k)) usage.set(k, Math.max(0, usage.get(k) - charge.monthly));
  }
  for (const [k, v] of counted) if (v === charge) counted.delete(k);
  if (charge.acct) {
    const acct = await accounts.get(charge.acct).catch(() => null);
    if (acct) await accounts.refund(acct, { monthly: charge.useAcct ? charge.monthly : 0, pack: charge.pack, month: charge.month, week: charge.week }).catch((err) => console.error('refund failed:', err.message));
  }
}
const emptyRefunds = new Map(); // "day|who" -> searches given back today because no price was found
function mayRefund(who) {
  const k = `${new Date().toISOString().slice(0, 10)}|${who}`, n = emptyRefunds.get(k) || 0;
  if (n >= Number(env('EMPTY_REFUNDS_PER_DAY', '3'))) return false;
  if (emptyRefunds.size > 20000) emptyRefunds.clear();
  emptyRefunds.set(k, n + 1);
  return true;
}
const canSearch = (a) => a.unlimited || a.openLevels.length > 0 || a.left >= 1;
const chargeFor = (req, access, searchKey, level) => {
  const a = allowanceState(req, access);
  const first = a.useAcct ? `a:${access.account.id}` : a.whos[0];
  return counted.get(`${first}|${searchKey}|${level.name}`) || null;
};

function limitMessage(allowed, level) {
  const lv = `${level.label} search`;
  if (allowed.why === 'level') return `${level.label} searches need a free account. Visitors can make one Quick search a month. Sign up free for ${FREE_PER_WEEK} credits a week.`;
  const have = `You need ${allowed.need} credit${allowed.need === 1 ? '' : 's'} for a ${lv} and have ${allowed.have}.`;
  if (allowed.why === 'verify' || allowed.unverified) return `${allowed.why === 'verify' ? `${level.label} searches need a verified email address.` : have} Check your email for a 6-digit code to confirm your address and get ${FREE_PER_WEEK} credits a week.`;
  if (allowed.guest) return `${have} Sign up free for ${FREE_PER_WEEK} credits a week.`;
  const pro = CATALOGUE.plans.pro, p30 = CATALOGUE.packs.pack30;
  const money = (p) => `£${(p / 100).toFixed(2)}`;
  const proOn = sale.plans.includes('pro');
  if (allowed.open) return `${have} Quick and Standard searches are still unlimited for you. For more ${level.label} searches, buy a credit pack (from ${p30.credits} for ${money(p30.pricePence)}).`;
  if (allowed.plan === 'pro' || (allowed.member && !proOn)) return `${have} Try a lighter level, or buy a credit pack (from ${p30.credits} for ${money(p30.pricePence)}). Monthly credits reset on the 1st.`;
  if (allowed.plan === 'plus' || allowed.plan === 'lite') return `${have} Try a lighter level, move to Pro (${sale.unlimited && pro.unlimited ? 'unlimited searches' : `${pro.credits} credits`} for ${money(pro.pricePence)} a month), or buy a credit pack (from ${p30.credits} for ${money(p30.pricePence)}).`;
  return `${have} Your ${FREE_PER_WEEK} free credits come back every Monday. Try a lighter level, join a plan (from ${money(CATALOGUE.plans[sale.plans[0]].pricePence)} a month), or buy a credit pack (from ${p30.credits} for ${money(p30.pricePence)}).`;
}

// ---------- deal pages and invites ----------
// A search gets a deal page once it passes the popular rule (several connections, nothing
// personal). Checked at most once an hour per search, so the store is not written on every search.
const approvedAt = new Map();
function approveDeal(key) {
  const e = popular.entry(key);
  if (!e || !e.qualifies) return;
  if (Date.now() - (approvedAt.get(key) || 0) < 3600 * 1000) return;
  if (approvedAt.size > 5000) approvedAt.clear();
  approvedAt.set(key, Date.now());
  deals.approve(key, e.text, 'popular', e.visitors).then(() => { weekCache = null; }).catch(() => {});
}
const DEAL_MAX_AGE = 30 * 24 * 3600 * 1000; // older cached prices are not shown on deal pages
async function dealFor(entry) {
  const r = await readCache(entry.key);
  if (!r || Date.now() - r.fetchedAt > DEAL_MAX_AGE) return null;
  return dealFromResult(r);
}
let weekCache = null;
const photoBuckets = new Map();
const photoSpend = { day: '', pence: 0 };
const botBuckets = new Map();
const botSpend = { day: '', pence: 0, messages: 0 };
async function weekDeals() {
  if (weekCache && Date.now() - weekCache.at < 10 * 60 * 1000) return weekCache.week;
  const entries = (await deals.list().catch(() => [])).sort((a, b) => b.last - a.last).slice(0, 200);
  const items = [];
  for (const entry of entries) items.push({ entry, deal: await dealFor(entry).catch(() => null) });
  const week = weekly(items);
  weekCache = { at: Date.now(), week, live: items.filter((x) => x.deal).map((x) => x.entry.slug) };
  return week;
}

const INVITE_BONUS = Number(env('INVITE_BONUS_CREDITS', '2'));
const seenHashes = (req) => [crypto.createHmac('sha256', SECRET).update('ip:' + clientIp(req)).digest('hex').slice(0, 16), deviceId(req) ? crypto.createHmac('sha256', SECRET).update('dev:' + deviceId(req)).digest('hex').slice(0, 16) : null].filter(Boolean);
// A new account made through someone's invite link: both get INVITE_BONUS searches this
// month (each capped). Not when the inviter has used this device or connection, and each
// device or connection can only ever earn one invite bonus.
async function applyInvite(req, newAcct, code) {
  const inviter = await accounts.byInvite(String(code));
  if (!inviter || inviter.id === newAcct.id) return { ok: false };
  const hashes = seenHashes(req);
  if (accounts.sawAny(inviter, hashes)) return { ok: false, why: 'same' };
  for (const h of hashes) if (await store.get(`refused:${h}`)) return { ok: false, why: 'used' };
  for (const h of hashes) await store.set(`refused:${h}`, 1);
  newAcct.referredBy = inviter.id;
  const mine = await accounts.addBonus(newAcct, INVITE_BONUS);
  await accounts.addBonus(inviter, INVITE_BONUS);
  await accounts.countInvite(inviter);
  return { ok: true, bonus: mine };
}

// ---------- price-drop emails ----------
// No cron on Render's free plan, so the check rides on incoming requests: at most once an
// hour, a few watched items are looked at. Cheapest first: a newer cached result (from
// anyone's search) is free; otherwise one Quick search, only within a daily budget
// (PRICE_WATCH_DAILY_PENCE, default 50p) and at most once every PRICE_WATCH_EVERY_DAYS
// (default 3) per item. Those searches are logged in the cost log as level 'watch'.
const WATCH_INDEX = 'watch-index';
const WATCH_EVERY_DAYS = Number(env('PRICE_WATCH_EVERY_DAYS', '3'));
const WATCH_DAILY_PENCE = Number(env('PRICE_WATCH_DAILY_PENCE', '50'));
const WATCH_PER_RUN = Number(env('PRICE_WATCH_PER_RUN', '4'));
const WATCH_RUN_MS = 60 * 60 * 1000;
const watcherQueue = new Set();
// Remembers which accounts watch something (the store cannot list keys).
function noteWatcher(id) {
  if (watcherQueue.has(id)) return;
  watcherQueue.add(id);
  (async () => {
    const ix = (await store.get(WATCH_INDEX).catch(() => null)) || { ids: [], cursor: 0 };
    if (!ix.ids.includes(id)) { ix.ids.push(id); await store.set(WATCH_INDEX, ix); }
  })().catch(() => {}).finally(() => watcherQueue.delete(id));
}
let watchRunning = false, watchLastRun = 0;
function maybeCheckWatches() {
  if (watchRunning || Date.now() - watchLastRun < WATCH_RUN_MS || env('PRICE_WATCH') === 'off') return;
  watchRunning = true;
  watchLastRun = Date.now();
  checkWatches().catch((err) => console.error('price watch failed:', err.message)).finally(() => { watchRunning = false; });
}
async function checkWatches() {
  // The last run time is kept in the store too, so waking from sleep does not run it every time.
  const last = await store.get('watch-last-run').catch(() => null);
  if (last && Date.now() - last < WATCH_RUN_MS) { watchLastRun = last; return; }
  await store.set('watch-last-run', Date.now());
  const ix = (await store.get(WATCH_INDEX)) || { ids: [], cursor: 0 };
  if (!ix.ids.length) return;
  let done = 0, visited = 0;
  const keep = [];
  for (let i = 0; i < ix.ids.length && done < WATCH_PER_RUN; i++) {
    const at = (ix.cursor + i) % ix.ids.length;
    visited++;
    const acct = await accounts.get(ix.ids[at]).catch(() => null);
    if (!acct || !accounts.watching(acct).length) { keep.push(ix.ids[at]); continue; }
    done += await checkAccountWatches(acct, WATCH_PER_RUN - done);
  }
  // Drop accounts that are gone or watch nothing any more.
  const alive = [];
  for (const id of ix.ids) {
    if (!keep.includes(id)) { alive.push(id); continue; }
    const a = await accounts.get(id).catch(() => null);
    if (a && accounts.watching(a).length) alive.push(id);
  }
  await store.set(WATCH_INDEX, { ids: alive, cursor: alive.length ? (ix.cursor + visited) % alive.length : 0 });
}
// Looks at up to max due items on one account. Returns how many were looked at.
const wmCountry = (d) => (d.country ? `&country=${d.country}` : '');
async function checkAccountWatches(acct, max) {
  const list = accounts.watching(acct).map((w) => ({ ...w }));
  const gold = Boolean(acct.sub && acct.planKind === 'gold'); // looked at every day rather than every few
  const due = dueWatches(list, Date.now(), gold ? Math.min(1, WATCH_EVERY_DAYS) : WATCH_EVERY_DAYS).slice(0, max);
  if (!due.length) return 0;
  const drops = [];
  for (const { w } of due) {
    let r = null;
    const wm = marketFor(w.country || HOME);
    const base = marketKey(w.q, wm);
    // (i) Free: any fresh cached result newer than what we last saw, at any level.
    for (const l of LEVELS) {
      const c = await readCache(levelKey(base, l.name));
      if (fresh(c) && c.fetchedAt > (w.seen || 0) && (!r || c.fetchedAt > r.fetchedAt)) r = c;
    }
    // Also free: a saved search, with its prices checked again on the shops' own pages.
    if (!r) r = await knownFor(base, 'quick').catch(() => null);
    // (ii) Otherwise one Quick search, within the daily budget.
    if (!r && gold && Date.now() - (w.full || w.added || 0) < WATCH_EVERY_DAYS * 24 * 3600 * 1000) { w.checked = Date.now(); continue; }
    if (!r) {
      w.full = Date.now();
      const spent = await costLog.spentToday('watch').catch(() => Infinity);
      if (spent >= WATCH_DAILY_PENCE) { w.checked = w.checked || 0; break; }
      r = await getSearch(w.q, 'quick', { costLevel: 'watch', market: wm }).catch(() => null);
    }
    w.checked = Date.now();
    const g = r && r.groups && r.groups.find((x) => x.key === w.key);
    if (!g || typeof g.from !== 'number') continue;
    if (worthEmail(w.price, g.from)) drops.push({ label: w.label, was: w.price, now: g.from, q: w.q, currency: wm.currency, country: wm.home ? '' : wm.country });
    if (Math.abs(g.from - w.price) >= 0.01) w.was = w.price;
    w.price = g.from;
    w.seen = r.fetchedAt;
  }
  const fresh0 = await accounts.get(acct.id).catch(() => null) || acct;
  // Only the items checked here change; anything added or removed meanwhile is kept.
  const byId = new Map(list.map((w) => [`${w.q}|${w.key}`, w]));
  await accounts.saveWatching(fresh0, accounts.watching(fresh0).map((w) => byId.get(`${w.q}|${w.key}`) || w)).catch(() => {});
  if (drops.length && mailer.enabled && accounts.isVerified(fresh0) && accounts.priceEmailsOn(fresh0)) {
    for (const d of drops.slice(0, 3)) {
      const mail = priceDropEmail({ currency: d.currency, label: d.label, was: d.was, now: d.now, searchUrl: `${PUBLIC_URL}/?q=${encodeURIComponent(d.q)}${wmCountry(d)}&src=alert`, unsubscribeUrl: `${PUBLIC_URL}/api/account/unsubscribe?u=${fresh0.id}&t=${unsubToken(fresh0.id)}`, siteName: SITE_NAME });
      await mailer.send({ to: fresh0.email, ...mail }).catch((err) => console.error('price email failed:', err.message));
    }
  }
  return due.length;
}

// ---------- the free first month ----------
// One for each person: remembered by a scrambled email address, so it lasts even if the
// account is deleted. Two emails go out: a week before the first payment, and the day it starts.
const FREE_LIST = 'free-months', FREE_REMIND_MS = 7 * 24 * 3600 * 1000;
const freeUsedKey = (email) => 'free-used:' + crypto.createHmac('sha256', SECRET).update('free:' + String(email || '').trim().toLowerCase()).digest('hex').slice(0, 32);
async function freeMonthFor(access) {
  if (!sale.freeMonth || !mailer.enabled || !payments.enabled && !payments.fake || access.sub) return false;
  if (!access.account) return true;
  if (access.account.sub) return false; // has been a member before
  return !(await store.get(freeUsedKey(access.account.email)).catch(() => true));
}
async function noteFreeMonth(acct, sub, ends, kind, months = 1) {
  await store.set(freeUsedKey(acct.email), 1);
  const list = (await store.get(FREE_LIST)) || [];
  if (!list.some((x) => x.sub === sub)) { list.push({ uid: acct.id, sub, ends, kind, months }); await store.set(FREE_LIST, list); }
}
let freeRunning = false, freeLast = 0;
function maybeFreeEmails() {
  if (freeRunning || Date.now() - freeLast < 30 * 60 * 1000) return;
  freeRunning = true; freeLast = Date.now();
  sendFreeEmails().catch((err) => console.error('free month emails failed:', err.message)).finally(() => { freeRunning = false; });
}
async function sendFreeEmails(now = Date.now()) {
  const list = (await store.get(FREE_LIST)) || [];
  if (!list.length || !mailer.enabled) return;
  const keep = [];
  for (const x of list) {
    const when = now >= x.ends ? 'started' : now >= x.ends - FREE_REMIND_MS && !x.told ? 'before' : null;
    if (!when) { keep.push(x); continue; }
    const acct = await accounts.get(x.uid).catch(() => null);
    if (!acct || !(await payments.subscriptionActive(x.sub))) continue; // cancelled or gone: nothing to say
    const day = new Date(x.ends).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    const mail = freeMonthEmail({ when, day, months: x.months || 1, price: `£${(CATALOGUE.plans[planOf(x.kind)].pricePence / 100).toFixed(2)}`, accountUrl: `${PUBLIC_URL}/account.html#membership`, siteName: SITE_NAME });
    const sent = await mailer.send({ to: acct.email, ...mail }).then((r) => r.ok, (err) => { console.error('free month email failed:', err.message); return false; });
    if (when === 'before') keep.push(sent ? { ...x, told: 1 } : x);
    else if (!sent) keep.push(x);
  }
  // Anyone who joined while the emails were going out is kept too.
  const seen = new Set(list.map((x) => x.sub));
  await store.set(FREE_LIST, keep.concat(((await store.get(FREE_LIST)) || []).filter((x) => !seen.has(x.sub))));
}

// ---------- a visitor's first search, at Standard ----------
// FIRST_SEARCH_LEVEL (default standard; set quick to turn off). Only for a device and
// connection that have never searched; it still costs the visitor's one credit. The page
// asks several times while a search runs, so the same search keeps its level for 30 minutes.
const FIRST_LEVEL = levelByName(env('FIRST_SEARCH_LEVEL', 'standard')) || levelByName(VISITOR_LEVEL);
const firstJobs = new Map(); // who -> { key, at }
const firstHash = (v) => crypto.createHmac('sha256', SECRET).update('first:' + v).digest('hex').slice(0, 24);
async function firstSearchLevel(req, access, baseKey) {
  if (FIRST_LEVEL.name === VISITOR_LEVEL) return null;
  const whos = [`ip:${clientIp(req)}`, ...(deviceId(req) ? [`dev:${deviceId(req)}`] : [])];
  const lvl = { ...FIRST_LEVEL, credits: levelByName(VISITOR_LEVEL).credits, firstFree: true };
  const job = firstJobs.get(whos[whos.length - 1]);
  if (job && job.key === baseKey && Date.now() - job.at < 30 * 60 * 1000) return lvl;
  const a = allowanceState(req, access);
  if (!a.guest || a.m > 0 || a.left < 1) return null;
  for (const w of whos) if (await store.get(`first:${firstHash(w)}`).catch(() => true)) return null;
  for (const w of whos) {
    await store.set(`first:${firstHash(w)}`, 1).catch(() => {});
    firstJobs.set(w, { key: baseKey, at: Date.now() });
  }
  if (firstJobs.size > 20000) firstJobs.clear();
  return lvl;
}

// ---------- one account per device, email codes ----------
// The device cookie (shrewd_dev) is linked to the first account that logs in or signs up
// on it. Logging out does not undo this. The owner is exempt; DEVICE_LOCK=off turns it off.
async function deviceRefusal(req, acctId) {
  if (isOwner(readAccessCookie(req))) return null;
  const dev = deviceId(req);
  const c = await deviceLock.check(dev, acctId).catch(() => ({ ok: true }));
  if (c.ok) return null;
  const other = await accounts.get(c.acctId).catch(() => null);
  if (!other) { await deviceLock.unbind(dev).catch(() => {}); return null; } // that account was deleted
  return `This device is already linked to another Shrewd account (${maskEmail(other.email)}). Log in with that one, or contact us if this is a shared computer.`;
}
async function bindDevice(req, acctId) {
  if (isOwner(readAccessCookie(req))) return;
  await deviceLock.bind(deviceId(req), acctId).catch((err) => console.error('device lock failed:', err.message));
}
async function sendCode(acct) {
  const c = await accounts.newCode(acct);
  if (c.error) return c;
  await mailer.send({ to: acct.email, ...verifyCodeEmail({ code: c.code, siteName: SITE_NAME }) });
  return { ok: true };
}
const unsubToken = (id) => crypto.createHmac('sha256', SECRET).update('unsub:' + id).digest('base64url').slice(0, 32);

// ---------- routes ----------
async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  // For the host's health check: answers instantly without touching Stripe or the price source.
  if (route === 'GET /api/health') return json(res, 200, { ok: true, search: process.env.ANTHROPIC_API_KEY ? 'claude-web' : 'bing (no ANTHROPIC_API_KEY set)' });

  // Shows what the price source sends this server for one test search. Nothing private.
  if (route === 'GET /api/check-source') {
    if (!allowLookup(clientIp(req))) return json(res, 429, { error: 'Try again in a few minutes.' });
    const q = String(url.searchParams.get('q') || 'airpods pro').slice(0, 60);
    try {
      const r = await fetch(searchUrl(q), { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(15000) });
      const html = await r.text();
      return json(res, 200, {
        query: q,
        status: r.status,
        finalAddress: r.url.slice(0, 200),
        bytes: html.length,
        pageTitle: (html.match(/<title>([^<]*)/) || [])[1] || null,
        productCardsInPage: (html.match(/class="br-item/g) || []).length,
        productsRead: parseSearch(html).length,
        looksBlocked: looksBlocked(html),
        mentionsConsent: /consent|cookie preferences/i.test(html.slice(0, 30000)),
        sample: html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600),
      });
    } catch (err) {
      return json(res, 200, { query: q, error: err.message });
    }
  }

  // Searches several different visitors have made recently, for the home page chips.
  // Only searches whose results are still cached are listed, so tapping one is free.
  // Partner shops for the side panel: every approved affiliate shop we can show, each
  // linking to its home page through the affiliate network (clickref "sidebar").
  if (route === 'GET /api/partners') {
    const shops = [];
    for (const [host] of allMerchants()) {
      const home = `https://${/^(uk|shop)\./.test(host) ? host : 'www.' + host}/`;
      const r = retailerForUrl(home);
      if (!r) continue;
      shops.push({ name: r.name, host, url: affiliateUrl(home, process.env, { ref: 'sidebar' }) });
    }
    return json(res, 200, { shops }, { 'Cache-Control': 'public, max-age=3600' });
  }
  // Things people usually also need, from partner shops' feeds: a helmet and lights for
  // a bike, a case for a phone. Only partner products, cheapest first, at most two.
  const ACCESSORIES = [
    [/\b(bike|bicycle|ebike|e-bike|cycle)s?\b/, ['bike helmet', 'bike lights', 'bike lock']],
    [/\b(phone|iphone|galaxy|pixel|smartphone)s?\b/, ['phone case', 'screen protector', 'charger']],
    [/\b(laptop|macbook|chromebook|notebook)s?\b/, ['laptop bag', 'wireless mouse', 'laptop stand']],
    [/\b(tablet|ipad)s?\b/, ['tablet case', 'stylus']],
    [/\b(camera|dslr|gopro)s?\b/, ['sd card', 'tripod', 'camera bag']],
    [/\b(ps5|playstation|xbox|switch|console)s?\b/, ['controller', 'gaming headset']],
    [/\b(tv|television|monitor)s?\b/, ['hdmi cable', 'wall bracket']],
    [/\b(drill|saw|sander|grinder)s?\b/, ['drill bits', 'safety glasses', 'tool box']],
    [/\b(golf club|driver|putter|irons)\b/, ['golf balls', 'golf glove']],
    [/\b(trainers|running shoes)\b/, ['running socks']],
    [/\b(tent)s?\b/, ['sleeping bag', 'camping light']],
    [/\b(printer)s?\b/, ['printer paper', 'ink']],
    [/\b(paint|canvas|easel)\b/, ['paint brushes', 'palette']],
    [/\b(fan|heater)s?\b/, ['extension lead']],
  ];
  function accessoriesFor(q) {
    const t = String(q).toLowerCase();
    const rule = ACCESSORIES.find(([re]) => re.test(t));
    if (!rule) return [];
    const out = [];
    for (const want of rule[1]) {
      const hit = feeds.search(want, 20).filter((h) => isAwinShop(h.url)).sort((x, y) => x.price - y.price)[0];
      const shop = hit && retailerForUrl(hit.url);
      if (shop) out.push({ what: want, shop: shop.name, from: hit.price });
      if (out.length >= 2) break;
    }
    return out;
  }
  // For the "people are searching for" pop-up. Only shown when a partner (affiliate) shop
  // sells something matching a real popular search, from that shop's own product feed.
  if (route === 'GET /api/nudge') {
    const mk = marketOf(req, url);
    let match = null;
    if (mk.home) {
      for (const q of popularSearches(15, mk)) {
        const hit = feeds.search(q, 20).filter((h) => isAwinShop(h.url)).sort((x, y) => x.price - y.price)[0];
        const shop = hit && retailerForUrl(hit.url);
        if (shop) { match = { q, shop: shop.name, from: hit.price, extras: accessoriesFor(q) }; break; }
      }
    }
    return json(res, 200, { match }, { 'Cache-Control': 'public, max-age=300' });
  }
  // Take a photo: names the product so the browser can search for it. Free to use (the search
  // that follows costs credits as normal). Limits: PHOTO_PER_HOUR per connection (default 25)
  // and PHOTO_DAILY_PENCE across everyone per day (default 100p).
  if (route === 'POST /api/photo') {
    const ip = clientIp(req), now = Date.now(), today = new Date().toISOString().slice(0, 10);
    if (photoSpend.day !== today) { photoSpend.day = today; photoSpend.pence = 0; }
    if (photoBuckets.size > 20000) photoBuckets.clear();
    const b = photoBuckets.get(ip) || { n: 0, since: now };
    if (now - b.since > 3600 * 1000) { b.n = 0; b.since = now; }
    b.n++; photoBuckets.set(ip, b);
    if (b.n > Number(env('PHOTO_PER_HOUR', '25'))) return json(res, 429, { error: 'That is a lot of photos. Try again in an hour, or type the name.' });
    if (photoSpend.pence >= Number(env('PHOTO_DAILY_PENCE', '100'))) return json(res, 429, { error: 'Photo search is resting until tomorrow. Please type the name.' });
    if (!process.env.ANTHROPIC_API_KEY) return json(res, 400, { error: 'Photo search is not switched on. Please type the name.' });
    const body = await readBody(req, 3_200_000).catch(() => null);
    // One picture, or two of the same thing (the second a close-up of the label).
    const pics = (Array.isArray(body?.photos) ? body.photos.slice(0, 2) : [body?.photo]).map(parsePhoto);
    if (!pics.length || pics.some((p) => !p)) return json(res, 400, { error: 'We could not open that photo. Please try another.' });
    try {
      const r = await identifyPhoto(pics);
      if (r.usage) photoSpend.pence += usageCost(r.model, r.usage).pence;
      return json(res, 200, { sure: r.sure, names: r.names });
    } catch (err) {
      console.error('photo search failed:', err.message);
      return json(res, 500, { error: 'We could not check that photo. Please try again.' });
    }
  }
  // Shrewd Bot chat. Limits: BOT_PER_HOUR messages per connection (default 30) and
  // BOT_DAILY_PENCE spent across everyone per day (default 100p); over either, fixed answers.
  if (route === 'POST /api/bot/chat') {
    const body = await readBody(req).catch(() => null);
    const history = Array.isArray(body?.messages) ? body.messages.slice(-10) : [];
    const last = history.filter((m) => m && m.role === 'user').map((m) => String(m.text || '')).slice(-3).join(' ').slice(0, 400);
    if (!last.trim()) return json(res, 400, { error: 'Say something first.' });
    const ip = clientIp(req), now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    if (botSpend.day !== today) { botSpend.day = today; botSpend.pence = 0; botSpend.messages = 0; }
    const b = botBuckets.get(ip) || { n: 0, since: now };
    if (now - b.since > 3600 * 1000) { b.n = 0; b.since = now; }
    b.n++; botBuckets.set(ip, b);
    if (botBuckets.size > 20000) botBuckets.clear();
    const asked = String(history.filter((m) => m && m.role === 'user').pop()?.text || '').slice(0, 400);
    const human = wantsHuman(asked);
    const mk = marketOf(req, url);
    let partner = null;
    const who = await getAccess(req);
    if (mk.home && (isOwner(who.cookie) || !noAds(who))) { // members who pay for no adverts get none here
      const t = partnerTipFor(last, categorise(last)?.name);
      if (t) {
        const home = `https://${/^(uk|shop)\./.test(t.host) ? t.host : 'www.' + t.host}/`;
        const shop = retailerForUrl(home);
        if (shop && isAwinShop(home)) partner = { shop: shop.name, about: t.about, url: affiliateUrl(home, process.env, { ref: 'bot-chat', search: last.slice(0, 50) }) };
      }
    }
    if (b.n > Number(env('BOT_PER_HOUR', '30')) || botSpend.pence >= Number(env('BOT_DAILY_PENCE', '100'))) {
      return json(res, 200, { text: fallbackReply(asked) + ' (I am taking a short break from chatting, so this is a quick answer.)', searches: [], partner: null, human: true });
    }
    try {
      const r = await botReply(history, { partner, page: body.page, plans: upgradeOptions().plans, freeMonth: sale.freeMonth && sale.freeMonths });
      if (r.usage) { botSpend.pence += usageCost(r.model, r.usage).pence; botSpend.messages++; }
      return json(res, 200, { ...(r.noKey ? { fallback: 'nokey' } : {}), text: r.text, searches: r.searches || [], partner: r.partner ? { shop: partner.shop, url: partner.url } : null, human: human || Boolean(r.human) });
    } catch (err) {
      console.error('bot chat failed:', err.message);
      return json(res, 200, { text: fallbackReply(asked), searches: [], partner: null, human: true, fallback: String(err.status || err.name || 'error') });
    }
  }
  // Shrewd Bot: the partner shop that specialises in this search (UK only, free).
  if (route === 'GET /api/bot') {
    const q = String(url.searchParams.get('q') || '').slice(0, 120);
    const mk = marketOf(req, url);
    const one = mk.home ? partnerTipFor(q, categorise(q)?.name) : null;
    const tips = (one ? [one] : []).map((t) => {
      const home = `https://${/^(uk|shop)\./.test(t.host) ? t.host : 'www.' + t.host}/`;
      const shop = retailerForUrl(home);
      return shop && isAwinShop(home) ? { shop: shop.name, about: t.about, kind: t.kind, url: affiliateUrl(home, process.env, { ref: 'bot', search: q }) } : null;
    }).filter(Boolean);
    return json(res, 200, { tips }, { 'Cache-Control': 'public, max-age=3600' });
  }
  if (route === 'GET /api/picks') {
    return json(res, 200, { picks: picksOn() && marketOf(req, url).home ? await pickButtons() : [] }, { 'Cache-Control': 'public, max-age=300' });
  }
  if (route === 'GET /api/popular') {
    return json(res, 200, { searches: popularSearches(Math.min(30, Math.max(1, Number(url.searchParams.get('n')) || 8)), marketOf(req, url)) }, { 'Cache-Control': 'public, max-age=300' });
  }

  // ---------- "Watch this price" (logged-in accounts only, nothing re-searched) ----------
  if (route === 'GET /api/account/watch' || route === 'POST /api/account/watch' || route === 'POST /api/account/unwatch') {
    const cookie = readAccessCookie(req);
    const acct = liveUid(cookie) ? await accounts.get(cookie.uid).catch(() => null) : null;
    if (!acct) return json(res, 401, { error: 'Log in or create a free account to watch prices.', login: true });
    if (route === 'GET /api/account/watch') {
      // Refresh each item from the cache if anyone has searched it since. Free: no lookups.
      let changed = false;
      const list = [];
      for (const w of accounts.watching(acct)) {
        const item = { ...w };
        const r = memory.get(marketKey(item.q, marketFor(item.country || HOME)));
        const g = r && r.fetchedAt > (item.seen || 0) && r.groups?.find((x) => x.key === item.key);
        if (g && typeof g.from === 'number') {
          if (Math.abs(g.from - item.price) >= 0.01) item.was = item.price;
          item.price = g.from;
          item.seen = r.fetchedAt;
          changed = true;
        }
        list.push(item);
      }
      if (changed) await accounts.saveWatching(acct, list).catch(() => {});
      if (list.length) noteWatcher(acct.id);
      return json(res, 200, { watching: list.map(watchView) });
    }
    const body = await readBody(req).catch(() => null);
    const q = String(body?.q || '').trim().slice(0, 120), gkey = String(body?.key || '').slice(0, 200);
    if (route === 'POST /api/account/unwatch') return json(res, 200, { watching: (await accounts.unwatch(acct, q, gkey)).map(watchView) });
    if (q.length < 2 || !gkey) return json(res, 400, { error: 'Bad request.' });
    // Price and name come from our own cached results, never from the browser.
    const wMarket = marketOf(req, url);
    const r = await readCache(marketKey(q, wMarket));
    const g = r?.groups?.find((x) => x.key === gkey);
    if (!g || typeof g.from !== 'number') return json(res, 404, { error: 'That price has expired. Please search again.' });
    // Free accounts may watch 3 items, Lite 10, Plus 20, Pro 50 (WATCH_LIMIT_FREE/LITE/PLUS/PRO).
    const wAccess = await getAccess(req);
    const limit = watchLimit(isOwner(wAccess.cookie) ? 'pro' : wAccess.planKind || 'free');
    const others = accounts.watching(acct).filter((w) => !(w.q === (r.query || q) && w.key === gkey)).length;
    if (others >= limit) return json(res, 409, { error: `You can watch up to ${limit} prices on your plan. Stop watching one on your account page, or move to a bigger plan.`, limit });
    const list = await accounts.watch(acct, { q: r.query || q, country: wMarket.country, key: gkey, label: String(g.label || q).slice(0, 160), price: g.from, seen: r.fetchedAt, added: Date.now() });
    noteWatcher(acct.id);
    return json(res, 200, { ok: true, watching: list.map(watchView) });
  }

  // "Paste a link": reads the product name (and that shop's price) from a shop's page.
  // No search happens here; the page then runs a normal search, counted as usual.
  if (route === 'GET /api/link') {
    const link = pastedLink(url.searchParams.get('url'));
    if (!link) return json(res, 400, { error: 'That does not look like a shop link. Paste the full address starting https://' });
    if (!allowLookup(clientIp(req))) return json(res, 429, { error: 'Too many lookups in a short time. Please try again in a few minutes.' });
    let html;
    try {
      html = await Promise.race([fetchPage(link), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 7000))]);
    } catch {
      return json(res, 200, { ok: false, error: 'We could not read that page. Please type the product name instead.' });
    }
    const name = readProductName(html, link);
    if (!name) return json(res, 200, { ok: false, error: 'We could not find a product name on that page. Please type the product name instead.' });
    let price = null;
    try { const p = chooseLivePrice(readShopPrice(html, link), null, link); if (p && p.price > 0 && p.price < 100000) price = p.price; } catch { /* no price */ }
    return json(res, 200, { ok: true, name, shop: shopName(link), url: link, price });
  }

  // Barcode: one free lookup at Open Food Facts (no key). Not found or offline: the page
  // searches the number itself.
  if (route === 'GET /api/barcode') {
    const code = String(url.searchParams.get('code') || '').replace(/\s+/g, '');
    if (!/^\d{8,14}$/.test(code)) return json(res, 400, { error: 'A barcode is 8 to 14 digits.' });
    if (!allowLookup(clientIp(req))) return json(res, 429, { error: 'Too many lookups in a short time. Please try again in a few minutes.' });
    let name = null;
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,quantity`, { headers: { 'User-Agent': 'Shrewd price comparison/1.0' }, signal: AbortSignal.timeout(4000) });
      const j = r.ok ? await r.json() : null;
      const p = j && j.status === 1 && j.product;
      const base = p && String(p.product_name_en || p.product_name || '').trim();
      if (base) {
        const brand = String(p.brands || '').split(',')[0].trim();
        name = [brand && !base.toLowerCase().includes(brand.toLowerCase()) ? brand : '', base, p.quantity || ''].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 120);
      }
    } catch { /* offline or slow: fall back to the number */ }
    return json(res, 200, { code, name });
  }

  if (route === 'GET /api/config' && !deviceId(req)) res.setHeader('Set-Cookie', newDeviceCookie());
  if (route === 'GET /api/config') {
    const access = await getAccess(req);
    // Only real browsers run the page's script and ask for this, so it is what we count.
    visitLog.note({ ip: clientIp(req), ua: String(req.headers['user-agent'] || ''), owner: isOwner(access.cookie) }).catch(() => {});
    const mk = marketOf(req, url);
    const gift = access.planKind === 'gold' && access.account ? await accounts.yearGift(access.account).catch(() => 0) : 0;
    return json(res, 200, {
      siteName: SITE_NAME,
      market: { country: mk.country, label: mk.label, name: mk.name, currency: mk.currency, home: mk.home },
      payments: payments.enabled ? 'live' : payments.fake ? (env('DEV_FAKE_PAYMENTS') === '1' ? 'test' : 'free') : 'off',
      unlockPrice: UNLOCK_PENCE / 100, // older pages; the real price is per offer (unlockRule)
      unlockRule: unlockRule(process.env),
      contactEmail: env('CONTACT_EMAIL'),
      subscriptionPrice: CATALOGUE.plans[sale.plans[0]].pricePence / 100,
      freeMonth: sale.plans.some(startsFree) && await freeMonthFor(access) ? { until: nextMonth(Date.now(), sale.freeMonths), months: sale.freeMonths } : null,
      look: { owned: access.look, price: LOOK_PENCE / 100 },
      freePerWeek: FREE_PER_WEEK,
      freePerMonth: FREE_PER_WEEK, // older pages
      guestPerMonth: GUEST_PER_MONTH,
      memberPerMonth: MEMBER_PER_MONTH,
      levels: publicLevels(),
      defaultLevel: DEFAULT_LEVEL,
      visitorLevel: VISITOR_LEVEL,
      monthlyCredits: MONTHLY,
      ...upgradeOptions(),
      plan: access.planKind || (access.account ? 'free' : 'visitor'),
      subscriber: access.subscriber,
      owner: isOwner(access.cookie),
      canManage: Boolean(access.subscriber && access.cust),
      account: accountView(access.account),
      allowance: allowanceView(req, access),
      // Which sign-in buttons to show and whether emails are sent at all.
      signin: enabledProviders(process.env),
      email: mailer.enabled,
      watchLimit: access.account ? watchLimit(isOwner(access.cookie) ? 'pro' : access.planKind || 'free') : null,
      unlocks: (access.unlocks || []).map((d) => (d && d.url ? { ...d, url: affiliateUrl(d.url, process.env, { ref: 'unlocked', search: d.q || d.query || '' }) } : d)),
      affiliate: affiliateOn(),
      retailerCount: RETAILERS.length,
      verifiedSellers: ALLOW_VERIFIED_UK,
      // Pro, Gold (and the owner) never see adverts.
      adFree: noAds(access),
      gold: goldView(access),
      gift, // credits just given for a full year on Gold
      ads: {
        client: noAds(access) ? '' : (env('ADSENSE_CLIENT') || 'ca-pub-1756958548269558'),
        slots: { top: env('ADSENSE_SLOT_TOP'), results: env('ADSENSE_SLOT_RESULTS'), footer: env('ADSENSE_SLOT_FOOTER') },
      },
    });
  }

  // A vague search ("iphone") is answered with buttons to tap (which one, storage, colour)
  // before any credit is used. The plan made here is the one the search then uses, so a
  // search that needs no choices loses no time.
  if (route === 'GET /api/options') {
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
    const none = { ask: false };
    const market = marketOf(req, url);
    if (q.length < 2 || !market.home || !process.env.ANTHROPIC_API_KEY) return json(res, 200, none);
    const wear = wearKind(q) || (wornSize(q) ? 'clothes' : null);
    const view = (x) => {
      const broad = x && x.vague && (x.suggestions || []).length > 1;
      if (!wear) return broad ? { ask: true, options: x.suggestions.slice(0, 6), choices: x.choices || [] } : none;
      // Shoes and clothes: which one, who for, size and colour, all on one screen. A named
      // one with its size typed goes straight to prices.
      if (!broad && readSize(q)) return none;
      const colours = ((x && x.choices || []).find((c) => /colou?r/i.test(c.ask)) || {}).options || [];
      return { ask: true, together: true, options: broad ? x.suggestions.slice(0, 6) : [], choices: wearChoices(q, { kind: wear, colours }), said: saidAbout(q) };
    };
    const kept = await freshAtOrAbove(marketKey(q, market), 'quick');
    if (kept && !wear) return json(res, 200, view(kept.result));
    const access = await getAccess(req);
    if (!isOwner(access.cookie) && !canSearch(allowanceState(req, access))) return json(res, 200, none); // the search says why
    // "shoes", "any trainers size 9": the kinds are known here, so nothing is looked up.
    const kinds = wear ? kindsOf(q) : null;
    if (kinds) return json(res, 200, { ask: true, together: true, options: kinds, more: moreKinds(kinds), choices: wearChoices(q, { kind: wear }), said: saidAbout(q) });
    if (!allowOptions(clientIp(req))) return json(res, 200, none);
    const tracker = createTracker();
    const typedSize = wornSize(q);
    const job = planSearch(typedSize ? typedSize.rest : q, tracker); // the same plan for every size
    job.then(() => { const cost = tracker.totals(); if (cost.pence > 0) costLog.record({ level: 'plan', query: q, cost }); }).catch(() => {});
    // It plainly names one product: nothing to ask, so the search starts now and shares the
    // plan being made.
    if (!wear && clearSearch(q)) return json(res, 200, none);
    // Short answers, like the search itself: the page asks again while it is being worked out.
    const plan = await Promise.race([job.catch(() => null), new Promise((r) => setTimeout(() => r('wait'), 6000))]);
    return json(res, 200, plan === 'wait' ? { pending: true } : view(plan));
  }

  if (route === 'GET /api/search') {
    const q = String(url.searchParams.get('q') || '').trim();
    if (q.length < 2) return json(res, 400, { error: 'Type at least two characters.' });
    const access0 = await getAccess(req);
    const visitor = !access0.account && !access0.subscriber;
    const askedLevel = url.searchParams.get('level');
    // Visitors who name no level get Quick, the only one open to them.
    let level = levelByName(askedLevel) || levelByName(visitor ? VISITOR_LEVEL : DEFAULT_LEVEL);
    const market = marketOf(req, url);
    const picked = picksOn() && market.home && ['quick', 'standard'].includes(level.name) && picks.has(q);
    const baseKey = picked ? picks.keyOf(q) : marketKey(q, market);
    // One of Shrewd's own picks: free for everyone, from its saved search.
    let given = null;
    if (picked) {
      const job = pickResult(baseKey).catch(() => null);
      given = url.searchParams.get('quick') ? await Promise.race([job, new Promise((r) => setTimeout(() => r('wait'), Math.min(8, Math.max(1, Number(url.searchParams.get('wait')) || 8)) * 1000))]) : await job;
      if (given === 'wait') return json(res, 202, { pending: true, stage: 'checking', found: 0 });
    }
    // A visitor's very first search runs at FIRST_SEARCH_LEVEL (Standard), for their one credit.
    const firstFree = !given && visitor && !isOwner(access0.cookie) && level.name === VISITOR_LEVEL ? await firstSearchLevel(req, access0, baseKey) : null;
    if (firstFree) level = firstFree;
    const key = levelKey(baseKey, level.name);
    // A fresh result at this level or a higher one costs nothing to serve.
    const wasCached = Boolean(given || await freshAtOrAbove(baseKey, level.name));
    const failed = recentFail.get(key);
    if (!given && failed && Date.now() - failed < 60000 && url.searchParams.get('quick')) {
      recentFail.delete(key);
      await refundAllowance(chargeFor(req, access0, baseKey, level));
      return json(res, 502, { error: 'We could not reach our price source just now. Please try again shortly. Your credits have not been used.', refunded: true });
    }
    if (!wasCached && !inflight.has(key) && !allowLookup(clientIp(req))) {
      return json(res, 429, { error: 'Too many searches in a short time. Please try again in a few minutes.' });
    }
    const allowed = given ? { ok: true } : await useAllowance(req, access0, baseKey, level);
    if (!allowed.ok && allowed.why === 'store') {
      return json(res, 503, { error: 'We could not check your credits just now. Please try again shortly. Your credits have not been used.' });
    }
    if (!allowed.ok) {
      return json(res, 429, {
        limit: true,
        signup: Boolean(allowed.guest),
        ...(allowed.unverified ? { verify: true } : {}),
        level: level.name,
        need: allowed.need,
        have: allowed.have,
        plan: allowed.plan || (allowed.guest ? 'visitor' : null),
        error: limitMessage(allowed, level),
        ...upgradeOptions(),
      });
    }
    // A search answered from the cache costs nothing to run; it is logged as a cache hit.
    if (allowed.fresh && wasCached) costLog.record({ level: level.name, query: q, cached: true });
    try {
      // quick=1: answer within a few seconds either way. Slow networks (school and office
      // filters, weak phones) cut off long requests, so the page asks again until it's done.
      const job = given ? Promise.resolve(given) : getSearch(q, level.name, { market });
      // Keep this request's charge with the job, so a failure refunds it even if the
      // person's login or device cookie changes before the page asks again.
      if (allowed.charge) {
        if (!jobCharges.has(key)) jobCharges.set(key, new Set());
        jobCharges.get(key).add(allowed.charge);
      }
      job.then(() => jobCharges.delete(key), async () => {
        recentFail.set(key, Date.now());
        const list = jobCharges.get(key);
        jobCharges.delete(key);
        if (list) for (const c of list) await refundAllowance(c).catch(() => {});
      });
      const result = url.searchParams.get('quick')
        ? await Promise.race([job, new Promise((r) => setTimeout(() => r(null), Math.min(8, Math.max(1, Number(url.searchParams.get('wait')) || 8)) * 1000))])
        : await job;
      if (!result) return json(res, 202, { pending: true, stage: stages.get(levelKey(baseKey, level.name)) || 'finding', found: shopsSoFar.get(levelKey(baseKey, level.name)) || 0, early: earlyPrices.get(levelKey(baseKey, level.name)) || undefined });
      const access = await getAccess(req);
      // Popular searches are kept per country (baseKey ends in @XX abroad). Weekly deal pages
      // stay UK-only, as they are shared publicly in pounds.
      if (result.groups?.length) {
        popular.record(baseKey, q, clientIp(req)); // distinct connections, so one person clearing cookies cannot push a search into the public list
        if (market.home) approveDeal(baseKey);
      }
      const src = String(url.searchParams.get('src') || '').toLowerCase();
      const shown = present(result, access, { market, source: ['alert', 'deal', 'share'].includes(src) ? src : 'results' });
      shown.level = level.name;
      if (access.planKind === 'gold' && access.account && market.home) {
        const gap = beatBy(result);
        if (gap) accounts.addBeat(access.account, crypto.createHash('sha256').update(`${access.account.id}|${baseKey}`).digest('hex').slice(0, 12), gap).catch(() => {});
      }
      // No price to show: the credits go back (up to 3 times a day for each person, as a
      // search like this still costs money).
      if (!given && !hasPrice(result)) {
        const charge = allowed.charge || chargeFor(req, access0, baseKey, level);
        if (charge && !charge.refunded && mayRefund(charge.whos[0])) await refundAllowance(charge);
        if (charge && charge.refunded) shown.refunded = true;
      }
      if (level.firstFree) shown.firstFree = true;
      // Lowest price per product by day (dates and prices only, never the shop). Uses this
      // result only, fresh or cached, so it costs nothing extra; a slow store is skipped.
      // Price history abroad is kept apart from the UK's, so currencies never mix.
      const histGroups = market.home ? (result.groups || []) : (result.groups || []).map((g) => ({ ...g, label: `${g.label} @${market.country}` }));
      const hist = await Promise.race([priceHistory.record(histGroups), new Promise((r) => setTimeout(() => r([]), 1500))]).catch(() => []);
      shown.groups.forEach((g, i) => { if (hist[i]) g.history = hist[i]; });
      return json(res, 200, { ...shown, allowance: allowanceView(req, access) });
    } catch (err) {
      console.error('search failed:', q, err.message);
      await refundAllowance(allowed.charge || chargeFor(req, access0, baseKey, level));
      recentFail.delete(key);
      return json(res, 502, { error: 'We could not reach our price source just now. Please try again shortly. Your credits have not been used.', refunded: true, detail: String(err.message).slice(0, 300) });
    }
  }

  // ---------- owner: how many people came ----------
  if (route === 'GET /api/owner/visits') {
    const access = await getAccess(req);
    if (!isOwner(access.cookie)) return json(res, 403, { error: 'Owner only.' });
    return json(res, 200, await visitLog.summary());
  }

  // ---------- owner: what searches really cost ----------
  if (route === 'GET /api/owner/costs') {
    const access = await getAccess(req);
    if (!isOwner(access.cookie)) return json(res, 403, { error: 'Owner only.' });
    const catalogue = [
      ...PLAN_KINDS.map((k) => ({ ...CATALOGUE.plans[k], credits: creditsFor(CATALOGUE.plans[k], sale.unlimited), name: `${CATALOGUE.plans[k].name} (a month${sale.unlimited && CATALOGUE.plans[k].unlimited ? `, if ${CATALOGUE.plans[k].credits} credits are used` : openNow(k) ? ', deeper searches only' : ''})` })),
      ...PACK_KINDS.map((k) => CATALOGUE.packs[k]),
    ];
    const summary = await costLog.summary({ levels: LEVELS, catalogue, estimatePencePerCredit: Number(env('COST_ESTIMATE_PENCE_PER_CREDIT', '2')), categorise });
    return json(res, 200, { ...summary, monthlyCredits: MONTHLY, unlockPence: UNLOCK_PENCE, catalogue, storePersistent: Boolean(store.persistent) });
  }

  // Photo for a locked offer, served from here so its address gives nothing away.
  if (req.method === 'GET' && url.pathname.startsWith('/api/img/')) {
    let imgId = '';
    try { imgId = decodeURIComponent(url.pathname.slice('/api/img/'.length)); } catch { return send(res, 404, 'not found'); }
    const offer = offerIndex.get(imgId);
    let imgUrl;
    try { imgUrl = new URL(offer?.image || ''); } catch { return send(res, 404, 'not found'); }
    if (!publicHttps(imgUrl)) return send(res, 404, 'not found');
    try {
      const r = await fetch(imgUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return send(res, 404, 'not found');
      return send(res, 200, Buffer.from(await r.arrayBuffer()), {
        'Content-Type': r.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
      });
    } catch {
      return send(res, 404, 'not found');
    }
  }

  if (route === 'POST /api/checkout') {
    const body = await readBody(req).catch(() => null);
    if (!body) return json(res, 400, { error: 'Bad request.' });
    const k0 = String(body.kind || 'unlock');
    const kind = k0 === 'subscription' ? sale.plans[0] : PLAN_KINDS.includes(k0) || PACK_KINDS.includes(k0) || k0 === 'look' ? k0 : 'unlock';
    const q = String(body.q || '').slice(0, 120);
    const buyer = kind === 'unlock' ? null : await getAccess(req);
    // Packs are kept on an account, so they need one.
    if (PACK_KINDS.includes(kind) && !buyer.account) return json(res, 401, { error: 'Please log in or create a free account to buy credits. They are kept on your account.', login: true });
    if (PACK_KINDS.includes(kind) && needsVerify(buyer.account)) return json(res, 403, { error: 'Please confirm your email address first. Check your email for a 6-digit code, or ask for a new one on your account page.', verify: true });
    if (PLAN_KINDS.includes(kind) && buyer.sub) {
      // Two subscriptions at once would charge twice, so a change of plan goes through cancelling first.
      return json(res, 409, { error: buyer.planKind === kind ? `You are already on ${CATALOGUE.plans[kind].name}.` : `You already have ${CATALOGUE.plans[buyer.planKind || 'plus'].name}. To change plan, cancel it under Manage membership first, then join ${CATALOGUE.plans[kind].name}.` });
    }
    if (PLAN_KINDS.includes(kind) && !sale.plans.includes(kind)) return json(res, 409, { error: `${CATALOGUE.plans[kind].name} is not on sale at the moment.` });
    // Gold's extras (the daily coin, credits for staying) are kept on an account.
    if (kind === 'gold') {
      if (!buyer.account) return json(res, 401, { error: 'Please log in or create a free account first. Your Gold membership is kept on it.', login: true });
      if (needsVerify(buyer.account)) return json(res, 403, { error: 'Please confirm your email address first. Check your email for a 6-digit code.', verify: true });
    }
    // The free month is kept on an account, so each person gets one and we can email a reminder.
    let freeUntil = null;
    if (PLAN_KINDS.includes(kind) && startsFree(kind) && await freeMonthFor(buyer)) {
      if (!buyer.account) return json(res, 401, { error: 'Please log in or create a free account to start your free membership.', login: true });
      if (needsVerify(buyer.account)) return json(res, 403, { error: 'Please confirm your email address first. Check your email for a 6-digit code.', verify: true });
      freeUntil = nextMonth(Date.now(), sale.freeMonths);
    }
    if (kind === 'look' && buyer.look) return json(res, 409, { error: 'You already have the Gold look. Pick it under Customise.' });
    let offer = null;
    if (kind === 'unlock') {
      const id = String(body.offerId || '');
      // A price no longer in memory (for example after a restart): look it up again, but
      // only within the same per-visitor limit as searching, so this cannot be used to
      // hammer the price source.
      if (!offerIndex.has(id) && q.trim().length >= 2) {
        const uMarket = marketOf(req, url);
        const cached = await readCache(marketKey(q, uMarket));
        if (fresh(cached) || allowLookup(clientIp(req))) await getSearch(q, undefined, { market: uMarket }).catch(() => {});
      }
      offer = offerIndex.get(id);
      if (!offer) return json(res, 404, { error: 'That price has expired. Please search again.' });
      // The same price the page showed, never one from the browser.
      var unlockAmount = offer.unlockPence;
      if (!unlockAmount) return json(res, 409, { error: 'This shop is free to see now. Please search again.' });
      // Check the price on the shop's own page once more before taking any money. If the
      // shop now charges more than we showed, or has sold out, no payment is taken.
      try {
        const html = await Promise.race([fetchPage(offer.url), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 6000))]);
        const live = chooseLivePrice(readShopPrice(html, offer.url), offer.price, offer.url);
        if (live && live.inStock === false) {
          return json(res, 409, { error: 'That shop has just sold out, so we have not taken a payment. Please search again for the latest prices.' });
        }
        if (live && live.price > offer.price + 0.009) {
          return json(res, 409, { error: `That shop has just put its price up from £${offer.price.toFixed(2)} to £${live.price.toFixed(2)}, so we have not taken a payment. Please search again for the latest prices.` });
        }
        if (live) { offer.price = live.price; offer.check = 'confirmed'; offer.shownAt = Date.now(); }
      } catch { /* the shop's page could not be read: the price promise covers this */ }
    }
    try {
      const session = await payments.createCheckout({
        kind,
        offer,
        query: q,
        accountId: buyer && buyer.account ? buyer.account.id : null,
        amountPence: kind === 'unlock' ? unlockAmount : kind === 'look' ? LOOK_PENCE : null,
        freeUntil,
        freeMonths: sale.freeMonths,
        capped: Boolean(CATALOGUE.plans[kind] && CATALOGUE.plans[kind].cappedCredits) && !sale.unlimited,
        successUrl: `${PUBLIC_URL}/api/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${PUBLIC_URL}/${q ? '?q=' + encodeURIComponent(q) : ''}`,
      });
      return json(res, 200, { url: session.url });
    } catch (err) {
      if (err.message === 'PAYMENTS_NOT_CONFIGURED') return json(res, 503, { error: 'Payments are not connected yet.' });
      console.error('checkout failed:', err.message);
      return json(res, 502, { error: 'We could not start the payment. Please try again.' });
    }
  }

  if (route === 'GET /api/checkout/return') {
    const id = String(url.searchParams.get('session_id') || '');
    let session = null;
    try { session = await payments.getSession(id); } catch (err) { console.error('session lookup failed:', err.message); }
    if (!session?.paid) return redirect(res, '/?paid=failed');
    const cookie = readAccessCookie(req);
    if (session.kind === 'subscription' || PLAN_KINDS.includes(session.kind)) {
      const planKind = planOf(session.kind);
      cookie.sub = session.subscription;
      cookie.cust = session.customer;
      cookie.pk = planKind;
      const capped = session.metadata?.capped === '1';
      if (capped) cookie.cap = 1; else delete cookie.cap;
      // Keep the membership on the account too, so it works on any device: the account
      // that started the payment, or else the one logged in here.
      const uid = session.metadata?.uid || (liveUid(cookie) ? cookie.uid : null);
      const acct = uid ? await accounts.get(uid).catch(() => null) : null;
      if (acct) acct.capped = capped;
      if (acct) await accounts.linkSubscription(acct, session.subscription, session.customer, planKind).catch((err) => console.error('link membership failed:', err.message));
      if (acct && session.metadata?.free_until) await noteFreeMonth(acct, session.subscription, Number(session.metadata.free_until), planKind, Number(session.metadata.free_months) === 3 ? 3 : 1).catch((err) => console.error('free month note failed:', err.message));
      const q = session.metadata?.q ? `&q=${encodeURIComponent(session.metadata.q)}` : '';
      return redirect(res, `/?paid=${planKind}${session.metadata?.free_until ? '&free=1' : ''}${q}`, { 'Set-Cookie': accessCookieHeader(cookie) });
    } else if (PACK_KINDS.includes(session.kind)) {
      // Credited once per payment, to the account that bought it (refreshing is safe).
      const acct = session.metadata?.uid ? await accounts.get(session.metadata.uid).catch(() => null) : null;
      const credits = Number(session.metadata?.credits) || (CATALOGUE.packs[session.kind] || {}).credits || 0;
      if (!acct) { console.error('pack paid but account missing:', id); return redirect(res, '/account.html?paid=pack-missing'); }
      const added = await accounts.addPack(acct, credits, session.id).then(() => true, (err) => { console.error('pack credit failed:', id, err.message); return false; });
      if (!added) return redirect(res, '/account.html?paid=pack-missing');
      return redirect(res, `/account.html?paid=pack&credits=${credits}`);
    } else if (session.kind === 'look') {
      // Kept in this browser, and on the account (if they were logged in) for any device.
      cookie.lk = 1;
      const uid = session.metadata?.uid || (liveUid(cookie) ? cookie.uid : null);
      const acct = uid ? await accounts.get(uid).catch(() => null) : null;
      if (acct && !acct.look) { acct.look = session.id; await accounts.save(acct).catch((err) => console.error('keep look failed:', id, err.message)); }
    } else if (!cookie.s.includes(id)) {
      cookie.s.push(id);
    }
    const q = session.metadata?.q ? `&q=${encodeURIComponent(session.metadata.q)}` : '';
    return redirect(res, `/?paid=${session.kind}${q}`, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  if (route === 'POST /api/owner-login') {
    if (!loginAllowed(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Please wait 15 minutes.' });
    const body = await readBody(req).catch(() => null);
    const user = env('OWNER_LOGIN_USER'), pass = env('OWNER_LOGIN_PASSWORD');
    if (!user || !pass) return json(res, 503, { error: 'Owner login is not set up yet.' });
    const ok = sameText(String(body?.username || ''), user) & sameText(String(body?.password || ''), pass);
    if (!ok) return json(res, 401, { error: 'That username or password is not right.' });
    const cookie = readAccessCookie(req);
    cookie.own = ownerToken();
    return json(res, 200, { ok: true }, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  if (route === 'POST /api/owner-logout') {
    const cookie = readAccessCookie(req);
    delete cookie.own;
    return json(res, 200, { ok: true }, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  if (route === 'POST /api/portal') {
    const access = await getAccess(req);
    try {
      const to = await payments.portalUrl(access.cust, PUBLIC_URL + '/');
      return to ? json(res, 200, { url: to }) : json(res, 404, { error: 'No membership found on this device.' });
    } catch (err) {
      console.error('portal failed:', err.message);
      return json(res, 502, { error: 'We could not open membership settings. Please try again.' });
    }
  }

  // ---------- user accounts ----------
  if (route === 'POST /api/account/signup' || route === 'POST /api/account/login') {
    if (!accountAttemptAllowed(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
    const body = await readBody(req).catch(() => null);
    if (!body) return json(res, 400, { error: 'Bad request.' });
    const isLogin = route.endsWith('login');
    if (isLogin && emailLocked(body.email)) return json(res, 429, { error: 'Too many wrong passwords for this email. Please wait 15 minutes and try again.' });
    let r;
    try {
      // One account per device: a new account cannot be made on a device already linked to one.
      if (!isLogin) {
        const refusal = await deviceRefusal(req, null);
        if (refusal) return json(res, 409, { error: refusal, device: true });
      }
      r = !isLogin ? await accounts.signup(body.email, body.password, { verified: !mailer.enabled }) : await accounts.login(body.email, body.password);
    } catch (err) {
      console.error('account store failed:', err.message);
      return json(res, 503, { error: 'Accounts are not available just now. Please try again shortly.' });
    }
    if (r.error && isLogin) accountAttemptAllowed(emailTriesKey(body.email), 8);
    if (r.error) return json(res, route.endsWith('signup') ? (r.exists ? 409 : 400) : 401, { error: r.error, ...(r.exists ? { exists: true } : {}), ...(r.oauth ? { oauth: r.oauth } : {}) });
    if (isLogin) {
      const refusal = await deviceRefusal(req, r.account.id);
      if (refusal) return json(res, 409, { error: refusal, device: true });
    }
    await bindDevice(req, r.account.id);
    // New accounts get a 6-digit code by email (only when email is switched on).
    let emailSent = false;
    if (!isLogin && needsVerify(r.account)) emailSent = await sendCode(r.account).then((x) => Boolean(x.ok), () => false);
    const cookie = readAccessCookie(req);
    // Membership bought on this device before logging in moves onto the account.
    if (cookie.sub && !(r.account.sub && await payments.subscriptionActive(r.account.sub)) && await payments.subscriptionActive(cookie.sub)) {
      await accounts.linkSubscription(r.account, cookie.sub, cookie.cust, planOf(cookie.pk)).catch(() => {});
    }
    cookie.uid = r.account.id;
    // "Stay logged in" (the default) keeps the login for as long as the cookie lasts (400 days).
    if (body.remember === false) cookie.ux = Date.now() + SHORT_LOGIN_MS; else delete cookie.ux;
    let invite = null;
    if (!isLogin && body.ref) invite = await applyInvite(req, r.account, body.ref).catch((err) => { console.error('invite failed:', err.message); return null; });
    await accounts.noteSeen(r.account, seenHashes(req)).catch(() => {});
    return json(res, 200, { ok: true, account: accountView(r.account), ...(invite ? { invite } : {}), ...(needsVerify(r.account) ? { verify: true, emailSent } : {}) }, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  // ---------- email verification ----------
  if (route === 'POST /api/account/verify' || route === 'POST /api/account/verify/resend') {
    if (!accountAttemptAllowed(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
    const acct = (await getAccess(req)).account;
    if (!acct) return json(res, 401, { error: 'Please log in first.' });
    if (!needsVerify(acct)) return json(res, 200, { ok: true, verified: true, account: accountView(acct) });
    if (route.endsWith('resend')) {
      const x = await sendCode(acct).catch((err) => { console.error('code email failed:', err.message); return { error: 'We could not send the email just now. Please try again in a few minutes.' }; });
      return x.ok ? json(res, 200, { ok: true, sent: true }) : json(res, 429, { error: x.error });
    }
    const body = await readBody(req).catch(() => null);
    const r = await accounts.checkCode(acct, body ? body.code : '');
    if (r.error) return json(res, 400, { error: r.error });
    return json(res, 200, { ok: true, verified: true, account: accountView(acct) });
  }

  // Today's gold coin, found: one credit for a Gold member, once a day.
  if (route === 'POST /api/gold/coin') {
    const access = await getAccess(req), acct = access.account;
    if (isOwner(access.cookie) && access.planKind !== 'gold') return json(res, 200, { ok: true, test: true });
    if (!acct || access.planKind !== 'gold') return json(res, 403, { error: 'The gold coin is for Gold members.' });
    const got = await accounts.claimCoin(acct, huntDay()).catch(() => null);
    if (got === null) return json(res, 503, { error: 'That could not be saved. Please try again.' });
    return json(res, 200, { ok: got > 0, added: got, coins: acct.coins || 0, card: COIN_CARD, allowance: allowanceView(req, access), ...(got ? {} : { error: 'You have already found today\'s coin. There is a new one tomorrow.' }) });
  }

  // "Email me when a watched price drops", on or off.
  if (route === 'POST /api/account/price-emails') {
    const acct = (await getAccess(req)).account;
    if (!acct) return json(res, 401, { error: 'Please log in first.' });
    const body = await readBody(req).catch(() => null);
    await accounts.setPriceEmails(acct, Boolean(body && body.on));
    return json(res, 200, { ok: true, priceEmails: accounts.priceEmailsOn(acct) });
  }

  // The link at the foot of every price email: turns price emails off, no login needed.
  if (route === 'GET /api/account/unsubscribe') {
    const id = String(url.searchParams.get('u') || ''), t = String(url.searchParams.get('t') || '');
    const ok = /^[a-f0-9]{24}$/.test(id) && t.length === unsubToken(id).length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(unsubToken(id)));
    const acct = ok ? await accounts.get(id).catch(() => null) : null;
    if (acct) await accounts.setPriceEmails(acct, false).catch(() => {});
    const msg = acct ? 'You will not get any more price-drop emails from us. You can turn them back on from your account page.' : 'That link has not worked. You can turn price emails off from your account page.';
    return send(res, acct ? 200 : 400, withAdsenseMeta(`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Price emails | ${SITE_NAME}</title><link rel="stylesheet" href="/styles.css"></head><body><main class="wrap"><div class="problem"><h2>${acct ? 'Price emails turned off' : 'Link not recognised'}</h2><p>${msg}</p><div class="problem-actions"><a class="btn" href="/account.html">Your account</a></div></div></main></body></html>`), { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
  }

  if (route === 'GET /api/account/invite') {
    const access = await getAccess(req);
    const acct = access.account;
    if (!acct) return json(res, 401, { error: 'Please log in first.' });
    const code = await accounts.inviteCode(acct).catch(() => null);
    if (!code) return json(res, 503, { error: 'Invites are not available just now.' });
    await accounts.noteSeen(acct, seenHashes(req)).catch(() => {});
    return json(res, 200, { code, link: `${PUBLIC_URL}/?ref=${code}`, bonus: accounts.bonusFor(acct), cap: accounts.BONUS_CAP, perInvite: INVITE_BONUS, invited: acct.invited || 0 });
  }

  // The owner's switches: which plans are on sale, unlimited searches, and the
  // free start (one month or three).
  if (route === 'GET /api/owner/sale' || route === 'POST /api/owner/sale') {
    const access = await getAccess(req);
    if (!isOwner(access.cookie)) return json(res, 403, { error: 'Owner only.' });
    if (req.method === 'POST') {
      const body = await readBody(req).catch(() => null);
      const next = cleanSale({ plans: Array.isArray(body?.plans) ? body.plans.map(String) : sale.plans, freeMonth: body && 'freeMonth' in body ? body.freeMonth : sale.freeMonth, freeMonths: body && 'freeMonths' in body ? body.freeMonths : sale.freeMonths, gold: body && 'gold' in body ? body.gold : sale.gold, unlimited: body && 'unlimited' in body ? body.unlimited : sale.unlimited });
      if (next.freeMonth && !mailer.enabled) return json(res, 409, { error: 'Emails are off, and a free start needs them for its reminder.' });
      try { await store.set('sale', next); } catch { return json(res, 503, { error: 'That could not be saved. Please try again.' }); }
      sale = next;
    }
    return json(res, 200, { ...sale, all: PLAN_KINDS.map((k) => ({ id: k, name: CATALOGUE.plans[k].name, price: CATALOGUE.plans[k].pricePence / 100, credits: creditsFor(CATALOGUE.plans[k], sale.unlimited) })) });
  }

  // The owner can give any search a deal page (it still only shows cached prices).
  if (route === 'POST /api/owner/deal') {
    const access = await getAccess(req);
    if (!isOwner(access.cookie)) return json(res, 403, { error: 'Owner only.' });
    const body = await readBody(req).catch(() => null);
    const q = String(body?.q || '').trim();
    if (body?.remove) { await deals.remove(slugify(q)); weekCache = null; return json(res, 200, { ok: true }); }
    const e = await deals.approve(normalise(q), q, 'owner');
    weekCache = null;
    return e ? json(res, 200, { ok: true, url: `${PUBLIC_URL}/deals/${e.slug}` }) : json(res, 400, { error: 'That search cannot have a page (too short, or looks personal).' });
  }

  if (route === 'POST /api/account/logout') {
    const cookie = readAccessCookie(req);
    delete cookie.uid;
    delete cookie.ux;
    // Membership that came from the account stays with the account, not this browser.
    const acct = (await getAccess(req)).account;
    if (acct && acct.sub && cookie.sub === acct.sub) { delete cookie.sub; delete cookie.cust; delete cookie.pk; }
    return json(res, 200, { ok: true }, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  if (route === 'POST /api/account/password') {
    if (!accountAttemptAllowed(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
    const body = await readBody(req).catch(() => null);
    const acct = (await getAccess(req)).account;
    if (!acct) return json(res, 401, { error: 'Please log in first.' });
    if (emailLocked(acct.email)) return json(res, 429, { error: 'Too many wrong passwords. Please wait 15 minutes and try again.' });
    let r;
    try {
      r = await accounts.changePassword(acct, String(body?.current || ''), String(body?.password || ''));
    } catch (err) {
      console.error('password change failed:', err.message);
      return json(res, 503, { error: 'Accounts are not available just now. Please try again shortly.' });
    }
    if (r.wrong) { accountAttemptAllowed(emailTriesKey(acct.email), 8); return json(res, 401, { error: r.error }); }
    if (r.error) return json(res, 400, { error: r.error });
    return json(res, 200, { ok: true });
  }

  if (route === 'POST /api/account/delete') {
    if (!accountAttemptAllowed(clientIp(req))) return json(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
    const body = await readBody(req).catch(() => null);
    const cookie = readAccessCookie(req);
    const acct = liveUid(cookie) ? await accounts.get(cookie.uid).catch(() => null) : null;
    if (!acct) return json(res, 401, { error: 'Please log in first.' });
    if (emailLocked(acct.email)) return json(res, 429, { error: 'Too many wrong passwords. Please wait 15 minutes and try again.' });
    // Accounts made with Google or Microsoft have no password: typing DELETE confirms instead.
    const { account } = accounts.hasPassword(acct)
      ? await accounts.login(acct.email, String(body?.password || ''))
      : { account: String(body?.password || '').trim().toUpperCase() === 'DELETE' ? acct : null };
    if (!account) { accountAttemptAllowed(emailTriesKey(acct.email), 8); return json(res, 401, { error: accounts.hasPassword(acct) ? 'That password is not right.' : 'Please type DELETE to confirm.' }); }
    await accounts.remove(acct);
    delete cookie.uid;
    if (acct.sub && cookie.sub === acct.sub) { delete cookie.sub; delete cookie.cust; }
    return json(res, 200, { ok: true, hadMembership: Boolean(acct.sub) }, { 'Set-Cookie': accessCookieHeader(cookie) });
  }

  return json(res, 404, { error: 'Not found.' });
}

// ---------- Google and Microsoft sign-in ----------
// /auth/google and /auth/microsoft send the person to the provider with a random state,
// a nonce and a PKCE challenge, kept in a short-lived signed cookie. The callback checks
// them, swaps the code for an id_token, reads the email and logs in (or makes an account).
const OAUTH_COOKIE = 'shrewd_oauth';
function readOAuthCookie(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(OAUTH_COOKIE + '='));
  if (!raw) return null;
  const [body, sig] = raw.slice(OAUTH_COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  const got = Buffer.from(sig), want = Buffer.from(sign('oauth:' + body));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
}
function oauthCookieHeader(value) {
  if (!value) return `${OAUTH_COOKIE}=; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=0${SECURE ? '; Secure' : ''}`;
  const body = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${OAUTH_COOKIE}=${body}.${sign('oauth:' + body)}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=600${SECURE ? '; Secure' : ''}`;
}
const safeReturn = (r) => (typeof r === 'string' && /^\/(?![\/\\])[^\s]*$/.test(r) && r.length < 300 ? r : null);

async function handleOAuth(req, res, url) {
  const m = /^\/auth\/(google|microsoft)(\/callback)?\/?$/.exec(url.pathname);
  const cfg = m ? providerConfig(m[1], process.env) : null;
  if (!cfg) return redirect(res, '/account.html');
  const redirectUri = `${PUBLIC_URL}/auth/${cfg.name}/callback`;
  const back = (why, extra = '') => redirect(res, `/account.html?signin=${why}${extra}`, { 'Set-Cookie': oauthCookieHeader(null) });
  if (!m[2]) {
    if (!accountAttemptAllowed(clientIp(req))) return redirect(res, '/account.html?signin=busy');
    const st = crypto.randomBytes(16).toString('base64url'), nonce = crypto.randomBytes(16).toString('base64url');
    const { verifier, challenge } = pkcePair();
    const value = { p: cfg.name, st, v: verifier, n: nonce, ret: safeReturn(url.searchParams.get('return')), exp: Date.now() + 10 * 60 * 1000 };
    return redirect(res, authorizeUrl(cfg, { redirectUri, state: st, challenge, nonce }), { 'Set-Cookie': oauthCookieHeader(value) });
  }
  const saved = readOAuthCookie(req);
  const st = String(url.searchParams.get('state') || '');
  if (url.searchParams.get('error')) return back('cancelled');
  if (!saved || saved.p !== cfg.name || saved.exp < Date.now() || !st || !sameText(st, saved.st)) return back('expired');
  let claims;
  try {
    const tokens = await exchangeCode(cfg, { code: String(url.searchParams.get('code') || ''), redirectUri, verifier: saved.v });
    claims = decodeJwt(tokens.id_token);
  } catch (err) {
    console.error(`${cfg.name} sign-in failed:`, err.message);
    return back('failed');
  }
  const who = emailFromClaims(cfg.name, claims, { clientId: cfg.clientId, nonce: saved.n });
  if (who.error) { console.error(`${cfg.name} sign-in refused:`, who.error); return back(who.error === 'unverified' ? 'unverified' : 'failed'); }
  // Make sure a new account would not break the one-account-per-device rule first.
  let r;
  try {
    const existingId = await store.get(`acct-email:${who.email}`);
    const refusal = await deviceRefusal(req, existingId || null);
    if (refusal) return back('device', `&m=${encodeURIComponent(refusal.match(/\(([^)]+)\)/)[1])}`);
    r = await accounts.oauthLogin(who.email, cfg.name, { trusted: who.trusted });
  } catch (err) {
    console.error('account store failed:', err.message);
    return back('failed');
  }
  if (r.error === 'link') return back('link');
  if (r.error) return back('failed');
  await bindDevice(req, r.account.id);
  const cookie = readAccessCookie(req);
  if (cookie.sub && !(r.account.sub && await payments.subscriptionActive(r.account.sub)) && await payments.subscriptionActive(cookie.sub)) {
    await accounts.linkSubscription(r.account, cookie.sub, cookie.cust, planOf(cookie.pk)).catch(() => {});
  }
  cookie.uid = r.account.id;
  delete cookie.ux;
  await accounts.noteSeen(r.account, seenHashes(req)).catch(() => {});
  const to = saved.ret || `/account.html?signin=${r.created ? 'new' : 'ok'}`;
  res.setHeader('Set-Cookie', [accessCookieHeader(cookie), oauthCookieHeader(null)]);
  return redirect(res, to);
}

async function handleStatic(req, res, url) {
  if (url.pathname === '/robots.txt') {
    return send(res, 200, `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /owner.html\nDisallow: /check.html\nDisallow: /account.html\n\nSitemap: ${PUBLIC_URL}/sitemap.xml\n`, { 'Content-Type': TYPES['.txt'], 'Cache-Control': 'public, max-age=3600' });
  }
  if (url.pathname === '/sitemap.xml') {
    const xmlEsc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    await weekDeals().catch(() => null);
    const dealUrls = weekCache ? weekCache.live.map((s) => `${PUBLIC_URL}/deals/${s}`) : [];
    const urls = [`${PUBLIC_URL}/`, `${PUBLIC_URL}/deals`, ...dealUrls, ...popularSearches(30).map((q) => `${PUBLIC_URL}/?q=${encodeURIComponent(q)}`), `${PUBLIC_URL}/terms.html`, `${PUBLIC_URL}/privacy.html`];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${xmlEsc(u)}</loc></url>`).join('\n')}\n</urlset>\n`;
    return send(res, 200, xml, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
  }
  if (url.pathname === '/deals' || url.pathname === '/deals/') {
    const week = await weekDeals();
    return send(res, 200, withAdsenseMeta(dealsIndexHtml({ week, site: PUBLIC_URL, siteName: SITE_NAME })), { 'Content-Type': TYPES['.html'], 'Cache-Control': 'public, max-age=600' });
  }
  const dm = /^\/deals\/([a-z0-9-]{1,80})\/?$/.exec(url.pathname);
  if (dm) {
    const entry = (await deals.get(dm[1]).catch(() => null)) || { slug: dm[1], q: dm[1].replace(/-/g, ' ') };
    const deal = entry.key ? await dealFor(entry).catch(() => null) : null;
    const history = deal ? await priceHistory.get(deal.rawLabel).catch(() => null) : null;
    return send(res, deal ? 200 : 404, withAdsenseMeta(dealPageHtml({ entry, deal, history, site: PUBLIC_URL, siteName: SITE_NAME })), { 'Content-Type': TYPES['.html'], 'Cache-Control': deal ? 'public, max-age=600' : 'no-cache' });
  }
  if (url.pathname === '/ads.txt') {
    const adsTxt = env('ADS_TXT') || 'google.com, pub-1756958548269558, DIRECT, f08c47fec0942fa0';
    return adsTxt ? send(res, 200, adsTxt + '\n', { 'Content-Type': TYPES['.txt'] }) : send(res, 404, 'not found');
  }
  let rel;
  try { rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
  catch { return send(res, 404, 'not found'); }
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'not found');
  try {
    // Images can also be stored as text (base64) in a ".b64" file next to where they belong.
    let body = await readFile(file).catch(async (err) => {
      try { return Buffer.from((await readFile(file + '.b64', 'utf8')).replace(/\s+/g, ''), 'base64'); } catch { throw err; }
    });
    // The legal pages carry the owner's details from the settings in Render, so they can be
    // changed without editing code. Anything not set stays as a visible [placeholder].
    if (rel === 'terms.html' || rel === 'privacy.html') {
      const fill = { '[YOUR NAME OR BUSINESS NAME]': env('OWNER_NAME'), '[YOUR POSTAL ADDRESS]': env('OWNER_ADDRESS'), '[YOUR CONTACT EMAIL]': env('CONTACT_EMAIL'), '[DATE YOU PUBLISH]': env('LEGAL_UPDATED') };
      let text = body.toString('utf8');
      for (const [k, v] of Object.entries(fill)) if (v) text = text.split(k).join(v.replace(/[<>&"]/g, ''));
      body = Buffer.from(text);
    }
    // Link previews (TikTok, Instagram, WhatsApp) need full addresses, not "/og-image.png".
    if (rel === 'index.html') {
      body = Buffer.from(indexHtml(body.toString('utf8'), url));
    }
    if (rel.endsWith('.html')) body = Buffer.from(withAdsenseMeta(body.toString('utf8')));
    return send(res, 200, body, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      // The service worker and the app's own code must always be fresh, so an update
      // shows straight away instead of an old copy hanging about.
      'Cache-Control': /^([\w-]+\.js|styles\.css|.*\.html|manifest\.webmanifest)$/.test(rel) ? 'no-cache' : rel.startsWith('fonts/') ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      ...(rel === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
    });
  } catch {
    // A page people can use: search box and a way home, rather than bare text.
    if (!/\.[a-z0-9]{2,5}$/i.test(url.pathname)) {
      try { return send(res, 404, withAdsenseMeta(readFileSync(path.join(PUBLIC, '404.html'), 'utf8')), { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }); } catch { /* fall through */ }
    }
    return send(res, 404, 'not found');
  }
}

// Lets Google AdSense confirm this site belongs to the account (their meta-tag check).
// Only a label on the page: it loads nothing and sets no cookies.
function withAdsenseMeta(html) {
  const adClient = env('ADSENSE_CLIENT') || 'ca-pub-1756958548269558';
  if (!/^ca-pub-\d+$/.test(adClient)) return html;
  return html.replace(/<meta charset="utf-8"\s*\/?>/i, (m) => `${m}\n  <meta name="google-adsense-account" content="${adClient}">`);
}

// The home page, with full addresses for link previews, and for a shared search link
// (/?q=...) a title and description naming that search, so it looks right when pasted.
function indexHtml(html, url) {
  const attr = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const q = cleanQuery(url.searchParams.get('q'));
  const page = q ? `${PUBLIC_URL}/?q=${encodeURIComponent(q)}` : `${PUBLIC_URL}/`;
  html = html.split('__ORIGIN__').join(PUBLIC_URL)
    .split('content="/og-image.png"').join(`content="${PUBLIC_URL}/og-image.png"`)
    .replace('<meta property="og:type"', `<meta property="og:url" content="${attr(page)}">\n  <link rel="canonical" href="${attr(page)}">\n  <meta property="og:type"`);
  if (q) {
    const title = `${q}: lowest UK prices compared | ${SITE_NAME}`;
    const desc = `See which trusted UK shop sells ${q} for the least, with prices checked on the shop's own website. Free to search on ${SITE_NAME}.`;
    html = html
      .replace(/<title>[^<]*<\/title>/, `<title>${attr(title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*/, `$1${attr(desc)}`)
      .replace(/(<meta property="og:title" content=")[^"]*/, `$1${attr(title)}`)
      .replace(/(<meta property="og:description" content=")[^"]*/, `$1${attr(desc)}`)
      .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${attr(title)}`)
      .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${attr(desc)}`);
  }
  return html;
}

// The site's old addresses send visitors to the current one (PUBLIC_URL), keeping the page
// they asked for. OLD_HOSTS lists them (comma separated). The health check, ads.txt and
// anything other than a plain page visit (sign-ins, payments, searches) still answer on
// the old address, so nothing in progress breaks.
const OLD_HOSTS = env('OLD_HOSTS', 'shrewd.sparkwash.co.uk').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const PUBLIC_HOST = (() => { try { return new URL(PUBLIC_URL).host.toLowerCase(); } catch { return ''; } })();
// Only send visitors on once the new address is confirmed to answer (checked at start
// and every 10 minutes), so a half-finished domain move never sends anyone to a dead site.
let newHostLive = false;
async function checkNewHost() {
  if (!OLD_HOSTS.length || OLD_HOSTS.includes(PUBLIC_HOST)) return;
  try {
    const r = await fetch(`${PUBLIC_URL}/api/health`, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
    newHostLive = r.ok;
  } catch { newHostLive = false; }
}
setTimeout(() => checkNewHost().catch(() => {}), 3000).unref();
setInterval(() => checkNewHost().catch(() => {}), 10 * 60 * 1000).unref();
function oldHostRedirect(req, res) {
  if (!newHostLive) return false;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (!host || host === PUBLIC_HOST || !OLD_HOSTS.includes(host)) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const path = String(req.url || '/');
  if (/^\/(api|auth)\//.test(path) || path === '/ads.txt') return false;
  res.writeHead(301, { Location: PUBLIC_URL + path, 'Cache-Control': 'public, max-age=3600' });
  res.end();
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    if (oldHostRedirect(req, res)) return;
    const url = new URL(req.url, PUBLIC_URL);
    maybeCheckWatches(); maybeFreeEmails(); if (url.pathname !== '/api/health') noteVisit();
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname.startsWith('/auth/') && req.method === 'GET') return await handleOAuth(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    return await handleStatic(req, res, url);
  } catch (err) {
    console.error('request failed:', err);
    if (!res.headersSent) send(res, 500, 'Something went wrong.');
  }
});

// Exchange rates for pricing unlocks abroad: fetched now, then refreshed twice a day.
refreshRates().catch(() => {});
startAwin({ store });
setInterval(() => refreshRates().catch(() => {}), 6 * 3600 * 1000).unref();
server.listen(PORT, () => {
  console.log(`${SITE_NAME} is running at ${PUBLIC_URL}`);
  console.log(`Payments: ${payments.enabled ? 'Stripe connected' : payments.fake ? 'TEST MODE (no money taken)' : 'not connected'}`);
});
