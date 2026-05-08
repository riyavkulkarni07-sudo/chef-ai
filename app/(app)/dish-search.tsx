// app/(app)/dish-search.tsx
// Local search across dishCatalog — zero API calls, instant results.

import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, FlatList,
  TouchableOpacity, ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { dishCatalog, categories, searchDishes, getDishesByCategory } from '../../src/data/dishCatalog';
import DishCard from '../../src/components/DishCard';
import type { Dish } from '../../src/types';

export default function DishSearchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ category?: string }>();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(
    params.category ?? null
  );

  const results: Dish[] = (() => {
    if (query.trim()) return searchDishes(query);
    if (selectedCategory) return getDishesByCategory(selectedCategory);
    return dishCatalog;
  })();

  const handleDishPress = useCallback((dish: Dish) => {
    router.push({
      pathname: '/(app)/dish-variants',
      params: { dish_id: dish.id },
    });
  }, [router]);

  return (
    <View style={styles.container}>
      {/* Search input */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search any dish from anywhere..."
          placeholderTextColor="#444"
          autoFocus
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      {/* Category filter chips */}
      {!query.trim() && (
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

      {/* Results */}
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
  container:      { flex: 1, backgroundColor: '#0f0f0f' },
  searchContainer:{ padding: 16, paddingBottom: 8 },
  searchInput:    { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 15 },
  categoryRow:    { flexGrow: 0, marginBottom: 8 },
  categoryContent:{ paddingHorizontal: 16, gap: 8, flexDirection: 'row' },
  catChip:        { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: '#161616', borderWidth: 1, borderColor: '#222' },
  catChipActive:  { backgroundColor: '#1e1e1e', borderColor: '#444' },
  catChipText:    { color: '#666', fontSize: 13 },
  catChipTextActive: { color: '#fff' },
  list:           { padding: 16, paddingTop: 8 },
  empty:          { alignItems: 'center', paddingVertical: 48 },
  emptyText:      { color: '#555', fontSize: 15, marginBottom: 8 },
  emptyHint:      { color: '#444', fontSize: 13 },
});