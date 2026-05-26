// app/(app)/camera-setup.tsx
// Camera positioning screen shown between dish-ingredients and cooking-session.
//
// Purpose: guide the user to position their phone correctly above the pan
// before the session starts. Guarantees the first camera observation fires
// correctly — the most impactful UX improvement in the app.
//
// Flow:
//   dish-ingredients → camera-setup → cooking-session
//
// Detection:
//   Captures a frame every 2s, sends to Anthropic vision with the dish name
//   for context. Asks one binary question: is a pan/cooking surface visible?
//   Auto-proceeds after 30s regardless so users are never blocked.
//   Cost: ~$0.001 per check, ~$0.015 max per session setup.
//
// On proceed:
//   Navigates to cooking-session with pan_confirmed param so the session
//   knows the camera is already positioned and can trust early frames.

import React, {
  useCallback, useEffect, useRef, useState,
} from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Animated, Easing, ActivityIndicator, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Camera, useCameraDevice, useCameraPermission } from 'react-native-vision-camera';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { FrameAnalyser } from '../../src/engine/FrameAnalyser';

// ─── Constants ────────────────────────────────────────────────────────────────

const BG        = '#0E0F12';
const ORANGE    = '#FF8A3D';
const WHITE     = '#F5F1EA';
const DIM       = 'rgba(245,241,234,0.5)';
const MUTED     = 'rgba(245,241,234,0.2)';
const GREEN     = '#4ADE80';
const GREEN_DIM = 'rgba(74,222,128,0.15)';

const SUPABASE_URL      = process.env.EXPO_PUBLIC_SUPABASE_URL;
const DETECTION_INTERVAL_MS = 2000;  // check every 2 seconds
const AUTO_PROCEED_MS       = 30000; // auto-proceed after 30s

const TIPS = [
  'Prop your phone against something stable',
  'Angled down 45° works perfectly',
  'Keep the pan roughly centred in frame',
  'Overhead works too if stable',
  'A phone stand or cookbook works great',
];

// ─── Types ────────────────────────────────────────────────────────────────────

type DetectionState = 'scanning' | 'detected' | 'timeout';

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CameraSetupScreen() {
  const router          = useRouter();
  const { hasPermission } = useCameraPermission();
  const device          = useCameraDevice('back');

  const variant         = useSessionStore(s => s.selectedVariant);
  const customRecipe    = useSessionStore(s => s.customRecipe);
  const accessToken     = useUserStore(s => s.accessToken);

  const dishLabel = variant?.label ?? customRecipe?.title ?? 'your dish';

  const [detection,   setDetection]   = useState<DetectionState>('scanning');
  const [checking,    setChecking]    = useState(false);
  const [tipIndex,    setTipIndex]    = useState(0);
  const [timeLeft,    setTimeLeft]    = useState(30);
  const [canProceed,  setCanProceed]  = useState(false);

  const detectedRef      = useRef(false);
  const intervalRef      = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef     = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef       = useRef<ReturnType<typeof setTimeout>  | null>(null);
  const tipIntervalRef   = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Animations ─────────────────────────────────────────────────────────────

  const scanAnim   = useRef(new Animated.Value(0)).current;
  const pulseAnim  = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Scan line sweeps up and down continuously while scanning
    const sweep = Animated.loop(
      Animated.sequence([
        Animated.timing(scanAnim, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(scanAnim, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    sweep.start();
    return () => sweep.stop();
  }, [scanAnim]);

  useEffect(() => {
    if (detection !== 'detected') return;
    // Border pulses when pan is detected
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.04, duration: 700, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,    duration: 700, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [detection, pulseAnim]);

  // ── Vision detection ────────────────────────────────────────────────────────

  const checkFrame = useCallback(async () => {
    if (detectedRef.current || checking) return;
    setChecking(true);
    try {
      const frame = await FrameAnalyser.getInstance().captureFrame();
      if (!frame) return;

      if (!SUPABASE_URL || !accessToken) return;

      // Single binary vision call — contextualised with dish name.
      // We call the edge function rather than Anthropic directly so auth
      // and API key management stays server-side.
      const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          trigger_type:  'camera_setup_check',
          frame_base64:  frame,
          dish_label:    dishLabel,
          stream:        false,
        }),
      });

      if (!res.ok) return;
      const data = await res.json();

      if (data?.pan_visible === true && !detectedRef.current) {
        detectedRef.current = true;
        setDetection('detected');
        setCanProceed(true);
        clearAllTimers();
      }
    } catch {
      // Silent fail — detection is best-effort, never blocks the user
    } finally {
      setChecking(false);
    }
  }, [checking, accessToken, dishLabel]);

  // ── Timers ──────────────────────────────────────────────────────────────────

  const clearAllTimers = useCallback(() => {
    if (intervalRef.current)    { clearInterval(intervalRef.current);    intervalRef.current    = null; }
    if (countdownRef.current)   { clearInterval(countdownRef.current);   countdownRef.current   = null; }
    if (timeoutRef.current)     { clearTimeout(timeoutRef.current);      timeoutRef.current     = null; }
  }, []);

  useEffect(() => {
    // Tip carousel
    tipIntervalRef.current = setInterval(() => {
      setTipIndex(i => (i + 1) % TIPS.length);
    }, 4000);

    // Countdown display
    countdownRef.current = setInterval(() => {
      setTimeLeft(t => Math.max(0, t - 1));
    }, 1000);

    // Detection polling
    intervalRef.current = setInterval(() => {
      void checkFrame();
    }, DETECTION_INTERVAL_MS);

    // Auto-proceed timeout
    timeoutRef.current = setTimeout(() => {
      if (!detectedRef.current) {
        setDetection('timeout');
        setCanProceed(true);
        clearAllTimers();
      }
    }, AUTO_PROCEED_MS);

    return () => {
      clearAllTimers();
      if (tipIntervalRef.current) clearInterval(tipIntervalRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Navigation ──────────────────────────────────────────────────────────────

  const handleProceed = useCallback(() => {
    clearAllTimers();
    router.replace({
      pathname: '/(app)/cooking-session',
      params:   { pan_confirmed: detection === 'detected' ? '1' : '0' },
    });
  }, [router, detection, clearAllTimers]);

  // ── No permission / no device ───────────────────────────────────────────────

  if (!hasPermission || !device) {
    return (
      <View style={styles.container}>
        <View style={styles.fallbackCard}>
          <Text style={styles.fallbackTitle}>Camera not available</Text>
          <Text style={styles.fallbackSub}>
            You can still cook — Solis guides you with voice.{'\n'}
            Grant camera permission in Settings for visual guidance.
          </Text>
          <TouchableOpacity style={styles.proceedBtn} onPress={handleProceed} activeOpacity={0.85}>
            <Text style={styles.proceedBtnText}>Start Cooking</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Detection state content ─────────────────────────────────────────────────

  const isDetected = detection === 'detected';
  const isTimeout  = detection === 'timeout';
  const isScanning = detection === 'scanning';

  const borderColor = isDetected ? GREEN : isTimeout ? ORANGE : 'rgba(255,255,255,0.25)';

  const statusTitle = isDetected
    ? 'Pan detected — you\'re all set ✓'
    : isTimeout
    ? 'No pan detected — that\'s okay'
    : 'Point the camera at your pan';

  const statusSub = isDetected
    ? 'Solis can see your cooking area. Keep this angle while you cook.'
    : isTimeout
    ? 'You can adjust the angle once cooking starts. Solis still guides you with voice.'
    : `Position your phone 30–40 cm above the pan,\nangled down toward the hob.`;

  return (
    <View style={styles.container}>

      {/* ── Header ────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <Text style={styles.headerEyebrow}>Setting up for</Text>
        <Text style={styles.headerDish} numberOfLines={1}>{dishLabel}</Text>
      </View>

      {/* ── Camera preview with target overlay ────────────────────────────── */}
      <View style={styles.cameraWrap}>
        <Camera
          style={StyleSheet.absoluteFill}
          device={device}
          isActive
          photo
        />

        {/* Dark vignette corners to focus attention on center */}
        <View style={styles.vignette} pointerEvents="none" />

        {/* Target zone — dashed rectangle showing where pan should be */}
        <Animated.View
          style={[
            styles.targetZone,
            { borderColor },
            isDetected && { transform: [{ scale: pulseAnim }] },
          ]}
          pointerEvents="none"
        >
          {/* Corner accents */}
          {['tl','tr','bl','br'].map(corner => (
            <View
              key={corner}
              style={[
                styles.corner,
                corner === 'tl' && styles.cornerTL,
                corner === 'tr' && styles.cornerTR,
                corner === 'bl' && styles.cornerBL,
                corner === 'br' && styles.cornerBR,
                { borderColor },
              ]}
            />
          ))}

          {/* Scan line — only while scanning */}
          {isScanning && (
            <Animated.View
              style={[
                styles.scanLine,
                {
                  transform: [{
                    translateY: scanAnim.interpolate({
                      inputRange:  [0, 1],
                      outputRange: [0, 180],
                    }),
                  }],
                },
              ]}
              pointerEvents="none"
            />
          )}

          {/* Detection icon overlay */}
          {isDetected && (
            <View style={styles.detectedBadge}>
              <Text style={styles.detectedBadgeText}>✓</Text>
            </View>
          )}

          {/* Checking spinner */}
          {checking && isScanning && (
            <View style={styles.checkingSpinner}>
              <ActivityIndicator size="small" color="rgba(255,255,255,0.6)" />
            </View>
          )}
        </Animated.View>

        {/* Countdown — only while scanning */}
        {isScanning && (
          <View style={styles.countdownBadge}>
            <Text style={styles.countdownText}>{timeLeft}s</Text>
          </View>
        )}
      </View>

      {/* ── Status card ───────────────────────────────────────────────────── */}
      <View style={[
        styles.statusCard,
        isDetected && styles.statusCardGreen,
        isTimeout  && styles.statusCardOrange,
      ]}>
        <Text style={[styles.statusTitle, isDetected && styles.statusTitleGreen]}>
          {statusTitle}
        </Text>
        <Text style={styles.statusSub}>{statusSub}</Text>
      </View>

      {/* ── Tips carousel ─────────────────────────────────────────────────── */}
      {isScanning && (
        <View style={styles.tipWrap}>
          <Text style={styles.tipIcon}>💡</Text>
          <Text style={styles.tipText}>{TIPS[tipIndex]}</Text>
        </View>
      )}

      {/* ── Proceed button ────────────────────────────────────────────────── */}
      <TouchableOpacity
        style={[
          styles.proceedBtn,
          !canProceed && styles.proceedBtnDisabled,
          isDetected && styles.proceedBtnGreen,
        ]}
        onPress={handleProceed}
        disabled={!canProceed}
        activeOpacity={0.85}
      >
        <Text style={[
          styles.proceedBtnText,
          isDetected && styles.proceedBtnTextGreen,
        ]}>
          {isScanning ? 'Detecting…' : 'Start Cooking →'}
        </Text>
      </TouchableOpacity>

      {/* Skip link — always available */}
      <TouchableOpacity onPress={handleProceed} style={styles.skipBtn} activeOpacity={0.6}>
        <Text style={styles.skipText}>Skip setup</Text>
      </TouchableOpacity>

    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex:            1,
    backgroundColor: BG,
    paddingTop:      Platform.OS === 'ios' ? 60 : 40,
    paddingHorizontal: 20,
    paddingBottom:   40,
  },

  // Header
  header: {
    marginBottom: 16,
  },
  headerEyebrow: {
    fontSize:      11,
    color:         DIM,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom:  4,
  },
  headerDish: {
    fontSize:   22,
    fontWeight: '700',
    color:      WHITE,
    letterSpacing: -0.3,
  },

  // Camera
  cameraWrap: {
    height:          240,
    borderRadius:    20,
    overflow:        'hidden',
    backgroundColor: '#111',
    marginBottom:    16,
    position:        'relative',
  },
  vignette: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    shadowColor:     '#000',
  },

  // Target zone
  targetZone: {
    position:     'absolute',
    top:          24,
    left:         28,
    right:        28,
    bottom:       24,
    borderWidth:  1.5,
    borderStyle:  'dashed',
    borderRadius: 12,
  },

  // Corner accents
  corner: {
    position:    'absolute',
    width:       18,
    height:      18,
    borderWidth: 2.5,
  },
  cornerTL: { top: -1,  left: -1,  borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 4 },
  cornerTR: { top: -1,  right: -1, borderLeftWidth: 0,  borderBottomWidth: 0, borderTopRightRadius: 4 },
  cornerBL: { bottom: -1, left: -1,  borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 4 },
  cornerBR: { bottom: -1, right: -1, borderLeftWidth: 0,  borderTopWidth: 0, borderBottomRightRadius: 4 },

  // Scan line
  scanLine: {
    position:        'absolute',
    left:            0,
    right:           0,
    height:          1.5,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },

  // Detection badge
  detectedBadge: {
    position:        'absolute',
    top:             '50%',
    left:            '50%',
    marginTop:       -24,
    marginLeft:      -24,
    width:           48,
    height:          48,
    borderRadius:    24,
    backgroundColor: GREEN_DIM,
    borderWidth:     1.5,
    borderColor:     GREEN,
    alignItems:      'center',
    justifyContent:  'center',
  },
  detectedBadgeText: {
    fontSize:   22,
    color:      GREEN,
    fontWeight: '700',
  },

  // Checking spinner
  checkingSpinner: {
    position:  'absolute',
    top:       8,
    right:     8,
    opacity:   0.7,
  },

  // Countdown
  countdownBadge: {
    position:          'absolute',
    bottom:            10,
    right:             14,
    backgroundColor:   'rgba(0,0,0,0.5)',
    borderRadius:      8,
    paddingHorizontal: 8,
    paddingVertical:   3,
  },
  countdownText: {
    fontSize:   12,
    color:      DIM,
    fontWeight: '600',
  },

  // Status card
  statusCard: {
    backgroundColor: '#13151A',
    borderRadius:    16,
    borderWidth:     1,
    borderColor:     '#1E2028',
    padding:         18,
    marginBottom:    12,
  },
  statusCardGreen: {
    borderColor:     GREEN,
    backgroundColor: GREEN_DIM,
  },
  statusCardOrange: {
    borderColor:     'rgba(255,138,61,0.4)',
    backgroundColor: 'rgba(255,138,61,0.08)',
  },
  statusTitle: {
    fontSize:     15,
    fontWeight:   '700',
    color:        WHITE,
    marginBottom: 6,
  },
  statusTitleGreen: {
    color: GREEN,
  },
  statusSub: {
    fontSize:   13,
    color:      DIM,
    lineHeight: 19,
  },

  // Tips
  tipWrap: {
    flexDirection:  'row',
    alignItems:     'center',
    gap:            8,
    paddingHorizontal: 4,
    marginBottom:   16,
  },
  tipIcon: {
    fontSize: 14,
  },
  tipText: {
    fontSize: 13,
    color:    MUTED,
    flex:     1,
  },

  // Proceed button
  proceedBtn: {
    backgroundColor: ORANGE,
    borderRadius:    14,
    paddingVertical: 16,
    alignItems:      'center',
    marginBottom:    12,
  },
  proceedBtnDisabled: {
    backgroundColor: '#1E2028',
  },
  proceedBtnGreen: {
    backgroundColor: GREEN,
  },
  proceedBtnText: {
    fontSize:    15,
    fontWeight:  '700',
    color:       BG,
    letterSpacing: 0.2,
  },
  proceedBtnTextGreen: {
    color: '#0a1a0a',
  },

  // Skip
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  skipText: {
    fontSize: 13,
    color:    MUTED,
  },

  // Fallback (no camera permission)
  fallbackCard: {
    flex:            1,
    alignItems:      'center',
    justifyContent:  'center',
    padding:         32,
  },
  fallbackTitle: {
    fontSize:     20,
    fontWeight:   '700',
    color:        WHITE,
    marginBottom: 12,
    textAlign:    'center',
  },
  fallbackSub: {
    fontSize:     14,
    color:        DIM,
    textAlign:    'center',
    lineHeight:   21,
    marginBottom: 32,
  },
});