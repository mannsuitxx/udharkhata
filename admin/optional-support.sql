begin;
create role khata_support nologin noinherit;
create schema khata_admin;
revoke all on schema khata_admin from public;
create table khata_admin.staff (
 subject text primary key, email text unique not null, active boolean default false not null
);
create table khata_admin.cases (
 ticket uuid primary key default gen_random_uuid(),
 subject text not null references khata_admin.staff,
 shop uuid not null references public.shops on delete cascade,
 expires timestamptz not null, ledger boolean not null default false
);
create table khata_admin.events (
 id bigint generated always as identity primary key, at_time timestamptz default now(),
 actor text, ticket uuid, shop uuid, action text, outcome text
);
create index on khata_admin.events(actor,at_time);
create table khata_admin.notes (
 ticket uuid references khata_admin.cases on delete cascade,
 created timestamptz default now(), body text not null
);
create function khata_admin.read_case(actor_id text, mail text, ref uuid, op text, page_no integer, memo text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
 c khata_admin.cases;
 result jsonb;
 status text := 'denied';
begin
 if not exists(select 1 from khata_admin.staff where subject=actor_id and email=mail and active)
 then return null; end if;
 perform pg_advisory_xact_lock(hashtext(actor_id));
 if (select count(*) from khata_admin.events where actor=actor_id and at_time>now()-interval '1 minute') >= 30
 then return null; end if;
 if op='queue' and page_no between 0 and 1000 then
   select coalesce(jsonb_agg(r),'[]') into result from (
     select a.ticket,a.expires,a.ledger,s.shop_name from khata_admin.cases a
     join public.shops s on s.id=a.shop
     where a.subject=actor_id and a.expires>now()
     order by a.expires,a.ticket limit 25 offset page_no*25
   ) r;
   insert into khata_admin.events(actor,action,outcome) values(actor_id,'queue','ok');
   return result;
 end if;
 select * into c from khata_admin.cases where ticket=ref and subject=actor_id and expires>now() for update;
 if found and page_no between 0 and 1000 then
 begin
 if op='close' and length(trim(memo)) between 1 and 500 then
   insert into khata_admin.notes(ticket,body) values(ref,'Closed · '||trim(memo));
   update khata_admin.cases set expires=now() where ticket=ref;
   result:='{"closed":true}';
 elsif op in ('overview','note') then
   if op='note' then
     if length(trim(memo)) between 1 and 500 then
       insert into khata_admin.notes(ticket,body) values(ref,trim(memo));
     else raise exception 'Invalid note'; end if;
   end if;
   select jsonb_build_object('Shop',shop_name,'Shop ID',id,'Language',language,'Expires',c.expires,
   'Profile updated',server_updated_at,'UPI configured',exists(select from public.shop_payees where shop_id=c.shop and upi_id is not null),
   'Ledger access',c.ledger,'Notes',(select jsonb_agg(n) from (select created,body from khata_admin.notes where ticket=ref order by created desc limit 20) n))
   into result from public.shops where id=c.shop;
 elsif op='customers' and c.ledger then
   select coalesce(jsonb_agg(r),'[]') into result from
   (select id,name,right(phone,4) as ending from public.customers where shop_id=c.shop and deleted_at is null order by name,id limit 25 offset page_no*25) r;
 elsif op='entries' and c.ledger then
   select coalesce(jsonb_agg(r),'[]') into result from
   (select t.date,u.name,t.type,t.amount from public.transactions t join public.customers u on u.shop_id=t.shop_id and u.id=t.customer_id
   where t.shop_id=c.shop and t.deleted_at is null and u.deleted_at is null order by t.date desc,t.id limit 25 offset page_no*25) r;
 end if;
 if result is not null then status:='ok'; end if;
 exception when others then status:='error'; result:=null;
 end;
 end if;
 insert into khata_admin.events(actor,ticket,shop,action,outcome) values(actor_id,ref,c.shop,left(op,20),status);
 return result;
end $$;
revoke all on function khata_admin.read_case(text,text,uuid,text,integer,text) from public;
grant usage on schema khata_admin to khata_support;
grant execute on function khata_admin.read_case(text,text,uuid,text,integer,text) to khata_support;
commit;
