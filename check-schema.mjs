import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const owner = crypto.randomUUID(), shop = crypto.randomUUID();
try {
  await db.exec(`create role authenticated; create role anon;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${owner}');
    create function auth.uid() returns uuid language sql as $$select '${owner}'::uuid$$;`);
  // PostgreSQL supplies gen_random_uuid in core. No pgcrypto extension in this fixture.
  const schema = readFileSync('supabase/schema.sql','utf8').replace('create extension if not exists "pgcrypto";','');
  const migration = readFileSync('supabase/migrations/20261226000100_collection_plans.sql','utf8');
  await db.exec(schema.split('alter table public.customers add column if not exists credit_limit')[0]);
  await db.exec(migration);
  await db.exec(readFileSync('supabase/migrations/20261227000100_shop_payees.sql','utf8'));
  await db.exec(schema);
  await db.exec(`grant usage on schema auth to authenticated;
    grant all on all tables in schema public to authenticated;
    set role authenticated;
    insert into shops (id,owner_id,shop_name,owner_name) values ('${shop}','${owner}','Sample','Owner');`);
  await db.query("insert into shop_payees values ($1,'shop@bank','Example')",[shop]);
  await db.query("insert into shop_payees values ($1,'old@bank','Old') on conflict(shop_id) do nothing",[shop]);
  assert.equal((await db.query('select upi_id from shop_payees')).rows[0].upi_id,'shop@bank');
  await assert.rejects(db.query("update shop_payees set upi_id='bad'"));
  await db.query('update shop_payees set upi_id=null, payee_name=null');
  await db.query("insert into shop_payees values ($1,'old@bank','Old') on conflict(shop_id) do nothing",[shop]);
  assert.equal((await db.query('select upi_id from shop_payees')).rows[0].upi_id,null);
  await db.exec("reset role; create or replace function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$; set role authenticated;");
  assert.equal((await db.query('select * from shop_payees')).rows.length,0);
  assert.equal((await db.query("update shop_payees set upi_id='other@bank', payee_name='Other' returning *")).rows.length,0);
  await db.exec("reset role; create or replace function auth.uid() returns uuid language sql as $$ select '"+owner+"'::uuid $$; set role authenticated;");
  const row = {id:crypto.randomUUID(),shop_id:shop,name:'Test',credit_limit:123.45,promised_on:'2026-12-29',updated_at:'2025-01-01'};
  const push = r => db.query('select sync_upsert_customers_v2($1::jsonb)',[JSON.stringify([r])]);
  await push(row);
  await push({...row,updated_at:'2024-01-01',credit_limit:1});
  assert.deepEqual((await db.query('select credit_limit::text, promised_on::text from customers')).rows,
    [{credit_limit:'123.45',promised_on:'2026-12-29'}]);
  await push({...row,updated_at:'2025-02-01',promised_on:null,credit_limit:null});
  assert.deepEqual((await db.query('select credit_limit,promised_on from customers')).rows,[{credit_limit:null,promised_on:null}]);
  console.log('Shop payee migration, owner isolation, legacy import, removal, PostgreSQL schema, migration, plan write, stale update and clear passed');
} catch(e){ console.error(e.message); process.exitCode=1; }
finally {await db.close();}
