// Small rules for price-drop emails, watch limits and the one-account-per-device lock.
// Kept apart from server.mjs so they can be tested offline.

// A drop worth an email: at least 5% or at least £2.
export function worthEmail(was, now) {
  if (!(was > 0) || !(now > 0) || now >= was) return false;
  return was - now >= 2 - 1e-9 || (was - now) / was >= 0.05 - 1e-9;
}

// How many items each plan may watch. WATCH_LIMIT_FREE, WATCH_LIMIT_PLUS, WATCH_LIMIT_PRO.
export function watchLimit(plan, env = process.env) {
  const n = (k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Math.max(0, Math.round(Number(env[k]))) : d);
  if (plan === 'pro' || plan === 'gold') return n('WATCH_LIMIT_PRO', 50);
  if (plan === 'plus') return n('WATCH_LIMIT_PLUS', 20);
  if (plan === 'lite') return n('WATCH_LIMIT_LITE', 10);
  return n('WATCH_LIMIT_FREE', 3);
}

// Watched items not re-checked for everyDays, oldest check first.
export function dueWatches(list, now, everyDays) {
  const gap = everyDays * 24 * 3600 * 1000;
  return (Array.isArray(list) ? list : [])
    .map((w, i) => ({ w, i, last: Math.max(Number(w.checked) || 0, Number(w.added) || 0) }))
    .filter((x) => now - x.last >= gap)
    .sort((a, b) => a.last - b.last);
}

// "j***@gmail.com": enough to recognise your own address, not enough to learn someone else's.
export function maskEmail(email) {
  const s = String(email || '');
  const at = s.lastIndexOf('@');
  if (at < 1) return '***';
  return `${s[0]}***${s.slice(at)}`;
}

// One account per device: the first account to log in or sign up on a device keeps it.
// Keys are one-way hashes of the device cookie. Returns { ok } or { ok: false, acctId }.
export function createDeviceLock(store, { hash, enabled = true }) {
  const key = (dev) => `devlock:${hash(dev)}`;
  async function check(dev, acctId) {
    if (!enabled || !dev) return { ok: true };
    const b = await store.get(key(dev));
    if (!b || !b.acct || b.acct === acctId) return { ok: true };
    return { ok: false, acctId: b.acct };
  }
  async function bind(dev, acctId) {
    if (!enabled || !dev || !acctId) return;
    const b = await store.get(key(dev));
    if (b && b.acct) return;
    await store.set(key(dev), { acct: acctId, at: new Date().toISOString() });
  }
  async function unbind(dev) { if (dev) await store.del(key(dev)); }
  return { check, bind, unbind };
}

// Six-digit email codes: random, compared by hash, 30 minutes, 5 tries, one send a
// minute and five a day per account.
export const CODE_MINUTES = 30, CODE_TRIES = 5, CODE_SENDS_A_DAY = 5;
export function canSendCode(v, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const sends = v && v.day === day ? v.sends || 0 : 0;
  if (v && v.sentAt && now - v.sentAt < 60000) return { ok: false, wait: Math.ceil((60000 - (now - v.sentAt)) / 1000), why: 'minute' };
  if (sends >= CODE_SENDS_A_DAY) return { ok: false, why: 'day' };
  return { ok: true, day, sends };
}
