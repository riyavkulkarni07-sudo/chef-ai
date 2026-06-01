// app/onboarding.tsx
// First-launch onboarding flow — shown once, persisted via AsyncStorage.
// Screens 1–4 of 5 implemented. Add screen 5 by extending the render switch below.
//
// DIETARY PREFS FLOW:
//  Screen 4 collects dietary preferences and allergies. Because the user isn't
//  authenticated yet, these are saved to AsyncStorage under ONBOARDING_PREFS_KEY.
//  _layout.tsx reads and flushes them into user_profiles.dietary_needs the moment
//  the profile loads after login. The chef-ai edge function already injects
//  dietary_needs into every system prompt, so the AI will automatically:
//    - Respect dietary restrictions during cooking
//    - Ask before adding allergen ingredients
//    - Suggest safe substitutions

import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Dimensions, SafeAreaView, ScrollView, TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useUserStore } from '../src/stores/userStore';
import { supabase } from '../src/services/supabase';

// ─── Exported keys (also imported by _layout.tsx) ────────────────────────────
export const ONBOARDING_KEY       = 'chefai_onboarding_v1';
export const ONBOARDING_PREFS_KEY = 'chefai_onboarding_prefs_v1';

export interface OnboardingPrefs {
  dietaryTags:   string[];
  dietaryCustom: string;
  allergyTags:   string[];
  allergyCustom: string;
}

/** Builds the dietary_needs string saved to user_profiles. */
export function buildDietaryString(p: OnboardingPrefs): string {
  const parts: string[] = [];
  if (p.dietaryTags.length > 0)   parts.push(p.dietaryTags.join(', '));
  if (p.dietaryCustom.trim())      parts.push(p.dietaryCustom.trim());
  const allergy: string[] = [];
  if (p.allergyTags.length > 0)   allergy.push(p.allergyTags.join(', '));
  if (p.allergyCustom.trim())      allergy.push(p.allergyCustom.trim());
  if (allergy.length > 0)          parts.push(`Allergies: ${allergy.join(', ')}`);
  return parts.join('. ');
}

const ORANGE        = '#f97316';
const BG            = '#0f0f0f';
const SCREENS_COUNT = 4; // screens 1–4; the old screen 5 (paywall) is skipped for now

// ─────────────────────────────────────────────────────────────────────────────
// Shared: dot pagination
// ─────────────────────────────────────────────────────────────────────────────

const sh = StyleSheet.create({
  safeArea: { backgroundColor: BG },
  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingHorizontal: 20, paddingVertical: 10,
  },
  skip:    { color: '#888', fontSize: 15 },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 7, marginTop: 14 },
  dot:     { width: 7, height: 7, borderRadius: 4, backgroundColor: '#2e2e2e' },
  dotActive: { backgroundColor: ORANGE },
});

function Dots({ current }: { current: number }) {
  return (
    <View style={sh.dotsRow}>
      {Array.from({ length: SCREENS_COUNT }).map((_, i) => (
        <View key={i} style={[sh.dot, i === current && sh.dotActive]} />
      ))}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SCREEN 1 — "Takeout is expensive. Cooking shouldn't be stressful."
// ─────────────────────────────────────────────────────────────────────────────

function AiChip({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return (
    <View style={s1.chip}>
      <Text style={s1.chipIcon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={s1.chipTitle}>{title}</Text>
        <Text style={s1.chipSub}>{sub}</Text>
      </View>
    </View>
  );
}

function Screen1({ onNext, onSkip }: { onNext(): void; onSkip(): void }) {
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <SafeAreaView style={sh.safeArea}>
        <View style={sh.header}>
          <View style={s1.logoRow}>
            <Text style={s1.logoStar}>✦ </Text>
            <Text style={s1.logoChef}>Chef</Text>
            <Text style={s1.logoAi}>AI</Text>
          </View>
          <TouchableOpacity onPress={onSkip} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={sh.skip}>Skip</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <View style={s1.split}>
        {/* LEFT — delivery / expensive */}
        <View style={s1.leftCol}>
          <View style={s1.toteBag}>
            <Text style={s1.toteText}>FOOD{'\n'}DELIVERY</Text>
          </View>
          <View style={s1.receipt}>
            <View style={s1.receiptHead}>
              <View style={s1.motoCircle}><Text style={{ fontSize: 12 }}>🛵</Text></View>
              <View>
                <Text style={s1.orderTitle}>Your Order</Text>
                <Text style={s1.orderStatus}>DELIVERED</Text>
              </View>
            </View>
            <View style={s1.receiptDivider} />
            {([
              ['Butter Chicken', '₹420'],
              ['Delivery Fee',    '₹89'],
              ['Taxes & Charges', '₹54'],
            ] as [string, string][]).map(([label, price]) => (
              <View key={label} style={s1.receiptRow}>
                <Text style={s1.receiptItem}>{label}</Text>
                <Text style={s1.receiptItemPrice}>{price}</Text>
              </View>
            ))}
            <View style={s1.receiptTotalRow}>
              <Text style={s1.totalLabel}>Total</Text>
              <Text style={s1.totalPrice}>₹563</Text>
            </View>
          </View>
          <Text style={s1.sadFace}>☹</Text>
          <Text style={s1.sadCaption}>Expensive.{'\n'}Often not worth it.</Text>
        </View>

        {/* Divider */}
        <View style={s1.divider}>
          <View style={s1.divLine} />
          <Text style={s1.divBolt}>⚡</Text>
          <View style={s1.divLine} />
        </View>

        {/* RIGHT — cooking / ChefAI */}
        <View style={s1.rightCol}>
          <View style={StyleSheet.absoluteFill}>
            <View style={s1.foodBg} />
            <View style={s1.foodEmojiWrap}>
              <Text style={s1.foodEmoji}>🍲</Text>
            </View>
          </View>
          <View style={[s1.chipAbs, { top: 10 }]}>
            <AiChip icon="🌡️" title="Heat slightly lower" sub="for a perfect simmer." />
          </View>
          <View style={[s1.chipAbs, { top: '38%' }]}>
            <AiChip icon="✅" title="Onion color" sub="looks perfect." />
          </View>
          <View style={[s1.chipAbs, { top: '66%' }]}>
            <AiChip icon="🍛" title="Sauce consistency" sub="is just right." />
          </View>
        </View>
      </View>

      <View style={s1.bottom}>
        <Text style={s1.headline}>
          <Text style={{ color: '#fff' }}>{'Takeout is expensive.\n'}</Text>
          <Text style={{ color: ORANGE }}>{"Cooking shouldn't\nbe stressful."}</Text>
        </Text>
        <Text style={s1.body}>
          {'ChefAI guides you step-by-step in real time\nso homemade meals '}
          <Text style={{ color: ORANGE }}>actually</Text>
          {' turn out amazing.'}
        </Text>
        <TouchableOpacity style={s1.cta} onPress={onNext} activeOpacity={0.85}>
          <Text style={s1.ctaText}>Start Cooking →</Text>
        </TouchableOpacity>
        <Dots current={0} />
      </View>
    </View>
  );
}

const s1 = StyleSheet.create({
  logoRow:    { flexDirection: 'row', alignItems: 'center' },
  logoStar:   { color: ORANGE, fontSize: 18, fontWeight: '800' },
  logoChef:   { color: '#fff', fontSize: 20, fontWeight: '800' },
  logoAi:     { color: ORANGE, fontSize: 20, fontWeight: '800' },
  split:      { flex: 1, flexDirection: 'row' },
  leftCol:    { flex: 1, backgroundColor: '#050505', alignItems: 'center', paddingTop: 14, paddingHorizontal: 8, overflow: 'hidden' },
  toteBag:    { borderWidth: 1.5, borderColor: '#252525', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, alignItems: 'center', width: '80%' },
  toteText:   { color: '#444', fontSize: 11, fontWeight: '800', textAlign: 'center', letterSpacing: 1.5 },
  receipt:    { backgroundColor: '#101010', borderRadius: 10, padding: 10, width: '100%', borderWidth: 1, borderColor: '#1c1c1c' },
  receiptHead:     { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  motoCircle:      { width: 26, height: 26, borderRadius: 13, backgroundColor: '#1e1e1e', alignItems: 'center', justifyContent: 'center' },
  orderTitle:      { color: '#bbb', fontSize: 11, fontWeight: '700' },
  orderStatus:     { color: '#555', fontSize: 9, fontWeight: '600', letterSpacing: 0.8 },
  receiptDivider:  { height: 1, backgroundColor: '#1e1e1e', marginBottom: 8 },
  receiptRow:      { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  receiptItem:     { color: '#666', fontSize: 10 },
  receiptItemPrice:{ color: '#666', fontSize: 10 },
  receiptTotalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#1e1e1e', marginTop: 6, paddingTop: 6 },
  totalLabel:      { color: '#aaa', fontSize: 11, fontWeight: '600' },
  totalPrice:      { color: '#d04040', fontSize: 13, fontWeight: '800' },
  sadFace:         { color: '#444', fontSize: 24, marginTop: 12 },
  sadCaption:      { color: '#444', fontSize: 11, textAlign: 'center', marginTop: 4, lineHeight: 16 },
  divider:    { width: 14, alignItems: 'center' },
  divLine:    { flex: 1, width: 1.5, backgroundColor: ORANGE, opacity: 0.85 },
  divBolt:    { color: ORANGE, fontSize: 13, marginVertical: 3 },
  rightCol:   { flex: 1, overflow: 'hidden', position: 'relative' },
  foodBg:     { ...StyleSheet.absoluteFillObject, backgroundColor: '#120a00' },
  foodEmojiWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  foodEmoji:  { fontSize: 100, opacity: 0.55 },
  chipAbs:    { position: 'absolute', left: 5, right: 5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(18,10,0,0.92)', borderWidth: 1, borderColor: ORANGE + '50', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 8 },
  chipIcon:   { fontSize: 14 },
  chipTitle:  { color: '#fff', fontSize: 11, fontWeight: '600' },
  chipSub:    { color: '#999', fontSize: 10, marginTop: 1 },
  bottom:     { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 10 },
  headline:   { fontSize: 26, fontWeight: '800', lineHeight: 34, marginBottom: 10 },
  body:       { color: '#888', fontSize: 14, lineHeight: 21, marginBottom: 20 },
  cta:        { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 2 },
  ctaText:    { color: '#0f0f0f', fontSize: 17, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
// SCREEN 2 — "No more guessing. Just perfect results."
// ─────────────────────────────────────────────────────────────────────────────

const OLD_ITEMS = [
  { emoji: '📱', caption: 'Pause. Check. Repeat.' },
  { emoji: '😕', caption: "Still not sure if it's right." },
  { emoji: '🤞', caption: 'Hope for the best.' },
] as const;

const NEW_ITEMS = [
  { emoji: '🌡️', badge: 'Heat is slightly high.', sub: 'Lower for 20 seconds.' },
  { emoji: '🍲', badge: 'Sauce consistency',      sub: 'looks perfect.' },
  { emoji: '🏆', badge: 'You nailed it.',          sub: 'Looks amazing!' },
] as const;

function Screen2({ onNext, onSkip }: { onNext(): void; onSkip(): void }) {
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <SafeAreaView style={sh.safeArea}>
        <View style={sh.header}>
          <Text style={s2.step}>
            <Text style={{ color: ORANGE }}>2</Text>
            <Text style={{ color: '#555' }}> / {SCREENS_COUNT}</Text>
          </Text>
          <TouchableOpacity onPress={onSkip} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={sh.skip}>Skip</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s2.scroll} showsVerticalScrollIndicator={false}>
        <Text style={s2.headline}>
          <Text style={{ color: '#fff' }}>{'No more guessing.\n'}</Text>
          <Text style={{ color: ORANGE }}>Just perfect results.</Text>
        </Text>
        <Text style={s2.sub}>{"Unlike recipes or videos, ChefAI adapts\nto what's happening in your kitchen."}</Text>
        <View style={s2.compare}>
          <View style={s2.col}>
            <View style={s2.oldPill}><Text style={s2.oldPillText}>THE OLD WAY</Text></View>
            {OLD_ITEMS.map((item, i) => (
              <View key={i} style={s2.oldCard}>
                <View style={s2.oldImgArea}>
                  <Text style={s2.oldEmoji}>{item.emoji}</Text>
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} />
                </View>
                <View style={s2.captionRow}>
                  <Text style={s2.xIcon}>✕</Text>
                  <Text style={s2.oldCaption}>{item.caption}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={s2.arrowCol}>
            {NEW_ITEMS.map((_, i) => (
              <View key={i} style={s2.arrowWrap}>
                <Text style={s2.arrow}>›</Text>
              </View>
            ))}
          </View>
          <View style={s2.col}>
            <View style={s2.newPill}><Text style={s2.newPillText}>THE CHEFAI WAY</Text></View>
            {NEW_ITEMS.map((item, i) => (
              <View key={i} style={[s2.newCard, i === NEW_ITEMS.length - 1 && { marginBottom: 0 }]}>
                <View style={s2.newImgArea}>
                  <Text style={s2.newEmoji}>{item.emoji}</Text>
                  <View style={s2.badge}>
                    <Text style={s2.badgeCheck}>✓</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={s2.badgeTitle}>{item.badge}</Text>
                      <Text style={s2.badgeSub}>{item.sub}</Text>
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
        <View style={s2.summaryCard}>
          <Text style={s2.summaryStar}>✦</Text>
          <Text style={s2.summaryText}>
            {'Real-time feedback. Smarter adjustments.\n'}
            <Text style={{ color: ORANGE }}>Better meals, every time.</Text>
          </Text>
          <Text style={s2.summaryBell}>🔔</Text>
        </View>
        <TouchableOpacity style={s2.cta} onPress={onNext} activeOpacity={0.85}>
          <Text style={s2.ctaText}>Next →</Text>
        </TouchableOpacity>
        <Dots current={1} />
        <View style={{ height: 12 }} />
      </ScrollView>
    </View>
  );
}

const s2 = StyleSheet.create({
  step:    { fontSize: 15, fontWeight: '700' },
  scroll:  { paddingHorizontal: 16, paddingBottom: 8 },
  headline:{ fontSize: 26, fontWeight: '800', lineHeight: 34, marginBottom: 6 },
  sub:     { color: '#888', fontSize: 13, lineHeight: 19, marginBottom: 14 },
  compare: { flexDirection: 'row', gap: 4 },
  col:     { flex: 1 },
  oldPill:     { backgroundColor: '#1c1c1c', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10, alignSelf: 'flex-start', marginBottom: 8 },
  oldPillText: { color: '#666', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  newPill:     { borderWidth: 1.5, borderColor: ORANGE, borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10, alignSelf: 'flex-start', marginBottom: 8 },
  newPillText: { color: ORANGE, fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  oldCard:     { borderRadius: 10, overflow: 'hidden', marginBottom: 7, backgroundColor: '#111' },
  oldImgArea:  { height: 72, backgroundColor: '#1a1a1a', alignItems: 'center', justifyContent: 'center' },
  oldEmoji:    { fontSize: 28, opacity: 0.35 },
  captionRow:  { flexDirection: 'row', alignItems: 'center', gap: 5, padding: 7 },
  xIcon:       { color: '#555', fontSize: 11, fontWeight: '700' },
  oldCaption:  { color: '#555', fontSize: 10, flex: 1, lineHeight: 14 },
  arrowCol:    { width: 18, alignItems: 'center', paddingTop: 34 },
  arrowWrap:   { flex: 1, justifyContent: 'center', alignItems: 'center' },
  arrow:       { color: ORANGE, fontSize: 20, fontWeight: '700', lineHeight: 26 },
  newCard:     { borderRadius: 10, overflow: 'hidden', marginBottom: 7, borderWidth: 1.5, borderColor: ORANGE },
  newImgArea:  { height: 86, backgroundColor: '#180e00', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  newEmoji:    { fontSize: 34, opacity: 0.7 },
  badge:       { position: 'absolute', bottom: 4, left: 4, right: 4, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(18,10,0,0.9)', borderRadius: 7, padding: 5 },
  badgeCheck:  { color: ORANGE, fontSize: 12, fontWeight: '800' },
  badgeTitle:  { color: '#fff', fontSize: 9, fontWeight: '700' },
  badgeSub:    { color: '#999', fontSize: 9 },
  summaryCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#141414', borderRadius: 14, padding: 14, marginVertical: 12, borderWidth: 1, borderColor: '#222' },
  summaryStar: { color: ORANGE, fontSize: 18 },
  summaryText: { flex: 1, color: '#999', fontSize: 13, lineHeight: 19 },
  summaryBell: { fontSize: 22 },
  cta:         { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 2 },
  ctaText:     { color: '#0f0f0f', fontSize: 17, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
// SCREEN 3 — "I see what you're cooking. I guide you."
// ─────────────────────────────────────────────────────────────────────────────

function VoiceCard({ text, highlight }: { text: string; highlight?: string }) {
  // Splits text around optional highlighted segment
  if (!highlight) {
    return (
      <View style={s3.voiceCard}>
        <View style={s3.waveIcon}>
          {[0.4, 0.7, 1, 0.7, 0.4].map((h, i) => (
            <View key={i} style={[s3.waveLine, { height: 10 * h }]} />
          ))}
        </View>
        <Text style={s3.voiceText}>{text}</Text>
      </View>
    );
  }
  const idx = text.indexOf(highlight);
  return (
    <View style={s3.voiceCard}>
      <View style={s3.waveIcon}>
        {[0.4, 0.7, 1, 0.7, 0.4].map((h, i) => (
          <View key={i} style={[s3.waveLine, { height: 10 * h }]} />
        ))}
      </View>
      <Text style={s3.voiceText}>
        {text.slice(0, idx)}
        <Text style={{ color: ORANGE }}>{highlight}</Text>
        {text.slice(idx + highlight.length)}
      </Text>
    </View>
  );
}

const FEATURES = [
  { icon: '📷', title: 'Sees what you cook', sub: 'Smart camera vision' },
  { icon: '🎙️', title: 'Listens to you',     sub: 'Natural voice commands' },
  { icon: '💬', title: 'Guides in real time', sub: 'Right at the moment' },
] as const;

function Screen3({ onNext, onSkip }: { onNext(): void; onSkip(): void }) {
  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <SafeAreaView style={sh.safeArea}>
        <View style={sh.header}>
          <Text style={s3.step}>
            <Text style={{ color: ORANGE }}>3</Text>
            <Text style={{ color: '#555' }}> / {SCREENS_COUNT}</Text>
          </Text>
          <TouchableOpacity onPress={onSkip} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={sh.skip}>Skip</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      {/* Hero section with food visual and AI overlay cards */}
      <View style={s3.hero}>
        {/* Background */}
        <View style={s3.heroBg} />
        <View style={s3.heroEmojiWrap}>
          <Text style={s3.heroEmoji}>🍜</Text>
        </View>

        {/* Headline overlaid on top of image */}
        <View style={s3.headlineWrap}>
          <Text style={s3.headline}>
            {"I see what you're\ncooking. "}
            <Text style={{ color: ORANGE }}>I guide you.</Text>
          </Text>
          <Text style={s3.sub}>
            ChefAI watches your cooking and gives{'\n'}real-time verbal guidance when it matters.
          </Text>
        </View>

        {/* Phone camera frame mockup — top right */}
        <View style={s3.phoneMock}>
          <View style={s3.phoneMockInner}>
            <Text style={s3.phoneMockEmoji}>🍜</Text>
          </View>
          <View style={s3.recDot} />
        </View>

        {/* AI voice cards */}
        <View style={[s3.cardAbs, { top: '44%', right: 10 }]}>
          <VoiceCard text="Reduce heat slightly." />
        </View>

        {/* Orange scan frame */}
        <View style={s3.scanFrame}>
          <View style={[s3.scanCorner, { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 }]} />
          <View style={[s3.scanCorner, { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 }]} />
          <View style={[s3.scanCorner, { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 }]} />
          <View style={[s3.scanCorner, { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 }]} />
        </View>

        <View style={[s3.cardAbs, { top: '60%', left: 10 }]}>
          <VoiceCard text="Sauce consistency looks perfect." highlight="Sauce consistency" />
        </View>

        <View style={[s3.cardAbs, { top: '78%', left: '20%', right: '5%' }]}>
          <VoiceCard text="Great! Simmer for another 2 minutes." highlight="2 minutes." />
        </View>
      </View>

      {/* Feature trio + CTA */}
      <View style={s3.bottom}>
        <View style={s3.featureRow}>
          {FEATURES.map((f, i) => (
            <React.Fragment key={f.title}>
              <View style={s3.featureItem}>
                <View style={s3.featureIconWrap}>
                  <Text style={s3.featureIcon}>{f.icon}</Text>
                </View>
                <Text style={s3.featureTitle}>{f.title}</Text>
                <Text style={s3.featureSub}>{f.sub}</Text>
              </View>
              {i < FEATURES.length - 1 && <View style={s3.featureDivider} />}
            </React.Fragment>
          ))}
        </View>

        <TouchableOpacity style={s3.cta} onPress={onNext} activeOpacity={0.85}>
          <Text style={s3.ctaText}>Next →</Text>
        </TouchableOpacity>
        <Dots current={2} />
      </View>
    </View>
  );
}

const s3 = StyleSheet.create({
  step:         { fontSize: 15, fontWeight: '700' },
  hero:         { flex: 1, position: 'relative', overflow: 'hidden' },
  heroBg:       { ...StyleSheet.absoluteFillObject, backgroundColor: '#0d0700' },
  heroEmojiWrap:{ ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  heroEmoji:    { fontSize: 130, opacity: 0.45 },

  headlineWrap: { paddingHorizontal: 16, paddingTop: 10, zIndex: 2 },
  headline:     { color: '#fff', fontSize: 26, fontWeight: '800', lineHeight: 32, marginBottom: 6 },
  sub:          { color: '#aaa', fontSize: 13, lineHeight: 19 },

  // Phone camera mockup
  phoneMock:      { position: 'absolute', top: 12, right: 12, width: 70, height: 52, backgroundColor: '#111', borderRadius: 8, borderWidth: 1, borderColor: '#333', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  phoneMockInner: { width: '90%', height: '80%', backgroundColor: '#1a0d00', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  phoneMockEmoji: { fontSize: 22, opacity: 0.7 },
  recDot:         { position: 'absolute', top: 4, right: 4, width: 7, height: 7, borderRadius: 4, backgroundColor: '#ff3030' },

  // Scan frame
  scanFrame:  { position: 'absolute', top: '50%', left: '25%', right: '10%', height: 90, marginTop: -45 },
  scanCorner: { position: 'absolute', width: 14, height: 14, borderColor: ORANGE, borderRadius: 2 },

  // Floating voice cards
  cardAbs:    { position: 'absolute' },
  voiceCard:  {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(15,9,0,0.90)',
    borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10,
    borderWidth: 1, borderColor: ORANGE + '40',
  },
  waveIcon:   { flexDirection: 'row', alignItems: 'center', gap: 2 },
  waveLine:   { width: 2.5, backgroundColor: ORANGE, borderRadius: 2 },
  voiceText:  { color: '#fff', fontSize: 12, fontWeight: '500', flexShrink: 1 },

  // Bottom section
  bottom:       { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 },
  featureRow:   { flexDirection: 'row', backgroundColor: '#141414', borderRadius: 14, paddingVertical: 14, borderWidth: 1, borderColor: '#222', marginBottom: 14 },
  featureItem:  { flex: 1, alignItems: 'center', gap: 6 },
  featureDivider: { width: 1, backgroundColor: '#2a2a2a', marginVertical: 4 },
  featureIconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1e1200', alignItems: 'center', justifyContent: 'center' },
  featureIcon:  { fontSize: 18 },
  featureTitle: { color: '#fff', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  featureSub:   { color: '#666', fontSize: 10, textAlign: 'center' },
  cta:          { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 2 },
  ctaText:      { color: '#0f0f0f', fontSize: 17, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
// SCREEN 4 — "Let's make it personal." (dietary + allergy preferences)
// Selections are saved to AsyncStorage as JSON (ONBOARDING_PREFS_KEY).
// _layout.tsx flushes them to user_profiles.dietary_needs after login.
// ─────────────────────────────────────────────────────────────────────────────

const DIETARY_PILLS = [
  { label: 'Vegetarian', icon: '🌿' },
  { label: 'Vegan',      icon: '🌱' },
  { label: 'Eggetarian', icon: '🥚' },
  { label: 'Jain',       icon: '🙏' },
  { label: 'Halal',      icon: '🌙' },
  { label: 'Gluten-Free',icon: '🌾' },
  { label: 'Dairy-Free', icon: '🥛' },
  { label: 'Keto',       icon: '🥑' },
  { label: 'High Protein',icon: '💪' },
] as const;

const ALLERGY_PILLS = [
  { label: 'Nuts',      icon: '🥜' },
  { label: 'Dairy',     icon: '🧀' },
  { label: 'Shellfish', icon: '🦐' },
  { label: 'Eggs',      icon: '🥚' },
  { label: 'Soy',       icon: '🫘' },
  { label: 'Gluten',    icon: '🌾' },
  { label: 'Fish',      icon: '🐟' },
  { label: 'Sesame',    icon: '🫙' },
  { label: 'Mustard',   icon: '🟡' },
] as const;

function PillGroup({
  pills,
  selected,
  onToggle,
}: {
  pills: readonly { label: string; icon: string }[];
  selected: Set<string>;
  onToggle: (label: string) => void;
}) {
  return (
    <View style={s4.pillWrap}>
      {pills.map((p) => {
        const active = selected.has(p.label);
        return (
          <TouchableOpacity
            key={p.label}
            style={[s4.pill, active && s4.pillActive]}
            onPress={() => onToggle(p.label)}
            activeOpacity={0.75}
          >
            <Text style={s4.pillIcon}>{p.icon}</Text>
            <Text style={[s4.pillText, active && s4.pillTextActive]}>{p.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Screen4({ onNext, onSkip }: { onNext(prefs: OnboardingPrefs): void; onSkip(): void }) {
  const [dietarySelected, setDietarySelected] = useState<Set<string>>(new Set());
  const [allergySelected,  setAllergySelected]  = useState<Set<string>>(new Set());
  const [dietaryCustom,    setDietaryCustom]    = useState('');
  const [allergyCustom,    setAllergyCustom]    = useState('');

  const toggleDietary = useCallback((label: string) => {
    setDietarySelected(prev => {
      const next = new Set(prev);
      next.has(label) ? next.delete(label) : next.add(label);
      return next;
    });
  }, []);

  const toggleAllergy = useCallback((label: string) => {
    setAllergySelected(prev => {
      const next = new Set(prev);
      next.has(label) ? next.delete(label) : next.add(label);
      return next;
    });
  }, []);

  const handleNext = useCallback(() => {
    onNext({
      dietaryTags:   [...dietarySelected],
      dietaryCustom: dietaryCustom.trim(),
      allergyTags:   [...allergySelected],
      allergyCustom: allergyCustom.trim(),
    });
  }, [onNext, dietarySelected, dietaryCustom, allergySelected, allergyCustom]);

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <SafeAreaView style={sh.safeArea}>
        <View style={sh.header}>
          <Text style={s4.step}>
            <Text style={{ color: ORANGE }}>4</Text>
            <Text style={{ color: '#555' }}> / {SCREENS_COUNT}</Text>
          </Text>
          <TouchableOpacity onPress={onSkip} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={sh.skip}>Skip</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s4.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero header row */}
        <View style={s4.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={s4.star}>✦</Text>
            <Text style={s4.headline}>
              {"Let's make it\n"}
              <Text style={{ color: ORANGE }}>personal.</Text>
            </Text>
            <Text style={s4.sub}>
              {'Tell us about your preferences so\nChefAI can cook the right way for you.'}
            </Text>
          </View>
          {/* Pasta food visual */}
          <View style={s4.foodThumb}>
            <Text style={s4.foodThumbEmoji}>🍝</Text>
          </View>
        </View>

        {/* ── Dietary preferences ── */}
        <View style={s4.sectionHeader}>
          <View style={s4.sectionIconWrap}>
            <Text style={s4.sectionIconEmoji}>🌿</Text>
          </View>
          <View>
            <Text style={s4.sectionTitle}>Dietary preferences</Text>
            <Text style={s4.sectionSub}>Choose all that apply</Text>
          </View>
        </View>

        <PillGroup pills={DIETARY_PILLS} selected={dietarySelected} onToggle={toggleDietary} />

        <View style={s4.textInputWrap}>
          <Text style={s4.textInputIcon}>✏️</Text>
          <TextInput
            style={s4.textInput}
            value={dietaryCustom}
            onChangeText={setDietaryCustom}
            placeholder="Type your dietary preferences"
            placeholderTextColor="#333"
            multiline
            returnKeyType="done"
          />
          {!dietaryCustom ? (
            <Text style={s4.textInputHint}>e.g. Pescatarian, Low carb, Mediterranean...</Text>
          ) : null}
        </View>

        {/* ── Allergies & restrictions ── */}
        <View style={[s4.sectionHeader, { marginTop: 20 }]}>
          <View style={[s4.sectionIconWrap, { backgroundColor: '#1a0000' }]}>
            <Text style={s4.sectionIconEmoji}>⚠️</Text>
          </View>
          <View>
            <Text style={s4.sectionTitle}>Allergies & restrictions</Text>
            <Text style={s4.sectionSub}>Select all that apply</Text>
          </View>
        </View>

        <PillGroup pills={ALLERGY_PILLS} selected={allergySelected} onToggle={toggleAllergy} />

        <View style={s4.textInputWrap}>
          <Text style={s4.textInputIcon}>✏️</Text>
          <TextInput
            style={s4.textInput}
            value={allergyCustom}
            onChangeText={setAllergyCustom}
            placeholder="Type any allergies or restrictions"
            placeholderTextColor="#333"
            multiline
            returnKeyType="done"
          />
          {!allergyCustom ? (
            <Text style={s4.textInputHint}>e.g. Celery, Lupin, Sulfites...</Text>
          ) : null}
        </View>

        {/* Footer note */}
        <View style={s4.footerNote}>
          <Text style={s4.footerIcon}>🔒</Text>
          <Text style={s4.footerText}>You can always update these later in Settings.</Text>
        </View>

        <TouchableOpacity style={s4.cta} onPress={handleNext} activeOpacity={0.85}>
          <Text style={s4.ctaText}>Next →</Text>
        </TouchableOpacity>
        <Dots current={3} />
        <View style={{ height: 16 }} />
      </ScrollView>
    </View>
  );
}

const s4 = StyleSheet.create({
  step:   { fontSize: 15, fontWeight: '700' },
  scroll: { paddingHorizontal: 16, paddingBottom: 8 },

  heroRow:        { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20, gap: 12 },
  star:           { color: ORANGE, fontSize: 20, marginBottom: 4 },
  headline:       { color: '#fff', fontSize: 28, fontWeight: '800', lineHeight: 34, marginBottom: 8 },
  sub:            { color: '#888', fontSize: 13, lineHeight: 19 },
  foodThumb:      { width: 110, height: 110, borderRadius: 16, backgroundColor: '#1a1000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginTop: 16 },
  foodThumbEmoji: { fontSize: 60, opacity: 0.8 },

  sectionHeader:  { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  sectionIconWrap:{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#1a1200', alignItems: 'center', justifyContent: 'center' },
  sectionIconEmoji:{ fontSize: 18 },
  sectionTitle:   { color: '#fff', fontSize: 16, fontWeight: '700' },
  sectionSub:     { color: '#666', fontSize: 12, marginTop: 2 },

  pillWrap:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  pill:           { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 22, backgroundColor: '#141414', borderWidth: 1, borderColor: '#252525' },
  pillActive:     { borderColor: ORANGE, backgroundColor: '#1e0e00' },
  pillIcon:       { fontSize: 13 },
  pillText:       { color: '#888', fontSize: 13, fontWeight: '500' },
  pillTextActive: { color: '#fff' },

  textInputWrap:  { backgroundColor: '#111', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 12, flexDirection: 'row', gap: 8, minHeight: 52 },
  textInputIcon:  { fontSize: 14, marginTop: 2 },
  textInput:      { flex: 1, color: '#fff', fontSize: 13, lineHeight: 18, minHeight: 20 },
  textInputHint:  { position: 'absolute', left: 38, top: 14, color: '#333', fontSize: 12 },

  footerNote:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginVertical: 16 },
  footerIcon:     { fontSize: 14 },
  footerText:     { color: '#555', fontSize: 13 },

  cta:    { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 2 },
  ctaText:{ color: '#0f0f0f', fontSize: 17, fontWeight: '800' },
});

// ─────────────────────────────────────────────────────────────────────────────
// Root — manages which screen is active and the finish / prefs-save logic
// ─────────────────────────────────────────────────────────────────────────────

export default function Onboarding() {
  const [screen, setScreen] = useState(0);

  const finish = useCallback(async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, '1');
    // Reactive flag — the route guard in _layout.tsx advances to consent → app.
    // (No manual navigation here, so there's no stale-flag redirect race.)
    useUserStore.getState().setOnboardingComplete(true);
  }, []);

  const next = useCallback(() => {
    if (screen < 3) setScreen(s => s + 1);
    else finish();
  }, [screen, finish]);

  // Screen 4 passes back the user's prefs before advancing.
  // Onboarding now runs AFTER sign-in, so the user is authenticated here — write
  // dietary_needs straight to the profile instead of stashing it in AsyncStorage.
  const handleScreen4Next = useCallback(async (prefs: OnboardingPrefs) => {
    const dietaryString = buildDietaryString(prefs);
    if (dietaryString) {
      try {
        const uid = useUserStore.getState().userId;
        if (uid) {
          await supabase
            .from('profiles')
            .update({ dietary_needs: dietaryString })
            .eq('id', uid);
        }
        // Update the store too — queues if the profile hasn't loaded yet.
        useUserStore.getState().updateProfile({ dietary_needs: dietaryString });
      } catch (err) {
        console.warn('[onboarding] failed to save dietary prefs:', err);
      }
    }
    await finish();
  }, [finish]);

  if (screen === 0) return <Screen1 onNext={next} onSkip={finish} />;
  if (screen === 1) return <Screen2 onNext={next} onSkip={finish} />;
  if (screen === 2) return <Screen3 onNext={next} onSkip={finish} />;
  if (screen === 3) return <Screen4 onNext={handleScreen4Next} onSkip={finish} />;
  return null;
}