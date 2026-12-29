import {customerIndex,findCustomers} from '../utils/customerMatch';
import { ArrowDownLeft, ArrowUpRight, Mic, Search, UserPlus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BalancePreview } from '../components/BalancePreview';
import type { Customer, CustomerSummary, TransactionType } from '../types/ledger';
import { creditWarning } from '../utils/collections';
import { formatINR, getTodayDateString } from '../utils/format';

interface RushModePageProps {
  summaries: CustomerSummary[];
  customers: Customer[];
  newCustomerId: string | null;
  consumeCustomer: (id: null) => void;
  onAddCustomer: () => void;
  onSpeakEntry: () => void;
  onSave: (entry: {
    customerId: string;
    type: TransactionType;
    amount: number;
    date: string;
  }) => Promise<void>;
}

export function RushModePage({
  summaries, customers, newCustomerId, consumeCustomer, onAddCustomer, onSpeakEntry, onSave
}: RushModePageProps) {
  const { t } = useTranslation();
  const [customerId, setCustomerId] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TransactionType>('gave');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const selected = summaries.find(s => s.customer.id === customerId);
  const index=useMemo(()=>customerIndex(summaries.map(s=>s.customer)),[summaries]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scores=new Map(findCustomers(index,q).map(m=>[m.customer.id,m.score]));
    return summaries.filter(s=>!q||scores.has(s.customer.id))
      .sort((a,b) => (scores.get(b.customer.id)??0)-(scores.get(a.customer.id)??0)|| (b.lastTransactionDate ?? '').localeCompare(a.lastTransactionDate ?? '') ||
        b.customer.updatedAt - a.customer.updatedAt);
  }, [query, summaries,index]);

  useEffect(() => {
    if (newCustomerId && customers.some(c => c.id === newCustomerId)) {
      setCustomerId(newCustomerId);
      setQuery('');
      consumeCustomer(null);
    }
  }, [customers, newCustomerId, consumeCustomer]);

  const choose = (id: string) => {
    setCustomerId(id);
    setQuery('');
    setError('');
  };
  const parsed = Number(amount);
  const valid = parsed > 0 && parsed < 1e10 && /^\d+(?:\.\d{1,2})?$/.test(amount);
  const save = async () => {
    if (saving || !selected || !valid) return;
    const limit = creditWarning(selected, parsed);
    if (type === 'gave' && limit && !window.confirm(t('tools.warn', {limit}))) return;
    setSaving(true);
    setError('');
    try {
      await onSave({ customerId, type, amount:parsed, date:getTodayDateString() });
      setAmount('');
      choose('');
    } catch {
      setError(t('transaction.rushSaveError'));
    } finally {
      setSaving(false);
    }
  };

  return <section className="rush-view" data-draft={!!(amount || selected)}>
    <header className="page-heading">
      <h2>{t('nav.rushMode')}</h2>
      <button className="heading-action" disabled={saving} onClick={onSpeakEntry}>
        <Mic size={17}/>{t('actions.voiceEntry')}
      </button>
    </header>
    <fieldset className="rush-card" disabled={saving}>
      <div className="rush-label">
        <label htmlFor={selected ? undefined : 'rush-customer'}>{t('customers.selectCustomer')}</label>
        {!selected && <button onClick={onAddCustomer}><UserPlus size={16}/>{t('actions.addCustomer')}</button>}
      </div>
      {selected ? <button className="chosen-customer" onClick={() => {
        choose('');
        requestAnimationFrame(() => search.current?.focus());
      }} aria-label={t('actions.clear') + ' · ' + selected.customer.name}>
        <span>{selected.customer.name}<small>{selected.customer.phone}</small></span><X size={20}/>
      </button> : <>
        <div className="rush-input">
          <Search size={18}/>
          <input id="rush-customer" type="search" autoComplete="off" placeholder={t('customers.searchPlaceholder')}
            value={query} onChange={e=>setQuery(e.target.value)} />
        </div>
        {matches.length ? <div className="rush-matches" aria-label={t('customers.sortRecent')}>
          {matches.map(({customer}) => <button key={customer.id} onClick={()=>choose(customer.id)}>
            <span>{customer.name}</span>{customer.phone && <small>•• {customer.phone.slice(-4)}</small>}
          </button>)}
        </div> : <p className="rush-help">{t(customers.length ? 'customers.noMatch' : 'transaction.rushNoCustomers')}</p>}
      </>}
      <div className="rush-types">
        {(['gave','received'] as const).map(kind => {
          const Icon = kind === 'gave' ? ArrowUpRight : ArrowDownLeft;
          return <button key={kind} aria-pressed={type===kind} onClick={()=>{setType(kind);setError('');}}>
            <Icon size={20}/>{t('actions.'+kind)}
          </button>;
        })}
      </div>
      <div className="rush-label">
        <label htmlFor="rush-amount">{t('transaction.amount')}</label>
        {type==='received' && selected && selected.pending>0 &&
          <button onClick={()=>setAmount(String(selected.pending))}>{t('collection.full')}</button>}
      </div>
      <div className="rush-input rush-money">
        ₹<input id="rush-amount" inputMode="decimal" placeholder="0" autoComplete="off" value={amount}
          onChange={e=>{setAmount(e.target.value.replace(',','.'));setError('');}} />
        {amount && <button aria-label={t('actions.clear')} onClick={()=>setAmount('')}><X size={19}/></button>}
      </div>
      {amount && !valid && <p role="alert">{t('transaction.amountRequired')}</p>}
      <div className="rush-presets">
        {[100,200,500,1000].map(n=><button key={n} aria-pressed={parsed===n}
          onClick={()=>{setAmount(String(n));setError('');}}>{formatINR(n)}</button>)}
      </div>
      <BalancePreview due={selected?.pending} type={type} amount={valid ? parsed : 0}/>
      {error && <p role="alert">{error}</p>}
      <button className="rush-save" disabled={!selected || !valid || saving} onClick={save}>
        {saving ? t('transaction.rushSaving') : t('transaction.saveNext')}
      </button>
    </fieldset>
    <p className="rush-help">{t('transaction.rushHint')}</p>
  </section>;
}
