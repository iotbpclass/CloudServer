-- =================================================================
-- 自动工程实作课 · 程序一样一样开放（2026-12-15，接在 setup_course2.sql 后面跑）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑（跑过旧版的 setup_course3 也没关系）。
--
-- 每一周的学生版程序排成一条链：
--   Task1 → Task2 → …（Home、card1 这种其他名字排在 Task 后面）→ 完整版 → 挑战1 → 挑战2
-- · 上课当天：老师一样一样按「🔓 开放」，前一样开了才能开下一样；收回一样，后面的一起收回
-- · 上课隔天起：整条链自动全开
-- · 简报 / 讲义：上课当天就看得到（不用按）
-- 每个班、每一周分开算。
-- =================================================================

-- course_release.what = 开放到哪一样（直接存任务名：Task1、完整版、挑战1…）
alter table public.course_release add column if not exists what text not null default '完整版';
alter table public.course_release drop constraint if exists course_release_what_check;
update public.course_release set what = case what when 'full' then '完整版' when 'ch1' then '挑战1' when 'ch2' then '挑战2' else what end
 where what in ('full', 'ch1', 'ch2');
alter table public.course_release alter column what set default '完整版';
do $$ begin
  alter table public.course_release add constraint course_release_what_len check (char_length(what) between 1 and 60);
exception when duplicate_object then null; end $$;
do $$ declare pk text; n int; begin
  select conname into pk from pg_constraint where conrelid = 'public.course_release'::regclass and contype = 'p';
  if pk is not null then
    select count(*) into n from pg_constraint c, unnest(c.conkey) k where c.conname = pk and c.conrelid = 'public.course_release'::regclass;
    if n < 3 then execute format('alter table public.course_release drop constraint %I', pk); pk := null; end if;
  end if;
  if pk is null then alter table public.course_release add primary key (class_id, week, what); end if;
end $$;

-- 链里的顺序
create or replace function public.course_task_rank(t text)
returns int language sql immutable as $$
  select case when t ~ '^Task\d+$' then substr(t, 5)::int
              when t = '完整版' then 200
              when t = '挑战1' then 301
              when t = '挑战2' then 302
              else 100 end;
$$;

-- 开 / 收一样
drop function if exists public.course_release_set(uuid, text, boolean);
drop function if exists public.course_release_set(uuid, text, boolean, text);
create or replace function public.course_release_set(p_class uuid, p_week text, p_on boolean, p_what text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lv text; miss text; rk int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  select level into lv from public.classes where id = p_class;
  if lv is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if not exists (select 1 from public.course_links where level = lv and week = p_week and kind = 'code' and audience = 'student' and task = p_what) then
    return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 没有「' || coalesce(p_what, '') || '」这个程序');
  end if;
  rk := public.course_task_rank(p_what);
  if p_on then
    -- 前面每一样都要先开
    select string_agg(t, '、' order by public.course_task_rank(t), t) into miss
      from (select distinct task t from public.course_links
             where level = lv and week = p_week and kind = 'code' and audience = 'student'
               and (public.course_task_rank(task), task) < (rk, p_what)) x
     where not exists (select 1 from public.course_release r where r.class_id = p_class and r.week = p_week and r.what = x.t);
    if miss is not null then return jsonb_build_object('ok', false, 'error', '要先开放：' || miss); end if;
    insert into public.course_release (class_id, week, what) values (p_class, p_week, p_what) on conflict do nothing;
  else
    -- 收回这一样 + 后面全部
    delete from public.course_release r
     where r.class_id = p_class and r.week = p_week
       and (public.course_task_rank(r.what), r.what) >= (rk, p_what);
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
       or wk.d < today.d   -- 上课隔天起自动全开
       or exists (select 1 from public.course_release r where r.class_id = me.class_id and r.week = l.week and r.what = l.task)
     );
$$;

revoke all on function public.course_release_set(uuid, text, boolean, text) from public, anon;
grant execute on function public.course_release_set(uuid, text, boolean, text) to authenticated;
revoke all on function public.my_course_links() from public, anon;
grant execute on function public.my_course_links() to authenticated;
grant execute on function public.course_task_rank(text) to authenticated;
