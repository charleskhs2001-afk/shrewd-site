// Site-wide navigation: one consistent menu in the header of every page, a tidy
// "Menu" button on phones, a consistent footer link row, a dismissible first-visit
// "How Shrewd works" strip on the home page, and tap-to-explain popovers for the
// small labels on results ("Checked at shop", "Listed price", "Specialist shop").
// Plain ES5-style code so it runs on older school Chromebooks.
(function () {
  'use strict';
  var onHome = location.pathname === '/' || location.pathname === '/index.html';
  var home = onHome ? '' : '/';
  var LINKS = [
    { href: home + '#top', label: 'Search', key: 'search' },
    { href: home + '#gifts', label: 'Gift finder', key: 'gifts' },
    { href: '/deals', label: 'Best deals', key: 'deals' },
    { href: home + '#plans', label: 'Pricing', key: 'plans' },
    { href: home + '#how', label: 'How it works', key: 'how' }
  ];

  function current(key) {
    var p = location.pathname;
    if (key === 'deals') return p.indexOf('/deals') === 0;
    if (key === 'search') return onHome;
    return false;
  }

  function buildNav() {
    var bar = document.querySelector('header .bar');
    if (!bar || bar.querySelector('.site-nav')) return;
    var nav = document.createElement('nav');
    nav.className = 'site-nav';
    nav.setAttribute('aria-label', 'Main');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'siteNavList');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>Menu</span>';
    var ul = document.createElement('ul');
    ul.id = 'siteNavList';
    ul.className = 'site-nav-list';
    var html = '';
    for (var i = 0; i < LINKS.length; i++) {
      var l = LINKS[i];
      html += '<li><a href="' + l.href + '"' + (current(l.key) ? ' aria-current="page"' : '') + '>' + l.label + '</a></li>';
    }
    // My list only exists on the home page (it opens the list drawer there).
    html += onHome
      ? '<li class="nav-only-menu"><button type="button" data-open-list>My list</button></li>'
      : '<li class="nav-only-menu"><a href="/#list">My list</a></li>';
    html += '<li class="nav-only-menu"><a href="/account.html"' + (location.pathname === '/account.html' ? ' aria-current="page"' : '') + '>Your account</a></li>';
    html += '<li class="nav-only-phone"><button type="button" data-theme-toggle>Light or dark mode</button></li>';
    ul.innerHTML = html;
    nav.appendChild(btn);
    nav.appendChild(ul);
    var brand = bar.querySelector('.brand');
    if (brand && brand.nextSibling) bar.insertBefore(nav, brand.nextSibling); else bar.appendChild(nav);

    function close() { btn.setAttribute('aria-expanded', 'false'); nav.classList.remove('open'); }
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      nav.classList.toggle('open', open);
      if (open) { var a = ul.querySelector('a,button'); if (a) a.focus(); }
    });
    ul.addEventListener('click', function (e) { if (e.target.closest('a,button')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { close(); btn.focus(); } });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target)) close(); });
  }

  // Pages with a thin footer get the same link row as the home page.
  function buildFooter() {
    var foot = document.querySelector('footer.foot');
    if (!foot) {
      if (document.querySelector('.site-foot-auto') || !document.querySelector('main')) return;
      foot = document.createElement('footer');
      foot.className = 'cover foot site-foot-auto';
      foot.innerHTML = '<div class="wrap"></div>';
      document.body.appendChild(foot);
    }
    if (foot.querySelector('.foot-links')) return;
    var wrap = foot.querySelector('.wrap') || foot;
    var p = document.createElement('p');
    p.className = 'foot-links';
    p.innerHTML = '<a href="/">Search</a><a href="/#gifts">Gift finder</a><a href="/deals">Best deals</a><a href="/#plans">Pricing</a><a href="/#how">How it works</a><a href="/account.html">Your account</a><a href="/terms.html">Terms of use</a><a href="/privacy.html">Privacy and cookies</a>';
    // Replace the old one-line "Back to search · Privacy" paragraph if that is all there is.
    var old = wrap.querySelector('p');
    if (old && wrap.children.length === 1) wrap.replaceChild(p, old); else wrap.insertBefore(p, wrap.firstChild);
  }

  // First visit: a short three-step strip under the search box, hidden once dismissed.
  function buildIntro() {
    if (!onHome) return;
    var seen = false;
    try { seen = localStorage.getItem('shrewd-intro-done') === '1'; } catch (e) {}
    if (seen) return;
    var after = document.querySelector('.search-tools') || document.getElementById('searchForm');
    if (!after) return;
    var box = document.createElement('section');
    box.className = 'intro-strip';
    box.setAttribute('aria-labelledby', 'introTitle');
    box.innerHTML =
      '<h2 id="introTitle">How Shrewd works</h2>' +
      '<ol>' +
      '<li><span class="n" aria-hidden="true">1</span><span><strong>Type a gift</strong> or product, the way you would say it.</span></li>' +
      '<li><span class="n" aria-hidden="true">2</span><span><strong>See the prices</strong> from trusted UK shops side by side.</span></li>' +
      '<li><span class="n" aria-hidden="true">3</span><span><strong>Buy at the cheapest shop.</strong> Prices are free to see; the shop name for the very cheapest costs <span data-unlock-price>£2</span> to unlock.</span></li>' +
      '</ol>' +
      '<button type="button" class="intro-close">Got it, hide this</button>';
    after.parentNode.insertBefore(box, after.nextSibling);
    box.querySelector('.intro-close').addEventListener('click', function () {
      try { localStorage.setItem('shrewd-intro-done', '1'); } catch (e) {}
      box.parentNode.removeChild(box);
      var q = document.getElementById('q'); if (q) q.focus();
    });
  }

  // Tap-to-explain for the small labels on results.
  var EXPLAIN = {
    'Checked at shop': 'We opened the shop\'s own website just now and the price matched. Still check the final price and delivery before you pay.',
    'Listed price': 'This is the latest price the shop has published. Its website does not let us check automatically, so confirm the price on the shop\'s site.',
    'Specialist shop': 'A smaller or specialist seller that is not on our checked list of established UK retailers. Check its reviews, returns and contact details before buying.'
  };
  var pop = null;
  function hidePop() { if (pop) { pop.parentNode.removeChild(pop); pop = null; } }
  function explainFor(el) {
    var t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    for (var k in EXPLAIN) { if (t.indexOf(k) === 0) return { title: k, text: EXPLAIN[k] }; }
    return null;
  }
  function markChips(root) {
    var els = (root || document).querySelectorAll('.check, .trust');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute('data-explain') || !explainFor(el)) continue;
      el.setAttribute('data-explain', '1');
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-haspopup', 'dialog');
      el.setAttribute('aria-label', explainFor(el).title + ': tap for what this means');
    }
  }
  function showPop(el) {
    var info = explainFor(el);
    if (!info) return;
    hidePop();
    pop = document.createElement('div');
    pop.className = 'explain-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', info.title);
    pop.innerHTML = '<strong></strong><p></p><button type="button" class="btn btn-small">OK</button>';
    pop.querySelector('strong').textContent = info.title;
    pop.querySelector('p').textContent = info.text;
    document.body.appendChild(pop);
    var r = el.getBoundingClientRect();
    var w = pop.offsetWidth;
    var left = Math.max(8, Math.min(r.left + window.pageXOffset, window.pageXOffset + document.documentElement.clientWidth - w - 8));
    pop.style.left = left + 'px';
    pop.style.top = (r.bottom + window.pageYOffset + 6) + 'px';
    var ok = pop.querySelector('button');
    ok.addEventListener('click', function () { hidePop(); el.focus(); });
    ok.focus();
  }
  document.addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('[data-explain]') : null;
    if (chip) { e.preventDefault(); e.stopPropagation(); showPop(chip); return; }
    if (pop && !pop.contains(e.target)) hidePop();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hidePop();
    var t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('data-explain')) { e.preventDefault(); showPop(t); }
  });

  // Scroll motion: parts of the page ease in as they come into view. Skipped when the
  // browser cannot watch scrolling or the visitor prefers less motion.
  function buildReveal() {
    if (!window.IntersectionObserver) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var groups = [
      ['.example', 'zoom'], ['.example-note'], ['.pillars li'],
      ['.block > h2', 'words'], ['.block > .muted'], ['.gift-finder > *'], ['.steps li'], ['.plan', 'zoom'],
      ['.credits-explain > *'], ['.faq-list details'], ['.legal-summary'], ['.legal-toc'], ['.deal-list li'], ['footer.foot .wrap']
    ];
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        entries[i].target.classList.add('in');
        io.unobserve(entries[i].target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    var vh = window.innerHeight || 800;
    for (var g = 0; g < groups.length; g++) {
      var els = document.querySelectorAll(groups[g][0]);
      for (var j = 0; j < els.length; j++) {
        var el = els[j];
        if (el.getBoundingClientRect().top < vh * 0.9) continue; // already on screen: leave it be
        el.classList.add('rv');
        if (groups[g][1] === 'zoom') el.classList.add('rv-zoom');
        if (groups[g][1] === 'words' && splitWords(el)) el.classList.add('rv-words');
        // Items in a row follow one another by a beat.
        var sib = 0, prev = el.previousElementSibling;
        while (prev && sib < 5) { sib++; prev = prev.previousElementSibling; }
        if (el.parentNode && el.parentNode.children.length > 1 && groups[g][0].indexOf('>') < 0) el.style.setProperty('--rv-d', (sib * 90) + 'ms');
        io.observe(el);
      }
    }
  }

  // Headings rise in word by word. Only plain-text headings are split, so links stay intact.
  function splitWords(h) {
    for (var i = 0; i < h.childNodes.length; i++) if (h.childNodes[i].nodeType !== 3) return false;
    var words = h.textContent.replace(/^\s+|\s+$/g, '').split(/\s+/);
    if (words.length < 2 || words.length > 16) return false;
    h.setAttribute('aria-label', words.join(' '));
    var html = '';
    for (var k = 0; k < words.length; k++) html += '<span class="wd" aria-hidden="true"><span style="transition-delay:' + (k * 55) + 'ms">' + words[k].replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span></span> ';
    h.innerHTML = html;
    return true;
  }

  // Effects tied to the scroll position: the hero drifts up and fades, the example card
  // tips forward into place, and a thin bar along the top shows how far down you are.
  function buildScrollFx() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var bar = document.createElement('div');
    bar.className = 'scroll-bar'; bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    var heroBits = document.querySelectorAll('.hero h1, .hero .lede, .hero .live');
    var ex = document.querySelector('.example');
    var ticking = false;
    function update() {
      ticking = false;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      var vh = window.innerHeight || 800;
      var max = Math.max(1, document.documentElement.scrollHeight - vh);
      bar.style.transform = 'scaleX(' + Math.min(1, y / max) + ')';
      var searched = document.body.className.indexOf('searched') >= 0;
      for (var i = 0; i < heroBits.length; i++) {
        if (searched || y > vh * 1.2) { heroBits[i].style.transform = ''; heroBits[i].style.opacity = ''; continue; }
        heroBits[i].style.transform = 'translateY(' + (y * (0.18 + i * 0.06)).toFixed(1) + 'px)';
        heroBits[i].style.opacity = Math.max(0, 1 - y / (vh * 0.7)).toFixed(3);
      }
      if (ex && !searched) {
        var r = ex.getBoundingClientRect();
        var t = Math.max(0, Math.min(1, (vh - r.top) / (vh * 0.75))); // 0 as it enters, 1 once well in view
        ex.style.setProperty('--tilt', ((1 - t) * 16).toFixed(2) + 'deg');
        ex.style.setProperty('--tsc', (0.92 + t * 0.08).toFixed(3));
      }
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  function start() {
    buildNav();
    buildFooter();
    buildIntro();
    buildReveal();
    buildScrollFx();
    markChips();
    var res = document.getElementById('results');
    if (res && window.MutationObserver) new MutationObserver(function () { markChips(res); }).observe(res, { childList: true, subtree: true });
    if (onHome && location.hash === '#list') {
      var b = document.querySelector('[data-open-list]');
      if (b) setTimeout(function () { b.click(); }, 300);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
