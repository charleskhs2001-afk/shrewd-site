// Search levels: how hard one search looks, and how many credits it costs. Defined in one
// place; every number can be changed with an environment variable, for example
// LEVEL_DEEP_CREDITS=10 or LEVEL_WIDE_MAX_SEARCHES=12.
//
// Each level is: credits charged, the hard cap on paid web searches for the whole search,
// how many shops with prices count as "enough" to stop early, the model that gathers
// offers, an optional model that checks the gathered offers, and the wave plan:
//   open:       web searches allowed for the first, whole-web lookup
//   lookups:    how many lookups run side by side at the category's big shops
//   lookupUses: web searches each of those lookups may use
//   together:   run every lookup at the same time (faster). Searches left over are only used
//               when too few shops turn up, so a second go never holds up a good result
//   specialist: web searches for the planner's specialist shops (niche items only)

const GATHER = 'claude-haiku-5-5';

const BASE = [
  { name: 'quick', label: 'Quick', credits: 1, maxSearches: 2, enough: 4, open: 1, lookups: 1, lookupUses: 1, together: true, specialist: 0, checkModel: null,
    description: 'A fast look across the web and the main shops for this item.' },
  { name: 'standard', label: 'Standard', credits: 2, maxSearches: 5, enough: 4, open: 1, lookups: 2, lookupUses: 1, together: true, specialist: 1, checkModel: null,
    description: 'The whole web, then the big shops for this kind of item.' },
  { name: 'wide', label: 'Wide', credits: 4, maxSearches: 10, enough: 6, open: 2, lookups: 3, lookupUses: 2, specialist: 2, checkModel: null,
    description: 'More shops, including specialists, for more prices.' },
  { name: 'deep', label: 'Deep', credits: 8, maxSearches: 15, enough: 8, open: 3, lookups: 3, lookupUses: 3, specialist: 3, checkModel: 'claude-sonnet-5-5',
    description: 'A wide search, then every offer is double-checked for the right product.' },
  { name: 'ultimate', label: 'Ultimate', credits: 15, maxSearches: 25, enough: 10, open: 4, lookups: 4, lookupUses: 4, specialist: 5, checkModel: 'claude-opus-5-5',
    description: 'Our widest search, checked by our most careful reviewer.' },
];

const num = (env, k, d) => (env[k] !== undefined && env[k] !== '' && Number.isFinite(Number(env[k])) ? Number(env[k]) : d);

export function buildLevels(env = process.env) {
  return BASE.map((b) => {
    const P = `LEVEL_${b.name.toUpperCase()}_`;
    return {
      ...b,
      credits: Math.max(0, Math.round(num(env, P + 'CREDITS', b.credits))),
      maxSearches: Math.max(1, Math.round(num(env, P + 'MAX_SEARCHES', b.maxSearches))),
      enough: Math.max(1, Math.round(num(env, P + 'ENOUGH', b.enough))),
      model: env[P + 'MODEL'] || env.CLAUDE_MODEL || GATHER,
      checkModel: env[P + 'CHECK_MODEL'] !== undefined ? (env[P + 'CHECK_MODEL'] || null) : b.checkModel,
    };
  });
}

export const LEVELS = buildLevels();
export const DEFAULT_LEVEL = 'standard';
export const VISITOR_LEVEL = 'quick';

export function levelByName(name, levels = LEVELS) {
  const n = String(name || '').toLowerCase();
  return levels.find((l) => l.name === n) || null;
}

// What the browser is told about each level.
export const publicLevels = (levels = LEVELS) => levels.map((l) => ({ name: l.name, label: l.label, credits: l.credits, description: l.description, checked: Boolean(l.checkModel) }));
