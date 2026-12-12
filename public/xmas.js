/* Christmas mode: gentle snow and a Santa hat on the logo, with a switch in the header.
   On by default from 1 December to 6 January; the choice is remembered on this device.
   Plain older JavaScript on purpose so it runs on old phones and Chromebooks. */
(function () {
  var btn = document.getElementById('xmasBtn');
  if (!btn) return;
  var d = new Date(), m = d.getMonth(), day = d.getDate();
  var season = m === 11 || (m === 0 && day <= 6);
  if (!season) return;
  btn.hidden = false;
  var KEY = 'xmasMode', still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { saved = null; }
  var on = saved !== 'off';
  var canvas = null, ctx = null, flakes = [], raf = 0, hat = null, audio = null;

  // ---- sound: a crisp switch click, plus a little sleigh-bell chime when turning on ----
  function ac() {
    if (audio) return audio;
    var A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    try { audio = new A(); } catch (e) { audio = null; }
    return audio;
  }
  function click(turningOn) {
    var a = ac();
    if (!a) return;
    if (a.state === 'suspended' && a.resume) a.resume();
    var t = a.currentTime;
    // the click: a very short filtered noise burst
    var len = Math.floor(a.sampleRate * 0.03), buf = a.createBuffer(1, len, a.sampleRate), ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    var src = a.createBufferSource(); src.buffer = buf;
    var bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = turningOn ? 3200 : 2200; bp.Q.value = 1.2;
    var g = a.createGain(); g.gain.value = 0.55;
    src.connect(bp); bp.connect(g); g.connect(a.destination); src.start(t);
    // the body of the click: a quick falling tone, like a good switch
    var o = a.createOscillator(), og = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(turningOn ? 520 : 420, t); o.frequency.exponentialRampToValueAtTime(turningOn ? 260 : 120, t + 0.07);
    og.gain.setValueAtTime(0.32, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + 0.1);
    if (turningOn) {
      [1568, 2093, 2637].forEach(function (f, k) {
        var b = a.createOscillator(), bg = a.createGain(), s = t + 0.06 + k * 0.07;
        b.type = 'triangle'; b.frequency.value = f;
        bg.gain.setValueAtTime(0.0001, s); bg.gain.exponentialRampToValueAtTime(0.09, s + 0.01); bg.gain.exponentialRampToValueAtTime(0.0001, s + 0.5);
        b.connect(bg); bg.connect(a.destination); b.start(s); b.stop(s + 0.55);
      });
    }
    if (navigator.vibrate) { try { navigator.vibrate(turningOn ? [8, 40, 8] : 12); } catch (e) { /* ignore */ } }
  }

  // ---- snow ----
  function size() { if (!canvas) return; var r = window.devicePixelRatio || 1; canvas.width = innerWidth * r; canvas.height = innerHeight * r; ctx.setTransform(r, 0, 0, r, 0, 0); }
  function makeFlake(top) { return { x: Math.random() * innerWidth, y: top ? -10 : Math.random() * innerHeight, r: 1 + Math.random() * 2.4, v: 0.35 + Math.random() * 0.8, w: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5 }; }
  var sweep = 0;
  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    var dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.w += 0.012; f.y += f.v * (1 + sweep * 9); f.x += Math.sin(f.w) * 0.35;
      if (f.y > innerHeight + 10) { if (sweep) continue; flakes[i] = makeFlake(true); }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283);
      ctx.fillStyle = dark ? 'rgba(255,255,255,' + f.a + ')' : 'rgba(120,150,190,' + f.a * 0.75 + ')';
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  function startSnow() {
    if (still) return;
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'snow'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas); ctx = canvas.getContext('2d');
      window.addEventListener('resize', size);
    }
    size(); sweep = 0; canvas.className = 'snow';
    var n = Math.min(70, Math.round(innerWidth / 18));
    flakes = []; for (var i = 0; i < n; i++) flakes.push(makeFlake(false));
    cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  }
  function stopSnow() {
    if (!canvas) return;
    sweep = 1; canvas.className = 'snow gone'; // the snow drops away and fades
    setTimeout(function () { if (!on) { cancelAnimationFrame(raf); ctx.clearRect(0, 0, innerWidth, innerHeight); } }, 750);
  }

  // ---- Santa hat on the logo ----
  function showHat(v) {
    var brand = document.querySelector('header .brand');
    if (!brand) return;
    if (!hat) {
      hat = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      hat.setAttribute('viewBox', '0 0 22 18'); hat.setAttribute('class', 'xmas-hat off'); hat.setAttribute('aria-hidden', 'true');
      hat.innerHTML = '<path d="M3 14C5 6 10 2 15 3c3 .6 4 3 4.5 6" fill="#C8102E"/><circle cx="19.5" cy="10" r="2.2" fill="#fff" stroke="#ddd" stroke-width=".5"/><rect x="1" y="13" width="15" height="4" rx="2" fill="#fff" stroke="#ddd" stroke-width=".5"/>';
      brand.appendChild(hat);
      hat.getBoundingClientRect();
    }
    hat.setAttribute('class', 'xmas-hat' + (v ? '' : ' off'));
  }

  function apply(animate) {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? 'Turn off Christmas mode' : 'Turn on Christmas mode';
    document.documentElement.className = document.documentElement.className.replace(/\s*xmas-on/g, '') + (on ? ' xmas-on' : '');
    showHat(on);
    if (on) startSnow(); else if (animate) stopSnow();
  }

  btn.addEventListener('click', function () {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* private mode */ }
    click(on);
    btn.className = btn.className.replace(/\s*pop/g, '');
    btn.getBoundingClientRect();
    btn.className += ' pop';
    apply(true);
    if (window.ShrewdToast) window.ShrewdToast(on ? 'Merry Christmas. Snow is on.' : 'Christmas mode off.');
  });

  apply(false);
})();
