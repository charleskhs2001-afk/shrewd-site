/* How the site feels to touch: small buzzes on phones that allow them, buttons that spring
   back, and coins from the green pound bar. Nothing here is needed for the site to work.
   Plain older JavaScript on purpose so it runs on old phones and Chromebooks. */
(function () {
  var root = document.documentElement;
  var still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var BUZZ = { tick: 5, tap: 10, on: [8, 40, 10], done: [12, 50, 12, 50, 24], coins: [6, 30, 6, 30, 6, 30, 14] };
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

  // Coins jump out of a spot and fall away.
  var flying = 0;
  function coins(x, y, n) {
    if (still || flying > 40 || !document.body.animate) return;
    for (var i = 0; i < (n || 9); i++) (function (k) {
      var c = document.createElement('span'), size = 16 + Math.random() * 12, vx = (Math.random() - 0.5) * 320 + (innerWidth / 2 - x) / innerWidth * 220, vy = -(330 + Math.random() * 300), spin = (Math.random() - 0.5) * 900, f = [], t;
      c.className = 'coin'; c.textContent = '\u00a3'; c.setAttribute('aria-hidden', 'true');
      c.style.cssText = 'left:' + (x - size / 2) + 'px;top:' + (y - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px;font-size:' + size * 0.62 + 'px';
      for (t = 0; t <= 12; t++) { var s = t / 12 * 1.15; f.push({ transform: 'translate(' + (vx * s).toFixed(1) + 'px,' + (vy * s + 560 * s * s).toFixed(1) + 'px) rotate(' + (spin * s).toFixed(0) + 'deg)', opacity: t < 9 ? 1 : (12 - t) / 3 }); }
      document.body.appendChild(c); flying++;
      var a = c.animate(f, { duration: 1150, delay: k * 18, fill: 'both', easing: 'linear' });
      a.onfinish = function () { flying--; if (c.parentNode) c.parentNode.removeChild(c); };
    })(i);
  }
  window.ShrewdFeel = { buzz: buzz, coins: coins, can: can };
})();
