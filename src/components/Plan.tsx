import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { restoreEntry, savePlan } from '../db/collections';
import type { Customer, Transaction } from '../types/ledger';
import { formatINR } from '../utils/format';

export function Plan({ customer, deleted, sync }: {
  customer: Customer; deleted: Transaction[]; sync: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      sync();
      setStatus(t('tools.saved'));
    } catch {
      setStatus(t('tools.failed'));
    } finally { setBusy(false); }
  }
  return <section className="space-y-2 rounded-2xl p-4 shadow-xs" style={{ background: 'var(--bg-card)' }}>
    <details onToggle={() => setStatus('')}>
      <summary className="cursor-pointer py-2 font-bold">
        {t('tools.plan')} {customer.creditLimit && ' · ' + formatINR(customer.creditLimit)} {customer.promisedOn}
      </summary>
      <form className="space-y-2" key={String(customer.creditLimit) + customer.promisedOn}
        onChange={() => setStatus('')} onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void run(() => savePlan(customer.shopId, customer.id, Number(data.get('limit')) || undefined,
            String(data.get('promise')) || undefined));
        }}>
        <label className="block text-sm">{t('tools.limit')} (₹)
          <input name="limit" type="number" min="0.01" max="9999999999.99" step="0.01"
            defaultValue={customer.creditLimit} className="block min-h-12 w-full rounded-xl border px-3" />
        </label>
        <label className="block text-sm">{t('tools.promise')}
          <input name="promise" type="date" defaultValue={customer.promisedOn}
            className="block min-h-12 w-full rounded-xl border px-3" />
        </label>
        <button disabled={busy} className="min-h-12 w-full rounded-xl font-bold text-white"
          style={{ background: 'var(--primary)' }}>{t('actions.save')}</button>
      </form>
    </details>
    {deleted.length > 0 && <details>
      <summary className="cursor-pointer py-2 font-semibold">{t('tools.deleted')} · {deleted.length}</summary>
      {deleted.map(tx => <div key={tx.id} className="flex items-center justify-between gap-2 border-t py-2 text-sm">
        <span>{tx.date} · {t('actions.'+tx.type)} {formatINR(tx.amount)}<br/>{tx.note}</span>
        <button disabled={busy} className="min-h-12 font-bold" onClick={() => {
          if (window.confirm(t('tools.restore') + ' · ' + t('actions.'+tx.type) + ' ' + formatINR(tx.amount) + '?'))
            void run(() => restoreEntry(customer.shopId, tx.id));
        }}>{t('tools.restore')}</button>
      </div>)}
    </details>}
    <div role="status" className="text-sm">{status}</div>
  </section>;
}
