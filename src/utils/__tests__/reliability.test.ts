import { describe, expect, it } from 'vitest';
import { pages } from '../../db/pages';
import { validateBackupPayload } from '../backup';

const customer = { id: '11111111-1111-4111-8111-111111111111', name: 'Shop customer' };
const entry = {
  id: '22222222-2222-4222-8222-222222222222',
  customerId: customer.id, amount: 1.15, type: 'received', date: '2024-02-29'
};
const backup = { version: 2, customers: [customer], transactions: [entry] };

describe('backup preflight', () => {
  it('accepts a real leap day and a paise amount', () => {
    expect(validateBackupPayload(backup)).toEqual(backup);
  });
  it.each([
    { amount: 0 }, { amount: -1 }, { amount: 1.001 }, { amount: Infinity },
    { amount: 1e10 }, { date: '2025-02-29' }, { customerId: entry.id }, { id: '' }, { id: 't1' }
  ])('rejects invalid transaction %o', patch => {
    expect(validateBackupPayload({ ...backup, transactions: [{ ...entry, ...patch }] })).toBeNull();
  });
  it.each([
    { transactions: [entry, entry] }, { customers: [customer, customer] },
    { settings: { overdueDays: -5 } }, { version: 99 }
  ])('rejects malformed payload %o', patch => {
    expect(validateBackupPayload({ ...backup, ...patch })).toBeNull();
  });
});

describe('sync pagination', () => {
  const rows = Array.from({ length: 1201 }, (_, i) => ({
    id: String(i).padStart(4, '0'), server_updated_at: '2026-12-01T00:00:00Z'
  }));
  it('continues through short pages and ties until no records remain', async () => {
    const pulled = [];
    for await (const page of pages(async after =>
      rows.filter(row => !after || row.id > after.id).slice(0, 150)
    )) pulled.push(...page);
    expect(pulled).toEqual(rows);
  });
  it('stops if the server ignores the cursor', async () => {
    const stream = pages(async () => rows);
    await stream.next();
    await expect(stream.next()).rejects.toThrow('did not advance');
  });
});
