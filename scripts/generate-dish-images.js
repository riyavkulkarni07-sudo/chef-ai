// scripts/generate-dish-images.js
// Run once: node scripts/generate-dish-images.js
// Needs in .env: EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY

require('dotenv/config');
const fs    = require('fs');
const path  = require('path');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL         = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const OPENAI_API_KEY       = process.env.OPENAI_API_KEY;
const BUCKET               = 'dish-images';
const OUTPUT_JSON          = path.resolve(__dirname, '../src/data/dishImages.json');
const RATE_LIMIT_MS        = 2000;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !OPENAI_API_KEY) {
  console.error('Missing env vars. Need: EXPO_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

const DISH_PROMPTS = {
  // ── INDIAN ──────────────────────────────────────────────────────────────────
  butter_chicken:         'Overhead food photography of butter chicken in a dark copper karahi, rich orange-red tomato cream sauce, garnished with cream swirl and fresh coriander, dark stone surface, moody restaurant lighting, 4k',
  dal_makhani:            'Overhead food photography of dal makhani in a black cast iron pot, creamy black lentils with a butter swirl, garnished with cream and coriander, dark textured surface, warm dim lighting',
  biryani:                'Overhead food photography of chicken biryani in a dark clay handi, saffron-golden basmati rice, caramelised onions, mint leaves, dark surface, dramatic side lighting',
  palak_paneer:           'Overhead food photography of palak paneer in a dark bowl, vibrant green spinach gravy with white paneer cubes, dollop of cream, dark stone surface, soft moody lighting',
  chole_bhature:          'Overhead food photography of chole bhature, dark spiced chickpea curry alongside golden puffed bhatura bread, sliced onion and green chili garnish, rustic dark wooden surface',
  masala_dosa:            'Overhead food photography of masala dosa, thin golden crispy crepe filled with spiced potato, served with sambar and coconut chutney in small bowls, dark slate surface',
  chicken_tikka_masala:   'Overhead food photography of chicken tikka masala, charred chicken pieces in vibrant orange-red sauce, garnished with cream and fresh coriander, dark copper bowl, dim restaurant lighting',
  samosa:                 'Overhead food photography of golden fried samosas on dark slate, crispy pastry with flaky layers, one broken open showing potato filling, small green chutney dip',
  rogan_josh:             'Overhead food photography of rogan josh, slow-braised lamb in deep red Kashmiri sauce, aromatic spices visible, dark clay pot, rustic dark stone surface',
  pani_puri:              'Overhead food photography of pani puri, crispy round puris in a dark plate, small bowls of green mint water and tamarind chutney, dark textured surface, vibrant colors',
  aloo_gobi:              'Overhead food photography of aloo gobi in a dark iron kadai, golden cauliflower and potato tumbled with turmeric and whole spices, fresh coriander garnish, dark stone surface',
  aloo_paratha:           'Overhead food photography of aloo paratha on a dark tawa, golden-brown whole wheat flatbread stuffed with spiced potato, knob of white butter melting on top, small bowls of pickle and curd, dark surface',
  biryani_veg:            'Overhead food photography of vegetable biryani in a dark clay pot, saffron-tinted basmati rice with seasonal vegetables, fried onions and mint leaves, dark surface, dramatic lighting',
  butter_naan:            'Overhead food photography of butter naan on dark cast iron, golden soft flatbread with char blisters, pools of melted butter and fresh coriander, dark stone surface, warm light',
  chicken_korma:          'Overhead food photography of chicken korma in a dark ceramic bowl, ivory-gold cashew and yogurt sauce, tender chicken pieces, saffron strands, rose petals, dark marble surface',
  dal_tadka:              'Overhead food photography of dal tadka in a dark bowl, yellow lentils with golden tadka of cumin, dried red chili and ghee swirled on top, fresh coriander, dark surface',
  dhokla:                 'Overhead food photography of dhokla on a dark plate, soft yellow steamed chickpea-flour squares, tempering of mustard seeds and curry leaves glistening on top, dark stone surface',
  fish_curry_kerala:      'Overhead food photography of Kerala fish curry in a dark clay pot, golden coconut milk broth with red chili-stained turmeric sauce, fish pieces, curry leaves, dark surface',
  gulab_jamun:            'Overhead food photography of gulab jamun in a dark copper bowl, golden-brown milk solid spheres soaked in rose-cardamom sugar syrup, saffron strands garnish',
  kadai_paneer:           'Overhead food photography of kadai paneer in a dark iron kadai, vibrant orange-red bell pepper and tomato gravy, thick paneer cubes, whole spices, fresh coriander, dark stone',
  kulfi:                  'Overhead food photography of kulfi on a dark slate, frozen milk ice cream on a stick, pistachio and saffron studded surface, one cut open showing dense creamy interior, dark surface',
  malai_kofta:            'Overhead food photography of malai kofta in a dark bowl, golden paneer and potato dumplings in creamy ivory sauce, cashew garnish, saffron swirl, dark stone surface',
  mango_lassi:            'Overhead food photography of mango lassi in a dark clay kulhad, thick golden-yellow mango yogurt drink, saffron strands, crushed pistachio, dark stone surface',
  masala_chai:            'Overhead food photography of masala chai in a dark clay kulhad cup, golden spiced milk tea, steam rising, crushed cardamom and ginger visible, dark stone surface',
  matcha_latte:           'Overhead food photography of iced matcha latte in a clear glass on dark slate, vibrant green matcha layered over milk, ice cubes, dark background, minimal Japanese aesthetic',
  pav_bhaji:              'Overhead food photography of pav bhaji on dark plate, vibrant orange-red mashed vegetable curry topped with butter, alongside golden toasted pav buns, chopped onion and lemon, dark surface',
  poha:                   'Overhead food photography of poha in a dark bowl, golden flattened rice with mustard seeds, curry leaves, onion, turmeric, topped with sev and fresh coriander, dark stone surface',
  prawn_curry:            'Overhead food photography of Goan prawn curry in a dark clay pot, coconut milk-based deep orange curry, whole prawns with heads, curry leaves, dark surface, dramatic lighting',
  rajma_chawal:           'Overhead food photography of rajma chawal, dark red kidney bean curry in a deep bowl alongside steamed white basmati rice, butter swirl, fresh coriander, dark stone surface',
  rasmalai:               'Overhead food photography of rasmalai in a dark bowl, soft white paneer discs soaked in chilled saffron-cardamom milk, pistachio shavings, rose petals, dark surface',
  tandoori_chicken:       'Overhead food photography of tandoori chicken on dark slate, charred red-orange marinated chicken pieces, char marks, sliced onion rings, lemon wedge, dark surface, dramatic lighting',
  vada_pav:               'Overhead food photography of vada pav on dark paper, golden spiced potato fritter in a soft white bun, green and tamarind chutney smeared, dark street-food surface',
  paneer_butter_masala:   'Overhead food photography of paneer butter masala in a dark copper bowl, silky orange tomato-cream sauce, white paneer cubes, cream swirl and coriander garnish, dark stone',

  // ── ITALIAN ─────────────────────────────────────────────────────────────────
  pasta_carbonara:        'Overhead food photography of spaghetti carbonara, silky egg and pecorino sauce, guanciale pieces, black pepper, twirled elegantly in a white pasta bowl on dark marble',
  risotto:                'Overhead food photography of porcini mushroom risotto, creamy golden-brown arborio rice, sauteed mushrooms, parmesan shavings, truffle oil drizzle, dark stone surface, warm lighting',
  pizza_margherita:       'Overhead food photography of Neapolitan pizza margherita on dark slate, charred leopard-spotted crust, vibrant tomato sauce, fresh buffalo mozzarella, whole basil leaves',
  lasagna:                'Overhead food photography of lasagna bolognese in a dark ceramic baking dish, cross-section showing layered pasta, rich meat ragu, bechamel, golden bubbling top',
  tiramisu:               'Overhead food photography of tiramisu in a dark glass dish, cocoa-dusted top, mascarpone cream visible at the edge, espresso-soaked ladyfinger layers, dark marble surface',
  cacio_e_pepe:           'Overhead food photography of cacio e pepe in a dark pasta bowl, glossy strands of tonnarelli coated in pecorino-black pepper cream, extra black pepper crust on top, dark marble',
  arancini:               'Overhead food photography of arancini on dark slate, golden deep-fried risotto balls with crispy crust, one broken open showing saffron rice and melted mozzarella center, marinara dip',
  bruschetta:             'Overhead food photography of bruschetta on dark slate, thick grilled sourdough slices, diced ripe tomato, garlic, fresh basil, extra virgin olive oil sheen, dark stone surface',
  focaccia:               'Overhead food photography of rosemary focaccia on dark parchment, dimpled golden surface glistening with olive oil, whole rosemary sprigs, flaky sea salt, dark surface',
  fettuccine_alfredo:     'Overhead food photography of fettuccine alfredo in a dark pasta bowl, wide ribbons of pasta in glossy butter and parmesan cream sauce, extra parmesan snow, black pepper, dark marble',
  gnocchi:                'Overhead food photography of potato gnocchi in a dark bowl, pillowy dumplings in sage brown butter sauce, parmesan shavings, golden sage leaves, dark stone surface',
  penne_arrabbiata:       'Overhead food photography of penne arrabbiata in a dark bowl, penne in fiery red tomato and chili sauce, whole chili, fresh parsley, parmesan, dark marble surface',
  pesto_pasta:            'Overhead food photography of trofie pesto in a dark pasta bowl, twisted pasta coated in vibrant emerald basil pesto, green beans, potato slices, pine nuts, parmesan, dark surface',
  ravioli:                'Overhead food photography of ricotta and spinach ravioli in a dark bowl, large folded pasta parcels in sage brown butter, crispy sage leaves, parmesan, dark marble surface',
  tiramisu_cups:          'Overhead food photography of tiramisu in individual dark ceramic cups, layered espresso-soaked ladyfingers and mascarpone cream, heavy cocoa dusting, dark surface',
  caprese_salad:          'Overhead food photography of caprese salad on dark slate, alternating slices of buffalo mozzarella and heirloom tomatoes, fresh basil leaves, aged balsamic reduction, sea salt flakes',
  panna_cotta:            'Overhead food photography of panna cotta in a dark ceramic cup, set ivory vanilla cream, vivid red berry coulis pooled on top, fresh raspberries, dark stone surface',
  gelato:                 'Overhead food photography of artisan gelato scoops in a dark ceramic cup, pistachio and dark chocolate scoops, textured surface, pistachio crumbs, dark stone',
  minestrone:             'Overhead food photography of minestrone in a dark ceramic bowl, rich tomato vegetable broth, cannellini beans, zucchini, pasta, fresh parsley, dark surface, rustic Italian aesthetic',

  // ── CHINESE ─────────────────────────────────────────────────────────────────
  kung_pao_chicken:       'Overhead food photography of kung pao chicken in a dark wok, glossy sauce coating chicken and peanuts, dried red chilies and scallions, dark stone surface, dramatic lighting',
  dim_sum_har_gow:        'Overhead food photography of har gow shrimp dumplings in a bamboo steamer, translucent pleated skin showing pink shrimp filling, dark wooden surface, steam visible',
  fried_rice:             'Overhead food photography of egg fried rice in a dark wok, golden rice with egg strands, scallions, dark soy-caramelised bits, dark stone surface, high-heat wok hei aesthetic',
  mapo_tofu:              'Overhead food photography of mapo tofu in a dark clay pot, silken tofu in deep red doubanjiang sauce, ground pork, Sichuan peppercorn, scallion garnish, dark surface',
  spring_rolls:           'Overhead food photography of crispy spring rolls on dark slate, golden fried rolls with visible flaky layers, one broken open showing vegetable filling, small dipping sauce bowl',
  beef_broccoli:          'Overhead food photography of beef and broccoli in a dark wok, tender sliced beef and bright green broccoli florets in glossy dark oyster sauce, sesame seeds, dark surface',
  char_siu:               'Overhead food photography of Cantonese char siu pork on dark slate, lacquered red-caramel barbecue pork slices with charred edges, honey glaze sheen, scallion garnish',
  chow_mein:              'Overhead food photography of chow mein in a dark wok, crispy-edged noodles with bean sprouts, bok choy and char siu pork, wok-tossed dark soy glaze, dark surface',
  dan_dan_noodles:        'Overhead food photography of dan dan noodles in a dark bowl, wheat noodles in spicy Sichuan sesame sauce, minced pork, chili oil pool, crushed peanuts, scallions, dark surface',
  drunken_noodles:        'Overhead food photography of pad kee mao in a dark wok, wide rice noodles in dark basil-chili sauce, holy basil leaves, Thai chilies, dark stone surface',
  hot_pot:                'Overhead food photography of Chinese hot pot, dark divided pot with milky bone broth and fiery red mala broth, surrounded by raw thinly sliced beef, vegetables, tofu, dark table',
  peking_duck:            'Overhead food photography of Peking duck on dark slate, carved lacquered crispy-skin duck, thin pancakes, sliced scallions, cucumber, hoisin sauce, dark surface',
  red_braised_pork:       'Overhead food photography of hong shao rou in a dark clay pot, cubed pork belly in deep amber braising liquid, glossy caramel glaze, star anise visible, dark surface',
  scallion_pancakes:      'Overhead food photography of scallion pancakes on dark slate, golden layered pan-fried flatbread, visible scallion layers, crispy blistered edges, dipping sauce bowl, dark surface',
  sichuan_dry_pot:        'Overhead food photography of Sichuan dry pot in a dark wok, dry-fried meat and vegetables coated in numbing chili and Sichuan peppercorn sauce, dried chilies, dark surface',
  sweet_sour_pork:        'Overhead food photography of sweet and sour pork in a dark bowl, golden crispy pork pieces in glossy red-orange sauce, pineapple chunks, bell pepper, dark stone surface',
  wonton_soup:            'Overhead food photography of wonton soup in a dark ceramic bowl, pork and shrimp wontons in clear amber broth, scallion rings, sesame oil sheen, dark surface',
  xiao_long_bao:          'Overhead food photography of xiao long bao in a bamboo steamer, pleated Shanghai soup dumplings, one bitten open revealing soupy pork filling, black vinegar dip, dark surface',

  // ── JAPANESE ────────────────────────────────────────────────────────────────
  ramen:                  'Overhead food photography of tonkotsu ramen in a dark ceramic bowl, creamy milky broth, chashu pork slices, soft-boiled marinated egg halved, nori, scallions, dark surface',
  sushi_rolls:            'Overhead food photography of assorted sushi rolls on dark slate, dragon roll with avocado scales, spicy tuna roll, California roll, wasabi and pickled ginger, dramatic lighting',
  tempura:                'Overhead food photography of prawn tempura on dark slate, ultra-light airy batter, golden colour, shiso leaf, grated daikon radish, small dipping sauce bowl, clean Japanese aesthetic',
  miso_soup:              'Overhead food photography of miso soup in a dark lacquer bowl, golden amber broth, silken tofu cubes, wakame seaweed, scallion rings, dark wooden tray, minimalist Japanese aesthetic',
  okonomiyaki:            'Overhead food photography of Osaka okonomiyaki on dark cast iron, golden savory pancake, zigzag Japanese mayo and okonomiyaki sauce, bonito flakes, pickled ginger',
  japanese_curry:         'Overhead food photography of Japanese curry in a dark ceramic bowl, thick golden-brown roux-based curry, chicken and potato chunks, steamed white rice, fukujinzuke pickles, dark surface',
  katsu_curry:            'Overhead food photography of katsu curry on a dark plate, golden panko-crusted pork cutlet sliced to reveal tender interior, golden Japanese curry sauce, steamed rice, dark surface',
  katsudon:               'Overhead food photography of katsudon in a dark lacquer donburi bowl, soft egg-draped pork katsu over steamed rice, dashi-glazed onions, mitsuba, dark surface',
  gyudon:                 'Overhead food photography of gyudon in a dark donburi bowl, thin-sliced simmered beef and caramelised onions over steamed rice, soft-boiled egg, pickled ginger, dark surface',
  mochi_ice_cream:        'Overhead food photography of mochi ice cream on dark slate, pastel-coloured rice cake balls dusted with potato starch, one cut open showing ice cream filling, dark surface',
  omurice:                'Overhead food photography of omurice on a dark plate, golden soft-folded omelette over ketchup fried rice, ketchup drizzle on top, parsley garnish, dark surface',
  onigiri:                'Overhead food photography of onigiri on dark slate, triangular rice balls wrapped in nori, sesame seeds, one unwrapped showing salmon filling, pickled plum garnish, dark surface',
  soba_noodles:           'Overhead food photography of cold zaru soba on dark bamboo tray, thin buckwheat noodles, dipping broth in dark ceramic cup, wasabi and scallions, minimalist Japanese aesthetic',
  takoyaki:               'Overhead food photography of takoyaki on dark cast iron plate, golden round octopus balls, okonomiyaki sauce zigzag, Japanese mayo, bonito flakes waving, aonori, dark surface',
  tonkatsu:               'Overhead food photography of tonkatsu on dark slate, thick panko-crumbed pork cutlet sliced diagonally showing juicy interior, shredded cabbage, tonkatsu sauce, dark surface',
  udon:                   'Overhead food photography of kitsune udon in a dark ceramic bowl, thick white udon noodles in clear dashi broth, golden fried tofu skin, scallions, fish cake, dark surface',
  yakisoba:               'Overhead food photography of yakisoba on dark cast iron, stir-fried wheat noodles in sweet Worcestershire-based sauce, pork slices, cabbage, pickled ginger, aonori, dark surface',

  // ── KOREAN ──────────────────────────────────────────────────────────────────
  bibimbap:               'Overhead food photography of bibimbap in a dark dolsot stone pot, colorful arrangement of namul vegetables, crispy rice, raw egg yolk center, gochujang sauce on the side',
  korean_fried_chicken:   'Overhead food photography of yangnyeom Korean fried chicken on dark slate, double-fried pieces with glossy sweet-spicy red glaze, sesame seeds, sliced scallions, pickled radish',
  kimchi_jjigae:          'Overhead food photography of kimchi jjigae in a dark earthenware pot, bubbling deep red kimchi stew, pork belly slices, silken tofu, scallion garnish',
  bulgogi:                'Overhead food photography of bulgogi on dark cast iron grill, thin-sliced soy-marinated beef caramelised with sesame and scallions, sesame seeds, dark surface, dramatic grill lighting',
  dakgalbi:               'Overhead food photography of dakgalbi in a dark cast iron pan, stir-fried spicy gochujang chicken with cabbage, tteok rice cakes, scallions, dramatic red-orange color, dark surface',
  galbi:                  'Overhead food photography of galbi on dark slate, char-grilled flanken-cut beef short ribs, caramelised soy-sesame marinade, dark grill marks, scallion and sesame garnish',
  gimbap:                 'Overhead food photography of gimbap on dark slate, sliced Korean rice rolls, cross-section showing colorful fillings of egg, spinach, carrot and crab stick, sesame oil sheen',
  japchae:                'Overhead food photography of japchae in a dark bowl, glossy sweet potato glass noodles with stir-fried beef, colorful julienned vegetables, sesame seeds, dark stone surface',
  kimchi_fried_rice:      'Overhead food photography of kimchi fried rice in a dark cast iron pan, golden fried rice with red kimchi bits, fried egg on top with runny yolk, scallions, sesame seeds, dark surface',
  samgyeopsal:            'Overhead food photography of samgyeopsal on dark cast iron grill, thick pork belly slices sizzling, golden char, lettuce wraps, garlic slices, ssamjang dipping sauce, dark surface',
  budae_jjigae:           'Overhead food photography of budae jjigae in a dark pot, army stew with kimchi, Spam slices, ramen noodles, baked beans, rice cakes in spicy red broth, dark surface',
  hotteok:                'Overhead food photography of hotteok on dark plate, golden Korean sweet pancakes, one torn open revealing molten brown sugar, cinnamon and walnut filling, dark surface',
  sundubu_jjigae:         'Overhead food photography of sundubu jjigae in a dark earthenware pot, bubbling spicy red broth, silken soft tofu broken into pieces, clams, raw egg cracked in center, dark surface',
  tteokbokki:             'Overhead food photography of tteokbokki in a dark cast iron pan, chewy cylindrical rice cakes in glossy red gochujang sauce, fish cakes, scallions, sesame seeds, dark surface',

  // ── THAI ────────────────────────────────────────────────────────────────────
  pad_thai:               'Overhead food photography of pad thai in a dark wok, rice noodles with tamarind glaze, prawns, egg, bean sprouts, crushed peanuts, lime wedge, scallions, dark surface',
  green_curry:            'Overhead food photography of Thai green curry in a dark ceramic bowl, coconut milk broth with green herbs, chicken pieces, Thai basil leaves, sliced chilies, dark surface',
  tom_yum:                'Overhead food photography of tom yum goong in a dark clay pot, clear spicy-sour broth, whole prawns, mushrooms, lemongrass stalks, kaffir lime leaves, chili rings',
  mango_sticky_rice:      'Overhead food photography of mango sticky rice on dark ceramic plate, white glutinous rice with coconut sauce, fresh ripe mango slices fanned out, sesame seeds garnish',
  massaman_curry:         'Overhead food photography of massaman curry in a dark ceramic bowl, rich golden-brown coconut curry with tender beef chunks, potato, roasted peanuts, cinnamon stick, dark surface',
  pad_see_ew:             'Overhead food photography of pad see ew in a dark wok, wide rice noodles with dark soy sauce, Chinese broccoli, egg, tender chicken strips, wok-charred edges, dark surface',
  papaya_salad:           'Overhead food photography of som tam green papaya salad in a dark bowl, shredded green papaya, tomatoes, dried shrimp, peanuts, lime, chilies, dark stone surface, vibrant colors',
  pineapple_fried_rice:   'Overhead food photography of Thai pineapple fried rice served in a carved pineapple half, golden jasmine rice with shrimp, cashews, raisins, pineapple chunks, curry powder, dark surface',
  red_curry_thai:         'Overhead food photography of Thai red curry in a dark ceramic bowl, rich coconut milk and red chili paste broth, duck pieces, lychees, Thai basil, kaffir lime, dark surface',
  satay_chicken:          'Overhead food photography of chicken satay on dark slate, grilled skewers of golden-charred marinated chicken, rich peanut dipping sauce in dark bowl, cucumber relish, dark surface',
  thai_basil_chicken:     'Overhead food photography of pad krapow gai in a dark wok, stir-fried minced chicken in bold basil-chili sauce, fried egg on top with crispy edges, jasmine rice, dark surface',
  thai_fried_bananas:     'Overhead food photography of Thai fried bananas on dark slate, golden crispy battered banana slices, caramelised exterior, sesame seeds, coconut ice cream scoop, dark surface',
  thai_iced_tea:          'Overhead food photography of Thai iced tea in a clear glass on dark slate, vibrant orange tea layered with condensed milk cream, ice cubes, dark background',
  tom_kha_gai:            'Overhead food photography of tom kha gai in a dark clay pot, creamy coconut milk broth, chicken slices, galangal rounds, lemongrass, kaffir lime leaves, mushrooms, dark surface',
  lemongrass_chicken_vn:  'Overhead food photography of Vietnamese lemongrass chicken in a dark clay pot, golden-brown stir-fried chicken with lemongrass, chili and scallions, dark stone surface',

  // ── VIETNAMESE ──────────────────────────────────────────────────────────────
  pho:                    'Overhead food photography of beef pho in a dark ceramic bowl, clear amber bone broth, thin raw beef slices, rice noodles, bean sprouts, Thai basil, lime, jalapeño, dark surface',
  banh_mi:                'Overhead food photography of banh mi on dark slate, golden-crusted Vietnamese baguette sliced open, char siu pork, pâté, pickled daikon and carrot, jalapeño, coriander, dark surface',
  fresh_spring_rolls_vn:  'Overhead food photography of Vietnamese fresh spring rolls on dark slate, translucent rice paper wrappers showing shrimp, herbs and vermicelli inside, peanut dipping sauce, dark surface',
  bun_bo_hue:             'Overhead food photography of bun bo Hue in a dark bowl, spicy lemongrass beef broth, round rice noodles, sliced pork, beef shank, banana blossom, crispy shallots, dark surface',
  bun_cha:                'Overhead food photography of bun cha on dark table, grilled pork patties and belly in light dipping broth, side of cold rice vermicelli, fresh herbs, dark rustic surface',
  com_tam:                'Overhead food photography of com tam on a dark plate, broken rice topped with grilled pork chop, shredded pork skin, steamed egg meatloaf, pickled vegetables, dark surface',
  caramel_pork_vn:        'Overhead food photography of Vietnamese caramel braised pork in a dark clay pot, tender pork belly in amber caramel and fish sauce sauce, boiled egg, dark surface',
  vietnamese_coffee:      'Overhead food photography of Vietnamese ca phe sua da in a clear glass on dark slate, dark drip coffee layered over condensed milk, ice cubes, dark background',

  // ── MEXICAN ─────────────────────────────────────────────────────────────────
  tacos_al_pastor:        'Overhead food photography of tacos al pastor on dark stone, corn tortillas with charred achiote pork, fresh pineapple chunks, diced onion, cilantro, lime wedges',
  guacamole:              'Overhead food photography of chunky guacamole in a dark molcajete mortar, fresh avocado, diced tomato, onion, cilantro, lime, dark stone surface',
  enchiladas:             'Overhead food photography of red enchiladas in a dark baking dish, rolled corn tortillas in deep red guajillo sauce, cotija cheese crumbled on top, fresh cream drizzle',
  tamales:                'Overhead food photography of tamales in corn husks on dark wooden surface, one unwrapped showing masa dough and red chile pork filling, steam visible',
  burritos:               'Overhead food photography of a burrito on dark slate, large flour tortilla wrap cut diagonally, cross-section showing carne asada, beans, rice, cheese, sour cream, salsa, dark surface',
  chilaquiles:            'Overhead food photography of chilaquiles rojos in a dark ceramic dish, crispy tortilla chips soaked in vibrant red salsa, crema drizzle, cotija cheese, fried egg, onion, cilantro',
  churros:                'Overhead food photography of churros on dark slate, golden ridged fried dough sticks, dusted with cinnamon sugar, small dark bowl of rich chocolate dipping sauce, dark surface',
  elote:                  'Overhead food photography of elote on dark slate, grilled Mexican street corn on the cob, slathered with mayonnaise, cotija cheese, chili powder, lime, dark surface',
  fajitas:                'Overhead food photography of sizzling fajitas in a dark cast iron skillet, strips of charred steak and colourful bell peppers, steam rising, lime wedge, flour tortillas alongside, dark surface',
  mole_poblano:           'Overhead food photography of mole poblano in a dark ceramic dish, dark mahogany-brown mole sauce over turkey pieces, sesame seeds, chocolate sheen, dark stone surface',
  nachos:                 'Overhead food photography of loaded nachos on dark slate, piled tortilla chips, melted cheese pull, jalapeños, pico de gallo, sour cream, guacamole, dark surface',
  pozole:                 'Overhead food photography of red pozole in a dark clay bowl, rich hominy corn stew with pulled pork in deep red guajillo broth, shredded cabbage, radish, oregano, lime, dark surface',
  quesadilla:             'Overhead food photography of quesadilla on dark slate, golden toasted flour tortilla, one half lifted showing melted cheese and char-grilled chicken inside, salsa verde dip, dark surface',
  birria_tacos:           'Overhead food photography of birria tacos on dark slate, red chili-braised beef in crunchy corn tortillas, consommé dipping broth in dark cup, onion, cilantro, lime, dark surface',
  birria_mexican_rice:    'Overhead food photography of birria with Mexican red rice in a dark bowl, tender braised beef on saffron-red rice, consommé, pickled onion, cilantro, dark surface',
  tres_leches:            'Overhead food photography of tres leches cake on a dark plate, white sponge cake soaked in three milks, whipped cream topping, cinnamon dusting, maraschino cherry, dark surface',

  // ── MIDDLE EASTERN ──────────────────────────────────────────────────────────
  hummus:                 'Overhead food photography of hummus in a dark ceramic bowl, ultra-smooth surface, olive oil pool, paprika dusting, whole chickpeas, fresh parsley, dark stone surface',
  falafel:                'Overhead food photography of falafel on dark slate, crispy dark exterior, cross-section showing bright green herb interior, tahini sauce, dark surface',
  shawarma:               'Overhead food photography of chicken shawarma wrap on dark surface, cross-section showing spiced chicken, pickles, tomato, toum garlic sauce, flatbread layers',
  lamb_kebab:             'Overhead food photography of lamb kofta kebabs on dark stone, charcoal-grilled elongated kebabs with visible spice crust, pomegranate seeds, fresh herbs, charred marks',
  shakshuka:              'Overhead food photography of shakshuka in a dark cast iron pan, eggs poached in vibrant spiced tomato sauce, feta crumbles, fresh parsley, crusty bread alongside, dark surface',
  baba_ganoush:           'Overhead food photography of baba ganoush in a dark ceramic bowl, smoky charred eggplant dip, tahini swirl, olive oil pool, pomegranate seeds, parsley, dark stone surface',
  baklava:                'Overhead food photography of baklava on dark slate, golden diamond-cut phyllo pastry with pistachio filling, honey syrup glaze, whole pistachios, dark surface',
  fattoush:               'Overhead food photography of fattoush salad in a dark ceramic bowl, crispy pita chips, cucumber, tomato, radish, purslane, pomegranate seeds, sumac dressing, dark surface',
  kunafa:                 'Overhead food photography of kunafa in a dark round tray, golden shredded pastry over stretchy white cheese, sugar syrup poured, crushed pistachio topping, dark surface',
  lentil_soup_me:         'Overhead food photography of Middle Eastern red lentil soup in a dark ceramic bowl, smooth golden-orange blended lentils, cumin-spiced butter drizzle, lemon wedge, dark surface',
  mujadara:               'Overhead food photography of mujadara in a dark bowl, spiced lentils and rice topped with deeply caramelised crispy onions, fresh parsley, lemon wedge, dark stone surface',
  stuffed_grape_leaves:   'Overhead food photography of stuffed grape leaves on dark slate, dark green rolled dolmades, cross-section showing herbed rice filling, lemon slices, yogurt dip, dark surface',
  beef_shawarma_bowl:     'Overhead food photography of beef shawarma bowl on dark slate, spiced beef slices over saffron rice, hummus, Israeli salad, tahini drizzle, pickled turnip, dark surface',
  adana_kebab:            'Overhead food photography of Adana kebab on dark slate, spicy flat ground lamb kebabs on skewers, char marks, charcoal smoke aesthetic, sumac onions, parsley, flatbread',
  iskender_kebab:         'Overhead food photography of Iskender kebab in a dark ceramic plate, sliced doner lamb over torn pide bread, rich tomato sauce, brown butter poured tableside, cold yogurt, dark surface',
  lahmacun:               'Overhead food photography of lahmacun on dark slate, thin crispy Turkish flatbread with spiced minced lamb topping, fresh parsley, lemon wedge, dark surface',
  menemen:                'Overhead food photography of menemen in a dark copper pan, scrambled eggs with diced tomatoes, green peppers, white cheese crumbles, dark surface',
  pide:                   'Overhead food photography of Turkish pide on dark slate, boat-shaped flatbread with spiced ground lamb and egg filling, golden crust, dark surface',
  turkish_eggs:           'Overhead food photography of cilbir Turkish eggs in a dark ceramic bowl, poached eggs over thick garlicky yogurt, vibrant Aleppo chili butter drizzle, dill, dark surface',
  turkish_lentil_soup:    'Overhead food photography of Turkish mercimek corbasi in a dark bowl, smooth red lentil soup, paprika butter swirl, dried mint, lemon wedge, flatbread alongside, dark surface',
  tzatziki:               'Overhead food photography of tzatziki in a dark ceramic bowl, thick strained yogurt with cucumber ribbons, garlic, dill, drizzle of olive oil, dark stone surface',
  kunefe_tr:              'Overhead food photography of kunefe in a dark copper plate, golden crispy shredded kadayif pastry, stretchy white cheese center, sugar syrup, crushed pistachio, dark surface',

  // ── GREEK / MEDITERRANEAN ────────────────────────────────────────────────────
  greek_salad:            'Overhead food photography of Greek horiatiki salad in a dark ceramic bowl, chunky cucumber, tomato, kalamata olives, block of feta cheese, dried oregano, dark surface',
  paella:                 'Overhead food photography of seafood paella in a large dark paella pan, saffron-golden rice, whole prawns, mussels, squid, lemon wedges, fresh parsley, rustic surface',
  moussaka:               'Overhead food photography of moussaka in a dark ceramic baking dish, cross-section showing layers of spiced lamb, eggplant and golden bechamel crust, dark surface',
  spanakopita:            'Overhead food photography of spanakopita on dark slate, golden flaky phyllo triangles, one broken open showing bright green spinach and feta filling, dark stone surface',
  avgolemono:             'Overhead food photography of avgolemono soup in a dark ceramic bowl, silky lemon-egg chicken broth, rice and shredded chicken, lemon slices, fresh dill, dark surface',
  greek_lemon_potatoes:   'Overhead food photography of Greek lemon potatoes in a dark roasting dish, golden roasted potato wedges glazed in lemon and olive oil, dried oregano, dark surface',
  keftedes:               'Overhead food photography of keftedes on dark slate, golden Greek meatballs with herbed crust, tzatziki dipping sauce, lemon wedge, fresh mint, dark stone surface',
  nicoise_salad:          'Overhead food photography of salad Niçoise in a dark plate, seared tuna, green beans, boiled egg halves, olives, tomatoes, anchovy, Dijon vinaigrette, dark surface',
  pastitsio:              'Overhead food photography of pastitsio in a dark ceramic baking dish, Greek baked pasta with spiced beef ragu and thick creamy bechamel crust, cross-section visible',
  saganaki:               'Overhead food photography of flaming saganaki on dark slate, golden pan-fried halloumi or graviera cheese, char marks, dramatic flame moment frozen, lemon wedge, dark surface',
  spanish_tortilla:       'Overhead food photography of Spanish tortilla in a dark skillet, thick golden potato and egg omelette, cross-section showing layers, dark surface',
  patatas_bravas:         'Overhead food photography of patatas bravas on dark slate, golden crispy potato cubes, vibrant smoky paprika tomato sauce, aioli drizzle, fresh parsley, dark stone surface',
  gazpacho:               'Overhead food photography of gazpacho in a dark ceramic bowl, smooth vibrant red chilled tomato soup, cucumber and pepper garnish, croutons, olive oil swirl, dark surface',
  gambas_al_ajillo:       'Overhead food photography of gambas al ajillo in a dark cazuela, whole prawns sizzling in olive oil, garlic slices, dried chili, fresh parsley, crusty bread alongside',

  // ── FRENCH ──────────────────────────────────────────────────────────────────
  beef_bourguignon:       'Overhead food photography of boeuf bourguignon in a dark Dutch oven, slow-braised beef in deep burgundy wine sauce, pearl onions, mushrooms, herbs',
  french_onion_soup:      'Overhead food photography of French onion soup in a dark ceramic crock, golden caramelised onion broth, crouton topped with bubbling melted gruyere cheese',
  crepes:                 'Overhead food photography of French crepes on dark slate, paper-thin folded crepes with golden-lace edges, one filled with lemon curd, one with dark chocolate, powdered sugar dusting',
  croissant:              'Overhead food photography of a golden French croissant on dark slate, flaky honeycomb laminated layers visible in cross-section, warm butter glistening, morning light aesthetic',
  coq_au_vin:             'Overhead food photography of coq au vin in a dark Dutch oven, chicken thighs braised in red wine, pearl onions, mushrooms, lardons, glossy dark sauce, fresh thyme, dark surface',
  duck_confit:            'Overhead food photography of duck confit on dark slate, golden crispy-skinned duck leg, rendered fat sheen, lentils du Puy alongside, fresh thyme, dark surface',
  quiche_lorraine:        'Overhead food photography of quiche Lorraine in a dark ceramic tart dish, golden pastry crust, silky custard with bacon lardons and gruyere, cross-section showing layers',
  ratatouille:            'Overhead food photography of ratatouille in a dark baking dish, perfectly overlapping thinly sliced zucchini, eggplant, tomato and capsicum, olive oil sheen, herbes de Provence',
  creme_brulee:           'Overhead food photography of crème brûlée in a dark ceramic ramekin, perfectly caramelised amber sugar crust cracked with spoon, vanilla bean cream below, dark surface',
  macarons:               'Overhead food photography of French macarons on dark slate, pastel pink, pistachio green and chocolate brown shells, perfect feet on each, smooth ganache filling, dark surface',
  lemon_tart:             'Overhead food photography of tarte au citron in a dark ceramic tart ring, smooth vivid yellow lemon curd filling, toasted meringue peaks, lemon zest, dark stone surface',
  fruit_tart:             'Overhead food photography of French fruit tart in a dark tart tin, golden pastry cream in buttery shell, glazed seasonal berries and fruit arranged in pattern, dark surface',
  brioche:                'Overhead food photography of brioche on dark slate, golden enriched bread with glossy egg-wash crust, torn open showing pillowy yellow crumb, butter alongside',
  souffle:                'Overhead food photography of chocolate soufflé in a dark ceramic ramekin, dramatically risen above rim, dusted with powdered sugar, spoon cracking through the top, dark surface',

  // ── AMERICAN / BRITISH ──────────────────────────────────────────────────────
  smash_burger:           'Overhead close-up food photography of a smash burger on dark parchment, two ultra-thin smashed patties with crispy lacy edges, melted American cheese, special sauce, sesame bun',
  mac_and_cheese:         'Overhead food photography of mac and cheese in a dark cast iron skillet, ultra-creamy triple-cheese sauce coating elbow pasta, golden breadcrumb crust, dark surface',
  bbq_ribs:               'Overhead food photography of BBQ baby back ribs on dark wooden board, glossy lacquered glaze, caramelised bark, cross-section showing pink smoke ring, fresh herbs',
  clam_chowder:           'Overhead food photography of New England clam chowder in a dark ceramic bowl, thick creamy white broth, clam pieces, potato chunks, bacon bits, oyster crackers on top',
  chocolate_chip_cookies: 'Overhead food photography of thick chewy chocolate chip cookies on dark parchment, golden-brown with pools of melted dark chocolate, sea salt flakes, one broken open',
  buffalo_wings:          'Overhead food photography of buffalo wings on dark slate, glossy bright orange cayenne butter sauce coating crispy wings, celery sticks, blue cheese dipping sauce, dark surface',
  fish_and_chips:         'Overhead food photography of fish and chips on dark paper, golden beer-battered cod fillet, thick-cut chips, mushy peas, tartar sauce, lemon wedge, malt vinegar bottle',
  pulled_pork_sandwich:   'Overhead food photography of pulled pork sandwich on dark slate, brioche bun loaded with slow-smoked pulled pork, coleslaw, BBQ sauce drip, pickle chips, dark surface',
  southern_fried_chicken: 'Overhead food photography of southern fried chicken on dark paper, golden seasoned crispy crust, cross-section showing juicy white meat, honey drizzle, dark surface',
  grilled_cheese:         'Overhead food photography of grilled cheese sandwich on dark slate, golden toasted sourdough, melted cheese pull visible, butter-crisped edges, one sliced diagonally, dark surface',
  bangers_and_mash:       'Overhead food photography of bangers and mash in a dark plate, thick pork sausages over creamy mashed potato, rich onion gravy poured over, fresh parsley, dark surface',
  full_english:           'Overhead food photography of full English breakfast on a dark plate, bacon rashers, fried egg, pork sausages, baked beans, grilled tomato, black pudding, buttered toast, dark surface',
  shepherds_pie:          'Overhead food photography of shepherd\'s pie in a dark ceramic dish, cross-section showing lamb mince ragu base, golden piped mashed potato crust, browned on top, dark surface',
  sticky_toffee_pudding:  'Overhead food photography of sticky toffee pudding in a dark ceramic dish, dark date sponge cake drenched in rich toffee sauce, vanilla ice cream melting alongside, dark surface',
  yorkshire_pudding:      'Overhead food photography of Yorkshire puddings on dark slate, dramatically risen golden hollow batter puffs, beef dripping sheen, dark rustic wooden surface',
  beef_patties:           'Overhead food photography of Jamaican beef patties on dark slate, golden flaky yellow pastry, one broken open showing spiced ground beef filling, dark surface',
  philly_cheesesteak:     'Overhead food photography of Philly cheesesteak on dark paper, hoagie roll loaded with shaved ribeye, Cheez Whiz pour, sautéed onions and peppers, dark surface',
  loaded_fries:           'Overhead food photography of loaded fries in a dark cast iron, thick-cut fries piled high, melted cheese sauce, bacon bits, jalapeños, sour cream, scallions, dark surface',

  // ── BREAKFAST & BRUNCH ──────────────────────────────────────────────────────
  eggs_benedict:          'Overhead food photography of eggs benedict on dark slate, toasted English muffin, Canadian bacon, perfectly poached egg with runny yolk, hollandaise sauce, fresh chives',
  avocado_toast:          'Overhead food photography of avocado toast on dark slate, thick sourdough bread, smashed avocado, heirloom cherry tomatoes, microgreens, chili flakes, sea salt, lemon zest',
  fluffy_pancakes:        'Overhead food photography of Japanese fluffy soufflé pancakes on dark plate, dramatically thick jiggly stacks, maple syrup pour, powdered sugar, pat of butter, fresh berries',
  french_toast:           'Overhead food photography of French toast on dark plate, thick brioche slices golden-crusted, caramelised, maple syrup drizzle, powdered sugar, fresh berries, dark surface',
  waffles:                'Overhead food photography of Belgian waffles on dark slate, deep golden waffle grid, fresh strawberries, whipped cream, maple syrup drizzle, dark surface',
  belgian_waffles_br:     'Overhead food photography of Belgian waffles on dark slate, thick crispy golden waffles, powdered sugar, fresh strawberries and whipped cream, dark stone surface',
  breakfast_burrito:      'Overhead food photography of breakfast burrito on dark parchment, large flour tortilla wrap, cross-section showing scrambled eggs, chorizo, cheese, salsa, hash brown inside',
  breakfast_sandwich:     'Overhead food photography of breakfast sandwich on dark slate, toasted English muffin, fried egg with set yolk, crispy bacon, melted cheddar, sriracha mayo, dark surface',
  full_english:           'Overhead food photography of full English breakfast on a dark plate, bacon rashers, fried egg, sausages, baked beans, grilled tomato, black pudding, buttered toast, dark surface',
  hash_browns:            'Overhead food photography of hash browns on dark slate, golden shredded potato cakes crispy on both sides, flaky sea salt, ketchup dip, dark surface',
  oatmeal_bowl:           'Overhead food photography of overnight oats in a dark ceramic bowl, creamy oat base, sliced banana, fresh blueberries, honey drizzle, toasted granola, dark surface',
  scrambled_eggs_toast:   'Overhead food photography of scrambled eggs on toast on dark slate, thick creamy soft scrambled eggs on sourdough, chives, cracked black pepper, butter sheen, dark surface',
  greek_yogurt_bowl:      'Overhead food photography of Greek yogurt bowl in a dark ceramic, thick creamy white yogurt, honey pour, seasonal berries, toasted granola, dark stone surface',

  // ── BAKED GOODS & DESSERTS ───────────────────────────────────────────────────
  chocolate_lava_cake:    'Overhead food photography of chocolate lava cake on dark plate, dark chocolate molten cake with a spoon breaking it open revealing flowing liquid center, vanilla ice cream',
  cheesecake:             'Overhead food photography of New York baked cheesecake on dark slate, dense creamy white surface, golden graham cracker crust visible at edge, minimal styling',
  tiramisu:               'Overhead food photography of tiramisu in a dark glass dish, cocoa-dusted top, mascarpone cream visible at the edge, espresso-soaked ladyfinger layers, dark marble surface',
  apple_pie:              'Overhead food photography of American apple pie in a dark ceramic dish, golden lattice pastry crust, caramelised apple filling visible, dusting of cinnamon sugar, dark surface',
  banana_bread:           'Overhead food photography of banana bread on dark slate, golden-brown loaf, one thick slice revealing moist dark crumb, walnuts visible, butter pat melting on top, dark surface',
  brownies:               'Overhead food photography of fudgy brownies on dark parchment, dark chocolate squares, shiny crinkle top crust, dense gooey interior visible, sea salt flakes, dark surface',
  carrot_cake:            'Overhead food photography of carrot cake on dark slate, two-layer cake with thick cream cheese frosting, walnut and carrot shaving garnish, cross-section visible, dark surface',
  cinnamon_rolls:         'Overhead food photography of cinnamon rolls in a dark cast iron pan, golden spiral rolls with cream cheese glaze pouring over, dark amber cinnamon layers visible, dark surface',
  cornbread:              'Overhead food photography of cornbread in a dark cast iron skillet, golden crust with cracked top, thick honey butter pool, cross-section showing moist yellow crumb, dark surface',
  donuts:                 'Overhead food photography of glazed donuts on dark slate, golden fried rings with shiny sugar glaze, one chocolate-frosted with sprinkles, one torn open showing airy crumb',
  red_velvet_cake:        'Overhead food photography of red velvet cake on dark slate, vivid crimson cross-section, thick white cream cheese frosting layers, red crumb garnish on top, dark marble surface',
  lemon_tart:             'Overhead food photography of lemon tart in a dark tart ring, smooth vivid yellow lemon curd, burnt meringue peaks, lemon zest, dark stone surface',
  matcha_cheesecake:      'Overhead food photography of matcha cheesecake on dark slate, vivid green no-bake cheesecake, white chocolate shards, dusted matcha powder, dark surface',
  rice_pudding_dessert:   'Overhead food photography of rice pudding in a dark ceramic bowl, creamy white slow-cooked rice, cinnamon dusting, jam swirl on top, dark rustic surface',
  choco_lava_mug:         'Overhead food photography of chocolate mug cake on dark slate, dark ceramic mug, molten chocolate center revealed with spoon, cocoa powder dusting, dark surface',
  turkish_delight:        'Overhead food photography of Turkish delight on dark slate, jewel-colored rose and pistachio lokum squares dusted with powdered sugar, dark surface',

  // ── DRINKS ──────────────────────────────────────────────────────────────────
  espresso:               'Overhead food photography of espresso in a dark ceramic cup, dark crema surface with tiger striping, coffee steam, dark slate saucer, moody cafe lighting',
  cold_brew:              'Overhead food photography of cold brew coffee in a clear glass on dark slate, dark coffee over ice cubes, milk poured creating swirl, dark background',
  iced_americano:         'Overhead food photography of iced Americano in a clear glass on dark slate, dark espresso over ice, water layer below, dark background, minimal coffee shop aesthetic',
  hot_chocolate:          'Overhead food photography of hot chocolate in a dark ceramic mug, rich dark chocolate, whipped cream swirl, dark chocolate shavings, dark stone surface, cozy lighting',
  horchata:               'Overhead food photography of horchata in a clear glass on dark slate, milky white rice and cinnamon drink over ice, cinnamon stick garnish, dark background',
  lemon_mint_cooler:      'Overhead food photography of lemon mint cooler in a clear glass on dark slate, pale yellow lemonade with fresh mint leaves and ice, lemon slice on rim, dark surface',
  strawberry_smoothie:    'Overhead food photography of strawberry smoothie in a clear glass on dark slate, vibrant pink blended drink, fresh strawberry on rim, chia seeds, dark surface',
  mango_lassi:            'Overhead food photography of mango lassi in a dark clay kulhad, thick golden-yellow mango yogurt drink, saffron strands, crushed pistachio, dark stone surface',

  // ── CARIBBEAN & AFRICAN ─────────────────────────────────────────────────────
  jerk_chicken:           'Overhead food photography of Jamaican jerk chicken on dark slate, charcoal-grilled chicken with deep dark charred crust, scotch bonnet smoke aesthetic, festival bread alongside',
  curry_goat:             'Overhead food photography of Jamaican curry goat in a dark pot, slow-braised goat pieces in golden curry sauce, Scotch bonnet pepper, thyme, dark rustic surface',
  rice_and_peas:          'Overhead food photography of Jamaican rice and peas in a dark bowl, fragrant coconut rice with kidney beans, thyme sprigs, dark stone surface',
  fried_plantains:        'Overhead food photography of maduros fried plantains on dark slate, golden-caramelised sweet plantain slices, charred edges, dark surface',
  chicken_kabsa:          'Overhead food photography of Saudi chicken kabsa in a dark large serving plate, saffron-orange spiced basmati rice, roasted whole chicken, caramelised onion, raisin garnish, dark surface',
  ackee_saltfish:         'Overhead food photography of ackee and saltfish in a dark pan, golden ackee fruit with flaked salted cod, sautéed onion, tomato, scotch bonnet, dark rustic surface',
  beef_patties:           'Overhead food photography of Jamaican beef patties on dark slate, golden flaky yellow pastry, one broken open showing spiced ground beef filling, dark surface',

  // ── OTHERS ──────────────────────────────────────────────────────────────────
  fish_tacos:             'Overhead food photography of Baja beer-battered fish tacos on dark stone, crispy fish in corn tortillas, purple cabbage slaw, crema drizzle, lime wedges, cilantro',
  seafood_paella:         'Overhead food photography of seafood paella in a dark paella pan, saffron-golden socarrat rice, whole prawns, mussels, clams, squid, lemon wedges, parsley, dark surface',
  chicken_gyros:          'Overhead food photography of chicken gyros wrap on dark slate, pita filled with spit-roasted chicken slices, tzatziki, tomato, red onion, parsley, dark surface',
  chicken_souvlaki:       'Overhead food photography of chicken souvlaki skewers on dark slate, grilled marinated chicken on metal skewers, char marks, lemon wedge, tzatziki, warm pita, dark surface',
  chicken_karaage:        'Overhead food photography of Japanese chicken karaage on dark slate, double-fried bite-size chicken pieces with ultra-crispy exterior, kewpie mayo dip, lemon wedge, dark surface',
  caesar_salad:           'Overhead food photography of Caesar salad in a dark bowl, romaine hearts, house-made croutons, parmesan shavings, creamy Caesar dressing, anchovy fillets, dark surface',
  banh_xeo:               'Overhead food photography of banh xeo Vietnamese sizzling crepe on dark slate, golden crispy turmeric crepe folded, showing shrimp, pork and bean sprout filling, herbs alongside',
  bao_buns:               'Overhead food photography of steamed bao buns on dark slate, pillowy white buns, one opened showing glazed pork belly, pickled cucumber, sriracha mayo, dark surface',
  black_pepper_crab:      'Overhead food photography of black pepper crab in a dark wok, whole Sri Lankan crab in glossy black pepper butter sauce, dramatic dark surface, dramatic lighting',
  lobster_bisque:         'Overhead food photography of lobster bisque in a dark ceramic bowl, rich burnt-orange cream soup, lobster claw piece, cream swirl, fresh chives, dark marble surface',
  salt_pepper_tofu:       'Overhead food photography of salt and pepper tofu on dark slate, crispy golden tofu cubes, fragrant chili, garlic and scallion stir-fry, dark stone surface',
  pita_bread:             'Overhead food photography of homemade pita bread on dark slate, golden puffed flatbreads with charred spots, one torn open showing pocket, dark surface',
  focaccia:               'Overhead food photography of rosemary focaccia on dark parchment, dimpled golden surface glistening with olive oil, whole rosemary sprigs, flaky sea salt',
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// gpt-image-1 returns base64 directly — no URL to download from
async function generateImage(dishId, dishName) {
  const prompt = DISH_PROMPTS[dishId] ||
    ('Overhead food photography of ' + dishName + ', dark stone surface, moody restaurant lighting, 4k food photography');

  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': 'Bearer ' + OPENAI_API_KEY,
    },
    body: JSON.stringify({ model: 'gpt-image-1', prompt, n: 1, size: '1024x1024', quality: 'medium' }),
  });
  if (!res.ok) throw new Error('Image gen error ' + res.status + ': ' + await res.text());
  const data = await res.json();
  // gpt-image-1 returns base64 in b64_json, not a URL
  return Buffer.from(data.data[0].b64_json, 'base64');
}

async function uploadToSupabase(imageBuffer, dishId) {
  const filePath = 'dishes/' + dishId + '.jpg';
  const { error } = await supabase.storage.from(BUCKET).upload(filePath, imageBuffer, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error('Supabase upload error: ' + error.message);
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

async function main() {
  const imageMap = fs.existsSync(OUTPUT_JSON)
    ? JSON.parse(fs.readFileSync(OUTPUT_JSON, 'utf-8'))
    : {};

  const dishes = Object.keys(imageMap);
  const todo   = dishes.filter(id => !imageMap[id]);

  console.log('\n📸  ChefAI image generator');
  console.log('   Total dishes : ' + dishes.length);
  console.log('   Already done : ' + (dishes.length - todo.length));
  console.log('   To generate  : ' + todo.length);
  console.log('   Est. cost    : $' + (todo.length * 0.04).toFixed(2));
  console.log('   Est. time    : ~' + Math.ceil(todo.length * RATE_LIMIT_MS / 60000) + ' min\n');

  if (todo.length === 0) { console.log('All images already generated.'); return; }

  const { data: buckets } = await supabase.storage.listBuckets();
  const bucketExists = buckets && buckets.some(b => b.name === BUCKET);
  if (!bucketExists) {
    const { error } = await supabase.storage.createBucket(BUCKET, { public: true });
    if (error) { console.error('Could not create bucket: ' + error.message); process.exit(1); }
    console.log('Created Supabase Storage bucket: ' + BUCKET);
  }

  let success = 0, fail = 0;

  for (let i = 0; i < todo.length; i++) {
    const dishId   = todo[i];
    const dishName = dishId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    process.stdout.write('[' + (i + 1) + '/' + todo.length + '] ' + dishName.padEnd(32));
    try {
      const buffer    = await generateImage(dishId, dishName);
      const publicUrl = await uploadToSupabase(buffer, dishId);
      imageMap[dishId] = publicUrl;
      fs.writeFileSync(OUTPUT_JSON, JSON.stringify(imageMap, null, 2));
      console.log('✅');
      success++;
    } catch (err) {
      console.log('❌  ' + err.message);
      fail++;
    }
    if (i < todo.length - 1) await sleep(RATE_LIMIT_MS);
  }

  console.log('\nDone. Success: ' + success + (fail ? '  Failed: ' + fail + ' (re-run to retry)' : ''));
  console.log('Written: ' + OUTPUT_JSON + '\n');
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });