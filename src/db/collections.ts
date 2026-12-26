import { db } from './dexie';

export async function restoreEntry(shopId: string, id: string) {
  await db.transaction('rw', db.customers, db.transactions, async () => {
    const row = await db.transactions.get(id);
    if (!row?.deletedAt || row.shopId !== shopId) throw new Error('Entry unavailable');
    const owner = await db.customers.get(row.customerId);
    if (!owner || owner.deletedAt || owner.shopId !== shopId) throw new Error('Customer unavailable');
    await db.transactions.update(id, {
      deletedAt: null, updatedAt: Math.max(Date.now(), row.updatedAt + 1), syncStatus: 'pending'
    });
  });
}

export async function savePlan(shopId: string, id: string, creditLimit?: number, promisedOn?: string) {
  await db.transaction('rw', db.customers, async () => {
    const row = await db.customers.get(id);
    if (!row || row.deletedAt || row.shopId !== shopId) throw new Error('Customer unavailable');
    await db.customers.update(id, {
      creditLimit, promisedOn, updatedAt: Math.max(Date.now(), row.updatedAt + 1), syncStatus: 'pending'
    });
  });
}
