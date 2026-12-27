import { AlertCircle, Cloud, CloudOff, RefreshCw, UploadCloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AppSyncState } from '../types/ledger';

interface SyncStatusBadgeProps {
  state: AppSyncState;
  onSyncNow?: () => void;
}

export function SyncStatusBadge({ state, onSyncNow }: SyncStatusBadgeProps) {
  const { t } = useTranslation();

  const label = t('sync.' + state);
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
      aria-label={onSyncNow && state !== 'offline' && state !== 'syncing' ? label + ' · ' + t('settings.syncNow') : label}
      title={label}
      className="shop-sync" data-state={state}
    >
      <Icon
        className={`h-[18px] w-[18px] shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
