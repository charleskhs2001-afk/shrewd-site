// Sorts a search into a shopping category, so Claude only searches shops that sell that
// kind of thing: a football goes to Sports Direct and JD, not Currys. Matching is done on
// words in the search, which is free and instant. A search that fits no category, or
// fits two equally, uses the general list of big shops.
// Every domain here must also be on the approved list in lib/retailers.mjs.

// Shops that sell almost everything; added to every category.
const EVERYTHING = ['amazon.co.uk', 'argos.co.uk', 'johnlewis.com', 'very.co.uk'];

const CATEGORIES = [
  {
    name: 'Tech and electricals',
    words: 'iphone ipad macbook airpod apple samsung galaxy pixel phone smartphone laptop notebook chromebook tablet tv television monitor headphone earbud earphone speaker soundbar console playstation ps5 ps4 xbox switch nintendo camera gopro drone smartwatch watch fitbit garmin kindle charger router printer keyboard mouse ssd gpu graphic pc computer projector alexa echo ring sonos bose sony jbl beats',
    shops: 'currys.co.uk ao.com box.co.uk ebuyer.com scan.co.uk laptopsdirect.co.uk richersounds.com apple.com samsung.com game.co.uk hughes.co.uk',
  },
  {
    name: 'Home appliances and kitchen',
    words: 'fryer airfryer kettle toaster microwave blender mixer coffee espresso nespresso dishwasher washing washer dryer fridge freezer oven hob cooker vacuum hoover dyson shark henry ninja instant pot slow sage kenwood kitchenaid iron steamer fan heater dehumidifier purifier',
    shops: 'currys.co.uk ao.com appliancesdirect.co.uk dyson.co.uk ninjakitchen.co.uk sharkclean.co.uk lakeland.co.uk robertdyas.co.uk hughes.co.uk',
  },
  {
    name: 'Sport and fitness',
    words: 'football ball boot boots trainer trainers running shin pad goalkeeper glove jersey kit shirt tennis racket racquet badminton cricket bat golf club rugby basketball netball hockey bike bicycle cycling helmet gym dumbbell kettlebell weight bench treadmill yoga mat protein nike adidas puma umbro asics new balance under armour',
    shops: 'sportsdirect.com jdsports.co.uk decathlon.co.uk prodirectsport.com lovellsoccer.co.uk nike.com adidas.co.uk footasylum.com wiggle.co.uk evanscycles.com americangolf.co.uk fitness-superstore.co.uk',
  },
  {
    name: 'Fashion and shoes',
    words: 'dress jeans jacket coat hoodie jumper shirt tshirt t-shirt skirt trousers shorts shoe shoes sneaker sandal heel heels bag handbag backpack wallet sunglasses hat scarf socks underwear bra pyjamas',
    shops: 'asos.com zalando.co.uk next.co.uk marksandspencer.com schuh.co.uk office.co.uk clarks.co.uk selfridges.com houseoffraser.co.uk riverisland.com newlook.com',
  },
  {
    name: 'Beauty and health',
    words: 'perfume fragrance aftershave cologne parfum eau toilette edp edt dior sauvage chanel ysl armani lancome gucci versace prada tom ford jo malone paco rabanne carolina herrera hugo boss calvin klein clinique estee lauder elemis cerave olaplex makeup mascara foundation lipstick concealer skincare serum moisturiser moisturizer cleanser sunscreen spf shampoo conditioner hair dryer straightener ghd toothbrush oral razor shaver vitamin supplement',
    shops: 'boots.com superdrug.com lookfantastic.com cultbeauty.co.uk theperfumeshop.com thefragranceshop.co.uk notino.co.uk sephora.co.uk spacenk.com',
  },
  {
    name: 'Toys and games',
    words: 'lego toy toys doll barbie hot wheels nerf playmobil jigsaw puzzle board game boardgame pokemon card cards plush teddy squishmallow jellycat scooter',
    shops: 'smythstoys.com thetoyshop.com lego.com hamleys.com elc.co.uk zavvi.com',
  },
  {
    name: 'DIY and garden',
    words: 'drill saw screwdriver toolkit tool tools ladder paint lawnmower mower strimmer trimmer hedge hose pressure washer karcher bbq barbecue weber shed compost plant plants garden',
    shops: 'diy.com screwfix.com toolstation.com wickes.co.uk homebase.co.uk machinemart.co.uk robertdyas.co.uk',
  },
  {
    name: 'Home and furniture',
    words: 'sofa bed mattress pillow duvet bedding towel chair table desk wardrobe drawers shelf lamp rug curtain mirror candle',
    shops: 'dunelm.com ikea.com wayfair.co.uk therange.co.uk habitat.co.uk dfs.co.uk dreams.co.uk simbasleep.com emma-sleep.co.uk',
  },
  {
    name: 'Baby and children',
    words: 'pram pushchair buggy stroller car seat carseat cot crib nappy nappies bottle steriliser highchair baby monitor',
    shops: 'mamasandpapas.com mothercare.com kiddies-kingdom.com boots.com',
  },
  {
    name: 'Pets',
    words: 'dog cat puppy kitten pet pets leash lead collar kibble litter aquarium',
    shops: 'petsathome.com zooplus.co.uk jollyes.co.uk',
  },
];

// The general list, for searches that fit no single category.
export const GENERAL_SHOPS = [
  ...EVERYTHING,
  ...'currys.co.uk ao.com boots.com tesco.com sainsburys.co.uk superdrug.com selfridges.com next.co.uk marksandspencer.com halfords.com screwfix.com diy.com dunelm.com ikea.com apple.com samsung.com dyson.co.uk richersounds.com box.co.uk ebuyer.com laptopsdirect.co.uk game.co.uk smythstoys.com jdsports.co.uk sportsdirect.com nike.com adidas.co.uk lookfantastic.com hughes.co.uk appliancesdirect.co.uk lakeland.co.uk houseoffraser.co.uk costco.co.uk'.split(' '),
];

const prepared = CATEGORIES.map((c) => ({
  name: c.name,
  words: new Set(c.words.split(' ')),
  shops: [...new Set([...EVERYTHING, ...c.shops.split(' ')])],
}));

export function categorise(query) {
  const typed = String(query || '').toLowerCase().replace(/[^a-z0-9 -]+/g, ' ').split(/\s+/).filter(Boolean);
  // Singular forms too, so "footballs" matches "football".
  const forms = typed.flatMap((w) => (w.length > 3 && w.endsWith('s') ? [w, w.slice(0, -1)] : [w]));
  let best = null, bestScore = 0, tie = false;
  for (const c of prepared) {
    const score = forms.filter((w) => c.words.has(w)).length;
    if (score > bestScore) { best = c; bestScore = score; tie = false; }
    else if (score && score === bestScore) tie = true;
  }
  if (!best || tie) return { name: 'General', shops: GENERAL_SHOPS };
  return { name: best.name, shops: best.shops };
}

export const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);
export function categoryByName(name) {
  const c = prepared.find((x) => x.name.toLowerCase() === String(name || '').trim().toLowerCase());
  return c ? { name: c.name, shops: c.shops } : null;
}

// Every category with its shops, for the search planner in lib/ai-search.mjs.
export const ALL_CATEGORIES = [...prepared.map((c) => ({ name: c.name, shops: c.shops })), { name: 'General', shops: GENERAL_SHOPS }];
