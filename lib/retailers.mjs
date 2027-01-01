// The allow-list. In the UK an offer is only ever shown if its final link lands on one of these
// domains. Anything else (marketplaces, drop-shippers, unknown shops) is dropped.
// Edit this list to add or remove retailers: [display name, ...domains].

const LIST = [
  // General and department stores
  ['Amazon UK', 'amazon.co.uk'],
  ['Argos', 'argos.co.uk'],
  ['John Lewis', 'johnlewis.com'],
  ['Marks & Spencer', 'marksandspencer.com'],
  ['Very', 'very.co.uk'],
  ['Littlewoods', 'littlewoods.com'],
  ['Next', 'next.co.uk'],
  ['Selfridges', 'selfridges.com'],
  ['Harrods', 'harrods.com'],
  ['Harvey Nichols', 'harveynichols.com'],
  ['Fenwick', 'fenwick.co.uk'],
  ['Liberty', 'libertylondon.com'],
  ['House of Fraser', 'houseoffraser.co.uk'],
  ['Flannels', 'flannels.com'],
  ['Costco UK', 'costco.co.uk'],
  ['QVC UK', 'qvcuk.com'],
  ['Freemans', 'freemans.com'],
  ['BrandAlley', 'brandalley.co.uk'],
  ['Secret Sales', 'secretsales.com'],
  ['TK Maxx', 'tkmaxx.com'],
  // Supermarkets
  ['Tesco', 'tesco.com'],
  ["Sainsbury's", 'sainsburys.co.uk'],
  ['Asda', 'asda.com'],
  ['Morrisons', 'morrisons.com'],
  ['Waitrose', 'waitrose.com'],
  ['Ocado', 'ocado.com'],
  ['Iceland', 'iceland.co.uk'],
  // Electricals and technology
  ['Currys', 'currys.co.uk'],
  ['AO', 'ao.com'],
  ['Apple', 'apple.com'],
  ['Samsung', 'samsung.com'],
  ['Dyson', 'dyson.co.uk'],
  ['SharkNinja', 'sharkninja.co.uk', 'ninjakitchen.co.uk', 'sharkclean.co.uk'], // the maker's shop: the two old addresses are moving to the first
  ['Richer Sounds', 'richersounds.com'],
  ['Appliances Direct', 'appliancesdirect.co.uk'],
  ['Laptops Direct', 'laptopsdirect.co.uk'],
  ['Hughes', 'hughes.co.uk'],
  ['Electrical Discount UK', 'electricaldiscountuk.co.uk'],
  ['Marks Electrical', 'markselectrical.co.uk'],
  ['Box', 'box.co.uk'],
  ['Ebuyer', 'ebuyer.com'],
  ['Scan', 'scan.co.uk'],
  ['Overclockers UK', 'overclockers.co.uk'],
  ['CCL Computers', 'cclonline.com'],
  ['Dell', 'dell.com'],
  ['HP', 'hp.com'],
  ['Lenovo', 'lenovo.com'],
  ['Microsoft', 'microsoft.com'],
  ['Sony', 'sony.co.uk'],
  ['Bose', 'bose.co.uk'],
  ['Sonos', 'sonos.com'],
  ['Google Store', 'store.google.com'],
  ['EE', 'ee.co.uk'],
  ['O2', 'o2.co.uk'],
  ['Vodafone', 'vodafone.co.uk'],
  ['Three', 'three.co.uk'],
  ['BT Shop', 'shop.bt.com'],
  ['Jessops', 'jessops.com'],
  ['Wex Photo Video', 'wexphotovideo.com'],
  ['Park Cameras', 'parkcameras.com'],
  ['Game', 'game.co.uk'],
  ['Nintendo', 'nintendo.com', 'nintendo.co.uk'],
  ['PlayStation Direct', 'direct.playstation.com'],
  ['ShopTo', 'shopto.net'],
  ['The Game Collection', 'thegamecollection.net'],
  ['HMV', 'hmv.com'],
  // Beauty, fragrance and health
  ['Boots', 'boots.com'],
  ['Superdrug', 'superdrug.com'],
  ['Lookfantastic', 'lookfantastic.com'],
  ['Cult Beauty', 'cultbeauty.co.uk', 'cultbeauty.com'],
  ['Space NK', 'spacenk.com'],
  ['Sephora UK', 'sephora.co.uk'],
  ['The Perfume Shop', 'theperfumeshop.com'],
  ['The Fragrance Shop', 'thefragranceshop.co.uk'],
  ['Escentual', 'escentual.com'],
  ['Allbeauty', 'allbeauty.com'],
  ['Fragrance Direct', 'fragrancedirect.co.uk'],
  ['Notino', 'notino.co.uk'],
  ['Beauty Bay', 'beautybay.com'],
  ['Charlotte Tilbury', 'charlottetilbury.com'],
  ['Tom Ford Beauty', 'tomfordbeauty.co.uk'],
  ['Jo Malone London', 'jomalone.co.uk'],
  ['The Body Shop', 'thebodyshop.com'],
  ['Lush', 'lush.com'],
  ['Holland & Barrett', 'hollandandbarrett.com'],
  ['LloydsPharmacy', 'lloydspharmacy.com'],
  ['Chemist Direct', 'chemistdirect.co.uk'],
  ['Pharmacy2U', 'pharmacy2u.co.uk'],
  ['Myprotein', 'myprotein.com'],
  // Fashion, footwear and sport
  ['ASOS', 'asos.com'],
  ['Zalando', 'zalando.co.uk'],
  ['JD Sports', 'jdsports.co.uk'],
  ['Sports Direct', 'sportsdirect.com'],
  ['Nike', 'nike.com'],
  ['adidas', 'adidas.co.uk'],
  ['New Balance', 'newbalance.co.uk'],
  ['Schuh', 'schuh.co.uk'],
  ['Office', 'office.co.uk'],
  ['Clarks', 'clarks.com', 'clarks.co.uk'],
  ['Dr. Martens', 'drmartens.com'],
  ['Footasylum', 'footasylum.com'],
  ['size?', 'size.co.uk'],
  ['END.', 'endclothing.com'],
  ['Uniqlo', 'uniqlo.com'],
  ['H&M', 'hm.com'],
  ['Zara', 'zara.com'],
  ['Levi\'s', 'levi.com'],
  ['The North Face', 'thenorthface.co.uk'],
  ['UGG', 'ugg.com'],
  ['Crocs', 'crocs.co.uk'],
  ['Birkenstock', 'birkenstock.com'],
  ['Decathlon', 'decathlon.co.uk'],
  ['Go Outdoors', 'gooutdoors.co.uk'],
  ['Cotswold Outdoor', 'cotswoldoutdoor.com'],
  ['Blacks', 'blacks.co.uk'],
  ['Mountain Warehouse', 'mountainwarehouse.com'],
  ['Evans Cycles', 'evanscycles.com'],
  ['Goldsmiths', 'goldsmiths.co.uk'],
  ['Ernest Jones', 'ernestjones.co.uk'],
  ['H.Samuel', 'hsamuel.co.uk'],
  ['Beaverbrooks', 'beaverbrooks.co.uk'],
  ['Pandora', 'pandora.net'],
  // Home, DIY and garden
  ['B&Q', 'diy.com'],
  ['Screwfix', 'screwfix.com'],
  ['Toolstation', 'toolstation.com'],
  ['Wickes', 'wickes.co.uk'],
  ['Homebase', 'homebase.co.uk'],
  ['Halfords', 'halfords.com'],
  ['Dunelm', 'dunelm.com'],
  ['IKEA', 'ikea.com'],
  ['The Range', 'therange.co.uk'],
  ['Wayfair', 'wayfair.co.uk'],
  ['Robert Dyas', 'robertdyas.co.uk'],
  ['Lakeland', 'lakeland.co.uk'],
  ['Wilko', 'wilko.com'],
  ['B&M', 'bmstores.co.uk'],
  ['Habitat', 'habitat.co.uk'],
  ['Dreams', 'dreams.co.uk'],
  ['Simba', 'simbasleep.com'],
  ['Emma', 'emma-sleep.co.uk'],
  ['Le Creuset', 'lecreuset.co.uk'],
  ['SodaStream', 'sodastream.co.uk'],
  ['Nespresso', 'nespresso.com'],
  ['Yankee Candle', 'yankeecandle.co.uk'],
  // Toys, books, stationery, pets
  ['Smyths Toys', 'smythstoys.com'],
  ['The Entertainer', 'thetoyshop.com'],
  ['LEGO', 'lego.com'],
  ['Hamleys', 'hamleys.com'],
  ['Waterstones', 'waterstones.com'],
  ['WHSmith', 'whsmith.co.uk'],
  ["Blackwell's", 'blackwells.co.uk'],
  ['Ryman', 'ryman.co.uk'],
  ['Pets at Home', 'petsathome.com'],
  ['Zooplus', 'zooplus.co.uk'],
  ['Jollyes', 'jollyes.co.uk'],
  ['Viovet', 'viovet.co.uk'],
  // More department, fashion and lifestyle
  ['Debenhams', 'debenhams.com'],
  ['Boden', 'boden.co.uk'],
  ['FatFace', 'fatface.com'],
  ['White Stuff', 'whitestuff.com'],
  ['Joules', 'joules.com'],
  ['Seasalt Cornwall', 'seasaltcornwall.com'],
  ['Barbour', 'barbour.com'],
  ['Hobbs', 'hobbs.com'],
  ['Phase Eight', 'phase-eight.com'],
  ['Mango', 'mango.com'],
  ['COS', 'cos.com'],
  ['Arket', 'arket.com'],
  ['& Other Stories', 'stories.com'],
  ['River Island', 'riverisland.com'],
  ['New Look', 'newlook.com'],
  ['Primark', 'primark.com'],
  ['George at Asda', 'direct.asda.com'],
  ['Matalan', 'matalan.co.uk'],
  ['Lululemon', 'lululemon.co.uk'],
  ['Gymshark', 'gymshark.com'],
  ['Sweaty Betty', 'sweatybetty.com'],
  ['Puma', 'puma.com'],
  ['Reebok', 'reebok.co.uk'],
  ['ASICS', 'asics.com'],
  ['Vans', 'vans.co.uk'],
  ['Timberland', 'timberland.co.uk'],
  ['Skechers', 'skechers.co.uk'],
  ['Kurt Geiger', 'kurtgeiger.com'],
  ['Russell & Bromley', 'russellandbromley.co.uk'],
  ['Mr Porter', 'mrporter.com'],
  ['Net-a-Porter', 'net-a-porter.com'],
  ['Farfetch', 'farfetch.com'],
  ['John Lewis', 'johnlewis.co.uk'],
  ['Watches of Switzerland', 'watches-of-switzerland.co.uk'],
  ['Mappin & Webb', 'mappinandwebb.com'],
  ['Fraser Hart', 'fraserhart.co.uk'],
  ['Swarovski', 'swarovski.com'],
  ['Monica Vinader', 'monicavinader.com'],
  ['Accessorize', 'accessorize.com'],
  ['Radley', 'radley.co.uk'],
  ['Mulberry', 'mulberry.com'],
  ['Samsonite', 'samsonite.co.uk'],
  ['Antler', 'antler.co.uk'],
  ['Specsavers', 'specsavers.co.uk'],
  ['Sunglass Hut', 'sunglasshut.com'],
  ['Vision Express', 'visionexpress.com'],
  // Sport, fitness and outdoors
  ['Fanatics', 'fanatics.co.uk', 'fanatics.com'],
  ['Kitbag', 'kitbag.com'],
  ['Pro:Direct', 'prodirectsport.com', 'prodirectsoccer.com'],
  ['Lovell Soccer', 'lovellsoccer.co.uk'],
  ['Wiggle', 'wiggle.com', 'wiggle.co.uk'],
  ['Sigma Sports', 'sigmasports.com'],
  ['Tredz', 'tredz.co.uk'],
  ['Merlin Cycles', 'merlincycles.com'],
  ['Sportsshoes.com', 'sportsshoes.com'],
  ['Runners Need', 'runnersneed.com'],
  ['Snow+Rock', 'snowandrock.com'],
  ['Ellis Brigham', 'ellis-brigham.com'],
  ['Alpinetrek', 'alpinetrek.co.uk'],
  ['Tennis Nuts', 'tennisnuts.com'],
  ['Golf Support', 'golfsupport.com'],
  ['American Golf', 'americangolf.co.uk'],
  ['Fitness Superstore', 'fitness-superstore.co.uk'],
  ['Mirafit', 'mirafit.co.uk'],
  ['Bulk', 'bulk.com'],
  ['Protein Works', 'theproteinworks.com'],
  // Music, hobbies, crafts and collectables
  ['Gear4music', 'gear4music.com'],
  ['Andertons', 'andertons.co.uk'],
  ['GAK', 'gak.co.uk'],
  ['PMT', 'pmtonline.co.uk'],
  ['Dawsons', 'dawsons.co.uk'],
  ['Musicroom', 'musicroom.com'],
  ['Sheet Music Direct', 'sheetmusicdirect.com'],
  ['Hobbycraft', 'hobbycraft.co.uk'],
  ['Cass Art', 'cassart.co.uk'],
  ['Jackson\'s Art', 'jacksonsart.com'],
  ['Great Art', 'greatart.co.uk'],
  ['Wool Warehouse', 'woolwarehouse.co.uk'],
  ['Lovecrafts', 'lovecrafts.com'],
  ['Hornby', 'hornby.com', 'uk.hornby.com'],
  ['Games Workshop', 'games-workshop.com'],
  ['Wayland Games', 'waylandgames.co.uk'],
  ['Element Games', 'elementgames.co.uk'],
  ['Magic Madhouse', 'magicmadhouse.co.uk'],
  ['Chaos Cards', 'chaoscards.co.uk'],
  ['Total Cards', 'totalcards.net'],
  ['Zatu Games', 'board-game.co.uk'],
  ['Firestorm Games', 'firestormgames.co.uk'],
  ['Topps', 'topps.com', 'uk.topps.com'],
  ['Pokemon Center', 'pokemoncenter.com'],
  ['Forbidden Planet', 'forbiddenplanet.com'],
  ['Zavvi', 'zavvi.com'],
  ['IWOOT', 'iwantoneofthose.com'],
  ['Menkind', 'menkind.co.uk'],
  ['Prezzybox', 'prezzybox.com'],
  ['Moonpig', 'moonpig.com'],
  ['Funky Pigeon', 'funkypigeon.com'],
  ['Cult Pens', 'cultpens.com'],
  ['Pen Heaven', 'penheaven.co.uk'],
  // Books
  ['Foyles', 'foyles.co.uk'],
  ['Wordery', 'wordery.com'],
  ['Bookshop.org', 'uk.bookshop.org'],
  ['The Works', 'theworks.co.uk'],
  ['Hive', 'hive.co.uk'],
  // Office and business
  ['Viking', 'viking-direct.co.uk'],
  ['Cartridge People', 'cartridgepeople.com'],
  ['Stinkyink', 'stinkyink.com'],
  ['Printerland', 'printerland.co.uk'],
  ['Posturite', 'posturite.co.uk'],
  ['Rapid Online', 'rapidonline.com'],
  ['RS Components', 'uk.rs-online.com'],
  ['Farnell', 'uk.farnell.com'],
  ['CPC', 'cpc.farnell.com'],
  ['The Pi Hut', 'thepihut.com'],
  ['Pimoroni', 'shop.pimoroni.com'],
  ['Novatech', 'novatech.co.uk'],
  ['Currys Business', 'business.currys.co.uk'],
  ['Mobile Fun', 'mobilefun.co.uk'],
  ['Bang & Olufsen', 'bang-olufsen.com'],
  ['Sevenoaks Sound and Vision', 'sevenoakssoundandvision.co.uk'],
  ['Peter Tyson', 'petertyson.co.uk'],
  ['Garmin', 'garmin.com'],
  ['Fitbit', 'fitbit.com'],
  ['OnePlus', 'oneplus.com'],
  ['Xiaomi', 'mi.com'],
  ['Logitech', 'logitech.com', 'logitechg.com'],
  ['Razer', 'razer.com'],
  ['Corsair', 'corsair.com'],
  ['Philips', 'philips.co.uk'],
  ['Braun', 'braun.co.uk'],
  ['Oral-B', 'oralb.co.uk'],
  ['Remington', 'remington.co.uk'],
  ['BaByliss', 'babyliss.co.uk'],
  ['ghd', 'ghdhair.com'],
  ['Kenwood', 'kenwoodworld.com'],
  ['KitchenAid', 'kitchenaid.co.uk'],
  ['Sage', 'sageappliances.com'],
  ['De\'Longhi', 'delonghi.com'],
  ['Breville', 'breville.co.uk'],
  ['Russell Hobbs', 'russellhobbs.co.uk'],
  ['Tefal', 'tefal.co.uk'],
  ['Tower', 'towerhousewares.co.uk'],
  ['Salter', 'salter.com'],
  ['Morphy Richards', 'morphyrichards.co.uk'],
  ['Henry', 'numatic.co.uk'],
  ['Vax', 'vax.co.uk'],
  ['Hoover', 'hoover.co.uk'],
  ['Bosch', 'bosch-home.co.uk'],
  ['Karcher', 'kaercher.com'],
  ['Hozelock', 'hozelock.com'],
  ['Weber', 'weber.com'],
  ['Ooni', 'ooni.com'],
  // Home, garden and furniture
  ['Furniture Village', 'furniturevillage.co.uk'],
  ['DFS', 'dfs.co.uk'],
  ['Oak Furnitureland', 'oakfurnitureland.co.uk'],
  ['Made.com', 'made.com'],
  ['Loaf', 'loaf.com'],
  ['Heal\'s', 'heals.com'],
  ['The White Company', 'thewhitecompany.com'],
  ['Cox & Cox', 'coxandcox.co.uk'],
  ['Oliver Bonas', 'oliverbonas.com'],
  ['Sophie Allport', 'sophieallport.com'],
  ['Emma Bridgewater', 'emmabridgewater.co.uk'],
  ['Denby', 'denby.co.uk'],
  ['Joseph Joseph', 'josephjoseph.com'],
  ['ProCook', 'procook.co.uk'],
  ['Kitchen Craft', 'kitchencraft.co.uk'],
  ['Silentnight', 'silentnight.co.uk'],
  ['Bensons for Beds', 'bensonsforbeds.co.uk'],
  ['Mattress Online', 'mattressonline.co.uk'],
  ['Otty', 'otty.com'],
  ['Crocus', 'crocus.co.uk'],
  ['Hillier', 'hillier.co.uk'],
  ['Thompson & Morgan', 'thompson-morgan.com'],
  ['Suttons', 'suttons.co.uk'],
  ['Primrose', 'primrose.co.uk'],
  ['Garden Trading', 'gardentrading.co.uk'],
  ['Notcutts', 'notcutts.co.uk'],
  ['Dobbies', 'dobbies.com'],
  ['Travis Perkins', 'travisperkins.co.uk'],
  ['Machine Mart', 'machinemart.co.uk'],
  ['Tooled-Up', 'tooled-up.com'],
  ['ITS', 'its.co.uk'],
  ['Anglia Tool Centre', 'angliatoolcentre.co.uk'],
  ['Plumbworld', 'plumbworld.co.uk'],
  ['Victorian Plumbing', 'victorianplumbing.co.uk'],
  ['Pagazzi', 'pagazzi.com'],
  ['Lights4fun', 'lights4fun.co.uk'],
  // Baby and children
  ['Mamas & Papas', 'mamasandpapas.com'],
  ['Mothercare', 'mothercare.com'],
  ['Kiddies Kingdom', 'kiddies-kingdom.com'],
  ['JoJo Maman Bebe', 'jojomamanbebe.co.uk'],
  ['Natural Baby Shower', 'naturalbabyshower.co.uk'],
  ['Early Learning Centre', 'elc.co.uk'],
  ['Toys R Us', 'toysrus.co.uk'],
  ['Jellycat', 'jellycat.com'],
  // Groceries, drink and health
  ['Majestic', 'majestic.co.uk'],
  ['Laithwaites', 'laithwaites.co.uk'],
  ['The Whisky Exchange', 'thewhiskyexchange.com'],
  ['Master of Malt', 'masterofmalt.com'],
  ['Hotel Chocolat', 'hotelchocolat.com'],
  ['Thorntons', 'thorntons.co.uk'],
  ['Whittard', 'whittard.co.uk'],
  ['Healf', 'healf.com'],
  ['Look Incredible', 'lookincredible.co.uk'],
  ['Beauty Expert', 'beautyexpert.com'],
  ['SkinStore', 'skinstore.com'],
  ['Medino', 'medino.com'],
  ['Well Pharmacy', 'well.co.uk'],
  ['Kiko Milano', 'kikocosmetics.com'],
  ['MAC', 'maccosmetics.co.uk'],
  ['Clinique', 'clinique.co.uk'],
  ['Estee Lauder', 'esteelauder.co.uk'],
  ['Elemis', 'elemis.com'],
  ['Liz Earle', 'lizearle.com'],
  ['Neal\'s Yard Remedies', 'nealsyardremedies.com'],
  ['Molton Brown', 'moltonbrown.co.uk'],
  ['Penhaligon\'s', 'penhaligons.com'],
  ['Creed', 'creedfragrances.co.uk'],
  ['Diptyque', 'diptyqueparis.com'],
  ['Le Labo', 'lelabofragrances.com'],
  ['Byredo', 'byredo.com'],
  ['Dior', 'dior.com'],
  ['Chanel', 'chanel.com'],
  ['YSL Beauty', 'yslbeauty.co.uk'],
  ['Lancome', 'lancome.co.uk'],
  ['Giorgio Armani Beauty', 'armanibeauty.co.uk'],
  ['Rituals', 'rituals.com'],
  ['L\'Occitane', 'loccitane.com'],
  // Joined on Awin (affiliate partners). Listed by hand so their prices can show; the
  // daily Awin sync adds newly approved shops too (see addPartnerShops below).
  ['TV Cables', 'tvcables.co.uk'],
  ['Fitness Options', 'fitnessoptions.co.uk'],
  ['Great Magazines', 'greatmagazines.co.uk'],
  ['Sport and Leisure UK', 'sportandleisureuk.com'],
  ['Baker Ross', 'bakerross.co.uk'],
  ['Simply LED', 'simplyled.co.uk'],
  ['The Towel Shop', 'thetowelshop.co.uk'],
  ['Lights4Living', 'lights4living.com'],
  ['Simply Supplements', 'simplysupplements.co.uk'],
  ['Weird Fish', 'weirdfish.co.uk'],
  ['Tweeks Cycles', 'tweekscycles.com'],
  ['Leisure Lakes Bikes', 'leisurelakesbikes.com'],
  ['Flower Station', 'flowerstation.co.uk'],
  ['Lights.co.uk', 'lights.co.uk'],
  ['Discount Golf Store', 'discountgolfstore.co.uk'],
  ['Farah', 'farah.co.uk'],
  ['Original Penguin', 'originalpenguin.co.uk'],
  ['Aosom', 'aosom.co.uk'],
  ['Cut Plastic Sheeting', 'cutplasticsheeting.co.uk'],
  ['Geek Crate', 'geekcrate.co.uk'],
  ['Craft Buddy', 'craftbuddyshop.com'],
  ['Geepas', 'geepas.co.uk'],
  ['Kokoso', 'kokoso.co.uk'],
  ['My Tool Shed', 'mytoolshed.co.uk'],
  ['eFans', 'efans.co.uk'],
  ['Bookshop.org', 'uk.bookshop.org'],
  ['iHerb', 'iherb.com'],
  ['Social Stories Club', 'socialstoriesclub.com'],
  ['Dexam', 'dexam.co.uk'],
  ['PC Hub', 'pchub.uk'],
  ['Art Discount', 'artdiscount.co.uk'],
  ['EXG Pro', 'exgpro.com'],
  ['Elixir Garden Supplies', 'elixirgardensupplies.co.uk'],
  ['ESR', 'esrtech.com'],
  // Added 1 January 2027, when shops not on this list stopped being shown at all.
  ['Fear of God', 'fearofgod.com'],
  ['Mainline Menswear', 'mainlinemenswear.co.uk'],
  ['Cruise', 'cruisefashion.com'],
  ['Scotts', 'scottsmenswear.com'],
  ['SSENSE', 'ssense.com'],
  ['Mytheresa', 'mytheresa.com'],
  ['Represent', 'representclo.com'],
  ['Stone Island', 'stoneisland.com'],
  ['Moncler', 'moncler.com'],
  ['Canada Goose', 'canadagoose.com'],
  ['Arc\'teryx', 'arcteryx.com'],
  ['Hugo Boss', 'hugoboss.com'],
  ['Lacoste', 'lacoste.com'],
  ['Fred Perry', 'fredperry.com'],
  ['Tommy Hilfiger', 'tommy.com'],
  ['Carhartt WIP', 'carhartt-wip.com'],
  ['Superdry', 'superdry.com'],
  ['AllSaints', 'allsaints.com'],
  ['Reiss', 'reiss.com'],
  ['Converse', 'converse.com'],
  ['Under Armour', 'underarmour.co.uk'],
  ['Jacamo', 'jacamo.co.uk'],
  ['Simply Be', 'simplybe.co.uk'],
  ['Cotton Traders', 'cottontraders.com'],
  ['Shoe Zone', 'shoezone.com'],
  ['Deichmann', 'deichmann.com'],
  ['Hotter', 'hotter.com'],
  ['Patagonia', 'patagonia.com'],
  ['Berghaus', 'berghaus.com'],
  ['Trespass', 'trespass.com'],
  ['Regatta', 'regatta.com'],
  ['Craghoppers', 'craghoppers.com'],
  ['Newitts', 'newitts.com'],
  ['Scottsdale Golf', 'scottsdalegolf.co.uk'],
  ['Powertool World', 'powertoolworld.co.uk'],
  ['Axminster Tools', 'axminstertools.com'],
  ['First Class Watches', 'firstclasswatches.co.uk'],
  ['Watch Shop', 'watchshop.com'],
  ['Online4baby', 'online4baby.com'],
  ['Harts of Stur', 'hartsofstur.com'],
  ['giffgaff', 'giffgaff.com'],
];

// Never shown, even when they look verified: open marketplaces where anyone can sell,
// overseas drop-shippers, and price-comparison sites (they are not the seller).
const BLOCKED = [
  'ebay.', 'onbuy.com', 'fruugo', 'grandado', 'aliexpress', 'alibaba', 'temu.', 'wish.com', 'shein.',
  'ubuy', 'u-buy', 'joom.', 'desertcart', 'banggood', 'dhgate', 'lightinthebox', 'cdiscount', 'etsy.',
  'depop.', 'vinted.', 'gumtree.', 'facebook.', 'instagram.', 'tiktok.', 'shopee', 'lazada', 'jumia',
  'shopping.co.uk', 'findthedeal', 'bigshopper', 'comparor', 'pricehunter', 'pricemachine', 'shoparize',
  'redbrain', 'idealo', 'pricerunner', 'pricespy', 'kelkoo', 'shopmania', 'shoppingdeal', 'awin1.com',
  'google.', 'bing.com', 'msn.com', 'yahoo.', 'pricegrabber', 'shopzilla', 'twenga', 'billiger', 'ciao.',
  'latestdeals', 'hotukdeals', 'vouchercodes', 'topcashback', 'quidco', 'skimresources', 'go.redirectingat',
  'amazon.com', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'walmart.', 'target.com', 'bestbuy.',
  'newegg.', 'sinsay', 'romwe',
  // Never added, even if they approve us on an affiliate network.
  'thetinylux', // its address was only registered in February 2025: too new to vouch for
  'gadcet', 'fansjerseyhub', 'g2a.', 'kinguin', 'eneba.', 'gamivo', 'mmoga', 'k4g.', 'hrkgame', 'cdkeys', 'instant-gaming', 'allkeyshop', 'gamesdeal', 'g2play', 'driffle', 'yuplay', 'zaful', 'cupshe', 'patpat', 'yesstyle', 'tomtop', 'gearbest', 'miniinthebox',
];

export const RETAILERS = LIST.map(([name, ...domains]) => ({ name, domains }));

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/&amp;|&/g, 'and')
    .replace(/\b(uk|gb|ltd|limited|partners|online|official|store|shop)\b/g, ' ')
    .replace(/\.(co\.uk|com|net)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '');

const BY_NAME = new Map(RETAILERS.map((r) => [norm(r.name), r]));

// Shops approved on an affiliate network since this list was written (from the daily
// Awin sync). Blocked shops are never added, whoever approves them.
const partners = new Map(); // host -> { name, domains }
export function addPartnerShops(list) {
  partners.clear();
  for (const { host, name } of list || []) {
    const h = String(host || '').toLowerCase().replace(/^www\./, '');
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || isBlocked('https://' + h + '/')) continue;
    partners.set(h, { name: String(name || h).replace(/\s+(UK|GB)$/i, '').slice(0, 40), domains: [h], partner: true });
  }
  return partners.size;
}

export function retailerForUrl(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  if (isBlocked(url)) return null;
  for (const r of RETAILERS) {
    if (r.domains.some((d) => host === d || host.endsWith('.' + d))) return r;
  }
  for (const [h, r] of partners) if (host === h || host.endsWith('.' + h)) return r;
  return null;
}

// Outside the UK, the big shops of other countries (Amazon's local sites, Walmart, Target,
// Best Buy...) are proper shops, not to be blocked; marketplaces and comparison sites still are.
const LOCAL_SHOPS_ABROAD = new Set(['amazon.com', 'amazon.de', 'amazon.fr', 'amazon.it', 'amazon.es', 'walmart.', 'target.com', 'bestbuy.', 'newegg.', 'cdiscount']);
export function isBlockedAbroad(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return true; }
  return BLOCKED.some((b) => !LOCAL_SHOPS_ABROAD.has(b) && host.includes(b));
}

export function isBlocked(url) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return true; }
  return BLOCKED.some((b) => host.includes(b));
}

const tidyName = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Decides whether an offer may be shown, and how its seller is described.
//   established: on our hand-checked list of UK retailers.
//   verified:    not on the list, but the search engine's advertiser scheme has verified
//                the seller's identity and lists it as located in the United Kingdom.
// Anything else, and anything on the blocked list, is never shown.
export function classifySeller(url, { seller, advertiser } = {}, { allowVerified = true } = {}) {
  const known = retailerForUrl(url);
  if (known) return { name: known.name, tier: 'established', key: known.name };
  if (!allowVerified || isBlocked(url)) return null;
  if (!advertiser || !advertiser.verified) return null;
  if (!/^(united kingdom|uk|great britain|england|scotland|wales|northern ireland)$/i.test(tidyName(advertiser.location))) return null;
  let host;
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
  const name = tidyName(seller) && !/[0-9a-f]{6,}/i.test(seller) ? tidyName(seller) : host;
  return { name, tier: 'verified', key: host, company: tidyName(advertiser.name) || null };
}

// Used only to decide which products are worth a closer look; the link check above is
// what actually decides whether an offer is shown.
export function retailerForName(name) {
  const n = norm(name);
  if (!n) return null;
  return BY_NAME.get(n) || null;
}

// A shop's site for companies only (business.currys.co.uk): prices there leave out VAT or
// need a trade account, so they are never compared.
export const isTradeSite = (url) => /^https?:\/\/(business|trade|b2b)\./i.test(String(url || ''));

// Only real shops. In the UK an offer is shown only when its link lands on a shop on the
// list above, or one approved on our affiliate network. Anything else is left out, however
// good it looks: on 1 January 2027 a search for "essential tracksuit" showed a scam shop
// that had got in because its address ended in .uk. Used on results saved before this rule
// too. Returns null when nothing is left, so the search is done again.
export function onlyRealShops(result) {
  if (!result || !Array.isArray(result.groups)) return result;
  if (result.country && result.country !== 'GB') return result; // no hand-checked list abroad
  const real = (o) => Boolean(o && o.url && retailerForUrl(o.url));
  const also = result.alsoAt || [];
  if (result.groups.every((g) => g.offers.every(real)) && also.every(real)) return result;
  const groups = result.groups.map((g) => ({ ...g, offers: g.offers.filter(real) })).filter((g) => g.offers.length);
  const alsoAt = also.filter(real);
  if (!groups.length && !alsoAt.length) return null;
  return { ...result, groups, ...(result.alsoAt ? { alsoAt } : {}) };
}

// Abroad there is no hand-checked list, so the commonest kind of fake is caught by its name:
// an address made of the brand plus a selling word ("essentialshoodie.com",
// "nike-outlet-sale.com"). The brand's own address (nike.com) is fine.
const SELLING = /(hoodies?|tracksuits?|clothing|clothes|apparel|wear|outlets?|sales?|shop|store|official|cheap|discounts?|deals?|jackets?|coats?|shoes|sneakers?|trainers?|online|hub|original|world|merch|uk|usa|us|eu|canada|australia)/;
export function fakeLooking(url, brandName) {
  let host;
  try { host = new URL(url).hostname.toLowerCase().replace(/^(www|shop|store)\./, ''); } catch { return true; }
  const label = host.split('.').slice(0, -1).join('').replace(/[^a-z0-9]/g, '');
  const words = String(brandName || '').toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
  if (!words.length) return false;
  const names = [words.join(''), ...words.filter((w) => w.length >= 5).flatMap((w) => [w, w.replace(/s$/, '')])].filter((n) => n.length >= 4);
  const hit = names.filter((n) => label.includes(n)).sort((a, b) => b.length - a.length)[0];
  if (!hit || label === hit || label === hit + 's') return false;
  return SELLING.test(label.replace(hit, ''));
}
