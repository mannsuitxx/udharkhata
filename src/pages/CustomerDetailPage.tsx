import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Edit3,
  MessageSquare,
  Phone,
  Trash2
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { CustomerSummary, Transaction, TransactionType } from '../types/ledger';
import { formatDisplayDate, formatINR } from '../utils/format';

interface CustomerDetailPageProps {
  summary: CustomerSummary;
  transactions: Transaction[];
  onAddTransaction: (type: TransactionType) => void;
  onEditTransaction: (tx: Transaction) => void;
  onEditCustomer: () => void;
  onDeleteCustomer: () => Promise<void>;
}

export function CustomerDetailPage({
  summary,
  transactions,
  onAddTransaction,
  onEditTransaction,
  onEditCustomer,
  onDeleteCustomer
}: CustomerDetailPageProps) {
  const { t, i18n } = useTranslation();
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState(false);

  const sortedTransactions = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });
  }, [transactions]);

  const { customer } = summary;

  return (
    <div className="space-y-4 pb-10">
      {/* Customer Header & Big Pending Balance Card */}
      <section
        className="rounded-3xl p-5 shadow-sm"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold break-words">{customer.name}</h2>
            {customer.phone && (
              <a
                href={`tel:${customer.phone}`}
                className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline"
                style={{ color: 'var(--primary)' }}
              >
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{customer.phone}</span>
              </a>
            )}
            {customer.note && (
              <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                {customer.note}
              </p>
            )}
          </div>

          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={onEditCustomer}
              aria-label={t('customers.editCustomer')}
              className="flex h-11 w-11 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
            >
              <Edit3 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteCustomer(true)}
              aria-label={t('customers.deleteCustomer')}
              className="flex h-11 w-11 items-center justify-center rounded-xl"
              style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Big Pending Amount */}
        <div
          className="mt-4 flex flex-col items-center rounded-2xl p-4 text-center"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          <span className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t('customers.totalPending')}
          </span>
          <p
            className="tabular-nums mt-1 text-4xl font-black"
            style={{ color: summary.pending > 0 ? 'var(--due)' : 'var(--paid)' }}
          >
            {formatINR(Math.abs(summary.pending))}
          </p>
          <div className="mt-2.5">
            <StatusBadge
              status={summary.status}
              overdueDays={summary.oldestUnpaidDays}
            />
          </div>
        </div>

        {/* Disabled Remind Button (Coming Soon) */}
        <div className="mt-3">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="flex min-h-12 w-full cursor-not-allowed items-center justify-between rounded-2xl border px-4 py-2.5 opacity-65"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)'
            }}
          >
            <span className="flex items-center gap-2 text-sm font-bold">
              <Bell className="h-4 w-4" aria-hidden="true" />
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span>{t('actions.remind')}</span>
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: 'var(--bg-card)',
                color: 'var(--text-muted)',
                border: '1px solid var(--border-subtle)'
              }}
            >
              {t('actions.comingSoon')}
            </span>
          </button>
        </div>
      </section>

      {/* Two Large Action Buttons: Gave & Received */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onAddTransaction('gave')}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl px-4 py-3 text-white shadow-md transition active:scale-97"
          style={{ backgroundColor: 'var(--due)' }}
        >
          <span className="flex items-center gap-1.5 text-lg font-extrabold">
            <ArrowUpRight className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            {t('actions.gave')}
          </span>
          <span className="text-xs opacity-90">{t('actions.gaveHint')}</span>
        </button>

        <button
          type="button"
          onClick={() => onAddTransaction('received')}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl px-4 py-3 text-white shadow-md transition active:scale-97"
          style={{ backgroundColor: 'var(--paid)' }}
        >
          <span className="flex items-center gap-1.5 text-lg font-extrabold">
            <ArrowDownLeft className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            {t('actions.received')}
          </span>
          <span className="text-xs opacity-90">{t('actions.receivedHint')}</span>
        </button>
      </div>

      {/* Transaction Timeline */}
      <section className="space-y-2.5">
        <h3 className="px-1 text-sm font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          {t('transaction.history')} ({sortedTransactions.length})
        </h3>

        {sortedTransactions.length === 0 ? (
          <div
            className="rounded-2xl p-6 text-center text-sm"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)'
            }}
          >
            {t('transaction.noEntries')}
          </div>
        ) : (
          <ul className="space-y-2">
            {sortedTransactions.map((tx) => {
              const isGave = tx.type === 'gave';
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left shadow-xs transition active:scale-[0.99]"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: isGave ? 'var(--due-bg)' : 'var(--paid-bg)',
                          color: isGave ? 'var(--due)' : 'var(--paid)'
                        }}
                      >
                        {isGave ? (
                          <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold">
                            {isGave ? t('actions.gave') : t('actions.received')}
                          </span>
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {formatDisplayDate(
                              tx.date,
                              i18n.language,
                              t('transaction.today'),
                              t('transaction.yesterday')
                            )}
                          </span>
                        </div>
                        {tx.note && (
                          <p className="truncate text-sm" style={{ color: 'var(--text-muted)' }}>
                            {tx.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className="tabular-nums text-lg font-extrabold"
                        style={{ color: isGave ? 'var(--due)' : 'var(--paid)' }}
                      >
                        {formatINR(tx.amount)}
                      </span>
                      <Edit3 className="h-4 w-4 opacity-50" aria-hidden="true" />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirmDeleteCustomer}
        title={t('customers.deleteCustomer')}
        message={t('customers.deleteCustomerConfirm', { name: customer.name })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          setConfirmDeleteCustomer(false);
          await onDeleteCustomer();
        }}
        onCancel={() => setConfirmDeleteCustomer(false)}
      />
    </div>
  );
}
