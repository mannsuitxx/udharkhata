import { OperatorCredit } from '../components/Branding';
import { Plan } from '../components/Plan';
import { Documents } from '../components/Documents';
import { runningBalances } from '../utils/collections';
import {
  ArrowDownLeft,
  ArrowUpRight,
  QrCode,
  Edit3,
  MessageSquare,
  ExternalLink,
  Phone,
  StickyNote,
  Trash2
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { AppSettings, CustomerSummary, Transaction, TransactionType } from '../types/ledger';
import { formatDisplayDate, formatINR } from '../utils/format';

interface CustomerDetailPageProps {
  payee?: AppSettings['upiPayee'];
  qr?: string;
  onCollect: () => void;
  shopName: string;
  sync: () => void;
  deleted: Transaction[];
  summary: CustomerSummary;
  transactions: Transaction[];
  onAddTransaction: (type: TransactionType) => void;
  onEditTransaction: (tx: Transaction) => void;
  onEditCustomer: () => void;
  onDeleteCustomer: () => Promise<void>;
}

export function CustomerDetailPage({
  payee, qr, onCollect, shopName, sync, deleted, summary,
  transactions,
  onAddTransaction,
  onEditTransaction,
  onEditCustomer,
  onDeleteCustomer
}: CustomerDetailPageProps) {
  const { t, i18n } = useTranslation();
  const [edited, setEdited] = useState<{original: string; text: string}>();
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState(false);

  const sortedTransactions = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt - a.createdAt;
    });
  }, [transactions]);

  const { customer } = summary;
  const balances = useMemo(() => runningBalances(sortedTransactions), [sortedTransactions]);
  const phone = customer.phone?.replace(/\D/g, '') ?? '';
  const reminder = t('tools.reminder', { name: customer.name, shop: shopName, amount: formatINR(summary.pending) });
  const message = edited?.original === reminder ? edited.text : reminder;
  const documentProps = { phone: customer.phone, payee, qr, shop: shopName, name: customer.name, rows: sortedTransactions, balances };

  return (
    <div className="account-view space-y-3">
      {/* Customer Header & Big Pending Balance Card */}
      <section
        className="rounded-3xl p-4 shadow-sm"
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
                className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline"
                style={{ color: 'var(--primary)' }}
              >
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{customer.phone}</span>
              </a>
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

        {customer.note?.trim() && (
          <aside className="customer-note">
            <StickyNote size={18} aria-hidden="true" />
            <div>
              <strong>{t('customers.noteLabel')}</strong>
              <p>{customer.note}</p>
            </div>
          </aside>
        )}

        {/* Big Pending Amount */}
        <div
          className="market-card mt-3 flex flex-col items-center rounded-2xl p-4 text-center"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          <span className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t(summary.pending > 0 ? 'customers.totalPending' : summary.pending < 0 ? 'customers.advanceTag' : 'customers.settledTag')}
          </span>
          <p
            className="tabular-nums mt-1 font-black"
            style={{ fontSize: Math.abs(summary.pending) >= 1e7 ? '1.65rem' : '2.25rem', color: summary.pending > 0 ? 'var(--due)' : 'var(--paid)' }}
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

        <div className={summary.pending > 0 ? "mt-3 grid grid-cols-2 gap-2" : "mt-3 grid"}>
          {summary.pending > 0 && <button className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-teal-800 px-2 text-sm font-bold text-white hover:bg-teal-900"
            onClick={onCollect}>
            <QrCode className="size-6 shrink-0" />{t('ledger.collect')}
          </button>}
          <Documents {...documentProps} />
        </div>
        {summary.pending > 0 && (
          <details className="reminder-preview" onToggle={event => {
            const panel = event.currentTarget;
            if (panel.open && panel.getBoundingClientRect().bottom > window.innerHeight - 96) {
              panel.scrollIntoView({block:'start'});
            }
          }}>
            <summary><MessageSquare size={18}/>{t('ledger.textOnly')}</summary>
            <div className="reminder-body">
              <div className="reminder-target">
                <strong>{customer.name}</strong>
                {phone && <span>{customer.phone}</span>}
              </div>
              <textarea rows={4} aria-label={t('ledger.textOnly')} value={message}
                onChange={event=>setEdited({original:reminder, text:event.target.value})}/>
              {message !== reminder && <button className="restore-reminder" onClick={()=>setEdited(undefined)}>
                {t('tools.resetReminder')}
              </button>}
              <a href={message.trim() ? 'https://wa.me/' + (phone.length === 10 ? '91' + phone : phone) + '?text=' + encodeURIComponent(message.trim()) : undefined}
                aria-disabled={!message.trim()} target="_blank" rel="noopener noreferrer">
                {t('tools.openWhatsApp')}<ExternalLink size={17}/>
              </a>
            </div>
          </details>
        )}
      </section>

      {/* Transaction Timeline */}
      <Plan customer={customer} deleted={deleted} sync={sync} />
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
                  <div className="flex min-h-10 items-center justify-between px-2 text-xs">
                    <span>{t('tools.balance')} · {formatINR(balances.get(tx.id)!)}</span>
                    {!isGave && <Documents {...documentProps} receipt={tx} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <OperatorCredit />
      {/* Two Large Action Buttons: Gave & Received */}
      <div className="entry-bar grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onAddTransaction('gave')}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl px-1 py-2 text-white shadow-md transition active:scale-97"
          style={{ backgroundColor: 'var(--due-solid)' }}
        >
          <span className="flex items-center gap-1.5 text-base font-bold">
            <ArrowUpRight className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            {t('actions.gave')}
          </span>
          <span className="text-xs opacity-90">{t('actions.gaveHint')}</span>
        </button>

        <button
          type="button"
          onClick={() => onAddTransaction('received')}
          className="flex min-h-16 flex-col items-center justify-center rounded-2xl px-1 py-2 text-white shadow-md transition active:scale-97"
          style={{ backgroundColor: 'var(--paid-solid)' }}
        >
          <span className="flex items-center gap-1.5 text-base font-bold">
            <ArrowDownLeft className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            {t('actions.received')}
          </span>
          <span className="text-xs opacity-90">{t('actions.receivedHint')}</span>
        </button>
      </div>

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
