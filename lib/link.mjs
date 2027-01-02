// "Paste a link": reads the product name from a shop's product page, so it can be
// searched like anything typed. Nothing here fetches; server.mjs does that safely.

import net from 'node:net';

// True for any address that is not on the public internet (loopback, private ranges,
// link-local, carrier NAT, multicast). Anything unparseable counts as private.
export function privateIp(ip) {
  const a = String(ip || '').toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(a)) {
    const [x, y] = a.split('.').map(Number);
    return x === 0 || x === 10 || x === 127 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254)
      || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 198 && (y === 18 || y === 19)) || x >= 224;
  }
  if (net.isIPv6(a)) return a === '::' || a === '::1' || /^(fc|fd|fe[89ab])/.test(a);
  return true;
}

const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

// A pasted product link, or null. Only https addresses.
export function pastedLink(text) {
  const t = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(t) && !/^www\.\S+\.\S+$/i.test(t)) return null;
  try {
    const u = new URL(/^www\./i.test(t) ? 'https://' + t : t.replace(/^http:/i, 'https:'));
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}

function shopWords(host) {
  const parts = String(host || '').toLowerCase().replace(/^www\./, '').split('.');
  return parts.filter((p) => p.length > 2 && !/^(co|com|uk|org|net|shop|store)$/.test(p));
}

// A tidy product name to show: "Buy EA Sports FC 27 - PS5 (PS5)" becomes "EA Sports FC 27 PS5".
export function tidyName(name) {
  let s = String(name || '').replace(/\s+/g, ' ').trim().replace(/^buy\s+(?=\S+\s+\S)/i, '');
  const end = s.match(/^(.*\S)\s*\(([^()]{2,24})\)$/); // the same word again in brackets at the end
  if (end && end[1].toLowerCase().includes(end[2].trim().toLowerCase())) s = end[1];
  return s.replace(/\s+[-–]\s+(PS[45]|Xbox(?: [\w|/ ]{1,20})?|Nintendo Switch(?: 2)?|PC)$/i, ' $1').trim();
}

// Removes the shop's name and common page-title junk.
export function cleanName(name, host = '') {
  let s = decode(name).replace(/\s+/g, ' ').trim();
  const words = shopWords(host);
  // "Product | Shop", "Product - Shop", "Shop: Product"
  const pieces = s.split(/\s+[|–—]\s+|\s+-\s+|\s*:\s+/);
  if (pieces.length > 1) {
    const isShop = (p) => { const l = p.toLowerCase().replace(/[^a-z0-9]/g, ''); return words.some((w) => l.includes(w) || w.includes(l)) || /^(buy|free delivery|shop online|official site|uk)$/i.test(p.trim()); };
    const keep = pieces.filter((p) => !isShop(p) && p.trim().length > 1);
    if (keep.length) s = keep.sort((a, b) => b.length - a.length)[0];
  }
  s = s.replace(/^\s*buy\s+/i, '')
    .replace(/\b(free (uk )?delivery|in stock|online|at the best price|best price)\b.*$/i, '')
    .replace(/\s+at\s+[A-Za-z][\w'& .]{1,30}$/i, '')
    .replace(/[|\-–—:,\s]+$/, '').trim();
  return s.slice(0, 120);
}

function jsonLdName(html) {
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const b of blocks) {
    let data;
    try { data = JSON.parse(b.replace(/^<script[^>]*>|<\/script>$/gi, '').trim()); } catch { continue; }
    const stack = [data];
    while (stack.length) {
      const x = stack.shift();
      if (!x || typeof x !== 'object') continue;
      if (Array.isArray(x)) { stack.push(...x); continue; }
      const type = [].concat(x['@type'] || []).join(' ');
      if (/Product/i.test(type) && typeof x.name === 'string' && x.name.trim()) return x.name;
      if (x['@graph']) stack.push(x['@graph']);
    }
  }
  return null;
}

const meta = (html, prop) => {
  const m = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i').exec(html);
  const c = m && /content=["']([^"']*)["']/i.exec(m[0]);
  return c ? c[1] : null;
};

// The product's name from its page: JSON-LD, then og:title, then <title>.
export function readProductName(html, url = '') {
  let host = '';
  try { host = new URL(url).hostname; } catch { /* ignore */ }
  const raw = jsonLdName(html) || meta(html, 'og:title') || (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1];
  const name = raw ? cleanName(raw, host) : '';
  if (name.length < 3 || /^(access denied|just a moment|attention required|page not found|404|robot|captcha)/i.test(name)) return null;
  return name;
}

// A shop name for display, from its address.
export function shopName(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    const w = h.split('.')[0];
    return w.charAt(0).toUpperCase() + w.slice(1);
  } catch { return 'This shop'; }
}
