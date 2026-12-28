/* The Gold membership's extras on the front page: a gold coin hidden somewhere new each day,
   worth one credit, and gold bars made from the coins dropped on the green bar (kept on this
   device). Members only. Plain older JavaScript on purpose so it runs on old phones. */
(function () {
  var root = document.documentElement, coin = null, info = null;
  // The hiding places. The server picks one each day (HUNT_SPOTS in lib/gold.mjs).
  var SPOTS = ['.hero h1', '.hero .lede', '.search-tools', '#viewMore', '.steps-art', '.foot-brand'];
  function spot(n) {
    var el = document.querySelector(SPOTS[n % SPOTS.length]);
    return el && el.offsetParent !== null && el.offsetWidth ? el : document.querySelector('.foot-brand');
  }
  // A little card of seven coins: every seventh brings three more credits.
  function card(p, n) {
    var of = (info && info.card) || 7, on = n > 0 ? (n - 1) % of + 1 : 0, h = '';
    if (on === of && !(info && info.found)) on = 0; // a full card starts again with the next coin
    for (var i = 0; i < of; i++) h += '<i' + (i < on ? ' class="on"' : '') + '></i>';
    var s = document.createElement('span');
    s.className = 'coin-card'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', on + ' of ' + of + ' coins. The last brings 3 more credits.');
    s.innerHTML = h; p.appendChild(s);
  }
  function line(text) {
    var p = document.getElementById('coinLine'), a = document.getElementById('allowance');
    if (!p && a) { p = document.createElement('p'); p.id = 'coinLine'; p.className = 'coin-line'; p.setAttribute('role', 'status'); a.parentNode.insertBefore(p, a.nextSibling); }
    if (p) { p.textContent = text || ''; p.hidden = !text; if (text && info && !info.owner) card(p, info.coins || 0); }
  }
  function hide() { if (coin && coin.parentNode) coin.parentNode.removeChild(coin); coin = null; }
  function place(n) {
    hide();
    var home = spot(n);
    if (!home) return;
    coin = document.createElement('button');
    coin.type = 'button'; coin.className = 'gold-coin'; coin.setAttribute('aria-label', 'Gold coin');
    coin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#C99A45"/><circle cx="12" cy="12" r="8.4" fill="#F1D798"/><path d="M14.8 8.700a3 3 0 00-5.300 1.900V16h5.600M8.300 12.500h4.600" fill="none" stroke="#8A6426" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    coin.addEventListener('click', found);
    if (home.className === 'steps-art') home.parentNode.insertBefore(coin, home);
    else if (home.id === 'viewMore') home.parentNode.insertBefore(coin, home.nextSibling); // a button cannot hold another
    else home.appendChild(coin);
  }
  function found(e) {
    e.preventDefault(); e.stopPropagation();
    if (!coin || coin.disabled) return;
    coin.disabled = true;
    var x = new XMLHttpRequest();
    x.open('POST', '/api/gold/coin');
    x.onload = function () {
      var d = {};
      try { d = JSON.parse(x.responseText); } catch (err) { /* below */ }
      if (x.status !== 200) { if (coin) coin.disabled = false; if (window.ShrewdToast) window.ShrewdToast(d.error || 'That did not work. Please try again.'); return; }
      if (window.ShrewdFeel) window.ShrewdFeel.buzz('done');
      if (coin) coin.className += ' got';
      setTimeout(hide, 700);
      if (window.ShrewdToast) window.ShrewdToast(d.test ? 'You found it. Members get 1 credit here.' : d.ok ? (d.added > 1 ? 'Seven coins found. ' + d.added + ' credits added.' : 'You found it. 1 credit added.') : d.error);
      if (info && !d.test) { info.found = true; info.coins = d.coins; }
      line(d.test ? '' : 'Coin found. A new one is hidden tomorrow.');
      if (!d.test) window.dispatchEvent(new CustomEvent('shrewd:coin', { detail: d }));
    };
    x.onerror = function () { if (coin) coin.disabled = false; };
    x.send();
  }

  // Ten coins make a gold bar, which stays on the step beside them.
  var KEY = 'goldBars';
  function bars() { try { return Math.max(0, parseInt(localStorage.getItem(KEY), 10) || 0); } catch (e) { return 0; } }
  function draw(fresh) {
    var art = document.querySelector('.steps-art'), step = art && art.children[art.children.length - 2];
    if (!step) return;
    var v = step.querySelector('.vault'), n = info ? bars() : 0;
    if (!n) { if (v) step.removeChild(v); step.className = step.className.replace(/\s*has-vault/g, ''); return; }
    if (!v) { v = document.createElement('div'); v.className = 'vault'; step.appendChild(v); step.className += ' has-vault'; }
    var show = Math.min(n, 5), h = '';
    for (var i = 0; i < show; i++) h += '<span class="ingot' + (fresh && i === show - 1 ? ' new' : '') + '" style="bottom:' + i * 11 + 'px"></span>';
    v.innerHTML = h + (n > 5 ? '<small style="bottom:' + (show * 11 + 4) + 'px">' + n + '</small>' : '');
  }
  // Says so once when a rare colour has been unlocked.
  var NAMES = { rose: 'Rose gold', platinum: 'Platinum', diamond: 'Diamond' };
  function unlocked() {
    var have = (info && info.months > 0 && info.rare) || [], seen = '', fresh = '';
    try { seen = localStorage.getItem('goldRare') || ''; } catch (e) { return; }
    for (var i = 0; i < have.length; i++) if (seen.indexOf(have[i]) === -1) fresh = have[i];
    if (!fresh) return;
    try { localStorage.setItem('goldRare', have.join(' ')); } catch (e) { return; }
    if (window.ShrewdToast) window.ShrewdToast('You have unlocked ' + NAMES[fresh] + '. Find it under Customise.');
  }
  window.ShrewdGold = {
    // Called by app.js with what the server says: null for everyone who is not a Gold member.
    show: function (g) {
      info = g || null;
      if (g) root.setAttribute('data-gold', '1'); else root.removeAttribute('data-gold');
      hide(); line('');
      if (g && typeof g.coin === 'number') { place(g.coin); line("Today's gold coin is hidden on this page."); }
      else if (g && g.found) line('Coin found. A new one is hidden tomorrow.');
      draw(false);
      unlocked();
    },
    // A full stack of coins: true if it has been made into a bar.
    melt: function () {
      if (!info) return false;
      try { localStorage.setItem(KEY, String(bars() + 1)); } catch (e) { return false; }
      draw(true);
      return true;
    }
  };
})();
