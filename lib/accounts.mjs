// User accounts: email and password, so search allowances and membership follow the
// person rather than the device or wifi. Stored through lib/store.mjs (see the warning
// there: on Render's free plan, without Upstash or a disk, accounts are lost on redeploy).
//
// Email addresses are verified with a 6-digit code when an email service is set up (see
// lib/email.mjs). Without one, and for accounts made before verification existed, every
// account counts as verified (acct.verified is only ever false while a code is awaited).
// Google and Microsoft sign-ins are verified by the provider. There is no
// "forgot password" email yet.
//
// Stored per account: id, email, a scrypt hash of the password with its own random salt,
// when it was created, search counts for the current day, week and month, and (for members)
// the Stripe subscription and customer ids.

import crypto from 'node:crypto';
import { planOf, weekOf } from './credits.mjs';
import { coinCredits, monthsStayed, WELCOME_GIFT, YEAR_GIFT } from './gold.mjs';
import { canSendCode, CODE_MINUTES, CODE_TRIES } from './watch-rules.mjs';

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

  async function signup(emailRaw, password, { verified = true } = {}) {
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
      ...(verified ? {} : { verified: false }),
    };
    await save(acct);
    await store.set(emailKey(email), acct.id);
    return { account: acct };
  }

  const isVerified = (acct) => Boolean(acct) && acct.verified !== false;
  const hasPassword = (acct) => Boolean(acct && acct.salt && acct.hash);
  const codeHash = (acct, code) => crypto.createHash('sha256').update(`${acct.id}:${String(code)}`).digest('hex');

  // A new 6-digit code (the old one stops working). Returns { code } or { error, wait }.
  async function newCode(acct, now = Date.now()) {
    const can = canSendCode(acct.verify, now);
    if (!can.ok) return { error: can.why === 'minute' ? `Please wait ${can.wait} seconds before asking for another code.` : 'You have asked for 5 codes today. Please try again tomorrow.', wait: can.wait || null };
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    acct.verify = { hash: codeHash(acct, code), exp: now + CODE_MINUTES * 60000, tries: 0, sentAt: now, day: can.day, sends: can.sends + 1 };
    await save(acct);
    return { code };
  }
  async function checkCode(acct, codeRaw, now = Date.now()) {
    if (isVerified(acct)) return { ok: true };
    const v = acct.verify;
    const code = String(codeRaw || '').replace(/\D/g, '');
    if (!v || !v.hash) return { error: 'Please ask for a new code.' };
    if (now > v.exp) return { error: 'That code has expired. Please ask for a new one.' };
    if ((v.tries || 0) >= CODE_TRIES) return { error: 'Too many wrong codes. Please ask for a new one.' };
    const want = Buffer.from(v.hash), got = Buffer.from(codeHash(acct, code));
    if (code.length !== 6 || !crypto.timingSafeEqual(want, got)) {
      v.tries = (v.tries || 0) + 1;
      await save(acct);
      return { error: v.tries >= CODE_TRIES ? 'Too many wrong codes. Please ask for a new one.' : 'That code is not right. Please check the latest email from us.' };
    }
    delete acct.verified;
    delete acct.verify;
    acct.verifiedAt = new Date(now).toISOString();
    await save(acct);
    return { ok: true };
  }

  // Google or Microsoft sign-in. Finds the account with this email or makes one (with no
  // password). trusted: the provider vouches for the address, so it may join an existing
  // password account; otherwise only an account already linked to this provider.
  async function oauthLogin(emailRaw, provider, { trusted = true } = {}) {
    const email = normaliseEmail(emailRaw);
    if (!email) return { error: 'no email' };
    const id = await store.get(emailKey(email));
    const found = id ? await get(id) : null;
    if (found) {
      const linked = Array.isArray(found.providers) && found.providers.includes(provider);
      if (!linked && !trusted) return { error: 'link' };
      if (!linked) found.providers = (Array.isArray(found.providers) ? found.providers : []).concat(provider);
      if (found.verified === false) { delete found.verified; delete found.verify; found.verifiedAt = new Date().toISOString(); }
      await save(found);
      return { account: found };
    }
    const acct = { id: crypto.randomBytes(12).toString('hex'), email, created: new Date().toISOString(), usage: {}, sub: null, cust: null, providers: [provider], verifiedAt: new Date().toISOString() };
    await save(acct);
    await store.set(emailKey(email), acct.id);
    return { account: acct, created: true };
  }

  async function setPriceEmails(acct, on) { acct.priceEmails = Boolean(on); await save(acct); }
  const priceEmailsOn = (acct) => Boolean(acct) && acct.priceEmails !== false;

  async function login(emailRaw, password) {
    const email = normaliseEmail(emailRaw);
    const id = email ? await store.get(emailKey(email)) : null;
    const acct = id ? await get(id) : null;
    if (!acct) {
      if (!dummy) dummy = await hashPassword('not-a-real-password');
      await checkPassword(password, dummy);
      return { error: 'That email or password is not right.' };
    }
    if (!hasPassword(acct)) {
      const via = (Array.isArray(acct.providers) && acct.providers[0]) || 'google';
      return { error: 'This account was made with ' + (via === 'microsoft' ? 'Microsoft' : 'Google') + '. Use the Continue with ' + (via === 'microsoft' ? 'Microsoft' : 'Google') + ' button.', oauth: via };
    }
    if (!(await checkPassword(password, acct))) return { error: 'That email or password is not right.' };
    return { account: acct };
  }

  // Change password: the current one must be right. Returns { error } or { ok: true }.
  async function changePassword(acct, current, next) {
    // An account made with Google or Microsoft has no password yet: it may set one.
    if (hasPassword(acct) && !(await checkPassword(current, acct))) return { error: 'Your current password is not right.', wrong: true };
    const bad = passwordProblem(next);
    if (bad) return { error: bad };
    if (hasPassword(acct) && String(next) === String(current)) return { error: 'Your new password must be different from your current one.' };
    Object.assign(acct, await hashPassword(next));
    acct.pwChanged = new Date().toISOString();
    await save(acct);
    return { ok: true };
  }

  async function remove(acct) {
    await store.del(emailKey(acct.email));
    await store.del(idKey(acct.id));
  }

  // planKind: 'lite', 'plus', 'pro' or 'gold' (goldSince: when this Gold membership began). Older memberships have none and count as Plus.
  async function linkSubscription(acct, sub, cust, planKind) {
    if (planKind === 'gold' && sub && (acct.sub !== sub || !acct.goldSince)) { acct.goldSince = Date.now(); acct.goldYears = 0; }
    if (planKind === 'gold' && sub && !acct.goldWelcome) { acct.goldWelcome = true; acct.packCredits = packCredits(acct) + WELCOME_GIFT; } // once for each account
    acct.sub = sub || null;
    acct.cust = cust || acct.cust || null;
    if (planKind) acct.planKind = planKind;
    await save(acct);
  }
  const planKindOf = (acct) => planOf(acct && acct.planKind);

  // Credits used this month and week, and searches today. Old periods are dropped as new ones start.
  function counts(acct, now = new Date()) {
    const u = acct.usage || {};
    const month = now.toISOString().slice(0, 7), day = now.toISOString().slice(0, 10);
    return { m: u.month === month ? u.m || 0 : 0, w: u.week === weekOf(now) ? u.w || 0 : 0, d: u.day === day ? u.d || 0 : 0 };
  }
  async function addSearch(acct, now = new Date()) { return spend(acct, { monthly: 1, pack: 0 }, now); }

  // Credits. usage.m and usage.w are this month's and week's credits used; packCredits are bought credits that
  // never expire. spend/refund take { monthly, pack } as worked out by splitCharge.
  const packCredits = (acct) => Math.max(0, Number(acct && acct.packCredits) || 0);
  async function spend(acct, { monthly = 0, pack = 0 }, now = new Date()) {
    const c = counts(acct, now);
    acct.usage = { month: now.toISOString().slice(0, 7), m: c.m + monthly, week: weekOf(now), w: c.w + monthly, day: now.toISOString().slice(0, 10), d: c.d + (monthly || pack ? 1 : 0) };
    acct.packCredits = Math.max(0, packCredits(acct) - pack);
    await save(acct);
  }
  async function refund(acct, { monthly = 0, pack = 0, month = null, week = null }, now = new Date()) {
    const c = counts(acct, now);
    // Credits only come back within the month (or week) they were taken from.
    const back = !month || month === now.toISOString().slice(0, 7) ? monthly : 0;
    const backW = !week || week === weekOf(now) ? monthly : 0;
    acct.usage = { month: now.toISOString().slice(0, 7), m: Math.max(0, c.m - back), week: weekOf(now), w: Math.max(0, c.w - backW), day: now.toISOString().slice(0, 10), d: Math.max(0, c.d - 1) };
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

  // The Gold coin of the day: one credit to keep, once a day, and more on every seventh.
  // Returns the credits added, or 0 if today's was already found.
  const huntBusy = new Set();
  async function claimCoin(acct, day) {
    if (acct.coinDay === day || huntBusy.has(acct.id)) return 0;
    huntBusy.add(acct.id);
    try {
      acct.coinDay = day; acct.coins = (acct.coins || 0) + 1;
      const add = coinCredits(acct.coins);
      acct.packCredits = packCredits(acct) + add;
      await save(acct);
      return add;
    } finally { huntBusy.delete(acct.id); }
  }
  // The gift for each full year on Gold. Returns the credits added, usually 0.
  async function yearGift(acct, now = Date.now()) {
    const due = Math.floor(monthsStayed(acct.goldSince, now) / 12) - (acct.goldYears || 0);
    if (due < 1 || huntBusy.has(acct.id)) return 0;
    huntBusy.add(acct.id);
    try {
      acct.goldYears = (acct.goldYears || 0) + due; acct.packCredits = packCredits(acct) + due * YEAR_GIFT;
      await save(acct);
      return due * YEAR_GIFT;
    } finally { huntBusy.delete(acct.id); }
  }
  // A Gold member's running total of how much the cheapest shops beat the next cheapest by.
  // Each search counts once; only a scrambled mark of it is kept.
  async function addBeat(acct, mark, pounds) {
    const b = acct.beat || { total: 0, n: 0, marks: [] };
    if (!(pounds > 0) || b.marks.includes(mark)) return false;
    acct.beat = { total: Math.round((b.total + pounds) * 100) / 100, n: b.n + 1, marks: [mark, ...b.marks].slice(0, 200) };
    await save(acct);
    return true;
  }

  // "Watch this price": a short list kept on the account. The price shown is the last one
  // we saw, refreshed for free whenever anyone searches the same thing again, and now and
  // then by the price-drop checker in server.mjs (which may email the account).
  const WATCH_MAX = 100; // the per-plan limits are checked in server.mjs (lib/watch-rules.mjs)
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
  // through it, both get bonus credits for that month, or that week on a free account
  // (capped each month, see BONUS_CAP).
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
  function bonusFor(acct, now = new Date(), period = 'month') {
    const b = acct.bonus || {};
    if (period === 'week') return b.week === weekOf(now) ? b.wn || 0 : 0;
    return b.month === now.toISOString().slice(0, 7) ? b.n || 0 : 0;
  }
  // Adds up to n bonus searches for this month, never above BONUS_CAP. Returns how many were added.
  async function addBonus(acct, n, now = new Date()) {
    const have = bonusFor(acct, now);
    const add = Math.max(0, Math.min(n, BONUS_CAP - have));
    if (add) { acct.bonus = { month: now.toISOString().slice(0, 7), n: have + add, week: weekOf(now), wn: bonusFor(acct, now, 'week') + add }; await save(acct); }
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

  return { get, isVerified, hasPassword, newCode, checkCode, oauthLogin, setPriceEmails, priceEmailsOn, save, spend, refund, addPack, packCredits, claimCoin, yearGift, addBeat, planKindOf, signup, changePassword, inviteCode, byInvite, bonusFor, addBonus, noteSeen, sawAny, countInvite, BONUS_CAP, login, remove, linkSubscription, counts, addSearch, watching, watch, unwatch, saveWatching };
}
