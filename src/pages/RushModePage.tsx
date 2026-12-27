import { BalancePreview } from '../components/BalancePreview';
import type { CustomerSummary } from '../types/ledger';
import { creditWarning } from '../utils/collections';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Mic, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Customer, TransactionType } from '../types/ledger';
import { formatINR, getTodayDateString } from '../utils/format';

interface RushModePageProps {
  summaries: CustomerSummary[];
  customers: Customer[];
  onAddCustomer: () => void;
  onSpeakEntry: () => void;
  onSave: (entry: {
    customerId: string;
    type: TransactionType;
    amount: number;
    date: string;
  }) => Promise<void>;
}

const QUICK_AMOUNTS = [100, 200, 500, 1000];

export function RushModePage({ summaries, customers, onAddCustomer, onSpeakEntry, onSave }: RushModePageProps) {
  const { t } = useTranslation();
  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TransactionType>('gave');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!customers.some((customer) => customer.id === customerId)) {
      setCustomerId('');
    }
  }, [customers, customerId]);

  const handleSave = async () => {
    if (saving) return;
    const parsedAmount = Number(amount);
    if (!customerId) {
      setFeedback({ message: t('customers.selectCustomer'), isError: true });
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount >= 1e10 || !/^\d+(?:\.\d{1,2})?$/.test(amount)) {
      setFeedback({ message: t('transaction.amountRequired'), isError: true });
      return;
    }

    const limit = creditWarning(summaries.find(s => s.customer.id === customerId), parsedAmount);
    if (type === 'gave' && limit && !window.confirm(t('tools.warn', { limit }))) return;
    setSaving(true);
    setFeedback(null);
    try {
      await onSave({
        customerId,
        type,
        amount: parsedAmount,
        date: getTodayDateString()
      });
      setAmount('');
      setCustomerId('');
      setFeedback({ message: t('transaction.rushSaved'), isError: false });
    } catch {
      setFeedback({ message: t('transaction.rushSaveError'), isError: true });
    } finally {
      setSaving(false);
    }
  };

  if (customers.length === 0) {
    return (
      <section
        className="space-y-3 rounded-2xl p-5 text-center shadow-xs"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
      >
        <p className="font-bold">{t('transaction.rushNoCustomers')}</p>
        <button
          type="button"
          onClick={onAddCustomer}
          className="min-h-12 rounded-xl px-5 text-sm font-bold"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
        >
          {t('actions.addCustomer')}
        </button>
      </section>
    );
  }

  return (
    <section
      className="rush-view space-y-3 rounded-2xl p-4 pb-28 shadow-xs"
      style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
    >
      <div className="flex items-center gap-2">
        <Zap className="h-5 w-5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
        <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          {t('transaction.rushHint')}
        </p>
      </div>

      <button
        type="button"
        onClick={onSpeakEntry}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl font-bold shadow-sm"
        style={{ backgroundColor: '#F59E0B', color: '#292524' }}
      >
        <Mic className="h-5 w-5" aria-hidden="true" />
        {t('actions.voiceEntry')}
      </button>

      <div>
        <label htmlFor="rush-customer" className="mb-1.5 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          {t('customers.selectCustomer')}
        </label>
        <select disabled={saving}
          id="rush-customer"
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value);
            setFeedback(null);
          }}
          className="min-h-12 w-full rounded-xl border px-3 text-base font-semibold"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-main)'
          }}
        >
          <option value="">{t('customers.selectCustomer')}</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}{customer.phone && ' · ' + customer.phone.slice(-4)}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setType('gave');
            setFeedback(null);
          }}
          aria-pressed={type === 'gave'}
          className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 font-bold"
          style={{
            backgroundColor: type === 'gave' ? 'var(--due)' : 'var(--bg-app)',
            borderColor: type === 'gave' ? 'var(--due)' : 'var(--border-subtle)',
            color: type === 'gave' ? '#FFFFFF' : 'var(--text-main)'
          }}
        >
          <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
          {t('actions.gave')}
        </button>
        <button
          type="button"
          onClick={() => {
            setType('received');
            setFeedback(null);
          }}
          aria-pressed={type === 'received'}
          className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 font-bold"
          style={{
            backgroundColor: type === 'received' ? 'var(--paid)' : 'var(--bg-app)',
            borderColor: type === 'received' ? 'var(--paid)' : 'var(--border-subtle)',
            color: type === 'received' ? '#FFFFFF' : 'var(--text-main)'
          }}
        >
          <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
          {t('actions.received')}
        </button>
      </div>

      <div>
        <label htmlFor="rush-amount" className="mb-1.5 block text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          {t('transaction.amount')}
        </label>
        <input
          id="rush-amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
            setFeedback(null);
          }}
          placeholder="₹0"
          className="min-h-16 w-full rounded-xl border px-4 text-3xl font-extrabold tabular-nums"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: type === 'gave' ? 'var(--due)' : 'var(--paid)'
          }}
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
          {t('transaction.quickAmounts')}
        </p>
        <div className="grid grid-cols-4 gap-2">
          {QUICK_AMOUNTS.map((quickAmount) => (
            <button
              key={quickAmount}
              type="button"
              onClick={() => {
                setAmount(String(quickAmount));
                setFeedback(null);
              }}
              className="min-h-11 rounded-xl text-sm font-bold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
            >
              {formatINR(quickAmount)}
            </button>
          ))}
        </div>
      </div>

      <BalancePreview due={summaries.find(s => s.customer.id === customerId)?.pending} type={type} amount={Number(amount)} />
      {feedback && (
        <p
          role={feedback.isError ? 'alert' : 'status'}
          className="text-center text-sm font-bold"
          style={{ color: feedback.isError ? 'var(--due)' : 'var(--paid)' }}
        >
          {!feedback.isError && <CheckCircle2 className="mr-1 inline h-4 w-4" aria-hidden="true" />}
          {feedback.message}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={saving || !customerId || !(Number(amount) > 0)}
        className="min-h-14 w-full rounded-2xl text-lg font-extrabold shadow-md transition active:scale-98 disabled:opacity-60"
        style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
      >
        {saving ? t('transaction.rushSaving') : t('transaction.saveNext')}
      </button>
    </section>
  );
}
