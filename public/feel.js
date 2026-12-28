/* How the site feels to touch: small buzzes on phones that allow them, buttons that spring
   back, and a soft light on the steps under the search. Nothing here is needed for the site to work.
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

  // The steps under the search stay still. Pressing one lights it up softly, and pressing the
  // green pound one drops a coin on a stack. A full stack floats away and starts again (for
  // Gold members it becomes a gold bar, kept on the next step: gold.js).
  var art = document.querySelector('.steps-art'), stack = null, pile = [], FULL = 10, leaving = false;
  function coin(bar) {
    if (leaving) return;
    if (!stack) { stack = document.createElement('div'); stack.className = 'stack'; bar.appendChild(stack); }
    var w = Math.max(24, Math.min(46, bar.offsetWidth * 0.78)), c = document.createElement('span');
    c.className = 'flat-coin'; c.style.width = w + 'px'; c.style.marginLeft = (-w / 2 + (pile.length % 3 - 1) * 1.5) + 'px'; c.style.bottom = pile.length * 7 + 'px'; c.style.zIndex = pile.length;
    stack.appendChild(c); pile.push(c);
    if (!still) c.animate([{ transform: 'translateY(-70px) scaleY(2.600)', opacity: 0 }, { transform: 'translateY(-46px) scaleY(1.600)', opacity: 1, offset: 0.35 }, { transform: 'none', offset: 0.8, easing: 'ease-out' }, { transform: 'translateY(-3px)', offset: 0.9 }, { transform: 'none' }], { duration: 380, easing: 'ease-in' });
    if (pile.length < FULL) { buzz('tap'); return; }
    leaving = true; buzz('on');
    setTimeout(function () { // full: the coins float off one after another
      for (var i = 0; i < pile.length; i++) pile[i].animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-34px)', opacity: 0 }], { duration: still ? 1 : 420, delay: still ? 0 : (pile.length - 1 - i) * 55, easing: 'ease-out', fill: 'forwards' });
      setTimeout(function () { stack.innerHTML = ''; pile = []; leaving = false; if (window.ShrewdGold && window.ShrewdGold.melt()) buzz('done'); }, 480 + FULL * 55);
    }, 650);
  }
  if (art && art.animate) art.addEventListener('click', function (e) {
    var step = e.target.closest ? e.target.closest('.steps-art > i') : null;
    if (!step) return;
    if (step === art.children[art.children.length - 1]) coin(step); else buzz('tap');
    if (still) return;
    var lit = root.getAttribute('data-theme') === 'dark' ? 'brightness(1.3)' : 'brightness(.93) saturate(1.4)';
    step.animate([{ filter: 'none' }, { filter: lit, offset: 0.25 }, { filter: 'none' }], { duration: 700, easing: 'ease-out' });
  });
  window.ShrewdFeel = { buzz: buzz, can: can };
})();
