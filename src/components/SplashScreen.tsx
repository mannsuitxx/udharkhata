import { useTranslation } from 'react-i18next';

export function SplashScreen() {
  const { t } = useTranslation();

  return (
    <main
      role="status"
      aria-live="polite"
      className="flex min-h-screen items-center justify-center overflow-hidden px-6"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-7 flex h-36 w-36 items-center justify-center">
          <div
            aria-hidden="true"
            className="splash-ring absolute inset-0 rounded-full border-[3px]"
            style={{
              borderColor: 'var(--border-subtle)',
              borderTopColor: 'var(--primary)',
              borderRightColor: 'var(--accent)'
            }}
          />
          <div className="splash-logo-enter">
            <img
              src="/icons/icon.svg"
              alt=""
              className="splash-logo h-24 w-24 rounded-[1.4rem] shadow-xl"
            />
          </div>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight">{t('appName')}</h1>
        <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          {t('splash.developedBy')}
        </p>
        <p className="mt-8 text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
          {t('splash.loading')}
        </p>
        <div className="mt-3 flex gap-1.5" aria-hidden="true">
          <span className="splash-dot h-1.5 w-1.5 rounded-full" />
          <span className="splash-dot splash-dot-delay-1 h-1.5 w-1.5 rounded-full" />
          <span className="splash-dot splash-dot-delay-2 h-1.5 w-1.5 rounded-full" />
        </div>
        <div className="splash-progress-track mt-5" aria-hidden="true">
          <div className="splash-progress-indicator" />
        </div>
      </div>
    </main>
  );
}
