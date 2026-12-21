-- =================================================================
-- 自动工程实作课 · V7 安全修补（2026-12-21）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- P1-15：inv_need 只给后台函数用，学生叫不到（老师页照旧，因为是透过 inv_alerts／inv_purchase 拿）
-- P1-05：同组交 Code 时，同组同学同一个任务已经被验收 → 不盖掉他的作品；回传 kept 名单
--        （以 2026-12-21 线上的 submit_code 为底，只加这几行）
-- =================================================================

revoke all on function public.inv_need(integer) from public, anon, authenticated;
grant execute on function public.inv_need(integer) to service_role;

create or replace function public.submit_code(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[], p_kind text DEFAULT 'ino'::text, p_file text DEFAULT ''::text, p_photos text[] DEFAULT '{}'::text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  c public.classes;
  is_home boolean;
  d date;
  gid uuid;
  members uuid[];
  member_names text[];
  pname text;
  pid uuid;
  m uuid;
  mname text;
  existed boolean;
  updated_self boolean := false;
  rv boolean := false;
  dk text := '';
  was_checked boolean;
  kept text[] := '{}';
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有分到班，请老师在追踪表帮你选班。'; end if;
  if c.archived then raise exception '这个班已经结束（归档），现在交不了。下载文件还是可以。'; end if;
  p_kind := case when p_kind = 'mblock' then 'mblock' else 'ino' end;
  p_photos := coalesce(p_photos, '{}');
  -- 文件一定要是自己刚上传的（student-files 里自己的资料夹）
  if coalesce(p_file, '') <> '' and split_part(p_file, '/', 1) <> auth.uid()::text then raise exception '文件路径不对，请重新上传。'; end if;
  if exists (select 1 from unnest(p_photos) x where split_part(x, '/', 1) <> auth.uid()::text) then raise exception '照片路径不对，请重新上传。'; end if;
  if array_length(p_photos, 1) > 3 then raise exception '照片最多 3 张。'; end if;
  if p_kind = 'mblock' then
    if coalesce(p_file, '') = '' then raise exception '还没选 .mblock 文件。'; end if;
    p_code := '';
  elsif coalesce(btrim(p_code), '') = '' then raise exception '代码是空的，贴了 code 才能提交。'; end if;
  if length(p_code) > 200000 then raise exception '代码太长了，是不是贴错东西？'; end if;
  if p_task not in ('基础', '挑战1', '挑战2') then p_task := '基础'; end if;
  if p_board not in ('Arduino Uno', 'ESP32') then p_board := 'Arduino Uno'; end if;

  -- 老师按了开始上课、而且是今天 → 在中心交（算出席）；不然就是在家交
  is_home := not (c.open and c.date = public.today_myt());
  d := case when is_home then public.today_myt() else c.date end;
  -- 第5批：在中心、今天是复习课或成品化日 → 记成复习课自己的 Code（不算进任何一个 W、不动 W 的进度和出席）
  dk := case when is_home then '' else public._special_day(c.id, d) end;
  rv := dk <> '';

  -- 同组同学（共用一台电脑）：一定要是同班名单上的，最多再 3 位
  members := array[me.id];
  member_names := array[me.name];
  foreach pname in array coalesce(p_partners, '{}') loop
    pname := btrim(regexp_replace(coalesce(pname, ''), '\s+', ' ', 'g'));
    continue when pname = '' or lower(pname) = lower(me.name);
    select id, name into pid, mname from public.students
     where class_id = c.id and lower(name) = lower(pname) limit 1;
    if pid is null then raise exception '「%」不在这个班的名单里，同组同学只能选同班的。', pname; end if;
    continue when pid = any(members);
    members := members || pid;
    member_names := member_names || mname;
  end loop;
  if array_length(members, 1) > 4 then raise exception '一台电脑最多 4 个人一起交。'; end if;
  gid := case when array_length(members, 1) > 1 then gen_random_uuid() else null end;

  foreach m in array members loop
    select name into mname from public.students where id = m;
    select exists (select 1 from public.submissions where student_id = m and class_id = c.id and week = c.week and date = d and task = p_task) into existed;
    if m = me.id then updated_self := existed; end if;
    -- V7（P1-05）：同组同学这个任务已经被老师验收了 → 不盖掉他的作品（自己的照旧可以重交）
    select coalesce(bool_or(checked), false) into was_checked from public.submissions
     where student_id = m and class_id = c.id and week = c.week and date = d and task = p_task;
    if m <> me.id and was_checked then kept := kept || mname; continue; end if;
    insert into public.submissions as s (student_id, name, class_id, class_name, level, week, date, slot, task, board, problem,
                                         code, log, home, group_id, partners, submitted_by, checked, checked_at, kind, file_path, photos, review, day_kind)
    values (m, mname, c.id, c.name, c.level, c.week, d, coalesce(c.time, ''), p_task, p_board, left(coalesce(p_problem, ''), 300),
            p_code, left(coalesce(p_log, ''), 20000), is_home, gid,
            array(select x from unnest(member_names) x where x <> mname), case when gid is null then '' else me.name end, false, null, p_kind, coalesce(p_file, ''), p_photos, rv, dk)
    on conflict (student_id, class_id, week, date, task) where student_id is not null do update
      set name = excluded.name, class_name = excluded.class_name, slot = excluded.slot, board = excluded.board,
          problem = excluded.problem, code = excluded.code, log = excluded.log, home = excluded.home,
          group_id = excluded.group_id, partners = excluded.partners, submitted_by = excluded.submitted_by,
          checked = false, checked_at = null, created_at = now(),
          kind = excluded.kind, file_path = excluded.file_path, photos = excluded.photos, review = excluded.review, day_kind = excluded.day_kind;

    continue when rv;   -- 复习课 / 成品化日：不动 W 的进度、出席、待检查
    -- 进度：在中心交 → 自动打出席（只填空白的，老师标的「缺」不会被改）；完成度只标「待检查」
    insert into public.progress (student_id, week, class_id, date) values (m, c.week, c.id, d)
    on conflict (student_id, week) do nothing;
    if not is_home then
      update public.progress set attend = '✓' where student_id = m and week = c.week and attend = '';
    end if;
    update public.progress set class_id = coalesce(class_id, c.id), date = coalesce(date, d) where student_id = m and week = c.week;
    perform public.refresh_pending_internal(m, c.week);
  end loop;

  return jsonb_build_object('ok', true, 'updated', updated_self, 'class_name', c.name, 'week', c.week, 'task', p_task,
                            'home', is_home, 'review', rv, 'day_kind', dk, 'date', d, 'partners', to_jsonb(member_names[2:]), 'kept', to_jsonb(kept));
end $$;
