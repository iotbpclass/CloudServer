-- V9.2 老师看全班宠物记得多少（V9 第 2 阶段第 2 项）
-- 只读：不改任何资料、奖励、技能。只有老师能叫。
-- 要先跑过 setup_v9_skills.sql。
begin;

create or replace function public.teacher_pet_skills(p_class uuid) returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $$
declare
  c public.classes;
  mx int;
  wk jsonb;
  st jsonb;
begin
  if not coalesce(public.is_teacher(), false) then return jsonb_build_object('ok', false, 'error', '只有老师能看'); end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  mx := greatest(1, least(36, coalesce(public.week_no(c.week), 1)));

  -- 上过的周（跳过停用的周）+ 每周全班状态
  select coalesce(jsonb_agg(jsonb_build_object(
           'week', w, 'topic', public.skill_topic(c.level, w),
           'ok',   (select count(*) from public.pet_skills k join public.students s on s.id = k.student_id
                     where s.class_id = c.id and s.left_at is null and k.level = c.level and k.week = w and public.skill_state(k.due) = 'ok'),
           'soon', (select count(*) from public.pet_skills k join public.students s on s.id = k.student_id
                     where s.class_id = c.id and s.left_at is null and k.level = c.level and k.week = w and public.skill_state(k.due) = 'soon'),
           'gone', (select count(*) from public.pet_skills k join public.students s on s.id = k.student_id
                     where s.class_id = c.id and s.left_at is null and k.level = c.level and k.week = w and public.skill_state(k.due) = 'gone'))
         order by n), '[]'::jsonb)
    into wk
    from (select n, 'W' || n as w from generate_series(1, mx) n
           where not (('W' || n) = any (public._class_off(c.id)))) x;

  -- 每个学生：宠物、学会几个、每周状态
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name,
           'pet', case when p.id is null then null else jsonb_build_object('name', p.name, 'species', p.species, 'stage', public.pet_stage_for(p)) end,
           'learned', (select count(*) from public.pet_skills k where k.student_id = s.id),
           'cells', (select coalesce(jsonb_object_agg(k.week, public.skill_state(k.due)), '{}'::jsonb)
                       from public.pet_skills k where k.student_id = s.id and k.level = c.level))
         order by s.name), '[]'::jsonb)
    into st
    from public.students s
    left join public.pets p on p.student_id = s.id
   where s.class_id = c.id and s.left_at is null;

  return jsonb_build_object('ok', true, 'class', c.name, 'level', c.level, 'week', c.week, 'weeks', wk, 'students', st);
end $$;

revoke all on function public.teacher_pet_skills(uuid) from public, anon;
grant execute on function public.teacher_pet_skills(uuid) to authenticated;

commit;

select 'teacher_pet_skills 建好了' as what,
       (to_regprocedure('public.teacher_pet_skills(uuid)') is not null)::text as n;
