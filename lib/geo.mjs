// Which country an IP address is in, from a free public-domain list (geo-whois-asn-country,
// CC0, installed from npm). Loaded once, the first time it is needed; about 4 MB in memory.
// IPv6 addresses are not looked up: the browser's language and the shopper's own choice
// cover those.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

let starts = null, ends = null, codes = null, names = null;

function load() {
  if (starts) return true;
  try {
    const require = createRequire(import.meta.url);
    const dir = require.resolve('@ip-location-db/geo-whois-asn-country/package.json').replace(/package\.json$/, '');
    const text = readFileSync(dir + 'geo-whois-asn-country-ipv4-num.csv', 'utf8');
    const lines = text.split('\n');
    starts = new Uint32Array(lines.length); ends = new Uint32Array(lines.length); codes = new Uint16Array(lines.length);
    const index = new Map(); names = [];
    let n = 0;
    for (const line of lines) {
      const a = line.split(',');
      if (a.length < 3) continue;
      const cc = a[2].trim();
      if (!index.has(cc)) { index.set(cc, names.length); names.push(cc); }
      starts[n] = Number(a[0]); ends[n] = Number(a[1]); codes[n] = index.get(cc); n++;
    }
    starts = starts.subarray(0, n); ends = ends.subarray(0, n); codes = codes.subarray(0, n);
    return true;
  } catch (e) {
    console.warn('country lookup unavailable:', e.message);
    starts = new Uint32Array(0); ends = new Uint32Array(0); codes = new Uint16Array(0); names = [];
    return false;
  }
}

export function countryOfIp(ip) {
  const m = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
  if (!m) return null;
  const n = ((+m[1]) * 16777216) + ((+m[2]) << 16 >>> 0) + ((+m[3]) << 8) + (+m[4]);
  load();
  let lo = 0, hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (n < starts[mid]) hi = mid - 1;
    else if (n > ends[mid]) lo = mid + 1;
    else return names[codes[mid]];
  }
  return null;
}

// "en-GB,en;q=0.9" -> "GB" (the first language that names a country).
export function countryOfLanguage(header) {
  for (const part of String(header || '').split(',')) {
    const m = /^\s*[a-z]{2,3}-([A-Za-z]{2})\b/.exec(part);
    if (m) return m[1].toUpperCase();
  }
  return null;
}
