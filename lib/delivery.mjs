// Delivery costs. Shops are ranked by what the shopper actually pays: the item's price
// plus delivery, where the delivery cost is known. A cheap item with dear delivery is
// not the cheapest. When the cost is not known, the item price alone is used and the
// page says delivery is not included.

const round2 = (n) => Math.round(n * 100) / 100;
const MAX_DELIVERY = 60; // anything above this is almost certainly a misread

// Reads a delivery cost in pounds from a short note such as "Free delivery",
// "+£3.95 delivery", "Delivery £4.99" or "Free delivery over £50".
// Returns 0 for free, a number for a charge, or null when it cannot tell.
export function deliveryFromNote(note, price = null) {
  const t = String(note || '').toLowerCase().replace(/,/g, '');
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

function clean(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= MAX_DELIVERY ? round2(n) : null;
}

// A number given directly (from the search model or the shop's page), checked for sense.
export function deliveryValue(v) {
  if (v === null || v === undefined || v === '') return null;
  return clean(String(v).replace(/[£\s]/g, ''));
}

// What the shopper pays: price plus delivery when known.
export function totalOf(o) {
  const d = typeof o.deliveryCost === 'number' ? o.deliveryCost : 0;
  return round2((o.price || 0) + d);
}

export function byTotal(a, b) {
  return totalOf(a) - totalOf(b) || (a.price || 0) - (b.price || 0);
}
