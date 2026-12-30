// What each search really costs. Every Claude call reports the tokens it used and the web
// searches it ran; this turns those into money and keeps a rolling log in the store, so the
// owner page can show real costs per level and the margin on each plan and pack.

// US dollars per million tokens. Cache reads cost 0.1x input; cache writes 1.25x input.
export const MODEL_PRICES = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
};
const FALLBACK_MODEL = 'claude-sonnet-5-5'; // unknown model: assume the dearer price, never the cheaper

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round = (x, dp = 4) => Math.round(x * 10 ** dp) / 10 ** dp;

export function rates(env = process.env) {
  return {
    webSearchUsdPer1000: n(env.WEB_SEARCH_USD_PER_1000 || 10),
    usdToGbp: n(env.USD_TO_GBP || 0.79),
  };
}

export function priceFor(model) {
  const m = String(model || '');
  if (MODEL_PRICES[m]) return MODEL_PRICES[m];
  const k = Object.keys(MODEL_PRICES).find((x) => m.startsWith(x));
  return MODEL_PRICES[k || FALLBACK_MODEL];
}

// One response.usage -> cost.
export function usageCost(model, usage, env = process.env) {
  const u = usage || {};
  const p = priceFor(model);
  const r = rates(env);
  const input = n(u.input_tokens), output = n(u.output_tokens);
  const cacheWrite = n(u.cache_creation_input_tokens), cacheRead = n(u.cache_read_input_tokens);
  const webSearches = n(u.server_tool_use && u.server_tool_use.web_search_requests);
  const usd = (input * p.input + output * p.output + cacheWrite * p.input * 1.25 + cacheRead * p.input * 0.1) / 1e6
    + webSearches * r.webSearchUsdPer1000 / 1000;
  return { usd, pence: usd * r.usdToGbp * 100, inputTokens: input + cacheWrite + cacheRead, outputTokens: output, cacheRead, cacheWrite, webSearches };
}

// Adds up every call made for one search.
export function createTracker(env = process.env) {
  const t = { usd: 0, pence: 0, inputTokens: 0, outputTokens: 0, webSearches: 0, calls: 0, partial: 0, byModel: {} };
  return {
    add(model, usage, { partial = false } = {}) {
      if (!usage) return;
      const c = usageCost(model, usage, env);
      t.calls++;
      if (partial) t.partial++;
      for (const k of ['usd', 'pence', 'inputTokens', 'outputTokens', 'webSearches']) t[k] += c[k];
      const b = t.byModel[model] || (t.byModel[model] = { calls: 0, usd: 0, pence: 0, inputTokens: 0, outputTokens: 0, webSearches: 0 });
      b.calls++;
      for (const k of ['usd', 'pence', 'inputTokens', 'outputTokens', 'webSearches']) b[k] += c[k];
    },
    totals() {
      const byModel = {};
      for (const [m, b] of Object.entries(t.byModel)) byModel[m] = { ...b, usd: round(b.usd, 6), pence: round(b.pence) };
      return { ...t, usd: round(t.usd, 6), pence: round(t.pence), byModel };
    },
  };
}

// Stripe's UK card fee, used in the margin calculator.
export const stripeFeePence = (pricePence, env = process.env) =>
  pricePence * n(env.STRIPE_FEE_PERCENT || 1.5) / 100 + n(env.STRIPE_FEE_FIXED_PENCE || 20);

// Worst-case margin on a plan or pack: every credit spent at the dearest cost per credit.
export function margin({ pricePence, credits }, worstPencePerCredit, env = process.env) {
  const fee = stripeFeePence(pricePence, env);
  const cost = credits * worstPencePerCredit;
  const m = pricePence - fee - cost;
  const pct = pricePence > 0 ? (m / pricePence) * 100 : 0;
  return { pricePence, credits, feePence: round(fee, 2), costPence: round(cost, 2), marginPence: round(m, 2), marginPct: round(pct, 1), low: pct < 30 };
}

const KEY = 'costs:v1';
const LOG_MAX = 500;
const blank = () => ({ log: [], levels: {}, hits: {}, months: {} });

// The rolling log, kept in the store under one key.
export function createCostLog(store, { now = () => new Date() } = {}) {
  let data = null;
  let chain = Promise.resolve();
  async function load() {
    if (!data) data = (await store.get(KEY).catch(() => null)) || blank();
    for (const k of ['log', 'levels', 'hits', 'months', 'days']) if (!data[k]) data[k] = k === 'log' ? [] : {};
    return data;
  }
  // One write at a time, so two searches finishing together do not lose each other.
  const queue = (fn) => (chain = chain.then(fn, fn).catch((e) => console.error('cost log:', e.message)));

  function record({ level, query, cost, cached = false, found = null, times = null, short = false }) {
    return queue(async () => {
      const d = await load();
      const at = now();
      const pence = cached ? 0 : round(n(cost && cost.pence));
      const webSearches = cached ? 0 : n(cost && cost.webSearches);
      const tokens = cached ? 0 : n(cost && cost.inputTokens) + n(cost && cost.outputTokens);
      // Planning a vague search is money spent, but not a search of its own.
      const planOnly = level === 'plan';
      if (!planOnly) d.log.unshift({ at: at.toISOString(), level, query: String(query || '').slice(0, 60), pence, webSearches, tokens, cached: Boolean(cached), ...(found ? { found } : {}), ...(times && times.total > 0 ? { times: { plan: n(times.plan), firstShop: n(times.firstShop), looked: n(times.looked), total: n(times.total) } } : {}), ...(short ? { short: true } : {}) });
      if (d.log.length > LOG_MAX) d.log.length = LOG_MAX;
      if (cached) {
        d.hits[level] = (d.hits[level] || 0) + 1;
      } else {
        const L = d.levels[level] || (d.levels[level] = { count: 0, totalPence: 0, maxPence: 0, webSearches: 0 });
        L.count++; L.totalPence = round(L.totalPence + pence); L.maxPence = Math.max(L.maxPence, pence); L.webSearches += webSearches;
      }
      const mk = at.toISOString().slice(0, 7);
      const M = d.months[mk] || (d.months[mk] = { searches: 0, cacheHits: 0, pence: 0 });
      if (cached) M.cacheHits++; else { if (!planOnly) M.searches++; M.pence = round(M.pence + pence); }
      // Spend per level per day (for the price-watch daily budget). Two weeks kept.
      const dk = at.toISOString().slice(0, 10);
      if (!cached && pence) {
        const D = d.days[dk] || (d.days[dk] = {});
        D[level] = round((D[level] || 0) + pence);
        const days = Object.keys(d.days).sort();
        for (const old of days.slice(0, Math.max(0, days.length - 14))) delete d.days[old];
      }
      const months = Object.keys(d.months).sort();
      for (const old of months.slice(0, Math.max(0, months.length - 24))) delete d.months[old];
      await store.set(KEY, d);
    });
  }

  // levels: [{name, credits}], catalogue: [{id, name, pricePence, credits}], estimatePencePerCredit.
  async function summary({ levels, catalogue = [], estimatePencePerCredit = 2, env = process.env, categorise = null }) {
    await chain;
    const d = await load();
    const perLevel = levels.map((l) => {
      const L = d.levels[l.name] || { count: 0, totalPence: 0, maxPence: 0, webSearches: 0 };
      const avg = L.count ? L.totalPence / L.count : null;
      const cr = l.credits || 1;
      return {
        name: l.name, label: l.label, credits: l.credits, searches: L.count, cacheHits: d.hits[l.name] || 0,
        totalPence: round(L.totalPence, 2), avgPence: avg === null ? null : round(avg, 2), maxPence: L.count ? round(L.maxPence, 2) : null,
        avgWebSearches: L.count ? round(L.webSearches / L.count, 1) : null,
        avgPencePerCredit: avg === null ? null : round(avg / cr, 3), maxPencePerCredit: L.count ? round(L.maxPence / cr, 3) : null,
      };
    });
    const measured = perLevel.filter((l) => l.maxPencePerCredit !== null).map((l) => l.maxPencePerCredit);
    const worst = measured.length ? Math.max(...measured) : estimatePencePerCredit;
    const allCount = perLevel.reduce((s, l) => s + l.searches, 0);
    const allCredits = perLevel.reduce((s, l) => s + l.searches * (l.credits || 0), 0);
    const allPence = perLevel.reduce((s, l) => s + l.totalPence, 0);
    const month = now().toISOString().slice(0, 7);
    return {
      levels: perLevel,
      avgPencePerCredit: allCredits ? round(allPence / allCredits, 3) : null,
      worstPencePerCredit: round(worst, 3),
      worstIsMeasured: measured.length > 0,
      estimatePencePerCredit,
      searches: allCount,
      thisMonth: { month, ...(d.months[month] || { searches: 0, cacheHits: 0, pence: 0 }) },
      months: d.months,
      recent: d.log.slice(0, 50),
      // How long new searches took, per level, from the last 500 (milliseconds).
      speed: levels.map((l) => {
        const list = d.log.filter((e) => e.level === l.name && e.times && !e.cached).map((e) => e.times).slice(0, 100);
        const at = (k, q) => { const v = list.map((t) => t[k]).filter((x) => x > 0).sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * q))] : null; };
        return { name: l.name, label: l.label, searches: list.length, typical: at('total', 0.5), slow: at('total', 0.9), firstShop: at('firstShop', 0.5), looked: at('looked', 0.5), under15: list.filter((t) => t.total <= 15000).length };
      }).filter((x) => x.searches),
      // What people search for: the last 500 searches (no names), grouped by type.
      interests: (() => {
        const byCat = new Map(), byQ = new Map();
        for (const e of d.log) {
          const q = String(e.query || '').trim().toLowerCase();
          if (!q) continue;
          byQ.set(q, (byQ.get(q) || 0) + 1);
          const c = (categorise && categorise(q)?.name) || 'Other';
          const x = byCat.get(c) || { name: c, searches: 0, top: new Map() };
          x.searches++; x.top.set(q, (x.top.get(q) || 0) + 1);
          byCat.set(c, x);
        }
        const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([q, count]) => ({ q, count }));
        return {
          total: d.log.length,
          since: d.log.length ? d.log[d.log.length - 1].at : null,
          categories: [...byCat.values()].sort((a, b) => b.searches - a.searches).map((x) => ({ name: x.name, searches: x.searches, top: top(x.top, 5) })),
          topSearches: top(byQ, 20),
        };
      })(),
      stripeFee: { percent: n(env.STRIPE_FEE_PERCENT || 1.5), fixedPence: n(env.STRIPE_FEE_FIXED_PENCE || 20) },
      rates: rates(env),
      prices: MODEL_PRICES,
      margins: catalogue.map((c) => ({ id: c.id, name: c.name, ...margin(c, worst, env) })),
    };
  }

  // Pence spent today (UTC) on one level, e.g. 'watch'.
  async function spentToday(level) {
    await chain;
    const d = await load();
    const D = d.days[now().toISOString().slice(0, 10)] || {};
    return n(D[level]);
  }

  return { record, summary, spentToday };
}
