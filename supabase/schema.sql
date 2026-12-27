-- Udhaar Khata Postgres Schema (Re-runnable)
-- Run this script in your Supabase Project -> SQL Editor.

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  shop_name text not null,
  owner_name text not null,
  language text not null default 'gu' check (language in ('gu', 'hi', 'en', 'mr')),
  overdue_days integer not null default 30 check (overdue_days > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  phone text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint customers_id_shop_unique unique (id, shop_id)
);

create table if not exists public.transactions (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null,
  type text not null check (type in ('gave', 'received')),
  amount numeric(12, 2) not null check (amount > 0),
  note text,
  date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint fk_transactions_customer_same_shop
    foreign key (customer_id, shop_id)
    references public.customers(id, shop_id)
    on delete cascade
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

create index if not exists idx_shops_owner on public.shops(owner_id);
create index if not exists idx_shops_server_updated on public.shops(server_updated_at);

create index if not exists idx_customers_shop_server_updated on public.customers(shop_id, server_updated_at);
create index if not exists idx_transactions_shop_server_updated on public.transactions(shop_id, server_updated_at);
create index if not exists idx_transactions_customer on public.transactions(customer_id);

-- ============================================================================
-- 3. TIMESTAMP CLAMPING, LWW GUARD & SERVER CURSOR TRIGGERS
-- ============================================================================

create or replace function public.enforce_sync_timestamps()
returns trigger
language plpgsql
as $$
declare
  max_allowed timestamptz := now() + interval '5 minutes';
begin
  -- Clamp client updated_at if null or more than 5 minutes in the future
  if new.updated_at is null then
    new.updated_at := now();
  elsif new.updated_at > max_allowed then
    new.updated_at := max_allowed;
  end if;

  -- On UPDATE, reject stale overwrites (keep newer or equal server data)
  if tg_op = 'UPDATE' then
    if new.updated_at <= old.updated_at then
      return null;
    end if;
  end if;

  -- Always assign server_updated_at from server clock
  new.server_updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_shops_sync_timestamps on public.shops;
create trigger trg_shops_sync_timestamps
  before insert or update on public.shops
  for each row execute function public.enforce_sync_timestamps();

drop trigger if exists trg_customers_sync_timestamps on public.customers;
create trigger trg_customers_sync_timestamps
  before insert or update on public.customers
  for each row execute function public.enforce_sync_timestamps();

drop trigger if exists trg_transactions_sync_timestamps on public.transactions;
create trigger trg_transactions_sync_timestamps
  before insert or update on public.transactions
  for each row execute function public.enforce_sync_timestamps();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.shops enable row level security;
alter table public.customers enable row level security;
alter table public.transactions enable row level security;

-- Shops policies
drop policy if exists "shops_select_own" on public.shops;
create policy "shops_select_own" on public.shops
  for select using (auth.uid() = owner_id);

drop policy if exists "shops_insert_own" on public.shops;
create policy "shops_insert_own" on public.shops
  for insert with check (auth.uid() = owner_id);

drop policy if exists "shops_update_own" on public.shops;
create policy "shops_update_own" on public.shops
  for update using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "shops_delete_own" on public.shops;
create policy "shops_delete_own" on public.shops
  for delete using (auth.uid() = owner_id);

-- Customers policies
drop policy if exists "customers_select_own" on public.customers;
create policy "customers_select_own" on public.customers
  for select using (
    exists (
      select 1 from public.shops s
      where s.id = customers.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "customers_insert_own" on public.customers;
create policy "customers_insert_own" on public.customers
  for insert with check (
    exists (
      select 1 from public.shops s
      where s.id = customers.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "customers_update_own" on public.customers;
create policy "customers_update_own" on public.customers
  for update using (
    exists (
      select 1 from public.shops s
      where s.id = customers.shop_id and s.owner_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.shops s
      where s.id = customers.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "customers_delete_own" on public.customers;
create policy "customers_delete_own" on public.customers
  for delete using (
    exists (
      select 1 from public.shops s
      where s.id = customers.shop_id and s.owner_id = auth.uid()
    )
  );

-- Transactions policies
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select using (
    exists (
      select 1 from public.shops s
      where s.id = transactions.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert with check (
    exists (
      select 1 from public.shops s
      where s.id = transactions.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update using (
    exists (
      select 1 from public.shops s
      where s.id = transactions.shop_id and s.owner_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.shops s
      where s.id = transactions.shop_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete using (
    exists (
      select 1 from public.shops s
      where s.id = transactions.shop_id and s.owner_id = auth.uid()
    )
  );

-- ============================================================================
-- 5. LAST-WRITE-WINS RPC UPSERT FUNCTIONS (SECURITY INVOKER -> RLS ENFORCED)
-- ============================================================================

create or replace function public.sync_upsert_shop(
  p_id uuid,
  p_shop_name text,
  p_owner_name text,
  p_language text,
  p_overdue_days integer,
  p_created_at timestamptz,
  p_updated_at timestamptz
)
returns public.shops
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clamped_updated timestamptz := least(coalesce(p_updated_at, now()), now() + interval '5 minutes');
  v_result public.shops;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.shops (id, owner_id, shop_name, owner_name, language, overdue_days, created_at, updated_at)
  values (p_id, v_uid, p_shop_name, p_owner_name, p_language, p_overdue_days, coalesce(p_created_at, now()), v_clamped_updated)
  on conflict (owner_id) do update
    set shop_name = excluded.shop_name,
        owner_name = excluded.owner_name,
        language = excluded.language,
        overdue_days = excluded.overdue_days,
        updated_at = excluded.updated_at
    where public.shops.updated_at < excluded.updated_at;

  select * into v_result from public.shops where owner_id = v_uid;
  return v_result;
end;
$$;

create or replace function public.sync_upsert_customers(p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.customers (id, shop_id, name, phone, note, created_at, updated_at, deleted_at)
  select
    (r->>'id')::uuid,
    (r->>'shop_id')::uuid,
    r->>'name',
    nullif(r->>'phone', ''),
    nullif(r->>'note', ''),
    coalesce((r->>'created_at')::timestamptz, now()),
    least(coalesce((r->>'updated_at')::timestamptz, now()), now() + interval '5 minutes'),
    (r->>'deleted_at')::timestamptz
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  on conflict (id) do update
    set name = excluded.name,
        phone = excluded.phone,
        note = excluded.note,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
    where public.customers.updated_at < excluded.updated_at;
end;
$$;

create or replace function public.sync_upsert_transactions(p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.transactions (id, shop_id, customer_id, type, amount, note, date, created_at, updated_at, deleted_at)
  select
    (r->>'id')::uuid,
    (r->>'shop_id')::uuid,
    (r->>'customer_id')::uuid,
    r->>'type',
    (r->>'amount')::numeric(12, 2),
    nullif(r->>'note', ''),
    (r->>'date')::date,
    coalesce((r->>'created_at')::timestamptz, now()),
    least(coalesce((r->>'updated_at')::timestamptz, now()), now() + interval '5 minutes'),
    (r->>'deleted_at')::timestamptz
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  on conflict (id) do update
    set customer_id = excluded.customer_id,
        type = excluded.type,
        amount = excluded.amount,
        note = excluded.note,
        date = excluded.date,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
    where public.transactions.updated_at < excluded.updated_at;
end;
$$;

alter table public.customers add column if not exists credit_limit numeric(12,2) check (credit_limit > 0);
alter table public.customers add column if not exists promised_on date;

create or replace function public.sync_upsert_customers_v2(p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.customers (id, shop_id, name, phone, credit_limit, promised_on, note, created_at, updated_at, deleted_at)
  select
    (r->>'id')::uuid,
    (r->>'shop_id')::uuid,
    r->>'name',
    nullif(r->>'phone', ''),
    (r->>'credit_limit')::numeric(12,2),
    (r->>'promised_on')::date,
    nullif(r->>'note', ''),
    coalesce((r->>'created_at')::timestamptz, now()),
    least(coalesce((r->>'updated_at')::timestamptz, now()), now() + interval '5 minutes'),
    (r->>'deleted_at')::timestamptz
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  on conflict (id) do update
    set name = excluded.name,
        phone = excluded.phone,
        credit_limit = excluded.credit_limit,
        promised_on = excluded.promised_on,
        note = excluded.note,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
    where public.customers.updated_at < excluded.updated_at;
end;
$$;

revoke all on function public.sync_upsert_customers_v2(jsonb) from public, anon;
grant execute on function public.sync_upsert_customers_v2(jsonb) to authenticated;

-- A cleared payee remains as a blank row so older devices cannot re-import it.
create table if not exists public.shop_payees (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  upi_id text,
  payee_name text,
  constraint shop_payees_pair check (
    (upi_id is null and payee_name is null) or
    (upi_id is not null and payee_name is not null and
     char_length(upi_id) <= 100 and upi_id ~ '^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$' and
     char_length(btrim(payee_name)) between 1 and 80)
  )
);
alter table public.shop_payees enable row level security;
revoke all on public.shop_payees from public, anon, authenticated;
grant select, insert, update on public.shop_payees to authenticated;
drop policy if exists shop_payees_owner on public.shop_payees;
create policy shop_payees_owner on public.shop_payees for all to authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
