// app/onboarding-paywall.tsx
// Onboarding screen 5/5 — personalised paywall shown once, post-consent.
//
// FLOW:
//  _layout.tsx routes here after consent if ONBOARDING5_KEY is not set.
//  User can purchase a plan (via RevenueCat) or tap "Let's Cook" to use free tier.
//  Either path sets ONBOARDING5_KEY and navigates to /(app)/.
//
// PRICING TOGGLE:
//  Monthly / Yearly toggle is live — prices, strikethroughs, and savings badges
//  all update on switch. The correct RC package is purchased based on the
//  active billing period + plan selection.
//
// RC PACKAGE MAPPING:
//  Tries to match packages by identifier keywords (normal/pro) and packageType
//  (MONTHLY / ANNUAL). Falls back to static display prices if RC isn't configured.
//
// NAME:
//  Read from AsyncStorage (written by signup.tsx / _layout.tsx from user_metadata).
//  Gracefully falls back to a generic greeting if no name is stored.

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases, { PurchasesPackage } from 'react-native-purchases';
import { useUserStore } from '../src/stores/userStore';
import { useSessionStore } from '../src/stores/sessionStore';
import { supabase } from '../src/services/supabase';
import type { SubscriptionState } from '../src/stores/sessionStore';

export const ONBOARDING5_KEY = 'chefai_onboarding5_v1';
export const USER_NAME_KEY   = 'chefai_user_name';

const ORANGE = '#f97316';
const BG     = '#0f0f0f';
const SCREENS_COUNT = 5;

// ─── Static plan data (used for display when RC isn't configured yet) ─────────

const NORMAL_FEATURES = [
  'Unlimited cooking sessions',
  'Real-time AI cooking guidance',
  'Personalized recipes',
  'Standard vision & voice support',
  'Session history & notes',
];

const PRO_FEATURES = [
  'Everything in Normal Plan',
  'Advanced meal planning',
  'Pantry & ingredient tracking',
  'Priority AI responses',
  'High-frequency vision checks',
  'Family profiles (up to 5)',
];

interface PlanData {
  id:             'normal' | 'pro';
  icon:           string;
  title:          string;
  tagline:        string;
  // Monthly billing display
  monthlyPrice:   string;
  // Yearly billing display
  yearlyTotal:    string;
  yearlyOriginal: string;
  yearlyMonthly:  string;   // "as low as $X/mo"
  savings:        string;
  savingsPct:     string;
  features:       string[];
  isPopular:      boolean;
}

const PLANS: PlanData[] = [
  {
    id:             'normal',
    icon:           '✦',
    title:          'Normal Plan',
    tagline:        'Perfect for everyday cooking and healthy habits.',
    monthlyPrice:   '$12',
    yearlyTotal:    '$99',
    yearlyOriginal: '$144',
    yearlyMonthly:  '$8.25',
    savings:        '$45',
    savingsPct:     '29%',
    features:       NORMAL_FEATURES,
    isPopular:      false,
  },
  {
    id:             'pro',
    icon:           '👑',
    title:          'Pro Plan',
    tagline:        'For those who want the best cooking experience.',
    monthlyPrice:   '$35',
    yearlyTotal:    '$299',
    yearlyOriginal: '$420',
    yearlyMonthly:  '$24.92',
    savings:        '$121',
    savingsPct:     '29%',
    features:       PRO_FEATURES,
    isPopular:      true,
  },
];

// ─── Trust badges ────────────────────────────────────────────────────────────

const TRUST_ITEMS = [
  { icon: '🛡️', line1: 'Cancel', line2: 'anytime' },
  { icon: '🔓', line1: 'No hidden', line2: 'charges' },
  { icon: '💳', line1: 'Secure', line2: 'billing' },
] as const;

// ─── Dots (shared) ────────────────────────────────────────────────────────────

function Dots({ current }: { current: number }) {
  return (
    <View style={sh.dotsRow}>
      {Array.from({ length: SCREENS_COUNT }).map((_, i) => (
        <View key={i} style={[sh.dot, i === current && sh.dotActive]} />
      ))}
    </View>
  );
}

const sh = StyleSheet.create({
  dotsRow:   { flexDirection: 'row', justifyContent: 'center', gap: 7, marginTop: 12 },
  dot:       { width: 7, height: 7, borderRadius: 4, backgroundColor: '#2e2e2e' },
  dotActive: { backgroundColor: ORANGE },
});

// ─── Main screen ─────────────────────────────────────────────────────────────

export default function OnboardingPaywall() {
  const router = useRouter();

  const [userName,     setUserName]     = useState<string>('');
  const [billing,      setBilling]      = useState<'monthly' | 'yearly'>('yearly');
  // Pro is pre-selected — user can tap "Choose Normal" to switch
  const [selectedPlan, setSelectedPlan] = useState<'normal' | 'pro'>('pro');
  const [packages,     setPackages]     = useState<PurchasesPackage[]>([]);
  const [rcLoading,    setRcLoading]    = useState(true);
  const [purchasing,   setPurchasing]   = useState(false);

  // ── Load name from AsyncStorage ──────────────────────────────────────────

  useEffect(() => {
    AsyncStorage.getItem(USER_NAME_KEY).then(name => {
      if (name) setUserName(name);
    });
  }, []);

  // ── Load RC offerings ────────────────────────────────────────────────────

  useEffect(() => {
    (async () => {
      try {
        const offerings = await Purchases.getOfferings();
        if (offerings.current?.availablePackages) {
          setPackages(offerings.current.availablePackages);
        }
      } catch (err) {
        console.warn('[onboarding-paywall] RC offerings failed:', err);
        // Non-fatal — UI falls back to static prices, buttons disabled
      } finally {
        setRcLoading(false);
      }
    })();
  }, []);

  // ── RC package lookup ────────────────────────────────────────────────────
  // Tries identifier keywords first, then packageType as fallback.

  const findPackage = useCallback((planId: 'normal' | 'pro', period: 'monthly' | 'yearly'): PurchasesPackage | null => {
    const wantPro     = planId === 'pro';
    const wantAnnual  = period === 'yearly';

    // Pass 1: exact keyword match on identifier
    const byId = packages.find(p => {
      const id = p.identifier.toLowerCase();
      const planMatch   = wantPro ? id.includes('pro') : !id.includes('pro');
      const periodMatch = wantAnnual
        ? (id.includes('year') || id.includes('annual'))
        : (id.includes('month'));
      return planMatch && periodMatch;
    });
    if (byId) return byId;

    // Pass 2: packageType fallback
    const byType = packages.find(p => {
      const id   = p.identifier.toLowerCase();
      const planMatch  = wantPro ? id.includes('pro') : !id.includes('pro');
      const typeMatch  = wantAnnual
        ? (p.packageType as string) === 'ANNUAL'
        : (p.packageType as string) === 'MONTHLY';
      return planMatch && typeMatch;
    });
    return byType ?? null;
  }, [packages]);

  // ── Subscription helpers (mirrors existing paywall.tsx logic) ────────────

  const refreshSubscription = useCallback(async (): Promise<boolean> => {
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

  const waitForSubscription = useCallback(async (): Promise<boolean> => {
    for (let i = 0; i < 3; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, 1000));
      if (await refreshSubscription()) return true;
    }
    return false;
  }, [refreshSubscription]);

  // ── Purchase selected plan — triggered by "Let's Cook" ───────────────────

  const handlePurchase = useCallback(async () => {
    const pkg = findPackage(selectedPlan, billing);
    if (!pkg) {
      Alert.alert(
        'Plan not available',
        'This plan is not configured yet. Please check back soon or contact support.'
      );
      return;
    }

    setPurchasing(true);
    try {
      await Purchases.purchasePackage(pkg);
      const activated = await waitForSubscription();

      // Always complete onboarding and go to app after a successful purchase
      await AsyncStorage.setItem(ONBOARDING5_KEY, '1');

      if (!activated) {
        // Purchase succeeded in RC but webhook is still in-flight — app syncs on foreground
        Alert.alert(
          'Purchase successful! 🎉',
          'Your subscription is being activated and will be ready in a moment.',
          [{ text: "Let's Cook!", onPress: () => router.replace('/(app)/' as any) }]
        );
      } else {
        router.replace('/(app)/' as any);
      }
    } catch (err: any) {
      if (!err.userCancelled) {
        Alert.alert('Purchase failed', err.message ?? 'Please try again.');
      }
    } finally {
      setPurchasing(false);
    }
  }, [billing, selectedPlan, findPackage, waitForSubscription, router]);

  // ── Derived display prices ────────────────────────────────────────────────
  // If RC returns a package for this combination, show RC price string.
  // Otherwise fall back to static prices from PLANS.

  const displayPrice = useCallback((plan: PlanData): {
    main: string; sub: string; strike?: string; saveBadge?: string;
  } => {
    const pkg = findPackage(plan.id, billing);
    const rcPrice = pkg?.product.priceString;

    if (billing === 'monthly') {
      return {
        main: rcPrice ?? plan.monthlyPrice,
        sub:  '/month',
      };
    } else {
      return {
        main:      rcPrice ?? plan.yearlyTotal,
        sub:       '/year',
        strike:    plan.yearlyOriginal + '/year',
        saveBadge: `Save ${plan.savings} (${plan.savingsPct})`,
      };
    }
  }, [billing, findPackage]);

  // ─── Render ────────────────────────────────────────────────────────────────

  const greeting = userName
    ? `Alright, ${userName},\ntime to start`
    : 'Time to start';

  return (
    <View style={pw.container}>
      <ScrollView
        contentContainerStyle={pw.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={pw.header}>
          <Text style={pw.step}>
            <Text style={{ color: ORANGE }}>5</Text>
            <Text style={{ color: '#555' }}> / {SCREENS_COUNT}</Text>
          </Text>
        </View>

        {/* ── Hero row ── */}
        <View style={pw.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={pw.star}>✦</Text>
            <Text style={pw.headline}>
              {greeting + '\n'}
              <Text style={{ color: ORANGE }}>eating better.</Text>
            </Text>
            <Text style={pw.heroSub}>
              {'Solis guides you in real time,\nso every meal is a step\ntowards a better you.'}
            </Text>
          </View>
          {/* Food visual */}
          <View style={pw.foodThumb}>
            <Text style={pw.foodEmoji}>🥘</Text>
          </View>
        </View>

        {/* ── Trust badges ── */}
        <View style={pw.trustRow}>
          {TRUST_ITEMS.map((item, i) => (
            <React.Fragment key={item.line1}>
              <View style={pw.trustItem}>
                <Text style={pw.trustIcon}>{item.icon}</Text>
                <Text style={pw.trustText}>{item.line1}{'\n'}{item.line2}</Text>
              </View>
              {i < TRUST_ITEMS.length - 1 && <View style={pw.trustDivider} />}
            </React.Fragment>
          ))}
        </View>

        {/* ── Billing toggle ── */}
        <View style={pw.toggleWrap}>
          <View style={pw.toggle}>
            <TouchableOpacity
              style={[pw.toggleBtn, billing === 'monthly' && pw.toggleBtnActive]}
              onPress={() => setBilling('monthly')}
              activeOpacity={0.8}
            >
              <Text style={[pw.toggleText, billing === 'monthly' && pw.toggleTextActive]}>
                Monthly
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[pw.toggleBtn, billing === 'yearly' && pw.toggleBtnActiveOrange]}
              onPress={() => setBilling('yearly')}
              activeOpacity={0.8}
            >
              <Text style={[pw.toggleText, billing === 'yearly' && pw.toggleTextActive]}>
                Yearly
              </Text>
              {/* "Save 29%" badge on the toggle */}
              {billing !== 'yearly' && (
                <View style={pw.savePill}>
                  <Text style={pw.savePillText}>Save 29%</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {billing === 'yearly' && (
            <View style={pw.savePillLarge}>
              <Text style={pw.savePillText}>Save 29%</Text>
            </View>
          )}
        </View>

        {/* ── Plan cards ── */}
        {rcLoading ? (
          <View style={pw.rcLoading}>
            <ActivityIndicator size="small" color={ORANGE} />
            <Text style={pw.rcLoadingText}>Loading plans...</Text>
          </View>
        ) : (
          <View style={pw.planRow}>
            {PLANS.map(plan => {
              const price    = displayPrice(plan);
              const isPro    = plan.id === 'pro';
              const isSelected = selectedPlan === plan.id;
              const rcPkg    = findPackage(plan.id, billing);

              return (
                <TouchableOpacity
                  key={plan.id}
                  style={[
                    pw.planCard,
                    isPro       && pw.planCardPro,
                    isSelected  && pw.planCardSelected,
                  ]}
                  onPress={() => setSelectedPlan(plan.id)}
                  activeOpacity={0.85}
                >
                  {/* Most popular badge */}
                  {isPro && (
                    <View style={pw.popularBadge}>
                      <Text style={pw.popularBadgeText}>🔥 Most Popular</Text>
                    </View>
                  )}

                  {/* Plan header */}
                  <View style={pw.planIconRow}>
                    <View style={[pw.planIconWrap, isPro && pw.planIconWrapPro]}>
                      <Text style={pw.planIcon}>{plan.icon}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={pw.planTitle}>{plan.title}</Text>
                      <Text style={pw.planTagline}>{plan.tagline}</Text>
                    </View>
                  </View>

                  {/* Price */}
                  <View style={pw.priceBlock}>
                    <View style={pw.priceRow}>
                      <Text style={pw.priceMain}>{price.main}</Text>
                      <Text style={pw.priceSub}>{price.sub}</Text>
                    </View>
                    {price.strike && (
                      <Text style={pw.priceStrike}>{price.strike}</Text>
                    )}
                    {price.saveBadge && (
                      <View style={pw.savingsChip}>
                        <Text style={pw.savingsChipText}>{price.saveBadge}</Text>
                      </View>
                    )}
                  </View>

                  {/* Features */}
                  <View style={pw.featureList}>
                    {plan.features.map((f, i) => (
                      <View key={i} style={pw.featureRow}>
                        <Text style={pw.featureCheck}>✓</Text>
                        <Text style={pw.featureText}>{f}</Text>
                      </View>
                    ))}
                  </View>

                  {/* Selection indicator */}
                  <View style={[pw.planSelectBtn, isSelected && pw.planSelectBtnActive]}>
                    <Text style={[pw.planSelectText, isSelected && pw.planSelectTextActive]}>
                      {isSelected
                        ? `✓ ${isPro ? 'Pro' : 'Normal'} selected`
                        : `Choose ${isPro ? 'Pro' : 'Normal'}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* ── Primary CTA — purchases the selected plan ── */}
        <TouchableOpacity
          style={[pw.letsCookBtn, purchasing && pw.letsCookBtnDisabled]}
          onPress={handlePurchase}
          disabled={purchasing}
          activeOpacity={0.85}
        >
          {purchasing ? (
            <ActivityIndicator size="small" color="#0f0f0f" />
          ) : (
            <>
              <Text style={pw.letsCookStar}>✦</Text>
              <Text style={pw.letsCookText}>Let's Cook</Text>
              <Text style={pw.letsCookArrow}>→</Text>
            </>
          )}
        </TouchableOpacity>

        {/* ── Footer trust line ── */}
        <View style={pw.footerTrust}>
          <Text style={pw.footerTrustText}>🔒 Secured by Stripe</Text>
          <Text style={pw.footerTrustDot}> • </Text>
          <Text style={pw.footerTrustText}>🛡️ 30-day money-back guarantee</Text>
        </View>

        <Dots current={4} />
        <View style={{ height: 16 }} />
      </ScrollView>
    </View>
  );
}

const pw = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  scroll:    { paddingHorizontal: 14, paddingBottom: 10 },

  // Header
  header:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 56, paddingBottom: 8 },
  step:      { fontSize: 15, fontWeight: '700' },

  // Hero
  heroRow:   { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  star:      { color: ORANGE, fontSize: 18, marginBottom: 4 },
  headline:  { color: '#fff', fontSize: 26, fontWeight: '800', lineHeight: 34, marginBottom: 8 },
  heroSub:   { color: '#888', fontSize: 13, lineHeight: 19 },
  foodThumb: { width: 120, height: 120, borderRadius: 16, backgroundColor: '#1a0f00', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginTop: 20 },
  foodEmoji: { fontSize: 70, opacity: 0.85 },

  // Trust badges
  trustRow:     { flexDirection: 'row', backgroundColor: '#141414', borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: '#222' },
  trustItem:    { flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 },
  trustIcon:    { fontSize: 18 },
  trustText:    { color: '#aaa', fontSize: 11, lineHeight: 15 },
  trustDivider: { width: 1, backgroundColor: '#2a2a2a', marginVertical: 4 },

  // Toggle
  toggleWrap:          { alignItems: 'center', marginBottom: 16, position: 'relative' },
  toggle:              { flexDirection: 'row', backgroundColor: '#1a1a1a', borderRadius: 24, padding: 3, width: '70%' },
  toggleBtn:           { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 21, flexDirection: 'row', justifyContent: 'center', gap: 4 },
  toggleBtnActive:     { backgroundColor: '#2e2e2e' },
  toggleBtnActiveOrange: { backgroundColor: ORANGE },
  toggleText:          { color: '#666', fontSize: 14, fontWeight: '600' },
  toggleTextActive:    { color: '#fff' },
  savePill:            { backgroundColor: '#1f3300', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },
  savePillLarge:       { position: 'absolute', top: -8, right: '13%', backgroundColor: '#2a4400', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  savePillText:        { color: '#7ec800', fontSize: 10, fontWeight: '700' },

  // RC loading
  rcLoading:     { alignItems: 'center', gap: 8, paddingVertical: 32 },
  rcLoadingText: { color: '#666', fontSize: 13 },

  // Plan cards
  planRow:        { flexDirection: 'row', gap: 8, marginBottom: 16 },
  planCard:       { flex: 1, backgroundColor: '#111', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#222' },
  planCardPro:    { borderColor: ORANGE, borderWidth: 1.5 },

  // Popular badge
  popularBadge:     { backgroundColor: '#1e0a00', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-end', marginBottom: 8, borderWidth: 1, borderColor: ORANGE + '60' },
  popularBadgeText: { color: ORANGE, fontSize: 9, fontWeight: '700' },

  // Plan header
  planIconRow:    { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 10 },
  planIconWrap:   { width: 32, height: 32, borderRadius: 16, backgroundColor: '#1c1200', alignItems: 'center', justifyContent: 'center' },
  planIconWrapPro:{ backgroundColor: '#1e0a00' },
  planIcon:       { fontSize: 16 },
  planTitle:      { color: '#fff', fontSize: 14, fontWeight: '800', marginBottom: 2 },
  planTagline:    { color: '#666', fontSize: 10, lineHeight: 14 },

  // Price block
  priceBlock:  { marginBottom: 10 },
  priceRow:    { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  priceMain:   { color: '#fff', fontSize: 22, fontWeight: '800' },
  priceSub:    { color: '#666', fontSize: 11 },
  priceStrike: { color: '#555', fontSize: 11, textDecorationLine: 'line-through', marginTop: 2 },
  savingsChip: { marginTop: 5, backgroundColor: '#0f1f00', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, alignSelf: 'flex-start' },
  savingsChipText: { color: '#7ec800', fontSize: 9, fontWeight: '700' },

  // Features
  featureList: { gap: 5, marginBottom: 12 },
  featureRow:  { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  featureCheck:{ color: ORANGE, fontSize: 11, marginTop: 1, fontWeight: '700' },
  featureText: { color: '#aaa', fontSize: 10, flex: 1, lineHeight: 15 },

  planCardSelected:{ borderColor: ORANGE, borderWidth: 2.5 },

  // Plan selection button (inside card)
  planSelectBtn:       { borderRadius: 10, paddingVertical: 11, alignItems: 'center', borderWidth: 1.5, borderColor: '#333', marginTop: 2 },
  planSelectBtnActive: { borderColor: ORANGE, backgroundColor: '#1e0a00' },
  planSelectText:      { color: '#666', fontSize: 12, fontWeight: '700' },
  planSelectTextActive:{ color: ORANGE },

  // Let's Cook
  letsCookBtn:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 18, gap: 8, marginBottom: 8 },
  letsCookBtnDisabled: { opacity: 0.6 },
  letsCookStar:        { color: '#0f0f0f', fontSize: 16 },
  letsCookText:        { color: '#0f0f0f', fontSize: 18, fontWeight: '800' },
  letsCookArrow:       { color: '#0f0f0f', fontSize: 20, fontWeight: '700' },

  // Skip link

  // Footer
  footerTrust:     { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  footerTrustText: { color: '#555', fontSize: 11 },
  footerTrustDot:  { color: '#555', fontSize: 11 },
});