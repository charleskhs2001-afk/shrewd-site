// Deal pages (/deals/<slug>) and the weekly best deals page (/deals), for search engines
// and sharing. Built ONLY from search results already in the cache: nothing here ever
// runs a search or calls Claude. A page only exists for a search that passed the popular
// privacy rule (lib/popular.mjs: several different connections, nothing personal) or that
// the owner marked. The cheapest shop stays locked: every figure goes through present()
// with no unlocks, and no shop name, title or link is ever written into these pages.

import { present } from './paywall.mjs';
import { cleanQuery } from './popular.mjs';

const MAX_DEALS = 500;
const WEEK_MS = 7 * 24 * 3600 * 1000;
const INDEX_KEY = 'deals:index';

export function slugify(q) {
  return String(q || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);
}

const round2 = (n) => Math.round(n * 100) / 100;

// The figures a deal page may show, from a cached result. Never a shop, title or link.
export function dealFromResult(result) {
  if (!result || !Array.isArray(result.groups) || !result.groups.length) return null;
  const shown = present(result, { subscriber: false, unlocked: new Set() }, { lockSingleOffers: true });
  let best = null, bestRaw = null;
  shown.groups.forEach((g, i) => {
    if (!best || g.retailers > best.retailers) { best = g; bestRaw = result.groups[i]; }
  });
  const prices = best.offers.map((o) => o.price).filter((p) => typeof p === 'number' && p > 0);
  if (!prices.length) return null;
  const low = Math.min.apply(null, prices), high = Math.max.apply(null, prices);
  const sorted = prices.slice().sort((a, b) => a - b);
  return {
    name: best.label,
    rawLabel: bestRaw.label, // server-side only, for the price history lookup; never rendered
    shops: best.retailers,
    low, high,
    // A gap this big usually means shops with a similar price were missed (FC 27 at £27.99 next
    // to £58.85, on 30 December 2026, when other shops had it at £29.99), so it is not claimed.
    saving: sorted.length > 1 && sorted[1] - sorted[0] < sorted[1] * 0.35 ? round2(sorted[1] - sorted[0]) : 0,
    spread: round2(high - low),
    products: shown.groups.length,
    fetchedAt: shown.fetchedAt,
  };
}

// The list of searches allowed to have a page, kept in the store so it outlasts restarts.
export function createDeals(store, { now = () => Date.now() } = {}) {
  async function all() { return (await store.get(INDEX_KEY).catch(() => null)) || {}; }
  async function approve(key, query, by, visitors = 0) {
    const q = cleanQuery(query);
    const slug = slugify(q);
    if (!q || !key || slug.length < 2) return null;
    const idx = await all();
    const e = idx[slug] || { key, q, by, added: now() };
    if (e.key !== key && e.by === 'owner' && by !== 'owner') return e; // an owner choice wins
    e.key = key; e.q = q; e.last = now();
    if (by === 'owner') e.by = 'owner';
    else if (e.by === 'pick' && by === 'popular') e.by = 'popular'; // people search for it themselves now
    e.visitors = Math.max(e.visitors || 0, visitors);
    idx[slug] = e;
    const slugs = Object.keys(idx);
    if (slugs.length > MAX_DEALS) {
      slugs.filter((s) => idx[s].by !== 'owner').sort((a, b) => idx[a].last - idx[b].last)
        .slice(0, slugs.length - MAX_DEALS).forEach((s) => { delete idx[s]; });
    }
    await store.set(INDEX_KEY, idx);
    return Object.assign({ slug }, e);
  }
  async function remove(slug) { const idx = await all(); delete idx[slug]; await store.set(INDEX_KEY, idx); }
  async function get(slug) { const idx = await all(); return idx[slug] ? Object.assign({ slug }, idx[slug]) : null; }
  async function list() { const idx = await all(); return Object.keys(idx).map((s) => Object.assign({ slug: s }, idx[s])); }
  return { approve, remove, get, list };
}

// This week's best: biggest saving between cheapest and next cheapest, and most searched.
export function weekly(items, nowMs = Date.now(), n = 12) {
  const recent = items.filter((x) => x.deal && nowMs - new Date(x.deal.fetchedAt).getTime() < WEEK_MS);
  const savings = recent.filter((x) => x.deal.saving >= 0.01).sort((a, b) => b.deal.saving - a.deal.saving).slice(0, n);
  return {
    savings,
    picks: recent.filter((x) => x.entry.by === 'pick' && !savings.includes(x)).slice(0, n), // our own picks with no saving to claim
    popular: recent.filter((x) => x.entry.by !== 'pick' || x.entry.visitors > 0).sort((a, b) => (b.entry.visitors || 0) - (a.entry.visitors || 0) || b.entry.last - a.entry.last).slice(0, n),
  };
}

// ---------- HTML ----------
const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => '£' + Number(n).toFixed(2);
const ukDate = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
// JSON inside <script> must not be able to close the tag.
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

function shell({ title, desc, canonical, site, body, ld, noindex }) {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  ${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(canonical)}">`}
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:type" content="website">
  ${noindex ? '' : `<meta property="og:url" content="${esc(canonical)}">`}
  <meta property="og:image" content="${esc(site)}/og-image.png">
  <meta name="theme-color" content="#FFFFFF">
  <meta name="color-scheme" content="light dark">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  <script src="/theme.js"></script>
  <script src="/nav.js" defer></script>
  ${ld ? `<script type="application/ld+json">${ldJson(ld)}</script>` : ''}
</head>
<body>
  <header class="cover">
    <div class="bar wrap">
      <a class="brand" href="/"><svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="2" width="6" height="20" rx="1.6"/><rect x="9" y="9" width="6" height="13" rx="1.6"/><rect class="m-low" x="17" y="15" width="6" height="7" rx="1.6"/></svg><span>Shrewd</span></a>
      <span class="bar-actions"><a class="btn btn-light" href="/deals">This week's deals</a></span>
    </div>
  </header>
  <main class="wrap deal-page">
${body}
  </main>
</body>
</html>`;
}

function historyHtml(h) {
  if (!h || !h.points || h.points.length < 2) return '';
  const pts = h.points.slice(-60);
  const lo = Math.min.apply(null, pts.map((p) => p[1])), hi = Math.max.apply(null, pts.map((p) => p[1]));
  const W = 600, H = 120, span = hi - lo || 1;
  const line = pts.map((p, i) => `${Math.round((i / (pts.length - 1)) * W)},${Math.round(H - 8 - ((p[1] - lo) / span) * (H - 16))}`).join(' ');
  return `
    <section class="deal-history">
      <h2>Lowest price over time</h2>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Lowest price each day from ${esc(ukDate(pts[0][0]))} to ${esc(ukDate(pts[pts.length - 1][0]))}, between ${money(lo)} and ${money(hi)}"><polyline fill="none" stroke="currentColor" stroke-width="3" points="${line}"/></svg>
      <p class="fine">Lowest seen: ${money(h.low)} on ${esc(ukDate(h.lowOn))}.${h.cheapest30 ? ' <strong>The cheapest it has been in 30 days.</strong>' : ''}</p>
    </section>`;
}

export function dealPageHtml({ entry, deal, history, site, siteName }) {
  const canonical = `${site}/deals/${entry.slug}`;
  const see = `/?q=${encodeURIComponent(entry.q)}&src=deal`;
  if (!deal) {
    const title = `${entry.q}: compare UK prices | ${siteName}`;
    return shell({
      title, site, canonical, noindex: true,
      desc: `Compare prices for ${entry.q} across trusted UK shops on ${siteName}.`,
      body: `
    <section class="deal-hero">
      <p class="searching-label">No recent prices yet</p>
      <h1>${esc(entry.q)}</h1>
      <p>We do not have up-to-date prices for this just now. Search for it and we will compare every trusted UK shop for you.</p>
      <p><a class="btn deal-cta" href="${esc(see)}">Search for ${esc(entry.q)}</a></p>
    </section>`,
    });
  }
  const title = `${deal.name} from ${money(deal.low)}: ${deal.shops} UK ${deal.shops === 1 ? 'shop' : 'shops'} compared | ${siteName}`;
  const desc = `${deal.name}: lowest UK price ${money(deal.low)}${deal.shops > 1 ? `, up to ${money(deal.spread)} less than the dearest of ${deal.shops} trusted shops` : ''}. Prices as of ${ukDate(deal.fetchedAt)}.`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: deal.name,
    url: canonical,
    offers: { '@type': 'AggregateOffer', priceCurrency: 'GBP', lowPrice: deal.low.toFixed(2), highPrice: deal.high.toFixed(2), offerCount: deal.shops },
  };
  return shell({
    title, desc, canonical, site, ld,
    body: `
    <section class="deal-hero">
      <p class="searching-label">${deal.shops} trusted UK ${deal.shops === 1 ? 'shop' : 'shops'} compared · prices as of ${esc(ukDate(deal.fetchedAt))}</p>
      <h1>${esc(deal.name)}</h1>
      <div class="deal-figures">
        <div><span class="best-label">Lowest price</span><span class="best-price">${money(deal.low)}</span></div>
        <div><span class="best-label">Price range</span><span class="deal-range">${money(deal.low)} – ${money(deal.high)}</span></div>
        ${deal.saving >= 0.01 ? `<div><span class="best-label">Cheapest beats the next by</span><span class="deal-range">${money(deal.saving)}</span></div>` : ''}
      </div>
      <p><a class="btn deal-cta" href="${esc(see)}">See where</a></p>
      <p class="fine">The button runs a normal search for “${esc(entry.q)}” and shows every shop. Prices change; we check them again when you search. Delivery is not included.</p>
    </section>${historyHtml(history)}
    <p><a href="/deals">More deals this week</a></p>`,
  });
}

function cardList(items, what) {
  if (!items.length) return '<p class="muted">Nothing yet this week. Check back soon.</p>';
  return `<ul class="deal-list">${items.map((x) => `
      <li><a href="/deals/${esc(x.entry.slug)}"><strong>${esc(x.deal.name)}</strong>
        <span>${what === 'saving' ? `Save ${money(x.deal.saving)} · from ${money(x.deal.low)}` : `From ${money(x.deal.low)} · ${x.deal.shops} ${x.deal.shops === 1 ? 'shop' : 'shops'}`}</span></a></li>`).join('')}
    </ul>`;
}

export function dealsIndexHtml({ week, site, siteName }) {
  return shell({
    title: `This week's best UK deals | ${siteName}`,
    desc: `The biggest price gaps and most searched products on ${siteName} this week, compared across trusted UK shops.`,
    canonical: `${site}/deals`, site,
    body: `
    <section class="deal-hero">
      <h1>This week's best deals</h1>
      <p>From searches made on ${esc(siteName)} in the last seven days, plus a few of our own picks. Tap one to see its prices.</p>
    </section>
    <section><h2>Biggest savings</h2><p class="fine">The gap between the cheapest shop and the next cheapest.</p>${cardList(week.savings, 'saving')}</section>
    ${(week.picks || []).length ? `<section><h2>Also checked this week</h2>${cardList(week.picks, 'popular')}</section>` : ''}
    ${week.popular.length ? `<section><h2>Most searched</h2>${cardList(week.popular, 'popular')}</section>` : ''}
    <p><a class="btn" href="/">Search for something else</a></p>`,
  });
}
