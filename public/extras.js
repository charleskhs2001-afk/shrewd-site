/* App-like extras: offline support, the "add to home screen" prompt and the Christmas
   gift finder. Plain ES5 so it runs on older school Chromebooks. Nothing here makes a
   search by itself: a gift idea only searches when it is tapped, like typing it in. */
(function () {
  var INSTALL_KEY = 'installPromptDismissed';
  var GIFT_KEY = 'giftFinder';

  function store(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---------- Offline support ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* the site works without it */ });
    });
  }

  // ---------- Add to home screen ----------
  var deferred = null;
  function standalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function isIos() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }
  function installBox() { return document.getElementById('installPrompt'); }
  function showInstall(mode) {
    var box = installBox();
    if (!box || standalone() || read(INSTALL_KEY)) return;
    var text = document.getElementById('installText');
    var go = document.getElementById('installGo');
    if (mode === 'ios') {
      text.innerHTML = 'Add Shrewd to your home screen: tap <strong>Share</strong> <svg class="ios-share" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg> then <strong>Add to Home Screen</strong>.';
      go.hidden = true;
    } else {
      text.textContent = 'Add Shrewd to your home screen to open it like an app.';
      go.hidden = false;
    }
    box.hidden = false;
  }
  function hideInstall(remember) {
    var box = installBox();
    if (box) box.hidden = true;
    if (remember) store(INSTALL_KEY, String(Date.now()));
  }
  // "Add to home screen": Android's own prompt when the phone offers one, otherwise short
  // steps for the phone in hand. Hidden once Shrewd is already open from the home screen.
  function installSteps() {
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/.test(ua);
    if (/TikTok|musical_ly|BytedanceWebview|Instagram|FBAN|FBAV|Snapchat/i.test(ua)) {
      return ['Tap the <b>menu</b> (three dots) at the top', 'Choose <b>Open in ' + (ios ? 'Safari' : 'browser') + '</b>', 'Tap <b>Add to home screen</b> again there'];
    }
    if (ios) return ['Tap <b>Share</b> (the square with an arrow). If you cannot see it, tap the three dots first', 'Scroll down and tap <b>Add to Home Screen</b>', 'Tap <b>Add</b>'];
    return ['Tap the browser <b>menu</b> (three dots or lines)', 'Tap <b>Add to Home screen</b> or <b>Install app</b>', 'Tap <b>Add</b> or <b>Install</b>'];
  }
  function openSteps(from) {
    var old = document.getElementById('homeSteps');
    if (old) old.parentNode.removeChild(old);
    var box = document.createElement('div');
    box.id = 'homeSteps'; box.className = 'home-steps';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'homeStepsTitle');
    var li = installSteps().map(function (t) { return '<li><span>' + t + '</span></li>'; }).join('');
    box.innerHTML = '<div class="home-steps-box"><img src="/icons/icon-192.png" alt="" width="56" height="56"><h2 id="homeStepsTitle">Add Shrewd to your phone</h2><ol>' + li + '</ol><button type="button" class="btn">Got it</button></div>';
    function close() {
      if (box.parentNode) box.parentNode.removeChild(box);
      document.removeEventListener('keydown', key);
      if (from && from.focus) from.focus();
    }
    function key(e) { if (e.key === 'Escape') close(); }
    box.addEventListener('click', function (e) { if (e.target === box || e.target.tagName === 'BUTTON') close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(box);
    box.querySelector('button').focus();
  }
  function addToHome(from) {
    hideInstall(false);
    if (!deferred) return openSteps(from);
    var d = deferred;
    deferred = null; // the phone allows each prompt to be used once
    d.prompt();
  }
  if (standalone()) document.documentElement.classList.add('is-app');
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-add-home]');
    if (b) addToHome(b);
  });
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    // Wait a little so it never competes with the first search.
    setTimeout(function () { showInstall('android'); }, 4000);
  });
  window.addEventListener('appinstalled', function () { hideInstall(true); document.documentElement.classList.add('is-app'); });

  // ---------- Christmas gift finder ----------
  var G = window.ShrewdGifts;
  var giftState = { who: 'any', age: '', budget: 30, interests: [] };
  try {
    var saved = JSON.parse(read(GIFT_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (saved.who) giftState.who = String(saved.who);
      if (saved.age) giftState.age = String(saved.age);
      if (saved.budget) giftState.budget = Number(saved.budget) || 30;
      if (saved.interests && saved.interests.join) giftState.interests = saved.interests.slice(0, 15);
    }
  } catch (e) { /* start fresh */ }

  function chips(list, name, isOn, label) {
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var on = isOn(list[i].id);
      h += '<button type="button" class="fchip' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" data-gift-' + name + '="' + esc(list[i].id) + '">' + esc(label ? label(list[i]) : list[i].label) + '</button>';
    }
    return h;
  }
  function renderGiftForm() {
    var root = document.getElementById('giftForm');
    if (!root || !G) return;
    var budgets = [];
    for (var b = 0; b < G.BUDGETS.length; b++) budgets.push({ id: String(G.BUDGETS[b]), label: 'Up to £' + G.BUDGETS[b] });
    root.innerHTML =
      '<fieldset><legend>Who is it for?</legend><div class="gift-chips">' + chips(G.WHO, 'who', function (id) { return id === giftState.who; }) + '</div></fieldset>' +
      '<fieldset><legend>How old are they?</legend><div class="gift-chips">' + chips(G.AGES, 'age', function (id) { return id === giftState.age; }) + '</div></fieldset>' +
      '<fieldset><legend>Budget</legend><div class="gift-chips">' + chips(budgets, 'budget', function (id) { return Number(id) === giftState.budget; }) + '</div></fieldset>' +
      '<fieldset><legend>What are they into? <span class="muted-inline">Pick any</span></legend><div class="gift-chips">' + chips(G.INTERESTS, 'interest', function (id) { return giftState.interests.indexOf(id) >= 0; }) + '</div></fieldset>';
  }
  function renderGiftIdeas() {
    var out = document.getElementById('giftIdeas');
    if (!out || !G) return;
    var ideas = G.pick(giftState);
    var h = '';
    for (var i = 0; i < ideas.length; i++) {
      h += '<li><button type="button" class="gift-card" data-search="' + esc(ideas[i].q) + '">' +
        '<span class="gift-name">' + esc(ideas[i].label) + '</span>' +
        '<span class="gift-meta">Gift idea under £' + ideas[i].budget + '</span>' +
        '<span class="gift-go">Find the lowest price <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>' +
        '</button></li>';
    }
    out.innerHTML = h || '<li class="muted">No ideas for that mix yet. Try a different budget or age.</li>';
    store(GIFT_KEY, JSON.stringify(giftState));
  }

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (t.id === 'installGo') {
      if (!deferred) return hideInstall(false);
      deferred.prompt();
      var p = deferred.userChoice;
      deferred = null;
      if (p && p.then) p.then(function () { hideInstall(true); }); else hideInstall(true);
      return;
    }
    if (t.id === 'installClose') return hideInstall(true);
    var d = t.dataset || {};
    if (d.giftWho) { giftState.who = d.giftWho; if (giftState.who !== 'any' && giftState.who !== 'child' && giftState.who !== 'sibling') giftState.age = ''; }
    else if (d.giftAge) giftState.age = giftState.age === d.giftAge ? '' : d.giftAge;
    else if (d.giftBudget) giftState.budget = Number(d.giftBudget);
    else if (d.giftInterest) {
      var at = giftState.interests.indexOf(d.giftInterest);
      if (at >= 0) giftState.interests.splice(at, 1); else giftState.interests.push(d.giftInterest);
    } else if (t.id === 'giftReset') { giftState = { who: 'any', age: '', budget: 30, interests: [] }; }
    else return;
    renderGiftForm();
    renderGiftIdeas();
  });

  function start() {
    renderGiftForm();
    renderGiftIdeas();
    // iPhone and iPad have no install event, so show short instructions instead (Safari only).
    if (isIos() && !standalone() && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent)) {
      setTimeout(function () { showInstall('ios'); }, 4000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.ShrewdExtras = { showInstall: showInstall, giftState: function () { return giftState; } };
})();
