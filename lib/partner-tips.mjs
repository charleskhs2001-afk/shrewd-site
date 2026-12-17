// Shrewd Bot's suggestions: which partner (affiliate) shop specialises in what was searched.
// Matched on what each shop is known to sell, so it works without product feeds.
// Wording only ever says what a shop sells; it never claims quality or price we have not checked.

const TIPS = [
  ['esrtech.com', 'phone cases, screen protectors and chargers', ['phone case', 'iphone case', 'case for iphone', 'galaxy case', 'screen protector', 'magsafe', 'ipad case', 'tablet case', 'phone charger', 'wireless charger', 'airpods case']],
  ['tooled-up.com', 'tools for DIY and trade', ['drill', 'impact driver', 'screwdriver', 'spanner', 'socket set', 'tool kit', 'toolbox', 'tool box', 'circular saw', 'jigsaw', 'sander', 'angle grinder', 'multi tool']],
  ['mytoolshed.co.uk', 'tools and workshop kit', ['drill', 'power tool', 'workbench', 'tool chest', 'pressure washer', 'mitre saw']],
  ['travisperkins.co.uk', 'building materials and trade supplies', ['timber', 'plasterboard', 'cement', 'sand', 'decking', 'fence panel', 'paving', 'insulation', 'plaster']],
  ['tvcables.co.uk', 'TV cables, brackets and aerials', ['hdmi', 'hdmi cable', 'tv bracket', 'tv wall mount', 'wall bracket', 'aerial', 'optical cable', 'ethernet cable']],
  ['fitnessoptions.co.uk', 'home gym equipment', ['treadmill', 'exercise bike', 'rowing machine', 'cross trainer', 'dumbbell', 'dumbbells', 'kettlebell', 'weight bench', 'home gym']],
  ['greatmagazines.co.uk', 'magazine subscriptions', ['magazine', 'magazine subscription']],
  ['sportandleisureuk.com', 'sports equipment', ['football goal', 'goal posts', 'sports equipment', 'table tennis table', 'basketball hoop']],
  ['bakerross.co.uk', "children's craft supplies", ['craft kit', 'kids craft', 'craft supplies', 'arts and crafts', 'pom poms', 'googly eyes']],
  ['simplyled.co.uk', 'LED lighting', ['led bulb', 'led strip', 'led light', 'led lights', 'downlight', 'led panel']],
  ['lights4living.com', 'lights and lamps', ['ceiling light', 'floor lamp', 'table lamp', 'wall light', 'pendant light']],
  ['lights.co.uk', 'lighting for the home and garden', ['ceiling light', 'outdoor light', 'garden light', 'chandelier', 'bathroom light', 'lamp']],
  ['thetowelshop.co.uk', 'towels and bathrobes', ['towel', 'towels', 'bath towel', 'beach towel', 'bath sheet', 'bathrobe', 'dressing gown']],
  ['simplysupplements.co.uk', 'vitamins and supplements', ['vitamin', 'vitamins', 'supplement', 'supplements', 'omega 3', 'cod liver oil', 'glucosamine', 'collagen']],
  ['iherb.com', 'vitamins, supplements and natural products', ['vitamin', 'vitamins', 'supplement', 'protein powder', 'magnesium', 'probiotic', 'creatine']],
  ['weirdfish.co.uk', 'casual clothing', ['hoodie', 'sweatshirt', 'fleece', 'jumper', 'casual shirt']],
  ['tweekscycles.com', 'bikes and cycling kit', ['bike', 'bicycle', 'ebike', 'e-bike', 'mountain bike', 'road bike', 'bike helmet', 'cycling helmet', 'bike lights', 'cycling']],
  ['leisurelakesbikes.com', 'bikes and cycling kit', ['bike', 'bicycle', 'ebike', 'e-bike', 'mountain bike', 'road bike', 'kids bike', 'bike helmet', 'cycling']],
  ['flowerstation.co.uk', 'flowers delivered', ['flowers', 'bouquet', 'roses', 'flower delivery']],
  ['discountgolfstore.co.uk', 'golf equipment', ['golf', 'golf clubs', 'golf balls', 'golf bag', 'putter', 'golf shoes']],
  ['farah.co.uk', "men's trousers and shirts", ['trousers', 'chinos', 'mens trousers', 'farah']],
  ['originalpenguin.co.uk', 'polo shirts and casual wear', ['polo shirt', 'polo shirts', 'penguin polo']],
  ['aosom.co.uk', 'garden furniture, pet and home products', ['garden furniture', 'gazebo', 'garden bench', 'dog crate', 'cat tree', 'ride on car', 'greenhouse', 'parasol']],
  ['cutplasticsheeting.co.uk', 'plastic sheets cut to size', ['perspex', 'acrylic sheet', 'plastic sheet', 'polycarbonate sheet', 'plexiglass']],
  ['craftbuddyshop.com', 'crystal art and craft kits', ['diamond painting', 'crystal art', 'craft kit']],
  ['geepas.co.uk', 'kitchen and home appliances', ['kettle', 'toaster', 'air fryer', 'blender', 'rice cooker', 'microwave', 'iron']],
  ['kokoso.co.uk', 'baby clothes and muslins', ['baby clothes', 'muslin', 'muslins', 'baby sleeping bag', 'baby blanket']],
  ['efans.co.uk', 'fans and air coolers', ['fan', 'ceiling fan', 'desk fan', 'tower fan', 'air cooler', 'air conditioner']],
  ['uk.bookshop.org', 'books, supporting independent bookshops', ['book', 'books', 'novel', 'paperback', 'hardback']],
  ['socialstoriesclub.com', 'social stories and SEN resources', ['social stories', 'social story', 'sen resources', 'autism resources']],
  ['dexam.co.uk', 'kitchenware and cookware', ['saucepan', 'frying pan', 'cookware', 'kitchen utensils', 'baking tray', 'casserole dish']],
  ['pchub.uk', 'PCs and computer parts', ['gaming pc', 'graphics card', 'gpu', 'pc case', 'motherboard', 'ssd', 'computer parts', 'ram']],
  ['artdiscount.co.uk', 'art supplies', ['art supplies', 'acrylic paint', 'oil paint', 'watercolour', 'canvas', 'paint brushes', 'sketchbook', 'easel']],
  ['elixirgardensupplies.co.uk', 'garden supplies', ['compost', 'plant pots', 'fertiliser', 'seeds', 'garden netting', 'grow bag', 'raised bed']],
];

const norm = (s) => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

// The partner shops that specialise in this search (best match first, at most `max`).
export function partnerTipsFor(query, { max = 2 } = {}) {
  const q = norm(query);
  const hits = [];
  // "iphone 15 case", "galaxy s24 cover": a phone and a case anywhere in the search.
  if (/ (iphone|galaxy|pixel|phone|samsung|ipad) /.test(q) && / (case|cover|protector) /.test(q)) hits.push({ host: 'esrtech.com', about: TIPS[0][1], score: 20 });
  for (const [host, about, words] of TIPS) {
    let best = 0;
    for (const w of words) if (q.includes(norm(w))) best = Math.max(best, w.length);
    if (best && !hits.some((h) => h.host === host)) hits.push({ host, about, score: best });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, max);
}

// When nothing matches exactly: partner shops that sell things in the same area as the
// search ("similar"), chosen from the search's category. A few extra words steer it.
const AREAS = [
  ['Tech and electricals', [
    [/\b(phone|iphone|galaxy|pixel|tablet|ipad|charger|cable|usb|magsafe|airpods|earbuds|watch)\b/, 'esrtech.com', 'phone and tablet accessories'],
    [/\b(pc|laptop|computer|keyboard|mouse|monitor|gaming|ssd|router|webcam)\b/, 'pchub.uk', 'PCs and computer parts'],
    [/\b(tv|television|speaker|soundbar|projector|sky|freeview|firestick)\b/, 'tvcables.co.uk', 'TV cables, brackets and aerials'],
  ]],
  ['Home appliances and kitchen', [
    [/\b(pan|pans|pot|knife|knives|utensil|bakeware|baking|mug|plate|bowl|cookware|kitchen|casserole|dish|oven|wok|teapot)\b/, 'dexam.co.uk', 'kitchenware and cookware'],
    [/./, 'geepas.co.uk', 'kitchen and home appliances'],
  ]],
  ['DIY and garden', [
    [/\b(garden|plant|seed|lawn|grass|soil|pot|grow|greenhouse|shed)\b/, 'elixirgardensupplies.co.uk', 'garden supplies'],
    [/\b(bench|gazebo|parasol|patio|outdoor|chair|desk|table|storage)\b/, 'aosom.co.uk', 'garden furniture and outdoor products'],
    [/./, 'tooled-up.com', 'tools for DIY and trade'],
  ]],
  ['Sport and fitness', [
    [/\b(bike|cycle|cycling|helmet)\b/, 'tweekscycles.com', 'bikes and cycling kit'],
    [/\b(golf)\b/, 'discountgolfstore.co.uk', 'golf equipment'],
    [/\b(gym|weight|weights|fitness|yoga|exercise|workout|running|treadmill)\b/, 'fitnessoptions.co.uk', 'home gym equipment'],
    [/./, 'sportandleisureuk.com', 'sports equipment'],
  ]],
  ['Fashion and shoes', [
    [/\b(trouser|trousers|chino|chinos|shirt|shirts)\b/, 'farah.co.uk', "men's trousers and shirts"],
    [/\b(polo)\b/, 'originalpenguin.co.uk', 'polo shirts and casual wear'],
    [/./, 'weirdfish.co.uk', 'casual clothing'],
  ]],
  ['Home and furniture', [
    [/\b(light|lights|lamp|lighting|bulb)\b/, 'lights4living.com', 'lights and lamps'],
    [/\b(towel|towels|bath|bathroom|robe)\b/, 'thetowelshop.co.uk', 'towels and bathrobes'],
    [/\b(fan|heater|cooling)\b/, 'efans.co.uk', 'fans and air coolers'],
    [/./, 'aosom.co.uk', 'home, garden and pet products'],
  ]],
  ['Baby and children', [[/./, 'kokoso.co.uk', 'baby clothes and muslins']]],
  ['Books, music, film and collectables', [[/\b(book|books|novel|read|reading|author)\b/, 'uk.bookshop.org', 'books, supporting independent bookshops']]],
  ['Pets', [[/\b(dog|cat|pet|puppy|kitten|rabbit|hutch)\b/, 'aosom.co.uk', 'pet products such as crates and cat trees']]],
  ['Beauty and health', [[/\b(vitamin|vitamins|supplement|supplements|health|protein|omega|immune)\b/, 'simplysupplements.co.uk', 'vitamins and supplements']]],
  ['Toys and games', [[/\b(craft|crafts|slime|colouring|painting|art)\b/, 'bakerross.co.uk', "children's craft supplies"]]],
];

// The best partner for a search: an exact specialist if there is one, otherwise one that
// sells similar things (kind: 'similar'). categoryName comes from lib/categories.mjs.
export function partnerTipFor(query, categoryName) {
  const exact = partnerTipsFor(query, { max: 1 })[0];
  if (exact) return { ...exact, kind: 'exact' };
  const q = String(query || '').toLowerCase();
  const area = AREAS.find(([name]) => name === categoryName);
  let rule = area && area[1].find(([re]) => re.test(q));
  // Category unknown or no fit: try every area's specific word lists (not the catch-alls).
  if (!rule) for (const [, rules] of AREAS) { rule = rules.find(([re]) => re.source !== '.' && re.test(q)); if (rule) break; }
  return rule ? { host: rule[1], about: rule[2], kind: 'similar' } : null;
}
