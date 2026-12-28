/* The Customise panel (button at the bottom left): the shopper's own look and a colour to go with it,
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
  // /?holiday=easter shows that holiday now, to see what it will look like. Nothing is saved.
  var peek = (/[?&]holiday=([a-z]+)/.exec(location.search) || [])[1];
  HOLIDAYS.forEach(function (h) { if (h.id === peek) { current = h; upcoming = HOLIDAYS.filter(function (x) { return x !== h; }); } });
  upcoming.sort(function (a, b) { return a.from - b.from; });
  function holOn(h) { return h.id === peek || get('holiday:' + h.id) !== 'off'; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function when(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  // ---------- sound: a soft, round "pop" (like a bubble), with a warm two-note chime when
  // something turns on. Quiet, short, and no harsh noise. ----------
  var audio = null;
  function tone(a, type, f1, f2, start, dur, peak) {
    var o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, start);
    o.frequency.exponentialRampToValueAtTime(f2, start + dur * 0.6);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(a.destination); o.start(start); o.stop(start + dur + 0.02);
  }
  function click(kind) {
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    if (!audio) { try { audio = new A(); } catch (e) { return; } }
    var a = audio, t = a.currentTime;
    if (a.state === 'suspended' && a.resume) a.resume();
    var on = kind === 'on', soft = kind === 'tap';
    // The pop: a quick upward pitch flick on a pure tone, plus a tiny low body underneath.
    tone(a, 'sine', soft ? 520 : on ? 440 : 360, soft ? 880 : on ? 760 : 520, t, soft ? 0.07 : 0.09, soft ? 0.16 : 0.22);
    tone(a, 'sine', 160, 110, t, 0.06, soft ? 0.05 : 0.09);
    if (on) {
      // Warm chime: G5 then C6, soft sine bells.
      tone(a, 'sine', 784, 784, t + 0.07, 0.35, 0.07);
      tone(a, 'sine', 1047, 1047, t + 0.15, 0.5, 0.06);
    }
    if (window.ShrewdFeel) window.ShrewdFeel.buzz(on ? 'on' : soft ? 'tick' : 'tap');
    else if (navigator.vibrate) { try { navigator.vibrate(on ? [8, 40, 8] : soft ? 6 : 12); } catch (e) { /* ignore */ } }
  }

  // ---------- falling (or rising) things ----------
  var canvas = null, ctx = null, parts = [], raf = 0, sweep = 0, fx = null;
  function dark() { return root.getAttribute('data-theme') === 'dark'; }
  function gold() { return root.getAttribute('data-look') === 'gold'; }
  var DUST = { gold: ['#F1DDAE', '#CFA960'], rose: ['#F6D3C4', '#D3907A'], platinum: ['#EEF1F4', '#A9B2BC'], diamond: ['#E4F6FF', '#7FC1E4'] };
  function size() { if (!canvas) return; var r = window.devicePixelRatio || 1; canvas.width = innerWidth * r; canvas.height = innerHeight * r; ctx.setTransform(r, 0, 0, r, 0, 0); }
  function make(top) {
    var up = fx === 'sparks';
    return { x: Math.random() * innerWidth, y: top ? (up ? innerHeight + 10 : -12) : Math.random() * innerHeight,
      r: fx === 'dust' ? 0.6 + Math.random() * 1.5 : fx === 'snow' ? 1 + Math.random() * 2.4 : 4 + Math.random() * 5, v: (up ? -1 : 1) * (fx === 'dust' ? 0.12 + Math.random() * 0.3 : 0.35 + Math.random() * 0.8), w: Math.random() * 6.28,
      rot: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5, hue: Math.random() };
  }
  function draw(p) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = p.a;
    if (fx === 'dust') { ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.sin(p.w * 3)); ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.283); var dc = DUST[root.getAttribute('data-shade')] || DUST.gold; ctx.fillStyle = dc[p.hue > 0.5 ? 0 : 1]; ctx.fill(); }
    else if (fx === 'snow') { ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.283); ctx.fillStyle = gold() ? '#E9CF97' : dark() ? '#fff' : 'rgba(120,150,190,0.8)'; ctx.fill(); }
    else if (fx === 'hearts') { ctx.rotate(Math.sin(p.w) * 0.3); ctx.fillStyle = p.hue > 0.5 ? '#F472B6' : '#E11D48'; ctx.font = (p.r * 2.4) + 'px sans-serif'; ctx.fillText('♥', -p.r, p.r); }
    else if (fx === 'petals') { ctx.rotate(p.rot); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); ctx.fillStyle = ['#F9A8D4', '#C4B5FD', '#FDE68A', '#A7F3D0'][Math.floor(p.hue * 4)]; ctx.fill(); }
    else if (fx === 'leaves') { ctx.rotate(p.rot); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, 6.283); ctx.fillStyle = ['#EA580C', '#B45309', '#DC2626', '#F59E0B'][Math.floor(p.hue * 4)]; ctx.fill(); }
    else if (fx === 'sparks') { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.3, 0, 6.283); ctx.fillStyle = p.hue > 0.5 ? '#FBBF24' : '#F97316'; ctx.shadowColor = '#FBBF24'; ctx.shadowBlur = 6; ctx.fill(); }
    ctx.restore();
  }
  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (hand && !sweep) near(hand, 0.7, 110);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.px || p.py) { p.x += p.px; p.y += p.py; p.px *= 0.93; p.py *= 0.93; if (Math.abs(p.px) + Math.abs(p.py) < 0.02) p.px = p.py = 0; }
      p.w += 0.012; p.rot += 0.01; p.y += p.v * (1 + sweep * 9); p.x += Math.sin(p.w) * 0.35;
      if (fx === 'sparks') p.a = Math.max(0.05, p.a - 0.0008);
      if (fx === 'snow' && !sweep && window.ShrewdToys && window.ShrewdToys.land(p)) { parts[i] = make(true); continue; }
      if (p.y > innerHeight + 14 || p.y < -14) { if (sweep) continue; parts[i] = make(true); }
      draw(p);
    }
    raf = requestAnimationFrame(frame);
  }
  // Flakes drift out of the way of a finger or pointer, and scatter from a tap.
  var hand = null, handTimer = 0;
  function near(e, force, reach) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], dx = p.x - e.clientX, dy = p.y - e.clientY, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d < reach) { var k = force * (1 - d / reach) / d; p.px = (p.px || 0) + dx * k; p.py = (p.py || 0) + dy * k; }
    }
  }
  function follow(e) { hand = e; clearTimeout(handTimer); handTimer = setTimeout(function () { hand = null; }, 120); }
  function startFx(kind) {
    if (still) return;
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'snow'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas); ctx = canvas.getContext('2d');
      window.addEventListener('resize', size);
      window.addEventListener('pointermove', follow, { passive: true });
      window.addEventListener('pointerdown', function (e) { near(e, 9, 190); }, { passive: true });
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
    var on = current && holOn(current), dust = !on && gold() && get('goldDust') !== 'off';
    if (window.ShrewdToys) { if (on && !still) window.ShrewdToys.start(current.id); else window.ShrewdToys.stop(); }
    if (dust) { startFx('dust'); showHat(null); }
    else if (on) { startFx(current.fx); showHat(current.hat || null); }
    else { if (animate) stopFx(); showHat(null); }
  }

  // ---------- the panel ----------
  // Each look: its name, then the panel, main and cheapest-price colours for its little picture.
  var LOOKS = [
    ['calm', 'Calm', '#E6EEF3', '#3D6280', '#436E59'], ['sage', 'Sage', '#E8EFE8', '#4A6954', '#3D6280'], ['lavender', 'Lavender', '#EDEBF5', '#625A91', '#436E59'],
    ['blush', 'Blush', '#F7ECEE', '#8A5061', '#436E59'], ['sand', 'Sand', '#F3EEE4', '#6F5B3C', '#436E59'], ['classic', 'Classic', '#FFFFFF', '#0A0A0B', '#05673F'],
    ['gold', 'Gold', '#0A0F1C', '#8A7444', '#E3C789']
  ];
  var SHADES = [['midnight', 'Midnight', '#16203A'], ['emerald', 'Emerald', '#0C3A26'], ['burgundy', 'Burgundy', '#4A1226'], ['onyx', 'Onyx', '#1B1916']]; // behind Gold
  var RARE = [['rose', 'Rose gold', '#E2A793', 1], ['platinum', 'Platinum', '#C3CAD2', 3], ['diamond', 'Diamond', '#93CDEB', 6]]; // unlocked by months on Gold (RARE in lib/gold.mjs)
  var rareNote = '';
  function monthsOf(n) { return n + (n === 1 ? ' month' : ' months'); }
  var trying = null; // the paid look, being tried on
  function ownGold() { return get('goldLook') === '1'; }
  function goldPrice() { var p = window.ShrewdLook && window.ShrewdLook.price; return typeof p === 'number' && p >= 1 ? '£' + p.toFixed(2) : Math.round((p || 0.79) * 100) + 'p'; }
  // The colours that go with each look, shown under it. The first is its own; the rest are in styles.css.
  var TONES = { calm: ['Slate', 'Sea', 'Dusk', 'Plum'], sage: ['Sage', 'Olive', 'Pine', 'Clay'], lavender: ['Violet', 'Plum', 'Slate', 'Rose'], blush: ['Rose', 'Coral', 'Mauve', 'Cocoa'], sand: ['Sand', 'Clay', 'Moss', 'Slate'], classic: ['Black', 'Navy', 'Forest', 'Wine'] };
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
    var acc = root.getAttribute('data-accent') || '', mode = window.ShrewdTheme && window.ShrewdTheme.chosen ? window.ShrewdTheme.chosen() || 'auto' : 'auto';
    var now = trying || (window.ShrewdTheme && window.ShrewdTheme.look ? window.ShrewdTheme.look() : 'calm'), lk = '', gd = '', tones = '', nm = '';
    LOOKS.forEach(function (l) {
      if (l[0] === now) nm = l[1];
      if (l[0] === 'gold') return; // has its own card, below
      lk += '<button type="button" class="cz-look" role="radio" data-look-pick="' + l[0] + '" aria-checked="' + (now === l[0]) + '"><span class="cz-pic" style="background:' + l[2] + '" aria-hidden="true"><i style="background:' + l[3] + ';opacity:.45"></i><i style="background:' + l[3] + '"></i><i style="background:' + l[4] + '"></i></span>' + l[1] + '</button>';
    });
    var goldOn = now === 'gold', own = ownGold(), buy = '';
    if (own || !(window.ShrewdLook && window.ShrewdLook.off)) { // hidden while payments are not connected
      gd = '<button type="button" class="cz-look cz-gold" role="radio" data-look-pick="gold" aria-checked="' + goldOn + '"><span class="cz-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="cz-gold-t"><b>Shrewd Gold</b><small>' + (own ? (window.ShrewdLook && window.ShrewdLook.member ? 'Part of your membership' : 'Yours to keep') : goldOn ? 'You are trying it now' : 'Tap to try it free') + '</small></span>' + (own ? '' : '<span class="cz-cost">' + goldPrice() + '</span>') + '</button>';
      if (goldOn) {
        var sd = window.ShrewdTheme.shade ? window.ShrewdTheme.shade() : 'midnight', sh = '';
        SHADES.forEach(function (c) { sh += '<button type="button" class="cz-sw" role="radio" data-shade-pick="' + c[0] + '" aria-checked="' + (sd === c[0]) + '"><i style="background:' + c[2] + '"></i>' + c[1] + '</button>'; });
        var rare = '', have = (window.ShrewdLook && window.ShrewdLook.rare) || [];
        RARE.forEach(function (c) { var ok = have.indexOf(c[0]) !== -1; rare += '<button type="button" class="cz-sw' + (ok ? '' : ' locked') + '" role="radio" data-shade-pick="' + c[0] + '" aria-checked="' + (sd === c[0]) + '"' + (ok ? '' : ' aria-disabled="true"') + '><i style="background:linear-gradient(150deg,#fff,' + c[2] + ' 45%)"></i>' + c[1] + (ok ? '' : '<small>' + monthsOf(c[3]) + '</small>') + '</button>'; });
        rare = '<p class="cz-rare-h">Rare colours, unlocked by staying on Gold</p><div class="cz-swatches cz-rare" role="radiogroup" aria-label="Rare colours">' + rare + '</div><p class="cz-rare-n" role="status">' + rareNote + '</p>';
        buy = '<div class="cz-buy"><div class="cz-swatches" role="radiogroup" aria-label="Colour behind the gold">' + sh + '</div>' + rare +
          (current && holOn(current) ? '' : '<div class="cz-dust"><span>Gold dust</span><button type="button" class="cz-switch" role="switch" data-dust aria-checked="' + (get('goldDust') !== 'off') + '" aria-label="Gold dust"><i></i></button></div>') +
          (own ? '' : '<p>All four colours. Pay once, keep it' + (window.ShrewdLook && window.ShrewdLook.plan ? ', or get it with a Gold membership (' + window.ShrewdLook.plan + ' a month)' : '') + '.</p><button type="button" class="btn" data-buy-look>Get Gold for ' + goldPrice() + '</button>') + '</div>';
      }
    }
    if (TONES[now]) {
      TONES[now].forEach(function (t, i) { var id = i ? now + '-' + i : ''; tones += '<button type="button" class="cz-sw" role="radio" data-acc="' + id + '" aria-checked="' + (acc === id) + '"><i' + (i ? ' data-accent="' + id + '"' : ' style="background:var(--main)"') + '></i>' + t + '</button>'; });
      tones = '<div class="cz-tones"><p>Colours for ' + nm + '</p><div class="cz-swatches" role="radiogroup" aria-label="Colours for ' + nm + '">' + tones + '</div></div>';
    }
    var seg = '';
    [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].forEach(function (m) { seg += '<button type="button" role="radio" data-mode="' + m[0] + '" aria-checked="' + (mode === m[0]) + '">' + m[1] + '</button>'; });
    var hols = current ? holRow(current, true) : '<p class="muted">No holiday theme right now.</p>';
    hols += '<h3>Coming up</h3>';
    upcoming.slice(0, 3).forEach(function (h) { hols += holRow(h, false); });
    layer.querySelector('.cz-body').innerHTML =
      '<h3>Look</h3><div class="cz-looks" role="radiogroup" aria-label="Look">' + lk + '</div>' + tones + (gd ? '<div class="cz-looks" role="radiogroup" aria-label="Paid look">' + gd + '</div>' : '') + buy +
      '<h3>Light or dark</h3><div class="cz-seg" role="radiogroup" aria-label="Light or dark">' + seg + '</div>' +
      '<h3>Holiday theme</h3>' + hols +
      (window.ShrewdFeel && window.ShrewdFeel.can() ? '<h3>Touch</h3><div class="cz-dust"><span>Small buzz when you tap</span><button type="button" class="cz-switch" role="switch" data-buzz aria-checked="' + (get('buzz') !== 'off') + '" aria-label="Small buzz when you tap"><i></i></button></div>' : '') +
      '<button type="button" class="btn btn-ghost btn-small cz-reset" data-reset>Back to the standard look</button>';
  }
  function open() {
    if (!layer) {
      layer = document.createElement('div');
      layer.innerHTML = '<div class="cz-back" data-close></div><div class="cz-panel" role="dialog" aria-modal="true" aria-labelledby="czH"><button type="button" class="cz-x" data-close aria-label="Close">×</button><h2 id="czH">Make it yours</h2><p class="muted">Saved on this device.</p><div class="cz-body"></div></div>';
      layer.hidden = true;
      document.body.appendChild(layer);
      layer.addEventListener('click', onPanelClick);
      layer.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    }
    render();
    layer.hidden = false;
    layer.getBoundingClientRect();
    root.className += ' cz-open';
    setTimeout(function () { var f = layer.querySelector('.cz-look[aria-checked="true"]') || layer.querySelector('.cz-x'); if (f) f.focus(); }, 60);
  }
  function close() {
    if (!layer || layer.hidden) return;
    if (trying) { trying = null; window.ShrewdTheme.tryLook(null); applyHoliday(true); } // not bought: back to their own look
    root.className = root.className.replace(/\s*cz-open/g, '');
    setTimeout(function () { layer.hidden = true; }, 380);
    fab.focus();
  }
  function onPanelClick(e) {
    var t = e.target.closest ? e.target.closest('button, [data-close]') : null;
    if (!t) return;
    if (t.hasAttribute('data-close')) { close(); return; }
    if (t.getAttribute('data-look-pick') && window.ShrewdTheme && window.ShrewdTheme.keepLook) {
      var pick = t.getAttribute('data-look-pick');
      if (pick === 'gold' && !ownGold()) { trying = 'gold'; window.ShrewdTheme.tryLook('gold'); click('on'); }
      else { trying = null; window.ShrewdTheme.keepLook(pick); click('tap'); }
      applyHoliday(true); render(); var lp = layer.querySelector('[data-look-pick="' + pick + '"]'); if (lp) lp.focus();
      return;
    }
    if (t.getAttribute('data-shade-pick')) {
      var sp = t.getAttribute('data-shade-pick');
      rareNote = '';
      if (t.getAttribute('aria-disabled') === 'true') {
        RARE.forEach(function (c) { if (c[0] === sp) rareNote = c[1] + ' unlocks after ' + monthsOf(c[3]) + ' of Gold membership.'; });
        layer.querySelector('.cz-rare-n').textContent = rareNote; click('tap'); return;
      }
      window.ShrewdTheme.shade(sp); click('tap'); render();
      var se = layer.querySelector('[data-shade-pick="' + sp + '"]'); if (se) se.focus();
      return;
    }
    if (t.hasAttribute('data-dust')) {
      var du = get('goldDust') === 'off';
      put('goldDust', du ? null : 'off'); t.setAttribute('aria-checked', du ? 'true' : 'false'); click(du ? 'on' : 'off'); applyHoliday(true);
      return;
    }
    if (t.hasAttribute('data-buy-look')) {
      if (window.ShrewdLook && window.ShrewdLook.buy) { close(); window.ShrewdLook.buy(); } else location.href = '/?buy=look';
      return;
    }
    if (t.hasAttribute('data-acc')) {
      var v = t.getAttribute('data-acc');
      put('accent', v || null);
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
    if (t.hasAttribute('data-buzz')) {
      var bz = get('buzz') === 'off';
      put('buzz', bz ? null : 'off'); t.setAttribute('aria-checked', bz ? 'true' : 'false'); click(bz ? 'on' : 'off');
      return;
    }
    if (t.getAttribute('data-hol')) {
      var id = t.getAttribute('data-hol'), now = !holOn(current); peek = null;
      put('holiday:' + id, now ? 'on' : 'off');
      t.setAttribute('aria-checked', now ? 'true' : 'false');
      click(now ? 'on' : 'off');
      applyHoliday(true);
      if (gold()) { render(); var hs = layer.querySelector('[data-hol]'); if (hs) hs.focus(); }
      return;
    }
    if (t.hasAttribute('data-reset')) {
      put('accent', null); trying = null;
      if (window.ShrewdTheme && window.ShrewdTheme.keepLook) window.ShrewdTheme.keepLook(null);
      if (window.ShrewdTheme && window.ShrewdTheme.set) window.ShrewdTheme.set(null);
      if (current) put('holiday:' + current.id, null);
      put('goldDust', null); click('off'); applyHoliday(true); render();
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
