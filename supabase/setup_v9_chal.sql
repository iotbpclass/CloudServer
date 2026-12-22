-- V9-4 代码侦探、接线挑战 = 帮宠物除错
-- 2026-12-23 林伟航决定（设计见项目文件 claude/宠物系统V9设计.md）：
--   过关 = 教会 / 帮宠物复习「那一周」的技能（跟每日 3 题、当堂问答是同一个技能，不会多出新技能）。
--   做错、看线索不会让宠物学歪（侦探、接线本来就是一直试到对为止）。能量、经验照旧。
--   复习案（没上新课那周的复习题）也一样。体验班照旧，不记技能。
-- 要先跑过 setup_v9_skills.sql。
begin;

create or replace function public.chal_pay(me jsonb, r public.chal_runs, p_full boolean, p_title text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  b int := case when p_full then 20 else 10 end;
  x int := case when p_full then 1 else 0 end;
  icon text := case when r.kind = 'det' then '🕵️ 破案' else '🔌 接线' end;
  sk text;
begin
  update public.chal_runs set done = true, done_at = now(), bones = b, xp = x where id = r.id;
  perform public.pet_give_internal((me->>'sid')::uuid, (me->>'did')::uuid,
          icon || '：' || r.week || ' ' || p_title || (case when p_full then '（一次就过）' else '' end), b, x, 0, null, false);
  perform public.pet_discharge_internal((me->>'sid')::uuid, (me->>'did')::uuid, icon || '过关');   -- 住院的宠物接回家
  -- V9：过关 = 教会 / 帮宠物复习那一周的技能（体验班没有技能，回传 none）
  sk := public.skill_hit((me->>'sid')::uuid, r.level, r.week, true);
  return jsonb_build_object('bones', b, 'xp', x, 'full', p_full,
                            'skill', jsonb_build_object('res', sk, 'topic', public.skill_topic(r.level, r.week)));
end $$;

create or replace function public._rev_pay(me jsonb, rr public.chal_review, p_full boolean, p_title text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare b int := case when p_full and rr.bad then 15 else 10 end;
        icon text := case when rr.kind = 'det' then '🔁🕵️ 复习破案' else '🔁🔌 复习接线' end;
        sk text;
begin
  update public.chal_review set done = true, done_at = now(), bones = b where id = rr.id;
  perform public.pet_give_internal((me->>'sid')::uuid, null::uuid,
          icon || '：' || rr.week || ' ' || coalesce(p_title, '') || (case when b = 15 then '（以前错过，这次一次就对）' else '' end), b, 0, 0, null, false);
  perform public.pet_discharge_internal((me->>'sid')::uuid, null::uuid, icon || '过关');
  sk := public.skill_hit((me->>'sid')::uuid, rr.level, rr.week, true);
  return jsonb_build_object('bones', b, 'xp', 0, 'full', p_full,
                            'skill', jsonb_build_object('res', sk, 'topic', public.skill_topic(rr.level, rr.week)));
end $$;

revoke all on function public.chal_pay(jsonb, public.chal_runs, boolean, text) from public, anon, authenticated;
revoke all on function public._rev_pay(jsonb, public.chal_review, boolean, text) from public, anon, authenticated;

commit;

select 'chal_pay records skills' as what, (position('skill_hit' in pg_get_functiondef('public.chal_pay(jsonb, public.chal_runs, boolean, text)'::regprocedure)) > 0)::text as n
union all select '_rev_pay records skills', (position('skill_hit' in pg_get_functiondef('public._rev_pay(jsonb, public.chal_review, boolean, text)'::regprocedure)) > 0)::text
union all select 'students can call chal_pay', has_function_privilege('authenticated', 'public.chal_pay(jsonb, public.chal_runs, boolean, text)', 'execute')::text;
