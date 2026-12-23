-- V8.9.2（2026-12-23）学新动作：花能量教宠物跳舞，学会了随时可以叫它表演
-- · 宠物长到某个阶段才学得会（阶段 0 宝宝 → 4 IoT 工程师）
-- · 体验班也可以学（动作跟着宠物走）
-- 可以重复跑。

create table if not exists public.pet_moves (
  pet_id     uuid not null references public.pets(id) on delete cascade,
  move       text not null,
  learned_at timestamptz not null default now(),
  primary key (pet_id, move)
);
alter table public.pet_moves enable row level security;   -- 只能经过下面的函数读写
revoke all on public.pet_moves from anon, authenticated;

create or replace function public.move_catalog()
returns table (id text, nm text, ic text, price int, stage int, sort int)
language sql immutable as $$
  values
    ('jelly', '果冻弹弹', '🍮',  60, 0, 1),
    ('hop',   '跳跳跳',   '🐰',  60, 0, 2),
    ('wiggle','扭扭舞',   '💃',  80, 1, 3),
    ('spin',  '转圈圈',   '🌀',  80, 1, 4),
    ('wave',  '波浪舞',   '🌊', 100, 2, 5),
    ('roll',  '前滚翻',   '🤸', 100, 2, 6),
    ('moon',  '太空漫步', '🌙', 120, 3, 7),
    ('star',  '星星大跳', '⭐', 150, 3, 8)
$$;

create or replace function public.my_moves()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare p public.pets := public.my_pet_row(); st int;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  st := public.pet_stage_for(p);
  return jsonb_build_object('ok', true, 'bones', p.bones, 'stage', st, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'nm', c.nm, 'ic', c.ic, 'price', c.price, 'stage', c.stage,
                                        'stage_nm', public.pet_stage_name(p.species, c.stage), 'learned', m.move is not null) order by c.sort)
      from public.move_catalog() c left join public.pet_moves m on m.pet_id = p.id and m.move = c.id), '[]'::jsonb));
end $$;

create or replace function public.move_learn(p_move text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare p public.pets := public.my_pet_row(); c record;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  select * into c from public.move_catalog() where id = p_move;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '没有这个动作。'); end if;
  select * into p from public.pets where id = p.id for update;   -- 连点两下也只扣一次
  if exists (select 1 from public.pet_moves where pet_id = p.id and move = c.id) then return jsonb_build_object('ok', false, 'error', '已经学会了。'); end if;
  if public.pet_stage_for(p) < c.stage then
    return jsonb_build_object('ok', false, 'error', p.name || ' 要长到「' || public.pet_stage_name(p.species, c.stage) || '」才学得会。');
  end if;
  if p.bones < c.price then return jsonb_build_object('ok', false, 'error', '能量不够：要 ' || c.price || ' ⚡。'); end if;
  update public.pets set bones = bones - c.price where id = p.id;
  insert into public.pet_moves (pet_id, move) values (p.id, c.id);
  perform public.pet_log_internal(p.id, c.ic || ' ' || p.name || ' 学会了新动作「' || c.nm || '」');
  return jsonb_build_object('ok', true, 'bones', p.bones - c.price);
end $$;

revoke all on function public.my_moves(), public.move_learn(text) from public, anon;
grant execute on function public.my_moves(), public.move_learn(text) to authenticated;
