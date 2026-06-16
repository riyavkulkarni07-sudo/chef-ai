// app/(app)/paywall.tsx
//
// Fixes applied:
//  BUG-230: refreshSubscriptionFromDB removes is_active:true filter.
//           After purchase, the webhook may not have fired yet so the row
//           might still have is_active:false. Fetch the most recent row
//           regardless and let the store reflect real state.
//  BUG-231: handlePurchase polls DB up to 3 times (1s apart) waiting for
//           the RevenueCat webhook to create the subscription row. Shows
//           success only after the row exists, not optimistically.
//  BUG-232: planOptions wrapped in useMemo([packages]).
//  BUG-233: loadOfferings wrapped in useCallback and sets loading at top.

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import Purchases, { PurchasesPackage, CustomerInfo } from 'react-native-purchases';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { supabase } from '../../src/services/supabase';
import { confirmAndDeleteAccount } from '../../src/utils/deleteAccount';
import type { SubscriptionState } from '../../src/stores/sessionStore';

interface PlanOption {
  identifier:       string;
  title:            string;
  price:            string;
  sessionsPerMonth: number;
  features:         string[];
  isPopular:        boolean;
}

export default function PaywallScreen() {
  const router = useRouter();
  const [packages,     setPackages]     = useState<PurchasesPackage[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [purchasing,   setPurchasing]   = useState<string | null>(null);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);

  // BUG-233: useCallback, always sets loading at top
  // FIX-L7: separate loading from "truly no plans" — don't flash "could not load"
  // on fast connections where planOptions is briefly [] while packages arrive
  const [hasAttemptedLoad, setHasAttemptedLoad] = useState(false);

  const loadOfferings = useCallback(async () => {
    setLoading(true);
    try {
      const offerings = await Purchases.getOfferings();
      if (offerings.current?.availablePackages) {
        setPackages(offerings.current.availablePackages);
      }
      const info = await Purchases.getCustomerInfo();
      setCustomerInfo(info);
    } catch (err) {
      console.warn('[paywall] loadOfferings failed:', err);
      Alert.alert('Could not load plans', 'Check your connection and try again.');
    } finally {
      setLoading(false);
      setHasAttemptedLoad(true); // FIX-L7: only show "no plans" after first load completes
    }
  }, []);

  useEffect(() => { void loadOfferings(); }, [loadOfferings]);

  // BUG-230: no is_active:true filter — webhook may not have fired yet
  const refreshSubscriptionFromDB = useCallback(async (): Promise<boolean> => {
    const userId = useUserStore.getState().userId;
    if (!userId) return false;

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('sessions_used, sessions_limit, is_active, plan, period_end')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (sub && typeof sub.is_active === 'boolean') {
      useSessionStore.getState().setSubscription(sub as SubscriptionState);
      return sub.is_active;
    }
    return false;
  }, []);

  // BUG-231: poll for webhook with up to 3 retries (1s apart)
  const waitForSubscription = useCallback(async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise(r => setTimeout(r, 1000));
      const isActive = await refreshSubscriptionFromDB();
      if (isActive) return true;
    }
    return false;
  }, [refreshSubscriptionFromDB]);

  const handlePurchase = useCallback(async (pkg: PurchasesPackage) => {
    setPurchasing(pkg.identifier);
    try {
      await Purchases.purchasePackage(pkg);

      // BUG-231: poll for the subscription row created by RevenueCat webhook
      const activated = await waitForSubscription();

      if (activated) {
        Alert.alert(
          'Welcome to Solis!',
          'Your subscription is active. Start cooking.',
          [{ text: "Let's go", onPress: () => router.replace('/(app)/' as any) }]
        );
      } else {
        // Purchase succeeded in RevenueCat but webhook is still delayed
        // Refresh will happen on next app foreground via app-layout.tsx
        Alert.alert(
          'Purchase successful!',
          'Your subscription is being activated — it will be ready in a moment.',
          [{ text: 'OK', onPress: () => router.replace('/(app)/' as any) }]
        );
      }
    } catch (err: any) {
      if (!err.userCancelled) {
        Alert.alert('Purchase failed', err.message ?? 'Please try again.');
      }
    } finally {
      setPurchasing(null);
    }
  }, [router, waitForSubscription]);

  const handleRestore = useCallback(async () => {
    setLoading(true);
    try {
      const info = await Purchases.restorePurchases();
      setCustomerInfo(info);
      const hasActive = Object.keys(info.entitlements.active).length > 0;
      if (hasActive) {
        await refreshSubscriptionFromDB();
        Alert.alert('Restored!', 'Your subscription has been restored.', [
          { text: 'Continue', onPress: () => router.replace('/(app)/' as any) },
        ]);
      } else {
        Alert.alert('No active subscription found', 'Purchase a plan to continue.');
      }
    } catch (err: any) {
      Alert.alert('Restore failed', err.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [router, refreshSubscriptionFromDB]);

  // BUG-232: useMemo — only recomputes when packages change
  const planOptions: PlanOption[] = useMemo(() =>
    packages.map(pkg => {
      const isPro = pkg.identifier === 'com.chefai.pro.monthly';
      return {
        identifier:       pkg.identifier,
        title:            isPro ? 'Pro' : 'Normal',
        price:            pkg.product.priceString,
        sessionsPerMonth: isPro ? 40 : 12,
        features: isPro
          ? ['40 cooking sessions/month', 'All dishes & variants', 'Real-time camera guidance', 'Voice commands', 'Priority support', 'Early access to new features']
          : ['12 cooking sessions/month', 'All dishes & variants', 'Real-time camera guidance', 'Voice commands'],
        isPopular: isPro,
      };
    }).sort((a, b) => a.sessionsPerMonth - b.sessionsPerMonth),
  [packages]);

  const storeName   = Platform.OS === 'ios' ? 'App Store'  : 'Play Store';
  const accountName = Platform.OS === 'ios' ? 'Apple ID'   : 'Google account';
  const legalText   =
    `Subscription renews automatically. Cancel anytime in your ${storeName} settings. ` +
    `Payment charged to your ${accountName} at confirmation.`;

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

      <View style={styles.header}>
        <Text style={styles.emoji}>🍳</Text>
        <Text style={styles.title}>Solis</Text>
        <Text style={styles.subtitle}>
          Cook better with a real-time AI chef watching over your shoulder.
        </Text>
      </View>

      <View style={styles.limitBanner}>
        <Text style={styles.limitText}>
          You've used all your sessions this month. Upgrade to keep cooking.
        </Text>
      </View>

      {/* FIX-L7: only show "no plans" after the first load has completed */}
      {planOptions.length > 0 ? (
        <View style={styles.plansContainer}>
          {planOptions.map(plan => (
            <View key={plan.identifier} style={[styles.planCard, plan.isPopular && styles.planCardPopular]}>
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
                <Text style={styles.planSessions}>{plan.sessionsPerMonth} cooking sessions</Text>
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
                {purchasing === plan.identifier
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={styles.purchaseButtonText}>
                      {`Get ${plan.title} — ${plan.price}/mo`}
                    </Text>
                }
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : hasAttemptedLoad ? (
        // FIX-L7: only show "could not load" after the first load attempt completed
        <View style={styles.emptyPlansContainer}>
          <Text style={styles.emptyPlansTitle}>Could not load plans</Text>
          <Text style={styles.emptyPlansText}>
            Check your connection and try again. If the problem persists,
            products may not yet be configured in the RevenueCat dashboard.
          </Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadOfferings}>
            <Text style={styles.retryButtonText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <TouchableOpacity style={styles.restoreButton} onPress={handleRestore}>
        <Text style={styles.restoreText}>Restore previous purchase</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.dismissButton} onPress={() => router.back()}>
        <Text style={styles.dismissText}>Maybe later</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.deleteButton} onPress={() => confirmAndDeleteAccount()}>
        <Text style={styles.deleteText}>Delete my account</Text>
      </TouchableOpacity>

      <Text style={styles.legal}>{legalText}</Text>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:           { flex: 1, backgroundColor: '#0f0f0f' },
  content:             { padding: 20, paddingBottom: 48 },
  loadingContainer:    { flex: 1, backgroundColor: '#0f0f0f', alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText:         { color: '#888', fontSize: 14 },
  header:              { alignItems: 'center', paddingVertical: 32 },
  emoji:               { fontSize: 48, marginBottom: 8 },
  title:               { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 8 },
  subtitle:            { fontSize: 15, color: '#888', textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },
  limitBanner:         { backgroundColor: '#1a1200', borderWidth: 1, borderColor: '#3a2800', borderRadius: 10, padding: 14, marginBottom: 24 },
  limitText:           { color: '#fbbf24', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  plansContainer:      { gap: 16, marginBottom: 20 },
  planCard:            { backgroundColor: '#161616', borderWidth: 1, borderColor: '#222', borderRadius: 14, padding: 20 },
  planCardPopular:     { borderColor: '#444', borderWidth: 2 },
  popularBadge:        { backgroundColor: '#1e1e1e', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start', marginBottom: 12 },
  popularBadgeText:    { color: '#a78bfa', fontSize: 11, fontWeight: '600' },
  planHeader:          { marginBottom: 16 },
  planTitle:           { fontSize: 20, fontWeight: '700', color: '#fff', marginBottom: 4 },
  priceRow:            { flexDirection: 'row', alignItems: 'baseline', gap: 2, marginBottom: 4 },
  planPrice:           { fontSize: 28, fontWeight: '700', color: '#fff' },
  planPricePer:        { fontSize: 14, color: '#888' },
  planSessions:        { fontSize: 13, color: '#60a5fa' },
  planFeatures:        { gap: 8, marginBottom: 20 },
  featureRow:          { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  featureCheck:        { color: '#34d399', fontSize: 14, marginTop: 1 },
  featureText:         { color: '#aaa', fontSize: 13, flex: 1, lineHeight: 20 },
  purchaseButton:      { backgroundColor: '#222', borderRadius: 10, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#333' },
  purchaseButtonPopular: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  purchaseButtonText:  { color: '#fff', fontSize: 15, fontWeight: '600' },
  emptyPlansContainer: { backgroundColor: '#161616', borderWidth: 1, borderColor: '#222', borderRadius: 14, padding: 24, alignItems: 'center', marginBottom: 20 },
  emptyPlansTitle:     { color: '#ddd', fontSize: 15, fontWeight: '600', marginBottom: 8 },
  emptyPlansText:      { color: '#666', fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 },
  retryButton:         { backgroundColor: '#222', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, borderWidth: 1, borderColor: '#333' },
  retryButtonText:     { color: '#fff', fontSize: 14, fontWeight: '500' },
  restoreButton:       { paddingVertical: 12, alignItems: 'center' },
  restoreText:         { color: '#60a5fa', fontSize: 14 },
  dismissButton:       { paddingVertical: 12, alignItems: 'center' },
  dismissText:         { color: '#555', fontSize: 14 },
  deleteButton:        { paddingVertical: 12, alignItems: 'center' },
  deleteText:          { color: '#f87171', fontSize: 13 },
  legal:               { color: '#444', fontSize: 11, textAlign: 'center', lineHeight: 16, marginTop: 12 },
});