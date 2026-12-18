import { Store } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type AppLanguage } from '../i18n';

interface ShopSetupPageProps {
  initialLanguage: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => Promise<void>;
  onSaveShop: (data: {
    shopName: string;
    ownerName: string;
    language: AppLanguage;
  }) => Promise<void>;
}

export function ShopSetupPage({
  initialLanguage,
  onLanguageChange,
  onSaveShop
}: ShopSetupPageProps) {
  const { t } = useTranslation();
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [language, setLanguage] = useState<AppLanguage>(initialLanguage);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !ownerName.trim()) {
      setError(t('shop.fieldsRequired'));
      return;
    }
    setSaving(true);
    try {
      await onSaveShop({
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        language
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-main)' }}
    >
      <div
        className="w-full max-w-md rounded-3xl p-5 shadow-md"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F766E] text-white">
            <Store className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-extrabold">{t('shop.setupTitle')}</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {t('shop.setupSubtitle')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="shop-name" className="mb-1.5 block text-sm font-bold">
              {t('shop.shopName')} *
            </label>
            <input
              id="shop-name"
              type="text"
              autoFocus
              value={shopName}
              onChange={(e) => {
                setShopName(e.target.value);
                setError('');
              }}
              placeholder={t('shop.shopNamePlaceholder')}
              className="min-h-12 w-full rounded-xl border px-3.5 text-base"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>

          <div>
            <label htmlFor="owner-name" className="mb-1.5 block text-sm font-bold">
              {t('shop.ownerName')} *
            </label>
            <input
              id="owner-name"
              type="text"
              value={ownerName}
              onChange={(e) => {
                setOwnerName(e.target.value);
                setError('');
              }}
              placeholder={t('shop.ownerNamePlaceholder')}
              className="min-h-12 w-full rounded-xl border px-3.5 text-base"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-bold">{t('settings.language')}</p>
            <div className="grid grid-cols-2 gap-2">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={async () => {
                      setLanguage(lang.code);
                      await onLanguageChange(lang.code);
                    }}
                    className="min-h-11 rounded-xl border px-3 text-sm font-bold"
                    style={{
                      backgroundColor: active ? 'var(--primary)' : 'var(--bg-app)',
                      borderColor: active ? 'var(--primary)' : 'var(--border-subtle)',
                      color: active ? 'var(--primary-text)' : 'var(--text-main)'
                    }}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="text-sm font-bold" style={{ color: 'var(--due)' }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="min-h-13 w-full rounded-2xl text-base font-extrabold shadow-sm disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          >
            {t('shop.startUsing')}
          </button>
        </form>
      </div>
    </div>
  );
}
