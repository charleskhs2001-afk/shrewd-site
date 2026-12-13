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
  return Boolean((env.AWIN_PUBLISHER_ID && env.AWIN_MERCHANTS) || env.SKIMLINKS_ID);
}

// The link to send the shopper to. Always the same product page in the end.
export function affiliateUrl(url, env = process.env, { ref = '' } = {}) {
  const u = String(url || '');
  if (!/^https:\/\//i.test(u)) return u;
  const host = hostOf(u);
  if (!host) return u;
  const pub = String(env.AWIN_PUBLISHER_ID || '').trim();
  if (/^\d+$/.test(pub)) {
    const mid = merchantFor(host, awinMerchants(env.AWIN_MERCHANTS));
    if (mid) return `https://www.awin1.com/cread.php?awinmid=${mid}&awinaffid=${pub}${ref ? `&clickref=${encodeURIComponent(ref)}` : ''}&ued=${encodeURIComponent(u)}`;
  }
  const skim = String(env.SKIMLINKS_ID || '').trim();
  if (/^[0-9]+X[0-9]+$/i.test(skim)) return `https://go.skimresources.com/?id=${skim}${ref ? `&xcust=${encodeURIComponent(ref)}` : ''}&url=${encodeURIComponent(u)}`;
  return u;
}
