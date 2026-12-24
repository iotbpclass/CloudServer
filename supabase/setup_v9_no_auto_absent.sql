-- V9.0：下课不再自动标「缺」。
-- 下课 / 换周时只帮还没有纪录的学生开一格空白的出席，老师在「待办 → 🙋 出席还没标」自己标。
-- 交 Code、举手照样会自动打 ✓。可以重复跑。
create or replace function public.classes_mark_absent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not old.demo and not coalesce(old.fin_day, false) and old.special is null and old.open and old.week is not null and old.date is not null
     and (not new.open or new.week is distinct from old.week or new.date is distinct from old.date) then
    insert into public.progress (student_id, week, attend, class_id, date)
    select s.id, old.week, '', old.id, old.date
      from public.students s
     where s.class_id = old.id and (s.start_date is null or s.start_date <= old.date)
    on conflict (student_id, week) do nothing;
  end if;
  return null;
end $$;
