// What one unlock costs: a share of the saving it reveals, so small savings cost little.
//
// Rule (all in pence, every number can be changed by environment variable):
//   saving = second-cheapest priced shop minus the cheapest, for that one product
//   if saving < UNLOCK_FREE_UNDER_PENCE (default 100, i.e. £1), or only one shop has a
//     price, the cheapest shop is not locked at all: it is shown free
//   otherwise take UNLOCK_PERCENT (default 10) of the saving, rounded UP to a whole penny,
//   then rounded UP to the next price ending in 9p (80p -> 89p, 79p stays 79p,
//   £1.50 -> £1.59), then kept between UNLOCK_MIN_PENCE (49p) and UNLOCK_MAX_PENCE (£2.00).
// Examples: save £3 -> 49p (30p, raised to the minimum); save £8 -> 89p; save £15 -> £1.59;
// save £46 -> £2.00 (the cap).

const num = (env, k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Number(env[k]) : d);

export function unlockRule(env = process.env) {
  return {
    percent: num(env, 'UNLOCK_PERCENT', 10),
    minPence: Math.round(num(env, 'UNLOCK_MIN_PENCE', 49)),
    maxPence: Math.round(num(env, 'UNLOCK_MAX_PENCE', 200)),
    freeUnderPence: Math.round(num(env, 'UNLOCK_FREE_UNDER_PENCE', 100)),
  };
}

// saving in pounds. Returns the price in pence, or null when the cheapest shop is free to see.
export function unlockPence(saving, env = process.env) {
  const r = unlockRule(env);
  const s = Math.round(Number(saving) * 100);
  if (!Number.isFinite(s) || s <= 0 || s < r.freeUnderPence) return null;
  let p = Math.ceil((s * r.percent) / 100 - 1e-9);
  if (p % 10 !== 9) p = p - (p % 10) + 9;
  return Math.max(r.minPence, Math.min(r.maxPence, p));
}
