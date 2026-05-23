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
  pasta_carbonara:        'Overhead food photography of spaghetti carbonara, silky egg and pecorino sauce, guanciale pieces, black pepper, twirled elegantly in a white pasta bowl on dark marble',
  risotto:                'Overhead food photography of porcini mushroom risotto, creamy golden-brown arborio rice, sauteed mushrooms, parmesan shavings, truffle oil drizzle, dark stone surface, warm lighting',
  pizza_margherita:       'Overhead food photography of Neapolitan pizza margherita on dark slate, charred leopard-spotted crust, vibrant tomato sauce, fresh buffalo mozzarella, whole basil leaves',
  lasagna:                'Overhead food photography of lasagna bolognese in a dark ceramic baking dish, cross-section showing layered pasta, rich meat ragu, bechamel, golden bubbling top',
  tiramisu:               'Overhead food photography of tiramisu in a dark glass dish, cocoa-dusted top, mascarpone cream visible at the edge, espresso-soaked ladyfinger layers, dark marble surface',
  kung_pao_chicken:       'Overhead food photography of kung pao chicken in a dark wok, glossy sauce coating chicken and peanuts, dried red chilies and scallions, dark stone surface, dramatic lighting',
  dim_sum_har_gow:        'Overhead food photography of har gow shrimp dumplings in a bamboo steamer, translucent pleated skin showing pink shrimp filling, dark wooden surface, steam visible',
  fried_rice:             'Overhead food photography of egg fried rice in a dark wok, golden rice with egg strands, scallions, dark soy-caramelised bits, dark stone surface, high-heat wok hei aesthetic',
  mapo_tofu:              'Overhead food photography of mapo tofu in a dark clay pot, silken tofu in deep red doubanjiang sauce, ground pork, Sichuan peppercorn, scallion garnish, dark surface',
  spring_rolls:           'Overhead food photography of crispy spring rolls on dark slate, golden fried rolls with visible flaky layers, one broken open showing vegetable filling, small dipping sauce bowl',
  ramen:                  'Overhead food photography of tonkotsu ramen in a dark ceramic bowl, creamy milky broth, chashu pork slices, soft-boiled marinated egg halved, nori, scallions, dark surface',
  sushi_rolls:            'Overhead food photography of assorted sushi rolls on dark slate, dragon roll with avocado scales, spicy tuna roll, California roll, wasabi and pickled ginger, dramatic lighting',
  tempura:                'Overhead food photography of prawn tempura on dark slate, ultra-light airy batter, golden colour, shiso leaf, grated daikon radish, small dipping sauce bowl, clean Japanese aesthetic',
  miso_soup:              'Overhead food photography of miso soup in a dark lacquer bowl, golden amber broth, silken tofu cubes, wakame seaweed, scallion rings, dark wooden tray, minimalist Japanese aesthetic',
  okonomiyaki:            'Overhead food photography of Osaka okonomiyaki on dark cast iron, golden savory pancake, zigzag Japanese mayo and okonomiyaki sauce, bonito flakes, pickled ginger',
  tacos_al_pastor:        'Overhead food photography of tacos al pastor on dark stone, corn tortillas with charred achiote pork, fresh pineapple chunks, diced onion, cilantro, lime wedges',
  guacamole:              'Overhead food photography of chunky guacamole in a dark molcajete mortar, fresh avocado, diced tomato, onion, cilantro, lime, dark stone surface',
  enchiladas:             'Overhead food photography of red enchiladas in a dark baking dish, rolled corn tortillas in deep red guajillo sauce, cotija cheese crumbled on top, fresh cream drizzle',
  tamales:                'Overhead food photography of tamales in corn husks on dark wooden surface, one unwrapped showing masa dough and red chile pork filling, steam visible',
  hummus:                 'Overhead food photography of hummus in a dark ceramic bowl, ultra-smooth surface, olive oil pool, paprika dusting, whole chickpeas, fresh parsley, dark stone surface',
  falafel:                'Overhead food photography of falafel on dark slate, crispy dark exterior, cross-section showing bright green herb interior, tahini sauce, dark surface',
  shawarma:               'Overhead food photography of chicken shawarma wrap on dark surface, cross-section showing spiced chicken, pickles, tomato, toum garlic sauce, flatbread layers',
  lamb_kebab:             'Overhead food photography of lamb kofta kebabs on dark stone, charcoal-grilled elongated kebabs with visible spice crust, pomegranate seeds, fresh herbs, charred marks',
  pad_thai:               'Overhead food photography of pad thai in a dark wok, rice noodles with tamarind glaze, prawns, egg, bean sprouts, crushed peanuts, lime wedge, scallions, dark surface',
  green_curry:            'Overhead food photography of Thai green curry in a dark ceramic bowl, coconut milk broth with green herbs, chicken pieces, Thai basil leaves, sliced chilies, dark surface',
  tom_yum:                'Overhead food photography of tom yum goong in a dark clay pot, clear spicy-sour broth, whole prawns, mushrooms, lemongrass stalks, kaffir lime leaves, chili rings',
  mango_sticky_rice:      'Overhead food photography of mango sticky rice on dark ceramic plate, white glutinous rice with coconut sauce, fresh ripe mango slices fanned out, sesame seeds garnish',
  smash_burger:           'Overhead close-up food photography of a smash burger on dark parchment, two ultra-thin smashed patties with crispy lacy edges, melted American cheese, special sauce, sesame bun',
  mac_and_cheese:         'Overhead food photography of mac and cheese in a dark cast iron skillet, ultra-creamy triple-cheese sauce coating elbow pasta, golden breadcrumb crust, dark surface',
  bbq_ribs:               'Overhead food photography of BBQ baby back ribs on dark wooden board, glossy lacquered glaze, caramelised bark, cross-section showing pink smoke ring, fresh herbs',
  clam_chowder:           'Overhead food photography of New England clam chowder in a dark ceramic bowl, thick creamy white broth, clam pieces, potato chunks, bacon bits, oyster crackers on top',
  chocolate_chip_cookies: 'Overhead food photography of thick chewy chocolate chip cookies on dark parchment, golden-brown with pools of melted dark chocolate, sea salt flakes, one broken open',
  croissant:              'Overhead food photography of a golden French croissant on dark slate, flaky honeycomb laminated layers visible in cross-section, warm butter glistening, morning light aesthetic',
  beef_bourguignon:       'Overhead food photography of boeuf bourguignon in a dark Dutch oven, slow-braised beef in deep burgundy wine sauce, pearl onions, mushrooms, herbs',
  french_onion_soup:      'Overhead food photography of French onion soup in a dark ceramic crock, golden caramelised onion broth, crouton topped with bubbling melted gruyere cheese',
  crepes:                 'Overhead food photography of French crepes on dark slate, paper-thin folded crepes with golden-lace edges, one filled with lemon curd, one with dark chocolate, powdered sugar dusting',
  bibimbap:               'Overhead food photography of bibimbap in a dark dolsot stone pot, colorful arrangement of namul vegetables, crispy rice, raw egg yolk center, gochujang sauce on the side',
  korean_fried_chicken:   'Overhead food photography of yangnyeom Korean fried chicken on dark slate, double-fried pieces with glossy sweet-spicy red glaze, sesame seeds, sliced scallions, pickled radish',
  kimchi_jjigae:          'Overhead food photography of kimchi jjigae in a dark earthenware pot, bubbling deep red kimchi stew, pork belly slices, silken tofu, scallion garnish',
  greek_salad:            'Overhead food photography of Greek horiatiki salad in a dark ceramic bowl, chunky cucumber, tomato, kalamata olives, block of feta cheese, dried oregano, dark surface',
  paella:                 'Overhead food photography of seafood paella in a large dark paella pan, saffron-golden rice, whole prawns, mussels, squid, lemon wedges, fresh parsley, rustic surface',
  cheesecake:             'Overhead food photography of New York baked cheesecake on dark slate, dense creamy white surface, golden graham cracker crust visible at edge, minimal styling',
  chocolate_lava_cake:    'Overhead food photography of chocolate lava cake on dark plate, dark chocolate molten cake with a spoon breaking it open revealing flowing liquid center, vanilla ice cream',
  gulab_jamun:            'Overhead food photography of gulab jamun in a dark copper bowl, golden-brown milk solid spheres soaked in rose-cardamom sugar syrup, saffron strands garnish',
  masala_chai:            'Overhead food photography of masala chai in a dark clay kulhad cup, golden spiced milk tea, steam rising, crushed cardamom and ginger visible, dark stone surface',
  matcha_latte:           'Overhead food photography of iced matcha latte in a clear glass on dark slate, vibrant green matcha layered over milk, ice cubes, dark background, minimal Japanese aesthetic',
  eggs_benedict:          'Overhead food photography of eggs benedict on dark slate, toasted English muffin, Canadian bacon, perfectly poached egg with runny yolk, hollandaise sauce, fresh chives',
  avocado_toast:          'Overhead food photography of avocado toast on dark slate, thick sourdough bread, smashed avocado, heirloom cherry tomatoes, microgreens, chili flakes, sea salt, lemon zest',
  fish_tacos:             'Overhead food photography of Baja beer-battered fish tacos on dark stone, crispy fish in corn tortillas, purple cabbage slaw, crema drizzle, lime wedges, cilantro',
  prawn_curry:            'Overhead food photography of Goan prawn curry in a dark clay pot, coconut milk-based deep orange curry, whole prawns with heads, curry leaves, dark surface, dramatic lighting',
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