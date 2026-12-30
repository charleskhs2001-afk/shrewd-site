// Decides what a visitor is allowed to see. The lowest price in each comparison is
// locked: its price is sent, but the retailer, title and link never leave the server
// until that visitor has paid. Blurring in the page is decoration only.

import { groupAttrs } from './attributes.mjs';
import { vagueCheck } from './vague.mjs';
import { unlockPence, unlockRule } from './unlock-price.mjs';
import { affiliateUrl, affiliateOn } from './affiliate.mjs';
import { totalOf, gapOf } from './delivery.mjs';
import { toPounds } from './fx.mjs';
import { nearSizes, withoutSize } from './wear.mjs';

const round2 = (n) => Math.round(n * 100) / 100;
const dc = (o) => (typeof o.deliveryCost === 'number' ? o.deliveryCost : null);

// The saving Shrewd may claim between the cheapest shop and the next one. A big gap usually
// means other shops at about the same price were missed, or the next price is out of date
// (FC 27 at £27.99 next to £58.85, when others had it at £29.99), so it is only claimed when
// both prices were read on the shops' own pages, and never when it is over a third.
const seen = (o) => o.check === 'confirmed' || o.check === 'updated';
export function fairSaving(first, second) {
  if (!first || !second) return 0;
  const gap = gapOf(first, second), next = totalOf(first) + gap, part = next > 0 ? gap / next : 1;
  return gap > 0 && (part < 0.2 || (part < 0.35 && seen(first) && seen(second))) ? gap : 0;
}
// What the cheapest shop of a comparison costs to unlock, in pence, or null when it is shown
// free. The page and the checkout both use this, so nobody is charged a price they were not
// shown. With no saving to claim, it is the lowest unlock price.
export function unlockCost(offers, currency = 'GBP', env = process.env) {
  const [first, second] = offers;
  if (!second) return null;
  const gap = gapOf(first, second), inPounds = toPounds(gap, currency);
  const pence = inPounds !== null ? unlockPence(round2(inPounds), env) : (first.price > 0 && gap / first.price >= 0.05 ? unlockRule(env).minPence : null);
  return pence !== null && !fairSaving(first, second) ? unlockRule(env).minPence : pence;
}

// access: { subscriber: boolean, unlocked: Set<string> of offer ids }
// The cheapest shop is only locked when the saving is worth paying for: see
// lib/unlock-price.mjs (a saving under £1, or one shop alone, is shown free).
export function present(result, access, { env = process.env, market = null, source = 'results' } = {}) {
  const search = result.query || '';
  // Unlocking is always paid in pounds, so a saving in another currency is turned into
  // pounds first. If that currency's rate is unknown, the lowest unlock price is charged.
  const currency = (market && market.currency) || 'GBP';
  // Whether the size typed was seen in stock at that shop (true), or the shop did not say.
  const sizeOf = (o) => (result.size ? { sizeOk: o.sizeOk === true } : {});
  const groups = result.groups.map((g) => {
    const [first, second] = g.offers;
    const gap = second ? gapOf(first, second) : 0;
    const saving = fairSaving(first, second); // 0 when it is too big to be sure of
    const pence = unlockCost(g.offers, currency, env);
    const worthLocking = pence !== null;

    const offers = g.offers.map((o, i) => {
      const locked = i === 0 && worthLocking && !access.subscriber && !access.unlocked.has(o.id);
      if (locked) {
        return { id: o.id, locked: true, lowest: true, price: o.price, deliveryCost: dc(o), total: totalOf(o), saving, unlockPrice: pence / 100, tier: o.tier, check: o.check, listedPrice: o.listedPrice, ...sizeOf(o), image: `/api/img/${encodeURIComponent(o.id)}` };
      }
      return {
        id: o.id,
        locked: false,
        lowest: i === 0 && gap >= 0.01, // only a claim worth making when it beats another retailer
        retailer: o.retailer,
        tier: o.tier,
        company: o.company,
        check: o.check,
        listedPrice: o.listedPrice,
        title: o.title,
        price: o.price,
        url: affiliateUrl(o.url, env, { ref: source, search }),
        image: o.image,
        logo: o.logo,
        delivery: o.delivery,
        deliveryCost: dc(o),
        total: totalOf(o),
        more: i ? gapOf(first, o) : 0, // how much dearer than the cheapest
        wasPrice: o.wasPrice || null,
        lowStock: Boolean(o.lowStock),
        ...sizeOf(o),
      };
    });

    // The heading must never be the locked shop's own wording. The live price check can
    // change which shop is cheapest after the heading was chosen, so decide it here.
    const headline = (t) => String(t || '').split(' | ')[0].trim();
    let label = g.label;
    if (offers[0].locked) {
      const others = g.offers.slice(1).map((o) => headline(o.title)).filter(Boolean);
      label = others.length
        ? others.sort((a, b) => a.length - b.length)[Math.floor((others.length - 1) / 2)]
        : `Lowest price found for “${result.query}”`;
    }

    return {
      key: g.key,
      label,
      size: g.size,
      retailers: g.offers.length,
      from: totalOf(g.offers[0]),
      saving,
      delivered: typeof g.offers[0].deliveryCost === 'number',
      // Generic values read from every offer's title (incl. the locked one), never the title itself.
      attrs: groupAttrs(g.offers.map((o) => o.title).concat(g.label)),
      offers,
    };
  });

  // Older cached results have no planner verdict: use the free local check.
  const vg = typeof result.vague === 'boolean' ? { vague: result.vague, suggestions: result.suggestions || [] } : vagueCheck(result.query);
  return {
    query: result.query,
    country: (market && market.country) || result.country || 'GB',
    currency: (market && market.currency) || result.currency || 'GBP',
    exact: result.exact,
    closestOnly: result.closestOnly,
    listingsSeen: result.listingsSeen,
    sourceStats: result.sourceStats,
    refinements: result.refinements || [],
    vague: Boolean(vg.vague),
    compared: result.compared || null,
    suggestions: (vg.suggestions || []).slice(0, 6),
    choices: result.choices || [],
    ...(result.size ? { size: result.size.label, sizeAbout: result.size.about || null, sizeOut: (result.sizeOutAt || []).length, sizeNear: nearSizes(result.size), sizeless: withoutSize(result.query) } : {}),
    fetchedAt: result.checkedAt || result.fetchedAt,
    alsoAt: (result.alsoAt || []).slice(0, 8).map((a) => ({ ...a, url: affiliateUrl(a.url, env, { ref: source === 'results' ? 'also' : source + '-also', search }) })),
    affiliate: affiliateOn(env),
    groups,
  };
}
