-- V8.5.8 删除小工具腰带（toolbelt）＋ 装甲面罩（armor）
-- 2026-12-22 林伟航决定：两件都删；「第一件作品带回家」不再送任何奖励。
-- 已经有的：穿着的脱掉、拥有的收走（不退能量）。reward_log 旧记录保留不动。
begin;

create temp table _gone as select id, nm from public.pet_items where id in ('toolbelt', 'armor');

update public.pets
   set wear  = case when wear->>'neck' = 'toolbelt' then wear - 'neck' else wear end
             - (case when wear->>'face' = 'armor' then 'face' else '' end),
       owned = array_remove(array_remove(owned, 'toolbelt'), 'armor')
 where wear->>'neck' = 'toolbelt' or wear->>'face' = 'armor'
    or 'toolbelt' = any(owned) or 'armor' = any(owned);

-- 带回家不再送腰带（trigger 留着，函数改成什么都不做）
create or replace function public.takehome_pet_reward() returns trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  return null;
end $$;

delete from public.pet_items where id in ('toolbelt', 'armor');

commit;

select 'deleted' as what, (select count(*) from _gone)::text || '：' || coalesce((select string_agg(nm, '、') from _gone), '') as n
union all select 'still owned/worn', count(*)::text from public.pets
  where wear->>'neck' = 'toolbelt' or wear->>'face' = 'armor' or 'toolbelt' = any(owned) or 'armor' = any(owned)
union all select 'items left', count(*)::text from public.pet_items where id in ('toolbelt', 'armor');
