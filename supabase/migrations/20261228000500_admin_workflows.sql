begin;

-- Keep assignments on rename. Payment rows retain the historical plan name.
alter table uk_platform.plans add column enabled boolean not null default true;
alter table uk_platform.accounts drop constraint accounts_plan_fkey,
  add constraint accounts_plan_fkey foreign key(plan) references uk_platform.plans(name) on update cascade;

-- A sync timestamp is evidence of a change, not a login. Include tombstones.
create or replace view uk_platform.directory as
select d.*,changes.last_change,
  (not d.paused and greatest(d.seen,changes.last_change,d.created_at)<now()-interval '30 days') inactive
from uk_platform.all_shops d
cross join lateral (
  select greatest(
    (select max(c.server_updated_at) from public.customers c where c.shop_id=d.id),
    (select max(t.server_updated_at) from public.transactions t where t.shop_id=d.id)
  ) last_change
) changes
where not exists(select from uk_platform.accounts a where a.shop=d.id and a.removed_at is not null);


create or replace function public.uk_reports(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  who uuid:=auth.uid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  result jsonb;
  sid uuid;
  skip integer;
  term text;
begin
  if not exists(select from uk_platform.owners where uid=who) then raise exception 'Platform owner access required'; end if;
  if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Authenticator verification required'; end if;
  sid:=(args->>'id')::uuid;
  skip:=greatest(0,coalesce((args->>'page')::int,0))*30;
  term:=lower(trim(coalesce(args->>'search','')));
  case op
  when 'overview' then
    select jsonb_build_object(
      'inactive',count(*) filter(where inactive),
      'due',count(*) filter(where paid_until between today and today+6),
      'expired',count(*) filter(where paid_until<today),
      'months',(select jsonb_agg(jsonb_build_object('label',to_char(m,'Mon YYYY'),'value',coalesce(total,0)) order by m)
        from generate_series(date_trunc('month',today::timestamp)-interval '5 months',date_trunc('month',today::timestamp),interval '1 month') m
        left join (select date_trunc('month',recorded at time zone 'Asia/Kolkata') as period,sum(amount) total
          from uk_platform.payments group by 1) p on p.period=m)
    ) into result from uk_platform.directory;
  when 'renewals' then
    select coalesce(jsonb_agg(r),'[]') into result from (
      select * from uk_platform.directory
      where (case when args->>'filter'='Expired' then paid_until<today else paid_until between today and today+6 end)
        and strpos(lower(concat_ws(' ',shop_name,owner_name,email,phone)),term)>0
      order by case when paid_until<today then -1 else 1 end*(paid_until-today),id limit 31 offset skip
    ) r;
  when 'payments' then
    select coalesce(jsonb_agg(r),'[]') into result from (
      select p.*,s.shop_name from uk_platform.payments p left join public.shops s on s.id=p.shop
      where (sid is null or p.shop=sid)
        and strpos(lower(concat_ws(' ',s.shop_name,p.reference,p.plan,p.coupon)),term)>0
      order by p.recorded desc,p.reference limit 31 offset skip
    ) r;
  when 'activity' then
    select coalesce(jsonb_agg(r),'[]') into result from (
      select a.*,s.shop_name,u.email from uk_platform.audit a left join public.shops s on s.id=a.shop
      left join auth.users u on u.id=a.actor
      where (sid is null or a.shop=sid)
        and (args->>'before' is null or a.id < (args->>'before')::bigint)
        and case coalesce(args->>'filter','Important')
          when 'Important' then a.action in ('ledger','pause','reactivate','remove','restore','edit','add','payment',
            'plan','update_plan','deactivate_plan','activate_plan','coupon','toggle','Owner provisioned')
          when 'All' then true
          when 'Views' then a.action in ('dashboard','overview','shops','removed','renewals','plans',
            'payments','activity','coupons','detail')
          else a.action=args->>'filter' end
        and strpos(lower(concat_ws(' ',a.action,s.shop_name,u.email,a.details->>'reason',a.details->>'reference')),term)>0
      order by a.id desc limit 31
    ) r;
  else raise exception 'Unknown report';
  end case;
  insert into uk_platform.audit(actor,action,shop,details)
    values(who,op,sid,jsonb_build_object('page',skip/30,'filter',left(args->>'filter',40)));
  return result;
end $$;

create or replace function public.uk_admin(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 who uuid:=auth.uid(); sid uuid; title text; removed timestamptz;
 result jsonb; skip integer;
 tier text:=btrim(args->>'plan'); previous_name text:=btrim(args->>'previous');
 available boolean;
begin
 if not exists(select from uk_platform.owners where uid=who) then raise exception 'Platform owner access required'; end if;
 if op='identify' then return uk_platform.uk_admin(op,args); end if;
 if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Authenticator verification required'; end if;

 if op='plans' then
   select jsonb_agg(r order by price,name) into result from (
     select p.*,count(d.id) shops from uk_platform.plans p
     left join uk_platform.directory d on d.plan=p.name group by p.name
   ) r;
   insert into uk_platform.audit(actor,action,details) values(who,op,'{}');
   return result;
 end if;
 if op in ('plan','update_plan','deactivate_plan','activate_plan') then
   if lower(tier)='free' or lower(previous_name)='free' or coalesce(length(tier),0) not between 1 and 40 then
     raise exception 'Choose a valid plan name. Free is the default plan.';
   end if;
   case op
   when 'plan' then
     insert into uk_platform.plans(name,price) values(tier,(args->>'price')::numeric);
   when 'update_plan' then
     update uk_platform.plans set name=tier,price=(args->>'price')::numeric where name=previous_name;
   else
     update uk_platform.plans set enabled=(op='activate_plan') where name=tier;
   end case;
   if not found then raise exception 'Plan unavailable. Refresh plans.'; end if;
   insert into uk_platform.audit(actor,action,details) values(who,op,jsonb_strip_nulls(jsonb_build_object(
     'plan',tier,'previous',previous_name,'price',args->>'price')));
   return jsonb_build_object('plan',tier);
 end if;
 if op='shops' and args->>'filter'='Inactive' then
   skip:=greatest(0,coalesce((args->>'page')::integer,0))*30;
   select coalesce(jsonb_agg(r),'[]') into result from (
     select * from uk_platform.directory where inactive
       and strpos(lower(concat_ws(' ',shop_name,owner_name,email,phone,id)),lower(trim(coalesce(args->>'search',''))))>0
     order by created_at desc,id limit 31 offset skip
   ) r;
   insert into uk_platform.audit(actor,action,details) values(who,op,jsonb_build_object('filter','Inactive'));
   return result;
 end if;
 if op='removed' then
   skip:=greatest(0,coalesce((args->>'page')::integer,0))*30;
   select coalesce(jsonb_agg(r),'[]') into result from (
     select d.*,a.removed_at from uk_platform.all_shops d join uk_platform.accounts a on a.shop=d.id
     where a.removed_at is not null and strpos(lower(concat_ws(' ',d.shop_name,d.owner_name,d.email,d.phone)),lower(trim(coalesce(args->>'search',''))))>0
     order by a.removed_at desc,d.id limit 31 offset skip
   ) r;
   insert into uk_platform.audit(actor,action,details) values(who,op,jsonb_build_object('page',skip/30));
   return result;
 end if;
 if op in ('remove','restore','edit','pause','reactivate','detail','ledger','payment') then
   sid:=(args->>'id')::uuid;
   select shop_name into title from public.shops where id=sid for update;
   if not found then raise exception 'Shop unavailable'; end if;
   select removed_at into removed from uk_platform.accounts where shop=sid;
   if removed is not null and op<>'restore' then raise exception 'Restore this shop first'; end if;
   if op in ('pause','remove','reactivate','restore') then
     if jsonb_typeof(args->'reason') is distinct from 'string' or (args->>'reason') !~ '[^[:space:]]'
        or length(args->>'reason')>200 then raise exception 'Enter a reason of up to 200 characters'; end if;
     if op in ('pause','remove') and (jsonb_typeof(args->'confirm') is distinct from 'string'
        or trim(args->>'confirm') is distinct from trim(title)) then raise exception 'Enter the exact shop name'; end if;
   end if;
   if op in ('remove','restore') then
     if op='remove' then
       insert into uk_platform.accounts(shop,paused,removed_at) values(sid,true,now())
         on conflict(shop) do update set paused=true,removed_at=now();
     else
       if removed is null then raise exception 'Shop is already in the directory'; end if;
       update uk_platform.accounts set removed_at=null,paused=true where shop=sid;
     end if;
     insert into uk_platform.audit(actor,action,shop,details) values(who,op,sid,jsonb_build_object('reason',trim(args->>'reason'),'name',title));
     return jsonb_build_object('id',sid);
   end if;
 end if;
 if op in ('edit','add','payment') then
   select enabled into available from uk_platform.plans where name=tier for share;
   if not found or (not available and not (op='edit' and exists(
       select from uk_platform.accounts where shop=sid and plan=tier))) then
     raise exception 'Choose an active plan';
   end if;
 end if;
 return uk_platform.uk_admin(op,args);
end $$;

commit;
