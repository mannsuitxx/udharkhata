import { syncShopPayee } from './payees';
import { pages, type PageKey } from './pages';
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
  credit_limit?: number | string | null;
  promised_on?: string | null;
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
  if (!isSupabaseConfigured || !supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { status: 'offline' };
  }

  inFlightSync = (async (): Promise<SyncResult> => {
    try {
      if (!supabase) return { status: 'offline' };
      const settings = await ledgerRepo.getSettings();

      // 1. PUSH pending shop profile
      const localShop = await db.shops.get(shopId);
      // A queued write can wake up before React handles the online event.
      const { data: access, error } = await supabase.rpc('uk_access').abortSignal(AbortSignal.timeout(10000));
      if (error || !localShop || access?.owner !== localShop.ownerId || typeof access.allowed !== 'boolean') {
        throw new Error('Unable to check shop access');
      }
      if (!access.allowed) {
        localStorage.setItem('uk-paused-' + localShop.ownerId, '1');
        window.dispatchEvent(new CustomEvent('uk-paused', { detail: localShop.ownerId }));
        return { status: 'error', errorMessage: 'Shop paused' };
      }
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
        await db.transaction('rw', db.shops, async () => {
          if ((await db.shops.get(localShop.id))?.updatedAt === localShop.updatedAt) {
            await db.shops.update(localShop.id, { syncStatus: 'synced' });
          }
        });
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
          credit_limit: c.creditLimit ?? null,
          promised_on: c.promisedOn ?? null,
          note: c.note ?? null,
          created_at: new Date(c.createdAt).toISOString(),
          updated_at: new Date(c.updatedAt).toISOString(),
          deleted_at: c.deletedAt ? new Date(c.deletedAt).toISOString() : null
        }));
        const { error: custErr } = await supabase.rpc('sync_upsert_customers_v2', {
          p_rows: customerPayload
        });
        if (custErr) {
          // Legacy servers can still accept edits without plan fields.
          if (custErr.code !== 'PGRST202' || pendingCustomers.some(c => c.creditLimit || c.promisedOn)) throw custErr;
          const legacy = await supabase.rpc('sync_upsert_customers', { p_rows: customerPayload });
          if (legacy.error) throw legacy.error;
        }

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

      // First upgrade replays both tables to recover rows skipped by the old shared cursor.
      const previous = settings.pullCursors?.shopId === shopId ? settings.pullCursors : undefined;
      let customers = previous?.customers ?? null;
      let transactions = previous?.transactions ?? null;
      const client = supabase;
      const readPage = async (table: 'customers' | 'transactions', since: string | null, after?: PageKey) => {
        let query = client.from(table).select('*').eq('shop_id', shopId)
          .order('server_updated_at').order('id').limit(500);
        if (since) query = query.gte('server_updated_at', since);
        if (after) {
          const stamp = after.server_updated_at;
          query = query.or(`server_updated_at.gt.${stamp},and(server_updated_at.eq.${stamp},id.gt.${after.id})`);
        }
        const { data, error } = await query;
        if (error) throw error;
        return data ?? [];
      };

      // Pull customers
      for await (const page of pages<RemoteCustomerRow>((after) => readPage('customers', previous?.customers ?? null, after))) {
        await db.transaction('rw', db.customers, async () => {
          for (const r of page) {
            customers = maxIso(customers, r.server_updated_at);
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
                creditLimit: r.credit_limit == null ? undefined : Number(r.credit_limit),
                promisedOn: r.promised_on ?? undefined,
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
      }

      // Pull transactions
      for await (const page of pages<RemoteTransactionRow>((after) => readPage('transactions', previous?.transactions ?? null, after))) {
        await db.transaction('rw', db.transactions, async () => {
          for (const r of page) {
            transactions = maxIso(transactions, r.server_updated_at);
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
      }

      if (nextCursor !== settings.lastServerCursor || customers !== previous?.customers || transactions !== previous?.transactions) {
        await ledgerRepo.updateSettings({ lastServerCursor: nextCursor, pullCursors: { shopId, customers, transactions } });
      }

      await syncShopPayee(supabase, shopId);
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
