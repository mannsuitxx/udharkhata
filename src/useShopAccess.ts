import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

type Status = 'paused' | 'allowed' | 'checking' | 'error';
export function useShopAccess(owner: string | null) {
  const [state, set] = useState<{ owner: string; status: Status }>();
  useEffect(() => {
    if (!owner || !supabase) return;
    const client = supabase,
      key = 'uk-paused-' + owner;
    let stopped = false,
      running = false;
    async function check() {
      if (running || !owner) return;
      running = true;
      try {
        if (!navigator.onLine) {
          set({ owner, status: localStorage.getItem(key) ? 'paused' : 'allowed' });
          return;
        }
        const { data, error } = await client.rpc('uk_access').abortSignal(AbortSignal.timeout(10000));
        if (stopped) return;
        if (error || data?.owner !== owner || typeof data.allowed !== 'boolean') throw Error();
        if (data.allowed) localStorage.removeItem(key);
        else localStorage.setItem(key, '1');
        set({ owner, status: data.allowed ? 'allowed' : 'paused' });
      } catch {
        if (!stopped) set({ owner, status: localStorage.getItem(key) ? 'paused' : 'error' });
      } finally {
        running = false;
      }
    }
    const refresh = () => {
      if (!document.hidden) void check();
    };
    void check();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [owner]);
  return state?.owner === owner ? state.status : 'checking';
}
