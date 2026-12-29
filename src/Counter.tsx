import { useCallback, useEffect, useState, useRef } from 'react';
import { Bell, QrCode, X } from 'lucide-react';
import type { ShopProfile, CustomerSummary } from './types/ledger';
import { supabase } from './lib/supabase';
import './counter.css';
type Args = Record<string, unknown>;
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
const stamp = (s: string) =>
  new Date(s).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const total = (rows: Row[]) => rows.reduce((sum, r) => sum + r.amount, 0);
async function call<T>(op: string, args: Args): Promise<T> {
  if (!navigator.onLine || !supabase) throw Error('Connect to the internet to continue.');
  const { data, error } = await supabase.rpc('counter_owner', { op, args });
  if (error || !data) throw Error('Could not confirm. Refresh to check.');
  if (data.blocked && !['inbox', 'usage', 'block'].includes(op))
    throw Error('Counter QR disabled by admin.');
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
}: {
  shop: ShopProfile;
  summaries: CustomerSummary[];
  sync: () => Promise<boolean>;
  settings: boolean;
}) {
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
  const [sound, alerts] = useState(localStorage.getItem('counterSound' + shop.id) === 'yes');
  const prior = useRef<string[] | null>(null),
    sequence = useRef(0);
  function enableSound() {
    if (!audio.current && window.AudioContext) audio.current = new AudioContext();
    void audio.current?.resume();
  }
  useEffect(() => {
    if (sound) window.addEventListener('pointerdown', enableSound, { once: true });
    return () => window.removeEventListener('pointerdown', enableSound);
  }, [sound]);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const b = await call<Box>('inbox', { shop: shop.id });
      if (request !== sequence.current || !Array.isArray(b.rows)) return;
      if (
        sound &&
        prior.current &&
        b.rows.some((r) => !prior.current!.includes(r.id)) &&
        audio.current
      ) {
        const a = audio.current,
          o = a.createOscillator(),
          g = a.createGain();
        g.gain.value = 0.07;
        o.frequency.value = 730;
        o.connect(g).connect(a.destination);
        o.start();
        o.stop(a.currentTime + 0.14);
      }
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
      if (tab && request === sequence.current)
        warn('Connect and refresh to see the latest requests.');
    }
  }, [shop.id, sound, tab, offset]);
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
        if (active) warn('QR unavailable. Check your connection and server settings.');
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
      if (['bulk', 'approve'].includes(op) && !(await sync()))
        warn('Approved. Sync again to update the ledger here.');
    } catch (e) {
      warn((e as Error).message);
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
        (risk ? 'Credit limit exceeded. ' : '') +
          'Approve ' +
          chosen.length +
          ' requests for ₹' +
          total(chosen) +
          '?',
      )
    )
      void act('bulk', { ids: chosen.map((r) => r.id) }, 'Selected requests approved');
  }
  function card(r: Row) {
    const editing = edit === r.id;
    const matches = editing
      ? summaries
          .filter((s) =>
            (s.customer.name + ' ' + (s.customer.phone || ''))
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .sort(
            (a, b) =>
              Number(!!b.customer.phone?.endsWith(r.phone)) -
              Number(!!a.customer.phone?.endsWith(r.phone)),
          )
      : [];
    return (
      <article key={r.id}>
        <div className="cq-line">
          {tab === 'Pending' && r.linked && (
            <input
              type="checkbox"
              aria-label={'Select ' + r.name}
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
            <strong>{r.status}</strong> {r.decided_at && stamp(r.decided_at)}
            {r.approved_amount && r.approved_amount !== r.amount && <p>Requested ₹{r.amount}</p>}
            {r.approved_item != null && r.approved_item !== r.item && (
              <p>Final item · {r.approved_item || 'None'}</p>
            )}
          </>
        ) : (
          <>
            <p>
              {r.linked ? 'Linked to ' + r.linked_name : 'New customer or phone · verify in person'}
            </p>
            {r.similar && <mark>Similar request within 3 minutes</mark>}
            {!!over(r.linked, r.amount) && <mark>Above credit limit</mark>}
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget),
                    amount = Number(f.get('amount'));
                  if (
                    over(r.linked || link, amount) &&
                    !confirm('Above credit limit. Approve anyway?')
                  )
                    return;
                  void act(
                    'approve',
                    { id: r.id, amount, item: f.get('item'), link: r.linked ? undefined : link },
                    'Approved ₹' + amount,
                  );
                }}
              >
                {!r.linked && (
                  <>
                    <label>
                      Find customer
                      <input
                        type="search"
                        value={query}
                        onChange={(e) => {
                          search(e.target.value);
                          choose('');
                        }}
                      />
                    </label>
                    <select
                      aria-label="Link customer"
                      required
                      value={link}
                      onChange={(e) => choose(e.target.value)}
                    >
                      <option value="">Choose customer</option>
                      <option value="new">Create {r.name}</option>
                      {matches.map((s) => (
                        <option key={s.customer.id} value={s.customer.id}>
                          {s.customer.name} · {s.customer.phone || 'No number'}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <label>
                  Amount ₹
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
                  Item
                  <input name="item" maxLength={100} defaultValue={r.item} />
                </label>
                <div className="cq-line">
                  <button className="cq-main">
                    {r.linked ? 'Save & approve' : 'Link & approve'}
                  </button>
                  <button type="button" onClick={() => change('')}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="cq-line">
                {r.linked && (
                  <button
                    className="cq-main"
                    onClick={() => {
                      if (
                        !over(r.linked, r.amount) ||
                        confirm('Above credit limit. Approve anyway?')
                      )
                        void act('approve', { id: r.id }, 'Approved ₹' + r.amount);
                    }}
                  >
                    Approve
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
                  {r.linked ? 'Edit' : 'Link or create'}
                </button>
                <button
                  onClick={() => {
                    if (confirm('Reject ₹' + r.amount + ' from ' + r.name + '?'))
                      void act('reject', { id: r.id }, 'Rejected');
                  }}
                >
                  Reject
                </button>
              </div>
            )}
          </>
        )}
      </article>
    );
  }
  return (
    <div
      className={rows.length ? 'cq cq-pending' : 'cq'}
      onPointerDown={() => {
        if (sound) enableSound();
      }}
    >
      {settings && (
        <button className="cq-open" onClick={() => navigate('Settings')}>
          <QrCode />
          Counter QR <span>{box.enabled ? 'On' : 'Set up'} ›</span>
        </button>
      )}
      {!!rows.length && (
        <button className="cq-open cq-main cq-badge" onClick={() => navigate('Pending')}>
          <Bell /> Pending · {rows.length}
          <span>₹{total(rows)} ›</span>
        </button>
      )}
      <dialog ref={modal} onCancel={() => navigate()} aria-label="Counter QR">
        <div className="cq-line">
          <h2>Counter QR</h2>
          <button aria-label="Close" onClick={() => navigate()}>
            <X />
          </button>
        </div>
        <fieldset disabled={loading}>
          <nav>
            {(['Pending', 'History', 'Settings', 'Devices'] as Tab[]).map((t) => (
              <button aria-pressed={tab === t} key={t} onClick={() => navigate(t)}>
                {t}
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
                Refresh
              </button>
            </p>
          )}
          {ok && <p role="status">{ok}</p>}
          {box.blocked ? (
            <p>Counter QR disabled by admin.</p>
          ) : (
            <>
              {tab === 'Pending' && (
                <>
                  <p>
                    {rows.length
                      ? rows.length +
                        ' pending · ₹' +
                        total(rows) +
                        ' · Oldest ' +
                        stamp(rows[0].requested_at)
                      : 'No requests waiting. Share your QR from Settings.'}
                  </p>
                  {box.daily && (
                    <p>
                      Today · {box.daily.count} approved · ₹{box.daily.total}
                    </p>
                  )}
                  {rows.map(card)}
                  {!!chosen.length && (
                    <div className="cq-line cq-foot">
                      <button className="cq-main" onClick={bulk}>
                        Approve selected · ₹{total(chosen)}
                      </button>
                      <button onClick={() => pick([])}>Clear</button>
                    </div>
                  )}
                </>
              )}
              {tab === 'History' && (
                <>
                  {history.length ? (
                    history.map(card)
                  ) : (
                    <p>
                      No decisions here yet. Approved, rejected and expired requests appear here.
                    </p>
                  )}
                  {offset > 0 && <button onClick={() => page(offset - 50)}>Previous</button>}
                  {history.length === 50 && <button onClick={() => page(offset + 50)}>Next</button>}
                </>
              )}
              {tab === 'Devices' && (
                <>
                  {!devices.length && (
                    <p>Linked phones appear after you approve a new customer or device.</p>
                  )}
                  {devices.map((d) => (
                    <article key={d.id}>
                      <strong>
                        {d.name} · {d.phone}
                      </strong>
                      <p>Last used {stamp(d.last)}</p>
                      <button
                        onClick={() => {
                          if (confirm('Require verification again for ' + d.name + '?'))
                            void act('revoke', { id: d.id }, 'Device unlinked');
                        }}
                      >
                        Unlink device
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
                        'Settings saved',
                      );
                    }}
                  >
                    <label>
                      <input type="checkbox" name="enabled" defaultChecked={box.enabled} /> Accept
                      requests
                    </label>
                    <label>
                      Maximum ₹ per request
                      <input
                        type="number"
                        name="maximum"
                        min="1"
                        max="10000"
                        defaultValue={box.maximum || 1000}
                        required
                      />
                    </label>
                    <button className="cq-main">Save settings</button>
                  </form>
                  <label>
                    <input
                      type="checkbox"
                      checked={sound}
                      onChange={(e) => {
                        if (e.target.checked) enableSound();
                        alerts(e.target.checked);
                        localStorage.setItem(
                          'counterSound' + shop.id,
                          e.target.checked ? 'yes' : 'no',
                        );
                      }}
                    />{' '}
                    Sound on this device
                  </label>
                  {qr && (
                    <>
                      <article className="cq-poster">
                        <h2>{shop.shopName}</h2>
                        <img src={qr} alt="Counter QR" />
                        <strong>Scan to request udhaar</strong>
                        <p>ઉધાર માટે સ્કેન કરો</p>
                        <p>उधार के लिए स्कैन करें</p>
                        <p>No payment · ચુકવણી નહીં · कोई भुगतान नहीं</p>
                        <small>Developed and operated by autocept.dev</small>
                      </article>
                      <div className="cq-line">
                        <a href={qr} download="Counter-QR.png">
                          Download
                        </a>
                        <button onClick={() => window.print()}>Print</button>
                        <button
                          onClick={() => {
                            if (confirm('Replace QR? All old copies will stop accepting requests.'))
                              void act(
                                'rotate',
                                {},
                                'QR replaced ' + new Date().toLocaleTimeString(),
                              );
                          }}
                        >
                          Replace QR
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
