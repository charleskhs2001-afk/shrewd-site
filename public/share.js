/* "Share my saving" picture and invite links. Plain ES5 for older school Chromebooks.
   The picture is drawn in the browser (no server, no cost) from the product name and
   prices on the button. It never names a shop, so the locked cheapest shop stays hidden. */
(function () {
  // Invite links (/?ref=CODE): remember the code so the sign-up form can send it.
  try {
    var m = /[?&]ref=([A-Za-z0-9]{7})(?:&|$)/.exec(location.search);
    if (m) localStorage.setItem('shrewdRef', m[1]);
  } catch (e) { /* ignore */ }

  function money(n) { return '£' + Number(n).toFixed(2); }

  function wrap(ctx, text, maxWidth, maxLines) {
    var words = String(text).split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; } else { line = test; }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
    return lines;
  }

  function draw(name, saving, low) {
    var c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var F = 'Geist, Arial, sans-serif';
    x.fillStyle = '#0A0A0B'; x.fillRect(0, 0, 1080, 1350);
    x.textBaseline = 'top';
    // The Shrewd mark: three falling bars, the lowest in green.
    x.fillStyle = '#FFFFFF';
    x.fillRect(80, 96, 18, 60); x.fillRect(104, 117, 18, 39);
    x.fillStyle = '#3DDC97'; x.fillRect(128, 135, 18, 21);
    x.fillStyle = '#FFFFFF';
    x.font = '600 56px ' + F;
    x.fillText('Shrewd', 166, 98);
    x.fillStyle = '#26262B'; x.fillRect(80, 220, 920, 2);
    x.fillStyle = '#FFFFFF';
    x.font = '600 64px ' + F;
    var lines = wrap(x, name, 920, 4), y = 300;
    for (var i = 0; i < lines.length; i++) { x.fillText(lines[i], 80, y); y += 80; }
    y += 60;
    x.fillStyle = '#3DDC97';
    x.font = '600 120px ' + F;
    x.fillText(saving > 0 ? 'Save up to ' + money(saving) : 'From ' + money(low), 80, y, 920);
    y += 170;
    x.fillStyle = '#FFFFFF';
    x.font = '48px ' + F;
    if (saving > 0) x.fillText('Lowest price ' + money(low), 80, y, 920);
    x.font = '600 56px ' + F;
    x.fillText('Found on Shrewd', 80, 1090);
    x.fillStyle = '#A1A1AB';
    x.font = '44px ' + F;
    x.fillText(location.host, 80, 1170, 920);
    return c;
  }

  function download(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 1000);
  }

  function share(btn) {
    var name = btn.getAttribute('data-name') || '';
    var saving = Number(btn.getAttribute('data-saving')) || 0;
    var low = Number(btn.getAttribute('data-low')) || 0;
    var q = btn.getAttribute('data-q') || '';
    var c = draw(name, saving, low);
    var url = location.protocol + '//' + location.host + '/?q=' + encodeURIComponent(q);
    var text = saving > 0 ? 'I found ' + name + ' for up to ' + money(saving) + ' less on Shrewd.' : name + ' from ' + money(low) + ' on Shrewd.';
    if (!c.toBlob) { window.open(c.toDataURL('image/png')); return; }
    c.toBlob(function (blob) {
      if (!blob) return;
      var filename = 'shrewd-saving.png';
      var file = null;
      try { file = new File([blob], filename, { type: 'image/png' }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Shrewd', text: text + ' ' + url }).catch(function () { /* cancelled */ });
      } else {
        download(blob, filename);
      }
    }, 'image/png');
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document && !(t.getAttribute && t.getAttribute('data-share-saving') !== null)) t = t.parentNode;
    if (t && t !== document) { e.preventDefault(); share(t); }
  });

  window.shrewdShareCard = draw; // for testing
})();
