-- V9.1 开放 6 种新宠物领养（2026-12-23 林伟航决定）
--   动物：fox 狐狸、penguin 企鹅、owl 猫头鹰
--   机器人：mechdino 机械恐龙、mechcrab 机械蟹、orb 球形机器人
-- 无人机照旧不能领养（种类限制里留着，以免旧资料出错）。不动任何现有宠物、奖励、技能。
begin;

alter table public.pets drop constraint if exists pets_species_check;
alter table public.pets add constraint pets_species_check check (species = any (array[
  'dog', 'cat', 'rabbit', 'fox', 'penguin', 'owl',
  'robot', 'mechdog', 'tank', 'drone', 'mecha', 'mechdino', 'mechcrab', 'orb']));

CREATE OR REPLACE FUNCTION public.pet_is_bot(p_species text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select p_species in ('robot', 'mechdog', 'tank', 'drone', 'mecha', 'mechdino', 'mechcrab', 'orb');
$function$;

CREATE OR REPLACE FUNCTION public.pet_adopt(p_species text, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if p_species not in ('dog', 'cat', 'rabbit', 'fox', 'penguin', 'owl', 'robot', 'mechdog', 'tank', 'mecha', 'mechdino', 'mechcrab', 'orb') then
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
end $function$;

commit;

select '可以领养的种类' as what, '13（不含无人机）' as n
union all select '机械恐龙算机器人', public.pet_is_bot('mechdino')::text
union all select '狐狸算动物', (not public.pet_is_bot('fox'))::text
union all select '现有宠物数量（不应该变）', count(*)::text from public.pets;
