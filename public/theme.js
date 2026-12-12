/* Light or dark: follows the device unless the shopper has chosen with the toggle.
   Loaded in <head> so the page never flashes the wrong colours. Plain ES5 on purpose. */
(function () {
  var KEY = 'theme';
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function chosen() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply() {
    var ac = null;
    try { ac = localStorage.getItem('accent'); } catch (e) { ac = null; }
    if (ac && ac !== 'default') root.setAttribute('data-accent', ac); else root.removeAttribute('data-accent');
    var c = chosen();
    var dark = c ? c === 'dark' : !!(mq && mq.matches);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0A0A0B' : '#FFFFFF');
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
    chosen: chosen
  };
})();
