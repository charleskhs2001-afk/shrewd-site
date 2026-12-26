/* How the site feels to touch: small buzzes on phones that allow them, buttons that spring
   back, and things to lift out of the steps under the search. Nothing here is needed for the site to work.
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
  // floats away and starts again. Each of the others lifts out one thing you might buy.
  var art = document.querySelector('.steps-art'), over = null, stack = null, pile = [], FULL = 10, leaving = false;
  var THINGS = [
    '<path d="M2 17c0-3 .5-6 1-8 2 1.500 4 1.500 5.500 0l5 5c2 1.500 5 1 7 2.500 1 .8 1.500 1.800 1.500 3H2z" fill="#3D6280"/><path d="M2 19h20v2H3a1 1 0 01-1-1z" fill="#DCE5EC"/><path d="M9.500 11l2-1.600M11.500 13l2-1.600" stroke="#fff" stroke-width="1.200"/>',
    '<path d="M4 14v-2a8 8 0 0116 0v2" fill="none" stroke="#625A91" stroke-width="2.200"/><rect x="2.500" y="13" width="5" height="8" rx="2.200" fill="#625A91"/><rect x="16.500" y="13" width="5" height="8" rx="2.200" fill="#625A91"/>',
    '<path d="M16 9h2.500a3 3 0 010 7H16" fill="none" stroke="#B4702A" stroke-width="2"/><path d="M4 7h12v9a4 4 0 01-4 4H8a4 4 0 01-4-4z" fill="#D98C3F"/><path d="M8 4.500c-1-1 1-1.500 0-3M12 4.500c-1-1 1-1.500 0-3" fill="none" stroke="#A9B6C0" stroke-width="1.300"/>',
    '<path d="M4 5c3-1.500 6-1.500 8 .5V20c-2-2-5-2-8-.5z" fill="#436E59"/><path d="M20 5c-3-1.500-6-1.500-8 .5V20c2-2 5-2 8-.5z" fill="#5C8D75"/><path d="M6 9c1.500-.5 3-.4 4 .2M14 9.200c1-.6 2.500-.7 4-.2" stroke="#fff" stroke-width="1.100" fill="none"/>',
    '<circle cx="7" cy="6" r="3" fill="#A8744A"/><circle cx="17" cy="6" r="3" fill="#A8744A"/><circle cx="12" cy="11" r="8" fill="#B98455"/><ellipse cx="12" cy="13.500" rx="3.600" ry="2.900" fill="#EBD3B8"/><circle cx="9" cy="9.500" r="1" fill="#2B2320"/><circle cx="15" cy="9.500" r="1" fill="#2B2320"/><circle cx="12" cy="12.500" r="1.100" fill="#2B2320"/><path d="M7 20c1-2 9-2 10 0l.5 2h-11z" fill="#8A5061"/>',
    '<rect x="3" y="9" width="18" height="12" rx="1.500" fill="#8A5061"/><rect x="2" y="7" width="20" height="4.500" rx="1" fill="#A4667A"/><path d="M12 7v14" stroke="#F3DDE3" stroke-width="2.600"/><path d="M12 7C9 7 6.500 5.500 7.500 3.500S11.500 3.500 12 7c.5-3.500 3.500-5.500 4.500-3.500S15 7 12 7z" fill="none" stroke="#F3DDE3" stroke-width="1.800"/>'
  ];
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
  function lift(n) {
    var bar = art && art.children[n]; if (!over || !bar || !THINGS[n]) return;
    buzz('tap'); if (still) return;
    var t = document.createElement('span'), w = Math.max(24, Math.min(40, bar.offsetWidth * 0.72));
    t.className = 'lifted'; t.innerHTML = '<svg viewBox="0 0 24 24">' + THINGS[n] + '</svg>'; place(t, bar); t.style.width = t.style.height = w + 'px'; t.style.marginLeft = -w / 2 + 'px';
    over.insertBefore(t, stack);
    t.animate([{ transform: 'translateY(6px) scale(.5)', opacity: 0 }, { transform: 'translateY(' + -(w + 14) + 'px) scale(1.060)', opacity: 1, offset: 0.3 }, { transform: 'translateY(' + -(w + 8) + 'px)', opacity: 1, offset: 0.7 }, { transform: 'translateY(' + -(w + 26) + 'px)', opacity: 0 }], { duration: 1250, easing: 'ease-in-out' }).onfinish = function () { if (t.parentNode) t.parentNode.removeChild(t); };
  }
  function ride(y) { if (stack) stack.style.transform = y ? 'translateY(' + (-y).toFixed(1) + 'px)' : ''; } // the stack moves with its step
  window.ShrewdFeel = { buzz: buzz, coin: coin, lift: lift, ride: ride, can: can };
})();
