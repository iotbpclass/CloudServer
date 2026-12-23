-- V8.9（2026-12-23）宠物发明：学会那周的技能 + 花能量 → 房间里会动的小作品
-- · 技能「忘了」（skill_state = gone）→ 发明坏掉（停住、冒烟）；复习回来就自动修好，不用再花能量
-- · 发明跟课程周的主题配对（主题名字里有关键字就算），所以 L1、L2… 都通用
-- · 体验班没有发明
-- 可以重复跑。

create table if not exists public.pet_inventions (
  student_id uuid not null references public.students(id) on delete cascade,
  inv        text not null,
  x          real not null default 50,
  y          real not null default 75,
  made_at    timestamptz not null default now(),
  primary key (student_id, inv)
);
alter table public.pet_inventions enable row level security;   -- 只能经过下面的函数读写
revoke all on public.pet_inventions from anon, authenticated;

-- 发明清单：代号、名字、图示、跟哪个主题配对（正则，不分大小写）、排除、价钱
create or replace function public.inv_catalog()
returns table (id text, nm text, ic text, kw text, nokw text, price int, sort int)
language sql immutable as $$
  values
    ('lamp',  '小台灯',   '🔦', 'LED|发光二极管',              'RGB|三色|彩色', 80, 1),
    ('bell',  '门铃',     '🔔', '按钮|按键|button',            null,            80, 2),
    ('music', '音乐盒',   '🎵', '蜂鸣|buzzer|音乐|喇叭',       null,           100, 3),
    ('radar', '倒车雷达', '📡', '超声|ultrasonic|测距',        null,           120, 4),
    ('night', '小夜灯',   '🌙', '光敏|光线|LDR|光照',          null,           100, 5),
    ('flag',  '摇旗机',   '🚩', '舵机|servo',                  null,           120, 6),
    ('lcd',   '小招牌',   '📟', 'LCD|液晶|显示屏|OLED',        null,           120, 7),
    ('rgb',   '彩虹灯',   '🌈', 'RGB|三色|彩色灯',             null,           150, 8)
$$;

-- 这个学生、这个发明：学过的技能里最好的状态（ok > soon > gone），没学过 = none
create or replace function public.inv_skill_internal(p_student uuid, p_kw text, p_nokw text)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce((
    select jsonb_build_object('state', public.skill_state(s.due), 'week', s.week, 'level', s.level, 'topic', public.skill_topic(s.level, s.week))
      from public.pet_skills s
     where s.student_id = p_student
       and public.skill_topic(s.level, s.week) ~* p_kw
       and (p_nokw is null or public.skill_topic(s.level, s.week) !~* p_nokw)
     order by case public.skill_state(s.due) when 'ok' then 0 when 'soon' then 1 else 2 end, s.due desc
     limit 1), jsonb_build_object('state', 'none'));
$$;

create or replace function public.my_inventions()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare p public.pets := public.my_pet_row(); lv text; out jsonb;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p.student_id is null then return jsonb_build_object('ok', false, 'demo', true, 'error', '体验班没有发明。'); end if;
  select level into lv from public.students where id = p.student_id;
  select jsonb_agg(jsonb_build_object(
           'id', c.id, 'nm', c.nm, 'ic', c.ic, 'price', c.price,
           'owned', i.inv is not null, 'x', i.x, 'y', i.y,
           'skill', public.inv_skill_internal(p.student_id, c.kw, c.nokw),
           'hint', (select jsonb_build_object('week', w.week, 'topic', w.topic) from public.course_weeks w
                     where w.level = lv and w.topic ~* c.kw and (c.nokw is null or w.topic !~* c.nokw)
                     order by nullif(regexp_replace(w.week, '\D', '', 'g'), '')::int limit 1)
         ) order by c.sort)
    into out
    from public.inv_catalog() c
    left join public.pet_inventions i on i.student_id = p.student_id and i.inv = c.id;
  return jsonb_build_object('ok', true, 'bones', p.bones, 'items', coalesce(out, '[]'::jsonb));
end $$;

create or replace function public.inv_make(p_inv text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare p public.pets := public.my_pet_row(); c record; sk jsonb; n int;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p.student_id is null then return jsonb_build_object('ok', false, 'error', '体验班没有发明。'); end if;
  select * into c from public.inv_catalog() where id = p_inv;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '没有这个发明。'); end if;
  select * into p from public.pets where id = p.id for update;   -- 连点两下也只扣一次
  if exists (select 1 from public.pet_inventions where student_id = p.student_id and inv = c.id) then
    return jsonb_build_object('ok', false, 'error', '已经做过了。');
  end if;
  sk := public.inv_skill_internal(p.student_id, c.kw, c.nokw);
  if sk->>'state' = 'none' then return jsonb_build_object('ok', false, 'error', p.name || ' 还不会这个技能，先教它！'); end if;
  if sk->>'state' = 'gone' then return jsonb_build_object('ok', false, 'error', p.name || ' 把「' || coalesce(sk->>'topic', '') || '」忘了，先帮它复习。'); end if;
  if p.bones < c.price then return jsonb_build_object('ok', false, 'error', '能量不够：要 ' || c.price || ' ⚡。'); end if;
  select count(*) into n from public.pet_inventions where student_id = p.student_id;
  update public.pets set bones = bones - c.price where id = p.id;
  insert into public.pet_inventions (student_id, inv, x, y) values (p.student_id, c.id, 18 + (n % 4) * 20, 72 + (n / 4 % 2) * 12);
  perform public.pet_log_internal(p.id, c.ic || ' ' || p.name || ' 做出了' || c.nm || '（用上「' || coalesce(sk->>'topic', '') || '」）');
  return jsonb_build_object('ok', true, 'bones', p.bones - c.price);
end $$;

create or replace function public.inv_place(p_inv text, p_x real, p_y real)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare p public.pets := public.my_pet_row();
begin
  if p.id is null or p.student_id is null then return jsonb_build_object('ok', false); end if;
  update public.pet_inventions set x = greatest(0, least(100, coalesce(p_x, 50))), y = greatest(0, least(100, coalesce(p_y, 75)))
   where student_id = p.student_id and inv = p_inv;
  return jsonb_build_object('ok', found);
end $$;

-- 老师看某个学生的发明（学生管理用）
create or replace function public.inv_of(p_student uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select case when not public.is_teacher() then null else
    coalesce((select jsonb_agg(jsonb_build_object('id', i.inv, 'made_at', i.made_at)) from public.pet_inventions i where i.student_id = p_student), '[]'::jsonb) end;
$$;

revoke all on function public.inv_skill_internal(uuid, text, text) from public, anon, authenticated;
revoke all on function public.my_inventions(), public.inv_make(text), public.inv_place(text, real, real), public.inv_of(uuid) from public, anon;
grant execute on function public.my_inventions(), public.inv_make(text), public.inv_place(text, real, real), public.inv_of(uuid) to authenticated;
