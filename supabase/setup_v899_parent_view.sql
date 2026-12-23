-- V8.9.9 学生开 app 给家长看（不用家长电话、不用发链接）
-- 1) my_parent_view()：学生自己这一年的出席、每周总结、老师挑的照片（progress.hw_photos）、每个月老师的话（monthly_reports.words）
-- 2) 学生可以看自己资料夹里的月报照片（report-photos/<学生 id>/...）
-- 跑法：Supabase → SQL Editor → 整份贴上 → Run。重复跑没关系。

create or replace function public.my_parent_view() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  s public.students;
  c public.classes;
begin
  select * into s from public.students where auth_user_id = auth.uid();
  if s.id is null then return jsonb_build_object('ok', false, 'error', '只有学生账号可以看'); end if;
  select * into c from public.classes where id = s.class_id;
  return jsonb_build_object(
    'ok', true,
    'name', s.name, 'level', s.level,
    'cls', coalesce(c.name, ''),
    'sessions', coalesce(c.sessions, '{}'::jsonb),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('w', p.week, 'date', p.date, 'att', p.attend,
                                                            'sum', p.ai_summary, 'ph', p.hw_photos))
                            from public.progress p where p.student_id = s.id), '[]'::jsonb),
    'words', coalesce((select jsonb_object_agg(to_char(r.month, 'YYYY-MM'), r.words)
                         from public.monthly_reports r
                        where r.student_id = s.id and btrim(r.words) <> ''), '{}'::jsonb)
  );
end $$;

revoke all on function public.my_parent_view() from public, anon;
grant execute on function public.my_parent_view() to authenticated;

create or replace function public.my_student_id() returns uuid
  language sql stable security definer
  set search_path to 'public'
as $$ select id from public.students where auth_user_id = auth.uid() $$;
grant execute on function public.my_student_id() to authenticated;

drop policy if exists "report photos: own student folder" on storage.objects;
create policy "report photos: own student folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'report-photos'
         and split_part(name, '/', 1) = public.my_student_id()::text);
