/* How the site feels to touch: small buzzes on phones that allow them, buttons that spring
   back, and the coins and glow on the steps under the search. Nothing here is needed for the site to work.
   Plain older JavaScript on purpose so it runs on old phones and Chromebooks. */
(function () {
  var root = document.documentElement;
  var still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var BUZZ = { tick: 5, tap: 10, on: [8, 40, 10], done: [12, 50, 12, 50, 24] };
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent), busy = false, last = 0;
  function allowed() { try { return localStorage.getItem('buzz') !== 'off'; } catch (e) { return true; } }
  function can() { return !!navigator.vibrate || (ios && 'ontouchstart' in window); }
  // Android browsers can buzz. iPhones have no way to ask for one, but flicking a switch
  // gives a tick on recent ones, so a hidden switch is flicked. Laptop trackpads cannot.
  function buzz(kind) {
    if (!allowed()) return;
    var now = Date.now();
    if (kind === 'tick' && now - last < 40) return;
    last = now;
    if (navigator.vibrate) { try { navigator.vibrate(BUZZ[kind] || BUZZ.tap); } catch (e) { /* ignore */ } return; }
    if (!ios || kind === 'done') return;
    busy = true;
    try {
      var l = document.createElement('label'), i = document.createElement('input');
      l.setAttribute('aria-hidden', 'true'); l.style.display = 'none';
      i.type = 'checkbox'; i.setAttribute('switch', ''); l.appendChild(i);
      document.head.appendChild(l); l.click(); document.head.removeChild(l);
    } catch (e) { /* ignore */ }
    busy = false;
  }

  // Buttons spring back when let go.
  var PRESS = '.btn, .tool-btn, .level-pill, .chip, .icon-btn, .cz-look, .cz-sw, .cz-fab, .bot-fab, .view-more, .menu-btn, .list-btn, .cam-btn';
  function pressed(t) { return t && t.closest ? t.closest(PRESS) : null; }
  document.addEventListener('click', function (e) {
    if (busy) return;
    var b = pressed(e.target);
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    if (!(b.closest('.cz-panel') || b.className.indexOf('cz-fab') !== -1)) buzz('tap'); // Customise has its own
    if (still) return;
    b.classList.remove('boing'); b.offsetWidth; b.classList.add('boing');
    setTimeout(function () { b.classList.remove('boing'); }, 450);
  }, true);

  // The steps under the search. The green pound one drops a coin onto a stack; a full stack
  // floats away and starts again. Pressing any other sends a soft glow along them all.
  var art = document.querySelector('.steps-art'), over = null, stack = null, pile = [], FULL = 10, leaving = false;
  if (art && document.body.animate) {
    over = document.createElement('div'); over.className = 'over-steps'; over.setAttribute('aria-hidden', 'true');
    stack = document.createElement('div'); stack.className = 'stack'; over.appendChild(stack); art.parentNode.insertBefore(over, art);
  }
  function place(el, bar) { // middle of the top of a step
    var o = over.getBoundingClientRect(), a = art.getBoundingClientRect(), r = bar.offsetWidth;
    el.style.left = (a.left - o.left + bar.offsetLeft + r / 2) + 'px';
    el.style.top = (a.bottom - o.top - bar.offsetHeight) + 'px';
    return r;
  }
  function coin() {
    if (!over || leaving) return;
    var bar = art.children[art.children.length - 1], w = Math.max(24, Math.min(46, place(stack, bar) * 0.78)), c = document.createElement('span');
    c.className = 'flat-coin'; c.style.width = w + 'px'; c.style.marginLeft = (-w / 2 + (pile.length % 3 - 1) * 1.5) + 'px'; c.style.bottom = pile.length * 7 + 'px'; c.style.zIndex = pile.length;
    stack.appendChild(c); pile.push(c);
    if (!still) c.animate([{ transform: 'translateY(-70px) scaleY(2.600)', opacity: 0 }, { transform: 'translateY(-46px) scaleY(1.600)', opacity: 1, offset: 0.35 }, { transform: 'none', offset: 0.8, easing: 'ease-out' }, { transform: 'translateY(-3px)', offset: 0.9 }, { transform: 'none' }], { duration: 380, easing: 'ease-in' });
    if (pile.length < FULL) { buzz('tap'); return; }
    leaving = true; buzz('on');
    setTimeout(function () { // full: the coins float off one after another
      for (var i = 0; i < pile.length; i++) pile[i].animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-34px)', opacity: 0 }], { duration: still ? 1 : 420, delay: still ? 0 : (pile.length - 1 - i) * 55, easing: 'ease-out', fill: 'forwards' });
      setTimeout(function () { stack.innerHTML = ''; pile = []; leaving = false; }, 480 + FULL * 55);
    }, 650);
  }
  // A soft glow that starts at the step pressed and spreads along the others.
  function glow(n) {
    buzz('tap'); if (!art || still || !art.animate) return;
    var lit = document.documentElement.getAttribute('data-theme') === 'dark' ? 'brightness(1.45)' : 'brightness(.9) saturate(1.7)';
    for (var i = 0; i < art.children.length; i++) {
      var far = Math.abs(i - n);
      if (far < 4) art.children[i].animate([{ filter: 'none' }, { filter: lit, offset: 0.3 }, { filter: 'none' }], { duration: 620, delay: far * 70, easing: 'ease-out' });
    }
  }
  function ride(y) { if (stack) stack.style.transform = y ? 'translateY(' + (-y).toFixed(1) + 'px)' : ''; } // the stack moves with its step
  window.ShrewdFeel = { buzz: buzz, coin: coin, glow: glow, ride: ride, can: can };
})();
