// Sending emails through Resend (resend.com), using plain fetch (no SDK).
//
// OFF unless RESEND_API_KEY is set. When it is off, nothing is sent: verification codes
// and price-drop emails are skipped, and every account counts as verified. In
// development (no key) the email is printed to the console instead, so the flow can be
// tried locally without sending anything.
//
// Settings: RESEND_API_KEY, and EMAIL_FROM such as "Shrewd <alerts@yourdomain.co.uk>"
// (the domain must be verified in Resend first).

const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pounds = (n) => `£${Number(n).toFixed(2)}`;

export function createMailer(env = process.env, { fetchImpl = (...a) => fetch(...a), log = console.log } = {}) {
  const key = String(env.RESEND_API_KEY || '').trim();
  const from = String(env.EMAIL_FROM || '').trim() || 'Shrewd <onboarding@resend.dev>';
  const enabled = Boolean(key);
  async function send({ to, subject, text, html }) {
    if (!enabled) {
      if (env.NODE_ENV !== 'production') log(`[email off] to ${to}: ${subject}\n${text}`);
      return { ok: false, off: true };
    }
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      throw new Error(`Resend ${r.status}: ${body.slice(0, 200)}`);
    }
    return { ok: true };
  }
  return { enabled, send };
}

// One simple branded layout: dark band with the name, white card, small print.
function layout(title, bodyHtml, footHtml = '') {
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body style="margin:0;background:#F4F4F5;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#0A0A0B">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F4F5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="background:#0A0A0B;color:#FFFFFF;padding:18px 24px;border-radius:14px 14px 0 0;font-size:22px;font-weight:600;letter-spacing:-0.5px">Shrewd</td></tr>
<tr><td style="background:#FFFFFF;padding:24px;border-radius:0 0 14px 14px;font-size:16px;line-height:1.55">${bodyHtml}</td></tr>
<tr><td style="padding:14px 8px;font-size:12px;color:#6B6B76;line-height:1.5">${footHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

export function verifyCodeEmail({ code, siteName = 'Shrewd' }) {
  const subject = `Your ${siteName} code: ${code}`;
  const text = `Your ${siteName} code is ${code}\n\nType it into ${siteName} to confirm your email address. It works for 30 minutes.\n\nIf you did not create an account, you can ignore this email.`;
  const html = layout(subject,
    `<p style="margin:0 0 12px">Type this code into ${esc(siteName)} to confirm your email address:</p>
<p style="margin:0 0 16px;font-size:32px;letter-spacing:6px;font-weight:700">${esc(code)}</p>
<p style="margin:0">It works for 30 minutes.</p>`,
    'If you did not create an account, you can ignore this email.');
  return { subject, text, html };
}

// The free month. when: 'before' (a week before the first payment) or 'started' (the day
// paying starts, with the 14 days to change their mind).
export function freeMonthEmail({ when, day, price, accountUrl, months = 1, siteName = 'Shrewd' }) {
  const before = when === 'before';
  const free = months === 3 ? 'free three months' : 'free month', ends = months === 3 ? 'end' : 'ends', have = months === 3 ? 'have' : 'has';
  const subject = before ? `Reminder: your ${free} ${ends} on ${day}` : `Your ${siteName} membership is now ${price} a month`;
  const lines = before
    ? [`Your ${free} of ${siteName} ${ends} on ${day}.`, `From that day it costs ${price} a month until you cancel.`, 'If you do not want to pay, cancel before then.']
    : [`Your ${free} ${have} ended, so your membership now costs ${price} a month until you cancel.`, 'You have 14 days from today to change your mind. Cancel and email us within that time for a refund, less a fair amount for the days you used.'];
  const text = `${lines.join('\n\n')}\n\nManage or cancel: ${accountUrl}`;
  const html = layout(subject, lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('')
    + `<p style="margin:6px 0 0"><a href="${esc(accountUrl)}" style="display:inline-block;background:#0A0A0B;color:#FFFFFF;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600">Manage or cancel</a></p>`,
    'You are getting this because you started a free membership. We have to send it, so it cannot be turned off.');
  return { subject, text, html };
}

// Never names the shop: the cheapest shop may be locked, so the email only says the
// price fell and links back to a search.
const poundsGbp = (n) => pounds(n);
export function priceDropEmail({ label, was, now, searchUrl, unsubscribeUrl, siteName = 'Shrewd', currency = 'GBP' }) {
  const fmt = currency === 'GBP' ? null : new Intl.NumberFormat('en-GB', { style: 'currency', currency });
  const pounds = (n) => (fmt ? fmt.format(n) : poundsGbp(n));
  const subject = `Price drop: ${String(label).slice(0, 60)} is now ${pounds(now)}`;
  const text = `Good news. ${label} has dropped from ${pounds(was)} to ${pounds(now)} (${pounds(was - now)} less).\n\nSee today's prices: ${searchUrl}\n\nPrices change often, so check before you buy.\n\nStop these emails: ${unsubscribeUrl}`;
  const html = layout(subject,
    `<p style="margin:0 0 12px">A price you are watching has dropped.</p>
<p style="margin:0 0 6px;font-weight:700">${esc(label)}</p>
<p style="margin:0 0 18px">Was ${pounds(was)}, now <strong>${pounds(now)}</strong> (${pounds(was - now)} less).</p>
<p style="margin:0 0 18px"><a href="${esc(searchUrl)}" style="display:inline-block;background:#0A0A0B;color:#FFFFFF;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600">See today's prices</a></p>
<p style="margin:0;font-size:14px;color:#6B6B76">Prices change often, so check before you buy.</p>`,
    `You are getting this because you watch this price on ${esc(siteName)}. <a href="${esc(unsubscribeUrl)}" style="color:#0A0A0B">Stop price emails</a>.`);
  return { subject, text, html };
}
