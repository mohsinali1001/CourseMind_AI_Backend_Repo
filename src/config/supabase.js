import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

// The backend is stateless: sessions are never stored or refreshed server-side.
const BASE_OPTIONS = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
};

/**
 * Admin client (service-role key). BYPASSES Row Level Security.
 * Use only for trusted admin operations (e.g. creating users, admin queries).
 * Never expose it to, or build it from, user input.
 */
export const supabaseAdmin = createClient(
  env.supabase.url,
  env.supabase.serviceRoleKey,
  BASE_OPTIONS
);

/**
 * Creates a NEW anonymous client on every call.
 * Used for sign-up / sign-in. A fresh instance is required because a client
 * keeps the session in memory after signing in, which would leak one user's
 * session into later requests if the instance were shared.
 */
export function createAnonClient() {
  return createClient(env.supabase.url, env.supabase.anonKey, BASE_OPTIONS);
}

/**
 * Creates a per-request client that acts AS the logged-in user.
 * The user's JWT is forwarded, so Postgres evaluates auth.uid() and
 * Row Level Security applies exactly as defined in the schema.
 */
export function createUserClient(accessToken) {
  return createClient(env.supabase.url, env.supabase.anonKey, {
    ...BASE_OPTIONS,
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}