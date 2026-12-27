begin;
create schema uk_platform;
revoke all on schema uk_platform from public,anon,authenticated;
create table uk_platform.owners(uid uuid primary key references auth.users on delete cascade);
create table uk_platform.plans(name text primary key check(length(name) between 1 and 40), price numeric(12,2) not null check(price>=0));
insert into uk_platform.plans values('Free',0);
create table uk_platform.accounts(
 shop uuid primary key references public.shops on delete cascade,
 paused boolean not null default false, phone text check(phone ~ '^[0-9+ -]{7,18}$'),
 plan text not null default 'Free' references uk_platform.plans, seen timestamptz);
create table uk_platform.coupons(
 code text primary key check(code ~ '^[A-Z0-9]{3,20}$'), discount int not null check(discount between 1 and 100),
 valid_until date not null, max_uses int not null check(max_uses>0), enabled boolean not null default true);
create table uk_platform.payments(
 reference text primary key check(length(reference) between 3 and 100), shop uuid not null, plan text not null,
 coupon text references uk_platform.coupons, amount numeric(12,2) not null check(amount>=0),
 recorded timestamptz not null default now(), through_date date not null);
create index on uk_platform.payments(shop,through_date);
create table uk_platform.audit(
 id bigint generated always as identity primary key, actor uuid not null, action text not null,
 shop uuid, at_time timestamptz default now(), details jsonb not null);
create function public.uk_allowed() returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select not exists(select from uk_platform.accounts a join public.shops s on s.id=a.shop
 where s.owner_id=auth.uid() and a.paused)
$$;
create function public.uk_access() returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare sid uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select id into sid from public.shops where owner_id=auth.uid();
 if not public.uk_allowed() then return jsonb_build_object('allowed',false,'owner',auth.uid()); end if;
 if sid is not null then
 insert into uk_platform.accounts(shop,seen) values(sid,now())
 on conflict(shop) do update set seen=now() where uk_platform.accounts.seen is null or uk_platform.accounts.seen<now()-interval '5 minutes';
 end if;
 return jsonb_build_object('allowed',true,'owner',auth.uid());
end $$;
create policy uk_access on public.shops as restrictive for all to authenticated using ((select public.uk_allowed())) with check ((select public.uk_allowed()));
create policy uk_access on public.customers as restrictive for all to authenticated using ((select public.uk_allowed())) with check ((select public.uk_allowed()));
create policy uk_access on public.transactions as restrictive for all to authenticated using ((select public.uk_allowed())) with check ((select public.uk_allowed()));
create policy uk_access on public.shop_payees as restrictive for all to authenticated using ((select public.uk_allowed())) with check ((select public.uk_allowed()));

create view uk_platform.directory as
 select s.id,s.shop_name,s.owner_name,u.email,coalesce(a.phone,nullif(u.phone,'')) phone,
 s.created_at,a.seen,coalesce(a.paused,false) paused,coalesce(a.plan,'Free') plan,
 (select max(through_date) from uk_platform.payments p where p.shop=s.id and p.amount>0) paid_until
 from public.shops s join auth.users u on u.id=s.owner_id left join uk_platform.accounts a on a.shop=s.id;

create function public.uk_admin(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 who uuid:=auth.uid(); sid uuid; target uuid; result jsonb; skip int;
 title text:=btrim(args->>'name'); person text:=btrim(args->>'owner');
 tier text:=btrim(args->>'plan'); promo text:=nullif(upper(btrim(args->>'code')),'');
 cost numeric; cp uk_platform.coupons; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if not exists(select from uk_platform.owners where uid=who) then raise exception 'Platform owner access required'; end if;
 if op='identify' then
   insert into uk_platform.audit(actor,action,details) values(who,'Sign-in started','{}');
   return to_jsonb(true);
 end if;
 if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Authenticator verification required'; end if;
 sid:=(args->>'id')::uuid;
 skip:=greatest(0,coalesce((args->>'page')::int,0))*30;
 if sid is not null then
   perform 1 from public.shops where id=sid for update;
   if not found then raise exception 'Shop unavailable'; end if;
 end if;
 if op in ('edit','pause','reactivate','detail','ledger','payment') and sid is null then raise exception 'Choose a shop'; end if;
 case op
 when 'dashboard' then
   select jsonb_build_object('Total',count(*),'New',count(*) filter(where created_at>=now()-interval '30 days'),
    'Active',count(*) filter(where not paused),'Paused',count(*) filter(where paused),
    'Paid',count(*) filter(where paid_until>=today),'Revenue',coalesce((select sum(amount) from uk_platform.payments),0))
   into result from uk_platform.directory;
 when 'shops' then
   select coalesce(jsonb_agg(r),'[]') into result from (select * from uk_platform.directory
    where strpos(lower(concat_ws(' ',shop_name,owner_name,email,phone,id)),lower(coalesce(args->>'search','')))>0
    and case args->>'filter' when 'Active' then not paused when 'Paused' then paused when 'Paid' then paid_until>=today
    when 'New' then created_at>=now()-interval '30 days' else true end
    order by created_at desc,id limit 31 offset skip) r;
 when 'detail' then
   select to_jsonb(d)||jsonb_build_object('customers',(select count(*) from public.customers where shop_id=sid and deleted_at is null),
    'given',coalesce(sum(t.amount) filter(where t.type='gave'),0),'collected',coalesce(sum(t.amount) filter(where t.type='received'),0))
   into result from uk_platform.directory d left join public.customers c on c.shop_id=d.id and c.deleted_at is null
   left join public.transactions t on t.customer_id=c.id and t.shop_id=d.id and t.deleted_at is null where d.id=sid group by d;
 when 'ledger' then
   select coalesce(jsonb_agg(r),'[]') into result from (select c.name,t.date,t.type,t.amount,t.note from public.transactions t
   join public.customers c on c.id=t.customer_id and c.shop_id=t.shop_id where t.shop_id=sid and c.deleted_at is null and t.deleted_at is null
   order by t.date desc,t.id limit 31 offset skip) r;
 when 'add','edit' then
   if coalesce(length(title),0) not between 1 and 100 or coalesce(length(person),0) not between 1 and 100 then raise exception 'Enter a shop and owner name'; end if;
   if op='add' then
    select id into target from auth.users where lower(email)=lower(trim(args->>'email')) and email_confirmed_at is not null and deleted_at is null;
    if target is null then raise exception 'Owner must sign in and verify their email first'; end if;
    insert into public.shops(owner_id,shop_name,owner_name) values(target,title,person) returning id into sid;
   else
    update public.shops set shop_name=title,owner_name=person,updated_at=greatest(now(),updated_at+interval '1 millisecond') where id=sid;
    if not found then raise exception 'Shop changed. Try again'; end if;
   end if;
   insert into uk_platform.accounts(shop,phone,plan) values(sid,nullif(trim(args->>'phone'),''),tier)
   on conflict(shop) do update set phone=excluded.phone,plan=excluded.plan;
 when 'pause','reactivate' then
   if coalesce(length(trim(args->>'reason')),0) not between 1 and 200 then raise exception 'Enter a reason'; end if;
   insert into uk_platform.accounts(shop,paused) values(sid,op='pause') on conflict(shop) do update set paused=excluded.paused;
 when 'plans' then select jsonb_agg(p order by price,name) into result from uk_platform.plans p;
 when 'plan' then
   if lower(tier)='free' then raise exception 'Free plan is reserved'; end if;
   insert into uk_platform.plans values(tier,(args->>'price')::numeric) on conflict(name) do update set price=excluded.price;
 when 'coupon' then
   if (args->>'until')::date<today then raise exception 'Choose a future date'; end if;
   insert into uk_platform.coupons(code,discount,valid_until,max_uses) values(promo,(args->>'discount')::int,(args->>'until')::date,(args->>'limit')::int);
 when 'toggle' then
   update uk_platform.coupons set enabled=not enabled where code=promo;
   if not found then raise exception 'Unknown coupon'; end if;
 when 'coupons' then
   select coalesce(jsonb_agg(r),'[]') into result from (select c.*,(select count(*) from uk_platform.payments where coupon=c.code) uses
   from uk_platform.coupons c order by code limit 31 offset skip) r;
 when 'payment' then
   select price into cost from uk_platform.plans where name=tier for share;
   if cost is null or cost<=0 then raise exception 'Select a paid plan'; end if;
   if promo is not null then
     select * into cp from uk_platform.coupons where code=promo for update;
     if not found or not cp.enabled or cp.valid_until<today or (select count(*) from uk_platform.payments where coupon=promo)>=cp.max_uses then raise exception 'Coupon unavailable'; end if;
     cost:=round(cost*(100-cp.discount)/100,2);
   end if;
   if cost is distinct from (args->>'amount')::numeric then raise exception 'Expected INR % after discount',cost; end if;
   if (args->>'until')::date<today then raise exception 'Invalid paid-through date'; end if;
   insert into uk_platform.payments(reference,shop,plan,coupon,amount,through_date)
   values(trim(args->>'reference'),sid,tier,promo,cost,(args->>'until')::date);
   insert into uk_platform.accounts(shop,plan) values(sid,tier) on conflict(shop) do update set plan=excluded.plan;
 when 'payments' then
   select coalesce(jsonb_agg(r),'[]') into result from (select p.*,s.shop_name from uk_platform.payments p left join public.shops s on s.id=p.shop
    order by recorded desc,reference limit 31 offset skip) r;
 when 'activity' then
   select coalesce(jsonb_agg(r),'[]') into result from (select a.*,s.shop_name,u.email from uk_platform.audit a left join public.shops s on s.id=a.shop
    left join auth.users u on u.id=a.actor order by a.id desc limit 31 offset skip) r;
 when 'login','logout' then result:='true';
 else raise exception 'Unknown action';
 end case;
 insert into uk_platform.audit(actor,action,shop,details) values(who,op,sid,args-'search'-'phone'-'email');
 return coalesce(result,jsonb_build_object('id',sid));
end $$;
revoke all on all tables in schema uk_platform from public,anon,authenticated;
revoke all on function public.uk_allowed(),public.uk_access(),public.uk_admin(text,jsonb) from public,anon;
grant execute on function public.uk_allowed(),public.uk_access(),public.uk_admin(text,jsonb) to authenticated;
commit;
