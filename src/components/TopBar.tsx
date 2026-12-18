import { ArrowLeft, BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type AppLanguage } from '../i18n';
import type { AppSyncState } from '../types/ledger';
import { SyncStatusBadge } from './SyncStatusBadge';

interface TopBarProps {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  onLanguageChange: (lang: AppLanguage) => void;
  syncState?: AppSyncState;
  onSyncNow?: () => void;
}

export function TopBar({
  title,
  subtitle,
  showBack = false,
  onBack,
  onLanguageChange,
  syncState,
  onSyncNow
}: TopBarProps) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language as AppLanguage;

  return (
    <header
      className="sticky top-0 z-30 shadow-sm"
      style={{
        backgroundColor: '#0F766E',
        color: '#FFFFFF',
        paddingTop: 'env(safe-area-inset-top)'
      }}
    >
      <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {showBack && onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('actions.back')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition active:bg-white/25"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#292524] shadow-sm">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold leading-tight">
              {title ?? t('appName')}
            </h1>
            {!showBack && (
              <div className="mt-0.5 flex items-center gap-2">
                {subtitle && <p className="truncate text-[11px] text-white/80">{subtitle}</p>}
                {syncState && <SyncStatusBadge state={syncState} onSyncNow={onSyncNow} />}
              </div>
            )}
          </div>
        </div>

        {/* One-tap language switcher */}
        <div
          className="flex shrink-0 items-center rounded-xl bg-black/20 p-1"
          role="group"
          aria-label={t('settings.language')}
        >
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = currentLang === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => onLanguageChange(lang.code)}
                aria-label={lang.label}
                aria-pressed={active}
                className={`min-h-9 min-w-8 rounded-lg px-2 text-xs font-bold transition ${
                  active
                    ? 'bg-[#F59E0B] text-[#292524] shadow-sm'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                {lang.short}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
