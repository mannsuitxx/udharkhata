import { describe, expect, it } from 'vitest';
import type { Customer, Transaction } from '../../types/ledger';
import { formatINR } from '../format';
import { computeCustomerSummary, computeDashboardMetrics } from '../ledgerMath';

const sampleCustomer: Customer = {
  id: 'c1',
  shopId: 'shop-1',
  name: 'Ramesh Bhai',
  phone: '9876543210',
  createdAt: 1000,
  updatedAt: 1000,
  syncStatus: 'synced'
};

describe('formatINR', () => {
  it('formats amounts with Indian numbering system and rupee symbol', () => {
    expect(formatINR(500)).toBe('₹500');
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(-450)).toBe('-₹450');
  });
});

describe('computeCustomerSummary', () => {
  it('computes pending balance and flags overdue when oldest unpaid > threshold', () => {
    const txs: Transaction[] = [
      { id: 't1', shopId: 'shop-1', customerId: 'c1', type: 'gave', amount: 1000, date: '2026-10-01', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
      { id: 't2', shopId: 'shop-1', customerId: 'c1', type: 'received', amount: 400, date: '2026-10-15', createdAt: 2, updatedAt: 2, syncStatus: 'synced' }
    ];
    const summary = computeCustomerSummary(sampleCustomer, txs, 30, '2026-12-01');
    expect(summary.pending).toBe(600);
    expect(summary.oldestUnpaidDate).toBe('2026-10-01');
    expect(summary.oldestUnpaidDays).toBe(61);
    expect(summary.isOverdue).toBe(true);
    expect(summary.status).toBe('overdue');
  });

  it('uses FIFO payment allocation so settled old entries do not trigger false overdue', () => {
    const txs: Transaction[] = [
      { id: 't1', shopId: 'shop-1', customerId: 'c1', type: 'gave', amount: 1000, date: '2026-09-01', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
      { id: 't2', shopId: 'shop-1', customerId: 'c1', type: 'received', amount: 1000, date: '2026-10-01', createdAt: 2, updatedAt: 2, syncStatus: 'synced' },
      { id: 't3', shopId: 'shop-1', customerId: 'c1', type: 'gave', amount: 500, date: '2026-11-25', createdAt: 3, updatedAt: 3, syncStatus: 'synced' }
    ];
    const summary = computeCustomerSummary(sampleCustomer, txs, 30, '2026-12-01');
    expect(summary.pending).toBe(500);
    expect(summary.oldestUnpaidDate).toBe('2026-11-25');
    expect(summary.oldestUnpaidDays).toBe(6);
    expect(summary.isOverdue).toBe(false);
    expect(summary.status).toBe('pending');
  });

  it('marks settled accounts as paid', () => {
    const txs: Transaction[] = [
      { id: 't1', shopId: 'shop-1', customerId: 'c1', type: 'gave', amount: 500, date: '2026-11-01', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
      { id: 't2', shopId: 'shop-1', customerId: 'c1', type: 'received', amount: 500, date: '2026-11-05', createdAt: 2, updatedAt: 2, syncStatus: 'synced' }
    ];
    const summary = computeCustomerSummary(sampleCustomer, txs, 30, '2026-12-01');
    expect(summary.pending).toBe(0);
    expect(summary.isOverdue).toBe(false);
    expect(summary.status).toBe('paid');
  });
});

describe('computeDashboardMetrics', () => {
  it('computes market pending, today collections, overdue count, and top 5 dues', () => {
    const customers: Customer[] = Array.from({ length: 6 }, (_, i) => ({
      id: `c${i}`,
      shopId: 'shop-1',
      name: `Customer ${i}`,
      createdAt: i,
      updatedAt: i,
      syncStatus: 'synced'
    }));
    const txs: Transaction[] = [
      { id: 'a', shopId: 'shop-1', customerId: 'c0', type: 'gave', amount: 100, date: '2026-10-01', createdAt: 1, updatedAt: 1, syncStatus: 'synced' },
      { id: 'b', shopId: 'shop-1', customerId: 'c1', type: 'gave', amount: 900, date: '2026-11-28', createdAt: 2, updatedAt: 2, syncStatus: 'synced' },
      { id: 'c', shopId: 'shop-1', customerId: 'c2', type: 'gave', amount: 500, date: '2026-11-29', createdAt: 3, updatedAt: 3, syncStatus: 'synced' },
      { id: 'd', shopId: 'shop-1', customerId: 'c3', type: 'gave', amount: 700, date: '2026-11-30', createdAt: 4, updatedAt: 4, syncStatus: 'synced' },
      { id: 'e', shopId: 'shop-1', customerId: 'c4', type: 'gave', amount: 300, date: '2026-12-01', createdAt: 5, updatedAt: 5, syncStatus: 'synced' },
      { id: 'f', shopId: 'shop-1', customerId: 'c5', type: 'gave', amount: 1200, date: '2026-12-01', createdAt: 6, updatedAt: 6, syncStatus: 'synced' },
      { id: 'g', shopId: 'shop-1', customerId: 'c5', type: 'received', amount: 200, date: '2026-12-01', createdAt: 7, updatedAt: 7, syncStatus: 'synced' }
    ];
    const summaries = customers.map((cust) =>
      computeCustomerSummary(
        cust,
        txs.filter((t) => t.customerId === cust.id),
        30,
        '2026-12-01'
      )
    );
    const metrics = computeDashboardMetrics(summaries, txs, '2026-12-01');
    expect(metrics.totalMarketPending).toBe(3500);
    expect(metrics.todayCollections).toBe(200);
    expect(metrics.todayGiven).toBe(1500);
    expect(metrics.overdueCount).toBe(1);
    expect(metrics.top5Dues).toHaveLength(5);
    expect(metrics.top5Dues[0].customer.id).toBe('c5');
    expect(metrics.top5Dues[0].pending).toBe(1000);
  });
});

it('allocates an exact 30 paise payment across two old entries', () => {
  const rows: Transaction[] = [0.1, 0.2, 0.3, 1].map((amount, index) => ({
    amount, id: String(index), customerId: sampleCustomer.id, shopId: sampleCustomer.shopId,
    date: index === 3 ? '2026-12-01' : '2026-01-01', type: index === 2 ? 'received' : 'gave',
    createdAt: index, updatedAt: index, syncStatus: 'synced'
  }));
  const summary = computeCustomerSummary(sampleCustomer, rows, 30, '2026-12-02');
  expect(summary.pending).toBe(1);
  expect(summary.oldestUnpaidDate).toBe('2026-12-01');
  expect(summary.isOverdue).toBe(false);
});
