// First prices, shown while a search is still running. The pages the web search returns are
// opened early anyway, so their prices can be read before Claude has finished: no extra
// lookups and no extra cost.
//
// Rules: only shops on the hand-checked list, only prices read on the shop's own page, only
// one product, and at least two shops. The cheapest shop is what people pay to see, so its
// name is never sent, nor the name of any shop close enough to turn out the cheapest.
import { retailerForUrl, isBlocked, isTradeSite } from './retailers.mjs';
import { readShopPrice, readPageName, chooseLivePrice } from './verify.mjs';
import { rightThing, sameName } from './ai-search.mjs';
import { withoutSize } from './wear.mjs';
import { vagueCheck } from './vague.mjs';

const MAX_PAGES = 14; // reading a page takes a little of a small server's time
const round2 = (n) => Math.round(n * 100) / 100;

// A search for a kind of thing ("air fryer") or a size has no single price to show early.
export function earlyWorks(query) {
  return withoutSize(query) === query && !vagueCheck(query).vague;
}

export function createEarly(query) {
  const seen = []; // { shop, title, price }
  let read = 0;
  return {
    page(url, html) {
      if (read >= MAX_PAGES || !html || isBlocked(url) || isTradeSite(url)) return false;
      const shop = retailerForUrl(url);
      if (!shop || seen.some((s) => s.shop === shop.name)) return false;
      read++;
      const title = readPageName(html);
      if (!title || !rightThing(query, title, title, url)) return false;
      const live = chooseLivePrice(readShopPrice(html, url), null, url);
      if (!live || !(live.price > 0) || live.inStock === false) return false;
      const post = typeof live.deliveryCost === 'number' ? live.deliveryCost : 0;
      seen.push({ shop: shop.name, url, title, price: live.price, total: round2(live.price + post) });
      return true;
    },
    // Every page whose price has been read so far.
    pages: () => seen.map((s) => ({ url: s.url, title: s.title, price: s.price })),
    // null until two shops agree on the product.
    now() {
      let best = [];
      for (const s of seen) { const same = seen.filter((x) => sameName(s.title, x.title)); if (same.length > best.length) best = same; }
      if (best.length < 2) return null;
      const list = [...best].sort((a, b) => a.price - b.price), mid = list[Math.floor(list.length / 2)].price;
      const sane = list.filter((s) => s.price >= mid * 0.5 && s.price <= mid * 1.8);
      if (sane.length < 2) return null;
      const low = sane[0].price, floor = Math.min(...sane.map((s) => s.total));
      // Named only when delivery could not make it the cheapest after all.
      const safe = (s) => s.price >= Math.max(low, floor) + Math.max(5, low * 0.05);
      const named = sane.slice(1).filter(safe).slice(0, 3).map((s) => ({ price: s.price, shop: s.shop }));
      return { low, shops: sane.length, others: named.length ? named : [{ price: sane[1].price, shop: null }] };
    },
  };
}
