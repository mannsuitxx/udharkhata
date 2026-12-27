import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';
import './platform.css';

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
const time = (v: string) => (v ? new Date(v).toLocaleString('en-IN') : 'No activity recorded');
const tabs = ['Dashboard', 'Shops', 'Plans', 'Coupons', 'Payments', 'Activity'];
const message = (e: unknown) => (e as Error)?.message || 'Unable to connect';
async function rpc(op: string, args: Args = {}) {
  const { data, error } = await client.rpc('uk_admin', { op, args });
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
  const [signed, sign] = useState(false),
    [ready, unlock] = useState(false);
  const [factor, setFactor] = useState(''),
    [qr, setQr] = useState(''),
    [secret, setSecret] = useState('');
  const [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const lock = useRef(false);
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
    sessionStorage.removeItem('uk-platform');
    location.replace('/admin');
  }
  async function finish() {
    await rpc('login');
    setSecret('');
    setQr('');
    unlock(true);
  }
  useEffect(() => {
    void perform(async () => {
      const { data, error } = await client.auth.getSession();
      sessionStorage.removeItem('uk-admin-return');
      history.replaceState(null, '', '/admin');
      if (error) throw error;
      if (!data.session) return;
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
    });
  }, []);
  useEffect(() => {
    if (!signed) return;
    let timer = 0;
    const reset = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => void logout(), 15 * 60000);
    };
    reset();
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [signed, ready]);
  return (
    <div className="platform">
      <header>
        <strong>Udhaar Khata</strong> · Admin{' '}
        {signed && <button onClick={() => void logout()}>Sign out</button>}
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {ready ? (
          <Console />
        ) : (
          <section className="login">
            <small>Autocept · Platform owner</small>
            <h1>Admin sign in</h1>
            {!signed ? (
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    sessionStorage.setItem('uk-admin-return', '1');
                    const { error } = await client.auth.signInWithOAuth({
                      provider: 'google',
                      options: {
                        redirectTo: location.origin + '/',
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
  const [view, setView] = useState('dashboard'),
    [args, setArgs] = useState<Args>({});
  const [rows, setRows] = useState<Row[]>([]),
    [shop, setShop] = useState<Shop>(),
    [plans, setPlans] = useState<Row[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [notice, notify] = useState('');
  const lock = useRef(false);
  async function go(next: string, params: Args = {}, op = '', values: Args = {}) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    notify('');
    try {
      if (op) {
        const result = await rpc(op, values);
        if (op === 'add') params = { id: result.id };
        notify('Saved');
      }
      const data = next === 'add' ? null : await rpc(next, params);
      if (['detail', 'add', 'edit'].includes(next)) setPlans(await rpc('plans'));
      if (next === 'detail') setShop(data);
      if (next === 'dashboard') setStats(data);
      setRows(Array.isArray(data) ? data : []);
      setView(next);
      setArgs(params);
      document.querySelector('.platform')?.scrollTo(0, 0);
    } catch (e) {
      fail(message(e));
      document.querySelector('.platform')?.scrollTo(0, 0);
    } finally {
      lock.current = false;
      wait(false);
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
        ['payment', 'pause', 'reactivate'].includes(op) &&
        !confirm(
          op === 'payment'
            ? 'Record this payment for ' + shop?.shop_name + '? This cannot be undone.'
            : (op === 'pause' ? 'Pause access for ' : 'Restore access for ') + shop?.shop_name + '?',
        )
      )
        return;
      void go(next, params, op, values);
    };
  const planSelect = (selected: string, paid = false) => (
    <label>
      Plan
      <select name="plan" defaultValue={selected} required>
        {plans
          .filter((p) => !paid || p.price > 0)
          .map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} · {money(p.price)}
            </option>
          ))}
      </select>
    </label>
  );
  const actions: Record<string, string> = {
    detail: 'Viewed shop',
    ledger: 'Viewed khata',
    pause: 'Paused shop',
    reactivate: 'Restored access',
    payment: 'Recorded payment',
    edit: 'Edited shop',
    add: 'Added shop',
    toggle: 'Changed coupon status',
    plan: 'Saved plan',
    coupon: 'Created coupon',
  };
  return (
    <fieldset disabled={busy}>
      <nav>
        {tabs.map((t) => (
          <button
            className={
              (view === 'detail' || view === 'add' || view === 'ledger' ? 'shops' : view) ===
              t.toLowerCase()
                ? 'selected'
                : ''
            }
            key={t}
            onClick={() => go(t.toLowerCase())}
          >
            {t}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? 'Loading…' : notice}</div>
      <div key={view + JSON.stringify(args)}>
        <h1>
          {view === 'detail'
            ? shop?.shop_name
            : view === 'add'
              ? 'Add shop'
              : view === 'ledger'
                ? shop?.shop_name + ' · Khata'
                : tabs.find((t) => t.toLowerCase() === view)}
        </h1>
        {view === 'dashboard' && (
          <>
            <div className="metrics">
              {Object.entries(stats).map(([key, value]) => (
                <section key={key}>
                  <small>
                    {key === 'New' ? 'New · 30 days' : key === 'Revenue' ? 'Revenue · all time' : key}
                  </small>
                  <b>{key === 'Revenue' ? money(value) : value}</b>
                </section>
              ))}
            </div>
            <p>
              Active shops have access. Paid shops have a current recorded payment. Revenue includes
              recorded subscription payments only.
            </p>
            <button onClick={() => go('shops')}>Manage shops</button>
          </>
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
              <select name="filter" aria-label="Filter" defaultValue={args.filter}>
                {['All', 'Active', 'New', 'Paused', 'Paid'].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <button>Search</button>
            </form>
            <button onClick={() => go('add')}>+ Add shop</button>
          </>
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
              <p>
                Last active · {time(shop.seen)}
                <br />
                Paid through · {shop.paid_until || 'No payment'}
              </p>
              <div>{shop.customers} customers</div>
              <div>Udhaar given · {money(shop.given)}</div>
              <div>Collected · {money(shop.collected)}</div>
              <button onClick={() => go('ledger', { id })}>View khata · logged</button>
            </section>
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
            {plans.some((p) => p.price > 0) ? (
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
            {view === 'shops' && (
              <button className="shoprow" onClick={() => go('detail', { id: r.id })}>
                <strong>{r.shop_name} ›</strong>
                <small>
                  {r.owner_name} · {r.plan} · {r.paused ? 'Paused' : 'Active'}
                </small>
              </button>
            )}
            {view === 'plans' && (
              <>
                <strong>
                  {r.name} · {money(r.price)}
                </strong>
                {r.name !== 'Free' && (
                  <form onSubmit={submit('plan', 'plans', {}, { plan: r.name })}>
                    {field('price', 'Monthly price (₹)', String(r.price), 'number')}
                    <button>Update price</button>
                  </form>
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
                  {r.uses} / {r.max_uses} used · Ends {r.valid_until}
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
                  {r.plan} · {r.reference} · Paid through {r.through_date}
                </div>
                <small>{time(r.recorded)}</small>
              </>
            )}
            {view === 'activity' && (
              <>
                <strong>
                  {actions[r.action] || r.action} {r.shop_name || r.shop}
                </strong>
                <small>
                  {time(r.at_time)} · {r.email || r.actor}
                </small>
                {Object.entries(r.details)
                  .filter(([k]) => k !== 'id')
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
            {!rows.length && !busy && <p>No records found.</p>}
            {page > 0 && <button onClick={() => go(view, { ...args, page: page - 1 })}>Previous</button>}
            {rows.length > 30 && (
              <button onClick={() => go(view, { ...args, page: page + 1 })}>Next</button>
            )}
          </>
        )}
      </div>
      <footer>Developed and operated by autocept.dev</footer>
    </fieldset>
  );
}
