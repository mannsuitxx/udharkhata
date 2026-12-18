import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { AlertCircle, BookOpen, CheckCircle2, Mail, MailCheck, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type AppLanguage } from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { isRunningInsideApp } from '../utils/platform';

interface AuthPageProps {
  onLanguageChange: (lang: AppLanguage) => void;
  onOpenDownload: () => void;
}

export function AuthPage({ onLanguageChange, onOpenDownload }: AuthPageProps) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language as AppLanguage;

  const [email, setEmail] = useState('');
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [error, setError] = useState('');
  const [dbCheckTitle, setDbCheckTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;
    supabase
      .from('todos')
      .select('title')
      .limit(1)
      .then(({ data, error: queryErr }) => {
        if (!active || queryErr || !data || data.length === 0) return;
        setDbCheckTitle(String(data[0].title));
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    if (!isSupabaseConfigured || !supabase) {
      setError(t('auth.supabaseNotConfigured'));
      return;
    }

    setLoadingGoogle(true);
    try {
      const isNative = Capacitor.isNativePlatform();
      const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: isNative
            ? 'com.udhaarkhata.app://auth-callback'
            : window.location.origin,
          skipBrowserRedirect: isNative
        }
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setLoadingGoogle(false);
        return;
      }
      if (isNative && data?.url) {
        await Browser.open({ url: data.url });
        setLoadingGoogle(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
      setLoadingGoogle(false);
    }
  };

  const handleSendMagicLink = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isSupabaseConfigured || !supabase) {
      setError(t('auth.supabaseNotConfigured'));
      return;
    }

    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError(t('auth.invalidEmail'));
      return;
    }

    setLoadingEmail(true);
    try {
      const redirectUrl = Capacitor.isNativePlatform()
        ? 'com.udhaarkhata.app://auth-callback'
        : window.location.origin;
      const { error: mailErr } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo: redirectUrl
        }
      });
      if (mailErr) {
        setError(mailErr.message);
        return;
      }
      setEmailSentTo(trimmed);
    } finally {
      setLoadingEmail(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col justify-between p-4"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      {/* Top Language Bar */}
      <div className="mx-auto flex w-full max-w-md justify-end pt-1">
        <div
          className="flex items-center rounded-xl p-1"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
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
                aria-pressed={active}
                className="min-h-9 min-w-9 rounded-lg px-2 text-xs font-bold transition"
                style={{
                  backgroundColor: active ? '#0F766E' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-main)'
                }}
              >
                {lang.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Card */}
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0F766E] text-white shadow-md">
            <BookOpen className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-black">{t('appName')}</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {t('tagline')}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div
            className="mb-4 flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-semibold"
            style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t('auth.supabaseNotConfigured')}</span>
          </div>
        )}

        <div
          className="rounded-3xl p-5 shadow-md"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          {emailSentTo ? (
            <div className="space-y-4 py-2 text-center">
              <div
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--paid-bg)', color: 'var(--paid)' }}
              >
                <MailCheck className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold">{t('auth.checkEmailTitle')}</h2>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {t('auth.checkEmailDesc', { email: emailSentTo })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEmailSentTo(null);
                  setError('');
                }}
                className="min-h-12 w-full rounded-xl font-bold"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
              >
                {t('auth.tryDifferentEmail')}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-extrabold">{t('auth.loginTitle')}</h2>
                <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
                  {t('auth.loginSubtitle')}
                </p>
              </div>

              {/* Primary: Google Sign-In */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loadingGoogle || loadingEmail}
                className="flex min-h-13 w-full items-center justify-center gap-3 rounded-2xl border bg-white px-4 text-base font-bold text-[#292524] shadow-xs transition active:scale-98 disabled:opacity-60"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>
                  {loadingGoogle ? t('auth.redirectingGoogle') : t('auth.continueWithGoogle')}
                </span>
              </button>

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
                <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {t('auth.orDivider')}
                </span>
                <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
              </div>

              {/* Fallback: Email Magic Link */}
              <form onSubmit={handleSendMagicLink} className="space-y-3">
                <p className="text-sm font-bold">{t('auth.emailFallbackTitle')}</p>
                <div>
                  <label htmlFor="auth-email" className="sr-only">
                    {t('auth.emailLabel')}
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2"
                      style={{ color: 'var(--text-muted)' }}
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError('');
                      }}
                      placeholder={t('auth.emailPlaceholder')}
                      className="min-h-12 w-full rounded-xl border pr-3.5 pl-11 text-base"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-main)'
                      }}
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-sm font-bold" style={{ color: 'var(--due)' }}>
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loadingEmail || loadingGoogle}
                  className="min-h-12 w-full rounded-2xl text-base font-extrabold shadow-sm transition active:scale-98 disabled:opacity-60"
                  style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
                >
                  {loadingEmail ? t('auth.sendingLink') : t('auth.sendMagicLink')}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Footer note */}
      <div className="mx-auto max-w-md space-y-2.5 pb-2 text-center">
        {!isRunningInsideApp() && (
          <a
            href="/download"
            onClick={(e) => {
              e.preventDefault();
              onOpenDownload();
            }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold shadow-xs"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--primary)'
            }}
          >
            <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('download.linkLabel')}</span>
          </a>
        )}
        {dbCheckTitle && (
          <div
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
            style={{ backgroundColor: 'var(--paid-bg)', color: 'var(--paid)' }}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{dbCheckTitle}</span>
          </div>
        )}
        <div
          className="flex items-center justify-center gap-1.5 text-xs font-semibold"
          style={{ color: 'var(--text-muted)' }}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{t('auth.privateAccountNote')}</span>
        </div>
      </div>
    </div>
  );
}
