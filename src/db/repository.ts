import type { AppLanguage } from '../i18n';
import type {
  AppSettings,
  BackupPayload,
  Customer,
  ShopProfile,
  Transaction,
  TransactionType
} from '../types/ledger';
import { validateBackupPayload } from '../utils/backup';
import { generateId } from '../utils/format';
import { db } from './dexie';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  language: 'gu',
  pinHash: null,
  overdueDays: 30,
  theme: 'light',
  ttsEnabled: true,
  ttsSpeakBalance: true,
  ttsRate: 0.9,
  ttsVolume: 1,
  activeShopId: null,
  activeOwnerId: null,
  lastServerCursor: null
};

export interface CreateShopInput {
  ownerId: string;
  shopName: string;
  ownerName: string;
  language: AppLanguage;
}

export interface UpdateShopInput {
  shopName?: string;
  ownerName?: string;
  language?: AppLanguage;
  overdueDays?: number;
}

export interface CreateCustomerInput {
  shopId: string;
  name: string;
  phone?: string;
  note?: string;
}

export interface UpdateCustomerInput {
  name: string;
  phone?: string;
  note?: string;
}

export interface CreateTransactionInput {
  shopId: string;
  customerId: string;
  type: TransactionType;
  amount: number;
  note?: string;
  date: string;
}

export interface UpdateTransactionInput {
  type: TransactionType;
  amount: number;
  note?: string;
  date: string;
}

/**
 * Offline-first repository backed by IndexedDB (Dexie).
 * Writes mark records as syncStatus='pending' with updatedAt timestamps
 * so the background syncEngine pushes them to Supabase Postgres.
 */
export interface LedgerRepository {
  initSettings(): Promise<AppSettings>;
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<AppSettings>;
  saveShopProfile(input: CreateShopInput): Promise<ShopProfile>;
  updateShopProfile(shopId: string, patch: UpdateShopInput): Promise<void>;
  addCustomer(input: CreateCustomerInput): Promise<Customer>;
  updateCustomer(id: string, input: UpdateCustomerInput): Promise<void>;
  deleteCustomer(id: string): Promise<void>;
  addTransaction(input: CreateTransactionInput): Promise<Transaction>;
  updateTransaction(id: string, input: UpdateTransactionInput): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  exportBackup(shopId: string): Promise<BackupPayload>;
  importBackup(
    shopId: string,
    payload: BackupPayload
  ): Promise<{ customers: number; transactions: number }>;
  clearLocalUserData(): Promise<void>;
}

export class DexieLedgerRepository implements LedgerRepository {
  async initSettings(): Promise<AppSettings> {
    const existing = await db.settings.get('default');
    if (!existing) {
      const savedLang =
        typeof window !== 'undefined' ? window.localStorage.getItem('udhaar_khata_lang') : null;
      const lang: AppLanguage =
        savedLang === 'gu' || savedLang === 'hi' || savedLang === 'en' || savedLang === 'mr'
          ? savedLang
          : 'gu';
      const fresh = { ...DEFAULT_SETTINGS, language: lang };
      await db.settings.put(fresh);
      return fresh;
    }
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...existing, id: 'default' };
    if (
      existing.ttsEnabled === undefined ||
      existing.ttsSpeakBalance === undefined ||
      existing.ttsRate === undefined ||
      existing.ttsVolume === undefined
    ) {
      await db.settings.put(merged);
    }
    return merged;
  }

  async getSettings(): Promise<AppSettings> {
    const s = await db.settings.get('default');
    if (s) return s;
    await db.settings.put(DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }

  async updateSettings(patch: Partial<Omit<AppSettings, 'id'>>): Promise<AppSettings> {
    return db.transaction('rw', db.settings, async () => {
      const current = await this.getSettings();
      const updated: AppSettings = { ...current, ...patch, id: 'default' };
      await db.settings.put(updated);
      return updated;
    });
  }

  async saveShopProfile(input: CreateShopInput): Promise<ShopProfile> {
    const now = Date.now();
    const currentSettings = await this.getSettings();
    const shop: ShopProfile = {
      id: generateId(),
      ownerId: input.ownerId,
      shopName: input.shopName.trim(),
      ownerName: input.ownerName.trim(),
      language: input.language,
      overdueDays: currentSettings.overdueDays || 30,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending'
    };

    await db.transaction('rw', db.shops, db.settings, async () => {
      await db.shops.put(shop);
      await db.settings.put({
        ...currentSettings,
        language: shop.language,
        activeShopId: shop.id,
        activeOwnerId: input.ownerId
      });
    });

    return shop;
  }

  async updateShopProfile(shopId: string, patch: UpdateShopInput): Promise<void> {
    const now = Date.now();
    const existing = await db.shops.get(shopId);
    if (!existing) return;

    const updated: ShopProfile = {
      ...existing,
      shopName: patch.shopName !== undefined ? patch.shopName.trim() : existing.shopName,
      ownerName: patch.ownerName !== undefined ? patch.ownerName.trim() : existing.ownerName,
      language: patch.language ?? existing.language,
      overdueDays: patch.overdueDays ?? existing.overdueDays,
      updatedAt: now,
      syncStatus: 'pending'
    };

    await db.transaction('rw', db.shops, db.settings, async () => {
      await db.shops.put(updated);
      const s = await this.getSettings();
      await db.settings.put({
        ...s,
        language: updated.language,
        overdueDays: updated.overdueDays
      });
    });
  }

  async addCustomer(input: CreateCustomerInput): Promise<Customer> {
    const now = Date.now();
    const customer: Customer = {
      id: generateId(),
      shopId: input.shopId,
      name: input.name.trim(),
      phone: input.phone?.trim() || undefined,
      note: input.note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'pending'
    };
    await db.customers.add(customer);
    return customer;
  }

  async updateCustomer(id: string, input: UpdateCustomerInput): Promise<void> {
    await db.customers.update(id, {
      name: input.name.trim(),
      phone: input.phone?.trim() || undefined,
      note: input.note?.trim() || undefined,
      updatedAt: Date.now(),
      syncStatus: 'pending'
    });
  }

  async deleteCustomer(id: string): Promise<void> {
    const now = Date.now();
    await db.transaction('rw', db.customers, db.transactions, async () => {
      const txs = await db.transactions.where('customerId').equals(id).toArray();
      for (const tx of txs) {
        if (!tx.deletedAt) {
          await db.transactions.update(tx.id, {
            deletedAt: now,
            updatedAt: now,
            syncStatus: 'pending'
          });
        }
      }
      await db.customers.update(id, {
        deletedAt: now,
        updatedAt: now,
        syncStatus: 'pending'
      });
    });
  }

  async addTransaction(input: CreateTransactionInput): Promise<Transaction> {
    const now = Date.now();
    const tx: Transaction = {
      id: generateId(),
      shopId: input.shopId,
      customerId: input.customerId,
      type: input.type,
      amount: Math.round(input.amount * 100) / 100,
      note: input.note?.trim() || undefined,
      date: input.date,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'pending'
    };
    await db.transactions.add(tx);
    return tx;
  }

  async updateTransaction(id: string, input: UpdateTransactionInput): Promise<void> {
    const existing = await db.transactions.get(id);
    const updatedAt = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
    await db.transactions.update(id, {
      type: input.type,
      amount: Math.round(input.amount * 100) / 100,
      note: input.note?.trim() || undefined,
      date: input.date,
      updatedAt,
      syncStatus: 'pending'
    });
  }

  async deleteTransaction(id: string): Promise<void> {
    const existing = await db.transactions.get(id);
    const now = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
    await db.transactions.update(id, {
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'pending'
    });
  }

  async exportBackup(shopId: string): Promise<BackupPayload> {
    const [allCustomers, allTransactions, settings] = await Promise.all([
      db.customers.where('shopId').equals(shopId).toArray(),
      db.transactions.where('shopId').equals(shopId).toArray(),
      this.getSettings()
    ]);

    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      customers: allCustomers.filter((c) => !c.deletedAt),
      transactions: allTransactions.filter((t) => !t.deletedAt),
      settings: {
        language: settings.language,
        overdueDays: settings.overdueDays,
        theme: settings.theme
      }
    };
  }

  async importBackup(
    shopId: string,
    payload: BackupPayload
  ): Promise<{ customers: number; transactions: number }> {
    const now = Date.now();

    if (!validateBackupPayload(payload)) throw new Error('Invalid backup');
    const validCustomers: Customer[] = payload.customers.map((c) => ({
      id: String(c.id),
      creditLimit: c.creditLimit,
      promisedOn: c.promisedOn,
      shopId,
      name: String(c.name).trim(),
      phone: c.phone ? String(c.phone).trim() : undefined,
      note: c.note ? String(c.note).trim() : undefined,
      createdAt: typeof c.createdAt === 'number' ? c.createdAt : now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'pending'
    }));

    const customerIds = new Set(validCustomers.map((c) => c.id));

    const validTransactions: Transaction[] = payload.transactions
      .filter((t) => customerIds.has(String(t.customerId)))
      .map((t) => ({
        id: String(t.id),
        shopId,
        customerId: String(t.customerId),
        type: t.type === 'received' ? 'received' : 'gave',
        amount: t.amount,
        note: t.note ? String(t.note).trim() : undefined,
        date: t.date,
        createdAt: typeof t.createdAt === 'number' ? t.createdAt : now,
        updatedAt: now,
        deletedAt: null,
        syncStatus: 'pending'
      }));

    await db.transaction('rw', db.customers, db.transactions, db.settings, async () => {
      // Soft-delete existing active records for this shop before restoring backup
      const existingCust = await db.customers.where('shopId').equals(shopId).toArray();
      for (const c of existingCust) {
        if (!c.deletedAt && !customerIds.has(c.id)) {
          await db.customers.update(c.id, {
            deletedAt: now,
            updatedAt: now,
            syncStatus: 'pending'
          });
        }
      }

      const importedTxIds = new Set(validTransactions.map((t) => t.id));
      const existingTx = await db.transactions.where('shopId').equals(shopId).toArray();
      for (const t of existingTx) {
        if (!t.deletedAt && !importedTxIds.has(t.id)) {
          await db.transactions.update(t.id, {
            deletedAt: now,
            updatedAt: now,
            syncStatus: 'pending'
          });
        }
      }

      if (validCustomers.length > 0) await db.customers.bulkPut(validCustomers);
      if (validTransactions.length > 0) await db.transactions.bulkPut(validTransactions);

      if (payload.settings) {
        const current = await this.getSettings();
        await db.settings.put({
          ...current,
          language: payload.settings.language ?? current.language,
          overdueDays: payload.settings.overdueDays ?? current.overdueDays,
          theme: payload.settings.theme ?? current.theme
        });
      }
    });

    return {
      customers: validCustomers.length,
      transactions: validTransactions.length
    };
  }

  async clearLocalUserData(): Promise<void> {
    await db.transaction('rw', db.shops, db.customers, db.transactions, db.settings, async () => {
      await db.shops.clear();
      await db.customers.clear();
      await db.transactions.clear();
      const s = await this.getSettings();
      await db.settings.put({
        ...s,
        pinHash: null,
        activeShopId: null,
        activeOwnerId: null,
        upiQr: undefined,
        biometric: false,
        upiPayee: undefined,
        payeeSync: undefined,
        pullCursors: undefined,
        lastServerCursor: null
      });
    });
  }
}

export const ledgerRepo: LedgerRepository = new DexieLedgerRepository();
