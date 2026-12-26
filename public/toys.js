/* Holiday toys on the front page. Snow settles on the search bar and builds a snowman, each
   holiday has a toy to tap on the bar, and little cartoon people pop up behind the steps to
   have something soft thrown at them. seasons.js starts and stops them with the holiday
   theme. Only for fun: hidden from screen readers. Plain older JavaScript on purpose. */
(function () {
  var form = document.querySelector('.home .search'), art = document.querySelector('.steps-art'), root = document.documentElement;
  if (!form || !art || !document.body.animate) return;
  var id = null, NS = 'http://www.w3.org/2000/svg';
  function buzz(k) { if (window.ShrewdFeel) window.ShrewdFeel.buzz(k); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function home() { return !/(^| )(searched|all-open)( |$)/.test(document.body.className); }
  function svg(box, html, cls) { var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = html; return s; }

  // ---------- small drawings ----------
  var HEART = 'M12 21C5 15 2 12 2 8a5 5 0 0110-1.6A5 5 0 0122 8c0 4-3 7-10 13z';
  var THINGS = {
    snowball: '<circle cx="12" cy="12" r="9" fill="var(--snow)" stroke="var(--snow-2)"/>',
    heart: '<path d="M1 21L23 3" stroke="#8A5A2B" stroke-width="1.6"/><path d="M23 3l-5 .6 3.6 3.6z" fill="#8A5A2B"/><path d="' + HEART + '" fill="#E0457B"/>',
    egg: '<ellipse cx="12" cy="12.5" rx="7.6" ry="10" fill="#F6C9DC"/><path d="M4.6 10.5l3 2 3-2 3 2 3-2 2.8 2M5 16l2.6-1.6 3 1.8 3-1.8 3 1.8L19 15" fill="none" stroke="#7A6BC4" stroke-width="1.6"/>',
    pumpkin: '<path d="M11 5c0-2 1-3 3-3.4" stroke="#4F7A3A" stroke-width="2" fill="none"/><ellipse cx="12" cy="13.5" rx="10" ry="8" fill="#E8791E"/><path d="M12 5.6v16M7 6.8c-2 4-2 9 0 13.6M17 6.8c2 4 2 9 0 13.6" stroke="#B9560D" stroke-width="1.2" fill="none"/>',
    sweet: '<path d="M7 12L1.5 7.5v9zM17 12l5.5-4.5v9z" fill="#7C4DB8"/><circle cx="12" cy="12" r="6.2" fill="#F0B429"/><path d="M8 8.4c3 1 5 4 5.4 9M12 6c3 1.6 5 4 5.8 7" stroke="#7C4DB8" stroke-width="1.5" fill="none"/>',
    star: '<path d="M12 2l2.8 6.4 7 .7-5.300 4.6 1.600 6.900L12 17l-6.100 3.600 1.600-6.900L2.200 9.100l7-.7z" fill="#F0B429"/>'
  };
  var FUN = { // what is thrown, and the colours it bursts into
    christmas: { things: ['snowball'], bits: ['#fff', '#DCE7F1'], after: 'snow' },
    valentines: { things: ['heart'], bits: ['#E0457B', '#F7A8C4'], after: 'love' },
    easter: { things: ['egg'], bits: ['#F9D04B', '#F6C9DC', '#fff'], after: 'yolk' },
    halloween: { things: ['pumpkin', 'sweet', 'sweet'], bits: ['#E8791E', '#F0B429', '#7C4DB8'], after: 'pumpkin' },
    bonfire: { things: ['star'], bits: ['#F0B429', '#F97316', '#fff'], after: 'love' }
  };

  function burst(x, y, colours, n, power) {
    for (var i = 0; i < n; i++) (function () {
      var d = document.createElement('span'), s = rand(4, 9), a = rand(-Math.PI, 0), v = rand(60, 190) * (power || 1), f = [], t;
      d.className = 'bit'; d.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + s + 'px;height:' + s + 'px;background:' + pick(colours);
      for (t = 0; t <= 8; t++) { var k = t / 8 * 0.7; f.push({ transform: 'translate(' + (Math.cos(a) * v * k).toFixed(1) + 'px,' + (Math.sin(a) * v * k + 380 * k * k).toFixed(1) + 'px)', opacity: t < 5 ? 1 : (8 - t) / 3 }); }
      document.body.appendChild(d);
      d.animate(f, { duration: 700, easing: 'linear', fill: 'both' }).onfinish = function () { if (d.parentNode) d.parentNode.removeChild(d); };
    })();
  }
  // Something flies in an arc from one spot to another, then `done` runs.
  function toss(kind, x0, y0, x1, y1, size, ms, done) {
    var e = document.createElement('span'), f = [], t, lift = Math.max(50, Math.abs(y1 - y0) * 0.35), spin = rand(-420, 420);
    e.className = 'tossed'; e.style.width = e.style.height = size + 'px'; e.appendChild(svg('0 0 24 24', THINGS[kind]));
    for (t = 0; t <= 12; t++) { var k = t / 12; f.push({ transform: 'translate(' + (x0 + (x1 - x0) * k - size / 2).toFixed(1) + 'px,' + (y0 + (y1 - y0) * k - lift * 4 * k * (1 - k) - size / 2).toFixed(1) + 'px) rotate(' + (spin * k).toFixed(0) + 'deg) scale(' + (1.25 - 0.35 * k).toFixed(2) + ')' }); }
    document.body.appendChild(e);
    e.animate(f, { duration: ms, easing: 'linear', fill: 'both' }).onfinish = function () { if (e.parentNode) e.parentNode.removeChild(e); done(); };
  }

  // ---------- people behind the steps ----------
  var SKIN = ['#F6D3B5', '#E8B48C', '#C98C5E', '#9A6440', '#6B4429'], HAIR = ['#2B2320', '#5B3A21', '#B5772F', '#E2B95B', '#A63D2A', '#8C8F94'], TOP = ['#3D6280', '#436E59', '#8A5061', '#625A91', '#B4702A'];
  var STYLES = [
    '<path d="M9 21C8 9 15 5 22 5s14 4 13 16c-3-5-6-7-13-7S12 16 9 21z"/>',
    '<path d="M8 32C5 14 12 4 22 4s17 10 14 28c-1-9-3-14-6-16-4 2-12 2-16 0-3 2-5 7-6 16z"/>',
    '<circle cx="12" cy="11" r="6"/><circle cx="32" cy="11" r="6"/><path d="M10 20C10 10 15 7 22 7s12 3 12 13c-4-4-7-6-12-6s-8 2-12 6z"/>',
    '<path d="M10 17l2-10 4 4 3-8 4 7 5-7 2 8 5-4 0 11c-4-4-7-5-12-5s-8 1-13 4z"/>'
  ];
  var AFTER = {
    snow: '<path d="M8 15c1-9 8-13 14-13s13 4 14 13c-3 3-5-1-7 1s-4 1-6 0-4 2-7 0-5 2-8-1z" fill="var(--snow)" stroke="var(--snow-2)" stroke-width=".8"/>',
    yolk: '<path d="M10 14c0-7 6-11 12-11s12 3 12 10c0 4-3 3-3 7s-4 4-4 0-3-3-5 0-4 8-6 4-1-5-3-5-3-2-3-5z" fill="#fff"/><circle cx="22" cy="9" r="5" fill="#F9C22E"/>',
    pumpkin: '<path d="M22 0c0-2 2-3 4-3" stroke="#4F7A3A" stroke-width="2.400" fill="none"/><path d="M6 14C6 4 13 0 22 0s16 4 16 14c-4 3-28 3-32 0z" fill="#E8791E"/><path d="M22 0v16M14 2c-3 4-3 9-2 14M30 2c3 4 3 9 2 14" stroke="#B9560D" stroke-width="1.200" fill="none"/>',
    love: ''
  };
  var stage = document.createElement('div'), folk = [], next = 0, loop = 0;
  stage.className = 'peeks'; stage.setAttribute('aria-hidden', 'true');
  art.parentNode.insertBefore(stage, art);
  function face(p, how) {
    var eyes = how === 'love' ? '<g fill="#E0457B"><path transform="translate(11.500 18) scale(.36)" d="' + HEART + '"/><path transform="translate(24 18) scale(.36)" d="' + HEART + '"/></g>'
      : how ? '<path d="M13 19l4 3-4 3M31 19l-4 3 4 3" fill="none" stroke="#1D1A18" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>'
        : '<g fill="#1D1A18"><circle cx="16" cy="22" r="1.900"/><circle cx="28" cy="22" r="1.900"/></g>';
    var mouth = how === 'love' ? '<path d="M16 28c2 5 10 5 12 0z" fill="#7A2E2E"/>' : how ? '<ellipse cx="22" cy="30" rx="3.200" ry="3.800" fill="#7A2E2E"/><path d="M20 31c1-1 3-1 4 0v3.500a2 2 0 01-4 0z" fill="#E8788A"/>' : '<path d="M17 28.500c2.500 3 7.500 3 10 0" fill="none" stroke="#1D1A18" stroke-width="1.700" stroke-linecap="round"/>';
    p.svg.innerHTML = '<path d="M4 60c0-14 8-19 18-19s18 5 18 19z" fill="' + p.top + '"/><rect x="17" y="34" width="10" height="10" rx="4" fill="' + p.skin + '"/><circle cx="22" cy="23" r="13.500" fill="' + p.skin + '"/><g fill="#E5806F" opacity=".35"><circle cx="12.500" cy="27" r="2.600"/><circle cx="31.500" cy="27" r="2.600"/></g><g fill="' + p.hair + '">' + p.style + '</g>' + eyes + mouth + (how ? AFTER[how] || '' : '');
  }
  function popUp() {
    var free = [], i;
    for (i = 0; i < art.children.length - 1; i++) { var used = false; for (var j = 0; j < folk.length; j++) if (folk[j].bar === art.children[i]) used = true; if (!used) free.push(art.children[i]); }
    var p = { bar: pick(free), skin: pick(SKIN), hair: pick(HAIR), top: pick(TOP), style: pick(STYLES), up: 0, want: 1, until: Date.now() + rand(2600, 4200), hit: false };
    p.svg = svg('0 -6 44 66', '', 'peek'); face(p); stage.appendChild(p.svg); folk.push(p); wake();
  }
  function wake() { if (!loop) loop = requestAnimationFrame(tick); }
  function tick() {
    var base = stage.getBoundingClientRect(), now = Date.now();
    for (var i = folk.length - 1; i >= 0; i--) {
      var p = folk[i], b = p.bar.getBoundingClientRect(), w = Math.min(50, b.width * 0.94);
      if (now > p.until || !id || !home()) p.want = 0;
      p.up += (p.want - p.up) * 0.16;
      p.w = w; p.x = b.left + b.width / 2; p.y = b.top - w * 0.92 * p.up; // top of the head
      p.svg.style.width = w + 'px';
      p.svg.style.transform = 'translate(' + (p.x - base.left - w / 2).toFixed(1) + 'px,' + (p.y - base.top).toFixed(1) + 'px)' + (p.hit ? ' rotate(' + (Math.sin(now / 45) * 5).toFixed(1) + 'deg)' : '');
      if (!p.want && p.up < 0.03) { stage.removeChild(p.svg); folk.splice(i, 1); }
    }
    loop = folk.length ? requestAnimationFrame(tick) : 0;
  }
  art.addEventListener('pointerdown', function (e) {
    if (!id) return;
    for (var i = 0; i < folk.length; i++) {
      var p = folk[i];
      if (p.hit || p.up < 0.4 || Math.abs(e.clientX - p.x) > p.w / 2 + 12 || e.clientY < p.y - 14 || e.clientY > p.y + p.w + 14) continue;
      e.stopPropagation(); throwAt(p); return;
    }
  }, true);
  function throwAt(p) {
    var fun = FUN[id], kind = pick(fun.things), box = art.getBoundingClientRect();
    p.until = Date.now() + 2400;
    var from = p.x < innerWidth / 2 ? innerWidth * 0.8 : innerWidth * 0.2;
    toss(kind, from, Math.min(innerHeight + 20, box.bottom + 30), p.x, p.y + p.w * 0.35, 30, 360, function () {
      if (!id) return;
      p.hit = true; p.until = Date.now() + 1300;
      face(p, kind === 'sweet' ? 'love' : fun.after);
      burst(p.x, p.y + p.w * 0.35, fun.bits, 6, 0.7); buzz('tap');
      if (window.ShrewdFeel) window.ShrewdFeel.coin(); // every hit earns a coin
    });
  }

  // ---------- snow settling on the search bar ----------
  var STEP = 4, snow = null, sc = null, high = [], wide = 0, dirty = false, drop = null, top = 0, left = 0, seen = 0;
  function layout() {
    var r = form.getBoundingClientRect(), n = Math.floor((r.width - 20) / STEP) + 1;
    left = r.left + 10; top = r.top;
    if (!snow || n === high.length) return;
    wide = r.width - 20; high = [];
    for (var i = 0; i < n; i++) high.push(1.6 + Math.sin(i * 0.5) * 0.5 + Math.sin(i * 0.17) * 0.8);
    var d = window.devicePixelRatio || 1;
    snow.width = wide * d; snow.height = 34 * d; sc.setTransform(d, 0, 0, d, 0, 0); paint();
  }
  function paint() {
    if (!sc) return;
    var css = getComputedStyle(root), n = high.length, i;
    function edge() { sc.beginPath(); for (i = 0; i < n; i++) sc.lineTo(i * STEP, 30 - high[i] * Math.min(1, Math.min(i, n - 1 - i) / 5)); }
    sc.clearRect(0, 0, wide, 34); edge(); sc.quadraticCurveTo((n - 2) * STEP, 34, (n - 7) * STEP, 34); sc.lineTo(6 * STEP, 34); sc.quadraticCurveTo(STEP, 34, 0, 30); sc.closePath();
    sc.fillStyle = css.getPropertyValue('--snow').trim() || '#fff'; sc.fill(); edge();
    sc.strokeStyle = css.getPropertyValue('--snow-2').trim() || '#C4D2DF'; sc.lineWidth = 1; sc.stroke();
  }
  function change(x, amount, reach) {
    for (var i = 0; i < high.length; i++) {
      var d = (i * STEP - x) / reach; if (d < -2 || d > 2) continue;
      high[i] = Math.max(0.6, Math.min(13, high[i] + amount * Math.exp(-d * d)));
    }
    if (!dirty) { dirty = true; requestAnimationFrame(function () { // the pile slumps a little, like real snow
      dirty = false;
      for (var i = 1; i < high.length - 1; i++) high[i] += (high[i - 1] + high[i + 1] - 2 * high[i]) * 0.14;
      paint();
    }); }
  }
  // Called for every falling flake: true if it has just landed on the search bar.
  function land(p) {
    if (!snow || !high.length) return false;
    if (++seen % 400 === 0) layout();
    var x = p.x - left; if (x < 0 || x > wide) return false;
    var y = top - high[Math.min(high.length - 1, Math.round(x / STEP))];
    if (p.y < y || p.y - p.v * 2.5 > y) return false;
    change(x, 0.9 + p.r * 0.5, 16); return true;
  }

  // ---------- the toy on the search bar: three taps to finish it ----------
  var ball = 'fill="var(--snow)" stroke="var(--snow-2)" stroke-width="1.2"';
  var TOYS = {
    christmas: ['<circle cx="32" cy="53" r="11" ' + ball + '/>',
      '<circle cx="32" cy="48" r="16" ' + ball + '/>',
      '<circle cx="32" cy="48" r="16" ' + ball + '/><circle cx="32" cy="27" r="11" ' + ball + '/>',
      '<path d="M21 28L7 19M9 24l-1-8M43 28l14-9M55 24l1-8" stroke="#7A5230" stroke-width="2" stroke-linecap="round"/><circle cx="32" cy="48" r="16" ' + ball + '/><circle cx="32" cy="27" r="11" ' + ball + '/><circle cx="32" cy="10" r="9" ' + ball + '/><g fill="#26313B"><circle cx="28.500" cy="8.500" r="1.400"/><circle cx="35" cy="8.500" r="1.400"/><circle cx="32" cy="26" r="1.500"/><circle cx="32" cy="42" r="1.500"/><circle cx="32" cy="50" r="1.500"/></g><path d="M32 11l9 1.600-9 1.600z" fill="#EB7A1E"/><path d="M23.500 17.500c5 3.400 12 3.400 17 0l.6 3.600c-6 3.300-12 3.300-18 0z" fill="#C8102E"/><path d="M38 20l5 9-4.500 1L35 21z" fill="#C8102E"/><g class="toy-hat"><path d="M22 3.500h20" stroke="#26313B" stroke-width="2.600" stroke-linecap="round"/><rect x="25.500" y="-9" width="13" height="12" rx="1.500" fill="#26313B"/><rect x="25.500" y="-1" width="13" height="2.600" fill="#C8102E"/></g>'],
    halloween: (function () {
      var p = '<path d="M32 28c0-6 3-9 8-9" stroke="#4F7A3A" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="32" cy="46" rx="24" ry="18" fill="#E8791E"/><path d="M32 28v36M20 31c-5 8-5 22 0 31M44 31c5 8 5 22 0 31" stroke="#B9560D" stroke-width="1.800" fill="none"/>';
      function f(c, all) { return '<g fill="' + c + '"><path d="M19 42l5-7 5 7zM35 42l5-7 5 7z"/>' + (all ? '<path d="M30 48l2-4 2 4zM17 50c4 9 26 9 30 0l-5 2-3-2-4 3-3-2-3 2-4-3-3 2z"/>' : '') + '</g>'; }
      return [p, p + f('#5A2706'), p + f('#5A2706', true), p + f('#FFE27A', true) + '<g class="toy-hat"><path d="M12 29c12 5 28 5 40 0" stroke="#3B1F5C" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M20 27L36-6l8 33c-8 3-16 3-24 0z" fill="#3B1F5C"/><path d="M21 24c8 3 14 3 22 0l.8 3.500c-8 3-16 3-24 0z" fill="#E8791E"/></g>'];
    })(),
    easter: (function () {
      var e = '<ellipse cx="32" cy="43" rx="16" ry="21" fill="#F6C9DC"/><path d="M17.500 36l5.500 4 5-4 5 4 5-4 5 4 4-3M17 50l6-3.500 5 4 5-4 5 4 5-4 4 3" fill="none" stroke="#7A6BC4" stroke-width="2.600"/>';
      return [e, e + '<path d="M30 22l4 7-5 4 5 5" fill="none" stroke="#6B3A4C" stroke-width="1.800"/>', e + '<path d="M16.500 38l6 5 5-6 5 7 5-7 5 6 5-5M30 22l4 7-5 4 4 4" fill="none" stroke="#6B3A4C" stroke-width="1.800"/>',
        '<ellipse cx="32" cy="34" rx="13" ry="14" fill="#F9D04B"/><g class="toy-hat"><path d="M29 21c0-4 1-6 3-8 1 3 1 5 0 8z" fill="#F0B429"/></g><g fill="#26313B"><circle cx="27.500" cy="31" r="1.800"/><circle cx="36.500" cy="31" r="1.800"/></g><path d="M29 35h6l-3 4z" fill="#EB7A1E"/><path d="M19 38c-6-1-8 3-9 7 4 0 7-1 10-3zM45 38c6-1 8 3 9 7-4 0-7-1-10-3z" fill="#F0B429"/><path d="M16 46l5.500-5 5 5 5.500-5 5.500 5 5-5 5.500 5c0 11-7 18-16 18s-16-7-16-18z" fill="#F6C9DC"/><path d="M18 54l5-3 5 4 4-4 5 4 5-4 4 3" fill="none" stroke="#7A6BC4" stroke-width="2.400"/>'];
    })(),
    valentines: (function () {
      function h(s, y) { return '<path transform="translate(' + (32 - 12 * s) + ' ' + y + ') scale(' + s + ')" d="' + HEART + '" fill="#E0457B"/>'; }
      var smile = '<g fill="#5E1230"><circle cx="26" cy="38" r="2"/><circle cx="38" cy="38" r="2"/></g><path d="M27 44c2.500 3.500 7.500 3.500 10 0" stroke="#5E1230" stroke-width="2" fill="none" stroke-linecap="round"/>';
      return [h(1.1, 40), h(1.7, 27), h(2, 21) + smile, '<g class="toy-hat" fill="#fff" stroke="#E9B7C9" stroke-width="1.200"><path d="M14 40C4 38 1 28 3 20c4 4 8 5 12 8zM50 40c10-2 13-12 11-20-4 4-8 5-12 8z"/></g>' + h(2, 21) + smile + '<ellipse cx="32" cy="16" rx="9" ry="2.600" fill="none" stroke="#F0B429" stroke-width="2"/>'];
    })(),
    bonfire: (function () {
      var r = '<path d="M32 40v24" stroke="#8A5A2B" stroke-width="2.400"/><rect x="25" y="22" width="14" height="28" rx="2" fill="#B3122E"/><path d="M25 29h14M25 36h14" stroke="#F0B429" stroke-width="3"/><path d="M23 23l9-15 9 15z" fill="#625A91"/>';
      return [r, r + '<path d="M39 50c6 2 4 8 9 9" stroke="#26313B" stroke-width="1.800" fill="none"/>', r + '<path d="M39 50c4 1 4 4 5 6" stroke="#26313B" stroke-width="1.800" fill="none"/><circle cx="45" cy="57" r="4" fill="#F0B429"/><circle cx="45" cy="57" r="2" fill="#fff"/>', r];
    })()
  };
  var toy = null, at = 0, extra = 0, timers = [];
  function drawToy(pop) {
    toy.innerHTML = ''; toy.appendChild(svg('0 -12 64 76', TOYS[id][at]));
    form.className = form.className.replace(/ ?toy-up/g, '') + (at > 0 ? ' toy-up' : '');
    if (pop) toy.firstChild.animate([{ transform: 'scale(.8,.7)' }, { transform: 'scale(1.12,1.18)', offset: 0.45 }, { transform: 'scale(.97,.95)', offset: 0.75 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }
  function spot() { var r = toy.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 }; }
  function step() {
    if (!toy || !id) return;
    var s = spot(), fun = FUN[id];
    if (at < 3) {
      at++; drawToy(true); burst(s.x, s.y, fun.bits, 4, 0.5); buzz(at === 3 ? 'on' : 'tap');
      if (at === 3) { extra = 0; burst(s.x, s.y - 14, fun.bits, 8, 0.7); if (id === 'bonfire') launch(); }
      return;
    }
    if (++extra > 5) { burst(s.x, s.y, fun.bits, 12, 0.9); buzz('on'); at = 0; drawToy(true); return; } // pops, and starts again
    buzz('tick');
    toy.firstChild.animate([{ transform: 'none' }, { transform: 'translateY(-16px) rotate(-7deg)', offset: 0.35 }, { transform: 'translateY(0) scale(1.08,.9)', offset: 0.7 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
    var h = toy.querySelector('.toy-hat'); if (h) h.animate([{ transform: 'none' }, { transform: 'translateY(-14px) rotate(14deg)', offset: 0.45 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
  }
  function launch() {
    var e = toy.firstChild, s = spot(), rise = Math.min(s.y - 60, 260);
    e.animate([{ transform: 'none' }, { transform: 'translateY(4px)', offset: 0.15 }, { transform: 'translateY(-' + rise + 'px)' }], { duration: 700, easing: 'ease-in', fill: 'forwards' }).onfinish = function () {
      if (id !== 'bonfire') return;
      burst(s.x, s.y - rise, ['#F0B429', '#F97316', '#E0457B', '#7C4DB8', '#3D9BD8'], 24, 1.2); buzz('on');
      e.style.visibility = 'hidden'; timers.push(setTimeout(function () { if (id === 'bonfire') { at = 0; drawToy(true); } }, 900));
    };
  }
  // A tap on the snow scoops up a snowball, which rolls onto the snowman. Dragging clears a path.
  function snowTap(e) {
    e.preventDefault(); layout();
    var x = e.clientX - left; drop = x; change(x, -6, 22); burst(e.clientX, top - 4, FUN.christmas.bits, 3, 0.4);
    var s = spot();
    if (at < 3) toss('snowball', e.clientX, top - 6, s.x, s.y, 24, 420, step); else buzz('tick');
  }
  function snowDrag(e) {
    if (drop === null) return;
    var x = e.clientX - left; if (Math.abs(x - drop) < 10) return;
    drop = x; change(x, -3.5, 12); burst(e.clientX, top - 4, FUN.christmas.bits, 1, 0.4); buzz('tick');
  }

  function start(which) {
    if (id === which) return;
    stop(); if (!FUN[which]) return;
    id = which; at = 0;
    toy = document.createElement('div'); toy.className = 'toy'; toy.setAttribute('aria-hidden', 'true');
    toy.addEventListener('pointerdown', function (e) { e.preventDefault(); step(); });
    if (id === 'christmas') {
      snow = document.createElement('canvas'); snow.className = 'drift'; snow.setAttribute('aria-hidden', 'true'); sc = snow.getContext('2d'); high = [];
      snow.addEventListener('pointerdown', snowTap); snow.addEventListener('pointermove', snowDrag);
      form.appendChild(snow); layout();
    }
    form.appendChild(toy); drawToy(true);
    next = setTimeout(function again() {
      if (!id) return;
      if (!document.hidden && home() && !folk.length && art.offsetHeight) popUp();
      next = setTimeout(again, rand(3000, 6500));
    }, 3000);
  }
  function stop() {
    id = null; clearTimeout(next); timers.forEach(clearTimeout); timers = [];
    if (toy && toy.parentNode) toy.parentNode.removeChild(toy);
    if (snow && snow.parentNode) snow.parentNode.removeChild(snow);
    toy = null; snow = null; sc = null; high = []; form.className = form.className.replace(/ ?toy-up/g, '');
  }
  window.addEventListener('pointerup', function () { drop = null; });
  window.addEventListener('pointercancel', function () { drop = null; });
  window.addEventListener('scroll', function () { if (snow) { var r = form.getBoundingClientRect(); top = r.top; left = r.left + 10; } }, { passive: true });
  window.addEventListener('resize', function () { if (snow) { high = []; layout(); } });
  if (window.MutationObserver) new MutationObserver(function () { if (sc) paint(); }).observe(root, { attributes: true, attributeFilter: ['data-look', 'data-theme', 'data-shade'] });
  window.ShrewdToys = { start: start, stop: stop, land: land };
})();
