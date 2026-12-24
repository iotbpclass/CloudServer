-- V9.0：交 Code、交成品照片都只能在上课时间（老师开课、而且是今天）。不在上课时间交会被挡下来。
-- 体验班不受影响。可以重复跑。先跑 setup_v9_photo_task.sql。
do $patch$
declare def text; marker text := '-- V9.0 只能上课时间交';
  old_line text := '  is_home := not (c.open and c.date = public.today_myt());';
  f text;
begin
  foreach f in array array['public.submit_code(text,text,text,text,text,text[],text,text,text[])', 'public.submit_photo(text[])'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position(marker in def) > 0 then raise notice '% 已经改过了', f; continue; end if;
    if position(old_line in def) = 0 then raise exception '找不到 % 里要改的那一行，没有改任何东西。请把这个错误截图给 Claude。', f; end if;
    def := replace(def, old_line, old_line || '
  ' || marker || '
  if is_home then raise exception ''要在上课时间才能交（老师开课以后）。''; end if;');
    execute def;
    raise notice '% 改好了', f;
  end loop;
end $patch$;
