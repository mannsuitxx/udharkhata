import { OperatorCredit } from './Branding';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface SplashScreenProps {
  exiting?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function SplashScreen({
  exiting = false,
  errorMessage = null,
  onRetry
}: SplashScreenProps) {
  const { t } = useTranslation();
  const [showSlowLoading, setShowSlowLoading] = useState(false);

  useEffect(() => {
    if (errorMessage || exiting) {
      setShowSlowLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowSlowLoading(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [errorMessage, exiting]);

  return (
    <main
      role={errorMessage ? 'alert' : 'status'}
      aria-live="polite"
      className={`splash-backdrop fixed inset-0 z-50 flex min-h-screen items-center justify-center overflow-hidden px-6 ${
        exiting ? 'splash-backdrop-exiting' : ''
      }`}
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        {/* Animated Logo + Single Amber Ring Sweep */}
        <div
          className={`splash-tile relative mb-6 flex h-36 w-36 items-center justify-center ${
            exiting ? 'splash-tile-exiting' : ''
          }`}
        >
          {/* Outer amber ring */}
          <svg
            viewBox="0 0 144 144"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <circle
              cx="72"
              cy="72"
              r="67"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="2.5"
              opacity="0.4"
            />
            <circle
              cx="72"
              cy="72"
              r="67"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="4"
              strokeLinecap="round"
              pathLength={100}
              transform="rotate(-90 72 72)"
              className="splash-ring-sweep"
            />
          </svg>

          {/* Inline SVG Ledger Book + Pen-Stroke ₹ */}
          <svg
            viewBox="0 0 512 512"
            className="h-24 w-24 rounded-[1.4rem] shadow-xl"
            aria-hidden="true"
          >
            {/* Teal rounded tile */}
            <rect width="512" height="512" rx="112" fill="#0F766E" />

            {/* Book shadow */}
            <rect
              x="108"
              y="80"
              width="308"
              height="352"
              rx="40"
              fill="#0A544E"
              opacity="0.35"
              transform="translate(8,10)"
            />

            {/* Cream khata page */}
            <rect x="102" y="80" width="308" height="352" rx="40" fill="#FFF8EC" />

            {/* Subtle ruled ledger lines */}
            <line x1="176" y1="126" x2="378" y2="126" stroke="#E7DEC8" strokeWidth="6" strokeLinecap="round" />
            <line x1="176" y1="396" x2="378" y2="396" stroke="#E7DEC8" strokeWidth="6" strokeLinecap="round" />

            {/* Animated ₹ pen strokes */}
            <path
              d="M 222 162 L 344 162"
              fill="none"
              stroke="#0F766E"
              strokeWidth="24"
              strokeLinecap="round"
              pathLength={100}
              className="splash-stroke-1"
            />
            <path
              d="M 222 208 L 344 208"
              fill="none"
              stroke="#0F766E"
              strokeWidth="24"
              strokeLinecap="round"
              pathLength={100}
              className="splash-stroke-2"
            />
            <path
              d="M 254 162 C 296 162 308 188 308 208 C 308 242 276 262 224 262 L 316 332"
              fill="none"
              stroke="#0F766E"
              strokeWidth="24"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={100}
              className="splash-stroke-3"
            />

            {/* Underline drawn after ₹ */}
            <line
              x1="202"
              y1="364"
              x2="362"
              y2="364"
              stroke="#15803D"
              strokeWidth="22"
              strokeLinecap="round"
              pathLength={100}
              className="splash-stroke-line"
            />

            {/* Amber spine (stays anchored on left) */}
            <path d="M142 80h12v352h-12a40 40 0 0 1-40-40V120a40 40 0 0 1 40-40z" fill="#F59E0B" />
            <rect x="102" y="80" width="52" height="352" rx="20" fill="#F59E0B" />

            {/* Book cover that opens to reveal the page */}
            <g className="splash-cover">
              <rect x="136" y="80" width="274" height="352" rx="34" fill="#0B5B54" />
              <rect x="136" y="80" width="18" height="352" fill="#F59E0B" opacity="0.9" />
              <rect x="200" y="196" width="144" height="52" rx="14" fill="#F59E0B" opacity="0.22" />
            </g>
          </svg>
        </div>

        {/* App Name & Credit */}
        <h1
          className={`splash-title text-3xl font-extrabold tracking-tight ${
            exiting ? 'splash-text-exiting' : ''
          }`}
        >
          {t('appName')}
        </h1>
        <p
          className={`splash-credit mt-2 text-base font-semibold ${
            exiting ? 'splash-text-exiting' : ''
          }`}
          style={{ color: 'var(--text-muted)' }}
        >
          <OperatorCredit />
        </p>

        {/* Slow loading (>1.5s): one simple spinner + message */}
        {showSlowLoading && !errorMessage && !exiting && (
          <div className="mt-7 flex items-center gap-2.5" style={{ color: 'var(--text-muted)' }}>
            <span
              aria-hidden="true"
              className="splash-spinner inline-block h-5 w-5 rounded-full border-2 border-current border-t-transparent"
              style={{ color: 'var(--primary)' }}
            />
            <span className="text-base font-medium">{t('splash.loading')}</span>
          </div>
        )}

        {/* Startup error + retry button */}
        {errorMessage && (
          <div
            className="mt-7 w-full space-y-3 rounded-2xl p-4 text-center"
            style={{
              backgroundColor: 'var(--due-bg)',
              color: 'var(--due)',
              border: '1px solid color-mix(in srgb, var(--due) 35%, transparent)'
            }}
          >
            <div className="flex items-center justify-center gap-2 text-base font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-extrabold text-white transition active:scale-95"
                style={{ backgroundColor: 'var(--due-solid)' }}
              >
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                <span>{t('actions.retry')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
