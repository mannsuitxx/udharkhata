import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppSettings } from '../types/ledger';
import { formatINR } from '../utils/format';
import { paymentUri, validUpi } from '../utils/collections';

type Payee = NonNullable<AppSettings['upiPayee']>;

export function PayeeForm({ shopId, payee, save }: {
  shopId: string; payee?: Payee; save: (value?: Payee) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  return <form onChange={() => setStatus('')} className="space-y-2 border-t pt-3" key={JSON.stringify([shopId, payee?.id, payee?.name])} onSubmit={async e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const id = String(form.get('id')).trim();
    const name = String(form.get('name')).trim();
    if (!validUpi(id) || !name) return setStatus(t('tools.failed'));
    try {
      await save({ shopId, id, name });
      setStatus(t('tools.saved'));
    } catch { setStatus(t('tools.failed')); }
  }}>
    <p className="font-bold">{t('tools.dynamic')}</p>
    <label className="block text-sm font-semibold">UPI ID
    <input required name="id" aria-label="UPI ID" placeholder="UPI ID" maxLength={100} defaultValue={payee?.id}
      className="min-h-12 w-full rounded-xl border px-3" />
    </label>
    <label className="block text-sm font-semibold">{t('tools.payee')}
    <input required name="name" aria-label={t('tools.payee')} placeholder={t('tools.payee')} maxLength={80}
      defaultValue={payee?.name} className="min-h-12 w-full rounded-xl border px-3" />
    </label>
    <button type="submit" className="min-h-12 rounded-xl bg-teal-800 px-4 font-bold text-white">{t('actions.save')}</button>
    {payee && <button type="button" className="min-h-12 px-3" onClick={async () => {
      try { await save(undefined); setStatus(''); }
      catch { setStatus(t('tools.failed')); }
    }}>{t('collection.remove')}</button>}
    <p role="status">{status}</p>
  </form>;
}

export function PaymentCode({ payee, fallback, amount, phone }: {
  payee?: Payee; fallback?: string; amount: number; phone?: string;
}) {
  const { t } = useTranslation();
  const [useStatic, setUseStatic] = useState(!payee);
  const [code, setCode] = useState<{ uri: string; image: string }>();
  const [error, setError] = useState(false);
  const uri = payee && !useStatic ? paymentUri(payee.id, payee.name, amount) : '';
  useEffect(() => {
    let current = true;
    setCode(undefined);
    setError(false);
    if (uri) void import('qrcode').then(q => q.toDataURL(uri, { width: 480, margin: 4 }))
      .then(data => { if (current) setCode({uri, image:data}); })
      .catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [uri]);
  const qr = uri ? (code?.uri === uri ? code.image : undefined) : fallback;
  const formatted = formatINR(amount);
  const message = [
    t('ledger.request', { amount: formatted }),
    ...(uri && payee ? [t('ledger.recipient') + ' · ' + payee.name, 'UPI ID · ' + payee.id] : [])
  ].join('\n');
  const digits = phone?.replace(/\D/g, '') ?? '';
  const shareText = digits.length === 10 ? '91'+digits : digits;
  const android = Capacitor.getPlatform() === 'android';
  const mime = qr?.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';
  const filename = mime === 'image/jpeg' ? 'payment.jpg' : 'payment.png';
  return <>
    {error && <p role="alert">{t('tools.failed')}</p>}
    {qr && <img src={qr} className="mx-auto max-h-[34dvh] rounded-2xl border border-slate-200 bg-white object-contain" alt={t('collection.setup')} />}
    <strong className="block text-2xl tabular-nums">{formatted}</strong>
    {uri && <p className="break-all text-sm">{payee!.name} · {payee!.id}</p>}
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{t(uri ? 'tools.check' : 'collection.verify', { amount: formatted })}</p>
    <div className="qr-actions flex flex-wrap justify-center gap-2 text-sm font-bold [&>*]:rounded-xl [&>*]:border [&>*]:px-3">
      {payee && fallback && <button className="min-h-11" onClick={() => setUseStatic(!useStatic)}>
        {t(uri ? 'tools.static' : 'tools.dynamic')}
      </button>}
      {qr && !android && <a download={filename} className="py-3" href={qr}>{t('tools.download')}</a>}
      {qr && (android || typeof navigator.share === 'function') && <button onClick={async () => {
        try {
          if (android) {
            const { Filesystem, Directory } = await import('@capacitor/filesystem');
            const { Share } = await import('@capacitor/share');
            const { uri: fileUri } = await Filesystem.writeFile({
              directory: Directory.Cache, path: filename, data: qr.split(',')[1]
            });
            await Share.share({ files: [fileUri], text: message });
            return;
          }
          const file = new File([await (await fetch(qr)).blob()], filename, { type: mime });
          await navigator.share({ files: [file], text: message });
        } catch (e) {
          if ((e as Error).name !== 'AbortError') setError(true);
        }
      }}>{t('tools.share')}</button>}
      {uri && <a className="py-3" target="_blank" rel="noopener noreferrer"
        href={'https://wa.me/' + shareText + '?text=' + encodeURIComponent(message)}>{t('ledger.textOnly')}</a>}
    </div>
  </>;
}
