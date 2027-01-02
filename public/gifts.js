/* Gift finder: ready-made gift ideas picked from a fixed list on this device.
   Nothing here asks the server or the AI for anything. Tapping an idea runs an ordinary
   search, which counts towards the shopper's searches like any other. Plain ES5. */
(function (root) {
  // band: the cheapest budget (£) the idea usually fits. ages: k=under 4, c=4 to 7, j=8 to 12,
  // t=teen, a=adult, o=65 and over. for: who it suits best (optional).
  var IDEAS = [
    // Gaming
    { q: 'Nintendo eShop gift card £15', label: 'Nintendo eShop gift card', band: 20, ages: 'jta', i: ['gaming'] },
    { q: 'PlayStation Store gift card £20', label: 'PlayStation Store gift card', band: 20, ages: 'jta', i: ['gaming'] },
    { q: 'Xbox Wireless Controller', label: 'Xbox Wireless Controller', band: 50, ages: 'jta', i: ['gaming', 'tech'] },
    { q: 'PS5 DualSense controller', label: 'PS5 DualSense controller', band: 100, ages: 'jta', i: ['gaming', 'tech'] },
    { q: 'Mario Kart 8 Deluxe Nintendo Switch', label: 'Mario Kart 8 Deluxe', band: 50, ages: 'cjta', i: ['gaming'] },
    { q: 'EA Sports FC 27 PS5', label: 'EA Sports FC 27', band: 50, ages: 'jta', i: ['gaming', 'football'] },
    { q: 'gaming headset', label: 'Gaming headset', band: 30, ages: 'jta', i: ['gaming', 'music', 'tech'] },
    { q: 'Minecraft Nintendo Switch', label: 'Minecraft for Nintendo Switch', band: 30, ages: 'cjt', i: ['gaming'] },
    { q: 'Pokemon trading card elite trainer box', label: 'Pokémon card Elite Trainer Box', band: 50, ages: 'jta', i: ['gaming'] },
    { q: 'Pokemon cards booster bundle', label: 'Pokémon booster packs', band: 20, ages: 'cjt', i: ['gaming'] },
    { q: 'Nintendo Switch Lite', label: 'Nintendo Switch Lite', band: 100, ages: 'cjt', i: ['gaming', 'tech'] },
    // Football
    { q: 'Nike Premier League football size 5', label: 'Premier League football', band: 30, ages: 'cjta', i: ['football', 'sport'] },
    { q: 'football goal and net set garden', label: 'Garden football goal', band: 50, ages: 'cj', i: ['football', 'sport', 'outdoors'] },
    { q: 'football shin pads kids', label: 'Shin pads', band: 10, ages: 'cjt', i: ['football', 'sport'] },
    { q: 'Match Attax 2024/25 starter pack', label: 'Match Attax starter pack', band: 10, ages: 'cj', i: ['football'] },
    { q: 'Panini Premier League sticker album', label: 'Premier League sticker album and stickers', band: 10, ages: 'cj', i: ['football', 'books'] },
    { q: 'Adidas football boots kids', label: 'Football boots', band: 50, ages: 'cjt', i: ['football', 'sport', 'fashion'] },
    { q: 'football rebounder net', label: 'Football rebounder net', band: 50, ages: 'jt', i: ['football', 'sport', 'outdoors'] },
    { q: 'Premier League club annual 2025', label: 'Football club annual', band: 10, ages: 'cj', i: ['football', 'books'] },
    // Beauty
    { q: 'The Body Shop gift set', label: 'The Body Shop gift set', band: 20, ages: 'ta', i: ['beauty'], who: ['mum', 'friend', 'partner', 'sibling', 'colleague'] },
    { q: 'Sol de Janeiro Bum Bum Cream 75ml', label: 'Sol de Janeiro Bum Bum Cream', band: 30, ages: 'ta', i: ['beauty'] },
    { q: 'Charlotte Tilbury Pillow Talk lipstick', label: 'Charlotte Tilbury Pillow Talk lipstick', band: 50, ages: 'ta', i: ['beauty'], who: ['mum', 'partner', 'friend'] },
    { q: 'beauty advent calendar', label: 'Beauty advent calendar', band: 50, ages: 'ta', i: ['beauty'] },
    { q: 'Dyson Airwrap', label: 'Dyson Airwrap', band: 100, min: 100, ages: 'ta', i: ['beauty', 'tech'], who: ['mum', 'partner'] },
    { q: 'Rituals gift set', label: 'Rituals gift set', band: 30, ages: 'tao', i: ['beauty', 'home'], who: ['mum', 'grandparent', 'partner', 'colleague'] },
    { q: 'Sanctuary Spa gift set', label: 'Sanctuary Spa gift set', band: 20, ages: 'tao', i: ['beauty'], who: ['mum', 'grandparent', 'colleague', 'friend'] },
    { q: 'kids make up set', label: 'Kids play make-up set', band: 20, ages: 'cj', i: ['beauty'] },
    { q: 'Clinique moisturiser gift set', label: 'Clinique skincare gift set', band: 50, ages: 'ao', i: ['beauty'], who: ['mum', 'grandparent', 'partner'] },
    { q: 'mens aftershave gift set', label: 'Aftershave gift set', band: 50, ages: 'ao', i: ['beauty', 'fashion'], who: ['dad', 'partner', 'grandparent'] },
    // Tech
    { q: 'Apple AirPods 4', label: 'Apple AirPods 4', band: 100, min: 100, ages: 'ta', i: ['tech', 'music'] },
    { q: 'Amazon Echo Dot', label: 'Amazon Echo Dot', band: 50, ages: 'tao', i: ['tech', 'music', 'home'] },
    { q: 'Tile Mate tracker', label: 'Key finder tracker', band: 30, ages: 'tao', i: ['tech'], who: ['dad', 'mum', 'grandparent', 'colleague'] },
    { q: 'Apple AirTag', label: 'Apple AirTag', band: 30, ages: 'tao', i: ['tech'] },
    { q: 'Anker portable charger power bank', label: 'Portable phone charger', band: 30, ages: 'tao', i: ['tech'], who: ['colleague', 'friend', 'sibling', 'dad'] },
    { q: 'Kindle Paperwhite', label: 'Kindle Paperwhite', band: 100, min: 100, ages: 'tao', i: ['tech', 'books'] },
    { q: 'kids smartwatch', label: 'Kids smartwatch', band: 50, ages: 'cj', i: ['tech'] },
    { q: 'Fitbit Inspire 3', label: 'Fitbit Inspire 3', band: 100, ages: 'tao', i: ['tech', 'sport'] },
    { q: 'Instax Mini 12 camera', label: 'Instax Mini 12 camera', band: 100, ages: 'jta', i: ['tech', 'art'] },
    { q: 'digital photo frame wifi', label: 'Wi-Fi digital photo frame', band: 100, ages: 'o', i: ['tech', 'home'], who: ['grandparent'] },
    { q: 'LED strip lights bedroom', label: 'Colour-changing LED lights', band: 20, ages: 'jt', i: ['tech', 'gaming'] },
    { q: 'VTech KidiZoom camera', label: 'VTech KidiZoom camera', band: 50, ages: 'c', i: ['tech', 'art'] },
    // Fashion
    { q: 'Nike Club fleece hoodie', label: 'Nike hoodie', band: 50, ages: 'jta', i: ['fashion', 'sport'] },
    { q: 'Ugg slippers women', label: 'UGG slippers', band: 100, ages: 'tao', i: ['fashion'], who: ['mum', 'partner', 'grandparent'] },
    { q: 'mens slippers memory foam', label: 'Cosy slippers', band: 20, ages: 'ao', i: ['fashion', 'home'], who: ['dad', 'grandparent'] },
    { q: 'cashmere scarf', label: 'Cashmere scarf', band: 50, ages: 'ao', i: ['fashion'], who: ['mum', 'dad', 'partner', 'grandparent'] },
    { q: 'Christmas jumper', label: 'Christmas jumper', band: 30, ages: 'cjtao', i: ['fashion'] },
    { q: 'Christmas pyjamas', label: 'Christmas pyjamas', band: 20, ages: 'kcjta', i: ['fashion'] },
    { q: 'bobble hat and gloves set', label: 'Hat and gloves set', band: 20, ages: 'cjtao', i: ['fashion', 'outdoors'] },
    { q: 'Stanley Quencher tumbler 40oz', label: 'Stanley tumbler', band: 50, ages: 'ta', i: ['fashion', 'sport'] },
    { q: 'Casio vintage digital watch', label: 'Casio retro watch', band: 30, ages: 'jta', i: ['fashion', 'tech'] },
    { q: 'leather wallet men', label: 'Leather wallet', band: 30, ages: 'ao', i: ['fashion'], who: ['dad', 'partner', 'grandparent'] },
    // Books
    { q: 'Guinness World Records 2025 book', label: 'Guinness World Records 2025', band: 20, ages: 'cjt', i: ['books'] },
    { q: 'Diary of a Wimpy Kid latest book', label: 'Latest Diary of a Wimpy Kid', band: 10, ages: 'j', i: ['books'] },
    { q: 'Julia Donaldson books box set', label: 'Julia Donaldson book set', band: 30, ages: 'kc', i: ['books'] },
    { q: 'That\'s Not My touchy-feely book', label: 'That\'s Not My… board book', band: 10, ages: 'k', i: ['books'] },
    { q: 'Richard Osman Thursday Murder Club book', label: 'Richard Osman novel', band: 20, ages: 'ao', i: ['books'], who: ['mum', 'dad', 'grandparent', 'colleague'] },
    { q: 'hardback cookbook bestseller', label: 'Bestselling cookbook', band: 30, ages: 'ao', i: ['books', 'cooking'] },
    { q: 'Harry Potter illustrated edition', label: 'Harry Potter illustrated edition', band: 30, ages: 'jta', i: ['books'] },
    { q: 'Usborne sticker book', label: 'Usborne sticker book', band: 10, ages: 'kc', i: ['books', 'art'] },
    { q: 'Waterstones gift card', label: 'Book token', band: 20, ages: 'jtao', i: ['books'] },
    // LEGO
    { q: 'LEGO Duplo set', label: 'LEGO Duplo set', band: 30, ages: 'k', i: ['lego'] },
    { q: 'LEGO City set', label: 'LEGO City set', band: 30, ages: 'cj', i: ['lego'] },
    { q: 'LEGO Friends set', label: 'LEGO Friends set', band: 30, ages: 'cj', i: ['lego'] },
    { q: 'LEGO Technic', label: 'LEGO Technic set', band: 50, ages: 'jta', i: ['lego', 'tech'] },
    { q: 'LEGO Icons flower bouquet', label: 'LEGO flower bouquet', band: 50, ages: 'tao', i: ['lego', 'home'], who: ['mum', 'partner', 'grandparent', 'friend'] },
    { q: 'LEGO Star Wars set', label: 'LEGO Star Wars set', band: 50, ages: 'jta', i: ['lego'] },
    { q: 'LEGO Harry Potter set', label: 'LEGO Harry Potter set', band: 50, ages: 'jta', i: ['lego', 'books'] },
    { q: 'LEGO Minecraft set', label: 'LEGO Minecraft set', band: 30, ages: 'cj', i: ['lego', 'gaming'] },
    { q: 'LEGO Speed Champions', label: 'LEGO Speed Champions car', band: 30, ages: 'jt', i: ['lego'] },
    { q: 'LEGO Classic creative brick box', label: 'LEGO Classic brick box', band: 20, ages: 'cj', i: ['lego', 'art'] },
    { q: 'LEGO Architecture set', label: 'LEGO Architecture set', band: 100, ages: 'ao', i: ['lego', 'art'] },
    // Music
    { q: 'JBL Go 4 Bluetooth speaker', label: 'JBL Go 4 speaker', band: 50, ages: 'jtao', i: ['music', 'tech'] },
    { q: 'Sony WH-CH520 headphones', label: 'Sony wireless headphones', band: 50, ages: 'jtao', i: ['music', 'tech'] },
    { q: 'Yamaha keyboard beginners', label: 'Beginner keyboard', band: 100, ages: 'jta', i: ['music'] },
    { q: 'ukulele beginner set', label: 'Ukulele starter set', band: 30, ages: 'jta', i: ['music'] },
    { q: 'kids karaoke microphone', label: 'Karaoke microphone', band: 20, ages: 'cj', i: ['music'] },
    { q: 'vinyl record player', label: 'Record player', band: 100, ages: 'tao', i: ['music', 'home'] },
    { q: 'Spotify gift card', label: 'Spotify gift card', band: 20, ages: 'ta', i: ['music'] },
    { q: 'Yoto Mini player', label: 'Yoto Mini audio player', band: 100, ages: 'kc', i: ['music', 'books', 'tech'] },
    { q: 'baby musical toy', label: 'Musical baby toy', band: 20, ages: 'k', i: ['music'] },
    // Cooking and home
    { q: 'Ninja air fryer', label: 'Ninja air fryer', band: 100, ages: 'ao', i: ['cooking', 'home'], who: ['mum', 'dad', 'partner', 'grandparent'] },
    { q: 'Le Creuset mug', label: 'Le Creuset mug', band: 20, ages: 'ao', i: ['cooking', 'home'], who: ['mum', 'grandparent', 'colleague'] },
    { q: 'Yankee Candle large jar', label: 'Yankee Candle large jar', band: 30, ages: 'tao', i: ['home', 'beauty'] },
    { q: 'electric heated throw', label: 'Heated throw', band: 50, ages: 'ao', i: ['home'], who: ['grandparent', 'mum', 'dad', 'partner'] },
    { q: 'Hotel Chocolat selection box', label: 'Hotel Chocolat selection', band: 20, ages: 'tao', i: ['cooking', 'home'] },
    { q: 'cocktail making set', label: 'Cocktail making set', band: 30, ages: 'a', i: ['cooking', 'home'], who: ['friend', 'partner', 'sibling', 'colleague'] },
    { q: 'Nespresso Vertuo coffee machine', label: 'Nespresso coffee machine', band: 100, ages: 'ao', i: ['cooking', 'home'] },
    { q: 'kids baking set', label: 'Kids baking set', band: 20, ages: 'cj', i: ['cooking', 'art'] },
    // Art and crafts
    { q: 'Crayola art set', label: 'Crayola art set', band: 20, ages: 'cj', i: ['art'] },
    { q: 'Posca paint pens set', label: 'Posca paint pens', band: 30, ages: 'jta', i: ['art'] },
    { q: 'watercolour paint set adults', label: 'Watercolour set', band: 30, ages: 'ao', i: ['art'] },
    { q: 'Play-Doh set', label: 'Play-Doh set', band: 10, ages: 'kc', i: ['art'] },
    { q: 'jigsaw puzzle 1000 pieces', label: '1,000-piece jigsaw', band: 20, ages: 'tao', i: ['art', 'home'], who: ['grandparent', 'mum', 'dad'] },
    { q: 'Aquabeads', label: 'Aquabeads set', band: 20, ages: 'c', i: ['art'] },
    // Sport and outdoors
    { q: 'yoga mat', label: 'Yoga mat', band: 20, ages: 'ta', i: ['sport'] },
    { q: 'adjustable dumbbells', label: 'Adjustable dumbbells', band: 100, ages: 'ta', i: ['sport'] },
    { q: 'kids scooter', label: 'Kids scooter', band: 50, ages: 'cj', i: ['outdoors', 'sport'] },
    { q: 'balance bike', label: 'Balance bike', band: 50, ages: 'k', i: ['outdoors', 'sport'] },
    { q: 'walking rucksack 20 litre', label: 'Day rucksack', band: 50, ages: 'tao', i: ['outdoors', 'sport'] },
    { q: 'Chilly\'s water bottle', label: 'Chilly\'s bottle', band: 30, ages: 'jtao', i: ['sport', 'outdoors'] },
    { q: 'bird feeder station', label: 'Bird feeding station', band: 30, ages: 'o', i: ['outdoors', 'home'], who: ['grandparent'] },
    // Little ones
    { q: 'Jellycat bunny', label: 'Jellycat bunny', band: 30, ages: 'kc', i: ['toys'] },
    { q: 'Fisher-Price stacking toy', label: 'Stacking toy', band: 10, ages: 'k', i: ['toys'] },
    { q: 'Peppa Pig playset', label: 'Peppa Pig playset', band: 30, ages: 'k', i: ['toys'] },
    { q: 'Bluey toys', label: 'Bluey toys', band: 20, ages: 'kc', i: ['toys'] },
    { q: 'Hatchimals', label: 'Hatchimals', band: 30, ages: 'c', i: ['toys'] },
    { q: 'Squishmallow 12 inch', label: 'Squishmallow', band: 20, ages: 'cjt', i: ['toys'] },
    { q: 'Barbie doll', label: 'Barbie doll', band: 30, ages: 'c', i: ['toys', 'fashion'] },
    { q: 'Hot Wheels track set', label: 'Hot Wheels track set', band: 30, ages: 'c', i: ['toys'] },
    // Stocking fillers for grown-ups
    { q: 'Burt\'s Bees lip balm gift set', label: 'Burt\'s Bees lip balm set', band: 10, ages: 'tao', i: ['beauty'] },
    { q: 'Lindt Lindor chocolate box', label: 'Lindt Lindor chocolates', band: 10, ages: 'jtao', i: ['cooking'] },
    { q: 'novelty Christmas socks', label: 'Christmas socks', band: 10, ages: 'jtao', i: ['fashion'] },
    { q: 'hand cream gift set', label: 'Hand cream trio', band: 10, ages: 'tao', i: ['beauty'], who: ['mum', 'grandparent', 'colleague'] },
    { q: 'Moleskine notebook', label: 'Moleskine notebook', band: 10, ages: 'tao', i: ['books', 'art'], who: ['colleague', 'friend'] },
    { q: 'lip balm and hot chocolate gift', label: 'Hot chocolate gift', band: 10, ages: 'jtao', i: ['cooking', 'home'] },
    { q: 'Christmas mug', label: 'Christmas mug', band: 10, ages: 'tao', i: ['home', 'cooking'], who: ['colleague', 'friend', 'grandparent'] },
    { q: 'puzzle book crosswords sudoku', label: 'Crossword and sudoku book', band: 10, ages: 'ao', i: ['books', 'games'], who: ['grandparent', 'dad', 'mum'] },
    { q: 'phone stand desk', label: 'Phone stand', band: 10, ages: 'tao', i: ['tech'], who: ['colleague', 'dad'] },
    { q: 'scented candle small', label: 'Scented candle', band: 10, ages: 'tao', i: ['home', 'beauty'] },
    { q: 'playing cards poker set', label: 'Playing cards', band: 10, ages: 'jtao', i: ['games'] },
    { q: 'bath toys toddler', label: 'Bath toys', band: 10, ages: 'k', i: ['toys'] },
    { q: 'Mr Men Little Miss book set', label: 'Mr Men books', band: 10, ages: 'kc', i: ['books'] },
    { q: 'crayons for toddlers chunky', label: 'Chunky crayons', band: 10, ages: 'k', i: ['art'] },
    { q: 'bubble machine kids', label: 'Bubble machine', band: 10, ages: 'kc', i: ['toys', 'outdoors'] },
    { q: 'shape sorter toy', label: 'Shape sorter', band: 10, ages: 'k', i: ['toys'] },
    { q: 'stocking filler toys kids', label: 'Stocking filler toys', band: 10, ages: 'cj', i: ['toys'] },
    { q: 'kids torch', label: 'Kids torch', band: 10, ages: 'cj', i: ['outdoors', 'toys'] },
    // Games night
    { q: 'Monopoly board game', label: 'Monopoly', band: 30, ages: 'jtao', i: ['games'] },
    { q: 'Uno card game', label: 'Uno', band: 10, ages: 'cjtao', i: ['games'] },
    { q: 'Exploding Kittens card game', label: 'Exploding Kittens', band: 20, ages: 'jta', i: ['games'] },
    { q: 'Articulate board game', label: 'Articulate!', band: 30, ages: 'tao', i: ['games'] },
    { q: 'Rubik\'s Cube', label: 'Rubik\'s Cube', band: 10, ages: 'jta', i: ['games'] }
  ];

  // Christmas jumpers, socks, mugs and stocking fillers are only shown from 1 November to 25 December.
  var XMAS = /christmas|stocking filler/i;
  function xmasTime(d) { var m = d.getMonth(); return m === 10 || (m === 11 && d.getDate() <= 25); }

  var AGES = [
    { id: 'k', label: 'Toddler (0 to 3)' }, { id: 'c', label: 'Child (4 to 7)' }, { id: 'j', label: 'Child (8 to 12)' },
    { id: 't', label: 'Teen (13 to 17)' }, { id: 'a', label: 'Adult' }, { id: 'o', label: 'Over 65' }
  ];
  var WHO = [
    { id: 'any', label: 'Anyone' }, { id: 'mum', label: 'Mum' }, { id: 'dad', label: 'Dad' }, { id: 'partner', label: 'Partner' },
    { id: 'child', label: 'Son or daughter' }, { id: 'sibling', label: 'Brother or sister' }, { id: 'grandparent', label: 'Grandparent' },
    { id: 'friend', label: 'Friend' }, { id: 'colleague', label: xmasTime(new Date()) ? 'Secret Santa' : 'Colleague' }
  ];
  var BUDGETS = [10, 20, 30, 50, 100];
  var INTERESTS = [
    { id: 'gaming', label: 'Gaming' }, { id: 'football', label: 'Football' }, { id: 'beauty', label: 'Beauty' },
    { id: 'tech', label: 'Tech' }, { id: 'fashion', label: 'Fashion' }, { id: 'books', label: 'Books' },
    { id: 'lego', label: 'LEGO' }, { id: 'music', label: 'Music' }, { id: 'cooking', label: 'Food and drink' },
    { id: 'home', label: 'Home and cosy' }, { id: 'art', label: 'Arts and crafts' }, { id: 'sport', label: 'Fitness' },
    { id: 'outdoors', label: 'Outdoors' }, { id: 'toys', label: 'Toys' }, { id: 'games', label: 'Games night' }
  ];
  // Who usually means which ages, when no age is picked.
  var WHO_AGES = { mum: 'ao', dad: 'ao', partner: 'a', grandparent: 'o', colleague: 'a', friend: 'ta', sibling: 'jta', child: 'kcjt' };

  // A fixed pick: same answers, same ideas. Returns up to 9 ideas, at least 6 where the list allows.
  function pick(opts) {
    opts = opts || {};
    var budget = Number(opts.budget) || 30;
    var age = opts.age || '';
    var who = opts.who || 'any';
    var wants = opts.interests || [];
    var ages = age || WHO_AGES[who] || '';
    var xmas = xmasTime(opts.now || new Date());
    var scored = [];
    for (var n = 0; n < IDEAS.length; n++) {
      var g = IDEAS[n];
      if (g.band > budget) continue;               // over budget
      if (!xmas && XMAS.test(g.q)) continue;       // out of season
      if (g.min && g.min > budget) continue;
      var ageOk = !ages;
      for (var a = 0; a < ages.length; a++) if (g.ages.indexOf(ages.charAt(a)) >= 0) ageOk = true;
      if (!ageOk) continue;                        // never suggest a toddler toy to a teenager
      var s = 0;
      for (var w = 0; w < wants.length; w++) if (g.i.indexOf(wants[w]) >= 0) s += 10;
      if (g.who && who !== 'any') s += g.who.indexOf(who) >= 0 ? 4 : -2;
      // Prefer ideas that use the budget well rather than the cheapest stocking filler.
      s += budget >= 30 ? g.band / budget * 3 : 0;
      if (g.band * 4 < budget) s -= 5;           // a £10 stocking filler is a poor fit for £50
      if (g.band === budget) s += 1;
      scored.push({ g: g, s: s, n: n });
    }
    scored.sort(function (x, y) { return y.s - x.s || x.n - y.n; });
    var out = [];
    for (var k = 0; k < scored.length && out.length < 9; k++) {
      // With interests picked, fill with matches first; then top up so there are at least six.
      if (wants.length && scored[k].s < 10 && out.length >= 6) break;
      out.push({ q: scored[k].g.q, label: scored[k].g.label, budget: budget, interests: scored[k].g.i.slice() });
    }
    return out;
  }

  root.ShrewdGifts = { pick: pick, IDEAS: IDEAS, AGES: AGES, WHO: WHO, BUDGETS: BUDGETS, INTERESTS: INTERESTS };
})(typeof window !== 'undefined' ? window : this);
