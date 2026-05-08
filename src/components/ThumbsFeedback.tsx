// src/components/ThumbsFeedback.tsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface Props {
  onFeedback: (value: 'up' | 'down') => void;
}

export default function ThumbsFeedback({ onFeedback }: Props) {
  const [given, setGiven] = useState<'up' | 'down' | null>(null);

  const handle = (v: 'up' | 'down') => {
    setGiven(v);
    onFeedback(v);
  };

  if (given) {
    return (
      <View style={styles.container}>
        <Text style={styles.thanks}>
          {given === 'up' ? 'Glad it helped!' : 'Thanks — we\'ll improve.'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>How did ChefAI do?</Text>
      <View style={styles.row}>
        <TouchableOpacity style={styles.btn} onPress={() => handle('up')}>
          <Text style={styles.emoji}>👍</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={() => handle('down')}>
          <Text style={styles.emoji}>👎</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: 12 },
  label:     { color: '#888', fontSize: 13, marginBottom: 10 },
  row:       { flexDirection: 'row', gap: 16 },
  btn:       { padding: 10, backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222' },
  emoji:     { fontSize: 24 },
  thanks:    { color: '#34d399', fontSize: 14 },
});