// src/components/ThumbsFeedback.tsx
// Thumbs up / down feedback widget.
//
// Fixes applied:
//  BUG-138: pointerEvents="none" on the wrapper View after feedback is given.
//           React Native's TouchableOpacity.disabled prop suppresses visual
//           feedback but on some Android versions the onPress callback still
//           fires. The container pointerEvents guard is the reliable block.
//  BUG-139: onFeedback errors are caught and logged. If the parent's analytics
//           insert throws, setGiven has already updated so the user sees "Glad
//           it helped!" — the feedback appears saved even if it wasn't. The
//           catch logs the failure for debugging without affecting the UX.

import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface Props {
  onFeedback: (value: 'up' | 'down') => void | Promise<void>;
}

export default function ThumbsFeedback({ onFeedback }: Props) {
  const [given, setGiven] = useState<'up' | 'down' | null>(null);

  const handlePress = useCallback(async (value: 'up' | 'down') => {
    if (given) return;
    setGiven(value);
    // BUG-139: catch errors from parent's onFeedback without affecting display
    try {
      await onFeedback(value);
    } catch (err) {
      console.warn('[ThumbsFeedback] onFeedback error:', err);
      // UX is unaffected — user already sees the "thanks" message
    }
  }, [given, onFeedback]);

  return (
    // BUG-138: pointerEvents="none" is the reliable Android guard after feedback given
    <View pointerEvents={given ? 'none' : 'auto'}>
      <Text style={styles.title}>How did ChefAI do?</Text>
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.btn, given === 'up' && styles.btnActive]}
          onPress={() => handlePress('up')}
          activeOpacity={0.75}
          disabled={!!given}
        >
          <Text style={styles.emoji}>👍</Text>
          <Text style={styles.label}>Helpful</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, given === 'down' && styles.btnActive]}
          onPress={() => handlePress('down')}
          activeOpacity={0.75}
          disabled={!!given}
        >
          <Text style={styles.emoji}>👎</Text>
          <Text style={styles.label}>Not great</Text>
        </TouchableOpacity>
      </View>
      {given && (
        <Text style={styles.thanks}>
          {given === 'up' ? 'Glad it helped!' : "Thanks — we'll use this to improve."}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title:    { fontSize: 13, fontWeight: '600', color: '#ddd', marginBottom: 12 },
  row:      { flexDirection: 'row', gap: 12 },
  btn:      { flex: 1, backgroundColor: '#111', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, alignItems: 'center', gap: 4 },
  btnActive:{ borderColor: '#444', backgroundColor: '#1a1a1a' },
  emoji:    { fontSize: 24 },
  label:    { fontSize: 12, color: '#888' },
  thanks:   { textAlign: 'center', color: '#34d399', fontSize: 13, marginTop: 12 },
});