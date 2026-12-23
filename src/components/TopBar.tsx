import { ArrowLeft, BookOpen, Check, ChevronDown, Globe } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
  const currentLang = (i18n.language as AppLanguage) || 'gu';
  const currentLangInfo =
    SUPPORTED_LANGUAGES.find((l) => l.code === currentLang) ?? SUPPORTED_LANGUAGES[0];

  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen]);

  return (
    <header
      className="sticky top-0 z-30 shadow-sm"
      style={{
        backgroundColor: '#0F766E',
        color: '#FFFFFF',
        paddingTop: 'env(safe-area-inset-top)'
      }}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 md:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {showBack && onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('actions.back')}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition active:bg-white/25"
            >
              <ArrowLeft className="h-6 w-6" />
            </button>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#292524] shadow-sm">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-extrabold leading-tight sm:text-lg">
              {title ?? t('appName')}
            </h1>
            {!showBack && subtitle && (
              <p className="truncate text-sm font-medium text-white/90 leading-tight">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!showBack && syncState && (
            <SyncStatusBadge state={syncState} onSyncNow={onSyncNow} />
          )}

          {/* Single compact language selector button */}
          <div className="relative" ref={menuContainerRef}>
            <button
              type="button"
              onClick={() => setLangMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={langMenuOpen}
              aria-label={`${t('settings.language')}: ${currentLangInfo.label}`}
              className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-xl bg-[#F59E0B] px-2 text-sm font-extrabold text-[#292524] shadow-sm transition active:scale-95 sm:px-2.5"
            >
              <Globe className="hidden h-4 w-4 shrink-0 sm:inline" aria-hidden="true" />
              <span>{currentLangInfo.short}</span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            {langMenuOpen && (
              <div
                role="menu"
                aria-label={t('settings.language')}
                className="absolute right-0 mt-2 w-44 overflow-hidden rounded-2xl p-1.5 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  border: '1px solid var(--border-subtle)'
                }}
              >
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = currentLang === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        setLangMenuOpen(false);
                        onLanguageChange(lang.code);
                      }}
                      className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-base font-bold transition"
                      style={{
                        backgroundColor: active ? 'var(--bg-subtle)' : 'transparent',
                        color: active ? 'var(--primary)' : 'var(--text-main)'
                      }}
                    >
                      <span>{lang.label}</span>
                      {active && <Check className="h-5 w-5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
