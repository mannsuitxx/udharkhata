import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  PlusCircle,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  WifiOff,
  X
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomerListSkeleton } from '../components/LoadingSkeleton';
import { StatusBadge } from '../components/StatusBadge';
import type { AppSyncState, CustomerSummary } from '../types/ledger';
import { formatDisplayDate, formatINR } from '../utils/format';

export type CustomerFilter = 'all' | 'overdue' | 'pending' | 'paid';
export type CustomerSort = 'highestDue' | 'oldestDue' | 'recent' | 'name';

interface CustomersPageProps {
  summaries: CustomerSummary[];
  totalMarketPending: number;
  todayGiven: number;
  todayCollections: number;
  filter: CustomerFilter;
  selectedCustomerId?: string | null;
  isLoading?: boolean;
  syncState?: AppSyncState;
  onSyncRetry?: () => void;
  onFilterChange: (filter: CustomerFilter) => void;
  onSelectCustomer: (customerId: string) => void;
  onAddEntryForCustomer: (customerId: string) => void;
  onAddFirstCustomer: () => void;
}

const AVATAR_PALETTE = [
  { bg: '#CCFBF1', text: '#0F766E' },
  { bg: '#FEF3C7', text: '#92400E' },
  { bg: '#FFEDD5', text: '#9A3412' },
  { bg: '#DCFCE7', text: '#166534' },
  { bg: '#E0E7FF', text: '#3730A3' }
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const segmenter =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;

  const firstGrapheme = (word: string): string => {
    if (segmenter) {
      const iter = segmenter.segment(word)[Symbol.iterator]();
      const first = iter.next();
      if (!first.done && first.value) return first.value.segment;
    }
    return Array.from(word)[0] ?? '';
  };

  if (parts.length === 1) {
    return firstGrapheme(parts[0]).toUpperCase();
  }
  return `${firstGrapheme(parts[0])}${firstGrapheme(parts[parts.length - 1])}`.toUpperCase();
}

function getAvatarColors(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function CustomersPage({
  summaries,
  totalMarketPending,
  todayGiven,
  todayCollections,
  filter,
  selectedCustomerId = null,
  isLoading = false,
  syncState = 'synced',
  onSyncRetry,
  onFilterChange,
  onSelectCustomer,
  onAddEntryForCustomer,
  onAddFirstCustomer
}: CustomersPageProps) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<CustomerSort>('recent');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sortMenuOpen]);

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
        if (sortBy === 'oldestDue') {
          if ((a.pending > 0) !== (b.pending > 0)) return a.pending > 0 ? -1 : 1;
          if (a.oldestUnpaidDays !== b.oldestUnpaidDays) {
            return b.oldestUnpaidDays - a.oldestUnpaidDays;
          }
          return b.pending - a.pending;
        }
        if (sortBy === 'recent') {
          const da = a.lastTransactionDate ?? '';
          const db = b.lastTransactionDate ?? '';
          if (da !== db) return db.localeCompare(da);
          return b.customer.updatedAt - a.customer.updatedAt;
        }
        if (sortBy === 'name') {
          return a.customer.name.localeCompare(b.customer.name, i18n.language);
        }
        // highestDue (overdue first, then highest pending, then newest)
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.pending !== b.pending) return b.pending - a.pending;
        return b.customer.createdAt - a.customer.createdAt;
      });
  }, [summaries, filter, query, sortBy, i18n.language]);

  const filterChips: Array<{ id: CustomerFilter; label: string; count: number }> = [
    { id: 'all', label: t('status.all'), count: counts.all },
    { id: 'overdue', label: t('status.overdue'), count: counts.overdue },
    { id: 'pending', label: t('status.pending'), count: counts.pending + counts.overdue },
    { id: 'paid', label: t('status.paid'), count: counts.paid }
  ];

  const sortOptions: Array<{ id: CustomerSort; label: string }> = [
    { id: 'highestDue', label: t('customers.sortHighestDue') },
    { id: 'oldestDue', label: t('customers.sortOldestDue') },
    { id: 'recent', label: t('customers.sortRecent') },
    { id: 'name', label: t('customers.sortName') }
  ];

  if (isLoading) {
    return <CustomerListSkeleton />;
  }

  return (
    <div className="pb-1 min-w-0">
      <header className="page-heading"><h2>{t('nav.customers')}</h2><button className="heading-action" onClick={onAddFirstCustomer}><UserPlus size={17} />{t('actions.addCustomer')}</button></header>
      {/* Sync failed / Offline banners (non-sticky so list keeps max height) */}
      {syncState === 'failed' && (
        <div
          role="alert"
          className="mb-2 flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm font-bold"
          style={{
            backgroundColor: 'var(--due-bg)',
            color: 'var(--due)',
            border: '1px solid color-mix(in srgb, var(--due) 35%, transparent)'
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="leading-snug">{t('sync.failedBanner')}</span>
          </div>
          {onSyncRetry && (
            <button
              type="button"
              onClick={onSyncRetry}
              className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-extrabold text-white"
              style={{ backgroundColor: 'var(--due-solid)' }}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('actions.retry')}</span>
            </button>
          )}
        </div>
      )}

      {syncState === 'offline' && (
        <div
          role="status"
          className="mb-2 flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--text-main)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <WifiOff className="h-4 w-4 shrink-0" style={{ color: 'var(--due)' }} aria-hidden="true" />
          <span className="leading-snug">{t('sync.offlineBanner')}</span>
        </div>
      )}

      {/* Compact Summary Card (scrolls away so Search+Filters stay sticky) */}
      <section
        aria-label={t('customers.totalPending')}
        className="market-card mb-3"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight" style={{ color: 'var(--text-muted)' }}>
              {t('customers.totalPending')}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {totalMarketPending > 0 ? (
              <ArrowUpRight className="h-5 w-5 shrink-0" style={{ color: 'var(--due)' }} aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: 'var(--paid)' }} aria-hidden="true" />
            )}
            <p
              className="tabular-nums text-2xl font-black leading-none"
              style={{ color: totalMarketPending > 0 ? 'var(--due)' : 'var(--paid)' }}
            >
              {formatINR(totalMarketPending)}
            </p>
          </div>
        </div>

        <div
          className="daily-grid mt-3 grid grid-cols-2 gap-2 border-t pt-3 text-sm font-bold"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <span className="inline-flex min-w-0 items-center gap-1 truncate" style={{ color: 'var(--due)' }}>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('customers.todayGiven')}:</span>
            <span className="tabular-nums shrink-0">{formatINR(todayGiven)}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 truncate" style={{ color: 'var(--paid)' }}>
            <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('customers.todayGot')}:</span>
            <span className="tabular-nums shrink-0">{formatINR(todayCollections)}</span>
          </span>
        </div>
      </section>

      {/* Sticky Search + Filter Chips + Sort Icon */}
      <div
        className="sticky top-[calc(60px+env(safe-area-inset-top))] z-20 -mx-3 px-3 pt-1 pb-2"
        style={{ backgroundColor: 'var(--bg-app)' }}
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              id="customer-search"
              name="customer-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('customers.searchPlaceholder')}
              aria-label={t('customers.searchPlaceholder')}
              className={`min-h-12 w-full rounded-2xl border pl-10 text-base shadow-xs ${
                query ? 'pr-12' : 'pr-3.5'
              }`}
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
                className="absolute top-1/2 right-0 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-2xl"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Sort icon button */}
          <div className="relative shrink-0" ref={sortMenuRef}>
            <button
              type="button"
              onClick={() => setSortMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={sortMenuOpen}
              aria-label={t('customers.sortLabel')}
              title={t('customers.sortLabel')}
              className="relative flex h-12 w-12 items-center justify-center rounded-2xl border shadow-xs transition active:scale-95"
              style={{
                backgroundColor: sortBy === 'recent' ? 'var(--bg-card)' : 'var(--bg-subtle)',
                borderColor: sortBy === 'recent' ? 'var(--border-subtle)' : 'var(--primary)',
                color: sortBy === 'recent' ? 'var(--text-main)' : 'var(--primary)'
              }}
            >
              <ArrowUpDown className="h-5 w-5" aria-hidden="true" />
              {sortBy !== 'recent' && (
                <span
                  className="absolute top-2 right-2 h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--primary)' }}
                />
              )}
            </button>

            {sortMenuOpen && (
              <div
                role="menu"
                aria-label={t('customers.sortLabel')}
                className="absolute right-0 mt-1.5 w-52 overflow-hidden rounded-2xl p-1.5 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)'
                }}
              >
                {sortOptions.map((opt) => {
                  const active = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortMenuOpen(false);
                      }}
                      className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-base font-bold transition"
                      style={{
                        backgroundColor: active ? 'var(--bg-subtle)' : 'transparent',
                        color: active ? 'var(--primary)' : 'var(--text-main)'
                      }}
                    >
                      <span className="truncate">{opt.label}</span>
                      {active && <Check className="h-5 w-5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Filter Chips */}
        <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto">
          {filterChips.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onFilterChange(chip.id)}
                aria-pressed={active}
                className="min-h-12 shrink-0 rounded-full px-2.5 text-xs font-bold transition active:scale-95 sm:px-3.5 sm:text-sm"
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
      </div>

      {/* Customer Cards / Empty States */}
      {summaries.length === 0 ? (
        <div
          className="mt-2 flex flex-col items-center rounded-3xl p-8 text-center"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <div
            className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
          >
            <Users className="h-8 w-8" aria-hidden="true" />
          </div>
          <p className="text-lg font-extrabold">{t('customers.emptyTitle')}</p>
          <p className="mt-1 mb-5 text-base" style={{ color: 'var(--text-muted)' }}>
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
          className="mt-2 space-y-3 rounded-2xl p-6 text-center"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)'
          }}
        >
          <p className="text-base font-semibold" style={{ color: 'var(--text-muted)' }}>
            {t('customers.noMatch')}
          </p>
          <button className="block mx-auto min-h-12 rounded-xl bg-teal-800 px-5 font-bold text-white" onClick={onAddFirstCustomer}>{t('actions.addCustomer')}</button>
          {(query || filter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onFilterChange('all');
              }}
              className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-base font-bold"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--primary)' }}
            >
              {t('customers.clearFilters')}
            </button>
          )}
        </div>
      ) : (
        <>
        <div className="flex items-center justify-between gap-2 text-sm">
          <h2 className="font-bold">{sortOptions.find(opt => opt.id === sortBy)?.label} · {filtered.length}</h2>

        </div>
        <ul className="customer-book">
          {filtered.map((item) => {
            const avatarColors = getAvatarColors(item.customer.id);
            const isSelected = selectedCustomerId === item.customer.id;
            const lastDateLabel = item.lastTransactionDate
              ? formatDisplayDate(
                  item.lastTransactionDate,
                  i18n.language,
                  t('transaction.today'),
                  t('transaction.yesterday')
                )
              : null;

            return (
              <li key={item.customer.id}>
                <article
                  className="rounded-2xl px-3 py-2 shadow-xs transition"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-subtle)' : 'var(--bg-card)',
                    border: isSelected
                      ? '2px solid var(--primary)'
                      : item.isOverdue
                        ? '1.5px solid color-mix(in srgb, var(--due) 55%, transparent)'
                        : '1px solid var(--border-subtle)'
                  }}
                >
                  {/* Row 1: Tap customer info -> open ledger detail */}
                  <button
                    type="button"
                    onClick={() => onSelectCustomer(item.customer.id)}
                    className="flex min-h-10 w-full items-center justify-between gap-2 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold"
                        style={{ backgroundColor: avatarColors.bg, color: avatarColors.text }}
                      >
                        {getInitials(item.customer.name)}
                      </span>
                      <span className="min-w-0"><strong className="block truncate">{item.customer.name}</strong>
                        {item.customer.phone && <small className="block text-[var(--text-muted)]">•••• {item.customer.phone.slice(-4)}</small>}
                      </span>
                    </div>

                    <div className="flex max-w-[49%] flex-wrap items-center justify-end gap-1 text-right">
                      {item.pending > 0 ? (
                        <ArrowUpRight
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--due)' }}
                          aria-hidden="true"
                        />
                      ) : item.pending < 0 ? (
                        <ArrowDownLeft
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--paid)' }}
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--paid)' }}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="tabular-nums text-lg font-bold leading-none break-all"
                        style={{ color: item.pending > 0 ? 'var(--due)' : 'var(--paid)' }}
                      >
                        {formatINR(Math.abs(item.pending))}
                        <small className="block mt-1 text-xs">{t(item.pending > 0 ? 'customers.dueTag' : item.pending < 0 ? 'customers.advanceTag' : 'customers.settledTag')}</small>
                      </span>
                    </div>
                  </button>

                  {/* Row 2: Status + Last tx date + Days pending + Single "Add entry" button */}
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(item.customer.id)}
                      className="flex min-h-12 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
                    >
                      {item.isOverdue && <StatusBadge
                        status={item.status}
                        overdueDays={item.oldestUnpaidDays}
                        compact
                      />}
                      {lastDateLabel ? (
                        <span className="truncate text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                          {lastDateLabel}
                          {item.pending > 0 && (
                            <>
                              {' • '}
                              {item.oldestUnpaidDays > 0
                                ? t('customers.daysPending', { days: item.oldestUnpaidDays })
                                : t('customers.dueToday')}
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="truncate text-sm" style={{ color: 'var(--text-muted)' }}>
                          {t('customers.noEntriesShort')}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddEntryForCustomer(item.customer.id)}
                      aria-label={`${t('customers.addEntry')} - ${item.customer.name}`}
                      className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-extrabold transition active:scale-95"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--primary)',
                        border: '1px solid var(--border-subtle)'
                      }}
                    >
                      <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t('customers.addEntry')}</span>
                    </button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
        </>
      )}
    </div>
  );
}
