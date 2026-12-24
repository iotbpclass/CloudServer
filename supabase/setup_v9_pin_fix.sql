-- =====================================================================
-- V9：PIN 安全修补（2026-12-24）
-- 在 setup_v9_pin_first.sql 之后跑。可以重复跑，不会改到任何学生现在的 PIN。
-- （以后如果重跑 setup_v9_pin_first.sql，这份也要再跑一次）
--
-- 修什么：
--  1. PIN 检查用的内部函数只给资料库自己用
--  2. 老师重设 PIN → 已经登入的装置马上失效，也不能抢先再设一次 PIN
--  3. 老师重设 PIN → 「错 10 次锁 10 分钟」一起解开，学生马上可以登入
--  4. 改名 / 恢复已离开的学生，刚好跟别人同名又同 PIN → 自动换一个预设 PIN，不会报错
-- =====================================================================

-- ---------- 1. 内部函数锁起来 ----------
revoke all on function public._default_pin(text, uuid) from public, anon, authenticated;
revoke all on function public._pin_rule(public.students, text) from public, anon, authenticated;
revoke all on function public._students_pin_default() from public, anon, authenticated;
revoke all on function public.set_first_pin(text) from public, anon;
grant execute on function public.set_first_pin(text) to authenticated;

-- ---------- 2. 这个装置的登入是不是已经被踢掉 ----------
-- 查不到资料（没有 session_id、或读不到 auth.sessions）一律当作「没被踢」，不会误锁学生
create or replace function public._session_dead()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare sid text; dead boolean := false;
begin
  sid := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
  if coalesce(sid, '') = '' then return false; end if;
  execute 'select exists (select 1 from auth.sessions) and not exists (select 1 from auth.sessions where id = $1::uuid)' into dead using sid;
  return coalesce(dead, false);
exception when others then
  return false;
end $$;
revoke all on function public._session_dead() from public, anon, authenticated;

-- ---------- 2 + 3. 老师重设 PIN ----------
create or replace function public.regen_pin(p_student uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p text; st public.students;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into st from public.students where id = p_student;
  if st.id is null then raise exception '找不到这个学生'; end if;
  p := public._default_pin(st.name, p_student);
  -- 解绑登入账号（跟「设为已离开」同一招）：旧装置马上变成没登入；学生下次用 PIN 登入会自动绑回来
  update public.students set pin = p, pin_changed_at = null, auth_user_id = null where id = p_student;
  -- 旧装置的登入纪录也删掉；删不到也不影响重设
  if st.auth_user_id is not null then
    begin
      execute 'delete from auth.sessions where user_id = $1' using st.auth_user_id;
    exception when others then null;
    end;
  end if;
  -- 打错太多次被锁的，一起解开
  delete from private.login_failures where name_key = left(public._name_key(st.name), 40);
  return p;
end $$;
revoke all on function public.regen_pin(uuid) from public, anon;
grant execute on function public.regen_pin(uuid) to authenticated;

-- 第一次登入设 PIN：被踢掉的装置不能设
create or replace function public.set_first_pin(p_new text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students; n text := btrim(coalesce(p_new, '')); e text;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null or public._session_dead() then
    return jsonb_build_object('ok', false, 'relogin', true, 'error', '老师重设了你的 PIN，请重新登入'); end if;
  if me.pin_changed_at is not null then return jsonb_build_object('ok', false, 'error', '你已经设过 PIN 了，要改请到「更多 → 改登入 PIN」'); end if;
  e := public._pin_rule(me, n);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  update public.students set pin = n, pin_changed_at = now() where id = me.id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 4. 改名 / 恢复时撞到「同名同 PIN」→ 自动换预设 PIN ----------
create or replace function public._students_pin_clash()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.left_at is null
     and (public._name_key(new.name) is distinct from public._name_key(old.name) or old.left_at is not null)
     and exists (select 1 from public.students s where s.id <> new.id and s.left_at is null
                  and public._name_key(s.name) = public._name_key(new.name) and s.pin = new.pin) then
    new.pin := public._default_pin(new.name, new.id);
    new.pin_changed_at := null;
  end if;
  return new;
end $$;
revoke all on function public._students_pin_clash() from public, anon, authenticated;
drop trigger if exists students_pin_clash on public.students;
create trigger students_pin_clash before update of name, left_at on public.students
  for each row execute function public._students_pin_clash();

-- ---------- 跑完看这里：三格都要是 ✅ ----------
select case when not has_function_privilege('anon', 'public._pin_rule(public.students, text)', 'execute')
             and not has_function_privilege('authenticated', 'public._pin_rule(public.students, text)', 'execute')
             and not has_function_privilege('anon', 'public._default_pin(text, uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public._default_pin(text, uuid)', 'execute')
            then '✅' else '❌ 截图给 Claude' end as "PIN 不能再被乱猜",
       case when to_regclass('auth.sessions') is not null and has_table_privilege('auth.sessions', 'delete') and has_table_privilege('auth.sessions', 'select')
            then '✅' else '❌ 截图给 Claude' end as "重设 PIN 会踢掉旧装置",
       case when exists (select 1 from pg_trigger where tgname = 'students_pin_clash' and tgrelid = 'public.students'::regclass)
            then '✅' else '❌ 截图给 Claude' end as "同名同 PIN 自动处理";
