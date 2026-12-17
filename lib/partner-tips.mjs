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
