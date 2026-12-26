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
