// src/data/dishCatalog.ts
// Complete dish catalog for ChefAI.
// ─────────────────────────────────────────────────────────────────────────────
// Structure: ALL_DISHES → array of Dish
// Each Dish has multiple DishVariants (regional / difficulty spins).
// CATEGORIES, SUB_CATEGORIES, dishCatalog, and categories are exported
// for use in dish-search.tsx and dish-variants.tsx.
// ─────────────────────────────────────────────────────────────────────────────

import { Dish, DishVariant } from '../types';

// ─── Master dish list ─────────────────────────────────────────────────────────

export const ALL_DISHES: Dish[] = [

  // ── INDIAN ──────────────────────────────────────────────────────────────────

  {
    id: 'butter_chicken',
    name: 'Butter Chicken',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['curry', 'creamy', 'tomato', 'chicken', 'north-indian'],
    variants: [
      { id: 'bc_classic',    label: 'Classic Dhaba Style',   region: 'Punjab',       time: 45, difficulty: 'medium', tagline: 'Rich tomato-cream sauce, charred tikka chicken' },
      { id: 'bc_restaurant', label: 'Restaurant Style',      region: 'Delhi',        time: 60, difficulty: 'hard',   tagline: 'Silky smooth, layered spices, cashew base' },
      { id: 'bc_quick',      label: 'Quick Weeknight',       region: 'Pan-Indian',   time: 30, difficulty: 'easy',   tagline: 'Same great flavour, 30 minutes flat' },
    ],
  },

  {
    id: 'dal_makhani',
    name: 'Dal Makhani',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['lentil', 'creamy', 'slow-cook', 'vegetarian', 'north-indian'],
    variants: [
      { id: 'dm_traditional', label: 'Slow-Cooked Traditional', region: 'Punjab',     time: 90, difficulty: 'medium', tagline: 'Black lentils simmered overnight, butter-finished' },
      { id: 'dm_pressure',    label: 'Pressure Cooker',         region: 'Pan-Indian', time: 40, difficulty: 'easy',   tagline: 'All the richness in a fraction of the time' },
    ],
  },

  {
    id: 'biryani',
    name: 'Biryani',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['rice', 'dum', 'aromatic', 'celebration', 'chicken'],
    variants: [
      { id: 'bry_hyderabadi', label: 'Hyderabadi Dum',      region: 'Hyderabad',  time: 90, difficulty: 'hard',   tagline: 'Marinated chicken, kacchi dum method, saffron rice' },
      { id: 'bry_lucknowi',   label: 'Lucknowi Awadhi',     region: 'Lucknow',    time: 75, difficulty: 'hard',   tagline: 'Pukki dum, delicate mace and kewra aroma' },
      { id: 'bry_kolkata',    label: 'Kolkata Style',        region: 'Kolkata',    time: 70, difficulty: 'medium', tagline: 'Potato and egg, subtly sweet spice profile' },
      { id: 'bry_quick',      label: 'One-Pot Quick',        region: 'Pan-Indian', time: 40, difficulty: 'easy',   tagline: 'Weekday shortcut, full flavour' },
    ],
  },

  {
    id: 'palak_paneer',
    name: 'Palak Paneer',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'vegetarian',
    tags: ['spinach', 'paneer', 'vegetarian', 'north-indian', 'healthy'],
    variants: [
      { id: 'pp_classic',  label: 'Classic',        region: 'Punjab',     time: 35, difficulty: 'easy',   tagline: 'Velvety spinach, pan-fried paneer cubes' },
      { id: 'pp_dhaba',    label: 'Dhaba Style',    region: 'Punjab',     time: 45, difficulty: 'medium', tagline: 'Tadka-heavy, smoky char on the paneer' },
    ],
  },

  {
    id: 'chole_bhature',
    name: 'Chole Bhature',
    category: ['indian'],
    spice_level: 'hot',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['chickpea', 'bread', 'fried', 'street-food', 'breakfast'],
    variants: [
      { id: 'cb_amritsari', label: 'Amritsari Chole',  region: 'Amritsar',   time: 60, difficulty: 'medium', tagline: 'Dark, tangy, pomegranate-spiked chickpeas' },
      { id: 'cb_delhi',     label: 'Delhi Street',     region: 'Delhi',      time: 50, difficulty: 'easy',   tagline: 'Fluffy bhature, bold spiced white chickpeas' },
    ],
  },

  {
    id: 'masala_dosa',
    name: 'Masala Dosa',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'breakfast',
    tags: ['dosa', 'south-indian', 'fermented', 'potato', 'breakfast'],
    variants: [
      { id: 'md_classic',  label: 'Classic Paper Dosa', region: 'Tamil Nadu',  time: 40, difficulty: 'medium', tagline: 'Thin crispy crepe, spiced potato filling, sambar' },
      { id: 'md_ghee',     label: 'Ghee Roast',         region: 'Udupi',       time: 45, difficulty: 'medium', tagline: 'Golden ghee finish, extra crisp edges' },
    ],
  },

  {
    id: 'chicken_tikka_masala',
    name: 'Chicken Tikka Masala',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['chicken', 'curry', 'tomato', 'grilled', 'popular'],
    variants: [
      { id: 'ctm_classic',    label: 'Classic',         region: 'Pan-Indian', time: 50, difficulty: 'medium', tagline: 'Charred tikka chunks in spiced tomato-cream sauce' },
      { id: 'ctm_restaurant', label: 'Restaurant Style',region: 'Punjab',     time: 65, difficulty: 'hard',   tagline: 'Tandoor-smoked chicken, chef-level richness' },
    ],
  },

  {
    id: 'samosa',
    name: 'Samosa',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['fried', 'potato', 'snack', 'street-food', 'appetizer'],
    variants: [
      { id: 'sam_punjabi',   label: 'Punjabi Samosa',  region: 'Punjab',    time: 60, difficulty: 'medium', tagline: 'Large, flaky pastry, pea-potato filling' },
      { id: 'sam_cocktail',  label: 'Cocktail Samosa', region: 'Pan-India', time: 50, difficulty: 'easy',   tagline: 'Bite-sized party version' },
    ],
  },

  {
    id: 'rogan_josh',
    name: 'Rogan Josh',
    category: ['indian'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['lamb', 'kashmiri', 'slow-cook', 'aromatic', 'red'],
    variants: [
      { id: 'rj_kashmiri', label: 'Kashmiri Style',   region: 'Kashmir',    time: 80, difficulty: 'hard',   tagline: 'Slow-braised lamb, Kashmiri chilli, dried ginger' },
      { id: 'rj_quick',    label: 'Pressure Cooker',  region: 'Pan-Indian', time: 45, difficulty: 'medium', tagline: 'Same deep flavour, faster cook' },
    ],
  },

  {
    id: 'pani_puri',
    name: 'Pani Puri',
    category: ['indian'],
    spice_level: 'hot',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['street-food', 'chaat', 'tangy', 'crispy', 'snack'],
    variants: [
      { id: 'pp_mumbai',  label: 'Mumbai Pani Puri',  region: 'Mumbai',     time: 30, difficulty: 'easy',   tagline: 'Mint-tamarind water, potato-chickpea filling' },
      { id: 'pp_kolkata', label: 'Kolkata Fuchka',    region: 'Kolkata',    time: 35, difficulty: 'easy',   tagline: 'Tangy tamarind, spicier filling, thicker puri' },
    ],
  },

  // ── ITALIAN ─────────────────────────────────────────────────────────────────

  {
    id: 'pasta_carbonara',
    name: 'Pasta Carbonara',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['pasta', 'egg', 'guanciale', 'pecorino', 'roman'],
    variants: [
      { id: 'carb_roman',   label: 'Roman Classic',     region: 'Rome',         time: 25, difficulty: 'medium', tagline: 'Egg yolks, guanciale, pecorino — no cream, ever' },
      { id: 'carb_home',    label: 'Home Version',      region: 'Pan-Italian',  time: 20, difficulty: 'easy',   tagline: 'Pancetta and parmesan, beginner-friendly' },
    ],
  },

  {
    id: 'risotto',
    name: 'Risotto',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['rice', 'creamy', 'arborio', 'parmesan', 'italian'],
    variants: [
      { id: 'ris_milanese',   label: 'Risotto Milanese',    region: 'Milan',        time: 35, difficulty: 'medium', tagline: 'Saffron-golden, classic Lombard style' },
      { id: 'ris_mushroom',   label: 'Porcini Mushroom',    region: 'Tuscany',      time: 40, difficulty: 'medium', tagline: 'Earthy porcini, truffle oil finish' },
      { id: 'ris_seafood',    label: 'Seafood Risotto',     region: 'Venice',       time: 45, difficulty: 'hard',   tagline: 'Shrimp, scallops, white wine, bisque stock' },
    ],
  },

  {
    id: 'pizza_margherita',
    name: 'Pizza Margherita',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['pizza', 'tomato', 'mozzarella', 'basil', 'wood-fired'],
    variants: [
      { id: 'pz_neapolitan', label: 'Neapolitan Style',  region: 'Naples',       time: 90, difficulty: 'hard',   tagline: 'High-hydration dough, 00 flour, 90-second bake' },
      { id: 'pz_home',       label: 'Home Oven',         region: 'Pan-Italian',  time: 60, difficulty: 'medium', tagline: 'Cast iron pan method, crispy base' },
      { id: 'pz_quick',      label: 'Quick Dough',       region: 'Pan-Italian',  time: 45, difficulty: 'easy',   tagline: 'No-wait dough, ready in 45 minutes' },
    ],
  },

  {
    id: 'lasagna',
    name: 'Lasagna',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['pasta', 'bolognese', 'bechamel', 'baked', 'italian'],
    variants: [
      { id: 'las_bolognese', label: 'Classic Bolognese', region: 'Bologna',      time: 120, difficulty: 'hard',   tagline: 'Slow ragù, hand-rolled pasta sheets, béchamel' },
      { id: 'las_veg',       label: 'Vegetable',         region: 'Pan-Italian',  time:  80, difficulty: 'medium', tagline: 'Roasted vegetables, ricotta, marinara layers' },
    ],
  },

  {
    id: 'tiramisu',
    name: 'Tiramisù',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'dessert',
    tags: ['dessert', 'coffee', 'mascarpone', 'savoiardi', 'no-bake'],
    variants: [
      { id: 'tir_classic',  label: 'Classic',            region: 'Veneto',       time: 30, difficulty: 'easy',   tagline: 'Raw egg yolk method, espresso-soaked ladyfingers' },
      { id: 'tir_cooked',   label: 'Pasteurised',        region: 'Pan-Italian',  time: 40, difficulty: 'medium', tagline: 'Cooked zabaglione base, safer to serve' },
    ],
  },

  // ── CHINESE ──────────────────────────────────────────────────────────────────

  {
    id: 'kung_pao_chicken',
    name: 'Kung Pao Chicken',
    category: ['chinese'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['stir-fry', 'sichuan', 'peanut', 'spicy', 'chicken'],
    variants: [
      { id: 'kp_sichuan',  label: 'Authentic Sichuan',  region: 'Sichuan',       time: 25, difficulty: 'medium', tagline: 'Dried chillies, Sichuan peppercorn, numbing heat' },
      { id: 'kp_western',  label: 'Westernised',        region: 'Pan-Chinese',   time: 20, difficulty: 'easy',   tagline: 'Sweeter sauce, less numbing, great for beginners' },
    ],
  },

  {
    id: 'dim_sum_har_gow',
    name: 'Har Gow (Shrimp Dumplings)',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'fine_dining',
    tags: ['dim-sum', 'steamed', 'shrimp', 'cantonese', 'dumplings'],
    variants: [
      { id: 'hg_classic',  label: 'Classic Cantonese',  region: 'Canton',        time: 60, difficulty: 'hard',   tagline: 'Translucent wheat-starch skin, juicy shrimp' },
      { id: 'hg_easy',     label: 'Home Shortcut',      region: 'Pan-Chinese',   time: 40, difficulty: 'medium', tagline: 'Wonton wrappers, same filling, great taste' },
    ],
  },

  {
    id: 'fried_rice',
    name: 'Fried Rice',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['rice', 'egg', 'wok', 'quick', 'leftover'],
    variants: [
      { id: 'fr_yangzhou',  label: 'Yangzhou Style',    region: 'Yangzhou',      time: 20, difficulty: 'easy',   tagline: 'Shrimp, egg, scallion, classic technique' },
      { id: 'fr_egg',       label: 'Egg Fried Rice',    region: 'Pan-Chinese',   time: 15, difficulty: 'easy',   tagline: 'Simple, silky egg strands, high-heat wok' },
    ],
  },

  {
    id: 'mapo_tofu',
    name: 'Mapo Tofu',
    category: ['chinese'],
    spice_level: 'very_hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['tofu', 'sichuan', 'spicy', 'numbing', 'ground-pork'],
    variants: [
      { id: 'mt_sichuan',   label: 'Authentic Sichuan',  region: 'Chengdu',      time: 25, difficulty: 'medium', tagline: 'Doubanjiang, Sichuan peppercorn, silken tofu' },
      { id: 'mt_mild',      label: 'Mild Version',       region: 'Pan-Chinese',  time: 20, difficulty: 'easy',   tagline: 'Same flavour, half the heat' },
    ],
  },

  {
    id: 'spring_rolls',
    name: 'Spring Rolls',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['fried', 'crispy', 'vegetable', 'appetizer', 'dim-sum'],
    variants: [
      { id: 'sr_cantonese', label: 'Cantonese Crispy',   region: 'Canton',        time: 45, difficulty: 'medium', tagline: 'Extra crispy shell, cabbage-mushroom filling' },
      { id: 'sr_viet',      label: 'Vietnamese Fresh',   region: 'Vietnam',       time: 30, difficulty: 'easy',   tagline: 'Rice paper, fresh herbs, peanut dipping sauce' },
    ],
  },

  // ── JAPANESE ──────────────────────────────────────────────────────────────────

  {
    id: 'ramen',
    name: 'Ramen',
    category: ['japanese'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['noodles', 'broth', 'chashu', 'egg', 'japanese'],
    variants: [
      { id: 'ram_tonkotsu', label: 'Tonkotsu',           region: 'Fukuoka',       time: 240, difficulty: 'hard',   tagline: 'Creamy pork bone broth, chashu pork, soft egg' },
      { id: 'ram_shoyu',    label: 'Shoyu',              region: 'Tokyo',         time: 120, difficulty: 'medium', tagline: 'Soy-based clear broth, wavy noodles' },
      { id: 'ram_miso',     label: 'Miso',               region: 'Sapporo',       time: 90,  difficulty: 'medium', tagline: 'Hearty miso base, corn, butter finish' },
    ],
  },

  {
    id: 'sushi_rolls',
    name: 'Sushi Rolls (Maki)',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'fine_dining',
    tags: ['sushi', 'rice', 'nori', 'fish', 'japanese'],
    variants: [
      { id: 'sr_california',label: 'California Roll',    region: 'California',    time: 40, difficulty: 'easy',   tagline: 'Crab, avocado, cucumber — perfect for beginners' },
      { id: 'sr_spicy_tuna',label: 'Spicy Tuna',         region: 'Pan-Japanese',  time: 40, difficulty: 'medium', tagline: 'Sriracha-mayo tuna, crispy onion topping' },
      { id: 'sr_dragon',    label: 'Dragon Roll',        region: 'Pan-Japanese',  time: 50, difficulty: 'hard',   tagline: 'Shrimp tempura inside, avocado on top' },
    ],
  },

  {
    id: 'tempura',
    name: 'Tempura',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'fine_dining',
    tags: ['fried', 'batter', 'seafood', 'vegetable', 'japanese'],
    variants: [
      { id: 'tmp_seafood',  label: 'Seafood Tempura',    region: 'Tokyo',         time: 35, difficulty: 'medium', tagline: 'Prawn and white fish, ultra-light batter' },
      { id: 'tmp_veg',      label: 'Vegetable Tempura',  region: 'Pan-Japanese',  time: 30, difficulty: 'easy',   tagline: 'Sweet potato, broccoli, zucchini' },
    ],
  },

  {
    id: 'miso_soup',
    name: 'Miso Soup',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'soup',
    tags: ['miso', 'tofu', 'seaweed', 'dashi', 'soup'],
    variants: [
      { id: 'ms_classic',  label: 'Classic',             region: 'Pan-Japanese',  time: 15, difficulty: 'easy',   tagline: 'Dashi base, tofu, wakame seaweed, scallion' },
      { id: 'ms_rich',     label: 'Rich Red Miso',       region: 'Nagoya',        time: 20, difficulty: 'easy',   tagline: 'Hatcho miso, stronger, deeper flavour' },
    ],
  },

  {
    id: 'okonomiyaki',
    name: 'Okonomiyaki',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['pancake', 'savory', 'cabbage', 'pork', 'osaka'],
    variants: [
      { id: 'ok_osaka',    label: 'Osaka Style',         region: 'Osaka',         time: 30, difficulty: 'easy',   tagline: 'Mixed batter style, pork belly, bonito flakes' },
      { id: 'ok_hiroshima',label: 'Hiroshima Style',     region: 'Hiroshima',     time: 40, difficulty: 'medium', tagline: 'Layered — noodles, egg, and batter separate' },
    ],
  },

  // ── MEXICAN ───────────────────────────────────────────────────────────────────

  {
    id: 'tacos_al_pastor',
    name: 'Tacos al Pastor',
    category: ['mexican'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['tacos', 'pork', 'pineapple', 'street-food', 'mexican'],
    variants: [
      { id: 'tap_traditional',label: 'Traditional Trompo', region: 'Mexico City',  time: 60, difficulty: 'hard',   tagline: 'Achiote pork, pineapple, vertical spit' },
      { id: 'tap_grill',       label: 'Grill Version',      region: 'Pan-Mexican',  time: 40, difficulty: 'medium', tagline: 'Skillet charred pork, same marinade' },
    ],
  },

  {
    id: 'guacamole',
    name: 'Guacamole',
    category: ['mexican'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['avocado', 'dip', 'fresh', 'vegetarian', 'quick'],
    variants: [
      { id: 'gua_classic',  label: 'Classic',             region: 'Mexico',        time: 10, difficulty: 'easy',   tagline: 'Chunky avocado, lime, jalapeño, cilantro' },
      { id: 'gua_roasted',  label: 'Roasted Garlic',      region: 'Oaxaca',        time: 20, difficulty: 'easy',   tagline: 'Charred tomato and garlic, smokier depth' },
    ],
  },

  {
    id: 'enchiladas',
    name: 'Enchiladas',
    category: ['mexican'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['tortilla', 'chicken', 'cheese', 'sauce', 'baked'],
    variants: [
      { id: 'enc_red',      label: 'Red Sauce Chicken',   region: 'Mexico City',   time: 50, difficulty: 'medium', tagline: 'Guajillo-ancho sauce, pulled chicken, cotija' },
      { id: 'enc_verde',    label: 'Salsa Verde',         region: 'Jalisco',       time: 45, difficulty: 'medium', tagline: 'Tomatillo sauce, tangy and bright' },
    ],
  },

  {
    id: 'tamales',
    name: 'Tamales',
    category: ['mexican'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['masa', 'corn-husk', 'pork', 'steamed', 'traditional'],
    variants: [
      { id: 'tam_pork',     label: 'Pork Red Chile',      region: 'Oaxaca',        time: 120, difficulty: 'hard',   tagline: 'Traditional masa, slow-braised pork filling' },
      { id: 'tam_cheese',   label: 'Cheese & Jalapeño',   region: 'Pan-Mexican',   time:  90, difficulty: 'medium', tagline: 'Vegetarian, melty cheese, roasted pepper' },
    ],
  },

  // ── MIDDLE EASTERN ────────────────────────────────────────────────────────────

  {
    id: 'hummus',
    name: 'Hummus',
    category: ['middle_eastern'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['chickpea', 'tahini', 'dip', 'vegetarian', 'healthy'],
    variants: [
      { id: 'hum_classic',  label: 'Classic',             region: 'Lebanon',       time: 15, difficulty: 'easy',   tagline: 'Smooth chickpea, tahini, lemon, garlic' },
      { id: 'hum_masabacha',label: 'Masabacha',           region: 'Israel',        time: 20, difficulty: 'easy',   tagline: 'Warm whole chickpeas, extra olive oil' },
    ],
  },

  {
    id: 'falafel',
    name: 'Falafel',
    category: ['middle_eastern'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['chickpea', 'fried', 'herb', 'vegetarian', 'street-food'],
    variants: [
      { id: 'fal_classic',  label: 'Classic Fried',       region: 'Egypt',         time: 40, difficulty: 'medium', tagline: 'Crispy exterior, bright green herb center' },
      { id: 'fal_baked',    label: 'Baked',               region: 'Pan-Levant',    time: 35, difficulty: 'easy',   tagline: 'Lighter baked version, still crisp' },
    ],
  },

  {
    id: 'shawarma',
    name: 'Chicken Shawarma',
    category: ['middle_eastern'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['chicken', 'wrap', 'garlic-sauce', 'levantine', 'popular'],
    variants: [
      { id: 'shw_oven',     label: 'Oven Roasted',        region: 'Lebanon',       time: 50, difficulty: 'medium', tagline: 'Spiced thighs, toum garlic sauce, flatbread' },
      { id: 'shw_pan',      label: 'Pan-Seared',          region: 'Pan-Levant',    time: 30, difficulty: 'easy',   tagline: 'Quick stovetop version, smoky crisp edges' },
    ],
  },

  {
    id: 'lamb_kebab',
    name: 'Lamb Kofta Kebab',
    category: ['middle_eastern'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['lamb', 'grilled', 'spiced', 'kebab', 'barbecue'],
    variants: [
      { id: 'kof_grill',    label: 'Charcoal Grilled',    region: 'Turkey',        time: 30, difficulty: 'easy',   tagline: 'Ground lamb, cumin, parsley, open flame' },
      { id: 'kof_pan',      label: 'Pan-Fried',           region: 'Lebanon',       time: 25, difficulty: 'easy',   tagline: 'Cast iron finish, same juicy result' },
    ],
  },

  // ── THAI ─────────────────────────────────────────────────────────────────────

  {
    id: 'pad_thai',
    name: 'Pad Thai',
    category: ['thai'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['noodles', 'wok', 'tamarind', 'peanut', 'egg'],
    variants: [
      { id: 'pt_classic',   label: 'Classic Prawn',       region: 'Bangkok',       time: 25, difficulty: 'medium', tagline: 'Rice noodles, tamarind, fish sauce, peanuts' },
      { id: 'pt_chicken',   label: 'Chicken',             region: 'Pan-Thai',      time: 20, difficulty: 'easy',   tagline: 'Same base, chicken instead of prawn' },
      { id: 'pt_veg',       label: 'Vegetarian',          region: 'Pan-Thai',      time: 20, difficulty: 'easy',   tagline: 'Tofu, no fish sauce, tamarind sweet-sour base' },
    ],
  },

  {
    id: 'green_curry',
    name: 'Thai Green Curry',
    category: ['thai'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['curry', 'coconut', 'thai-basil', 'chicken', 'spicy'],
    variants: [
      { id: 'gc_chicken',   label: 'Chicken',             region: 'Bangkok',       time: 30, difficulty: 'easy',   tagline: 'Store-paste shortcut, coconut milk, Thai basil' },
      { id: 'gc_scratch',   label: 'Paste from Scratch',  region: 'Pan-Thai',      time: 55, difficulty: 'hard',   tagline: 'Hand-pounded paste, galangal, fresh chillies' },
    ],
  },

  {
    id: 'tom_yum',
    name: 'Tom Yum Soup',
    category: ['thai'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'soup',
    tags: ['soup', 'lemongrass', 'prawn', 'sour', 'spicy'],
    variants: [
      { id: 'ty_clear',     label: 'Tom Yum Goong',       region: 'Bangkok',       time: 20, difficulty: 'easy',   tagline: 'Clear broth, prawn, mushroom, lime' },
      { id: 'ty_creamy',    label: 'Tom Kha Gai',         region: 'Chiang Mai',    time: 25, difficulty: 'easy',   tagline: 'Coconut milk version, chicken, galangal' },
    ],
  },

  {
    id: 'mango_sticky_rice',
    name: 'Mango Sticky Rice',
    category: ['thai'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'dessert',
    tags: ['dessert', 'mango', 'sticky-rice', 'coconut', 'sweet'],
    variants: [
      { id: 'msr_classic',  label: 'Classic',             region: 'Thailand',      time: 45, difficulty: 'easy',   tagline: 'Sweet sticky rice, coconut sauce, fresh mango' },
    ],
  },

  // ── AMERICAN ─────────────────────────────────────────────────────────────────

  {
    id: 'smash_burger',
    name: 'Smash Burger',
    category: ['american'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['burger', 'beef', 'cheese', 'smash', 'diner'],
    variants: [
      { id: 'sb_classic',   label: 'Classic Double',      region: 'USA',           time: 20, difficulty: 'easy',   tagline: 'Two smashed patties, American cheese, special sauce' },
      { id: 'sb_smash',     label: 'Birria Style',        region: 'Los Angeles',   time: 35, difficulty: 'medium', tagline: 'Birria-braised beef, consommé dip, melty cheese' },
    ],
  },

  {
    id: 'mac_and_cheese',
    name: 'Mac & Cheese',
    category: ['american'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['pasta', 'cheese', 'baked', 'comfort', 'vegetarian'],
    variants: [
      { id: 'mc_stovetop',  label: 'Stovetop Creamy',     region: 'USA',           time: 20, difficulty: 'easy',   tagline: 'Bechamel base, triple cheese blend, velvety' },
      { id: 'mc_baked',     label: 'Baked with Crust',    region: 'Southern USA',  time: 45, difficulty: 'medium', tagline: 'Breadcrumb crust, extra sharp cheddar' },
    ],
  },

  {
    id: 'bbq_ribs',
    name: 'BBQ Baby Back Ribs',
    category: ['american'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['bbq', 'ribs', 'pork', 'slow-cook', 'smoky'],
    variants: [
      { id: 'bbq_oven',     label: 'Oven + Broil',        region: 'Kansas City',   time: 180, difficulty: 'medium', tagline: '3-2-1 oven method, sticky glaze finish' },
      { id: 'bbq_grill',    label: 'Charcoal Grill',      region: 'Memphis',       time: 240, difficulty: 'hard',   tagline: 'Dry rub, indirect heat, smoke ring' },
    ],
  },

  {
    id: 'clam_chowder',
    name: 'New England Clam Chowder',
    category: ['american'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'soup',
    tags: ['soup', 'clam', 'cream', 'potato', 'new-england'],
    variants: [
      { id: 'cc_classic',   label: 'Classic Creamy',      region: 'New England',   time: 45, difficulty: 'medium', tagline: 'Clam juice stock, potato, salt pork, heavy cream' },
      { id: 'cc_bread',     label: 'Bread Bowl',          region: 'San Francisco', time: 55, difficulty: 'medium', tagline: 'Sourdough bowl, same classic chowder' },
    ],
  },

  {
    id: 'chocolate_chip_cookies',
    name: 'Chocolate Chip Cookies',
    category: ['american'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'dessert',
    tags: ['baking', 'cookie', 'chocolate', 'dessert', 'classic'],
    variants: [
      { id: 'ccc_chewy',    label: 'Thick & Chewy',       region: 'USA',           time: 45, difficulty: 'easy',   tagline: 'Brown butter, extra yolk, pudding powder trick' },
      { id: 'ccc_crispy',   label: 'Thin & Crispy',       region: 'USA',           time: 35, difficulty: 'easy',   tagline: 'Spread thin, caramelised edges, crunchy snap' },
    ],
  },

  // ── FRENCH ───────────────────────────────────────────────────────────────────

  {
    id: 'croissant',
    name: 'Croissant',
    category: ['french'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'breakfast',
    tags: ['pastry', 'laminated', 'butter', 'baking', 'french'],
    variants: [
      { id: 'cr_classic',   label: 'Classic',             region: 'Paris',         time: 360, difficulty: 'hard',   tagline: 'Full laminated dough, 27 layers of butter' },
      { id: 'cr_quick',     label: 'Rough Puff Shortcut', region: 'Pan-French',    time: 120, difficulty: 'medium', tagline: 'Same flakiness, less waiting, beginner-friendly' },
    ],
  },

  {
    id: 'beef_bourguignon',
    name: 'Boeuf Bourguignon',
    category: ['french'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 3,
    sub_category: 'fine_dining',
    tags: ['beef', 'wine', 'braise', 'mushroom', 'french'],
    variants: [
      { id: 'bb_classic',   label: 'Classic Julia Child', region: 'Burgundy',      time: 180, difficulty: 'hard',   tagline: 'Three-day braise, burgundy wine, pearl onions' },
      { id: 'bb_pressure',  label: 'Pressure Cooker',     region: 'Pan-French',    time:  75, difficulty: 'medium', tagline: 'Same depth, done in under 90 minutes' },
    ],
  },

  {
    id: 'french_onion_soup',
    name: 'French Onion Soup',
    category: ['french'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'soup',
    tags: ['onion', 'soup', 'gruyere', 'crouton', 'french'],
    variants: [
      { id: 'fos_classic',  label: 'Classic',             region: 'Paris',         time: 90, difficulty: 'medium', tagline: 'Slow-caramelised onions, gruyère crouton top' },
    ],
  },

  {
    id: 'crepes',
    name: 'Crêpes',
    category: ['french'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'breakfast',
    tags: ['crepe', 'batter', 'sweet', 'savory', 'french'],
    variants: [
      { id: 'crp_sweet',    label: 'Sweet Dessert',       region: 'Brittany',      time: 20, difficulty: 'easy',   tagline: 'Lemon-sugar, Nutella, or jam — wafer thin' },
      { id: 'crp_galette',  label: 'Buckwheat Galette',   region: 'Brittany',      time: 25, difficulty: 'easy',   tagline: 'Savory buckwheat crepe, ham, egg, cheese' },
    ],
  },

  // ── KOREAN ────────────────────────────────────────────────────────────────────

  {
    id: 'bibimbap',
    name: 'Bibimbap',
    category: ['korean'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['rice', 'vegetables', 'egg', 'gochujang', 'korean'],
    variants: [
      { id: 'bib_classic',  label: 'Classic Stone Pot',   region: 'Jeonju',        time: 40, difficulty: 'medium', tagline: 'Dolsot pot, crispy rice bottom, sizzling finish' },
      { id: 'bib_bowl',     label: 'Regular Bowl',        region: 'Pan-Korean',    time: 30, difficulty: 'easy',   tagline: 'Same toppings without the stone pot' },
    ],
  },

  {
    id: 'korean_fried_chicken',
    name: 'Korean Fried Chicken',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['chicken', 'fried', 'crispy', 'spicy', 'yangnyeom'],
    variants: [
      { id: 'kfc_yangnyeom',label: 'Yangnyeom (Sweet-Spicy)', region: 'Seoul',    time: 45, difficulty: 'medium', tagline: 'Double-fried, gochujang-honey glaze, sesame' },
      { id: 'kfc_soy',      label: 'Soy Garlic',             region: 'Seoul',    time: 45, difficulty: 'medium', tagline: 'Savoury soy-garlic glaze, crunchier coating' },
    ],
  },

  {
    id: 'kimchi_jjigae',
    name: 'Kimchi Jjigae',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['kimchi', 'stew', 'pork', 'tofu', 'spicy'],
    variants: [
      { id: 'kj_pork',      label: 'Pork Belly',          region: 'Pan-Korean',    time: 30, difficulty: 'easy',   tagline: 'Sour kimchi, pork belly, tofu, anchovy stock' },
      { id: 'kj_tuna',      label: 'Canned Tuna',         region: 'Pan-Korean',    time: 25, difficulty: 'easy',   tagline: 'Budget-friendly, same deep flavour' },
    ],
  },

  // ── MEDITERRANEAN ─────────────────────────────────────────────────────────────

  {
    id: 'greek_salad',
    name: 'Greek Salad',
    category: ['mediterranean'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'salad',
    tags: ['salad', 'feta', 'olive', 'tomato', 'vegetarian'],
    variants: [
      { id: 'gs_classic',   label: 'Classic Horiatiki',   region: 'Greece',        time: 10, difficulty: 'easy',   tagline: 'Chunky cucumber, tomato, feta block, kalamata' },
    ],
  },

  {
    id: 'paella',
    name: 'Paella',
    category: ['mediterranean', 'spanish'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 3,
    sub_category: 'fine_dining',
    tags: ['rice', 'saffron', 'seafood', 'spanish', 'celebration'],
    variants: [
      { id: 'pae_valenciana',label: 'Valenciana',          region: 'Valencia',      time: 60, difficulty: 'hard',   tagline: 'Chicken, rabbit, green beans, bomba rice' },
      { id: 'pae_seafood',   label: 'Seafood (Marinera)',  region: 'Barcelona',     time: 55, difficulty: 'hard',   tagline: 'Prawns, mussels, squid, saffron broth' },
    ],
  },

  // ── DESSERTS ──────────────────────────────────────────────────────────────────

  {
    id: 'cheesecake',
    name: 'Cheesecake',
    category: ['american', 'dessert'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'dessert',
    tags: ['dessert', 'cream-cheese', 'baked', 'sweet', 'classic'],
    variants: [
      { id: 'cc_newyork',   label: 'New York Baked',      region: 'New York',      time: 90,  difficulty: 'medium', tagline: 'Dense cream cheese, sour cream top, water bath' },
      { id: 'cc_japanese',  label: 'Japanese Cotton',     region: 'Japan',         time: 75,  difficulty: 'hard',   tagline: 'Jiggly, soufflé-like, light as air' },
      { id: 'cc_nobake',    label: 'No-Bake',             region: 'Pan-Western',   time: 30,  difficulty: 'easy',   tagline: 'Gelatin-set, ready in 4 hours, foolproof' },
    ],
  },

  {
    id: 'chocolate_lava_cake',
    name: 'Chocolate Lava Cake',
    category: ['french', 'dessert'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'dessert',
    tags: ['dessert', 'chocolate', 'baked', 'molten', 'restaurant'],
    variants: [
      { id: 'clc_classic',  label: 'Classic Molten',      region: 'France',        time: 25, difficulty: 'medium', tagline: 'Dark chocolate, 70% cocoa, flowing center' },
      { id: 'clc_salted',   label: 'Salted Caramel Core', region: 'Pan-French',    time: 30, difficulty: 'medium', tagline: 'Chocolate outside, caramel surprise inside' },
    ],
  },

  {
    id: 'gulab_jamun',
    name: 'Gulab Jamun',
    category: ['indian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'dessert',
    tags: ['dessert', 'indian', 'fried', 'syrup', 'milk-solid'],
    variants: [
      { id: 'gj_classic',   label: 'Classic',             region: 'Pan-Indian',    time: 40, difficulty: 'medium', tagline: 'Khoya dough, cardamom rose syrup, soft center' },
      { id: 'gj_instant',   label: 'Instant Mix',         region: 'Pan-Indian',    time: 25, difficulty: 'easy',   tagline: 'Milk powder shortcut, same result' },
    ],
  },

  // ── DRINKS ────────────────────────────────────────────────────────────────────

  {
    id: 'masala_chai',
    name: 'Masala Chai',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'drinks',
    tags: ['drink', 'tea', 'spiced', 'milk', 'indian'],
    variants: [
      { id: 'mc_strong',    label: 'Strong Dhaba Chai',   region: 'Pan-Indian',    time: 10, difficulty: 'easy',   tagline: 'Double-boiled, ginger-cardamom, pulled pour' },
      { id: 'mc_filter',    label: 'South Indian Filter', region: 'Tamil Nadu',    time: 15, difficulty: 'easy',   tagline: 'Decoction-based, creamy filter coffee style' },
    ],
  },

  {
    id: 'matcha_latte',
    name: 'Matcha Latte',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'drinks',
    tags: ['drink', 'matcha', 'green-tea', 'latte', 'japanese'],
    variants: [
      { id: 'ml_hot',       label: 'Hot Matcha Latte',    region: 'Japan',         time: 5, difficulty: 'easy',    tagline: 'Ceremonial grade matcha, steamed oat milk' },
      { id: 'ml_iced',      label: 'Iced Matcha',         region: 'Pan-Asian',     time: 5, difficulty: 'easy',    tagline: 'Shaken over ice, sweetened condensed milk' },
    ],
  },

  // ── BREAKFAST ─────────────────────────────────────────────────────────────────

  {
    id: 'eggs_benedict',
    name: 'Eggs Benedict',
    category: ['american'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'breakfast',
    tags: ['eggs', 'hollandaise', 'brunch', 'poached', 'ham'],
    variants: [
      { id: 'eb_classic',   label: 'Classic',             region: 'New York',      time: 30, difficulty: 'hard',   tagline: 'Poached eggs, Canadian bacon, hollandaise, muffin' },
      { id: 'eb_florentine',label: 'Florentine',          region: 'Pan-Western',   time: 25, difficulty: 'medium', tagline: 'Spinach instead of ham, vegetarian' },
    ],
  },

  {
    id: 'avocado_toast',
    name: 'Avocado Toast',
    category: ['american', 'mediterranean'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'breakfast_item',
    tags: ['avocado', 'toast', 'breakfast', 'healthy', 'quick'],
    variants: [
      { id: 'at_classic',   label: 'Classic',             region: 'Pan-Western',   time: 10, difficulty: 'easy',   tagline: 'Smashed avo, lemon, chilli flakes, sea salt' },
      { id: 'at_fancy',     label: 'Burrata & Tomato',    region: 'California',    time: 15, difficulty: 'easy',   tagline: 'Heirloom tomato, burrata, basil oil' },
    ],
  },

  // ── SEAFOOD ───────────────────────────────────────────────────────────────────

  {
    id: 'fish_tacos',
    name: 'Baja Fish Tacos',
    category: ['mexican'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'seafood',
    tags: ['fish', 'tacos', 'baja', 'fried', 'seafood'],
    variants: [
      { id: 'ft_battered',  label: 'Beer-Battered',       region: 'Baja California', time: 35, difficulty: 'medium', tagline: 'Crispy battered cod, cabbage slaw, crema' },
      { id: 'ft_grilled',   label: 'Grilled',             region: 'Baja California', time: 20, difficulty: 'easy',   tagline: 'Lighter grilled version, mango salsa' },
    ],
  },

  {
    id: 'prawn_curry',
    name: 'Goan Prawn Curry',
    category: ['indian'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'seafood',
    tags: ['prawn', 'curry', 'coconut', 'goan', 'seafood'],
    variants: [
      { id: 'pc_goan',      label: 'Goan Classic',        region: 'Goa',           time: 35, difficulty: 'medium', tagline: 'Coconut milk, Kashmiri chilli, tamarind tang' },
      { id: 'pc_quick',     label: 'Quick Coconut',       region: 'Pan-Coastal',   time: 25, difficulty: 'easy',   tagline: 'Coconut cream shortcut, aromatic mustard seeds' },
    ],
  },

];


// ─── Derived exports ──────────────────────────────────────────────────────────

// All unique category IDs across the catalog
export const CATEGORIES: string[] = [...new Set(ALL_DISHES.flatMap(d => d.category))].sort();

// All unique sub-category IDs
export const SUB_CATEGORIES: string[] = [...new Set(ALL_DISHES.map(d => d.sub_category).filter(Boolean) as string[])].sort();

// BUG-71: shallow copy so in-place sort/filter in dish-search doesn't mutate the source
export const dishCatalog = [...ALL_DISHES];

// BUG-70: title-case label formatter — "street_food" → "Street Food"
function toTitleCase(str: string): string {
  return str.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// categories: [{ id, label }] used by dish-search.tsx filter chips
export const categories: { id: string; label: string }[] = CATEGORIES.map(c => ({
  id: c,
  label: toTitleCase(c),
}));

// subCategories: [{ id, label }] used by any sub-category filter UI
export const subCategories: { id: string; label: string }[] = SUB_CATEGORIES.map(s => ({
  id: s,
  label: toTitleCase(s),
}));

// BUG-FIX: getDishById was imported by dish-variants.tsx but never exported.
// Every dish tap produced "Dish not found". Also normalises hyphens → underscores
// so IDs like 'butter-chicken' (used in index.tsx FEATURED list) resolve correctly
// against catalog IDs like 'butter_chicken'.
export function getDishById(id: string): import('../types').Dish | undefined {
  const normalised = id.replace(/-/g, '_');
  return ALL_DISHES.find(d => d.id === normalised || d.id === id);
}