-- V8.8.8（2026-12-23）老师验收 → 自动存进学生的「我的 Code」
-- 1. code_files 加两个栏位：verified（老师验收存的）、by_teacher（老师帮忙改过）
-- 2. teacher_code_save：Verify 通过（.ino）或按通过（mBlock）时，把作品存进学生的我的 Code；同组每个人都存一份
--    同一份作品再存 → 变成新版本（旧的留 5 个），不会一直多出新文件
-- 3. 老师存的不算在学生 50 份的上限里
-- 4. 学生删掉我的 Code 里的文件时，不会删到作品本身还在用的 mBlock 文件
-- 可以重复跑。

alter table public.code_files add column if not exists verified boolean not null default false;
alter table public.code_files add column if not exists by_teacher boolean not null default false;
create index if not exists code_files_src on public.code_files (student_id, src_sub) where verified;

create or replace function public.teacher_code_save(p_sub uuid, p_title text, p_code text, p_edited boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s public.submissions; r record; f public.code_files; n int := 0; names text[] := '{}';
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into s from public.submissions where id = p_sub;
  if s.id is null then raise exception '找不到这份作品'; end if;
  p_title := left(btrim(coalesce(p_title, '')), 80);
  if p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '文件名不对'; end if;
  if s.kind = 'ino' and btrim(coalesce(p_code, '')) = '' then raise exception 'Code 是空的'; end if;
  if s.kind = 'mblock' and coalesce(s.file_path, '') = '' then raise exception '这份 mBlock 没有文件'; end if;
  if length(coalesce(p_code, '')) > 200000 then raise exception 'Code 太长了（最多 200 KB）'; end if;
  for r in select * from public.submissions x
            where (x.id = p_sub or (s.group_id is not null and x.group_id = s.group_id)) and x.student_id is not null loop
    select * into f from public.code_files where student_id = r.student_id and verified and src_sub = r.id;
    if f.id is null then
      -- 同一周同一个任务之前存过（例如重交）：接着当新版本，不要多一个文件
      select * into f from public.code_files where student_id = r.student_id and verified and title = p_title order by updated_at desc limit 1;
    end if;
    if f.id is null then
      insert into public.code_files (student_id, title, kind, code, file_path, size, src_sub, verified, by_teacher)
      values (r.student_id, p_title, s.kind, case when s.kind = 'ino' then p_code else '' end, case when s.kind = 'ino' then '' else s.file_path end,
              case when s.kind = 'ino' then length(p_code) else 0 end, r.id, true, coalesce(p_edited, false));
    else
      if f.code is distinct from (case when s.kind = 'ino' then p_code else '' end) or f.file_path is distinct from (case when s.kind = 'ino' then '' else s.file_path end) then
        insert into public.code_file_versions (file_id, code, file_path, size, created_at) values (f.id, f.code, f.file_path, f.size, f.updated_at);
        delete from public.code_file_versions v where v.id in (select id from public.code_file_versions where file_id = f.id order by created_at desc offset 5);
      end if;
      update public.code_files set code = case when s.kind = 'ino' then p_code else '' end, file_path = case when s.kind = 'ino' then '' else s.file_path end,
             size = case when s.kind = 'ino' then length(p_code) else 0 end, src_sub = r.id, by_teacher = coalesce(p_edited, false), updated_at = now()
       where id = f.id;
    end if;
    n := n + 1; names := names || r.name;
  end loop;
  return jsonb_build_object('ok', true, 'count', n, 'names', to_jsonb(names));
end $$;
revoke all on function public.teacher_code_save(uuid, text, text, boolean) from public, anon;
grant execute on function public.teacher_code_save(uuid, text, text, boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.code_file_save(p_id uuid, p_title text, p_kind text, p_code text, p_path text, p_size integer, p_src uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me public.students; f public.code_files; n int; drops text[] := '{}';
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  p_title := left(btrim(coalesce(p_title, '')), 80);
  p_code := coalesce(p_code, ''); p_path := coalesce(p_path, '');
  if length(p_code) > 200000 then raise exception 'Code 太长了（最多 200 KB）'; end if;
  if p_path <> '' and split_part(p_path, '/', 1) <> auth.uid()::text then raise exception '文件路径不对，请重新上传。'; end if;
  if p_id is null then
    if p_kind not in ('ino', 'mblock', 'photo') then raise exception '不支持这种文件'; end if;
    if p_title = '' then raise exception '帮它取个名字'; end if;
  if p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '名字只能用英文字母、数字、_ 和 -（Arduino 不收中文名字）'; end if;
    if p_kind = 'ino' and btrim(p_code) = '' then raise exception 'Code 是空的'; end if;
    if p_kind <> 'ino' and p_path = '' then raise exception '还没选文件'; end if;
    if p_kind = 'photo' then
      select count(*) into n from public.code_files where student_id = me.id and kind = 'photo';
      if n >= 20 then raise exception '照片满了（最多 20 张），先删掉一些旧的。'; end if;
    else
      select count(*) into n from public.code_files where student_id = me.id and kind <> 'photo' and not verified;
      if n >= 50 then raise exception 'Code 库满了（最多 50 份），先删掉一些旧的。'; end if;
    end if;
    insert into public.code_files (student_id, title, kind, code, file_path, size, src_sub)
    values (me.id, p_title, p_kind, case when p_kind = 'ino' then p_code else '' end, case when p_kind = 'ino' then '' else p_path end, coalesce(p_size, 0), p_src)
    returning * into f;
    return jsonb_build_object('ok', true, 'id', f.id, 'drop', to_jsonb(drops));
  end if;
  select * into f from public.code_files where id = p_id and student_id = me.id;
  if f.id is null then raise exception '找不到这份'; end if;
  if f.kind = 'photo' then raise exception '照片不能存新版本'; end if;
  if f.kind = 'ino' and btrim(p_code) = '' then raise exception 'Code 是空的'; end if;
  if f.kind = 'mblock' and p_path = '' then raise exception '还没选文件'; end if;
  if p_title <> '' and p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '名字只能用英文字母、数字、_ 和 -（Arduino 不收中文名字）'; end if;
  insert into public.code_file_versions (file_id, code, file_path, size, created_at) values (f.id, f.code, f.file_path, f.size, f.updated_at);
  update public.code_files set title = coalesce(nullif(p_title, ''), title),
         code = case when kind = 'ino' then p_code else '' end, file_path = case when kind = 'ino' then '' else p_path end,
         size = coalesce(p_size, 0), updated_at = now() where id = f.id;
  -- 只留最近 5 个旧版本
  with old as (select id, file_path from public.code_file_versions where file_id = f.id order by created_at desc offset 5),
       del as (delete from public.code_file_versions v using old where v.id = old.id returning old.file_path)
  select coalesce(array_agg(file_path) filter (where file_path <> ''), '{}') into drops from del;
  drops := array(select d from unnest(drops) d where not exists (select 1 from public.submissions s where s.file_path = d));
  return jsonb_build_object('ok', true, 'id', f.id, 'drop', to_jsonb(drops));
end $function$;

CREATE OR REPLACE FUNCTION public.code_file_delete(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.code_files; drops text[];
begin
  select f2.* into f from public.code_files f2 join public.students me on me.id = f2.student_id
   where f2.id = p_id and me.auth_user_id = auth.uid();
  if f.id is null then raise exception '找不到这份'; end if;
  select coalesce(array_agg(file_path) filter (where file_path <> ''), '{}') into drops from public.code_file_versions where file_id = f.id;
  if f.file_path <> '' then drops := drops || f.file_path; end if;
  delete from public.code_files where id = f.id;
  drops := array(select d from unnest(drops) d where not exists (select 1 from public.submissions s where s.file_path = d));
  return jsonb_build_object('ok', true, 'drop', to_jsonb(drops));
end $function$;

CREATE OR REPLACE FUNCTION public.code_lib_internal(p_sid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'subs', coalesce((select jsonb_agg(to_jsonb(x) order by x.level desc, x.wn desc, x.review, x.date desc, x.task) from (
        select distinct on (s.level, s.week, s.task, (case when s.review then s.date end)) s.id, s.week, s.task, s.review, s.day_kind, s.date, s.kind, s.code, s.file_path, s.photos, s.checked, s.home,
               s.created_at, s.class_name, s.level, s.board, s.partners,
               coalesce(nullif(regexp_replace(s.week, '\D', '', 'g'), ''), '0')::int as wn
        from public.submissions s where s.student_id = p_sid
        order by s.level, s.week, s.task, (case when s.review then s.date end), s.created_at desc) x), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'kind', f.kind, 'code', f.code, 'file_path', f.file_path,
                        'size', f.size, 'src_sub', f.src_sub, 'created_at', f.created_at, 'updated_at', f.updated_at,
                        'verified', f.verified, 'by_teacher', f.by_teacher, 'nver', (select count(*) from public.code_file_versions v where v.file_id = f.id)) order by f.updated_at desc)
        from public.code_files f where f.student_id = p_sid), '[]'::jsonb),
    'max_files', 50, 'max_note', '老师存的（✅）不算在 50 份里', 'max_photos', 20);
$function$;
