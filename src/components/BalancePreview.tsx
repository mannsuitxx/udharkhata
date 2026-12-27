import { useTranslation } from 'react-i18next';
import type { Transaction, TransactionType } from '../types/ledger';
import { formatINR } from '../utils/format';

export function BalancePreview({ due, type, amount, previous }: {
  due?: number; type: TransactionType; amount: number; previous?: Transaction;
}) {
  const { t } = useTranslation();
  if (due === undefined) return null;
  const signed = (kind: TransactionType, value: number) => Math.round(value * 100) * (kind === 'gave' ? 1 : -1);
  const old = previous ? signed(previous.type, previous.amount) : 0;
  const next = (Math.round(due * 100) - old + signed(type, amount)) / 100;
  const label = (n: number) => t(n > 0 ? 'customers.dueTag' : n < 0 ? 'customers.advanceTag' : 'customers.settledTag');
  return <output className="balance-preview" aria-live="polite">
    <span>{label(due)} <b>{formatINR(Math.abs(due))}</b></span>
    {Number.isFinite(amount) && amount > 0 && <>
      <span aria-hidden="true">→</span>
      <strong style={{color:next > 0 ? 'var(--due)' : 'var(--paid)'}}>{label(next)} {formatINR(Math.abs(next))}</strong>
    </>}
  </output>;
}
