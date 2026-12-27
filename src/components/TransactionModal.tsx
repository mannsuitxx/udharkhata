import { OperatorCredit } from './Branding';
import { BalancePreview } from './BalancePreview';
import { PaymentCode, PayeeForm } from './Upi';
import type { AppSettings } from '../types/ledger';
import { creditWarning } from '../utils/collections';
import { ArrowDownLeft, ArrowUpRight, Delete, Mic, MicOff, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomerSummary, Customer, Transaction, TransactionType } from '../types/ledger';
import { formatINR, getTodayDateString } from '../utils/format';
import { isSpeechRecognitionSupported } from '../utils/speechSupport';
import { ConfirmDialog } from './ConfirmDialog';

interface TransactionModalProps {
  directQr: boolean;
  savePayee: (payee?: AppSettings['upiPayee']) => Promise<void>;
  payee?: AppSettings['upiPayee'];
  qr?: string;
  summaries: CustomerSummary[];
  open: boolean;
  customers: Customer[];
  fixedCustomerId?: string | null;
  initialType?: TransactionType;
  editingTransaction?: Transaction | null;
  onSave: (data: {
    customerId: string;
    type: TransactionType;
    amount: number;
    date: string;
    note?: string;
  }) => Promise<void>;
  onDelete?: (transactionId: string) => Promise<void>;
  onVoiceEntry?: () => void;
  voiceNotice?: string | null;
  onClose: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'BACK'];

export function TransactionModal({
  directQr, savePayee, payee, qr, summaries,
  open,
  customers,
  fixedCustomerId = null,
  initialType = 'gave',
  editingTransaction = null,
  onSave,
  onDelete,
  onVoiceEntry,
  voiceNotice,
  onClose
}: TransactionModalProps) {
  const { t } = useTranslation();
  const speechSupported = isSpeechRecognitionSupported();
  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TransactionType>('gave');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [collecting, setCollecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const defaultCustomer = fixedCustomerId ?? '';
  const defaultDue = directQr ? summaries.find(s => s.customer.id === defaultCustomer)?.pending ?? 0 : 0;
  useEffect(() => {
    setCollecting(directQr);
    if (!open) return;
    if (editingTransaction) {
      setCustomerId(editingTransaction.customerId);
      setType(editingTransaction.type);
      setAmountStr(String(editingTransaction.amount));
      setDate(editingTransaction.date);
      setNote(editingTransaction.note ?? '');
    } else {
      setCustomerId(defaultCustomer);
      setType(initialType);
      setAmountStr(defaultDue > 0 ? String(defaultDue) : '');
      setDate(getTodayDateString());
      setNote('');
    }
    setError('');
    setSaving(false);
    setConfirmDeleteOpen(false);
  }, [open, editingTransaction, defaultCustomer, initialType, directQr, defaultDue]);

  if (!open) return null;

  const summary = summaries.find(s => s.customer.id === customerId);
  const due = summary?.pending ?? 0;
  const amount = formatINR(Number(amountStr));
  const handleKeyPress = (key: string) => {
    setError('');
    if (key === 'BACK') {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.') {
      setAmountStr((prev) => {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      });
      return;
    }
    setAmountStr((prev) => {
      if (prev.length >= 9) return prev;
      if (prev === '0') return key;
      const dotIdx = prev.indexOf('.');
      if (dotIdx !== -1 && prev.length - dotIdx > 2) return prev;
      return `${prev}${key}`;
    });
  };

  const handleSave = async () => {
    if (saving || (collecting && ((!qr && !payee) || !summary))) return;
    const parsed = Number(amountStr);
    if (!customerId || !summary) {
      setError(t('customers.selectCustomer'));
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1e10) {
      setError(t('transaction.amountRequired'));
      return;
    }

    const limit = creditWarning(summary, type === 'gave' ? parsed : -parsed, editingTransaction ?? undefined);
    if (limit && !window.confirm(t('tools.warn', { limit }))) return;
    setSaving(true);
    try {
      await onSave({
        customerId,
        type,
        amount: parsed,
        date: date || getTodayDateString(),
        note: collecting ? ['UPI', note.trim()].filter(Boolean).join(' · ') : note.trim() || undefined
      });
      onClose();
    } catch {
      setError(t('tools.failed'));
    } finally {
      setSaving(false);
    }
  };

  if (collecting && summary) {
    const valid = /^\d{1,10}(?:\.\d{1,2})?$/.test(amountStr) && Number(amountStr) > 0;
    const cancel = () => directQr ? onClose() : setCollecting(false);
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-label={t('collection.setup')}
          className="collect-sheet max-h-[94dvh] w-full max-w-md space-y-3 overflow-auto rounded-3xl p-4 text-center"
          style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>
          <div className="flex items-center justify-between gap-2 text-left">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold">{t('ledger.collect')}</h2>
              <p className="break-words text-sm">{summary.customer.name} · {t('tools.balance')} {formatINR(due)}</p>
            </div>
            <button aria-label={t('actions.close')} className="grid size-11 shrink-0 place-items-center rounded-full border" onClick={cancel} disabled={saving}><X /></button>
          </div>
          <div className="flex items-center gap-2 rounded-xl border p-2">
            <label className="flex min-w-0 flex-1 items-center gap-1 pl-2 text-2xl font-bold">₹
              <input aria-label={t('transaction.amount')} inputMode="decimal" placeholder="0" value={amountStr}
                disabled={saving} className="min-h-11 w-full min-w-0 bg-transparent"
                onChange={e => {
                  const value = e.target.value.replace(',', '.');
                  if (/^\d{0,10}(?:\.\d{0,2})?$/.test(value)) setAmountStr(value);
                }} />
            </label>
            {due > 0 && <button disabled={saving} onClick={() => setAmountStr(String(due))}
              className="min-h-11 rounded-lg bg-teal-50 px-3 text-xs font-bold text-teal-900">{t('collection.full')}</button>}
          </div>
          {error && <p role="alert">{error}</p>}
          {!payee && !qr ? <div className="space-y-2 text-left">
            <h3 className="font-bold">{t('ledger.setup')}</h3>
            <p className="text-sm">{t('ledger.setupHelp')}</p>
            <PayeeForm shopId={summary.customer.shopId} save={savePayee} />
          </div> : valid ? <>
            <PaymentCode payee={payee} fallback={qr} amount={Number(amountStr)} phone={summary.customer.phone} />
            <button className="min-h-14 w-full rounded-xl px-3 font-bold text-white" disabled={saving}
              style={{ background: 'var(--paid-solid)' }} onClick={handleSave}>
              {t('collection.confirm', { amount })}
            </button>
          </> : <p role="status">{t('transaction.amountRequired')}</p>}
          <button className="min-h-11 w-full font-bold" disabled={saving} onClick={cancel}>{t('actions.cancel')}</button>
          <OperatorCredit />
        </section>
      </div>
    );
  }

  const handleConfirmDelete = async () => {
    if (!editingTransaction || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingTransaction.id);
      setConfirmDeleteOpen(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tx-modal-title"
      >
        <div
          className="entry-sheet max-h-[96dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-4 shadow-2xl sm:rounded-3xl sm:p-5"
          style={{
            backgroundColor: 'var(--bg-card)',
            color: 'var(--text-main)'
          }}
        >
          {/* Header */}
          <div className="mb-3 flex items-center justify-between">
            <h2 id="tx-modal-title" className="text-lg font-bold">
              {editingTransaction ? t('transaction.editEntry') : t('actions.addEntry')}
            </h2>
            <div className="flex items-center gap-2">
              {!editingTransaction && onVoiceEntry && (
                <button
                  type="button"
                  onClick={onVoiceEntry}
                  aria-label={t('actions.voiceEntry')}
                  aria-disabled={!speechSupported}
                  title={speechSupported ? t('actions.voiceEntry') : t('voice.unsupported')}
                  className={`flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ${
                    speechSupported ? '' : 'opacity-60'
                  }`}
                  style={{
                    backgroundColor: speechSupported ? '#F59E0B' : 'var(--bg-subtle)',
                    color: speechSupported ? '#292524' : 'var(--text-muted)'
                  }}
                >
                  {speechSupported ? (
                    <Mic className="h-4 w-4 shrink-0" />
                  ) : (
                    <MicOff className="h-4 w-4 shrink-0" />
                  )}
                  <span>{t('actions.voiceEntry')}</span>
                </button>
              )}
              {editingTransaction && onDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label={t('actions.delete')}
                  className="flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--due-bg)', color: 'var(--due)' }}
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t('actions.close')}
                className="flex h-11 w-11 items-center justify-center rounded-xl"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <X className="h-6 w-6" />
              </button>
            </div>
          </div>

          {/* Offline voice fallback notice */}
          {voiceNotice && (
            <div
              role="status"
              className="mb-3 rounded-2xl px-3.5 py-2.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--due)' }}
            >
              {voiceNotice}
            </div>
          )}

          {/* Gave / Received Toggle */}
          <div className="mb-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setType('gave')}
              aria-pressed={type === 'gave'}
              className="flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-3 py-2 transition"
              style={{
                backgroundColor: type === 'gave' ? 'var(--due-solid)' : 'var(--bg-app)',
                borderColor: type === 'gave' ? 'var(--due-solid)' : 'var(--border-subtle)',
                color: type === 'gave' ? '#FFFFFF' : 'var(--text-main)'
              }}
            >
              <span className="flex items-center gap-1.5 text-base font-bold">
                <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                {t('actions.gave')}
              </span>
              <span className="text-[11px] opacity-90">{t('actions.gaveHint')}</span>
            </button>

            <button
              type="button"
              onClick={() => setType('received')}
              aria-pressed={type === 'received'}
              className="flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 px-3 py-2 transition"
              style={{
                backgroundColor: type === 'received' ? 'var(--paid-solid)' : 'var(--bg-app)',
                borderColor: type === 'received' ? 'var(--paid-solid)' : 'var(--border-subtle)',
                color: type === 'received' ? '#FFFFFF' : 'var(--text-main)'
              }}
            >
              <span className="flex items-center gap-1.5 text-base font-bold">
                <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                {t('actions.received')}
              </span>
              <span className="text-[11px] opacity-90">{t('actions.receivedHint')}</span>
            </button>
          </div>

          {/* Customer dropdown when opened from FAB */}
          {!fixedCustomerId && !editingTransaction && (
            <div className="mb-3">
              <label htmlFor="tx-customer" className="mb-1 block text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                {t('customers.selectCustomer')}
              </label>
              <select
                id="tx-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="min-h-12 w-full rounded-xl border px-3 text-base font-semibold"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              >
                <option value="">{t('customers.selectCustomer')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.phone && ' · ' + c.phone.slice(-4)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {summary && <div className="mb-2 truncate text-base font-bold">{summary.customer.name} {summary.customer.phone && ' · ' + summary.customer.phone.slice(-4)}</div>}
          <BalancePreview due={summary?.pending} type={type} amount={Number(amountStr)} previous={editingTransaction ?? undefined} />
          {/* Large Amount Display */}
          <div
            className="mb-3 flex items-center justify-between rounded-2xl border px-4 py-3"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: error ? 'var(--due)' : 'var(--border-subtle)'
            }}
          >
            <span className="text-sm font-bold" style={{ color: 'var(--text-muted)' }}>
              {t('transaction.amount')}
            </span>
            <div className="flex items-center gap-2">
              <span
                className="tabular-nums text-3xl font-extrabold"
                style={{
                  color: type === 'gave' ? 'var(--due)' : 'var(--paid)'
                }}
              >
                ₹{amountStr || '0'}
              </span>
              {amountStr && (
                <button
                  type="button"
                  onClick={() => setAmountStr('')}
                  className="rounded-lg px-2 py-1 text-xs font-bold"
                  style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                >
                  {t('actions.clear')}
                </button>
              )}
            </div>
          </div>

          {error && (
            <p className="mb-2 text-center text-sm font-bold" style={{ color: 'var(--due)' }}>
              {error}
            </p>
          )}

          <details className="entry-options" open={!!editingTransaction}>
            <summary>{t('transaction.date')} · {date} · {t('transaction.note')}{note && ' ✓'}</summary>
          <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-date" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t('transaction.date')}
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-12 w-full rounded-xl border px-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              />
            </div>

            <div>
              <label htmlFor="tx-note" className="mb-1 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                {t('transaction.note')}
              </label>
              <input
                id="tx-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('transaction.notePlaceholder')}
                className="min-h-12 w-full rounded-xl border px-3 text-sm"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              />
            </div>
          </div>

          </details>
          {!editingTransaction && (
            <div className="mb-2 grid grid-cols-4 gap-2">
              {[50, 100, 200, 500].map(value => (
                <button key={value} type="button" className="min-h-12 flex-1 rounded-xl border font-bold"
                  onClick={() => setAmountStr(String(value))}>₹{value}</button>
              ))}
              {type === 'received' && due > 0 && (
                <button type="button" className="min-h-12 col-span-2 rounded-xl border px-1 text-sm font-bold"
                  onClick={() => setAmountStr(String(due))}>
                  {t('collection.full')} · {formatINR(due)}
                </button>
              )}
              {type === 'received' && summary && due > 0 && (
                <button type="button" className="min-h-12 col-span-2 rounded-xl border px-1 text-sm font-bold disabled:opacity-50"
                  disabled={saving} onClick={() => setCollecting(true)}>
                  {t('collection.collect')} {amountStr && '· ' + amount}
                </button>
              )}
            </div>
          )}

          {/* Large Custom Numeric Keypad */}
          <div className="mb-3 grid grid-cols-3 gap-2" role="group" aria-label={t('transaction.enterAmount')}>
            {KEYPAD_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleKeyPress(key)}
                aria-label={key === 'BACK' ? 'Backspace' : key}
                className="flex min-h-13 items-center justify-center rounded-xl text-2xl font-bold shadow-xs transition active:scale-95"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-main)'
                }}
              >
                {key === 'BACK' ? <Delete className="h-6 w-6" /> : key}
              </button>
            ))}
          </div>

          {/* Save Button */}
          <button
            type="button"
            disabled={saving || !customerId || !(Number(amountStr) > 0)}
            onClick={handleSave}
            className="entry-save min-h-14 w-full rounded-2xl text-lg font-extrabold shadow-md transition active:scale-98 disabled:opacity-60"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--primary-text)'
            }}
          >
            {t('actions.save')}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={t('transaction.deleteEntry')}
        message={t('transaction.deleteEntryConfirm', {
          amount: editingTransaction ? formatINR(editingTransaction.amount).replace('₹', '') : ''
        })}
        confirmLabel={t('actions.delete')}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
