-- V8.5.7 删除舞狮头（lion）＋ 无人机（drone）不能再领养
-- 2026-12-22 林伟航决定：舞狮头哪种宠物戴都不合适，删掉；无人机没有一件装备合适，删掉。
-- 已经有的：舞狮头穿着的脱掉、拥有的收走（不退）；现有的无人机宠物改成小机器人（同是机器人系，装备照样能穿）。
begin;

create temp table _gone as select id, nm from public.pet_items where id = 'lion';

update public.pets
   set wear  = case when wear->>'hat' = 'lion' then wear - 'hat' else wear end,
       owned = array_remove(owned, 'lion')
 where wear->>'hat' = 'lion' or 'lion' = any(owned);

delete from public.pet_items where id = 'lion';

create temp table _drones as select id, name from public.pets where species = 'drone';
update public.pets set species = 'robot' where species = 'drone';

create or replace function public.pet_adopt(p_species text, p_name text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  p public.pets;
  pend public.pet_pending;
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 12);
  total int;
  e jsonb;
  it text;
begin
  select * into me from public.me_player();
  if me.o_kind is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  if (public.my_pet_row()).id is not null then
    return jsonb_build_object('ok', false, 'error', '你已经有宠物了。');
  end if;
  if p_species not in ('dog', 'cat', 'rabbit', 'robot', 'mechdog', 'tank', 'mecha') then
    return jsonb_build_object('ok', false, 'error', '没有这种宠物');
  end if;
  if nm = '' then return jsonb_build_object('ok', false, 'error', '帮它取一个名字吧！'); end if;
  select coalesce(sum(stars), 0) into total from public.game_stars
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  insert into public.pets (student_id, demo_member_id, species, name, hp, bones, xp)
  values (me.o_student, me.o_demo, p_species, nm, 100, total * 10, total) returning * into p;
  perform public.pet_log_internal(p.id, '🐾 领养了 ' || nm || '！'
          || case when total > 0 then '之前拿的 ' || total || ' 颗星换成 ' || total * 10 || ' ⚡ 送你' else '' end);
  select * into pend from public.pet_pending
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  if pend.id is not null then
    perform public.pet_merge_pending_internal(p.id, pend.id);
  end if;
  perform public.pet_grow_internal(p.id, 0);
  select * into p from public.pets where id = p.id;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $$;

commit;

select 'lion deleted' as what, (select count(*) from _gone)::text as n
union all select 'lion still owned/worn', count(*)::text from public.pets where wear->>'hat' = 'lion' or 'lion' = any(owned)
union all select 'drones changed to robot', (select count(*) from _drones)::text || coalesce('：' || (select string_agg(name, '、') from _drones), '')
union all select 'drones left', count(*)::text from public.pets where species = 'drone';
