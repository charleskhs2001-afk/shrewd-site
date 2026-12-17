// Exchange rates into pounds, from the European Central Bank's free daily reference rates.
// Only used to turn a saving in another currency into pounds, to pick the unlock price.
// Rates are fetched at most twice a day; with none known, toPounds returns null and the
// caller shows the cheapest shop free rather than guess.
const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const REFRESH_MS = 12 * 3600 * 1000;
let perEuro = null, fetchedAt = 0, loading = null;

export function parseEcb(xml) {
  const out = { EUR: 1 };
  for (const m of String(xml).matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) out[m[1]] = Number(m[2]);
  return out.GBP ? out : null;
}

export function setRatesForTests(rates) { perEuro = rates; fetchedAt = rates ? Date.now() : 0; }

export function refreshRates({ fetchImpl = globalThis.fetch } = {}) {
  if (loading || Date.now() - fetchedAt < REFRESH_MS) return loading || Promise.resolve(perEuro);
  loading = fetchImpl(ECB_URL, { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.text() : null))
    .then((t) => { const p = t && parseEcb(t); if (p) { perEuro = p; fetchedAt = Date.now(); } return perEuro; })
    .catch(() => perEuro)
    .finally(() => { loading = null; });
  return loading;
}

// amount in `currency` -> pounds, or null if that currency's rate is unknown.
export function toPounds(amount, currency) {
  if (currency === 'GBP') return amount;
  if (!perEuro || !perEuro[currency]) return null;
  return (amount / perEuro[currency]) * perEuro.GBP;
}
