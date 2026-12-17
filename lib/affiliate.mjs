// Affiliate links: when a shopper goes to a shop from Shrewd and buys, the shop pays
// Shrewd a small commission through an affiliate network. The shopper pays the same
// price, and the order of shops is never affected (always cheapest first).
//
// Off unless set up in the server's environment variables:
//   AWIN_PUBLISHER_ID   your Awin publisher ID (a number)
//   AWIN_MERCHANTS      the shops you have joined on Awin, as  host=advertiserID  pairs,
//                       e.g. "argos.co.uk=1234, currys.co.uk=5678"
//   SKIMLINKS_ID        your Skimlinks site ID (e.g. 123456X1234567): covers thousands
//                       of other shops automatically
// A shop joined on Awin uses Awin; any other shop uses Skimlinks if it is set up;
// otherwise the plain link is used.

// Shrewd's own Awin account. Not secret (it appears in every Awin link), so it is the
// default; the environment variables above still override it.
export const DEFAULT_AWIN_PUBLISHER_ID = '3187122';
// Shops joined on Awin by hand. The daily sync (lib/awin.mjs) adds every newly approved
// shop automatically once AWIN_API_TOKEN is set.
export const DEFAULT_AWIN_MERCHANTS = 'tooled-up.com=496, tvcables.co.uk=851, fitnessoptions.co.uk=899, greatmagazines.co.uk=970, sportandleisureuk.com=1463, bakerross.co.uk=1902, simplyled.co.uk=5190, thetowelshop.co.uk=5611, lights4living.com=5723, simplysupplements.co.uk=5959, weirdfish.co.uk=6069, tweekscycles.com=6411, leisurelakesbikes.com=6914, flowerstation.co.uk=7004, lights.co.uk=7574, discountgolfstore.co.uk=10153, farah.co.uk=11558, originalpenguin.co.uk=11559, travisperkins.co.uk=16300, aosom.co.uk=17151, cutplasticsheeting.co.uk=44683, geekcrate.co.uk=44871, craftbuddyshop.com=45747, geepas.co.uk=46851, kokoso.co.uk=49101, mytoolshed.co.uk=49385, efans.co.uk=49655, uk.bookshop.org=62675, iherb.com=76738, socialstoriesclub.com=125422, dexam.co.uk=126129, pchub.uk=126641, artdiscount.co.uk=127133, exgpro.com=127231, elixirgardensupplies.co.uk=127489, thetinylux.com=127953, esrtech.com=128641';

// Filled in by the daily Awin sync: host -> advertiser ID for every joined programme.
let synced = new Map();
export function setSyncedMerchants(map) { synced = map instanceof Map ? map : new Map(); }
export function awinPublisher(env = process.env) {
  const p = String(env.AWIN_PUBLISHER_ID || DEFAULT_AWIN_PUBLISHER_ID).trim();
  return /^\d+$/.test(p) ? p : '';
}
// Every Awin shop we can link through: synced list, then hand list, then env overrides.
export function allMerchants(env = process.env) {
  const map = new Map(synced);
  for (const [h, id] of awinMerchants(DEFAULT_AWIN_MERCHANTS)) map.set(h, id);
  for (const [h, id] of awinMerchants(env.AWIN_MERCHANTS)) map.set(h, id);
  return map;
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

export function awinMerchants(text) {
  const map = new Map();
  for (const pair of String(text || '').split(/[,\n;]+/)) {
    const m = /^\s*(?:https?:\/\/)?(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})\/?\s*[=:]\s*(\d+)\s*$/i.exec(pair);
    if (m) map.set(m[1].toLowerCase(), m[2]);
  }
  return map;
}

function merchantFor(host, map) {
  // argos.co.uk also covers shop.argos.co.uk
  for (const [h, id] of map) if (host === h || host.endsWith('.' + h)) return id;
  return null;
}

export function affiliateOn(env = process.env) {
  return Boolean(awinPublisher(env) || env.SKIMLINKS_ID);
}

// Tracking for Awin reports: clickref says where on Shrewd the click came from
// (results, also, alert, deal, unlocked, pasted), clickref2 which search.
export function clickRefs(source, search) {
  const clean = (s, n) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n);
  return { source: clean(source, 20), search: clean(search, 50) };
}

export function isAwinShop(url, env = process.env) {
  return Boolean(awinPublisher(env) && merchantFor(hostOf(url), allMerchants(env)));
}

// The link to send the shopper to. Always the same product page in the end.
// ref: where the click came from; search: the search it came from (both for reports).
export function affiliateUrl(url, env = process.env, { ref = '', search = '' } = {}) {
  const u = String(url || '');
  if (!/^https:\/\//i.test(u)) return u;
  const host = hostOf(u);
  if (!host) return u;
  const c = clickRefs(ref, search);
  const pub = awinPublisher(env);
  if (pub) {
    const mid = merchantFor(host, allMerchants(env));
    if (mid) return `https://www.awin1.com/cread.php?awinmid=${mid}&awinaffid=${pub}${c.source ? `&clickref=${c.source}` : ''}${c.search ? `&clickref2=${c.search}` : ''}&ued=${encodeURIComponent(u)}`;
  }
  const skim = String(env.SKIMLINKS_ID || '').trim();
  const xc = [c.source, c.search].filter(Boolean).join('_').slice(0, 50);
  if (/^[0-9]+X[0-9]+$/i.test(skim)) return `https://go.skimresources.com/?id=${skim}${xc ? `&xcust=${xc}` : ''}&url=${encodeURIComponent(u)}`;
  return u;
}
