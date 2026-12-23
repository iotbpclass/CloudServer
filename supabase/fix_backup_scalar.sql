-- =================================================================
-- 自动工程实作课 · 修备份「svc_backup_export: cannot delete from scalar」（2026-12-23）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。Edge Function 不用改。
--
-- 原因：备份程序把每一张表的每一行叫做「x」。宠物发明那张表（pet_inventions，V8.9 加的）
--       刚好有一栏也叫 x（发明在房间里的横向位置），程序就拿到那个数字、不是整行 → 出错，整份备份停掉。
-- 修法：把那个代号换成 bk_row（不会跟任何栏位撞名），其他完全一样。
-- =================================================================
create or replace function public.svc_backup_export_with(p_code boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t text; v jsonb; out jsonb; cnt jsonb := '{}'::jsonb;
begin
  out := jsonb_build_object('app', '自动工程实作课 云端版', 'exported_at', now(), 'with_code', p_code, 'format', 2);
  for t in select tablename from pg_tables where schemaname = 'public'
            and tablename not in ('presence', 'push_subs') order by tablename loop
    if t = 'app_settings' then
      select coalesce(jsonb_object_agg(a.key, a.value), '{}'::jsonb) into v from public.app_settings a;
      cnt := cnt || jsonb_build_object(t, (select count(*) from public.app_settings));
    else
      execute format('select coalesce(jsonb_agg(to_jsonb(bk_row) - %L), %L::jsonb) from public.%I bk_row', 'auth_user_id', '[]', t) into v;
      if t = 'submissions' and not p_code then
        select coalesce(jsonb_agg(e - 'code' - 'log'), '[]'::jsonb) into v from jsonb_array_elements(v) e;
      end if;
      cnt := cnt || jsonb_build_object(t, jsonb_array_length(v));
    end if;
    out := out || jsonb_build_object(t, v);
  end loop;
  return out || jsonb_build_object('_counts', cnt);
end $$;

-- 跑完马上试一次：会印出备份里有几张表（看到数字就是好了）
select jsonb_object_keys(public.svc_backup_export_with(false)->'_counts') as table_backed_up;
