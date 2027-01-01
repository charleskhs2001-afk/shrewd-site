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
    words: 'iphone ipad macbook airpod apple samsung galaxy pixel phone smartphone laptop notebook chromebook tablet tv television monitor headphone earbud earphone speaker soundbar console playstation ps5 ps4 xbox switch nintendo camera gopro drone smartwatch watch fitbit garmin kindle charger router doorbell printer keyboard mouse ssd gpu graphic pc computer projector alexa echo ring sonos bose sony jbl beats',
    shops: 'currys.co.uk ao.com box.co.uk ebuyer.com scan.co.uk laptopsdirect.co.uk richersounds.com apple.com samsung.com game.co.uk hughes.co.uk',
  },
  {
    name: 'Home appliances and kitchen',
    words: 'fryer airfryer kettle toaster microwave blender mixer coffee espresso nespresso dishwasher washing washer dryer fridge freezer oven hob cooker vacuum hoover dyson shark henry ninja instant pot slow sage kenwood kitchenaid iron steamer fan heater dehumidifier purifier stanley quencher tumbler creuset casserole saucepan frying',
    shops: 'currys.co.uk ao.com appliancesdirect.co.uk dyson.co.uk sharkninja.co.uk lakeland.co.uk robertdyas.co.uk hughes.co.uk',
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
    words: 'perfume fragrance aftershave cologne parfum eau toilette edp edt dior sauvage chanel ysl armani lancome gucci versace prada tom ford jo malone paco rabanne carolina herrera hugo boss calvin klein clinique estee lauder elemis cerave olaplex makeup mascara foundation lipstick concealer skincare serum moisturiser moisturizer cleanser sunscreen spf shampoo conditioner hair dryer straightener ghd oral-b oralb toothbrush oral razor shaver vitamin supplement',
    shops: 'boots.com superdrug.com lookfantastic.com cultbeauty.co.uk theperfumeshop.com thefragranceshop.co.uk notino.co.uk sephora.co.uk spacenk.com fragrancedirect.co.uk escentual.com allbeauty.com',
  },
  {
    name: 'Video games and consoles',
    words: 'gta grand theft auto playstation ps5 ps4 xbox switch nintendo game games gaming console fifa fc call duty cod minecraft fortnite zelda mario pokemon elden ring assassins creed spiderman spider-man hogwarts legacy steam deck controller dualsense',
    shops: 'game.co.uk smythstoys.com shopto.net thegamecollection.net argos.co.uk currys.co.uk very.co.uk amazon.co.uk johnlewis.com hmv.com zavvi.com tesco.com nintendo.co.uk',
  },
  {
    name: 'Toys and games',
    words: 'lego toy toys doll barbie hot wheels nerf playmobil jigsaw puzzle board game boardgame plush teddy squishmallow jellycat scooter sylvanian lol bluey paw patrol peppa',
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
    name: 'Designer and streetwear',
    weight: 1.5, // a designer label outweighs the kind of item: "offwhite jumper" is designer
    words: 'offwhite off-white stone island moncler gucci prada balenciaga burberry corteiz crtz trapstar supreme stussy amiri rhude canada goose versace fendi givenchy valentino dior balmain dsquared2 bape kith designer streetwear hellstar sp5der represent arcteryx',
    shops: 'endclothing.com mrporter.com farfetch.com flannels.com selfridges.com harrods.com harveynichols.com size.co.uk libertylondon.com',
  },
  {
    name: 'Books, music, film and collectables',
    words: 'book books novel paperback hardback vinyl record lp cd dvd bluray blu-ray comic comics manga funko figure figurine collectable collectible pokemon yugioh tcg booster etb card cards topps panini sticker stickers album signed autograph',
    shops: 'waterstones.com whsmith.co.uk blackwells.co.uk hmv.com zavvi.com forbiddenplanet.com magicmadhouse.co.uk chaoscards.co.uk totalcards.net',
  },
  {
    name: 'Jewellery and watches',
    words: 'watch watches ring necklace bracelet earring earrings pendant chain jewellery jewelry pandora rolex omega tag heuer seiko casio gshock g-shock tissot citizen',
    shops: 'goldsmiths.co.uk ernestjones.co.uk hsamuel.co.uk beaverbrooks.co.uk pandora.net',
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
  weight: c.weight || 1,
  words: new Set(c.words.split(' ')),
  shops: [...new Set([...EVERYTHING, ...c.shops.split(' ')])],
}));

// lean: when two kinds of shop fit equally well (a console is both tech and games), pick the
// later, more particular one instead of calling it General.
export function categorise(query, { lean = false } = {}) {
  const typed = String(query || '').toLowerCase().replace(/[^a-z0-9 -]+/g, ' ').split(/\s+/).filter(Boolean);
  // Singular forms too, so "footballs" matches "football".
  const forms = typed.flatMap((w) => (w.length > 3 && w.endsWith('s') ? [w, w.slice(0, -1)] : [w]));
  let best = null, bestScore = 0, tie = false;
  for (const c of prepared) {
    const score = forms.filter((w) => c.words.has(w)).length * c.weight;
    if (score > bestScore) { best = c; bestScore = score; tie = false; }
    else if (score && score === bestScore) { if (lean) best = c; else tie = true; }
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
