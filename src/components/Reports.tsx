import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomerSummary, Transaction } from '../types/ledger';
import { formatINR, getTodayDateString } from '../utils/format';
import { planQueue, report } from '../utils/collections';

export function Reports({ rows, summaries, select }: {
  rows: Transaction[]; summaries: CustomerSummary[]; select: (id: string) => void;
}) {
  const { t } = useTranslation();
  const today = getTodayDateString();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { given, received, buckets } = useMemo(() => report(rows, month, today), [rows, month, today]);
  const queue = planQueue(summaries);
  return <>
    <section className="space-y-3 rounded-2xl p-4 shadow-xs" style={{ background: 'var(--bg-card)' }}>
      <h3 className="font-bold">{t('tools.plan')} · {queue.length}</h3>
      <p className="text-sm">{t('tools.today')} · {formatINR(queue.reduce((n,s) =>
        n + (s.customer.promisedOn! <= today ? s.pending : 0), 0))}</p>
      {queue.map(({ customer, pending }) =>
        <button key={customer.id} onClick={() => select(customer.id)}
          className="flex min-h-12 w-full items-center justify-between gap-2 border-t text-left">
          <span className="min-w-0 break-words">{customer.name}
            <small className="block" style={{color: customer.promisedOn! <= today ? 'var(--due)' : 'var(--text-muted)'}}>
              {customer.promisedOn}
            </small>
          </span>
          <b>{formatINR(pending)}</b>
        </button>)}
    </section>
    <section className="space-y-3 rounded-2xl p-4 shadow-xs" style={{ background: 'var(--bg-card)' }}>
      <label className="flex flex-wrap items-center justify-between gap-2 font-bold">
        {t('tools.month')}
        <input type="month" required className="min-h-12 rounded-lg border px-2" value={month}
          onChange={e => { if (e.target.value) setMonth(e.target.value); }} />
      </label>
      <div className="flex flex-wrap justify-between gap-2">
        <span>{t('actions.gave')} <b>{formatINR(given)}</b></span>
        <span>{t('actions.received')} <b>{formatINR(received)}</b></span>
      </div>
      <h3 className="border-t pt-3 font-bold">{t('tools.age')}</h3>
      {buckets.map((n,i) => <div key={i} className="grid grid-cols-[4rem_1fr_auto] items-center gap-2 text-sm">
        <span>{['0–7','8–30','31–60','61+'][i]}</span>
        <div className="h-2 rounded-full" style={{ background: 'var(--bg-subtle)' }}>
          <div className="h-full rounded-full" style={{ width: 100*n/Math.max(1,...buckets)+'%', background: i > 1 ? 'var(--due)' : 'var(--primary)' }} />
        </div>
        <b>{formatINR(n)}</b>
      </div>)}
    </section>
  </>;
}
