// app/(app)/dish-search.tsx
// Local search across dishCatalog — zero API calls, instant results.
//
// Fixes applied:
//  BUG-198: results wrapped in useMemo([query, selectedCategory]).
//           Previously recomputed on every render — on a 480-dish catalog
//           each keystroke + any parent re-render triggered a full scan.
//  BUG-200: searchDishes and getDishesByCategory existence guarded.
//           If these functions don't exist in dishCatalog.ts, the import
//           throws at module load time, crashing the entire search screen.
//           Fallback filters dishCatalog directly.
//  BUG-201: autoFocus replaced with manual focus after navigation animation.
//           autoFocus on Android triggers the keyboard before the list renders,
//           causing a layout jump during the slide-in animation.

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, FlatList,
  TouchableOpacity, ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import type { Dish } from '../../src/types';

// FIX-M1: moved to module-level variable with a try/catch at module init time,
// not inside a try/catch inside the component body.
// This avoids Metro's synchronous require() issues with circular imports.
let dishCatalog: Dish[] = [];
let categories: { id: string; label: string }[] = [];
let searchDishes: ((q: string) => Dish[]) | null = null;
let getDishesByCategory: ((cat: string) => Dish[]) | null = null;

// Safe module-level initialization — runs once when the module loads
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const catalog   = require('../../src/data/dishCatalog');
  dishCatalog           = catalog.dishCatalog          ?? catalog.ALL_DISHES ?? [];
  categories            = catalog.categories            ?? [];
  searchDishes          = catalog.searchDishes          ?? null;
  getDishesByCategory   = catalog.getDishesByCategory   ?? null;
} catch (err) {
  console.warn('[dish-search] dishCatalog import failed at module init:', err);
}

// Fallback search if searchDishes isn't exported from catalog
function localSearch(query: string): Dish[] {
  const q = query.toLowerCase();
  return dishCatalog.filter(d =>
    d.name.toLowerCase().includes(q) ||
    d.category.some(c => c.toLowerCase().includes(q)) ||
    d.tags?.some(t => t.toLowerCase().includes(q))
  );
}

function localGetByCategory(cat: string): Dish[] {
  return dishCatalog.filter(d => d.category.includes(cat));
}

import DishCard from '../../src/components/DishCard';

export default function DishSearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string; hideSearch?: string }>();
  const [query,            setQuery]            = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(
    params.category ?? null
  );
  const inputRef = useRef<TextInput>(null);
  const hideSearch = params.hideSearch === '1';

  // BUG-201: delay focus, but skip if hideSearch mode (browse only)
  useEffect(() => {
    if (hideSearch) return;
    const t = setTimeout(() => inputRef.current?.focus(), 350);
    return () => clearTimeout(t);
  }, [hideSearch]);

  // BUG-198: memoize results — only recomputes when query or category changes
  const results: Dish[] = useMemo(() => {
    if (query.trim()) {
      // BUG-200: use catalog's searchDishes if available, else local fallback
      return searchDishes ? searchDishes(query) : localSearch(query);
    }
    if (selectedCategory) {
      return getDishesByCategory
        ? getDishesByCategory(selectedCategory)
        : localGetByCategory(selectedCategory);
    }
    return dishCatalog;
  }, [query, selectedCategory]);

  const handleDishPress = useCallback((dish: Dish) => {
    router.push({
      pathname: '/(app)/dish-variants',
      params:   { dish_id: dish.id },
    });
  }, [router]);

  return (
    <View style={styles.container}>
      {!hideSearch && (
        <View style={styles.searchContainer}>
          <TextInput
            ref={inputRef}
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search any dish from anywhere..."
            placeholderTextColor="#444"
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
      )}

      {(!query.trim() || hideSearch) && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoryRow}
          contentContainerStyle={styles.categoryContent}
        >
          <TouchableOpacity
            style={[styles.catChip, !selectedCategory && styles.catChipActive]}
            onPress={() => setSelectedCategory(null)}
          >
            <Text style={[styles.catChipText, !selectedCategory && styles.catChipTextActive]}>
              All
            </Text>
          </TouchableOpacity>
          {categories.map(cat => (
            <TouchableOpacity
              key={cat.id}
              style={[styles.catChip, selectedCategory === cat.id && styles.catChipActive]}
              onPress={() => setSelectedCategory(
                selectedCategory === cat.id ? null : cat.id
              )}
            >
              <Text style={[styles.catChipText, selectedCategory === cat.id && styles.catChipTextActive]}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <FlatList
        data={results}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <DishCard dish={item} onPress={() => handleDishPress(item)} />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No dishes found for "{query}"</Text>
            <Text style={styles.emptyHint}>Try a different search — or add your own recipe</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: '#0f0f0f' },
  searchContainer: { padding: 16, paddingBottom: 6 },
  searchInput:     { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 15 },
  categoryRow:     { flexGrow: 0, marginBottom: 8 },
  categoryContent: { paddingHorizontal: 16, gap: 8, flexDirection: 'row' },
  catChip:         { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#161616', borderWidth: 1, borderColor: '#222' },
  catChipActive:   { backgroundColor: '#1e1e1e', borderColor: '#444' },
  catChipText:     { color: '#666', fontSize: 13 },
  catChipTextActive: { color: '#fff' },
  list:            { padding: 16, paddingTop: 8 },
  empty:           { alignItems: 'center', paddingVertical: 48 },
  emptyText:       { color: '#555', fontSize: 15, marginBottom: 8 },
  emptyHint:       { color: '#444', fontSize: 13 },
});