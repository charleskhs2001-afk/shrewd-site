// Credits: every search costs the credits of its level (lib/levels.mjs). Each month brings
// a plan's monthly credits; credit packs are bought once, never expire, and are only used
// after the month's credits have run out. All prices and amounts can be changed with
// environment variables.

const num = (env, k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Number(env[k]) : d);

export function buildCatalogue(env = process.env) {
  return {
    monthly: {
      visitor: num(env, 'VISITOR_CREDITS_PER_MONTH', 1),
      free: num(env, 'FREE_CREDITS_PER_MONTH', 5),
      lite: num(env, 'LITE_CREDITS_PER_MONTH', 30),
      plus: num(env, 'PLUS_CREDITS_PER_MONTH', 120),
      pro: num(env, 'PRO_CREDITS_PER_MONTH', 200),
    },
    plans: {
      lite: { id: 'lite', name: 'Lite', pricePence: num(env, 'LITE_PENCE', 299), credits: num(env, 'LITE_CREDITS_PER_MONTH', 30), ...(env.LITE_UNLIMITED !== '0' ? { openLevels: ['quick', 'standard'] } : {}), recurring: true }, // openLevels: never use credits, so searches at them are unlimited; the credits are for deeper ones. LITE_UNLIMITED=0 turns it off
      plus: { id: 'plus', name: 'Plus', pricePence: num(env, 'PLUS_PENCE', 499), credits: num(env, 'PLUS_CREDITS_PER_MONTH', 120), recurring: true },
      pro: { id: 'pro', name: 'Pro', pricePence: num(env, 'PRO_PENCE', 999), credits: num(env, 'PRO_CREDITS_PER_MONTH', 200), unlimited: env.PRO_UNLIMITED !== '0', recurring: true }, // unlimited searches at every level; PRO_UNLIMITED=0 goes back to monthly credits
    },
    packs: {
      pack30: { id: 'pack30', name: '30 credits', pricePence: num(env, 'PACK30_PENCE', 249), credits: num(env, 'PACK30_CREDITS', 30) },
      pack100: { id: 'pack100', name: '100 credits', pricePence: num(env, 'PACK100_PENCE', 699), credits: num(env, 'PACK100_CREDITS', 100) },
      pack300: { id: 'pack300', name: '300 credits', pricePence: num(env, 'PACK300_PENCE', 1799), credits: num(env, 'PACK300_CREDITS', 300) },
    },
  };
}

export const PLAN_KINDS = ['lite', 'plus', 'pro'];
// What is on sale. Only Lite unless the owner turns others back on (owner page, or PLANS_ON).
// Members on a plan that is off keep it. freeMonth: new members get their first month free.
export function cleanSale(s, env = process.env) {
  const plans = PLAN_KINDS.filter((k) => (s && Array.isArray(s.plans) ? s.plans : String(env.PLANS_ON || 'lite').split(',').map((x) => x.trim())).includes(k));
  return { plans: plans.length ? plans : ['lite'], freeMonth: Boolean(s && 'freeMonth' in s ? s.freeMonth : env.FREE_MONTH !== '0') };
}
// The same day next month (or that month's last day), as a time in milliseconds.
export function nextMonth(from = Date.now()) {
  const d = new Date(from), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}
// Which plan a saved membership is. Ones bought before plans had names count as Plus.
export const planOf = (k) => (PLAN_KINDS.includes(k) ? k : 'plus');
export const PACK_KINDS = ['pack30', 'pack100', 'pack300'];

// Takes `cost` credits: this month's first, then bought ones. Returns what came from each,
// or { ok: false } with how many are needed and held when there are not enough.
export function splitCharge(cost, monthlyLeft, packLeft) {
  const m = Math.max(0, monthlyLeft || 0), p = Math.max(0, packLeft || 0);
  if (cost <= 0) return { ok: true, monthly: 0, pack: 0 };
  if (m + p < cost) return { ok: false, need: cost, have: m + p };
  const monthly = Math.min(cost, m);
  return { ok: true, monthly, pack: cost - monthly };
}
