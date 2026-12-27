begin;
alter table uk_platform.accounts add column removed_at timestamptz;
alter table uk_platform.accounts add constraint removed_shops_paused check(removed_at is null or paused);
alter view uk_platform.directory rename to all_shops;
create view uk_platform.directory as select d.* from uk_platform.all_shops d
 where not exists(select from uk_platform.accounts a where a.shop=d.id and a.removed_at is not null);
revoke all on uk_platform.directory from public,anon,authenticated;

alter function public.uk_admin(text,jsonb) set schema uk_platform;
revoke all on function uk_platform.uk_admin(text,jsonb) from public,anon,authenticated;
create function public.uk_admin(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 who uuid:=auth.uid(); sid uuid; title text; removed timestamptz;
 result jsonb; skip integer;
begin
 if not exists(select from uk_platform.owners where uid=who) then raise exception 'Platform owner access required'; end if;
 if op='identify' then return uk_platform.uk_admin(op,args); end if;
 if (auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Authenticator verification required'; end if;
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
   if op in ('remove','restore') then
     if coalesce(length(trim(args->>'reason')),0) not between 1 and 200 then raise exception 'Enter a reason'; end if;
     if op='remove' then
       if trim(args->>'confirm') is distinct from trim(title) then raise exception 'Enter the exact shop name'; end if;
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
 return uk_platform.uk_admin(op,args);
end $$;
revoke all on function public.uk_admin(text,jsonb) from public,anon;
grant execute on function public.uk_admin(text,jsonb) to authenticated;
commit;
