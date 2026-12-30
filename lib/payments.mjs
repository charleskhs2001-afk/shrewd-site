// Payments through Stripe Checkout, called over Stripe's REST API (no SDK to install).
// Nothing is stored on this server: what a visitor has paid for is read back from Stripe
// using the checkout session ids kept in their signed cookie.

const API = 'https://api.stripe.com/v1/';
const chunk = (s, n) => (String(s || '').match(new RegExp(`.{1,${n}}`, 'gs')) || []);

// kind: 'unlock' (the £2 unlock), 'lite', 'plus', 'pro' or 'gold' (monthly plans; the old 'subscription'
// is Plus), 'pack30', 'pack100', 'pack300' (one-off credit packs, credited to an account),
// or 'look' (the Gold look for the site, one payment).
export function createPayments({ secretKey, fake = false, siteName, unlockPence, subscriptionPence, catalogue = null }) {
  const enabled = Boolean(secretKey);
  const fakeSessions = new Map();

  async function stripe(method, path, params) {
    const res = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: params ? new URLSearchParams(params) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `Stripe error ${res.status}`);
    return body;
  }

  function unlockMetadata(offer, query) {
    const meta = {
      kind: 'unlock',
      q: String(query || '').slice(0, 200),
      offer_id: offer.id,
      retailer: offer.retailer.slice(0, 200),
      title: offer.title.slice(0, 450),
      price: String(offer.price),
      // What the visitor was shown when they paid: the evidence for price-promise claims.
      price_shown_at: new Date(offer.shownAt || Date.now()).toISOString(),
      price_check: String(offer.check || 'listed'),
      image: String(offer.image || '').slice(0, 450),
    };
    chunk(offer.url, 450).slice(0, 6).forEach((part, i) => { meta[`url_${i}`] = part; });
    return meta;
  }

  const plans = (catalogue && catalogue.plans) || {};
  const packs = (catalogue && catalogue.packs) || {};
  const isSub = (k) => k === 'subscription' || Boolean(plans[k]);

  // amountPence: the unlock price worked out on the server for this offer (lib/unlock-price.mjs).
  async function createCheckout({ kind, offer, query, successUrl, cancelUrl, accountId = null, amountPence = null, freeUntil = null, freeMonths = 1, capped = false }) {
    if (kind === 'subscription' && plans.plus) kind = 'plus';
    if (kind !== 'unlock' && kind !== 'subscription' && kind !== 'look' && !plans[kind] && !packs[kind]) throw new Error('UNKNOWN_KIND');
    const metadata = kind === 'unlock' ? { ...unlockMetadata(offer, query), ...(amountPence ? { unlock_pence: String(amountPence) } : {}) } : { kind, q: String(query || '').slice(0, 200) };
    if (accountId) metadata.uid = String(accountId);
    if (packs[kind]) metadata.credits = String(packs[kind].credits);
    if (freeUntil && plans[kind]) { metadata.free_until = String(freeUntil); metadata.free_months = String(freeMonths); }
    if (capped && plans[kind]) metadata.capped = '1'; // joined while unlimited searches were off

    if (!enabled && fake) {
      const id = `fake_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      fakeSessions.set(id, {
        id, paid: true, kind, metadata,
        subscription: isSub(kind) ? `fakesub_${id}` : null,
        customer: null,
      });
      return { id, url: successUrl.replace('{CHECKOUT_SESSION_ID}', id) };
    }
    if (!enabled) throw new Error('PAYMENTS_NOT_CONFIGURED');

    const params = {
      mode: isSub(kind) ? 'subscription' : 'payment',
      success_url: successUrl,
      cancel_url: cancelUrl,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'gbp',
    };
    if (plans[kind]) {
      params['line_items[0][price_data][unit_amount]'] = String(plans[kind].pricePence);
      params['line_items[0][price_data][recurring][interval]'] = 'month';
      params['line_items[0][price_data][product_data][name]'] = `${siteName} ${plans[kind].name}: ${plans[kind].unlimited && !capped ? 'unlimited searches' : plans[kind].openLevels && !capped ? `unlimited Quick and Standard searches, ${plans[kind].credits} credits a month for deeper ones` : `${(capped && plans[kind].cappedCredits) || plans[kind].credits} credits a month`}, every lowest price unlocked${plans[kind].gold ? ', the Gold look, no adverts' : ''}`;
    } else if (kind === 'subscription') {
      params['line_items[0][price_data][unit_amount]'] = String(subscriptionPence);
      params['line_items[0][price_data][recurring][interval]'] = 'month';
      params['line_items[0][price_data][product_data][name]'] = `${siteName} membership: every lowest price unlocked`;
    } else if (packs[kind]) {
      params['line_items[0][price_data][unit_amount]'] = String(packs[kind].pricePence);
      params['line_items[0][price_data][product_data][name]'] = `${siteName}: ${packs[kind].credits} search credits`;
    } else if (kind === 'look') {
      if (!(amountPence > 0)) throw new Error('NO_PRICE');
      params['line_items[0][price_data][unit_amount]'] = String(amountPence);
      params['line_items[0][price_data][product_data][name]'] = `${siteName}: Gold look`;
    } else {
      params['line_items[0][price_data][unit_amount]'] = String(amountPence || unlockPence);
      params['line_items[0][price_data][product_data][name]'] = `${siteName}: unlock one lowest price`;
    }
    if (metadata.free_until) { // a free start: the card is taken now and charged after it
      const day = new Date(Number(freeUntil)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
      params['subscription_data[trial_end]'] = String(Math.floor(freeUntil / 1000));
      params.payment_method_collection = 'always';
      params['custom_text[submit][message]'] = `Free until ${day}. Then £${(plans[kind].pricePence / 100).toFixed(2)} a month until you cancel. Cancel online at any time.`;
    }
    for (const [k, v] of Object.entries(metadata)) params[`metadata[${k}]`] = v;

    const s = await stripe('POST', 'checkout/sessions', params);
    return { id: s.id, url: s.url };
  }

  const paidSessions = new Map(); // paid sessions never change, so cache them for good

  async function getSession(id) {
    if (fakeSessions.has(id)) return fakeSessions.get(id);
    if (!enabled || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return null;
    if (paidSessions.has(id)) return paidSessions.get(id);
    const s = await stripe('GET', `checkout/sessions/${id}`);
    const session = {
      id: s.id,
      paid: s.status === 'complete' && (s.payment_status === 'paid' || s.payment_status === 'no_payment_required'),
      kind: s.metadata?.kind || (s.mode === 'subscription' ? 'subscription' : 'unlock'),
      metadata: s.metadata || {},
      subscription: typeof s.subscription === 'string' ? s.subscription : s.subscription?.id || null,
      customer: typeof s.customer === 'string' ? s.customer : s.customer?.id || null,
    };
    if (session.paid) paidSessions.set(id, session);
    return session;
  }

  const subCache = new Map(); // subscription id -> { active, at }

  async function subscriptionActive(id) {
    if (!id) return false;
    if (id.startsWith('fakesub_')) return fake && !enabled;
    if (!enabled || !/^sub_[A-Za-z0-9]+$/.test(id)) return false;
    const hit = subCache.get(id);
    if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.active;
    try {
      const s = await stripe('GET', `subscriptions/${id}`);
      const active = s.status === 'active' || s.status === 'trialing';
      subCache.set(id, { active, at: Date.now() });
      return active;
    } catch {
      return hit ? hit.active : false;
    }
  }

  async function portalUrl(customer, returnUrl) {
    if (!enabled || !customer) return null;
    const s = await stripe('POST', 'billing_portal/sessions', { customer, return_url: returnUrl });
    return s.url;
  }

  // Rebuild what was bought from the details saved with the payment.
  function snapshot(session) {
    const m = session.metadata || {};
    let url = '';
    for (let i = 0; i < 6 && m[`url_${i}`]; i++) url += m[`url_${i}`];
    return {
      id: m.offer_id,
      retailer: m.retailer,
      title: m.title,
      price: Number(m.price),
      url,
      image: m.image || null,
      query: m.q || '',
      paidPence: m.unlock_pence ? Number(m.unlock_pence) : null,
    };
  }

  return { enabled, fake: !enabled && fake, createCheckout, getSession, subscriptionActive, portalUrl, snapshot };
}
