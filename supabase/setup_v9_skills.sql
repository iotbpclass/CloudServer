-- V9-2 + V9-3 宠物系统 V9：技能记忆系统 + 每日 3 题改成宠物来问
-- 2026-12-22 林伟航决定（设计见项目文件 claude/宠物系统V9设计.md）：
--   一个课程周 = 宠物的一个技能（名字用那周的主题）。技能记在「学生」身上：还没领养也照记。
--   学会：那周的题答对（同一周的题答对一半以上）。复习答对 → 记得更久（1 → 3 → 7 → 14 → 30 天）；答错 → 回到 1 天。
--   到复习日 = 🟡 快忘了；过了复习日 3 天 = ⚪ 忘了。忘了不扣健康，只是技能变灰。
--   一天里同一个技能最多升一级；还没到复习日先答对，不升级。
--   长大改看「学会过几个技能」：3 / 8 / 16 / 28 → 小朋友 / 少年 / 大人 / IoT 工程师。只升不降。
--   体验班（没有正式课程）照旧用星星长大。现有测试宠物不补技能，从零开始。
--   每日 3 题出题：① 快忘了 / 忘了的技能 ② 到期再考的错题 ③ 上过但还没学会的周 ④ 补满；能量照旧。
--   当堂问答也记技能。
-- 整段在一个 transaction 里：任何一步出错就全部不改。
begin;

-- ===== 1. 技能表 =====
create table if not exists public.pet_skills (
  student_id uuid not null references public.students(id) on delete cascade,
  level text not null,
  week text not null,
  box integer not null default 0 check (box between 0 and 4),
  due date not null,
  learned_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (student_id, level, week)
);
alter table public.pet_skills enable row level security;   -- 只经过下面的函数读写
alter table public.daily_sets add column if not exists skills jsonb;

-- ===== 2. 小工具 =====
create or replace function public.skill_topic(p_level text, p_week text) returns text
  language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif((select btrim(topic) from public.course_weeks where level = p_level and week = p_week), ''), p_week);
$$;

create or replace function public.skill_state(p_due date) returns text
  language sql stable set search_path to 'public' as $$
  select case when public.today_myt() < p_due then 'ok' when public.today_myt() < p_due + 3 then 'soon' else 'gone' end;
$$;

create or replace function public.pet_skill_stage(p_n integer) returns integer
  language sql immutable as $$
  select case when p_n >= 28 then 4 when p_n >= 16 then 3 when p_n >= 8 then 2 when p_n >= 3 then 1 else 0 end;
$$;

create or replace function public.pet_stage_for(p public.pets) returns integer
  language sql stable security definer set search_path to 'public' as $$
  select case when p.student_id is not null
              then public.pet_skill_stage((select count(*)::int from public.pet_skills where student_id = p.student_id))
              else public.pet_stage(p.xp) end;
$$;

create or replace function public.pet_skill_summary(p_student uuid) returns jsonb
  language sql stable security definer set search_path to 'public' as $$
  select case when p_student is null then null else (
    select jsonb_build_object('learned', count(*),
             'ok',   count(*) filter (where public.skill_state(due) = 'ok'),
             'soon', count(*) filter (where public.skill_state(due) = 'soon'),
             'gone', count(*) filter (where public.skill_state(due) = 'gone'),
             'thresholds', '[0,3,8,16,28]'::jsonb,
             'list', coalesce(jsonb_agg(jsonb_build_object('level', level, 'week', week, 'topic', public.skill_topic(level, week),
                                 'state', public.skill_state(due), 'box', box, 'due', due)
                               order by level, nullif(regexp_replace(week, '\D', '', 'g'), '')::int), '[]'::jsonb))
      from public.pet_skills where student_id = p_student) end;
$$;

create or replace function public.skill_pet(p_student uuid) returns jsonb
  language sql stable security definer set search_path to 'public' as $$
  select (select jsonb_build_object('name', p.name, 'species', p.species, 'stage', public.pet_stage_for(p))
            from public.pets p where p.student_id = p_student);
$$;

-- 每一题：宠物要怎么问（技能名字 + 现在的状态：new 还没学会 / ok / soon / gone）
create or replace function public.skill_ask(p_student uuid, q jsonb) returns jsonb
  language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('topic', public.skill_topic(split_part(q->>'id', '|', 1), q->>'week'),
           'skill', coalesce((select public.skill_state(k.due) from public.pet_skills k
                               where k.student_id = p_student and k.level = split_part(q->>'id', '|', 1) and k.week = q->>'week'), 'new'));
$$;

-- ===== 3. 长大（看学会几个技能；长到最大送 300 ⚡，只送一次）=====
create or replace function public.pet_skill_grow_internal(p_student uuid, p_before integer, p_after integer) returns void
  language plpgsql security definer set search_path to 'public' as $$
declare p public.pets; s0 int := public.pet_skill_stage(p_before); s1 int := public.pet_skill_stage(p_after);
begin
  if s1 <= s0 then return; end if;
  select * into p from public.pets where student_id = p_student;
  if p.id is null then return; end if;
  perform public.pet_log_internal(p.id, '🎉 ' || case when public.pet_is_bot(p.species) then '升级了！现在是「' else '长大了！现在是「' end
                                         || public.pet_stage_name(p.species, s1) || '」（学会了 ' || p_after || ' 个技能）');
  if s1 >= 4 and not coalesce((p.stats->>'grown_bonus')::boolean, false) then
    update public.pets set bones = bones + 300, stats = stats || '{"grown_bonus":true}'::jsonb where id = p.id;
    perform public.pet_log_internal(p.id, '⚡ 长到最大，送你 300 ⚡！');
  end if;
end $$;

-- ===== 4. 记一次技能 =====
-- 回传：learned 学会了 / up 记得更久 / early 还没到复习日（不升级）/ reset 学歪了 / none 答错又还没学会 / same 今天已经记过
create or replace function public.skill_hit(p_student uuid, p_level text, p_week text, p_ok boolean) returns text
  language plpgsql security definer set search_path to 'public' as $$
declare
  r public.pet_skills;
  d date := public.today_myt();
  iv int[] := array[1, 3, 7, 14, 30];
  n0 int; nb int; pid uuid;
begin
  if p_student is null or coalesce(p_level, '') = '' or coalesce(p_week, '') = '' then return 'none'; end if;
  select * into r from public.pet_skills where student_id = p_student and level = p_level and week = p_week for update;
  if r.student_id is null then
    if not p_ok then return 'none'; end if;
    select count(*) into n0 from public.pet_skills where student_id = p_student;
    insert into public.pet_skills (student_id, level, week, box, due) values (p_student, p_level, p_week, 0, d + 1)
      on conflict do nothing;
    if not found then return 'same'; end if;
    select id into pid from public.pets where student_id = p_student;
    if pid is not null then perform public.pet_log_internal(pid, '🧠 学会了「' || public.skill_topic(p_level, p_week) || '」！'); end if;
    perform public.pet_skill_grow_internal(p_student, n0, n0 + 1);
    return 'learned';
  end if;
  if (r.last_at at time zone 'Asia/Kuala_Lumpur')::date >= d then return 'same'; end if;
  if p_ok then
    if d < r.due then
      update public.pet_skills set last_at = now() where student_id = p_student and level = p_level and week = p_week;
      return 'early';
    end if;
    nb := least(4, r.box + 1);
    update public.pet_skills set box = nb, due = d + iv[nb + 1], last_at = now()
     where student_id = p_student and level = p_level and week = p_week;
    return 'up';
  end if;
  update public.pet_skills set box = 0, due = d + 1, last_at = now() where student_id = p_student and level = p_level and week = p_week;
  return 'reset';
end $$;

-- 只有其他函数能记技能 / 让宠物长大；学生不能直接叫
revoke all on function public.skill_hit(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.pet_skill_grow_internal(uuid, integer, integer) from public, anon, authenticated;

-- ===== 6. 当堂问答记技能 =====
create or replace function public.quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean) returns public.quiz_results
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.quiz_sessions;
  st public.students;
  r public.quiz_results;
  mk boolean[];
  sc int;
  n int;
  prac boolean;
  b int;
  x int;
begin
  select * into s from public.quiz_sessions where id = p_sess;
  select * into st from public.students where id = p_student;
  select * into r from public.quiz_results where session_id = p_sess and student_id = p_student;
  if r.id is not null then return r; end if;
  n := jsonb_array_length(s.qs);
  select coalesce(array_agg(public.quiz_is_right(q, p_answers[i]) order by i), '{}') into mk
    from jsonb_array_elements(s.qs) with ordinality t(q, i);
  sc := (select count(*) from unnest(mk) m where m);
  prac := exists (select 1 from public.quiz_paid where student_id = p_student and week = s.week);
  b := case when prac then 0 else sc * 3 end;
  x := case when not prac and n > 0 and sc = n then 1 else 0 end;
  insert into public.quiz_results (session_id, student_id, name, answers, marks, score, total, bones, xp, practice, battle)
  values (p_sess, p_student, st.name, (select coalesce(array_agg(coalesce(p_answers[i], '') order by i), '{}') from generate_series(1, n) i),
          mk, sc, n, b, x, prac, p_battle)
  returning * into r;
  if not prac then
    insert into public.quiz_paid (student_id, week) values (p_student, s.week) on conflict do nothing;
    if b > 0 or x > 0 then
      perform public.pet_give_internal(p_student, null,
        '📝 ' || s.week || case when p_battle then ' Boss 战' else ' 当堂问答' end || '答对 ' || sc || '/' || n || '，+' || b || ' ⚡'
        || case when x > 0 then '，全对 +1 经验！' else '' end, b, x, 0, null, false);
    end if;
  end if;
  -- V9：每一周的题，答对一半以上 = 宠物学会 / 复习那一周的技能
  perform public.skill_hit(p_student, s.level, wk.week, wk.ok)
     from (select qq->>'week' as week, (count(*) filter (where mk[ii::int])) * 2 >= count(*) as ok
             from jsonb_array_elements(s.qs) with ordinality t(qq, ii)
            where qq ? 'week' group by qq->>'week') wk;
  return r;
end $$;

-- ===== 7. 每日 3 题：宠物来问 =====
create or replace function public.daily_get() returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  c public.classes;
  d date := public.today_myt();
  mx int;
  picks jsonb := '[]'::jsonb;
  r record;
  n0 int;
  qid1 text;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入（名字 + PIN）。'); end if;
  if exists (select 1 from public.daily_sets where student_id = st.id and day = d) then return public.daily_view(st.id, d); end if;
  select * into c from public.classes where id = st.class_id;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的班。'); end if;
  mx := greatest(1, least(36, coalesce(public.week_no(c.week), 1)));
  -- V9 出题顺序：① 宠物快忘了 / 忘了的技能（优先挑以前答错的那题）② 到期要再考的错题
  --             ③ 已经上过、宠物还没学会的周（教它新技能）④ 补满 3 题；最近 5 天出过的不再出
  for r in select k.level, k.week from public.pet_skills k
            where k.student_id = st.id and k.level = c.level and k.due <= d
              and not (k.week = any (public._class_off(c.id)))
            order by k.due, k.week limit 3 loop
    qid1 := null;
    select c0.qid into qid1 from (
        select rv.qid, 0 as pri, rv.qid as tie from public.daily_review rv
         where rv.student_id = st.id and split_part(rv.qid, '|', 1) = r.level and split_part(rv.qid, '|', 2) = r.week
        union all
        select r.level || '|' || r.week || '|' || (y.i - 1), 1, md5(st.id::text || d::text || y.i)
          from jsonb_array_elements(public.quiz_week_qs(r.level, r.week)) with ordinality y(q, i)) c0
     where not exists (select 1 from public.daily_sets s, jsonb_array_elements(s.qs) sq
                        where s.student_id = st.id and s.day > d - 5 and sq->>'id' = c0.qid)
     order by c0.pri, c0.tie limit 1;
    if qid1 is not null and public.daily_q(qid1, '技能') is not null then
      picks := picks || jsonb_build_array(public.daily_q(qid1, '技能'));
    end if;
  end loop;
  if jsonb_array_length(picks) < 3 then
    for r in select rv.qid from public.daily_review rv
              where rv.student_id = st.id and rv.due <= d and split_part(rv.qid, '|', 1) = c.level
                and not exists (select 1 from jsonb_array_elements(picks) p where p->>'id' = rv.qid)
              order by rv.due, rv.qid limit 3 - jsonb_array_length(picks) loop
      if public.daily_q(r.qid, '复习') is not null then picks := picks || jsonb_build_array(public.daily_q(r.qid, '复习')); end if;
    end loop;
  end if;
  if jsonb_array_length(picks) < 3 then
    for r in
      select qid from (
        select distinct on (n) c.level || '|W' || n || '|' || (i - 1) as qid, n
          from generate_series(1, mx) n
          cross join lateral jsonb_array_elements(public.quiz_week_qs(c.level, 'W' || n)) with ordinality x(q, i)
         where not (('W' || n) = any (public._class_off(c.id)))
           and not exists (select 1 from public.pet_skills k where k.student_id = st.id and k.level = c.level and k.week = 'W' || n)
           and not exists (select 1 from jsonb_array_elements(picks) p where split_part(p->>'id', '|', 2) = 'W' || n)
         order by n, md5(st.id::text || d::text || n || '-' || i)) u
       order by md5(st.id::text || d::text || u.n)
       limit 3 - jsonb_array_length(picks)
    loop
      picks := picks || jsonb_build_array(public.daily_q(r.qid, '新技能'));
    end loop;
  end if;
  while jsonb_array_length(picks) < 3 loop
    n0 := jsonb_array_length(picks);
    for r in
      select c.level || '|W' || n || '|' || (i - 1) as qid
        from generate_series(1, mx) n
        cross join lateral jsonb_array_elements(public.quiz_week_qs(c.level, 'W' || n)) with ordinality x(q, i)
       where not (('W' || n) = any (public._class_off(c.id)))
         and not exists (select 1 from jsonb_array_elements(picks) p where p->>'id' = c.level || '|W' || n || '|' || (i - 1))
         and not exists (select 1 from public.daily_sets s, jsonb_array_elements(s.qs) sq
                          where s.student_id = st.id and s.day > d - 5 and sq->>'id' = c.level || '|W' || n || '|' || (i - 1))
       -- 三题尽量不同周（同一周两题，宠物的反应会混在一起）
       order by exists (select 1 from jsonb_array_elements(picks) p where split_part(p->>'id', '|', 2) = 'W' || n),
                md5(st.id::text || d::text || n || '-' || i)
       limit 1
    loop
      picks := picks || jsonb_build_array(public.daily_q(r.qid, '每日'));
    end loop;
    exit when jsonb_array_length(picks) = n0;   -- 没题可补了
  end loop;
  if jsonb_array_length(picks) = 0 then return jsonb_build_object('ok', false, 'error', '你的 Level 还没有题目。'); end if;
  insert into public.daily_sets (student_id, day, qs) values (st.id, d, picks) on conflict do nothing;
  return public.daily_view(st.id, d);
end $$;

create or replace function public.daily_submit(p_answers text[]) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  d date := public.today_myt();
  ds public.daily_sets;
  ans text[];
  n int; ok int := 0; i int; q jsonb; isok boolean; rv public.daily_review;
  v_bones int; v_xp int; sk jsonb;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入（名字 + PIN）。'); end if;
  select * into ds from public.daily_sets where student_id = st.id and day = d for update;
  if ds.student_id is null then return jsonb_build_object('ok', false, 'error', '今天的题目还没拿，重新整理一下。'); end if;
  if ds.done_at is not null then return public.daily_view(st.id, d); end if;
  n := jsonb_array_length(ds.qs);
  select coalesce(array_agg(left(btrim(coalesce(p_answers[k], '')), 120) order by k), '{}') into ans from generate_series(1, n) k;
  for i in 1..n loop
    q := ds.qs -> (i - 1);
    isok := public.quiz_is_right(q, ans[i]);
    if isok then ok := ok + 1; end if;
    select * into rv from public.daily_review where student_id = st.id and qid = q->>'id';
    if not isok then
      insert into public.daily_review (student_id, qid, due, box) values (st.id, q->>'id', d + 2, 0)
      on conflict (student_id, qid) do update set due = d + 2, box = 0;
    elsif rv.student_id is not null then
      if rv.box >= 1 then delete from public.daily_review where student_id = st.id and qid = rv.qid;
      else update public.daily_review set box = rv.box + 1, due = d + 7 where student_id = st.id and qid = rv.qid; end if;
    end if;
  end loop;
  v_bones := ok * 3; v_xp := case when ok = n then 1 else 0 end;
  -- V9：同一周的题答对一半以上 = 宠物学会 / 复习那周的技能；结果存起来给画面显示宠物的反应
  select coalesce(jsonb_agg(jsonb_build_object('week', wk.week, 'topic', public.skill_topic(wk.level, wk.week),
                                               'res', public.skill_hit(st.id, wk.level, wk.week, wk.good)) order by wk.week), '[]'::jsonb)
    into sk
    from (select split_part(qq->>'id', '|', 1) as level, split_part(qq->>'id', '|', 2) as week,
                 (count(*) filter (where public.quiz_is_right(qq, ans[ii::int]))) * 2 >= count(*) as good
            from jsonb_array_elements(ds.qs) with ordinality t(qq, ii) group by 1, 2) wk;
  update public.daily_sets set answers = ans, score = ok, bones = v_bones, xp = v_xp, done_at = now(), skills = sk where student_id = st.id and day = d;
  if v_bones > 0 or v_xp > 0 then
    perform public.pet_give_internal(st.id, null, '📝 每日 3 题答对 ' || ok || ' 题', v_bones, v_xp, 0, null, false);
  end if;
  if ok >= 2 then perform public.pet_discharge_internal(st.id, null, '📝 每日 3 题答对 ' || ok || ' 题'); end if;   -- 住院的宠物接回家
  return public.daily_view(st.id, d);
end $$;

create or replace function public.daily_view(p_student uuid, p_day date) returns jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare ds public.daily_sets; seed text;
begin
  select * into ds from public.daily_sets where student_id = p_student and day = p_day;
  if ds.student_id is null then return jsonb_build_object('ok', true, 'none', true); end if;
  seed := p_student::text || p_day::text;
  if ds.done_at is null then
    return jsonb_build_object('ok', true, 'done', false, 'day', p_day, 'streak', public.daily_streak(p_student), 'pet', public.skill_pet(p_student),
      'qs', (select jsonb_agg(public.quiz_public(q, seed) || public.skill_ask(p_student, q) order by i) from jsonb_array_elements(ds.qs) with ordinality x(q, i)));
  end if;
  return jsonb_build_object('ok', true, 'done', true, 'day', p_day, 'streak', public.daily_streak(p_student),
    'score', ds.score, 'total', jsonb_array_length(ds.qs), 'bones', ds.bones, 'xp', ds.xp,
    'pet', public.skill_pet(p_student), 'skills', coalesce(ds.skills, '[]'::jsonb),
    'review', (select jsonb_agg(public.quiz_review(q, ds.answers[i], seed)
                                || jsonb_build_object('topic', public.skill_topic(split_part(q->>'id', '|', 1), q->>'week'))
                                order by i) from jsonb_array_elements(ds.qs) with ordinality x(q, i)));
end $$;

-- ===== 8. 长大看技能（pet_json / pet_brief / 好友参观 / 徽章「长大」/ 星星不再让正式学生的宠物长大）=====
create or replace function public.pet_json(p public.pets) returns jsonb
    LANGUAGE sql STABLE
    AS $$
  select case when p.id is null then null else
    jsonb_build_object('id', p.id, 'species', p.species, 'name', p.name, 'hp', p.hp, 'bones', p.bones, 'xp', p.xp,
      'owned', to_jsonb(p.owned), 'wear', p.wear, 'room', p.room, 'hospital', p.hospital, 'born', p.born,
      'log', p.log, 'stats', p.stats, 'stage', public.pet_stage_for(p), 'skills', public.pet_skill_summary(p.student_id), 'max_hp', 100,
      'bond', p.bond, 'bond_lv', public.bond_lv(p.bond), 'badge_show', to_jsonb(p.badge_show)) end;
$$;

create or replace function public.pet_brief(p public.pets) returns jsonb
    LANGUAGE sql STABLE
    AS $$
  select case when p.id is null then null else
    jsonb_build_object('id', p.id, 'species', p.species, 'name', p.name, 'hp', p.hp, 'hospital', p.hospital,
      'xp', p.xp, 'bones', p.bones, 'stage', public.pet_stage_for(p), 'wear', p.wear, 'max_hp', 100,
      'bond_lv', public.bond_lv(p.bond)) end;
$$;

create or replace function public.friend_visit(p_fid uuid) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  o public.students;
  p public.pets;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '只有好友才能参观'); end if;
  select * into o from public.students where id = case when f.a = me.id then f.b else f.a end;
  select * into p from public.pets where student_id = o.id;
  if p.id is not null then perform public.pet_tick_internal(p.id); select * into p from public.pets where id = p.id; end if;
  return jsonb_build_object('ok', true, 'fid', f.id, 'name', o.name, 'cls', public.fr_cls_name(o.class_id),
    'pts', f.pts, 'lv', public.fr_lv(f.pts), 'title', f.title,
    'pet', case when p.id is null then null else jsonb_build_object('species', p.species, 'name', p.name, 'hp', p.hp, 'hospital', p.hospital,
             'xp', p.xp, 'stage', public.pet_stage_for(p), 'wear', p.wear, 'room', p.room, 'owned', to_jsonb(p.owned), 'max_hp', 100,
             'bond_lv', public.bond_lv(p.bond), 'badge_show', to_jsonb(p.badge_show), 'born', p.born) end,
    'badges', coalesce((select jsonb_object_agg(badge, at) from public.student_badges where student_id = o.id), '{}'::jsonb),
    'defs', public.badge_defs());
end $$;

create or replace function public.badge_check_internal(p_student uuid) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  have text[];
  got text[] := '{}';
  p public.pets;
  d jsonb;
  k text;
  outj jsonb := '[]'::jsonb;
begin
  if p_student is null then return '[]'::jsonb; end if;
  select coalesce(array_agg(badge), '{}') into have from public.student_badges where student_id = p_student;
  select * into p from public.pets where student_id = p_student;

  -- 交 Code、上课
  if not 'first_code' = any(have) and exists (select 1 from public.submissions where student_id = p_student) then got := got || 'first_code'::text; end if;
  if not ('att4' = any(have) and 'att12' = any(have)) then
    declare r int := public.att_best_run(p_student);
    begin
      if r >= 4 and not 'att4' = any(have) then got := got || 'att4'::text; end if;
      if r >= 12 and not 'att12' = any(have) then got := got || 'att12'::text; end if;
    end;
  end if;
  if not 'att_year' = any(have) and exists (
      select 1 from (select extract(year from date) y, count(*) filter (where attend <> '缺') pres, count(*) filter (where attend = '缺') ab
                       from public.progress_all_internal(p_student) where true and attend <> '' and date is not null group by 1) x
       where pres >= 40 and ab = 0) then got := got || 'att_year'::text; end if;
  if not 'c1_first' = any(have) and exists (select 1 from public.progress_all_internal(p_student) where true and public.complete_rank(complete) >= 2) then got := got || 'c1_first'::text; end if;
  if not 'triple' = any(have) and exists (select 1 from public.progress_all_internal(p_student) where true and public.complete_rank(complete) >= 3) then got := got || 'triple'::text; end if;
  if not 'c2_20' = any(have) and (select count(*) from public.progress_all_internal(p_student) where true and public.complete_rank(complete) >= 3) >= 20 then got := got || 'c2_20'::text; end if;
  if not 'home10' = any(have) and (select count(*) from public.submissions where student_id = p_student and home) >= 10 then got := got || 'home10'::text; end if;

  -- 挑战页
  if not ('daily7' = any(have) and 'daily30' = any(have)) then
    declare r int := public.daily_best_run(p_student);
    begin
      if r >= 7 and not 'daily7' = any(have) then got := got || 'daily7'::text; end if;
      if r >= 30 and not 'daily30' = any(have) then got := got || 'daily30'::text; end if;
    end;
  end if;
  if not 'daily100' = any(have) and (select count(*) from public.daily_sets where student_id = p_student and done_at is not null) >= 100 then got := got || 'daily100'::text; end if;
  declare
    nd int; nw int; nf int;
  begin
    select count(*) filter (where kind = 'det'), count(*) filter (where kind = 'wire'), count(*) filter (where xp >= 1)
      into nd, nw, nf from public.chal_runs where student_id = p_student and done;
    if nd >= 10 and not 'det10' = any(have) then got := got || 'det10'::text; end if;
    if nd >= 30 and not 'det30' = any(have) then got := got || 'det30'::text; end if;
    if nw >= 10 and not 'wire10' = any(have) then got := got || 'wire10'::text; end if;
    if nw >= 30 and not 'wire30' = any(have) then got := got || 'wire30'::text; end if;
    if nf >= 20 and not 'first20' = any(have) then got := got || 'first20'::text; end if;
  end;

  -- Boss 战
  if not 'boss1' = any(have) and exists (select 1 from public.battle_players bp join public.quiz_battles b on b.id = bp.battle_id
                                          where bp.student_id = p_student and b.won) then got := got || 'boss1'::text; end if;
  if not 'boss6' = any(have) and (select count(distinct b.boss) from public.battle_players bp join public.quiz_battles b on b.id = bp.battle_id
                                   where bp.student_id = p_student and b.won and b.kind = 'boss') >= 6 then got := got || 'boss6'::text; end if;
  if not 'boss_perfect' = any(have) and exists (select 1 from public.battle_players bp where bp.student_id = p_student and bp.done
                                                  and cardinality(bp.marks) > 0 and (select bool_and(coalesce(m, false)) from unnest(bp.marks) m)) then got := got || 'boss_perfect'::text; end if;
  if not 'comeback' = any(have) and exists (select 1 from public.battle_players bp join public.quiz_battles b on b.id = bp.battle_id
                                              where bp.student_id = p_student and b.won and b.broke) then got := got || 'comeback'::text; end if;

  -- 宠物
  if p.id is not null then
    if not 'adopt' = any(have) then got := got || 'adopt'::text; end if;
    if not 'grown' = any(have) and public.pet_stage_for(p) >= 4 then got := got || 'grown'::text; end if;
    if not 'rescued' = any(have) and coalesce((p.stats->>'rescued')::int, 0) >= 1 then got := got || 'rescued'::text; end if;
    if not 'shop15' = any(have) and coalesce((p.stats->>'buy')::int, 0) >= 15 then got := got || 'shop15'::text; end if;
    if not 'room6' = any(have) and jsonb_array_length(coalesce(p.room, '[]'::jsonb)) >= 6 then got := got || 'room6'::text; end if;
    if not 'bond10' = any(have) and public.bond_lv(p.bond) >= 10 then got := got || 'bond10'::text; end if;
  end if;

  -- 好友
  if not 'friend1' = any(have) and exists (select 1 from public.friendships where (a = p_student or b = p_student) and status = 'ok') then got := got || 'friend1'::text; end if;
  if not 'gift20' = any(have) and (select count(*) from public.friend_events where from_id = p_student and kind = 'gift') >= 20 then got := got || 'gift20'::text; end if;
  if not 'feed20' = any(have) and (select count(*) from public.friend_events where from_id = p_student and kind = 'feed') >= 20 then got := got || 'feed20'::text; end if;
  if not 'legend' = any(have) and exists (select 1 from public.friendships where (a = p_student or b = p_student) and status = 'ok' and pts >= 800) then got := got || 'legend'::text; end if;

  foreach k in array got loop
    insert into public.student_badges (student_id, badge) values (p_student, k) on conflict do nothing;
    if not found then continue; end if;
    select x into d from jsonb_array_elements(public.badge_defs()) x where x->>'id' = k;
    perform public.pet_give_internal(p_student, null,
      '🏅 拿到徽章「' || (d->>'nm') || '」' || case when d ? 'item' then '，送你 ' || coalesce((select ic || ' ' || nm from public.pet_items where id = d->>'item'), '')
                                         when d ? 'bones' then '，送你 ' || (d->>'bones') || ' ⚡' else '' end,
      coalesce((d->>'bones')::int, 0), 0, 0, d->>'item', false);
    outj := outj || jsonb_build_array(d);
  end loop;
  return outj;
end $$;

create or replace function public.pet_grow_internal(p_pet uuid, p_before integer) returns void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets;
  st0 int := public.pet_stage(p_before);
  st1 int;
begin
  select * into p from public.pets where id = p_pet;
  if p.student_id is not null then return; end if;   -- V9：正式学生的宠物看学会几个技能长大（pet_skill_grow_internal），星星不再让它长大
  st1 := public.pet_stage(p.xp);
  if st1 > st0 then
    perform public.pet_log_internal(p_pet, '🎉 ' || case when public.pet_is_bot(p.species) then '升级了！现在是「' else '长大了！现在是「' end
                                           || public.pet_stage_name(p.species, st1) || '」');
    if st1 >= 4 and not coalesce((p.stats->>'grown_bonus')::boolean, false) then
      update public.pets set bones = bones + 300, stats = stats || '{"grown_bonus":true}'::jsonb where id = p_pet;
      perform public.pet_log_internal(p_pet, '⚡ 长到最大，送你 300 ⚡！');
    end if;
  end if;
end $$;

commit;

select 'pet_skills table' as what, (select count(*) from public.pet_skills)::text as n
union all select 'daily_sets.skills column', (select count(*) from information_schema.columns where table_name = 'daily_sets' and column_name = 'skills')::text
union all select 'skill_hit callable by students', has_function_privilege('authenticated', 'public.skill_hit(uuid, text, text, boolean)', 'execute')::text
union all select 'L1 weeks with topic', (select count(*) from public.course_weeks where level = 'L1' and btrim(topic) <> '')::text;
