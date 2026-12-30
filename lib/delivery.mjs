// Delivery costs. Shops are ranked by what the shopper actually pays: the item's price
// plus delivery, where the delivery cost is known. A cheap item with dear delivery is
// not the cheapest. When the cost is not known, the item price alone is used and the
// page says delivery is not included.

const round2 = (n) => Math.round(n * 100) / 100;
const MAX_DELIVERY = 60; // anything above this is almost certainly a misread

// Reads a delivery cost in pounds from a short note such as "Free delivery",
// "+£3.95 delivery", "Delivery £4.99" or "Free delivery over £50".
// Returns 0 for free, a number for a charge, or null when it cannot tell.
import { currencyMarks } from './markets.mjs';

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Another currency's note rewritten in the pound form the patterns below read:
// "4,99 € Versand" -> "£4.99 versand", "Shipping: $5" -> "shipping: £5".
function asPounds(text, currency) {
  if (!currency || currency === 'GBP') return text;
  const marks = currencyMarks(currency).map((m) => esc(m.toLowerCase())).sort((a, b) => b.length - a.length).join('|');
  return text
    .replace(/versandkostenfrei|livraison gratuite|env[ií]o gratis|spedizione gratuita|gratis verzending|送料無料/g, 'free delivery')
    .replace(/versand(?:kosten)?|livraison|env[ií]o|spedizione|verzending|frakt|porto|送料/g, 'delivery')
    .replace(/(\d+),(\d{1,2})(?!\d)/g, '$1.$2')
    .replace(new RegExp(`(\\d+(?:\\.\\d{1,2})?)\\s*(?:${marks})`, 'g'), '£$1')
    .replace(new RegExp(`(?:${marks})\\s*(?=\\d)`, 'g'), '£');
}

export function deliveryFromNote(note, price = null, currency = 'GBP') {
  const cap = currency === 'GBP' ? MAX_DELIVERY : Math.max(MAX_DELIVERY, (price || 0) * 0.5);
  const clean = (v) => cleanCap(v, cap);
  const t = asPounds(String(note || '').toLowerCase(), currency).replace(/,/g, '');
  if (!t.trim()) return null;
  const over = /(?:free|£0(?:\.00)?)[^.]*?(?:over|above|orders of|spend(?:ing)?|when you spend|on orders over)\s*£\s*(\d+(?:\.\d+)?)/.exec(t);
  if (over) {
    if (price != null && price >= Number(over[1])) return 0;
    const charge = /£\s*(\d+(?:\.\d{1,2})?)\s*(?:delivery|shipping|postage|p&p)|(?:delivery|shipping|postage|p&p)\s*(?:is|costs?|from|:)?\s*£\s*(\d+(?:\.\d{1,2})?)/.exec(t.replace(over[0], ''));
    return charge ? clean(charge[1] || charge[2]) : null;
  }
  if (/\b(free|no)\s+(standard\s+|uk\s+|home\s+)?(delivery|shipping|postage|p&p)\b|\b(delivery|shipping|postage)\s*(is\s*)?(free|£0(\.00)?)\b|free of charge/.test(t)) return 0;
  const m = /£\s*(\d+(?:\.\d{1,2})?)/.exec(t);
  if (m && /delivery|shipping|postage|p&p|\+/.test(t)) return clean(m[1]);
  return null;
}

function cleanCap(v, cap = MAX_DELIVERY) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= cap ? round2(n) : null;
}

// A number given directly (from the search model or the shop's page), checked for sense.
export function deliveryValue(v, currency = 'GBP', price = null) {
  if (v === null || v === undefined || v === '') return null;
  const cap = currency === 'GBP' ? MAX_DELIVERY : Math.max(MAX_DELIVERY, (price || 0) * 0.5);
  return cleanCap(String(v).replace(/[^\d.]/g, ''), cap);
}

// What the shopper pays: price plus delivery when known.
export function totalOf(o) {
  const d = typeof o.deliveryCost === 'number' ? o.deliveryCost : 0;
  return round2((o.price || 0) + d);
}

// How much dearer b is than a. When only one of them says what delivery costs, adding it to
// that side alone would make the gap look bigger than it is, so the smaller of the two gaps
// (with and without delivery) is used, and never less than nothing.
export function gapOf(a, b) {
  const items = round2((b.price || 0) - (a.price || 0)), totals = round2(totalOf(b) - totalOf(a));
  const known = (o) => typeof o.deliveryCost === 'number';
  if (known(a) === known(b)) return totals;
  return Math.max(0, Math.min(items, totals));
}

export function byTotal(a, b) {
  return totalOf(a) - totalOf(b) || (a.price || 0) - (b.price || 0);
}
