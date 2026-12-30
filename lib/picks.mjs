// Shrewd's own picks: a few well-known products anyone can tap on the front page and see
// real results for, without using a credit or logging in. They also fill the deals page.
// Each is searched for once a week (a few pence), only while people are visiting, and never
// for more than PICKS_WEEKLY_PENCE a week. Taps are answered from that saved search, with the
// prices checked again on the shops' own pages first, so a tap costs nothing.
import { queryKey } from './query-key.mjs';

// q is what is searched for, name is what the button says. since: a saved search from before
// this is done again once, for when the search itself has got better.
const LIST = [
  { q: 'Nintendo Switch 2 console', name: 'Nintendo Switch 2' },
  { q: 'Apple AirPods 4', name: 'AirPods 4' },
  { q: 'EA Sports FC 27 PS5', name: 'FC 27 PS5', since: Date.parse('2026-12-30T20:15:00Z') },
  { q: 'Ninja Foodi Dual Zone Air Fryer AF300UK', name: 'Ninja air fryer' },
  { q: 'Dyson V15 Detect Absolute vacuum', name: 'Dyson V15' },
  { q: 'Oral-B iO3 electric toothbrush', name: 'Oral-B iO3' },
  { q: 'Stanley Quencher 1.18L tumbler', name: 'Stanley cup' },
  { q: 'LEGO Orchid 10311', name: 'LEGO Orchid' },
];
export const PICKS = LIST.map((p) => ({ ...p, key: queryKey(p.q) }));
const DAY = 24 * 3600 * 1000;
export const REFRESH_AFTER = 6.5 * DAY; // before the saved search runs out at 7 days
const TRY_AGAIN = DAY; // after one that failed or found too little

export function createPicks(store, { picks = PICKS, weeklyPence = 50, now = () => Date.now() } = {}) {
  const byKey = new Map(picks.map((p) => [p.key, p]));
  const KEY = 'picks:v1';
  let running = false;
  const load = async () => {
    const s = await store.get(KEY); // no catch: if the store is down, nothing is spent
    return s && s.tried ? s : { tried: {}, spent: [] };
  };

  // Searches again for any pick that needs it, one at a time.
  //   ageOf(key): how old its saved result is, in milliseconds, or null if there is none.
  //   run(pick): does the search and returns its result.
  async function refresh({ ageOf, run }) {
    if (running) return 0;
    running = true;
    let done = 0;
    try {
      for (const p of picks) {
        const age = await ageOf(p.key);
        const t = now(), old = (at) => Boolean(p.since && t >= p.since && at < p.since);
        if (age !== null && age < REFRESH_AFTER && !old(t - age)) continue;
        const s = await load();
        s.spent = (s.spent || []).filter((x) => t - x.at < 7 * DAY);
        if (t - (s.tried[p.key] || 0) < TRY_AGAIN && !old(s.tried[p.key] || 0)) continue;
        if (s.spent.reduce((n, x) => n + x.p, 0) >= weeklyPence) break;
        // Written down before it runs, so a restart part-way can never repeat it straight away.
        s.tried[p.key] = t;
        await store.set(KEY, s);
        const r = await run(p).catch(() => null);
        s.spent.push({ at: t, p: Math.max(1, Number(r && r.cost && r.cost.pence) || 6) });
        await store.set(KEY, s);
        done++;
      }
    } catch (e) { console.error('picks:', e.message); } finally { running = false; }
    return done;
  }

  // The buttons: only picks with saved results, a different few first each day.
  // peek(key): { from, shops } when there is something to show, or null.
  async function buttons(peek, n = 4) {
    const start = Math.floor(now() / DAY) * n, out = [];
    for (let i = 0; i < picks.length && out.length < n; i++) {
      const p = picks[(start + i) % picks.length], x = await peek(p.key);
      if (x) out.push({ q: p.q, name: p.name, ...(x.from > 0 ? { from: x.from } : {}) });
    }
    return out;
  }
  return { has: (q) => byKey.has(queryKey(q)), keyOf: queryKey, list: picks, refresh, buttons };
}
