// src/components/AlertCard.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

interface Props {
  type: 'warning' | 'danger' | 'info';
  message: string;
}

export default function AlertCard({ type, message }: Props) {
  return (
    <View style={[styles.card, styles[type]]}>
      <Text style={[styles.text, styles[`${type}Text` as keyof typeof styles]]}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card:        { borderRadius: 10, padding: 12, marginVertical: 6, borderWidth: 1 },
  warning:     { backgroundColor: '#1a1200', borderColor: '#3a2800' },
  danger:      { backgroundColor: '#1a0000', borderColor: '#3a0000' },
  info:        { backgroundColor: '#001a2d', borderColor: '#0a3050' },
  text:        { fontSize: 13, lineHeight: 20 },
  warningText: { color: '#fbbf24' },
  dangerText:  { color: '#f87171' },
  infoText:    { color: '#60a5fa' },
} as any);