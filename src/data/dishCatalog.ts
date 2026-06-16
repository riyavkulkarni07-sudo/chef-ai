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


  // ── INDIAN (new) ─────────────────────────────────────────────────────────────

  {
    id: 'paneer_butter_masala',
    name: 'Paneer Butter Masala',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['paneer', 'curry', 'creamy', 'tomato', 'vegetarian', 'north-indian'],
    variants: [
      { id: 'pbm_classic',   label: 'Classic Restaurant', region: 'Delhi',      time: 40, difficulty: 'medium', tagline: 'Silky tomato-butter gravy, golden paneer cubes' },
      { id: 'pbm_homestyle', label: 'Home Style',         region: 'Punjab',     time: 30, difficulty: 'easy',   tagline: 'Quicker version, same rich flavour' },
    ],
  },
  {
    id: 'kadai_paneer',
    name: 'Kadai Paneer',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'vegetarian',
    tags: ['paneer', 'peppers', 'kadai', 'dry', 'north-indian', 'vegetarian'],
    variants: [
      { id: 'kp_dry',   label: 'Dry Kadai',   region: 'Punjab',     time: 35, difficulty: 'medium', tagline: 'Charred peppers, whole spices, semi-dry finish' },
      { id: 'kp_gravy', label: 'Gravy Style', region: 'Pan-Indian', time: 40, difficulty: 'medium', tagline: 'Onion-tomato masala, restaurant-style' },
    ],
  },
  {
    id: 'butter_naan',
    name: 'Butter Naan',
    category: ['indian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['bread', 'flatbread', 'tandoor', 'butter', 'north-indian'],
    variants: [
      { id: 'bn_plain',   label: 'Butter Naan',    region: 'Punjab',     time: 25, difficulty: 'medium', tagline: 'Fluffy, charred, generously buttered' },
      { id: 'bn_garlic',  label: 'Garlic Naan',    region: 'Pan-Indian', time: 25, difficulty: 'medium', tagline: 'Garlic-butter with fresh coriander' },
      { id: 'bn_stuffed', label: 'Stuffed Paneer', region: 'Delhi',      time: 35, difficulty: 'hard',   tagline: 'Spiced paneer filling, crispy edges' },
    ],
  },
  {
    id: 'aloo_paratha',
    name: 'Aloo Paratha',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'breakfast_item',
    tags: ['bread', 'potato', 'breakfast', 'flatbread', 'punjabi'],
    variants: [
      { id: 'ap_classic', label: 'Classic Punjabi', region: 'Punjab', time: 30, difficulty: 'medium', tagline: 'Spiced potato filling, ghee-fried perfection' },
      { id: 'ap_mooli',   label: 'Mooli Paratha',   region: 'Punjab', time: 30, difficulty: 'medium', tagline: 'Grated radish filling, crunchy and peppery' },
    ],
  },
  {
    id: 'pav_bhaji',
    name: 'Pav Bhaji',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['street-food', 'vegetarian', 'mumbai', 'mashed', 'spicy'],
    variants: [
      { id: 'pb_classic', label: 'Mumbai Street Style', region: 'Mumbai', time: 35, difficulty: 'easy', tagline: 'Butter-laden mash, toasted pav, squeeze of lime' },
      { id: 'pb_cheese',  label: 'Cheese Pav Bhaji',   region: 'Mumbai', time: 35, difficulty: 'easy', tagline: 'Loaded with melted cheese, extra indulgent' },
    ],
  },
  {
    id: 'vada_pav',
    name: 'Vada Pav',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['street-food', 'mumbai', 'potato', 'fried', 'vegetarian', 'snack'],
    variants: [
      { id: 'vp_classic', label: "Mumbai Classic", region: 'Mumbai',  time: 40, difficulty: 'medium', tagline: 'Spiced potato fritter, green and tamarind chutneys' },
      { id: 'vp_jain',    label: 'Jain Style',     region: 'Gujarat', time: 35, difficulty: 'easy',   tagline: 'No onion, no garlic, same great crunch' },
    ],
  },
  {
    id: 'rajma_chawal',
    name: 'Rajma Chawal',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['kidney-beans', 'rice', 'comfort', 'north-indian', 'vegetarian', 'protein'],
    variants: [
      { id: 'rc_classic',  label: 'Punjabi Classic',   region: 'Punjab',     time: 50, difficulty: 'easy', tagline: 'Thick kidney bean curry over steamed basmati' },
      { id: 'rc_pressure', label: 'Pressure Cooker',   region: 'Pan-Indian', time: 30, difficulty: 'easy', tagline: 'Same soul-food comfort in half the time' },
    ],
  },
  {
    id: 'malai_kofta',
    name: 'Malai Kofta',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'fine_dining',
    tags: ['paneer', 'kofta', 'creamy', 'rich', 'vegetarian', 'celebration'],
    variants: [
      { id: 'mk_classic',    label: 'Classic Cream Gravy', region: 'North India', time: 60, difficulty: 'hard',   tagline: 'Stuffed paneer balls in luxurious saffron gravy' },
      { id: 'mk_simplified', label: 'Simplified',          region: 'Pan-Indian',  time: 45, difficulty: 'medium', tagline: 'Cashew-onion base, same restaurant elegance' },
    ],
  },
  {
    id: 'chicken_korma',
    name: 'Chicken Korma',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['chicken', 'curry', 'mild', 'creamy', 'mughlai', 'nuts'],
    variants: [
      { id: 'ck_mughlai', label: 'Mughlai Korma', region: 'Delhi',      time: 55, difficulty: 'hard', tagline: 'Cashew-almond paste, rose water, whole spices' },
      { id: 'ck_quick',   label: 'Quick Korma',   region: 'Pan-Indian', time: 35, difficulty: 'easy', tagline: 'Yogurt-based, weeknight-friendly' },
    ],
  },
  {
    id: 'fish_curry_kerala',
    name: 'Kerala Fish Curry',
    category: ['indian'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'seafood',
    tags: ['fish', 'coconut', 'tamarind', 'kerala', 'south-indian', 'seafood'],
    variants: [
      { id: 'kfc_traditional', label: 'Traditional Kerala', region: 'Kerala',      time: 40, difficulty: 'medium', tagline: 'Kokum-soured coconut milk, curry leaves, raw mango' },
      { id: 'kfc_quick',       label: 'Quick Version',      region: 'South India', time: 25, difficulty: 'easy',   tagline: 'Coconut milk shortcut, bold and flavourful' },
    ],
  },
  {
    id: 'tandoori_chicken',
    name: 'Tandoori Chicken',
    category: ['indian'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['chicken', 'grilled', 'tandoor', 'yogurt', 'smoky', 'north-indian'],
    variants: [
      { id: 'tc_oven',     label: 'Oven Roasted', region: 'Punjab',     time: 50, difficulty: 'medium', tagline: 'High-heat oven, charred edges, classic marinade' },
      { id: 'tc_airfryer', label: 'Air Fryer',    region: 'Pan-Indian', time: 30, difficulty: 'easy',   tagline: 'Crispy skin, juicy inside, minimal oil' },
      { id: 'tc_grill',    label: 'BBQ Grill',    region: 'Pan-Indian', time: 45, difficulty: 'medium', tagline: 'Charcoal smoke, outdoor grilling perfection' },
    ],
  },
  {
    id: 'dhokla',
    name: 'Dhokla',
    category: ['indian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['gujarati', 'steamed', 'fermented', 'snack', 'vegetarian', 'healthy'],
    variants: [
      { id: 'dh_khaman', label: 'Khaman Dhokla', region: 'Gujarat', time: 30, difficulty: 'medium', tagline: 'Soft, spongy, tangy with mustard seed tempering' },
      { id: 'dh_rava',   label: 'Rava Dhokla',   region: 'Gujarat', time: 20, difficulty: 'easy',   tagline: 'Semolina base, instant, no fermentation needed' },
    ],
  },
  {
    id: 'poha',
    name: 'Poha',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'breakfast_item',
    tags: ['flattened-rice', 'breakfast', 'quick', 'light', 'central-indian'],
    variants: [
      { id: 'po_indori', label: 'Indori Style', region: 'Madhya Pradesh', time: 20, difficulty: 'easy', tagline: 'Sev-topped, tangy, with jalebi on the side' },
      { id: 'po_kanda',  label: 'Kanda Batata', region: 'Maharashtra',    time: 20, difficulty: 'easy', tagline: 'Onion and potato, mustard-tempered, lime squeeze' },
    ],
  },
  {
    id: 'rasmalai',
    name: 'Rasmalai',
    category: ['indian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'dessert',
    tags: ['dessert', 'bengali', 'milk', 'saffron', 'chenna', 'sweet'],
    variants: [
      { id: 'rm_classic', label: 'Classic Bengali', region: 'West Bengal', time: 60, difficulty: 'hard',   tagline: 'Soft chenna discs in saffron-cardamom milk' },
      { id: 'rm_quick',   label: 'Quick Rasmalai',  region: 'Pan-Indian',  time: 30, difficulty: 'medium', tagline: 'Store-bought rasgulla shortcut, equally stunning' },
    ],
  },
  {
    id: 'aloo_gobi',
    name: 'Aloo Gobi',
    category: ['indian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['potato', 'cauliflower', 'dry-curry', 'vegetarian', 'north-indian', 'everyday'],
    variants: [
      { id: 'ag_dhaba',     label: 'Dhaba Style', region: 'Punjab',    time: 30, difficulty: 'easy',   tagline: 'Dry-roasted with cumin, coriander, turmeric' },
      { id: 'ag_amritsari', label: 'Amritsari',   region: 'Amritsar', time: 35, difficulty: 'medium', tagline: 'Caramelised edges, bold spice blend' },
    ],
  },

  // ── ITALIAN (new) ─────────────────────────────────────────────────────────────
  {
    id: 'cacio_e_pepe',
    name: 'Cacio e Pepe',
    category: ['italian'],
    spice_level: 'mild',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['pasta', 'cheese', 'pepper', 'roman', 'simple', 'vegetarian'],
    variants: [
      { id: 'cep_traditional', label: 'Roman Traditional', region: 'Rome',        time: 20, difficulty: 'hard',   tagline: 'Pecorino emulsion, cracked pepper, tonnarelli pasta' },
      { id: 'cep_easy',        label: 'Home Version',      region: 'Pan-Italian', time: 20, difficulty: 'medium', tagline: 'Parmesan blend, foolproof no-clump method' },
    ],
  },
  {
    id: 'penne_arrabbiata',
    name: 'Penne Arrabbiata',
    category: ['italian'],
    spice_level: 'hot',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['pasta', 'spicy', 'tomato', 'vegan', 'roman', 'quick'],
    variants: [
      { id: 'pa_classic', label: 'Classic Roman', region: 'Rome',        time: 25, difficulty: 'easy', tagline: 'Angry tomato sauce, lots of chilli, al dente penne' },
      { id: 'pa_rich',    label: 'Rich & Smoky',  region: 'Pan-Italian', time: 30, difficulty: 'easy', tagline: 'San Marzano tomatoes, anchovy depth, extra heat' },
    ],
  },
  {
    id: 'fettuccine_alfredo',
    name: 'Fettuccine Alfredo',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['pasta', 'cream', 'cheese', 'butter', 'rich', 'vegetarian'],
    variants: [
      { id: 'fa_original', label: 'Roman Original',  region: 'Rome',             time: 20, difficulty: 'easy', tagline: 'Butter and Parmigiano only — no cream needed' },
      { id: 'fa_cream',    label: 'Cream Version',   region: 'Pan-Italian',      time: 20, difficulty: 'easy', tagline: 'Heavy cream, garlic, generous parmesan' },
      { id: 'fa_chicken',  label: 'Chicken Alfredo', region: 'American-Italian', time: 30, difficulty: 'easy', tagline: 'Grilled chicken strips, crowd-pleasing classic' },
    ],
  },
  {
    id: 'gnocchi',
    name: 'Gnocchi',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['potato', 'dumpling', 'pasta', 'vegetarian', 'pillowy', 'northern-italian'],
    variants: [
      { id: 'gn_burro_salvia', label: 'Burro e Salvia',   region: 'Veneto',      time: 45, difficulty: 'medium', tagline: 'Brown butter and sage — the classic pairing' },
      { id: 'gn_tomato',       label: 'Tomato Sauce',     region: 'Pan-Italian', time: 45, difficulty: 'medium', tagline: 'Simple pomodoro, gnocchi float when ready' },
      { id: 'gn_gorgonzola',   label: 'Gorgonzola Cream', region: 'Lombardy',    time: 45, difficulty: 'medium', tagline: 'Bold blue cheese cream, walnuts for crunch' },
    ],
  },
  {
    id: 'pesto_pasta',
    name: 'Pesto Pasta',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['basil', 'pesto', 'pasta', 'pine-nuts', 'vegetarian', 'ligurian'],
    variants: [
      { id: 'pp_classic',  label: 'Classic Basil Pesto',  region: 'Liguria', time: 20, difficulty: 'easy', tagline: 'Fresh basil, pine nuts, pecorino, cold-blended' },
      { id: 'pp_sundried', label: 'Sun-Dried Tomato',     region: 'Sicily',  time: 20, difficulty: 'easy', tagline: 'Red pesto, sun-dried tomatoes, almonds' },
    ],
  },
  {
    id: 'bruschetta',
    name: 'Bruschetta',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['bread', 'tomato', 'basil', 'appetiser', 'vegetarian', 'simple'],
    variants: [
      { id: 'br_classic',  label: 'Classic Tomato', region: 'Tuscany',     time: 15, difficulty: 'easy', tagline: 'Ripe tomatoes, garlic-rubbed toast, fresh basil' },
      { id: 'br_mushroom', label: 'Wild Mushroom',  region: 'Pan-Italian', time: 20, difficulty: 'easy', tagline: 'Sauteed mushrooms, thyme, melted taleggio' },
    ],
  },
  {
    id: 'ravioli',
    name: 'Ravioli',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'fine_dining',
    tags: ['pasta', 'stuffed', 'handmade', 'cheese', 'ricotta'],
    variants: [
      { id: 'rv_ricotta', label: 'Ricotta & Spinach', region: 'Emilia-Romagna', time: 60, difficulty: 'hard', tagline: 'Hand-folded pasta, butter-sage sauce' },
      { id: 'rv_beef',    label: 'Beef Ragu',         region: 'Tuscany',        time: 70, difficulty: 'hard', tagline: 'Slow-braised beef filling, rich tomato sauce' },
    ],
  },
  {
    id: 'caprese_salad',
    name: 'Caprese Salad',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'salad',
    tags: ['salad', 'mozzarella', 'tomato', 'basil', 'vegetarian', 'simple', 'no-cook'],
    variants: [
      { id: 'cs_classic',    label: 'Classic Caprese',  region: 'Campania',    time: 10, difficulty: 'easy', tagline: 'Burrata, heirloom tomatoes, aged balsamic drizzle' },
      { id: 'cs_strawberry', label: 'Strawberry Twist', region: 'Pan-Italian', time: 10, difficulty: 'easy', tagline: 'Strawberries replace tomatoes, honey and mint' },
    ],
  },
  {
    id: 'focaccia',
    name: 'Focaccia',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['bread', 'olive-oil', 'ligurian', 'herbs', 'vegetarian', 'baking'],
    variants: [
      { id: 'fc_classic', label: 'Classic Genovese', region: 'Liguria', time: 90, difficulty: 'medium', tagline: 'Thick, dimpled, rosemary and sea salt' },
      { id: 'fc_tomato',  label: 'Tomato & Olive',  region: 'Puglia',   time: 90, difficulty: 'medium', tagline: 'Cherry tomatoes, olives, baked golden' },
    ],
  },
  {
    id: 'arancini',
    name: 'Arancini',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'street_food',
    tags: ['rice-balls', 'fried', 'sicilian', 'street-food', 'ragu', 'mozzarella'],
    variants: [
      { id: 'ar_ragu',   label: 'Ragu & Mozzarella', region: 'Sicily',      time: 60, difficulty: 'hard',   tagline: 'Beef ragu centre, crispy panko shell' },
      { id: 'ar_funghi', label: 'Mushroom & Cheese', region: 'Pan-Italian', time: 55, difficulty: 'medium', tagline: 'Wild mushroom, fontina, vegetarian-friendly' },
    ],
  },
  {
    id: 'minestrone',
    name: 'Minestrone Soup',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'soup',
    tags: ['soup', 'vegetables', 'beans', 'pasta', 'healthy', 'vegetarian'],
    variants: [
      { id: 'mn_classic', label: 'Classic Minestrone', region: 'Northern Italy', time: 45, difficulty: 'easy', tagline: 'Seasonal veg, cannellini beans, pasta, pesto swirl' },
      { id: 'mn_summer',  label: 'Summer Garden',      region: 'Tuscany',        time: 35, difficulty: 'easy', tagline: 'Zucchini, green beans, fresh basil, light broth' },
    ],
  },
  {
    id: 'panna_cotta',
    name: 'Panna Cotta',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'dessert',
    tags: ['dessert', 'cream', 'gelatin', 'set', 'elegant', 'vanilla'],
    variants: [
      { id: 'pc_vanilla', label: 'Classic Vanilla',    region: 'Piedmont',    time: 20, difficulty: 'easy', tagline: 'Silky cream, berry coulis, wobbles perfectly' },
      { id: 'pc_coffee',  label: 'Coffee Panna Cotta', region: 'Pan-Italian', time: 20, difficulty: 'easy', tagline: 'Espresso-infused, dark chocolate drizzle' },
    ],
  },
  {
    id: 'gelato',
    name: 'Gelato',
    category: ['italian'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'dessert',
    tags: ['dessert', 'ice-cream', 'frozen', 'italian', 'chocolate'],
    variants: [
      { id: 'gl_stracciatella', label: 'Stracciatella', region: 'Bergamo', time: 30, difficulty: 'medium', tagline: 'Chocolate chip studded cream gelato' },
      { id: 'gl_pistachio',     label: 'Pistachio',     region: 'Sicily',  time: 30, difficulty: 'medium', tagline: 'Intensely nutty, vibrant green' },
      { id: 'gl_lemon',         label: 'Limone Sorbet', region: 'Amalfi',  time: 20, difficulty: 'easy',   tagline: 'Dairy-free lemon sorbet, palate cleanser' },
    ],
  },

  // ── CHINESE (new) ─────────────────────────────────────────────────────────────
  {
    id: 'sweet_sour_pork',
    name: 'Sweet and Sour Pork',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['pork', 'sweet', 'sour', 'cantonese', 'fried', 'peppers'],
    variants: [
      { id: 'ssp_cantonese', label: 'Cantonese Classic', region: 'Guangdong',  time: 40, difficulty: 'medium', tagline: 'Crispy pork, bell peppers, tangy pineapple sauce' },
      { id: 'ssp_healthier', label: 'Lighter Version',   region: 'Pan-Chinese',time: 30, difficulty: 'easy',   tagline: 'Air-fried pork, same glorious sauce' },
    ],
  },
  {
    id: 'xiao_long_bao',
    name: 'Xiao Long Bao',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'street_food',
    tags: ['dumplings', 'soup', 'pork', 'shanghainese', 'steamed', 'dim-sum'],
    variants: [
      { id: 'xlb_pork', label: 'Classic Pork', region: 'Shanghai', time: 90, difficulty: 'hard', tagline: 'Gelatine soup trapped inside thin pleated skin' },
      { id: 'xlb_crab', label: 'Crab & Pork',  region: 'Shanghai', time: 90, difficulty: 'hard', tagline: 'Hairy crab roe, luxurious seasonal variation' },
    ],
  },
  {
    id: 'chow_mein',
    name: 'Chow Mein',
    category: ['chinese'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['noodles', 'stir-fry', 'cantonese', 'chicken', 'vegetables'],
    variants: [
      { id: 'cm_chicken', label: 'Chicken Chow Mein', region: 'Guangdong',  time: 25, difficulty: 'easy',   tagline: 'Wok-charred noodles, crunchy veg, oyster sauce' },
      { id: 'cm_veggie',  label: 'Vegetable',         region: 'Pan-Chinese',time: 20, difficulty: 'easy',   tagline: 'Crispy noodles, seasonal vegetables, light soy' },
      { id: 'cm_beef',    label: 'Beef',              region: 'Guangdong',  time: 25, difficulty: 'medium', tagline: 'Silky beef strips, bean sprouts, wok breath' },
    ],
  },
  {
    id: 'hot_pot',
    name: 'Hot Pot',
    category: ['chinese'],
    spice_level: 'very_hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['communal', 'broth', 'sichuan', 'interactive', 'spicy', 'dinner'],
    variants: [
      { id: 'hp_sichuan', label: 'Sichuan Mala',   region: 'Sichuan',    time: 30, difficulty: 'easy', tagline: 'Numbing-spicy broth, meat, tofu, endless veg' },
      { id: 'hp_split',   label: 'Yin Yang Split', region: 'Pan-Chinese',time: 30, difficulty: 'easy', tagline: 'Half spicy, half clear broth — everyone wins' },
    ],
  },
  {
    id: 'char_siu',
    name: 'Char Siu',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['pork', 'bbq', 'cantonese', 'glazed', 'roasted', 'sweet'],
    variants: [
      { id: 'cs_oven', label: 'Oven Roasted', region: 'Guangdong',  time: 60, difficulty: 'medium', tagline: 'Honey-hoisin glaze, lacquered and caramelised' },
      { id: 'cs_air',  label: 'Air Fryer',   region: 'Pan-Chinese', time: 35, difficulty: 'easy',   tagline: 'Quicker cook, same sticky-sweet bark' },
    ],
  },
  {
    id: 'dan_dan_noodles',
    name: 'Dan Dan Noodles',
    category: ['chinese'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['noodles', 'sichuan', 'spicy', 'pork', 'sesame', 'street-food'],
    variants: [
      { id: 'ddn_classic', label: 'Sichuan Classic', region: 'Sichuan',    time: 30, difficulty: 'medium', tagline: 'Sesame paste, chilli oil, minced pork, bok choy' },
      { id: 'ddn_vegan',   label: 'Vegan Version',   region: 'Pan-Chinese',time: 25, difficulty: 'easy',   tagline: 'Mushroom mince, toasted sesame, just as punchy' },
    ],
  },
  {
    id: 'peking_duck',
    name: 'Peking Duck',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 3,
    sub_category: 'fine_dining',
    tags: ['duck', 'crispy-skin', 'beijing', 'pancakes', 'hoisin', 'celebration'],
    variants: [
      { id: 'pd_classic',    label: 'Full Classic',    region: 'Beijing',     time: 180, difficulty: 'hard', tagline: 'Air-dried duck, lacquer glaze, thin pancakes' },
      { id: 'pd_simplified', label: 'Home Simplified', region: 'Pan-Chinese', time: 90,  difficulty: 'hard', tagline: 'Achievable crackling skin, impressive result' },
    ],
  },
  {
    id: 'scallion_pancakes',
    name: 'Scallion Pancakes',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['pancakes', 'scallion', 'fried', 'flaky', 'vegetarian', 'street-food'],
    variants: [
      { id: 'sp_classic', label: 'Classic Flaky', region: 'Shanghai',   time: 40, difficulty: 'medium', tagline: 'Layered, flaky, crispy — dip in black vinegar' },
      { id: 'sp_quick',   label: 'Quick Pan-Fry', region: 'Pan-Chinese',time: 20, difficulty: 'easy',   tagline: 'Less fuss, still wonderfully chewy and crisp' },
    ],
  },
  {
    id: 'wonton_soup',
    name: 'Wonton Soup',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'soup',
    tags: ['dumplings', 'soup', 'pork', 'shrimp', 'cantonese', 'comfort'],
    variants: [
      { id: 'ws_clear', label: 'Clear Broth',   region: 'Guangdong', time: 35, difficulty: 'medium', tagline: 'Silky pork-shrimp wontons in crystal-clear broth' },
      { id: 'ws_spicy', label: 'Sichuan Spicy', region: 'Sichuan',   time: 35, difficulty: 'medium', tagline: 'Chilli oil bath, garlic, vinegar, lots of heat' },
    ],
  },
  {
    id: 'beef_broccoli',
    name: 'Beef and Broccoli',
    category: ['chinese'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['beef', 'broccoli', 'stir-fry', 'oyster-sauce', 'cantonese', 'quick'],
    variants: [
      { id: 'bb_classic', label: 'Classic Stir-Fry', region: 'Guangdong', time: 20, difficulty: 'easy', tagline: 'Velveted beef, wok-tossed broccoli, oyster sauce' },
    ],
  },
  {
    id: 'bao_buns',
    name: 'Bao Buns',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['steamed-bun', 'pork', 'street-food', 'fluffy', 'taiwanese'],
    variants: [
      { id: 'bao_pork',    label: 'Pork Belly',      region: 'Taiwan',     time: 90, difficulty: 'hard',   tagline: 'Braised pork belly, pickled mustard, cloud-like bun' },
      { id: 'bao_chicken', label: 'Crispy Chicken',  region: 'Pan-Chinese',time: 60, difficulty: 'medium', tagline: 'Fried chicken thigh, sriracha mayo, cucumber' },
      { id: 'bao_veggie',  label: 'Mushroom & Tofu', region: 'Pan-Chinese',time: 45, difficulty: 'medium', tagline: 'Shiitake, crispy tofu, hoisin glaze, vegan' },
    ],
  },
  {
    id: 'red_braised_pork',
    name: 'Red Braised Pork Belly',
    category: ['chinese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['pork-belly', 'braised', 'soy', 'hunan', 'comfort', 'slow-cook'],
    variants: [
      { id: 'rbp_hunan',    label: 'Hunan Style (Hong Shao Rou)', region: 'Hunan',   time: 90, difficulty: 'medium', tagline: 'Soy, sugar, wine, five-spice slow braise' },
      { id: 'rbp_shanghai', label: 'Shanghainese',                region: 'Shanghai',time: 90, difficulty: 'medium', tagline: 'Sweeter, with Shaoxing wine and rock sugar' },
    ],
  },
  {
    id: 'sichuan_dry_pot',
    name: 'Sichuan Dry Pot',
    category: ['chinese'],
    spice_level: 'very_hot',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['sichuan', 'spicy', 'numbing', 'stir-fry', 'mala', 'bold'],
    variants: [
      { id: 'sdp_mixed', label: 'Mixed Meat & Veg', region: 'Sichuan', time: 30, difficulty: 'medium', tagline: 'Mala spice, lotus root, potato, mixed proteins' },
      { id: 'sdp_veggie',label: 'Vegetable',        region: 'Sichuan', time: 25, difficulty: 'easy',   tagline: 'Full mala heat, all vegetables, just as satisfying' },
    ],
  },
  {
    id: 'salt_pepper_tofu',
    name: 'Salt and Pepper Tofu',
    category: ['chinese'],
    spice_level: 'medium',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['tofu', 'fried', 'salt-pepper', 'vegetarian', 'vegan', 'crispy'],
    variants: [
      { id: 'spt_deep', label: 'Deep Fried', region: 'Cantonese',  time: 20, difficulty: 'easy', tagline: 'Shatteringly crisp, scallion and chilli finish' },
      { id: 'spt_air',  label: 'Air Fried',  region: 'Pan-Chinese',time: 20, difficulty: 'easy', tagline: 'Lighter but equally crispy, less oil' },
    ],
  },

  // ── JAPANESE (new) ────────────────────────────────────────────────────────────
  {
    id: 'katsu_curry',
    name: 'Katsu Curry',
    category: ['japanese'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['curry', 'chicken', 'panko', 'fried', 'japanese', 'comfort'],
    variants: [
      { id: 'kc_chicken', label: 'Chicken Katsu',    region: 'Tokyo',         time: 40, difficulty: 'medium', tagline: 'Panko-crusted chicken, mild Japanese curry, rice' },
      { id: 'kc_pork',    label: 'Tonkatsu Curry',   region: 'Osaka',         time: 40, difficulty: 'medium', tagline: 'Thick pork cutlet, sweeter curry' },
      { id: 'kc_veggie',  label: 'Vegetable Katsu',  region: 'Pan-Japanese',  time: 35, difficulty: 'easy',   tagline: 'Aubergine or sweet potato, same golden crunch' },
    ],
  },
  {
    id: 'chicken_karaage',
    name: 'Chicken Karaage',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['chicken', 'fried', 'japanese', 'izakaya', 'ginger', 'soy'],
    variants: [
      { id: 'cka_classic', label: 'Classic Izakaya', region: 'Fukuoka', time: 30, difficulty: 'medium', tagline: 'Soy-ginger marinated, double-fried, ultra-crispy' },
      { id: 'cka_yuzu',    label: 'Yuzu & Shichimi', region: 'Osaka',   time: 30, difficulty: 'medium', tagline: 'Citrus-bright, seven-spice dust, kewpie dip' },
    ],
  },
  {
    id: 'yakisoba',
    name: 'Yakisoba',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['noodles', 'stir-fry', 'pork', 'street-food', 'japanese', 'quick'],
    variants: [
      { id: 'ys_classic', label: 'Classic Pork', region: 'Japan',        time: 20, difficulty: 'easy', tagline: 'Worcestershire-based sauce, pickled ginger, bonito' },
      { id: 'ys_seafood', label: 'Seafood',      region: 'Coastal Japan',time: 20, difficulty: 'easy', tagline: 'Squid and prawn, light soy, sesame oil finish' },
    ],
  },
  {
    id: 'udon',
    name: 'Udon',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['noodles', 'soup', 'thick', 'wheat', 'japanese', 'dashi'],
    variants: [
      { id: 'ud_kake',    label: 'Kake Udon (Hot)',   region: 'Tokyo', time: 20, difficulty: 'easy', tagline: 'Simple dashi broth, springy noodles, narutomaki' },
      { id: 'ud_yaki',    label: 'Yaki Udon',         region: 'Osaka', time: 20, difficulty: 'easy', tagline: 'Stir-fried, thick noodles, cabbage, pork, bonito' },
      { id: 'ud_kitsune', label: 'Kitsune Udon',      region: 'Osaka', time: 25, difficulty: 'easy', tagline: 'Sweet fried tofu on top, Osaka comfort classic' },
    ],
  },
  {
    id: 'onigiri',
    name: 'Onigiri',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['rice', 'portable', 'seaweed', 'snack', 'lunch', 'japanese'],
    variants: [
      { id: 'og_tuna',     label: 'Tuna Mayo', region: 'Pan-Japan', time: 20, difficulty: 'easy', tagline: 'Kewpie mayo tuna, wrapped in nori, perfect triangle' },
      { id: 'og_salmon',   label: 'Salmon',    region: 'Hokkaido',  time: 20, difficulty: 'easy', tagline: 'Flaked grilled salmon, subtle umami' },
      { id: 'og_umeboshi', label: 'Umeboshi',  region: 'Pan-Japan', time: 15, difficulty: 'easy', tagline: 'Pickled plum centre, traditional and refreshing' },
    ],
  },
  {
    id: 'takoyaki',
    name: 'Takoyaki',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['octopus', 'balls', 'street-food', 'osaka', 'japanese', 'snack'],
    variants: [
      { id: 'tk_classic', label: 'Classic Osaka', region: 'Osaka',     time: 30, difficulty: 'hard', tagline: 'Octopus balls, okonomi sauce, kewpie, dancing bonito' },
      { id: 'tk_cheese',  label: 'Cheese Filled', region: 'Pan-Japan', time: 30, difficulty: 'hard', tagline: 'Melted cheese inside, crispy shell' },
    ],
  },
  {
    id: 'gyudon',
    name: 'Gyudon',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['beef', 'rice-bowl', 'donburi', 'quick', 'japanese', 'onion'],
    variants: [
      { id: 'gd_yoshinoya', label: 'Yoshinoya Style', region: 'Tokyo',     time: 20, difficulty: 'easy', tagline: 'Thinly sliced beef, sweet-salty dashi, raw egg' },
      { id: 'gd_cheese',    label: 'Cheese Gyudon',   region: 'Pan-Japan', time: 20, difficulty: 'easy', tagline: 'Melted cheese variation — Tokyo trend staple' },
    ],
  },
  {
    id: 'tonkatsu',
    name: 'Tonkatsu',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['pork', 'panko', 'fried', 'japanese', 'cutlet', 'cabbage'],
    variants: [
      { id: 'tnk_hire', label: 'Hire (Fillet)', region: 'Tokyo', time: 25, difficulty: 'medium', tagline: 'Lean pork fillet, shatteringly crisp panko crust' },
      { id: 'tnk_rosu', label: 'Rosu (Loin)',   region: 'Osaka', time: 25, difficulty: 'medium', tagline: 'Juicy loin, more fat, extra flavour' },
    ],
  },
  {
    id: 'omurice',
    name: 'Omurice',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['omelette', 'rice', 'ketchup', 'japanese', 'comfort', 'fluffy'],
    variants: [
      { id: 'om_classic', label: 'Classic Wrapped', region: 'Osaka', time: 25, difficulty: 'medium', tagline: 'Ketchup fried rice, thin omelette wrap' },
      { id: 'om_fluffy',  label: 'Fluffy Torchon', region: 'Tokyo', time: 25, difficulty: 'hard',   tagline: 'Soft silky omelette draped over rice, slice open' },
    ],
  },
  {
    id: 'japanese_curry',
    name: 'Japanese Curry Rice',
    category: ['japanese'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['curry', 'rice', 'roux', 'japanese', 'comfort', 'potato', 'carrot'],
    variants: [
      { id: 'jc_chicken', label: 'Chicken',   region: 'Pan-Japan', time: 45, difficulty: 'easy', tagline: 'Golden roux curry, chunks of potato and carrot' },
      { id: 'jc_beef',    label: 'Beef',      region: 'Pan-Japan', time: 55, difficulty: 'easy', tagline: 'Slow-simmered beef, rich and thick sauce' },
      { id: 'jc_veggie',  label: 'Vegetable', region: 'Pan-Japan', time: 40, difficulty: 'easy', tagline: 'Root vegetables, mushrooms, vegan curry block' },
    ],
  },
  {
    id: 'katsudon',
    name: 'Katsudon',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['pork', 'rice-bowl', 'egg', 'donburi', 'japanese', 'comfort'],
    variants: [
      { id: 'kd_classic', label: 'Classic Katsudon', region: 'Tokyo', time: 30, difficulty: 'medium', tagline: 'Tonkatsu simmered in dashi-egg, over steamed rice' },
    ],
  },
  {
    id: 'soba_noodles',
    name: 'Soba Noodles',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['buckwheat', 'noodles', 'cold', 'dipping', 'japanese', 'healthy'],
    variants: [
      { id: 'sb_cold', label: 'Zaru Soba (Cold)', region: 'Tokyo',     time: 15, difficulty: 'easy', tagline: 'Chilled buckwheat, tsuyu dipping sauce, wasabi' },
      { id: 'sb_hot',  label: 'Kake Soba (Hot)', region: 'Pan-Japan', time: 20, difficulty: 'easy', tagline: 'Dashi broth, hot soba, tempura on top' },
    ],
  },
  {
    id: 'matcha_cheesecake',
    name: 'Matcha Cheesecake',
    category: ['japanese'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 2,
    sub_category: 'dessert',
    tags: ['matcha', 'cheesecake', 'green-tea', 'japanese', 'dessert', 'baking'],
    variants: [
      { id: 'mc_basque',   label: 'Basque Burnt Style', region: 'Japan', time: 50, difficulty: 'medium', tagline: 'Bittersweet matcha, caramelised top, creamy centre' },
      { id: 'mc_japanese', label: 'Japanese Cotton',    region: 'Tokyo', time: 60, difficulty: 'hard',   tagline: 'Cloud-light souffle style, delicate and wobbly' },
    ],
  },

  // ── KOREAN (new) ──────────────────────────────────────────────────────────────
  {
    id: 'tteokbokki',
    name: 'Tteokbokki',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['rice-cakes', 'spicy', 'street-food', 'gochujang', 'korean'],
    variants: [
      { id: 'ttk_classic', label: 'Classic Street',  region: 'Seoul', time: 20, difficulty: 'easy', tagline: 'Chewy rice cakes, fiery gochujang, fish cake' },
      { id: 'ttk_cream',   label: 'Rose Tteokbokki', region: 'Seoul', time: 25, difficulty: 'easy', tagline: 'Creamy gochujang blush sauce — viral Korean trend' },
    ],
  },
  {
    id: 'japchae',
    name: 'Japchae',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['glass-noodles', 'stir-fry', 'korean', 'vegetables', 'beef', 'sesame'],
    variants: [
      { id: 'jc_classic', label: 'Classic', region: 'Seoul',      time: 35, difficulty: 'medium', tagline: 'Glass noodles, colourful veg, beef, sesame soy dressing' },
      { id: 'jc_veggie',  label: 'Veggie',  region: 'Pan-Korean', time: 30, difficulty: 'easy',   tagline: 'All vegetables, just as elegant and flavourful' },
    ],
  },
  {
    id: 'bulgogi',
    name: 'Bulgogi',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['beef', 'grilled', 'korean', 'sweet', 'soy', 'bbq', 'marinated'],
    variants: [
      { id: 'bg_classic', label: 'Classic Grilled', region: 'Seoul',      time: 30, difficulty: 'easy', tagline: 'Sweet soy marinated beef, grilled or pan-seared' },
      { id: 'bg_ssam',    label: 'Ssam Wrap',       region: 'Pan-Korean', time: 30, difficulty: 'easy', tagline: 'Wrapped in perilla leaves, garlic, fermented paste' },
    ],
  },
  {
    id: 'budae_jjigae',
    name: 'Army Stew (Budae Jjigae)',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['stew', 'spam', 'sausage', 'ramen', 'korean-american', 'fusion', 'spicy'],
    variants: [
      { id: 'bj_classic', label: 'Classic Army', region: 'Uijeongbu', time: 25, difficulty: 'easy', tagline: 'Spam, sausage, baked beans, ramen, spicy kimchi broth' },
    ],
  },
  {
    id: 'kimchi_fried_rice',
    name: 'Kimchi Fried Rice',
    category: ['korean'],
    spice_level: 'medium',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['kimchi', 'fried-rice', 'korean', 'quick', 'spicy', 'egg'],
    variants: [
      { id: 'kfr_classic', label: 'Classic',    region: 'Pan-Korean', time: 15, difficulty: 'easy', tagline: 'Sour kimchi, gochujang, fried egg on top, sesame oil' },
      { id: 'kfr_spam',    label: 'Spam Style', region: 'Seoul',      time: 15, difficulty: 'easy', tagline: 'Crispy spam cubes, extra indulgent Korean staple' },
    ],
  },
  {
    id: 'hotteok',
    name: 'Hotteok',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['pancake', 'sweet', 'cinnamon', 'street-food', 'korean', 'dessert'],
    variants: [
      { id: 'ht_sweet', label: 'Sweet Cinnamon', region: 'Seoul', time: 30, difficulty: 'medium', tagline: 'Brown sugar and cinnamon filling, crispy outside' },
      { id: 'ht_seeds', label: 'Seed & Nut',     region: 'Busan', time: 30, difficulty: 'medium', tagline: 'Sunflower seeds, almonds, honey — richer filling' },
    ],
  },
  {
    id: 'samgyeopsal',
    name: 'Samgyeopsal',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'popular',
    tags: ['pork-belly', 'grilled', 'bbq', 'korean', 'dipping', 'lettuce-wrap'],
    variants: [
      { id: 'sgp_classic',    label: 'Classic Grill', region: 'Seoul',      time: 25, difficulty: 'easy', tagline: 'Thick pork belly, table grill, ssamjang, garlic, kimchi' },
      { id: 'sgp_marinated',  label: 'Marinated',     region: 'Pan-Korean', time: 30, difficulty: 'easy', tagline: 'Doenjang-marinated, extra depth' },
    ],
  },
  {
    id: 'sundubu_jjigae',
    name: 'Sundubu Jjigae',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'comfort',
    tags: ['tofu', 'stew', 'spicy', 'seafood', 'korean', 'silken'],
    variants: [
      { id: 'sdj_seafood', label: 'Seafood',    region: 'Seoul',      time: 20, difficulty: 'easy', tagline: 'Clams, shrimp, silken tofu, raw egg cracked at table' },
      { id: 'sdj_veggie',  label: 'Vegetable',  region: 'Pan-Korean', time: 20, difficulty: 'easy', tagline: 'Mushroom-based broth, silken tofu, kimchi' },
    ],
  },
  {
    id: 'gimbap',
    name: 'Gimbap',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'snack',
    tags: ['rice', 'seaweed', 'korean', 'lunch', 'portable', 'picnic'],
    variants: [
      { id: 'gb_classic', label: 'Classic',   region: 'Pan-Korean', time: 30, difficulty: 'medium', tagline: 'Ham, spinach, egg, pickled radish, sesame rice roll' },
      { id: 'gb_tuna',    label: 'Tuna Mayo', region: 'Seoul',      time: 25, difficulty: 'easy',   tagline: 'Kewpie tuna, crispy outside when pan-fried' },
    ],
  },
  {
    id: 'dakgalbi',
    name: 'Dakgalbi',
    category: ['korean'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['chicken', 'spicy', 'stir-fry', 'gochujang', 'korean', 'cheese'],
    variants: [
      { id: 'dkg_classic', label: 'Classic', region: 'Chuncheon', time: 30, difficulty: 'easy', tagline: 'Spicy chicken, sweet potato, cabbage, rice cake' },
      { id: 'dkg_cheese',  label: 'Cheese',  region: 'Seoul',     time: 30, difficulty: 'easy', tagline: 'Melted cheese dome — the viral cheese pull moment' },
    ],
  },
  {
    id: 'galbi',
    name: 'Galbi',
    category: ['korean'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 3,
    sub_category: 'popular',
    tags: ['beef-ribs', 'grilled', 'korean-bbq', 'sweet', 'soy', 'celebration'],
    variants: [
      { id: 'gal_la',  label: 'LA Galbi',   region: 'Los Angeles / Seoul', time: 30, difficulty: 'easy', tagline: 'Flanken-cut short ribs, overnight marinade, charred' },
      { id: 'gal_gui', label: 'Galbi-gui',  region: 'Seoul',               time: 30, difficulty: 'easy', tagline: 'Traditional full-bone cut, grill table style' },
    ],
  },
  // ── THAI (new) ────────────────────────────────────────────────────────────────
  {
    id: 'thai_basil_chicken',
    name: 'Thai Basil Chicken (Pad Krapao)',
    category: ['thai'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['chicken', 'basil', 'stir-fry', 'thai', 'spicy', 'quick'],
    variants: [
      { id: 'tbc_classic', label: 'Classic Bangkok', region: 'Bangkok', time: 15, difficulty: 'easy', tagline: 'Minced chicken, Thai holy basil, fried egg on rice' },
      { id: 'tbc_crispy',  label: 'Crispy Pork',     region: 'Bangkok', time: 20, difficulty: 'easy', tagline: 'Crispy pork mince variation, extra texture' },
    ],
  },
  {
    id: 'red_curry_thai',
    name: 'Thai Red Curry',
    category: ['thai'],
    spice_level: 'hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['curry', 'coconut', 'red', 'chicken', 'thai', 'spicy'],
    variants: [
      { id: 'rc_chicken', label: 'Chicken',   region: 'Central Thailand', time: 30, difficulty: 'easy', tagline: 'Coconut milk, bamboo shoots, kaffir lime leaves' },
      { id: 'rc_duck',    label: 'Roast Duck',region: 'Bangkok',          time: 25, difficulty: 'easy', tagline: 'Rich duck, lychee, cherry tomatoes' },
      { id: 'rc_veggie',  label: 'Vegetable', region: 'Pan-Thai',         time: 25, difficulty: 'easy', tagline: 'Tofu, sweet potato, courgette, vegan-friendly' },
    ],
  },
  {
    id: 'pineapple_fried_rice',
    name: 'Pineapple Fried Rice',
    category: ['thai'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['rice', 'pineapple', 'fried-rice', 'thai', 'sweet-savoury', 'prawn'],
    variants: [
      { id: 'pfr_shrimp', label: 'Shrimp & Pineapple', region: 'Thailand', time: 20, difficulty: 'easy', tagline: 'Served in pineapple shell, cashews, raisins, curried' },
      { id: 'pfr_veggie', label: 'Vegetable',           region: 'Thailand', time: 20, difficulty: 'easy', tagline: 'No meat, same tropical sweet-savoury balance' },
    ],
  },
  {
    id: 'pad_see_ew',
    name: 'Pad See Ew',
    category: ['thai'],
    spice_level: 'none',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['noodles', 'stir-fry', 'soy', 'egg', 'thai', 'wide-noodles', 'quick'],
    variants: [
      { id: 'pse_chicken', label: 'Chicken', region: 'Bangkok', time: 15, difficulty: 'easy', tagline: 'Wide rice noodles, sweet soy, Chinese broccoli, egg' },
      { id: 'pse_beef',    label: 'Beef',    region: 'Bangkok', time: 15, difficulty: 'easy', tagline: 'Charred beef, wok hei, same comforting dark sauce' },
    ],
  },
  {
    id: 'papaya_salad',
    name: 'Papaya Salad (Som Tum)',
    category: ['thai'],
    spice_level: 'very_hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'salad',
    tags: ['salad', 'papaya', 'spicy', 'thai', 'lime', 'crunchy', 'sour'],
    variants: [
      { id: 'ps_thai', label: 'Thai Style', region: 'Isan',                 time: 15, difficulty: 'easy', tagline: 'Green papaya, fish sauce, lime, dried shrimp, chilli' },
      { id: 'ps_lao',  label: 'Lao Style',  region: 'Northeast Thailand',   time: 15, difficulty: 'easy', tagline: 'Fermented fish paste version, deeply funky and hot' },
    ],
  },
  {
    id: 'drunken_noodles',
    name: 'Drunken Noodles (Pad Kee Mao)',
    category: ['thai'],
    spice_level: 'very_hot',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'popular',
    tags: ['noodles', 'spicy', 'basil', 'thai', 'stir-fry', 'wide-noodles'],
    variants: [
      { id: 'dn_chicken', label: 'Chicken', region: 'Bangkok', time: 20, difficulty: 'easy', tagline: 'Wide noodles, Thai basil, fiery chilli, oyster sauce' },
      { id: 'dn_seafood', label: 'Seafood', region: 'Bangkok', time: 20, difficulty: 'easy', tagline: 'Mixed seafood, spicy, great any time of day' },
    ],
  },
  {
    id: 'massaman_curry',
    name: 'Massaman Curry',
    category: ['thai'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 2,
    sub_category: 'comfort',
    tags: ['curry', 'coconut', 'peanut', 'potato', 'thai', 'mild', 'slow-cook'],
    variants: [
      { id: 'mc_beef',    label: 'Beef',    region: 'Southern Thailand', time: 60, difficulty: 'medium', tagline: 'Tender beef, potato, peanuts, warming spices' },
      { id: 'mc_chicken', label: 'Chicken', region: 'Southern Thailand', time: 40, difficulty: 'easy',   tagline: 'Milder and quicker, great weeknight curry' },
    ],
  },
  {
    id: 'satay_chicken',
    name: 'Satay Chicken',
    category: ['thai'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['chicken', 'peanut', 'skewers', 'grilled', 'thai', 'street-food'],
    variants: [
      { id: 'sc_thai', label: 'Thai Satay',  region: 'Bangkok',           time: 30, difficulty: 'easy', tagline: 'Lemongrass-turmeric skewers, rich peanut sauce, ajad' },
      { id: 'sc_malay',label: 'Malay Style', region: 'Southern Thailand', time: 30, difficulty: 'easy', tagline: 'Sweeter spice profile, cucumber relish' },
    ],
  },
  {
    id: 'thai_iced_tea',
    name: 'Thai Iced Tea',
    category: ['thai'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'drinks',
    tags: ['drink', 'tea', 'iced', 'sweet', 'orange', 'condensed-milk', 'thai'],
    variants: [
      { id: 'tit_classic',   label: 'Classic',  region: 'Bangkok',   time: 10, difficulty: 'easy', tagline: 'Spiced black tea, condensed milk, evaporated milk, ice' },
      { id: 'tit_dairy_free',label: 'Oat Milk', region: 'Pan-Thai',  time: 10, difficulty: 'easy', tagline: 'Same colour and sweetness, plant-based milk' },
    ],
  },
  {
    id: 'tom_kha_gai',
    name: 'Tom Kha Gai',
    category: ['thai'],
    spice_level: 'mild',
    is_vegetarian: false,
    cost_level: 1,
    sub_category: 'soup',
    tags: ['soup', 'coconut', 'galangal', 'lemongrass', 'chicken', 'thai'],
    variants: [
      { id: 'tkg_classic',  label: 'Classic Chicken', region: 'Central Thailand', time: 25, difficulty: 'easy', tagline: 'Galangal, lemongrass, kaffir lime, creamy coconut' },
      { id: 'tkg_mushroom', label: 'Mushroom',         region: 'Pan-Thai',        time: 25, difficulty: 'easy', tagline: 'Oyster mushrooms, vegan, same aromatic broth' },
    ],
  },
  {
    id: 'thai_fried_bananas',
    name: 'Thai Fried Bananas',
    category: ['thai'],
    spice_level: 'none',
    is_vegetarian: true,
    cost_level: 1,
    sub_category: 'street_food',
    tags: ['banana', 'fried', 'sweet', 'street-food', 'thai', 'dessert', 'snack'],
    variants: [
      { id: 'tfb_classic', label: 'Kluay Khaek', region: 'Bangkok', time: 20, difficulty: 'easy', tagline: 'Coconut-sesame batter, crispy, sweet and sticky' },
    ],
  },

  // ── MEXICAN (new) ─────────────────────────────────────────────────────────────
  {
    id: 'quesadilla', name: 'Quesadillas', category: ['mexican'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['tortilla', 'cheese', 'quick', 'mexican', 'chicken', 'melted'],
    variants: [
      { id: 'qs_chicken', label: 'Chicken & Cheese', region: 'Mexico', time: 15, difficulty: 'easy', tagline: 'Gooey cheese, seasoned chicken, golden toasted tortilla' },
      { id: 'qs_veggie',  label: 'Veggie',           region: 'Mexico', time: 15, difficulty: 'easy', tagline: 'Black beans, corn, peppers, three cheeses' },
    ],
  },
  {
    id: 'burritos', name: 'Burritos', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['wrap', 'beans', 'rice', 'chicken', 'mexican', 'lunch'],
    variants: [
      { id: 'br_chicken', label: 'Chicken',      region: 'Baja California', time: 30, difficulty: 'easy', tagline: 'Seasoned chicken, rice, beans, sour cream, guac' },
      { id: 'br_smash',   label: 'Smash Burrito', region: 'Mexico City',    time: 25, difficulty: 'easy', tagline: 'Pressed and toasted — crispy everywhere' },
    ],
  },
  {
    id: 'churros', name: 'Churros', category: ['mexican'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['dessert', 'fried', 'cinnamon', 'sugar', 'chocolate-dip', 'street-food'],
    variants: [
      { id: 'ch_classic', label: 'Classic with Chocolate',  region: 'Mexico City', time: 30, difficulty: 'medium', tagline: 'Crispy outside, fluffy inside, thick chocolate sauce' },
      { id: 'ch_filled',  label: 'Dulce de Leche Filled',  region: 'Mexico',      time: 35, difficulty: 'hard',   tagline: 'Caramel-filled, rolled in cinnamon sugar' },
    ],
  },
  {
    id: 'nachos', name: 'Nachos', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'snack',
    tags: ['chips', 'cheese', 'guac', 'sharing', 'party-food', 'mexican'],
    variants: [
      { id: 'nc_loaded', label: 'Fully Loaded',  region: 'Tex-Mex', time: 25, difficulty: 'easy', tagline: 'Beef, three cheeses, jalapenos, guac, pico de gallo' },
      { id: 'nc_veggie', label: 'Veggie Supreme',region: 'Tex-Mex', time: 20, difficulty: 'easy', tagline: 'Black beans, corn, peppers, avocado crema' },
    ],
  },
  {
    id: 'birria_tacos', name: 'Birria Tacos', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['tacos', 'beef', 'dipping', 'consomme', 'mexican', 'viral', 'braised'],
    variants: [
      { id: 'bt_beef',    label: 'Beef Birria', region: 'Jalisco',     time: 120, difficulty: 'hard',   tagline: 'Chilli-braised beef, crispy dipped tacos, consomme' },
      { id: 'bt_chicken', label: 'Chicken',     region: 'Pan-Mexican', time: 60,  difficulty: 'medium', tagline: 'Quicker version, same dipping experience' },
    ],
  },
  {
    id: 'elote', name: 'Elote (Mexican Street Corn)', category: ['mexican'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'street_food',
    tags: ['corn', 'street-food', 'chilli', 'cheese', 'lime', 'mexican', 'vegetarian'],
    variants: [
      { id: 'el_cob', label: 'On the Cob',    region: 'Mexico City', time: 20, difficulty: 'easy', tagline: 'Grilled corn, mayo, cotija, chilli powder, lime' },
      { id: 'el_cup', label: 'Elote en Vaso', region: 'Mexico',      time: 15, difficulty: 'easy', tagline: 'Cup version, same toppings, easier to eat' },
    ],
  },
  {
    id: 'pozole', name: 'Pozole', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'comfort',
    tags: ['soup', 'hominy', 'pork', 'mexican', 'celebration', 'comfort'],
    variants: [
      { id: 'pz_rojo',  label: 'Rojo (Red)',   region: 'Jalisco',  time: 90, difficulty: 'medium', tagline: 'Pork shoulder, dried chillies, hominy corn' },
      { id: 'pz_verde', label: 'Verde (Green)',region: 'Guerrero', time: 80, difficulty: 'medium', tagline: 'Tomatillo-based, chicken, pepitas, avocado' },
    ],
  },
  {
    id: 'birria_mexican_rice', name: 'Mexican Rice', category: ['mexican'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['rice', 'tomato', 'mexican', 'side', 'vegetarian', 'cumin'],
    variants: [
      { id: 'mr_classic', label: 'Classic Arroz Rojo', region: 'Mexico', time: 30, difficulty: 'easy', tagline: 'Toasted rice, tomato, garlic, cumin — the perfect side' },
    ],
  },
  {
    id: 'mole_poblano', name: 'Mole Poblano', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'fine_dining',
    tags: ['mole', 'chocolate', 'chilli', 'chicken', 'mexican', 'complex', 'celebration'],
    variants: [
      { id: 'mp_traditional', label: 'Traditional', region: 'Puebla',      time: 120, difficulty: 'hard',   tagline: 'Over 20 ingredients, chocolate, dried chillies, spices' },
      { id: 'mp_quick',       label: 'Weeknight',   region: 'Pan-Mexican', time: 45,  difficulty: 'medium', tagline: 'Paste-based shortcut, still deeply complex' },
    ],
  },
  {
    id: 'fajitas', name: 'Fajitas', category: ['mexican'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['chicken', 'peppers', 'sizzling', 'tex-mex', 'tortilla', 'build-your-own'],
    variants: [
      { id: 'fj_chicken', label: 'Chicken', region: 'Tex-Mex', time: 25, difficulty: 'easy', tagline: 'Sizzling chicken and peppers, load your own tortilla' },
      { id: 'fj_steak',   label: 'Steak',   region: 'Tex-Mex', time: 25, difficulty: 'easy', tagline: 'Skirt steak, charred onions, sour cream' },
    ],
  },
  {
    id: 'horchata', name: 'Horchata', category: ['mexican'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['drink', 'rice', 'cinnamon', 'sweet', 'cold', 'mexican', 'no-cook'],
    variants: [
      { id: 'hc_classic', label: 'Classic Mexican', region: 'Mexico', time: 15, difficulty: 'easy', tagline: 'Soaked rice, cinnamon, vanilla, sweetened, iced' },
    ],
  },
  // ── MIDDLE EASTERN (new) ──────────────────────────────────────────────────────
  {
    id: 'shakshuka', name: 'Shakshuka', category: ['middle_eastern'], spice_level: 'medium',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['eggs', 'tomato', 'pepper', 'middle-eastern', 'vegetarian', 'breakfast'],
    variants: [
      { id: 'shk_classic', label: 'Classic Red',    region: 'Israel / Tunisia', time: 25, difficulty: 'easy', tagline: 'Spiced tomato sauce, eggs poached inside, harissa' },
      { id: 'shk_green',   label: 'Green Shakshuka',region: 'Israel',           time: 25, difficulty: 'easy', tagline: 'Spinach, tomatillo, herbs — vibrant and lighter' },
    ],
  },
  {
    id: 'baba_ganoush', name: 'Baba Ganoush', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'snack',
    tags: ['aubergine', 'dip', 'smoky', 'tahini', 'vegan', 'middle-eastern'],
    variants: [
      { id: 'bg_classic', label: 'Classic', region: 'Lebanon', time: 35, difficulty: 'easy', tagline: 'Flame-charred aubergine, tahini, lemon, olive oil' },
    ],
  },
  {
    id: 'fattoush', name: 'Fattoush', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'salad',
    tags: ['salad', 'pita', 'sumac', 'vegetables', 'lebanese', 'vegan'],
    variants: [
      { id: 'ft_classic', label: 'Classic Lebanese', region: 'Lebanon', time: 20, difficulty: 'easy', tagline: 'Toasted pita chips, sumac dressing, radish, pomegranate' },
    ],
  },
  {
    id: 'baklava', name: 'Baklava', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['pastry', 'nuts', 'honey', 'syrup', 'filo', 'middle-eastern', 'dessert'],
    variants: [
      { id: 'bk_pistachio', label: 'Pistachio', region: 'Turkey / Lebanon', time: 75, difficulty: 'hard', tagline: 'Forty layers of filo, pistachio, rose syrup' },
      { id: 'bk_walnut',    label: 'Walnut',    region: 'Greece / Turkey',  time: 70, difficulty: 'hard', tagline: 'Walnut and cinnamon filling, honey soak' },
    ],
  },
  {
    id: 'mujadara', name: 'Mujadara', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['lentils', 'rice', 'caramelised-onion', 'vegan', 'lebanese', 'healthy'],
    variants: [
      { id: 'mj_classic', label: 'Classic', region: 'Lebanon', time: 45, difficulty: 'easy', tagline: 'Lentils and rice, deeply caramelised onions, cumin' },
    ],
  },
  {
    id: 'beef_shawarma_bowl', name: 'Beef Shawarma Bowl', category: ['middle_eastern'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['beef', 'shawarma', 'bowl', 'middle-eastern', 'rice', 'garlic-sauce'],
    variants: [
      { id: 'bsb_bowl', label: 'Rice Bowl', region: 'Lebanon',         time: 40, difficulty: 'medium', tagline: 'Spiced beef, garlic toum, pickles, fattoush, rice' },
      { id: 'bsb_wrap', label: 'Wrap',      region: 'Pan-Middle East', time: 35, difficulty: 'easy',   tagline: 'Pita-wrapped, tahini drizzle, on the go' },
    ],
  },
  {
    id: 'kunafa', name: 'Kunafa', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['pastry', 'cheese', 'sweet', 'syrup', 'middle-eastern', 'dessert'],
    variants: [
      { id: 'kn_nablus', label: 'Nabulsi Style', region: 'Palestine', time: 45, difficulty: 'hard',   tagline: 'Shredded pastry, stretchy cheese, orange blossom syrup' },
      { id: 'kn_cream',  label: 'Cream Filled',  region: 'Lebanon',   time: 40, difficulty: 'medium', tagline: 'Ashta cream filling, crispy top, pistachio dust' },
    ],
  },
  {
    id: 'pita_bread', name: 'Pita Bread', category: ['middle_eastern'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['bread', 'flatbread', 'vegan', 'middle-eastern', 'baking', 'pocket'],
    variants: [
      { id: 'pt_oven',     label: 'Oven Baked', region: 'Pan-Middle East', time: 30, difficulty: 'medium', tagline: 'Puffed pockets, soft inside, charred spots' },
      { id: 'pt_stovetop', label: 'Stovetop',   region: 'Pan-Middle East', time: 20, difficulty: 'easy',   tagline: 'Skillet pita — quick, slightly charred, fluffy' },
    ],
  },
  {
    id: 'lentil_soup_me', name: 'Lentil Soup', category: ['middle_eastern'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'soup',
    tags: ['lentils', 'soup', 'cumin', 'middle-eastern', 'vegan', 'healthy', 'comfort'],
    variants: [
      { id: 'ls_classic', label: 'Red Lentil',   region: 'Lebanon / Turkey', time: 30, difficulty: 'easy', tagline: 'Blended red lentils, cumin, lemon, crispy onion topping' },
      { id: 'ls_green',   label: 'Green Lentil', region: 'Pan-Middle East',  time: 35, difficulty: 'easy', tagline: 'Chunky, hearty, Swiss chard added for body' },
    ],
  },
  {
    id: 'chicken_kabsa', name: 'Chicken Kabsa', category: ['middle_eastern'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['rice', 'chicken', 'saudi', 'aromatic', 'celebration', 'saffron'],
    variants: [
      { id: 'ck_classic', label: 'Saudi Classic', region: 'Saudi Arabia', time: 75, difficulty: 'medium', tagline: 'Spiced basmati, whole roast chicken, rose water, nuts' },
    ],
  },

  // ── AMERICAN (new) ────────────────────────────────────────────────────────────
  {
    id: 'buffalo_wings', name: 'Buffalo Wings', category: ['american'], spice_level: 'hot',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['chicken', 'spicy', 'wings', 'buffalo', 'american', 'game-day'],
    variants: [
      { id: 'bw_classic', label: 'Classic Buffalo', region: 'Buffalo NY',  time: 40, difficulty: 'easy', tagline: "Deep-fried, Frank's hot sauce, butter, blue cheese dip" },
      { id: 'bw_baked',   label: 'Baked Crispy',   region: 'Pan-American',time: 45, difficulty: 'easy', tagline: 'Baking powder trick, no frying, same crunch' },
      { id: 'bw_honey',   label: 'Honey Garlic',   region: 'Pan-American',time: 40, difficulty: 'easy', tagline: 'Sweet-sticky glaze, mild heat, crowd favourite' },
    ],
  },
  {
    id: 'philly_cheesesteak', name: 'Philly Cheesesteak', category: ['american'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['beef', 'cheese', 'sandwich', 'philadelphia', 'american', 'hoagie'],
    variants: [
      { id: 'pc_whiz',      label: 'Cheese Whiz',   region: 'Philadelphia', time: 20, difficulty: 'easy', tagline: 'Thin ribeye, Cheez Whiz, hoagie roll — the original' },
      { id: 'pc_provolone', label: 'Provolone',      region: 'Philadelphia', time: 20, difficulty: 'easy', tagline: 'Provolone, mushrooms and peppers version' },
    ],
  },
  {
    id: 'southern_fried_chicken', name: 'Southern Fried Chicken', category: ['american'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['chicken', 'fried', 'southern', 'crispy', 'buttermilk', 'american'],
    variants: [
      { id: 'fc_classic',   label: 'Classic Southern', region: 'American South', time: 45, difficulty: 'medium', tagline: 'Buttermilk brine, seasoned flour, deep fried golden' },
      { id: 'fc_nashville', label: 'Nashville Hot',    region: 'Nashville TN',   time: 45, difficulty: 'medium', tagline: 'Cayenne paste on top, white bread, pickles, very hot' },
    ],
  },
  {
    id: 'fluffy_pancakes', name: 'Fluffy Pancakes', category: ['american'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['breakfast', 'pancake', 'maple-syrup', 'fluffy', 'vegetarian', 'american'],
    variants: [
      { id: 'pk_classic',  label: 'Classic Stack',  region: 'Pan-American',      time: 20, difficulty: 'easy', tagline: 'Light and fluffy, butter, maple syrup, blueberries' },
      { id: 'pk_japanese', label: 'Souffle Style',  region: 'Japanese-American', time: 25, difficulty: 'hard', tagline: 'Extra tall, jiggly, cotton-cloud pancakes' },
    ],
  },
  {
    id: 'apple_pie', name: 'Apple Pie', category: ['american'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['pie', 'apple', 'cinnamon', 'baking', 'american', 'dessert', 'classic'],
    variants: [
      { id: 'ap_classic', label: 'Classic Double-Crust', region: 'Pan-American', time: 90, difficulty: 'medium', tagline: 'Buttery pastry, spiced apple filling, lattice top' },
      { id: 'ap_dutch',   label: 'Dutch Apple',         region: 'Pan-American', time: 75, difficulty: 'easy',   tagline: 'Crumble topping instead of pastry lid, easier' },
    ],
  },
  {
    id: 'cornbread', name: 'Cornbread', category: ['american'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['bread', 'cornmeal', 'southern', 'baking', 'vegetarian', 'american'],
    variants: [
      { id: 'cb_cast_iron', label: 'Cast Iron Classic',  region: 'American South', time: 30, difficulty: 'easy', tagline: 'Crispy bottom, tender crumb, slightly sweet' },
      { id: 'cb_jalapeno',  label: 'Jalapeno Cheddar',  region: 'Tex-Mex',        time: 30, difficulty: 'easy', tagline: 'Spicy, cheesy twist, perfect with chilli' },
    ],
  },
  {
    id: 'loaded_fries', name: 'Loaded Fries', category: ['american'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'snack',
    tags: ['fries', 'cheese', 'loaded', 'fast-food', 'american', 'sharing'],
    variants: [
      { id: 'lf_cheese', label: 'Cheese & Bacon', region: 'Pan-American', time: 30, difficulty: 'easy', tagline: 'Crispy fries, nacho cheese, bacon bits, sour cream' },
      { id: 'lf_chilli', label: 'Chilli Fries',   region: 'Tex-Mex',     time: 35, difficulty: 'easy', tagline: 'Beef chilli, cheddar, jalapenos, loaded to the brim' },
    ],
  },
  {
    id: 'caesar_salad', name: 'Caesar Salad', category: ['american'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'salad',
    tags: ['salad', 'romaine', 'croutons', 'parmesan', 'anchovy', 'classic'],
    variants: [
      { id: 'cs_classic', label: 'Classic',          region: 'Tijuana / America', time: 20, difficulty: 'easy', tagline: 'Romaine, house dressing, anchovies, shaved parmesan' },
      { id: 'cs_chicken', label: 'Grilled Chicken',  region: 'Pan-American',      time: 25, difficulty: 'easy', tagline: 'Grilled chicken breast on top, meal-sized' },
    ],
  },
  {
    id: 'pulled_pork_sandwich', name: 'Pulled Pork Sandwich', category: ['american'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 2, sub_category: 'comfort',
    tags: ['pork', 'bbq', 'slow-cook', 'sandwich', 'southern', 'american'],
    variants: [
      { id: 'pps_slow', label: 'Slow Cooker',  region: 'American South', time: 480, difficulty: 'easy', tagline: 'Fall-apart pork, BBQ sauce, brioche bun, slaw' },
      { id: 'pps_oven', label: 'Oven Roasted', region: 'American South', time: 240, difficulty: 'easy', tagline: 'Low and slow oven, bark forms, deeply smoky' },
    ],
  },
  {
    id: 'grilled_cheese', name: 'Grilled Cheese Sandwich', category: ['american'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['sandwich', 'cheese', 'butter', 'comfort', 'vegetarian', 'quick', 'american'],
    variants: [
      { id: 'gc_classic', label: 'Classic',  region: 'Pan-American', time: 10, difficulty: 'easy', tagline: 'White bread, American cheese, golden butter crust' },
      { id: 'gc_gourmet', label: 'Gourmet',  region: 'Pan-American', time: 15, difficulty: 'easy', tagline: 'Sourdough, gruyere, caramelised onions, dijon' },
    ],
  },
  // ── FRENCH (new) ──────────────────────────────────────────────────────────────
  {
    id: 'ratatouille', name: 'Ratatouille', category: ['french'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['vegetables', 'provencal', 'french', 'vegan', 'summer', 'baked'],
    variants: [
      { id: 'rt_confit', label: 'Confit Byaldi', region: 'Provence', time: 90, difficulty: 'medium', tagline: 'Thinly sliced, layered, slow-baked elegance' },
      { id: 'rt_chunky', label: 'Chunky Stewed', region: 'Provence', time: 40, difficulty: 'easy',   tagline: 'Rustic stewed version, quicker and equally delicious' },
    ],
  },
  {
    id: 'quiche_lorraine', name: 'Quiche Lorraine', category: ['french'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'breakfast_item',
    tags: ['eggs', 'bacon', 'cream', 'pastry', 'french', 'baking'],
    variants: [
      { id: 'ql_classic',  label: 'Classic',         region: 'Lorraine',   time: 70, difficulty: 'medium', tagline: 'Lardons, gruyere, cream custard, buttery shortcrust' },
      { id: 'ql_spinach',  label: 'Spinach & Feta',  region: 'Pan-French', time: 65, difficulty: 'medium', tagline: 'Vegetarian, wilted spinach, salty feta' },
    ],
  },
  {
    id: 'coq_au_vin', name: 'Coq au Vin', category: ['french'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'fine_dining',
    tags: ['chicken', 'wine', 'mushroom', 'french', 'braised', 'slow-cook'],
    variants: [
      { id: 'cav_classic', label: 'Classic Burgundy',   region: 'Burgundy', time: 90, difficulty: 'hard',   tagline: 'Red wine braise, pearl onions, lardons, mushrooms' },
      { id: 'cav_white',   label: 'Coq au Vin Blanc',  region: 'Alsace',   time: 70, difficulty: 'medium', tagline: 'White wine, cream, tarragon — lighter but elegant' },
    ],
  },
  {
    id: 'creme_brulee', name: 'Creme Brulee', category: ['french'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['dessert', 'custard', 'caramel', 'vanilla', 'french', 'baking'],
    variants: [
      { id: 'crb_classic', label: 'Classic Vanilla', region: 'France', time: 60, difficulty: 'medium', tagline: 'Silky custard, glass-thin caramel crack' },
      { id: 'crb_coffee',  label: 'Coffee',          region: 'France', time: 60, difficulty: 'medium', tagline: 'Espresso-infused custard, same satisfying crack' },
    ],
  },
  {
    id: 'nicoise_salad', name: 'Nicoise Salad', category: ['french'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'salad',
    tags: ['salad', 'tuna', 'egg', 'olive', 'french', 'provencal', 'healthy'],
    variants: [
      { id: 'ns_classic', label: 'Classic Nicoise', region: 'Nice', time: 25, difficulty: 'easy', tagline: 'Seared tuna, soft eggs, green beans, olives, vinaigrette' },
    ],
  },
  {
    id: 'duck_confit', name: 'Duck Confit', category: ['french'], spice_level: 'none',
    is_vegetarian: false, cost_level: 3, sub_category: 'fine_dining',
    tags: ['duck', 'confit', 'french', 'crispy', 'slow-cook', 'celebration'],
    variants: [
      { id: 'dc_traditional', label: 'Traditional', region: 'Gascony', time: 180, difficulty: 'hard', tagline: 'Salt-cured duck leg, slow-cooked in own fat, crisped' },
    ],
  },
  {
    id: 'souffle', name: 'Souffle', category: ['french'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'fine_dining',
    tags: ['egg', 'airy', 'french', 'dessert', 'chocolate', 'delicate', 'baking'],
    variants: [
      { id: 'sf_chocolate', label: 'Chocolate',       region: 'France', time: 35, difficulty: 'hard', tagline: 'Dark chocolate, perfect rise, serve immediately' },
      { id: 'sf_cheese',    label: 'Cheese (Savory)', region: 'France', time: 35, difficulty: 'hard', tagline: 'Gruyere and parmesan, impressive dinner-party starter' },
    ],
  },
  {
    id: 'brioche', name: 'Brioche', category: ['french'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['bread', 'buttery', 'rich', 'french', 'baking', 'breakfast'],
    variants: [
      { id: 'bc_loaf', label: 'Classic Loaf', region: 'Normandy',   time: 180, difficulty: 'hard',   tagline: 'Deeply enriched dough, golden, pillowy crumb' },
      { id: 'bc_buns', label: 'Burger Buns',  region: 'Pan-French', time: 150, difficulty: 'medium', tagline: 'Smaller format, perfect for burgers or sliders' },
    ],
  },

  // ── MEDITERRANEAN / SPANISH / GREEK (new) ────────────────────────────────────
  {
    id: 'patatas_bravas', name: 'Patatas Bravas', category: ['mediterranean'], spice_level: 'medium',
    is_vegetarian: true, cost_level: 1, sub_category: 'street_food',
    tags: ['potatoes', 'spicy', 'tapas', 'spanish', 'vegetarian', 'fried'],
    variants: [
      { id: 'pb_classic', label: 'Classic Tapas', region: 'Madrid', time: 30, difficulty: 'easy', tagline: 'Crispy fried potatoes, smoky bravas sauce, aioli drizzle' },
    ],
  },
  {
    id: 'gazpacho', name: 'Gazpacho', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'soup',
    tags: ['cold-soup', 'tomato', 'spanish', 'summer', 'vegan', 'no-cook'],
    variants: [
      { id: 'gz_classic',    label: 'Classic Andalusian', region: 'Andalusia',  time: 15, difficulty: 'easy', tagline: 'Raw tomatoes, cucumber, pepper, sherry vinegar, bread' },
      { id: 'gz_watermelon', label: 'Watermelon',         region: 'Pan-Spanish',time: 15, difficulty: 'easy', tagline: 'Sweet and savoury twist, perfect summer starter' },
    ],
  },
  {
    id: 'gambas_al_ajillo', name: 'Gambas al Ajillo', category: ['mediterranean'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 2, sub_category: 'seafood',
    tags: ['shrimp', 'garlic', 'spanish', 'tapas', 'quick', 'olive-oil', 'seafood'],
    variants: [
      { id: 'ga_classic', label: 'Classic Tapas', region: 'Spain', time: 10, difficulty: 'easy', tagline: 'Prawns in bubbling garlic-chilli olive oil, crusty bread' },
    ],
  },
  {
    id: 'spanish_tortilla', name: 'Spanish Tortilla', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'popular',
    tags: ['egg', 'potato', 'spanish', 'vegetarian', 'tapas', 'omelette'],
    variants: [
      { id: 'st_classic',   label: 'Classic Runny', region: 'Spain', time: 40, difficulty: 'medium', tagline: 'Potato and egg omelette, soft and slightly runny centre' },
      { id: 'st_fully_set', label: 'Fully Set',     region: 'Spain', time: 40, difficulty: 'medium', tagline: 'Firmer style, easier to flip, great cold or hot' },
    ],
  },
  {
    id: 'seafood_paella', name: 'Seafood Paella', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: false, cost_level: 3, sub_category: 'seafood',
    tags: ['rice', 'seafood', 'saffron', 'spanish', 'prawn', 'mussels', 'celebration'],
    variants: [
      { id: 'sp_valenciana', label: 'Valenciana', region: 'Valencia', time: 60, difficulty: 'hard', tagline: 'Prawns, mussels, clams, saffron rice, socarrat crust' },
    ],
  },
  {
    id: 'chicken_souvlaki', name: 'Chicken Souvlaki', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['chicken', 'skewers', 'greek', 'grilled', 'lemon', 'oregano'],
    variants: [
      { id: 'csv_skewer', label: 'Skewers',   region: 'Greece', time: 25, difficulty: 'easy', tagline: 'Marinated chicken, charred on grill, tzatziki, pita' },
      { id: 'csv_pita',   label: 'Pita Wrap', region: 'Greece', time: 25, difficulty: 'easy', tagline: 'Stuffed pita with tomatoes, onions, tzatziki, chips inside' },
    ],
  },
  {
    id: 'moussaka', name: 'Moussaka', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'comfort',
    tags: ['aubergine', 'beef', 'bechamel', 'greek', 'baked', 'comfort'],
    variants: [
      { id: 'mk_classic', label: 'Classic Greek', region: 'Greece',    time: 90, difficulty: 'hard',   tagline: 'Layered aubergine, spiced beef ragu, bechamel crust' },
      { id: 'mk_veggie',  label: 'Vegetarian',    region: 'Pan-Greek', time: 80, difficulty: 'medium', tagline: 'Lentil ragu, same layers, just as satisfying' },
    ],
  },
  {
    id: 'tzatziki', name: 'Tzatziki', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'snack',
    tags: ['dip', 'yogurt', 'cucumber', 'garlic', 'greek', 'vegetarian'],
    variants: [
      { id: 'tz_classic', label: 'Classic Greek', region: 'Greece', time: 15, difficulty: 'easy', tagline: 'Strained yogurt, cucumber, garlic, dill — the real deal' },
    ],
  },
  {
    id: 'stuffed_grape_leaves', name: 'Stuffed Grape Leaves', category: ['mediterranean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'popular',
    tags: ['grape-leaves', 'rice', 'stuffed', 'greek', 'middle-eastern', 'vegetarian'],
    variants: [
      { id: 'sgl_rice', label: 'Vegetarian Rice', region: 'Greece / Lebanon', time: 60, difficulty: 'hard', tagline: 'Lemon-herb rice, lemon-oil braise, served cold' },
      { id: 'sgl_meat', label: 'With Meat',       region: 'Greece',           time: 70, difficulty: 'hard', tagline: 'Lamb and rice filling, warm with avgolemono sauce' },
    ],
  },
  // ── GREEK (new) ───────────────────────────────────────────────────────────────
  {
    id: 'chicken_gyros', name: 'Chicken Gyros', category: ['greek'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'street_food',
    tags: ['chicken', 'pita', 'greek', 'tzatziki', 'street-food', 'wrap'],
    variants: [
      { id: 'cg_pita',  label: 'Classic Pita',  region: 'Athens',    time: 30, difficulty: 'easy', tagline: 'Marinated chicken, pita, tzatziki, tomato, onion' },
      { id: 'cg_plate', label: 'Plate Style',   region: 'Pan-Greek', time: 30, difficulty: 'easy', tagline: 'On a plate with rice and salad, restaurant style' },
    ],
  },
  {
    id: 'spanakopita', name: 'Spanakopita', category: ['greek'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'popular',
    tags: ['spinach', 'feta', 'filo', 'greek', 'vegetarian', 'baking'],
    variants: [
      { id: 'sp_pie',       label: 'Full Pie',         region: 'Greece',    time: 60, difficulty: 'medium', tagline: 'Layers of filo, spinach and feta, golden and flaky' },
      { id: 'sp_triangles', label: 'Triangle Parcels', region: 'Pan-Greek', time: 50, difficulty: 'medium', tagline: 'Individual crispy triangles, great as starter' },
    ],
  },
  {
    id: 'avgolemono', name: 'Avgolemono Soup', category: ['greek'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'soup',
    tags: ['soup', 'egg', 'lemon', 'chicken', 'rice', 'greek', 'comfort'],
    variants: [
      { id: 'av_classic', label: 'Classic', region: 'Greece', time: 30, difficulty: 'easy', tagline: 'Silky egg-lemon broth, orzo or rice, shredded chicken' },
    ],
  },
  {
    id: 'keftedes', name: 'Keftedes', category: ['greek'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['meatballs', 'lamb', 'beef', 'mint', 'greek', 'fried', 'herb'],
    variants: [
      { id: 'kt_fried', label: 'Pan-Fried', region: 'Greece', time: 30, difficulty: 'easy', tagline: 'Herb-laced lamb meatballs, crispy outside, juicy inside' },
      { id: 'kt_baked', label: 'Baked',     region: 'Greece', time: 30, difficulty: 'easy', tagline: 'Oven-baked, less oil, same herby flavour' },
    ],
  },
  {
    id: 'pastitsio', name: 'Pastitsio', category: ['greek'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'comfort',
    tags: ['pasta', 'beef', 'bechamel', 'greek', 'baked', 'comfort', 'celebration'],
    variants: [
      { id: 'ps_classic', label: 'Classic Greek', region: 'Greece', time: 90, difficulty: 'hard', tagline: 'Layered pasta, spiced beef ragu, thick bechamel, cinnamon' },
    ],
  },
  {
    id: 'saganaki', name: 'Saganaki', category: ['greek'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'snack',
    tags: ['cheese', 'fried', 'greek', 'appetiser', 'vegetarian', 'crispy'],
    variants: [
      { id: 'sk_fried', label: 'Pan-Fried', region: 'Greece', time: 10, difficulty: 'easy', tagline: 'Halloumi or kasseri, golden crust, lemon squeeze, honey' },
    ],
  },
  {
    id: 'greek_lemon_potatoes', name: 'Greek Lemon Potatoes', category: ['greek'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['potatoes', 'lemon', 'oregano', 'greek', 'roasted', 'vegetarian'],
    variants: [
      { id: 'glp_classic', label: 'Classic Roasted', region: 'Greece', time: 60, difficulty: 'easy', tagline: 'Lemon, garlic, oregano, olive oil — roasted until golden' },
    ],
  },
  {
    id: 'greek_yogurt_bowl', name: 'Greek Yogurt Bowl', category: ['greek'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['yogurt', 'honey', 'nuts', 'healthy', 'greek', 'breakfast', 'quick'],
    variants: [
      { id: 'gyb_honey', label: 'Honey & Walnuts', region: 'Greece',    time: 5, difficulty: 'easy', tagline: 'Thick strained yogurt, raw honey, crushed walnuts' },
      { id: 'gyb_fruit', label: 'Berry & Granola', region: 'Pan-Greek', time: 5, difficulty: 'easy', tagline: 'Fresh berries, homemade granola, drizzle of honey' },
    ],
  },

  // ── BRITISH (new) ─────────────────────────────────────────────────────────────
  {
    id: 'fish_and_chips', name: 'Fish and Chips', category: ['british'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['fish', 'chips', 'battered', 'british', 'fried', 'classic'],
    variants: [
      { id: 'fc_cod',     label: 'Cod Classic',      region: 'England',  time: 40, difficulty: 'medium', tagline: 'Beer-battered cod, thick chips, mushy peas, tartare' },
      { id: 'fc_haddock', label: 'Scottish Haddock', region: 'Scotland', time: 40, difficulty: 'medium', tagline: 'Lighter batter, North Sea haddock, chip shop style' },
    ],
  },
  {
    id: 'shepherds_pie', name: "Shepherd's Pie", category: ['british'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'comfort',
    tags: ['lamb', 'potato', 'mash', 'baked', 'british', 'comfort'],
    variants: [
      { id: 'shp_classic', label: 'Classic Lamb',  region: 'England', time: 75, difficulty: 'medium', tagline: 'Minced lamb ragu, golden mashed potato crust' },
      { id: 'shp_cottage', label: 'Cottage Pie',   region: 'England', time: 75, difficulty: 'medium', tagline: 'Beef mince version — cottage pie is the correct name!' },
    ],
  },
  {
    id: 'bangers_and_mash', name: 'Bangers and Mash', category: ['british'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'comfort',
    tags: ['sausage', 'mash', 'onion-gravy', 'british', 'comfort', 'pub-food'],
    variants: [
      { id: 'bm_classic', label: 'Classic Pub', region: 'England', time: 30, difficulty: 'easy', tagline: 'Pork sausages, creamy mash, caramelised onion gravy' },
    ],
  },
  {
    id: 'sticky_toffee_pudding', name: 'Sticky Toffee Pudding', category: ['british'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['dessert', 'dates', 'toffee', 'sponge', 'british', 'warm', 'baking'],
    variants: [
      { id: 'stp_classic', label: 'Classic', region: 'England', time: 50, difficulty: 'medium', tagline: 'Moist date sponge, hot toffee sauce, vanilla ice cream' },
    ],
  },
  {
    id: 'full_english', name: 'Full English Breakfast', category: ['british'], spice_level: 'none',
    is_vegetarian: false, cost_level: 2, sub_category: 'breakfast_item',
    tags: ['breakfast', 'bacon', 'eggs', 'sausage', 'beans', 'british', 'full'],
    variants: [
      { id: 'fe_classic', label: 'Full English', region: 'England', time: 25, difficulty: 'medium', tagline: 'Bacon, eggs, sausage, beans, toast, mushroom, tomato' },
      { id: 'fe_veggie',  label: 'Veggie',       region: 'England', time: 25, difficulty: 'easy',   tagline: 'Veggie sausage, halloumi, avocado, same plate vibe' },
    ],
  },
  {
    id: 'yorkshire_pudding', name: 'Yorkshire Pudding', category: ['british'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['baking', 'eggs', 'british', 'roast', 'classic', 'vegetarian'],
    variants: [
      { id: 'yp_classic', label: 'Classic Large', region: 'Yorkshire',  time: 35, difficulty: 'medium', tagline: 'Sky-high, crispy, eggy — the roast Sunday essential' },
      { id: 'yp_mini',    label: 'Mini Canape',   region: 'Pan-British',time: 25, difficulty: 'medium', tagline: 'Small and filled — roast beef and horseradish inside' },
    ],
  },
  // ── CARIBBEAN (new) ───────────────────────────────────────────────────────────
  {
    id: 'jerk_chicken', name: 'Jerk Chicken', category: ['caribbean'], spice_level: 'very_hot',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['chicken', 'jerk', 'jamaican', 'spicy', 'grilled', 'allspice', 'scotch-bonnet'],
    variants: [
      { id: 'jc_grill', label: 'Charcoal Grill', region: 'Jamaica', time: 60, difficulty: 'medium', tagline: 'Scotch bonnet marinade, allspice, wood smoke' },
      { id: 'jc_oven',  label: 'Oven Roasted',   region: 'Jamaica', time: 60, difficulty: 'easy',   tagline: 'Home method, still deeply spiced and juicy' },
    ],
  },
  {
    id: 'curry_goat', name: 'Curry Goat', category: ['caribbean'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['goat', 'curry', 'jamaican', 'celebration', 'slow-cook'],
    variants: [
      { id: 'cg_jamaican', label: 'Jamaican Classic', region: 'Jamaica', time: 120, difficulty: 'medium', tagline: 'Bone-in goat, scotch bonnet, potato, slow-cooked tender' },
    ],
  },
  {
    id: 'rice_and_peas', name: 'Rice and Peas', category: ['caribbean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['rice', 'kidney-beans', 'coconut', 'jamaican', 'vegetarian', 'side'],
    variants: [
      { id: 'rp_classic', label: 'Jamaican Classic', region: 'Jamaica', time: 35, difficulty: 'easy', tagline: 'Kidney beans, coconut milk, thyme, scotch bonnet' },
    ],
  },
  {
    id: 'ackee_saltfish', name: 'Ackee and Saltfish', category: ['caribbean'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 2, sub_category: 'breakfast_item',
    tags: ['ackee', 'saltfish', 'jamaican', 'breakfast', 'national-dish', 'peppers'],
    variants: [
      { id: 'as_classic', label: 'Jamaican Classic', region: 'Jamaica', time: 35, difficulty: 'medium', tagline: 'Ackee, salt cod, scotch bonnet, onions, fried dumplings' },
    ],
  },
  {
    id: 'fried_plantains', name: 'Fried Plantains', category: ['caribbean'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'snack',
    tags: ['plantain', 'fried', 'sweet', 'caribbean', 'vegetarian', 'side', 'vegan'],
    variants: [
      { id: 'fp_sweet',    label: 'Maduros (Ripe)',  region: 'Caribbean', time: 10, difficulty: 'easy', tagline: 'Caramelised ripe plantains, sweet and sticky' },
      { id: 'fp_tostones', label: 'Tostones (Green)',region: 'Caribbean', time: 15, difficulty: 'easy', tagline: 'Twice-fried green plantains, crispy, with garlic mojo' },
    ],
  },
  {
    id: 'beef_patties', name: 'Jamaican Beef Patties', category: ['caribbean'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'street_food',
    tags: ['pastry', 'beef', 'jamaican', 'street-food', 'spicy', 'flaky'],
    variants: [
      { id: 'bp_classic', label: 'Classic Beef', region: 'Jamaica', time: 60, difficulty: 'hard', tagline: 'Turmeric pastry, spiced beef, scotch bonnet heat' },
      { id: 'bp_chicken', label: 'Chicken',      region: 'Jamaica', time: 60, difficulty: 'hard', tagline: 'Jerk-spiced chicken filling, same flaky golden crust' },
    ],
  },
  // ── TURKISH (new) ─────────────────────────────────────────────────────────────
  {
    id: 'iskender_kebab', name: 'Iskender Kebab', category: ['turkish'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['kebab', 'lamb', 'beef', 'tomato-sauce', 'butter', 'turkish'],
    variants: [
      { id: 'ik_classic', label: 'Classic', region: 'Bursa, Turkey', time: 45, difficulty: 'medium', tagline: 'Doner on pide bread, tomato sauce, browned butter, yogurt' },
    ],
  },
  {
    id: 'menemen', name: 'Menemen', category: ['turkish'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['eggs', 'tomato', 'pepper', 'turkish', 'breakfast', 'vegetarian'],
    variants: [
      { id: 'mn_classic', label: 'Classic Soft', region: 'Turkey', time: 15, difficulty: 'easy', tagline: 'Scrambled eggs in spiced tomato-pepper sauce, crusty bread' },
      { id: 'mn_kasar',   label: 'With Cheese',  region: 'Turkey', time: 15, difficulty: 'easy', tagline: 'Melted kasar cheese stirred in — richer version' },
    ],
  },
  {
    id: 'adana_kebab', name: 'Adana Kebab', category: ['turkish'], spice_level: 'hot',
    is_vegetarian: false, cost_level: 2, sub_category: 'popular',
    tags: ['lamb', 'minced', 'grilled', 'spicy', 'turkish', 'skewer'],
    variants: [
      { id: 'ak_classic', label: 'Charcoal Grilled', region: 'Adana, Turkey', time: 30, difficulty: 'medium', tagline: 'Minced lamb, hot peppers, hand-shaped on flat skewer' },
    ],
  },
  {
    id: 'lahmacun', name: 'Lahmacun', category: ['turkish'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 1, sub_category: 'street_food',
    tags: ['flatbread', 'lamb', 'turkish', 'pizza', 'street-food', 'thin'],
    variants: [
      { id: 'lm_classic', label: 'Classic', region: 'Turkey', time: 30, difficulty: 'medium', tagline: 'Thin flatbread, spiced lamb mince, wrap with parsley and lemon' },
    ],
  },
  {
    id: 'pide', name: 'Pide', category: ['turkish'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['flatbread', 'turkish', 'boat-bread', 'cheese', 'egg', 'baking'],
    variants: [
      { id: 'pd_kasarli', label: 'Kasarli Pide', region: 'Turkey', time: 40, difficulty: 'medium', tagline: 'Turkish cheese pide, runny egg in the centre' },
      { id: 'pd_kiyma',   label: 'Kiyma Pide',   region: 'Turkey', time: 40, difficulty: 'medium', tagline: 'Minced beef and onion, spiced, boat-shaped bread' },
    ],
  },
  {
    id: 'turkish_lentil_soup', name: 'Turkish Red Lentil Soup', category: ['turkish'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'soup',
    tags: ['lentils', 'soup', 'turkish', 'vegan', 'comfort', 'paprika'],
    variants: [
      { id: 'tls_classic', label: 'Classic Mercimek', region: 'Turkey', time: 30, difficulty: 'easy', tagline: 'Blended red lentils, butter-paprika swirl, lemon' },
    ],
  },
  {
    id: 'turkish_delight', name: 'Turkish Delight (Lokum)', category: ['turkish'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['dessert', 'candy', 'rose', 'pistachio', 'turkish', 'sweet', 'no-bake'],
    variants: [
      { id: 'td_rose', label: 'Rose & Pistachio', region: 'Istanbul', time: 60, difficulty: 'hard', tagline: 'Rose water, pistachio, powdered sugar — the classic' },
    ],
  },
  {
    id: 'kunefe_tr', name: 'Kunefe', category: ['turkish'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['pastry', 'cheese', 'sweet', 'turkish', 'dessert', 'syrup'],
    variants: [
      { id: 'kf_classic', label: 'Classic Kunefe', region: 'Hatay, Turkey', time: 30, difficulty: 'hard', tagline: 'Shredded kadayif, stretchy cheese, sugar syrup, pistachio' },
    ],
  },
  // ── VIETNAMESE (new) ──────────────────────────────────────────────────────────
  {
    id: 'pho', name: 'Pho', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['soup', 'noodles', 'beef', 'broth', 'vietnamese', 'star-anise'],
    variants: [
      { id: 'pho_bo', label: 'Pho Bo (Beef)',    region: 'Hanoi', time: 180, difficulty: 'hard',   tagline: 'Clear spiced broth, rice noodles, rare beef slices' },
      { id: 'pho_ga', label: 'Pho Ga (Chicken)', region: 'Hanoi', time: 60,  difficulty: 'medium', tagline: 'Lighter poultry broth, shredded chicken, ginger' },
    ],
  },
  {
    id: 'banh_mi', name: 'Banh Mi', category: ['vietnamese'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 1, sub_category: 'street_food',
    tags: ['sandwich', 'pork', 'pickled', 'vietnamese', 'baguette', 'street-food'],
    variants: [
      { id: 'bm_pork',    label: 'Grilled Pork',      region: 'Ho Chi Minh', time: 30, difficulty: 'medium', tagline: 'Crispy baguette, char siu pork, pickled daikon, pate' },
      { id: 'bm_chicken', label: 'Lemongrass Chicken', region: 'Saigon',     time: 30, difficulty: 'easy',   tagline: 'Fragrant chicken, jalapenos, mayo, cucumber' },
    ],
  },
  {
    id: 'fresh_spring_rolls_vn', name: 'Fresh Spring Rolls (Goi Cuon)', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'snack',
    tags: ['spring-rolls', 'fresh', 'shrimp', 'rice-paper', 'vietnamese', 'healthy', 'no-cook'],
    variants: [
      { id: 'fsr_shrimp', label: 'Shrimp & Pork', region: 'Vietnam', time: 25, difficulty: 'easy', tagline: 'Rice paper, herbs, shrimp, pork, peanut dipping sauce' },
      { id: 'fsr_veggie', label: 'Vegetarian',    region: 'Vietnam', time: 20, difficulty: 'easy', tagline: 'Tofu, avocado, mango, vibrant and light' },
    ],
  },
  {
    id: 'bun_cha', name: 'Bun Cha', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['pork', 'noodles', 'hanoi', 'grilled', 'vietnamese', 'herbs'],
    variants: [
      { id: 'bc_classic', label: 'Hanoi Classic', region: 'Hanoi', time: 40, difficulty: 'medium', tagline: 'Charcoal-grilled pork patties, vermicelli, fish sauce dip' },
    ],
  },
  {
    id: 'vietnamese_coffee', name: 'Vietnamese Iced Coffee', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['coffee', 'iced', 'condensed-milk', 'vietnamese', 'sweet', 'drink'],
    variants: [
      { id: 'vc_iced', label: 'Ca Phe Sua Da', region: 'Vietnam', time: 10, difficulty: 'easy',   tagline: 'Strong drip coffee, sweetened condensed milk, ice' },
      { id: 'vc_egg',  label: 'Egg Coffee',    region: 'Hanoi',   time: 15, difficulty: 'medium', tagline: 'Whipped egg yolk cream on hot coffee — unique and rich' },
    ],
  },
  {
    id: 'lemongrass_chicken_vn', name: 'Vietnamese Lemongrass Chicken', category: ['vietnamese'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['chicken', 'lemongrass', 'stir-fry', 'vietnamese', 'fish-sauce', 'aromatic'],
    variants: [
      { id: 'lc_classic', label: 'Classic Stir-Fry', region: 'Vietnam', time: 25, difficulty: 'easy', tagline: 'Caramelised chicken, lemongrass, chilli, fish sauce' },
    ],
  },
  {
    id: 'com_tam', name: 'Com Tam (Broken Rice)', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['rice', 'pork-chop', 'vietnamese', 'saigon', 'grilled', 'egg'],
    variants: [
      { id: 'ct_classic', label: 'Saigon Classic', region: 'Ho Chi Minh', time: 35, difficulty: 'medium', tagline: 'Grilled pork chop, broken rice, fried egg, shredded pork' },
    ],
  },
  {
    id: 'caramel_pork_vn', name: 'Vietnamese Caramel Pork (Thit Kho)', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'comfort',
    tags: ['pork', 'caramel', 'fish-sauce', 'vietnamese', 'coconut', 'comfort'],
    variants: [
      { id: 'cp_classic', label: 'Thit Kho Tau', region: 'Southern Vietnam', time: 60, difficulty: 'medium', tagline: 'Pork belly and eggs braised in caramel coconut water' },
    ],
  },
  {
    id: 'bun_bo_hue', name: 'Bun Bo Hue', category: ['vietnamese'], spice_level: 'hot',
    is_vegetarian: false, cost_level: 2, sub_category: 'soup',
    tags: ['soup', 'noodles', 'beef', 'spicy', 'central-vietnam', 'lemongrass'],
    variants: [
      { id: 'bbh_classic', label: 'Traditional', region: 'Hue, Vietnam', time: 120, difficulty: 'hard', tagline: 'Spicy lemongrass beef broth, thick round noodles' },
    ],
  },
  {
    id: 'banh_xeo', name: 'Banh Xeo (Vietnamese Sizzling Pancake)', category: ['vietnamese'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'popular',
    tags: ['pancake', 'crispy', 'turmeric', 'shrimp', 'vietnamese', 'wrapping'],
    variants: [
      { id: 'bx_classic', label: 'Classic', region: 'Southern Vietnam', time: 30, difficulty: 'medium', tagline: 'Crispy turmeric crepe, shrimp and pork, herb wrapping' },
    ],
  },

  // ── DESSERTS (new) ────────────────────────────────────────────────────────────
  {
    id: 'brownies', name: 'Fudgy Brownies', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['chocolate', 'brownie', 'fudgy', 'baking', 'dessert', 'easy'],
    variants: [
      { id: 'br_fudgy',   label: 'Ultra Fudgy',    region: 'American', time: 40, difficulty: 'easy', tagline: 'Glossy crust, gooey centre, just underbaked enough' },
      { id: 'br_caramel', label: 'Salted Caramel', region: 'American', time: 45, difficulty: 'easy', tagline: 'Caramel swirl inside, sea salt flakes on top' },
    ],
  },
  {
    id: 'donuts', name: 'Donuts', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['donut', 'fried', 'glazed', 'dessert', 'baking', 'sweet'],
    variants: [
      { id: 'dn_glazed', label: 'Classic Glazed',   region: 'American', time: 90, difficulty: 'hard', tagline: 'Pillowy yeast donut, shiny vanilla glaze' },
      { id: 'dn_baked',  label: 'Baked Cake Donut', region: 'American', time: 30, difficulty: 'easy', tagline: 'Denser but quicker, dipped in chocolate glaze' },
    ],
  },
  {
    id: 'cinnamon_rolls', name: 'Cinnamon Rolls', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['cinnamon', 'rolls', 'baking', 'cream-cheese', 'sweet', 'breakfast'],
    variants: [
      { id: 'cr_classic',   label: 'Classic with Cream Cheese', region: 'American',     time: 150, difficulty: 'medium', tagline: 'Soft and gooey, thick cream cheese icing' },
      { id: 'cr_overnight', label: 'Overnight',                 region: 'Scandinavian', time: 480, difficulty: 'medium', tagline: 'Prove overnight, bake fresh in the morning' },
    ],
  },
  {
    id: 'banana_bread', name: 'Banana Bread', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['banana', 'bread', 'baking', 'moist', 'snack', 'vegetarian'],
    variants: [
      { id: 'bb_classic',   label: 'Classic',       region: 'American', time: 70, difficulty: 'easy', tagline: 'Moist, dense, ripe banana, walnut option' },
      { id: 'bb_chocolate', label: 'Chocolate Chip', region: 'American', time: 70, difficulty: 'easy', tagline: 'Banana and chocolate — an obvious match' },
    ],
  },
  {
    id: 'macarons', name: 'French Macarons', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['macaron', 'almond', 'french', 'pastry', 'delicate', 'baking', 'gift'],
    variants: [
      { id: 'mc_raspberry', label: 'Raspberry', region: 'Paris', time: 90, difficulty: 'hard', tagline: 'Crisp shell, chewy interior, tangy raspberry jam' },
      { id: 'mc_chocolate', label: 'Chocolate', region: 'Paris', time: 90, difficulty: 'hard', tagline: 'Dark chocolate ganache, intense cocoa shell' },
    ],
  },
  {
    id: 'red_velvet_cake', name: 'Red Velvet Cake', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['cake', 'red-velvet', 'cream-cheese', 'baking', 'celebration', 'chocolate'],
    variants: [
      { id: 'rv_layer',   label: 'Layer Cake', region: 'American South', time: 90, difficulty: 'hard',   tagline: 'Moist cocoa layers, tangy cream cheese frosting' },
      { id: 'rv_cupcakes',label: 'Cupcakes',   region: 'American',       time: 45, difficulty: 'medium', tagline: 'Individual portions, swirled frosting on top' },
    ],
  },
  {
    id: 'lemon_tart', name: 'Lemon Tart', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['lemon', 'tart', 'curd', 'pastry', 'french', 'dessert', 'baking'],
    variants: [
      { id: 'lt_classic',  label: 'Classic French', region: 'France',      time: 75, difficulty: 'hard', tagline: 'Silky lemon curd in buttery shell, sharp and elegant' },
      { id: 'lt_meringue', label: 'Meringue',       region: 'Pan-Western', time: 90, difficulty: 'hard', tagline: 'Toasted Italian meringue crown, showstopper' },
    ],
  },
  {
    id: 'mochi_ice_cream', name: 'Mochi Ice Cream', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['mochi', 'rice', 'ice-cream', 'japanese', 'dessert', 'chewy'],
    variants: [
      { id: 'mo_vanilla',   label: 'Vanilla',    region: 'Japan', time: 45, difficulty: 'medium', tagline: 'Chewy rice cake around vanilla ice cream' },
      { id: 'mo_matcha',    label: 'Matcha',     region: 'Japan', time: 45, difficulty: 'medium', tagline: 'Matcha rice cake, white chocolate ice cream' },
      { id: 'mo_strawberry',label: 'Strawberry', region: 'Japan', time: 45, difficulty: 'medium', tagline: 'Pink mochi, strawberry ice cream — classic flavour' },
    ],
  },
  {
    id: 'tres_leches', name: 'Tres Leches Cake', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['cake', 'milk', 'cream', 'mexican', 'celebration', 'soaked'],
    variants: [
      { id: 'tl_classic', label: 'Classic', region: 'Mexico', time: 60, difficulty: 'medium', tagline: 'Three-milk soaked sponge, whipped cream, cinnamon' },
    ],
  },
  {
    id: 'carrot_cake', name: 'Carrot Cake', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['carrot', 'cake', 'cream-cheese', 'spiced', 'baking', 'dessert'],
    variants: [
      { id: 'cc_classic', label: 'Classic Layer', region: 'American', time: 70, difficulty: 'medium', tagline: 'Moist spiced cake, thick cream cheese frosting, walnuts' },
      { id: 'cc_loaf',    label: 'Simple Loaf',   region: 'British',  time: 60, difficulty: 'easy',   tagline: 'Single tin, simpler icing, great for afternoon tea' },
    ],
  },
  {
    id: 'waffles', name: 'Waffles', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['waffle', 'breakfast', 'crispy', 'syrup', 'dessert', 'brunch'],
    variants: [
      { id: 'wf_belgian', label: 'Belgian',    region: 'Belgium', time: 30, difficulty: 'easy',   tagline: 'Deep pockets, crispy outside, strawberries and cream' },
      { id: 'wf_liege',   label: 'Liege Pearl',region: 'Belgium', time: 90, difficulty: 'medium', tagline: 'Yeast dough, pearl sugar caramelises — no syrup needed' },
    ],
  },
  {
    id: 'fruit_tart', name: 'Fruit Tart', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 2, sub_category: 'dessert',
    tags: ['tart', 'fruit', 'custard', 'pastry', 'french', 'colourful', 'baking'],
    variants: [
      { id: 'ft_classic', label: 'Classic French', region: 'France', time: 90, difficulty: 'hard', tagline: 'Creme patissiere, seasonal fresh fruit, apricot glaze' },
    ],
  },
  {
    id: 'kulfi', name: 'Kulfi', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['ice-cream', 'indian', 'pistachio', 'cardamom', 'frozen', 'milk'],
    variants: [
      { id: 'kl_pistachio', label: 'Pistachio',   region: 'North India', time: 30, difficulty: 'easy', tagline: 'Condensed milk, pistachio, cardamom, frozen in moulds' },
      { id: 'kl_mango',     label: 'Mango',        region: 'Pan-Indian',  time: 25, difficulty: 'easy', tagline: 'Alphonso mango kulfi, tropical and bright' },
      { id: 'kl_matka',     label: 'Matka Kulfi',  region: 'Delhi',       time: 30, difficulty: 'easy', tagline: 'Set in clay pot, rose water, falooda noodles' },
    ],
  },
  {
    id: 'choco_lava_mug', name: 'Chocolate Lava Mug Cake', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['chocolate', 'mug-cake', 'microwave', 'quick', 'dessert', 'gooey'],
    variants: [
      { id: 'clm_classic', label: 'Classic Microwave', region: 'Pan-Western', time: 5, difficulty: 'easy', tagline: '5-minute mug cake with gooey chocolate centre' },
    ],
  },
  {
    id: 'rice_pudding_dessert', name: 'Rice Pudding', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'comfort',
    tags: ['rice', 'pudding', 'comfort', 'cream', 'vanilla', 'dessert', 'warm'],
    variants: [
      { id: 'rp_french', label: 'French Riz au Lait', region: 'France',     time: 40, difficulty: 'easy', tagline: 'Creamy slow-cooked rice, vanilla, caramel option' },
      { id: 'rp_kheer',  label: 'Indian Kheer',        region: 'Pan-Indian', time: 40, difficulty: 'easy', tagline: 'Cardamom, saffron, rose water, pistachios' },
    ],
  },
  {
    id: 'tiramisu_cups', name: 'Tiramisu Cups', category: ['desserts'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'dessert',
    tags: ['tiramisu', 'coffee', 'mascarpone', 'dessert', 'no-bake', 'italian', 'individual'],
    variants: [
      { id: 'tc_classic', label: 'Classic Individual', region: 'Italian', time: 30, difficulty: 'medium', tagline: 'Espresso-soaked savoiardi, mascarpone, cocoa in cups' },
    ],
  },
  // ── DRINKS (new) ─────────────────────────────────────────────────────────────
  {
    id: 'iced_americano', name: 'Iced Americano', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['coffee', 'iced', 'espresso', 'cold', 'quick', 'drink'],
    variants: [
      { id: 'ia_classic', label: 'Classic',  region: 'Pan-Global', time: 5, difficulty: 'easy', tagline: 'Double espresso over ice, cold water — simple perfection' },
      { id: 'ia_oat',     label: 'Oat Milk', region: 'Pan-Global', time: 5, difficulty: 'easy', tagline: 'Oat milk version, creamy and dairy-free' },
    ],
  },
  {
    id: 'cold_brew', name: 'Cold Brew Coffee', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['coffee', 'cold-brew', 'strong', 'iced', 'slow', 'drink'],
    variants: [
      { id: 'cb_classic', label: 'Classic', region: 'Pan-Global', time: 720, difficulty: 'easy', tagline: '12-hour steep, smooth low-acid coffee concentrate' },
    ],
  },
  {
    id: 'mango_lassi', name: 'Mango Lassi', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['mango', 'yogurt', 'drink', 'indian', 'smooth', 'sweet', 'chilled'],
    variants: [
      { id: 'ml_sweet',  label: 'Sweet Classic', region: 'India',  time: 5, difficulty: 'easy', tagline: 'Alphonso mango, yogurt, cardamom, chilled' },
      { id: 'ml_salted', label: 'Salted Lassi',  region: 'Punjab', time: 5, difficulty: 'easy', tagline: 'Savoury version — roasted cumin, salt, cooling' },
    ],
  },
  {
    id: 'strawberry_smoothie', name: 'Strawberry Smoothie', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['smoothie', 'strawberry', 'healthy', 'drink', 'banana', 'quick'],
    variants: [
      { id: 'ss_classic', label: 'Classic',      region: 'Pan-Global', time: 5, difficulty: 'easy', tagline: 'Strawberries, banana, milk, honey — vibrant and quick' },
      { id: 'ss_protein', label: 'Protein Boost',region: 'Pan-Global', time: 5, difficulty: 'easy', tagline: 'Greek yogurt, protein powder, oats added' },
    ],
  },
  {
    id: 'hot_chocolate', name: 'Hot Chocolate', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['chocolate', 'hot', 'drink', 'comfort', 'winter', 'sweet', 'cocoa'],
    variants: [
      { id: 'hc_classic', label: 'Classic',        region: 'Pan-Global', time: 10, difficulty: 'easy', tagline: 'Rich dark chocolate, steamed milk, marshmallows' },
      { id: 'hc_spiced',  label: 'Mexican Spiced', region: 'Mexico',     time: 10, difficulty: 'easy', tagline: 'Cinnamon, cayenne, dark chocolate — warming and bold' },
    ],
  },
  {
    id: 'espresso', name: 'Espresso', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['coffee', 'espresso', 'italian', 'short', 'strong', 'drink'],
    variants: [
      { id: 'esp_single',   label: 'Single Shot', region: 'Italy', time: 5, difficulty: 'easy', tagline: 'Classic 30ml pull, perfect crema, intense flavour' },
      { id: 'esp_affogato', label: 'Affogato',    region: 'Italy', time: 5, difficulty: 'easy', tagline: 'Hot espresso poured over vanilla gelato — dessert or drink' },
    ],
  },
  {
    id: 'lemon_mint_cooler', name: 'Lemon Mint Cooler', category: ['drinks'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'drinks',
    tags: ['lemon', 'mint', 'cooler', 'refreshing', 'cold', 'drink', 'no-cook'],
    variants: [
      { id: 'lmc_classic',       label: 'Classic',      region: 'Middle East', time: 5, difficulty: 'easy', tagline: 'Fresh lemon, mint, sugar, sparkling water — instantly refreshing' },
      { id: 'lmc_virgin_mojito', label: 'Virgin Mojito', region: 'Cuba',       time: 5, difficulty: 'easy', tagline: 'Muddled lime and mint, soda, crushed ice' },
    ],
  },
  // ── BREAKFAST (new) ───────────────────────────────────────────────────────────
  {
    id: 'french_toast', name: 'French Toast', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['bread', 'egg', 'breakfast', 'sweet', 'maple', 'quick', 'vegetarian'],
    variants: [
      { id: 'ft_classic', label: 'Classic',  region: 'American', time: 15, difficulty: 'easy', tagline: 'Thick brioche, custard soak, caramelised, maple syrup' },
      { id: 'ft_stuffed', label: 'Stuffed',  region: 'American', time: 20, difficulty: 'easy', tagline: 'Cream cheese and jam stuffed, dusted icing sugar' },
    ],
  },
  {
    id: 'breakfast_burrito', name: 'Breakfast Burrito', category: ['breakfast'], spice_level: 'mild',
    is_vegetarian: false, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['burrito', 'egg', 'bacon', 'breakfast', 'wrap', 'american', 'quick'],
    variants: [
      { id: 'bbu_classic', label: 'Classic', region: 'Tex-Mex', time: 20, difficulty: 'easy', tagline: 'Scrambled eggs, bacon, cheese, salsa — wrapped to go' },
      { id: 'bbu_veggie',  label: 'Veggie',  region: 'Tex-Mex', time: 15, difficulty: 'easy', tagline: 'Black beans, peppers, eggs, avocado, no meat' },
    ],
  },
  {
    id: 'hash_browns', name: 'Hash Browns', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['potato', 'fried', 'crispy', 'breakfast', 'vegetarian', 'american'],
    variants: [
      { id: 'hb_patty',    label: 'Crispy Patty', region: 'American', time: 20, difficulty: 'easy', tagline: 'Grated potato, pressed and fried until golden and crispy' },
      { id: 'hb_shredded', label: 'Shredded',     region: 'American', time: 20, difficulty: 'easy', tagline: 'Loose hash browns, tossed in a pan until browned' },
    ],
  },
  {
    id: 'oatmeal_bowl', name: 'Oatmeal Bowl', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['oats', 'healthy', 'breakfast', 'vegetarian', 'quick', 'wholesome'],
    variants: [
      { id: 'ob_classic',   label: 'Classic Porridge', region: 'British / Scottish', time: 10, difficulty: 'easy', tagline: 'Creamy oats, honey, banana, berries' },
      { id: 'ob_overnight', label: 'Overnight Oats',   region: 'Pan-Global',         time: 5,  difficulty: 'easy', tagline: 'Prep the night before, yogurt, chia, fruit' },
    ],
  },
  {
    id: 'breakfast_sandwich', name: 'Breakfast Sandwich', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: false, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['sandwich', 'egg', 'bacon', 'cheese', 'breakfast', 'quick', 'american'],
    variants: [
      { id: 'bs_classic', label: 'Classic BEC',  region: 'American', time: 10, difficulty: 'easy', tagline: 'Bacon, egg and cheese on a toasted English muffin' },
      { id: 'bs_mcstyle', label: 'Sausage Style',region: 'American', time: 15, difficulty: 'easy', tagline: 'Folded egg, sausage patty, cheese, brioche bun' },
    ],
  },
  {
    id: 'turkish_eggs', name: 'Cilbir (Turkish Eggs)', category: ['breakfast'], spice_level: 'mild',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['eggs', 'yogurt', 'turkish', 'breakfast', 'vegetarian', 'poached'],
    variants: [
      { id: 'te_classic', label: 'Classic Cilbir', region: 'Turkey', time: 15, difficulty: 'medium', tagline: 'Poached eggs on garlic yogurt, chilli butter drizzle' },
    ],
  },
  {
    id: 'chilaquiles', name: 'Chilaquiles', category: ['breakfast'], spice_level: 'medium',
    is_vegetarian: false, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['tortilla', 'egg', 'salsa', 'mexican', 'breakfast', 'brunch'],
    variants: [
      { id: 'cq_rojos',  label: 'Rojos (Red)',   region: 'Mexico', time: 20, difficulty: 'easy', tagline: 'Fried tortilla chips in red salsa, eggs, crema, cotija' },
      { id: 'cq_verdes', label: 'Verdes (Green)',region: 'Mexico', time: 20, difficulty: 'easy', tagline: 'Tomatillo salsa, pulled chicken, avocado, lime' },
    ],
  },
  {
    id: 'scrambled_eggs_toast', name: 'Perfect Scrambled Eggs', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['eggs', 'scrambled', 'breakfast', 'quick', 'vegetarian', 'toast', 'butter'],
    variants: [
      { id: 'set_gordon',   label: 'Soft & Silky',   region: 'British',  time: 10, difficulty: 'medium', tagline: 'On-off heat, creme fraiche, chives, silky and soft' },
      { id: 'set_american', label: 'Fluffy American', region: 'American', time: 10, difficulty: 'easy',   tagline: 'Fluffy curds, buttery, served with thick-cut toast' },
    ],
  },
  {
    id: 'belgian_waffles_br', name: 'Belgian Waffles', category: ['breakfast'], spice_level: 'none',
    is_vegetarian: true, cost_level: 1, sub_category: 'breakfast_item',
    tags: ['waffle', 'belgian', 'crispy', 'breakfast', 'brunch', 'dessert'],
    variants: [
      { id: 'bw_classic', label: 'Classic',    region: 'Belgium', time: 25, difficulty: 'easy',   tagline: 'Light, crispy edges, deep pockets for toppings' },
      { id: 'bw_liege',   label: 'Liege Style',region: 'Belgium', time: 90, difficulty: 'medium', tagline: 'Pearl sugar caramelises during cooking — addictive' },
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

// ─── Cookware inference ─────────────────────────────────────────────────────────
// Derives the expected cookware for a dish from its name / tags / category,
// so the AI can (a) know what the user is likely using and (b) report the
// cookware it actually sees instead of always saying "pan". Pure function,
// no per-dish data entry required. Returns a short human-readable label.
export function inferCookware(dish: Dish | null | undefined): string {
  if (!dish) return 'a frying pan or skillet';

  const name = dish.name.toLowerCase();
  const tags = (dish.tags ?? []).map(t => t.toLowerCase());
  const cats = (dish.category ?? []).map(c => c.toLowerCase());
  const sub  = (dish.sub_category ?? '').toLowerCase();

  const has = (...keys: string[]) =>
    keys.some(k => tags.includes(k) || name.includes(k) || cats.includes(k) || sub === k);

  // No-cook / assembly / cold dishes — no stovetop cookware expected.
  if (
    has('no-bake', 'no-cook', 'salad', 'drinks', 'drink', 'beverage', 'smoothie') ||
    name.includes('guacamole') || name.includes('hummus') || name.includes('lassi') ||
    name.includes('sushi') || name.includes('tiramis')
  ) {
    return 'no stovetop cookware (a cold / no-cook or assembly dish)';
  }

  // Oven / baking dish.
  if (
    has('baked', 'roast', 'pizza', 'gratin', 'casserole') ||
    name.includes('lasagna') || name.includes('enchilada') || name.includes('cake') ||
    name.includes('bread') || name.includes('pie') || name.includes('ribs')
  ) {
    return 'an oven and a baking dish (or oven tray)';
  }

  // Flat griddle / tawa — crepes, dosas, pancakes, flatbreads.
  if (
    has('dosa', 'crepe', 'pancake', 'flatbread') ||
    name.includes('dosa') || name.includes('okonomiyaki') || name.includes('roti') ||
    name.includes('tortilla') || name.includes('quesadilla')
  ) {
    return 'a flat griddle or tawa';
  }

  // Grill / grill pan.
  if (
    has('grilled', 'bbq', 'tandoori', 'kebab', 'kofta') ||
    name.includes('tikka') || name.includes('shawarma') || name.includes('skewer')
  ) {
    return 'a grill or grill pan';
  }

  // Wok — stir-fries and many East/Southeast Asian dishes.
  if (
    has('stir-fry', 'wok', 'dim-sum') ||
    name.includes('fried rice') || name.includes('chow mein') || name.includes('pad thai')
  ) {
    return 'a wok';
  }

  // Deep / heavy pan for frying (kadai-style).
  if (
    has('fried', 'deep-fried', 'tempura', 'crispy') ||
    name.includes('samosa') || name.includes('falafel') || name.includes('pakora') ||
    name.includes('bhature') || name.includes('fries') || name.includes('spring roll')
  ) {
    return 'a deep, heavy-bottomed pan for frying (a kadai works well)';
  }

  // Pot / saucepan — soups, stews, boiled rice/pasta, lentils.
  if (
    has('soup', 'broth', 'stew', 'ramen') ||
    name.includes('soup') || name.includes('risotto') || name.includes('biryani') ||
    name.includes('pasta') || name.includes('dal') || name.includes('curry') && cats.includes('thai')
  ) {
    return 'a pot or large saucepan';
  }

  // Indian curries / gravies — kadai or a wide deep pan.
  if (has('curry') || cats.includes('indian')) {
    return 'a kadai or a wide, deep pan';
  }

  // Default.
  return 'a frying pan or skillet';
}

// ─── Search helpers ─────────────────────────────────────────────────────────
// Used by dish-search.tsx. Previously these were referenced but never exported,
// so the screen silently fell back to its own local matcher (name/category/tags
// only). These are the canonical exports the screen prefers; they additionally
// match sub_category and each variant's label / region / tagline, so they return
// a superset of the old fallback's results (never fewer for the same query).
// filter() returns a fresh array each call, so the source ALL_DISHES is never
// mutated by callers that sort/slice the result.

export function searchDishes(query: string): Dish[] {
  const q = (query ?? '').trim().toLowerCase();
  if (!q) return [...ALL_DISHES];
  return ALL_DISHES.filter(d =>
    d.name.toLowerCase().includes(q) ||
    d.category.some(c => c.toLowerCase().includes(q)) ||
    (d.sub_category ?? '').toLowerCase().includes(q) ||
    (d.tags ?? []).some(t => t.toLowerCase().includes(q)) ||
    d.variants.some(v =>
      v.label.toLowerCase().includes(q) ||
      v.region.toLowerCase().includes(q) ||
      (v.tagline ?? '').toLowerCase().includes(q)
    )
  );
}

// Exact category match against a dish's category[] array — mirrors the chip
// filter in dish-search.tsx (categories carry exact catalog ids).
export function getDishesByCategory(category: string): Dish[] {
  if (!category) return [...ALL_DISHES];
  return ALL_DISHES.filter(d => d.category.includes(category));
}