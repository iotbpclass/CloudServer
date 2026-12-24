-- V9.0 📷 成品照片 + ⏰ 下课前 15 分钟提醒
-- 1. 「今天的任务」多一项成品照片：没交 Code 也能交照片（最多 3 张），上课时间交一样算出席
-- 2. 下课前 15 分钟：推播给老师（谁还没交），学生端跳提醒
-- 可以重复跑。

create table if not exists public.photo_subs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  week text not null,
  date date not null,
  photos text[] not null default '{}',
  home boolean not null default false,
  review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists photo_subs_one on public.photo_subs (student_id, class_id, week, date);
alter table public.photo_subs enable row level security;
drop policy if exists "photo subs teacher" on public.photo_subs;
create policy "photo subs teacher" on public.photo_subs for select to authenticated using (public.is_teacher());
drop policy if exists "photo subs own" on public.photo_subs;
create policy "photo subs own" on public.photo_subs for select to authenticated
  using (student_id in (select id from public.students where auth_user_id = auth.uid()));
grant select on public.photo_subs to authenticated;

-- 今天这个班几点下课（补课那天用补课的时间）；没设就回 null
create or replace function public._class_end_today(c public.classes)
returns time language plpgsql stable security definer set search_path = public as $$
declare e text; x jsonb;
begin
  if c.id is null then return null; end if;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(to_jsonb(c.extra)) = 'array' then to_jsonb(c.extra) else '[]'::jsonb end) loop
    if x->>'d' = public.today_myt()::text and coalesce(x->>'e', '') <> '' then e := x->>'e'; end if;
  end loop;
  e := coalesce(e, nullif(c.t_end::text, ''));
  if e is null then return null; end if;
  begin return e::time; exception when others then return null; end;
end $$;

-- 学生：交成品照片（取代之前交的，最多 3 张）
create or replace function public.submit_photo(p_photos text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students; c public.classes; is_home boolean; d date; dk text; rv boolean;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有分到班，请老师在追踪表帮你选班。'; end if;
  if c.archived then raise exception '这个班已经结束（归档），现在交不了。'; end if;
  p_photos := coalesce(p_photos, '{}');
  if coalesce(array_length(p_photos, 1), 0) = 0 then raise exception '还没选照片。'; end if;
  if array_length(p_photos, 1) > 3 then raise exception '照片最多 3 张。'; end if;
  if exists (select 1 from unnest(p_photos) x where split_part(x, '/', 1) <> auth.uid()::text) then raise exception '照片路径不对，请重新上传。'; end if;
  is_home := not (c.open and c.date = public.today_myt());
  d := case when is_home then public.today_myt() else c.date end;
  dk := case when is_home then '' else public._special_day(c.id, d) end;
  rv := dk <> '';
  insert into public.photo_subs (student_id, class_id, week, date, photos, home, review)
  values (me.id, c.id, c.week, d, p_photos, is_home, rv)
  on conflict (student_id, class_id, week, date) do update set photos = excluded.photos, home = excluded.home, review = excluded.review, updated_at = now();
  if not is_home and not rv then
    insert into public.progress (student_id, week, class_id, date) values (me.id, c.week, c.id, d) on conflict (student_id, week) do nothing;
    update public.progress set attend = '✓' where student_id = me.id and week = c.week and attend = '';
    update public.progress set class_id = coalesce(class_id, c.id), date = coalesce(date, d) where student_id = me.id and week = c.week;
  end if;
  return jsonb_build_object('ok', true, 'n', array_length(p_photos, 1), 'home', is_home, 'week', c.week);
end $$;
grant execute on function public.submit_photo(text[]) to authenticated;

-- 学生：今天交了几张照片 + 几点下课
create or replace function public.my_photo_today()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students; c public.classes; p public.photo_subs; e time;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return null; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then return null; end if;
  select * into p from public.photo_subs where student_id = me.id and class_id = c.id and week = c.week and date = public.today_myt();
  e := case when c.date = public.today_myt() and not c.archived then public._class_end_today(c) end;
  return jsonb_build_object('photos', coalesce(to_jsonb(p.photos), '[]'::jsonb), 'end', to_char(e, 'HH24:MI'), 'class_id', c.id, 'date', public.today_myt());
end $$;
grant execute on function public.my_photo_today() to authenticated;

-- ⏰ 下课前 15 分钟：每个班每天只推一次
create table if not exists public.end_remind_log (class_id uuid not null, date date not null, sent_at timestamptz not null default now(), primary key (class_id, date));
alter table public.end_remind_log enable row level security;

create or replace function public.svc_end_remind_due()
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.classes; e time; nowt time := (now() at time zone 'Asia/Kuala_Lumpur')::time; items jsonb := '[]'::jsonb; nocode text[]; nophoto int; studs int;
begin
  for c in select * from public.classes where open and not archived and not demo and date = public.today_myt() loop
    e := public._class_end_today(c);
    continue when e is null or nowt < e - interval '15 minutes' or nowt >= e;
    continue when exists (select 1 from public.end_remind_log where class_id = c.id and date = c.date);
    insert into public.end_remind_log (class_id, date) values (c.id, c.date) on conflict do nothing;
    select count(*) into studs from public.students s where s.class_id = c.id and (s.start_date is null or s.start_date <= c.date);
    select coalesce(array_agg(s.name order by s.name), '{}') into nocode from public.students s
     where s.class_id = c.id and (s.start_date is null or s.start_date <= c.date)
       and not exists (select 1 from public.submissions x where x.student_id = s.id and x.class_id = c.id and x.date = c.date);
    select count(*) into nophoto from public.students s
     where s.class_id = c.id and (s.start_date is null or s.start_date <= c.date)
       and not exists (select 1 from public.photo_subs x where x.student_id = s.id and x.class_id = c.id and x.date = c.date)
       and not exists (select 1 from public.submissions x where x.student_id = s.id and x.class_id = c.id and x.date = c.date and coalesce(array_length(x.photos, 1), 0) > 0);
    items := items || jsonb_build_object('name', c.name, 'end', to_char(e, 'HH24:MI'), 'nocode', to_jsonb(nocode), 'nophoto', nophoto, 'n', studs);
  end loop;
  if jsonb_array_length(items) = 0 then return null; end if;
  return jsonb_build_object('items', items, 'subs', coalesce((select jsonb_agg(sub) from public.push_subs), '[]'::jsonb));
end $$;
revoke all on function public.svc_end_remind_due() from public, anon, authenticated;
