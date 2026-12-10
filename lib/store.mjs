// A tiny key-value store for things that must outlast a single visit (user accounts).
//
// IMPORTANT for the owner: by default this keeps everything in one JSON file under data/.
// On Render's free plan the disk is wiped on every deploy and every restart, so accounts
// (and their search counts and membership links) are LOST each time the site redeploys.
// To keep them, do ONE of these:
//   1. Add a free Upstash Redis database (upstash.com) and set UPSTASH_REDIS_REST_URL and
//      UPSTASH_REDIS_REST_TOKEN in Render. This file then uses it automatically.
//   2. Attach a Render persistent disk (paid) and set STORE_FILE to a path on that disk.
// Members who lose their account can still get their membership back by logging in on the
// device they paid on: the membership is also kept in that browser's signed cookie.
//
// Every backend has the same three async methods, so a real database (Postgres via
// DATABASE_URL, for example) can be added later as one more backend without changing
// anything that uses the store:
//   get(key)          -> value or null
//   set(key, value)   -> stores any JSON value
//   del(key)          -> removes it

import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';

// Keeps everything in memory and writes it to one JSON file after each change.
// Fine for a few thousand accounts on one server; not for several servers at once.
export function fileStore(file) {
  mkdirSync(path.dirname(file), { recursive: true });
  let data = {};
  if (existsSync(file)) {
    try { data = JSON.parse(readFileSync(file, 'utf8')) || {}; } catch (err) {
      console.error(`store: could not read ${file} (${err.message}); starting empty.`);
    }
  }
  let timer = null;
  function flush() {
    timer = null;
    // Write to a temporary file then swap it in, so a crash never leaves half a file.
    const tmp = file + '.tmp';
    try {
      writeFileSync(tmp, JSON.stringify(data));
      renameSync(tmp, file);
    } catch (err) { console.error('store: write failed:', err.message); }
  }
  const later = () => { if (!timer) timer = setTimeout(flush, 200); };
  process.once('exit', () => { if (timer) { clearTimeout(timer); flush(); } });
  const copy = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  return {
    kind: 'file',
    persistent: false,
    async get(key) { return copy(data[key]); },
    async set(key, value) { data[key] = copy(value); later(); },
    async del(key) { delete data[key]; later(); },
    flush,
  };
}

// Upstash Redis over its REST API, using plain fetch (no SDK). Values are stored as JSON text.
export function upstashStore(url, token) {
  const base = url.replace(/\/+$/, '');
  async function call(cmd) {
    const r = await fetch(base, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(8000),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.error) throw new Error(`Upstash: ${body.error || r.status}`);
    return body.result;
  }
  return {
    kind: 'upstash',
    persistent: true,
    async get(key) {
      const v = await call(['GET', key]);
      if (v == null) return null;
      try { return JSON.parse(v); } catch { return null; }
    },
    async set(key, value) { await call(['SET', key, JSON.stringify(value)]); },
    async del(key) { await call(['DEL', key]); },
  };
}

// For tests: nothing is written anywhere.
export function memoryStore() {
  const m = new Map();
  return {
    kind: 'memory',
    persistent: false,
    async get(key) { return m.has(key) ? JSON.parse(m.get(key)) : null; },
    async set(key, value) { m.set(key, JSON.stringify(value)); },
    async del(key) { m.delete(key); },
  };
}

// Picks a backend from the environment.
export function createStore(env, dataDir) {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return upstashStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN);
  }
  const s = fileStore(env.STORE_FILE || path.join(dataDir, 'store.json'));
  if (env.STORE_FILE) s.persistent = true; // the owner has pointed it at a lasting disk
  return s;
}
