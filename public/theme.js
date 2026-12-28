/* Light or dark: follows the device unless the shopper has chosen with the toggle.
   Loaded in <head> so the page never flashes the wrong colours. Plain ES5 on purpose. */
(function () {
  var KEY = 'theme';
  // The browser's own bar matches the top of the page: light, dark.
  var PANEL = { calm: ['#E6EEF3', '#14202A'], sage: ['#E8EFE8', '#16201A'], lavender: ['#EDEBF5', '#1D1A2B'], blush: ['#F7ECEE', '#271A1E'], sand: ['#F3EEE4', '#221D14'], classic: ['#FFFFFF', '#0A0A0B'], gold: ['#0A0F1C', '#0A0F1C'] };
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var tryingShade = null;
  var trying = null; // a look being tried on in the Customise panel, not saved
  var SHADE = { midnight: '#0A0F1C', emerald: '#06180F', burgundy: '#1C0810', onyx: '#0B0A08', rose: '#1A0D12', platinum: '#0C0F13', diamond: '#04121D' }; // the colours behind Gold
  function chosen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply() {
    var ac = null;
    try { ac = localStorage.getItem('accent'); } catch (e) { ac = null; }
    var look = trying;
    if (!look) { try { look = localStorage.getItem('look'); } catch (e) { look = null; } }
    if (!/^(calm|sage|lavender|blush|sand|classic|gold)$/.test(look || '')) look = 'calm';
    root.setAttribute('data-look', look);
    // A colour belongs to its look ("sage-2"), so it only shows with that one.
    if (/^(calm|sage|lavender|blush|sand|classic)-[1-3]$/.test(ac || '') && ac.indexOf(look + '-') === 0) root.setAttribute('data-accent', ac); else root.removeAttribute('data-accent');
    var shade = null;
    if (look === 'gold') { try { shade = localStorage.getItem('goldShade'); } catch (e) { shade = null; } shade = tryingShade || (SHADE[shade] ? shade : 'midnight'); }
    if (shade) root.setAttribute('data-shade', shade); else root.removeAttribute('data-shade');
    var c = chosen();
    // Gold is a dark look, whichever the device prefers.
    var dark = look === 'gold' || (c ? c === 'dark' : !!(mq && mq.matches));
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', shade ? SHADE[shade] : PANEL[look][dark ? 1 : 0]);
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', dark ? 'true' : 'false');
      btns[i].setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      btns[i].setAttribute('title', dark ? 'Light mode' : 'Dark mode');
    }
  }
  function toggle() {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, next); } catch (e) { /* still switch for this visit */ }
    root.setAttribute('data-theme', next);
    apply();
  }
  apply();
  if (mq) {
    var onChange = function () { if (!chosen()) apply(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-theme-toggle]') : null;
    if (t) { e.preventDefault(); toggle(); }
  });
  document.addEventListener('DOMContentLoaded', apply);
  window.ShrewdTheme = {
    apply: apply, toggle: toggle,
    // 'light', 'dark' or null to follow the device
    set: function (v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* this visit only */ } apply(); },
    chosen: chosen,
    look: function () { return root.getAttribute('data-look'); },
    // Try a look on without keeping it; null goes back to the kept one.
    tryLook: function (v) { trying = v; if (!v) tryingShade = null; apply(); },
    // The colour behind Gold: remembered straight away, so it is still there after paying.
    shade: function (v) { if (v && SHADE[v]) { tryingShade = v; try { localStorage.setItem('goldShade', v); } catch (e) { /* this visit only */ } apply(); } return root.getAttribute('data-shade') || 'midnight'; },
    keepLook: function (v) { trying = null; try { if (v && v !== 'calm') localStorage.setItem('look', v); else localStorage.removeItem('look'); } catch (e) { trying = v; } apply(); }
  };
})();
