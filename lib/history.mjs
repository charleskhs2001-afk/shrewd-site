// Price history per product: the lowest price we have seen each day, kept in the store.
// Only dates and prices are kept or sent, never which shop had the price, so the locked
// cheapest shop stays hidden. Recorded only from searches people already made (fresh or
// cached), so it never causes an extra lookup.

export const HISTORY_DAYS = 90;

// The same product written slightly differently shares one history.
export function historyKey(label) {
  const s = String(label || '').toLowerCase().split(' | ')[0]
    .replace(/&amp;/g, '&').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 140);
  return s.length >= 2 ? 'ph:' + s : null;
}

const dayOf = (now) => new Date(now).toISOString().slice(0, 10);

// points: [[ 'YYYY-MM-DD', price ], ...] oldest first. One point per day (that day's lowest).
export function addPoint(points, price, now = Date.now()) {
  const list = Array.isArray(points) ? points.filter((p) => Array.isArray(p) && typeof p[1] === 'number') : [];
  if (!(typeof price === 'number' && price > 0)) return list;
  const day = dayOf(now);
  const cutoff = dayOf(now - (HISTORY_DAYS - 1) * 86400000);
  const last = list[list.length - 1];
  if (last && last[0] === day) last[1] = Math.min(last[1], price);
  else list.push([day, Math.round(price * 100) / 100]);
  return list.filter((p) => p[0] >= cutoff).slice(-HISTORY_DAYS);
}

// What the page shows: the points plus the lowest seen, and whether today's is the
// cheapest in the last 30 days (only said once we really have 30 days of prices).
export function summarise(points, now = Date.now()) {
  if (!Array.isArray(points) || !points.length) return null;
  let low = points[0];
  for (const p of points) if (p[1] <= low[1]) low = p;
  const since = dayOf(now - 29 * 86400000);
  const recent = points.filter((p) => p[0] >= since);
  const last = points[points.length - 1];
  const cheapest30 = points[0][0] <= since && recent.length >= 2 && recent.every((p) => last[1] <= p[1]);
  return { points: points.map((p) => [p[0], p[1]]), low: low[1], lowOn: low[0], cheapest30, since: points[0][0] };
}

export function createHistory(store) {
  // Records today's lowest price for each group and returns each group's history.
  async function record(groups, now = Date.now()) {
    return Promise.all((groups || []).slice(0, 30).map(async (g) => {
      const key = historyKey(g.label);
      const price = g.offers && g.offers[0] && g.offers[0].price;
      if (!key) return null;
      try {
        const before = await store.get(key);
        const after = addPoint(before, price, now);
        if (JSON.stringify(after) !== JSON.stringify(before)) await store.set(key, after);
        return summarise(after, now);
      } catch {
        return null;
      }
    }));
  }
  // Reads a product's history without adding anything (for deal pages).
  async function get(label, now = Date.now()) {
    const key = historyKey(label);
    if (!key) return null;
    try { return summarise(await store.get(key), now); } catch { return null; }
  }
  return { record, get };
}
