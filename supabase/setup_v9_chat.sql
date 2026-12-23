-- =================================================================
-- V9.0 💬 问老师（学生 ↔ 老师一对一聊天，2026-12-23）
-- 在 Supabase → SQL Editor 整份贴上 → Run。可以重跑。跑完还要更新 Edge Function「tasks」（才会推播）。
--
-- · 学生只能跟老师聊，学生之间不能聊；体验班不能用（体验班的人不在 students 表里）
-- · 讯息、附档都不能删（老师、学生都不能）：留完整纪录，保护老师也保护学生
-- · 附档放在 chat-files（自己的 bucket，没有删除权限），路径：<学生 id>/<时间>_<档名>
-- · 学生传讯息 → 每分钟的 cron 推播给老师（svc_chat_push_due）
-- =================================================================

create table if not exists public.chat_msgs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  from_teacher boolean not null default false,
  body text not null default '' check (char_length(body) <= 2000),
  file_path text,
  file_name text,
  file_kind text check (file_kind is null or file_kind in ('ino', 'mblock', 'photo', 'other')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  notified boolean not null default false
);
create index if not exists chat_msgs_stu on public.chat_msgs(student_id, created_at desc);
alter table public.chat_msgs enable row level security;   -- 只能经过下面的函数读写，没有删除

create or replace function public.my_student_id() returns uuid
  language sql stable security definer set search_path to 'public'
as $$ select id from public.students where auth_user_id = auth.uid() $$;
grant execute on function public.my_student_id() to authenticated;

-- ---------- 学生 ----------
create or replace function public.chat_my() returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := public.my_student_id();
begin
  if sid is null then return jsonb_build_object('ok', false, 'error', '只有学生账号可以用'); end if;
  update public.chat_msgs set read_at = now() where student_id = sid and from_teacher and read_at is null;
  return jsonb_build_object('ok', true, 'msgs', coalesce((select jsonb_agg(to_jsonb(m) - 'notified' order by m.created_at)
    from (select * from public.chat_msgs where student_id = sid order by created_at desc limit 200) m), '[]'::jsonb));
end $$;

create or replace function public.chat_send(p_body text, p_file_path text default null, p_file_name text default null, p_kind text default null) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
declare sid uuid := public.my_student_id(); n int;
begin
  if sid is null then return jsonb_build_object('ok', false, 'error', '只有学生账号可以用'); end if;
  if btrim(coalesce(p_body, '')) = '' and p_file_path is null then return jsonb_build_object('ok', false, 'error', '没有内容'); end if;
  if p_file_path is not null and split_part(p_file_path, '/', 1) <> sid::text then return jsonb_build_object('ok', false, 'error', '档案路径不对'); end if;
  select count(*) into n from public.chat_msgs where student_id = sid and not from_teacher and created_at > now() - interval '1 hour';
  if n >= 30 then return jsonb_build_object('ok', false, 'error', '一个小时最多传 30 则，等一下再传'); end if;
  insert into public.chat_msgs(student_id, from_teacher, body, file_path, file_name, file_kind)
  values (sid, false, left(btrim(coalesce(p_body, '')), 2000), p_file_path, left(p_file_name, 120), p_kind);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.chat_unread_me() returns int
  language sql stable security definer set search_path to 'public' as $$
  select count(*)::int from public.chat_msgs where student_id = public.my_student_id() and from_teacher and read_at is null;
$$;

-- ---------- 老师 ----------
create or replace function public.chat_inbox() returns jsonb
  language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return coalesce((select jsonb_agg(x order by x->>'last_at' desc) from (
    select jsonb_build_object('student_id', m.student_id, 'name', s.name, 'level', s.level, 'class_id', s.class_id,
             'last_at', max(m.created_at),
             'last', (select case when l.body <> '' then left(l.body, 60) else '📎 ' || coalesce(l.file_name, '档案') end
                        from public.chat_msgs l where l.student_id = m.student_id order by l.created_at desc limit 1),
             'unread', count(*) filter (where not m.from_teacher and m.read_at is null)) x
      from public.chat_msgs m join public.students s on s.id = m.student_id
     group by m.student_id, s.name, s.level, s.class_id) q), '[]'::jsonb);
end $$;

create or replace function public.chat_thread(p_student uuid) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.chat_msgs set read_at = now() where student_id = p_student and not from_teacher and read_at is null;
  return jsonb_build_object('ok', true, 'msgs', coalesce((select jsonb_agg(to_jsonb(m) - 'notified' order by m.created_at)
    from (select * from public.chat_msgs where student_id = p_student order by created_at desc limit 300) m), '[]'::jsonb));
end $$;

create or replace function public.chat_reply(p_student uuid, p_body text, p_file_path text default null, p_file_name text default null, p_kind text default null) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if btrim(coalesce(p_body, '')) = '' and p_file_path is null then return jsonb_build_object('ok', false, 'error', '没有内容'); end if;
  insert into public.chat_msgs(student_id, from_teacher, body, file_path, file_name, file_kind, notified)
  values (p_student, true, left(btrim(coalesce(p_body, '')), 2000), p_file_path, left(p_file_name, 120), p_kind, true);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.chat_unread_teacher() returns int
  language sql stable security definer set search_path to 'public' as $$
  select case when public.is_teacher() then (select count(*)::int from public.chat_msgs where not from_teacher and read_at is null) else 0 end;
$$;

-- ---------- 推播（Edge Function 每分钟叫一次，只给 service role） ----------
create or replace function public.svc_chat_push_due() returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
declare names text; n int;
begin
  select count(*), string_agg(distinct s.name, '、') into n, names
    from public.chat_msgs m join public.students s on s.id = m.student_id
   where not m.from_teacher and not m.notified;
  if coalesce(n, 0) = 0 then return null; end if;
  update public.chat_msgs set notified = true where not from_teacher and not notified;
  return jsonb_build_object('n', n, 'names', names, 'subs', coalesce((select jsonb_agg(p.sub) from public.push_subs p), '[]'::jsonb));
end $$;

revoke all on function public.svc_chat_push_due() from public, anon, authenticated;
grant execute on function public.svc_chat_push_due() to service_role;
grant execute on function public.chat_my(), public.chat_send(text, text, text, text), public.chat_unread_me(),
  public.chat_inbox(), public.chat_thread(uuid), public.chat_reply(uuid, text, text, text, text), public.chat_unread_teacher() to authenticated;

-- ---------- 附档 bucket：可以上传、可以看，没有人能删 ----------
insert into storage.buckets (id, name, public) values ('chat-files', 'chat-files', false) on conflict (id) do nothing;
drop policy if exists "chat files: student upload" on storage.objects;
create policy "chat files: student upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and split_part(name, '/', 1) = public.my_student_id()::text);
drop policy if exists "chat files: teacher upload" on storage.objects;
create policy "chat files: teacher upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and public.is_teacher());
drop policy if exists "chat files: read" on storage.objects;
create policy "chat files: read" on storage.objects for select to authenticated
  using (bucket_id = 'chat-files' and (public.is_teacher() or split_part(name, '/', 1) = public.my_student_id()::text));
