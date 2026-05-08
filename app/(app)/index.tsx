// app/(app)/index.tsx
// Home screen. Primary entry point is dish discovery.
// Shows: search bar, category chips, recently cooked, favourites, custom recipe link.

import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';
import { categories, getCategoryCount, getDishById } from '../../src/data/dishCatalog';
import { refreshSubscription } from '../../src/services/purchases';

interface RecentItem {
  dish_name: string;
  variant_name: string;
  variant_id: string;
  dish_id: string;
  cooked_at: string;
}

interface FavouriteItem {
  dish_id: string;
  dish_name: string;
  variant_id: string;
  variant_name: string;
}

export default function HomeScreen() {
  const router = useRouter();
  const { profile } = useUserStore();
  const subscription = useSessionStore(s => s.subscription);
  const [recentItems, setRecentItems] = useState<RecentItem[]>([]);
  const [favourites, setFavourites] = useState<FavouriteItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadData();
    refreshSubscription();
  }, []);

  const loadData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Recently cooked — latest 3 distinct variants
    const { data: history } = await supabase
      .from('cooking_history')
      .select('dish_name, variant_name, variant_id, dish_id, cooked_at')
      .eq('user_id', user.id)
      .order('cooked_at', { ascending: false })
      .limit(10);

    if (history) {
      // Deduplicate by variant_id — keep most recent per variant
      const seen = new Set<string>();
      const deduped = history.filter(item => {
        if (seen.has(item.variant_id)) return false;
        seen.add(item.variant_id);
        return true;
      }).slice(0, 3);
      setRecentItems(deduped);
    }

    // Favourites
    const { data: favs } = await supabase
      .from('user_favorites')
      .select('dish_id, dish_name, variant_id, variant_name')
      .eq('user_id', user.id)
      .order('added_at', { ascending: false })
      .limit(5);

    if (favs) setFavourites(favs);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    await refreshSubscription();
    setRefreshing(false);
  };

  const sessionsUsed = subscription?.sessions_used ?? 0;
  const sessionsLimit = subscription?.sessions_limit ?? 0;
  const hasSubscription = subscription?.is_active ?? false;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#555" />
      }
    >
      {/* Greeting */}
      <View style={styles.header}>
        <Text style={styles.greeting}>
          {profile ? `Hey — what are we cooking?` : 'What are we cooking?'}
        </Text>
        {hasSubscription && (
          <TouchableOpacity onPress={() => router.push('/(app)/settings')}>
            <Text style={styles.sessionCount}>
              {sessionsUsed}/{sessionsLimit} sessions
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search bar */}
      <TouchableOpacity
        style={styles.searchBar}
        onPress={() => router.push('/(app)/dish-search')}
        activeOpacity={0.8}
      >
        <Text style={styles.searchIcon}>🔍</Text>
        <Text style={styles.searchPlaceholder}>Search any dish from anywhere...</Text>
      </TouchableOpacity>

      {/* No subscription banner */}
      {!hasSubscription && (
        <TouchableOpacity
          style={styles.subscribeBanner}
          onPress={() => router.push('/(app)/paywall')}
        >
          <Text style={styles.subscribeBannerText}>
            Subscribe to start cooking with ChefAI →
          </Text>
        </TouchableOpacity>
      )}

      {/* Category chips */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Browse by category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
          {categories.map(cat => (
            <TouchableOpacity
              key={cat.id}
              style={styles.chip}
              onPress={() => router.push({
                pathname: '/(app)/dish-search',
                params: { category: cat.id },
              })}
            >
              <Text style={styles.chipText}>{cat.label}</Text>
              <Text style={styles.chipCount}>{getCategoryCount(cat.id)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Recently cooked */}
      {recentItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recently cooked</Text>
          {recentItems.map((item, i) => (
            <TouchableOpacity
              key={i}
              style={styles.recentItem}
              onPress={() => router.push({
                pathname: '/(app)/dish-variants',
                params: { dish_id: item.dish_id },
              })}
            >
              <View style={styles.recentInfo}>
                <Text style={styles.recentDish}>{item.dish_name}</Text>
                <Text style={styles.recentVariant}>{item.variant_name}</Text>
              </View>
              <Text style={styles.recentArrow}>→</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Favourites */}
      {favourites.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your favourites</Text>
          {favourites.map((fav, i) => (
            <TouchableOpacity
              key={i}
              style={styles.recentItem}
              onPress={() => router.push({
                pathname: '/(app)/dish-variants',
                params: { dish_id: fav.dish_id },
              })}
            >
              <View style={styles.recentInfo}>
                <Text style={styles.recentDish}>{fav.dish_name}</Text>
                <Text style={styles.recentVariant}>{fav.variant_name}</Text>
              </View>
              <Text style={styles.recentArrow}>★</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Custom recipe link */}
      <TouchableOpacity
        style={styles.customRecipeLink}
        onPress={() => router.push('/(app)/recipe-input')}
      >
        <Text style={styles.customRecipeText}>Have your own recipe? Add it →</Text>
      </TouchableOpacity>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content:   { padding: 20, paddingBottom: 48 },

  header:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  greeting:     { fontSize: 20, fontWeight: '700', color: '#fff', flex: 1 },
  sessionCount: { fontSize: 12, color: '#555', marginTop: 4 },

  searchBar:         { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 14, marginBottom: 16 },
  searchIcon:        { fontSize: 16 },
  searchPlaceholder: { color: '#555', fontSize: 14, flex: 1 },

  subscribeBanner:     { backgroundColor: '#0d2a1a', borderWidth: 1, borderColor: '#0a3020', borderRadius: 10, padding: 14, marginBottom: 20 },
  subscribeBannerText: { color: '#34d399', fontSize: 13, textAlign: 'center' },

  section:      { marginBottom: 24 },
  sectionTitle: { fontSize: 12, fontWeight: '600', color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },

  chips:     { flexDirection: 'row' },
  chip:      { backgroundColor: '#161616', borderRadius: 20, borderWidth: 1, borderColor: '#222', paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText:  { color: '#ccc', fontSize: 13 },
  chipCount: { color: '#555', fontSize: 11 },

  recentItem:    { flexDirection: 'row', alignItems: 'center', backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, marginBottom: 8 },
  recentInfo:    { flex: 1 },
  recentDish:    { color: '#fff', fontSize: 14, fontWeight: '500' },
  recentVariant: { color: '#666', fontSize: 12, marginTop: 2 },
  recentArrow:   { color: '#555', fontSize: 14 },

  customRecipeLink: { paddingVertical: 16, alignItems: 'center' },
  customRecipeText: { color: '#555', fontSize: 13 },
});