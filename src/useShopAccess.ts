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
      revision = 0;
    async function check() {
      if (!owner) return;
      const attempt = ++revision;
      try {
        if (!navigator.onLine) {
          set({ owner, status: localStorage.getItem(key) ? 'paused' : 'allowed' });
          return;
        }
        const { data, error } = await client.rpc('uk_access').abortSignal(AbortSignal.timeout(10000));
        if (stopped || attempt !== revision) return;
        if (error || data?.owner !== owner || typeof data.allowed !== 'boolean') throw Error();
        if (data.allowed) localStorage.removeItem(key);
        else localStorage.setItem(key, '1');
        set({ owner, status: data.allowed ? 'allowed' : 'paused' });
      } catch {
        if (!stopped && attempt === revision)
          set({ owner, status: localStorage.getItem(key) ? 'paused' : 'error' });
      }
    }
    const refresh = () => {
      if (!document.hidden) void check();
    };
    const reconnect = () => {
      set({ owner, status: localStorage.getItem(key) ? 'paused' : 'checking' });
      void check();
    };
    const block = (event: Event) => {
      if ((event as CustomEvent).detail === owner) {
        revision++;
        set({ owner, status: 'paused' });
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key === key && event.newValue) {
        revision++;
        set({ owner, status: 'paused' });
      }
    };
    void check();
    const timer = setInterval(refresh, 15000);
    window.addEventListener('online', reconnect);
    window.addEventListener('uk-paused', block);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('uk-paused', block);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [owner]);
  return state?.owner === owner ? state.status : 'checking';
}
