-- =====================================================================
-- 年龄每年自动加一（2026-12-24）
-- 存的是「输入的年龄」+「哪一年输入的」（age_year），App 显示 = 年龄 + (今年 − 输入那年)。
-- 先跑 convert_grade_to_age.sql（年级换算成年龄）再跑这份；顺序反过来也可以。可以重复跑。
-- =====================================================================

alter table public.students add column if not exists age_year int;

-- 以后新增 / 改年龄：自动记下是哪一年输入的（马来西亚时间）
create or replace function public._students_age_year()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.grade is distinct from old.grade then
    new.age_year := case when btrim(coalesce(new.grade, '')) ~ '^\d{1,2}$'
                         then extract(year from (now() at time zone 'Asia/Kuala_Lumpur'))::int end;
  end if;
  return new;
end $$;
drop trigger if exists students_age_year on public.students;
create trigger students_age_year before insert or update of grade on public.students
  for each row execute function public._students_age_year();

-- 已经有的学生：当作是 2026 年输入的年龄（2027 年 1 月 1 日起显示就会 +1）
-- ⚠ 如果你输入的年级 / 年龄是「2027 年」的（例如明年读 4 年级就填 4年级），把下面的 2026 改成 2027 再跑。
update public.students set age_year = 2026
 where age_year is null and btrim(coalesce(grade, '')) ~ '^\d{1,2}$';

select name as "学生", grade as "输入的年龄", age_year as "输入那年",
       grade::int + (extract(year from (now() at time zone 'Asia/Kuala_Lumpur'))::int - age_year) as "今年几岁"
  from public.students where left_at is null and grade ~ '^\d{1,2}$' order by name;
