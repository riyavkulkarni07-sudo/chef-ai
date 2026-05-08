// src/services/supabase.ts
// Single Supabase client instance used by every file in the app.
// Import { supabase } from here — never create a second client.

import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import 'react-native-url-polyfill/auto';

// ─── Env guards ───────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL) throw new Error('Missing env: EXPO_PUBLIC_SUPABASE_URL');
if (!SUPABASE_ANON_KEY) throw new Error('Missing env: EXPO_PUBLIC_SUPABASE_ANON_KEY');

// ─── SecureStore adapter ──────────────────────────────────────────────────────
// Supabase uses AsyncStorage by default — we replace it with expo-secure-store
// so session tokens are encrypted at rest. Fixes the "never AsyncStorage for
// sensitive data" requirement from the security spec.
//
// SecureStore has a 2048-byte value limit. Supabase tokens can exceed this
// on some providers. The adapter chunks large values across multiple keys.

const CHUNK_SIZE = 1800; // bytes, safely under the 2048 limit

const SecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    const chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
    if (!chunkCount) {
      // No chunked value — try direct (for backwards compat and small values)
      return SecureStore.getItemAsync(key);
    }
    const count = parseInt(chunkCount, 10);
    const chunks: string[] = [];
    for (let i = 0; i < count; i++) {
      const chunk = await SecureStore.getItemAsync(`${key}_chunk_${i}`);
      if (chunk === null) return null;
      chunks.push(chunk);
    }
    return chunks.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (value.length <= CHUNK_SIZE) {
      // Small enough — store directly.
      // First clean up any old chunk keys from a previous larger value.
      const oldChunkCount = await SecureStore.getItemAsync(`${key}_chunks`).catch(() => null);
      if (oldChunkCount) {
        const count = parseInt(oldChunkCount, 10);
        await Promise.all([
          SecureStore.deleteItemAsync(`${key}_chunks`),
          ...Array.from({ length: count }, (_, i) =>
            SecureStore.deleteItemAsync(`${key}_chunk_${i}`)
          ),
        ]).catch(() => {});
      }
      await SecureStore.setItemAsync(key, value);
      return;
    }
    // Chunk the value
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    await SecureStore.setItemAsync(`${key}_chunks`, String(chunks.length));
    await Promise.all(
      chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}_chunk_${i}`, chunk))
    );
  },

  async removeItem(key: string): Promise<void> {
    const chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
    if (chunkCount) {
      const count = parseInt(chunkCount, 10);
      await Promise.all([
        SecureStore.deleteItemAsync(`${key}_chunks`),
        ...Array.from({ length: count }, (_, i) =>
          SecureStore.deleteItemAsync(`${key}_chunk_${i}`)
        ),
      ]);
    }
    await SecureStore.deleteItemAsync(key).catch(() => {});
  },
};

// ─── Client ───────────────────────────────────────────────────────────────────

// Cast is safe — we already threw above if either value is undefined.
export const supabase = createClient(SUPABASE_URL as string, SUPABASE_ANON_KEY as string, {
  auth: {
    storage: SecureStoreAdapter,
    autoRefreshToken: true,      // keeps JWT fresh — critical for long sessions
    persistSession: true,
    detectSessionInUrl: false,   // not a web app
  },
});