import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { adminStorage } from '../adminPasskey';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseKey) &&
  !supabaseUrl.includes('your-project-id.supabase.co') &&
  !supabaseKey.includes('your-supabase-anon-key') &&
  !supabaseKey.includes('your-supabase-publishable-key');

export const platformRoute =
  location.hostname === 'udharkhata-production.up.railway.app' ||
  (import.meta.env.DEV && location.pathname === '/admin');
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        ...(platformRoute
          ? { storageKey: 'uk-platform', storage: adminStorage, flowType: 'pkce' as const }
          : {}),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
