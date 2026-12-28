// Saved searches: the shops and products found for a search are kept, so the next person who
// asks gets an answer in seconds instead of waiting for the whole web to be searched again.
// The prices are never taken from memory: every saved shop is visited again first (see
// recheck and knownFor in server.mjs), and links to shops are made when the page is shown,
// so a new partner's link is used on saved searches straight away.
//
// Kept in the lasting store when there is one (Render's own disk is wiped at every restart).
// Searches that look personal are never kept.
import crypto from 'node:crypto';
import { cleanQuery } from './popular.mjs';

const INDEX = 'saved-index';
const nameOf = (key) => 'saved:' + crypto.createHash('sha1').update(key).digest('hex');

export function createSaved(store, { max = 400, keepMs = 7 * 24 * 3600 * 1000, wait = 1500, now = () => Date.now() } = {}) {
  const index = new Map(); // key -> when it was found
  let ready = null, timer = null;
  const load = () => (ready ||= Promise.resolve().then(() => store.get(INDEX)).then((list) => {
    for (const x of Array.isArray(list) ? list : []) if (x && x.k && now() - x.at < keepMs && !index.has(x.k)) index.set(x.k, x.at);
  }).catch(() => {}));
  const saveIndex = () => { // a few searches close together are written once
    if (timer) return;
    timer = setTimeout(() => { timer = null; store.set(INDEX, [...index].map(([k, at]) => ({ k, at }))).catch(() => {}); }, 3000);
    if (timer.unref) timer.unref();
  };
  const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), wait))]);

  async function put(key, result) {
    if (!result || !result.groups || !result.groups.length || !cleanQuery(result.query)) return false;
    await load();
    index.delete(key); index.set(key, result.fetchedAt || now());
    const old = [...index.keys()].filter((k, i) => i < index.size - max || now() - index.get(k) >= keepMs);
    for (const k of old) { index.delete(k); store.del(nameOf(k)).catch(() => {}); }
    const { sourceStats, ...rest } = result; // notes for the cost page, not needed again
    try { await store.set(nameOf(key), rest); saveIndex(); return true; } catch { index.delete(key); return false; }
  }
  async function get(key) {
    await soon(load());
    if (!index.has(key) || now() - index.get(key) >= keepMs) return null;
    const r = await soon(store.get(nameOf(key)).catch(() => null));
    return r && Array.isArray(r.groups) ? { ...r, sourceStats: r.sourceStats || {} } : null;
  }
  return { load, put, get, keys: () => [...index.keys()] };
}

// For a search found more than a day ago: only the prices seen on the shop's own page just
// now may be shown. Returns the trimmed result, or null when too few shops could be read (the
// whole search is then done again).
export function onlyConfirmed(result, { least = 3, share = 0.6 } = {}) {
  const seen = (o) => o.check === 'confirmed' || o.check === 'updated';
  const all = result.groups.flatMap((g) => g.offers);
  const good = all.filter(seen);
  if (!good.length || (good.length < least && good.length / all.length < share)) return null;
  const main = result.groups[0];
  if (!main.offers.some(seen)) return null; // the product itself must still be there
  const groups = result.groups.map((g) => ({ ...g, offers: g.offers.filter(seen) })).filter((g) => g.offers.length);
  return { ...result, groups, alsoAt: result.alsoAt || [] };
}
