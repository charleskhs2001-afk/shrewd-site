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

  // The steps under the search stay still. The one touched lights up softly, nothing more.
  var art = document.querySelector('.steps-art');
  if (art && art.animate && !still) art.addEventListener('pointerdown', function (e) {
    var step = e.target.closest ? e.target.closest('.steps-art > i') : null;
    if (!step) return;
    var lit = root.getAttribute('data-theme') === 'dark' ? 'brightness(1.3)' : 'brightness(.93) saturate(1.4)';
    buzz('tap'); step.animate([{ filter: 'none' }, { filter: lit, offset: 0.25 }, { filter: 'none' }], { duration: 700, easing: 'ease-out' });
  });
  window.ShrewdFeel = { buzz: buzz, can: can };
})();
