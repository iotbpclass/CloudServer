-- =================================================================
-- 自动工程实作课 · 第五周补课（2026-12-15）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- 行事历多一个开关 class_calendar.fifth_makeup（📅 时间表 →「5️⃣ 第五周补课」）：
--   开：某个月有一堂课碰到公共假期（放假），而那个月刚好有第五个星期六 / 星期日
--       → 第五个星期拿来上课（排课显示「第五周补课」）
--       那个月只有四个星期 → 碰到公假照样休息，课往后推（跟原本一样）
--   关：原本的做法，第五个星期一律不上课
--
-- 做法：只改 _class_plan_base 里面「第五个星期」那一行，函数其他地方原封不动
--       （找不到那一行就停下来，不会乱改）。
-- =================================================================
do $outer$
declare
  src text;
  old_line text := $q$elsif coalesce((cal->>'fifth_off')::boolean, true) and extract(day from r.dd) >= 29 then kind := 'fifth';$q$;
  new_line text := $q$elsif coalesce((cal->>'fifth_off')::boolean, true) and extract(day from r.dd) >= 29 then
        -- 第五周补课（setup_fifth_makeup.sql）：这个月有一堂碰到公假放假 → 第五个星期拿来上课
        if coalesce((cal->>'fifth_makeup')::boolean, false) and exists (
             select 1 from jsonb_array_elements(coalesce(cal->'holidays', '[]'::jsonb)) h
              where coalesce((h->>'off')::boolean, true)
                and (h->>'d') ~ '^\d{4}-\d{2}-\d{2}$'
                and date_trunc('month', (h->>'d')::date) = date_trunc('month', r.dd)
                and extract(dow from (h->>'d')::date) = extract(dow from r.dd)
                and (h->>'d')::date >= c.first_day
                and (h->>'d')::date <> r.dd) then
          kind := 'lesson'; note := '第五周补课';
        else
          kind := 'fifth';
        end if;$q$;
begin
  src := pg_get_functiondef('public._class_plan_base(uuid, date)'::regprocedure);
  if position('第五周补课（setup_fifth_makeup.sql）' in src) > 0 then
    raise notice '已经装过了，不用再改';
    return;
  end if;
  if position(old_line in src) = 0 then
    raise exception '在 _class_plan_base 里找不到「第五个星期」那一行（函数可能被改过），没有改任何东西。把这段讯息贴给 Claude。';
  end if;
  execute replace(src, old_line, new_line);
end
$outer$;
