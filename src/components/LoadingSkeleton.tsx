import { useTranslation } from 'react-i18next';

export function CustomerListSkeleton() {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading customers">
      <div
        className="rounded-2xl p-3"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="skeleton-box h-4 w-28 rounded-md" />
        <div className="skeleton-box mt-2 h-7 w-40 rounded-lg" />
        <div className="mt-2.5 flex gap-3">
          <div className="skeleton-box h-4 w-28 rounded-md" />
          <div className="skeleton-box h-4 w-28 rounded-md" />
        </div>
      </div>

      <div className="skeleton-box h-12 w-full rounded-2xl" />
      <div className="flex gap-2">
        <div className="skeleton-box h-12 w-20 rounded-full" />
        <div className="skeleton-box h-12 w-24 rounded-full" />
        <div className="skeleton-box h-12 w-20 rounded-full" />
      </div>

      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl p-3"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="skeleton-box h-10 w-10 rounded-full" />
              <div className="space-y-1.5">
                <div className="skeleton-box h-4 w-32 rounded-md" />
                <div className="skeleton-box h-3.5 w-24 rounded-md" />
              </div>
            </div>
            <div className="skeleton-box h-6 w-20 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AppAuthSkeleton() {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('splash.loading')}
      className="min-h-screen"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      <div className="h-15 w-full" style={{ backgroundColor: '#0F766E' }} />
      <div className="mx-auto max-w-lg px-3 pt-3">
        <CustomerListSkeleton />
      </div>
    </div>
  );
}
