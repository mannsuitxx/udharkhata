import { CounterAdmin } from './Counter';
import {
  LayoutDashboard,
  Store,
  Layers,
  TicketPercent,
  Wallet,
  History,
  ChevronRight,
  ArrowLeft,
  ShieldCheck,
  BookOpen,
  RefreshCw,
  Search,
  ArrowUpRight,
  CalendarClock,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';
import './platform.css';
import { canUnlock, forget, isUnlocked, remember, unlockPasskey } from './adminPasskey';

const client = supabase!;
type Args = Record<string, string | number>;
type Shop = {
  id: string;
  shop_name: string;
  owner_name: string;
  email: string;
  phone: string;
  plan: string;
  paused: boolean;
  seen: string;
  last_change: string;
  inactive: boolean;
  paid_until: string;
  customers: number;
  given: number;
  collected: number;
};
type Row = Shop & {
  date: string;
  name: string;
  type: string;
  amount: number;
  note: string;
  price: number;
  shops: number;
  code: string;
  discount: number;
  uses: number;
  max_uses: number;
  valid_until: string;
  enabled: boolean;
  reference: string;
  recorded: string;
  through_date: string;
  actor: string;
  action: string;
  at_time: string;
  details: Args;
  shop: string;
};
const money = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
const day = (v: string) => new Date(v).toLocaleDateString('en-IN', {
  day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Kolkata'
});
const time = (v: string) => v ? day(v)+' · '+new Date(v).toLocaleTimeString('en-GB', {
  hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'
}) : 'Not logged yet';
const tabs = ['Dashboard', 'Shops', 'Plans', 'Coupons', 'Payments', 'Activity'];
const icons = [LayoutDashboard, Store, Layers, TicketPercent, Wallet, History];
const filters = ['All', 'Active', 'New', 'Paused', 'Paid', 'Inactive', 'Due soon', 'Expired', 'Removed'];
type Report = {
  inactive: number;
  due: number;
  expired: number;
  months: { label: string; value: number }[];
};
const message = (e: unknown) => (e as Error)?.message || 'Unable to connect';
async function rpc(op: string, args: Args = {}) {
  const { data, error } = await client.rpc(
    ['overview', 'payments', 'activity', 'renewals'].includes(op) ? 'uk_reports' : 'uk_admin',
    { op, args },
  );
  if (error)
    throw Error(
      error.code === '23505' ? 'This account, reference or code already exists.' : error.message,
    );
  return data;
}
function field(name: string, label: string, value = '', type = 'text', required = true) {
  return (
    <label>
      {label}
      <input
        type={type}
        name={name}
        defaultValue={value || ''}
        required={required}
        step={type === 'number' ? '0.01' : undefined}
        min={type === 'number' ? 0 : undefined}
      />
    </label>
  );
}
export function Platform() {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: Event) => {
      const node = menu.current;
      if (!node?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        node.querySelector('summary')?.focus();
      } else if (node.contains(event.target as Node)) return;
      node.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, []);
  const [signed, sign] = useState(false),
    [ready, unlock] = useState(false);
  const [factor, setFactor] = useState(''),
    [qr, setQr] = useState(''),
    [secret, setSecret] = useState('');
  const [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const lock = useRef(false);
  const [remembered, setRemembered] = useState(false);
  async function perform(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      fail(message(e));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function logout() {
    unlock(false);
    if (ready) await rpc('logout').catch(() => {});
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
    forget();
    location.replace('/admin');
  }
  async function finish() {
    await rpc('login');
    setSecret('');
    setQr('');
    unlock(true);
  }
  async function checkSession() {
    const { data, error } = await client.auth.getSession();
    history.replaceState(null, '', '/admin');
    if (error) throw error;
    if (!data.session) {
      if (isUnlocked()) {
        forget();
        throw Error('Your saved session ended. Continue with Google.');
      }
      return;
    }
    sign(true);
    await rpc('identify');
    const level = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level.error) throw level.error;
    if (level.data.currentLevel === 'aal2') return finish();
    const factors = await client.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const existing = factors.data.totp[0];
    if (existing) {
      setFactor(existing.id);
      return;
    }
    const enrollment = await client.auth.mfa.enroll({ factorType: 'totp', issuer: 'Udhaar Khata' });
    if (enrollment.error) throw enrollment.error;
    setFactor(enrollment.data.id);
    setQr(enrollment.data.totp.qr_code);
    setSecret(enrollment.data.totp.secret);
  }
  useEffect(() => {
    void perform(checkSession);
  }, []);
  useEffect(() => {
    if (!signed) return;
    let timer = 0;
    let deadline = 0;
    const expire = () => (isUnlocked() ? location.replace('/admin') : void logout());
    const reset = () => {
      if (deadline && Date.now() >= deadline) {
        expire();
        return;
      }
      clearTimeout(timer);
      deadline = Date.now() + 60 * 60000;
      timer = window.setTimeout(expire, 60 * 60000);
    };
    const resume = () => {
      if (!document.hidden && Date.now() >= deadline) expire();
    };
    document.addEventListener('visibilitychange', resume);
    reset();
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [signed, ready]);
  return (
    <div className="platform">
      <header>
        <span className="mark">
          <BookOpen size={21} />
        </span>
        <strong>Udhaar Khata</strong>
        <span className="tag">Admin</span>
        {ready ? (
          <details ref={menu} className="passkey">
            <summary>Settings</summary>
            <section>
              <strong>
                {remembered || isUnlocked() ? 'Passkey enabled · Lock options' : 'Set up passkey'}
              </strong>
              {remembered || isUnlocked() ? (
                <>
                  <p>Lock to keep this browser linked. Signing out removes the saved session.</p>
                  <button onClick={() => location.replace('/admin')}>Lock now</button>
                </>
              ) : (
                <>
                  <p>
                    On a private device, use your screen lock to reopen this browser for up to 30 days.
                    Your passkey provider must support encrypted sessions. You may be prompted twice.
                  </p>
                  <button
                    disabled={busy}
                    onClick={() =>
                      perform(async () => {
                        await remember();
                        setRemembered(true);
                      })
                    }
                  >
                    Add passkey
                  </button>
                </>
              )}
              <button onClick={() => void logout()}>Sign out</button>
            </section>
          </details>
        ) : (
          signed && <button onClick={() => void logout()}>Sign out</button>
        )}
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {ready ? (
          <>
            <Console />
          </>
        ) : (
          <section className="login">
            <ShieldCheck size={38} color="#007366" />
            <small>Autocept · Platform owner</small>
            <h1>{signed ? 'Verify your identity' : 'Admin sign in'}</h1>
            {!signed && (
              <p>
                {canUnlock()
                  ? 'Unlock this browser with your saved passkey or sign in again with Google.'
                  : 'Use your platform owner Google account and authenticator app to manage shops.'}
              </p>
            )}
            {!signed && canUnlock() && (
              <button
                className="unlock"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await unlockPasskey();
                    await checkSession();
                  })
                }
              >
                Unlock with passkey
              </button>
            )}
            {!signed ? (
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    const { error } = await client.auth.signInWithOAuth({
                      provider: 'google',
                      options: {
                        redirectTo: location.origin + '/admin',
                        queryParams: { prompt: 'select_account' },
                      },
                    });
                    if (error) throw error;
                  })
                }
              >
                Continue with Google
              </button>
            ) : factor ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = String(new FormData(e.currentTarget).get('code'));
                  void perform(async () => {
                    const { error } = await client.auth.mfa.challengeAndVerify({
                      factorId: factor,
                      code,
                    });
                    if (error) throw error;
                    await finish();
                  });
                }}
              >
                {qr && (
                  <>
                    <p>Scan with your authenticator app. Keep this setup private.</p>
                    <img width="210" src={qr} alt="Authenticator setup" />
                    <details>
                      <summary>Enter setup key manually</summary>
                      {secret}
                    </details>
                  </>
                )}
                <label>
                  Authenticator code
                  <input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                <button disabled={busy}>Verify and open</button>
              </form>
            ) : busy ? (
              'Checking account…'
            ) : (
              'Sign out to switch accounts.'
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function Console() {
  const [pending, setPending] = useState('');
  const request = useRef(0);
  const positions = useRef(new Map<string, { args: Args; top: number; cursors: number[] }>());
  const restoreTop = useRef(0);
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState('dashboard'),
    [args, setArgs] = useState<Args>({});
  const [rows, setRows] = useState<Row[]>([]),
    [shop, setShop] = useState<Shop>(),
    [plans, setPlans] = useState<Row[]>([]);
  const [report, setReport] = useState<Report>();
  const directory = useRef<Args>({});
  const cursors = useRef<number[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [notice, notify] = useState('');
  const lock = useRef(false);
  useLayoutEffect(() => {
    const container = document.querySelector('.platform');
    if (container) container.scrollTop = restoreTop.current;
  }, [args, view, revision]);
  const tabFor = (page: string) => (['detail', 'ledger', 'add'].includes(page) ? 'shops' : page);
  function switchTab(tab: string) {
    if (tab === view && !args.id && !pending) {
      document
        .querySelector('.platform')
        ?.scrollTo({
          top: 0,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
      return;
    }
    const previous = positions.current.get(tab);
    void go(tab, previous?.args ?? {}, '', {}, true);
  }
  async function go(next: string, params: Args = {}, op = '', values: Args = {}, restore = false) {
    if (lock.current) return;
    const seq = ++request.current;
    lock.current = !!op;
    if (!args.id && tabs.some((t) => t.toLowerCase() === view)) {
      positions.current.set(view, {
        args,
        top: document.querySelector('.platform')?.scrollTop ?? 0,
        cursors: [...cursors.current],
      });
    }
    setPending(next);
    wait(true);
    fail('');
    notify('');
    try {
      if (op) {
        const result = await rpc(op, values);
        if (op === 'add') params = { id: result.id };
        notify('Saved');
        setRevision((v) => v + 1);
      }
      const renewals = next === 'shops' && ['Due soon', 'Expired'].includes(String(params.filter));
      const removed = next === 'shops' && params.filter === 'Removed';
      const [data, summary, prices] = await Promise.all([
        next === 'add' ? null : rpc(removed ? 'removed' : renewals ? 'renewals' : next, params),
        next === 'dashboard' ? rpc('overview') : null,
        ['detail', 'add', 'edit'].includes(next) ? rpc('plans') : null,
      ]);
      if (seq !== request.current) return;
      const saved = restore ? positions.current.get(next) : undefined;
      restoreTop.current = saved?.top ?? 0;
      if (summary) setReport(summary);
      if (next === 'shops') directory.current = params;
      if (next === 'activity' && saved) cursors.current = saved.cursors;
      else if (next === 'activity' && !params.page) cursors.current = [];
      if (prices) setPlans(prices);
      if (next === 'detail') setShop(data);
      if (next === 'dashboard') setStats(data);
      setRows(Array.isArray(data) ? data : []);
      setView(next);
      setArgs({ ...params });
    } catch (e) {
      if (seq !== request.current) return;
      fail(message(e));
      document.querySelector('.platform')?.scrollTo(0, 0);
    } finally {
      if (seq === request.current) {
        lock.current = false;
        wait(false);
        setPending('');
      }
    }
  }
  useEffect(() => {
    void go('dashboard');
  }, []);
  const id = shop?.id || '';
  const page = Number(args.page || 0);
  const submit =
    (op: string, next: string, params: Args = {}, extra: Args = {}) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const values = { ...extra, ...Object.fromEntries(new FormData(e.currentTarget)) } as Args;
      if (
        ['payment', 'pause', 'reactivate', 'remove'].includes(op) &&
        !confirm(
          op === 'payment'
            ? 'Record this payment for ' + shop?.shop_name + '? This cannot be undone.'
            : op === 'remove'
              ? 'Remove ' + shop?.shop_name + '? Access will stop. You can restore this shop later.'
              : (op === 'pause' ? 'Pause access for ' : 'Restore access for ') + shop?.shop_name + '?',
        )
      )
        return;
      if (op === 'pause' && shop) values.confirm = shop.shop_name;
      void go(next, params, op, values);
    };
  const planSelect = (selected: string, paid = false) => (
    <label>
      Plan
      <select name="plan" defaultValue={selected} required>
        {plans
          .filter((p) => (paid ? p.enabled && p.price > 0 : p.enabled || p.name === selected))
          .map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} · {money(p.price)}
              {!p.enabled ? ' (inactive)' : ''}
            </option>
          ))}
      </select>
    </label>
  );
  const actions: Record<string, string> = {
    remove: 'Removed shop',
    restore: 'Restored shop',
    removed: 'Viewed removed shops',
    overview: 'Viewed revenue',
    dashboard: 'Opened dashboard',
    activity: 'Viewed activity',
    shops: 'Browsed shops',
    renewals: 'Viewed renewals',
    payments: 'Viewed payments',
    plans: 'Viewed plans',
    coupons: 'Viewed coupons',
    login: 'Signed in',
    logout: 'Signed out',
    detail: 'Viewed shop',
    ledger: 'Viewed khata',
    pause: 'Paused shop',
    reactivate: 'Restored access',
    payment: 'Recorded payment',
    edit: 'Edited shop',
    add: 'Added shop',
    toggle: 'Changed coupon status',
    plan: 'Created plan',
    update_plan: 'Edited plan',
    deactivate_plan: 'Deactivated plan',
    activate_plan: 'Activated plan',
    coupon: 'Created coupon',
  };
  return (
    <>
      <nav aria-label="Admin pages">
        {tabs.map((t, index) => {
          const Icon = icons[index];
          const active = tabFor(pending || view) === t.toLowerCase();
          return (
            <button
              aria-current={active ? 'page' : undefined}
              className={active ? 'selected' : ''}
              key={t}
              disabled={busy && lock.current}
              onClick={() => switchTab(t.toLowerCase())}
            >
              <Icon size={19} />
              {t}
            </button>
          );
        })}
      </nav>
      <fieldset disabled={busy} aria-busy={busy}>
        {error && <p role="alert">{error}</p>}
        <div role="status">
          {busy ? (
            <span className="progress">
              <span className="sr-only">Loading {pending}</span>
            </span>
          ) : (
            notice
          )}
        </div>
        <div className={'screen ' + view} key={view + revision + JSON.stringify(args)}>
          {(view === 'detail' || view === 'add') && (
            <button className="back" onClick={() => go('shops', directory.current, '', {}, true)}>
              <ArrowLeft size={17} />
              Back to shops
            </button>
          )}
          {args.id && ['activity', 'payments'].includes(view) && (
            <button className="back" onClick={() => go('detail', { id })}>
              <ArrowLeft size={17} />
              {shop?.shop_name}
            </button>
          )}
          <div className="title">
            <h1>
              {view === 'detail'
                ? shop?.shop_name
                : view === 'add'
                  ? 'Add shop'
                  : view === 'ledger'
                    ? shop?.shop_name + ' · Khata'
                    : tabs.find((t) => t.toLowerCase() === view)}
            </h1>
            {view !== 'add' && (
              <button className="refresh" aria-label="Refresh" onClick={() => go(view, args)}>
                <RefreshCw size={18} />
              </button>
            )}
          </div>
          {view === 'dashboard' && (
            <>
              <div className="title">
                <h2>Shop overview</h2>
                <button className="back" onClick={() => go('shops')}>
                  Manage shops <ChevronRight size={16} />
                </button>
              </div>
              <div className="metrics">
                {['Total', 'Active', 'Paused', 'New', 'Paid'].map((key) => (
                  <button
                    key={key}
                    onClick={() => go('shops', { filter: key === 'Total' ? 'All' : key })}
                  >
                    <small>{key === 'New' ? 'New · 30d' : key}</small>
                    <b>{stats[key] ?? 0}</b>
                  </button>
                ))}
              </div>
              <section className="renew">
                <h2>
                  <CalendarClock size={20} /> Needs attention
                </h2>
                {['Due soon', 'Expired'].map((f, i) => (
                  <button key={f} onClick={() => go('shops', { filter: f })}>
                    {i ? 'Expired' : 'Ends in the next 7 days'}
                    <strong>{i ? report?.expired : report?.due}</strong>
                    <ChevronRight size={18} />
                  </button>
                ))}
                <button onClick={() => go('shops', { filter: 'Inactive' })}>
                  Inactive for 30 days<strong>{report?.inactive}</strong>
                  <ChevronRight size={18} />
                </button>
                <small>Payment dates are in India time. Expiry does not pause access.</small>
              </section>
              <section className={stats.Revenue ? 'revenue' : 'revenue compact'}>
                <small>{stats.Revenue ? 'Subscription revenue · all time' : 'Revenue'}</small>
                <b>{money(stats.Revenue ?? 0)}</b>
                {stats.Revenue > 0 && (
                  <div className="bars">
                    {report?.months.map((m) => (
                      <div key={m.label}>
                        <span>{m.value === 0 ? '–' : '₹' + m.value.toLocaleString('en-IN')}</span>
                        <i
                          style={{
                            height: Math.max(
                              3,
                              (m.value * 55) / Math.max(1, ...report.months.map((x) => x.value)),
                            ),
                          }}
                        />
                        <span>{m.label.slice(0, 3)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <button onClick={() => go('payments')}>
                  Payment history <ArrowUpRight size={16} />
                </button>
              </section>
            </>
          )}
          {['activity', 'payments'].includes(view) && (
            <form
              className="filters"
              onSubmit={(e) => {
                e.preventDefault();
                void go(view, {
                  ...(args.id ? { id } : {}),
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                } as Args);
              }}
            >
              <input
                name="search"
                aria-label="Search"
                defaultValue={args.search}
                placeholder={
                  view === 'payments' ? 'Shop, reference, plan or code' : 'Shop, admin, action or reason'
                }
              />
              {view === 'activity' && (
                <select
                  name="filter"
                  aria-label="Action"
                  defaultValue={args.filter}
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                >
                  <option value="Important">Changes and khata views</option>
                  <option value="Views">Routine views</option>
                  <option value="All">All actions</option>
                  {Object.entries(actions).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              )}
              <button aria-label="Search">
                <Search size={18} />
              </button>
            </form>
          )}
          {view === 'shops' && (
            <>
              <form
                className="filters"
                onSubmit={(e) => {
                  e.preventDefault();
                  void go('shops', Object.fromEntries(new FormData(e.currentTarget)) as Args);
                }}
              >
                <input
                  name="search"
                  aria-label="Search"
                  placeholder="Shop, owner, email or phone"
                  defaultValue={args.search}
                />
                <select
                  name="filter"
                  aria-label="Filter"
                  defaultValue={args.filter}
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                >
                  {filters.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
                <button aria-label="Search">
                  <Search size={18} />
                </button>
              </form>
              {args.filter === 'Inactive' && (
                <p>
                  Access is enabled, but no app visit or ledger change was recorded in the last 30 days.
                </p>
              )}
              <button onClick={() => go('add')}>+ Add shop</button>
            </>
          )}
          {['activity', 'shops', 'payments'].includes(view) &&
            (args.search || (args.filter && !['Important', 'All'].includes(String(args.filter)))) && (
              <button className="back reset-filter" onClick={() => go(view, args.id ? { id } : {})}>
                Clear filters
              </button>
            )}
          {view === 'add' && (
            <section>
              <p>The owner must have a verified sign-in email and no existing shop.</p>
              <form onSubmit={submit('add', 'detail')}>
                {field('email', 'Owner email', '', 'email')}
                {field('name', 'Shop name')}
                {field('owner', 'Owner name')}
                {field('phone', 'Phone (optional)', '', 'tel', false)}
                {planSelect('Free')}
                <button>Create shop</button>
              </form>
            </section>
          )}
          {view === 'detail' && shop && (
            <>
              <section>
                <strong>
                  {shop.paused ? 'Paused' : 'Active'} · {shop.plan}
                </strong>
                <p>
                  {shop.owner_name} · {shop.phone || 'No phone'}
                  <br />
                  {shop.email}
                </p>
                <dl className="shop-facts">
                  <div><dt>Last app visit</dt><dd>{time(shop.seen)}</dd></div>
                  <div><dt>Last ledger change</dt><dd>{shop.last_change ? time(shop.last_change) : 'No synced changes yet'}</dd></div>
                  <div><dt>Paid through</dt><dd>{shop.paid_until ? day(shop.paid_until) : 'No payment'}</dd></div>
                </dl>
                <small>Times shown in IST</small>
                <dl className="shop-facts totals">
                  <div><dt>Customers</dt><dd>{shop.customers}</dd></div>
                  <div><dt>Udhaar given</dt><dd>{money(shop.given)}</dd></div>
                  <div><dt>Collected</dt><dd>{money(shop.collected)}</dd></div>
                </dl>
                <div className="links">
                  <button onClick={() => go('ledger', { id })}>View khata · logged</button>
                  <button onClick={() => go('payments', { id })}>Shop payments</button>
                  <button onClick={() => go('activity', { id })}>Shop activity</button>
                </div>
              </section>
              <CounterAdmin key={shop.id} shop={shop.id}/>
              <section>
                <h2>Shop access</h2>
                <form onSubmit={submit(shop.paused ? 'reactivate' : 'pause', 'detail', { id }, { id })}>
                  {field('reason', 'Reason')}
                  <button className={shop.paused ? '' : 'danger'}>
                    {shop.paused ? 'Reactivate' : 'Pause shop'}
                  </button>
                </form>
              </section>
              <section>
                <details>
                  <summary>Edit shop</summary>
                  <form onSubmit={submit('edit', 'detail', { id }, { id })}>
                    {field('name', 'Shop name', shop.shop_name)}
                    {field('owner', 'Owner name', shop.owner_name)}
                    {field('phone', 'Phone (optional)', shop.phone, 'tel', false)}
                    {planSelect(shop.plan)}
                    <button>Save changes</button>
                  </form>
                </details>
              </section>
              {plans.some((p) => p.enabled && p.price > 0) ? (
                <section>
                  <details>
                    <summary>Record subscription payment</summary>
                    <p>Only record payments already received. This does not charge the owner.</p>
                    <form onSubmit={submit('payment', 'detail', { id }, { id })}>
                      {planSelect(shop.plan, true)}
                      {field('reference', 'Unique payment reference')}
                      {field('code', 'Coupon (optional)', '', 'text', false)}
                      {field('amount', 'Received after discount (₹)', '', 'number')}
                      {field('until', 'Paid through', '', 'date')}
                      <button>Record payment</button>
                    </form>
                  </details>
                </section>
              ) : (
                <p>Create a paid plan to record subscription payments.</p>
              )}
            </>
          )}
          {view === 'detail' && shop && (
            <section>
              <details>
                <summary>Remove shop</summary>
                <p>
                  This blocks shop access and removes the shop from the directory. Its ledger and
                  payments stay saved. Find it under Shops → Removed.
                </p>
                <form onSubmit={submit('remove', 'shops', { filter: 'Removed' }, { id })}>
                  {field('confirm', 'Type ' + shop.shop_name + ' to confirm removal')}
                  {field('reason', 'Removal reason')}
                  <button className="danger">Remove shop</button>
                </form>
              </details>
            </section>
          )}
          {view === 'ledger' && <button onClick={() => go('detail', { id })}>Back to shop</button>}
          {view === 'plans' && (
            <section>
              <form onSubmit={submit('plan', 'plans')}>
                {field('plan', 'New plan name')}
                {field('price', 'Monthly price (₹)', '', 'number')}
                <button>Save plan</button>
              </form>
            </section>
          )}
          {view === 'coupons' && (
            <section>
              <details>
                <summary>Create coupon</summary>
                <form onSubmit={submit('coupon', 'coupons')}>
                  {field('code', 'Code (3–20 letters or numbers)')}
                  {field('discount', 'Discount %', '', 'number')}
                  {field('limit', 'Use limit', '', 'number')}
                  {field('until', 'Valid through', '', 'date')}
                  <button>Create coupon</button>
                </form>
              </details>
            </section>
          )}
          {view === 'payments' && <p>Record a payment from the shop’s detail page.</p>}
          {rows.slice(0, view === 'plans' ? rows.length : 30).map((r, i) => (
            <section key={i}>
              {view === 'shops' && args.filter === 'Removed' && (
                <details>
                  <summary>{r.shop_name} · Removed</summary>
                  <p>
                    {r.owner_name} · {r.email}
                  </p>
                  <p>Restoring this shop keeps it paused until you reactivate it.</p>
                  <form onSubmit={submit('restore', 'detail', { id: r.id }, { id: r.id })}>
                    {field('reason', 'Restore reason')}
                    <button>Restore shop</button>
                  </form>
                </details>
              )}
              {view === 'shops' && args.filter !== 'Removed' && (
                <button className="shoprow" onClick={() => go('detail', { id: r.id })}>
                  <span className="initial">{r.shop_name.slice(0, 1).toUpperCase()}</span>
                  <span>
                    <strong>{r.shop_name}</strong>
                    <small>
                      {r.owner_name} · {r.plan}
                    </small>
                    {r.inactive && <small>Inactive for 30 days</small>}
                    {r.paid_until && <small>Paid through {day(r.paid_until)}</small>}
                  </span>
                  <span className={r.paused ? 'badge stopped' : 'badge'}>
                    {r.paused ? 'Paused' : 'Active'}
                  </span>
                  <ChevronRight size={16} />
                </button>
              )}
              {view === 'plans' && (
                <>
                  <strong>
                    {r.name} · {money(r.price)} · {r.enabled ? 'Active' : 'Inactive'}
                  </strong>

                  <small>
                    {r.shops} {r.shops === 1 ? 'shop' : 'shops'} using this plan
                  </small>
                  {r.name === 'Free' ? (
                    <small>Default plan for new shops</small>
                  ) : (
                    <>
                      <form onSubmit={submit('update_plan', 'plans', {}, { previous: r.name })}>
                        {field('plan', 'Plan name', r.name)}
                        {field('price', 'Monthly price (₹)', String(r.price), 'number')}
                        <button>Save changes</button>
                      </form>
                      <button
                        className={r.enabled ? 'danger' : ''}
                        onClick={() => {
                          if (
                            !r.enabled ||
                            confirm(
                              'Deactivate ' +
                                r.name +
                                '? Existing shops keep their plan. New assignments and renewals will stop.',
                            )
                          )
                            void go('plans', {}, r.enabled ? 'deactivate_plan' : 'activate_plan', {
                              plan: r.name,
                            });
                        }}
                      >
                        {r.enabled ? 'Deactivate plan' : 'Reactivate plan'}
                      </button>
                    </>
                  )}
                </>
              )}
              {view === 'ledger' && (
                <>
                  <strong>
                    {r.name} · {money(r.amount)}
                  </strong>
                  <div>
                    {r.date} · {r.type === 'gave' ? 'Credit given' : 'Collected'}
                  </div>
                  {r.note}
                </>
              )}
              {view === 'coupons' && (
                <>
                  <strong>
                    {r.code} · {r.discount}% off
                  </strong>
                  <p>
                    {!r.enabled
                      ? 'Disabled'
                      : r.valid_until <
                          new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
                        ? 'Expired'
                        : r.uses >= r.max_uses
                          ? 'Limit reached'
                          : 'Available'}{' '}
                    · {r.uses} / {r.max_uses} used · Ends {r.valid_until}
                  </p>
                  <button onClick={() => go('coupons', args, 'toggle', { code: r.code })}>
                    {r.enabled ? 'Disable' : 'Enable'}
                  </button>
                </>
              )}
              {view === 'payments' && (
                <>
                  <strong>
                    {r.shop_name || r.shop} · {money(r.amount)}
                  </strong>
                  <div>
                    {r.plan} · {r.reference} · Paid through {day(r.through_date)}
                  </div>
                  <small>{time(r.recorded)}</small>
                </>
              )}
              {view === 'activity' && (
                <>
                  <strong>
                    {actions[r.action] || r.action} {r.shop_name || r.details.name || r.shop}
                  </strong>
                  {r.details.reason && <p>Reason · {r.details.reason}</p>}
                  <small>
                    {time(r.at_time)} · {r.email || r.actor}
                  </small>
                  {Object.entries(r.details)
                    .filter(
                      ([k, v]) =>
                        !['id', 'page', 'reason', 'confirm'].includes(k) && v != null && v !== '',
                    )
                    .map(([k, v]) => (
                      <div key={k}>
                        {k} · {v}
                      </div>
                    ))}
                </>
              )}
            </section>
          ))}
          {['ledger', 'payments', 'activity', 'coupons', 'shops'].includes(view) && (
            <>
              {!rows.length && !busy && (
                <p>
                  {page > 0
                    ? 'There are no more results. Go back one page.'
                    : args.search
                      ? 'Nothing matches your search. Try a shorter name or clear the search.'
                      : view === 'activity'
                        ? 'No matching activity. Choose All actions to include routine views.'
                        : view === 'ledger'
                          ? 'This shop has no synced entries. Ask the owner to sync their ledger.'
                          : view === 'payments'
                            ? 'No payments here yet. Open a shop to record a subscription payment.'
                            : view === 'coupons'
                              ? 'No coupons yet. Use Create coupon to add a discount.'
                              : args.filter && args.filter !== 'All'
                                ? 'No shops match this filter. Choose All to see every current shop.'
                                : 'No shops yet. Use Add shop to register the first one.'}
                </p>
              )}
              {page > 0 && (
                <button
                  onClick={() =>
                    go(view, {
                      ...args,
                      page: page - 1,
                      ...(view === 'activity' ? { before: cursors.current[page - 1] } : {}),
                    })
                  }
                >
                  Previous
                </button>
              )}
              {rows.length > 30 && (
                <button
                  onClick={() => {
                    if (view === 'activity') cursors.current[page + 1] = Number(rows[29].id);
                    void go(view, {
                      ...args,
                      page: page + 1,
                      ...(view === 'activity' ? { before: cursors.current[page + 1] } : {}),
                    });
                  }}
                >
                  Next
                </button>
              )}
            </>
          )}
        </div>
        <footer>Developed and operated by autocept.dev</footer>
      </fieldset>
    </>
  );
}
