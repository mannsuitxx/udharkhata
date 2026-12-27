import { useMemo, useState } from 'react';
import { BarChart3, CalendarDays, ChevronRight, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CustomerSummary, Transaction } from '../types/ledger';
import { formatINR, getTodayDateString, parseLocalDate } from '../utils/format';
import { planQueue, report } from '../utils/collections';

export function Reports({ rows, summaries, select }: {
  rows: Transaction[]; summaries: CustomerSummary[]; select: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const today = getTodayDateString();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { given, received, buckets } = useMemo(() => report(rows, month, today), [rows, month, today]);
  const queue = planQueue(summaries);
  const due = queue.reduce((n,s) => n + (s.customer.promisedOn! <= today ? s.pending : 0), 0);
  const date = new Intl.DateTimeFormat(i18n.language, {day:'numeric',month:'short',year:'numeric'});
  const total = buckets.reduce((sum,n)=>sum+n,0);
  return <>
    <section className="report-panel monthly">
      <h3><BarChart3 size={19} aria-hidden="true"/><label htmlFor="report-month">{t('tools.month')}</label></h3>
      <input id="report-month" type="month" required value={month}
        onChange={e => { if (e.target.value) setMonth(e.target.value); }} />
      <div className="month-figures" aria-live="polite">
        <span>{t('actions.gave')}<b>{formatINR(given)}</b></span>
        <span>{t('actions.received')}<b>{formatINR(received)}</b></span>
      </div>
    </section>
    <section className="report-panel collection-queue">
      <h3><CalendarDays size={19} aria-hidden="true"/>{t('tools.plan')}<span>{queue.length}</span></h3>
      {queue.length === 0 ? <p className="empty-report">{t('dashboard.noPlans')}</p> : <>
        <div className="due-now">{t('tools.today')} <b>{formatINR(due)}</b></div>
        <div className="plan-list">
          {queue.map(({ customer, pending }) =>
            <button className="report-row" key={customer.id} onClick={() => select(customer.id)}>
              <span className="grow min-w-0">{customer.name}
                <small><time dateTime={customer.promisedOn!} style={{color:customer.promisedOn! <= today ? 'var(--due)' : undefined}}>
                  {date.format(parseLocalDate(customer.promisedOn!))}
                </time></small>
              </span>
              <b>{formatINR(pending)}</b><ChevronRight size={16} aria-hidden="true"/>
            </button>)}
        </div>
      </>}
    </section>
    <section className="report-panel aging">
      <h3><Clock size={19} aria-hidden="true"/>{t('tools.age')}</h3>
      {total === 0 ? <p className="empty-report">{t('dashboard.noDues')}</p> :
        buckets.map((n,i) => <div key={i} className="age-row">
          <span>{['0–7','8–30','31–60','61+'][i]}</span>
          <div aria-hidden="true"><div style={{width:100*n/total+'%',background:i>1?'var(--due)':'var(--primary)'}} /></div>
          <b>{formatINR(n)}</b>
        </div>)}
    </section>
  </>;
}
