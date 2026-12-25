# Shrewd: handover notes for Claude

Shrewd is a UK price-comparison website, live at https://shrewdprice.com. This file is public, like the rest of the repository: never put keys, passwords or personal details in it. Keep it up to date when something important changes.

## Working with the owner
- Not technical and often on a phone. Use short, plain answers with simple numbered steps, and do as much as possible for them.
- For jobs on other websites (Render, AdSense, Awin, Cloudflare, IONOS), write a prompt they can paste into Claude in their browser. It must stop at logins, payments and secret keys. "You know the drill" means this.
- British English, no exclamation marks, no emoji. Never invent figures or claims, and never say something is done unless it is.
- Never ask for secret keys in chat. They live only in Render's environment settings.

## Fixed rules
- Results are always strictly cheapest first. Commission never changes the order.
- Adverts keep their "Ad" label, and the short commission notice stays on results.
- Never add AliExpress, Temu, SHEIN, Joom, PatPat, Gadcet, FansJerseyHub or grey-market game key sellers.
- Keep pages simple and focused on the search bar, with few words, especially on phones.
- Live searches cost money. Test with mocked answers. Keep extra cost per search under 2p.
- No ad cookies or personalised ads unless the visitor presses Accept.

## How it works
- Node 20, no framework. `server.mjs` has the routes, `lib/` the logic, `public/` the site.
- `public/app.js` is the main browser code (ES module, avoids `?.`, `??`, `||=`, `??=`). `nav.js`, `extras.js`, `auth.js`, `theme.js`, `seasons.js`, `gifts.js` and `share.js` are ES5 for old Chromebooks.
- Search is `lib/ai-search.mjs` (Claude web search), then `verify.mjs`, then `paywall.mjs`. Levels and credits are in `levels.mjs` and `credits.mjs`.
- Photo search: `lib/photo.mjs`, `POST /api/photo`. Photos are never saved.
- Shrewd Bot: `lib/bot-chat.mjs`. It answers support questions first, then offers the `CONTACT_EMAIL` address.
- Partner shops: `lib/affiliate.mjs`, `awin.mjs`, `partner-tips.mjs`. Payments: Stripe, `payments.mjs`.
- Homepage extras are folded (`.ph-fold`) and opened by the menu, footer links or "View more".

## Testing and publishing
- More than one Claude account works on this. Get the latest `main` and read its recent changes before starting.
- `node test/search-offline.mjs` must pass (63 tests when this was written).
- To look at it: `PORT=4123 node server.mjs`, then check iPhone, flip phone (260px), iPad and computer sizes for sideways overflow.
- Render service "shrewd-uk" publishes whatever is on `main`, usually within a few minutes. It is on the free plan, so it can sleep and be slow to wake.
- The old address, shrewd.sparkwash.co.uk, forwards here. Its domain must stay paid for.

## Still to do
1. **AdSense review.** The owner reports that AdSense shows shrewdprice.com as verified, a review was requested on 18 December 2026, and Auto ads is switched on. Waiting for Google's decision: ask the owner what it says.
   - Done: ads.txt is right and the `google-adsense-account` meta tag is on every page (`withAdsenseMeta` in `server.mjs`; use it for any new page).
   - The ad script loads only after Accept, only on the home page. **Do not change how the ad script or the cookie banner works without asking the owner first.**
   - Ideas not agreed: the ad script in the head of home, deals, terms and privacy with `pauseAdRequests = 1`, unpaused only on Accept, published only if a real test shows no ad cookies before Accept, with the privacy page updated to match; and a Google-certified banner, which Google requires for personalised ads in the UK.
2. **Address change.** The owner reports it is finished in Google sign-in, AdSense, Search Console, Awin, Stripe and Cloudflare. Only the TikTok bio link has not been checked.
3. **Awin:** ask whether `AWIN_API_TOKEN` (new partners added daily) and `AWIN_FEED_KEY` (product feeds) are set in Render. A real affiliate link has not been tested.
4. **Photo search** has only been tested with mocked answers. Ask how it did with a real product.
