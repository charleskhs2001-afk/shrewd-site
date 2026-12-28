// Turns what a shopper typed into one cache key, so that "AirPods", "airpods",
// "Air Pods", "airpod" and "AirPods!" all share one search (and one payment to the
// price source). Close misspellings of a recent search ("aripods") also reuse it,
// but numbers must match exactly, so "iPhone 15" never reuses "iPhone 16".

import { wornSize } from './wear.mjs';

const words = (q) =>
  String(q || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '') // "men's" = "mens"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(singular);

// Plurals: "pods" -> "pod", "watches" -> "watch", "boxes" -> "box", "glasses" -> "glass",
// but leave short words, numbers and "ss" endings ("glass") alone.
function singular(w) {
  if (w.length <= 3 || /\d/.test(w)) return w;
  if (/(ss|x|ch|sh)es$/.test(w) && w.length >= 5) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
  return w;
}

// Word order and spaces do not matter: "pro airpods" = "air pods pro".
// A clothes or shoe size is kept apart at the end ("_uk9p5"), so "Jordan 1 size 11" and
// "Jordan 11 size 1" are different searches.
export function queryKey(q) {
  const size = wornSize(q);
  const base = words(size ? size.rest : q).sort().join('').slice(0, 120);
  return size && base ? `${base}_${size.unit}${size.value}`.toLowerCase().replace(/\./g, 'p') : base;
}
// What a near spelling must never change: the size, and men's or women's.
const fixed = (k) => (k.split('_')[1] || '') + (/women|lady|ladie/.test(k) ? '|w' : /men/.test(k) ? '|m' : '');

const digits = (k) => (k.match(/\d+/g) || []).join(',');

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  // Edit distance where a swapped pair of letters ("aripods") counts as one slip.
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

// The known key a misspelt one most likely meant, or null.
export function closestKey(key, known) {
  if (key.length < 5) return null; // too short to guess safely
  const max = key.length < 10 ? 1 : 2;
  let found = null, bestD = max + 1;
  for (const k of known) {
    if (digits(k) !== digits(key) || fixed(k) !== fixed(key)) continue;
    const d = distance(key, k, max);
    if (d < bestD) { bestD = d; found = k; }
  }
  return bestD <= max ? found : null;
}
