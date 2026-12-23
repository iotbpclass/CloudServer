-- V9.0 挑战程序：只给上课开过的（2026-12-23）
--   上完课隔天：Task、作品版这些照样自动开；「挑战」的程序不自动开
--   挑战只在这两种情况看得到：① 老师开给整班（上课时开、或之后在课程表开）② 老师单独开给某个学生
-- 在 Supabase → SQL Editor 整份贴上 → Run。可以重跑。

create table if not exists public.course_release_student (
  student_id uuid not null references public.students(id) on delete cascade,
  week text not null,
  what text not null,
  at timestamptz not null default now(),
  primary key (student_id, week, what)
);
alter table public.course_release_student enable row level security;
drop policy if exists "crs rel student teacher" on public.course_release_student;
create policy "crs rel student teacher" on public.course_release_student for select to authenticated using (public.is_teacher());
grant select on public.course_release_student to authenticated;

create or replace function public.course_release_student_set(p_student uuid, p_week text, p_what text, p_on boolean) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_on then
    insert into public.course_release_student(student_id, week, what) values (p_student, p_week, p_what) on conflict do nothing;
  else
    delete from public.course_release_student where student_id = p_student and week = p_week and what = p_what;
  end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.course_release_student_set(uuid, text, text, boolean) to authenticated;

create or replace function public.my_course_links() returns jsonb
  language sql stable security definer set search_path to 'public' as $_$
  with me as (
    select s.id sid, s.level, s.class_id, c.sessions
      from public.students s join public.classes c on c.id = s.class_id
     where s.auth_user_id = auth.uid() and s.left_at is null and not c.demo
     limit 1
  ),
  today as (select (now() at time zone 'Asia/Kuala_Lumpur')::date d),
  off as (
    select jsonb_array_elements_text(coalesce(v.value -> me.level -> 'off', '[]'::jsonb)) w
      from me left join public.app_settings v on v.key = 'course_layout'
  ),
  wk as (
    select k.key w, k.value::date d
      from me, today, jsonb_each_text(coalesce(me.sessions, '{}'::jsonb)) k
     where k.key ~ '^W([1-9]|[12][0-9]|3[0-6])$'
       and k.value ~ '^\d{4}-\d{2}-\d{2}$'
       and k.value::date <= today.d
       and k.key not in (select w from off)
  )
  select coalesce(jsonb_agg(jsonb_build_object('week', l.week, 'date', wk.d, 'kind', l.kind, 'task', l.task, 'title', l.title, 'name', l.name, 'url', l.url)
                            order by wk.d desc, l.kind, public.course_task_rank(l.task), l.task), '[]'::jsonb)
    from public.course_links l
    join me on l.level = me.level
    join wk on wk.w = l.week
    cross join today
   where l.audience = 'student' and l.link_ok
     and (
       l.kind <> 'code'
       or (wk.d < today.d and coalesce(l.task, '') !~ '^挑战')   -- 上课隔天起自动开（挑战不自动）
       or exists (select 1 from public.course_release r where r.class_id = me.class_id and r.week = l.week and r.what = l.task)
       or exists (select 1 from public.course_release_student x where x.student_id = me.sid and x.week = l.week and x.what = l.task)
     );
$_$;
