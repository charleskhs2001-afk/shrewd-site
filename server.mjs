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
import { aiSearch } from './lib/ai-search.mjs';
import { queryKey, closestKey } from './lib/query-key.mjs';
import { verifyPrices, readShopPrice, chooseLivePrice } from './lib/verify.mjs';
import { parseSearch, looksBlocked } from './lib/parse.mjs';
import { present } from './lib/paywall.mjs';
import { createPayments } from './lib/payments.mjs';
import { RETAILERS } from './lib/retailers.mjs';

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
const SUBSCRIPTION_PENCE = Number(env('SUBSCRIPTION_PENCE', '599'));
// Each fresh search costs money, so a result is reused for a day; the price check on
// the shops' own pages still runs when it is first found.
const CACHE_MS = Number(env('SEARCH_CACHE_HOURS', '24')) * 3600 * 1000;
const LOCK_SINGLE_OFFERS = env('LOCK_SINGLE_OFFERS') === '1';
const ALLOW_VERIFIED_UK = env('ALLOW_VERIFIED_UK', '1') !== '0';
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

const payments = createPayments({
  secretKey: env('STRIPE_SECRET_KEY'),
  // Until a Stripe key is added, Unlock reveals the price free of charge (no money is taken).
  // Set FREE_UNLOCKS to 0 in Render to switch that off.
  fake: env('DEV_FAKE_PAYMENTS') === '1' || (!env('STRIPE_SECRET_KEY') && env('FREE_UNLOCKS', '1') !== '0'),
  siteName: SITE_NAME,
  unlockPence: UNLOCK_PENCE,
  subscriptionPence: SUBSCRIPTION_PENCE,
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
  return u.protocol === 'https:' && !PRIVATE_HOST.test(u.hostname) && !/^\d+$/.test(u.hostname) && !u.hostname.includes(':');
}
async function fetchPage(url) {
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (!publicHttps(u)) throw new Error('refused');
    const res = await fetch(u, {
      headers: BROWSER_HEADERS,
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      u = new URL(res.headers.get('location'), u);
      continue;
    }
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
  const near = closestKey(key, [...memory.keys()].filter((k) => fresh(memory.get(k))));
  return near || key;
}
const cacheFile = (key) => path.join(CACHE_DIR, crypto.createHash('sha1').update(key).digest('hex') + '.json');
const memory = new Map();   // key -> result
const inflight = new Map(); // key -> promise
const recentFail = new Map(); // key -> time a search failed
const offerIndex = new Map(); // offer id -> offer (for checkout and photos)

// Keeps memory use flat however many different searches people make.
function remember(key, result) {
  memory.delete(key);
  memory.set(key, result);
  if (memory.size > 1500) for (const k of [...memory.keys()].slice(0, 300)) memory.delete(k);
}

function index(result) {
  for (const g of result.groups) for (const o of g.offers) { o.shownAt ||= result.checkedAt || result.fetchedAt; offerIndex.set(o.id, o); }
  if (offerIndex.size > 50000) {
    for (const k of [...offerIndex.keys()].slice(0, 10000)) offerIndex.delete(k);
  }
}

const fresh = (r) => r && Date.now() - r.fetchedAt < (r.groups.length ? CACHE_MS : 30 * 60 * 1000);

async function readCache(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    const r = JSON.parse(await readFile(cacheFile(key), 'utf8'));
    remember(key, r);
    index(r);
    return r;
  } catch {
    return null;
  }
}

async function getSearch(query) {
  const key = normalise(query);
  const cached = await readCache(key);
  if (fresh(cached)) return cached;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    try {
      // With an Anthropic API key, Claude searches the live web; otherwise the old Bing route.
      let result;
      if (process.env.ANTHROPIC_API_KEY) {
        result = await aiSearch(query.trim().slice(0, 120)); // what was typed, for Claude to read
        const checkStart = Date.now();
        await verifyPrices(result, { fetchPage }).catch(() => {});
        result.sourceStats.priceCheckSeconds = Math.round((Date.now() - checkStart) / 1000);
        const all = result.groups.flatMap((g) => g.offers);
        result.sourceStats = { ...result.sourceStats, pricesConfirmedOnShopPage: all.filter((o) => o.check === 'confirmed' || o.check === 'updated').length, pricesShown: all.length, withPhoto: all.filter((o) => o.image).length };
      } else {
        result = await runSearch(query.trim().toLowerCase().slice(0, 120), { fetchHtml, fetchPage, allowVerified: ALLOW_VERIFIED_UK });
      }
      result.query = query.trim().slice(0, 120);
      // An empty result is often a one-off bad response from the source: never keep it,
      // or every visitor sees "nothing found" for that search until the cache expires.
      if (!result.groups?.length) {
        console.warn('search empty:', key, 'listings seen:', result.listingsSeen);
        return result;
      }
      remember(key, result);
      index(result);
      writeFile(cacheFile(key), JSON.stringify(result)).catch(() => {});
      return result;
    } catch (err) {
      if (cached) return cached; // stale prices beat no prices; fetchedAt shows their age
      throw err;
    } finally {
      inflight.delete(key);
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
    return { s: Array.isArray(v.s) ? v.s.slice(-40) : [], sub: v.sub || null, cust: v.cust || null, own: v.own || null };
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

async function getAccess(req) {
  const cookie = readAccessCookie(req);
  const unlocks = [];
  // Look up all of this visitor's payments at once rather than one after another.
  const sessions = await Promise.all(cookie.s.map((id) => payments.getSession(id).catch(() => null)));
  for (const s of sessions) {
    if (s?.paid && s.kind === 'unlock') unlocks.push(payments.snapshot(s));
  }
  const subscriber = isOwner(cookie) || await payments.subscriptionActive(cookie.sub);
  return { cookie, subscriber, unlocks, unlocked: new Set(unlocks.map((u) => u.id)) };
}

// ---------- small helpers ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

function send(res, status, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, {
    'Content-Length': buf.length,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...headers,
  });
  res.end(buf);
}
const json = (res, status, obj, headers = {}) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', ...headers });
const redirect = (res, to, headers = {}) => send(res, 303, '', { Location: to, ...headers });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 10000) { reject(new Error('too large')); req.destroy(); } else parts.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown';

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

// Search allowances. Every search counts, including ones answered from the cache.
// Free: FREE_PER_MONTH a month, at most FREE_PER_DAY in one day. Members: MEMBER_PER_MONTH.
// The page asks for the same search several times while it runs; that counts once.
const FREE_PER_MONTH = Number(env('FREE_SEARCHES_PER_MONTH', '5'));
const FREE_PER_DAY = Number(env('FREE_SEARCHES_PER_DAY', '2'));
const MEMBER_PER_MONTH = Number(env('MEMBER_SEARCHES_PER_MONTH', '100'));
const usage = new Map(); // "period:who" -> count
// Free searches are counted for both the internet connection and the device (a
// long-lasting cookie), so neither refreshing, a private window nor switching wifi
// gets around the limit on its own.
function deviceId(req) {
  const m = /(?:^|;\s*)shrewd_dev=([a-f0-9]{32})/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
const newDeviceCookie = () => `shrewd_dev=${crypto.randomBytes(16).toString('hex')}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure`;
const counted = new Map(); // "who|search" -> time, so repeat requests for one search count once
function useAllowance(req, access, searchKey) {
  if (isOwner(access.cookie)) return { ok: true };
  const now = new Date();
  const member = Boolean(access.subscriber && access.cookie.sub);
  const dev = deviceId(req);
  const whos = member ? [`m:${access.cookie.sub}`] : [`f:${clientIp(req)}`, ...(dev ? [`d:${dev}`] : [])];
  const seen = counted.get(`${whos[0]}|${searchKey}`);
  if (seen && Date.now() - seen < 30 * 60 * 1000) return { ok: true };
  const monthOf = (w) => `${now.toISOString().slice(0, 7)}:${w}`;
  const dayOf = (w) => `${now.toISOString().slice(0, 10)}:${w}`;
  const m = Math.max(...whos.map((w) => usage.get(monthOf(w)) || 0));
  const d = Math.max(...whos.map((w) => usage.get(dayOf(w)) || 0));
  if (member ? m >= MEMBER_PER_MONTH : m >= FREE_PER_MONTH) return { ok: false, member, why: 'month' };
  if (!member && d >= FREE_PER_DAY) return { ok: false, member, why: 'day' };
  if (usage.size > 50000) usage.clear();
  if (counted.size > 50000) counted.clear();
  for (const w of whos) {
    usage.set(monthOf(w), (usage.get(monthOf(w)) || 0) + 1);
    usage.set(dayOf(w), (usage.get(dayOf(w)) || 0) + 1);
    counted.set(`${w}|${searchKey}`, Date.now());
  }
  return { ok: true };
}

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

  if (route === 'GET /api/config' && !deviceId(req)) res.setHeader('Set-Cookie', newDeviceCookie());
  if (route === 'GET /api/config') {
    const access = await getAccess(req);
    return json(res, 200, {
      siteName: SITE_NAME,
      payments: payments.enabled ? 'live' : payments.fake ? (env('DEV_FAKE_PAYMENTS') === '1' ? 'test' : 'free') : 'off',
      unlockPrice: UNLOCK_PENCE / 100,
      contactEmail: env('CONTACT_EMAIL'),
      subscriptionPrice: SUBSCRIPTION_PENCE / 100,
      freePerDay: FREE_PER_DAY,
      freePerMonth: FREE_PER_MONTH,
      memberPerMonth: MEMBER_PER_MONTH,
      subscriber: access.subscriber,
      owner: isOwner(access.cookie),
      canManage: Boolean(access.subscriber && access.cookie.cust),
      unlocks: access.unlocks,
      retailerCount: RETAILERS.length,
      verifiedSellers: ALLOW_VERIFIED_UK,
      ads: {
        client: env('ADSENSE_CLIENT'),
        slots: { top: env('ADSENSE_SLOT_TOP'), results: env('ADSENSE_SLOT_RESULTS'), footer: env('ADSENSE_SLOT_FOOTER') },
      },
    });
  }

  if (route === 'GET /api/search') {
    const q = String(url.searchParams.get('q') || '').trim();
    if (q.length < 2) return json(res, 400, { error: 'Type at least two characters.' });
    const key = normalise(q);
    const cached = await readCache(key);
    const failed = recentFail.get(key);
    if (failed && Date.now() - failed < 60000 && url.searchParams.get('quick')) {
      recentFail.delete(key);
      return json(res, 502, { error: 'We could not reach our price source just now. Please try again shortly.' });
    }
    if (!fresh(cached) && !inflight.has(key) && !allowLookup(clientIp(req))) {
      return json(res, 429, { error: 'Too many searches in a short time. Please try again in a few minutes.' });
    }
    {
      const allowed = useAllowance(req, await getAccess(req), key);
      if (!allowed.ok) {
        return json(res, 429, {
          limit: true,
          error: allowed.member
            ? `You have used your ${MEMBER_PER_MONTH} searches for this month. They reset on the 1st.`
            : allowed.why === 'day'
              ? `You have used your ${FREE_PER_DAY} free searches for today. Come back tomorrow, or become a member for ${MEMBER_PER_MONTH} searches a month.`
              : `You have used your ${FREE_PER_MONTH} free searches for this month. Become a member for ${MEMBER_PER_MONTH} searches a month.`,
        });
      }
    }
    try {
      // quick=1: answer within a few seconds either way. Slow networks (school and office
      // filters, weak phones) cut off long requests, so the page asks again until it's done.
      const job = getSearch(q);
      job.catch(() => recentFail.set(key, Date.now()));
      const result = url.searchParams.get('quick')
        ? await Promise.race([job, new Promise((r) => setTimeout(() => r(null), 8000))])
        : await job;
      if (!result) return json(res, 202, { pending: true });
      const access = await getAccess(req);
      return json(res, 200, present(result, access, { lockSingleOffers: LOCK_SINGLE_OFFERS }));
    } catch (err) {
      console.error('search failed:', q, err.message);
      return json(res, 502, { error: 'We could not reach our price source just now. Please try again shortly.', detail: String(err.message).slice(0, 300) });
    }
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
    const kind = body.kind === 'subscription' ? 'subscription' : 'unlock';
    const q = String(body.q || '').slice(0, 120);
    let offer = null;
    if (kind === 'unlock') {
      const id = String(body.offerId || '');
      // A price no longer in memory (for example after a restart): look it up again, but
      // only within the same per-visitor limit as searching, so this cannot be used to
      // hammer the price source.
      if (!offerIndex.has(id) && q.trim().length >= 2) {
        const cached = await readCache(normalise(q));
        if (fresh(cached) || allowLookup(clientIp(req))) await getSearch(q).catch(() => {});
      }
      offer = offerIndex.get(id);
      if (!offer) return json(res, 404, { error: 'That price has expired. Please search again.' });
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
    if (session.kind === 'subscription') {
      cookie.sub = session.subscription;
      cookie.cust = session.customer;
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
    const cookie = readAccessCookie(req);
    try {
      const to = await payments.portalUrl(cookie.cust, PUBLIC_URL + '/');
      return to ? json(res, 200, { url: to }) : json(res, 404, { error: 'No membership found on this device.' });
    } catch (err) {
      console.error('portal failed:', err.message);
      return json(res, 502, { error: 'We could not open membership settings. Please try again.' });
    }
  }

  return json(res, 404, { error: 'Not found.' });
}

async function handleStatic(req, res, url) {
  if (url.pathname === '/ads.txt') {
    return env('ADS_TXT') ? send(res, 200, env('ADS_TXT') + '\n', { 'Content-Type': TYPES['.txt'] }) : send(res, 404, 'not found');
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
      body = Buffer.from(body.toString('utf8')
        .replace('content="/og-image.png"', `content="${PUBLIC_URL}/og-image.png"`)
        .replace('<meta property="og:type"', `<meta property="og:url" content="${PUBLIC_URL}/">\n  <meta property="og:type"`));
    }
    return send(res, 200, body, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=300',
    });
  } catch {
    return send(res, 404, 'not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, PUBLIC_URL);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
    return await handleStatic(req, res, url);
  } catch (err) {
    console.error('request failed:', err);
    if (!res.headersSent) send(res, 500, 'Something went wrong.');
  }
});

server.listen(PORT, () => {
  console.log(`${SITE_NAME} is running at ${PUBLIC_URL}`);
  console.log(`Payments: ${payments.enabled ? 'Stripe connected' : payments.fake ? 'TEST MODE (no money taken)' : 'not connected'}`);
});
