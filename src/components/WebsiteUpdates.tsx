import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';

export function WebsiteUpdates() {
  const [ready, setReady] = useState(false);
  const { t } = useTranslation();
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const script = document.querySelector<HTMLScriptElement>('script[type="module"][src^="/assets/index-"]')?.src;
    if (!script) return;
    const current = new URL(script).pathname;
    const sw = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let disposed = false;
    let checking = false;
    let reloading = false;
    let pending = false;
    let lastCheck = 0;
    const changed = new Set<Element>();
    const recordEdit = (event: Event) => {
      if (event.target instanceof Element) changed.add(event.target);
    };
    const busy = () => {
      for (const field of changed) {
        if (!field.isConnected || (field instanceof HTMLInputElement && !field.value)) changed.delete(field);
      }
      return changed.size > 0 || !!document.querySelector(
        '[data-draft="true"], [role="dialog"], [aria-modal="true"], [aria-busy="true"], input:focus, textarea:focus, [contenteditable="true"]:focus'
      ) || /[?#&](code|access_token|token_hash)=/.test(location.href);
    };
    const apply = () => {
      if (!pending || disposed || reloading || document.hidden || !navigator.onLine) return;
      if (busy()) {
        setReady(true);
        return;
      }
      // A temporarily out-of-step CDN must never cause a reload loop.
      try {
        const key = 'khata:last-auto-refresh';
        if (Date.now() - Number(sessionStorage.getItem(key)) < 60000) {
          setReady(true);
          return;
        }
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        setReady(true);
        return;
      }
      reloading = true;
      location.reload();
    };
    const check = async () => {
      if (disposed || checking || document.hidden || !navigator.onLine) return;
      checking = true;
      lastCheck = Date.now();
      try {
        // An independent, uncached check also works with an older controlling worker.
        const response = await fetch('/version.json?t=' + lastCheck, {
          cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) return;
        const { entry } = await response.json();
        if (disposed || typeof entry !== 'string' || !/^\/assets\/index-[\w-]+\.js$/.test(entry)) return;
        pending = entry !== current;
        if (!pending) setReady(false);
        apply();
      } catch { /* An offline shop can keep using the installed release. */ }
      finally { checking = false; }
    };
    const resume = () => {
      if (document.hidden || !navigator.onLine) return;
      void check();
      void registration?.update().catch(() => {});
    };
    const focus = () => { if (Date.now() - lastCheck > 10000) resume(); };
    const missingChunk = (event: Event) => {
      if (navigator.onLine) {
        event.preventDefault();
        setReady(true);
        resume();
      }
    };
    document.addEventListener('input', recordEdit);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('focus', focus);
    window.addEventListener('online', resume);
    window.addEventListener('vite:preloadError', missingChunk);
    sw?.addEventListener('controllerchange', check);
    const worker = '/sw.js?release=' + encodeURIComponent(current.split('/').pop()!);
    void sw?.register(worker, {scope: '/', updateViaCache: 'none', type: 'module'}).then(reg => {
      if (!disposed) registration = reg;
    }).catch(() => {});
    void check();
    const timer = window.setInterval(resume, 5 * 60 * 1000);
    const retry = window.setInterval(() => { if (pending) apply(); }, 2500);
    return () => {
      disposed = true;
      clearInterval(timer);
      clearInterval(retry);
      sw?.removeEventListener('controllerchange', check);
      document.removeEventListener('input', recordEdit);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
      window.removeEventListener('focus', focus);
      window.removeEventListener('online', resume);
      window.removeEventListener('vite:preloadError', missingChunk);
    };
  }, []);
  if (!ready) return null;
  return <aside role="status" className="fixed inset-x-3 top-3 z-40 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-slate-900 p-3 text-sm text-white shadow-lg">
    <span className="flex-1">{t('ledger.update')}</span>
    <button className="flex min-h-11 items-center gap-2 rounded-lg bg-white px-3 font-bold text-teal-900"
      onClick={() => location.reload()}><RefreshCw size={16}/>{t('ledger.refresh')}</button>
  </aside>;
}
