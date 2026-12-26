import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import type { Transaction } from '../types/ledger';
import { formatINR } from '../utils/format';

const printer = registerPlugin<{ print(): Promise<void> }>('LedgerPrinter');

export function Documents({ shop, name, rows, balances, receipt }: {
  shop: string; name: string; rows: Transaction[]; balances: Map<string, number>; receipt?: Transaction;
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const title = t(receipt ? 'tools.receipt' : 'tools.statement');
  if (!preview) return <button className="min-h-11 px-2 text-sm font-bold" style={{ color: 'var(--primary)' }}
    onClick={() => setPreview(true)}>{title}</button>;
  const entries = receipt ? [receipt] : [...rows].reverse();
  return createPortal(<div className="ledger-print fixed inset-0 z-[200] overflow-auto bg-white p-4 text-black" role="dialog" aria-label={title}>
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex justify-between print:hidden">
        <button className="min-h-12 font-bold" onClick={() => setPreview(false)}>{t('actions.cancel')}</button>
        <button className="min-h-12 rounded-xl bg-teal-800 px-3 font-bold text-white" onClick={async () => {
          try {
            if (Capacitor.getPlatform() === 'android') await printer.print();
            else window.print();
          } catch { window.alert(t('tools.failed')); }
        }}>{t('tools.statement').split('·').pop()}</button>
      </div>
      <h1 className="text-2xl font-bold">{shop}</h1>
      <h2>{name} · {title.split('·')[0]}</h2>
      {receipt && <p className="break-all text-xs">#{receipt.id}</p>}
      <table className="w-full text-left text-xs sm:text-base">
        <thead><tr>{['transaction.date','actions.gave','actions.received','tools.balance'].map(k =>
          <th className="py-2" key={k}>{t(k)}</th>)}</tr></thead>
        <tbody>{entries.map(tx => <tr key={tx.id} className="break-inside-avoid border-t align-top">
          <td className="py-2">{tx.date}<div className="max-w-32 break-words">{tx.note}</div></td>
          <td className="py-2">{tx.type === 'gave' && formatINR(tx.amount)}</td>
          <td className="py-2">{tx.type === 'received' && formatINR(tx.amount)}</td>
          <td className="py-2">{formatINR(balances.get(tx.id)!)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>, document.body);
}
