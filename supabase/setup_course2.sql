-- =================================================================
-- 自动工程实作课 · 学生看得到课程链接（2026-12-15，接在 setup_course.sql 后面跑）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- 学生看得到：自己 Level、学生版、链接已开、自己班「上过」（sessions 那天 ≤ 今天）的周
--   · 停用的周（⚙️ 设定 → 课程停用）不给
--   · 「完整版」程序：老师在课堂工作台 / 📘 课程编辑按「开放完整版」才给（每个班、每一周分开）
-- 老师的文件永远不会传到学生那边。
-- =================================================================

create table if not exists public.course_release (
  class_id    uuid not null references public.classes(id) on delete cascade,
  week        text not null check (week ~ '^W([1-9]|[12][0-9]|3[0-6])$'),
  released_at timestamptz not null default now(),
  primary key (class_id, week)
);
alter table public.course_release enable row level security;
drop policy if exists teacher_read on public.course_release;
create policy teacher_read on public.course_release for select to authenticated using (public.is_teacher());
revoke all on public.course_release from anon;
revoke insert, update, delete on public.course_release from authenticated;
grant select on public.course_release to authenticated;

-- 开 / 收「完整版」
create or replace function public.course_release_set(p_class uuid, p_week text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  if not exists (select 1 from public.classes where id = p_class) then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if p_on then
    insert into public.course_release (class_id, week) values (p_class, p_week) on conflict do nothing;
  else
    delete from public.course_release where class_id = p_class and week = p_week;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 学生：我的每周资料
create or replace function public.my_course_links()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (
    select s.level, s.class_id, c.sessions
      from public.students s join public.classes c on c.id = s.class_id
     where s.auth_user_id = auth.uid() and s.left_at is null and not c.demo
     limit 1
  ),
  off as (
    select jsonb_array_elements_text(coalesce(v.value -> me.level -> 'off', '[]'::jsonb)) w
      from me left join public.app_settings v on v.key = 'course_layout'
  ),
  wk as (
    select k.key w
      from me, jsonb_each_text(coalesce(me.sessions, '{}'::jsonb)) k
     where k.key ~ '^W([1-9]|[12][0-9]|3[0-6])$'
       and k.value ~ '^\d{4}-\d{2}-\d{2}$'
       and k.value::date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
       and k.key not in (select w from off)
  )
  select coalesce(jsonb_agg(jsonb_build_object('week', l.week, 'kind', l.kind, 'task', l.task, 'title', l.title, 'name', l.name, 'url', l.url)
                            order by substr(l.week, 2)::int, l.kind, l.task), '[]'::jsonb)
    from public.course_links l, me
   where l.level = me.level and l.audience = 'student' and l.link_ok
     and l.week in (select w from wk)
     and (l.task <> '完整版' or exists (select 1 from public.course_release r where r.class_id = me.class_id and r.week = l.week));
$$;

revoke all on function public.course_release_set(uuid, text, boolean) from public, anon;
revoke all on function public.my_course_links() from public, anon;
grant execute on function public.course_release_set(uuid, text, boolean) to authenticated;
grant execute on function public.my_course_links() to authenticated;
