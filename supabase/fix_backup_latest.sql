-- latest.json 照原本的设计：不带 Code（每分钟上传，比较小）；daily_日期.json 才带 Code（2026-12-21）
create or replace function public.svc_backup_export()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.svc_backup_export_with(false);
$$;
revoke all on function public.svc_backup_export() from public, anon, authenticated;
grant execute on function public.svc_backup_export() to service_role;
