// The Gold membership's extras: more credits the longer someone stays, a gold coin hidden
// on the front page each day, rare colours to unlock, and gifts for joining and staying.
import { totalOf } from './delivery.mjs';
export const HUNT_SPOTS = 6; // the hiding places are in public/gold.js

// Today in the UK, so a new coin comes out at midnight here.
export const huntDay = (now = Date.now()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

// Which hiding place this person's coin is in today: different each day and for each person.
export function huntSpot(id, day, spots = HUNT_SPOTS) {
  let h = 2166136261;
  for (const c of `${id}|${day}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h % spots;
}

// Whole months since they joined.
export function monthsStayed(since, now = Date.now()) {
  if (!(since > 0) || now < since) return 0;
  const a = new Date(since), b = new Date(now);
  const m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  const last = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.max(0, m - (b.getUTCDate() < Math.min(a.getUTCDate(), last) ? 1 : 0));
}
// Extra credits a month for staying: 10 more each month, up to 40 more.
export const stayCredits = (since, now = Date.now(), { step = 10, most = 40 } = {}) => Math.min(most, monthsStayed(since, now) * step);

// Every seventh coin brings three more credits, so a card of seven is worth ten.
export const COIN_CARD = 7, CARD_BONUS = 3;
export const coinCredits = (coins) => (coins > 0 && coins % COIN_CARD === 0 ? 1 + CARD_BONUS : 1);

// Gifts, as credits that never expire: once on joining, then one for each full year.
export const WELCOME_GIFT = 10, YEAR_GIFT = 30;

// Rare colours for the Gold look, and the months it takes to unlock each.
export const RARE = { rose: 1, platinum: 3, diamond: 6 };
export const rareFor = (since, now = Date.now()) => Object.keys(RARE).filter((k) => monthsStayed(since, now) >= RARE[k]);

// How much the cheapest shop beat the next cheapest by, in pounds, for a member's running
// total. Only prices seen on the shops' own pages count, and a gap of half the price or
// more is left out, as it is more likely to be a different product than a bargain.
export function beatBy(result) {
  const g = result && result.groups && result.groups[0], [a, b] = (g && g.offers) || [];
  const seen = (o) => o && (o.check === 'confirmed' || o.check === 'updated');
  if (!seen(a) || !seen(b)) return 0;
  const gap = totalOf(b) - totalOf(a);
  return gap >= 0.01 && gap < totalOf(b) / 2 ? Math.round(gap * 100) / 100 : 0;
}
