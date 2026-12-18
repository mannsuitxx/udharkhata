import type { AppLanguage } from '../i18n';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Customer, ShopProfile, Transaction } from '../types/ledger';
import { db } from './dexie';
import { ledgerRepo } from './repository';

interface RemoteShopRow {
  id: string;
  owner_id: string;
  shop_name: string;
  owner_name: string;
  language: string;
  overdue_days: number;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
}

interface RemoteCustomerRow {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  deleted_at: string | null;
}

interface RemoteTransactionRow {
  id: string;
  shop_id: string;
  customer_id: string;
  type: 'gave' | 'received';
  amount: number | string;
  note: string | null;
  date: string;
  created_at: string;
  updated_at: string;
  server_updated_at: string;
  deleted_at: string | null;
}

export interface SyncResult {
  status: 'synced' | 'offline' | 'error';
  errorMessage?: string;
}

function toLanguage(lang: string): AppLanguage {
  return lang === 'gu' || lang === 'hi' || lang === 'en' || lang === 'mr' ? lang : 'gu';
}

function maxIso(a: string | null, b: string | null | undefined): string | null {
  if (!b) return a;
  if (!a) return b;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

let inFlightSync: Promise<SyncResult> | null = null;

/**
 * Fetches the authenticated user's shop from Supabase (used right after OTP login
 * before creating a new shop profile).
 */
export async function fetchRemoteShopForOwner(ownerId: string): Promise<ShopProfile | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  const { data, error } = await supabase
    .from('shops')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as RemoteShopRow;

  const shop: ShopProfile = {
    id: row.id,
    ownerId: row.owner_id,
    shopName: row.shop_name,
    ownerName: row.owner_name,
    language: toLanguage(row.language),
    overdueDays: row.overdue_days || 30,
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.updated_at),
    syncStatus: 'synced'
  };

  await db.shops.put(shop);
  const s = await ledgerRepo.getSettings();
  await ledgerRepo.updateSettings({
    language: shop.language,
    overdueDays: shop.overdueDays,
    activeShopId: shop.id,
    activeOwnerId: ownerId,
    // Keep pinHash local-only
    pinHash: s.pinHash
  });

  return shop;
}

export async function syncWithCloud(shopId: string): Promise<SyncResult> {
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async (): Promise<SyncResult> => {
    if (!isSupabaseConfigured || !supabase) {
      return { status: 'offline' };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { status: 'offline' };
    }

    try {
      const settings = await ledgerRepo.getSettings();

      // 1. PUSH pending shop profile
      const localShop = await db.shops.get(shopId);
      if (localShop && localShop.syncStatus === 'pending') {
        const { error: shopErr } = await supabase.rpc('sync_upsert_shop', {
          p_id: localShop.id,
          p_shop_name: localShop.shopName,
          p_owner_name: localShop.ownerName,
          p_language: localShop.language,
          p_overdue_days: localShop.overdueDays,
          p_created_at: new Date(localShop.createdAt).toISOString(),
          p_updated_at: new Date(localShop.updatedAt).toISOString()
        });
        if (shopErr) throw shopErr;
        await db.shops.update(localShop.id, { syncStatus: 'synced' });
      }

      // 2. PUSH pending customers BEFORE transactions (composite FK dependency)
      const pendingCustomers = await db.customers
        .where('shopId')
        .equals(shopId)
        .filter((c) => c.syncStatus === 'pending')
        .toArray();

      if (pendingCustomers.length > 0) {
        const customerPayload = pendingCustomers.map((c) => ({
          id: c.id,
          shop_id: c.shopId,
          name: c.name,
          phone: c.phone ?? null,
          note: c.note ?? null,
          created_at: new Date(c.createdAt).toISOString(),
          updated_at: new Date(c.updatedAt).toISOString(),
          deleted_at: c.deletedAt ? new Date(c.deletedAt).toISOString() : null
        }));
        const { error: custErr } = await supabase.rpc('sync_upsert_customers', {
          p_rows: customerPayload
        });
        if (custErr) throw custErr;

        await db.transaction('rw', db.customers, async () => {
          for (const c of pendingCustomers) {
            const current = await db.customers.get(c.id);
            // Only mark synced if no newer offline edit happened mid-flight
            if (current && current.updatedAt === c.updatedAt) {
              await db.customers.update(c.id, { syncStatus: 'synced' });
            }
          }
        });
      }

      // 3. PUSH pending transactions
      const pendingTransactions = await db.transactions
        .where('shopId')
        .equals(shopId)
        .filter((t) => t.syncStatus === 'pending')
        .toArray();

      if (pendingTransactions.length > 0) {
        const txPayload = pendingTransactions.map((t) => ({
          id: t.id,
          shop_id: t.shopId,
          customer_id: t.customerId,
          type: t.type,
          amount: t.amount,
          note: t.note ?? null,
          date: t.date,
          created_at: new Date(t.createdAt).toISOString(),
          updated_at: new Date(t.updatedAt).toISOString(),
          deleted_at: t.deletedAt ? new Date(t.deletedAt).toISOString() : null
        }));
        const { error: txErr } = await supabase.rpc('sync_upsert_transactions', {
          p_rows: txPayload
        });
        if (txErr) throw txErr;

        await db.transaction('rw', db.transactions, async () => {
          for (const t of pendingTransactions) {
            const current = await db.transactions.get(t.id);
            if (current && current.updatedAt === t.updatedAt) {
              await db.transactions.update(t.id, { syncStatus: 'synced' });
            }
          }
        });
      }

      // 4. PULL remote changes using server_updated_at cursor
      let nextCursor = settings.lastServerCursor;

      // Pull shop updates
      let shopQuery = supabase.from('shops').select('*').eq('id', shopId);
      if (settings.lastServerCursor) {
        shopQuery = shopQuery.gte('server_updated_at', settings.lastServerCursor);
      }
      const { data: pulledShops, error: pullShopErr } = await shopQuery;
      if (pullShopErr) throw pullShopErr;

      for (const r of (pulledShops ?? []) as RemoteShopRow[]) {
        nextCursor = maxIso(nextCursor, r.server_updated_at);
        const remoteUpdated = Date.parse(r.updated_at);
        const local = await db.shops.get(r.id);
        if (!local || (remoteUpdated > local.updatedAt && local.syncStatus !== 'pending')) {
          const mergedShop: ShopProfile = {
            id: r.id,
            ownerId: r.owner_id,
            shopName: r.shop_name,
            ownerName: r.owner_name,
            language: toLanguage(r.language),
            overdueDays: r.overdue_days || 30,
            createdAt: Date.parse(r.created_at),
            updatedAt: remoteUpdated,
            syncStatus: 'synced'
          };
          await db.shops.put(mergedShop);
          await ledgerRepo.updateSettings({
            language: mergedShop.language,
            overdueDays: mergedShop.overdueDays
          });
        }
      }

      // Pull customers
      let custQuery = supabase
        .from('customers')
        .select('*')
        .eq('shop_id', shopId)
        .order('server_updated_at', { ascending: true });
      if (settings.lastServerCursor) {
        custQuery = custQuery.gte('server_updated_at', settings.lastServerCursor);
      }
      const { data: pulledCustomers, error: pullCustErr } = await custQuery;
      if (pullCustErr) throw pullCustErr;

      await db.transaction('rw', db.customers, async () => {
        for (const r of (pulledCustomers ?? []) as RemoteCustomerRow[]) {
          nextCursor = maxIso(nextCursor, r.server_updated_at);
          const remoteUpdated = Date.parse(r.updated_at);
          const local = await db.customers.get(r.id);

          if (local && local.syncStatus === 'pending' && local.updatedAt >= remoteUpdated) {
            continue;
          }
          if (!local || remoteUpdated > local.updatedAt) {
            const merged: Customer = {
              id: r.id,
              shopId: r.shop_id,
              name: r.name,
              phone: r.phone ?? undefined,
              note: r.note ?? undefined,
              createdAt: Date.parse(r.created_at),
              updatedAt: remoteUpdated,
              deletedAt: r.deleted_at ? Date.parse(r.deleted_at) : null,
              syncStatus: 'synced'
            };
            await db.customers.put(merged);
          }
        }
      });

      // Pull transactions
      let txQuery = supabase
        .from('transactions')
        .select('*')
        .eq('shop_id', shopId)
        .order('server_updated_at', { ascending: true });
      if (settings.lastServerCursor) {
        txQuery = txQuery.gte('server_updated_at', settings.lastServerCursor);
      }
      const { data: pulledTx, error: pullTxErr } = await txQuery;
      if (pullTxErr) throw pullTxErr;

      await db.transaction('rw', db.transactions, async () => {
        for (const r of (pulledTx ?? []) as RemoteTransactionRow[]) {
          nextCursor = maxIso(nextCursor, r.server_updated_at);
          const remoteUpdated = Date.parse(r.updated_at);
          const local = await db.transactions.get(r.id);

          if (local && local.syncStatus === 'pending' && local.updatedAt >= remoteUpdated) {
            continue;
          }
          if (!local || remoteUpdated > local.updatedAt) {
            const merged: Transaction = {
              id: r.id,
              shopId: r.shop_id,
              customerId: r.customer_id,
              type: r.type,
              amount: Number(r.amount),
              note: r.note ?? undefined,
              date: r.date,
              createdAt: Date.parse(r.created_at),
              updatedAt: remoteUpdated,
              deletedAt: r.deleted_at ? Date.parse(r.deleted_at) : null,
              syncStatus: 'synced'
            };
            await db.transactions.put(merged);
          }
        }
      });

      if (nextCursor && nextCursor !== settings.lastServerCursor) {
        await ledgerRepo.updateSettings({ lastServerCursor: nextCursor });
      }

      return { status: 'synced' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      return { status: 'error', errorMessage: msg };
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}
