// Credits: every search costs the credits of its level (lib/levels.mjs). A free account gets
// new credits every Monday (weekly, below). For members, each month brings the plan's credits; credit packs are bought once, never expire, and are only used
// after the month's credits have run out. All prices and amounts can be changed with
// environment variables.

const num = (env, k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Number(env[k]) : d);

export function buildCatalogue(env = process.env) {
  return {
    monthly: {
      visitor: num(env, 'VISITOR_CREDITS_PER_MONTH', 1),
      lite: num(env, 'LITE_CREDITS_PER_MONTH', 30),
      plus: num(env, 'PLUS_CREDITS_PER_MONTH', 120),
      pro: num(env, 'PRO_CREDITS_PER_MONTH', 200),
      gold: num(env, 'GOLD_CREDITS_PER_MONTH', 60),
    },
    weekly: { free: num(env, 'FREE_CREDITS_PER_WEEK', 5) }, // the owner asked for five a week on 28 December 2026
    plans: {
      lite: { id: 'lite', name: 'Lite', pricePence: num(env, 'LITE_PENCE', 299), credits: num(env, 'LITE_CREDITS_PER_MONTH', 30), openLevels: ['quick', 'standard'], cappedCredits: num(env, 'LITE_CAPPED_CREDITS', 60), recurring: true }, // openLevels: never use credits, so searches at them are unlimited; the credits are for deeper ones. Only while the owner's switch is on (unlimited below); while it is off, new members get cappedCredits for everything instead
      plus: { id: 'plus', name: 'Plus', pricePence: num(env, 'PLUS_PENCE', 499), credits: num(env, 'PLUS_CREDITS_PER_MONTH', 120), recurring: true },
      pro: { id: 'pro', name: 'Pro', pricePence: num(env, 'PRO_PENCE', 999), credits: num(env, 'PRO_CREDITS_PER_MONTH', 200), unlimited: env.PRO_UNLIMITED !== '0', cappedCredits: num(env, 'PRO_CREDITS_PER_MONTH', 200), recurring: true }, // unlimited searches at every level; PRO_UNLIMITED=0 goes back to monthly credits
      gold: { id: 'gold', name: 'Gold', pricePence: num(env, 'GOLD_PENCE', 499), credits: num(env, 'GOLD_CREDITS_PER_MONTH', 60), openLevels: ['quick', 'standard'], cappedCredits: num(env, 'GOLD_CAPPED_CREDITS', 80), gold: true, recurring: true }, // Lite, plus the Gold look, no adverts, the daily coin and more credits for staying (lib/gold.mjs)
    },
    packs: {
      pack30: { id: 'pack30', name: '30 credits', pricePence: num(env, 'PACK30_PENCE', 249), credits: num(env, 'PACK30_CREDITS', 30) },
      pack100: { id: 'pack100', name: '100 credits', pricePence: num(env, 'PACK100_PENCE', 699), credits: num(env, 'PACK100_CREDITS', 100) },
      pack300: { id: 'pack300', name: '300 credits', pricePence: num(env, 'PACK300_PENCE', 1799), credits: num(env, 'PACK300_CREDITS', 300) },
    },
  };
}

export const PLAN_KINDS = ['lite', 'plus', 'pro', 'gold'];
// What is on sale. Gold has its own switch (gold, or GOLD_ON=0); the others: only Lite unless the owner turns others back on (owner page, or PLANS_ON).
// Members on a plan that is off keep it. freeMonth: new members start free, for freeMonths
// (1 or 3). unlimited: Quick and Standard searches on Lite and Gold (and every search on
// Pro) use no credits. Off since 30 December 2026, because the owner does not want a heavy
// user to cost more than they pay: new members get cappedCredits a month instead, and
// anyone who joined with unlimited searches keeps them.
export function cleanSale(s, env = process.env) {
  const gold = Boolean(s && 'gold' in s ? s.gold : env.GOLD_ON !== '0');
  const plans = PLAN_KINDS.filter((k) => k !== 'gold' && (s && Array.isArray(s.plans) ? s.plans : String(env.PLANS_ON || 'lite').split(',').map((x) => x.trim())).includes(k));
  return { plans: (plans.length ? plans : ['lite']).concat(gold ? ['gold'] : []), gold, freeMonth: Boolean(s && 'freeMonth' in s ? s.freeMonth : env.FREE_MONTH !== '0'), freeMonths: Number(s && 'freeMonths' in s ? s.freeMonths : env.FREE_MONTHS) === 3 ? 3 : 1, unlimited: Boolean(s && 'unlimited' in s ? s.unlimited : env.PLANS_UNLIMITED === '1') };
}
// The monthly credits a plan comes with, for someone joining with or without unlimited searches.
export const creditsFor = (plan, unlimited) => (!unlimited && plan.cappedCredits ? plan.cappedCredits : plan.credits);
// The free start is for these; Gold is paid for from the first day.
export const startsFree = (kind) => kind !== 'gold';
// The Monday a week belongs to, such as "W2026-12-28": free accounts get new credits then.
export function weekOf(now = new Date()) {
  const d = new Date(now); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return 'W' + d.toISOString().slice(0, 10);
}
// The same day next month, or a few months on (or that month's last day), in milliseconds.
export function nextMonth(from = Date.now(), months = 1) {
  const d = new Date(from), day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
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
