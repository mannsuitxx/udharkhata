import { AlertTriangle, ArrowDownLeft, CheckCircle2, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CustomerStatus } from '../types/ledger';

interface StatusBadgeProps {
  status: CustomerStatus;
  overdueDays?: number;
  compact?: boolean;
}

export function StatusBadge({ status, overdueDays, compact = false }: StatusBadgeProps) {
  const { t } = useTranslation();

  if (status === 'overdue') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tracking-wide"
        style={{
          backgroundColor: 'var(--due-bg)',
          color: 'var(--due)',
          border: '1px solid color-mix(in srgb, var(--due) 35%, transparent)'
        }}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('status.overdue')}</span>
        {!compact && typeof overdueDays === 'number' && overdueDays > 0 && (
          <span className="opacity-90">({t('customers.overdueDaysAgo', { days: overdueDays })})</span>
        )}
      </span>
    );
  }

  if (status === 'pending') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          color: 'var(--due)',
          border: '1px solid color-mix(in srgb, var(--due) 25%, transparent)'
        }}
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('status.pending')}</span>
      </span>
    );
  }

  if (status === 'advance') {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold"
        style={{
          backgroundColor: 'var(--paid-bg)',
          color: 'var(--paid)',
          border: '1px solid color-mix(in srgb, var(--paid) 30%, transparent)'
        }}
      >
        <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t('status.advance')}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold"
      style={{
        backgroundColor: 'var(--paid-bg)',
        color: 'var(--paid)',
        border: '1px solid color-mix(in srgb, var(--paid) 30%, transparent)'
      }}
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('status.paid')}</span>
    </span>
  );
}
