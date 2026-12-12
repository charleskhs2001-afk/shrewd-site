// "Popular searches" for the home page, built from searches people have already made.
// Costs nothing: it only counts searches that already have results in the cache.
// Privacy: a search is only shown once at least MIN_VISITORS different visitors have
// made it, it is lowercased, and anything that looks personal (emails, phone numbers,
// postcodes, long numbers, web addresses) is never kept. Visitors are stored as short
// one-way hashes in memory only, and everything is forgotten after WINDOW_MS.
import crypto from 'node:crypto';

export const MIN_VISITORS = 3;
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_KEYS = 2000;

export function looksPersonal(q) {
  return /@|https?:|www\.|\.(com|co\.uk|uk|org|net)\b/i.test(q)
    || /\d[\d\s-]{6,}\d/.test(q) // phone or card style numbers
    || /\b[a-z]{1,2}\d[a-z\d]?\s*\d[a-z]{2}\b/i.test(q); // UK postcode
}

export function cleanQuery(q) {
  const s = String(q || '').toLowerCase().replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > 60 || looksPersonal(s)) return null;
  return s;
}

export function createPopular({ salt = crypto.randomBytes(16).toString('hex'), minVisitors = MIN_VISITORS, now = () => Date.now() } = {}) {
  const seen = new Map(); // search key -> { text, visitors: Map(hash -> last time), last }
  const hash = (v) => crypto.createHash('sha256').update(salt + '|' + v).digest('hex').slice(0, 16);

  function prune() {
    const cutoff = now() - WINDOW_MS;
    for (const [k, e] of seen) {
      for (const [h, t] of e.visitors) if (t < cutoff) e.visitors.delete(h);
      if (!e.visitors.size) seen.delete(k);
    }
    if (seen.size > MAX_KEYS) {
      const oldest = [...seen.entries()].sort((a, b) => a[1].last - b[1].last).slice(0, seen.size - MAX_KEYS);
      for (const [k] of oldest) seen.delete(k);
    }
  }

  function record(key, query, visitor) {
    const text = cleanQuery(query);
    if (!key || !text || !visitor) return;
    let e = seen.get(key);
    if (!e) { e = { text, visitors: new Map(), last: 0 }; seen.set(key, e); }
    e.visitors.set(hash(visitor), now());
    e.last = now();
    if (e.text.length > text.length) e.text = text; // keep the shortest spelling seen
    if (seen.size > MAX_KEYS * 1.2) prune();
  }

  // isLive(key) lets the caller keep only searches whose results are still cached (free to show).
  function list(limit = 8, isLive = () => true) {
    prune();
    return [...seen.entries()]
      .filter(([k, e]) => e.visitors.size >= minVisitors && isLive(k))
      .sort((a, b) => b[1].visitors.size - a[1].visitors.size || b[1].last - a[1].last)
      .slice(0, limit)
      .map(([, e]) => e.text);
  }

  // For deal pages: the cleaned text and how many different visitors made this search.
  function entry(key) {
    const e = seen.get(key);
    return e ? { text: e.text, visitors: e.visitors.size, qualifies: e.visitors.size >= minVisitors } : null;
  }

  // How many different visitors made this search within the last withinMs.
  function recent(key, withinMs) {
    const e = seen.get(key);
    if (!e) return 0;
    const cutoff = now() - withinMs;
    let c = 0;
    for (const t of e.visitors.values()) if (t >= cutoff) c++;
    return c;
  }

  return { record, list, entry, recent };
}
