import { useTranslation } from 'react-i18next';
import { customerIndex, directMatch } from './utils/customerMatch';
import { lazy, Suspense, useMemo } from 'react';
import { useCallback, useEffect, useState, useRef } from 'react';
import { Bell, QrCode, X } from 'lucide-react';
import type { ShopProfile, CustomerSummary } from './types/ledger';
import { supabase } from './lib/supabase';
import './counter.css';
type Args = Record<string, unknown>;
const CounterPicker = lazy(() => import('./CounterPicker'));
type Tab = 'Settings' | 'History' | 'Pending' | 'Devices';
type Row = {
  id: string;
  name: string;
  phone: string;
  amount: number;
  item: string;
  requested_at: string;
  linked?: string;
  linked_name?: string;
  similar: boolean;
  status: string;
  approved_amount?: number;
  approved_item?: string;
  decided_at?: string;
};
type Box = {
  enabled?: boolean;
  blocked?: boolean;
  maximum?: number;
  rows: Row[];
  daily?: { count: number; total: number };
};
type Device = { id: string; name: string; phone: string; last: string };
const total = (rows: Row[]) => rows.reduce((sum, r) => sum + r.amount, 0);
async function call<T>(op: string, args: Args): Promise<T> {
  if (!navigator.onLine || !supabase) throw Error('connect');
  const { data, error } = await supabase.rpc('counter_owner', { op, args });
  if (error || !data) throw Error('retry');
  if (data.blocked && !['inbox', 'usage', 'block'].includes(op)) throw Error('blocked');
  return data;
}
type Usage = { total: number; approved: number; blocked: boolean };
export function CounterAdmin({ shop }: { shop: string }) {
  const [info, set] = useState<Usage>(),
    [error, warn] = useState('');
  useEffect(() => {
    call<Usage>('usage', { shop })
      .then(set)
      .catch(() => warn('Unable to load Counter QR.'));
  }, [shop]);
  return (
    <section>
      <h2>Counter QR</h2>
      {info && (
        <>
          <p>
            {info.total} requests · {info.approved} approved ·{' '}
            {info.blocked ? 'Blocked' : 'Allowed'}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const reason = new FormData(e.currentTarget).get('reason');
              if (
                !confirm(
                  info.blocked
                    ? 'Allow Counter QR for this shop?'
                    : 'Block Counter QR for this shop?',
                )
              )
                return;
              try {
                set(await call('block', { shop, blocked: !info.blocked, reason }));
                warn('');
              } catch {
                warn('Update failed. Refresh to check.');
              }
            }}
          >
            <input
              required
              minLength={3}
              maxLength={200}
              name="reason"
              placeholder="Reason"
              aria-label="Counter QR reason"
            />
            <button>{info.blocked ? 'Allow Counter QR' : 'Block Counter QR'}</button>
          </form>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function Counter({
  shop,
  summaries,
  sync,
  settings,
  rush = false,
}: {
  rush?: boolean;
  shop: ShopProfile;
  summaries: CustomerSummary[];
  sync: () => Promise<boolean>;
  settings: boolean;
}) {
  const { t: tr, i18n } = useTranslation('translation', { keyPrefix: 'counter' });
  const stamp = (v: string) =>
    new Date(v).toLocaleString(i18n.language + '-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  const [expanded, expand] = useState(true);
  const [tab, open] = useState<Tab>(),
    modal = useRef<HTMLDialogElement>(null);
  const [box, setBox] = useState<Box>({ rows: [] });
  const [history, past] = useState<Row[]>([]),
    [devices, links] = useState<Device[]>([]);
  const [error, warn] = useState(''),
    [ok, toast] = useState('');
  const [qr, image] = useState(''),
    [version, bump] = useState(0);
  const [loading, busy] = useState(false),
    lock = useRef(false);
  const [selected, pick] = useState<string[]>([]);
  const [edit, change] = useState(''),
    [link, choose] = useState(''),
    [query, search] = useState('');
  const [offset, page] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  const [sound, alerts] = useState(localStorage.getItem('counterSound' + shop.id) !== 'no');
  const prior = useRef<string[] | null>(null),
    sequence = useRef(0);
  const [muted, setMuted] = useState(false);
  const enableSound = useCallback((play = false) => {
    try {
      if (!audio.current || audio.current.state === 'closed') audio.current = new AudioContext();
      const ctx = audio.current;
      if (ctx.state !== 'running') {
        void ctx
          .resume()
          .then(() => setMuted(ctx.state !== 'running'))
          .catch(() => setMuted(true));
      }
      if (!play) return;
      if (ctx.state !== 'running') setMuted(true);
      else setMuted(false);
      for (const [delay, hz] of [
        [0, 740],
        [0.17, 990],
      ]) {
        const oscillator = ctx.createOscillator(),
          gain = ctx.createGain(),
          start = ctx.currentTime + delay;
        oscillator.frequency.value = hz;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.18, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
        oscillator.connect(gain).connect(ctx.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.33);
      }
    } catch {
      setMuted(true);
    }
  }, []);
  useEffect(() => {
    if (!sound) return;
    const prime = () => enableSound();
    window.addEventListener('click', prime, true);
    window.addEventListener('keydown', prime, true);
    return () => {
      window.removeEventListener('click', prime, true);
      window.removeEventListener('keydown', prime, true);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [sound, enableSound]);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const b = await call<Box>('inbox', { shop: shop.id });
      if (request !== sequence.current || !Array.isArray(b.rows)) return;
      if (sound && prior.current && b.rows.some((r) => !prior.current!.includes(r.id)))
        enableSound(true);
      prior.current = b.rows.map((r) => r.id);
      setBox(b);
      pick((ids) => ids.filter((id) => b.rows.some((r) => r.id === id && r.linked)));
      if (tab === 'History' || tab === 'Devices') {
        const data = await call<Box | Device[]>(tab.toLowerCase(), { shop: shop.id, offset });
        if (request === sequence.current) {
          if (Array.isArray(data)) links(data);
          else past(data.rows);
        }
      }
    } catch {
      if (tab && request === sequence.current) warn(tr('offline'));
    }
  }, [shop.id, sound, tab, offset, tr, enableSound]);
  useEffect(() => {
    void refresh();
    const update = () => {
      if (!document.hidden && navigator.onLine) void refresh();
    };
    const t = setInterval(update, box.enabled || tab ? 8000 : 60000);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh, box.enabled, !!tab]);
  useEffect(() => {
    if (tab) modal.current?.showModal();
    else modal.current?.close();
  }, [tab]);
  useEffect(() => {
    let active = true;
    image('');
    if (tab === 'Settings' && box.enabled && !box.blocked)
      void (async () => {
        const session = await supabase!.auth.getSession();
        const res = await fetch('/api/counter', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + session.data.session?.access_token,
          },
          body: JSON.stringify({ op: 'qr', shop: shop.id }),
        });
        if (!res.ok) throw Error();
        const { token } = await res.json();
        const QR = await import('qrcode');
        const png = await QR.toDataURL(location.origin + '/counter#' + token, {
          width: 900,
          margin: 4,
          errorCorrectionLevel: 'M',
        });
        if (active) image(png);
      })().catch(() => {
        if (active) warn(tr('qrError'));
      });
    return () => {
      active = false;
    };
  }, [tab, shop.id, box.enabled, box.blocked, version]);
  function navigate(t?: Tab) {
    open(t);
    page(0);
    change('');
    pick([]);
    warn('');
    toast('');
    past([]);
    links([]);
  }
  async function act(op: string, args: Args, success: string) {
    if (lock.current) return;
    lock.current = true;
    busy(true);
    warn('');
    toast('');
    try {
      await call(op, { ...args, shop: shop.id });
      change('');
      pick([]);
      toast(success);
      if (op === 'rotate') {
        image('');
        bump((v) => v + 1);
      }
      await refresh();
      if (['bulk', 'approve'].includes(op) && !(await sync())) warn(tr('sync'));
    } catch (e) {
      warn(
        tr(['blocked', 'connect'].includes((e as Error).message) ? (e as Error).message : 'retry'),
      );
      await refresh();
    } finally {
      busy(false);
      lock.current = false;
    }
  }
  const rows = box.rows,
    chosen = rows.filter((r) => r.linked && selected.includes(r.id));
  function over(id: string | undefined, n: number) {
    const s = summaries.find((x) => x.customer.id === id);
    return s?.customer.creditLimit && s.pending + n > s.customer.creditLimit;
  }
  function bulk() {
    const risk = chosen.some((r) =>
      over(r.linked, total(chosen.filter((x) => x.linked === r.linked))),
    );
    if (
      confirm(
        (risk ? tr('limit') + '. ' : '') +
          tr('bulkAsk', { n: chosen.length, amount: total(chosen) }),
      )
    )
      void act('bulk', { ids: chosen.map((r) => r.id) }, tr('bulkDone'));
  }
  const directory = useMemo(() => customerIndex(summaries.map((s) => s.customer)), [summaries]);
  function card(r: Row) {
    const match = !r.linked && tab !== 'History' ? directMatch(directory, r) : undefined;
    const editing = edit === r.id;
    return (
      <article key={r.id}>
        <div className="cq-line">
          {tab !== 'History' && r.linked && !edit && (
            <input
              type="checkbox"
              aria-label={tr('select') + ' ' + r.name}
              checked={selected.includes(r.id)}
              onChange={(e) =>
                pick(e.target.checked ? [...selected, r.id] : selected.filter((x) => x !== r.id))
              }
            />
          )}
          <strong>{r.name}</strong>
          <b>₹{r.approved_amount ?? r.amount}</b>
        </div>
        <p>
          {r.phone} · {stamp(r.requested_at)}
        </p>
        {r.item && <p>{r.item}</p>}
        {tab === 'History' ? (
          <>
            <strong>{tr(r.status)}</strong> {r.decided_at && stamp(r.decided_at)}
            {r.approved_amount && r.approved_amount !== r.amount && (
              <p>
                {tr('requested')} ₹{r.amount}
              </p>
            )}
            {r.approved_item != null && r.approved_item !== r.item && (
              <p>
                {tr('final')} · {r.approved_item || tr('none')}
              </p>
            )}
          </>
        ) : (
          <>
            <p>
              {r.linked
                ? '✓ ' + r.linked_name
                : match
                  ? tr('samePhone') + ' · ' + tr('similar')
                  : tr('verify')}
            </p>
            {r.similar && <mark>{tr('duplicate')}</mark>}
            {match && !editing && (
              <button
                type="button"
                className="cq-main cq-direct"
                onClick={() => {
                  if (!over(match.id, r.amount) || confirm(tr('risk')))
                    void act(
                      'approve',
                      { id: r.id, link: match.id },
                      tr('approved') + ' ₹' + r.amount,
                    );
                }}
              >
                {tr('linkApprove')} · {match.name} · ₹{r.amount}
              </button>
            )}
            {!!over(r.linked || match?.id, r.amount) && <mark>{tr('limit')}</mark>}
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget),
                    amount = Number(f.get('amount'));
                  if (over(r.linked || link, amount) && !confirm(tr('risk'))) return;
                  void act(
                    'approve',
                    { id: r.id, amount, item: f.get('item'), link: r.linked ? undefined : link },
                    tr('approved') + ' ₹' + amount,
                  );
                }}
              >
                {!r.linked && (
                  <Suspense fallback={<p>{tr('finding')}</p>}>
                    <CounterPicker
                      summaries={summaries}
                      request={r}
                      query={query}
                      link={link}
                      choose={choose}
                      search={search}
                    />
                  </Suspense>
                )}
                <div className="cq-fields">
                  <label>
                    {tr('amount')} ₹
                    <input
                      name="amount"
                      type="number"
                      min="1"
                      max={box.maximum}
                      required
                      defaultValue={r.amount}
                    />
                  </label>
                  <label>
                    {tr('item')}
                    <input name="item" maxLength={100} defaultValue={r.item} />
                  </label>
                </div>
                <div className="cq-line cq-confirm">
                  <button disabled={!r.linked && !link} className="cq-main">
                    {r.linked ? tr('saveApprove') : tr('linkApprove')}
                  </button>
                  <button type="button" onClick={() => change('')}>
                    {tr('cancel')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="cq-line cq-actions">
                {r.linked && (
                  <button
                    className="cq-main"
                    onClick={() => {
                      if (!over(r.linked, r.amount) || confirm(tr('risk')))
                        void act('approve', { id: r.id }, 'Approved ₹' + r.amount);
                    }}
                  >
                    {tr('approve')} ₹{r.amount}
                  </button>
                )}
                <button
                  onClick={() => {
                    change(r.id);
                    search('');
                    choose('');
                    pick([]);
                  }}
                >
                  {r.linked ? tr('edit') : match ? tr('other') + ' / ' + tr('edit') : tr('link')}
                </button>
                <button
                  onClick={() => {
                    if (confirm(tr('rejectAsk', { amount: r.amount, name: r.name })))
                      void act('reject', { id: r.id }, tr('rejected'));
                  }}
                >
                  {tr('reject')}
                </button>
              </div>
            )}
          </>
        )}
      </article>
    );
  }
  const bulkBar = !!chosen.length && (
    <div className="cq-line cq-foot">
      <button className="cq-main" onClick={bulk}>
        {tr('bulk')} · ₹{total(chosen)}
      </button>
      <button onClick={() => pick([])}>{tr('clear')}</button>
    </div>
  );
  const inline = rush && !tab;
  useEffect(() => {
    if (!inline || !ok) return;
    const timer = setTimeout(() => toast(''), 3500);
    return () => clearTimeout(timer);
  }, [inline, ok]);
  return (
    <div className={!rush && rows.length ? 'cq cq-pending' : 'cq'}>
      {muted && sound && !tab && (
        <button className="cq-open" onClick={() => enableSound(true)}>
          {tr('audioIssue')}
        </button>
      )}
      {settings && (
        <button className="cq-open" onClick={() => navigate('Settings')}>
          <QrCode />
          {tr('title')} <span>{box.enabled ? tr('on') : tr('setup')} ›</span>
        </button>
      )}
      {!rush && !!rows.length && (
        <button className="cq-open cq-main cq-badge" onClick={() => navigate('Pending')}>
          <Bell /> {tr('Pending')} · {rows.length}
          <span>₹{total(rows)} ›</span>
        </button>
      )}
      {inline && !box.blocked && (rows.length > 0 || ok || error) && (
        <section aria-label={tr('rush')} className="cq-rush">
          {rows.length > 0 && (
            <button
              className="cq-open cq-main"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              <Bell /> {rows.length} {tr('Pending')} · ₹{total(rows)}{' '}
              <span>
                {expanded ? tr('hide') : tr('review')} {expanded ? '−' : '+'}
              </span>
            </button>
          )}
          {(ok || error) && (
            <div className="cq-line">
              <p role="status">{error || ok}</p>
              <button
                aria-label={tr('close')}
                onClick={() => {
                  toast('');
                  warn('');
                }}
              >
                <X />
              </button>
            </div>
          )}
          {expanded && rows.length > 0 && (
            <fieldset disabled={loading}>
              <div className="cq-stack">{rows.map(card)}</div>
              {bulkBar}
            </fieldset>
          )}
        </section>
      )}
      <dialog ref={modal} onCancel={() => navigate()} aria-label={tr('title')}>
        <div className="cq-line">
          <h2>{tr('title')}</h2>
          <button aria-label={tr('close')} onClick={() => navigate()}>
            <X />
          </button>
        </div>
        <fieldset disabled={loading}>
          <nav>
            {(['Pending', 'History', 'Settings', 'Devices'] as Tab[]).map((t) => (
              <button aria-pressed={tab === t} key={t} onClick={() => navigate(t)}>
                {tr(t)}
              </button>
            ))}
          </nav>
          {error && (
            <p role="alert">
              {error}{' '}
              <button
                onClick={() => {
                  warn('');
                  bump((v) => v + 1);
                  void refresh();
                }}
              >
                {tr('refresh')}
              </button>
            </p>
          )}
          {ok && <p role="status">{ok}</p>}
          {box.blocked ? (
            <p>{tr('blocked')}</p>
          ) : (
            <>
              {tab === 'Pending' && (
                <>
                  <p>
                    {rows.length
                      ? rows.length +
                        ' ' +
                        tr('Pending') +
                        ' · ₹' +
                        total(rows) +
                        ' · ' +
                        tr('oldest') +
                        ' ' +
                        stamp(rows[0].requested_at)
                      : tr('empty')}
                  </p>
                  {box.daily && (
                    <p>
                      {tr('today')} · {box.daily.count} {tr('approved')} · ₹{box.daily.total}
                    </p>
                  )}
                  {rows.map(card)}
                  {bulkBar}
                </>
              )}
              {tab === 'History' && (
                <>
                  {history.length ? history.map(card) : <p>{tr('historyEmpty')}</p>}
                  {offset > 0 && (
                    <button onClick={() => page(offset - 50)}>{tr('previous')}</button>
                  )}
                  {history.length === 50 && (
                    <button onClick={() => page(offset + 50)}>{tr('next')}</button>
                  )}
                </>
              )}
              {tab === 'Devices' && (
                <>
                  {!devices.length && <p>{tr('devicesEmpty')}</p>}
                  {devices.map((d) => (
                    <article key={d.id}>
                      <strong>
                        {d.name} · {d.phone}
                      </strong>
                      <p>
                        {tr('last')} {stamp(d.last)}
                      </p>
                      <button
                        onClick={() => {
                          if (confirm(tr('unlinkAsk', { name: d.name })))
                            void act('revoke', { id: d.id }, tr('unlinked'));
                        }}
                      >
                        {tr('unlink')}
                      </button>
                    </article>
                  ))}
                </>
              )}
              {tab === 'Settings' && (
                <>
                  <form
                    key={String(box.enabled) + box.maximum}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void act(
                        'settings',
                        { enabled: f.has('enabled'), maximum: Number(f.get('maximum')) },
                        tr('saved'),
                      );
                    }}
                  >
                    <label>
                      <input type="checkbox" name="enabled" defaultChecked={box.enabled} />{' '}
                      {tr('accept')}
                    </label>
                    <label>
                      {tr('max')}
                      <input
                        type="number"
                        name="maximum"
                        min="1"
                        max="10000"
                        defaultValue={box.maximum || 1000}
                        required
                      />
                    </label>
                    <button className="cq-main">{tr('save')}</button>
                  </form>
                  <label>
                    <input
                      type="checkbox"
                      checked={sound}
                      onChange={(e) => {
                        if (e.target.checked) enableSound(true);
                        alerts(e.target.checked);
                        localStorage.setItem(
                          'counterSound' + shop.id,
                          e.target.checked ? 'yes' : 'no',
                        );
                      }}
                    />{' '}
                    {tr('sound')}
                  </label>
                  {sound && (
                    <button type="button" onClick={() => enableSound(true)}>
                      <Bell />
                      {tr(muted ? 'audioIssue' : 'test')}
                    </button>
                  )}
                  {qr && (
                    <>
                      <article className="cq-poster">
                        <h2>{shop.shopName}</h2>
                        <img src={qr} alt={tr('title')} />
                        <strong>Scan to request udhaar</strong>
                        <p>ઉધાર માટે સ્કેન કરો</p>
                        <p>उधार के लिए स्कैन करें</p>
                        <p>No payment · ચુકવણી નહીં · कोई भुगतान नहीं</p>
                        <small>Developed and operated by autocept.dev</small>
                      </article>
                      <div className="cq-line">
                        <a href={qr} download="Counter-QR.png">
                          {tr('download')}
                        </a>
                        <button onClick={() => window.print()}>{tr('print')}</button>
                        <button
                          onClick={() => {
                            if (confirm(tr('rotateAsk')))
                              void act(
                                'rotate',
                                {},
                                tr('replaced') + ' ' + new Date().toLocaleTimeString(),
                              );
                          }}
                        >
                          {tr('replace')}
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      </dialog>
    </div>
  );
}
