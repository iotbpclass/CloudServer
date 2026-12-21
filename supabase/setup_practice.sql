-- =================================================================
-- 自动工程实作课 · 📝 语法练习（2026-12-21）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑（题库会用这份的内容盖过去，学生作答纪录不会删）。
--
-- practice_bank   题库：一个 Level 一周一行（L2_Wxx_语法练习.json 原样放 items）
-- practice_open   老师在课堂工作台按「📝 开放语法练习」：每班每周一行，开了就一直开着
-- practice_runs   学生每一次交（第一次就对才给 ⚡）
--
-- 学生看得到的周 = 老师按过开放的周 + 上课日期已经过了的周（停用周不算）
-- 答案不送到学生网页：没交过的题只拿得到 title、task、student_code；交过才看得到正确写法和 why
-- =================================================================

create table if not exists public.practice_bank (
  level      text not null,
  week       text not null check (week ~ '^W([1-9]|[12][0-9]|3[0-6])$'),
  items      jsonb not null check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (level, week)
);
create table if not exists public.practice_open (
  class_id   uuid not null references public.classes(id) on delete cascade,
  week       text not null check (week ~ '^W([1-9]|[12][0-9]|3[0-6])$'),
  opened_at  timestamptz not null default now(),
  primary key (class_id, week)
);
create table if not exists public.practice_runs (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id   uuid,
  level      text not null,
  week       text not null,
  no         int  not null,
  answers    text[] not null default '{}',
  marks      boolean[] not null default '{}',
  ok         boolean not null default false,
  first      boolean not null default false,
  bones      int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists practice_runs_sw on public.practice_runs (student_id, level, week, no);
create index if not exists practice_runs_cw on public.practice_runs (class_id, week);
create unique index if not exists practice_runs_first on public.practice_runs (student_id, level, week, no) where first;

alter table public.practice_bank enable row level security;
alter table public.practice_open enable row level security;
alter table public.practice_runs enable row level security;
drop policy if exists teacher_read on public.practice_bank;
create policy teacher_read on public.practice_bank for select to authenticated using (public.is_teacher());
drop policy if exists teacher_read on public.practice_open;
create policy teacher_read on public.practice_open for select to authenticated using (public.is_teacher());
drop policy if exists teacher_read on public.practice_runs;
create policy teacher_read on public.practice_runs for select to authenticated using (public.is_teacher());
revoke all on public.practice_bank, public.practice_open, public.practice_runs from anon;
revoke insert, update, delete on public.practice_bank, public.practice_open, public.practice_runs from authenticated;
grant select on public.practice_bank, public.practice_open, public.practice_runs to authenticated;

-- ---------- 批改：NFKC（全形变半形）、弯引号变直引号、头尾空白拿掉、中间连续空白当一个；大小写要对 ----------
create or replace function public.practice_norm(t text)
returns text language sql immutable as $$
  select regexp_replace(btrim(translate(normalize(coalesce(t, ''), NFKC), '“”‘’', '""''''')), '\s+', ' ', 'g');
$$;

-- ---------- 周次：W03 → W3 ----------
create or replace function public.practice_wk(w text)
returns text language sql immutable as $$
  select case when upper(btrim(w)) ~ '^W0*([1-9]|[12][0-9]|3[0-6])$' then 'W' || (substring(upper(btrim(w)) from '^W0*(\d+)$'))::int else null end;
$$;

-- ---------- 学生现在看得到哪些周 ----------
create or replace function public.practice_weeks_for(p_class uuid, p_level text)
returns table (week text, opened boolean, d date)
language sql stable security definer set search_path = public as $$
  with c as (select * from public.classes where id = p_class and not demo),
  today as (select (now() at time zone 'Asia/Kuala_Lumpur')::date t),
  off as (
    select jsonb_array_elements_text(coalesce((select value -> p_level -> 'off' from public.app_settings where key = 'course_layout'), '[]'::jsonb)) w
  )
  select b.week,
         exists (select 1 from public.practice_open o where o.class_id = p_class and o.week = b.week) as opened,
         case when (c.sessions ->> b.week) ~ '^\d{4}-\d{2}-\d{2}$' then (c.sessions ->> b.week)::date end as d
    from public.practice_bank b cross join c cross join today
   where b.level = p_level
     and (
       exists (select 1 from public.practice_open o where o.class_id = p_class and o.week = b.week)
       or ((c.sessions ->> b.week) ~ '^\d{4}-\d{2}-\d{2}$'
           and (c.sessions ->> b.week)::date < today.t
           and b.week not in (select w from off))
     );
$$;

-- ---------- 老师：开 / 收 ----------
create or replace function public.practice_open_set(p_class uuid, p_week text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lv text; dm boolean; n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select level, demo into lv, dm from public.classes where id = p_class;
  if lv is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if dm then return jsonb_build_object('ok', false, 'error', '体验班没有语法练习'); end if;
  select jsonb_array_length(items) into n from public.practice_bank where level = lv and week = p_week;
  if n is null then return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 没有语法练习题库'); end if;
  if p_on then
    insert into public.practice_open (class_id, week) values (p_class, p_week) on conflict do nothing;
  else
    delete from public.practice_open where class_id = p_class and week = p_week;
  end if;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- ---------- 老师：每个 Level／周有几题（课堂工作台按钮用，不带答案） ----------
create or replace function public.practice_bank_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.is_teacher() then
    coalesce((select jsonb_agg(jsonb_build_object('level', level, 'week', week, 'n', jsonb_array_length(items)) order by level, public.week_no(week))
                from public.practice_bank), '[]'::jsonb)
  else '[]'::jsonb end;
$$;

-- ---------- 老师：上传题库（L2_Wxx_语法练习.json 原样） ----------
create or replace function public.practice_bank_import(p_file jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lv text; wk text; it jsonb; i int := 0; nb int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  lv := btrim(coalesce(p_file ->> 'level', ''));
  wk := public.practice_wk(p_file ->> 'week');
  if lv = '' or wk is null then return jsonb_build_object('ok', false, 'error', '文件里要有 level 和 week（例如 "L2"、"W03"）'); end if;
  if jsonb_typeof(p_file -> 'items') <> 'array' or jsonb_array_length(p_file -> 'items') = 0 then
    return jsonb_build_object('ok', false, 'error', '文件里没有 items（题目）');
  end if;
  for it in select * from jsonb_array_elements(p_file -> 'items') loop
    i := i + 1;
    if jsonb_typeof(it -> 'answers') <> 'array' or coalesce(it ->> 'student_code', '') = '' or coalesce(it ->> 'code', '') = '' then
      return jsonb_build_object('ok', false, 'error', '第 ' || i || ' 题少了 code／answers／student_code');
    end if;
    nb := (char_length(it ->> 'student_code') - char_length(replace(it ->> 'student_code', '____', ''))) / 4;
    if nb <> jsonb_array_length(it -> 'answers') then
      return jsonb_build_object('ok', false, 'error', '第 ' || i || ' 题：student_code 有 ' || nb || ' 个 ____，answers 却有 ' || jsonb_array_length(it -> 'answers') || ' 个');
    end if;
  end loop;
  insert into public.practice_bank (level, week, items, updated_at) values (lv, wk, p_file -> 'items', now())
  on conflict (level, week) do update set items = excluded.items, updated_at = now();
  return jsonb_build_object('ok', true, 'level', lv, 'week', wk, 'n', i);
end $$;

-- ---------- 学生：我的语法练习 ----------
create or replace function public.my_practice()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me record; cls uuid; out jsonb;
begin
  select * into me from public.me_player();
  if me.o_kind is distinct from 'student' or me.o_class is null then return jsonb_build_object('ok', true, 'weeks', '[]'::jsonb); end if;
  if exists (select 1 from public.students where id = me.o_student and left_at is not null) then return jsonb_build_object('ok', true, 'weeks', '[]'::jsonb); end if;
  cls := me.o_class;
  select coalesce(jsonb_agg(jsonb_build_object(
           'week', w.week, 'opened', w.opened, 'date', w.d,
           'items', (
             select jsonb_agg(
                      jsonb_build_object('no', x.i, 'title', x.it ->> 'title', 'task', x.it ->> 'task',
                                         'student_code', x.it ->> 'student_code', 'blanks', jsonb_array_length(x.it -> 'answers'))
                      || coalesce((
                        select jsonb_build_object(
                                 'tries', count(*),
                                 'first_ok', bool_or(r.first and r.ok),
                                 'ever_ok', bool_or(r.ok),
                                 'bones', coalesce(sum(r.bones), 0),
                                 'last', (select jsonb_build_object('answers', to_jsonb(r2.answers), 'marks', to_jsonb(r2.marks), 'ok', r2.ok)
                                            from public.practice_runs r2
                                           where r2.student_id = me.o_student and r2.level = me.o_level and r2.week = w.week and r2.no = x.i
                                           order by r2.created_at desc limit 1),
                                 'code', x.it ->> 'code', 'answers', x.it -> 'answers', 'why', x.it ->> 'why')
                          from public.practice_runs r
                         where r.student_id = me.o_student and r.level = me.o_level and r.week = w.week and r.no = x.i
                        having count(*) > 0), '{}'::jsonb)
                      order by x.i)
               from public.practice_bank b, jsonb_array_elements(b.items) with ordinality x(it, i)
              where b.level = me.o_level and b.week = w.week)
         ) order by coalesce(w.d, '9999-12-31'::date) desc, public.week_no(w.week) desc), '[]'::jsonb)
    into out
    from public.practice_weeks_for(cls, me.o_level) w;
  return jsonb_build_object('ok', true, 'weeks', out, 'class_week', (select week from public.classes where id = cls));
end $$;

-- ---------- 学生：交一题 ----------
create or replace function public.practice_submit(p_week text, p_no int, p_answers text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare me record; it jsonb; ans jsonb; n int; k int; m boolean[] := '{}'; allok boolean := true; isfirst boolean; v_bones int := 0; a text;
begin
  select * into me from public.me_player();
  if me.o_kind is distinct from 'student' then return jsonb_build_object('ok', false, 'error', '只有正式学生可以做语法练习'); end if;
  if exists (select 1 from public.students where id = me.o_student and left_at is not null) then return jsonb_build_object('ok', false, 'error', '账号已经停用'); end if;
  if not exists (select 1 from public.practice_weeks_for(me.o_class, me.o_level) w where w.week = p_week) then
    return jsonb_build_object('ok', false, 'error', '这一周的语法练习还没开放');
  end if;
  select b.items -> (p_no - 1) into it from public.practice_bank b where b.level = me.o_level and b.week = p_week;
  if it is null or jsonb_typeof(it) <> 'object' then return jsonb_build_object('ok', false, 'error', '找不到这一题'); end if;
  ans := it -> 'answers'; n := jsonb_array_length(ans);
  if coalesce(array_length(p_answers, 1), 0) <> n then return jsonb_build_object('ok', false, 'error', '空格数量不对，重新整理再试'); end if;
  for k in 1..n loop
    a := p_answers[k];
    if a is null or char_length(a) > 200 then return jsonb_build_object('ok', false, 'error', '答案太长'); end if;
    m := m || (public.practice_norm(a) = public.practice_norm(ans ->> (k - 1)));
    if not m[k] then allok := false; end if;
  end loop;
  -- 一个人同一题同时交两次：锁住，只让一个当“第一次”
  perform pg_advisory_xact_lock(hashtext(me.o_student::text || '|' || me.o_level || '|' || p_week || '|' || p_no));
  isfirst := not exists (select 1 from public.practice_runs where student_id = me.o_student and level = me.o_level and week = p_week and no = p_no);
  if isfirst and allok then v_bones := 10; end if;
  insert into public.practice_runs (student_id, class_id, level, week, no, answers, marks, ok, first, bones)
  values (me.o_student, me.o_class, me.o_level, p_week, p_no, p_answers, m, allok, isfirst, v_bones);
  if v_bones > 0 then
    perform public.pet_give_internal(me.o_student, null, '📝 语法练习 ' || p_week || ' 第 ' || p_no || ' 题一次就对', v_bones, 0, 0, null, false);
  end if;
  return jsonb_build_object('ok', true, 'correct', allok, 'marks', to_jsonb(m), 'first', isfirst, 'bones', v_bones,
                            'code', it ->> 'code', 'answers', ans, 'why', it ->> 'why');
end $$;

-- ---------- 老师：全班结果 ----------
create or replace function public.practice_class_view(p_class uuid, p_week text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare lv text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select level into lv from public.classes where id = p_class;
  return jsonb_build_object(
    'ok', true,
    'level', lv,
    'items', coalesce((select items from public.practice_bank where level = lv and week = p_week), '[]'::jsonb),
    'opened', exists (select 1 from public.practice_open where class_id = p_class and week = p_week),
    'visible', exists (select 1 from public.practice_weeks_for(p_class, lv) w where w.week = p_week),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                            from public.students s where s.class_id = p_class and s.left_at is null), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('sid', r.student_id, 'no', r.no, 'answers', to_jsonb(r.answers), 'marks', to_jsonb(r.marks),
                                                          'ok', r.ok, 'first', r.first, 'at', r.created_at) order by r.created_at)
                        from public.practice_runs r
                        join public.students s on s.id = r.student_id and s.class_id = p_class
                       where r.level = lv and r.week = p_week), '[]'::jsonb));
end $$;

revoke all on function public.practice_norm(text) from public, anon;
revoke all on function public.practice_wk(text) from public, anon;
revoke all on function public.practice_weeks_for(uuid, text) from public, anon, authenticated;
revoke all on function public.practice_open_set(uuid, text, boolean) from public, anon;
revoke all on function public.practice_bank_list() from public, anon;
revoke all on function public.practice_bank_import(jsonb) from public, anon;
revoke all on function public.my_practice() from public, anon;
revoke all on function public.practice_submit(text, int, text[]) from public, anon;
revoke all on function public.practice_class_view(uuid, text) from public, anon;
grant execute on function public.practice_norm(text) to authenticated;
grant execute on function public.practice_wk(text) to authenticated;
grant execute on function public.practice_weeks_for(uuid, text) to service_role;
grant execute on function public.practice_open_set(uuid, text, boolean) to authenticated;
grant execute on function public.practice_bank_list() to authenticated;
grant execute on function public.practice_bank_import(jsonb) to authenticated;
grant execute on function public.my_practice() to authenticated;
grant execute on function public.practice_submit(text, int, text[]) to authenticated;
grant execute on function public.practice_class_view(uuid, text) to authenticated;

-- ---------- L2 题库（L2_全年整包_20261221 的 语法练习题库/，26 周 44 题）----------
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W1', $pb$[{"no": 1, "title": "setup() 和 loop()", "task": "把空位补齐：开机设 D8 为输出，然后一直亮", "code": "void ⟦setup⟧() {\n  // 开机只做一次：D8 设为输出\n  pinMode(8, ⟦OUTPUT⟧);\n}\n\nvoid ⟦loop⟧() {\n  // 一直重复：D8 输出高电平\n  digitalWrite(8, ⟦HIGH⟧);\n}", "why": "setup 只做一次；loop 一直重复。OUTPUT、HIGH 都要大写。", "answers": ["setup", "OUTPUT", "loop", "HIGH"], "student_code": "void ____() {\n  // 开机只做一次：D8 设为输出\n  pinMode(8, ____);\n}\n\nvoid ____() {\n  // 一直重复：D8 输出高电平\n  digitalWrite(8, ____);\n}"}, {"no": 2, "title": "digitalWrite 和 delay", "task": "D8 亮 3 秒、灭 0.2 秒", "code": "void setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  // D8 亮 3 秒\n  digitalWrite(8, ⟦HIGH⟧);\n  delay(⟦3000⟧);\n  // D8 灭 0.2 秒\n  digitalWrite(8, ⟦LOW⟧);\n  delay(⟦200⟧);\n}", "why": "秒换成毫秒要乘 1000：3 秒 = 3000，0.2 秒 = 200。写成 delay(3) 只等 0.003 秒。", "answers": ["HIGH", "3000", "LOW", "200"], "student_code": "void setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  // D8 亮 3 秒\n  digitalWrite(8, ____);\n  delay(____);\n  // D8 灭 0.2 秒\n  digitalWrite(8, ____);\n  delay(____);\n}"}, {"no": 3, "title": "分号、大括号、注解", "task": "补上漏掉的符号", "code": "void setup() ⟦{⟧\n  pinMode(8, OUTPUT)⟦;⟧\n  digitalWrite(8, HIGH)⟦;⟧\n⟦}⟧\n⟦//⟧ 这一行是注解，Arduino 不执行\nvoid loop() {\n}", "why": "一句写完加分号；有几个 { 就要有几个 }；// 后面是注解。", "answers": ["{", ";", ";", "}", "//"], "student_code": "void setup() ____\n  pinMode(8, OUTPUT)____\n  digitalWrite(8, HIGH)____\n____\n____ 这一行是注解，Arduino 不执行\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W2', $pb$[{"no": 1, "title": "digitalRead 和变量", "task": "读 D4 的按钮，存进变量 button", "code": "void setup() {\n  pinMode(4, ⟦INPUT⟧);\n}\n\nvoid loop() {\n  int ⟦button⟧ = ⟦digitalRead⟧(4);\n}", "why": "读输入：pinMode 设 INPUT，再用 digitalRead(脚位)，结果放进 int 变量。", "answers": ["INPUT", "button", "digitalRead"], "student_code": "void setup() {\n  pinMode(4, ____);\n}\n\nvoid loop() {\n  int ____ = ____(4);\n}"}, {"no": 2, "title": "if / else", "task": "按下 D4 → D8 亮；没按 → D8 灭", "code": "void setup() {\n  pinMode(4, INPUT);\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  int button = digitalRead(4);\n  ⟦if⟧ (button == HIGH) {\n    digitalWrite(8, ⟦HIGH⟧);\n  } ⟦else⟧ {\n    digitalWrite(8, ⟦LOW⟧);\n  }\n}", "why": "if 成立做第一段，不成立做 else 那一段，两段只会做一段。", "answers": ["if", "HIGH", "else", "LOW"], "student_code": "void setup() {\n  pinMode(4, INPUT);\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  int button = digitalRead(4);\n  ____ (button == HIGH) {\n    digitalWrite(8, ____);\n  } ____ {\n    digitalWrite(8, ____);\n  }\n}"}, {"no": 3, "title": "= 和 ==", "task": "先把 count 设成 0；再比较 count 是不是 3", "code": "void setup() {\n  pinMode(8, OUTPUT);\n  int count ⟦=⟧ 0;\n  if (count ⟦==⟧ 3) {\n    digitalWrite(8, HIGH);\n  }\n}\n\nvoid loop() {\n}", "why": "一个 = 是“放进去”（赋值）；两个 == 是“比一比”（比较）。if 里面要用 ==。", "answers": ["=", "=="], "student_code": "void setup() {\n  pinMode(8, OUTPUT);\n  int count ____ 0;\n  if (count ____ 3) {\n    digitalWrite(8, HIGH);\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W3', $pb$[{"no": 1, "title": "millis()", "task": "每 2 秒印一次开机到现在的毫秒数", "code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println(⟦millis⟧());\n  delay(⟦2000⟧);\n}", "why": "millis() 是开机到现在过了几毫秒；2 秒 = 2000 毫秒。", "answers": ["millis", "2000"], "student_code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println(____());\n  delay(____);\n}"}, {"no": 2, "title": "unsigned long 和时间差", "task": "按 D4 记下时间；按完满 3 秒，D8 灭", "code": "⟦unsigned long⟧ pressTime = 0;\n\nvoid setup() {\n  pinMode(4, INPUT);\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  if (digitalRead(4) == HIGH) {\n    digitalWrite(8, HIGH);\n    pressTime = ⟦millis()⟧;\n  }\n  if (⟦millis()⟧ - pressTime >= ⟦3000⟧) {\n    digitalWrite(8, LOW);\n  }\n}", "why": "millis 的数字很大，要用 unsigned long 放；现在 − 那时 = 过了多久。", "answers": ["unsigned long", "millis()", "millis()", "3000"], "student_code": "____ pressTime = 0;\n\nvoid setup() {\n  pinMode(4, INPUT);\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  if (digitalRead(4) == HIGH) {\n    digitalWrite(8, HIGH);\n    pressTime = ____;\n  }\n  if (____ - pressTime >= ____) {\n    digitalWrite(8, LOW);\n  }\n}"}, {"no": 3, "title": "else if", "task": "90 分以上印 A，60 分以上印 B，其他印 C", "code": "void setup() {\n  Serial.begin(9600);\n  int score = 75;\n  if (score >= 90) {\n    Serial.println(\"A\");\n  } ⟦else if⟧ (score >= ⟦60⟧) {\n    Serial.println(\"B\");\n  } ⟦else⟧ {\n    Serial.println(\"C\");\n  }\n}\n\nvoid loop() {\n}", "why": "由上往下检查，第一个成立的那段才做；都不成立就做 else。", "answers": ["else if", "60", "else"], "student_code": "void setup() {\n  Serial.begin(9600);\n  int score = 75;\n  if (score >= 90) {\n    Serial.println(\"A\");\n  } ____ (score >= ____) {\n    Serial.println(\"B\");\n  } ____ {\n    Serial.println(\"C\");\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W4', $pb$[{"no": 1, "title": "#include 和物件", "task": "借用 HCSR04 库，建立物件 sonar（Trig 9、Echo 10）", "code": "⟦#include⟧ <HCSR04.h>\nUltraSonicDistanceSensor ⟦sonar⟧(9, 10);\n\nvoid setup() {\n}\n\nvoid loop() {\n}", "why": "#include 借用库；类型名后面写你取的物件名字。", "answers": ["#include", "sonar"], "student_code": "____ <HCSR04.h>\nUltraSonicDistanceSensor ____(9, 10);\n\nvoid setup() {\n}\n\nvoid loop() {\n}"}, {"no": 2, "title": "Serial", "task": "打开串口（9600），每秒印一次 Hello", "code": "void setup() {\n  Serial.⟦begin⟧(⟦9600⟧);\n}\n\nvoid loop() {\n  Serial.⟦println⟧(\"Hello\");\n  delay(1000);\n}", "why": "begin 只在 setup 写一次；println 印一行。速度要跟监视器一样。", "answers": ["begin", "9600", "println"], "student_code": "void setup() {\n  Serial.____(____);\n}\n\nvoid loop() {\n  Serial.____(\"Hello\");\n  delay(1000);\n}"}, {"no": 3, "title": "物件.函数", "task": "叫 sonar 量距离并印出来", "code": "#include <HCSR04.h>\nUltraSonicDistanceSensor sonar(9, 10);\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  float cm = ⟦sonar⟧.⟦measureDistanceCm⟧();\n  Serial.println(cm);\n  delay(200);\n}", "why": "物件名 . 函数()：sonar.measureDistanceCm() 回传距离。", "answers": ["sonar", "measureDistanceCm"], "student_code": "#include <HCSR04.h>\nUltraSonicDistanceSensor sonar(9, 10);\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  float cm = ____.____();\n  Serial.println(cm);\n  delay(200);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W5', $pb$[{"no": 1, "title": "tone()", "task": "D8 响 1500 Hz 0.3 秒，等 1 秒，一直重复", "code": "void setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  ⟦tone⟧(8, ⟦1500⟧, ⟦300⟧);\n  delay(1000);\n}", "why": "tone(脚, 频率, 时长)：时长是毫秒，0.3 秒 = 300。", "answers": ["tone", "1500", "300"], "student_code": "void setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  ____(8, ____, ____);\n  delay(1000);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W6', $pb$[{"no": 1, "title": "setCursor 和 print", "task": "第 2 行第 1 格印 Hello", "code": "#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\nvoid setup() {\n  lcd.init();\n  lcd.backlight();\n  lcd.⟦setCursor⟧(⟦0⟧, ⟦1⟧);\n  lcd.⟦print⟧(\"Hello\");\n}\n\nvoid loop() {\n}", "why": "setCursor(格, 行) 都从 0 数起：第 2 行是 1，第 1 格是 0。", "answers": ["setCursor", "0", "1", "print"], "student_code": "#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\n\nvoid setup() {\n  lcd.init();\n  lcd.backlight();\n  lcd.____(____, ____);\n  lcd.____(\"Hello\");\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W7', $pb$[{"no": 1, "title": "void 函数", "task": "写一个 beep() 函数，在 loop 里呼叫它", "code": "⟦void⟧ beep() {\n  tone(8, 1000, 200);\n  delay(500);\n}\n\nvoid setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  ⟦beep⟧();\n}", "why": "定义用 void 名字() { }；呼叫写名字();", "answers": ["void", "beep"], "student_code": "____ beep() {\n  tone(8, 1000, 200);\n  delay(500);\n}\n\nvoid setup() {\n  pinMode(8, OUTPUT);\n}\n\nvoid loop() {\n  ____();\n}"}, {"no": 2, "title": "return", "task": "score ≥ 60 回传 1，否则回传 0", "code": "int score = 75;\n\n⟦int⟧ pass() {\n  if (score >= 60) {\n    ⟦return⟧ 1;\n  }\n  return ⟦0⟧;\n}\n\nvoid setup() {\n  Serial.begin(9600);\n  Serial.println(pass());\n}\n\nvoid loop() {\n}", "why": "要回传整数，函数前面写 int；return 把答案交回去。", "answers": ["int", "return", "0"], "student_code": "int score = 75;\n\n____ pass() {\n  if (score >= 60) {\n    ____ 1;\n  }\n  return ____;\n}\n\nvoid setup() {\n  Serial.begin(9600);\n  Serial.println(pass());\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W8', $pb$[{"no": 1, "title": "函数参数", "task": "写 beepTimes(int n)，呼叫 beepTimes(3)", "code": "void beepTimes(⟦int⟧ n) {\n  Serial.println(n);\n}\n\nvoid setup() {\n  Serial.begin(9600);\n  beepTimes(⟦3⟧);\n}\n\nvoid loop() {\n}", "why": "参数写在括号里：类型 + 名字；呼叫时把数字放进括号。", "answers": ["int", "3"], "student_code": "void beepTimes(____ n) {\n  Serial.println(n);\n}\n\nvoid setup() {\n  Serial.begin(9600);\n  beepTimes(____);\n}\n\nvoid loop() {\n}"}, {"no": 2, "title": "String", "task": "把宠物名字 Lucky 存起来并印出来", "code": "⟦String⟧ pet = ⟦\"Lucky\"⟧;\n\nvoid setup() {\n  Serial.begin(9600);\n  Serial.println(pet);\n}\n\nvoid loop() {\n}", "why": "文字用 String，内容要用双引号包起来。", "answers": ["String", "\"Lucky\""], "student_code": "____ pet = ____;\n\nvoid setup() {\n  Serial.begin(9600);\n  Serial.println(pet);\n}\n\nvoid loop() {\n}"}, {"no": 3, "title": "#define", "task": "帮脚位 8 取名字 BUZZER", "code": "⟦#define⟧ BUZZER ⟦8⟧\n\nvoid setup() {\n  pinMode(BUZZER, OUTPUT);\n}\n\nvoid loop() {\n}", "why": "#define 名字 数字，最后不加分号。", "answers": ["#define", "8"], "student_code": "____ BUZZER ____\n\nvoid setup() {\n  pinMode(BUZZER, OUTPUT);\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W9', $pb$[{"no": 1, "title": "analogRead", "task": "读 A2 的值，存进 v，印出来", "code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = ⟦analogRead⟧(⟦A2⟧);\n  Serial.println(v);\n  delay(200);\n}", "why": "analogRead(模拟脚) 回传 0–1023。", "answers": ["analogRead", "A2"], "student_code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = ____(____);\n  Serial.println(v);\n  delay(200);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W10', $pb$[{"no": 1, "title": "bool", "task": "用 bool 记住“按过了没有”，一开始没按过", "code": "⟦bool⟧ pressed = ⟦false⟧;\n\nvoid setup() {\n  pinMode(4, INPUT);\n}\n\nvoid loop() {\n  if (digitalRead(4) == HIGH) {\n    pressed = ⟦true⟧;\n  }\n}", "why": "bool 只放 true／false：一开始 false，按了变 true。", "answers": ["bool", "false", "true"], "student_code": "____ pressed = ____;\n\nvoid setup() {\n  pinMode(4, INPUT);\n}\n\nvoid loop() {\n  if (digitalRead(4) == HIGH) {\n    pressed = ____;\n  }\n}"}, {"no": 2, "title": "&& 和 ||", "task": "温度 20–30 之间印 OK；低于 10 或高于 40 印 Danger", "code": "void setup() {\n  Serial.begin(9600);\n  int t = 25;\n  if (t >= 20 ⟦&&⟧ t <= 30) {\n    Serial.println(\"OK\");\n  }\n  if (t < 10 ⟦||⟧ t > 40) {\n    Serial.println(\"Danger\");\n  }\n}\n\nvoid loop() {\n}", "why": "“之间”两边都要成立用 &&；“其中一个”用 ||。", "answers": ["&&", "||"], "student_code": "void setup() {\n  Serial.begin(9600);\n  int t = 25;\n  if (t >= 20 ____ t <= 30) {\n    Serial.println(\"OK\");\n  }\n  if (t < 10 ____ t > 40) {\n    Serial.println(\"Danger\");\n  }\n}\n\nvoid loop() {\n}"}, {"no": 3, "title": "!", "task": "灯没开着的时候才印 off", "code": "bool lightOn = false;\n\nvoid setup() {\n  Serial.begin(9600);\n  if (⟦!⟧lightOn) {\n    Serial.println(\"off\");\n  }\n}\n\nvoid loop() {\n}", "why": "! 把 true／false 反过来：!lightOn = 灯没开着。", "answers": ["!"], "student_code": "bool lightOn = false;\n\nvoid setup() {\n  Serial.begin(9600);\n  if (____lightOn) {\n    Serial.println(\"off\");\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W12', $pb$[{"no": 1, "title": "变量型别", "task": "选对型别：人数、开机时间、温度 25.5", "code": "⟦int⟧ people = 12;\n⟦unsigned long⟧ bootTime = millis();\n⟦float⟧ temp = 25.5;\n\nvoid setup() {\n}\n\nvoid loop() {\n}", "why": "一般整数 int；millis 用 unsigned long；有小数用 float。", "answers": ["int", "unsigned long", "float"], "student_code": "____ people = 12;\n____ bootTime = millis();\n____ temp = 25.5;\n\nvoid setup() {\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W13', $pb$[{"no": 1, "title": "isnan", "task": "读湿度；读不到印 Error，读到就印数字", "code": "#include <DHT.h>\nDHT dht(4, DHT11);\n\nvoid setup() {\n  Serial.begin(9600);\n  dht.begin();\n}\n\nvoid loop() {\n  float h = dht.readHumidity();\n  if (⟦isnan⟧(h)) {\n    Serial.println(⟦\"Error\"⟧);\n  } else {\n    Serial.println(h);\n  }\n  delay(2000);\n}", "why": "isnan(h) 判断 h 是不是“不是数字”（读失败）。", "answers": ["isnan", "\"Error\""], "student_code": "#include <DHT.h>\nDHT dht(4, DHT11);\n\nvoid setup() {\n  Serial.begin(9600);\n  dht.begin();\n}\n\nvoid loop() {\n  float h = dht.readHumidity();\n  if (____(h)) {\n    Serial.println(____);\n  } else {\n    Serial.println(h);\n  }\n  delay(2000);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W14', $pb$[{"no": 1, "title": "const", "task": "把蜂鸣器脚位 8 和门槛 30 写成 const", "code": "⟦const⟧ int BUZZER = 8;\nconst int LIMIT = ⟦30⟧;\n\nvoid setup() {\n  pinMode(⟦BUZZER⟧, OUTPUT);\n}\n\nvoid loop() {\n}", "why": "const 写在最上面；之后用名字，要改只改一个地方。", "answers": ["const", "30", "BUZZER"], "student_code": "____ int BUZZER = 8;\nconst int LIMIT = ____;\n\nvoid setup() {\n  pinMode(____, OUTPUT);\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W15', $pb$[{"no": 1, "title": "map", "task": "把 0–1023 换成 0–100（百分比）", "code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  int pct = ⟦map⟧(v, 0, ⟦1023⟧, 0, ⟦100⟧);\n  Serial.println(pct);\n  delay(200);\n}", "why": "map(值, 原最小, 原最大, 新最小, 新最大)。", "answers": ["map", "1023", "100"], "student_code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  int pct = ____(v, 0, ____, 0, ____);\n  Serial.println(pct);\n  delay(200);\n}"}, {"no": 2, "title": "constrain", "task": "把 speed 限制在 0–255", "code": "void setup() {\n  Serial.begin(9600);\n  int speed = 300;\n  speed = ⟦constrain⟧(speed, ⟦0⟧, ⟦255⟧);\n  Serial.println(speed);\n}\n\nvoid loop() {\n}", "why": "constrain(值, 最小, 最大)：300 超过 255，夹回 255。", "answers": ["constrain", "0", "255"], "student_code": "void setup() {\n  Serial.begin(9600);\n  int speed = 300;\n  speed = ____(speed, ____, ____);\n  Serial.println(speed);\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W16', $pb$[{"no": 1, "title": "找最大值", "task": "一直记住读到最大的数字", "code": "int best = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  if (v ⟦>⟧ best) {\n    best = ⟦v⟧;\n  }\n  Serial.println(best);\n}", "why": "新的比纪录大，就把纪录换成新的。", "answers": [">", "v"], "student_code": "int best = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  if (v ____ best) {\n    best = ____;\n  }\n  Serial.println(best);\n}"}, {"no": 2, "title": "找最小值", "task": "lo 一开始放什么？一直记住最小的数字", "code": "int lo = ⟦1023⟧;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  if (v < lo) {\n    lo = ⟦v⟧;\n  }\n  Serial.println(lo);\n}", "why": "lo 先放最大的 1023，随便读到什么都会比它小。", "answers": ["1023", "v"], "student_code": "int lo = ____;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int v = analogRead(A0);\n  if (v < lo) {\n    lo = ____;\n  }\n  Serial.println(lo);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W17', $pb$[{"no": 1, "title": "i++", "task": "每秒加 1，印出来", "code": "int count = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  count⟦++⟧;\n  Serial.println(count);\n  delay(1000);\n}", "why": "count++ 就是 count = count + 1。", "answers": ["++"], "student_code": "int count = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  count____;\n  Serial.println(count);\n  delay(1000);\n}"}, {"no": 2, "title": "i--", "task": "从 10 倒数到 0", "code": "int n = 10;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (n > 0) {\n    n⟦--⟧;\n    Serial.println(n);\n  }\n  delay(1000);\n}", "why": "n-- 就是 n = n - 1。", "answers": ["--"], "student_code": "int n = 10;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (n > 0) {\n    n____;\n    Serial.println(n);\n  }\n  delay(1000);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W18', $pb$[{"no": 1, "title": "for", "task": "印出 0 到 9", "code": "void setup() {\n  Serial.begin(9600);\n  for (int i = ⟦0⟧; i < ⟦10⟧; ⟦i++⟧) {\n    Serial.println(i);\n  }\n}\n\nvoid loop() {\n}", "why": "i 从 0 开始，i < 10 才做，每次加 1：0、1、…、9。", "answers": ["0", "10", "i++"], "student_code": "void setup() {\n  Serial.begin(9600);\n  for (int i = ____; i < ____; ____) {\n    Serial.println(i);\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W19', $pb$[{"no": 1, "title": "平滑", "task": "旧的占 8 成、新的占 2 成", "code": "float smooth = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int level = analogRead(A0);\n  smooth = ⟦0.8⟧ * smooth + ⟦0.2⟧ * level;\n  Serial.println(smooth);\n  delay(25);\n}", "why": "0.8 × 旧 + 0.2 × 新：加起来是 100%。", "answers": ["0.8", "0.2"], "student_code": "float smooth = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int level = analogRead(A0);\n  smooth = ____ * smooth + ____ * level;\n  Serial.println(smooth);\n  delay(25);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W21', $pb$[{"no": 1, "title": "安静多久", "task": "按钮按着就更新时间；印出放开几秒", "code": "unsigned long last = 0;\n\nvoid setup() {\n  pinMode(2, INPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (digitalRead(2) == HIGH) {\n    last = ⟦millis()⟧;\n  }\n  Serial.println((millis() - last) / ⟦1000⟧);\n  delay(200);\n}", "why": "按着时 last 一直更新；放开后 millis() − last 越来越大，/ 1000 变成秒。", "answers": ["millis()", "1000"], "student_code": "unsigned long last = 0;\n\nvoid setup() {\n  pinMode(2, INPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (digitalRead(2) == HIGH) {\n    last = ____;\n  }\n  Serial.println((millis() - last) / ____);\n  delay(200);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W22', $pb$[{"no": 1, "title": "switch／case", "task": "mode 是 1 印 One，2 印 Two，其他印 Other", "code": "int mode = 2;\n\nvoid setup() {\n  Serial.begin(9600);\n  ⟦switch⟧ (mode) {\n    ⟦case⟧ 1:\n      Serial.println(\"One\");\n      break;\n    case 2:\n      Serial.println(\"Two\");\n      break;\n    ⟦default⟧:\n      Serial.println(\"Other\");\n      break;\n  }\n}\n\nvoid loop() {\n}", "why": "switch 看 mode，跳到对的 case；都不是就到 default。", "answers": ["switch", "case", "default"], "student_code": "int mode = 2;\n\nvoid setup() {\n  Serial.begin(9600);\n  ____ (mode) {\n    ____ 1:\n      Serial.println(\"One\");\n      break;\n    case 2:\n      Serial.println(\"Two\");\n      break;\n    ____:\n      Serial.println(\"Other\");\n      break;\n  }\n}\n\nvoid loop() {\n}"}, {"no": 2, "title": "break", "task": "每个 case 做完要跳出来", "code": "int light = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n  switch (light) {\n    case 0:\n      Serial.println(\"Red\");\n      ⟦break⟧;\n    case 1:\n      Serial.println(\"Green\");\n      ⟦break⟧;\n  }\n}\n\nvoid loop() {\n}", "why": "没有 break：印完 Red 会继续往下印 Green。", "answers": ["break", "break"], "student_code": "int light = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n  switch (light) {\n    case 0:\n      Serial.println(\"Red\");\n      ____;\n    case 1:\n      Serial.println(\"Green\");\n      ____;\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W23', $pb$[{"no": 1, "title": "map 反过来", "task": "反过来换算：1023 → 0%，0 → 100%", "code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int raw = analogRead(A0);\n  // 1023 → 0%，0 → 100%\n  int pct = map(raw, ⟦1023⟧, ⟦0⟧, 0, 100);\n  Serial.println(pct);\n  delay(250);\n}", "why": "原本的范围可以反过来写：大的放前面，换出来就反过来。", "answers": ["1023", "0"], "student_code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int raw = analogRead(A0);\n  // 1023 → 0%，0 → 100%\n  int pct = map(raw, ____, ____, 0, 100);\n  Serial.println(pct);\n  delay(250);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W24', $pb$[{"no": 1, "title": "+=", "task": "每秒加 5 分", "code": "int score = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  score ⟦+=⟧ 5;\n  Serial.println(score);\n  delay(1000);\n}", "why": "score += 5 就是 score = score + 5。", "answers": ["+="], "student_code": "int score = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  score ____ 5;\n  Serial.println(score);\n  delay(1000);\n}"}, {"no": 2, "title": "-=", "task": "从 100 每秒减 10，减到 0 停", "code": "int energy = 100;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (energy > 0) {\n    energy ⟦-=⟧ ⟦10⟧;\n  }\n  Serial.println(energy);\n  delay(1000);\n}", "why": "energy -= 10 就是 energy = energy - 10。", "answers": ["-=", "10"], "student_code": "int energy = 100;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (energy > 0) {\n    energy ____ ____;\n  }\n  Serial.println(energy);\n  delay(1000);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W25', $pb$[{"no": 1, "title": "绘图器格式", "task": "画两条线：A0 叫 Light，A1 叫 Soil", "code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.print(\"Light:\");\n  Serial.print(analogRead(A0));\n  Serial.print(⟦\",\"⟧);\n  Serial.print(\"Soil:\");\n  Serial.⟦println⟧(analogRead(A1));\n  delay(50);\n}", "why": "两条线中间用逗号；最后用 println 结束这一行。", "answers": ["\",\"", "println"], "student_code": "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.print(\"Light:\");\n  Serial.print(analogRead(A0));\n  Serial.print(____);\n  Serial.print(\"Soil:\");\n  Serial.____(analogRead(A1));\n  delay(50);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W26', $pb$[{"no": 1, "title": "两个门槛", "task": "≥ 40 变湿，≤ 25 才回到干", "code": "bool wet = false;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int pct = map(analogRead(A0), 900, 350, 0, 100);\n  if (⟦!wet⟧ && pct >= 40) {\n    wet = true;\n  } else if (wet && pct <= ⟦25⟧) {\n    wet = false;\n  }\n  Serial.println(wet);\n  delay(250);\n}", "why": "还没湿才检查上门槛；已经湿才检查下门槛。", "answers": ["!wet", "25"], "student_code": "bool wet = false;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  int pct = map(analogRead(A0), 900, 350, 0, 100);\n  if (____ && pct >= 40) {\n    wet = true;\n  } else if (wet && pct <= ____) {\n    wet = false;\n  }\n  Serial.println(wet);\n  delay(250);\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W27', $pb$[{"no": 1, "title": "case 合并", "task": "1 和 2 都印 Small，3 印 Big", "code": "int n = 2;\n\nvoid setup() {\n  Serial.begin(9600);\n  switch (n) {\n    case 1:\n    case ⟦2⟧:\n      Serial.println(\"Small\");\n      ⟦break⟧;\n    case 3:\n      Serial.println(\"Big\");\n      break;\n  }\n}\n\nvoid loop() {\n}", "why": "case 1: 下面没有 break，会接着做 case 2 那段。", "answers": ["2", "break"], "student_code": "int n = 2;\n\nvoid setup() {\n  Serial.begin(9600);\n  switch (n) {\n    case 1:\n    case ____:\n      Serial.println(\"Small\");\n      ____;\n    case 3:\n      Serial.println(\"Big\");\n      break;\n  }\n}\n\nvoid loop() {\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();
insert into public.practice_bank (level, week, items, updated_at) values ('L2', 'W29', $pb$[{"no": 1, "title": "各自的计时器", "task": "A0 每 0.5 秒读一次，A1 每 2 秒读一次", "code": "unsigned long lastA = 0;\nunsigned long lastB = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (millis() - lastA >= ⟦500⟧) {\n    lastA = millis();\n    Serial.println(analogRead(A0));\n  }\n  if (millis() - ⟦lastB⟧ >= 2000) {\n    lastB = millis();\n    Serial.println(analogRead(A1));\n  }\n}", "why": "每个零件一个计时器，节奏各自不同。", "answers": ["500", "lastB"], "student_code": "unsigned long lastA = 0;\nunsigned long lastB = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  if (millis() - lastA >= ____) {\n    lastA = millis();\n    Serial.println(analogRead(A0));\n  }\n  if (millis() - ____ >= 2000) {\n    lastB = millis();\n    Serial.println(analogRead(A1));\n  }\n}"}]$pb$::jsonb, now())
on conflict (level, week) do update set items = excluded.items, updated_at = now();

select '语法练习题库' as 项目, count(*) || ' 周、' || sum(jsonb_array_length(items)) || ' 题' as 结果 from public.practice_bank where level = 'L2';
