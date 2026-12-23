import { AlertCircle, Cloud, CloudOff, RefreshCw, UploadCloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AppSyncState } from '../types/ledger';

interface SyncStatusBadgeProps {
  state: AppSyncState;
  onSyncNow?: () => void;
}

export function SyncStatusBadge({ state, onSyncNow }: SyncStatusBadgeProps) {
  const { t } = useTranslation();

  const label =
    state === 'syncing'
      ? t('sync.syncing')
      : state === 'failed'
        ? t('sync.failed')
        : state === 'pending'
          ? t('sync.pending')
          : state === 'offline'
            ? t('sync.offline')
            : t('sync.synced');

  const styleClass =
    state === 'failed'
      ? 'bg-[#B91C1C] text-white ring-1 ring-white/30'
      : state === 'pending'
        ? 'bg-[#F59E0B] text-[#292524]'
        : state === 'offline'
          ? 'bg-black/25 text-white'
          : 'bg-white/15 text-white hover:bg-white/25';

  const Icon =
    state === 'offline'
      ? CloudOff
      : state === 'failed'
        ? AlertCircle
        : state === 'syncing'
          ? RefreshCw
          : state === 'pending'
            ? UploadCloud
            : Cloud;

  return (
    <button
      type="button"
      onClick={onSyncNow}
      disabled={state === 'offline' || state === 'syncing'}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-2 text-xs font-bold transition active:scale-95 disabled:opacity-90 sm:px-2.5 sm:text-sm ${styleClass}`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
