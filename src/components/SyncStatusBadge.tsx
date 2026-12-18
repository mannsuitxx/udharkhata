import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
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
      : state === 'pending'
        ? t('sync.pending')
        : state === 'offline'
          ? t('sync.offline')
          : t('sync.synced');

  const bgClass =
    state === 'offline'
      ? 'bg-white/15 text-white/90'
      : state === 'pending'
        ? 'bg-[#F59E0B] text-[#292524]'
        : 'bg-white/20 text-white';

  return (
    <button
      type="button"
      onClick={onSyncNow}
      disabled={state === 'offline' || state === 'syncing'}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition active:scale-95 disabled:opacity-90 ${bgClass}`}
    >
      {state === 'offline' ? (
        <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : state === 'syncing' ? (
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
      ) : state === 'pending' ? (
        <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}
