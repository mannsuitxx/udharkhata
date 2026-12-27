import { FormSheet } from './FormSheet';
import { OperatorCredit } from './Branding';
import { BalancePreview } from './BalancePreview';
import { PaymentCode, PayeeForm } from './Upi';
import type { AppSettings } from '../types/ledger';
import { creditWarning } from '../utils/collections';
import { ArrowDownLeft, ArrowUpRight, Delete, Mic, MicOff, Trash2, X, Search, UserRound, CalendarDays, BookOpen, Check, QrCode } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomerSummary, Customer, Transaction, TransactionType } from '../types/ledger';
import { formatINR, getTodayDateString } from '../utils/format';
import { isSpeechRecognitionSupported } from '../utils/speechSupport';
import { ConfirmDialog } from './ConfirmDialog';

interface TransactionModalProps {
  directQr: boolean;
  savePayee: (payee?: AppSettings['upiPayee']) => Promise<void>;
  payee?: AppSettings['upiPayee'];
  qr?: string;
  summaries: CustomerSummary[];
  open: boolean;
  customers: Customer[];
  fixedCustomerId?: string | null;
  initialType?: TransactionType;
  editingTransaction?: Transaction | null;
  onSave: (data: {
    customerId: string;
    type: TransactionType;
    amount: number;
    date: string;
    note?: string;
  }) => Promise<void>;
  onDelete?: (transactionId: string) => Promise<void>;
  onVoiceEntry?: () => void;
  voiceNotice?: string | null;
  onClose: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'BACK'];

export function TransactionModal({
  directQr, savePayee, payee, qr, summaries,
  open,
  customers,
  fixedCustomerId = null,
  initialType = 'gave',
  editingTransaction = null,
  onSave,
  onDelete,
  onVoiceEntry,
  voiceNotice,
  onClose
}: TransactionModalProps) {
  const { t } = useTranslation();
  const speechSupported = isSpeechRecognitionSupported();
  const [query, setQuery] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [type, setType] = useState<TransactionType>('gave');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [collecting, setCollecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const defaultCustomer = fixedCustomerId ?? '';
  const defaultDue = directQr ? summaries.find(s => s.customer.id === defaultCustomer)?.pending ?? 0 : 0;
  useEffect(() => {
    setQuery('');
    setCollecting(directQr);
    if (!open) return;
    if (editingTransaction) {
      setCustomerId(editingTransaction.customerId);
      setType(editingTransaction.type);
      setAmountStr(String(editingTransaction.amount));
      setDate(editingTransaction.date);
      setNote(editingTransaction.note ?? '');
    } else {
      setCustomerId(defaultCustomer);
      setType(initialType);
      setAmountStr(defaultDue > 0 ? String(defaultDue) : '');
      setDate(getTodayDateString());
      setNote('');
    }
    setError('');
    setSaving(false);
    setConfirmDeleteOpen(false);
  }, [open, editingTransaction, defaultCustomer, initialType, directQr, defaultDue]);

  if (!open) return null;

  const summary = summaries.find(s => s.customer.id === customerId);
  const due = summary?.pending ?? 0;
  const amount = formatINR(Number(amountStr));
  const handleKeyPress = (key: string) => {
    setError('');
    if (key === 'BACK') {
      setAmountStr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '.') {
      setAmountStr((prev) => {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      });
      return;
    }
    setAmountStr((prev) => {
      if (!prev.includes('.') && prev.length >= 10) return prev;
      if (prev === '0') return key;
      const dotIdx = prev.indexOf('.');
      if (dotIdx !== -1 && prev.length - dotIdx > 2) return prev;
      return `${prev}${key}`;
    });
  };

  const handleSave = async () => {
    if (saving || (collecting && ((!qr && !payee) || !summary))) return;
    const parsed = Number(amountStr);
    if (!customerId || !summary) {
      setError(t('customers.selectCustomer'));
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1e10) {
      setError(t('transaction.amountRequired'));
      return;
    }

    const limit = creditWarning(summary, type === 'gave' ? parsed : -parsed, editingTransaction ?? undefined);
    if (limit && !window.confirm(t('tools.warn', { limit }))) return;
    setSaving(true);
    try {
      await onSave({
        customerId,
        type,
        amount: parsed,
        date: date || getTodayDateString(),
        note: collecting ? ['UPI', note.trim()].filter(Boolean).join(' · ') : note.trim() || undefined
      });
      onClose();
    } catch {
      setError(t('tools.failed'));
    } finally {
      setSaving(false);
    }
  };

  if (collecting && summary) {
    const valid = /^\d{1,10}(?:\.\d{1,2})?$/.test(amountStr) && Number(amountStr) > 0;
    const cancel = () => directQr ? onClose() : setCollecting(false);
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-label={t('collection.setup')}
          className="collect-sheet max-h-[94dvh] w-full max-w-md space-y-3 overflow-auto rounded-3xl p-4 text-center"
          style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>
          <div className="flex items-center justify-between gap-2 text-left">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold">{t('ledger.collect')}</h2>
              <p className="break-words text-sm">{summary.customer.name} · {t('tools.balance')} {formatINR(due)}</p>
            </div>
            <button aria-label={t('actions.close')} className="grid size-11 shrink-0 place-items-center rounded-full border" onClick={cancel} disabled={saving}><X /></button>
          </div>
          <div className="flex items-center gap-2 rounded-xl border p-2">
            <label className="flex min-w-0 flex-1 items-center gap-1 pl-2 text-2xl font-bold">₹
              <input aria-label={t('transaction.amount')} inputMode="decimal" placeholder="0" value={amountStr}
                disabled={saving} className="min-h-11 w-full min-w-0 bg-transparent"
                onChange={e => {
                  const value = e.target.value.replace(',', '.');
                  if (/^\d{0,10}(?:\.\d{0,2})?$/.test(value)) setAmountStr(value);
                }} />
            </label>
            {due > 0 && <button disabled={saving} onClick={() => setAmountStr(String(due))}
              className="min-h-11 rounded-lg bg-teal-50 px-3 text-xs font-bold text-teal-900">{t('collection.full')}</button>}
          </div>
          {error && <p role="alert">{error}</p>}
          {!payee && !qr ? <div className="space-y-2 text-left">
            <h3 className="font-bold">{t('ledger.setup')}</h3>
            <p className="text-sm">{t('ledger.setupHelp')}</p>
            <PayeeForm shopId={summary.customer.shopId} save={savePayee} />
          </div> : valid ? <>
            <PaymentCode payee={payee} fallback={qr} amount={Number(amountStr)} phone={summary.customer.phone} />
            <button className="min-h-14 w-full rounded-xl px-3 font-bold text-white" disabled={saving}
              style={{ background: 'var(--paid-solid)' }} onClick={handleSave}>
              {t('collection.confirm', { amount })}
            </button>
          </> : <p role="status">{t('transaction.amountRequired')}</p>}
          <button className="min-h-11 w-full font-bold" disabled={saving} onClick={cancel}>{t('actions.cancel')}</button>
          <OperatorCredit />
        </section>
      </div>
    );
  }

  const handleConfirmDelete = async () => {
    if (!editingTransaction || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingTransaction.id);
      setConfirmDeleteOpen(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };


  const choosing = !fixedCustomerId && !editingTransaction;
  const matches = choosing && !summary ? customers.filter(c =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()) || c.phone?.includes(query.trim())
  ) : [];
  return (
    <>
      <FormSheet id="tx-modal-title" title={t(editingTransaction ? 'transaction.editEntry' : 'actions.addEntry')}
        icon={BookOpen} busy={saving} onClose={onClose} suspended={confirmDeleteOpen}
        actions={<>
          {!editingTransaction && onVoiceEntry && <button type="button" disabled={saving} onClick={onVoiceEntry}
            aria-label={t('actions.voiceEntry')} title={t(speechSupported ? 'actions.voiceEntry' : 'voice.unsupported')}>
            {speechSupported ? <Mic size={19}/> : <MicOff size={19}/>}
            <span className="hidden sm:inline">{t('actions.voiceEntry')}</span>
          </button>}
          {editingTransaction && onDelete && <button type="button" disabled={saving}
            className="delete-entry" onClick={()=>setConfirmDeleteOpen(true)} aria-label={t('actions.delete')}>
            <Trash2 size={19}/>
          </button>}
        </>}>
        <fieldset className="sheet-fields entry-fields" disabled={saving}>
          {voiceNotice && <p role="status">{voiceNotice}</p>}
          {summary ? <div className="entry-person">
            <UserRound size={19}/>
            <strong>{summary.customer.name}</strong>
            {summary.customer.phone && <small>•• {summary.customer.phone.slice(-4)}</small>}
            {choosing && <button aria-label={t('actions.clear')} onClick={()=>{setCustomerId('');setQuery('');}}><X size={18}/></button>}
          </div> : choosing && <>
            <div className="sheet-input"><Search size={18}/>
              <input id="tx-customer" data-first type="search" autoComplete="off"
                aria-label={t('customers.selectCustomer')} placeholder={t('customers.searchPlaceholder')}
                value={query} onChange={e=>setQuery(e.target.value)}/>
            </div>
            <div className="entry-matches">
              {!matches.length && <p>{t('customers.noMatch')}</p>}
              {matches.map(c=><button key={c.id} onClick={()=>{setCustomerId(c.id);setError('');}}>
                <span>{c.name}</span>{c.phone && <small>•• {c.phone.slice(-4)}</small>}
              </button>)}
            </div>
          </>}
          <div className="rush-types">
            {(['gave','received'] as const).map(kind=>{
              const Icon=kind==='gave'?ArrowUpRight:ArrowDownLeft;
              return <button key={kind} aria-pressed={type===kind} onClick={()=>setType(kind)}>
                <Icon size={19}/><span>{t(kind==='gave'?'actions.gaveHint':'actions.receivedHint')}</span>
              </button>;
            })}
          </div>
          <div className="sheet-input entry-money">
            ₹<input id="tx-amount" data-first={summary ? true : undefined} inputMode="none"
              aria-label={t('transaction.amount')} value={amountStr} placeholder="0"
              onChange={e=>{
                const value=e.target.value.replace(',','.');
                if (/^\d{0,10}(?:\.\d{0,2})?$/.test(value)) {
                  setAmountStr(value==='.'?'0.':value);
                  setError('');
                }
              }}/>
            {amountStr && <button onClick={()=>setAmountStr('')}>{t('actions.clear')}</button>}
          </div>
          <BalancePreview due={summary?.pending} type={type} amount={Number(amountStr)} previous={editingTransaction ?? undefined}/>
          {error && <p role="alert">{error}</p>}
          {!editingTransaction && <>
            <div className="rush-presets">
              {[50,100,200,500].map(value=><button key={value} aria-pressed={Number(amountStr)===value}
                onClick={()=>{setAmountStr(String(value));setError('');}}>₹{value}</button>)}
            </div>
            {type==='received' && due>0 && <div className="entry-collect">
              <button onClick={()=>setAmountStr(String(due))}>{t('collection.full')} · {formatINR(due)}</button>
              <button onClick={()=>{if (!amountStr) setAmountStr(String(due));setCollecting(true);}}>
                <QrCode size={18}/>{t('collection.collect')}
              </button>
            </div>}
          </>}
          <div className="entry-keys" role="group" aria-label={t('transaction.enterAmount')}>
            {KEYPAD_KEYS.map(key=><button key={key} onClick={()=>handleKeyPress(key)}
              aria-label={key==='BACK'?t('ledger.backspace'):key}>
              {key==='BACK'?<Delete size={22}/>:key}
            </button>)}
          </div>
          <details className="entry-options" open={!!editingTransaction} onToggle={e=>{
            if(e.currentTarget.open) e.currentTarget.scrollIntoView({block:'nearest'});
          }}>
            <summary><CalendarDays size={17}/>{date} · {t('transaction.note')}{note && ' ✓'}</summary>
            <label>{t('transaction.date')}
              <input id="tx-date" type="date" value={date} onChange={e=>setDate(e.target.value)}/>
            </label>
            <label>{t('transaction.note')}
              <input id="tx-note" value={note} placeholder={t('transaction.notePlaceholder')} onChange={e=>setNote(e.target.value)}/>
            </label>
          </details>
        </fieldset>
        <div className="sheet-actions">
          <button className="primary-submit" disabled={saving || !summary || !(Number(amountStr)>0)} onClick={handleSave}>
            <Check size={19}/><span>{t(saving?'transaction.rushSaving':'actions.save')}</span>
            {Number(amountStr)>0 && <span>· {amount}</span>}
          </button>
        </div>
      </FormSheet>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={t('transaction.deleteEntry')}
        message={t('transaction.deleteEntryConfirm', {
          amount: editingTransaction ? formatINR(editingTransaction.amount).replace('₹', '') : ''
        })}
        confirmLabel={t('actions.delete')}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
