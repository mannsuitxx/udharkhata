import type {
  Customer,
  CustomerStatus,
  CustomerSummary,
  DashboardMetrics,
  Transaction
} from '../types/ledger';
import { daysBetween, getTodayDateString } from './format';

/**
 * Computes balance and oldest unpaid udhaar date using FIFO matching:
 * total "received" payments pay off the oldest "gave" entries first.
 */
export function computeCustomerSummary(
  customer: Customer,
  customerTransactions: Transaction[],
  overdueDays: number,
  todayStr: string = getTodayDateString()
): CustomerSummary {
  let totalGave = 0;
  let totalReceived = 0;
  let lastTransactionDate: string | null = null;

  const gaveList: Transaction[] = [];

  for (const tx of customerTransactions) {
    if (tx.type === 'gave') {
      totalGave += Math.round(tx.amount * 100);
      gaveList.push(tx);
    } else {
      totalReceived += Math.round(tx.amount * 100);
    }
    if (!lastTransactionDate || tx.date > lastTransactionDate) {
      lastTransactionDate = tx.date;
    }
  }

  const pending = (totalGave - totalReceived) / 100;

  let oldestUnpaidDate: string | null = null;
  let oldestUnpaidDays = 0;

  if (pending > 0) {
    // Sort gave entries chronologically to find the earliest still-unpaid entry
    gaveList.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });

    let remainingCredit = totalReceived;
    for (const g of gaveList) {
      const paise = Math.round(g.amount * 100);
      if (remainingCredit >= paise) {
        remainingCredit -= paise;
      } else {
        oldestUnpaidDate = g.date;
        oldestUnpaidDays = Math.max(0, daysBetween(g.date, todayStr));
        break;
      }
    }
  }

  const isOverdue = pending > 0 && oldestUnpaidDays > overdueDays;

  let status: CustomerStatus = 'paid';
  if (isOverdue) {
    status = 'overdue';
  } else if (pending > 0) {
    status = 'pending';
  } else if (pending < 0) {
    status = 'advance';
  }

  return {
    customer,
    totalGave: totalGave / 100,
    totalReceived: totalReceived / 100,
    pending,
    oldestUnpaidDate,
    oldestUnpaidDays,
    isOverdue,
    status,
    lastTransactionDate
  };
}

export function computeDashboardMetrics(
  summaries: CustomerSummary[],
  allTransactions: Transaction[],
  todayStr: string = getTodayDateString()
): DashboardMetrics {
  let totalMarketPending = 0;
  let overdueCount = 0;

  for (const s of summaries) {
    if (s.pending > 0) {
      totalMarketPending += Math.round(s.pending * 100);
    }
    if (s.isOverdue) {
      overdueCount += 1;
    }
  }

  let todayCollections = 0;
  let todayGiven = 0;
  for (const tx of allTransactions) {
    if (tx.date === todayStr) {
      if (tx.type === 'received') {
        todayCollections += Math.round(tx.amount * 100);
      } else {
        todayGiven += Math.round(tx.amount * 100);
      }
    }
  }

  const top5Dues = summaries
    .filter((s) => s.pending > 0)
    .sort((a, b) => b.pending - a.pending)
    .slice(0, 5);

  return {
    totalMarketPending: totalMarketPending / 100,
    todayCollections: todayCollections / 100,
    todayGiven: todayGiven / 100,
    overdueCount,
    top5Dues
  };
}
