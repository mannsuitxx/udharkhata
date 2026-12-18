import Dexie, { type EntityTable } from 'dexie';
import type { AppSettings, Customer, ShopProfile, Transaction } from '../types/ledger';

export class UdhaarKhataDB extends Dexie {
  shops!: EntityTable<ShopProfile, 'id'>;
  customers!: EntityTable<Customer, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;

  constructor() {
    super('udhaar_khata_db');

    this.version(1).stores({
      customers: 'id, name, phone, createdAt',
      transactions: 'id, customerId, type, date, createdAt',
      settings: 'id'
    });

    this.version(2)
      .stores({
        shops: 'id, ownerId, syncStatus',
        customers: 'id, shopId, name, phone, createdAt, updatedAt, deletedAt, syncStatus',
        transactions: 'id, shopId, customerId, type, date, createdAt, updatedAt, deletedAt, syncStatus',
        settings: 'id'
      })
      .upgrade(async (tx) => {
        // Remove v1 local demo records so multi-user accounts start clean
        await tx.table('customers').clear();
        await tx.table('transactions').clear();
        await tx.table('settings').clear();
      });
  }
}

export const db = new UdhaarKhataDB();
