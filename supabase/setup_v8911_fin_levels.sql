-- =================================================================
-- 自动工程实作课 · 成品化日可以只给某些 Level（2026-12-23）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- 设定存在 app_settings.finishing_plan：
--   { "2027": { "days": [...], "levels": { "2027-01-30": ["L1"] }, ... } }
--   levels 里没写的日期 = 全部 Level 都做（跟以前一样）
--
-- 只改两个函数里「挑成品化日」那一行，其他原封不动（找不到那一行就停下来，不会乱改）：
--   1) _class_plan_base：排课。只给 L1 的那天，L2 / 快车道的班照常上课，课程编号不往后推
--   2) _take_rounds：带回家的轮次。只给 L1 的那天不会变成其他 Level 学生的一轮
-- =================================================================
do $outer$
declare
  src text;
  old_a text := $q$date_trunc('week', f::date) = date_trunc('week', r.dd)) then kind := 'fin';$q$;
  new_a text := $q$date_trunc('week', f::date) = date_trunc('week', r.dd)
                       and (not (coalesce(y.value->'levels', '{}'::jsonb) ? f) or coalesce(y.value->'levels'->f, '[]'::jsonb) ? c.level)) then kind := 'fin';$q$;
  old_b text := $q$select array_agg(d::date order by d::date) into days from jsonb_array_elements_text(fp->yr->'days') d;$q$;
  new_b text := $q$select array_agg(d::date order by d::date) into days from jsonb_array_elements_text(fp->yr->'days') d
   where not (coalesce(fp->yr->'levels', '{}'::jsonb) ? d) or coalesce(fp->yr->'levels'->d, '[]'::jsonb) ? coalesce(c.level, st.level);$q$;
begin
  -- 1) 排课
  select pg_get_functiondef('public._class_plan_base(uuid, date)'::regprocedure) into src;
  if position('y.value->''levels''' in src) > 0 then
    raise notice '_class_plan_base 已经改过了，跳过';
  elsif position(old_a in src) = 0 then
    raise exception '_class_plan_base 里找不到成品化那一行，没有改任何东西（请把这个讯息给 Claude 看）';
  else
    execute replace(src, old_a, new_a);
    raise notice '_class_plan_base 改好了';
  end if;

  -- 2) 带回家的轮次
  select pg_get_functiondef('public._take_rounds(uuid)'::regprocedure) into src;
  if position('fp->yr->''levels''' in src) > 0 then
    raise notice '_take_rounds 已经改过了，跳过';
  elsif position(old_b in src) = 0 then
    raise exception '_take_rounds 里找不到成品化那一行，没有改任何东西（请把这个讯息给 Claude 看）';
  else
    execute replace(src, old_b, new_b);
    raise notice '_take_rounds 改好了';
  end if;
end $outer$;
