begin;
create schema counter;
revoke all on schema counter from public, anon, authenticated;
create table counter.settings(
 shop uuid primary key references public.shops on delete cascade,
 token text unique not null default gen_random_uuid()::text||gen_random_uuid()::text,
 enabled boolean not null default false, blocked boolean not null default false,
 maximum integer not null default 1000 check(maximum between 1 and 10000),
 rotated_at timestamptz default now(), created_at timestamptz default now()
);
create table counter.devices(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.shops on delete cascade,
 credential text not null, phone text not null, customer uuid not null,
 linked_at timestamptz default now(), last_used timestamptz default now(), revoked_at timestamptz,
 foreign key(customer,shop) references public.customers(id,shop_id) on delete cascade
);
create unique index active_device on counter.devices(shop,credential) where revoked_at is null;
create table counter.requests(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.shops on delete cascade,
 receipt text unique not null, credential text not null, network text not null,
 name text not null, phone text not null, amount integer not null check(amount between 1 and 10000),
 item text not null, requested_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 device uuid references counter.devices on delete set null,
 status text not null default 'pending' check(status in ('pending','approved','rejected','expired')),
 approved_amount integer, approved_item text, decided_at timestamptz, customer uuid,
 entry uuid unique
);
create index on counter.requests(shop,status,requested_at);
create index on counter.requests(shop,phone,amount,requested_at);
create index on counter.requests(shop,decided_at) where status='approved';
create index on counter.requests(network,requested_at);
create index on counter.requests(shop,credential,requested_at);
create table counter.events(
 id bigint generated always as identity primary key, shop uuid references public.shops on delete cascade,
 request uuid references counter.requests on delete cascade, actor uuid, action text not null,
 at_time timestamptz default now(), details jsonb default '{}'
);
alter table counter.settings enable row level security;
alter table counter.devices enable row level security;
alter table counter.requests enable row level security;
alter table counter.events enable row level security;
alter table public.transactions add column counter_request_id uuid unique references counter.requests(id) on delete set null;

-- Protect provenance even against direct writes through the existing ledger API.
create function counter.guard() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if tg_op='UPDATE' then
  if new.counter_request_id is distinct from old.counter_request_id then raise exception 'Invalid request reference'; end if;
 elsif new.counter_request_id is not null then
  if current_user<>pg_get_userbyid((select proowner from pg_catalog.pg_proc where oid='public.counter_owner(text,jsonb)'::regprocedure))
  then raise exception 'Invalid request reference'; end if;
 end if;
 return new;
end $$;
create trigger counter_guard before insert or update of counter_request_id on public.transactions
for each row execute function counter.guard();

create function counter.expire(s uuid) returns void language sql as $$
 with expired as (update counter.requests set status='expired' where shop=s and status='pending' and expires_at<=clock_timestamp() returning id)
 insert into counter.events(shop,request,action) select s,id,'expired' from expired
$$;

-- Only the Railway gateway may call this RPC. Secrets arrive as digests.
create function public.counter_guest(op text, args jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 cfg counter.settings; r counter.requests; d uuid; sid uuid;
 secret text:=args->>'receipt'; keyhash text:=args->>'credential'; net text:=args->>'network';
 mobile text:=args->>'phone'; label text:=trim(args->>'name'); note text:=trim(coalesce(args->>'item',''));
 amt int; location_name text;
begin
 if op='status' then
  select * into r from counter.requests where receipt=secret;
  if not found then return jsonb_build_object('status','missing'); end if;
  return jsonb_build_object('status',case when r.status='pending' and r.expires_at<=clock_timestamp() then 'expired' else r.status end,
    'amount',coalesce(r.approved_amount,r.amount),'requested',r.amount);
 end if;
 select * into cfg from counter.settings where token=args->>'token' for update;
 if not found or not cfg.enabled or cfg.blocked then raise exception 'Unavailable'; end if;
 sid:=cfg.shop;
 if exists(select from uk_platform.accounts where shop=sid and (paused or removed_at is not null)) then raise exception 'Unavailable'; end if;
 select shop_name into location_name from public.shops where id=sid;
 if op='info' then return jsonb_build_object('name',location_name,'maximum',cfg.maximum,'scope',sid); end if;
 if op<>'send' or coalesce(secret,'')!~'^[a-f0-9]{64}$' or coalesce(keyhash,'')!~'^[a-f0-9]{64}$'
 or coalesce(net,'')!~'^[a-f0-9]{64}$' or coalesce(mobile,'')!~'^[6-9][0-9]{9}$'
 or coalesce(length(label),0) not between 1 and 60 or length(note)>100 or coalesce(args->>'amount','')!~'^[1-9][0-9]{0,4}$'
 then raise exception 'Invalid'; end if;
 amt:=(args->>'amount')::int;
 if amt>cfg.maximum then raise exception 'Invalid'; end if;
 if exists(select from counter.requests where receipt=secret and shop=sid and credential=keyhash) then
  return public.counter_guest('status',args); end if;
 perform pg_advisory_xact_lock(hashtext(net));
 if (select count(*) from counter.requests where shop=sid and credential=keyhash and requested_at>now()-interval '1 minute')>=5
 or (select count(*) from counter.requests where shop=sid and requested_at>now()-interval '1 minute')>=120
 or (select count(*) from counter.requests where network=net and requested_at>now()-interval '1 minute')>=180
 then raise exception 'Slow down'; end if;
 update counter.devices set last_used=now() where shop=sid and credential=keyhash and phone=mobile and revoked_at is null
 returning id into d;
 insert into counter.requests(shop,receipt,credential,network,name,phone,amount,item,device)
 values(sid,secret,keyhash,net,label,mobile,amt,note,d) returning * into r;
 insert into counter.events(shop,request,action) values(sid,r.id,'submitted');
 return public.counter_guest('status',args);
end $$;
revoke all on function public.counter_guest(text,jsonb) from public,anon,authenticated;
grant execute on function public.counter_guest(text,jsonb) to service_role;

create function public.counter_owner(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 sid uuid:=(args->>'shop')::uuid; cfg counter.settings; r counter.requests;
 cid uuid; did uuid; tid uuid; rid uuid; amt int; note text; result jsonb; selected uuid[];
 today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if op in ('usage','block') then
  if not exists(select from uk_platform.owners where uid=auth.uid()) or (auth.jwt()->>'aal') is distinct from 'aal2'
   then raise exception 'Admin required'; end if;
  if op='block' then
   if coalesce(length(trim(args->>'reason')),0) not between 3 and 200 or jsonb_typeof(args->'blocked') is distinct from 'boolean' then raise exception 'Check reason'; end if;
   insert into counter.settings(shop,blocked) values(sid,(args->>'blocked')::boolean)
    on conflict(shop) do update set blocked=excluded.blocked;
  end if;
  insert into uk_platform.audit(actor,action,shop,details) values(auth.uid(),case when op='block' then 'edit' else 'detail' end,sid,(args-'shop')||jsonb_build_object('feature','Counter QR'));
  return jsonb_build_object('blocked',coalesce((select blocked from counter.settings where shop=sid),false),
   'total',(select count(*) from counter.requests where shop=sid),
   'approved',(select count(*) from counter.requests where shop=sid and status='approved'));
 end if;
 if not exists(select from public.shops where id=sid and owner_id=auth.uid()) or not public.uk_allowed() then raise exception 'Access denied'; end if;
 if op='settings' then insert into counter.settings(shop) values(sid) on conflict do nothing; end if;
 select * into cfg from counter.settings where shop=sid for update;
 if not found then
  if op='inbox' or op='history' then return jsonb_build_object('enabled',false,'rows','[]'::jsonb); end if;
  if op='devices' then return '[]'::jsonb; end if;
  raise exception 'Enable Counter QR first';
 end if;
 if exists(select from uk_platform.accounts where shop=sid and (paused or removed_at is not null)) then raise exception 'Access denied'; end if;
 if cfg.blocked then return jsonb_build_object('blocked',true,'rows','[]'::jsonb); end if;
 if op in ('settings','rotate','revoke') then
  if op='settings' then
   update counter.settings set enabled=(args->>'enabled')::boolean, maximum=(args->>'maximum')::int where shop=sid;
  elsif op='rotate' then
   update counter.settings set token=gen_random_uuid()::text||gen_random_uuid()::text,rotated_at=now() where shop=sid;
  else
   update counter.devices set revoked_at=now() where shop=sid and id=(args->>'id')::uuid and revoked_at is null;
  end if;
  insert into counter.events(shop,actor,action,details) values(sid,auth.uid(),op,args-'shop');
  return '{}'::jsonb;
 end if;
 if op='token' then return jsonb_build_object('token',cfg.token); end if;
 perform counter.expire(sid);
 if op in ('inbox','history','devices') then
  if op='devices' then return (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',c.name,'phone',d.phone,'last',d.last_used)),'[]')
    from counter.devices d join public.customers c on d.customer=c.id where d.shop=sid and d.revoked_at is null); end if;
  select coalesce(jsonb_agg(q),'[]') into result from (
   select a.id,a.name,a.phone,a.amount,a.item,a.requested_at,a.status,a.approved_amount,a.approved_item,a.decided_at,
     c.id as linked,c.name as linked_name,
     exists(select from counter.requests b where b.shop=sid and b.id<>a.id and b.phone=a.phone and b.amount=a.amount
       and b.requested_at between a.requested_at-interval '3 minutes' and a.requested_at+interval '3 minutes') as similar
   from counter.requests a left join counter.devices d on d.id=a.device and d.revoked_at is null
    left join public.customers c on c.id=d.customer and c.shop_id=sid and c.deleted_at is null
   where a.shop=sid and (a.status='pending')=(op='inbox')
   order by case when op='inbox' then a.requested_at end,a.requested_at desc,a.id
   limit case when op='history' then 50 end offset case when op='history' then greatest(0,(args->>'offset')::int) else 0 end
  ) q;
  return jsonb_build_object('enabled',cfg.enabled,'maximum',cfg.maximum,'rows',result,
   'daily',(select jsonb_build_object('count',count(*),'total',coalesce(sum(approved_amount),0)) from counter.requests
   where shop=sid and status='approved' and decided_at>=today::timestamp at time zone 'Asia/Kolkata'));
 end if;
 if op not in ('reject','approve','bulk') or op is null then raise exception 'Invalid'; end if;
 if op='bulk' then
  selected:=array(select value::uuid from jsonb_array_elements_text(args->'ids'));
  if cardinality(selected) not between 1 and 100 then raise exception 'Select 1 to 100'; end if;
 else selected:=array[(args->>'id')::uuid]; end if;
 foreach rid in array selected loop
  select * into strict r from counter.requests where id=rid and shop=sid for update;
  if r.status='approved' and op in ('approve','bulk') or r.status='rejected' and op='reject' then continue; end if;
  if r.status<>'pending' or r.expires_at<=clock_timestamp() then raise exception 'Request closed'; end if;
  if op='reject' then
   update counter.requests set status='rejected',decided_at=clock_timestamp() where id=rid;
  else
   amt:=case when op='bulk' then r.amount else coalesce((args->>'amount')::int,r.amount) end;
   note:=case when op='bulk' then r.item else coalesce(args->>'item',r.item) end;
   if amt not between 1 and cfg.maximum or length(note)>100 then raise exception 'Check amount or item'; end if;
   select d.customer into cid from counter.devices d join public.customers c on c.id=d.customer
    where d.shop=sid and d.id=r.device and d.revoked_at is null and d.phone=r.phone and d.credential=r.credential and c.deleted_at is null;
   if cid is null then
    if op='bulk' or args->>'link' is null then raise exception 'Link first'; end if;
    if args->>'link'='new' then
     cid:=gen_random_uuid();
     insert into public.customers(id,shop_id,name,phone) values(cid,sid,r.name,r.phone);
    else cid:=(args->>'link')::uuid; end if;
    update counter.devices set revoked_at=now() where shop=sid and credential=r.credential and revoked_at is null;
    insert into counter.devices(shop,credential,customer,phone) values(sid,r.credential,cid,r.phone) returning id into did;
    insert into counter.events(shop,request,actor,action,details) values(sid,rid,auth.uid(),'linked',jsonb_build_object('customer',cid,'device',did));
   end if;
   perform 1 from public.customers where shop_id=sid and id=cid and deleted_at is null for update;
   if not found then raise exception 'Invalid customer'; end if;
   tid:=gen_random_uuid();
   insert into public.transactions(id,shop_id,customer_id,type,amount,note,date,counter_request_id)
    values(tid,sid,cid,'gave',amt,note,(r.requested_at at time zone 'Asia/Kolkata')::date,rid);
   update counter.requests set status='approved',approved_amount=amt,approved_item=note,customer=cid,entry=tid,decided_at=clock_timestamp() where id=rid;
   if amt<>r.amount or note<>r.item then
    insert into counter.events(shop,request,actor,action,details) values(sid,rid,auth.uid(),'edited',jsonb_build_object('amount',amt,'item',note));
   end if;
  end if;
  insert into counter.events(shop,request,actor,action) values(sid,rid,auth.uid(),op);
 end loop;
 return '{}'::jsonb;
end $$;
revoke all on function public.counter_owner(text,jsonb) from public,anon;
grant execute on function public.counter_owner(text,jsonb) to authenticated;
commit;
