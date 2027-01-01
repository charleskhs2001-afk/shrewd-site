// How many people come to the site, for the owner page. No cookie and nothing kept about
// anyone: for the day itself we hold a scrambled code per visitor (made from the connection
// and browser with a key that changes every day), so one person counts once. When the day is
// over only the totals stay.
import crypto from 'node:crypto';

const KEY = 'visits:v1', KEEP_DAYS = 400, MAX_CODES = 20000;
const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|uptime|facebookexternalhit|whatsapp|curl|wget|python|axios|node-fetch|okhttp/i;
// The UK day, so "today" means today here.
const ukDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(t));

export function createVisitLog(store, secret, { wait = 15000, now = () => Date.now() } = {}) {
  let data = null, loading = null, timer = null, codes = new Set();
  const load = () => data ? Promise.resolve() : (loading ||= (async () => {
    const d = await store.get(KEY).catch(() => null);
    data = d && d.days ? d : { since: ukDay(now()), days: {}, today: null };
    codes = new Set(data.today?.codes || []);
    roll(ukDay(now()));
  })());
  // A new day: throw the codes away and keep the totals.
  function roll(day) {
    if (data.today?.day === day) return;
    data.today = { day, codes: [] };
    codes = new Set();
    const cutoff = ukDay(now() - KEEP_DAYS * 86400000);
    for (const d of Object.keys(data.days)) if (d < cutoff) delete data.days[d];
  }
  async function save() {
    clearTimeout(timer); timer = null;
    if (!data) return;
    data.today.codes = [...codes].slice(0, MAX_CODES);
    await store.set(KEY, data);
  }
  return {
    save,
    async note({ ip, ua, owner = false }) {
      if (owner || !ip || !ua || ROBOT.test(ua)) return false;
      await load();
      const day = ukDay(now());
      roll(day);
      const t = (data.days[day] ||= { people: 0, opens: 0 });
      t.opens++;
      const code = crypto.createHmac('sha256', `${secret}:visits:${day}`).update(`${ip}|${ua}`).digest('base64url').slice(0, 12);
      const fresh = !codes.has(code);
      if (fresh && codes.size < MAX_CODES) { codes.add(code); t.people++; }
      if (!timer) { timer = setTimeout(() => save().catch(() => {}), wait); timer.unref?.(); }
      return fresh;
    },
    async summary() {
      await load();
      roll(ukDay(now()));
      const days = Object.keys(data.days).sort().reverse().map((day) => ({ day, ...data.days[day] }));
      const sum = (n) => { const from = ukDay(now() - (n - 1) * 86400000); return days.filter((d) => d.day >= from).reduce((t, d) => t + d.people, 0); };
      return { since: data.since, today: sum(1), week: sum(7), month: sum(30), all: days.reduce((t, d) => t + d.people, 0), days: days.slice(0, 30) };
    },
  };
}
