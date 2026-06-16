// app/(app)/cooking-session.tsx
// Definitive cooking session screen.
// Merges: Round 3 bug fixes + Round 4 alive improvements + UI polish + 33 new bug fixes.
//
// Features preserved from Round 3:
//  ✓ Pan detection banner
//  ✓ Camera stability banner
//  ✓ Visibility confidence badge (high/medium/low with food safety text)
//  ✓ Ingredient quality note (animated, dismissible)
//  ✓ Cut-open prompt (timer-based, safety-sensitive ingredients only)
//  ✓ Ingredient chip tap → notifyIngredientEntry
//  ✓ AlertCard for warn/alert inline
//  ✓ Alert pulse + visual recovery overlays
//  ✓ MicIndicator with audio level
//  ✓ request_visual followup flow
//  ✓ needs_confirmation tracking
//  ✓ Session recipe caching
//  ✓ Warmup callback, session history, talkativeness, alert_sensitivity
//  ✓ notifyResponseLanded on all user interactions
//
// New fixes applied:
//  FIX-C1: WaveformBars hooks-in-loop → single useRef array
//  FIX-C3: voiceState 'speaking' wired from TTSService.setSpeakingHandler
//  FIX-H1: decrementSessionsUsed() on every rollback_session call
//  FIX-H3: user voice transcripts added to chat via TriggerEngine callback
//  FIX-M2: AI sheet only shown for warn/alert/emergency/resume triggers
//  FIX-M3: cinematic overlay: dark top + transparent middle + dark bottom
//  FIX-L2: elapsed clock paused when app backgrounds, resumed on foreground
//  FIX-L3: stepsCompletedRef correctly incremented

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Animated,
  AppState, AppStateStatus, Alert, Platform, ScrollView, StatusBar, Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Camera, useCameraDevice } from 'react-native-vision-camera';
import { Audio } from 'expo-av';
import { supabase } from '../../src/services/supabase';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';
import { TriggerEngine } from '../../src/engine/TriggerEngine';
import { TimerEngine } from '../../src/engine/TimerEngine';
import { FrameAnalyser } from '../../src/engine/FrameAnalyser';
import { VoiceEngine } from '../../src/engine/VoiceEngine';
import { TTSService } from '../../src/services/tts';
import { callChefAI, callChefAIStreaming } from '../../src/services/api';
import { ReflexEngine } from '../../src/engine/ReflexEngine';
import { CookingStateEngine } from '../../src/engine/CookingStateEngine';
import { ResponsePolicyEngine } from '../../src/engine/ResponsePolicyEngine';
import { isSafetySensitive } from '../../src/utils/safetyFilter';
import { getDishById, inferCookware } from '../../src/data/dishCatalog';
import { wakeWordEngine } from '../../src/engine/WakeWordEngine';
import { sessionLogger } from '../../src/engine/SessionLogger';
import { logEvent } from '../../src/services/analytics';
import MicIndicator from '../../src/components/MicIndicator';
import EmergencyOverlay from '../../src/components/EmergencyOverlay';
import AlertCard from '../../src/components/AlertCard';
import ThumbsFeedback from '../../src/components/ThumbsFeedback';
import type { RecipeStep } from '../../src/types';

// ── Design tokens ─────────────────────────────────────────────────────────────
const BG         = '#0E0F12';
const ORANGE     = '#FF8A3D';
const ORANGE_D   = '#D96A1D';
const ORANGE_BG  = 'rgba(255,138,61,0.15)';
const ORANGE_BD  = 'rgba(255,138,61,0.3)';
const TEXT       = '#F5F1EA';
const TEXT_DIM   = 'rgba(255,255,255,0.5)';
const DIM3       = 'rgba(255,255,255,0.3)';
const GLASS      = 'rgba(14,15,18,0.78)';
const GLASS_BD   = 'rgba(255,255,255,0.08)';
// Timeout re-estimate loop: at most this many timed re-estimates per step
// before we stop re-arming and let the live camera drive the advance.
const MAX_STEP_RECHECKS = 2;

// P2-2: mic-handoff watchdog. VoiceEngine recording is capped at 7s and then
// runs STT; in normal operation the mic reports inactive within a few seconds
// of that. If it NEVER does (e.g. prepareForRecording throws before the try, or
// an early return on a missing token), the wake word stays paused forever and
// voice is silently dead for the rest of the session. 15s is comfortably beyond
// any legitimate record+STT cycle, so this only fires on a genuinely stuck handoff.
const MIC_WATCHDOG_MS = 15_000;

// Turns a step's duration into a natural spoken wait estimate for the opening
// heads-up ("This'll take about 12 minutes …"). Only used for steps > 30s.
function formatWaitPhrase(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins >= 90) {
    const hrs = Math.round((mins / 60) * 10) / 10; // one decimal, e.g. 1.5
    return `around ${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
  }
  if (mins >= 2) return `about ${mins} minutes`;
  return 'about a minute';
}

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ── FIX-C1: WaveformBars — all values in one useRef, no hooks inside map ─────
function WaveformBars() {
  const barsRef = useRef([
    new Animated.Value(5), new Animated.Value(5), new Animated.Value(5),
    new Animated.Value(5), new Animated.Value(5),
  ]);
  useEffect(() => {
    const maxH = [12, 20, 14, 22, 16];
    const anims = barsRef.current.map((bar, i) =>
      Animated.loop(Animated.sequence([
        Animated.timing(bar, { toValue: maxH[i], duration: 350 + i * 80, useNativeDriver: false }),
        Animated.timing(bar, { toValue: 5,        duration: 350 + i * 80, useNativeDriver: false }),
      ]))
    );
    anims.forEach(a => a.start());
    return () => anims.forEach(a => a.stop());
  }, []);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      {barsRef.current.map((bar, i) => (
        <Animated.View key={i} style={{ width: 3, height: bar, backgroundColor: ORANGE, borderRadius: 2 }} />
      ))}
    </View>
  );
}

// ── Voice Orb ─────────────────────────────────────────────────────────────────
function VoiceOrb({ state, onPress }: { state: 'idle'|'listening'|'speaking'; onPress: () => void }) {
  const pulseRing   = useRef(new Animated.Value(1)).current;
  const breathScale = useRef(new Animated.Value(1)).current;
  const isActive    = state !== 'idle';

  useEffect(() => {
    if (state === 'listening') {
      const a = Animated.loop(Animated.sequence([
        Animated.timing(pulseRing, { toValue: 1.45, duration: 650, useNativeDriver: true }),
        Animated.timing(pulseRing, { toValue: 1,    duration: 650, useNativeDriver: true }),
      ]));
      a.start();
      return () => { a.stop(); pulseRing.setValue(1); };
    } else if (state === 'speaking') {
      const a = Animated.loop(Animated.sequence([
        Animated.timing(pulseRing, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseRing, { toValue: 1,   duration: 1000, useNativeDriver: true }),
      ]));
      a.start();
      return () => { a.stop(); pulseRing.setValue(1); };
    } else {
      pulseRing.setValue(1);
    }
  }, [state]);

  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(breathScale, { toValue: 1.05, duration: 2800, useNativeDriver: true }),
      Animated.timing(breathScale, { toValue: 1,    duration: 2800, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, []);

  const labelColor = state === 'listening' ? ORANGE : state === 'speaking' ? 'rgba(255,176,103,0.9)' : DIM3;
  const labelText  = state === 'listening' ? 'Listening…' : state === 'speaking' ? 'Solis speaking' : 'Hold to speak';

  return (
    <View style={styles.voiceOrbWrap}>
      <Text style={[styles.voiceLabel, { color: labelColor }]}>{labelText}</Text>
      <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.voiceOrbTouch}>
        {isActive && (
          <>
            <Animated.View style={[styles.orbRingOuter, { transform: [{ scale: pulseRing }] }]} />
            <Animated.View style={[styles.orbRingMid,   { transform: [{ scale: pulseRing }] }]} />
          </>
        )}
        <Animated.View style={[
          styles.orbInner,
          isActive && styles.orbInnerActive,
          { transform: [{ scale: breathScale }] },
        ]}>
          {state === 'speaking' ? <WaveformBars /> : (
            <Text style={[styles.micGlyph, { color: isActive ? ORANGE : 'rgba(255,255,255,0.3)' }]}>🎙</Text>
          )}
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}

// ── AI Assistant Sheet ────────────────────────────────────────────────────────
function AIAssistantSheet({ message, onDismiss, onFeedback }: { message: string; onDismiss: () => void; onFeedback?: (value: 'up' | 'down') => void | Promise<void> }) {
  const slideY   = useRef(new Animated.Value(80)).current;
  const opacity  = useRef(new Animated.Value(0)).current;
  const orbPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // FIX BUG-5: reset to initial values so the entrance animation replays for
    // every new message, not just the first one (values stay at 0/1 after first play)
    slideY.setValue(80);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(slideY,  { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 5 }),
      Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }),
    ]).start();
    const a = Animated.loop(Animated.sequence([
      Animated.timing(orbPulse, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
      Animated.timing(orbPulse, { toValue: 1,   duration: 1000, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [message]);

  return (
    <Animated.View style={[styles.aiSheet, { transform: [{ translateY: slideY }], opacity }]}>
      <View style={styles.aiSheetAccent} />
      <View style={styles.aiSheetBody}>
        <View style={styles.aiSheetRow}>
          <View style={styles.aiSheetLeft}>
            <Animated.View style={[styles.aiOrb, { transform: [{ scale: orbPulse }] }]}>
              <Text style={{ fontSize: 10 }}>✦</Text>
            </Animated.View>
            <Text style={styles.aiSheetLabel}>SOLIS</Text>
          </View>
          <TouchableOpacity onPress={onDismiss} style={styles.aiSheetClose}>
            <Text style={{ color: DIM3, fontSize: 14 }}>✕</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.aiSheetMsg}>{message}</Text>
        {onFeedback && (
          <View style={{ marginTop: 14 }}>
            <ThumbsFeedback key={message} onFeedback={onFeedback} />
          </View>
        )}
      </View>
    </Animated.View>
  );
}

// ── Animated progress bar with glowing dots ───────────────────────────────────
function CookingProgress({ stepIndex, totalSteps }: { stepIndex: number; totalSteps: number }) {
  const prog = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const pct = totalSteps > 1 ? (stepIndex + 1) / totalSteps : 1;
    Animated.timing(prog, { toValue: pct, duration: 700, useNativeDriver: false }).start();
  }, [stepIndex, totalSteps]);

  const dotCount = Math.min(totalSteps, 8);

  return (
    <View style={styles.progressWrap}>
      <View style={styles.progressTopRow}>
        <Text style={styles.progressLabel}>STEP {stepIndex + 1} OF {totalSteps}</Text>
        <View style={styles.dotsRow}>
          {Array.from({ length: dotCount }).map((_, i) => (
            <View key={i} style={[
              styles.dot,
              i < stepIndex   && styles.dotDone,
              i === stepIndex && styles.dotCurrent,
            ]} />
          ))}
        </View>
      </View>
      <View style={styles.progressTrack}>
        <Animated.View style={[styles.progressFill, {
          width: prog.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) as any,
        }]} />
      </View>
    </View>
  );
}

// ── Chat bubble (animated entrance) ──────────────────────────────────────────
// FIX BUG-7: add a stable id so React doesn't reuse ChatBubble instances
// when the sliding window shifts, which suppresses the entrance animation
interface ChatMsg { role: 'user'|'ai'; text: string; id: number; }

function ChatBubble({ msg }: { msg: ChatMsg }) {
  const isUser  = msg.role === 'user';
  const opacity = useRef(new Animated.Value(0)).current;
  const slideY  = useRef(new Animated.Value(10)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.timing(slideY,  { toValue: 0, duration: 280, useNativeDriver: true }),
    ]).start();
  }, []);
  return (
    <Animated.View style={[
      styles.bubbleWrap, isUser ? styles.bubbleWrapUser : styles.bubbleWrapAI,
      { opacity, transform: [{ translateY: slideY }] },
    ]}>
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAI]}>
        <Text style={[styles.bubbleText, isUser ? styles.bubbleTextUser : styles.bubbleTextAI]}>
          {msg.text}
        </Text>
      </View>
    </Animated.View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function CookingSessionScreen() {
  const router  = useRouter();
  const device  = useCameraDevice('back');
  const { profile } = useUserStore();

  // ── UI state ──────────────────────────────────────────────────────────────
  const [currentStepIndex,      setCurrentStepIndex]      = useState(0);
  // Full step-list modal (opened via the "View full step list" button).
  const [showStepList,          setShowStepList]          = useState(false);
  const [voiceState,            setVoiceState]            = useState<'idle'|'listening'|'speaking'>('idle');
  const [audioLevel,            setAudioLevel]            = useState(0);
  const [isEmergency,           setIsEmergency]           = useState(false);
  const [emergencyText,         setEmergencyText]         = useState('');
  const [sessionStarted,        setSessionStarted]        = useState(false);
  const [isAlertPulse,          setIsAlertPulse]          = useState(false);
  const [isVisualRecovery,      setIsVisualRecovery]      = useState(false);
  const [loadingMessage,        setLoadingMessage]        = useState('Starting session…');
  const [panDetected,           setPanDetected]           = useState<string|null>(null);
  const [ingredientQualityNote, setIngredientQualityNote] = useState<string|null>(null);
  const [visibilityConfidence,  setVisibilityConfidence]  = useState<'low'|'medium'|'high'|null>(null);
  const [showCutOpenPrompt,     setShowCutOpenPrompt]     = useState(false);
  const [cameraUnstable,        setCameraUnstable]        = useState(false);
  // P0-3: shown when a guidance call times out / drops mid-cook and we are
  // retrying, so the session surfaces a "reconnecting…" state instead of going
  // silent. Cleared when the in-flight call resolves (see dispatch `finally`).
  const [reconnecting,          setReconnecting]          = useState(false);
  const [alertMessage,          setAlertMessage]          = useState<{text:string;level:'warn'|'alert'}|null>(null);
  const [aiSheetMessage,        setAiSheetMessage]        = useState<string|null>(null);
  const [chatHistory,           setChatHistory]           = useState<ChatMsg[]>([]);
  const [elapsedSeconds,        setElapsedSeconds]        = useState(0);
  // FIX BUG-6: track camera active state so the native module is properly
  // suspended when the app backgrounds (prevents battery drain + iOS warnings)
  const [isCameraActive,        setIsCameraActive]        = useState(true);
  // BUG-C FIX: use state not ref — ref changes don't trigger re-renders, so the
  // Camera component would never mount if handleChefResponse bailed early before
  // any subsequent state update. Now permission changes always re-render correctly.
  const [cameraPermission,      setCameraPermission]      = useState<boolean|null>(null);
  // P2-4: surface mic unavailability. When the mic permission isn't granted the
  // whole voice/wake-word block is skipped — previously with no user-facing cue.
  const [micDenied,             setMicDenied]             = useState(false);
  // P1-4: shown once the per-session guidance cap is reached. The server returns
  // session_capped; we show this banner and speak the message a single time.
  const [sessionCapped,         setSessionCapped]         = useState(false);

  const qualityNoteAnim = useRef(new Animated.Value(0)).current;
  const chatScrollRef   = useRef<ScrollView>(null);

  // ── Stable refs ───────────────────────────────────────────────────────────
  const currentStepIndexRef      = useRef(0);
  // Step-progression bookkeeping (auto-advance + one-pushback-then-force):
  //  - pushedBackStepRef: the step index we've already pushed back on once. When
  //    the user asks to advance again on the SAME step, buildPayload sets
  //    force_advance so the AI proceeds instead of pushing back twice.
  //  - pendingAdvanceRef / pendingForceRef: set by buildPayload for the in-flight
  //    advance request so handleChefResponse can record the push-back outcome.
  const pushedBackStepRef        = useRef(-1);
  // Timeout re-estimate loop: how many timed re-estimates we've scheduled for
  // the CURRENT step. Capped at MAX_STEP_RECHECKS (2) — after that we stop
  // re-arming and let the live camera handle the advance.
  const stepRecheckCountRef      = useRef(0);
  const pendingAdvanceRef        = useRef(false);
  const pendingForceRef          = useRef(false);
  const sessionTokenRef          = useRef('');
  const sessionIdRef             = useRef('');
  const rollbackTimerRef         = useRef<ReturnType<typeof setTimeout>|null>(null);
  // P2-2: mic-handoff watchdog timer (see MIC_WATCHDOG_MS).
  const micWatchdogRef           = useRef<ReturnType<typeof setTimeout>|null>(null);
  // P1-4: ensures the "guidance limit reached" message is spoken only once even
  // though the server returns session_capped on every subsequent trigger.
  const sessionCappedRef         = useRef(false);
  const loadingMsgTimerRef       = useRef<ReturnType<typeof setInterval>|null>(null);
  const sessionStartTimeRef      = useRef<number>(0);
  const stepStartTimeRef         = useRef<number>(Date.now());
  const stepsCompletedRef        = useRef(0);
  const appStateRef              = useRef<AppStateStatus>(AppState.currentState);
  const cameraRef                = useRef<Camera>(null);
  const sessionReadyRef          = useRef(false);
  const aiInFlightRef            = useRef(false);
  // H3: holds a user/emergency trigger that arrived while another AI call was in
  // flight, so it can be re-dispatched when that call finishes instead of being
  // dropped. Camera/timer triggers self-heal (they re-fire) so they aren't stashed.
  const deferredEventRef         = useRef<any>(null);
  // #1 measurement: context of the most recently shown important intervention,
  // logged to intervention_feedback when the user taps thumbs up/down on it.
  const lastInterventionRef      = useRef<{
    trigger_type: string; phase: string | null; burn_risk: number | null;
    urgency_level: string; text: string;
  } | null>(null);
  const sessionTimerRegistryRef  = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clockRef                 = useRef<ReturnType<typeof setInterval>|null>(null);

  const ttsServiceRef  = useRef(new TTSService());
  const timerEngineRef = useRef(new TimerEngine());
  const voiceEngineRef = useRef(new VoiceEngine());

  const registerTimer = useCallback((id: ReturnType<typeof setTimeout>) => {
    sessionTimerRegistryRef.current.push(id);
  }, []);

  // FIX-H3: chat helpers
  const addChatMsg = useCallback((msg: Omit<ChatMsg, 'id'>) => {
    // FIX BUG-7: stamp with a unique id so the key never collides when the
    // rendered window shifts (slice(-3) on a growing array changes which msg
    // sits at index 0, causing React to reuse the wrong component instance)
    const stamped: ChatMsg = { ...msg, id: Date.now() + Math.random() };
    setChatHistory(prev => [...prev.slice(-8), stamped]);
    // BUG-E FIX: register the scroll timer so teardownSession clears it on
    // unmount — prevents state updates on unmounted components
    const scrollT = setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 80);
    registerTimer(scrollT);
  }, [registerTimer]);

  const showQualityNote = useCallback((note: string) => {
    setIngredientQualityNote(note);
    qualityNoteAnim.setValue(0);
    Animated.timing(qualityNoteAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(qualityNoteAnim, { toValue: 0, duration: 300, useNativeDriver: true })
        .start(() => setIngredientQualityNote(null));
    }, 8000);
    registerTimer(t);
  }, [qualityNoteAnim, registerTimer]);

  const getSessionHistory = useCallback(() =>
    CookingStateEngine.getInstance().getCompactHistory(6), []);

  const buildPayload = useCallback((triggerType: string, extras: any = {}): Record<string, unknown> => {
    const state   = useSessionStore.getState();
    const variant = state.selectedVariant;
    const liveState        = CookingStateEngine.getInstance().get();
    // FIX BUG-4: read profile from the store at call-time, not from the stale
    // closure value captured when startSession ran at mount (profile may have
    // been null if the Supabase fetch hadn't completed yet).
    const currentProfile   = useUserStore.getState().profile;
    const talkativeness    = currentProfile?.talkativeness    ?? 'balanced';
    const alertSensitivity = currentProfile?.alert_sensitivity ?? 'normal';
    const skillLevel       = currentProfile?.skill_level       ?? 'intermediate';
    const policy = ResponsePolicyEngine.decide(
      liveState, triggerType, extras.transcript ?? null, talkativeness, alertSensitivity, skillLevel
    );
    const responseMode  = (extras.response_mode ?? policy.mode) as any;
    const cooking_state = CookingStateEngine.getInstance().buildLLMState(
      triggerType, responseMode, extras.transcript ?? null
    );

    // ── Step progression context ─────────────────────────────────────────
    // An advance request is either an explicit one (the "Next Step" button /
    // step_transition_check, via extras) OR a voice "next/move on" the policy
    // classified as the 'advance' intent. force_advance fires when the user is
    // asking again on a step we already pushed back on once.
    const stepIdx        = currentStepIndexRef.current;
    const allSteps       = state.recipeSteps ?? [];
    const curStep        = allSteps[stepIdx] ?? null;
    const nextStepObj    = allSteps[stepIdx + 1] ?? null;
    const userRequestedAdvance =
      extras.user_requested_advance === true ||
      // Only treat the 'advance' voice intent as a request on the voice trigger
      // it arrived on — never on a later camera/timer tick (the intent lingers
      // in state until the next voice input or step advance, and must not bleed
      // into proactive triggers and silently force an advance).
      (triggerType === 'voice' && liveState?.observed.voice_intent === 'advance');
    const forceAdvance =
      userRequestedAdvance && pushedBackStepRef.current === stepIdx;
    // Record for handleChefResponse's push-back bookkeeping.
    pendingAdvanceRef.current = userRequestedAdvance;
    pendingForceRef.current   = forceAdvance;

    // A timer-driven step check (the step's time estimate elapsed) — as opposed
    // to a user pressing "Next". This is the timeout re-estimate path; we tell
    // the model how many re-estimates have been used so it can either give
    // another estimate or hand off to the live camera.
    const isTimeoutAssessment =
      triggerType === 'step_transition_check' && !userRequestedAdvance;

    const current_step = curStep
      ? {
          index:            stepIdx,
          total:            allSteps.length,
          text:             curStep.text,
          visual_cue:       curStep.visual_cue,
          duration_seconds: curStep.duration_seconds,
          // Recipe-as-prior: forward the step's burn/safety risk so the model can
          // weight how fast things can go wrong at this step (e.g. garlic/spices).
          is_high_risk:     curStep.is_high_risk ?? false,
          warning_text:     curStep.warning_text ?? null,
          next_text:        nextStepObj?.text ?? null,
        }
      : null;

    return {
      trigger_type:       triggerType,
      frame_base64:       extras.frame_base64       ?? null,
      transcript:         extras.transcript         ?? null,
      session_id:         sessionIdRef.current,
      cooking_state,
      session_history:    getSessionHistory(),
      response_mode:      responseMode,
      prompt_override:    extras.prompt_override    ?? policy.prompt_override,
      dish_id:            variant?.dishId           ?? null,
      variant_id:         variant?.variantId        ?? null,
      recipe_name:        variant?.label            ?? state.customRecipe?.title ?? null,
      skill_level:        currentProfile?.skill_level      ?? 'intermediate',
      dietary_preference: currentProfile?.dietary_needs    ?? 'any',
      // CROSS-SESSION MEMORY: the user's recurring corrections from past cooks
      // (e.g. "you always tell me to add salt too early"). VoiceEngine persists
      // these to the profile; this is the read side that finally feeds them back
      // into the live prompt so the AI can adapt to how THIS user cooks. Capped
      // string, safe when empty.
      common_corrections: currentProfile?.common_corrections ?? null,
      talkativeness,
      // #3 + COOKWARE: prefer the cookware the USER explicitly selected on the
      // dish-ingredients screen; fall back to dish-inferred cookware only if they
      // didn't pick one. This is what the AI uses for wok/kadai/tawa-specific
      // guidance. The AI still reports what it actually sees on camera too.
      expected_cookware:  state.selectedCookware
        ?? (variant ? inferCookware(getDishById(variant.dishId)) : null),
      // COOKWARE: flag whether this came from the user (authoritative) or inference.
      cookware_source:    state.selectedCookware ? 'user_selected' : 'inferred',
      // SUBSTITUTION: carry the user's ingredient swap into real-time triggers too
      // (not just session_start), so live camera guidance references what the user
      // actually used (e.g. "the tofu should be golden", not "the paneer").
      substitution_note:  state.substitutionNote      ?? null,
      servings:           state.servings            ?? 1,
      stream:             extras.stream             ?? false,
      urgency:            extras.urgency            ?? null,
      cooking_phase:      extras.cooking_phase      ?? null,
      risk_level:         extras.risk_level         ?? null,
      message_hint:       extras.message_hint       ?? null,
      // Step progression: lets the edge function judge readiness from the
      // current step's visual cue + announce the next step when advancing.
      current_step,
      user_requested_advance: userRequestedAdvance,
      force_advance:          forceAdvance,
      recheck_count: isTimeoutAssessment ? stepRecheckCountRef.current : null,
      max_rechecks:  isTimeoutAssessment ? MAX_STEP_RECHECKS : null,
    };
  }, [getSessionHistory]);

  // FIX-C2: teardown calls reset() — clears handler so old session callbacks
  // can never fire into a new session's React state
  const teardownSession = useCallback(() => {
    sessionReadyRef.current = false;
    if (loadingMsgTimerRef.current) { clearInterval(loadingMsgTimerRef.current); loadingMsgTimerRef.current = null; }
    if (rollbackTimerRef.current)   { clearTimeout(rollbackTimerRef.current);    rollbackTimerRef.current = null; }
    if (micWatchdogRef.current)     { clearTimeout(micWatchdogRef.current);      micWatchdogRef.current = null; }
    if (clockRef.current)           { clearInterval(clockRef.current);            clockRef.current = null; }
    sessionTimerRegistryRef.current.forEach(clearTimeout);
    sessionTimerRegistryRef.current = [];
    aiInFlightRef.current = false;
    TriggerEngine.getInstance().reset();
    ReflexEngine.getInstance().reset();
    TriggerEngine.getInstance().clearRechecks?.();
    timerEngineRef.current.clearAll?.();
    FrameAnalyser.getInstance().stop();
    voiceEngineRef.current.stop();
    wakeWordEngine.stop().catch(() => {});
    void sessionLogger.flushToFile();   // instrumentation: persist the trace (best-effort)
    ttsServiceRef.current.clearCache();
    useSessionStore.getState().endSession();
    CookingStateEngine.getInstance().reset();
  }, []);

  const handleRecipeComplete = useCallback(() => {
    const durationMinutes = Math.round((Date.now() - sessionStartTimeRef.current) / 60000);
    const steps   = useSessionStore.getState().recipeSteps;
    const variant = useSessionStore.getState().selectedVariant;
    teardownSession();
    const uid = useUserStore.getState().userId;
    if (uid && variant) {
      supabase.from('cooking_history').insert({
        user_id: uid, session_id: sessionIdRef.current,
        dish_name: variant.label, variant_label: variant.region,
        steps_completed: stepsCompletedRef.current,
        total_steps: steps.length,
        completed: true,
        ended_at: new Date().toISOString(),
      }).then(undefined, () => {});
    }
    logEvent('session_complete', {
      session_id: sessionIdRef.current, dish: variant?.label ?? 'custom',
      steps_completed: stepsCompletedRef.current, duration_minutes: durationMinutes,
    });
    router.replace({ pathname: '/(app)/nutrition-summary', params: {
      dish_name: variant?.label ?? 'Your dish', dish_id: variant?.dishId ?? '',
      variant_name: variant?.region ?? '', duration_minutes: String(durationMinutes),
      steps_completed: String(stepsCompletedRef.current), total_steps: String(steps.length),
      session_id: sessionIdRef.current, servings: String(useSessionStore.getState().servings ?? 1),
    }});
  }, [router, teardownSession]);

  // Deterministically speak a step's full instruction the moment it begins —
  // at session start (step 1) AND on every advance — so the cook always has
  // context regardless of what the AI chooses to say. Uses the TTS queue (does
  // not interrupt), so it plays right after any greeting / brief acknowledgement
  // already queued. The AI is instructed NOT to restate the step, so there's no
  // double announcement.
  const announceStep = useCallback((step: RecipeStep | undefined | null, index: number) => {
    if (!step?.text) return;
    ttsServiceRef.current.speak(`Step ${index + 1}. ${step.text}`);
    // Wait heads-up: if this step involves a meaningful wait (>30s), tell the
    // cook roughly how long, so the silence that follows reads as "it's cooking"
    // rather than "did it freeze?". Queued after the instruction, so it plays
    // second. The mid-cook reassurance for waits >2 min is handled by
    // TimerEngine (fires once at the halfway point).
    const dur = step.duration_seconds ?? 0;
    if (dur > 30) {
      ttsServiceRef.current.speak(
        `This'll take ${formatWaitPhrase(dur)} — I'll keep an eye on it and let you know when it's ready.`
      );
    }
  }, []);

  // ── handleChefResponse — preserves ALL Round 3 features + new fixes ────────
  const handleChefResponse = useCallback(async (
    response: Record<string, unknown>,
    triggerType: string,
    responseTier: 'voice' | 'subtitle' = 'voice',
    alreadyStreamed = false,  // STREAM-1: true when TTS already fired sentence-by-sentence
  ) => {
    // Instrumentation: record what the model returned and in what context — the
    // core "what did it say" half of the trace. Compact (no frames/PII).
    sessionLogger.log('ai_response', {
      trigger: triggerType,
      urgency: response.urgency_level ?? null,
      emergency: response.emergency === true,
      proceed: response.proceed_to_next === true,
      capped: (response as any).session_capped === true,
      msg_len: typeof response.response === 'string' ? (response.response as string).length : 0,
    });

    // P1-4: per-session guidance cap reached. The server now returns a friendly
    // message + session_capped instead of going silent. Speak it ONCE, show a
    // persistent banner, and swallow every subsequent capped response so we don't
    // repeat "limit reached" every few seconds for the rest of the session.
    if ((response as any).session_capped === true) {
      if (!sessionCappedRef.current) {
        sessionCappedRef.current = true;
        setSessionCapped(true);
        sessionLogger.log('cap', { trigger: triggerType });
        // Speak once — but not if the streaming path already spoke this text
        // (a capped 'voice' trigger fires onSentence before we get here).
        if (!alreadyStreamed) {
          const capMsg = typeof response.response === 'string' && (response.response as string).trim().length > 0
            ? (response.response as string)
            : 'I’ve reached the session guidance limit. You can continue cooking manually or start a new session.';
          ttsServiceRef.current.speak(capMsg);
        }
      }
      return;  // skip all normal handling; the dispatch `finally` still runs
    }

    const urgency      = (response.urgency_level as string) ?? 'none';
    const isEmergencyR = response.emergency === true || urgency === 'emergency';
    const isAlert      = urgency === 'alert';
    const isWarn       = urgency === 'warn';
    const isRecovery   = triggerType === 'visual_recovery';

    // FEATURE E11 (#11): prefer the actionable recommendation as the spoken/chat
    // text. The edge function already collapses recommended_action into response
    // when response is empty, but if a recommended_action is present and the
    // response still looks empty client-side, fall back to it here too.
    const recAction = typeof response.recommended_action === 'string'
      ? (response.recommended_action as string).trim() : '';
    if (
      (typeof response.response !== 'string' || (response.response as string).trim().length === 0) &&
      recAction.length > 0
    ) {
      response.response = recAction;
    }
    const hasMsg       = typeof response.response === 'string' && (response.response as string).length > 0;

    // #1 measurement: when an important intervention is shown (exactly the cases
    // that surface the AI sheet), capture its context so the thumbs up/down widget
    // can log it to intervention_feedback. Coarse signal for tuning thresholds.
    const showsSheet =
      isEmergencyR || isRecovery || isAlert || isWarn ||
      (hasMsg && triggerType === 'voice');
    if (showsSheet && hasMsg) {
      const eng = CookingStateEngine.getInstance().get();
      lastInterventionRef.current = {
        trigger_type:  triggerType,
        phase:         eng?.inferred.current_phase ?? null,
        burn_risk:     eng?.inferred.burn_risk ?? null,
        urgency_level: urgency,
        text:          response.response as string,
      };
    }

    // FEATURE #2 + #12: numeric urgency gate for NORMAL camera interruptions.
    // Per design this is ADDITIVE — it sits AFTER TriggerEngine's cooldown /
    // stability / dispatch gating (which already decided this response was worth
    // generating) and only further suppresses low-urgency normal chatter. It is
    // NOT applied to emergency / alert / warn / recovery / voice / resume, which
    // must always be heard. numericUrgency is 1-10 (see edge fn finalise()).
    const numericUrgency = typeof response.urgency === 'number'
      ? (response.urgency as number)
      : (isEmergencyR ? 10 : isAlert ? 8 : isWarn ? 6 : 2);
    // DECISION-4: proactive helpful nudges ("add the cream now") are now spoken,
    // not silently shown in chat. The old numericUrgency >= 7 gate is removed —
    // upstream gating (TriggerEngine cooldowns + per-step/session intervention
    // budgets, ResponsePolicyEngine idle/silence rules, and the model's own
    // "silence is valid, return ''" instruction) already prevents over-talking.
    // We still respect subtitle tier (low-value, UI-only) and skip if the line
    // was already streamed aloud.

    // Pan detection banner (auto-clears after 6s)
    if (response.pan_detected && typeof response.pan_detected === 'string') {
      setPanDetected(response.pan_detected);
      const t = setTimeout(() => setPanDetected(null), 6000);
      registerTimer(t);
    }

    // Visibility confidence badge
    if (response.visibility_confidence) {
      setVisibilityConfidence(response.visibility_confidence as 'low'|'medium'|'high');
    }

    // Ingredient quality note (animated, timed)
    if (
      triggerType === 'ingredient_entry' &&
      typeof response.ingredient_quality_note === 'string' &&
      response.ingredient_quality_note.length > 0
    ) {
      showQualityNote(response.ingredient_quality_note);
      ttsServiceRef.current.speak(response.ingredient_quality_note);
      TriggerEngine.getInstance().notifySpoken();
    }

    // Emergency — full screen overlay + interrupt TTS
    if (isEmergencyR) {
      const msg = hasMsg ? (response.response as string) : 'Turn the heat down right now.';
      setIsEmergency(true);
      setEmergencyText(msg);
      addChatMsg({ role: 'ai', text: msg });
      // FIX-M2: emergency always shows sheet
      setAiSheetMessage(msg);
      ttsServiceRef.current.speakEmergency(msg);
      TriggerEngine.getInstance().notifySpoken();
      return;
    }

    // Visual recovery — border flash
    if (isRecovery) {
      setIsVisualRecovery(true);
      const t = setTimeout(() => setIsVisualRecovery(false), 4000);
      registerTimer(t);
      if (hasMsg) {
        addChatMsg({ role: 'ai', text: response.response as string });
        setAiSheetMessage(response.response as string); // FIX-M2: recovery = sheet-worthy
        ttsServiceRef.current.speakImmediate(response.response as string);
        TriggerEngine.getInstance().notifySpoken();
      }
      return;
    }

    // Session start — initialise engine and steps
    if (triggerType === 'session_start') {
      // BUG-FIX: if Claude returned a valid response but recipe_steps is missing
      // or empty (token limit hit, safety refusal, schema drift), inject a
      // sensible fallback instead of crashing the session. The user sees a
      // generic 5-step structure that still works with the timer/step engine.
      // The AI's spoken response is preserved so the greeting still plays.
      if (!Array.isArray(response.recipe_steps) || response.recipe_steps.length === 0) {
        const recipeName = useSessionStore.getState().selectedVariant?.label
          ?? useSessionStore.getState().customRecipe?.title
          ?? 'your dish';
        console.warn('[session] recipe_steps missing — injecting fallback for:', recipeName);
        response.recipe_steps = [
          { id: 'step_1', text: `Prepare your ingredients and equipment for ${recipeName}.`,           duration_seconds: 120, is_high_risk: false, warning_text: null, monitoring_risk: 'low',    has_ingredient_entry: true,  next_ingredient: null, visual_cue: null },
          { id: 'step_2', text: 'Heat your pan over medium heat until ready.',                         duration_seconds: 180, is_high_risk: true,  warning_text: 'Watch heat carefully.',  monitoring_risk: 'high',   has_ingredient_entry: false, next_ingredient: null, visual_cue: 'Pan should shimmer when hot' },
          { id: 'step_3', text: 'Cook the main ingredients, following Solis\'s real-time guidance.',  duration_seconds: 300, is_high_risk: false, warning_text: null, monitoring_risk: 'high',   has_ingredient_entry: true,  next_ingredient: null, visual_cue: null },
          { id: 'step_4', text: 'Add any sauces or finishing ingredients.',                            duration_seconds: 180, is_high_risk: false, warning_text: null, monitoring_risk: 'medium', has_ingredient_entry: true,  next_ingredient: null, visual_cue: null },
          { id: 'step_5', text: 'Taste, adjust seasoning, plate and serve.',                           duration_seconds: 120, is_high_risk: false, warning_text: null, monitoring_risk: 'low',    has_ingredient_entry: false, next_ingredient: null, visual_cue: null },
        ] as RecipeStep[];
      }
      if (rollbackTimerRef.current)   { clearTimeout(rollbackTimerRef.current);    rollbackTimerRef.current = null; }
      if (loadingMsgTimerRef.current) { clearInterval(loadingMsgTimerRef.current); loadingMsgTimerRef.current = null; }

      useSessionStore.getState().setRecipeSteps(response.recipe_steps as RecipeStep[]);
      setSessionStarted(true);
      sessionReadyRef.current  = true;
      stepStartTimeRef.current = Date.now();

      // FIX-L2: start elapsed clock
      clockRef.current = setInterval(() => setElapsedSeconds(s => s + 1), 1000);

      const firstStep = (response.recipe_steps as RecipeStep[])[0];
      const sv        = useSessionStore.getState().selectedVariant;
      // FIX BUG-4: read profile fresh from store here too
      const initProfile = useUserStore.getState().profile;
      CookingStateEngine.getInstance().init({
        recipe_name:        sv?.label ?? useSessionStore.getState().customRecipe?.title ?? 'Recipe',
        total_steps:        (response.recipe_steps as RecipeStep[]).length,
        servings:           useSessionStore.getState().servings ?? 1,
        skill_level:        initProfile?.skill_level ?? 'intermediate',
        first_step:         firstStep,
        session_started_at: sessionStartTimeRef.current,
      });

      if (hasMsg) ttsServiceRef.current.speak(response.response as string);
      timerEngineRef.current.startStep(firstStep, (t: string) => ttsServiceRef.current.speak(t));
      stepRecheckCountRef.current = 0;
      announceStep(firstStep, 0); // speak step 1 after the greeting (queued, in order)
      return;
    }

    // Alert / warn — inline card + alert pulse border
    if (isAlert || isWarn) {
      if (hasMsg) {
        const msg = response.response as string;
        addChatMsg({ role: 'ai', text: msg });
        setAiSheetMessage(msg);   // FIX-M2: alerts always show sheet
        ttsServiceRef.current.speakImmediate(msg);
        TriggerEngine.getInstance().notifyAlertSpoken();
        setAlertMessage({ text: msg, level: isAlert ? 'alert' : 'warn' });
        if (isAlert) {
          setIsAlertPulse(true);
          const t = setTimeout(() => setIsAlertPulse(false), 3000);
          registerTimer(t);
        }
      }
    } else if (hasMsg) {
      const msg = response.response as string;
      addChatMsg({ role: 'ai', text: msg });
      // FIX-M2: normal/idle responses don't show the sheet — keeps UX clean
      if (triggerType === 'voice') {
        setAiSheetMessage(msg);
      }
      // BUG-1/2: only speak if tier is 'voice' — subtitle tier shows in chat but no TTS
      // STREAM-1: skip if already spoken sentence-by-sentence via streaming callback
      // FEATURE #2/#12: for proactive camera triggers, additionally require the
      // urgency gate to pass before speaking aloud. Direct voice questions and
      // resume-from-standby always speak (the user asked / just returned). This
      // can only make Steve quieter, never louder — the chat message above is
      // always recorded regardless.
      const maySpeak = responseTier !== 'subtitle' && !alreadyStreamed;
      if (maySpeak) {
        ttsServiceRef.current.speak(msg);
        TriggerEngine.getInstance().notifySpoken();
      } else if (responseTier === 'subtitle' && !alreadyStreamed) {
        // Subtitle tier — shown in chat, intentionally not spoken (low value /
        // low confidence). numericUrgency=${numericUrgency} retained for trace.
        console.log(`[session] subtitle tier — chat only (urgency ${numericUrgency})`);
      }
    }

    // Step advance
    // Capture the in-flight advance-request flags (set by buildPayload) and
    // reset them so they never leak into the next, unrelated response.
    const wasAdvanceReq = pendingAdvanceRef.current;
    const wasForce      = pendingForceRef.current;
    pendingAdvanceRef.current = false;
    pendingForceRef.current   = false;
    const stepBefore    = currentStepIndexRef.current;

    if (response.proceed_to_next === true) {
      const steps    = useSessionStore.getState().recipeSteps;
      const nextIdx  = currentStepIndexRef.current + 1;
      const nextStep = steps[nextIdx];
      if (nextIdx >= steps.length) { handleRecipeComplete(); return; }
      if (nextStep) CookingStateEngine.getInstance().onStepAdvance(nextIdx, nextStep);
      timerEngineRef.current.startStep(nextStep, (t: string) => ttsServiceRef.current.speak(t));
      announceStep(nextStep, nextIdx); // app owns speaking the step instruction
      currentStepIndexRef.current = nextIdx;
      setCurrentStepIndex(nextIdx);
      stepsCompletedRef.current   = nextIdx; // FIX-L3: was missing
      stepStartTimeRef.current    = Date.now();
      stepRecheckCountRef.current = 0; // fresh re-estimate budget for the new step
      setVisibilityConfidence(null);
      setShowCutOpenPrompt(false);
      setAiSheetMessage(null); // BUG-D FIX: clear previous step's sheet on advance
      pushedBackStepRef.current = -1; // advanced cleanly — clear push-back memory
      TriggerEngine.getInstance().onStepAdvanced();
    } else if (wasAdvanceReq) {
      // The user asked to move on but the AI declined (a push-back).
      if (wasForce) {
        // The user already insisted after a push-back, yet the model still
        // didn't advance. Honour the user's intent: force the advance locally
        // so they're never stuck. Mirrors the proceed_to_next path above.
        const steps    = useSessionStore.getState().recipeSteps;
        const nextIdx  = stepBefore + 1;
        const nextStep = steps[nextIdx];
        if (nextIdx >= steps.length) { handleRecipeComplete(); return; }
        if (nextStep) CookingStateEngine.getInstance().onStepAdvance(nextIdx, nextStep);
        timerEngineRef.current.startStep(nextStep, (t: string) => ttsServiceRef.current.speak(t));
        announceStep(nextStep, nextIdx); // app owns speaking the step instruction
        currentStepIndexRef.current = nextIdx;
        setCurrentStepIndex(nextIdx);
        stepsCompletedRef.current   = nextIdx;
        stepStartTimeRef.current    = Date.now();
        stepRecheckCountRef.current = 0;
        setVisibilityConfidence(null);
        setShowCutOpenPrompt(false);
        setAiSheetMessage(null);
        pushedBackStepRef.current = -1;
        TriggerEngine.getInstance().onStepAdvanced();
      } else {
        // First decline on this step — remember it, so the next "move on"
        // request (in any phrasing) forces the advance instead of nagging.
        pushedBackStepRef.current = stepBefore;
      }
    }

    // Timeout re-estimate loop, capped at MAX_STEP_RECHECKS per step. Once the
    // cap is reached we stop re-arming the timer and let the live camera drive
    // the advance (the model is told to say it'll watch and notify when ready).
    if (response.recheck_in_seconds && typeof response.recheck_in_seconds === 'number') {
      if (stepRecheckCountRef.current < MAX_STEP_RECHECKS) {
        TriggerEngine.getInstance().scheduleRecheck(response.recheck_in_seconds);
        stepRecheckCountRef.current += 1;
      }
    }

    // Ingredient confirmed — start cook timer and optionally cut-open prompt
    if (response.entry_confirmed === true) {
      const steps       = useSessionStore.getState().recipeSteps;
      const currentStep = steps[currentStepIndexRef.current];
      if (currentStep) {
        timerEngineRef.current.onIngredientConfirmed?.(
          currentStep, (t: string) => ttsServiceRef.current.speak(t)
        );
        if (currentStep.next_ingredient) {
          CookingStateEngine.getInstance().onIngredientConfirmed(currentStep.next_ingredient);
        }
        // BUG-224: only schedule cut-open prompt when duration is known and > 0
        if (
          currentStep.duration_seconds &&
          currentStep.duration_seconds > 0 &&
          isSafetySensitive(currentStep.next_ingredient ?? '')
        ) {
          const delay = currentStep.duration_seconds * 1000 * 0.8;
          const t = setTimeout(() => {
            if (!sessionReadyRef.current) return;
            setShowCutOpenPrompt(true);
            ttsServiceRef.current.speak('Cut into the thickest section and show me the center.');
          }, delay);
          registerTimer(t);
        }
      }
    }

    // Request visual followup
    if (response.request_visual === true && triggerType !== 'visual_followup') {
      const freshFrame = await FrameAnalyser.getInstance().captureFrame();
      if (freshFrame) {
        const vPayload  = buildPayload('visual_followup', {
          frame_base64: freshFrame,
          transcript: typeof response.visual_prompt === 'string' && response.visual_prompt
            ? response.visual_prompt : null,
        });
        const vResponse = await callChefAI(vPayload, sessionTokenRef.current);
        if (vResponse) {
          CookingStateEngine.getInstance().applyAIResponse(vResponse, 'normal');
          await handleChefResponse(vResponse, 'visual_followup', 'voice');
        }
      }
    }
  }, [
    router, buildPayload, showQualityNote, handleRecipeComplete,
    registerTimer, addChatMsg,
  ]);

  // ── startSession ──────────────────────────────────────────────────────────
  const startSession = useCallback(async () => {
    TriggerEngine.getInstance().reset();
    ReflexEngine.getInstance().reset();
    const storedToken  = useUserStore.getState().accessToken;
    const storedUserId = useUserStore.getState().userId;
    if (!storedToken || !storedUserId) { router.replace('/(auth)/login'); return; }

    sessionTokenRef.current     = storedToken;
    sessionIdRef.current        = generateUUID();
    sessionLogger.startSession(sessionIdRef.current);   // instrumentation: begin trace
    sessionCappedRef.current    = false;                 // P1-4: fresh session, cap not yet hit
    sessionStartTimeRef.current = Date.now();
    stepStartTimeRef.current    = Date.now();
    stepsCompletedRef.current   = 0;
    currentStepIndexRef.current = 0;
    setCurrentStepIndex(0);
    setVisibilityConfidence(null);
    setPanDetected(null);
    setIngredientQualityNote(null);
    setElapsedSeconds(0);
    setChatHistory([]);

    const loadMsgs = ['Starting session…', 'Warming up Solis…', 'Preparing your recipe…', 'Almost ready…'];
    let mi = 0;
    loadingMsgTimerRef.current = setInterval(() => {
      mi = Math.min(mi + 1, loadMsgs.length - 1);
      setLoadingMessage(loadMsgs[mi]);
    }, 8000);

    // FIX-ENFORCE-1: consume the session credit via the idempotent v2 RPC,
    // keyed on this session_id. The chef-ai edge function calls the same RPC on
    // session_start; because it is idempotent per session_id, that server call
    // no-ops here (no double charge) while still blocking any caller that tries
    // to skip this gate and hit the endpoint directly.
    const { data: allowed, error: sessionErr } = await supabase.rpc(
      'try_start_session_v2', { p_user_id: storedUserId, p_session_id: sessionIdRef.current });
    if (sessionErr || !allowed) {
      if (loadingMsgTimerRef.current) clearInterval(loadingMsgTimerRef.current);
      router.replace('/(app)/paywall');
      return;
    }

    // BUG-217: only rollback if session didn't successfully start
    rollbackTimerRef.current = setTimeout(async () => {
      if (loadingMsgTimerRef.current) clearInterval(loadingMsgTimerRef.current);
      if (!sessionReadyRef.current) {
        await supabase.rpc('rollback_session_v2', { p_user_id: storedUserId, p_session_id: sessionIdRef.current });
        useSessionStore.getState().decrementSessionsUsed(); // FIX-H1
        Alert.alert('Taking longer than usual', 'Solis is warming up. Try again.',
          [{ text: 'OK', onPress: () => router.canGoBack() ? router.back() : router.replace('/(app)/' as any) }]);
      }
    }, 70000);

    useSessionStore.getState().startSession(sessionIdRef.current);
    CookingStateEngine.getInstance().reset();

    const camStatus = await Camera.requestCameraPermission();
    setCameraPermission(camStatus === 'granted');
    const { status: micStatus } = await Audio.requestPermissionsAsync();
    setMicDenied(micStatus !== 'granted');   // P2-4: surface mic unavailability

    ttsServiceRef.current.init(TriggerEngine.getInstance(), sessionTokenRef.current);

    // FIX-C3: wire TTS speaking state to voice orb
    ttsServiceRef.current.setSpeakingHandler((isSpeaking) => {
      setVoiceState(prev => {
        if (isSpeaking && prev !== 'listening') return 'speaking';
        if (!isSpeaking && prev === 'speaking')  return 'idle';
        return prev;
      });
    });

    // BUG-216: guard against null CookingStateEngine in trigger callback
    TriggerEngine.getInstance().init(async (event) => {
      if (!sessionReadyRef.current || aiInFlightRef.current) {
        // H3: a camera/timer trigger self-heals (it re-fires next tick), but a
        // user voice question or an emergency that arrives while another AI call
        // is in flight would be lost. Stash the highest-priority such event so
        // the in-flight call's release path can re-dispatch it. Only when the
        // session is ready (pre-session drops are intentional).
        if (sessionReadyRef.current && (event.priority === 'emergency' || event.priority === 'user')) {
          const prev = deferredEventRef.current;
          const rank = (p: string) => (p === 'emergency' ? 3 : p === 'user' ? 2 : p === 'camera' ? 1 : 0);
          if (!prev || rank(event.priority) >= rank(prev.priority)) {
            deferredEventRef.current = event;
          }
        }
        TriggerEngine.getInstance().onResponseReceived(); return;
      }
      const liveState = CookingStateEngine.getInstance().get();
      if (!liveState && event.type !== 'session_start') {
        console.log('[session] state engine not ready — dropping:', event.type);
        TriggerEngine.getInstance().onResponseReceived(); return;
      }

      // L2: instant reflex answers for simple voice questions ("is the oil ready?",
      // "is the heat too high?", "what's next?"). When the live state can answer
      // confidently we speak immediately and skip the 7-12s AI round-trip. Only for
      // non-emergency voice; the reflex returns null when unsure, falling through to
      // the normal AI path below. The user's transcript was already added to chat by
      // the transcript callback when this voice event was enqueued.
      if (
        event.type === 'voice' &&
        event.priority === 'user' &&
        liveState &&
        // Advance requests ("next", "move on") must reach the AI readiness
        // check below — never short-circuit them with a canned reflex answer.
        liveState.observed.voice_intent !== 'advance' &&
        typeof (event as any).transcript === 'string' &&
        (event as any).transcript.length > 0
      ) {
        const instant = ReflexEngine.getInstance().tryAnswerVoiceQuestion((event as any).transcript, liveState);
        if (instant) {
          addChatMsg({ role: 'ai', text: instant });
          setAiSheetMessage(instant);
          ttsServiceRef.current.speakImmediate(instant);
          TriggerEngine.getInstance().notifySpoken();
          TriggerEngine.getInstance().onResponseReceived();
          return;
        }
      }

      // FIX BUG-4: read profile at trigger time, not from stale closure
      const currentProfile   = useUserStore.getState().profile;
      const talkativeness    = currentProfile?.talkativeness    ?? 'balanced';
      const alertSensitivity = currentProfile?.alert_sensitivity ?? 'normal';
      const skillLevel       = currentProfile?.skill_level       ?? 'intermediate';
      const policy = ResponsePolicyEngine.decide(
        liveState, event.type, (event as any).transcript ?? null, talkativeness, alertSensitivity, skillLevel
      );
      if (!policy.should_call_ai) { TriggerEngine.getInstance().onResponseReceived(); return; }
      const payload = buildPayload(event.type, {
        frame_base64:  event.frame       ?? null,
        transcript:    event.transcript  ?? null,
        urgency:       event.urgency     ?? null,
        cooking_phase: (event as any).cooking_phase ?? null,
        risk_level:    (event as any).risk_level    ?? null,
        message_hint:  (event as any).message_hint  ?? null,
      });
      aiInFlightRef.current = true;
      // BUG-7: capture risk level before the call so we can compare after
      const riskBefore = CookingStateEngine.getInstance().get()?.inferred.current_risk ?? 'low';
      try {
        // STREAM-1: use streaming for all real-time cooking triggers so TTS
        // starts on the first sentence while the rest of the response arrives.
        // session_start stays non-streaming (returns structured JSON recipe_steps).
        // subtitle-tier triggers also skip streaming since they don't use TTS.
        const responseTierForCall = (event as any).response_tier ?? 'voice';
        const useStreaming = event.type !== 'session_start' && responseTierForCall === 'voice';

        // FEATURE #2: the streaming onSentence callback speaks immediately, which
        // runs BEFORE handleChefResponse can apply the urgency gate. So we only
        // allow stream-speak for cases that bypass the gate anyway: high-priority
        // policy modes (emergency/warning) that must be low-latency, and explicit
        // voice / resume triggers (the user asked or just returned). For normal /
        // guidance proactive camera triggers we DEFER speech to handleChefResponse
        // so the urgency >= 7 gate decides. This keeps urgent speech instant while
        // letting the gate quiet low-urgency chatter.
        const streamSpeakAllowed =
          policy.mode === 'emergency' || policy.mode === 'warning' ||
          event.type === 'voice';

        let response: Record<string, unknown> | null;

        if (useStreaming) {
          let firstSentenceFired = false;
          response = await callChefAIStreaming(
            payload,
            sessionTokenRef.current,
            (sentence: string) => {
              // Fire TTS on each sentence as it arrives from the stream
              // Skip if this is a JSON fragment (starts with { or ")
              if (sentence.startsWith('{') || sentence.startsWith('"')) return;
              if (sentence.length < 4) return;
              // FEATURE #2: suppress streamed speech for low-priority proactive
              // triggers — handleChefResponse will apply the urgency gate instead.
              if (!streamSpeakAllowed) return;
              if (!firstSentenceFired) {
                firstSentenceFired = true;
                console.log('[session] streaming TTS first sentence:', sentence.slice(0, 40));
              }
              ttsServiceRef.current.speak(sentence);
              TriggerEngine.getInstance().notifySpoken();
            },
            // P0-3: first attempt timed out / dropped — show reconnecting state
            // while the one retry runs. Cleared in the dispatch `finally`.
            () => setReconnecting(true),
          );
        } else {
          response = await callChefAI(payload, sessionTokenRef.current);
        }

        if (!response) return;
        CookingStateEngine.getInstance().applyAIResponse(response, policy.mode);
        // ARCH-V: trust window — user acted on advice if urgency dropped
        const urgencyAfter = (response.urgency_level as string) ?? 'none';
        // Trust window: require user was actively moving in last 3s
        // so a passive risk drop (camera angle, detector quiet) doesn't
        // silence the app when the situation hasn't actually improved
        const engineState   = CookingStateEngine.getInstance().get();
        const userWasActive = engineState?.user_momentum === true;
        const riskResolved =
          (policy.mode === 'warning' || policy.mode === 'emergency') &&
          riskBefore !== 'low' &&
          userWasActive &&
          (urgencyAfter === 'none' || urgencyAfter === 'warn');
        if (riskResolved) TriggerEngine.getInstance().notifyRiskResolved();
        // STREAM-1: pass streamed=true so handleChefResponse skips TTS
        // (already spoken sentence by sentence via the onSentence callback).
        // FEATURE #2: but only if streaming ACTUALLY spoke — when streaming was
        // used for a low-priority proactive trigger, streamSpeakAllowed was false
        // so nothing was spoken yet; pass false so the urgency gate in
        // handleChefResponse can decide whether to speak the assembled response.
        const actuallyStreamedSpeech = useStreaming && streamSpeakAllowed;
        await handleChefResponse(response, event.type, responseTierForCall, actuallyStreamedSpeech);
      } finally {
        aiInFlightRef.current = false;
        // P0-3: the call resolved (retry succeeded or gave up) — clear the
        // reconnecting banner. Safe no-op when it was never shown.
        setReconnecting(false);
        // H3: if a user/emergency event arrived during this call, re-dispatch it
        // now that we're free; otherwise just advance the queue as before.
        const deferred = deferredEventRef.current;
        deferredEventRef.current = null;
        if (deferred && sessionReadyRef.current) {
          TriggerEngine.getInstance().reinject(deferred);
        } else {
          TriggerEngine.getInstance().onResponseReceived();
        }
      }
    });

    // FIX-H3: wire user transcript to chat history
    TriggerEngine.getInstance().setUserTranscriptCallback?.((transcript: string) => {
      addChatMsg({ role: 'user', text: transcript });
    });

    if (micStatus === 'granted') {
      voiceEngineRef.current.init(ttsServiceRef.current, sessionTokenRef.current);
      voiceEngineRef.current.setMicHandler((active) => {
        setVoiceState(prev => active ? 'listening' : (prev === 'listening' ? 'idle' : prev));
        if (active) {
          armMicWatchdog();            // P2-2: refresh watchdog for this recording
        } else {
          clearMicWatchdog();          // P2-2: handoff completed cleanly
          // VoiceEngine released the mic — resume wake word detection.
          wakeWordEngine.resume();
        }
      });
      voiceEngineRef.current.setAudioLevelHandler(setAudioLevel);
      await voiceEngineRef.current.start();

      // Start on-device "Hey Chef" detection. Non-fatal if models aren't in
      // assets/models/ yet — mic button keeps working regardless.
      // ── TEMP DIAGNOSTIC TEST ──────────────────────────────────────────────
      // Wake-word engine disabled to confirm it's saturating the CPU and
      // starving session_start (the always-on 80ms inference loop is the prime
      // suspect for the 30s session_start timeout). The mic button still works,
      // so voice is reachable manually. Re-enable by removing this comment block
      // once we've confirmed the cause and added inference throttling.
      /*
      wakeWordEngine.start(() => {
        voiceEngineRef.current?.startListening();
        armMicWatchdog();   // P2-2: recover if the mic never reports active/inactive
      }).catch(err => {
        console.warn('[cooking-session] wake word engine failed to start:', err);
      });
      */
    }

    const customRecipe    = useSessionStore.getState().customRecipe;
    const selectedVariant = useSessionStore.getState().selectedVariant;

    // BUG-A FIX: read profile at call-time from the store, not from the stale
    // closure captured at mount. startSession runs immediately on mount and the
    // profile loads async — the closure value is almost always null on the first
    // call, causing the AI to permanently fall back to 'intermediate'/'any'/'balanced'.
    const liveProfile = useUserStore.getState().profile;

    // Try recipe cache first.
    // BASE-KEY CACHE: the `recipes` table stores serving- and cookware-agnostic
    // BASE recipes, keyed by dish + variant + skill only:
    //     norm(label)__variantId__norm(skill)
    // Servings and cookware do NOT change the stored steps (ingredient
    // quantities are scaled at display time; cookware timing is adapted live by
    // the AI during the session), so they are intentionally not part of the key.
    // Dietary needs and substitutions DO change recipe content in ways that
    // can't be safely retrofitted onto a base recipe, so when either is set we
    // return null: the session skips the cache and the AI generates a fresh,
    // adapted recipe — which is intentionally NOT cached under the base key, so
    // the base layer stays clean. The skill fallback is 'intermediate' to match
    // the session payload below. Each segment is normalized + length-bounded to
    // stay a safe DB title.
    const cacheKey = (() => {
      if (!selectedVariant || customRecipe) return null;
      const skill   = liveProfile?.skill_level  ?? 'intermediate';
      const dietary = (liveProfile?.dietary_needs ?? 'any').trim().toLowerCase();
      const subNote = (useSessionStore.getState().substitutionNote ?? '').trim();
      // Dietary / substitution sessions bypass the base cache (generated fresh).
      if ((dietary && dietary !== 'any') || subNote) return null;
      const norm = (s: string) =>
        String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
      return [
        norm(selectedVariant.label),
        selectedVariant.variantId,
        norm(skill),
      ].join('__');
    })();

    if (cacheKey) {
      try {
        const { data: cached, error: cacheError } = await supabase.from('recipes')
          .select('steps').eq('title', cacheKey).maybeSingle();
        // If table doesn't exist or any DB error, skip cache silently
        if (!cacheError && cached?.steps && Array.isArray(cached.steps) && cached.steps.length > 0) {
          if (rollbackTimerRef.current)   { clearTimeout(rollbackTimerRef.current);    rollbackTimerRef.current = null; }
          if (loadingMsgTimerRef.current) { clearInterval(loadingMsgTimerRef.current); loadingMsgTimerRef.current = null; }
          await handleChefResponse({
            response: `Let's cook ${selectedVariant!.label}. I'm watching your setup.`,
            recipe_steps: cached.steps, urgency_level: 'none', emergency: false,
            proceed_to_next: false, needs_confirmation: false, recheck_in_seconds: null,
            pan_detected: null, ingredient_quality_note: null, visibility_confidence: null,
          }, 'session_start');
          return;
        }
      } catch { /* ignore cache miss */ }
    }

    // Live API call
    const sessionPayload: Record<string, unknown> = {
      trigger_type: 'session_start', frame_base64: null, transcript: null,
      session_id: sessionIdRef.current, session_history: [], step_index: 0,
      skill_level: liveProfile?.skill_level ?? 'intermediate',
      dietary_preference: liveProfile?.dietary_needs ?? 'any',
      talkativeness: liveProfile?.talkativeness ?? 'balanced',
      dish_id: selectedVariant?.dishId ?? null, variant_id: selectedVariant?.variantId ?? null,
      recipe_name: selectedVariant?.label ?? customRecipe?.title ?? null,
      substitution_note: useSessionStore.getState().substitutionNote ?? null,
      needs_confirmation_used: false, stream: false, urgency: null,
      servings: useSessionStore.getState().servings ?? 1, watching_for_ingredient: null, cooking_state: null,
      // B3: the edge function writes the recipe cache server-side (service_role)
      // using this key + its own generated steps. The client no longer writes to
      // `recipes` (that table is no longer user-writable).
      cache_key: cacheKey,
    };
    if (customRecipe)     sessionPayload.custom_recipe = { title: customRecipe.title, source_url: customRecipe.source_url ?? null, raw_text: customRecipe.raw_text ?? null };
    else if (selectedVariant) sessionPayload.dish_context = { dish: selectedVariant.label, region: selectedVariant.region, variant: selectedVariant.variantId, tagline: selectedVariant.tagline ?? '', cookware: useSessionStore.getState().selectedCookware ?? inferCookware(getDishById(selectedVariant.dishId)), cookware_source: useSessionStore.getState().selectedCookware ? 'user_selected' : 'inferred' };

    const response = await callChefAI(sessionPayload, sessionTokenRef.current);
    if (loadingMsgTimerRef.current) { clearInterval(loadingMsgTimerRef.current); loadingMsgTimerRef.current = null; }

    // FIX-ENFORCE-1: defensive — the upfront v2 gate normally catches over-limit
    // before we ever call the API, so the server idempotent-allows here. If the
    // server still reports the limit (state changed underneath us), undo our
    // upfront consume for this session_id and send the user to the paywall.
    if (response && (response as Record<string, unknown>).session_limit_reached) {
      if (rollbackTimerRef.current) { clearTimeout(rollbackTimerRef.current); rollbackTimerRef.current = null; }
      await supabase.rpc('rollback_session_v2', { p_user_id: storedUserId, p_session_id: sessionIdRef.current });
      useSessionStore.getState().decrementSessionsUsed();
      router.replace('/(app)/paywall');
      return;
    }

    if (!response) {
      setLoadingMessage('Retrying…'); // BUG-225: update message before retry alert
      const retry = await callChefAI(sessionPayload, sessionTokenRef.current);
      if (!retry) {
        // FIX BUG-11: cancel the 70s rollback timer before doing the explicit
        // rollback below. Without this, both paths fire rollback_session and
        // decrementSessionsUsed, double-charging the user's session count.
        if (rollbackTimerRef.current) { clearTimeout(rollbackTimerRef.current); rollbackTimerRef.current = null; }
        setLoadingMessage('Connection failed');
        await supabase.rpc('rollback_session_v2', { p_user_id: storedUserId, p_session_id: sessionIdRef.current });
        useSessionStore.getState().decrementSessionsUsed(); // FIX-H1
        Alert.alert('Could not start session', 'Solis took too long. It should be faster now.',
          [{ text: 'OK', onPress: () => router.canGoBack() ? router.back() : router.replace('/(app)/' as any) }]);
        return;
      }
      await handleChefResponse(retry, 'session_start');
      return;
    }
    await handleChefResponse(response, 'session_start');

    // B3: recipe caching is now performed server-side by the chef-ai edge
    // function (service_role) using the model's own generated steps. The client
    // no longer writes to `recipes` — that table is no longer user-writable, which
    // closes the cross-user cache-poisoning vector. (cache_key was sent above.)
  }, [buildPayload, handleChefResponse, router, addChatMsg]);

  // ── Camera ref callback ────────────────────────────────────────────────────
  const handleCameraRef = useCallback((ref: Camera|null) => {
    (cameraRef as any).current = ref;
    if (ref && cameraPermission === true) {
      TriggerEngine.getInstance().setVideoRef(cameraRef as any);
      // ARCH-Q: init ReflexEngine to fire deterministic responses directly
      // into chat + TTS without GPT, for obvious high-confidence situations.
      // BUG-4 FIX: ReflexEngine.evaluate() is called from FrameAnalyser's
      // setInterval (background timer context). Calling addChatMsg / ttsService
      // directly from there can cause React state update warnings on some RN
      // versions. setTimeout(fn, 0) pushes the callback back onto the JS event
      // loop so React processes it in the correct render context.
      ReflexEngine.getInstance().init((reflexResponse) => {
        setTimeout(() => {
          if (reflexResponse.type === 'voice') {
            addChatMsg({ role: 'ai', text: reflexResponse.message });
            ttsServiceRef.current.speak(reflexResponse.message);
          } else if (reflexResponse.type === 'ui_banner') {
            // Show as a dismissible banner in the UI — no voice
            addChatMsg({ role: 'ai', text: reflexResponse.message });
          } else if (reflexResponse.type === 'cut_open_prompt') {
            // BUG-16 FIX: the reflex cut-open prompt is documented as "voice + UI
            // prompt" but previously only produced chat + TTS. Show the dedicated
            // 🔪 "Show camera now" card as well, matching the ingredient-timer path.
            addChatMsg({ role: 'ai', text: reflexResponse.message });
            ttsServiceRef.current.speak(reflexResponse.message);
            setShowCutOpenPrompt(true);
          }
        }, 0);
      });
      FrameAnalyser.getInstance().setStabilityCallbacks(
        () => { setCameraUnstable(true);  CookingStateEngine.getInstance().onCameraStable(false); },
        () => { setCameraUnstable(false); CookingStateEngine.getInstance().onCameraStable(true);  },
      );
      // ALIVE-A: warmup callback
      FrameAnalyser.getInstance().setWarmupCallback(() =>
        setLoadingMessage('Camera ready — loading your recipe…')
      );
      // ARCH-T: user momentum signal
      FrameAnalyser.getInstance().setMotionCallback(() => {
        // Notify TriggerEngine that user is actively moving — suppresses
        // low-confidence camera triggers while the user is handling things
        TriggerEngine.getInstance().notifyUserMomentum(true);
        CookingStateEngine.getInstance().setUserMomentum(true);
        // Clear momentum after 4s if no further motion detected
        setTimeout(() => {
          TriggerEngine.getInstance().notifyUserMomentum(false);
          CookingStateEngine.getInstance().setUserMomentum(false);
        }, 4_000);
      });
      // Fog detection: FrameAnalyser detects sustained low-contrast frames
      // (fogged lens from steam) and notifies ReflexEngine to speak a warning.
      FrameAnalyser.getInstance().setFogCallback((isFoggy) => {
        ReflexEngine.getInstance().onFogChanged(isFoggy);
      });
      // Dim detection: FrameAnalyser detects sustained dark frames (bad
      // kitchen lighting) and notifies ReflexEngine to ask user to add light.
      FrameAnalyser.getInstance().setDimCallback((isDim) => {
        ReflexEngine.getInstance().onDimChanged(isDim);
      });
      // BUG-2 FIX: smoke detection — route SmokeDetector straight to the
      // dedicated smoke reflex ("Move the pan — something is burning.").
      FrameAnalyser.getInstance().setSmokeCallback(() => {
        ReflexEngine.getInstance().onSmokeDetected();
      });
      // FEATURE #6: feed the darkening trend into CookingStateEngine so burn_risk
      // and the AI's wording reflect how fast the food is darkening.
      FrameAnalyser.getInstance().setDarkeningCallback((trend) => {
        CookingStateEngine.getInstance().onDarkeningRate(trend);
      });
      FrameAnalyser.getInstance().resetForSession();
      FrameAnalyser.getInstance().start();
      timerEngineRef.current.init?.(ref as any, FrameAnalyser.getInstance(), ttsServiceRef.current);
    }
  }, [cameraPermission]);

  // ── Mount / unmount ────────────────────────────────────────────────────────
  const startSessionRef = useRef(startSession);
  const teardownRef     = useRef(teardownSession);
  useEffect(() => { startSessionRef.current  = startSession;   }, [startSession]);
  useEffect(() => { teardownRef.current      = teardownSession; }, [teardownSession]);

  useEffect(() => {
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s?.access_token) {
        sessionTokenRef.current = s.access_token;
        ttsServiceRef.current.setToken(s.access_token);
        voiceEngineRef.current.setToken(s.access_token);
      }
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (appStateRef.current === 'active' && nextState.match(/inactive|background/)) {
        voiceEngineRef.current.stop();
        FrameAnalyser.getInstance().stop();
        setIsCameraActive(false); // FIX BUG-6: suspend native camera module
        // FIX-L2: pause clock when backgrounded
        if (clockRef.current) { clearInterval(clockRef.current); clockRef.current = null; }
      } else if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        if (useSessionStore.getState().isInSession) {
          setIsCameraActive(true); // FIX BUG-6: resume native camera module
          void voiceEngineRef.current.start();
          if (cameraRef.current) FrameAnalyser.getInstance().start();
          // FIX-L2: resume clock
          if (!clockRef.current) clockRef.current = setInterval(() => setElapsedSeconds(s => s + 1), 1000);
        }
      }
      appStateRef.current = nextState;
    });
    startSessionRef.current().catch(err => {
      console.error('[startSession] unhandled error:', err);
      Alert.alert('Failed to start session', err?.message ?? 'An unexpected error occurred.',
        [{ text: 'Go back', onPress: () => router.canGoBack() ? router.back() : router.replace('/(app)/' as any) }]);
    });
    return () => { teardownRef.current(); authSub.unsubscribe(); appStateSub.remove(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Handlers ──────────────────────────────────────────────────────────────

  // P2-2: arm (or refresh) the mic-handoff watchdog. Called when the mic goes
  // active and at each handoff site, so a stuck handoff that never reports
  // inactive still force-resumes the wake word and resets the UI.
  const clearMicWatchdog = useCallback(() => {
    if (micWatchdogRef.current) { clearTimeout(micWatchdogRef.current); micWatchdogRef.current = null; }
  }, []);

  const armMicWatchdog = useCallback(() => {
    if (micWatchdogRef.current) clearTimeout(micWatchdogRef.current);
    micWatchdogRef.current = setTimeout(() => {
      micWatchdogRef.current = null;
      console.warn('[cooking-session] mic-handoff watchdog fired — force-resuming wake word');
      wakeWordEngine.resume();                                   // no-op if already running
      setVoiceState(prev => (prev === 'listening' ? 'idle' : prev));
    }, MIC_WATCHDOG_MS);
  }, []);

  const handleMicPress = useCallback(() => {
    // Pause wake-word detection to avoid two recorders fighting for the mic.
    // resume() fires automatically when VoiceEngine finishes (setMicHandler).
    wakeWordEngine.pause();
    voiceEngineRef.current.startListening();
    armMicWatchdog();   // P2-2: recover if VoiceEngine never reports inactive
  }, []);

  const dismissEmergency = useCallback(() => {
    setIsEmergency(false);
    setEmergencyText('');
  }, []);

  // #1 measurement: log thumbs up/down on the most recent important intervention.
  const submitInterventionFeedback = useCallback(async (value: 'up' | 'down') => {
    const ctx = lastInterventionRef.current;
    const sid = sessionIdRef.current;
    if (!ctx || !sid) return;
    try {
      const { error } = await supabase.from('intervention_feedback').insert({
        session_id:        sid,
        trigger_type:      ctx.trigger_type,
        phase:             ctx.phase,
        burn_risk:         ctx.burn_risk,
        urgency_level:     ctx.urgency_level,
        intervention_text: ctx.text,
        feedback:          value,
      });
      if (error) console.warn('[session] intervention_feedback insert failed:', error.message);
    } catch (err) {
      console.warn('[session] intervention_feedback insert threw:', err);
    }
  }, []);

  const handleCutOpenConfirm = useCallback(async () => {
    if (aiInFlightRef.current) return;
    setShowCutOpenPrompt(false);
    aiInFlightRef.current = true;
    TriggerEngine.getInstance().beginExternalCall();
    try {
      const frame   = await FrameAnalyser.getInstance().captureFrame();
      const payload = buildPayload('voice', {
        frame_base64: frame, transcript: 'I cut it open — does this look cooked?',
      });
      const resp = await callChefAI(payload, sessionTokenRef.current);
      if (!resp) return;
      CookingStateEngine.getInstance().applyAIResponse(resp, 'normal');
      await handleChefResponse(resp, 'voice', 'voice');
    } finally {
      aiInFlightRef.current = false;
      // H3: re-dispatch a deferred user/emergency event now that we're free.
      const deferred = deferredEventRef.current;
      deferredEventRef.current = null;
      if (deferred && sessionReadyRef.current) {
        TriggerEngine.getInstance().reinject(deferred);
      } else {
        TriggerEngine.getInstance().onResponseReceived();
      }
    }
  }, [buildPayload, handleChefResponse]);

  const handleIngredientAdded = useCallback(async (ingredientName: string) => {
    await TriggerEngine.getInstance().notifyIngredientEntry(ingredientName);
  }, []);

  const handleNextStep = useCallback(async () => {
    if (!sessionReadyRef.current || aiInFlightRef.current) return;
    const steps   = useSessionStore.getState().recipeSteps;
    const nextIdx = currentStepIndexRef.current + 1;
    if (nextIdx >= steps.length) { handleRecipeComplete(); return; }
    const nextStep = steps[nextIdx];
    aiInFlightRef.current = true;
    TriggerEngine.getInstance().beginExternalCall();
    try {
      const frame   = await FrameAnalyser.getInstance().captureFrame();
      const payload = buildPayload('step_transition_check', {
        frame_base64: frame,
        user_requested_advance: true,
      });
      const resp    = await callChefAI(payload, sessionTokenRef.current);
      if (!resp) {
        // BUG-222: advance step even on null response
        pendingAdvanceRef.current = false; // bypassing handleChefResponse — clear flags
        pendingForceRef.current   = false;
        pushedBackStepRef.current = -1;
        CookingStateEngine.getInstance().onStepAdvance(nextIdx, nextStep);
        timerEngineRef.current.startStep(nextStep, (t: string) => ttsServiceRef.current.speak(t));
        announceStep(nextStep, nextIdx); // app owns speaking the step instruction
        currentStepIndexRef.current = nextIdx;
        setCurrentStepIndex(nextIdx);
        stepsCompletedRef.current   = nextIdx; // FIX-L3
        stepStartTimeRef.current    = Date.now();
        stepRecheckCountRef.current = 0;
        setAiSheetMessage(null); // BUG-D FIX: clear previous step's sheet on advance
        TriggerEngine.getInstance().onStepAdvanced();
        return;
      }
      CookingStateEngine.getInstance().applyAIResponse(resp, 'normal');
      await handleChefResponse(resp, 'step_transition_check', 'voice');
    } finally {
      aiInFlightRef.current = false;
      // H3: re-dispatch a deferred user/emergency event now that we're free.
      const deferred = deferredEventRef.current;
      deferredEventRef.current = null;
      if (deferred && sessionReadyRef.current) {
        TriggerEngine.getInstance().reinject(deferred);
      } else {
        TriggerEngine.getInstance().onResponseReceived();
      }
    }
  }, [buildPayload, handleChefResponse, handleRecipeComplete]);

  const handleEndSession = useCallback(() => {
    Alert.alert('End session?', 'This will stop the current cooking session.', [
      { text: 'Keep cooking', style: 'cancel' },
      { text: 'End session', style: 'destructive',
        onPress: () => { teardownSession(); router.replace('/(app)/' as any); } },
    ]);
  }, [teardownSession, router]);

  // ── Render ────────────────────────────────────────────────────────────────
  const steps       = useSessionStore(s => s.recipeSteps);
  const currentStep = steps[currentStepIndex] ?? null;
  const stepIsSafetySensitive = isSafetySensitive(
    [currentStep?.text, currentStep?.next_ingredient].filter(Boolean).join(' ')
  );
  const showCamera = device && cameraPermission === true;
  const variant    = useSessionStore(s => s.selectedVariant);
  const recipeName = variant?.label ?? useSessionStore.getState().customRecipe?.title ?? 'Cooking';
  const isMicActive = voiceState === 'listening';

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      {/* Camera */}
      {showCamera ? (
        <Camera ref={handleCameraRef} style={StyleSheet.absoluteFill} device={device} isActive={isCameraActive} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noCam]}>
          <Text style={styles.noCamText}>
            {cameraPermission === false
              ? 'Camera access denied — cooking in voice + timer mode'
              : (cameraPermission === true && !device)
                ? 'No camera available — cooking in voice + timer mode'
                : 'Starting camera…'}
          </Text>
        </View>
      )}

      {/* FIX-M3: Cinematic overlay — dark top + clear middle + dark bottom */}
      <View style={styles.overlayTop}    pointerEvents="none" />
      <View style={styles.overlayBottom} pointerEvents="none" />

      {/* Warm orange ambient glow at bottom — matches CookingSession design */}
      <View style={styles.warmAmbient} pointerEvents="none" />

      {/* Alert / recovery border pulses */}
      {isAlertPulse     && <View style={styles.alertPulse}    pointerEvents="none" />}
      {isVisualRecovery && <View style={styles.recoveryPulse} pointerEvents="none" />}

      {/* Overlays */}
      {isEmergency && <EmergencyOverlay message={emergencyText} onDismiss={dismissEmergency} />}

      {/* ── TOP BAR ── */}
      <View style={[styles.topBar, { paddingTop: Platform.OS === 'ios' ? 56 : 36 }]}>
        <TouchableOpacity style={styles.topBackBtn} onPress={handleEndSession}>
          <Text style={styles.topBackIcon}>←</Text>
        </TouchableOpacity>
        <Text style={styles.topRecipeName} numberOfLines={1}>{recipeName}</Text>
        <View style={styles.timerPill}>
          <Text style={{ color: ORANGE, fontSize: 11 }}>⏱ </Text>
          <Text style={styles.timerText}>{formatTime(elapsedSeconds)}</Text>
        </View>
      </View>

      {/* ── PROGRESS ── */}
      {sessionStarted && steps.length > 0 && (
        <CookingProgress stepIndex={currentStepIndex} totalSteps={steps.length} />
      )}

      {/* ── CAMERA BANNERS ── */}
      {cameraUnstable && (
        <View style={styles.cameraBanner} pointerEvents="none">
          <Text style={styles.cameraBannerText}>📱 Hold the phone steady for guidance</Text>
        </View>
      )}
      {panDetected && (
        <View style={styles.panBanner} pointerEvents="none">
          <Text style={styles.panBannerText}>🍳 {panDetected} — adjusting guidance</Text>
        </View>
      )}

      {/* P0-3: reconnecting banner — shown while a dropped guidance call retries */}
      {reconnecting && sessionStarted && (
        <View style={styles.reconnectingBanner} pointerEvents="none">
          <Text style={styles.reconnectingBannerText}>Reconnecting…</Text>
        </View>
      )}

      {/* P2-4: mic unavailable — voice control off, camera + timer still work */}
      {micDenied && sessionStarted && (
        <View style={styles.micOffBanner} pointerEvents="none">
          <Text style={styles.micOffBannerText}>🎤 Microphone off — voice control unavailable</Text>
        </View>
      )}

      {/* P1-4: per-session guidance cap reached */}
      {sessionCapped && sessionStarted && (
        <View style={styles.capBanner} pointerEvents="none">
          <Text style={styles.capBannerText}>Guidance limit reached — you can keep cooking manually</Text>
        </View>
      )}

      {/* ── QUALITY NOTE ── */}
      {ingredientQualityNote && (
        <Animated.View style={[styles.qualityNote, { opacity: qualityNoteAnim }]}>
          <Text style={styles.qualityNoteText}>💡 {ingredientQualityNote}</Text>
          <TouchableOpacity onPress={() => setIngredientQualityNote(null)}>
            <Text style={styles.qualityNoteDismiss}>✕</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── CUT OPEN PROMPT ── */}
      {showCutOpenPrompt && (
        <View style={styles.cutOpenPrompt}>
          <Text style={styles.cutOpenText}>🔪 Cut into the thickest part and show the center.</Text>
          <TouchableOpacity style={styles.cutOpenBtn} onPress={handleCutOpenConfirm}>
            <Text style={styles.cutOpenBtnText}>Show camera now</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── ALERT CARD ── */}
      {alertMessage && (
        <AlertCard
          message={alertMessage.text}
          level={alertMessage.level}
          onDismiss={() => setAlertMessage(null)}
        />
      )}

      {/* ── BOTTOM AREA ── */}
      <View style={styles.bottomArea}>

        {/* AI Sheet — FIX-M2: only for worthy triggers */}
        {aiSheetMessage && sessionStarted && (
          <AIAssistantSheet message={aiSheetMessage} onDismiss={() => setAiSheetMessage(null)} onFeedback={submitInterventionFeedback} />
        )}

        {/* Step card */}
        {currentStep && sessionStarted && (
          <View style={styles.stepCard}>
            <Text style={styles.stepLabel}>
              STEP {currentStepIndex + 1} OF {steps.length}
            </Text>
            <Text style={styles.stepText}>{currentStep.text}</Text>

            {/* Ingredient tap chip */}
            {currentStep.next_ingredient && (
              <TouchableOpacity
                style={styles.ingredientChip}
                onPress={() => handleIngredientAdded(currentStep.next_ingredient!)}
                activeOpacity={0.75}
              >
                <Text style={styles.ingredientChipLabel}>Add</Text>
                <Text style={styles.ingredientChipName}>{currentStep.next_ingredient}</Text>
                <Text style={styles.ingredientChipTick}>✓</Text>
              </TouchableOpacity>
            )}

            {/* Visibility confidence badge */}
            {stepIsSafetySensitive && visibilityConfidence && (
              <View style={[
                styles.confidenceBadge,
                visibilityConfidence === 'high'   && styles.confidenceHigh,
                visibilityConfidence === 'medium' && styles.confidenceMed,
                visibilityConfidence === 'low'    && styles.confidenceLow,
              ]}>
                <Text style={styles.confidenceText}>
                  {visibilityConfidence === 'high'   && '👁 Interior visible — check for remaining pink'}
                  {visibilityConfidence === 'medium' && '👁 Partially visible — cut deeper to see clearly'}
                  {visibilityConfidence === 'low'    && "🔍 Can't see inside — cut into the thickest part"}
                </Text>
              </View>
            )}

            {/* High-risk badge */}
            {currentStep.is_high_risk && (
              <View style={styles.highRiskBadge}>
                <Text style={styles.highRiskText}>⚠ Watch closely</Text>
              </View>
            )}

            {/* View full step list */}
            {steps.length > 1 && (
              <TouchableOpacity
                style={styles.viewStepsBtn}
                onPress={() => setShowStepList(true)}
                activeOpacity={0.7}
              >
                <Text style={styles.viewStepsBtnText}>View full step list</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Loading */}
        {!sessionStarted && (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>{loadingMessage}</Text>
            <Text style={styles.loadingSub}>This can take up to 30 seconds on first start</Text>
          </View>
        )}

        {/* Chat bubbles */}
        {chatHistory.length > 0 && (
          <ScrollView
            ref={chatScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={{ gap: 6 }}
            showsVerticalScrollIndicator={false}
            pointerEvents="none"
          >
            {chatHistory.slice(-3).map((msg) => (
              <ChatBubble key={msg.id} msg={msg} />
            ))}
          </ScrollView>
        )}

        {/* Controls row */}
        {sessionStarted && steps.length > 0 && (
          <View style={styles.controlsRow}>
            <TouchableOpacity style={styles.finishBtn} onPress={handleEndSession} activeOpacity={0.8}>
              <Text style={styles.finishBtnText}>Finish</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* FIX-C3: Voice orb — state driven by mic handler + speaking handler */}
        <VoiceOrb state={voiceState} onPress={handleMicPress} />
      </View>

      {/* Mic indicator (audio level ring) */}
      {isMicActive && <MicIndicator audioLevel={audioLevel} />}

      {/* Full step list — read-only overview; the app still owns advancing. */}
      <Modal
        visible={showStepList}
        transparent
        animationType="slide"
        onRequestClose={() => setShowStepList(false)}
      >
        <View style={styles.stepListBackdrop}>
          <View style={styles.stepListSheet}>
            <View style={styles.stepListHeader}>
              <Text style={styles.stepListTitle}>Full recipe</Text>
              <TouchableOpacity onPress={() => setShowStepList(false)} activeOpacity={0.7} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Text style={styles.stepListClose}>Done</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.stepListScroll} contentContainerStyle={{ paddingBottom: 24 }}>
              {steps.map((st, i) => {
                const isCurrent = i === currentStepIndex;
                const isDone    = i < currentStepIndex;
                return (
                  <View
                    key={st.id ?? i}
                    style={[styles.stepListRow, isCurrent && styles.stepListRowCurrent]}
                  >
                    <Text style={[
                      styles.stepListNum,
                      isCurrent && styles.stepListNumCurrent,
                      isDone && styles.stepListNumDone,
                    ]}>
                      {isDone ? '✓' : i + 1}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[
                        styles.stepListText,
                        isCurrent && styles.stepListTextCurrent,
                        isDone && styles.stepListTextDone,
                      ]}>
                        {st.text}
                      </Text>
                      {st.next_ingredient && (
                        <Text style={styles.stepListIngredient}>Add: {st.next_ingredient}</Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root:  { flex: 1, backgroundColor: BG },
  noCam: { backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', padding: 24 },
  noCamText: { color: '#666', fontSize: 14, textAlign: 'center', lineHeight: 22 },

  // FIX-M3: two separate overlays — dark top + dark bottom, nothing in middle
  overlayTop: {
    position: 'absolute', top: 0, left: 0, right: 0, height: '45%',
    backgroundColor: 'rgba(14,15,18,0.75)',
  },
  overlayBottom: {
    position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%',
    backgroundColor: 'rgba(14,15,18,0.88)',
  },

  // Border pulses
  alertPulse:    { ...StyleSheet.absoluteFillObject, borderWidth: 3, borderColor: 'rgba(251,191,36,0.65)' },
  recoveryPulse: { ...StyleSheet.absoluteFillObject, borderWidth: 3, borderColor: 'rgba(249,115,22,0.55)' },

  // Top bar
  topBar:       { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 10, zIndex: 20 },
  topBackBtn:   { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(14,15,18,0.6)', borderWidth: 1, borderColor: GLASS_BD, alignItems: 'center', justifyContent: 'center' },
  topBackIcon:  { color: 'rgba(255,255,255,0.6)', fontSize: 18 },
  topRecipeName:{ flex: 1, textAlign: 'center', color: TEXT_DIM, fontSize: 13, fontWeight: '600', letterSpacing: 0.3 },
  timerPill:    { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: GLASS_BD, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  timerText:    { color: TEXT_DIM, fontSize: 12, fontWeight: '600' },

  // Progress
  progressWrap:    { position: 'absolute', top: Platform.OS === 'ios' ? 108 : 88, left: 16, right: 16, zIndex: 20 },
  progressTopRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  progressLabel:   { fontSize: 10, fontWeight: '700', color: 'rgba(255,138,61,0.65)', letterSpacing: 2.2 },
  dotsRow:         { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot:             { width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)' },
  dotDone:         { backgroundColor: 'rgba(255,138,61,0.5)' },
  dotCurrent:      { width: 14, height: 4, backgroundColor: ORANGE, borderRadius: 2 },
  progressTrack:   { height: 2.5, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' },
  progressFill:    { height: 2.5, backgroundColor: ORANGE, borderRadius: 2, shadowColor: ORANGE, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.9, shadowRadius: 8 },

  // Banners
  cameraBanner:     { position: 'absolute', top: Platform.OS === 'ios' ? 148 : 128, alignSelf: 'center', backgroundColor: 'rgba(20,20,20,0.85)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  cameraBannerText: { color: '#aaa', fontSize: 12, fontWeight: '500' },
  panBanner:        { position: 'absolute', top: Platform.OS === 'ios' ? 148 : 128, alignSelf: 'center', backgroundColor: ORANGE_BG, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: ORANGE_BD },
  panBannerText:    { color: ORANGE, fontSize: 12, fontWeight: '500' },

  // P0-3: reconnecting banner — neutral (not an alert), sits just under panBanner.
  reconnectingBanner:     { position: 'absolute', top: Platform.OS === 'ios' ? 184 : 164, alignSelf: 'center', backgroundColor: GLASS, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: GLASS_BD },
  reconnectingBannerText: { color: TEXT_DIM, fontSize: 12, fontWeight: '500' },

  // P2-4: mic-off banner — neutral, stacks below the reconnecting slot.
  micOffBanner:     { position: 'absolute', top: Platform.OS === 'ios' ? 220 : 200, alignSelf: 'center', backgroundColor: GLASS, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: GLASS_BD },
  micOffBannerText: { color: TEXT_DIM, fontSize: 12, fontWeight: '500' },

  // P1-4: guidance-limit banner — neutral, stacks below the mic-off slot.
  capBanner:        { position: 'absolute', top: Platform.OS === 'ios' ? 256 : 236, alignSelf: 'center', backgroundColor: GLASS, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: GLASS_BD },
  capBannerText:    { color: TEXT_DIM, fontSize: 12, fontWeight: '500' },

  // Quality note
  qualityNote:       { position: 'absolute', bottom: 420, left: 16, right: 16, backgroundColor: 'rgba(14,116,144,0.2)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(14,116,144,0.4)', flexDirection: 'row', alignItems: 'center' },
  qualityNoteText:   { flex: 1, color: '#67e8f9', fontSize: 13, lineHeight: 18 },
  qualityNoteDismiss:{ color: '#67e8f9', fontSize: 16, paddingLeft: 10 },

  // Cut open prompt
  cutOpenPrompt:  { position: 'absolute', bottom: 420, left: 16, right: 16, backgroundColor: 'rgba(25,10,0,0.92)', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: ORANGE_BD },
  cutOpenText:    { color: '#fed7aa', fontSize: 14, lineHeight: 20, marginBottom: 12 },
  cutOpenBtn:     { backgroundColor: ORANGE_D, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  cutOpenBtnText: { color: BG, fontWeight: '700', fontSize: 14 },

  // Bottom area
  bottomArea: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 14, paddingBottom: Platform.OS === 'ios' ? 34 : 20, gap: 8 },

  // AI sheet
  aiSheet:      { borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(16,18,24,0.94)', borderWidth: 1, borderColor: 'rgba(255,138,61,0.18)', shadowColor: ORANGE, shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 4 },
  aiSheetAccent:{ height: 1.5, backgroundColor: ORANGE, opacity: 0.5 },
  aiSheetBody:  { padding: 14 },
  aiSheetRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  aiSheetLeft:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  aiSheetLabel: { color: 'rgba(255,138,61,0.8)', fontSize: 10, fontWeight: '700', letterSpacing: 2.2 },
  aiSheetClose: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  aiSheetMsg:   { color: TEXT, fontSize: 16, fontWeight: '500', lineHeight: 24 },
  aiOrb:        { width: 22, height: 22, borderRadius: 11, backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: ORANGE_BD, alignItems: 'center', justifyContent: 'center' },

  // Step card
  stepCard:      { backgroundColor: GLASS, borderRadius: 18, borderWidth: 1, borderColor: GLASS_BD, paddingHorizontal: 16, paddingVertical: 14, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 14, elevation: 5 },
  stepLabel:     { fontSize: 10, color: 'rgba(255,138,61,0.6)', fontWeight: '700', letterSpacing: 1.8, marginBottom: 6 },
  stepText:      { color: TEXT, fontSize: 19, fontWeight: '800', lineHeight: 27 },
  // "View full step list" button (inside the step card)
  viewStepsBtn:     { marginTop: 12, alignSelf: 'flex-start', paddingVertical: 4 },
  viewStepsBtnText: { color: ORANGE, fontSize: 13, fontWeight: '700' },
  // Full step list modal
  stepListBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  stepListSheet:    { backgroundColor: '#15171C', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: GLASS_BD, maxHeight: '80%', paddingTop: 18 },
  stepListHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: GLASS_BD },
  stepListTitle:    { color: TEXT, fontSize: 18, fontWeight: '800' },
  stepListClose:    { color: ORANGE, fontSize: 15, fontWeight: '700' },
  stepListScroll:   { paddingHorizontal: 16, paddingTop: 8 },
  stepListRow:      { flexDirection: 'row', gap: 14, alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12 },
  stepListRowCurrent:{ backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: ORANGE_BD },
  stepListNum:      { width: 24, textAlign: 'center', color: TEXT_DIM, fontSize: 15, fontWeight: '800', marginTop: 1 },
  stepListNumCurrent:{ color: ORANGE },
  stepListNumDone:  { color: 'rgba(120,200,120,0.8)' },
  stepListText:     { color: 'rgba(245,241,234,0.82)', fontSize: 15, lineHeight: 22, fontWeight: '500' },
  stepListTextCurrent:{ color: TEXT, fontWeight: '800' },
  stepListTextDone: { color: TEXT_DIM, textDecorationLine: 'line-through' },
  stepListIngredient:{ color: ORANGE, fontSize: 12, fontWeight: '600', marginTop: 4 },
  ingredientChip:{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, alignSelf: 'flex-start', backgroundColor: ORANGE_BG, borderRadius: 20, paddingVertical: 7, paddingHorizontal: 14, borderWidth: 1, borderColor: ORANGE_BD },
  ingredientChipLabel:{ color: ORANGE, fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  ingredientChipName: { color: TEXT, fontSize: 13, fontWeight: '500' },
  ingredientChipTick: { color: ORANGE, fontSize: 14, fontWeight: '700' },
  confidenceBadge:{ marginTop: 10, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  confidenceHigh: { backgroundColor: 'rgba(16,43,26,0.9)' },
  confidenceMed:  { backgroundColor: 'rgba(26,26,0,0.9)' },
  confidenceLow:  { backgroundColor: 'rgba(26,16,16,0.9)' },
  confidenceText: { color: '#d1fae5', fontSize: 12, fontWeight: '500' },
  highRiskBadge:  { marginTop: 10, backgroundColor: '#3b1212', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  highRiskText:   { color: '#f87171', fontSize: 12, fontWeight: '600' },

  // Loading card
  loadingCard: { backgroundColor: GLASS, borderRadius: 18, borderWidth: 1, borderColor: GLASS_BD, padding: 18, alignItems: 'center' },
  loadingText: { color: TEXT_DIM, fontSize: 15, textAlign: 'center' },
  loadingSub:  { color: 'rgba(255,255,255,0.25)', fontSize: 12, marginTop: 6, textAlign: 'center' },

  // Chat
  chatScroll:     { maxHeight: 110 },
  bubbleWrap:     { flexDirection: 'row', marginBottom: 6 },
  bubbleWrapUser: { justifyContent: 'flex-end' },
  bubbleWrapAI:   { justifyContent: 'flex-start' },
  bubble:         { maxWidth: '85%', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22 },
  bubbleUser:     { backgroundColor: ORANGE, borderWidth: 0, shadowColor: ORANGE, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.28, shadowRadius: 8, elevation: 2 },
  bubbleAI:       { backgroundColor: 'rgba(20,20,28,0.82)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  bubbleText:     { fontSize: 13, fontWeight: '500', lineHeight: 19 },
  bubbleTextUser: { color: '#FFFFFF', fontWeight: '600' },
  bubbleTextAI:   { color: 'rgba(255,255,255,0.92)', fontWeight: '500' },

  // Controls
  controlsRow: { flexDirection: 'row', gap: 8 },
  finishBtn:   { flex: 1, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: GLASS_BD },
  finishBtnText: { color: TEXT_DIM, fontSize: 14, fontWeight: '600' },
  nextBtn:     { flex: 2, backgroundColor: ORANGE_D, borderRadius: 14, paddingVertical: 14, alignItems: 'center', shadowColor: ORANGE, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 8 },
  nextBtnText: { color: BG, fontSize: 14, fontWeight: '800' },

  // Voice orb
  voiceOrbWrap:  { alignItems: 'center', gap: 6, paddingTop: 2 },
  voiceLabel:    { fontSize: 10, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  voiceOrbTouch: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  orbRingOuter:  { position: 'absolute', width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,138,61,0.18)', shadowColor: ORANGE, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.2, shadowRadius: 10 },
  orbRingMid:    { position: 'absolute', width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,138,61,0.12)' },
  orbInner:      { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  orbInnerActive:{ backgroundColor: ORANGE_BG, borderColor: ORANGE_BD, shadowColor: ORANGE, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.45, shadowRadius: 18, elevation: 8 },
  micGlyph:      { fontSize: 22 },

  // Warm ambient radial glow at bottom — elliptical orange shape, pure visual
  warmAmbient:   { position: 'absolute', bottom: -50, left: -30, right: -30, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,138,61,0.05)' },
});