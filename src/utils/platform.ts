import { Capacitor } from '@capacitor/core';

/**
 * Returns true when running inside the Capacitor native APK, an Android WebView,
 * or an installed standalone PWA—so APK download prompts stay hidden inside the app.
 */
export function isRunningInsideApp(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  if (typeof window === 'undefined') return false;

  const w = window as unknown as {
    androidBridge?: unknown;
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (w.androidBridge) return true;
  if (w.Capacitor?.isNativePlatform?.()) return true;

  if (typeof navigator !== 'undefined' && /;\s*wv\)/i.test(navigator.userAgent)) {
    return true;
  }

  if (window.matchMedia?.('(display-mode: standalone)').matches) {
    return true;
  }

  return false;
}
