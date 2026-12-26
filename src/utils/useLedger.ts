import { useMemo } from 'react';
import type { Customer, Transaction } from '../types/ledger';
import { computeCustomerSummary, computeDashboardMetrics } from './ledgerMath';

export function useLedger(customers: Customer[], transactions: Transaction[], overdueDays: number) {
  // Group transactions by customerId
  const txByCustomer = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      const list = map.get(tx.customerId);
      if (list) list.push(tx);
      else map.set(tx.customerId, [tx]);
    }
    return map;
  }, [transactions]);

  const summaries = useMemo(() => {
    return customers.map((c) =>
      computeCustomerSummary(c, txByCustomer.get(c.id) ?? [], overdueDays)
    );
  }, [customers, txByCustomer, overdueDays]);

  const dashboardMetrics = useMemo(() => {
    return computeDashboardMetrics(summaries, transactions);
  }, [summaries, transactions]);

  return { txByCustomer, summaries, dashboardMetrics };
}
