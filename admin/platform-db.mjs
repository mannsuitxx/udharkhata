import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const owner = crypto.randomUUID(),
  admin = crypto.randomUUID(),
  customer = crypto.randomUUID();
try {
  await db.exec(`create role authenticated;create role anon;create schema auth;
 create table auth.users(id uuid primary key,email text,phone text,email_confirmed_at timestamptz default now(),deleted_at timestamptz);
 insert into auth.users(id,email) values ('${owner}','owner@example.org'),('${admin}','admin@example.org');
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('aal',current_setting('test.aal'))$$;`);
  await db.exec(
    readFileSync('supabase/schema.sql', 'utf8').replace(
      'create extension if not exists "pgcrypto";',
      '',
    ),
  );
  await db.exec(readFileSync('supabase/migrations/20261228000200_platform.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261228000300_admin_reports.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261228000400_removed_shops.sql', 'utf8'));
  await db.exec(`insert into uk_platform.owners values('${admin}');
 grant usage on schema auth to authenticated;
 grant all on all tables in schema public to authenticated;
 set role authenticated;set test.uid='${admin}';set test.aal='aal1'`);
  const rpc = async (op, args = {}) => {
    const fn = ['overview', 'renewals', 'payments', 'activity'].includes(op) ? 'uk_reports' : 'uk_admin';
    return (await db.query('select public.' + fn + '($1,$2::jsonb) r', [op, JSON.stringify(args)]))
      .rows[0].r;
  };
  await assert.rejects(rpc('overview'), /Authenticator/);
  await assert.rejects(rpc('dashboard'), /Authenticator/);
  await db.exec("set test.aal='aal2'");
  await rpc('login');
  const { id } = await rpc('add', {
    email: 'owner@example.org',
    name: 'Shop',
    owner: 'Owner',
    plan: 'Free',
  });
  const shop = () => db.exec(`set test.uid='${owner}'`);
  const platform = () => db.exec(`set test.uid='${admin}'`);
  await shop();
  await assert.rejects(rpc('shops'), /Platform owner/);
  await assert.rejects(rpc('activity'), /Platform owner/);
  await db.exec(`insert into customers(id,shop_id,name) values('${customer}','${id}','Asha');
 insert into transactions(id,shop_id,customer_id,type,amount,date) values(gen_random_uuid(),'${id}','${customer}','gave',500,current_date)`);
  const access = async () => (await db.query('select uk_access() r')).rows[0].r.allowed;
  assert.ok(await access());
  await platform();
  assert.equal((await rpc('detail', { id })).given, 500);
  assert.equal((await rpc('ledger', { id }))[0].name, 'Asha');
  await rpc('pause', { id, reason: 'Test' });
  await shop();
  assert.equal(await access(), false);
  for (const table of ['customers', 'shops', 'transactions'])
    assert.equal((await db.query('select * from ' + table)).rows.length, 0);
  await assert.rejects(
    db.exec(`insert into customers(id,shop_id,name) values(gen_random_uuid(),'${id}','Blocked')`),
  );
  await platform();
  for (const action of ['pause', 'ledger'])
    assert.ok((await rpc('activity')).some((r) => r.action === action && r.shop === id));
  await rpc('reactivate', { id, reason: 'Test' });
  await shop();
  assert.ok(await access());
  assert.equal((await db.query('select amount::int from transactions')).rows[0].amount, 500);
  await platform();
  await rpc('plan', { plan: 'Plus', price: 100 });
  await rpc('edit', { id, name: 'New Shop', owner: 'Owner', plan: 'Plus', phone: '9000000000' });
  await rpc('coupon', { code: 'TEST', discount: 20, until: '2099-01-01', limit: 1 });
  const payment = {
    id,
    plan: 'Plus',
    code: 'TEST',
    amount: 80,
    reference: 'Example',
    until: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  };
  await rpc('payment', payment);
  await assert.rejects(rpc('payment', { ...payment, reference: 'Another' }), /Coupon unavailable/);
  assert.equal((await rpc('dashboard')).Revenue, 80);
  assert.equal((await rpc('shops', { filter: 'Paid' }))[0].shop_name, 'New Shop');
  assert.equal((await rpc('payments')).length, 1);
  assert.equal((await rpc('overview')).months.at(-1).value, 80);
  assert.equal((await rpc('renewals'))[0].id, id);
  assert.equal((await rpc('renewals', { filter: 'Expired' })).length, 0);
  assert.equal((await rpc('payments', { search: 'example', id })).length, 1);
  assert.equal((await rpc('payments', { id: crypto.randomUUID() })).length, 0);
  assert.equal((await rpc('activity', { id, filter: 'pause' })).length, 1);
  await assert.rejects(rpc('remove', { id, reason: 'mistake', confirm: 'Wrong' }), /exact shop name/);
  await rpc('remove', { id, reason: 'test', confirm: 'New Shop' });
  assert.equal((await rpc('dashboard')).Total, 0);
  assert.equal((await rpc('removed'))[0].id, id);
  await assert.rejects(rpc('reactivate', { id, reason: 'test' }), /Restore/);
  await shop();
  assert.equal(await access(), false);
  await platform();
  await rpc('restore', { id, reason: 'test' });
  assert.equal((await rpc('detail', { id })).paused, true);
  assert.equal((await rpc('ledger', { id }))[0].amount, 500);
  assert.equal((await rpc('payments', { id })).length, 1);
  await rpc('reactivate', { id, reason: 'restored' });
  console.log('Platform database checks passed');
  if (process.argv.includes('--browser'))
    await (await import('./platform-flow.mjs')).flow({ rpc, owner, shop, platform, id, access });
} catch (e) {
  console.error(e.message, e.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
