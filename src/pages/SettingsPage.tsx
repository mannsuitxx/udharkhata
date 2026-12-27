import { PayeeForm } from '../components/Upi';
import { nativeAndroid, authenticateBiometric } from '../utils/biometric';
import {
  Clock,
  Cloud,
  Download,
  FileSpreadsheet,
  Globe,
  Lock,
  LogOut,
  Mic,
  Moon,
  RefreshCw,
  ShieldOff,
  Store,
  Sun,
  Upload,
  Volume2,
  WifiOff
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PinSetupModal } from '../components/PinSetupModal';
import { SUPPORTED_LANGUAGES, type AppLanguage } from '../i18n';
import type { AppSettings, AppSyncState, BackupPayload, ShopProfile } from '../types/ledger';
import {
  buildCsvExport,
  downloadFile,
  getBackupFilename,
  validateBackupPayload
} from '../utils/backup';
import { getLanguageDisplayName } from '../voice/confirmation';
import {
  isSpeechSynthesisSupported,
  selectVoiceForLanguage,
  speakWithVoiceSelection,
  waitForVoices
} from '../voice/speak';

interface SettingsPageProps {
  onPayeeChange: (value?: AppSettings['upiPayee']) => Promise<void>;
  onBiometric: (value: boolean) => Promise<void>;
  onQrChange: (image?: string) => Promise<void>;
  settings: AppSettings;
  shop: ShopProfile;
  syncState: AppSyncState;
  hasPendingChanges: boolean;
  onSaveShopProfile: (data: { shopName: string; ownerName: string }) => Promise<void>;
  onLanguageChange: (lang: AppLanguage) => Promise<void>;
  onThemeChange: (theme: 'light' | 'dark') => Promise<void>;
  onOverdueDaysChange: (days: number) => Promise<void>;
  onSavePinHash: (pinHash: string | null) => Promise<void>;
  onSaveTtsSettings: (
    patch: Partial<Pick<AppSettings, 'ttsEnabled' | 'ttsSpeakBalance' | 'ttsRate' | 'ttsVolume'>>
  ) => Promise<void>;
  onSyncNow: () => Promise<boolean>;
  onExportBackup: () => Promise<BackupPayload>;
  onImportBackup: (payload: BackupPayload) => Promise<{ customers: number; transactions: number }>;
  onSignOut: () => Promise<void>;
}

const OVERDUE_PRESETS = [15, 30, 45, 60];

export function SettingsPage({
  onPayeeChange, onBiometric, onQrChange,
  settings,
  shop,
  syncState,
  hasPendingChanges,
  onSaveShopProfile,
  onLanguageChange,
  onThemeChange,
  onOverdueDaysChange,
  onSavePinHash,
  onSaveTtsSettings,
  onSyncNow,
  onExportBackup,
  onImportBackup,
  onSignOut
}: SettingsPageProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [shopName, setShopName] = useState(shop.shopName);
  const [ownerName, setOwnerName] = useState(shop.ownerName);

  useEffect(() => {
    setShopName(shop.shopName);
    setOwnerName(shop.ownerName);
  }, [shop.shopName, shop.ownerName]);

  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [hasNativeVoice, setHasNativeVoice] = useState<boolean>(true);
  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string>('');

  useEffect(() => {
    let active = true;
    waitForVoices(1500).then((voices) => {
      if (!active) return;
      const sel = selectVoiceForLanguage(settings.language, voices);
      setHasNativeVoice(sel.tier === 'exact' || sel.tier === 'family');
      setActiveVoiceLabel(
        sel.voice ? `${sel.voice.name} (${sel.voice.lang})` : ''
      );
    });
    return () => {
      active = false;
    };
  }, [settings.language]);

  const showToast = (text: string, isError = false) => {
    setFeedback({ text, isError });
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleSaveShop = async (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !ownerName.trim()) {
      showToast(t('shop.fieldsRequired'), true);
      return;
    }
    await onSaveShopProfile({ shopName: shopName.trim(), ownerName: ownerName.trim() });
    showToast(t('settings.shopSaved'));
  };

  const handleSyncClick = async () => {
    if (syncState === 'offline') {
      showToast(t('settings.syncOffline'), true);
      return;
    }
    const ok = await onSyncNow();
    if (ok) {
      showToast(t('settings.syncDone'));
    } else {
      showToast(t('settings.syncOffline'), true);
    }
  };

  const handleExportJson = async () => {
    const payload = await onExportBackup();
    downloadFile(
      JSON.stringify(payload, null, 2),
      getBackupFilename('json'),
      'application/json'
    );
  };

  const handleExportCsv = async () => {
    const payload = await onExportBackup();
    const csv = buildCsvExport(payload.customers, payload.transactions);
    downloadFile(csv, getBackupFilename('csv'), 'text/csv;charset=utf-8');
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const valid = validateBackupPayload(parsed);
      if (!valid) {
        showToast(t('settings.importError'), true);
        return;
      }
      setPendingImport(valid);
    } catch {
      showToast(t('settings.importError'), true);
    }
  };

  return (
    <div className="settings-view space-y-2 pb-28">
      <h2 className="px-1 text-lg font-extrabold">{t('settings.title')}</h2>

      {feedback && (
        <div
          role="status"
          className="rounded-2xl px-4 py-3 text-sm font-bold shadow-sm"
          style={{
            backgroundColor: feedback.isError ? 'var(--due-bg)' : 'var(--paid-bg)',
            color: feedback.isError ? 'var(--due)' : 'var(--paid)'
          }}
        >
          {feedback.text}
        </div>
      )}

      <details className="preferences"><summary>{t('settings.shopProfile')}</summary>
      {/* Shop Profile */}
      <section
        className="rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-3 flex items-center gap-2 font-bold">
          <Store className="h-5 w-5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>{t('settings.shopProfile')}</span>
        </div>
        <form onSubmit={handleSaveShop} className="space-y-3">
          <div>
            <label htmlFor="edit-shop-name" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {t('shop.shopName')}
            </label>
            <input
              id="edit-shop-name"
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              className="min-h-11 w-full rounded-xl border px-3 text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>
          <div>
            <label htmlFor="edit-owner-name" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {t('shop.ownerName')}
            </label>
            <input
              id="edit-owner-name"
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="min-h-11 w-full rounded-xl border px-3 text-sm font-semibold"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-main)'
              }}
            />
          </div>
          <button
            type="submit"
            className="min-h-11 w-full rounded-xl text-sm font-bold"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          >
            {t('actions.save')}
          </button>
        </form>
      </section>

      </details>
      <details className="preferences"><summary>{t('ledger.setup')}</summary>
      <section className="space-y-3 rounded-2xl p-4" style={{ background: 'var(--bg-card)' }}>
        <PayeeForm shopId={shop.id} payee={settings.upiPayee?.shopId === shop.id ? settings.upiPayee : undefined} save={onPayeeChange} />
        <label htmlFor="shop-qr" className="block font-bold">{t('collection.setup')}</label>
        <p className="text-sm">{t('collection.help')}</p>
        <input id="shop-qr" className="w-full text-sm" type="file" accept="image/png,image/jpeg"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2_000_000) throw new Error();
              const image = new Image();
              image.src = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              await image.decode();
              await onQrChange(image.src);
            } catch {
              showToast(t('collection.invalid'), true);
            }
          }} />
        {settings.upiQr?.shopId === shop.id && (
          <>
            <img src={settings.upiQr.image} alt={t('collection.setup')} className="mx-auto w-48" />
            <button className="min-h-12 font-bold" onClick={() => onQrChange()}>{t('collection.remove')}</button>
          </>
        )}
      </section>

      </details>
      {/* Cloud Sync */}
      <section
        className="flex items-center justify-between gap-3 rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <Cloud className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <div>
            <p className="font-bold">
              {syncState === 'offline'
                ? t('sync.offline')
                : syncState === 'pending'
                  ? t('sync.pending')
                  : syncState === 'syncing'
                    ? t('sync.syncing')
                    : t('sync.synced')}
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.offlineReady')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSyncClick}
          disabled={syncState === 'syncing'}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold disabled:opacity-60"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
        >
          <RefreshCw className={`h-4 w-4 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
          <span>{t('settings.syncNow')}</span>
        </button>
      </section>

      <details className="preferences"><summary>{t('settings.language')} · {t('settings.appearance')}</summary>
      {/* Language */}
      <section
        className="rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-3 flex items-center gap-2 font-bold">
          <Globe className="h-5 w-5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>{t('settings.language')}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = settings.language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => onLanguageChange(lang.code)}
                aria-pressed={active}
                className="min-h-12 rounded-xl border px-3 text-sm font-bold transition"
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
      </section>

      {/* Dark Mode */}
      <section
        className="flex items-center justify-between rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          {settings.theme === 'dark' ? (
            <Moon className="h-5 w-5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          ) : (
            <Sun className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          )}
          <div>
            <p className="font-bold">{t('settings.appearance')}</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('settings.appearanceDesc')}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.theme === 'dark'}
          aria-label={t('settings.appearance')}
          onClick={() => onThemeChange(settings.theme === 'dark' ? 'light' : 'dark')}
          className="relative h-8 w-14 rounded-full transition"
          style={{
            backgroundColor: settings.theme === 'dark' ? 'var(--primary)' : 'var(--border-subtle)'
          }}
        >
          <span
            className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
              settings.theme === 'dark' ? 'translate-x-7' : 'translate-x-1'
            }`}
          />
        </button>
      </section>

      </details>
      <details className="preferences"><summary>{t('tts.title')}</summary>
      {/* Spoken Replies (TTS) */}
      <section
        className="space-y-3.5 rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Volume2 className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <div>
              <p className="font-bold">{t('tts.title')}</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {t('tts.enabledDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.ttsEnabled ?? true}
            aria-label={t('tts.title')}
            onClick={() => onSaveTtsSettings({ ttsEnabled: !(settings.ttsEnabled ?? true) })}
            className="relative h-8 w-14 shrink-0 rounded-full transition"
            style={{
              backgroundColor:
                (settings.ttsEnabled ?? true) ? 'var(--primary)' : 'var(--border-subtle)'
            }}
          >
            <span
              className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                (settings.ttsEnabled ?? true) ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {(settings.ttsEnabled ?? true) && (
          <div className="space-y-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            {/* Speak total pending toggle */}
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{t('tts.speakBalance')}</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.ttsSpeakBalance ?? true}
                aria-label={t('tts.speakBalance')}
                onClick={() =>
                  onSaveTtsSettings({ ttsSpeakBalance: !(settings.ttsSpeakBalance ?? true) })
                }
                className="relative h-7 w-12 shrink-0 rounded-full transition"
                style={{
                  backgroundColor:
                    (settings.ttsSpeakBalance ?? true) ? 'var(--primary)' : 'var(--border-subtle)'
                }}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                    (settings.ttsSpeakBalance ?? true) ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Volume slider */}
            <div>
              <div className="mb-1 flex justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                <label htmlFor="tts-volume">{t('tts.volume')}</label>
                <span>{Math.round((settings.ttsVolume ?? 1) * 100)}%</span>
              </div>
              <input
                id="tts-volume"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={settings.ttsVolume ?? 1}
                onChange={(e) => onSaveTtsSettings({ ttsVolume: Number(e.target.value) })}
                className="h-9 w-full accent-[#0F766E]"
              />
            </div>

            {/* Speed slider */}
            <div>
              <div className="mb-1 flex justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                <label htmlFor="tts-rate">{t('tts.speed')}</label>
                <span>{(settings.ttsRate ?? 0.9).toFixed(2)}x</span>
              </div>
              <input
                id="tts-rate"
                type="range"
                min={0.7}
                max={1.2}
                step={0.05}
                value={settings.ttsRate ?? 0.9}
                onChange={(e) => onSaveTtsSettings({ ttsRate: Number(e.target.value) })}
                className="h-9 w-full accent-[#0F766E]"
              />
            </div>

            {/* Test voice button */}
            <button
              type="button"
              onClick={() => {
                void speakWithVoiceSelection(
                  settings.language,
                  (sel) => {
                    const usePhonetic =
                      settings.language !== 'en' &&
                      (sel.tier === 'fallback' || sel.tier === 'none');
                    return usePhonetic ? t('tts.testPhrasePhonetic') : t('tts.testPhrase');
                  },
                  {
                    rate: settings.ttsRate ?? 0.9,
                    volume: settings.ttsVolume ?? 1,
                    onError: (reason) => {
                      showToast(`Voice error: ${reason}`, true);
                    }
                  }
                );
              }}
              disabled={!isSpeechSynthesisSupported() || (settings.ttsVolume ?? 1) <= 0}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>{t('tts.testVoice')}</span>
            </button>

            {activeVoiceLabel && (
              <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Voice: {activeVoiceLabel}
              </p>
            )}

            {!hasNativeVoice && (
              <p
                className="rounded-xl px-3 py-2 text-xs font-semibold leading-relaxed"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--due)' }}
              >
                {t('tts.noVoiceWarning', { language: getLanguageDisplayName(settings.language) })}
              </p>
            )}
          </div>
        )}
      </section>

      </details>
      <details className="preferences"><summary>{t('settings.overdueThreshold')}</summary>
      {/* Overdue Alert Threshold */}
      <section
        className="rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-3 flex items-center gap-2 font-bold">
          <Clock className="h-5 w-5" style={{ color: 'var(--due)' }} aria-hidden="true" />
          <span>{t('settings.overdueThreshold')}</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {OVERDUE_PRESETS.map((days) => {
            const active = settings.overdueDays === days;
            return (
              <button
                key={days}
                type="button"
                onClick={() => onOverdueDaysChange(days)}
                aria-pressed={active}
                className="min-h-12 rounded-xl border px-2 text-xs font-bold transition"
                style={{
                  backgroundColor: active ? 'var(--due)' : 'var(--bg-app)',
                  borderColor: active ? 'var(--due)' : 'var(--border-subtle)',
                  color: active ? '#FFFFFF' : 'var(--text-main)'
                }}
              >
                {t('settings.days', { count: days })}
              </button>
            );
          })}
        </div>
      </section>

      </details>
      <details className="preferences"><summary>{t('settings.security')}</summary>
      {nativeAndroid && settings.pinHash && <label className="flex min-h-14 items-center justify-between rounded-xl p-4 font-bold" style={{ background: 'var(--bg-card)' }}>
        {t('tools.bio')}
        <input type="checkbox" checked={!!settings.biometric} className="size-6" onChange={async e => {
          const next = e.target.checked;
          if (next && !(await authenticateBiometric(t('tools.bio')))) return showToast(t('tools.failed'), true);
          await onBiometric(next);
        }} />
      </label>}
      {/* App PIN Lock (local only, never synced) */}
      <section
        className="rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <div className="mb-3 flex items-center gap-3">
          <Lock className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <div>
            <p className="font-bold">{t('settings.security')}</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {settings.pinHash ? t('settings.pinEnabled') : t('settings.pinDisabled')}
            </p>
          </div>
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => setPinSetupOpen(true)}
            className="min-h-12 flex-1 rounded-xl px-4 text-sm font-bold"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          >
            {settings.pinHash ? t('settings.changePin') : t('settings.setPin')}
          </button>

          {settings.pinHash && (
            <button
              type="button"
              onClick={async () => {
                await onSavePinHash(null);
                showToast(t('settings.pinRemoved'));
              }}
              className="flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-bold"
              style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
            >
              <ShieldOff className="h-4 w-4" aria-hidden="true" />
              <span>{t('settings.removePin')}</span>
            </button>
          )}
        </div>
      </section>

      </details>
      <details className="preferences"><summary>{t('settings.backup')}</summary>
      {/* Backup & Restore */}
      <section
        className="space-y-2.5 rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <p className="font-bold">{t('settings.backup')}</p>

        <p
          className="rounded-xl px-3 py-2 text-xs font-semibold leading-relaxed"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
        >
          {t('settings.backupReminder')}
        </p>

        <button
          type="button"
          onClick={handleExportJson}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          <span>{t('settings.exportJson')}</span>
        </button>

        <button
          type="button"
          onClick={handleExportCsv}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold"
          style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
        >
          <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
          <span>{t('settings.exportCsv')}</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-bold"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--primary)'
          }}
        >
          <Upload className="h-5 w-5" aria-hidden="true" />
          <span>{t('settings.importJson')}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />
      </section>


      </details>
      {/* Sign Out */}
      <section
        className="rounded-2xl p-4 shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={() => setConfirmSignOutOpen(true)}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold"
          style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
        >
          <LogOut className="h-5 w-5" aria-hidden="true" />
          <span>{t('settings.signOut')}</span>
        </button>
      </section>

      {/* Voice Support & Offline Guarantee */}
      <div
        className="space-y-1.5 rounded-2xl px-4 py-3 text-center text-xs font-semibold"
        style={{ color: 'var(--text-muted)' }}
      >
        <div className="flex items-center justify-center gap-2">
          <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('settings.voiceSupportNote')}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('settings.offlineReady')}</span>
        </div>
      </div>

      <PinSetupModal
        open={pinSetupOpen}
        onSavePinHash={async (hash) => {
          await onSavePinHash(hash);
          showToast(t('settings.pinSaved'));
        }}
        onClose={() => setPinSetupOpen(false)}
      />

      <ConfirmDialog
        open={confirmSignOutOpen}
        title={t('settings.signOut')}
        message={
          hasPendingChanges
            ? t('collection.syncFirst')
            : t('settings.signOutConfirm')
        }
        confirmLabel={t(hasPendingChanges ? 'settings.syncNow' : 'settings.signOut')}
        onConfirm={async () => {
          setConfirmSignOutOpen(false);
          if (hasPendingChanges) await handleSyncClick();
          else await onSignOut();
        }}
        onCancel={() => setConfirmSignOutOpen(false)}
      />

      <ConfirmDialog
        open={pendingImport !== null}
        title={t('settings.importJson')}
        message={pendingImport ? t('collection.preview', { customers: pendingImport.customers.length, entries: pendingImport.transactions.length }) + ' — ' + t('settings.importConfirm') : ''}
        confirmLabel={t('actions.confirm')}
        destructive={false}
        onConfirm={async () => {
          if (!pendingImport) return;
          await handleExportJson();
          const res = await onImportBackup(pendingImport);
          setPendingImport(null);
          showToast(
            t('settings.importSuccess', {
              customers: res.customers,
              transactions: res.transactions
            })
          );
        }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}
