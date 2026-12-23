-- V9.0 学生「成长」闯关路线（2026-12-23）
-- 共几课 = 时间表：全年上课日（到 11 月最后一堂）扣掉第五个星期六、公假、成品化、复习周、停课，加补课
--          ＝ 时间表 ⓘ 里的「上课程内容 N 堂」
-- 已上几课 = 这个班今年真的上过的课（课程编号）
-- 下两课 = 时间表排的下两堂课（课程编号）
-- 在 Supabase → SQL Editor 整份贴上 → Run。可以重跑。
create or replace function public.my_path() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  s public.students; c public.classes;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  y int; y0 date; y1 date; total int := null; nxt jsonb := '[]'::jsonb; held jsonb := '{}'::jsonb;
begin
  select * into s from public.students where auth_user_id = auth.uid() and left_at is null limit 1;
  if s.id is null then return jsonb_build_object('ok', false); end if;
  select * into c from public.classes where id = s.class_id;
  if c.id is null then return jsonb_build_object('ok', true, 'total', null, 'held', '{}'::jsonb, 'next', '[]'::jsonb); end if;
  y := extract(year from coalesce(c.first_day, today))::int;
  if c.first_day is not null and today > make_date(y, 11, 30) then y := extract(year from today)::int; end if;
  y0 := greatest(make_date(y, 1, 1), coalesce(c.first_day, make_date(y, 1, 1))); y1 := make_date(y, 11, 30);
  -- 这一年上过的课：课程编号 → 日期
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into held
    from jsonb_each_text(coalesce(c.sessions, '{}'::jsonb)) e(k, v)
   where v ~ '^\d{4}-\d{2}-\d{2}$' and v::date between make_date(y, 1, 1) and make_date(y, 12, 31);
  if coalesce(c.auto, false) and c.first_day is not null and c.t_start is not null then
    select count(*) into total from public._class_plan(c.id, y1) p
     where p.d between y0 and y1 and p.kind in ('lesson', 'over');
    select coalesce(jsonb_agg(jsonb_build_object('w', q.week, 'd', q.d) order by q.d), '[]'::jsonb) into nxt from (
      select p.week, p.d from public._class_plan(c.id, today + 120) p
       where p.kind = 'lesson' and p.week is not null and p.d > today
       order by p.d limit 2) q;
  end if;
  return jsonb_build_object('ok', true, 'total', total, 'held', held, 'next', nxt, 'year', y);
end $$;
revoke all on function public.my_path() from public, anon;
grant execute on function public.my_path() to authenticated;
