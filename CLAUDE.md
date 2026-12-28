# Shrewd: handover notes for Claude

Shrewd is a UK price-comparison website, live at https://shrewdprice.com. This file is public, like the rest of the repository: never put keys, passwords or personal details in it. Keep it up to date when something important changes.

## Working with the owner
- Not technical and often on a phone. Use short, plain answers with simple numbered steps, and do as much as possible for them.
- For jobs on other websites (Render, AdSense, Awin, Cloudflare, IONOS), write a prompt they can paste into Claude in their browser. It must stop at logins, payments and secret keys. "You know the drill" means this.
- British English, no exclamation marks, no emoji. Never invent figures or claims, and never say something is done unless it is.
- They want questions kept very short, and buttons to tap rather than boxes to type in, both on the site and from Claude.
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
- `public/app.js` is the main browser code (ES module, avoids `?.`, `??`, `||=`, `??=`). `nav.js`, `extras.js`, `auth.js`, `theme.js`, `seasons.js`, `gifts.js`, `share.js`, `feel.js` and `toys.js` are ES5 for old Chromebooks.
- Search is `lib/ai-search.mjs` (Claude web search), then `verify.mjs`, then `paywall.mjs`. Levels and credits are in `levels.mjs` and `credits.mjs`. Plans: Lite £2.99 (unlimited Quick and Standard searches, `openLevels` in `credits.mjs`, plus 30 credits a month for Wide, Deep and Ultimate; the owner asked for unlimited on 26 December 2026, and the dear levels stay on credits so a few searches cannot cost more than the fee; the owner page's "Unlimited searches" switch goes back to credits only for new members), Plus £4.99 (120 credits, 60 Standard searches) and Pro. The site shows plans in searches, not credits. Pro (£9.99) has unlimited searches at every level, the owner's choice on 26 December 2026 after being told a heavy user could cost more than they pay; `PRO_UNLIMITED=0` in Render goes back to 200 credits. Standard is labelled "Recommended" and Ultimate "Best search".
- On sale (26 December 2026, the owner's choice): only Lite. Plus and Pro are switched off, not removed; members keep them. The owner page has switches for each plan, for unlimited searches on Lite, and for "First month free" or "First three months free", one at a time (`sale` in `server.mjs`, `cleanSale` in `credits.mjs`). The owner asked for these on 28 December 2026. Members who joined with unlimited searches keep them when it is switched off (`capped` marks those who joined without).
- Free first month: on since 26 December 2026 (the owner asked for it to be obvious; `FREE_MONTH=0` or the owner page turns it off). Logged-out visitors see "Log in for free" in the header, never a payment button. A card is taken, £2.99 a month starts after a month, one for each person. The price after the free month must stay visible next to the button, never behind a link: UK subscription rules from 1 January 2027 require it, with a reminder before the first payment and a 14-day notice after it (`sendFreeEmails`).
- Speed: the planner looks a product up on the web only when it is unsure or the search is vague (`PLAN_RESEARCH=auto`), Quick and Standard run all their lookups together, and the bargain hunt runs while prices are checked. Shops' pages start loading as soon as each shop is found (`warm` in `aiSearch`). Keep new steps side by side, not one after another.
- Vague searches ("iphone"): `GET /api/options` returns choices and the page shows them all on one screen (which one, storage, colour) before any credit is used. The search then reuses the same plan. See `startSearch` and `pickLists` in `app.js` and `planSearch` in `ai-search.mjs`.
- Shoes and clothes: `lib/wear.mjs`. The size typed is taken off the product's name, then looked for on each shop's own page (`result.size`, `checkSize` in `verify.mjs`). Shops sold out of it are left out and counted; shops that do not say are marked "Check UK 9 at shop", never as in stock. Who for, size and colour are offered as buttons. Shoe sizes come as UK, EU or US and are never converted, only shown as "about UK 9", because brands differ. A broad search ("any shoes") shows several different ones: never pick one for the shopper.
- Looks: `data-look` on `<html>` (set by `theme.js`), rules at the end of `styles.css`. "calm" (slate blue, sage, white) is the standard one: the owner wants calm colours that go together, and found black and white too plain. Shoppers pick another under Customise (`seasons.js`), which the owner says must always stay, on phones too. "gold" is a one-off 99p payment (kind `look`, `LOOK_PENCE`), kept in the signed cookie and on the account. It comes in four shades (`data-shade`: midnight, emerald, burgundy, onyx) with shining bars, a gold logo and gold dust. No made-up "was" price on it. It has only been bought in test mode.
- Each look has four colours that go with it, shown under the looks (`TONES` in `seasons.js`, saved as `accent` such as `sage-2`). The owner did not like the old separate list of bright button colours.
- The front page's feature is the row of steps under the search (`.steps-art`), Shrewd's logo drawn large. Search depth is folded into one small button (`#levelBtn`).
- Touch: `feel.js` has the small buzzes (`ShrewdFeel.buzz`, switch under Customise) and springy buttons. **The bars under the search stay still** and light up softly when touched. The green £ bar drops a plain gold coin on a stack, which floats away when full: the owner asked for that back. He found bouncing, little pictures and cartoon people there childish, so do not bring those back.
- Holiday toys: `toys.js`, on the search bar only. Snow settles there and builds a snowman; each holiday has a three-tap toy. See any of them early with `/?holiday=easter` (or valentines, halloween, bonfire, christmas).
- If no shop shows a price, one more look is made (`RESCUE_SEARCHES`), and if there is still none the credits go back (3 a day each).
- Photo search: `lib/photo.mjs`, `POST /api/photo` (one picture, or two of the same thing). Never show a list to choose from: if the photo is clear it goes straight to prices, otherwise it asks for one close-up of the label, then searches its best guess. Photos are never saved.
- Shrewd Bot: `lib/bot-chat.mjs`. It gives a straight answer first (which is better, what to buy), and is told what is on the screen (`botPage` in `app.js`). Keep its support facts right when plans or features change. Its 3D face is `botFace` in `app.js`; the owner likes its shape and wants it cute. It answers support questions first, then offers the `CONTACT_EMAIL` address.
- Partner shops: `lib/affiliate.mjs`, `awin.mjs`, `partner-tips.mjs`. Payments: Stripe, `payments.mjs`.
- Homepage extras are folded (`.ph-fold`) and opened by the menu, footer links or "View more".

## Testing and publishing
- More than one Claude account works on this. Get the latest `main` and read its recent changes before starting.
- `node test/search-offline.mjs` must pass (71 tests when this was written).
- To look at it: `PORT=4123 node server.mjs`, then check iPhone, flip phone (260px), iPad and computer sizes for sideways overflow.
- Render service "shrewd-uk" publishes whatever is on `main`, usually within a few minutes. It is on the free plan, so it can sleep and be slow to wake.
- The old address, shrewd.sparkwash.co.uk, forwards here. Its domain must stay paid for.

## Still to do
1. **AdSense review.** The owner reports that AdSense shows shrewdprice.com as verified, a review was requested on 18 December 2026, and Auto ads is switched on. Waiting for Google's decision: ask the owner what it says.
   - Done: ads.txt is right and the `google-adsense-account` meta tag is on every page (`withAdsenseMeta` in `server.mjs`; use it for any new page).
   - The ad script loads only after Accept, only on the home page. **Do not change how the ad script or the cookie banner works without asking the owner first.**
   - Ideas not agreed: the ad script in the head of home, deals, terms and privacy with `pauseAdRequests = 1`, unpaused only on Accept, published only if a real test shows no ad cookies before Accept, with the privacy page updated to match; and a Google-certified banner, which Google requires for personalised ads in the UK.
2. **Address change.** The owner reports it is finished in Google sign-in, AdSense, Search Console, Awin, Stripe and Cloudflare. Only the TikTok bio link has not been checked.
3. **Awin:** `AWIN_API_TOKEN` (new partners added daily) and `AWIN_FEED_KEY` (product feeds) were not in Render on 25 December 2026. The owner needs to add them. A real affiliate link has not been tested.
4. **Google cookie message.** The owner agreed to swap the banner for Google's certified one, and to see it before it goes live. "Shrewd cookie message" is published in AdSense (Privacy & messaging). The site change is ready on the `cookie-banner` branch: only Google's small message script loads first, and the advert script loads only after Consent. Before merging: check on the real site that the message appears and that no advert cookies are set before Consent, then ask the owner for a yes.
5. **Check real search times** after the speed work of 26 December 2026. It was measured only with stand-in answers.
6. **Photo search** has only been tested with mocked answers. Ask how it did with a real product.
