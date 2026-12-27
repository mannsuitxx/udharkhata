import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronRight, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Reports } from '../components/Reports';
import type { Transaction, CustomerSummary, DashboardMetrics } from '../types/ledger';
import { formatINR } from '../utils/format';

interface DashboardPageProps {
  rows: Transaction[];
  summaries: CustomerSummary[];
  metrics: DashboardMetrics;
  overdueDaysThreshold: number;
  onSelectCustomer: (customerId: string) => void;
  onViewOverdue: () => void;
}

export function DashboardPage({
  rows, summaries, metrics, overdueDaysThreshold, onSelectCustomer, onViewOverdue
}: DashboardPageProps) {
  const { t, i18n } = useTranslation();
  const overdue = metrics.overdueCount > 0;
  const date = new Intl.DateTimeFormat(i18n.language, {day:'numeric', month:'short', year:'numeric'}).format(new Date());
  return (
    <div className="summary-view pb-28">
      <header className="page-heading">
        <h2>{t('dashboard.title')}</h2>
        <time>{date}</time>
      </header>
      <section className="market-card overview">
        <div>
          <span>{t('dashboard.marketPending')}</span>
          <strong>{formatINR(metrics.totalMarketPending)}</strong>
        </div>
        <div className="cash-flow">
          <div>
            <span><ArrowDownLeft size={17} aria-hidden="true"/>{t('dashboard.todayCollections')}</span>
            <b>{formatINR(metrics.todayCollections)}</b>
          </div>
          <div>
            <span><ArrowUpRight size={17} aria-hidden="true"/>{t('dashboard.todayGiven')}</span>
            <b>{formatINR(metrics.todayGiven)}</b>
          </div>
        </div>
      </section>
      <button className="overdue-link" data-overdue={overdue} onClick={onViewOverdue}>
        {overdue ? <AlertTriangle aria-hidden="true"/> : <CheckCircle2 aria-hidden="true"/>}
        <span>{t('dashboard.overdueCustomers')}
          <small>{t('dashboard.overdueSub', {days:overdueDaysThreshold})}</small>
        </span>
        <b>{metrics.overdueCount}</b><ChevronRight size={18} aria-hidden="true"/>
      </button>
      <div className="report-grid">
        <Reports rows={rows} summaries={summaries} select={onSelectCustomer} />
        <section className="report-panel highest-dues">
          <h3><Users size={19} aria-hidden="true"/>{t('dashboard.topDues')}</h3>
          {metrics.top5Dues.length === 0 && <p className="empty-report">{t('dashboard.noDues')}</p>}
          {metrics.top5Dues.map((item, idx) => (
            <button key={item.customer.id} className="report-row" onClick={() => onSelectCustomer(item.customer.id)}>
              <span className="rank">{idx+1}</span>
              <span className="grow min-w-0">{item.customer.name}
                <small>{t(item.isOverdue ? 'status.overdue' : 'status.pending')}
                  {item.customer.phone && ' · •••• ' + item.customer.phone.slice(-4)}</small>
              </span>
              <b>{formatINR(item.pending)}</b><ChevronRight size={16} aria-hidden="true"/>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
