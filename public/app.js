const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
// Shop prices show in the shopper's own currency. Plans and credits stay in pounds.
let shopFmt = gbp;
function setCurrency(code) {
  try { shopFmt = code && code !== 'GBP' ? new Intl.NumberFormat(navigator.language || 'en-GB', { style: 'currency', currency: code }) : gbp; } catch { shopFmt = gbp; }
}
const money = (n) => shopFmt.format(n);
// A country the shopper picked themselves beats the one guessed from their connection.
const COUNTRY_KEY = 'shrewd-country';
const chosenCountry = () => { try { return localStorage.getItem(COUNTRY_KEY) || ''; } catch { return ''; } };
// A link with ?country=XX (from a price-drop email or the account page) sets the country.
try { const c = new URLSearchParams(location.search).get('country'); if (c && /^[A-Za-z]{2}$/.test(c)) localStorage.setItem(COUNTRY_KEY, c.toUpperCase()); } catch { /* private mode */ }
// Where the visitor came from (price-alert email, deals page, shared link), for the
// affiliate reports. Sent with the first search only.
let landingSrc = (() => { try { const v = new URLSearchParams(location.search).get('src'); return /^(alert|deal|share)$/.test(v || '') ? v : ''; } catch { return ''; } })();
const countryParam = () => (chosenCountry() ? `&country=${encodeURIComponent(chosenCountry())}` : '');
const abroadName = () => (state.config && state.config.market && !state.config.market.home ? state.config.market.name : '');
const COUNTRIES = ['GB','IE','US','CA','AU','NZ','DE','FR','ES','IT','NL','BE','AT','CH','SE','NO','DK','FI','PL','PT','CZ','GR','IN','JP','KR','SG','HK','AE','SA','ZA','NG','KE','BR','MX','AR','CL','CO','MY','PH','TH','ID','TR','IL'];
const shortMoney = (n) => (Number.isInteger(n) ? `£${n}` : n > 0 && n < 1 ? `${Math.round(n * 100)}p` : gbp.format(n));
const when = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// query: what is being shown now. base: the search the shopper started from, before any
// narrowing, so they can always go back to it.
const state = { config: null, query: '', base: '', data: null, view: { sort: 'match', maxPrice: '', minPrice: '', f: {} } };

// ---------- recent searches (this device only) ----------
const RECENT_KEY = 'recentSearches';
function readRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; }
}
function rememberSearch(q) {
  try {
    const list = [q, ...readRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch { /* storage unavailable: not worth bothering the shopper about */ }
  renderRecent();
}
function renderRecent() {
  const list = readRecent();
  const el = $('#recent');
  el.hidden = !list.length;
  el.innerHTML = list.length
    ? `<span>Recent:</span> ${list.map((q) => `<button type="button" class="chip chip-light" data-search="${esc(q)}">${esc(q)}</button>`).join(' ')}
       <button type="button" class="text-link" id="clearRecent">Clear</button>`
    : '';
}

// ---------- popular searches (made by several different people; free to show) ----------
function renderPopular(list) {
  const el = $('#popular');
  if (!el) return;
  const mine = readRecent().map((q) => q.toLowerCase());
  const show = (list || []).filter((q) => mine.indexOf(q) < 0).slice(0, 6);
  el.hidden = !show.length;
  el.innerHTML = show.length
    ? `<span>Popular now:</span> ${show.map((q) => `<button type="button" class="chip chip-light" data-search="${esc(q)}">${esc(q)}</button>`).join(' ')}`
    : '';
}
// Products anyone can tap and see real results for, free (lib/picks.mjs).
function loadPicks() {
  const el = $('#picks');
  if (!el) return;
  fetch(`/api/picks?x=1${countryParam()}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const list = (d && d.picks) || [];
    el.hidden = !list.length;
    el.innerHTML = list.length ? `<span>Try one, no login needed</span>${list.map((p) => `<button type="button" class="chip" data-search="${esc(p.q)}">${esc(p.name)}${p.from ? ` <small>from ${shortMoney(p.from)}</small>` : ''}</button>`).join('')}` : '';
  }).catch(() => {});
}
// Suggestions as you type: your recent searches first, then what other people searched.
let suggestPool = [];
fetch(`/api/popular?n=30${countryParam()}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && d.searches) suggestPool = d.searches; }).catch(() => {});
let suggestAt = -1;
function suggestions(text) {
  const words = String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || text.trim().length < 2) return [];
  const seen = {};
  return readRecent().concat(suggestPool).filter((q) => {
    const l = String(q).toLowerCase();
    if (seen[l] || l === text.trim().toLowerCase()) return false;
    seen[l] = 1;
    return words.every((w) => l.indexOf(w) !== -1);
  }).slice(0, 6);
}
function showSuggest() {
  const input = $('#q'), box = $('#suggest');
  if (!input || !box) return;
  const list = suggestions(input.value);
  suggestAt = -1;
  box.innerHTML = list.map((q, i) => `<li role="option" id="sg${i}" aria-selected="false" data-suggest="${esc(q)}">${esc(q)}</li>`).join('');
  box.hidden = !list.length;
  input.setAttribute('aria-expanded', String(list.length > 0));
  input.removeAttribute('aria-activedescendant');
}
function hideSuggest() {
  const input = $('#q'), box = $('#suggest');
  if (box) box.hidden = true;
  if (input) { input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
}
function pickSuggest(q) {
  const input = $('#q');
  hideSuggest();
  if (input) input.value = q;
  search(q);
}
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'q') showSuggest(); });
document.addEventListener('keydown', (e) => {
  if (!e.target || e.target.id !== 'q') return;
  const box = $('#suggest');
  if (!box || box.hidden) return;
  const items = box.querySelectorAll('li');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    let next = suggestAt + (e.key === 'ArrowDown' ? 1 : -1);
    if (next >= items.length) next = -1;
    if (next < -1) next = items.length - 1;
    suggestAt = next;
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === suggestAt)));
    if (suggestAt >= 0) e.target.setAttribute('aria-activedescendant', 'sg' + suggestAt); else e.target.removeAttribute('aria-activedescendant');
  } else if (e.key === 'Enter' && suggestAt >= 0) {
    e.preventDefault();
    pickSuggest(items[suggestAt].dataset.suggest);
  } else if (e.key === 'Escape') hideSuggest();
});
document.addEventListener('mousedown', (e) => {
  const li = e.target.closest && e.target.closest('[data-suggest]');
  if (li) { e.preventDefault(); pickSuggest(li.dataset.suggest); return; }
  if (!e.target.closest || !e.target.closest('#searchForm')) hideSuggest();
});
document.addEventListener('focusout', (e) => { if (e.target && e.target.id === 'q') setTimeout(hideSuggest, 150); });
document.addEventListener('submit', () => hideSuggest(), true);

function loadPopular() {
  fetch(`/api/popular?n=8${countryParam()}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) renderPopular(d.searches); }).catch(() => {});
}

// ---------- watch this price (needs a free account; no emails, nothing re-searched) ----------
async function watchPrice(key, btn) {
  if (!state.config || !state.config.account) {
    needAccount('signup', 'Create a free account to watch this price. It takes 10 seconds.', () => watchPrice(key, btn));
    return;
  }
  btn.disabled = true;
  try {
    const res = await fetch(`/api/account/watch?x=1${countryParam()}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: state.query, key }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast(d.error || 'That did not work. Please try again.'); return; }
    btn.classList.add('is-on');
    btn.setAttribute('aria-pressed', 'true');
    btn.querySelector('span').textContent = 'Watching';
    toast('Watching. See it any time on your account page.');
  } catch {
    toast('That did not work. Please try again.');
  } finally {
    btn.disabled = false;
  }
}

async function api(path, options) {
  // Patient with weak devices and patchy connections: each request gives up after 25
  // seconds instead of hanging, and a failed one is tried again, up to 7 times (about a
  // minute and a half in all), before saying the site cannot be reached.
  let res;
  for (let tryNo = 0; ; tryNo++) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 25000) : null;
    try {
      res = await fetch(path, ctl ? Object.assign({}, options, { signal: ctl.signal }) : options);
      if (res.status >= 502 && res.status <= 504 && tryNo < 6) throw new Error('waking');
      break;
    } catch (err) {
      if (tryNo >= 6) throw new Error('We could not reach Shrewd. Please check your internet and try again in a minute.');
      await new Promise((r) => setTimeout(r, Math.min(15000, 2000 * (tryNo + 1))));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    err.limit = Boolean(body.limit);
    err.signup = Boolean(body.signup);
    err.body = body;
    throw err;
  }
  return body;
}

// ---------- banner and toast ----------
function banner(text) {
  const el = $('#banner');
  el.textContent = text || '';
  el.hidden = !text;
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { el.hidden = true; }, 250);
  }, 2600);
}

// ---------- sharing: the phone's own share sheet where there is one, otherwise copy ----------
async function share({ title, text, url }) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url ? `${text} ${url}` : text);
    toast('Copied. Paste it wherever you like.');
  } catch {
    toast('Copy the address from your browser to share.');
  }
}

// ---------- the list: "Christmas list" from November to Christmas Day, "list" otherwise ----------
const XMAS_SEASON = (() => { const d = new Date(); return d.getMonth() === 10 || (d.getMonth() === 11 && d.getDate() <= 25); })();
const LIST_NAME = XMAS_SEASON ? 'Christmas list' : 'list';
for (const el of document.querySelectorAll('[data-list-name]')) el.textContent = XMAS_SEASON ? 'Christmas list' : 'list';
for (const el of document.querySelectorAll('[data-list-name-the]')) el.textContent = XMAS_SEASON ? 'the Christmas list' : 'My list';
for (const el of document.querySelectorAll('[data-list-label]')) el.setAttribute('aria-label', el.dataset.listLabel.replace('%s', LIST_NAME));
for (const el of document.querySelectorAll('[data-xmas-only]')) el.hidden = !XMAS_SEASON;
// (kept on this device only)
const LIST_KEY = 'christmasList';
function readList() {
  try { return JSON.parse(localStorage.getItem(LIST_KEY)) || []; } catch { return []; }
}
function writeList(list) {
  try { localStorage.setItem(LIST_KEY, JSON.stringify(list)); } catch { toast('Your browser is not letting us save the list.'); }
  renderListCount();
  if (!$('#listDrawer').hidden) renderListDrawer();
}
const listHas = (key) => readList().some((x) => x.key === key);

function toggleList(key, btn) {
  const list = readList();
  const i = list.findIndex((x) => x.key === key);
  if (i >= 0) {
    list.splice(i, 1);
    writeList(list);
    toast('Removed from your list.');
  } else {
    const g = state.data && state.data.groups.find((x) => x.key === key);
    if (!g) return;
    const first = g.offers[0];
    list.push({
      key,
      label: g.label,
      price: g.from,
      shops: g.retailers,
      image: (g.offers.find((o) => !o.locked && o.image) || {}).image || null,
      shop: first.locked ? null : first.retailer,
      url: first.locked ? null : first.url,
      query: state.query,
      added: Date.now(),
    });
    writeList(list);
    toast(`Added to your ${LIST_NAME}.`);
  }
  if (btn) {
    const on = listHas(key);
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.querySelector('span').textContent = on ? 'On your list' : 'Add to list';
  }
}

function renderListCount() {
  const n = readList().length;
  document.querySelectorAll('[data-list-count]').forEach((el) => {
    el.textContent = n;
    el.classList.toggle('has-items', n > 0);
  });
}

function renderListDrawer() {
  const list = readList();
  const body = $('#listBody');
  if (!list.length) {
    body.innerHTML = `
      <div class="list-empty">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M12 9v11.5M3.5 13h17M12 9c-1.6-3.6-6-4.2-6-1.6C6 9 9.5 9 12 9zm0 0c1.6-3.6 6-4.2 6-1.6C18 9 14.5 9 12 9z"/></svg>
        <p><strong>Your list is empty.</strong></p>
        <p class="muted">Search for a gift and tap "Add to list". We keep the lowest price and add up your total.</p>
      </div>`;
    return;
  }
  const total = list.reduce((n, x) => n + x.price, 0);
  body.innerHTML = `
    <ul class="list-items">
      ${list.map((x) => `
        <li class="list-item">
          ${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="list-noimg" aria-hidden="true"></span>'}
          <div class="list-info">
            <p class="list-name">${esc(x.label)}</p>
            <p class="list-meta">${x.shop ? `Cheapest at ${esc(x.shop)}` : 'Cheapest shop locked'} · ${x.shops} ${x.shops === 1 ? 'shop' : 'shops'} compared</p>
            <div class="list-acts">
              ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer">Go to ${esc(x.shop)}</a>` : ''}
              <button type="button" class="text-link" data-search="${esc(x.query)}" data-close-list>Check price again</button>
              <button type="button" class="text-link" data-remove-list="${esc(x.key)}">Remove</button>
            </div>
          </div>
          <p class="list-price">${money(x.price)}</p>
        </li>`).join('')}
    </ul>
    <div class="list-total">
      <span>Total at the lowest prices</span>
      <strong>${money(total)}</strong>
    </div>
    <p class="list-note">Prices as they were when you added each gift. Tap "Check price again" for today's price.</p>
    <div class="list-foot">
      <button type="button" class="btn btn-light" id="shareList">Share my list</button>
      <button type="button" class="text-link" id="clearList">Clear list</button>
    </div>`;
}

let listReturnFocus = null;
function openList() {
  listReturnFocus = document.activeElement;
  renderListDrawer();
  $('#listBackdrop').hidden = false;
  $('#listDrawer').hidden = false;
  document.body.classList.add('no-scroll');
  requestAnimationFrame(() => {
    $('#listDrawer').classList.add('open');
    $('#listBackdrop').classList.add('open');
    $('#closeList').focus();
  });
}
function closeList() {
  $('#listDrawer').classList.remove('open');
  $('#listBackdrop').classList.remove('open');
  document.body.classList.remove('no-scroll');
  setTimeout(() => { $('#listDrawer').hidden = true; $('#listBackdrop').hidden = true; }, 250);
  if (listReturnFocus && listReturnFocus.focus) listReturnFocus.focus();
}

function shareList() {
  const list = readList();
  const lines = list.map((x) => `- ${x.label}: ${money(x.price)}${x.shop ? ` at ${x.shop}` : ''}`);
  const total = list.reduce((n, x) => n + x.price, 0);
  share({
    title: `My ${LIST_NAME}`,
    text: `My ${LIST_NAME}, at the lowest prices I found:\n${lines.join('\n')}\nTotal: ${money(total)}\nFound with ${state.config.siteName}:`,
    url: location.origin,
  });
}

// ---------- Christmas countdown ----------
function renderCountdown() {
  const now = new Date();
  const xmas = new Date(now.getFullYear(), 11, 25);
  const days = Math.ceil((xmas - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  const el = $('#countdown');
  if (!el) return;
  if (days < 0 || days > 60) { el.hidden = true; return; }
  el.textContent = days === 0 ? 'Happy Christmas' : days === 1 ? '1 day to go' : `${days} days to go`;
  el.hidden = false;
}

// ---------- the search bar that follows you down the page ----------
function setupMiniBar() {
  const bar = $('#miniBar');
  const focusables = bar.querySelectorAll('input, button, a');
  const set = (show) => {
    bar.classList.toggle('show', show);
    bar.setAttribute('aria-hidden', String(!show));
    focusables.forEach((el) => { el.tabIndex = show ? 0 : -1; });
  };
  const toTop = $('#toTop');
  window.addEventListener('scroll', () => { toTop.hidden = window.scrollY < 900; }, { passive: true });
  if (!('IntersectionObserver' in window)) return;
  new IntersectionObserver(([entry]) => set(!entry.isIntersecting && entry.boundingClientRect.top < 0), { threshold: 0 })
    .observe($('#searchForm'));
}

// ---------- results ----------
// One icon set: 24px grid, 1.75 stroke, round ends. Drawn with currentColor.
const ICONS = {
  shop: '<path d="M4 9.5L5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 005.3 0 2.7 2.7 0 005.4 0 2.7 2.7 0 005.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20"/>',
  truck: '<path d="M3 6.5h11v10H3zM14 10h4l3 3.5v3h-7M7 19a1.8 1.8 0 100-.01M17.5 19a1.8 1.8 0 100-.01"/>',
  tag: '<path d="M3.5 12.5V4.5a1 1 0 011-1h8l8 8-9 9z"/><circle cx="8.5" cy="8.5" r="1.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5M12 14.5v2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.01"/>',
  out: '<path d="M8 16L16 8M9.5 8H16v6.5"/>',
};
const icon = (name, cls) => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

// "No photo" placeholder: a simple drawing that fits the kind of product, guessed from its name.
const PLACEHOLDERS = [
  [/\b(phone|iphone|galaxy|pixel|tablet|ipad|laptop|macbook|chromebook|console|switch|playstation|ps5|xbox|tv|monitor|camera|headphones?|earbuds|airpods|speaker|watch)\b/i,
    '<rect x="22" y="10" width="36" height="60" rx="7"/><path d="M34 62h12"/>'],
  [/\b(lego|toy|game|puzzle|doll|figure|plush|teddy|card|cards|pokemon|topps|board)\b/i,
    '<rect x="14" y="30" width="52" height="34" rx="5"/><path d="M22 30v-8h12v8M46 30v-8h12v8M14 44h52"/>'],
  [/\b(perfume|aftershave|fragrance|edt|edp|ml|lotion|cream|serum|lipstick|makeup|shampoo)\b/i,
    '<rect x="22" y="30" width="36" height="38" rx="8"/><path d="M32 30v-8h16v8M36 22v-8h8v8"/>'],
  [/\b(jumper|hoodie|shirt|t-shirt|dress|coat|jacket|trainers?|shoes|boots|socks|scarf|hat|pyjamas)\b/i,
    '<path d="M28 14l-16 10 6 12 8-4v34h28V32l8 4 6-12-16-10c-2 6-6 9-12 9s-10-3-12-9z"/>'],
  [/\b(book|novel|annual|hardback|paperback|kindle)\b/i,
    '<path d="M14 18c10-2 20 0 26 6 6-6 16-8 26-6v44c-10-2-20 0-26 6-6-6-16-8-26-6zM40 24v44"/>'],
  [/\b(mug|kettle|toaster|air fryer|blender|pan|knife|coffee|chocolate|hamper|tea)\b/i,
    '<path d="M16 26h40v26a14 14 0 01-14 14H30a14 14 0 01-14-14zM56 32h4a8 8 0 010 16h-4"/>'],
];
function placeholderArt(name) {
  let art = '<path d="M14 30h52l-4 36H18zM28 30v-6a12 12 0 0124 0v6"/>'; // shopping bag
  for (const [re, a] of PLACEHOLDERS) if (re.test(name || '')) { art = a; break; }
  return `<div class="photo photo-none"><svg viewBox="0 0 80 80" aria-hidden="true" focusable="false">${art}</svg><span>No photo available</span></div>`;
}

function photo(src, alt) {
  return src
    ? `<div class="photo"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer"></div>`
    : placeholderArt(alt);
}

// Small spot illustrations for the limit and error states.
const SPOTS = {
  star: '<svg class="spot" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><circle cx="48" cy="48" r="44" class="spot-bg"/><path class="spot-fill" d="M46 22l7.2 15.3 16.8 2-12.4 11.5 3.3 16.6L46 59l-14.9 8.4 3.3-16.6L22 39.3l16.8-2z" stroke-width="5" stroke-linejoin="round"/><path class="spot-fill" d="M72 16c.8 4 2.2 5.4 6.2 6.2-4 .8-5.4 2.2-6.2 6.2-.8-4-2.2-5.4-6.2-6.2 4-.8 5.4-2.2 6.2-6.2z"/></svg>',
  oops: '<svg class="spot" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><circle cx="48" cy="48" r="44" class="spot-bg"/><g class="spot-line"><circle cx="42" cy="42" r="18"/><path d="M55 55l14 14M36 37l12 10M48 37L36 47"/></g></svg>',
  empty: '<svg class="spot" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><circle cx="48" cy="48" r="44" class="spot-bg"/><g class="spot-line"><path d="M24 40h48l-4 32H28zM38 40v-6a10 10 0 0120 0v6"/><path d="M40 56h16"/></g></svg>',
};

// Says plainly which kind of seller this is, so the shopper can judge for themselves.
function trustLine(o) {
  if (o.tier === 'verified') {
    const who = o.company ? `${esc(o.company)}, ` : '';
    return `<span class="trust">Verified UK business <span class="trust-note">(${who}identity checked by Microsoft Advertising)</span></span>`;
  }
  if (o.tier === 'established') return '<span class="trust">Established UK retailer</span>';
  if (o.tier === 'partner') return '<span class="trust">UK shop on our partner network</span>';
  if (o.tier === 'specialist') return '<span class="trust">Specialist shop <span class="trust-note">(not on our checked list: check the shop before buying)</span></span>';
  return '';
}

const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]}`;

// How much more than the cheapest a shop costs, shown under its price.
// Delivery under the price: "+£3.95 delivery" with the total, "Free delivery", or a
// plain note that delivery is not included when the shop's cost is unknown.
function deliveryLine(o) {
  if (typeof o.deliveryCost !== 'number') return '<div class="dlv dlv-unknown">Excl. delivery</div>';
  if (o.deliveryCost === 0) return '<div class="dlv">Free delivery</div>';
  return `<div class="dlv">+${money(o.deliveryCost)} delivery</div><div class="dlv-total">${money(o.total)} total</div>`;
}
// Few shops found: offer the next level up, in plain words, with its cost.
function deeperHtml(data, shops) {
  const c = state.config;
  if (!c || !c.levels || shops >= 4) return '';
  const on = currentLevel();
  const i = c.levels.findIndex((l) => l.name === on);
  const next = c.levels[i + 1];
  if (!next) return '';
  return `<p class="value-note deeper-note">${icon('info')}<span><button type="button" class="text-link" data-deeper="${esc(next.name)}">Check more shops</button> (${next.credits} credits)</span></p>`;
}

// When a bigger pack works out cheaper per item than the cheapest single price, say so.
function valueHtml(data, best) {
  let pick = null;
  data.groups.forEach((g) => {
    const o = g.offers && g.offers[0];
    if (!o) return;
    const u = unitOf(o.title || g.label);
    if (!u) return;
    const each = g.from / u.n;
    if (!pick || (u.unit === pick.unit && each < pick.each)) pick = { g, each, unit: u.unit, n: u.n };
  });
  if (!pick || pick.g === best) return '';
  const bu = unitOf((best.offers[0] && best.offers[0].title) || best.label);
  const bestEach = bu && bu.unit === pick.unit ? best.from / bu.n : best.from;
  if (pick.each >= bestEach * 0.95) return '';
  return `<p class="value-note">${icon('tag')}<span><strong>Better value:</strong> ${esc(pick.g.label)} works out at ${money(pick.each)} per ${esc(pick.unit)}${bu && bu.unit === pick.unit ? `, against ${money(bestEach)} for the cheapest pack` : ''}.</span></p>`;
}

// Multipacks: "£1.88 per ball" so a 4-ball tube and an 18-tube box can be compared.
// Reads the largest count in the title ("18 Tubes (72 Balls)" counts 72 balls).
const UNIT_WORDS = 'balls?|tubes?|cans?|packs?|bottles?|pods?|capsules?|tablets?|bars?|rolls?|pairs?|pieces?|pcs|items?|count|ct|sheets?|bags?|boxes|batteries|nappies|wipes';
function unitOf(title) {
  const t = String(title || '').toLowerCase();
  let best = null;
  const take = (n, unit) => { n = Number(n); if (n > 1 && n <= 1000 && (!best || n > best.n)) best = { n, unit }; };
  const re = new RegExp('(\\d{1,4})\\s*(?:x\\s*)?(' + UNIT_WORDS + ')\\b', 'g');
  let m;
  while ((m = re.exec(t))) take(m[1], m[2]);
  const pk = /pack of (\d{1,4})|(\d{1,4})[ -]pack\b/.exec(t);
  if (pk) take(pk[1] || pk[2], 'item');
  if (!best) return null;
  let u = best.unit.replace(/^(pcs|pieces?|count|ct|items?|packs?)$/, 'item').replace(/(ies)$/, 'y').replace(/(xes|ches)$/, (x) => x.slice(0, -2)).replace(/s$/, '');
  if (u === 'battery') u = 'battery';
  return { n: best.n, unit: u };
}
function unitLine(o) {
  const u = unitOf(o.title);
  if (!u) return '';
  return `<div class="dlv unit">${money(totalPrice(o) / u.n)} per ${esc(u.unit)}</div>`;
}
const totalPrice = (o) => (typeof o.total === 'number' ? o.total : o.price);

// o.more leaves delivery out when only one of the two shops says what it costs.
function moreLine(rank, o, cheapest) {
  if (rank === 1) return '';
  const more = typeof o.more === 'number' ? o.more : totalPrice(o) - cheapest;
  if (more < 0.01 && Math.abs(totalPrice(o) - cheapest) >= 0.01) return '';
  return `<div class="more">${more >= 0.01 ? `+${money(more)}` : 'same price'}</div>`;
}

// How sure we are of the price: checked on the shop's own site, or only as it was last listed.
// A short badge; the fuller explanation is in its tooltip and in the results summary.
function checkLine(o, shopName) {
  const where = shopName ? `${esc(shopName)}'s website` : "the shop's website";
  if (o.check === 'confirmed') return `<span class="check check-ok" title="Price confirmed on ${where} just now">${icon('check')}Checked at shop</span>`;
  if (o.check === 'updated') return `<span class="check check-ok" title="Price confirmed on ${where} just now. Shopping listings showed ${money(o.listedPrice)}.">${icon('check')}Checked at shop</span>`;
  return `<span class="check" title="We could not check this price on the shop's own website just now, so it may have changed. Look at the shop's site before you buy.">${icon('tag')}May have changed</span>`;
}

// The size that was typed: seen in stock on the shop's own page, or not shown there.
function sizeLine(o) {
  const size = state.data && state.data.size;
  if (!size || typeof o.sizeOk !== 'boolean') return '';
  return o.sizeOk ? `<span class="check check-ok" title="The shop's own page shows this size in stock">${icon('check')}${esc(size)} in stock</span>`
    : `<span class="check" title="This shop's page did not tell us whether it has this size. Check before you buy.">${icon('tag')}Check ${esc(size)} at shop</span>`;
}
// One line about the size: how many shops have it, and how many were left out.
function sizeNote(data) {
  if (!data.size) return '';
  let yes = 0;
  data.groups.forEach((g) => (g.offers || []).forEach((o) => { if (o.sizeOk) yes++; }));
  const out = data.sizeOut || 0;
  return (yes ? `${data.size} is in stock at the ${yes === 1 ? 'shop' : yes + ' shops'} marked below. ` : `The shops below did not tell us if they have ${data.size}, so check before you buy. `)
    + (out ? `${out} ${out === 1 ? 'shop is' : 'shops are'} left out, as ${out === 1 ? 'it has' : 'they have'} sold out of that size. ` : '')
    + (data.sizeAbout ? `${data.size} is about ${data.sizeAbout}, but brands differ. ` : '');
}
function shopCard(o, rank, cheapest) {
  const logo = o.logo ? `<img src="${esc(o.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
  return `
    <li class="shop${rank === 1 ? ' is-cheapest' : ''}">
      <span class="rank-no" aria-label="${rank === 1 ? 'Cheapest' : ordinal(rank) + ' cheapest'}">${rank}</span>
      ${photo(o.image, o.title)}
      <div class="shop-main">
        <div class="retailer">${logo || icon('shop')}<span>${esc(o.retailer)}</span>${rank === 1 ? '<span class="rank-tag">Cheapest</span>' : ''}</div>
        <div class="title" title="${esc(o.title)}">${esc(o.title)}</div>
        <div class="shop-meta">${checkLine(o, o.retailer)}${sizeLine(o)}${trustLine(o)}${o.delivery && typeof o.deliveryCost !== 'number' ? `<span class="delivery">${icon('truck')}<span>${esc(o.delivery)}</span></span>` : ''}</div>
      </div>
      <div class="shop-price">${o.wasPrice ? `<div class="was">Was ${money(o.wasPrice)}</div>` : ''}<div class="price">${money(o.price)}</div>${deliveryLine(o)}${unitLine(o)}${o.lowStock ? '<div class="low-stock">Low stock</div>' : ''}${moreLine(rank, o, cheapest)}</div>
      <a class="btn" href="${esc(o.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer" aria-label="Go to ${esc(o.retailer)}">Go to shop${icon('out')}</a>
    </li>`;
}

// Each locked shop carries its own unlock price, worked out on the server from the saving.
function unlockPriceOf(o) { return o && typeof o.unlockPrice === 'number' ? o.unlockPrice : state.config.unlockPrice; }
function lockedOffer(id) {
  const groups = (state.data && state.data.groups) || [];
  for (const g of groups) for (const o of g.offers) if (o.id === id) return o;
  return null;
}
function lockedCard(o) {
  const c = state.config;
  const off = c.payments === 'off';
  return `
    <li class="shop is-cheapest locked">
      <span class="rank-no" aria-label="Cheapest">1</span>
      <div class="photo photo-locked">${o.image ? `<img src="${esc(o.image)}" alt="" loading="lazy">` : ''}<span class="lock-badge">${icon('lock')}</span></div>
      <div class="shop-main">
        <div class="retailer"><span class="veiled" aria-hidden="true">Retailer name</span><span class="rank-tag">Cheapest</span></div>
        <p class="saving">${o.saving >= 0.01 ? `Save ${money(o.saving)} \u2014 unlock` : 'Unlock'} for ${shortMoney(unlockPriceOf(o))}</p>
        <div class="shop-meta">${checkLine(o, '')}${sizeLine(o)}<span class="trust">${o.tier === 'verified' ? 'Verified UK business' : o.tier === 'specialist' ? 'Specialist shop' : o.tier === 'partner' ? 'UK partner shop' : 'Established UK retailer'}</span></div>
      </div>
      <div class="shop-price"><div class="price">${money(o.price)}</div>${deliveryLine(o)}</div>
      <div class="shop-cta">
        <button type="button" class="btn btn-light" data-unlock="${esc(o.id)}" ${off ? 'disabled' : ''}>${c.payments === 'free' ? 'Unlock for free' : `Unlock for ${shortMoney(unlockPriceOf(o))}`}</button>
        ${c.payments === 'free' ? '' : `<button type="button" class="text-link" data-subscribe ${off ? 'disabled' : ''}>or everything, ${shortMoney(c.subscriptionPrice)} a month</button>`}
        ${off ? '<small>Payments are not connected yet.</small>' : ''}
      </div>
    </li>`;
}

function groupHtml(g, maxPrice, minPrice) {
  const cheapest = totalPrice(g.offers[0]);
  // The gap is only worth stating between prices checked at the shops themselves.
  const isSure = (o) => o.check === 'confirmed' || o.check === 'updated';
  const spread = isSure(g.offers[0]) ? Math.max.apply(null, g.offers.map((o) => (isSure(o) && o.more > 0 ? o.more : 0))) : 0;
  const incl = typeof g.offers[0].deliveryCost === 'number' ? ' incl. delivery' : '';
  const shown = g.offers.map((o, i) => ({ o, rank: i + 1 })).filter(({ o }) => (!maxPrice || o.price <= maxPrice) && (!minPrice || o.price >= minPrice));
  if (!shown.length) return '';
  const summary = g.retailers > 1
    ? `Cheapest <strong>${money(cheapest)}</strong>${incl} · ${g.retailers} shops compared${spread >= 0.01 ? ` · up to ${money(spread)} between them` : ''}`
    : `<strong>${money(cheapest)}</strong>${incl} · only one trusted shop has this right now`;
  const saved = listHas(g.key);
  return `
    <article class="group">
      <header class="group-head">
        <div class="group-title">
          <h3>${esc(g.label)}</h3>
          <p>${summary}</p>
          ${historyHtml(g.history, cheapest)}
        </div>
        <div class="group-actions">
          <button type="button" class="pill-btn${saved ? ' is-on' : ''}" data-add-list="${esc(g.key)}" aria-pressed="${saved}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M12 9v11.5M3.5 13h17M12 9c-1.6-3.6-6-4.2-6-1.6C6 9 9.5 9 12 9zm0 0c1.6-3.6 6-4.2 6-1.6C18 9 14.5 9 12 9z"/></svg>
            <span>${saved ? 'On your list' : 'Add to list'}</span>
          </button>
          <button type="button" class="pill-btn" data-watch="${esc(g.key)}" aria-pressed="false" title="Keep this price on your account page">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>
            <span>Watch price</span>
          </button>
          <button type="button" class="pill-btn" data-share-group="${esc(g.key)}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12.5v6.5a1.5 1.5 0 001.5 1.5h11a1.5 1.5 0 001.5-1.5v-6.5"/></svg>
            <span>Share</span>
          </button>
        </div>
      </header>
      <ol class="shops" aria-label="Shops selling this, cheapest first">
        ${shown.map(({ o, rank }) => (o.locked ? lockedCard(o) : shopCard(o, rank, cheapest))).join('')}
      </ol>
    </article>`;
}

// Filters are built from the products actually returned, so they cost nothing and act
// instantly. Each product carries "attrs" (colour, size, storage...) worked out on the
// server from every shop's listing, including the locked one, without revealing it.
const FILTERS = [
  { key: 'model', label: 'Model' },
  { key: 'storage', label: 'Storage' },
  { key: 'screen', label: 'Screen size' },
  { key: 'colour', label: 'Colour' },
  { key: 'size', label: 'Size' },
];
function sortValues(key, vals) {
  const num = function (v) { const m = /[\d.]+/.exec(v); var n = m ? Number(m[0]) : 0; return /TB/.test(v) ? n * 1024 : n; };
  if (key === 'storage' || key === 'screen' || (key === 'size' && vals.every(function (v) { return /\d/.test(v); }))) return vals.sort(function (a, b) { return num(a) - num(b); });
  return vals.sort();
}
function filterOptions(groups) {
  return FILTERS.map(function (f) {
    const counts = {};
    groups.forEach(function (g) { ((g.attrs && g.attrs[f.key]) || []).forEach(function (v) { counts[v] = (counts[v] || 0) + 1; }); });
    return { key: f.key, label: f.label, values: sortValues(f.key, Object.keys(counts)), counts: counts };
  }).filter(function (f) { return f.values.length >= 2; });
}
function activeFilterCount() {
  const v = state.view;
  let n = (Number(v.maxPrice) ? 1 : 0) + (Number(v.minPrice) ? 1 : 0);
  Object.keys(v.f).forEach(function (k) { n += v.f[k].length; });
  return n;
}
function matchesFilters(g) {
  const f = state.view.f;
  return Object.keys(f).every(function (k) {
    if (!f[k].length) return true;
    const have = (g.attrs && g.attrs[k]) || [];
    return f[k].some(function (v) { return have.indexOf(v) >= 0; });
  });
}
const cap = (v) => (/^[a-z]/.test(v) ? v.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : v);
function filtersHtml(data) {
  const opts = filterOptions(data.groups);
  const n = activeFilterCount();
  const prices = data.groups.map((g) => g.from).filter((p) => p > 0);
  const top = prices.length ? Math.ceil(Math.max.apply(null, data.groups.map((g) => g.offers[g.offers.length - 1].price || 0))) : 0;
  const rows = opts.map((f) => `
      <div class="frow" role="group" aria-label="${esc(f.label)}">
        <span class="flabel">${esc(f.label)}</span>
        <div class="fchips">${f.values.map((v) => {
          const on = (state.view.f[f.key] || []).indexOf(v) >= 0;
          return `<button type="button" class="fchip${on ? ' is-on' : ''}" aria-pressed="${on}" data-filter="${esc(f.key)}" data-value="${esc(v)}">${esc(cap(v))}<span class="fcount">${f.counts[v]}</span></button>`;
        }).join('')}</div>
      </div>`).join('');
  return `
    <section class="filters${state.view.open ? ' is-open' : ''}" aria-label="Filter results">
      <div class="filters-bar">
        <button type="button" class="btn btn-ghost filters-toggle" id="filtersToggle" aria-expanded="${state.view.open ? 'true' : 'false'}" aria-controls="filterPanel">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M6 12h12M10 18h4"/></svg>
          Filters${n ? ` <span class="fbadge">${n}</span>` : ''}
        </button>
        <p class="showing" id="showing" aria-live="polite"></p>
        <button type="button" class="text-link" id="clearFilters"${n ? '' : ' hidden'}>Clear filters</button>
      </div>
      <div class="filter-panel" id="filterPanel">
        <div class="frow" role="group" aria-label="Price">
          <span class="flabel">Price (£)</span>
          <div class="fprice">
            <label class="sr" for="minPrice">Minimum price</label>
            <input id="minPrice" type="number" min="0" step="1" inputmode="numeric" placeholder="Min" value="${esc(state.view.minPrice)}">
            <span aria-hidden="true">to</span>
            <label class="sr" for="maxPrice">Maximum price</label>
            <input id="maxPrice" type="number" min="0" step="1" inputmode="numeric" placeholder="Max" value="${esc(state.view.maxPrice)}">
            ${top > 1 ? `<label class="sr" for="priceRange">Maximum price slider</label><input id="priceRange" type="range" min="0" max="${top}" step="1" value="${Number(state.view.maxPrice) || top}">` : ''}
          </div>
        </div>
        ${rows}
      </div>
    </section>`;
}

// Best match: products that contain every word searched for all match equally well, so they go
// cheapest first. Anything far cheaper than the closest match is probably a part or an
// accessory, so it keeps its place further down.
function bestMatchOrder(groups, query) {
  const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const want = words(query);
  const full = groups.filter((g) => { const have = words(g.label); return g.from > 0 && want.length && want.every((w) => have.indexOf(w) !== -1); });
  if (full.length < 2) return groups;
  const even = full.filter((g) => g.from >= full[0].from * 0.4).sort((a, b) => a.from - b.from);
  return even.concat(groups.filter((g) => even.indexOf(g) === -1));
}

// Re-draws the product list after a sort, price or filter change, without searching again.
function renderGroups() {
  const data = state.data;
  const maxPrice = Number(state.view.maxPrice) || 0;
  const minPrice = Number(state.view.minPrice) || 0;
  const groups = data.groups.filter(matchesFilters);
  const byMatch = state.view.sort === 'match' ? bestMatchOrder(groups, data.query || state.query) : null;
  if (byMatch) groups.splice(0, groups.length, ...byMatch);
  if (state.view.sort === 'price') groups.sort((a, b) => a.from - b.from);
  if (state.view.sort === 'shops') groups.sort((a, b) => b.retailers - a.retailers || a.from - b.from);
  const html = groups.map((g) => groupHtml(g, maxPrice, minPrice)).filter(Boolean);
  const list = $('#groupList');
  const n = activeFilterCount();
  const clear = $('#clearFilters');
  if (clear) clear.hidden = !n;
  const badge = $('#filtersToggle');
  if (badge) badge.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M6 12h12M10 18h4"/></svg> Filters' + (n ? ' <span class="fbadge">' + n + '</span>' : '');
  $('#showing').textContent = `Showing ${html.length} of ${data.groups.length} ${data.groups.length === 1 ? 'product' : 'products'}`;
  if (!html.length) {
    list.innerHTML = `<p class="status">Nothing matches these filters.<small>Change or clear the filters to see the rest.</small></p>`;
    return;
  }
  list.innerHTML = html
    .map((h, i) => h + (i === 0 ? '<aside class="ad" data-slot="results" aria-label="Advertisement"></aside>' : ''))
    .join('');
  fillAds();
}

function specificHtml(data) {
  if (!data.vague) return '';
  const picked = data.compared || '';
  const chips = (data.suggestions || []).filter((s) => s !== picked)
    .map((s) => `<li><button type="button" class="chip chip-strong" data-search="${esc(s)}" data-keep-base>${esc(s)}</button></li>`)
    .join('');
  if (!chips) return '';
  return `
    <section class="specific" aria-labelledby="specificTitle">
      <h3 id="specificTitle">${picked ? 'Want a different one?' : 'Which one?'}</h3>
      ${picked ? `<p>These are prices for <strong>${esc(picked)}</strong>.</p>` : ''}
      <ul class="chips">${chips}</ul>
    </section>`;
}

function refineHtml(data) {
  const chip = (label, before) => `<li><button type="button" class="chip" data-refine="${esc((typeof before === 'string' ? before : '') + label)}">${esc(label)}</button></li>`;
  const asked = data.query.toLowerCase();
  // Real choices for this product (storage, size, colour), less any already searched for.
  const choices = (data.choices || []).filter((c) => c.key || !c.options.some((o) => asked.includes(o.toLowerCase()))) // ones with a key were sorted out on the server
    .map((c) => `<div class="choice"><h4>${esc(c.ask)}</h4><ul class="chips">${c.options.map((o) => chip(o, c.before || '')).join('')}</ul></div>`).join('');
  const found = (data.refinements || []).map((r) => chip(r.label)).join('');
  const chips = choices + (found ? `<ul class="chips">${found}</ul>` : '');
  const narrowed = state.base && state.base.toLowerCase() !== data.query.toLowerCase();
  return `
    <section class="refine" aria-labelledby="refineTitle">
      <div class="refine-top">
        <h3 id="refineTitle">${chips ? 'Narrow it down' : 'Not right?'}</h3>
      </div>
      ${narrowed ? `<p class="narrowed">Narrowed from “${esc(state.base)}”. <button type="button" class="text-link" data-search="${esc(state.base)}" data-keep-base>Go back</button></p>` : ''}
      ${chips}
      <div class="refine-row">
        <details class="refine-more"><summary>Something else</summary>
          <form id="refineForm" class="refine-form" autocomplete="off">
            <label class="sr" for="refineInput">Add details to your search</label>
            <input id="refineInput" type="text" maxlength="60" placeholder="Brand, size or colour">
            <button type="submit" class="btn">Search</button>
          </form>
        </details>
        <div class="controls">
          <label>Order by
            <select id="sortSelect">
              <option value="match">Best match</option>
              <option value="price">Lowest price first</option>
              <option value="shops">Most shops compared</option>
            </select>
          </label>
          <button type="button" class="text-link copy-link" id="shareResults">Share these results</button>
        </div>
      </div>
    </section>`;
}

function checkedSummary(data) {
  const all = data.groups.flatMap((g) => g.offers);
  const checked = all.filter((o) => o.check === 'confirmed' || o.check === 'updated').length;
  if (!all.length || !all.some((o) => o.check)) return '';
  return `${checked} of ${all.length} prices were checked on the shop's own website just now; the rest are the last price we found and may have changed.`;
}

// Shops that have the item but whose price we could not read: plain links, no comparison.
function alsoAtHtml(data) {
  if (!data.alsoAt || !data.alsoAt.length) return '';
  const items = data.alsoAt.map((o) => `
      <li>
        <a class="also-link" href="${esc(o.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer">
          <span class="also-text"><strong>${esc(o.retailer)}</strong><span>${esc(o.title)}</span>${o.tier === 'specialist' ? '<em>Specialist shop: check before buying</em>' : ''}</span>
          <span class="also-go">Check price<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>
        </a>
      </li>`).join('');
  return `<section class="also-at" aria-labelledby="alsoTitle"><h3 id="alsoTitle">Also sold at</h3><p class="muted">We found it at these shops but could not read their price, so they are not in the comparison. Check the price on their site.</p><ul>${items}</ul></section>`;
}

// A friendly panel for anything that stops a search. Running out of free searches gets
// a clear way to carry on (membership); anything else gets a retry button.
// ---------- prompts at the right moment ----------
// Each kind of prompt shows at most once per browser session, under the results.
function onceThisSession(name) {
  try {
    if (sessionStorage.getItem('shrewdNudge:' + name)) return false;
    sessionStorage.setItem('shrewdNudge:' + name, '1');
  } catch (err) { /* private mode: show it */ }
  return true;
}
function nudgeHtml(text, buttons) {
  return `<div class="nudge" role="note"><p>${text}</p><div class="nudge-actions">${buttons}</div></div>`;
}
function showNudges(data) {
  const c = state.config || {};
  const list = $('#groupList');
  if (!list || !data.groups || !data.groups.length) return;
  const head = $('#results .intro');
  if (data.firstFree && head) {
    head.insertAdjacentHTML('afterbegin', '<p class="first-note">Your first search is on us, at Standard level.</p>');
  }
  const cards = [];
  const a = c.allowance;
  const pack = (c.packs || [])[0];
  const plus = joinPlan(c);
  const pro = (c.plans || []).filter((p) => p.id === 'pro')[0];
  const paying = c.payments !== 'off';
  if (data.firstFree && a && a.guest) {
    const std = (c.levels || []).filter((l) => l.name === 'standard')[0];
    const n = c.freePerWeek || 5;
    const more = std && std.credits ? Math.floor(n / std.credits) : 2;
    cards.push(nudgeHtml(`That was a Standard search. Sign up free for ${n} credits every week, enough for ${more} more like it.`,
      '<a class="btn" href="/account.html#signup" data-auth="signup">Sign up free</a>'));
  }
  // (a) A locked cheapest shop that saves a good amount.
  let best = null;
  data.groups.forEach((g) => { const o = g.offers[0]; if (o && o.locked && o.saving >= 5 && (!best || o.saving > best.saving)) best = o; });
  if (best && paying && !c.subscriber && onceThisSession('saving')) {
    cards.push(nudgeHtml(`The cheapest shop here saves you ${money(best.saving)}. Unlock it for ${shortMoney(unlockPriceOf(best))}${plus ? `, or get every cheapest shop with ${plus.name}: ${planCost(plus)}` : ''}.`,
      `<button type="button" class="btn" data-unlock="${esc(best.id)}">Unlock for ${shortMoney(unlockPriceOf(best))}</button>${plus ? `<button type="button" class="btn btn-ghost" data-buy="${plus.id}">Join ${plus.name}</button>` : ''}`));
  }
  // (b) Running low on credits.
  if (a && !c.owner && typeof a.left === 'number' && a.left <= 2 && !data.firstFree && onceThisSession('low')) {
    const left = `You have ${a.left} credit${a.left === 1 ? '' : 's'} left${a.openLevels ? ' for deeper searches. Quick and Standard are still unlimited' : ''}.`;
    if (a.guest) cards.push(nudgeHtml(`${left} Sign up free for ${c.freePerWeek || 5} credits every week.`, '<a class="btn" href="/account.html#signup" data-auth="signup">Sign up free</a>'));
    else if (a.unverified) cards.push(nudgeHtml(`${left} Confirm your email address to get ${c.freePerWeek || 5} credits every week. Check your email for a 6-digit code.`, '<a class="btn" href="/account.html">Enter my code</a>'));
    else if (paying && a.plan === 'free') cards.push(nudgeHtml(`${left} ${pack ? `Get ${pack.credits} credits for ${shortMoney(pack.price)}` : 'Buy a credit pack'}${plus ? `, or join ${plus.name} for ${perMonth(plus)}: ${planCost(plus)}` : ''}.`,
      `${pack ? `<button type="button" class="btn" data-buy="${esc(pack.id)}">${pack.credits} credits, ${shortMoney(pack.price)}</button>` : ''}${plus ? `<button type="button" class="btn btn-ghost" data-buy="${plus.id}">Join ${plus.name}</button>` : ''}`));
    else if (paying && (a.plan === 'plus' || a.plan === 'lite' || a.plan === 'gold')) cards.push(nudgeHtml(`${left} Top up with a credit pack${pro ? `, or move to Pro for ${perMonth(pro)}` : ''}.`,
      `${pack ? `<button type="button" class="btn" data-buy="${esc(pack.id)}">${pack.credits} credits, ${shortMoney(pack.price)}</button>` : ''}${pro ? '<a class="btn btn-ghost" href="/account.html#membership">About Pro</a>' : ''}`));
    else if (paying && a.plan === 'pro' && pack) cards.push(nudgeHtml(`${left} Top up with a credit pack. Monthly credits start again on the 1st.`,
      `<button type="button" class="btn" data-buy="${esc(pack.id)}">${pack.credits} credits, ${shortMoney(pack.price)}</button>`));
  }
  if (cards.length) list.insertAdjacentHTML('afterend', cards.join(''));
}

function upgradeButtons(c, b) {
  const plans = (b && b.plans) || c.plans || [];
  const packs = (b && b.packs) || c.packs || [];
  const mine = c.plan;
  const planBtns = plans.filter((p) => p.id !== mine && !(mine === 'pro' && p.id === 'plus'))
    .map((p) => `<button type="button" class="btn btn-light" data-buy="${esc(p.id)}">${esc(p.name)}: ${planSearches(p)}, ${esc(planCost(p))}</button>`).join('');
  const packBtns = packs.map((p) => `<button type="button" class="btn btn-ghost-light" data-buy="${esc(p.id)}">${p.credits} credits for ${esc(shortMoney(p.price))}</button>`).join('');
  return `<div class="problem-upgrade">${c.subscriber ? '' : planBtns}${packBtns}</div>`;
}

function problemHtml(q, err) {
  if (err.limit && err.signup) {
    const c0 = state.config || {};
    const n = c0.freePerWeek || 5;
    return `
      <div class="problem problem-limit" role="alert">
        ${SPOTS.star}
        <p class="searching-label">${err.body && err.body.level && err.body.level !== 'quick' ? 'Free account needed' : 'Free credit used'}</p>
        <h2>Sign up free for ${n} credits every week</h2>
        <p>${esc(err.message)}</p>
        <ul class="problem-perks">
          <li>${n} new credits every Monday, free, for any search level</li>
          <li>Watch prices and keep your list on any device</li>
          <li>Takes 10 seconds: just an email and password</li>
        </ul>
        <div class="problem-actions">
          <a class="btn btn-light" href="/account.html#signup" data-auth="signup" data-auth-handled data-auth-rerun>Sign up free</a>
          <a class="btn btn-ghost-light" href="/account.html" data-auth="login" data-auth-handled data-auth-rerun>Log in</a>
        </div>
      </div>`;
  }
  if (err.limit && err.body && err.body.verify) {
    return `
      <div class="problem problem-limit" role="alert">
        ${SPOTS.star}
        <p class="searching-label">Confirm your email</p>
        <h2>Check your email for a 6-digit code</h2>
        <p>${esc(err.message)}</p>
        <div class="problem-actions"><a class="btn btn-light" href="/account.html">Enter my code</a></div>
      </div>`;
  }
  if (err.limit) {
    const c = state.config || {};
    const b = err.body || {};
    return `
      <div class="problem problem-limit" role="alert">
        ${SPOTS.star}
        <p class="searching-label">Not enough credits</p>
        <h2>${typeof b.need === 'number' ? `This search needs ${b.need} credit${b.need === 1 ? '' : 's'}; you have ${b.have}` : 'Keep finding the lowest prices'}</h2>
        <p>${esc(err.message)}</p>
        ${upgradeButtons(c, b)}
        <div class="problem-actions">
          <a class="btn btn-ghost-light" href="#plans">Compare plans</a>
          ${c.account ? '' : '<a class="btn btn-ghost-light" href="/account.html" data-auth="login" data-auth-handled data-auth-rerun>Log in</a>'}
        </div>
      </div>`;
  }
  const offline = err.status === undefined && /internet/i.test(err.message);
  return `
    <div class="problem" role="alert">
      ${SPOTS.oops}
      <p class="searching-label">Search did not finish</p>
      <h2>Sorry, we could not finish “${esc(q)}”</h2>
      <p>${esc(err.message)}</p>
      <p class="muted">${offline ? 'Check your connection, then try again.' : 'This is usually a brief hiccup. Please try again in a moment.'}</p>
      <div class="problem-actions">
        <button type="button" class="btn" data-search="${esc(q)}">Try again</button>
      </div>
    </div>`;
}

// "Share my saving": public/share.js draws the picture. Only the product name and
// prices go on the button, never a shop, so the locked cheapest shop stays hidden.
function shareButtonHtml(data, best) {
  let pick = null;
  data.groups.forEach((g) => {
    const saving = g.saving || 0; // only a saving the server is sure enough of
    if (!pick || saving > pick.saving) pick = { g, saving };
  });
  const g = pick && pick.saving > 0 ? pick.g : best;
  return `<button type="button" class="btn btn-ghost share-btn" data-share-saving data-name="${esc(g.label)}" data-saving="${pick ? pick.saving : 0}" data-low="${g.from}" data-q="${esc(data.query)}">Share my saving</button>`;
}

function renderResults(data) {
  const el = $('#results');
  state.data = data;
  setCurrency(data && data.currency);
  setTimeout(() => shrewdBot(state.base || data.query), 1200);
  state.view = { sort: 'match', maxPrice: '', minPrice: '', f: {} };
  if (!data.groups.length && data.size && data.sizeOut) {
    // Found it, but not in the size asked for: say so, and offer the sizes either side.
    const other = (data.sizeNear || []).concat('').map((x) => `<button type="button" class="btn btn-ghost" data-search="${esc(`${data.sizeless} ${x}`.trim())}" data-keep-base>${x ? esc(x.charAt(0).toUpperCase() + x.slice(1)) : 'Any size'}</button>`).join('');
    el.innerHTML = `
      <div class="searching">${SPOTS.empty}
        <p class="searching-label">Search finished${data.refunded ? '. This search was free' : ''}</p>
        <h2>Sold out in ${esc(data.size)}</h2>
        <p>We found “${esc(data.sizeless)}”, but ${esc(data.size)} has sold out at the ${data.sizeOut === 1 ? 'shop' : data.sizeOut + ' shops'} we checked.</p>
        <div class="problem-actions">${other}</div>
      </div>
      ${alsoAtHtml(data)}`;
    return;
  }
  if (!data.groups.length && data.alsoAt && data.alsoAt.length) {
    // Shops have it, but none showed a price we could read: show where to look.
    var n = data.alsoAt.length;
    el.innerHTML = `
      <div class="searching">${SPOTS.empty}
        <p class="searching-label">Search finished: found at ${n} ${n === 1 ? 'shop' : 'shops'}, no prices to compare${data.refunded ? '. This search was free' : ''}</p>
        <h2>“${esc(data.query)}”</h2>
        <p>We found it at the trusted shops below, but they did not show a price we could check, so we cannot say which is cheapest. Their links open the product on their own site.</p>
      </div>
      ${alsoAtHtml(data)}
      ${state.base && state.base.toLowerCase() !== data.query.toLowerCase() ? `<p><button type="button" class="btn" data-search="${esc(state.base)}" data-keep-base>Back to “${esc(state.base)}”</button></p>` : ''}`;
    return;
  }
  if (!data.groups.length) {
    el.innerHTML = `
      <div class="searching">${SPOTS.empty}
        ${originHtml(data)}
        <p class="searching-label">Search finished: nothing found</p>
        <h2>“${esc(data.query)}”</h2>
        <p>We looked at ${data.listingsSeen} listings, but none matching what you typed came from a seller we trust. Rather than send you to a marketplace or an unknown shop, we show nothing.</p>
        <p class="muted">Try the brand and product name without extra words, or check the spelling.</p>
        <div class="problem-actions"><button type="button" class="btn" data-focus-search>Search again</button></div>
      </div>
      ${alsoAtHtml(data)}
      ${state.base && state.base.toLowerCase() !== data.query.toLowerCase() ? `<p><button type="button" class="btn" data-search="${esc(state.base)}" data-keep-base>Back to “${esc(state.base)}”</button></p>` : ''}`;
    return;
  }
  const note = (data.exact ? '' : 'No exact match. These are the closest we found. ') + sizeNote(data)
    + (data.affiliate ? 'Some links earn us commission. You pay the same.' : '');

  // The single cheapest price anywhere in these results, so it is the first thing seen.
  const best = data.groups.reduce((b, g) => (!b || g.from < b.g.from ? { g } : b), null).g;
  const prices = data.groups.reduce((n, g) => n + g.retailers, 0);
  const shopSet = {};
  data.groups.forEach((g) => (g.offers || []).forEach((o) => { if (o.retailer) shopSet[o.retailer] = 1; }));
  const shops = Math.max(Object.keys(shopSet).length, data.groups.reduce((m, g) => Math.max(m, g.retailers || 0), 0));
  const found = `${prices} ${prices === 1 ? 'price' : 'prices'} from ${shops} ${shops === 1 ? 'shop' : 'shops'}`;

  el.innerHTML = `
    <div class="results-head">
      <div class="intro">
        ${state.base && state.base.toLowerCase() !== data.query.toLowerCase() ? `<p class="crumb"><button type="button" data-search="${esc(state.base)}" data-keep-base>‹ Back to “${esc(state.base)}”</button></p>` : ''}
        <p class="searching-label">${found}</p>
        <h2>${esc(data.query)}</h2>
        ${note ? `<p>${note}</p>` : ''}
        ${valueHtml(data, best)}
        ${deeperHtml(data, shops)}
        <div class="summary-actions"><button type="button" class="btn btn-ghost" data-focus-search>Change search</button>${data.groups.length > 1 ? '<button type="button" class="btn btn-ghost" data-jump-filters>Filters and sorting</button>' : ''}</div>
        <details class="res-info"><summary>About these prices</summary><p class="fine">${checkedSummary(data)} Prices as of ${when(data.fetchedAt)}. Totals include delivery where the shop shows its cost; others are marked “Excl. delivery”.</p></details>
      </div>
      <div class="best-bar">
        <span class="best-label">Lowest price found</span>
        <span class="best-price">${money(best.from)}</span>
        <span class="best-what">${esc(best.label)}</span>
        ${shareButtonHtml(data, best)}
      </div>
    </div>
    ${originHtml(data)}
    ${specificHtml(data)}
    ${filtersHtml(data)}
    <div id="groupList"></div>
    ${refineHtml(data)}
    ${alsoAtHtml(data)}`;
  renderGroups();
}

// While a search runs: one clear panel saying what is being searched for, what is
// happening now, and where the results will appear. The steps describe what the
// search does; they move on a timer because the server answers in one go.
let stepTimers = [];
// True things worth knowing, shown one at a time while the search runs. No made-up numbers.
const WAIT_TIPS = [
  ['Why it takes a moment', 'We visit each shop’s own website to check today’s price, rather than trusting an old price list.'],
  ['Only trusted shops', 'Marketplace sellers and overseas drop-shippers are left out, so every shop you see is a UK retailer we have checked.'],
  ['Tip', 'Adding a model number, size or colour gets you an exact match, e.g. “AF400UK” or “9.5L black”.'],
  ['Delivery', 'Prices are for the item. Delivery is added at the shop’s checkout, so glance at it before you pay.'],
  ['Watch a price', 'Tap “Watch price” on any result and we will let you know if it drops.'],
  ['Like for like', 'We group the same product together, so you compare the same size and model, not a cheaper look-alike.'],
  ['Free to look', 'Every price is free to see. Only the name of the very cheapest shop is locked, and you choose whether to unlock it.'],
];
let tipTimer = null, clockTimer = null;
function stopSearchingTimers() {
  stepTimers.forEach(clearTimeout); stepTimers = [];
  clearInterval(tipTimer); clearInterval(clockTimer); tipTimer = clockTimer = null;
}
function showSearching(q) {
  stopSearchingTimers();
  const el = $('#results');
  el.setAttribute('aria-busy', 'true');
  const lv = ((state.config && state.config.levels) || []).filter((l) => l.name === currentLevel())[0];
  el.innerHTML = `
    <div class="searching" role="status">
      <div class="searching-top">
        <span class="search-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <div>
          <p class="searching-label">Searching now${lv ? ` · ${esc(lv.label)} search` : ''}</p>
          <h2>“${esc(q)}”</h2>
        </div>
        <span class="search-clock" aria-hidden="true">0:00</span>
      </div>
      <div class="track"><div class="runner"></div></div>
      <ol class="search-steps">
        <li class="active"><span>Finding shops</span></li>
        <li><span>Trusted sellers only</span></li>
        <li><span>Matching the product</span></li>
        <li><span>Checking prices</span></li>
      </ol>
      <div class="early" hidden></div>
      <div class="wait-tip" aria-live="off"><p class="wt-h"></p><p class="wt-b"></p><span class="wt-dots"></span></div>
      <p class="muted search-note">${lv && /^(quick|standard)$/.test(lv.name) ? 'Usually 10 to 15 seconds.' : 'Up to a minute.'}</p>
    </div>
    <div class="skeleton" aria-hidden="true">
      <div class="sk-head"><span class="sk-line w60"></span><span class="sk-line w30"></span></div>
      <div class="sk-row">${'<div class="sk-card"><span class="sk-img"></span><span class="sk-line w50"></span><span class="sk-line w80"></span><span class="sk-line w70"></span></div>'.repeat(4)}</div>
    </div>`;
  // The steps follow the server: finding first; once it is checking prices on the shops'
  // own pages, the trusted-list and matching steps are done too. No guessing on a timer.
  showStage('finding');
  // A real clock, and an honest note if it runs long.
  const started = Date.now(), clock = el.querySelector('.search-clock'), note = el.querySelector('.search-note');
  clockTimer = setInterval(() => {
    if (!clock.isConnected) return stopSearchingTimers();
    const s = Math.floor((Date.now() - started) / 1000);
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s === 30) note.textContent = 'Still checking. Some shops are slow to answer.';
    if (s === 60) note.textContent = 'Taking longer than usual. Still going.';
  }, 1000);
  // Tips, one at a time.
  const box = el.querySelector('.wait-tip');
  let n = Math.floor(Math.random() * WAIT_TIPS.length);
  const showTip = () => {
    if (!box.isConnected) return;
    const t = WAIT_TIPS[n++ % WAIT_TIPS.length];
    box.classList.remove('in');
    setTimeout(() => {
      box.querySelector('.wt-h').textContent = t[0];
      box.querySelector('.wt-b').textContent = t[1];
      box.classList.add('in');
    }, 250);
  };
  showTip();
  tipTimer = setInterval(showTip, 6000);
}

function showStage(stage, found) {
  const steps = [...document.querySelectorAll('#results .search-steps li')];
  if (!steps.length) return;
  // How many shops have shown a price so far: the real number, from the search itself.
  if (found > 0) steps[0].firstElementChild.textContent = `${found} ${found === 1 ? 'shop' : 'shops'} found`;
  const upTo = stage === 'checking' ? 3 : 0;
  steps.forEach((li, i) => { li.className = i < upTo ? 'done' : i === upTo ? 'active' : ''; });
}

// The first prices read on shops' own pages, while the search is still running. The cheapest
// shop's name is never sent, and shops that could still turn out the cheapest have no name.
function showEarly(e) {
  const box = document.querySelector('#results .early');
  if (!box || !e || !(e.low > 0)) return;
  const rows = (e.others || []).map((o) => `<li><span>${o.shop ? esc(o.shop) : 'Another shop'}</span><strong>${money(o.price)}</strong></li>`).join('');
  box.innerHTML = `<p class="early-low">Lowest so far <strong>${money(e.low)}</strong></p><ul>${rows}</ul><p class="early-note">First prices from ${e.shops} shops. Still looking for a cheaper one.</p>`;
  box.hidden = false;
}

function setSearchBusy(busy) {
  const btn = $('#searchForm button[type=submit]');
  btn.disabled = busy;
  btn.querySelector('.go-text').textContent = busy ? 'Searching' : 'Compare prices'; // keep the phone arrow icon
  btn.setAttribute('aria-label', busy ? 'Searching' : 'Compare prices');
  const mini = $('#miniForm button');
  mini.disabled = busy;
  mini.textContent = busy ? 'Searching' : 'Search';
}

// ---------- vague searches: tap to choose, before any credit is used ----------
let picking = 0; // a newer search or choice cancels an older one
async function startSearch(raw) {
  const q = raw.trim().replace(/\s+/g, ' ');
  if (q.length < 2) return;
  const run = ++picking;
  state.base = ''; state.origin = null; state.query = q;
  $('#q').value = q;
  $('#miniQ').value = q;
  document.body.classList.add('searched');
  showSearching(q);
  setSearchBusy(true);
  $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  let o = null;
  try {
    for (let i = 0; i < 4; i++) {
      o = await api(`/api/options?q=${encodeURIComponent(q)}${countryParam()}`);
      if (!o.pending || run !== picking) break;
    }
  } catch (err) { o = null; } // the search itself still works
  if (run !== picking) return;
  if (!o || !o.ask) return search(q);
  stopSearchingTimers();
  setSearchBusy(false);
  $('#results').removeAttribute('aria-busy');
  state.pick = { q: q, options: o.options || [], more: o.more || {}, choices: o.choices || [], said: o.said || '', got: {} };
  renderPick();
  $('#results h2').focus({ preventScroll: true });
  $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// Every question on one screen (which one, who for, size, colour), each one tap and none
// of them needed, then one button. Sizes change with who it is for.
function pickLists(p) {
  const lists = [];
  if (p.options.length) lists.push({ key: 'name', ask: Object.keys(p.more).length ? 'What kind' : 'Which one', options: p.options });
  const more = p.got.name ? p.more[p.got.name] : null;
  if (more) lists.push({ key: 'more', ask: 'Which one', options: more });
  p.choices.forEach((c, i) => {
    const who = p.got.who || '';
    if (c.units) { // shoes: UK, EU or US sizes
      const u = c.units.filter((x) => x.name === (p.unit || 'UK'))[0] || c.units[0];
      lists.push({ key: c.key, ask: 'Size', small: true, options: (u.by && u.by[who]) || u.options, before: u.before, units: c.units.map((x) => x.name), unit: u.name });
      return;
    }
    lists.push({ key: c.key || 'c' + i, ask: c.ask, small: c.small, options: (c.by && c.by[who]) || c.options, before: (c.beforeBy ? c.beforeBy[who] : c.before) || '' });
  });
  return lists;
}
function renderPick() {
  const p = state.pick;
  const lists = pickLists(p);
  for (const l of lists) if (p.got[l.key] && l.options.indexOf(p.got[l.key]) === -1) p.got[l.key] = ''; // a size they do not come in
  $('#results').innerHTML = `<div class="searching pick">
      <p class="searching-label">${esc(p.q)}</p>
      <h2 tabindex="-1">Tap what you want</h2>
      ${lists.map((l) => `<fieldset class="pick-list${l.small ? ' pick-small' : ''}"><legend>${esc(l.ask)}</legend>${l.units ? `<div class="pick-units" role="group" aria-label="Which sizes">${l.units.map((u) => `<button type="button" data-pick-unit="${esc(u)}" aria-pressed="${u === l.unit}">${esc(u)}</button>`).join('')}</div>` : ''}
        <div>${l.options.map((x) => `<button type="button" class="pick-chip" data-pick="${esc(x)}" data-pick-list="${esc(l.key)}" aria-pressed="${p.got[l.key] === x}">${esc(x)}</button>`).join('')}</div></fieldset>`).join('')}
      <div class="pick-go"><button type="button" class="btn" data-pick-go>Compare prices</button></div>
    </div>`;
}
function takePick(list, v) {
  const p = state.pick;
  if (!p) return;
  p.got[list] = p.got[list] === v ? '' : v; // a second tap takes it off
  if (list === 'name') p.got.more = '';
  renderPick();
  for (const b of document.querySelectorAll('[data-pick]')) if (b.dataset.pick === v && b.dataset.pickList === list) b.focus({ preventScroll: true });
}
function pickUnit(u) {
  const p = state.pick;
  if (!p || p.unit === u) return;
  p.unit = u;
  p.got.size = ''; // a UK 9 is not an EU 9
  renderPick();
  const b = document.querySelector('[data-pick-unit][aria-pressed="true"]');
  if (b) b.focus({ preventScroll: true });
}
// The choices as one search ("Nike Air Force 1 men's black size 9"), saying nothing twice.
function pickedSearch(p) {
  const name = p.got.more || p.got.name || '';
  let text = name || p.q;
  const plain = (t) => ` ${t.toLowerCase().replace(/['’]/g, '')} `;
  const add = (t) => { if (t && plain(text).indexOf(plain(t)) === -1) text += ' ' + t; };
  if (name) p.said.split(/\s+(?!\d)/).forEach(add);
  const lists = pickLists(p).filter((l) => l.key !== 'name' && l.key !== 'more');
  for (const l of lists.filter((x) => !x.before).concat(lists.filter((x) => x.before))) {
    const v = p.got[l.key];
    if (v) add(l.before ? l.before + v : l.key === 'who' || l.key === 'colour' ? v.toLowerCase() : v);
  }
  return text.slice(0, 120);
}
function goPick() {
  const p = state.pick;
  if (!p) return;
  state.base = p.q;
  search(pickedSearch(p), { keepBase: true });
}

async function search(query, { push = true, keepBase = false, origin = null } = {}) {
  const q = query.trim().replace(/\s+/g, ' ');
  if (q.length < 2) return;
  picking++;
  state.pick = null;
  state.origin = origin;
  if (!keepBase || !state.base) state.base = q;
  state.query = q;
  rememberSearch(state.base);
  $('#q').value = q;
  $('#miniQ').value = q;
  document.title = `${q}: lowest prices | ${state.config ? state.config.siteName : 'Shrewd'}`;
  if (push) {
    const from = state.base !== q ? `&from=${encodeURIComponent(state.base)}` : '';
    history.pushState({}, '', `/?q=${encodeURIComponent(q)}${from}`);
  }
  const el = $('#results');
  document.body.classList.add('searched'); // the home page's introduction steps aside for the results
  showSearching(q);
  setSearchBusy(true);
  requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  try {
    // Ask in short requests until the search is done, so slow or filtered networks
    // (school and work wifi) do not cut it off part-way.
    let data;
    for (let i = 0; i < 180; i++) {
      data = await api(`/api/search?quick=1&wait=2&level=${encodeURIComponent(currentLevel())}&q=${encodeURIComponent(q)}${countryParam()}${landingSrc ? `&src=${landingSrc}` : ''}`);
      if (!data.pending || state.query !== q) break;
      if (data.stage) showStage(data.stage, Math.max(data.found || 0, (data.early && data.early.shops) || 0));
      if (data.early) showEarly(data.early);
      await new Promise((r) => setTimeout(r, 150)); // each request already waits a few seconds
    }
    if (data.pending) throw new Error('The search is taking too long. Please try again.');
    if (state.query !== q) return; // a newer search has taken over
    stopSearchingTimers();
    renderResults(data);
    if ('allowance' in data) renderAllowance(data.allowance);
    showNudges(data);
    dropPrice(data);
    if (window.ShrewdFeel && data.groups && data.groups.length) window.ShrewdFeel.buzz('done'); // prices are ready
  } catch (err) {
    if (state.query !== q) return;
    stopSearchingTimers();
    el.innerHTML = problemHtml(q, err);
  }
  stepTimers.forEach(clearTimeout);
  el.removeAttribute('aria-busy');
  setSearchBusy(false);
  // Bring the finished results to the top once the page has laid them out.
  requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

// The lowest price counts down from the dearest shop's price, once, as the results arrive.
function dropPrice(data) {
  const g = data.groups && data.groups[0];
  if (!g || !g.offers || g.offers.length < 2 || !window.requestAnimationFrame) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const low = g.offers[0].price, high = Math.max.apply(null, g.offers.map((o) => o.price || 0));
  const els = [...document.querySelectorAll('#results .best-price, #groupList .group:first-child .shop:first-child .price')].filter((e) => e.textContent === money(low));
  if (!(high > low) || !els.length) return;
  const t0 = performance.now(), ms = 900;
  (function step(now) {
    const k = Math.min(1, Math.max(0, (now - t0) / ms)), left = Math.pow(1 - k, 3);
    els.forEach((e) => { e.textContent = money(k < 1 ? low + (high - low) * left : low); });
    if (k < 1) requestAnimationFrame(step);
    else els.forEach((e) => e.classList.add('landed'));
  })(t0);
}

// ---------- price history (dates and prices only; never which shop) ----------
const shortDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function sparkline(points) {
  const w = 84, h = 22, pad = 2;
  const prices = points.map(function (p) { return p[1]; });
  const lo = Math.min.apply(null, prices), hi = Math.max.apply(null, prices);
  const t0 = Date.parse(points[0][0]), t1 = Date.parse(points[points.length - 1][0]);
  const xy = points.map(function (p) {
    const x = t1 > t0 ? pad + ((Date.parse(p[0]) - t0) / (t1 - t0)) * (w - pad * 2) : w / 2;
    const y = hi > lo ? pad + (1 - (p[1] - lo) / (hi - lo)) * (h - pad * 2) : h / 2;
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  });
  const last = xy[xy.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Lowest price over the last ${points.length} days we have data for, from ${money(lo)} to ${money(hi)}"><polyline points="${xy.map(function (p) { return p.join(','); }).join(' ')}"/><circle cx="${last[0]}" cy="${last[1]}" r="2.2"/></svg>`;
}
function historyHtml(h, now) {
  if (!h || !h.points || !h.points.length) return '';
  if (h.points.length < 2) return `<p class="history"><span>First time we have seen this price. We will track it from here.</span></p>`;
  const parts = [];
  if (h.cheapest30) parts.push('<strong class="history-good">Cheapest in 30 days</strong>');
  parts.push(h.low < now - 0.005 ? `Lowest we've seen: <strong>${money(h.low)}</strong> on ${shortDay(h.lowOn)}` : `Lowest we've seen since ${shortDay(h.since)}`);
  return `<p class="history">${sparkline(h.points)}<span>${parts.join(' · ')}</span></p>`;
}

// ---------- paste a link ----------
function looksLikeLink(v) { return /^(https?:\/\/|www\.)\S+$/i.test(String(v || '').trim()); }
function originHtml(data) {
  const o = state.origin;
  if (!o) return '';
  if (o.kind === 'link') {
    let cmp = '';
    if (o.price && data.groups && data.groups.length) {
      const best = data.groups.reduce(function (b, g) { return Math.min(b, g.from); }, Infinity);
      cmp = best < o.price - 0.005 ? ` We found it for up to <strong>${money(o.price - best)}</strong> less below.` : ' That is as low as anything we found.';
    }
    return `<div class="origin"><p class="searching-label">Comparing</p><h3>${esc(o.name)}</h3>
      <p>From the link you pasted${o.price ? `: <a href="${esc(o.url)}" target="_blank" rel="sponsored nofollow noopener">${esc(o.shop)}</a> sells it for <strong>${money(o.price)}</strong>.${cmp}` : ` (<a href="${esc(o.url)}" target="_blank" rel="sponsored nofollow noopener">${esc(o.shop)}</a>). We could not read that shop's price.`}</p></div>`;
  }
  if (o.kind === 'photo') {
    return `<div class="origin photo-origin">${photoThumb()}<div><p class="searching-label">From your photo</p><p>Not right? ${photos.length === 1 ? '<button type="button" class="text-link" data-photo-close>Add a close-up</button> or ' : ''}<button type="button" class="text-link" data-photo-again>${photos.length === 1 ? 'start again' : 'Try another photo'}</button></p></div></div>`;
  }
  if (o.kind === 'barcode') {
    return `<div class="origin"><p class="searching-label">Scanned barcode ${esc(o.code)}</p><p>${o.name ? `Comparing: <strong>${esc(o.name)}</strong>` : 'We could not find a name for this barcode, so we searched the number itself. If the results look wrong, type the product name instead.'}</p></div>`;
  }
  return '';
}
// ---------- search with a photo ----------
let photos = [], photoRun = 0, photoClose = false; // photoClose: the next picture is a close-up of the same thing
const photoThumb = () => (photos.length ? `<div class="photo-thumbs">${photos.map((p) => `<img class="photo-thumb" src="${esc(p)}" alt="Your photo">`).join('')}</div>` : '');
let photoName = '';
// Shrinks the picture on the device: quicker on mobile data, and it drops any location
// details stored inside the original.
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file), img = new Image();
    const done = () => URL.revokeObjectURL(src);
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      done();
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { done(); reject(new Error('We could not open that photo. Please try another.')); };
    img.src = src;
  });
}
function photoPanel(title, body) {
  document.body.classList.add('searched');
  const tip = $('#shrewdBot');
  if (tip) tip.remove();
  $('#results').innerHTML = `<div class="searching photo-panel" role="status">${photoThumb()}<h2>${esc(title)}</h2>${body}</div>`;
  $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function searchPhoto(file) {
  const run = ++photoRun;
  const close = photoClose && photos.length === 1;
  photoClose = false;
  if (!close) photos = [];
  stopSearchingTimers();
  state.query = ''; // a search still running must not replace the photo screen
  setSearchBusy(false);
  const looking = () => photoPanel('Working it out', '<div class="track"><div class="runner"></div></div>');
  looking();
  try {
    const small = await shrinkPhoto(file);
    if (run !== photoRun) return;
    photos.push(small);
    looking();
    const r = await api('/api/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photos: photos }) });
    if (run !== photoRun || state.query) return;
    photoName = (r.names || [])[0] || '';
    // Sure, or a close-up has already been given: straight to the prices.
    if (photoName && (r.sure || close)) return pickPhoto();
    if (close) return photoPanel('We could not work that out', photoAgain());
    // One more picture settles it, which is easier than choosing from a list.
    photoPanel('One more photo', `<p>Get close to the name or label.</p><div class="problem-actions"><button type="button" class="btn" data-photo-close>Take close-up</button>${photoName ? '<button type="button" class="btn btn-ghost" data-photo-pick>Skip</button>' : ''}</div>`);
  } catch (err) {
    if (run !== photoRun || state.query) return;
    photoPanel(err && err.message ? err.message : 'We could not check that photo. Please try again.', photoAgain());
  }
}
const photoAgain = () => '<div class="problem-actions"><button type="button" class="btn" data-photo-again>Try another photo</button><button type="button" class="btn btn-ghost" data-focus-search>Type it instead</button></div>';
function pickPhoto() { search(photoName, { origin: { kind: 'photo', name: photoName } }); }

function linkProblem(msg) {
  $('#results').innerHTML = `<div class="searching" role="alert">${SPOTS.oops}<p class="searching-label">Paste a link</p><h2>We could not use that link</h2><p>${esc(msg)}</p><div class="problem-actions"><button type="button" class="btn" data-focus-search>Type the product name</button></div></div>`;
}
async function searchLink(raw) {
  const el = $('#results');
  el.innerHTML = `<div class="searching" role="status"><p class="searching-label">Reading your link</p><h2>Finding the product name…</h2><div class="track"><div class="runner"></div></div><p class="muted">This takes a few seconds. It does not use a search until we know what the product is.</p></div>`;
  $('#q').value = '';
  $('#miniQ').value = '';
  let info;
  try { info = await api(`/api/link?url=${encodeURIComponent(String(raw).trim())}`); }
  catch (err) { return linkProblem(err && err.message ? err.message : 'We could not read that page. Please type the product name instead.'); }
  if (!info.ok) return linkProblem(info.error || 'We could not read that page. Please type the product name instead.');
  search(info.name, { origin: { kind: 'link', name: info.name, shop: info.shop, url: info.url, price: info.price } });
}
async function pasteLink() {
  let text = '';
  try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
  if (looksLikeLink(text)) return searchLink(text);
  const q = $('#q');
  q.value = '';
  q.placeholder = 'Paste a shop link here, e.g. https://www.argos.co.uk/product/…';
  q.focus();
  toast('Paste the product link into the search box, then press Enter.');
}

// ---------- barcode ----------
let scanStream = null, scanTimer = null;
function closeScanner() {
  clearTimeout(scanTimer);
  if (scanStream) scanStream.getTracks().forEach(function (t) { t.stop(); });
  scanStream = null;
  $('#scanner').hidden = true;
}
async function openScanner() {
  $('#scanner').hidden = false;
  $('#scanCode').value = '';
  const video = $('#scanVideo');
  video.hidden = true;
  const canDetect = 'BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
  if (!canDetect) { $('#scanStatus').textContent = 'Your browser cannot read barcodes with the camera. Type the number under the stripes instead.'; $('#scanCode').focus(); return; }
  $('#scanStatus').textContent = 'Point your camera at the barcode.';
  try {
    const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = scanStream;
    video.hidden = false;
    await video.play();
    const tick = async function () {
      if (!scanStream) return;
      try {
        const found = await detector.detect(video);
        if (found.length && /^\d{8,14}$/.test(found[0].rawValue)) { const code = found[0].rawValue; closeScanner(); return searchBarcode(code); }
      } catch (e) { /* try again */ }
      scanTimer = setTimeout(tick, 300);
    };
    tick();
  } catch (err) {
    closeScanner();
    $('#scanner').hidden = false;
    $('#scanStatus').textContent = 'We could not use the camera. Type the number under the stripes instead.';
    $('#scanCode').focus();
  }
}
async function searchBarcode(code) {
  let name = null;
  try { const r = await api(`/api/barcode?code=${encodeURIComponent(code)}`); name = r.name || null; } catch (e) { name = null; }
  search(name || code, { origin: { kind: 'barcode', code: code, name: name } });
}

// ---------- payments ----------
// A plan in searches, not credits: how many Standard ones its credits are enough for.
const planSearches = (p) => {
  const std = ((state.config && state.config.levels) || []).filter((l) => l.name === 'standard')[0];
  return p.unlimited ? 'unlimited searches' : p.openLevels ? 'unlimited Quick and Standard searches' : std && std.credits ? Math.floor(p.credits / std.credits) + ' Standard searches' : p.credits + ' credits';
};
// The free start, in words: one month or three.
const freeIs = (one, three) => (state.config && state.config.freeMonth && state.config.freeMonth.months === 3 ? three : one);
// "£2.99 a month", or both parts together while the first month is free.
const startsFree = (p) => Boolean(state.config && state.config.freeMonth && p && !p.gold); // Gold is paid for from the first day
const planCost = (p) => (startsFree(p) ? freeIs('first month free, then ', 'first three months free, then ') : '') + shortMoney(p.price) + ' a month';
const perMonth = (p) => planSearches(p) + (p.unlimited || p.openLevels ? '' : ' a month');
// The plan the buttons offer: Plus when it is on sale, otherwise the first one that is.
const joinPlan = (c) => (c.plans || []).filter((p) => p.id === 'plus')[0] || (c.plans || [])[0];
const longDay = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const moneyShort = (n) => (n < 1 ? Math.round(n * 100) + 'p' : shortMoney(n));
// Before a real payment, the shopper agrees to the terms and to seeing the deal straight
// away, which the law requires before the 14-day right to cancel can end.
function agreeThen(kind, offerId) {
  if (state.config.payments !== 'live') return checkout(kind, offerId);
  const c = state.config || {};
  const plan = (c.plans || []).filter((p) => p.id === kind)[0];
  const pack = (c.packs || []).filter((p) => p.id === kind)[0];
  const free = startsFree(plan) ? longDay(c.freeMonth.until) : '';
  let title, price, points, tick;
  if (kind === 'unlock') {
    title = 'Unlock the cheapest shop';
    price = shortMoney(unlockPriceOf(lockedOffer(offerId))) + ', one payment';
    points = ['You see the shop and its link straight away.',
      'If the shop charges more than we showed, or has sold out, when you open the link within 24 hours, email us within 14 days for a full refund.'];
    tick = 'Show me the deal straight away. I understand that once it is shown, I cannot cancel it.';
  } else if (kind === 'look') {
    title = 'Gold look';
    price = moneyShort(c.look.price) + ', one payment';
    points = ['Changes the colours of Shrewd for you. It does not change prices or searches.',
      c.account ? 'Saved to your account, so it works on any device you log in on.' : 'Works on this device. Log in first to have it on all your devices.'];
    tick = 'Give me the look straight away. I understand that once I have it, I cannot cancel the purchase.';
  } else if (pack) {
    title = pack.credits + ' credits';
    price = shortMoney(pack.price) + ', one payment';
    points = ['Added to your account straight away.', 'They never expire, and are used once your other credits run out.'];
    tick = 'Add my credits straight away. I understand that once they are added, I cannot cancel the purchase.';
  } else {
    const name = plan ? plan.name : 'Membership';
    title = 'Join ' + name;
    price = (plan ? shortMoney(plan.price) : '') + ' a month';
    points = [(plan ? (plan.unlimited ? 'Unlimited searches at every level, ' : plan.openLevels ? 'Unlimited Quick and Standard searches, ' + plan.credits + ' credits a month for deeper ones, ' : planSearches(plan) + ' a month (' + plan.credits + ' credits), ') : '') + 'and every cheapest shop unlocked' + (kind === 'pro' || kind === 'gold' ? ', with no adverts.' : '.'),
      ...(kind === 'gold' ? ['10 credits as a welcome gift, and 10 more credits a month for each month you stay, up to ' + (plan ? plan.credits + 40 : 120) + '.', 'The Gold look, and a gold coin to find each day worth 1 credit.'] : []),
      'Renews each month until you cancel. Cancel any time from Your account; it stays on until the end of the month you paid for.'];
    tick = 'Start my plan straight away.';
    if (free) { // the price after the free month is always shown here, next to the button
      title = freeIs('Your first month is free', 'Your first three months are free');
      price = '£0 today, then ' + shortMoney(plan.price) + ' a month';
      points = [`Your card is not charged until ${free}. From then it is ${shortMoney(plan.price)} a month until you cancel.`,
        `Cancel any time under Your account. Cancel before ${free} and you pay nothing.`,
        'We email you a reminder a week before the first payment.', points[0]];
      tick = `I understand I will pay ${shortMoney(plan.price)} a month from ${free} unless I cancel.`;
    }
  }
  const d = document.createElement('dialog');
  d.className = 'agree';
  d.innerHTML = `
    <form method="dialog">
      <h2>${esc(title)}</h2>
      <p class="agree-price">${esc(price)}</p>
      <ul class="agree-points">${points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <label class="agree-tick"><input type="checkbox" required><span>${esc(tick)} I agree to the <a href="/terms.html" target="_blank" rel="noopener">terms of use</a>.</span></label>
      <div class="agree-actions">
        <button type="button" class="btn btn-ghost" value="cancel">Cancel</button>
        <button type="submit" class="btn" value="ok">Continue to payment</button>
      </div>
    </form>`;
  document.body.appendChild(d);
  d.querySelector('[value="cancel"]').addEventListener('click', () => d.close('cancel'));
  d.addEventListener('close', () => {
    const ok = d.returnValue === 'ok';
    d.remove();
    if (ok) checkout(kind, offerId);
  });
  d.showModal();
}

// Plans and credit packs. Packs are kept on an account, so they need a login first.
function buy(kind) {
  const c = state.config || {};
  if (/^pack/.test(kind) && !c.account) {
    needAccount('signup', 'Credit packs are kept on your account, so they work on any device. Sign up free or log in first.', () => agreeThen(kind));
    return;
  }
  if (kind === 'gold' && !c.account) {
    needAccount('signup', 'Your Gold membership is kept on your account. Sign up free or log in first.', () => agreeThen(kind));
    return;
  }
  if ((c.plans || []).some((p) => p.id === kind && startsFree(p)) && !c.account) {
    needAccount('signup', 'Your free membership is kept on your account. Sign up free or log in first.', () => agreeThen(kind));
    return;
  }
  agreeThen(kind);
}

async function checkout(kind, offerId) {
  try {
    const { url } = await api(`/api/checkout?x=1${countryParam()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, offerId, q: state.query }),
    });
    location.href = url;
  } catch (err) {
    banner(err.message);
    $('#banner').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

async function manageMembership() {
  try {
    const { url } = await api('/api/portal', { method: 'POST' });
    location.href = url;
  } catch (err) {
    banner(err.message);
  }
}

// ---------- unlocked deals ----------
function renderDeals() {
  const deals = state.config.unlocks || [];
  $('#dealsBtn').hidden = deals.length === 0;
  $('#dealsList').innerHTML = deals
    .slice()
    .reverse()
    .map((d) => `
      <li class="offer">
        ${photo(d.image, d.title)}
        <div><div class="retailer"><span>${esc(d.retailer)}</span></div><div class="title">${esc(d.title)}</div></div>
        <div class="buy"><div class="price">${money(d.price)}</div>
        <a class="btn" href="${esc(d.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer">Go to ${esc(d.retailer)}</a></div>
      </li>`)
    .join('');
}

// ---------- advertising ----------
// With ADSENSE_CLIENT set, each space becomes a live AdSense unit, but only after the
// visitor has accepted advertising cookies (UK rules). Without it, the spaces show as
// labelled placeholders so you can see where adverts will sit.
const CONSENT_KEY = 'adConsent';
const readConsent = () => { try { return localStorage.getItem(CONSENT_KEY); } catch { return null; } };
function setConsent(value) {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* ignore */ }
  $('#consent').hidden = true;
  if (value === 'yes') {
    document.querySelectorAll('.ad[data-filled]').forEach((el) => { el.removeAttribute('data-filled'); el.hidden = false; });
    fillAds();
  }
}

let adScriptLoaded = false;
function loadAdScript(client) {
  if (adScriptLoaded) return;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
  adScriptLoaded = true;
}
function fillAds() {
  const { client, slots } = state.config.ads;
  const consent = readConsent();
  if (client && !consent && !state.config.adFree) $('#consent').hidden = false;
  // Google's Auto ads: with consent, loading the script lets Google place adverts itself
  // (switched on in the AdSense dashboard), even before any ad units are made.
  if (client && consent === 'yes' && !state.config.adFree) loadAdScript(client);
  for (const el of document.querySelectorAll('.ad:not([data-filled])')) {
    el.dataset.filled = '1';
    // No advert account set up yet, or an ad-free plan: no empty boxes either.
    if (!client || state.config.adFree) { el.hidden = true; continue; }
    const slot = slots[el.dataset.slot];
    if (!slot || consent !== 'yes') { el.hidden = true; continue; }
    loadAdScript(client);
    el.classList.add('live');
    el.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(client)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }
}

// ---------- start ----------
function applyMarket(m) {
  const lede = $('.lede');
  if (!m || !lede) return;
  setCurrency(m.currency);
  const re = $('#reassure');
  if (!m.home && re) re.textContent = `Well-known shops that deliver to ${m.name}. No open marketplaces such as eBay, Temu or AliExpress.`;
  if (!m.home) lede.textContent = `Compares shops that deliver to ${m.name}, cheapest first, in ${m.currency}.`;
  let box = $('#market');
  if (!box) { box = document.createElement('p'); box.id = 'market'; box.className = 'market'; $('#searchOpts').appendChild(box); }
  let names = null;
  try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { names = null; }
  const label = (code) => (names ? names.of(code) : code);
  const opts = COUNTRIES.indexOf(m.country) === -1 ? [m.country].concat(COUNTRIES) : COUNTRIES;
  box.innerHTML = `<label for="countryPick">Shopping in</label> <select id="countryPick">${opts.map((c) => `<option value="${c}"${c === m.country ? ' selected' : ''}>${esc(label(c))}</option>`).join('')}</select> <span class="muted">Prices in ${esc(m.currency)}</span>`;
  $('#optText').textContent = m.country === 'GB' ? 'UK' : label(m.country);
  $('#countryPick').addEventListener('change', (e) => {
    try { localStorage.setItem(COUNTRY_KEY, e.target.value); } catch { /* private mode */ }
    location.reload();
  });
}
// Partner shops panel (adverts): approved affiliate shops in a fresh random order each
// visit, so every partner gets seen. UK only, as they are UK shops.
let partnersShown = false;
// Pro and Gold pay for no adverts, so none of ours show either. The owner still sees them,
// to check how the site looks to everyone else.
const paidNoAds = () => Boolean(state.config && state.config.adFree && !state.config.owner);
// Adverts roll by themselves, but you can also scroll them yourself (finger, mouse wheel
// or trackpad). Rolling stops while you touch, hover or scroll them, and carries on a few
// seconds after you leave. The list is drawn twice so the roll loops without a jump.
function autoRoll(win, horizontal, pxPerSec) {
  if (!win || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  let paused = false, resumeAt = 0, last = 0, pos = 0;
  const hold = (ms) => { paused = true; resumeAt = Date.now() + ms; };
  win.addEventListener('pointerenter', () => hold(1e9));
  win.addEventListener('pointerleave', () => hold(2500));
  win.addEventListener('touchstart', () => hold(1e9), { passive: true });
  win.addEventListener('touchend', () => hold(3000), { passive: true });
  win.addEventListener('wheel', () => hold(paused && resumeAt > Date.now() + 1e8 ? 1e9 : 3000), { passive: true });
  win.addEventListener('focusin', () => hold(1e9));
  win.addEventListener('focusout', () => hold(2500));
  const step = (t) => {
    const dt = last ? Math.min(100, t - last) : 0;
    last = t;
    if (paused && Date.now() >= resumeAt) paused = false;
    const half = (horizontal ? win.scrollWidth : win.scrollHeight) / 2;
    const now = horizontal ? win.scrollLeft : win.scrollTop;
    if (paused) pos = now;
    else if (half > 0) {
      pos += (pxPerSec * dt) / 1000;
      if (pos >= half) pos -= half;
      if (horizontal) win.scrollLeft = pos; else win.scrollTop = pos;
    }
    // Scrolled past the copy by hand: wrap round so it never runs out.
    if (paused && half > 0 && now >= half) { if (horizontal) win.scrollLeft = now - half; else win.scrollTop = now - half; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function showPartners(m) {
  const el = $('#partners');
  if (!el || partnersShown || (m && !m.home) || paidNoAds()) return;
  partnersShown = true;
  fetch('/api/partners').then((r) => (r.ok ? r.json() : null)).then((d) => {
    const list = (d && d.shops) || [];
    if (!list.length) return;
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = list[i]; list[i] = list[j]; list[j] = t; }
    const item = (x, hide) => `<li${hide ? ' aria-hidden="true"' : ''}><a href="${esc(x.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer"${hide ? ' tabindex="-1"' : ''}><img src="https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(x.host)}" alt="" width="20" height="20" loading="lazy"><span><strong>${esc(x.name)}</strong><small>${esc(x.host)}</small></span>${icon('out')}</a></li>`;
    // Rolls slowly upwards: the list is drawn twice so the roll loops without a jump.
    // About 3 seconds per shop; pauses on hover or keyboard focus; still if motion is reduced.
    const panel = (box, shops) => {
      box.innerHTML = `<p class="partners-head"><span class="ticker-ad">Ad</span></p>
      <div class="partners-window"><ul class="partners-roll">${shops.map((x) => item(x, false)).join('')}${shops.map((x) => item(x, true)).join('')}</ul></div>`;
      box.hidden = false;
      autoRoll(box.querySelector('.partners-window'), false, 18);
    };
    // Wide screens: half the shops down each side. Phones: one box with them all.
    const left = $('#partnersLeft');
    const half = Math.ceil(list.length / 2);
    // Wide screens: the side panels sit at the top of the page itself (not inside the
    // page content), so they stay put while you scroll.
    if (window.matchMedia && matchMedia('(min-width: 1260px) and (pointer: fine)').matches) {
      document.body.appendChild(el);
      const lp = $('#partnersLeft');
      if (lp) document.body.appendChild(lp);
    }
    panel(el, list);
    // A slim banner across the very top of the page, on every screen, with the partner
    // shops sliding along it. Pauses when touched or hovered; still if motion is reduced.
    if (!$('#partnerTicker')) {
      const bar = document.createElement('aside');
      bar.id = 'partnerTicker';
      bar.className = 'ticker';
      bar.setAttribute('aria-label', 'Advertisement: partner shops');
      const chip = (x, hide) => `<a href="${esc(x.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer"${hide ? ' tabindex="-1" aria-hidden="true"' : ''}>${esc(x.name)}</a>`;
      bar.innerHTML = `<span class="ticker-ad">Ad</span><div class="ticker-window"><div class="ticker-roll">${list.map((x) => chip(x, false)).join('')}${list.map((x) => chip(x, true)).join('')}</div></div>`;
      document.body.insertAdjacentElement('afterbegin', bar);
      autoRoll(bar.querySelector('.ticker-window'), true, 40);
    }
    if (left && list.length >= 6) panel(left, list.slice(half).concat(list.slice(0, half)));
    document.body.classList.add('has-partners');
    if (window.matchMedia && !matchMedia('(min-width: 1260px) and (pointer: fine)').matches) el.hidden = true; // phones and tablets: the top banner does the job
  }).catch(() => {});
}
// After 30 seconds on the site, once per visit: what other people are searching for
// right now, and this week's deals if there are any. Real data only: with nothing real
// to say, it never appears.
function scheduleNudge() {
  try { if (sessionStorage.getItem('shrewd-nudge')) return; } catch { /* private mode */ }
  setTimeout(() => {
    if (document.hidden || paidNoAds() || document.querySelector('[role="dialog"]:not([hidden])')) return;
    fetch(`/api/nudge?x=1${countryParam()}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      const m = d && d.match;
      if (!m) return; // only when a partner shop has something people are searching for
      try { sessionStorage.setItem('shrewd-nudge', '1'); } catch { /* private mode */ }
      const box = document.createElement('div');
      box.className = 'nudge-pop';
      box.setAttribute('role', 'status');
      const who = `<p><strong>People are searching for <button type="button" class="text-link" data-search="${esc(m.q)}">${esc(m.q)}</button> right now.</strong></p>`;
      const extras = (m.extras || []).map((x) => `<button type="button" class="text-link" data-search="${esc(x.what)}">${esc(x.what)}</button> from ${money(x.from)} at ${esc(x.shop)}`);
      const deals = `<p>Don't miss out on great deals: ${esc(m.shop)} has it from ${money(m.from)}.</p>${extras.length ? `<p>You might also need: ${extras.join('; ')}.</p>` : ''}`;
      box.innerHTML = `${who}${deals}<button type="button" class="nudge-close" aria-label="Close">×</button>`;
      document.body.appendChild(box);
      requestAnimationFrame(() => box.classList.add('show'));
      const close = () => { box.classList.remove('show'); setTimeout(() => box.remove(), 250); };
      box.querySelector('.nudge-close').addEventListener('click', close);
      box.addEventListener('click', (e) => { if (e.target.closest('[data-search]')) close(); });
      setTimeout(close, 15000);
    }).catch(() => {});
  }, 30000);
}
scheduleNudge();
// ---------- Shrewd Bot: a little helper in the corner after a search ----------
// Says which partner shop specialises in what was searched. An advert, so it says so.
let botFaces = 0;
// Drawn afresh each time, as every copy needs its own colour names.
function botFace() {
  const n = 'bf' + (++botFaces);
  return `<svg viewBox="0 0 64 64" aria-hidden="true" class="bot-face"><defs>
    <radialGradient id="${n}a" cx=".34" cy=".16" r="1"><stop offset="0" class="b1"/><stop offset=".48" class="b2"/><stop offset="1" class="b3"/></radialGradient>
    <linearGradient id="${n}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#111C26"/><stop offset="1" stop-color="#2B3E4E"/></linearGradient>
    <radialGradient id="${n}c" cx=".34" cy=".28" r=".8"><stop offset="0" class="p1"/><stop offset="1" class="p2"/></radialGradient>
    <linearGradient id="${n}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <ellipse cx="32" cy="59" rx="15" ry="2.2" fill="#0B1218" opacity=".16"/>
    <path d="M32 18v-8" class="bot-stem" stroke="#8FA3B2" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="7.500" r="4.600" fill="url(#${n}c)"/><circle cx="30.400" cy="5.900" r="1.200" fill="#fff" opacity=".85"/>
    <rect x="3.500" y="28" width="10" height="16" rx="5" fill="url(#${n}a)"/><rect x="50.500" y="28" width="10" height="16" rx="5" fill="url(#${n}a)"/>
    <rect x="8" y="16" width="48" height="40" rx="17" fill="url(#${n}a)"/>
    <path d="M15 27c1.500-5 6-8 11.500-8H38c4 0 8 1.700 10 4.800-4-1.600-8-1.800-13-1.800-8 0-14 .6-20 5z" fill="url(#${n}d)"/>
    <rect x="14" y="25" width="36" height="25" rx="12" fill="url(#${n}b)"/><path d="M19 29.500c2-2 5-2.700 8-2.700h4L22 41c-4-2-6-7-3-11.500z" fill="#fff" opacity=".09"/>
    <g class="bot-eyes"><ellipse cx="24.500" cy="35" rx="4" ry="4.800" fill="#E9F7FF"/><ellipse cx="39.500" cy="35" rx="4" ry="4.800" fill="#E9F7FF"/><circle cx="25.300" cy="35.700" r="2.300" fill="#16242F"/><circle cx="38.700" cy="35.700" r="2.300" fill="#16242F"/><circle cx="24.300" cy="34.200" r="1" fill="#fff"/><circle cx="37.700" cy="34.200" r="1" fill="#fff"/></g>
    <ellipse cx="19.600" cy="42" rx="2.700" ry="1.700" fill="#F29CA8" opacity=".75"/><ellipse cx="44.400" cy="42" rx="2.700" ry="1.700" fill="#F29CA8" opacity=".75"/>
    <path d="M28 42.500c2.300 2.300 5.700 2.300 8 0" class="bot-mouth"/></svg>`;
}
let botFor = '';
function shrewdBot(q) {
  if (!q || q === botFor || paidNoAds()) return;
  botFor = q;
  const old = $('#shrewdBot');
  if (old) old.remove();
  fetch(`/api/bot?q=${encodeURIComponent(q)}${countryParam()}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const t = d && d.tips && d.tips[0];
    if (!t || botFor !== q) return;
    const box = document.createElement('aside');
    box.id = 'shrewdBot';
    box.className = 'shrewd-bot';
    box.setAttribute('aria-label', 'Shrewd Bot (advert)');
    box.innerHTML = `<div class="bot-bubble"><p class="bot-name">Shrewd Bot <span class="ticker-ad">Ad</span></p>
      <p>${t.kind === 'similar' ? `Looking for ${esc(q)}? Our partner <strong>${esc(t.shop)}</strong> sells ${esc(t.about)}, so they may have something similar.` : `Looking for ${esc(q)}? Our partner <strong>${esc(t.shop)}</strong> specialises in ${esc(t.about)}.`}</p>
      <a class="btn bot-go" href="${esc(t.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer">Have a look at ${esc(t.shop)}${icon('out')}</a>
      <button type="button" class="text-link bot-talk">Ask me something</button>
      <button type="button" class="nudge-close" aria-label="Close Shrewd Bot">×</button></div>`;
    // Phones: a slim line under the prices, never on top of them.
    const list = $('#groupList');
    const small = Boolean(window.matchMedia && matchMedia('(max-width: 640px)').matches);
    if (small && !list) return;
    if (small) { box.classList.add('in-page'); list.insertAdjacentElement('afterend', box); }
    else document.body.appendChild(box);
    requestAnimationFrame(() => box.classList.add('show'));
    box.querySelector('.nudge-close').addEventListener('click', () => { box.classList.remove('show'); setTimeout(() => box.remove(), 250); });
    box.querySelector('.bot-talk').addEventListener('click', () => { box.remove(); openBotChat(); });
  }).catch(() => {});
}

// ---------- Shrewd Bot chat: tap the robot in the corner ----------
const BOT_KEY = 'shrewd-bot-chat';
let botMsgs = [];
try { botMsgs = JSON.parse(sessionStorage.getItem(BOT_KEY) || '[]'); } catch { botMsgs = []; }
const saveBot = () => { try { sessionStorage.setItem(BOT_KEY, JSON.stringify(botMsgs.slice(-20))); } catch { /* private mode */ } };
function botLine(m) {
  if (m.role === 'user') return `<div class="bm bm-me">${esc(m.text)}</div>`;
  const chips = (m.searches || []).map((q) => `<button type="button" class="chip bot-chip" data-bot-search="${esc(q)}">Search: ${esc(q)}</button>`).join('');
  const partner = m.partner ? `<a class="bot-partner" href="${esc(m.partner.url)}" target="_blank" rel="sponsored nofollow noopener noreferrer"><span class="ticker-ad">Ad</span> Visit our partner ${esc(m.partner.shop)}${icon('out')}</a>` : '';
  return `<div class="bm bm-bot">${esc(m.text)}${chips ? `<div class="bot-chips">${chips}</div>` : ''}${partner}${m.human ? humanHtml() : ''}</div>`;
}
// Email a person: opens the visitor's own email app with the chat so far filled in for them
// to check before sending. The address is shown too, for anyone without an email app.
function humanHtml() {
  const to = (state.config && state.config.contactEmail) || '';
  if (!to) return '';
  const said = botMsgs.filter((m) => m.role === 'user').slice(-5).map((m) => '- ' + m.text).join('\n');
  const body = 'Hello,\n\nI need help with:\n\n\n' + (said ? 'What I asked Shrewd Bot:\n' + said + '\n' : '');
  return `<div class="bot-human"><a class="btn" href="mailto:${esc(to)}?subject=${encodeURIComponent('Help with Shrewd')}&body=${encodeURIComponent(body)}">Email a person</a>
    <p><strong>${esc(to)}</strong> <button type="button" class="text-link" data-copy-email="${esc(to)}">Copy</button></p><small>We aim to reply within 3 working days. Never send card details or passwords.</small></div>`;
}
// What is on the screen, so the bot can answer "which of these?". A locked shop is never named.
function botPage() {
  const d = state.data;
  if (!d || !d.groups || !d.groups.length || !document.body.classList.contains('searched')) return null;
  return { q: String(d.query || '').slice(0, 100), items: d.groups.slice(0, 6).map((g) => ({ name: String(g.label || '').slice(0, 90), price: money(totalPrice(g.offers[0])), shop: g.offers[0].locked ? '' : g.offers[0].retailer, shops: g.retailers })) };
}
function drawBot() {
  const list = $('#botLog');
  if (!list) return;
  const hello = { role: 'assistant', text: "Hello, I'm Shrewd Bot. Ask me which one to buy, for a present idea, or for help with Shrewd." };
  list.innerHTML = [hello].concat(botMsgs).map(botLine).join('') + (list.dataset.busy ? '<div class="bm bm-bot bm-typing"><span></span><span></span><span></span></div>' + (list.dataset.busy === 'slow' ? '<p class="bot-slow">Still connecting. One moment.</p>' : '') : '');
  list.scrollTop = list.scrollHeight;
}
function openBotChat() {
  let panel = $('#botChat');
  const tip = $('#shrewdBot');
  if (tip) tip.remove();
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'botChat';
    panel.className = 'bot-chat';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat with Shrewd Bot');
    panel.innerHTML = `<header class="bot-chat-head">${botFace()}<div><strong>Shrewd Bot</strong><small>Shopping help and support</small></div><button type="button" class="nudge-close" aria-label="Close chat">×</button></header>
      <div id="botLog" class="bot-log" aria-live="polite"></div>
      <form id="botForm" class="bot-form"><input id="botIn" type="text" maxlength="300" placeholder="Ask me anything" aria-label="Message Shrewd Bot" autocomplete="off"><button type="submit" class="btn">Send</button></form>
      <p class="bot-fine"><button type="button" class="text-link" data-bot-human>Talk to a person</button> · I can make mistakes. Partner suggestions are adverts.</p>`;
    document.body.appendChild(panel);
    panel.querySelector('.nudge-close').addEventListener('click', closeBotChat);
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBotChat(); });
    panel.querySelector('#botForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#botIn');
      const text = input.value.trim();
      const log = $('#botLog');
      if (!text || log.dataset.busy) return;
      input.value = '';
      botMsgs.push({ role: 'user', text });
      log.dataset.busy = '1'; drawBot();
      let reply;
      try {
        // Patient like a search is: if the site is waking up or restarting, it tries again.
        const slow = setTimeout(() => { log.dataset.busy = 'slow'; drawBot(); }, 6000);
        try {
          reply = await api(`/api/bot/chat?x=1${countryParam()}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page: botPage(), messages: botMsgs.filter((m) => !m.failed).slice(-10).map((m) => ({ role: m.role, text: m.text })) }) });
        } finally { clearTimeout(slow); }
      } catch { reply = null; }
      delete log.dataset.busy;
      botMsgs.push(reply && reply.text
        ? { role: 'assistant', text: reply.text, searches: reply.searches || [], partner: reply.partner || null, human: Boolean(reply.human) }
        : { role: 'assistant', failed: true, human: true, text: 'I cannot get through at the moment. Please try again in a minute, or email a person.' });
      saveBot(); drawBot();
    });
    panel.addEventListener('click', (e) => {
      const cp = e.target.closest('[data-copy-email]');
      if (cp) {
        const ok = () => { cp.textContent = 'Copied'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cp.getAttribute('data-copy-email')).then(ok).catch(() => {});
        return;
      }
      if (e.target.closest('[data-bot-human]')) {
        if ($('#botLog').dataset.busy) return;
        botMsgs.push({ role: 'assistant', failed: true, human: true, text: 'Of course. You can email a person at Shrewd here.' });
        saveBot(); drawBot();
        return;
      }
      const b = e.target.closest('[data-bot-search]');
      if (!b) return;
      closeBotChat();
      search(b.getAttribute('data-bot-search'));
    });
  }
  panel.hidden = false;
  document.body.classList.add('bot-open');
  drawBot();
  setTimeout(() => { const i = $('#botIn'); if (i) i.focus(); }, 50);
}
function closeBotChat() {
  const p = $('#botChat');
  if (p) p.hidden = true;
  document.body.classList.remove('bot-open');
  const f = $('#botFab');
  if (f) f.focus();
}
(function addBotFab() {
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'botFab';
  fab.className = 'bot-fab';
  fab.setAttribute('aria-label', 'Chat with Shrewd Bot');
  fab.innerHTML = botFace();
  fab.addEventListener('click', () => { const p = $('#botChat'); if (p && !p.hidden) closeBotChat(); else openBotChat(); });
  document.body.appendChild(fab);
})();
function applyConfig() {
  const c = state.config;
  // The Gold look: remembered here so the Customise panel works on every page.
  if (c.look) {
    try { if (c.look.owned) localStorage.setItem('goldLook', '1'); else localStorage.removeItem('goldLook'); } catch { /* private mode */ }
    // A Gold membership that has ended takes the look with it.
    try { if (!c.look.owned && localStorage.getItem('look') === 'gold' && window.ShrewdTheme) window.ShrewdTheme.keepLook(null); } catch { /* private mode */ }
    // The rare colours are unlocked by staying on Gold.
    try { const sh = localStorage.getItem('goldShade'); if (/^(rose|platinum|diamond)$/.test(sh || '') && window.ShrewdTheme && ((c.gold && c.gold.rare) || []).indexOf(sh) === -1) window.ShrewdTheme.shade('midnight'); } catch { /* private mode */ }
    const gp = (c.plans || []).filter((p) => p.gold)[0];
    window.ShrewdLook = { price: c.look.price, off: c.payments === 'off', member: c.plan === 'gold', rare: (c.gold && c.gold.rare) || [], plan: gp ? shortMoney(gp.price) : '', buy: () => agreeThen('look') };
  }
  applyMarket(c.market);
  showPartners(c.market);
  document.title = `${c.siteName}: the lowest price from shops you can trust`;
  for (const el of document.querySelectorAll('[data-site-name]')) el.textContent = c.siteName;
  const rule = c.unlockRule;
  if (rule) for (const el of document.querySelectorAll('[data-unlock-price]')) el.textContent = `${shortMoney(rule.minPence / 100)} to ${shortMoney(rule.maxPence / 100)}`;
  for (const el of document.querySelectorAll('[data-sub-price]')) el.textContent = shortMoney(c.subscriptionPrice);
  for (const p of c.plans || []) {
    for (const el of document.querySelectorAll(`[data-plan-price="${p.id}"]`)) el.textContent = shortMoney(p.price);
    for (const el of document.querySelectorAll(`[data-plan-credits="${p.id}"]`)) el.textContent = p.credits;
    for (const el of document.querySelectorAll(`[data-plan-searches="${p.id}"]`)) { const t = planSearches(p); el.textContent = t.charAt(0).toUpperCase() + t.slice(1); }
  }
  const liteNow = (c.plans || []).filter((p) => p.id === 'lite')[0];
  for (const el of document.querySelectorAll('[data-lite-open]')) el.hidden = !(liteNow && liteNow.openLevels);
  for (const el of document.querySelectorAll('[data-lite-capped]')) el.hidden = Boolean(liteNow && liteNow.openLevels);
  const goldNow = (c.plans || []).filter((p) => p.id === 'gold')[0], proNow = (c.plans || []).filter((p) => p.id === 'pro')[0];
  for (const el of document.querySelectorAll('[data-gold-open]')) el.hidden = !(goldNow && goldNow.openLevels);
  for (const el of document.querySelectorAll('[data-gold-capped]')) el.hidden = Boolean(goldNow && goldNow.openLevels);
  for (const el of document.querySelectorAll('[data-pro-open]')) el.hidden = !(proNow && proNow.unlimited);
  for (const el of document.querySelectorAll('[data-pro-capped]')) el.hidden = Boolean(proNow && proNow.unlimited);
  if (goldNow) for (const el of document.querySelectorAll('[data-gold-most]')) el.textContent = goldNow.credits + 40;
  const onSale = (c.plans || []).map((p) => p.id);
  for (const el of document.querySelectorAll('[data-plan-card]')) el.hidden = onSale.indexOf(el.dataset.planCard) === -1;
  for (const el of document.querySelectorAll('.plan-grid')) el.dataset.cards = el.querySelectorAll('.plan:not([hidden])').length;
  for (const el of document.querySelectorAll('[data-plan-only]')) el.hidden = onSale.indexOf(el.dataset.planOnly) === -1;
  for (const el of document.querySelectorAll('[data-free-line]')) {
    const p = (c.plans || []).filter((x) => x.id === 'lite')[0];
    el.hidden = !(c.freeMonth && p);
  }
  for (const el of document.querySelectorAll('[data-free-long]')) el.textContent = freeIs('first month', 'first three months');
  for (const el of document.querySelectorAll('[data-price-now]')) el.hidden = Boolean(c.freeMonth);
  for (const el of document.querySelectorAll('[data-free-credits]')) el.textContent = c.freePerWeek;
  if (c.packs && $('#packButtons')) {
    if ($('#packList')) $('#packList').textContent = c.packs.map((p) => `${p.credits} for ${shortMoney(p.price)}`).join(', ');
    $('#packButtons').innerHTML = c.packs.map((p) => `<button type="button" class="btn btn-ghost" data-buy="${esc(p.id)}" ${c.payments === 'off' ? 'disabled' : ''}>${p.credits} credits, ${esc(shortMoney(p.price))}</button>`).join('');
  }
  if (!c.market || c.market.home) $('#reassure').textContent = c.verifiedSellers
    ? `${c.retailerCount} established UK retailers, plus UK businesses with verified identities. No marketplaces, no overseas drop-shippers.`
    : `${c.retailerCount} established UK retailers only. No marketplaces, no overseas drop-shippers.`;
  const m = $('#memberBtn');
  if (c.subscriber) {
    m.textContent = c.canManage ? 'Manage membership' : 'Member';
    m.disabled = !c.canManage;
  } else {
    const p = joinPlan(c);
    m.textContent = c.freeMonth ? `${p.name} is free for ${freeIs('a month', 'three months')}, then ${shortMoney(p.price)} a month` : `${p.name} ${shortMoney(p.price)} a month`;
    m.disabled = c.payments === 'off';
    if (m.disabled) m.title = 'Payments are not connected yet.';
  }
  m.hidden = !c.account && !c.subscriber; // logged out, the header only offers the free log in
  // Phones hide the header button for space, so a copy sits under the search box.
  let mm = $('#memberBtnMobile');
  if (!mm && $('#searchForm')) {
    mm = document.createElement('button');
    mm.type = 'button'; mm.id = 'memberBtnMobile'; mm.className = 'btn member-mobile';
    $('#allowance').insertAdjacentElement('afterend', mm);
  }
  if (mm) { mm.textContent = m.textContent; mm.disabled = m.disabled; mm.hidden = m.hidden || Boolean(c.subscriber && !c.canManage); }
  // Logged out: the free month, with the price after it, under the search box.
  let fo = $('#freeOffer');
  if (!fo && $('#allowance')) {
    fo = document.createElement('a');
    fo.id = 'freeOffer'; fo.className = 'free-link'; fo.href = '#plans';
    $('#allowance').insertAdjacentElement('afterend', fo);
  }
  if (fo) {
    const p = joinPlan(c);
    fo.hidden = Boolean(c.account || c.subscriber || !c.freeMonth || !p || c.payments === 'off');
    if (p) fo.innerHTML = `<strong>${esc(p.name)} is free for ${freeIs('a month', 'three months')}</strong>, then ${esc(shortMoney(p.price))} a month`;
  }
  // The free plan's button: once logged in, it is already their plan.
  for (const a of document.querySelectorAll('a.plan-btn[href*="signup"]')) {
    if (!a.dataset.signupText) a.dataset.signupText = a.textContent;
    if (c.account) { a.textContent = 'Your account'; a.setAttribute('href', '/account.html'); a.removeAttribute('data-auth'); }
    else { a.textContent = a.dataset.signupText; a.setAttribute('href', '/account.html#signup'); a.setAttribute('data-auth', 'signup'); }
  }
  for (const b of document.querySelectorAll('.plan-btn')) {
    if (c.subscriber) { b.textContent = c.plan === b.dataset.buy ? 'Your plan' : 'Change under Manage membership'; b.disabled = true; }
    else if (b.dataset.buy && startsFree((c.plans || []).filter((p) => p.id === b.dataset.buy)[0])) b.textContent = `Start free, then ${shortMoney(((c.plans || []).filter((p) => p.id === b.dataset.buy)[0] || joinPlan(c)).price)} a month`;
    else if (b.dataset.buy && c.payments === 'off') { b.disabled = true; b.title = 'Payments are not connected yet.'; }
  }
  if (window.ShrewdAuth) window.ShrewdAuth.renderChip(c);
  if (window.ShrewdGold) window.ShrewdGold.show(c.gold);
  if (c.gift) { toast(`A full year on Gold. Thank you: ${c.gift} credits added.`); c.gift = 0; }
  renderAllowance(c.allowance);
  renderDeals();
  fillAds();
}

// "12 credits left", under the search box. Owners have no limit, so nothing shows.
function renderAllowance(a) {
  const el = $('#allowance');
  if (!el) return;
  if (state.config) state.config.allowance = a;
  if (state.config && window.ShrewdAuth) window.ShrewdAuth.renderChip(state.config);
  renderLevels();
  if (!a) { el.hidden = true; return; }
  if (a.unlimited) { el.textContent = 'Pro: unlimited searches'; el.hidden = false; return; }
  const n = typeof a.left === 'number' ? a.left : a.leftThisMonth;
  const span = a.period === 'week' ? 'this week' : 'this month';
  let text = a.openLevels ? `${a.plan === 'gold' ? 'Gold' : 'Lite'}: unlimited Quick and Standard searches. ${n} credit${n === 1 ? '' : 's'} for deeper ones` : `${n} credit${n === 1 ? '' : 's'} left`;
  if (a.packCredits) text += ` (${a.monthlyLeft} ${span}, ${a.packCredits} to keep)`;
  else text += ` ${span}`;
  el.textContent = text;
  if (a.guest) {
    const more = document.createElement('span');
    more.className = 'more-credits';
    more.textContent = `. Sign up free for ${(state.config && state.config.freePerWeek) || 5} credits every week.`;
    el.appendChild(more);
  }
  el.hidden = false;
}

// Today's gold coin was found: show the new credit.
window.addEventListener('shrewd:coin', (e) => { if (e.detail && e.detail.allowance) renderAllowance(e.detail.allowance); });

// ---------- search levels ----------
const LEVEL_KEY = 'shrewdLevel';
function levelAllowed(name) {
  const c = state.config;
  if (!c || c.owner) return true;
  const a = c.allowance;
  return !a || !a.levels || a.levels.indexOf(name) !== -1;
}
function currentLevel() {
  const c = state.config;
  let want = null;
  try { want = localStorage.getItem(LEVEL_KEY); } catch (err) { /* private mode */ }
  const names = c && c.levels ? c.levels.map((l) => l.name) : [];
  if (!want || names.indexOf(want) === -1) want = (c && c.defaultLevel) || 'standard';
  if (!levelAllowed(want)) want = (c && c.visitorLevel) || 'quick';
  return want;
}
// Plain-English guidance for each level, shown under the buttons and in "Which one?".
const LEVEL_BEST = {
  quick: 'A quick price check on something common.',
  standard: 'Recommended. A good search for the price.',
  wide: 'Things sold at specialist shops, such as sports kit, hobby or beauty.',
  deep: 'Pricier buys where the exact model matters, such as TVs or laptops.',
  ultimate: 'Our best search. It checks the most shops, so it takes longer.',
};
// Small labels on two of the levels, to make choosing easy.
const LEVEL_TAG = { standard: 'Recommended', ultimate: 'Best search' };
// What a search at this level takes: nothing on a plan where that level is unlimited.
function levelCost(l) {
  const a = state.config && state.config.allowance;
  if (a && (a.unlimited || (a.openLevels && a.openLevels.indexOf(l.name) !== -1))) return 'Unlimited';
  return `${l.credits} credit${l.credits === 1 ? '' : 's'}`;
}
function creditsLeft() {
  const a = state.config && state.config.allowance;
  if (!a || a.unlimited) return null;
  return typeof a.left === 'number' ? a.left : a.leftThisMonth;
}
function levelGuideHtml(c) {
  const n = c.levels.length;
  return `<p class="lg-intro">Deeper searches check more shops and use more credits.</p>
    <ol class="lg-list">${c.levels.map((l, i) => `<li>
      <div class="lg-head"><strong>${esc(l.label)}</strong>${LEVEL_TAG[l.name] ? `<span class="lv-tag">${LEVEL_TAG[l.name]}</span>` : ''}<span class="lg-bar" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i${k <= i ? ' class="on"' : ''}></i>`).join('')}</span><span class="lg-cost">${levelCost(l)}</span></div>
      <p>${esc(l.description)} <span class="lg-best">${esc(LEVEL_BEST[l.name] || '')}</span></p>
    </li>`).join('')}</ol>
    <p class="lg-intro">Not sure? Pick Standard.</p>`;
}

function renderLevels() {
  const box = $('#levels');
  const c = state.config;
  if (!box || !c || !c.levels) return;
  const on = currentLevel();
  box.innerHTML = c.levels.map((l) => {
    const ok = levelAllowed(l.name);
    return `<button type="button" class="level-pill${l.name === on ? ' is-on' : ''}" role="radio" aria-checked="${l.name === on}" data-level="${esc(l.name)}"${ok ? '' : ' aria-disabled="true"'} title="${esc(l.description)}">${LEVEL_TAG[l.name] ? `<span class="lv-tag">${LEVEL_TAG[l.name]}</span>` : ''}${esc(l.label)} <small>${levelCost(l)}</small></button>`;
  }).join('');
  box.hidden = false;
  const btn = $('#levelBtn');
  if (btn) btn.hidden = false;
  const lv = c.levels.filter((l) => l.name === on)[0];
  if (lv && $('#levelText')) $('#levelText').innerHTML = `${esc(lv.label)} <small>${levelCost(lv)}</small>`;
  const hint = $('#levelHint');
  if (hint && lv) {
    const left = creditsLeft();
    const short = typeof left === 'number' && !c.owner && levelCost(lv) !== 'Unlimited' && lv.credits > left;
    hint.textContent = (LEVEL_BEST[lv.name] || '') + (short ? ' You do not have enough credits for this one.' : '');
    hint.hidden = false;
  }
  const ask = $('#levelAsk');
  if (ask) ask.hidden = false;
  const guide = $('#levelGuide');
  if (guide && !guide.hidden) guide.innerHTML = levelGuideHtml(c);
}
function pickLevel(name) {
  if (!levelAllowed(name)) {
    needAccount('signup', 'Sign up free to choose a deeper search. You get ' + ((state.config && state.config.freePerWeek) || 5) + ' credits every week.', () => renderLevels());
    return;
  }
  try { localStorage.setItem(LEVEL_KEY, name); } catch (err) { /* private mode */ }
  renderLevels();
}

// Adds words to the current search ("football card" + "Topps"), keeping the original to go back to.
function narrow(extra) {
  const words = extra.trim();
  if (!words) return;
  const already = state.query.toLowerCase().split(/\s+/);
  const add = /^(size|age|waist) /i.test(words) ? words : words.split(/\s+/).filter((w) => !already.includes(w.toLowerCase())).join(' ');
  search(add ? `${state.query} ${add}` : state.query, { keepBase: true });
}

function shareGroup(key) {
  const g = state.data && state.data.groups.find((x) => x.key === key);
  if (!g) return;
  const url = `${location.origin}/?q=${encodeURIComponent(state.query)}&src=share`;
  share({
    title: g.label,
    text: `${g.label}: from ${money(g.from)} across ${g.retailers} trusted UK ${g.retailers === 1 ? 'shop' : 'shops'}.`,
    url,
  });
}

// ---------- logging in without leaving the page (public/auth.js draws the sheet) ----------
// After logging in, the shopper carries on exactly where they were: the search they were
// stopped on runs again, or the price they tried to watch gets watched.
window.ShrewdToast = toast;
let configReady = Promise.resolve();
function refreshConfig() {
  configReady = api(`/api/config?x=1${countryParam()}`).then((c) => { state.config = c; applyConfig(); }).catch(() => {});
  return configReady;
}
document.addEventListener('shrewd:auth', (e) => {
  // Once logged in, sign-up prompts already on the page are out of date.
  if (e.detail && e.detail.account) for (const n of document.querySelectorAll('.nudge')) if (n.querySelector('[data-auth="signup"]')) n.remove();
  refreshConfig();
});
function needAccount(mode, reason, then) {
  if (!window.ShrewdAuth) { location.href = mode === 'signup' ? '/account.html#signup' : '/account.html'; return; }
  window.ShrewdAuth.open({ mode, reason, onDone: () => configReady.then(() => { if (then) then(); }) });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-auth-rerun]');
  if (!a) return;
  e.preventDefault();
  const q = state.query;
  needAccount(a.dataset.auth, a.dataset.auth === 'signup' ? `Sign up free and we will carry on with “${q}”.` : `Log in and we will carry on with “${q}”.`, () => { if (q) search(q, { push: false }); });
});

document.addEventListener('click', (e) => {
  if (e.target.id === 'listBackdrop') return closeList();
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.unlock) return agreeThen('unlock', t.dataset.unlock);
  if ('subscribe' in t.dataset) return buy(joinPlan(state.config).id);
  if (t.dataset.buy) return buy(t.dataset.buy);
  if (t.dataset.level) return pickLevel(t.dataset.level);
  if (t.dataset.deeper) {
    pickLevel(t.dataset.deeper);
    if (currentLevel() === t.dataset.deeper && state.query) search(state.query, { push: false });
    return;
  }
  if (t.closest('#photoBtn') || t.closest('[data-photo-again]')) { photoClose = false; $('#photoFile').click(); return; }
  if (t.closest('[data-photo-close]')) { photoClose = true; $('#photoFile').click(); return; }
  if (t.hasAttribute('data-open-help')) return openBotChat();
  if ('photoPick' in t.dataset) return pickPhoto();
  if (t.closest('#optBtn')) {
    const o = $('#searchOpts');
    o.hidden = !o.hidden;
    $('#optBtn').setAttribute('aria-expanded', String(!o.hidden));
    return;
  }
  if (t.closest('#levelBtn')) {
    const b = $('#levelBox');
    b.hidden = !b.hidden;
    $('#levelBtn').setAttribute('aria-expanded', String(!b.hidden));
    return;
  }
  if (t.id === 'levelGuideBtn') {
    const g = $('#levelGuide');
    const open = g.hidden;
    if (open && state.config && state.config.levels) g.innerHTML = levelGuideHtml(state.config);
    g.hidden = !open;
    t.setAttribute('aria-expanded', String(open));
    t.textContent = open ? 'Hide' : 'Help';
    return;
  }
  if ('pick' in t.dataset) return takePick(t.dataset.pickList, t.dataset.pick);
  if ('pickUnit' in t.dataset) return pickUnit(t.dataset.pickUnit);
  if ('pickGo' in t.dataset) return goPick();
  if (t.dataset.refine) return narrow(t.dataset.refine);
  if (t.dataset.filter) {
    const k = t.dataset.filter;
    const v = t.dataset.value;
    const list = state.view.f[k] || (state.view.f[k] = []);
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
    t.classList.toggle('is-on', i < 0);
    t.setAttribute('aria-pressed', String(i < 0));
    return renderGroups();
  }
  if (t.id === 'filtersToggle') {
    state.view.open = !state.view.open;
    t.closest('.filters').classList.toggle('is-open', state.view.open);
    return t.setAttribute('aria-expanded', String(state.view.open));
  }
  if (t.id === 'clearFilters') {
    state.view.f = {}; state.view.maxPrice = ''; state.view.minPrice = '';
    document.querySelectorAll('.fchip.is-on').forEach((b) => { b.classList.remove('is-on'); b.setAttribute('aria-pressed', 'false'); });
    ['#maxPrice', '#minPrice'].forEach((id) => { const x = $(id); if (x) x.value = ''; });
    const r = $('#priceRange'); if (r) r.value = r.max;
    return renderGroups();
  }
  if (t.dataset.addList) return toggleList(t.dataset.addList, t);
  if (t.dataset.watch) return watchPrice(t.dataset.watch, t);
  if (t.dataset.shareGroup) return shareGroup(t.dataset.shareGroup);
  if (t.dataset.removeList) {
    writeList(readList().filter((x) => x.key !== t.dataset.removeList));
    document.querySelectorAll(`[data-add-list="${CSS.escape(t.dataset.removeList)}"]`).forEach((b) => {
      b.classList.remove('is-on'); b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = 'Add to list';
    });
    return;
  }
  if ('openList' in t.dataset) return openList();
  if (t.id === 'closeList') return closeList();
  if (t.id === 'shareList') return shareList();
  if (t.id === 'clearList') {
    writeList([]);
    document.querySelectorAll('[data-add-list].is-on').forEach((b) => {
      b.classList.remove('is-on'); b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = 'Add to list';
    });
    return;
  }
  if (t.id === 'shareResults') return share({ title: `Prices for ${state.query}`, text: `Lowest prices for "${state.query}" at trusted UK shops:`, url: `${location.origin}/?q=${encodeURIComponent(state.query)}&src=share` });
  if (t.id === 'shareSite') return share({ title: state.config.siteName, text: 'Find which trusted UK shop sells any gift for the least. Free to search:', url: location.origin });
  if (t.id === 'toTop') { window.scrollTo({ top: 0, behavior: 'smooth' }); $('#q').focus({ preventScroll: true }); return; }
  if (t.id === 'consentYes') return setConsent('yes');
  if (t.id === 'consentNo') return setConsent('no');
  if (t.id === 'clearRecent') { try { localStorage.removeItem(RECENT_KEY); } catch {} renderRecent(); return loadPopular(); }
  if ('jumpFilters' in t.dataset) {
    const sec = document.querySelector('.filters');
    if (!sec) return;
    sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const tg = $('#filtersToggle');
    const first = tg && tg.offsetParent ? tg : sec.querySelector('button, select, input');
    if (first) first.focus();
    return;
  }
  if ('focusSearch' in t.dataset) {
    const q = $('#q');
    q.scrollIntoView({ behavior: 'smooth', block: 'center' });
    q.select();
    return q.focus();
  }
  if (t.dataset.search) {
    if ('closeList' in t.dataset) closeList();
    // "Go back" to a vague search shows its choices again.
    if ('keepBase' in t.dataset && t.dataset.search === state.base) return startSearch(t.dataset.search);
    return search(t.dataset.search, { keepBase: 'keepBase' in t.dataset && t.dataset.search !== state.base ? true : false });
  }
  if (t.id === 'memberBtn' || t.id === 'memberBtnMobile') return state.config.subscriber ? manageMembership() : buy(joinPlan(state.config).id);
  if (t.id === 'dealsBtn') { $('#deals').hidden = false; $('#deals').scrollIntoView({ behavior: 'smooth' }); }
});

$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.base = '';
  $('#q').blur(); // closes the phone keyboard so the results are in view
  if (looksLikeLink($('#q').value)) return searchLink($('#q').value);
  startSearch($('#q').value);
});
$('#miniForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.base = '';
  $('#miniQ').blur();
  if (looksLikeLink($('#miniQ').value)) return searchLink($('#miniQ').value);
  startSearch($('#miniQ').value);
});
$('#pasteBtn').addEventListener('click', pasteLink);
$('#scanBtn').addEventListener('click', openScanner);
$('#photoFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = ''; // so the same photo can be chosen twice
  if (f) searchPhoto(f);
});
$('#scanClose').addEventListener('click', closeScanner);
$('#scanForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#scanCode').value.replace(/\s+/g, '');
  if (!/^\d{8,14}$/.test(code)) { $('#scanStatus').textContent = 'A barcode is the 8 to 14 digit number under the stripes.'; return; }
  closeScanner();
  searchBarcode(code);
});
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) $('#scanBtn').hidden = false;

// Keyboard: "/" jumps to the search box; Escape closes the list.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#listDrawer').hidden) { closeList(); return; }
  if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    $('#q').focus({ preventScroll: true });
  }
  // Keep keyboard focus inside the open list panel.
  if (e.key === 'Tab' && !$('#listDrawer').hidden) {
    const f = [...$('#listDrawer').querySelectorAll('button, a[href], input')].filter((x) => !x.disabled);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
});

// The narrowing form and the sort and price controls are redrawn with each result,
// so listen at the document level.
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'refineForm') return;
  e.preventDefault();
  narrow($('#refineInput').value);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'sortSelect') { state.view.sort = e.target.value; renderGroups(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'maxPrice') { state.view.maxPrice = e.target.value; const r = $('#priceRange'); if (r) r.value = e.target.value || r.max; renderGroups(); }
  if (e.target.id === 'minPrice') { state.view.minPrice = e.target.value; renderGroups(); }
  if (e.target.id === 'priceRange') {
    state.view.maxPrice = e.target.value === e.target.max ? '' : e.target.value;
    $('#maxPrice').value = state.view.maxPrice;
    renderGroups();
  }
});

window.addEventListener('popstate', () => {
  const p = new URLSearchParams(location.search);
  const q = p.get('q');
  if (!q) return;
  state.base = p.get('from') || '';
  search(q, { push: false, keepBase: Boolean(state.base) });
});

(async function start() {
  const params = new URLSearchParams(location.search);
  renderCountdown();
  renderListCount();
  setupMiniBar();
  try {
    state.config = await api(`/api/config?x=1${countryParam()}`);
  } catch (err) {
    banner('The site could not load its settings. Please refresh the page.');
    return;
  }
  applyConfig();

  const paid = params.get('paid');
  if (paid === 'unlock' && state.config.payments === 'free') banner('Unlocked. Your deal is shown below and saved under “Your unlocked deals”.');
  else if (paid === 'unlock') banner('Payment received. Your deal is unlocked below and saved under “Your unlocked deals”.');
  else if (paid === 'look') { if (window.ShrewdTheme && window.ShrewdTheme.keepLook) window.ShrewdTheme.keepLook('gold'); banner('Gold is yours. Change it any time under Customise.'); }
  else if (paid && params.get('free')) banner('Your free membership has started. Every lowest price is unlocked, and we will email you before your first payment.');
  else if (paid === 'gold') { if (window.ShrewdTheme && window.ShrewdTheme.keepLook) window.ShrewdTheme.keepLook('gold'); banner('Welcome to Gold. Every lowest price is unlocked, the adverts are gone, and today\'s coin is hidden on this page. 10 credits have been added as a welcome gift.'); }
  else if (paid === 'subscription' || paid === 'lite' || paid === 'plus' || paid === 'pro') banner(`${paid === 'pro' ? 'Pro' : paid === 'lite' ? 'Lite' : 'Plus'} is active. Every lowest price is now unlocked for you, and ${state.config.allowance && (state.config.allowance.unlimited || state.config.allowance.openLevels) ? 'you can search as much as you like' : 'your monthly credits are ready'}.`);
  else if (paid === 'failed') banner('The payment did not complete, so nothing has been unlocked.');
  else if (state.config.payments === 'test') banner('Test mode: payments are simulated and no money is taken.');
  if (paid) {
    params.delete('paid'); params.delete('free');
    const rest = params.toString();
    history.replaceState({}, '', rest ? `/?${rest}` : '/');
  }

  if (params.get('buy') === 'look') { history.replaceState({}, '', '/'); if (state.config.look && !state.config.look.owned) agreeThen('look'); }
  else if ((state.config.plans || []).some((p) => p.id === params.get('buy'))) { const k = params.get('buy'); history.replaceState({}, '', '/'); if (!state.config.subscriber) buy(k); }
  renderRecent();
  loadPopular();
  loadPicks();
  // Shortcuts from holding down the home screen icon (Android).
  const act = params.get('do');
  if (act === 'photo') photoPanel('Search with a photo', '<div class="problem-actions"><button type="button" class="btn" data-photo-again>Take a photo</button></div>');
  if (act === 'scan') openScanner();
  const q = params.get('q');
  if (q) {
    state.base = params.get('from') || '';
    search(q, { push: false, keepBase: Boolean(state.base) });
  }
})();

// Press "/" anywhere to jump to the search box.
document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  const q = $('#q');
  if (!q) return;
  e.preventDefault();
  q.focus();
  q.select();
});

// Owner's secret way in: tap the logo mark 5 times within 3 seconds.
(() => {
  let taps = [];
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.mark')) return;
    const now = Date.now();
    taps = taps.filter((t) => now - t < 3000).concat(now);
    e.preventDefault(); // stay on the page while tapping
    clearTimeout(window.__starTimer);
    if (taps.length >= 5) { taps = []; location.href = '/owner.html'; return; }
    // A single tap still works as a normal "home" link, once the tapping has stopped.
    window.__starTimer = setTimeout(function () { if (taps.length === 1) location.href = '/'; }, 700);
  }, true);
})();

// The homepage is just the search. Everything else (gift ideas, how it works, plans,
// questions) stays folded until someone picks it from the menu, the footer or a link.
(function foldedSections() {
  if (!$('.ph-fold')) return;
  const phone = () => Boolean(window.matchMedia && matchMedia('(max-width: 640px)').matches);
  const nav = document.createElement('nav');
  nav.id = 'phDrawer'; nav.className = 'ph-drawer'; nav.setAttribute('aria-label', 'Menu');
  nav.innerHTML = `<button type="button" class="ph-close" aria-label="Close menu">×</button><h2>Menu</h2>
    <a href="#gifts">Gift ideas</a><a href="/deals">Best deals</a><a href="#plans">Plans and prices</a><a href="#how">How it works</a><a href="#why">Why Shrewd</a><a href="#faq">Questions</a>
    <hr><button type="button" data-open-list>My list</button><a href="/account.html">Your account</a><button type="button" data-add-home>Add to home screen</button><button type="button" data-open-help>Help and contact</button><button type="button" data-customise>Customise colours</button><button type="button" data-theme-toggle>Light or dark mode</button>`;
  const shade = document.createElement('div'); shade.className = 'ph-shade';
  document.body.appendChild(shade); document.body.appendChild(nav);
  const menuBtn = () => $('.menu-btn');
  const close = (refocus) => {
    if (!document.body.classList.contains('ph-menu')) return;
    document.body.classList.remove('ph-menu');
    const b = menuBtn();
    if (b) { b.setAttribute('aria-expanded', 'false'); if (refocus) b.focus(); }
  };
  // On phones the menu button slides this menu in from the side instead of dropping a list down.
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.menu-btn');
    if (!b || !phone()) return;
    e.stopPropagation(); e.preventDefault();
    document.body.classList.add('ph-menu');
    b.setAttribute('aria-expanded', 'true');
    nav.querySelector('.ph-close').focus();
  }, true);
  shade.addEventListener('click', () => close(true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(true); });
  nav.addEventListener('click', (e) => {
    const hit = e.target.closest('a, button');
    if (!hit) return;
    close(hit.classList.contains('ph-close'));
    if (hit.hasAttribute('data-customise')) { const f = $('.cz-fab'); if (f) f.click(); }
  });
  const show = (key) => {
    const els = document.querySelectorAll(`[data-fold="${key}"]`);
    for (const el of els) el.classList.add('ph-shown');
    if (els[0]) els[0].scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // "View more" under the search opens every folded section at once; "View less" folds them again.
  const vm = $('#viewMore');
  if (vm) vm.addEventListener('click', () => {
    const open = vm.getAttribute('aria-expanded') !== 'true';
    for (const el of document.querySelectorAll('.ph-fold')) el.classList.toggle('ph-shown', open);
    document.body.classList.toggle('all-open', open);
    vm.setAttribute('aria-expanded', String(open));
    vm.querySelector('span').textContent = open ? 'View less' : 'View more';
    if (open) vm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const isFold = (k) => /^[a-z]+$/.test(k || '') && Boolean(document.querySelector(`[data-fold="${k}"]`));
  const fromHash = () => { const k = location.hash.slice(1); if (isFold(k)) show(k); };
  window.addEventListener('hashchange', fromHash); fromHash();
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href*="#"]');
    if (!a || a.pathname !== location.pathname) return;
    const k = a.hash.slice(1);
    if (isFold(k)) setTimeout(() => show(k), 0);
  });
})();
