// app/(app)/cooking-session.tsx
// Main cooking screen. Orchestrates all engines for a full cooking session.
//
// Bug fixes applied:
//  - customRecipe read from store and injected into session_start payload
//  - rollbackTimerRef as useRef (never plain let — resets on re-render)
//  - currentStepIndexRef as useRef (no stale closure in trigger handler)
//  - sessionHistoryRef populated after every call, frame_base64 stripped
//  - needsConfirmationUsedRef tracked and passed in every payload
//  - greeting spoken BEFORE first step instruction (order fix)
//  - recipe_steps[0] guarded against empty array from Claude
//  - all engines in useRef (no recreation on re-render)
//  - sessionTokenRef refreshed via onAuthStateChange
//  - TriggerEngine.getInstance().reset() as very first line
//  - scheduleRecheck cancellable via clearRechecks() on teardown
//  - navigation to nutrition-summary passes all 7 required params
//  - try_start_session RPC used atomically
//  - AppState listener stops engines when app backgrounds

import React, {
  useEffect, useRef, useState, useCallback,
} from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  AppState, AppStateStatus, Alert, Platform,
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
import { PresenceDetector } from '../../src/engine/PresenceDetector';
import { VoiceEngine } from '../../src/engine/VoiceEngine';
import { TTSService } from '../../src/services/tts';
import { callChefAI } from '../../src/services/api';
import { logEvent } from '../../src/services/analytics';
import StandbyOverlay from '../../src/components/StandbyOverlay';
import MicIndicator from '../../src/components/MicIndicator';
import EmergencyOverlay from '../../src/components/EmergencyOverlay';
import StepProgress from '../../src/components/StepProgress';
import type { RecipeStep } from '../../src/types';

// ─── Component ────────────────────────────────────────────────────────────────

export default function CookingSessionScreen() {
  const router = useRouter();
  const device = useCameraDevice('back');
  const { profile } = useUserStore();
  const sessionStore = useSessionStore();

  // ── UI state ────────────────────────────────────────────────────────────────
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isInStandby, setIsInStandby] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [emergencyText, setEmergencyText] = useState('');
  const [cameraPermission, setCameraPermission] = useState<boolean | null>(null);
  const [sessionStarted, setSessionStarted] = useState(false);

  // ── Stable refs — never cause re-renders, never stale in closures ───────────
  const currentStepIndexRef   = useRef(0);
  const sessionTokenRef       = useRef('');
  const sessionIdRef          = useRef('');
  const rollbackTimerRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionHistoryRef     = useRef<{ role: string; content: string }[]>([]);
  const needsConfirmationUsedRef = useRef(false);
  const sessionStartTimeRef   = useRef<number>(0);
  const stepsCompletedRef     = useRef(0);
  const appStateRef           = useRef<AppStateStatus>(AppState.currentState);
  const cameraRef             = useRef<Camera>(null);

  // ── Engine refs — one instance per session, never recreated ─────────────────
  const ttsServiceRef         = useRef(new TTSService());
  const frameAnalyserRef      = useRef(new FrameAnalyser());
  const timerEngineRef        = useRef(new TimerEngine());
  const presenceDetectorRef   = useRef(new PresenceDetector());
  const voiceEngineRef        = useRef(new VoiceEngine());

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  // Append to session history — strip frame_base64 to keep size small
  const appendHistory = useCallback((
    payload: Record<string, unknown>,
    response: Record<string, unknown>
  ) => {
    const { frame_base64, ...payloadWithoutFrame } = payload as any;
    sessionHistoryRef.current.push(
      { role: 'user',      content: JSON.stringify(payloadWithoutFrame) },
      { role: 'assistant', content: JSON.stringify(response) }
    );
    // Cap at last 12 entries (6 turns)
    if (sessionHistoryRef.current.length > 12) {
      sessionHistoryRef.current = sessionHistoryRef.current.slice(-12);
    }
  }, []);

  // Build every API payload — single source of truth
  const buildPayload = useCallback((
    triggerType: string,
    extras: Partial<{
      frame_base64: string | null;
      transcript: string | null;
      urgency: string | null;
      stream: boolean;
    }> = {}
  ): Record<string, unknown> => {
    const steps = useSessionStore.getState().recipeSteps;
    return {
      trigger_type:            triggerType,
      frame_base64:            extras.frame_base64 ?? null,
      transcript:              extras.transcript ?? null,
      session_id:              sessionIdRef.current,
      session_history:         sessionHistoryRef.current,
      recipe_steps:            steps,
      step_index:              currentStepIndexRef.current,
      ingredients_manifest:    useSessionStore.getState().substitutionNote ?? null,
      talkativeness:           profile?.talkativeness ?? 'balanced',
      needs_confirmation_used: needsConfirmationUsedRef.current,
      stream:                  extras.stream ?? false,
      urgency:                 extras.urgency ?? null,
      servings:                useSessionStore.getState().servings ?? 1,
    };
  }, [profile]);

  // ─── handleChefResponse — processes every AI response ───────────────────────

  const handleChefResponse = useCallback((
    response: Record<string, unknown>,
    triggerType: string
  ) => {
    // Emergency — show overlay, speak immediately, bypass everything
    if (response.emergency === true) {
      const msg = typeof response.response === 'string' && response.response
        ? response.response
        : 'Turn the heat down right now.';
      setIsEmergency(true);
      setEmergencyText(msg);
      ttsServiceRef.current.speakEmergency(msg);
      return;
    }

    // session_start — store steps, speak greeting first, then start first step
    // Guard on triggerType: if Claude hallucinate-returns recipe_steps on another
    // trigger, we must not restart the timer or speak the greeting mid-session.
    if (Array.isArray(response.recipe_steps) && triggerType === 'session_start') {
      // Cancel rollback — session started successfully
      if (rollbackTimerRef.current) {
        clearTimeout(rollbackTimerRef.current);
        rollbackTimerRef.current = null;
      }

      if (response.recipe_steps.length === 0) {
        console.error('Claude returned empty recipe_steps — aborting session');
        Alert.alert(
          'Could not load recipe',
          'ChefAI could not generate the recipe steps. Please try again.',
          [{ text: 'Go back', onPress: () => router.back() }]
        );
        return;
      }

      useSessionStore.getState().setRecipeSteps(
        response.recipe_steps as RecipeStep[]
      );
      setSessionStarted(true);

      // Greeting FIRST (if any), then first step — order matters
      if (typeof response.response === 'string' && response.response.length > 0) {
        ttsServiceRef.current.speak(response.response);
      }

      timerEngineRef.current.startStep(
        response.recipe_steps[0] as RecipeStep,
        (text: string) => ttsServiceRef.current.speak(text)
      );
      return;
    }

    // All other triggers — speak response if any
    if (typeof response.response === 'string' && response.response.length > 0) {
      ttsServiceRef.current.speak(response.response);
    }

    // needs_confirmation — enforce once-per-recipe cap
    if (response.needs_confirmation === true && !needsConfirmationUsedRef.current) {
      needsConfirmationUsedRef.current = true;
      // Speak the confirmation request — Claude's response field handles wording
    }

    // Step advancement
    if (response.proceed_to_next === true) {
      const steps = useSessionStore.getState().recipeSteps;
      const nextIndex = currentStepIndexRef.current + 1;
      const nextStep = steps[nextIndex];

      TriggerEngine.getInstance().handleProceed(
        nextStep,
        timerEngineRef.current,
        (text: string) => ttsServiceRef.current.speak(text),
        handleRecipeComplete
      );

      currentStepIndexRef.current = nextIndex;
      setCurrentStepIndex(nextIndex);
      stepsCompletedRef.current = nextIndex;
    }

    // Dynamic recheck
    if (response.recheck_in_seconds && typeof response.recheck_in_seconds === 'number') {
      TriggerEngine.getInstance().scheduleRecheck(
        response.recheck_in_seconds,
        'step_transition_check',
        frameAnalyserRef.current
      );
    }

    // Ingredient confirmation
    if (response.entry_confirmed === true) {
      const steps = useSessionStore.getState().recipeSteps;
      const currentStep = steps[currentStepIndexRef.current];
      if (currentStep) {
        timerEngineRef.current.onIngredientConfirmed(
          currentStep,
          (text: string) => ttsServiceRef.current.speak(text)
        );
      }
    }
  }, [router]);

  // ─── Recipe complete ──────────────────────────────────────────────────────────

  const handleRecipeComplete = useCallback(() => {
    const durationMinutes = Math.round(
      (Date.now() - sessionStartTimeRef.current) / 60000
    );
    const steps = useSessionStore.getState().recipeSteps;
    const variant = useSessionStore.getState().selectedVariant;

    teardownSession();

    // Insert cooking history
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user || !variant) return;
      supabase.from('cooking_history').insert({
        user_id:      user.id,
        dish_id:      variant.dishId,
        variant_id:   variant.variantId,
        dish_name:    variant.label,
        variant_name: variant.region,
        session_id:   sessionIdRef.current,
      }).then(() => {});
    });

    logEvent('session_complete', {
      session_id:       sessionIdRef.current,
      dish:             variant?.label ?? 'custom',
      steps_completed:  stepsCompletedRef.current,
      duration_minutes: durationMinutes,
    });

    router.replace({
      pathname: '/(app)/nutrition-summary',
      params: {
        dish_name:        variant?.label ?? 'Your dish',
        variant_name:     variant?.region ?? '',
        duration_minutes: String(durationMinutes),
        steps_completed:  String(stepsCompletedRef.current),
        total_steps:      String(steps.length),
        session_id:       sessionIdRef.current,
        servings:         String(useSessionStore.getState().servings ?? 1),
      },
    });
  }, [router]);

  // ─── Teardown ─────────────────────────────────────────────────────────────────

  const teardownSession = useCallback(() => {
    TriggerEngine.getInstance().clearRechecks();
    timerEngineRef.current.clearAll();
    frameAnalyserRef.current.stop();
    presenceDetectorRef.current.stop();
    voiceEngineRef.current.stop();
    ttsServiceRef.current.clearCache();
    useSessionStore.getState().endSession();

    if (rollbackTimerRef.current) {
      clearTimeout(rollbackTimerRef.current);
      rollbackTimerRef.current = null;
    }
  }, []);

  // ─── Session start ────────────────────────────────────────────────────────────

  const startSession = useCallback(async () => {
    // MUST be first — clears all state from any previous session
    TriggerEngine.getInstance().reset();

    // Get current auth token
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.replace('/(auth)/login');
      return;
    }
    sessionTokenRef.current = session.access_token;

    // Generate session ID
    const sessionId = crypto.randomUUID();
    sessionIdRef.current = sessionId;
    sessionStartTimeRef.current = Date.now();
    stepsCompletedRef.current = 0;
    sessionHistoryRef.current = [];
    needsConfirmationUsedRef.current = false;
    currentStepIndexRef.current = 0;
    setCurrentStepIndex(0);

    // Atomic session counter check — never client-side read+write
    const { data: allowed, error: sessionErr } = await supabase.rpc(
      'try_start_session',
      { p_user_id: session.user.id }
    );

    if (sessionErr || !allowed) {
      router.replace('/(app)/paywall');
      return;
    }

    // Start rollback timer — if session_start AI response doesn't arrive in 30s,
    // decrement the session counter and go back
    rollbackTimerRef.current = setTimeout(async () => {
      console.warn('session_start timed out — rolling back session counter');
      await supabase.rpc('rollback_session', { p_user_id: session.user.id });
      Alert.alert(
        'Session failed to start',
        'ChefAI did not respond in time. Please try again.',
        [{ text: 'OK', onPress: () => router.back() }]
      );
    }, 30000);

    useSessionStore.getState().startSession(sessionId);

    // Request camera permission
    const camStatus = await Camera.requestCameraPermission();
    setCameraPermission(camStatus === 'granted');

    // Request mic permission
    const { status: micStatus } = await Audio.requestPermissionsAsync();

    // Initialise TTS first — other engines need it
    ttsServiceRef.current.init(TriggerEngine.getInstance(), sessionTokenRef.current);

    // Set trigger handler AFTER reset()
    TriggerEngine.getInstance().setHandler(async (event) => {
      const isUrgent = event.priority === 'emergency' ||
        (['colour_change', 'motion'].includes(event.type) && event.urgency === 'high');

      const payload = buildPayload(event.type, {
        frame_base64: event.frame ?? null,
        transcript:   event.transcript ?? null,
        urgency:      event.urgency ?? null,
        stream:       isUrgent,
      });

      const response = await callChefAI(payload, sessionTokenRef.current);
      if (!response) return;

      appendHistory(payload, response);
      handleChefResponse(response, event.type);
    });

    // Initialise engines
    presenceDetectorRef.current.setHandler((state) => {
      if (state === 'gone') {
        useSessionStore.getState().enterStandby();
        TriggerEngine.getInstance().setStandby(true);
        setIsInStandby(true);
      } else if (state === 'active') {
        useSessionStore.getState().exitStandby();
        TriggerEngine.getInstance().setStandby(false);
        setIsInStandby(false);
      }
    });
    presenceDetectorRef.current.start();

    // Camera-dependent engine init moved to useEffect([cameraPermission]).
    // cameraRef.current is null here — the Camera component hasn't rendered yet
    // because setCameraPermission() only schedules a re-render, it doesn't commit
    // one. frameAnalyser.init() and timerEngine.init() run after the Camera mounts.

    if (micStatus === 'granted') {
      voiceEngineRef.current.init(
        ttsServiceRef.current,
        presenceDetectorRef.current,
        sessionTokenRef.current
      );
      voiceEngineRef.current.setMicHandler((active) => setIsMicActive(active));
      voiceEngineRef.current.start();
    }

    // Build session_start payload — inject custom recipe OR selected variant
    const customRecipe  = useSessionStore.getState().customRecipe;
    const selectedVariant = useSessionStore.getState().selectedVariant;

    const sessionStartPayload: Record<string, unknown> = {
      trigger_type:            'session_start',
      frame_base64:            null,
      transcript:              null,
      session_id:              sessionId,
      session_history:         [],
      recipe_steps:            [],
      step_index:              0,
      talkativeness:           profile?.talkativeness ?? 'balanced',
      needs_confirmation_used: false,
      stream:                  false,
      urgency:                 null,
      servings:                useSessionStore.getState().servings ?? 1,
      ingredients_manifest:    useSessionStore.getState().substitutionNote ?? null,
    };

    if (customRecipe) {
      // Custom recipe path — inject title + source or raw text
      sessionStartPayload.custom_recipe = {
        title:      customRecipe.title,
        source_url: customRecipe.source_url ?? null,
        raw_text:   customRecipe.raw_text ?? null,
      };
      // Also add to context string so Claude sees it clearly
      sessionStartPayload.trigger_context =
        `Custom recipe: ${customRecipe.title}.` +
        (customRecipe.source_url
          ? ` Source: ${customRecipe.source_url}`
          : customRecipe.raw_text
          ? ` Recipe text provided.`
          : '');
    } else if (selectedVariant) {
      // Dish catalog path — inject variant context
      sessionStartPayload.dish_context = {
        dish:      selectedVariant.label,
        region:    selectedVariant.region,
        variant:   selectedVariant.variantId,
        style:     selectedVariant.difficulty,
      };
      sessionStartPayload.trigger_context =
        `dish: ${selectedVariant.label}, region: ${selectedVariant.region}, ` +
        `style: authentic regional, guide this dish in its authentic regional style`;
    }

    const response = await callChefAI(sessionStartPayload, sessionTokenRef.current);
    if (!response) {
      // rollbackTimer will fire in 30s — nothing more to do here
      console.error('session_start: no response from chef-ai');
      return;
    }

    appendHistory(sessionStartPayload, response);
    handleChefResponse(response, 'session_start');
  }, [profile, buildPayload, appendHistory, handleChefResponse, router]);

  // ─── Camera engine init — fires after Camera component renders ───────────────
  // This useEffect fires AFTER the render that shows the Camera (when
  // cameraPermission becomes true). By that point cameraRef.current is set.
  // This is the only safe place to call frameAnalyser.init() and timerEngine.init().

  useEffect(() => {
    if (cameraPermission !== true) return;
    if (!cameraRef.current) return;

    frameAnalyserRef.current.init(
      cameraRef.current as any,
      ttsServiceRef.current,
      TriggerEngine.getInstance(),
      presenceDetectorRef.current
    );

    timerEngineRef.current.init(
      cameraRef.current as any,
      frameAnalyserRef.current,
      ttsServiceRef.current
    );
  }, [cameraPermission]); // fires once when camera permission granted + camera rendered

  // ─── Mount / unmount ─────────────────────────────────────────────────────────

  useEffect(() => {
    // Token refresh — keep sessionToken and engines current
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (session?.access_token) {
          sessionTokenRef.current = session.access_token;
          ttsServiceRef.current.setToken(session.access_token);
          voiceEngineRef.current.setToken(session.access_token);
        }
      }
    );

    // AppState — stop engines when app backgrounds
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (
        appStateRef.current === 'active' &&
        nextState.match(/inactive|background/)
      ) {
        voiceEngineRef.current.stop();
        frameAnalyserRef.current.stop();
      } else if (
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active'
      ) {
        // Resume engines if session is still active
        if (useSessionStore.getState().isInSession) {
          voiceEngineRef.current.start();
          if (cameraRef.current) {
            frameAnalyserRef.current.init(
              cameraRef.current as any,
              ttsServiceRef.current,
              TriggerEngine.getInstance(),
              presenceDetectorRef.current
            );
          }
        }
      }
      appStateRef.current = nextState;
    });

    // Start the session
    startSession();

    return () => {
      teardownSession();
      authSub.unsubscribe();
      appStateSub.remove();
    };
  }, []); // empty deps — run once on mount

  // ─── Emergency dismiss ────────────────────────────────────────────────────────

  const dismissEmergency = useCallback(() => {
    setIsEmergency(false);
    setEmergencyText('');
  }, []);

  // ─── End session early ────────────────────────────────────────────────────────

  const handleEndSession = useCallback(() => {
    Alert.alert(
      'End session?',
      'This will stop the current cooking session.',
      [
        { text: 'Keep cooking', style: 'cancel' },
        {
          text: 'End session',
          style: 'destructive',
          onPress: () => {
            teardownSession();
            router.replace('/(app)/');
          },
        },
      ]
    );
  }, [teardownSession, router]);

  // ─── Render ───────────────────────────────────────────────────────────────────

  const steps = useSessionStore(s => s.recipeSteps);
  const currentStep = steps[currentStepIndex] ?? null;

  return (
    <View style={styles.container}>

      {/* Camera view */}
      {device && cameraPermission === true ? (
        <Camera
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={true}
          photo={true}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noCameraBackground]}>
          <Text style={styles.noCameraText}>
            {cameraPermission === false
              ? 'Camera access denied — cooking in voice + timer mode'
              : 'Starting camera...'}
          </Text>
        </View>
      )}

      {/* Dark overlay so UI is readable over camera */}
      <View style={styles.overlay} pointerEvents="none" />

      {/* Step progress */}
      {steps.length > 0 && (
        <View style={styles.stepProgressContainer}>
          <StepProgress
            steps={steps}
            currentIndex={currentStepIndex}
          />
        </View>
      )}

      {/* Current step text */}
      {currentStep && (
        <View style={styles.stepTextContainer}>
          <Text style={styles.stepLabel}>
            Step {currentStepIndex + 1} of {steps.length}
          </Text>
          <Text style={styles.stepText}>{currentStep.text}</Text>
          {currentStep.is_high_risk && (
            <View style={styles.highRiskBadge}>
              <Text style={styles.highRiskText}>⚠ Watch closely</Text>
            </View>
          )}
        </View>
      )}

      {/* Loading state — session not started yet */}
      {!sessionStarted && (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Starting session...</Text>
        </View>
      )}

      {/* Mic indicator */}
      {isMicActive && <MicIndicator />}

      {/* Standby overlay */}
      {isInStandby && (
        <StandbyOverlay currentStep={currentStep} />
      )}

      {/* Emergency overlay */}
      {isEmergency && (
        <EmergencyOverlay
          message={emergencyText}
          onDismiss={dismissEmergency}
        />
      )}

      {/* End session button */}
      <TouchableOpacity
        style={styles.endButton}
        onPress={handleEndSession}
      >
        <Text style={styles.endButtonText}>End</Text>
      </TouchableOpacity>

    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },

  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },

  noCameraBackground: {
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  noCameraText: {
    color: '#888',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },

  stepProgressContainer: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
  },

  stepTextContainer: {
    position: 'absolute',
    bottom: 120,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  stepLabel: {
    fontSize: 11,
    color: '#888',
    marginBottom: 6,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stepText: {
    fontSize: 16,
    color: '#fff',
    lineHeight: 24,
    fontWeight: '500',
  },
  highRiskBadge: {
    marginTop: 10,
    backgroundColor: '#3b1212',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  highRiskText: {
    color: '#f87171',
    fontSize: 12,
    fontWeight: '600',
  },

  loadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  loadingText: {
    color: '#aaa',
    fontSize: 16,
  },

  endButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 56 : 36,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  endButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
});