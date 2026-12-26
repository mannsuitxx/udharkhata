import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';

export function WebsiteUpdates() {
  const [ready, setReady] = useState(false);
  const { t } = useTranslation();
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
    let registration: ServiceWorkerRegistration | undefined;
    let disposed = false;
    const compare = () => {
      if (script) sw.controller?.postMessage({ type: 'CHECK_SHELL', script });
    };
    const receive = (event: MessageEvent) => {
      if (event.source === sw.controller && event.data?.type === 'SHELL_STATUS')
        setReady(!event.data.current);
    };
    const check = () => {
      if (!document.hidden && navigator.onLine) {
        compare();
        void registration?.update().catch(() => {});
      }
    };
    const missingChunk = (event: Event) => {
      if (navigator.onLine) {
        event.preventDefault();
        setReady(true);
        void registration?.update().catch(() => {});
      }
    };
    sw.addEventListener('controllerchange', compare);
    sw.addEventListener('message', receive);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('vite:preloadError', missingChunk);
    // A previous CDN policy retained /sw.js after HTML was already updated.
    // Keep the root scope while giving each bundle a fresh worker URL.
    const release = script ? new URL(script).pathname.split('/').pop() : 'web';
    const worker = '/sw.js?release=' + encodeURIComponent(release || 'web');
    void sw.register(worker, {scope: '/', updateViaCache: 'none', type: 'module'}).then(reg => {
      if (disposed) return;
      registration = reg;
      compare();
    }).catch(() => {});
    const timer = window.setInterval(check, 5 * 60 * 1000);
    return () => {
      disposed = true;
      clearInterval(timer);
      sw.removeEventListener('controllerchange', compare);
      sw.removeEventListener('message', receive);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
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
