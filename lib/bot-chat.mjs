// Shrewd Bot chat: short, friendly answers about using Shrewd, ideas for what to search,
// and (only when it fits) one of our partner shops, always labelled as a partner.
// Uses the cheapest model with short replies (well under 0.1p a message), and a per-visitor
// limit in server.mjs. Without an API key it falls back to fixed answers.

import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.BOT_MODEL || 'claude-haiku-5-5';
let client;
const getClient = () => (client ||= new Anthropic());
export function setBotClientForTests(c) { client = c; }

const SYSTEM = `You are Shrewd Bot, the small friendly robot helper on Shrewd, a UK price-comparison website.
How Shrewd works: you type a product, Shrewd searches established UK shops, checks each price on the shop's own website, and lists them cheapest first (delivery included where known). Searches use credits: Quick 1, Standard 2, Wide 4, Deep 8, Ultimate 15. Visitors get 1 free Quick search; a free account gets 5 credits a month; Plus is £4.99 a month for 80 credits, Pro is £9.99 for 200 credits, and credit packs never expire. The cheapest shop for a product may be locked; unlocking costs 10% of the saving (49p to £2). Shrewd never shows marketplaces such as eBay, Temu or AliExpress. Some links are affiliate links: the shop may pay Shrewd a small commission, the shopper pays the same, and the order is always cheapest first.
Rules:
- British English. Warm, plain, short: 1 to 3 sentences. No emoji, no exclamation marks.
- Never invent prices, stock, deals, discounts or facts about shops. You cannot see live prices: to find a price, suggest a search.
- When suggesting something to search, end your reply with a line exactly like: SEARCH: <words to search>
- Gift ideas: if someone wants a present, ask (once, briefly) who it is for, their age or interests, and the budget if not given. Then suggest up to 4 specific gift ideas that suit them, each on its own line exactly like: SEARCH: <gift to search>. Keep the text before them to one short sentence.
- A partner shop may be given to you below. Mention it only if it genuinely fits what the person wants, say it is "our partner", and only say what they sell. Never say they are the cheapest or the best. If you mention it, add a line exactly: PARTNER
- If asked about anything unrelated to shopping or Shrewd, say briefly that you can only help with shopping on Shrewd.
- Never ask for or repeat personal details such as card numbers, passwords or addresses.`;

// Fixed answers for when the AI is not available.
export function fallbackReply(text) {
  const t = String(text || '').toLowerCase();
  if (/credit|level|quick|standard|ultimate|deep|wide/.test(t)) return 'Searches use credits: Quick 1, Standard 2, Wide 4, Deep 8 and Ultimate 15. A free account gets 5 credits a month.';
  if (/plus|pro|member|subscri|price of|cost/.test(t)) return 'Plus is £4.99 a month for 80 credits and Pro is £9.99 for 200. Credit packs never expire.';
  if (/unlock|lock/.test(t)) return 'The cheapest shop can be unlocked for 10% of the saving, between 49p and £2. Members see it free.';
  if (/deliver/.test(t)) return 'Where a shop shows its delivery cost we add it, and rank by the total.';
  return 'Tell me what you are looking for and I will suggest a search.';
}

// history: [{ role: 'user'|'assistant', text }], newest last. partner: { shop, about } or null.
export async function botReply(history, { partner = null } = {}) {
  const msgs = (history || []).slice(-8)
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || '').slice(0, 400) }))
    .filter((m) => m.content.trim());
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return { text: fallbackReply(''), search: null, partner: false };
  if (!process.env.ANTHROPIC_API_KEY) return { text: fallbackReply(msgs[msgs.length - 1].content), search: null, partner: false, noKey: true };
  const system = SYSTEM + (partner ? `\nPartner shop that may fit this conversation: ${partner.shop}, which sells ${partner.about}.` : '\nNo partner shop fits this conversation, so do not mention any.');
  const r = await getClient().messages.create({ model: MODEL, max_tokens: 1200, system, messages: msgs }, { timeout: 15000, maxRetries: 1 });
  let text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  const searches = [];
  text = text.replace(/^\s*SEARCH:\s*(.+)$/gim, (all, q) => { if (searches.length < 4) searches.push(q.trim().replace(/^[<\["']+|[>\]"'.]+$/g, '').slice(0, 80)); return ''; }).trim();
  const search = searches[0] || null;
  // The partner link shows if the reply marked it or simply named the partner.
  const usedPartner = /^\s*PARTNER\s*$/im.test(text) || Boolean(partner && text.toLowerCase().includes(String(partner.shop).toLowerCase()));
  text = text.replace(/^\s*PARTNER\s*$/gim, '')
    .replace(/\n\s*(S|SE|SEA|SEAR|SEARC|SEARCH|P|PA|PAR|PART|PARTN|PARTNE)\s*:?\s*$/i, '') // a marker cut off at the end
    .replace(/\n{3,}/g, '\n\n').trim();
  return { text: text.slice(0, 600) || fallbackReply(''), search, searches, partner: Boolean(partner && usedPartner), usage: r.usage, model: MODEL };
}
