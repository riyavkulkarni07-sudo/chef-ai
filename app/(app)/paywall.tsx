// app/(app)/paywall.tsx
// Shown when sessions_used >= sessions_limit or user has no subscription.
// Handles both upgrade (existing normal → pro) and new purchase flows.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import Purchases, { PurchasesPackage, CustomerInfo } from 'react-native-purchases';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { supabase } from '../../src/services/supabase';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlanOption {
  identifier: string;
  title: string;
  price: string;
  sessionsPerMonth: number;
  features: string[];
  isPopular: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PaywallScreen() {
  const router = useRouter();
  const { profile } = useUserStore();
  const [packages, setPackages] = useState<PurchasesPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);

  // ─── Load offerings ─────────────────────────────────────────────────────────

  useEffect(() => {
    loadOfferings();
  }, []);

  const loadOfferings = async () => {
    try {
      const offerings = await Purchases.getOfferings();
      if (offerings.current?.availablePackages) {
        setPackages(offerings.current.availablePackages);
      }
      const info = await Purchases.getCustomerInfo();
      setCustomerInfo(info);
    } catch (err) {
      console.warn('PaywallScreen: failed to load offerings', err);
      Alert.alert('Could not load plans', 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  // ─── Purchase ───────────────────────────────────────────────────────────────

  const handlePurchase = useCallback(async (pkg: PurchasesPackage) => {
    setPurchasing(pkg.identifier);
    try {
      await Purchases.purchasePackage(pkg);

      // Optimistically mark session store as having sessions available.
      // The RevenueCat webhook will update the DB — this just unblocks the UI.
      useSessionStore.getState().setSessionsAvailable(true);

      // Refresh subscription from DB after a short delay to allow webhook to fire.
      setTimeout(() => refreshSubscriptionFromDB(), 3000);

      Alert.alert(
        'Welcome to ChefAI!',
        'Your subscription is active. Start cooking.',
        [{ text: 'Let\'s go', onPress: () => router.replace('/(app)/') }]
      );
    } catch (err: any) {
      if (!err.userCancelled) {
        Alert.alert('Purchase failed', err.message ?? 'Please try again.');
      }
    } finally {
      setPurchasing(null);
    }
  }, [router]);

  // ─── Restore purchases ──────────────────────────────────────────────────────

  const handleRestore = useCallback(async () => {
    setLoading(true);
    try {
      const info = await Purchases.restorePurchases();
      setCustomerInfo(info);
      const hasActive = Object.keys(info.entitlements.active).length > 0;
      if (hasActive) {
        useSessionStore.getState().setSessionsAvailable(true);
        Alert.alert('Restored!', 'Your subscription has been restored.', [
          { text: 'Continue', onPress: () => router.replace('/(app)/') },
        ]);
      } else {
        Alert.alert('No active subscription found', 'Purchase a plan to continue.');
      }
    } catch (err: any) {
      Alert.alert('Restore failed', err.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  // ─── Refresh subscription from DB ───────────────────────────────────────────

  const refreshSubscriptionFromDB = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: sub } = await supabase
      .from('subscriptions')
      .select('sessions_used, sessions_limit, is_active, plan, period_end')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    if (sub) {
      useSessionStore.getState().setSubscription(sub);
    }
  };

  // ─── Map packages to display options ────────────────────────────────────────

  const planOptions: PlanOption[] = packages.map(pkg => {
    const isNormal = pkg.identifier.includes('normal');
    return {
      identifier: pkg.identifier,
      title: isNormal ? 'Normal' : 'Pro',
      price: pkg.product.priceString,
      sessionsPerMonth: isNormal ? 12 : 40,
      features: isNormal
        ? ['12 cooking sessions/month', 'All dishes & variants', 'Real-time camera guidance', 'Voice commands']
        : ['40 cooking sessions/month', 'All dishes & variants', 'Real-time camera guidance', 'Voice commands', 'Priority support', 'Early access to new features'],
      isPopular: !isNormal,
    };
  }).sort((a, b) => a.sessionsPerMonth - b.sessionsPerMonth);

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loadingText}>Loading plans...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.emoji}>🍳</Text>
        <Text style={styles.title}>ChefAI</Text>
        <Text style={styles.subtitle}>
          Cook better with a real-time AI chef watching over your shoulder.
        </Text>
      </View>

      {/* Session limit notice */}
      <View style={styles.limitBanner}>
        <Text style={styles.limitText}>
          You've used all your sessions this month. Upgrade to keep cooking.
        </Text>
      </View>

      {/* Plan cards — or empty state if RevenueCat returned nothing */}
      {planOptions.length === 0 ? (
        <View style={styles.emptyPlansContainer}>
          <Text style={styles.emptyPlansTitle}>Could not load plans</Text>
          <Text style={styles.emptyPlansText}>
            This can happen if products are not yet configured in App Store Connect
            or the RevenueCat dashboard. Check your connection and try again.
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => { setLoading(true); loadOfferings(); }}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
      <View style={styles.plansContainer}>
        {planOptions.map(plan => (
          <View
            key={plan.identifier}
            style={[styles.planCard, plan.isPopular && styles.planCardPopular]}
          >
            {plan.isPopular && (
              <View style={styles.popularBadge}>
                <Text style={styles.popularBadgeText}>Most popular</Text>
              </View>
            )}

            <View style={styles.planHeader}>
              <Text style={styles.planTitle}>{plan.title}</Text>
              <View style={styles.priceRow}>
                <Text style={styles.planPrice}>{plan.price}</Text>
                <Text style={styles.planPricePer}>/month</Text>
              </View>
              <Text style={styles.planSessions}>
                {plan.sessionsPerMonth} cooking sessions
              </Text>
            </View>

            <View style={styles.planFeatures}>
              {plan.features.map((feature, i) => (
                <View key={i} style={styles.featureRow}>
                  <Text style={styles.featureCheck}>✓</Text>
                  <Text style={styles.featureText}>{feature}</Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              style={[styles.purchaseButton, plan.isPopular && styles.purchaseButtonPopular]}
              onPress={() => {
                const pkg = packages.find(p => p.identifier === plan.identifier);
                if (pkg) handlePurchase(pkg);
              }}
              disabled={purchasing !== null}
            >
              {purchasing === plan.identifier ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.purchaseButtonText}>
                  Get {plan.title} — {plan.price}/mo
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ))}
      </View>
      )} {/* end planOptions.length === 0 conditional */}

      {/* Apple/Google revenue note */}
      <Text style={styles.revenueNote}>
        ₹299/month Normal · ₹499/month Pro — before Apple/Google store fee (15–30%).
      </Text>

      {/* Restore + dismiss */}
      <TouchableOpacity style={styles.restoreButton} onPress={handleRestore}>
        <Text style={styles.restoreText}>Restore previous purchase</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.dismissButton} onPress={() => router.back()}>
        <Text style={styles.dismissText}>Maybe later</Text>
      </TouchableOpacity>

      {/* Legal */}
      <Text style={styles.legal}>
        Subscription renews automatically. Cancel anytime in your {Platform.OS === 'ios' ? 'App Store' : 'Play Store'} settings.
        Payment charged to your {Platform.OS === 'ios' ? 'Apple ID' : 'Google account'} at confirmation.
      </Text>

    </ScrollView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content: { padding: 20, paddingBottom: 48 },
  loadingContainer: { flex: 1, backgroundColor: '#0f0f0f', alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: '#888', fontSize: 14 },

  header: { alignItems: 'center', paddingVertical: 32 },
  emoji: { fontSize: 48, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 8 },
  subtitle: { fontSize: 15, color: '#888', textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },

  limitBanner: { backgroundColor: '#1a1200', borderWidth: 1, borderColor: '#3a2800', borderRadius: 10, padding: 14, marginBottom: 24 },
  limitText: { color: '#fbbf24', fontSize: 13, textAlign: 'center', lineHeight: 20 },

  plansContainer: { gap: 16, marginBottom: 20 },

  planCard: { backgroundColor: '#161616', borderWidth: 1, borderColor: '#222', borderRadius: 14, padding: 20 },
  planCardPopular: { borderColor: '#444', borderWidth: 2 },

  popularBadge: { backgroundColor: '#1e1e1e', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start', marginBottom: 12 },
  popularBadgeText: { color: '#a78bfa', fontSize: 11, fontWeight: '600' },

  planHeader: { marginBottom: 16 },
  planTitle: { fontSize: 20, fontWeight: '700', color: '#fff', marginBottom: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 2, marginBottom: 4 },
  planPrice: { fontSize: 28, fontWeight: '700', color: '#fff' },
  planPricePer: { fontSize: 14, color: '#888' },
  planSessions: { fontSize: 13, color: '#60a5fa' },

  planFeatures: { gap: 8, marginBottom: 20 },
  featureRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  featureCheck: { color: '#34d399', fontSize: 14, marginTop: 1 },
  featureText: { color: '#aaa', fontSize: 13, flex: 1, lineHeight: 20 },

  purchaseButton: { backgroundColor: '#222', borderRadius: 10, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#333' },
  purchaseButtonPopular: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  purchaseButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  revenueNote: { color: '#555', fontSize: 11, textAlign: 'center', marginBottom: 20, lineHeight: 16 },

  restoreButton: { paddingVertical: 12, alignItems: 'center' },
  restoreText: { color: '#60a5fa', fontSize: 14 },

  dismissButton: { paddingVertical: 12, alignItems: 'center' },
  dismissText: { color: '#555', fontSize: 14 },

  legal: { color: '#444', fontSize: 11, textAlign: 'center', lineHeight: 16, marginTop: 12 },

  emptyPlansContainer: { backgroundColor: '#161616', borderWidth: 1, borderColor: '#222', borderRadius: 14, padding: 24, alignItems: 'center', marginBottom: 20 },
  emptyPlansTitle: { color: '#ddd', fontSize: 15, fontWeight: '600', marginBottom: 8 },
  emptyPlansText: { color: '#666', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  retryButton: { backgroundColor: '#222', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, borderWidth: 1, borderColor: '#333' },
  retryButtonText: { color: '#fff', fontSize: 14, fontWeight: '500' },
});