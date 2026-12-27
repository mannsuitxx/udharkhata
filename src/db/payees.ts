import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppSettings } from '../types/ledger';
import { validUpi } from '../utils/collections';
import { db } from './dexie';

export function pendingPayee(settings: AppSettings, shopId: string) {
  if (settings.payeeSync?.shopId === shopId) return settings.payeeSync.pending;
  return settings.upiPayee?.shopId === shopId;
}

export async function saveShopPayee(shopId: string, payee?: AppSettings['upiPayee']) {
  if (payee && (payee.shopId !== shopId || !validUpi(payee.id) || !payee.name.trim())) {
    throw new Error('Invalid payee');
  }
  await db.transaction('rw', db.settings, async () => {
    const settings = await db.settings.get('default');
    if (settings?.activeShopId !== shopId) throw new Error('Shop changed');
    await db.settings.update('default', {
      upiPayee: payee,
      payeeSync: { shopId, pending: true, revision: crypto.randomUUID() }
    });
  });
}

export async function syncShopPayee(client: SupabaseClient, shopId: string) {
  const before = await db.settings.get('default');
  if (before?.activeShopId !== shopId) return;
  const local = before.upiPayee?.shopId === shopId ? before.upiPayee : undefined;
  const legacy = before.payeeSync?.shopId !== shopId;
  if (pendingPayee(before, shopId)) {
    // A pre-upgrade device may seed an empty account, never overwrite another device.
    const { error } = await client.from('shop_payees').upsert({
      shop_id: shopId, upi_id: local?.id ?? null, payee_name: local?.name ?? null
    }, { onConflict: 'shop_id', ignoreDuplicates: legacy });
    if (error) throw error;
  }
  const { data, error } = await client.from('shop_payees').select('upi_id,payee_name')
    .eq('shop_id', shopId).maybeSingle();
  if (error) throw error;
  if (!data && pendingPayee(before, shopId)) throw new Error('Payee sync incomplete');
  const remote = data?.upi_id ? {shopId, id: data.upi_id, name: data.payee_name} : undefined;
  if (remote && (!validUpi(remote.id) || !remote.name?.trim())) throw new Error('Invalid saved payee');
  if (!pendingPayee(before, shopId) && local?.id === remote?.id && local?.name === remote?.name) return;
  await db.transaction('rw', db.settings, async () => {
    const current = await db.settings.get('default');
    if (current?.activeShopId !== shopId || current.payeeSync?.revision !== before.payeeSync?.revision) return;
    await db.settings.update('default', {
      upiPayee: remote,
      payeeSync: { shopId, pending: false, revision: crypto.randomUUID() }
    });
  });
}
