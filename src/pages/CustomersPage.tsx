import { Phone, Search, UserPlus, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../components/StatusBadge';
import type { CustomerSummary } from '../types/ledger';
import { formatINR } from '../utils/format';

export type CustomerFilter = 'all' | 'overdue' | 'pending' | 'paid';

interface CustomersPageProps {
  summaries: CustomerSummary[];
  totalMarketPending: number;
  filter: CustomerFilter;
  onFilterChange: (filter: CustomerFilter) => void;
  onSelectCustomer: (customerId: string) => void;
  onAddFirstCustomer: () => void;
}

export function CustomersPage({
  summaries,
  totalMarketPending,
  filter,
  onFilterChange,
  onSelectCustomer,
  onAddFirstCustomer
}: CustomersPageProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    let overdue = 0;
    let pending = 0;
    let paid = 0;
    for (const s of summaries) {
      if (s.status === 'overdue') overdue++;
      else if (s.status === 'pending') pending++;
      else paid++;
    }
    return { all: summaries.length, overdue, pending, paid };
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return summaries
      .filter((s) => {
        if (filter === 'overdue') return s.status === 'overdue';
        if (filter === 'pending') return s.pending > 0;
        if (filter === 'paid') return s.pending <= 0;
        return true;
      })
      .filter((s) => {
        if (!q) return true;
        return (
          s.customer.name.toLowerCase().includes(q) ||
          (s.customer.phone && s.customer.phone.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        // Overdue first, then highest pending, then newest
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.pending !== b.pending) return b.pending - a.pending;
        return b.customer.createdAt - a.customer.createdAt;
      });
  }, [summaries, filter, query]);

  const filterChips: Array<{ id: CustomerFilter; label: string; count: number }> = [
    { id: 'all', label: t('status.all'), count: counts.all },
    { id: 'overdue', label: t('status.overdue'), count: counts.overdue },
    { id: 'pending', label: t('status.pending'), count: counts.pending + counts.overdue },
    { id: 'paid', label: t('status.paid'), count: counts.paid }
  ];

  return (
    <div className="space-y-3.5 pb-28">
      {/* Compact total pending bar */}
      <div
        className="flex items-center justify-between rounded-2xl px-4 py-3 shadow-xs"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            {t('customers.totalPending')}
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {t('customers.customerCount', { count: summaries.length })}
          </p>
        </div>
        <p
          className="tabular-nums text-2xl font-extrabold"
          style={{ color: totalMarketPending > 0 ? 'var(--due)' : 'var(--paid)' }}
        >
          {formatINR(totalMarketPending)}
        </p>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2"
          style={{ color: 'var(--text-muted)' }}
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('customers.searchPlaceholder')}
          aria-label={t('customers.searchPlaceholder')}
          className="min-h-12 w-full rounded-2xl border pr-11 pl-11 text-base shadow-xs"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-main)'
          }}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={t('actions.clear')}
            className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Filter Chips */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filterChips.map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onFilterChange(chip.id)}
              aria-pressed={active}
              className="min-h-10 shrink-0 rounded-full px-3.5 text-xs font-bold transition"
              style={{
                backgroundColor: active ? 'var(--primary)' : 'var(--bg-card)',
                color: active ? 'var(--primary-text)' : 'var(--text-main)',
                border: `1px solid ${active ? 'var(--primary)' : 'var(--border-subtle)'}`
              }}
            >
              {chip.label} ({chip.count})
            </button>
          );
        })}
      </div>

      {/* Customer Cards */}
      {summaries.length === 0 ? (
        <div
          className="flex flex-col items-center rounded-3xl p-8 text-center"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div
            className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
          >
            <Users className="h-8 w-8" />
          </div>
          <p className="text-lg font-extrabold">{t('customers.emptyTitle')}</p>
          <p className="mt-1 mb-5 text-sm" style={{ color: 'var(--text-muted)' }}>
            {t('customers.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={onAddFirstCustomer}
            className="inline-flex min-h-13 items-center gap-2 rounded-2xl px-6 text-base font-extrabold shadow-sm transition active:scale-95"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-text)' }}
          >
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <span>{t('customers.addFirstButton')}</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-2xl p-6 text-center text-sm font-semibold"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)'
          }}
        >
          {t('customers.noMatch')}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {filtered.map((item) => (
            <li key={item.customer.id}>
              <button
                type="button"
                onClick={() => onSelectCustomer(item.customer.id)}
                className="flex min-h-20 w-full items-center justify-between gap-3 rounded-2xl p-4 text-left shadow-xs transition active:scale-[0.99]"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: item.isOverdue
                    ? '1.5px solid color-mix(in srgb, var(--due) 55%, transparent)'
                    : '1px solid var(--border-subtle)'
                }}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="truncate text-base font-bold">{item.customer.name}</p>
                  {item.customer.phone && (
                    <p
                      className="flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{item.customer.phone}</span>
                    </p>
                  )}
                  <div>
                    <StatusBadge
                      status={item.status}
                      overdueDays={item.oldestUnpaidDays}
                      compact={false}
                    />
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className="tabular-nums text-2xl font-extrabold"
                    style={{
                      color: item.pending > 0 ? 'var(--due)' : 'var(--paid)'
                    }}
                  >
                    {formatINR(Math.abs(item.pending))}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
