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
  await db.exec(readFileSync('supabase/migrations/20261228000500_admin_workflows.sql', 'utf8'));
  await db.exec('create role service_role');
  await db.exec(readFileSync('supabase/migrations/20261230000100_counter_qr.sql', 'utf8'));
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
  if(process.argv.includes('--counter')){
    await (await import('../check-counter.mjs')).testCounter({db,id,owner,admin,rpc});
  } else await regression();
  async function regression(){
  await db.exec(
    `reset role;update public.shops set created_at=now()-interval '40 days',updated_at=now()+interval '1 second';set role authenticated`,
  );
  assert.equal((await rpc('shops', { filter: 'Inactive' })).length, 1);
  await shop();
  await assert.rejects(rpc('shops'), /Platform owner/);
  await assert.rejects(rpc('activity'), /Platform owner/);
  await db.exec(`insert into customers(id,shop_id,name) values('${customer}','${id}','Asha');
 insert into transactions(id,shop_id,customer_id,type,amount,date) values(gen_random_uuid(),'${id}','${customer}','gave',500,current_date)`);
  const access = async () => (await db.query('select uk_access() r')).rows[0].r.allowed;
  await platform();
  const detail = await rpc('detail', { id });
  assert.equal(detail.seen, null);
  assert.ok(detail.last_change);
  // Reproduce the reported counts with invented records on this fixture only.
  await db.exec(`begin; set test.uid='${owner}';
    insert into customers(id,shop_id,name,deleted_at)
      select gen_random_uuid(),'${id}','Fixture '||i,case when i>8 then now() end
      from generate_series(1,10) i;
    insert into transactions(id,shop_id,customer_id,type,amount,date)
      select gen_random_uuid(),'${id}','${customer}','gave',case when i=15 then 321 else 600 end,current_date
      from generate_series(1,15) i;
    insert into transactions(id,shop_id,customer_id,type,amount,date,deleted_at)
      select gen_random_uuid(),shop_id,id,'received',50,current_date,now()
      from customers where deleted_at is not null;
    insert into transactions(id,shop_id,customer_id,type,amount,date,deleted_at)
      select gen_random_uuid(),'${id}','${customer}','gave',77,current_date,now() from generate_series(1,3);
  `);
  await platform();
  const totals = await rpc('detail', { id });
  assert.deepEqual([totals.customers,totals.given,totals.collected],[9,9221,0]);
  assert.equal((await rpc('ledger',{id})).length,16);
  await db.exec('rollback');
  assert.equal((await rpc('shops', { filter: 'Inactive' })).length, 0);
  await shop();
  assert.ok(await access());
  await platform();
  assert.equal((await rpc('detail', { id })).given, 500);
  assert.equal((await rpc('ledger', { id }))[0].name, 'Asha');
  assert.ok((await rpc('detail', { id })).seen);
  for (const action of ['pause', 'remove']) {
    await assert.rejects(rpc(action, { id, confirm: 'Shop', reason: ' \t ' }), /reason/);
    await assert.rejects(rpc(action, { id, reason: 'Test' }), /exact shop/);
    await assert.rejects(rpc(action, { id, reason: 'Test', confirm: 'Wrong' }), /exact shop/);
  }
  await rpc('pause', { id, reason: 'Test', confirm: 'Shop' });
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
  assert.equal((await rpc('plans')).find((p) => p.name === 'Free').shops, 1);
  await rpc('deactivate_plan', { plan: 'Plus' });
  await assert.rejects(rpc('edit', { id, name: 'Shop', owner: 'Owner', plan: 'Plus' }), /active plan/);
  await assert.rejects(rpc('deactivate_plan', { plan: 'Free' }), /default plan/);
  await rpc('activate_plan', { plan: 'Plus' });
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
  await rpc('update_plan', { previous: 'Plus', plan: 'Monthly', price: 120 });
  assert.equal((await rpc('detail', { id })).plan, 'Monthly');
  assert.equal((await rpc('payments'))[0].plan, 'Plus');
  assert.equal((await rpc('plans')).find((p) => p.name === 'Monthly').shops, 1);
  await rpc('deactivate_plan', { plan: 'Monthly' });
  await assert.rejects(
    rpc('payment', { ...payment, plan: 'Monthly', reference: 'Second' }),
    /active plan/,
  );
  await rpc('update_plan', { previous: 'Monthly', plan: 'Plus', price: 100 });
  await rpc('activate_plan', { plan: 'Plus' });
  assert.ok(
    (await rpc('activity')).every((a) => !['detail', 'plans', 'activity', 'shops'].includes(a.action)),
  );
  assert.ok((await rpc('activity', { filter: 'Views' })).some((a) => a.action === 'plans'));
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
  if (process.argv.includes('--browser')) {
    const push = async (rows) => {
      await shop();
      await db.query('select public.sync_upsert_customers_v2($1::jsonb)', [JSON.stringify(rows)]);
    };
    // Temporarily show the same fixture before its first payment.
    await db.exec('begin; reset role; update uk_platform.payments set amount=0; set role authenticated');
    await (
      await import('./platform-flow.mjs')
    ).flow({ rpc, counter: async ({op,args})=>{await (op==='usage'||op==='block'?platform():shop());return (await db.query('select public.counter_owner($1,$2::jsonb) r',[op,JSON.stringify(args)])).rows[0].r}, owner, shop, platform, id, access, push, restoreRevenue: () => db.exec('rollback') });
    await platform();
    assert.equal((await rpc('detail', { id })).customers, 2);
  }
  }
} catch (e) {
  console.error(e.stack, e.where);
  process.exitCode = 1;
} finally {
  await db.close();
}
