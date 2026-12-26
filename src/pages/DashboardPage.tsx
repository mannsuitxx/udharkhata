import { Reports } from '../components/Reports';
import type { Transaction, CustomerSummary } from '../types/ledger';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ChevronRight, IndianRupee } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardMetrics } from '../types/ledger';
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
  rows, summaries, metrics,
  overdueDaysThreshold,
  onSelectCustomer,
  onViewOverdue
}: DashboardPageProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4 pb-28">
      <h2 className="px-1 text-lg font-extrabold">{t('dashboard.title')}</h2>

      {/* Total Pending in Market */}
      <div
        className="rounded-3xl p-5 shadow-sm"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          <IndianRupee className="h-4 w-4" aria-hidden="true" />
          <span>{t('dashboard.marketPending')}</span>
        </div>
        <p
          className="tabular-nums mt-2 text-4xl font-black"
          style={{ color: metrics.totalMarketPending > 0 ? 'var(--due)' : 'var(--paid)' }}
        >
          {formatINR(metrics.totalMarketPending)}
        </p>
      </div>

      {/* Today's Collections & Today's Given */}
      <div className="grid grid-cols-2 gap-3">
        <div
          className="rounded-2xl p-4 shadow-xs"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--paid)' }}>
            <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('dashboard.todayCollections')}</span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-extrabold" style={{ color: 'var(--paid)' }}>
            {formatINR(metrics.todayCollections)}
          </p>
        </div>

        <div
          className="rounded-2xl p-4 shadow-xs"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--due)' }}>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('dashboard.todayGiven')}</span>
          </div>
          <p className="tabular-nums mt-2 text-2xl font-extrabold" style={{ color: 'var(--due)' }}>
            {formatINR(metrics.todayGiven)}
          </p>
        </div>
      </div>

      <Reports rows={rows} summaries={summaries} select={onSelectCustomer} />
      {/* Overdue Customers Count */}
      <button
        type="button"
        onClick={onViewOverdue}
        className="flex min-h-18 w-full items-center justify-between rounded-2xl p-4 text-left shadow-xs transition active:scale-[0.99]"
        style={{
          backgroundColor: metrics.overdueCount > 0 ? 'var(--due-bg)' : 'var(--paid-bg)',
          border: `1.5px solid ${metrics.overdueCount > 0 ? 'color-mix(in srgb, var(--due) 45%, transparent)' : 'color-mix(in srgb, var(--paid) 35%, transparent)'}`
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'var(--bg-card)',
              color: metrics.overdueCount > 0 ? 'var(--due)' : 'var(--paid)'
            }}
          >
            {metrics.overdueCount > 0 ? (
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="text-base font-bold">{t('dashboard.overdueCustomers')}</p>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              {t('dashboard.overdueSub', { days: overdueDaysThreshold })}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <span
            className="tabular-nums text-3xl font-black"
            style={{ color: metrics.overdueCount > 0 ? 'var(--due)' : 'var(--paid)' }}
          >
            {metrics.overdueCount}
          </span>
          <ChevronRight className="h-5 w-5 opacity-60" aria-hidden="true" />
        </div>
      </button>

      {/* Top 5 Customers with Highest Dues */}
      <section className="space-y-2.5">
        <h3 className="px-1 text-sm font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          {t('dashboard.topDues')}
        </h3>

        {metrics.top5Dues.length === 0 ? (
          <div
            className="flex items-center justify-center gap-2 rounded-2xl p-6 text-center text-sm font-bold"
            style={{
              backgroundColor: 'var(--paid-bg)',
              color: 'var(--paid)'
            }}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{t('dashboard.noDues')}</span>
          </div>
        ) : (
          <ul className="space-y-2">
            {metrics.top5Dues.map((item, idx) => (
              <li key={item.customer.id}>
                <button
                  type="button"
                  onClick={() => onSelectCustomer(item.customer.id)}
                  className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left shadow-xs transition active:scale-[0.99]"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)'
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-main)' }}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-base font-bold">{item.customer.name}</p>
                      <StatusBadge
                        status={item.status}
                        overdueDays={item.oldestUnpaidDays}
                        compact
                      />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="tabular-nums text-xl font-extrabold" style={{ color: 'var(--due)' }}>
                      {formatINR(item.pending)}
                    </span>
                    <ChevronRight className="h-5 w-5 opacity-40" aria-hidden="true" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
