-- V9.0 交 Code / 成品照片：任何时间都收；「上课时间 ~ 下课后 N 分钟」交的算出席（怕学生比较慢）。
-- N 默认 30，在「时间表 → 上课时间」可以改（全部班共用，存在 app_settings 的 class_calendar.grace_min）。
-- 例：11:00–13:00 的课，13:20 交还算出席；13:31 以后交照收，但不算出席（跟在家交一样）。
-- 先跑 setup_v9_photo_task.sql。可以重复跑。
create or replace function public._grace_min()
returns int language sql stable security definer set search_path = public as $$
  select least(180, greatest(0, coalesce((select (value->>'grace_min')::int from public.app_settings where key = 'class_calendar'), 30)));
$$;

create or replace function public._in_class_window(c public.classes)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare e time;
begin
  if c.id is null or c.archived then return false; end if;
  if c.open and c.date = public.today_myt() then return true; end if;
  if c.date is distinct from public.today_myt() then return false; end if;
  e := public._class_end_today(c);
  return e is not null and (now() at time zone 'Asia/Kuala_Lumpur')::time <= e + make_interval(mins => public._grace_min());
end $$;

do $patch$
declare def text; f text; marker text := '-- V9.0 下课后 30 分钟内也算上课';
  old_line text := '  is_home := not (c.open and c.date = public.today_myt());';
begin
  foreach f in array array['public.submit_code(text,text,text,text,text,text[],text,text,text[])', 'public.submit_photo(text[])'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position(marker in def) > 0 then raise notice '% 已经改过了', f; continue; end if;
    if position(old_line in def) = 0 then raise exception '找不到 % 里要改的那一行，没有改任何东西。请把这个错误截图给 Claude。', f; end if;
    -- 之前试过的「只能上课时间交」那一版（如果跑过）一起拿掉
    def := replace(def, '
  -- V9.0 只能上课时间交
  if is_home then raise exception ''要在上课时间才能交（老师开课以后）。''; end if;', '');
    def := replace(def, old_line, '  ' || marker || '
  is_home := not public._in_class_window(c);');
    execute def;
    raise notice '% 改好了', f;
  end loop;
  -- 学生端要知道现在是不是「下课后 30 分钟内」，才能跟他说交了还算出席
  def := pg_get_functiondef('public.whoami()'::regprocedure);
  if position('''grace''' in def) = 0 then
    if position('''archived'', coalesce(c.archived, false), ''finishing''' in def) = 0 then raise exception '找不到 whoami 里要改的地方，请截图给 Claude。'; end if;
    def := replace(def, '''archived'', coalesce(c.archived, false), ''finishing''',
      '''grace'', coalesce(not (c.open and c.date = public.today_myt()) and public._in_class_window(c), false), ''archived'', coalesce(c.archived, false), ''finishing''');
    execute def;
    raise notice 'whoami 改好了';
  end if;
end $patch$;

-- 学生端要知道下课几点、几分钟内交还算出席
create or replace function public.my_photo_today()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students; c public.classes; p public.photo_subs; e time;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return null; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then return null; end if;
  select * into p from public.photo_subs where student_id = me.id and class_id = c.id and week = c.week and date = public.today_myt();
  e := case when c.date = public.today_myt() and not c.archived then public._class_end_today(c) end;
  return jsonb_build_object('photos', coalesce(to_jsonb(p.photos), '[]'::jsonb), 'end', to_char(e, 'HH24:MI'), 'grace', public._grace_min(), 'class_id', c.id, 'date', public.today_myt());
end $$;
