import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';
import type { CustomerSummary } from './types/ledger';
import { customerIndex, findCustomers } from './utils/customerMatch';

export default function CounterPicker({
  summaries,
  request,
  query,
  link,
  choose,
  search,
}: {
  summaries: CustomerSummary[];
  request: { name: string; phone: string };
  query: string;
  link: string;
  choose: (id: string) => void;
  search: (value: string) => void;
}) {
  const { t: tr } = useTranslation('translation', { keyPrefix: 'counter' });
  const reasons = (reason: string) =>
    reason
      .split(' · ')
      .map((r) => tr(r))
      .join(' · ');
  const index = useMemo(() => customerIndex(summaries.map((s) => s.customer)), [summaries]);
  const ranked = useMemo(() => findCustomers(index, query, request), [index, query, request]);
  const suggested = ranked.filter((m) => m.score > 0).slice(0, 3);
  const selected = ranked.find((m) => m.customer.id === link);
  if (selected) {
    const c = selected.customer;
    return (
      <div className="cq-picker">
        <button type="button" aria-pressed="true" onClick={() => choose('')}>
          <strong>
            ✓ {c.name} · {tr('change')}
          </strong>
          <span>
            {c.phone || tr('noPhone')} {c.note && ' · ' + c.note}
          </span>
          <small>{selected.reason ? reasons(selected.reason) : tr('selected')}</small>
        </button>
      </div>
    );
  }
  const shared = ranked.filter((m) => m.samePhone).length > 1;
  return (
    <div className="cq-picker">
      <strong>{tr('which')}</strong>
      <p>{shared ? tr('shared') : tr('check')}</p>
      {suggested.map(({ customer: c, reason }) => (
        <button type="button" key={c.id} aria-pressed={link === c.id} onClick={() => choose(c.id)}>
          <strong>
            {c.name} {link === c.id ? '✓' : ''}
          </strong>
          <span>
            {c.phone || tr('noPhone')}
            {c.note ? ' · ' + c.note : ''}
          </span>
          <small>{reasons(reason)}</small>
        </button>
      ))}
      <label>
        {tr('find')}
        <input
          type="search"
          placeholder={tr('hint')}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            choose('');
          }}
        />
      </label>
      <select
        aria-label={tr('linkCustomer')}
        required
        value={link}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">{tr('pick')}</option>
        {ranked.map(({ customer: c }) => (
          <option key={c.id} value={c.id}>
            {c.name} · {c.phone || tr('noPhone')} {c.note}
          </option>
        ))}
        <option value="new">
          + {tr('create')} {request.name}
        </option>
      </select>
      {!ranked.length && <p>{tr('noMatch')}</p>}
      {link === 'new' && <mark>{tr('separate', { name: request.name })}</mark>}
    </div>
  );
}
