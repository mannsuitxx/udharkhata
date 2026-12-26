import type { CustomerSummary, Transaction } from '../types/ledger';
import { daysBetween, formatINR } from './format';

export const paise = (amount: number) => Math.round(amount * 100);
export const signed = (tx: Transaction) => paise(tx.amount) * (tx.type === 'gave' ? 1 : -1);

export function creditWarning(summary: CustomerSummary | undefined, amount: number, previous?: Transaction) {
  if (!summary?.customer.creditLimit) return;
  const delta = paise(amount) - (previous ? signed(previous) : 0);
  if (delta > 0 && paise(summary.pending) + delta > paise(summary.customer.creditLimit)) {
    return formatINR(summary.customer.creditLimit);
  }
}

export function runningBalances(sortedNewestFirst: Transaction[]) {
  const balances = new Map<string, number>();
  let sum = 0;
  for (const tx of [...sortedNewestFirst].reverse()) {
    sum += signed(tx);
    balances.set(tx.id, sum / 100);
  }
  return balances;
}

// Allocate payments to the oldest credit first. Age only the unpaid part of each entry.
export function report(rows: Transaction[], month: string, today: string) {
  const payments = new Map<string, number>();
  let given = 0, received = 0;
  const buckets = [0, 0, 0, 0];
  for (const tx of rows) {
    if (tx.date.startsWith(month + '-')) {
      if (tx.type === 'gave') given += paise(tx.amount);
      else received += paise(tx.amount);
    }
    if (tx.type === 'received') payments.set(tx.customerId, (payments.get(tx.customerId) ?? 0) + paise(tx.amount));
  }
  for (const tx of rows.filter(t => t.type === 'gave').sort((a,b) => a.date.localeCompare(b.date))) {
    const paid = payments.get(tx.customerId) ?? 0;
    const due = paise(tx.amount) - paid;
    payments.set(tx.customerId, Math.max(0, -due));
    const days = daysBetween(tx.date, today);
    buckets[days <= 7 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : 3] += Math.max(0, due);
  }
  return { given: given / 100, received: received / 100, buckets: buckets.map(n => n / 100) };
}

export function planQueue(rows: CustomerSummary[]) {
  return rows.filter(s => s.pending > 0 && s.customer.promisedOn)
    .sort((a,b) => a.customer.promisedOn!.localeCompare(b.customer.promisedOn!) || b.pending - a.pending);
}

export const validUpi = (id: string) => /^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(id);

export function paymentUri(id: string, name: string, amount: number) {
  if (!validUpi(id) || !name.trim() || !(amount > 0 && amount < 1e10) || paise(amount) / 100 !== amount)
    throw new Error('Invalid UPI details');
  return 'upi://pay?pa=' + encodeURIComponent(id) + '&pn=' + encodeURIComponent(name.trim()) +
    '&am=' + amount.toFixed(2) + '&cu=INR';
}
