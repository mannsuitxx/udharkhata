begin;
create index if not exists audit_shop_recent on uk_platform.audit(shop,id desc);
create index if not exists payments_recent on uk_platform.payments(recorded desc,reference);

create function public.uk_reports(op text, args jsonb default '{}') returns jsonb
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
        and (coalesce(args->>'filter','All')='All' or a.action=args->>'filter')
        and strpos(lower(concat_ws(' ',a.action,s.shop_name,u.email,a.details->>'reason',a.details->>'reference')),term)>0
      order by a.id desc limit 31
    ) r;
  else raise exception 'Unknown report';
  end case;
  insert into uk_platform.audit(actor,action,shop,details)
    values(who,op,sid,jsonb_build_object('page',skip/30,'filter',left(args->>'filter',40)));
  return result;
end $$;
revoke all on function public.uk_reports(text,jsonb) from public,anon;
grant execute on function public.uk_reports(text,jsonb) to authenticated;
commit;
