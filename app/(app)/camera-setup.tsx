// app/(app)/camera-setup.tsx
// FEATURE #2: one-time camera-framing guidance shown before a user's first
// cooking session. Solis perceives the pan through the camera, and most missed
// detections come from poor framing (pan too small, partially out of frame, or
// a shaky/dim shot). This screen sets expectations so the vision layer has a
// fair chance. It is gated by an AsyncStorage flag set here on continue, and is
// only routed to from dish-ingredients when that flag is absent — so it never
// interrupts subsequent sessions or a resume-from-banner.

import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BG     = '#0E0F12';
const CARD   = 'rgba(255,255,255,0.03)';
const ORANGE = '#FF8A3D';
const TEXT   = '#F5F1EA';
const DIM    = 'rgba(255,255,255,0.55)';
const DIM3   = 'rgba(255,255,255,0.3)';
const GREEN  = '#50C878';
const RED    = '#E5564B';

export const CAMERA_SETUP_SEEN_KEY = 'chefai_camera_setup_seen';

export default function CameraSetup() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const [going, setGoing] = useState(false);

  const onContinue = useCallback(async () => {
    setGoing(true);
    // Persist that the guidance was shown; best-effort — if it fails we simply
    // show it again next time, which is harmless.
    try {
      await AsyncStorage.setItem(CAMERA_SETUP_SEEN_KEY, '1');
    } catch {
      /* ignore — non-fatal */
    }
    // replace (not push) so Back from the session doesn't land on this screen.
    router.replace('/(app)/cooking-session');
  }, [router]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Set up your shot</Text>
        <Text style={styles.subtitle}>
          Solis watches your pan through the camera. A clear, steady view lets it
          catch things like browning or smoking early — here's the angle that works best.
        </Text>

        {/* Good framing */}
        <View style={[styles.example, { borderColor: 'rgba(80,200,120,0.5)' }]}>
          <View style={styles.exampleHeader}>
            <Text style={[styles.badge, { color: GREEN }]}>✓  Good</Text>
            <Text style={styles.exampleCaption}>Pan fills most of the frame</Text>
          </View>
          <View style={styles.frameBox}>
            {/* a large pan nearly filling the frame */}
            <View style={[styles.pan, { width: '78%', height: '78%', borderColor: GREEN }]} />
          </View>
        </View>

        {/* Bad framing */}
        <View style={[styles.example, { borderColor: 'rgba(229,86,75,0.4)' }]}>
          <View style={styles.exampleHeader}>
            <Text style={[styles.badge, { color: RED }]}>✕  Avoid</Text>
            <Text style={styles.exampleCaption}>Pan too small or cut off</Text>
          </View>
          <View style={styles.frameBox}>
            {/* a small, off-center pan partly out of frame */}
            <View style={[styles.pan, { width: '34%', height: '34%', borderColor: RED, marginLeft: '50%', marginTop: '8%' }]} />
          </View>
        </View>

        {/* Tips */}
        <View style={styles.tips}>
          {[
            'Prop your phone so the whole pan stays in view.',
            'Get close enough that the pan fills most of the frame.',
            'Cook somewhere well lit — Solis sees what you see.',
            'Keep the phone steady; lean it against something if you can.',
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <View style={styles.tipDot} />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.note}>You can reposition any time during cooking.</Text>
      </ScrollView>

      <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity
          style={[styles.ctaBtn, going && styles.ctaBtnOff]}
          onPress={onContinue}
          disabled={going}
          activeOpacity={0.9}
        >
          {going
            ? <ActivityIndicator size="small" color={BG} />
            : <Text style={styles.ctaBtnText}>Start cooking</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:           { flex: 1, backgroundColor: BG },
  scroll:         { paddingHorizontal: 20, paddingBottom: 24 },
  title:          { color: TEXT, fontSize: 26, fontWeight: '700', marginTop: 8 },
  subtitle:       { color: DIM, fontSize: 15, lineHeight: 22, marginTop: 10, marginBottom: 22 },
  example:        { backgroundColor: CARD, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 16 },
  exampleHeader:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  badge:          { fontSize: 14, fontWeight: '700' },
  exampleCaption: { color: DIM3, fontSize: 13 },
  frameBox:       { height: 150, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  pan:            { borderWidth: 3, borderRadius: 999, alignSelf: 'center', marginTop: '4%', backgroundColor: 'rgba(255,255,255,0.03)' },
  tips:           { marginTop: 6, marginBottom: 8 },
  tipRow:         { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  tipDot:         { width: 6, height: 6, borderRadius: 3, backgroundColor: ORANGE, marginTop: 7, marginRight: 12 },
  tipText:        { color: TEXT, fontSize: 15, lineHeight: 22, flex: 1 },
  note:           { color: DIM3, fontSize: 13, textAlign: 'center', marginTop: 10 },
  ctaWrap:        { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  ctaBtn:         { backgroundColor: ORANGE, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  ctaBtnOff:      { opacity: 0.6 },
  ctaBtnText:     { color: BG, fontSize: 16, fontWeight: '700' },
});