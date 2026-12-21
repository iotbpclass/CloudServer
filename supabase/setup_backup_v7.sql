-- =================================================================
-- 自动工程实作课 · 备份补完整（V7，2026-12-21）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。跑完还要更新 Edge Function「tasks」（见说明）。
--
-- 1. 资料库备份：自动备份 public 里「全部」的表（以后新加的表也自动备份）；daily 那份带学生的 Code
--    不备份：presence（谁在线，一直在变）、push_subs（推播装置，重新开推播就有）
--    每一行拿掉 auth_user_id（登入账号的内部编号，恢复时也用不到）
--    多一个 _counts：每张表几行，用来核对备份完不完整
-- 2. 有没有变：改用资料库自己的「新增／修改／删除次数」，任何表有变都会触发备份
-- 3. 文件备份（照片、作品文件、老师的文件……Storage 里的全部）：
--    backup_files 记每个文件备份到 Google Drive 的哪里；Edge Function 每分钟补上新的／改过的
--    Supabase 那边删掉的文件，Drive 里的不删（多留不怕）
-- =================================================================

-- ---------- 1. 资料库备份：全部的表 ----------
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
      execute format('select coalesce(jsonb_agg(to_jsonb(x) - %L), %L::jsonb) from public.%I x', 'auth_user_id', '[]', t) into v;
      if t = 'submissions' and not p_code then
        select coalesce(jsonb_agg(e - 'code' - 'log'), '[]'::jsonb) into v from jsonb_array_elements(v) e;
      end if;
      cnt := cnt || jsonb_build_object(t, jsonb_array_length(v));
    end if;
    out := out || jsonb_build_object(t, v);
  end loop;
  return out || jsonb_build_object('_counts', cnt);
end $$;

-- latest.json（每分钟）不带 Code，比较小；daily_日期.json（Edge Function 叫 svc_backup_export_with(true)）带 Code
create or replace function public.svc_backup_export()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.svc_backup_export_with(false);
$$;

-- ---------- 2. 有没有变 ----------
create or replace function public.svc_data_stamp()
returns text language sql stable security definer set search_path = public as $$
  select md5(coalesce(string_agg(relname || ':' || (n_tup_ins + n_tup_upd + n_tup_del), '|' order by relname), ''))
    from pg_stat_user_tables
   where schemaname = 'public' and relname not in ('presence', 'push_subs', 'backup_files');
$$;

-- ---------- 3. 文件备份 ----------
create table if not exists public.backup_files (
  bucket   text not null,
  name     text not null,
  updated  timestamptz,
  drive_id text not null,
  size     bigint,
  done_at  timestamptz not null default now(),
  primary key (bucket, name)
);
alter table public.backup_files enable row level security;   -- 没有 policy：只有后台（service_role）碰得到
revoke all on public.backup_files from anon, authenticated;

-- 还没备份、或备份后又改过的文件（一次最多 p_limit 个）
create or replace function public.svc_storage_pending(p_limit int)
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'total', (select count(*) from storage.objects o where o.name !~ '\.emptyFolderPlaceholder$'),
    'pending', (select count(*) from storage.objects o
                 left join public.backup_files b on b.bucket = o.bucket_id and b.name = o.name
                 where o.name !~ '\.emptyFolderPlaceholder$'
                   and (b.name is null or coalesce(o.updated_at, o.created_at) > b.updated)),
    'files', coalesce((select jsonb_agg(x) from (
        select o.bucket_id as bucket, o.name, coalesce(o.updated_at, o.created_at) as updated,
               (o.metadata ->> 'size')::bigint as size, o.metadata ->> 'mimetype' as mime, b.drive_id
          from storage.objects o
          left join public.backup_files b on b.bucket = o.bucket_id and b.name = o.name
         where o.name !~ '\.emptyFolderPlaceholder$'
           and (b.name is null or coalesce(o.updated_at, o.created_at) > b.updated)
         order by coalesce(o.updated_at, o.created_at)
         limit greatest(1, least(p_limit, 200))) x), '[]'::jsonb));
$$;

create or replace function public.svc_storage_mark(p_bucket text, p_name text, p_updated timestamptz, p_drive text, p_size bigint)
returns void language sql security definer set search_path = public as $$
  insert into public.backup_files (bucket, name, updated, drive_id, size, done_at)
  values (p_bucket, p_name, p_updated, p_drive, p_size, now())
  on conflict (bucket, name) do update set updated = excluded.updated, drive_id = excluded.drive_id, size = excluded.size, done_at = now();
$$;

-- 老师页「设定」可以看的状态（不含任何连线资料）
create or replace function public.backup_files_status()
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select case when public.is_teacher() then jsonb_build_object(
    'files_total', (select count(*) from storage.objects where name !~ '\.emptyFolderPlaceholder$'),
    'files_done', (select count(*) from public.backup_files),
    'files_last', (select max(done_at) from public.backup_files)) end;
$$;

revoke all on function public.svc_backup_export_with(boolean) from public, anon, authenticated;
revoke all on function public.svc_backup_export() from public, anon, authenticated;
revoke all on function public.svc_data_stamp() from public, anon, authenticated;
revoke all on function public.svc_storage_pending(int) from public, anon, authenticated;
revoke all on function public.svc_storage_mark(text, text, timestamptz, text, bigint) from public, anon, authenticated;
revoke all on function public.backup_files_status() from public, anon;
grant execute on function public.svc_backup_export_with(boolean) to service_role;
grant execute on function public.svc_backup_export() to service_role;
grant execute on function public.svc_data_stamp() to service_role;
grant execute on function public.svc_storage_pending(int) to service_role;
grant execute on function public.svc_storage_mark(text, text, timestamptz, text, bigint) to service_role;
grant execute on function public.backup_files_status() to authenticated;
grant all on public.backup_files to service_role;

-- 下一分钟强制备份一次（新格式）
update private.backup_state set last_stamp = null where id = 1;

-- 结果：这次备份会有几张表、几个文件要补
select '资料库：会备份的表' as 项目, count(*)::text as 结果 from pg_tables where schemaname = 'public' and tablename not in ('presence', 'push_subs')
union all
select '文件：Storage 里一共', count(*)::text from storage.objects where name !~ '\.emptyFolderPlaceholder$';
