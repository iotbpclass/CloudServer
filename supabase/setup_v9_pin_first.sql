-- =====================================================================
-- V9：学生 PIN 预设 000000，第一次登入一定要换（2026-12-24）
-- 可以重复跑，不会改到任何学生现在的 PIN。
-- （把全部学生改成 000000 的是另一份：reset_pins_000000.sql，只跑一次）
--
-- ⚠ 跑完这份一定要接着跑 setup_v9_pin_fix.sql（把内部函数锁起来、重设 PIN 会踢掉旧装置）
--
-- 改了什么：
--  1. PIN 不用全校唯一，改成「同一个名字里不能重复」（登入本来就是名字 + PIN）
--  2. 新加的学生预设 000000；同名的第二个人自动变 000001、第三个 000002……
--  3. 老师按「重设 PIN」= 回到预设，学生下次登入又要换
--  4. 学生第一次登入（还没换过 PIN）会被要求设自己的 PIN，不能跳过
-- =====================================================================

-- 名字比对用（跟登入时一样：去头尾空白、多个空白变一个、不分大小写）
create or replace function public._name_key(p text)
returns text language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'));
$$;

-- 这个名字现在可以用的预设 PIN：000000，被同名的人用了就 000001……
create or replace function public._default_pin(p_name text, p_self uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare i int := 0; p text;
begin
  loop
    p := lpad(i::text, 6, '0');
    exit when not exists (select 1 from public.students s
                           where public._name_key(s.name) = public._name_key(p_name) and s.pin = p
                             and s.left_at is null and s.id is distinct from p_self);
    i := i + 1;
    if i > 99 then raise exception '同名的学生太多了'; end if;
  end loop;
  return p;
end $$;

-- 1. 拿掉「PIN 全校唯一」，改成「同名不能同 PIN」
alter table public.students drop constraint if exists students_pin_key;
create unique index if not exists students_name_pin_uq on public.students (public._name_key(name), pin) where left_at is null;

-- 2. 新学生预设 000000（同名自动往下排）
alter table public.students alter column pin set default '000000';
create or replace function public._students_pin_default()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.pin is null or new.pin ~ '^0000\d\d$' then
    new.pin := public._default_pin(new.name, new.id);
    new.pin_changed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists students_pin_default on public.students;
create trigger students_pin_default before insert on public.students
  for each row execute function public._students_pin_default();

-- 3. 老师「重设 PIN」= 回到预设，下次登入要换
create or replace function public.regen_pin(p_student uuid)
returns text language plpgsql security definer set search_path = public as $$
declare p text; nm text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select name into nm from public.students where id = p_student;
  if nm is null then raise exception '找不到这个学生'; end if;
  p := public._default_pin(nm, p_student);
  update public.students set pin = p, pin_changed_at = null where id = p_student;
  return p;
end $$;

-- 新 PIN 的规则（两个改 PIN 的地方共用）
create or replace function public._pin_rule(me public.students, n text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if n !~ '^\d{6}$' then return '新 PIN 要 6 位数字'; end if;
  if n = me.pin then return '新 PIN 跟旧的一样'; end if;
  if n ~ '^0000\d\d$' then return '不能用 0000 开头的（那是预设 PIN），换一个'; end if;
  if n ~ '^(\d)\1{5}$' or position(n in '01234567890') > 0 or position(n in '09876543210') > 0 then
    return '太容易猜了（例如 111111、123456），换一个'; end if;
  if exists (select 1 from public.students s where public._name_key(s.name) = public._name_key(me.name)
              and s.pin = n and s.id <> me.id and s.left_at is null) then
    return '这个 PIN 不能用，换一个'; end if;
  return null;
end $$;

-- 平常改 PIN（要输入旧的）
create or replace function public.change_my_pin(p_old text, p_new text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students; n text := btrim(coalesce(p_new, '')); e text;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  if me.pin is distinct from btrim(coalesce(p_old, '')) then return jsonb_build_object('ok', false, 'error', '旧 PIN 不对'); end if;
  e := public._pin_rule(me, n);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  update public.students set pin = n, pin_changed_at = now() where id = me.id;
  return jsonb_build_object('ok', true);
end $$;

-- 第一次登入设自己的 PIN（刚用预设 PIN 登入，不用再打旧的）
create or replace function public.set_first_pin(p_new text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students; n text := btrim(coalesce(p_new, '')); e text;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  if me.pin_changed_at is not null then return jsonb_build_object('ok', false, 'error', '你已经设过 PIN 了，要改请到「更多 → 改登入 PIN」'); end if;
  e := public._pin_rule(me, n);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  update public.students set pin = n, pin_changed_at = now() where id = me.id;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.set_first_pin(text) to authenticated;
grant execute on function public.change_my_pin(text, text) to authenticated;

-- 4. whoami 多带一个 pin_new（还没换过 PIN → App 会要求先设）
do $patch$
declare def text;
begin
  def := pg_get_functiondef('public.whoami()'::regprocedure);
  if position('''pin_new''' in def) = 0 then
    if position('''role'', ''student'', ''id'', s.id, ''name'', s.name,' in def) = 0 then raise exception '找不到 whoami 里要改的地方，请截图给 Claude。'; end if;
    def := replace(def, '''role'', ''student'', ''id'', s.id, ''name'', s.name,',
                        '''role'', ''student'', ''id'', s.id, ''name'', s.name, ''pin_new'', s.pin_changed_at is null,');
    execute def;
    raise notice 'whoami 改好了';
  end if;
end $patch$;
