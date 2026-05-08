// src/data/dishCatalog.ts
// Dish metadata only — no recipes. Claude generates all recipe content at session time.
// This file is the navigation layer: what dishes exist, what variants, how long, difficulty.
// Expand this file over time — Claude already knows every dish in here and far beyond.

import type { Dish } from '../types';

export const dishCatalog: Dish[] = [
  {
    id: 'dal',
    name: 'Dal',
    category: ['indian', 'vegetarian', 'comfort'],
    variants: [
      { id: 'dal_tadka_punjabi', label: 'Dal Tadka',   region: 'Punjab',        time: 35, difficulty: 'easy',   tagline: 'Rich, smoky, heavy tempering' },
      { id: 'dal_makhani',       label: 'Dal Makhani', region: 'North India',   time: 45, difficulty: 'medium', tagline: 'Slow cooked, buttery, restaurant style' },
      { id: 'dal_pappu',         label: 'Pappu',        region: 'Andhra Pradesh', time: 25, difficulty: 'easy',   tagline: 'Tangy, tamarind and tomato base' },
      { id: 'dal_varan',         label: 'Varan',        region: 'Maharashtra',   time: 20, difficulty: 'easy',   tagline: 'Simple, pure, light' },
      { id: 'dal_baati',         label: 'Dal Baati',   region: 'Rajasthan',     time: 60, difficulty: 'hard',   tagline: 'With baked baati, festival style' },
    ],
  },
  {
    id: 'biryani',
    name: 'Biryani',
    category: ['indian', 'rice', 'meat'],
    variants: [
      { id: 'biryani_hyderabadi', label: 'Hyderabadi Dum', region: 'Hyderabad', time: 90, difficulty: 'hard',   tagline: 'Dum cooked, saffron, kewra — the original' },
      { id: 'biryani_lucknawi',  label: 'Lucknawi Pakki',  region: 'Lucknow',   time: 75, difficulty: 'hard',   tagline: 'Meat pre-cooked, delicate and fragrant' },
      { id: 'biryani_kolkata',   label: 'Kolkata Style',   region: 'Kolkata',   time: 70, difficulty: 'medium', tagline: 'Potato, subtle spices, unique to Bengal' },
      { id: 'biryani_malabar',   label: 'Malabar',         region: 'Kerala',    time: 80, difficulty: 'hard',   tagline: 'Coconut milk, short grain rice, coastal' },
    ],
  },
  {
    id: 'paneer',
    name: 'Paneer',
    category: ['indian', 'vegetarian'],
    variants: [
      { id: 'paneer_butter_masala', label: 'Butter Masala', region: 'North India', time: 40, difficulty: 'easy',   tagline: 'Creamy tomato gravy, restaurant classic' },
      { id: 'paneer_tikka',         label: 'Tikka',          region: 'Punjab',      time: 35, difficulty: 'medium', tagline: 'Grilled, smoky marinade, charred edges' },
      { id: 'paneer_palak',         label: 'Palak Paneer',   region: 'North India', time: 35, difficulty: 'easy',   tagline: 'Spinach gravy, earthy and mild' },
      { id: 'paneer_kadai',         label: 'Kadai Paneer',   region: 'North India', time: 30, difficulty: 'easy',   tagline: 'Bell peppers, whole spices, semi-dry' },
    ],
  },
  {
    id: 'chicken_curry',
    name: 'Chicken Curry',
    category: ['indian', 'meat', 'comfort'],
    variants: [
      { id: 'chicken_butter',    label: 'Butter Chicken',   region: 'Delhi',      time: 50, difficulty: 'medium', tagline: 'Silky tomato cream sauce, mild and rich' },
      { id: 'chicken_chettinad', label: 'Chettinad',        region: 'Tamil Nadu', time: 60, difficulty: 'hard',   tagline: 'Black pepper, kalpasi, intensely spiced' },
      { id: 'chicken_kerala',    label: 'Kerala Curry',     region: 'Kerala',     time: 45, difficulty: 'medium', tagline: 'Coconut milk, curry leaves, coastal' },
      { id: 'chicken_rogan',     label: 'Rogan Josh',       region: 'Kashmir',    time: 60, difficulty: 'medium', tagline: 'Slow cooked, Kashmiri chillies, aromatic' },
    ],
  },
  {
    id: 'steak',
    name: 'Steak',
    category: ['western', 'meat', 'impress'],
    variants: [
      { id: 'steak_american',    label: 'American Steakhouse', region: 'USA',       time: 25, difficulty: 'medium', tagline: 'Cast iron sear, butter baste, rested properly' },
      { id: 'steak_argentinian', label: 'Argentinian',         region: 'Argentina', time: 30, difficulty: 'medium', tagline: 'Open flame, chimichurri, minimal seasoning' },
      { id: 'steak_french',      label: 'Au Poivre',           region: 'France',    time: 30, difficulty: 'hard',   tagline: 'Peppercorn crust, cognac pan sauce' },
    ],
  },
  {
    id: 'pasta',
    name: 'Pasta',
    category: ['world', 'vegetarian', 'comfort', 'quick'],
    variants: [
      { id: 'pasta_carbonara',  label: 'Carbonara',          region: 'Rome',      time: 25, difficulty: 'medium', tagline: 'Eggs, pecorino, guanciale — no cream' },
      { id: 'pasta_cacio',      label: 'Cacio e Pepe',       region: 'Rome',      time: 20, difficulty: 'medium', tagline: 'Three ingredients, one technique' },
      { id: 'pasta_bolognese',  label: 'Bolognese',          region: 'Bologna',   time: 90, difficulty: 'medium', tagline: 'Slow braised meat sauce, rich and deep' },
      { id: 'pasta_aglio',      label: 'Aglio e Olio',       region: 'Naples',    time: 15, difficulty: 'easy',   tagline: 'Garlic, olive oil, chilli — midnight pasta' },
    ],
  },
  {
    id: 'eggs',
    name: 'Eggs',
    category: ['quick', 'comfort', 'vegetarian'],
    variants: [
      { id: 'eggs_scrambled',   label: 'Perfect Scrambled', region: 'French technique', time: 10, difficulty: 'medium', tagline: 'Low and slow, soft curds, buttery' },
      { id: 'eggs_shakshuka',   label: 'Shakshuka',         region: 'Middle East',       time: 25, difficulty: 'easy',   tagline: 'Eggs in spiced tomato sauce' },
      { id: 'eggs_omelette',    label: 'French Omelette',   region: 'France',            time: 5,  difficulty: 'medium', tagline: 'Pale, rolled, custard centre' },
    ],
  },
  {
    id: 'rice',
    name: 'Rice',
    category: ['indian', 'quick', 'comfort'],
    variants: [
      { id: 'rice_jeera',       label: 'Jeera Rice',        region: 'North India',  time: 20, difficulty: 'easy',   tagline: 'Cumin tempered, fluffy, restaurant style' },
      { id: 'rice_lemon',       label: 'Lemon Rice',        region: 'South India',  time: 20, difficulty: 'easy',   tagline: 'Mustard, curry leaves, turmeric' },
      { id: 'rice_curd',        label: 'Curd Rice',         region: 'South India',  time: 15, difficulty: 'easy',   tagline: 'Cooling, tempered, comfort food' },
    ],
  },
];

// ─── Categories ───────────────────────────────────────────────────────────────

export const categories = [
  { id: 'indian',     label: 'Indian'      },
  { id: 'world',      label: 'World'       },
  { id: 'meat',       label: 'Meat'        },
  { id: 'vegetarian', label: 'Vegetarian'  },
  { id: 'asian',      label: 'Asian'       },
  { id: 'comfort',    label: 'Comfort'     },
  { id: 'impress',    label: 'Impress'     },
  { id: 'quick',      label: 'Quick'       },
  { id: 'rice',       label: 'Rice'        },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Count is computed dynamically from the catalog so it's always accurate.
// Avoids the bug where hardcoded counts showed "120 Indian dishes" when only 5 existed.
export function getCategoryCount(categoryId: string): number {
  return dishCatalog.filter(d => d.category.includes(categoryId)).length;
}

export function getDishById(id: string) {
  return dishCatalog.find(d => d.id === id) ?? null;
}

export function getVariantById(dishId: string, variantId: string) {
  const dish = getDishById(dishId);
  return dish?.variants.find(v => v.id === variantId) ?? null;
}

export function searchDishes(query: string): Dish[] {
  if (!query.trim()) return dishCatalog;
  const q = query.toLowerCase();
  return dishCatalog.filter(d =>
    d.name.toLowerCase().includes(q) ||
    d.category.some(c => c.includes(q)) ||
    d.variants.some(v =>
      v.label.toLowerCase().includes(q) ||
      v.region.toLowerCase().includes(q) ||
      v.tagline.toLowerCase().includes(q)
    )
  );
}

export function getDishesByCategory(categoryId: string): Dish[] {
  return dishCatalog.filter(d => d.category.includes(categoryId));
}