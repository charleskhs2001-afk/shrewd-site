// Decides what a visitor is allowed to see. The lowest price in each comparison is
// locked: its price is sent, but the retailer, title and link never leave the server
// until that visitor has paid. Blurring in the page is decoration only.

import { groupAttrs } from './attributes.mjs';
import { vagueCheck } from './vague.mjs';
import { unlockPence, unlockRule } from './unlock-price.mjs';
import { affiliateUrl, affiliateOn } from './affiliate.mjs';
import { totalOf } from './delivery.mjs';
import { toPounds } from './fx.mjs';
import { nearSizes, withoutSize } from './wear.mjs';

const round2 = (n) => Math.round(n * 100) / 100;
const dc = (o) => (typeof o.deliveryCost === 'number' ? o.deliveryCost : null);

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
    const saving = second ? round2(totalOf(second) - totalOf(first)) : 0;
    const inPounds = second ? toPounds(saving, currency) : null;
    const pence = !second ? null
      : inPounds !== null ? unlockPence(Math.round(inPounds * 100) / 100, env)
      : (first.price > 0 && saving / first.price >= 0.05 ? unlockRule(env).minPence : null);
    const worthLocking = pence !== null;

    const offers = g.offers.map((o, i) => {
      const locked = i === 0 && worthLocking && !access.subscriber && !access.unlocked.has(o.id);
      if (locked) {
        return { id: o.id, locked: true, lowest: true, price: o.price, deliveryCost: dc(o), total: totalOf(o), saving, unlockPrice: pence / 100, tier: o.tier, check: o.check, listedPrice: o.listedPrice, ...sizeOf(o), image: `/api/img/${encodeURIComponent(o.id)}` };
      }
      return {
        id: o.id,
        locked: false,
        lowest: i === 0 && saving >= 0.01, // only a claim worth making when it beats another retailer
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
