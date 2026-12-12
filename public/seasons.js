/* The Customise panel (button at the bottom left): the shopper's own button colour,
   light or dark, and a holiday theme that turns itself on when each holiday comes round.
   Plain older JavaScript on purpose so it runs on old phones and Chromebooks. */
(function () {
  if (!document.querySelector('header .brand')) return;
  var root = document.documentElement;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* this visit only */ } }
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- holidays: each has its dates, colour, falling things and an optional hat ----------
  function easter(y) { // Easter Sunday (Gregorian)
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function day(y, m, d) { return new Date(y, m, d); }
  function addDays(dt, n) { return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n); }
  var HOLIDAYS = [
    { id: 'valentines', name: "Valentine's Day", em: '♥', colour: '#DB2777', fx: 'hearts', range: function (y) { return [day(y, 1, 7), day(y, 1, 14)]; } },
    { id: 'easter', name: 'Easter', em: '❀', colour: '#9D7BD8', fx: 'petals', range: function (y) { var e = easter(y); return [addDays(e, -7), addDays(e, 1)]; } },
    { id: 'halloween', name: 'Halloween', em: '☽', colour: '#E2620E', fx: 'leaves', hat: 'witch', range: function (y) { return [day(y, 9, 24), day(y, 9, 31)]; } },
    { id: 'bonfire', name: 'Bonfire Night', em: '✸', colour: '#D97706', fx: 'sparks', range: function (y) { return [day(y, 10, 1), day(y, 10, 5)]; } },
    { id: 'christmas', name: 'Christmas', em: '❄', colour: '#B3122E', fx: 'snow', hat: 'santa', range: function (y) { return [day(y, 11, 1), day(y + 1, 0, 6)]; } }
  ];
  var today = new Date(); today = day(today.getFullYear(), today.getMonth(), today.getDate());
  function window_(h) { // this year's window, or last year's if it is still running (Christmas into January)
    var y = today.getFullYear(), r = h.range(y - 1);
    if (today >= r[0] && today <= r[1]) return r;
    r = h.range(y);
    if (today > r[1]) r = h.range(y + 1);
    return r;
  }
  var current = null, upcoming = [];
  HOLIDAYS.forEach(function (h) {
    var r = window_(h);
    h.from = r[0]; h.to = r[1];
    if (today >= r[0] && today <= r[1]) current = h; else upcoming.push(h);
  });
  upcoming.sort(function (a, b) { return a.from - b.from; });
  function holOn(h) { return get('holiday:' + h.id) !== 'off'; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function when(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  // ---------- sound: a crisp switch click, with a little chime when something turns on ----------
  var audio = null;
  function click(kind) {
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    if (!audio) { try { audio = new A(); } catch (e) { return; } }
    var a = audio, t = a.currentTime;
    if (a.state === 'suspended' && a.resume) a.resume();
    var on = kind === 'on', soft = kind === 'tap';
    var len = Math.floor(a.sampleRate * 0.03), buf = a.createBuffer(1, len, a.sampleRate), ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    var src = a.createBufferSource(); src.buffer = buf;
    var bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = on ? 3200 : soft ? 4200 : 2200; bp.Q.value = 1.2;
    var g = a.createGain(); g.gain.value = soft ? 0.25 : 0.55;
    src.connect(bp); bp.connect(g); g.connect(a.destination); src.start(t);
    var o = a.createOscillator(), og = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(on ? 520 : soft ? 700 : 420, t); o.frequency.exponentialRampToValueAtTime(on ? 260 : soft ? 420 : 120, t + 0.07);
    og.gain.setValueAtTime(soft ? 0.12 : 0.32, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + 0.1);
    if (on) {
      [1568, 2093, 2637].forEach(function (f, k) {
        var b = a.createOscillator(), bg = a.createGain(), s = t + 0.06 + k * 0.07;
        b.type = 'triangle'; b.frequency.value = f;
        bg.gain.setValueAtTime(0.0001, s); bg.gain.exponentialRampToValueAtTime(0.08, s + 0.01); bg.gain.exponentialRampToValueAtTime(0.0001, s + 0.5);
        b.connect(bg); bg.connect(a.destination); b.start(s); b.stop(s + 0.55);
      });
    }
    if (navigator.vibrate) { try { navigator.vibrate(on ? [8, 40, 8] : soft ? 6 : 12); } catch (e) { /* ignore */ } }
  }

  // ---------- falling (or rising) things ----------
  var canvas = null, ctx = null, parts = [], raf = 0, sweep = 0, fx = null;
  function dark() { return root.getAttribute('data-theme') === 'dark'; }
  function size() { if (!canvas) return; var r = window.devicePixelRatio || 1; canvas.width = innerWidth * r; canvas.height = innerHeight * r; ctx.setTransform(r, 0, 0, r, 0, 0); }
  function make(top) {
    var up = fx === 'sparks';
    return { x: Math.random() * innerWidth, y: top ? (up ? innerHeight + 10 : -12) : Math.random() * innerHeight,
      r: fx === 'snow' ? 1 + Math.random() * 2.4 : 4 + Math.random() * 5, v: (up ? -1 : 1) * (0.35 + Math.random() * 0.8), w: Math.random() * 6.28,
      rot: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5, hue: Math.random() };
  }
  function draw(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = p.a;
    if (fx === 'snow') { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.283); ctx.fillStyle = dark() ? '#fff' : 'rgba(120,150,190,0.8)'; ctx.fill(); }
    else if (fx === 'hearts') { ctx.rotate(Math.sin(p.w) * 0.3); ctx.fillStyle = p.hue > 0.5 ? '#F472B6' : '#E11D48'; ctx.font = (p.r * 2.4) + 'px sans-serif'; ctx.fillText('♥', -p.r, p.r); }
    else if (fx === 'petals') { ctx.rotate(p.rot); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); ctx.fillStyle = ['#F9A8D4', '#C4B5FD', '#FDE68A', '#A7F3D0'][Math.floor(p.hue * 4)]; ctx.fill(); }
    else if (fx === 'leaves') { ctx.rotate(p.rot); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, 6.283); ctx.fillStyle = ['#EA580C', '#B45309', '#DC2626', '#F59E0B'][Math.floor(p.hue * 4)]; ctx.fill(); }
    else if (fx === 'sparks') { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.3, 0, 6.283); ctx.fillStyle = p.hue > 0.5 ? '#FBBF24' : '#F97316'; ctx.shadowColor = '#FBBF24'; ctx.shadowBlur = 6; ctx.fill(); }
    ctx.restore();
  }
  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.w += 0.012; p.rot += 0.01; p.y += p.v * (1 + sweep * 9); p.x += Math.sin(p.w) * 0.35;
      if (fx === 'sparks') p.a = Math.max(0.05, p.a - 0.0008);
      if (p.y > innerHeight + 14 || p.y < -14) { if (sweep) continue; parts[i] = make(true); }
      draw(p);
    }
    raf = requestAnimationFrame(frame);
  }
  function startFx(kind) {
    if (still) return;
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'snow'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas); ctx = canvas.getContext('2d');
      window.addEventListener('resize', size);
    }
    fx = kind; size(); sweep = 0; canvas.className = 'snow';
    var n = Math.min(kind === 'snow' ? 70 : 34, Math.round(innerWidth / (kind === 'snow' ? 18 : 34)));
    parts = []; for (var i = 0; i < n; i++) parts.push(make(false));
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  function stopFx() {
    if (!canvas) return;
    sweep = 1; canvas.className = 'snow gone';
    setTimeout(function () { if (sweep) { cancelAnimationFrame(raf); ctx.clearRect(0, 0, innerWidth, innerHeight); } }, 750);
  }

  // ---------- a hat on the logo ----------
  var HATS = {
    santa: '<path d="M3 14C5 6 10 2 15 3c3 .6 4 3 4.5 6" fill="#C8102E"/><circle cx="19.5" cy="10" r="2.2" fill="#fff" stroke="#ddd" stroke-width=".5"/><rect x="1" y="13" width="15" height="4" rx="2" fill="#fff" stroke="#ddd" stroke-width=".5"/>',
    witch: '<path d="M4 14L12 1l3 6 3 1-4 1 1 5z" fill="#3B1F5C"/><rect x="0" y="13" width="21" height="3.5" rx="1.75" fill="#3B1F5C"/><rect x="6" y="11.4" width="9" height="2" fill="#E2620E"/>'
  };
  var hat = null;
  function showHat(kind) {
    var brand = document.querySelector('header .brand');
    if (!brand) return;
    if (!hat) {
      hat = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      hat.setAttribute('viewBox', '0 0 22 18'); hat.setAttribute('aria-hidden', 'true'); hat.setAttribute('class', 'hol-hat off');
      brand.appendChild(hat); hat.getBoundingClientRect();
    }
    if (kind) hat.innerHTML = HATS[kind];
    hat.setAttribute('class', 'hol-hat' + (kind ? '' : ' off'));
  }

  function applyHoliday(animate) {
    var on = current && holOn(current);
    if (on) { startFx(current.fx); showHat(current.hat || null); }
    else { if (animate) stopFx(); showHat(null); }
  }

  // ---------- the panel ----------
  var COLOURS = [
    ['default', 'Classic', '#0A0A0B'], ['navy', 'Navy', '#1E3A6E'], ['blue', 'Blue', '#2563EB'], ['purple', 'Purple', '#7C3AED'],
    ['pink', 'Pink', '#DB2777'], ['red', 'Red', '#DC2626'], ['green', 'Green', '#067A4B'], ['festive', 'Festive', '#B3122E']
  ];
  var fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'cz-fab'; fab.setAttribute('aria-haspopup', 'dialog');
  fab.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 100 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-1 .8-1.7 1.8-1.7H17a4 4 0 004-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15.5" cy="7.5" r="1.2"/></svg><span class="lbl">Customise</span><span class="dot" aria-hidden="true"></span>';
  document.body.appendChild(fab);
  var layer = null;

  function holRow(h, live) {
    var on = live && holOn(h);
    return '<div class="cz-hol' + (live ? '' : ' later') + '" style="--hol:' + h.colour + '"><span class="em" style="color:' + h.colour + '" aria-hidden="true">' + h.em + '</span><div><b>' + h.name + '</b><small>' +
      (live ? 'On now, until ' + when(h.to) : 'Comes on ' + when(h.from)) + '</small></div>' +
      (live ? '<button type="button" class="cz-switch" role="switch" data-hol="' + h.id + '" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + h.name + ' theme"><i></i></button>' : '') + '</div>';
  }
  function render() {
    var acc = get('accent') || 'default', mode = window.ShrewdTheme && window.ShrewdTheme.chosen ? window.ShrewdTheme.chosen() || 'auto' : 'auto';
    var sw = '';
    COLOURS.forEach(function (c) { sw += '<button type="button" class="cz-sw" role="radio" data-acc="' + c[0] + '" aria-checked="' + (acc === c[0]) + '"><i style="background:' + c[2] + '"></i>' + c[1] + '</button>'; });
    var seg = '';
    [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].forEach(function (m) { seg += '<button type="button" role="radio" data-mode="' + m[0] + '" aria-checked="' + (mode === m[0]) + '">' + m[1] + '</button>'; });
    var hols = current ? holRow(current, true) : '<p class="muted">No holiday theme right now.</p>';
    hols += '<h3>Coming up</h3>';
    upcoming.slice(0, 3).forEach(function (h) { hols += holRow(h, false); });
    layer.querySelector('.cz-body').innerHTML =
      '<h3>Button colour</h3><div class="cz-swatches" role="radiogroup" aria-label="Button colour">' + sw + '</div>' +
      '<h3>Light or dark</h3><div class="cz-seg" role="radiogroup" aria-label="Light or dark">' + seg + '</div>' +
      '<h3>Holiday theme</h3>' + hols +
      '<button type="button" class="btn btn-ghost btn-small cz-reset" data-reset>Back to the standard look</button>';
  }
  function open() {
    if (!layer) {
      layer = document.createElement('div');
      layer.innerHTML = '<div class="cz-back" data-close></div><div class="cz-panel" role="dialog" aria-modal="true" aria-labelledby="czH"><button type="button" class="cz-x" data-close aria-label="Close">×</button><h2 id="czH">Make it yours</h2><p class="muted">Saved on this device. Holiday themes switch on by themselves when each one comes round.</p><div class="cz-body"></div></div>';
      layer.hidden = true;
      document.body.appendChild(layer);
      layer.addEventListener('click', onPanelClick);
      layer.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    }
    render();
    layer.hidden = false;
    layer.getBoundingClientRect();
    root.className += ' cz-open';
    setTimeout(function () { var f = layer.querySelector('.cz-sw[aria-checked="true"]') || layer.querySelector('.cz-x'); if (f) f.focus(); }, 60);
  }
  function close() {
    if (!layer || layer.hidden) return;
    root.className = root.className.replace(/\s*cz-open/g, '');
    setTimeout(function () { layer.hidden = true; }, 380);
    fab.focus();
  }
  function onPanelClick(e) {
    var t = e.target.closest ? e.target.closest('button, [data-close]') : null;
    if (!t) return;
    if (t.hasAttribute('data-close')) { close(); return; }
    if (t.getAttribute('data-acc')) {
      var v = t.getAttribute('data-acc');
      put('accent', v === 'default' ? null : v);
      if (window.ShrewdTheme) window.ShrewdTheme.apply();
      click('tap'); render(); var n = layer.querySelector('[data-acc="' + v + '"]'); if (n) n.focus();
      return;
    }
    if (t.getAttribute('data-mode')) {
      var md = t.getAttribute('data-mode');
      if (window.ShrewdTheme && window.ShrewdTheme.set) window.ShrewdTheme.set(md === 'auto' ? null : md);
      click('tap'); render(); var mm = layer.querySelector('[data-mode="' + md + '"]'); if (mm) mm.focus();
      return;
    }
    if (t.getAttribute('data-hol')) {
      var id = t.getAttribute('data-hol'), now = !holOn(current);
      put('holiday:' + id, now ? 'on' : 'off');
      t.setAttribute('aria-checked', now ? 'true' : 'false');
      click(now ? 'on' : 'off');
      applyHoliday(true);
      return;
    }
    if (t.hasAttribute('data-reset')) {
      put('accent', null);
      if (window.ShrewdTheme && window.ShrewdTheme.set) window.ShrewdTheme.set(null);
      if (current) put('holiday:' + current.id, null);
      click('off'); applyHoliday(true); render();
    }
  }
  fab.addEventListener('click', function () { click('tap'); open(); });

  // Keep clear of the boxes that sit along the bottom of the screen (add to home screen, cookies).
  function dodge() {
    var lift = 0, boxes = document.querySelectorAll('#installPrompt, .consent, .install');
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.hidden || !b.offsetHeight) continue;
      var r = b.getBoundingClientRect();
      if (r.top < innerHeight && r.left < 140) lift = Math.max(lift, innerHeight - r.top + 10);
    }
    fab.style.transform = lift ? 'translateY(' + (-lift) + 'px)' : '';
  }
  if (window.MutationObserver) new MutationObserver(dodge).observe(document.body, { attributes: true, attributeFilter: ['hidden', 'class'], subtree: true });
  window.addEventListener('resize', dodge);
  setTimeout(dodge, 1500);

  applyHoliday(false);
})();
