import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../../db/dexie';
import { ledgerRepo } from '../../db/repository';
import { savePlan, restoreEntry } from '../../db/collections';
import { creditWarning, paymentUri, planQueue, report, runningBalances } from '../collections';
import { computeCustomerSummary } from '../ledgerMath';
import { queryLedger } from '../../voice/queries';
import type { Customer, Transaction } from '../../types/ledger';

const base = {shopId: crypto.randomUUID(), createdAt: 1, updatedAt: 1, syncStatus: 'synced' as const};
const customer: Customer = { ...base, id: crypto.randomUUID(), name: 'Ramesh', creditLimit: 500, promisedOn: '2026-12-28' };
const tx = (amount: number, date: string, type: Transaction['type'] = 'gave'): Transaction =>
  ({...base, id: crypto.randomUUID(), customerId: customer.id, date, amount, type});
const rows = [tx(100.25, '2026-09-01'), tx(200, '2026-11-10'), tx(99.5, '2026-12-25'), tx(150,'2026-12-26','received')];
const summary = computeCustomerSummary(customer, rows, 30, '2026-12-26');

describe('collection tools', () => {
  it('ages unpaid portions independently without offsetting another customer’s advance', () => {
    const other = { ...tx(500,'2026-12-22','received'), customerId: 'second' };
    expect(report([...rows,other], '2026-12', '2026-12-26')).toEqual({
      given:99.5, received:650, buckets:[99.5,0,150.25,0]
    });
    expect(runningBalances([...rows].reverse()).get(rows[3].id)).toBe(249.75);
  });

  it('warns only above the limit, accounting for an edited entry', () => {
    expect(creditWarning(summary,250.25)).toBeUndefined();
    expect(creditWarning(summary,250.26)).toBe('₹500');
    expect(creditWarning(summary,350,rows[1])).toBeUndefined();
    expect(creditWarning(summary,400,rows[3])).toBe('₹500');
  });

  it('hides settled promises and sorts by date', () => {
    const earlier = {...summary, customer:{...customer, promisedOn:'2026-12-20'}};
    expect(planQueue([summary, {...summary,pending:0}, earlier])).toEqual([earlier,summary]);
  });

  it('encodes special characters without changing the amount', () => {
    const params = new URL(paymentUri('sample@bank','A & B',1.15)).searchParams;
    expect(params.get('pn')).toBe('A & B');
    expect(params.get('am')).toBe('1.15');
    expect(() => paymentUri('bad','Shop',1)).toThrow();
    expect(() => paymentUri('sample@bank','Shop',0)).toThrow();
  });

  it.each(['Ramesh ka kitna baki hai','Ramesh balance','Ramesh નું કેટલું બાકી','Ramesh की बाकी','Ramesh शिल्लक'])('resolves %s', text => {
    expect(queryLedger(text,[summary])).toEqual({ kind:'balance', row:summary });
  });
  it('does not guess between ambiguous customers or swallow transaction amounts', () => {
    expect(queryLedger('Ramesh balance',[summary,summary])).toEqual({ kind:'balance', row:undefined });
    expect(queryLedger('aaj kitna aaya',[summary])).toEqual({kind:'today'});
    expect(queryLedger('aaj Ramesh 200 mila',[summary])).toBeNull();
  });
});

describe('offline repository', () => {
  it('saves, exports, imports, restores once and preserves sync state', async () => {
    await db.customers.add(customer);
    await db.transactions.bulkAdd(rows);
    await savePlan(base.shopId,customer.id,700,'2026-12-30');
    const backup = await ledgerRepo.exportBackup(base.shopId);
    expect(backup.customers[0].creditLimit).toBe(700);
    await savePlan(base.shopId,customer.id);
    await ledgerRepo.importBackup(base.shopId,backup);
    expect((await db.customers.get(customer.id))?.promisedOn).toBe('2026-12-30');
    const id = rows[0].id;
    await ledgerRepo.deleteTransaction(id);
    await expect(restoreEntry('other',id)).rejects.toThrow();
    await restoreEntry(base.shopId,id);
    expect(await db.transactions.get(id)).toMatchObject({deletedAt:null,syncStatus:'pending'});
    await expect(restoreEntry(base.shopId,id)).rejects.toThrow();
    await ledgerRepo.deleteCustomer(customer.id);
    await expect(restoreEntry(base.shopId,id)).rejects.toThrow();
  });
});
