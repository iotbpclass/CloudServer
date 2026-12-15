-- =================================================================
-- 自动工程实作课 · 课程表搬进数据库 + 课程链接（2026-12-15）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑，不会清掉资料。
--
-- course_weeks     每个 Level × W1–W36：主题、挑战1、挑战2、作品名、作品类型、备注
-- course_settings  其他课程设定（game_weeks、game_week_labels、game_same_week、grade_level、takehome）
-- course_links     Apps Script 扫回来的简报 / 程序链接（现在只有老师看得到）
--
-- 锁：只要有任何一个班（含已归档、不含体验班）上过那一周，那一周就不能改。
--     真的要改：在这里跑
--       update public.course_weeks set unlocked = true where level = 'L1' and week = 'W5';
--     改完再改回 false。
-- =================================================================

-- ---------- 表 ----------
create table if not exists public.course_weeks (
  level      text not null,
  week       text not null check (week ~ '^W([1-9]|[12][0-9]|3[0-6])$'),
  topic      text not null default '' check (char_length(topic) <= 200),
  ch1        text not null default '' check (char_length(ch1) <= 500),
  ch2        text not null default '' check (char_length(ch2) <= 500),
  work       text not null default '' check (char_length(work) <= 100),
  kind       text not null default '' check (kind in ('', '作品', '技能', '其他')),
  note       text not null default '' check (char_length(note) <= 1000),
  unlocked   boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (level, week)
);

create table if not exists public.course_settings (
  key        text primary key check (key in ('game_weeks', 'game_week_labels', 'game_same_week', 'grade_level', 'takehome')),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.course_links (
  id         text primary key,            -- Google Drive 文件 ID
  level      text not null,
  week       text not null,               -- W1–W36（跟 app 一样，不补 0）
  kind       text not null,               -- deck / pdf / code
  task       text not null default '',
  audience   text not null check (audience in ('student', 'teacher')),
  title      text not null default '',
  name       text not null,
  url        text not null,
  path       text not null default '',
  link_ok    boolean not null default false,
  modified   timestamptz,
  scanned_at timestamptz not null default now()
);
create index if not exists course_links_lw on public.course_links (level, week);

alter table public.course_weeks    enable row level security;
alter table public.course_settings enable row level security;
alter table public.course_links    enable row level security;

-- 课程表：登入的人都看得到（学生页要用主题、挑战）；改只能走下面的 function
drop policy if exists read_all on public.course_weeks;
create policy read_all on public.course_weeks for select to authenticated using (true);
drop policy if exists read_all on public.course_settings;
create policy read_all on public.course_settings for select to authenticated using (true);
-- 链接：现在只有老师看得到（之后做「发给学生」再开学生版的）
drop policy if exists teacher_read on public.course_links;
create policy teacher_read on public.course_links for select to authenticated using (public.is_teacher());

revoke all on public.course_weeks, public.course_settings, public.course_links from anon;
revoke insert, update, delete on public.course_weeks, public.course_settings, public.course_links from authenticated;
grant select on public.course_weeks, public.course_settings, public.course_links to authenticated;

-- ---------- 这一周有没有班上过 ----------
create or replace function public.course_week_taught(p_level text, p_week text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.classes c
     where c.level = p_level and not c.demo
       and coalesce(c.sessions, '{}'::jsonb) ? p_week
       and (c.sessions->>p_week) ~ '^\d{4}-\d{2}-\d{2}$'
       and (c.sessions->>p_week)::date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
  );
$$;

-- ---------- 给网页：组成跟 course.json 一样的形状 ----------
-- 课程表还没导入（course_weeks 是空的）→ 回传 null，网页会退回去读 course.json
create or replace function public.course_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from public.course_weeks) then null else
    jsonb_build_object(
      'curriculum', (
        select coalesce(jsonb_object_agg(level, obj), '{}'::jsonb) from (
          select level, jsonb_build_object(
            'w',          jsonb_agg(week  order by substr(week, 2)::int),
            'topics',     jsonb_agg(topic order by substr(week, 2)::int),
            'challenges', jsonb_agg(case when ch1 = '' and ch2 = '' then '' else '★' || ch1 || '★' || ch2 end order by substr(week, 2)::int),
            'works',      jsonb_agg(work  order by substr(week, 2)::int),
            'kinds',      jsonb_agg(kind  order by substr(week, 2)::int)
          ) obj
          from public.course_weeks group by level
        ) x
      ),
      'game_weeks',       coalesce((select value from public.course_settings where key = 'game_weeks'), '{}'::jsonb),
      'game_week_labels', coalesce((select value from public.course_settings where key = 'game_week_labels'), '{}'::jsonb),
      'game_same_week',   (select value from public.course_settings where key = 'game_same_week'),
      'grade_level',      coalesce((select value from public.course_settings where key = 'grade_level'), '{}'::jsonb),
      'takehome',         (select value from public.course_settings where key = 'takehome'),
      '_src', 'db'
    ) end;
$$;

-- ---------- 改一周 ----------
create or replace function public.course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ul boolean;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  if coalesce(p_kind, '') not in ('', '作品', '技能', '其他') then return jsonb_build_object('ok', false, 'error', '作品类型只能是 作品 / 技能 / 其他'); end if;
  select unlocked into ul from public.course_weeks where level = p_level and week = p_week;
  if public.course_week_taught(p_level, p_week) and not coalesce(ul, false) then
    return jsonb_build_object('ok', false, 'error', '这一周已经有班上过了，锁住不能改。');
  end if;
  insert into public.course_weeks (level, week, topic, ch1, ch2, work, kind, note, updated_at)
  values (p_level, p_week, btrim(coalesce(p_topic, '')), btrim(coalesce(p_ch1, '')), btrim(coalesce(p_ch2, '')),
          btrim(coalesce(p_work, '')), coalesce(p_kind, ''), btrim(coalesce(p_note, '')), now())
  on conflict (level, week) do update set
    topic = excluded.topic, ch1 = excluded.ch1, ch2 = excluded.ch2, work = excluded.work,
    kind = excluded.kind, note = excluded.note, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 从 course.json 导入（网页先拆好，一行一周） ----------
-- 已经上过（锁住）的周不会被盖掉；回传盖了几周、跳过几周
create or replace function public.course_import(p_rows jsonb, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; skipped int := 0; k text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if coalesce(r->>'week', '') !~ '^W([1-9]|[12][0-9]|3[0-6])$' or coalesce(r->>'level', '') = '' then continue; end if;
    if public.course_week_taught(r->>'level', r->>'week')
       and not coalesce((select unlocked from public.course_weeks where level = r->>'level' and week = r->>'week'), false)
       and exists (select 1 from public.course_weeks where level = r->>'level' and week = r->>'week') then
      skipped := skipped + 1; continue;
    end if;
    insert into public.course_weeks (level, week, topic, ch1, ch2, work, kind, updated_at)
    values (r->>'level', r->>'week', left(coalesce(r->>'topic', ''), 200), left(coalesce(r->>'ch1', ''), 500), left(coalesce(r->>'ch2', ''), 500),
            left(coalesce(r->>'work', ''), 100),
            case when coalesce(r->>'kind', '') in ('作品', '技能', '其他') then r->>'kind' else '' end, now())
    on conflict (level, week) do update set
      topic = excluded.topic, ch1 = excluded.ch1, ch2 = excluded.ch2, work = excluded.work, kind = excluded.kind, updated_at = now();
    n := n + 1;
  end loop;
  for k in select * from jsonb_object_keys(coalesce(p_settings, '{}'::jsonb)) loop
    if k in ('game_weeks', 'game_week_labels', 'game_same_week', 'grade_level', 'takehome') and p_settings->k is not null and p_settings->k <> 'null'::jsonb then
      insert into public.course_settings (key, value, updated_at) values (k, p_settings->k, now())
      on conflict (key) do update set value = excluded.value, updated_at = now();
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'weeks', n, 'skipped', skipped);
end $$;

-- ---------- 扫描结果整份换掉 ----------
create or replace function public.course_links_replace(p_files jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if jsonb_typeof(p_files) <> 'array' then return jsonb_build_object('ok', false, 'error', '资料格式不对'); end if;
  delete from public.course_links where true;
  insert into public.course_links (id, level, week, kind, task, audience, title, name, url, path, link_ok, modified, scanned_at)
  select distinct on (x->>'id')
         x->>'id', x->>'level', x->>'week', x->>'kind', coalesce(x->>'task', ''),
         case when x->>'audience' = 'student' then 'student' else 'teacher' end,
         coalesce(x->>'title', ''), x->>'name', x->>'url', coalesce(x->>'path', ''),
         coalesce((x->>'link_ok')::boolean, false), nullif(x->>'modified', '')::timestamptz, now()
    from jsonb_array_elements(p_files) x
   where coalesce(x->>'id', '') <> '' and coalesce(x->>'url', '') ~ '^https://(drive|docs)\.google\.com/'
     and coalesce(x->>'week', '') ~ '^W([1-9]|[12][0-9]|3[0-6])$';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

revoke all on function public.course_week_taught(text, text) from public, anon;
revoke all on function public.course_get() from public, anon;
revoke all on function public.course_week_set(text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.course_import(jsonb, jsonb) from public, anon;
revoke all on function public.course_links_replace(jsonb) from public, anon;
grant execute on function public.course_week_taught(text, text) to authenticated;
grant execute on function public.course_get() to authenticated;
grant execute on function public.course_week_set(text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.course_import(jsonb, jsonb) to authenticated;
grant execute on function public.course_links_replace(jsonb) to authenticated;
