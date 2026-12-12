// User accounts: email and password, so search allowances and membership follow the
// person rather than the device or wifi. Stored through lib/store.mjs (see the warning
// there: on Render's free plan, without Upstash or a disk, accounts are lost on redeploy).
//
// There is no email service, so email addresses are NOT verified and there is no
// "forgot password" email. Anyone could sign up with an address that is not theirs; the
// account only holds search counts and a membership link, nothing sensitive.
//
// Stored per account: id, email, a scrypt hash of the password with its own random salt,
// when it was created, search counts for the current day and month, and (for members)
// the Stripe subscription and customer ids.

import crypto from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password).normalize('NFKC'), salt, KEYLEN, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt);
  return { salt: salt.toString('base64'), hash: hash.toString('base64') };
}

export async function checkPassword(password, rec) {
  if (!rec || !rec.salt || !rec.hash) return false;
  const want = Buffer.from(rec.hash, 'base64');
  const got = await scrypt(password, Buffer.from(rec.salt, 'base64'));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export function normaliseEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

export function passwordProblem(p) {
  const s = String(p || '');
  if (s.length < 8) return 'Please choose a password of at least 8 characters.';
  if (s.length > 200) return 'That password is too long.';
  return null;
}

// Hash used when the email is unknown, so a wrong email takes as long as a wrong password
// (otherwise timing would reveal which emails have accounts).
let dummy = null;

export function createAccounts(store) {
  const idKey = (id) => `acct:${id}`;
  const emailKey = (email) => `acct-email:${email}`;

  async function get(id) {
    if (!id || !/^[a-f0-9]{24}$/.test(id)) return null;
    return store.get(idKey(id));
  }
  const save = (acct) => store.set(idKey(acct.id), acct);

  async function signup(emailRaw, password) {
    const email = normaliseEmail(emailRaw);
    if (!email) return { error: 'Please enter a valid email address.' };
    const bad = passwordProblem(password);
    if (bad) return { error: bad };
    if (await store.get(emailKey(email))) return { error: 'There is already an account with that email. Please log in.', exists: true };
    const acct = {
      id: crypto.randomBytes(12).toString('hex'),
      email,
      ...(await hashPassword(password)),
      created: new Date().toISOString(),
      usage: {},
      sub: null,
      cust: null,
    };
    await save(acct);
    await store.set(emailKey(email), acct.id);
    return { account: acct };
  }

  async function login(emailRaw, password) {
    const email = normaliseEmail(emailRaw);
    const id = email ? await store.get(emailKey(email)) : null;
    const acct = id ? await get(id) : null;
    if (!acct) {
      if (!dummy) dummy = await hashPassword('not-a-real-password');
      await checkPassword(password, dummy);
      return { error: 'That email or password is not right.' };
    }
    if (!(await checkPassword(password, acct))) return { error: 'That email or password is not right.' };
    return { account: acct };
  }

  // Change password: the current one must be right. Returns { error } or { ok: true }.
  async function changePassword(acct, current, next) {
    if (!(await checkPassword(current, acct))) return { error: 'Your current password is not right.', wrong: true };
    const bad = passwordProblem(next);
    if (bad) return { error: bad };
    if (String(next) === String(current)) return { error: 'Your new password must be different from your current one.' };
    Object.assign(acct, await hashPassword(next));
    acct.pwChanged = new Date().toISOString();
    await save(acct);
    return { ok: true };
  }

  async function remove(acct) {
    await store.del(emailKey(acct.email));
    await store.del(idKey(acct.id));
  }

  // planKind: 'plus' or 'pro'. Older memberships have none and count as Plus.
  async function linkSubscription(acct, sub, cust, planKind) {
    acct.sub = sub || null;
    acct.cust = cust || acct.cust || null;
    if (planKind) acct.planKind = planKind;
    await save(acct);
  }
  const planKindOf = (acct) => (acct && acct.planKind === 'pro' ? 'pro' : 'plus');

  // Search counts for this day and month. Old periods are dropped as new ones start.
  function counts(acct, now = new Date()) {
    const u = acct.usage || {};
    const month = now.toISOString().slice(0, 7), day = now.toISOString().slice(0, 10);
    return { m: u.month === month ? u.m || 0 : 0, d: u.day === day ? u.d || 0 : 0 };
  }
  async function addSearch(acct, now = new Date()) { return spend(acct, { monthly: 1, pack: 0 }, now); }

  // Credits. usage.m is this month's credits used; packCredits are bought credits that
  // never expire. spend/refund take { monthly, pack } as worked out by splitCharge.
  const packCredits = (acct) => Math.max(0, Number(acct && acct.packCredits) || 0);
  async function spend(acct, { monthly = 0, pack = 0 }, now = new Date()) {
    const c = counts(acct, now);
    acct.usage = { month: now.toISOString().slice(0, 7), m: c.m + monthly, day: now.toISOString().slice(0, 10), d: c.d + (monthly || pack ? 1 : 0) };
    acct.packCredits = Math.max(0, packCredits(acct) - pack);
    await save(acct);
  }
  async function refund(acct, { monthly = 0, pack = 0, month = null }, now = new Date()) {
    const c = counts(acct, now);
    // Monthly credits only come back within the month they were taken from.
    const back = !month || month === now.toISOString().slice(0, 7) ? monthly : 0;
    acct.usage = { month: now.toISOString().slice(0, 7), m: Math.max(0, c.m - back), day: now.toISOString().slice(0, 10), d: Math.max(0, c.d - 1) };
    acct.packCredits = packCredits(acct) + pack;
    await save(acct);
  }
  // Adds a bought pack once per payment: the payment id is remembered in the store, so
  // refreshing the return page can never add the same pack twice.
  const packBusy = new Set();
  async function addPack(acct, credits, paymentId) {
    const k = `pack-paid:${paymentId}`;
    if (packBusy.has(k)) return false; // two refreshes at the same moment
    packBusy.add(k);
    try {
      if (await store.get(k)) return false;
      // Marker first (so a second request sees it), but taken back if the account
      // cannot be saved, so a refresh can still add the credits.
      await store.set(k, { acct: acct.id, credits, at: new Date().toISOString() });
      const before = packCredits(acct);
      acct.packCredits = before + credits;
      try { await save(acct); } catch (err) {
        acct.packCredits = before;
        await store.del(k).catch(() => {});
        throw err;
      }
      return true;
    } finally { packBusy.delete(k); }
  }

  // "Watch this price": a short list kept on the account. No emails are sent and no
  // searches are re-run to check it; the price shown is the last one we saw, which is
  // refreshed for free whenever anyone searches the same thing again.
  const WATCH_MAX = 30;
  const watching = (acct) => (Array.isArray(acct.watch) ? acct.watch : []);
  async function watch(acct, item) {
    const list = watching(acct).filter((w) => !(w.q === item.q && w.key === item.key));
    list.unshift(item);
    acct.watch = list.slice(0, WATCH_MAX);
    await save(acct);
    return acct.watch;
  }
  async function unwatch(acct, q, key) {
    acct.watch = watching(acct).filter((w) => !(w.q === q && w.key === key));
    await save(acct);
    return acct.watch;
  }
  async function saveWatching(acct, list) { acct.watch = list; await save(acct); }

  // Invite friends: each account has a short invite code. When someone new signs up
  // through it, both get bonus searches for that month (capped, see BONUS_CAP).
  const BONUS_CAP = 10;
  const refKey = (code) => `ref:${code}`;
  async function inviteCode(acct) {
    if (acct.ref) return acct.ref;
    for (let i = 0; i < 5; i++) {
      const code = crypto.randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 7);
      if (await store.get(refKey(code))) continue;
      acct.ref = code;
      await store.set(refKey(code), acct.id);
      await save(acct);
      return code;
    }
    return null;
  }
  async function byInvite(code) {
    if (!/^[A-Za-z0-9]{7}$/.test(String(code || ''))) return null;
    const id = await store.get(refKey(code));
    return id ? get(id) : null;
  }
  function bonusFor(acct, now = new Date()) {
    const b = acct.bonus || {};
    return b.month === now.toISOString().slice(0, 7) ? b.n || 0 : 0;
  }
  // Adds up to n bonus searches for this month, never above BONUS_CAP. Returns how many were added.
  async function addBonus(acct, n, now = new Date()) {
    const have = bonusFor(acct, now);
    const add = Math.max(0, Math.min(n, BONUS_CAP - have));
    if (add) { acct.bonus = { month: now.toISOString().slice(0, 7), n: have + add }; await save(acct); }
    return add;
  }
  // One-way hashes of the connections and devices this account has used, so an invite
  // cannot be used by the same person on the same device or connection.
  async function noteSeen(acct, hashes) {
    const seen = Array.isArray(acct.seen) ? acct.seen : [];
    const next = hashes.filter(Boolean).concat(seen.filter((h) => !hashes.includes(h))).slice(0, 20);
    if (JSON.stringify(next) !== JSON.stringify(seen)) { acct.seen = next; await save(acct); }
  }
  const sawAny = (acct, hashes) => Array.isArray(acct.seen) && hashes.some((h) => h && acct.seen.includes(h));
  async function countInvite(acct) { acct.invited = (acct.invited || 0) + 1; await save(acct); }

  return { get, spend, refund, addPack, packCredits, planKindOf, signup, changePassword, inviteCode, byInvite, bonusFor, addBonus, noteSeen, sawAny, countInvite, BONUS_CAP, login, remove, linkSubscription, counts, addSearch, watching, watch, unwatch, saveWatching };
}
