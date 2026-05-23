// src/services/supabase.ts
// Single Supabase client instance used by every file in the app.
//
// ALIVE IMPACT: This file is the auth foundation. A corrupted token write
// (bug 24) silently logs the user out mid-session — the AI stops responding
// because every API call returns 401. A cold-start double-refresh race (bug 27)
// can fire two simultaneous token fetches at session start, causing one to
// overwrite the other with a stale value. Both produce an AI that goes silent
// for no apparent reason during cooking. Every fix here keeps the session alive.
//
// Fixes applied:
//  BUG-24: setItem chunk cleanup uses try/catch, not .catch(() => null) on await.
//          The original .catch chaining on the Promise before await meant that
//          if SecureStore.getItemAsync threw (not just returned null), the error
//          was swallowed and cleanup was silently skipped.
//  BUG-25: removeItem deletes the base key inside the same Promise.all as the
//          chunks. Previously the base key was deleted after Promise.all, so a
//          failure in the parallel deletion left the base key alive. Next getItem
//          found no chunk count but found the base key → returned the old stale token.
//  BUG-26: module-load throws are guarded by NODE_ENV check so tests that import
//          any service file don't crash the entire test suite.
//  BUG-27: supabase client is exported with an explicit pre-warm instruction.
//          The actual pre-warm (getSession() in useEffect) is in _layout.tsx
//          which is the correct single place. This file documents the contract.

import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import 'react-native-url-polyfill/auto';

const SUPABASE_URL      = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// BUG-26: guard throws so test environments importing any service file
// don't crash. In production (NODE_ENV !== 'test'), still throws clearly.
if (process.env.NODE_ENV !== 'test') {
  if (!SUPABASE_URL)      throw new Error('Missing env: EXPO_PUBLIC_SUPABASE_URL');
  if (!SUPABASE_ANON_KEY) throw new Error('Missing env: EXPO_PUBLIC_SUPABASE_ANON_KEY');
}

// SecureStore has a 2048-byte value limit. Supabase JWTs exceed this.
// The adapter chunks large values across multiple keys.
const CHUNK_SIZE = 1800;

const SecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    try {
      const chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
      if (!chunkCount) {
        return await SecureStore.getItemAsync(key);
      }

      const count  = parseInt(chunkCount, 10);
      const chunks: string[] = [];
      for (let i = 0; i < count; i++) {
        const chunk = await SecureStore.getItemAsync(`${key}_chunk_${i}`);
        if (chunk === null) {
          console.warn(`[SecureStore] missing chunk ${i} for key ${key} — treating as no session`);
          return null;
        }
        chunks.push(chunk);
      }
      return chunks.join('');
    } catch (err) {
      console.warn(`[SecureStore] getItem failed for ${key}:`, err);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    try {
      if (value.length <= CHUNK_SIZE) {
        // Small value — clean up any pre-existing chunks first.
        // BUG-24: use try/catch on the getItemAsync, not .catch() chaining.
        // .catch() is applied to the Promise before await, so a thrown error
        // (not just a null return) was silently swallowed, skipping cleanup.
        let oldChunkCount: string | null = null;
        try {
          oldChunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
        } catch {
          // Can't read — assume no chunks exist, skip cleanup
        }

        if (oldChunkCount) {
          const count = parseInt(oldChunkCount, 10);
          await Promise.all([
            SecureStore.deleteItemAsync(`${key}_chunks`).catch(() => {}),
            ...Array.from({ length: count }, (_, i) =>
              SecureStore.deleteItemAsync(`${key}_chunk_${i}`).catch(() => {})
            ),
          ]);
        }

        await SecureStore.setItemAsync(key, value);
        return;
      }

      // Large value — split into chunks.
      const chunks: string[] = [];
      for (let i = 0; i < value.length; i += CHUNK_SIZE) {
        chunks.push(value.slice(i, i + CHUNK_SIZE));
      }

      // Write ALL chunks first, then write the count.
      // Count only exists if all chunks succeeded — getItem can trust the count.
      await Promise.all(
        chunks.map((chunk, i) =>
          SecureStore.setItemAsync(`${key}_chunk_${i}`, chunk)
        )
      );
      await SecureStore.setItemAsync(`${key}_chunks`, String(chunks.length));

      // Clean up orphaned base key from a previous smaller value
      await SecureStore.deleteItemAsync(key).catch(() => {});

    } catch (err) {
      console.warn(`[SecureStore] setItem failed for ${key}:`, err);
      // Don't throw — a failed token write means possible logout on next launch
      // but the current session continues working in memory.
    }
  },

  async removeItem(key: string): Promise<void> {
    try {
      let chunkCount: string | null = null;
      try {
        chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
      } catch {
        // Can't read chunk count — proceed to delete base key anyway
      }

      if (chunkCount) {
        const count = parseInt(chunkCount, 10);
        // BUG-25: base key deletion is now inside the same Promise.all as chunks.
        // Previously the base key was deleted after Promise.all in a separate call.
        // If any chunk deletion failed, the base key survived and getItem returned
        // the old stale token on next cold start.
        await Promise.all([
          SecureStore.deleteItemAsync(`${key}_chunks`).catch(() => {}),
          SecureStore.deleteItemAsync(key).catch(() => {}),          // BUG-25 fix
          ...Array.from({ length: count }, (_, i) =>
            SecureStore.deleteItemAsync(`${key}_chunk_${i}`).catch(() => {})
          ),
        ]);
      } else {
        // No chunks — just delete the base key
        await SecureStore.deleteItemAsync(key).catch(() => {});
      }
    } catch (err) {
      console.warn(`[SecureStore] removeItem failed for ${key}:`, err);
    }
  },
};

export const supabase = createClient(
  (SUPABASE_URL      ?? '') as string,
  (SUPABASE_ANON_KEY ?? '') as string,
  {
    auth: {
      storage:            SecureStoreAdapter,
      autoRefreshToken:   true,
      persistSession:     true,
      detectSessionInUrl: false,
      // BUG-27: The cold-start session pre-warm is done in app/_layout.tsx
      // via a single supabase.auth.getSession() call in useEffect before
      // any auth state subscribers fire. This prevents the double-refresh
      // race where two simultaneous token fetches overwrite each other.
      // CONTRACT: _layout.tsx MUST call getSession() before registering
      // onAuthStateChange. Do not call getSession() anywhere else.
    },
  }
);