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

  async function remove(acct) {
    await store.del(emailKey(acct.email));
    await store.del(idKey(acct.id));
  }

  async function linkSubscription(acct, sub, cust) {
    acct.sub = sub || null;
    acct.cust = cust || acct.cust || null;
    await save(acct);
  }

  // Search counts for this day and month. Old periods are dropped as new ones start.
  function counts(acct, now = new Date()) {
    const u = acct.usage || {};
    const month = now.toISOString().slice(0, 7), day = now.toISOString().slice(0, 10);
    return { m: u.month === month ? u.m || 0 : 0, d: u.day === day ? u.d || 0 : 0 };
  }
  async function addSearch(acct, now = new Date()) {
    const c = counts(acct, now);
    acct.usage = { month: now.toISOString().slice(0, 7), m: c.m + 1, day: now.toISOString().slice(0, 10), d: c.d + 1 };
    await save(acct);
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

  return { get, signup, login, remove, linkSubscription, counts, addSearch, watching, watch, unwatch, saveWatching };
}
