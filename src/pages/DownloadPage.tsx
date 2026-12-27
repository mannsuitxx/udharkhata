import { OperatorCredit } from '../components/Branding';
import { CheckCircle2, Download, Globe, Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TopBar } from '../components/TopBar';
import type { AppLanguage } from '../i18n';

interface DownloadPageProps {
  onLanguageChange: (lang: AppLanguage) => Promise<void>;
  onOpenWebApp: () => void;
}

export function DownloadPage({ onLanguageChange, onOpenWebApp }: DownloadPageProps) {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}>
      <TopBar
        title={t('download.pageTitle')}
        showBack
        onBack={onOpenWebApp}
        onLanguageChange={onLanguageChange}
      />

      <main className="mx-auto max-w-lg space-y-4 px-4 pt-5 pb-12">
        {/* Hero Download Card */}
        <section
          className="rounded-3xl p-6 text-center shadow-md"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="mx-auto mb-3 flex h-18 w-18 items-center justify-center rounded-2xl bg-[#0F766E] text-white shadow-md">
            <Smartphone className="h-9 w-9" aria-hidden="true" />
          </div>

          <h2 className="text-2xl font-black">{t('download.heading')}</h2>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t('download.subtitle')}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span
              className="rounded-full px-3 py-1 text-xs font-bold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
            >
              {t('download.version')}
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
              style={{ backgroundColor: 'var(--paid-bg)', color: 'var(--paid)' }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('download.autoUpdateNote')}</span>
            </span>
          </div>

          <a
            href="/downloads/udhaar-khata.apk"
            download="Udhaar-Khata.apk"
            className="mt-5 flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-[#F59E0B] px-5 text-lg font-extrabold text-[#292524] shadow-md transition active:scale-98"
          >
            <Download className="h-6 w-6 shrink-0" strokeWidth={2.5} aria-hidden="true" />
            <span>{t('download.button')}</span>
          </a>
        </section>

        {/* 3-Step Install Instructions */}
        <section
          className="space-y-3 rounded-3xl p-5 shadow-xs"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <h3 className="text-base font-extrabold">{t('download.stepsTitle')}</h3>

          <ol className="space-y-3">
            {[t('download.step1'), t('download.step2'), t('download.step3')].map((step, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                  style={{ backgroundColor: '#0F766E' }}
                >
                  {idx + 1}
                </span>
                <p className="pt-0.5 text-sm leading-relaxed" style={{ color: 'var(--text-main)' }}>
                  {step}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Web App / iPhone Fallback */}
        <section
          className="space-y-3 rounded-3xl p-5 shadow-xs"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h3 className="text-base font-extrabold">{t('download.webFallbackTitle')}</h3>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {t('download.webFallbackDesc')}
          </p>
          <button
            type="button"
            onClick={onOpenWebApp}
            className="min-h-12 w-full rounded-2xl text-sm font-extrabold"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          >
            {t('download.openWebApp')}
          </button>
        </section>
        <OperatorCredit />
      </main>
    </div>
  );
}
