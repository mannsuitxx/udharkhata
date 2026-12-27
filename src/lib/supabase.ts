import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

export const platformRoute = location.pathname === '/admin' || location.pathname === '/admin/' ||
  (sessionStorage.getItem('uk-admin-return') === '1' && new URLSearchParams(location.search).has('code'));
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        ...(platformRoute ? { storageKey:'uk-platform', storage:sessionStorage, flowType:'pkce' as const } : {}),
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
