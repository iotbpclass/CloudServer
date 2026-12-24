-- V9.0：上课时间举手 = 有来上课 → 自动打出席（只填空白的，老师标的「缺」不会被改）
-- 复习课 / 成品化日不动 W 的出席（跟交 Code 一样）。体验班学生（demo_members）没有出席，不动。
-- 可以重复跑。
do $patch$
declare def text; marker text := '-- V9.0 举手算出席';
begin
  def := pg_get_functiondef('public.ask_help(text,text)'::regprocedure);
  if position(marker in def) > 0 then raise notice 'ask_help 已经改过了'; return; end if;
  if position('  return jsonb_build_object(''ok'', true, ''id'', h.id' in def) = 0 then
    raise exception '找不到 ask_help 里要改的那一行，没有改任何东西。请把这个错误截图给 Claude。';
  end if;
  def := replace(def, '  return jsonb_build_object(''ok'', true, ''id'', h.id',
'  ' || marker || '
  if me.id is not null and coalesce(public._special_day(c.id, c.date), '''') = '''' then
    insert into public.progress (student_id, week, class_id, date) values (me.id, c.week, c.id, c.date)
    on conflict (student_id, week) do nothing;
    update public.progress set attend = ''✓'' where student_id = me.id and week = c.week and attend = '''';
    update public.progress set class_id = coalesce(class_id, c.id), date = coalesce(date, c.date) where student_id = me.id and week = c.week;
  end if;
  return jsonb_build_object(''ok'', true, ''id'', h.id');
  execute def;
  raise notice 'ask_help 改好了：举手会自动打出席';
end $patch$;
