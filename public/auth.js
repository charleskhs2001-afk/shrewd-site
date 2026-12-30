/* Sign in and sign up, in a sheet that opens over any page, plus the account chip in the
   header. Plain older JavaScript on purpose so it runs on school Chromebooks and old phones.

   window.ShrewdAuth.open({ mode: 'login' | 'signup', reason: 'text', onDone: function (account) {} })
   window.ShrewdAuth.renderChip(config)   config is what /api/config returns
   window.ShrewdAuth.logout()
   After logging in, out or signing up, a 'shrewd:auth' event fires on document. */
(function () {
  var sheet = null, lastFocus = null, mode = 'login', busy = false, pending = null;
  // From /api/config: which sign-in buttons to show, and whether we send emails.
  var opts = { google: false, microsoft: false, email: false }, optsLoaded = false;

  function $(s, root) { return (root || document).querySelector(s); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function post(path, body, done) {
    var x = new XMLHttpRequest();
    x.open('POST', path);
    x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () {
      var d = {};
      try { d = JSON.parse(x.responseText); } catch (e) { d = {}; }
      done(x.status, d);
    };
    x.onerror = function () { done(0, {}); };
    x.send(JSON.stringify(body || {}));
  }

  function fire(account) {
    var ev;
    try { ev = new CustomEvent('shrewd:auth', { detail: { account: account } }); }
    catch (e) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('shrewd:auth', false, false, { account: account }); }
    document.dispatchEvent(ev);
  }

  // A hand-drawn gift tag with a star: the sheet's small picture.
  var ART = '<svg class="auth-art" viewBox="0 0 64 64" aria-hidden="true">' +
    '<path class="a-tag" d="M10 22l18-14h26v40H28L10 34z"/>' +
    '<circle class="a-hole" cx="21" cy="28" r="3.5"/>' +
    '<path class="a-string" d="M17.5 28C10 28 6 22 4 16"/>' +
    '<path class="a-star" d="M41 17l2.6 6.1 6.6.5-5 4.3 1.6 6.4L41 30.9l-5.8 3.4 1.6-6.4-5-4.3 6.6-.5z"/></svg>';

  var GOOGLE = '<svg class="oauth-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 01-2.2 3.3v2.8h3.6c2.1-1.9 3.3-4.8 3.3-8.1z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0012 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 010-4.2V7H2.1a11 11 0 000 10z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 002.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z"/></svg>';
  var MICROSOFT = '<svg class="oauth-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F25022" d="M2 2h9.5v9.5H2z"/><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/></svg>';

  var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

  function build() {
    sheet = document.createElement('div');
    sheet.className = 'auth-layer';
    sheet.hidden = true;
    sheet.innerHTML =
      '<div class="auth-backdrop" data-auth-close></div>' +
      '<div class="auth-sheet" role="dialog" aria-modal="true" aria-labelledby="authTitle" aria-describedby="authReason">' +
        '<button type="button" class="auth-x" data-auth-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '<div class="auth-head">' + ART + '<div><h2 id="authTitle">Welcome back</h2><p id="authReason" class="auth-reason"></p></div></div>' +
        '<div class="auth-tabs" role="tablist" aria-label="Log in or create an account">' +
          '<button type="button" role="tab" id="authTabLogin" aria-controls="authForm" data-auth-tab="login">Log in</button>' +
          '<button type="button" role="tab" id="authTabSignup" aria-controls="authForm" data-auth-tab="signup">Create account</button>' +
        '</div>' +
        '<div class="auth-oauth" id="authOAuth" hidden>' +
          '<a class="btn btn-ghost oauth-btn" id="authGoogle" href="/auth/google" hidden>' + GOOGLE + '<span>Continue with Google</span></a>' +
          '<a class="btn btn-ghost oauth-btn" id="authMicrosoft" href="/auth/microsoft" hidden>' + MICROSOFT + '<span>Continue with Microsoft</span></a>' +
          '<p class="auth-or"><span>or use your email</span></p>' +
        '</div>' +
        '<form id="authForm" class="auth-form" role="tabpanel" novalidate>' +
          '<label for="authEmail">Email</label>' +
          '<input id="authEmail" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" required>' +
          '<label for="authPw">Password</label>' +
          '<div class="pw-wrap">' +
            '<input id="authPw" name="password" type="password" autocomplete="current-password" maxlength="200" required aria-describedby="authPwHint">' +
            '<button type="button" class="pw-toggle" id="authPwToggle" aria-pressed="false" aria-label="Show password">' + EYE + '<span>Show</span></button>' +
          '</div>' +
          '<div class="pw-meter" id="authMeter" hidden><span class="pw-bar"><i></i></span><span id="authPwHint" class="pw-hint" aria-live="polite"></span></div>' +
          '<label class="auth-remember"><input type="checkbox" id="authRemember" checked> Stay logged in on this device</label>' +
          '<div class="auth-error" id="authError" role="alert" hidden></div>' +
          '<button type="submit" class="btn auth-submit" id="authSubmit">Log in</button>' +
          '<p class="auth-fine" id="authFine"></p>' +
        '</form>' +
        '<form id="authCode" class="auth-form auth-code" novalidate hidden>' +
          '<p id="authCodeText"></p>' +
          '<label for="authCodeIn">6-digit code</label>' +
          '<input id="authCodeIn" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required>' +
          '<div class="auth-error" id="authCodeError" role="alert" hidden></div>' +
          '<button type="submit" class="btn auth-submit" id="authCodeSubmit">Confirm my email</button>' +
          '<p class="auth-fine"><button type="button" class="text-link" id="authResend">Send a new code</button> \u00b7 <button type="button" class="text-link" data-auth-close>Do this later</button></p>' +
          '<p class="auth-fine">Until you confirm, your account has one Quick search a month and cannot buy credit packs.</p>' +
        '</form>' +
      '</div>';
    document.body.appendChild(sheet);

    sheet.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== sheet) {
        if (t.hasAttribute && t.hasAttribute('data-auth-close')) { close(); return; }
        if (t.getAttribute && t.getAttribute('data-auth-tab')) { setMode(t.getAttribute('data-auth-tab'), true); return; }
        if (t.getAttribute && t.getAttribute('data-auth-switch')) { setMode(t.getAttribute('data-auth-switch'), false); $('#authPw').focus(); return; }
        t = t.parentNode;
      }
    });
    sheet.addEventListener('keydown', onKey);
    $('#authPwToggle').onclick = function () {
      var pw = $('#authPw'), show = pw.type === 'password';
      pw.type = show ? 'text' : 'password';
      this.setAttribute('aria-pressed', show ? 'true' : 'false');
      this.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      $('span', this).textContent = show ? 'Hide' : 'Show';
      pw.focus();
    };
    $('#authPw').oninput = meter;
    $('#authEmail').oninput = function () { showError(''); };
    $('#authForm').onsubmit = submit;
    $('#authCode').onsubmit = submitCode;
    $('#authResend').onclick = resend;
    $('#authCodeIn').oninput = function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); codeError(''); };
    loadOpts();
  }

  function loadOpts() {
    if (optsLoaded) { showOpts(); return; }
    var x = new XMLHttpRequest();
    x.open('GET', '/api/config');
    x.onload = function () {
      var c = {};
      try { c = JSON.parse(x.responseText); } catch (e) { c = {}; }
      var s = c.signin || {};
      opts = { google: Boolean(s.google), microsoft: Boolean(s.microsoft), email: Boolean(c.email) };
      optsLoaded = true;
      showOpts();
    };
    x.send();
  }
  function showOpts() {
    if (!sheet) return;
    var back = '?return=' + encodeURIComponent(location.pathname + location.search);
    $('#authGoogle').hidden = !opts.google;
    $('#authMicrosoft').hidden = !opts.microsoft;
    $('#authGoogle').setAttribute('href', '/auth/google' + back);
    $('#authMicrosoft').setAttribute('href', '/auth/microsoft' + back);
    $('#authOAuth').hidden = !(opts.google || opts.microsoft) || !$('#authCode').hidden;
    setFine();
  }

  // ---------- the "check your email" step ----------
  var codeEmail = '';
  function codeError(html) { var el = $('#authCodeError'); el.innerHTML = html || ''; el.hidden = !html; }
  function showCode(email, text) {
    codeEmail = email;
    $('#authForm').hidden = true;
    $('#authOAuth').hidden = true;
    $('.auth-tabs', sheet).hidden = true;
    $('#authCode').hidden = false;
    $('#authTitle').textContent = 'Check your email for a 6-digit code';
    $('#authReason').textContent = '';
    $('#authCodeText').textContent = text;
    codeError('');
    $('#authCodeIn').value = '';
    setTimeout(function () { $('#authCodeIn').focus(); }, 30);
  }
  function hideCode() {
    if (!sheet) return;
    $('#authCode').hidden = true;
    $('#authForm').hidden = false;
    $('.auth-tabs', sheet).hidden = false;
  }
  function submitCode(e) {
    e.preventDefault();
    var code = $('#authCodeIn').value;
    if (!/^\d{6}$/.test(code)) { codeError('The code is 6 numbers. Please check the email from us.'); $('#authCodeIn').focus(); return; }
    var b = $('#authCodeSubmit');
    b.disabled = true;
    post('/api/account/verify', { code: code }, function (status, d) {
      b.disabled = false;
      if (status === 200) {
        var done = pending;
        pending = null;
        close(true);
        fire(d.account || { email: codeEmail });
        if (window.ShrewdToast) window.ShrewdToast('Email confirmed. Your free credits are ready.');
        if (done) done(d.account);
        return;
      }
      codeError(esc(d.error || (status === 0 ? 'We could not reach Shrewd. Please try again.' : 'That did not work. Please try again.')));
    });
  }
  function resend() {
    var b = $('#authResend');
    b.disabled = true;
    post('/api/account/verify/resend', {}, function (status, d) {
      setTimeout(function () { b.disabled = false; }, 3000);
      if (status === 200 && d.verified) { codeError(''); close(true); fire(d.account); return; }
      if (status === 200) { codeError(''); $('#authCodeText').textContent = 'We have sent a new code to ' + codeEmail + '. It works for 30 minutes. Only the newest code works.'; return; }
      codeError(esc(d.error || 'We could not send a code just now. Please try again shortly.'));
    });
  }

  // A rough guide only: length matters most, then mixing kinds of characters.
  function strength(p) {
    if (!p) return null;
    if (p.length < 8) return { n: 1, text: (8 - p.length) + ' more character' + (8 - p.length === 1 ? '' : 's') + ' needed' };
    if (/^(password|12345678|qwerty|letmein|iloveyou|shrewd)/i.test(p) || /^(.)\1+$/.test(p)) return { n: 1, text: 'Too easy to guess. Try a short phrase.' };
    var kinds = 0;
    if (/[a-z]/.test(p)) kinds++;
    if (/[A-Z]/.test(p)) kinds++;
    if (/[0-9]/.test(p)) kinds++;
    if (/[^A-Za-z0-9]/.test(p)) kinds++;
    var score = (p.length >= 12 ? 2 : 1) + (kinds >= 3 ? 1 : 0) + (p.length >= 16 ? 1 : 0);
    if (score >= 3) return { n: 3, text: 'Strong password' };
    return { n: 2, text: 'OK. Longer is stronger: try three random words.' };
  }
  function meter() {
    showError('');
    var m = $('#authMeter');
    if (mode !== 'signup') { m.hidden = true; return; }
    var s = strength($('#authPw').value);
    m.hidden = false;
    m.setAttribute('data-level', s ? String(s.n) : '0');
    $('#authPwHint').textContent = s ? s.text : 'At least 8 characters. A short phrase is easy to remember.';
  }

  function setMode(m, focusTab) {
    mode = m === 'signup' ? 'signup' : 'login';
    var login = mode === 'login';
    var tl = $('#authTabLogin'), ts = $('#authTabSignup');
    tl.setAttribute('aria-selected', login ? 'true' : 'false');
    ts.setAttribute('aria-selected', login ? 'false' : 'true');
    tl.tabIndex = login ? 0 : -1;
    ts.tabIndex = login ? -1 : 0;
    $('#authTitle').textContent = login ? 'Welcome back' : 'Create your free account';
    $('#authSubmit').textContent = login ? 'Log in' : 'Create account';
    $('#authPw').setAttribute('autocomplete', login ? 'current-password' : 'new-password');
    setFine();
    showError('');
    meter();
    if (focusTab) (login ? tl : ts).focus();
  }

  function setFine() {
    if (!sheet) return;
    var login = mode === 'login';
    $('#authFine').innerHTML = login
      ? 'Forgotten your password? We cannot reset it by email yet. You can create a new account instead.'
      : (opts.email
        ? 'We will email you a 6-digit code to confirm your address. One account per device. See our <a href="/privacy.html">privacy notice</a>.'
        : 'We do not send emails or check your address, so choose a password you will remember. One account per device. See our <a href="/privacy.html">privacy notice</a>.');
  }

  function showError(html) {
    var el = $('#authError');
    el.innerHTML = html || '';
    el.hidden = !html;
  }

  function setBusy(on) {
    busy = on;
    var b = $('#authSubmit');
    b.disabled = on;
    b.setAttribute('aria-busy', on ? 'true' : 'false');
    b.innerHTML = on ? '<span class="spin" aria-hidden="true"></span>' + (mode === 'login' ? 'Logging in…' : 'Creating account…') : (mode === 'login' ? 'Log in' : 'Create account');
  }

  function submit(e) {
    e.preventDefault();
    if (busy) return;
    var email = $('#authEmail').value.replace(/^\s+|\s+$/g, '');
    var pw = $('#authPw').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showError('Please check your email address. It should look like name@example.com.'); $('#authEmail').focus(); return; }
    if (!pw) { showError('Please type your password.'); $('#authPw').focus(); return; }
    if (mode === 'signup' && pw.length < 8) { showError('Please choose a password of at least 8 characters.'); $('#authPw').focus(); return; }
    var ref = null;
    try { ref = localStorage.getItem('shrewdRef'); } catch (err) { ref = null; }
    setBusy(true);
    var sentMode = mode;
    post('/api/account/' + sentMode, { email: email, password: pw, remember: $('#authRemember').checked, ref: sentMode === 'signup' ? ref : null }, function (status, d) {
      setBusy(false);
      if (status === 200) {
        if (sentMode === 'signup') { try { localStorage.removeItem('shrewdRef'); } catch (err) { /* ignore */ } }
        $('#authPw').value = '';
        if (d.verify) {
          // Logged in already, but the email address still needs its code.
          fire(d.account || { email: email });
          showCode(email, sentMode === 'signup'
            ? (d.emailSent ? 'We have sent a code to ' + email + '. Type it here to confirm your address and get your free credits. It works for 30 minutes.' : 'Your account is ready, but we could not send the email just now. Tap \u201cSend a new code\u201d in a minute.')
            : 'Your email address is not confirmed yet. Type the code from our email, or send a new one.');
          return;
        }
        var done = pending;
        pending = null;
        close(true);
        fire(d.account || { email: email });
        if (window.ShrewdToast) window.ShrewdToast(sentMode === 'signup'
          ? 'Account created. You are logged in.' + (d.invite && d.invite.ok ? ' You have ' + d.invite.bonus + ' bonus searches from your friend.' : '')
          : 'Logged in. Welcome back.');
        if (done) done(d.account);
        return;
      }
      if (status === 0) { showError('We could not reach Shrewd. Please check your internet and try again.'); return; }
      if (d.device) { showError(esc(d.error) + (sentMode === 'signup' ? ' <button type="button" class="text-link" data-auth-switch="login">Log in instead</button>' : '')); return; }
      if (status === 409 || d.exists) {
        showError('There is already an account for this email. <button type="button" class="text-link" data-auth-switch="login">Log in instead</button>');
        return;
      }
      if (status === 401 && d.oauth) { showError(esc(d.error)); return; }
      if (status === 401) {
        showError('That email and password do not match. Check for typos (and Caps Lock). New here? <button type="button" class="text-link" data-auth-switch="signup">Create an account</button>');
        $('#authPw').select();
        return;
      }
      if (status === 429) { showError(esc(d.error || 'Too many tries. Please wait 15 minutes and try again.')); return; }
      showError(esc(d.error || 'That did not work. Please try again.'));
    });
  }

  function focusables() {
    var all = $('.auth-sheet', sheet).querySelectorAll('button, input, a[href], [tabindex]');
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.disabled || el.tabIndex < 0 || !(el.offsetWidth || el.offsetHeight)) continue;
      out.push(el);
    }
    return out;
  }

  function onKey(e) {
    if (e.key === 'Escape' || e.keyCode === 27) { e.preventDefault(); close(); return; }
    var tab = e.target && e.target.getAttribute && e.target.getAttribute('data-auth-tab');
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); setMode(tab === 'login' ? 'signup' : 'login', true); return; }
    if (e.key !== 'Tab' && e.keyCode !== 9) return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function open(o) {
    o = o || {};
    if (!sheet) build();
    lastFocus = document.activeElement;
    pending = typeof o.onDone === 'function' ? o.onDone : null;
    hideCode();
    setMode(o.mode || 'login', false);
    showOpts();
    var r = $('#authReason');
    r.textContent = o.reason || 'Your searches, watched prices and membership, on any device.';
    sheet.hidden = false;
    document.documentElement.className += ' auth-open';
    setTimeout(function () {
      sheet.className = 'auth-layer is-open';
      if (o.mode === 'verify' && o.email) { showCode(o.email, o.text || 'Type the 6-digit code from our email, or send a new one.'); return; }
      var em = $('#authEmail');
      (em.value ? $('#authPw') : em).focus();
    }, 10);
  }

  function close(ok) {
    if (!sheet || sheet.hidden) return;
    if (!ok) pending = null;
    sheet.className = 'auth-layer';
    sheet.hidden = true;
    document.documentElement.className = document.documentElement.className.replace(/\s*auth-open/g, '');
    if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) lastFocus.focus();
  }

  function logout(done) {
    post('/api/account/logout', {}, function () {
      fire(null);
      if (window.ShrewdToast) window.ShrewdToast('Logged out.');
      if (done) done();
    });
  }

  // ---------- the header chip ----------
  function leftText(c) {
    if (c.owner) return 'No credit limit';
    var a = c.allowance;
    if (!a) return '';
    if (a.unlimited) return 'Pro \u00b7 unlimited searches';
    if (a.openLevels) return (a.plan === 'gold' ? 'Gold' : 'Lite') + ' \u00b7 unlimited searches';
    var n = typeof a.left === 'number' ? a.left : a.leftThisMonth;
    var label = a.plan === 'pro' ? 'Pro' : a.plan === 'gold' ? 'Gold' : a.plan === 'lite' ? 'Lite' : a.plan === 'plus' || a.member ? 'Plus' : '';
    return (label ? label + ' \u00b7 ' : '') + n + ' credit' + (n === 1 ? '' : 's') + ' left';
  }

  function renderChip(c) {
    var slot = document.getElementById('accountSlot');
    if (!slot || !c) return;
    if (!c.account && c.owner) {
      slot.innerHTML = '<a class="btn btn-ghost-light auth-btn" href="/owner.html"><span>Owner</span></a>';
      return;
    }
    if (c.account) { try { localStorage.setItem('shrewdMember', '1'); } catch (err) { /* private mode */ } }
    if (!c.account) {
      // Someone who has never logged in here needs the new-account form; others the log-in one.
      var before = false;
      try { before = localStorage.getItem('shrewdMember') === '1'; } catch (err) { /* private mode */ }
      slot.innerHTML = '<a id="accountLink" class="btn btn-ghost-light auth-btn" href="/account.html" data-auth="' + (before ? 'login' : 'signup') + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.3-3.8 4.2-5.6 7.5-5.6s6.2 1.8 7.5 5.6"/></svg><span>Log in for free</span></a>';
      return;
    }
    var initial = esc((c.account.email || '?').charAt(0).toUpperCase());
    var left = leftText(c);
    slot.innerHTML =
      '<div class="acct-chip-wrap">' +
        '<button type="button" class="acct-chip" id="acctChip" aria-haspopup="true" aria-expanded="false" aria-controls="acctMenu" aria-label="Your account: ' + esc(c.account.email) + (left ? ', ' + esc(left) : '') + '">' +
          '<span class="acct-avatar" aria-hidden="true">' + initial + '</span>' +
          (left ? '<span class="acct-left">' + esc(left) + '</span>' : '') +
          '<svg class="acct-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>' +
        '</button>' +
        '<div class="acct-menu" id="acctMenu" role="menu" hidden>' +
          '<p class="acct-email">' + esc(c.account.email) + '</p>' +
          '<a role="menuitem" href="/account.html">My account</a>' +
          '<a role="menuitem" href="/account.html#watch">Watched prices</a>' +
          '<a role="menuitem" href="/account.html#invite">Invite friends</a>' +
          '<a role="menuitem" href="/account.html#membership">Membership</a>' +
          '<button type="button" role="menuitem" data-auth-logout>Log out</button>' +
        '</div>' +
      '</div>';
  }

  function menuOpen(on) {
    var chip = document.getElementById('acctChip'), menu = document.getElementById('acctMenu');
    if (!chip || !menu) return;
    menu.hidden = !on;
    chip.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) { var first = menu.querySelector('[role="menuitem"]'); if (first) first.focus(); }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    var inMenu = false;
    while (t && t !== document) {
      if (t.id === 'acctChip') { menuOpen(document.getElementById('acctMenu').hidden); return; }
      if (t.hasAttribute && t.hasAttribute('data-auth-logout')) { e.preventDefault(); menuOpen(false); logout(); return; }
      if (t.getAttribute && t.getAttribute('data-auth') && !t.hasAttribute('data-auth-handled')) {
        e.preventDefault();
        open({ mode: t.getAttribute('data-auth') });
        return;
      }
      if (t.id === 'acctMenu') inMenu = true;
      t = t.parentNode;
    }
    if (!inMenu) menuOpen(false);
  });

  document.addEventListener('keydown', function (e) {
    var menu = document.getElementById('acctMenu');
    if (!menu || menu.hidden) return;
    var items = menu.querySelectorAll('[role="menuitem"]');
    var i = Array.prototype.indexOf.call(items, document.activeElement);
    if (e.key === 'Escape') { menuOpen(false); document.getElementById('acctChip').focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Tab') menuOpen(false);
  });

  window.ShrewdAuth = { open: open, close: close, logout: logout, renderChip: renderChip, strength: strength };
})();
