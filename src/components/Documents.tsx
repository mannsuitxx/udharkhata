import { LedgerLogo, OperatorCredit } from './Branding';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Download, Share2, QrCode, ReceiptText, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AppSettings, Transaction } from '../types/ledger';
import { formatINR, getTodayDateString, parseLocalDate } from '../utils/format';
import { paymentUri, signed } from '../utils/collections';
import './documents.css';

type Props = {
  shop: string; name: string; phone?: string; rows: Transaction[];
  balances: Map<string, number>; receipt?: Transaction;
  payee?: AppSettings['upiPayee']; qr?: string;
};

export function Documents(props: Props) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const receipt = !!props.receipt;
  return <>
    <button type="button" onClick={() => setPreview(true)}
      className={receipt ? 'flex min-h-11 items-center gap-1 text-sm font-bold' :
        'flex min-h-14 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-bold'}
      style={{color:'var(--primary)'}}>
      {receipt ? <ReceiptText size={16} /> : <FileText className="size-5 shrink-0" />}
      {t(receipt ? 'tools.receipt' : 'ledger.hisaab')}
    </button>
    {preview && createPortal(<Preview {...props} close={() => setPreview(false)} />, document.body)}
  </>;
}

function Preview({shop,name,phone,rows,balances,receipt,payee,qr,close}: Props & {close: () => void}) {
  const { t, i18n } = useTranslation();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [include, setInclude] = useState(false);
  const [code, setCode] = useState<{uri: string; image: string}>();
  const [error, setError] = useState(false);
  const sheet = useRef<HTMLElement>(null);
  const exit = useRef<HTMLButtonElement>(null);
  const title = t(receipt ? 'tools.receipt' : 'ledger.title');
  const fmt = new Intl.DateTimeFormat(i18n.language + '-IN', {day:'numeric',month:'short',year:'numeric'});
  const date = (value: string) => fmt.format(parseLocalDate(value));
  const invalid = !!(from && to && from > to);
  const entries = receipt ? [receipt] : rows.filter(tx => (!from || tx.date >= from) && (!to || tx.date <= to)).reverse();
  const opening = receipt ? Math.round((balances.get(receipt.id) ?? 0)*100) - signed(receipt)
    : rows.reduce((sum,tx) => sum + (tx.date < from ? signed(tx) : 0),0);
  const given = entries.reduce((sum,tx) => sum + (tx.type === 'gave' ? signed(tx) : 0),0);
  const received = entries.reduce((sum,tx) => sum - (tx.type === 'received' ? signed(tx) : 0),0);
  const closing = (opening + given - received) / 100;
  const canPay = !receipt && !invalid && closing > 0 && closing < 1e10 &&
    (!to || to >= rows[0]?.date) && !!(payee || qr);
  const uri = canPay && include && payee ? paymentUri(payee.id, payee.name, closing) : '';
  const image = uri ? (code?.uri === uri ? code.image : undefined) : qr;
  const range = receipt ? date(receipt.date) : from || to
    ? (from ? t('ledger.from') + ' ' + date(from) : '') + (to ? ' ' + t('ledger.to') + ' ' + date(to) : '')
    : t('ledger.period');
  useEffect(() => {
    const previous = document.activeElement;
    const root = document.getElementById('root');
    if (root) root.inert = true;
    exit.current?.focus();
    return () => {
      if (root) root.inert = false;
      if (previous instanceof HTMLElement) previous.focus({preventScroll:true});
    };
  }, []);
  useEffect(() => {
    let active = true;
    setError(false);
    if (uri) void import('qrcode').then(q => q.toDataURL(uri,{width:512,margin:4}))
      .then(image => { if (active) setCode({uri,image}); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [uri]);
  const [file, setFile] = useState<File>();
  const [pdfError, setPdfError] = useState(false);
  const [shareHelp, setShareHelp] = useState(false);
  const [sharing, setSharing] = useState(false);
  const ready = !invalid && !(canPay && include && !image);
  const issueDate = getTodayDateString();
  useLayoutEffect(() => {
    setFile(undefined);
    setPdfError(false);
    setShareHelp(false);
    if (!ready || !sheet.current) return;
    const paper = sheet.current;
    const controller = new AbortController();
    const filename = [shop,name,title,receipt?.date || to || issueDate]
      .map(part => part.replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim().slice(0,40)).join(' - ') + '.pdf';
    const timer = window.setTimeout(async () => {
      try {
        const { ledgerPdf } = await import('../utils/ledgerPdf');
        if (controller.signal.aborted) return;
        const result = await ledgerPdf(paper,filename,controller.signal);
        if (!controller.signal.aborted) setFile(result);
      } catch {
        if (!controller.signal.aborted) setPdfError(true);
      }
    },100);
    return () => { controller.abort(); clearTimeout(timer); };
  },[ready,shop,name,phone,rows,balances,receipt,from,to,include,image,title,issueDate,i18n.language]);

  function download() {
    if (!file) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
  async function share() {
    if (!file || sharing) return;
    setSharing(true);
    setShareHelp(false);
    try {
      const files = [file];
      if (!navigator.share || !navigator.canShare?.({files})) {
        setShareHelp(true);
        download();
        return;
      }
      await navigator.share({files,title});
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setShareHelp(true);
    } finally { setSharing(false); }
  }
  return <div className="ledger-print" role="dialog" aria-modal="true" aria-label={title}
    onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <header className="doc-bar">
      <div>
        <button ref={exit} aria-label={t('actions.cancel')} onClick={close}><X size={22}/></button>
        <strong>{title}</strong>
        <div className="pdf-actions">
          <button onClick={download} disabled={!file || sharing}>
            <Download size={17}/>{t('ledger.downloadPdf')}
          </button>
          <button onClick={share} disabled={!file || sharing}>
            <Share2 size={17}/>{t('ledger.sharePdf')}
          </button>
        </div>
      </div>
    </header>
    <aside className="doc-tools">
      {!receipt && <div className="doc-range">
        <label>{t('ledger.from')}<input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
        <label>{t('ledger.to')}<input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label>
        {(from || to) && <button onClick={() => {setFrom('');setTo('');}}>{t('ledger.period')}</button>}
      </div>}
      {canPay && <label className="doc-include"><input type="checkbox" checked={include}
        onChange={e => setInclude(e.target.checked)}/><QrCode size={17}/>{t('ledger.addQr')}</label>}
      {shareHelp && <p role="status">{t('ledger.shareHelp')}</p>}
      {ready && !file && !pdfError && <p role="status">{t('ledger.preparing')}</p>}
      {(invalid || error || pdfError) && <p role="alert">{t(invalid ? 'ledger.invalid' : 'tools.failed')}</p>}
    </aside>
    {!invalid && <article className="doc-paper" ref={sheet}>
      <header>
        <div><LedgerLogo size={42}/><h1>{shop}</h1></div>
        <p>{t('ledger.issued')} · {date(getTodayDateString())}</p>
      </header>
      <div className="doc-who">
        <div><h2>{name}</h2><p>{phone}</p></div>
        <div><strong>{title}</strong><p>{range}</p></div>
      </div>
      <div className="doc-totals">
        <div>{t('ledger.opening')}<b>{formatINR(opening/100)}</b></div>
        {!receipt && <div>{t('actions.gave')}<b>{formatINR(given/100)}</b></div>}
        <div>{t('actions.received')}<b>{formatINR(received/100)}</b></div>
        <div>{t(closing < 0 ? 'status.advance' : 'ledger.closing')}<b>{formatINR(Math.abs(closing))}</b></div>
      </div>
      {receipt ? <div className="doc-record">
        <ReceiptText size={28}/><strong>{t('actions.received')} · {formatINR(receipt.amount)}</strong>
        <p>{receipt.note}</p><small>#{receipt.id}</small>
      </div> : <>
        <table>
          <thead><tr>{['transaction.date','actions.gave','actions.received','tools.balance'].map(k =>
            <th key={k}>{t(k)}</th>)}</tr></thead>
          <tbody>{entries.map(tx => <tr key={tx.id}>
            <td>{date(tx.date)}{tx.note && <small>{tx.note}</small>}</td>
            <td>{tx.type === 'gave' ? formatINR(tx.amount) : '–'}</td>
            <td>{tx.type === 'received' ? formatINR(tx.amount) : '–'}</td>
            <td>{formatINR(balances.get(tx.id)!)}</td>
          </tr>)}</tbody>
        </table>
        {!entries.length && <p className="py-4 text-center">{t('transaction.noEntries')}</p>}
        <footer>
          {canPay && include && image && <div className="doc-code">
            <img src={image} alt={t('collection.setup')}/>
            <div><strong>{t('ledger.scan')}</strong><p>{payee?.name}</p><p>{payee?.id}</p></div>
          </div>}
          <div className="doc-end">{t(closing < 0 ? 'status.advance' : closing ? 'customers.totalPending' : 'status.paid')}
            <b>{formatINR(Math.abs(closing))}</b></div>
        </footer>
      </>}
      <OperatorCredit />
    </article>}
  </div>;
}
