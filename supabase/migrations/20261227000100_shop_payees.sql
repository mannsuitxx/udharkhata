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
