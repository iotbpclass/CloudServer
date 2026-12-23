-- V9.3 宠物独立装备（2026-12-23 林伟航确认）
--   26 件装备用能量买：头部 13、眼部 4、颈部 6、侧身 3（数据库位置沿用 hat / face / neck / back）
--   价钱照 Server.py 旧价，没有旧价的照林伟航确认的建议价
--   特别规则照旧：安全帽长到最高阶段才买得到、导师奖章老师颁发、鹿角圣诞节限定；机械翼机器人专用
--   pet_buy：锁住宠物（连点不会扣两次），阶段门槛改用技能阶段；穿不了的不给买
--   pet_wear：重新开放头、眼、颈、侧身；头灯跟眼部装备互斥
--   不动食物、玩具、家具、墙纸、星星、技能、奖励。回滚：setup_v93_gear_rollback.sql
begin;

create or replace function public.pet_gear_ok(p_species text, p_item text) returns boolean
  language sql immutable set search_path to 'public' as $$
  -- 跟 gear-manifest.json 的 compatibility 一样：侧身只限这几种，机械翼只限机器人（不含无人机），无人机只能戴 6 种帽子
  select case
    when p_item in ('pouch', 'backpack') then p_species in ('cat', 'dog', 'fox', 'rabbit', 'mechdog', 'mechdino', 'orb', 'tank')
    when p_item = 'jetwing' then p_species in ('mechdog', 'mechdino', 'orb', 'tank')
    when p_species = 'drone' and p_item in ('party','chef','explorer','pirate','wizard','grad','antlers') then false
    when p_species = 'drone' and p_item in ('glasses','stars','goggles','shades','bow','bell','tie','scarf','medal','mentor') then false
    else true end;
$$;

insert into public.pet_items (id, slot, nm, nm_en, ic, price, fam, stage, earn, season, sort, tip, tip_en) values
  ('party', 'hat', '派对帽', 'Party hat', '🥳', 60, null, null, null, null, 301, null, null),
  ('cap', 'hat', '工程师鸭舌帽', 'Engineer cap', '🧢', 60, null, null, null, null, 302, null, null),
  ('chef', 'hat', '厨师帽', 'Chef hat', '👨‍🍳', 60, null, null, null, null, 303, null, null),
  ('beanie', 'hat', '针织帽', 'Beanie', '🧶', 60, null, null, null, null, 304, null, null),
  ('headlamp', 'hat', '工程头灯', 'Headlamp', '🔦', 60, null, null, null, null, 305, null, null),
  ('santa', 'hat', '圣诞帽', 'Santa hat', '🎅', 70, null, null, null, null, 306, null, null),
  ('explorer', 'hat', '探险帽', 'Explorer hat', '🤠', 80, null, null, null, null, 307, null, null),
  ('pirate', 'hat', '海盗帽', 'Pirate hat', '🏴‍☠️', 80, null, null, null, null, 308, null, null),
  ('wizard', 'hat', '魔法帽', 'Wizard hat', '🧙', 90, null, null, null, null, 309, null, null),
  ('grad', 'hat', '毕业帽', 'Graduation cap', '🎓', 120, null, null, null, null, 310, null, null),
  ('crown', 'hat', '小皇冠', 'Crown', '👑', 150, null, null, null, null, 311, null, null),
  ('helmet', 'hat', '工程师安全帽', 'Engineer hard hat', '⛑️', 150, null, 4, null, null, 312, '长到最高阶段才买得到', 'Unlocks at the top stage'),
  ('antlers', 'hat', '鹿角发箍', 'Antlers', '🦌', 60, null, null, null, 'xmas', 313, '圣诞节限定', 'Christmas only'),
  ('glasses', 'face', '圆框眼镜', 'Round glasses', '👓', 60, null, null, null, null, 321, null, null),
  ('stars', 'face', '星星眼镜', 'Star glasses', '🤩', 70, null, null, null, null, 322, null, null),
  ('goggles', 'face', '工程护目镜', 'Engineer goggles', '🥽', 70, null, null, null, null, 323, null, null),
  ('shades', 'face', '太阳眼镜', 'Sunglasses', '🕶️', 80, null, null, null, null, 324, null, null),
  ('bow', 'neck', '蝴蝶结', 'Bow tie', '🎀', 30, null, null, null, null, 331, null, null),
  ('bell', 'neck', '节日铃铛', 'Bell', '🔔', 40, null, null, null, null, 332, null, null),
  ('tie', 'neck', '电路领带', 'Circuit tie', '👔', 40, null, null, null, null, 333, null, null),
  ('scarf', 'neck', '短围巾', 'Scarf', '🧣', 50, null, null, null, null, 334, null, null),
  ('medal', 'neck', '工程徽章', 'Engineer badge', '🏅', 100, null, null, null, null, 335, null, null),
  ('mentor', 'neck', '导师奖章', 'Mentor medal', '🧑‍🏫', 0, null, null, 'teacher', null, 336, '帮同学修好作品，老师颁发', 'Given by the teacher for helping classmates'),
  ('pouch', 'back', '工具包', 'Tool pouch', '🧰', 80, null, null, null, null, 341, null, null),
  ('backpack', 'back', '工程背包', 'Engineer backpack', '🎒', 120, null, null, null, null, 342, null, null),
  ('jetwing', 'back', '机械翼模块', 'Jet wing module', '✈️', 250, 'bot', null, null, null, 343, '机器人专用', 'Robots only')
on conflict (id) do nothing;

CREATE OR REPLACE FUNCTION public.pet_buy(p_item text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.pets := public.my_pet_row();
  it public.pet_items;
  bot boolean;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  perform public.pet_tick_internal(p.id);
  -- V9.3：锁住这只宠物，连点两下也只会扣一次能量
  select * into p from public.pets where id = p.id for update;
  select * into it from public.pet_items where id = p_item;
  if it.id is null then return jsonb_build_object('ok', false, 'error', '没有这个东西'); end if;
  bot := public.pet_is_bot(p.species);
  if it.earn is not null then return jsonb_build_object('ok', false, 'error', '这个买不到，只能赚：' || coalesce(it.tip, '')); end if;
  if it.fam is not null and it.fam <> (case when bot then 'bot' else 'pet' end) then
    return jsonb_build_object('ok', false, 'error', '这个是' || case when it.fam = 'bot' then '机器人' else '动物' end || '专用的。');
  end if;
  if it.season is not null and not (it.season = any(public.pet_seasons_on())) then
    return jsonb_build_object('ok', false, 'error', '节日过了，下次过节才买得到。');
  end if;
  if it.stage is not null and public.pet_stage_for(p) < it.stage then
    return jsonb_build_object('ok', false, 'error', '长到「' || public.pet_stage_name(p.species, it.stage) || '」才拿得到。');
  end if;
  if not public.pet_gear_ok(p.species, it.id) then
    return jsonb_build_object('ok', false, 'error', '这个不适合 ' || p.name || ' 穿。');
  end if;
  if it.slot = 'food' then
    if p.hospital then return jsonb_build_object('ok', false, 'error', p.name || ' 在医院，吃不了东西。做每日 3 题答对 2 题、或过一题侦探 / 接线，就能接它回家！'); end if;
    if p.hp >= 100 then return jsonb_build_object('ok', false, 'error', p.name || case when bot then ' 电已经满了！' else ' 已经很饱了！' end); end if;
  elsif it.id = any(p.owned) then
    return jsonb_build_object('ok', false, 'error', '已经有了。');
  end if;
  if p.bones < public.pet_price(it) then
    return jsonb_build_object('ok', false, 'error', '能量不够：要 ' || public.pet_price(it) || ' ⚡。做每日 3 题、侦探、接线、小游戏都可以赚！');
  end if;
  update public.pets set bones = bones - public.pet_price(it) where id = p.id;
  if it.slot = 'food' then
    update public.pets set hp = least(100, hp + coalesce(it.hp, 20)) where id = p.id;
    perform public.pet_log_internal(p.id, it.ic || ' 吃了' || it.nm || '，' || coalesce(it.tip, ''));
    perform public.bond_add_internal(p.id, 'food');
  else
    perform public.pet_take_item_internal(p.id, it.id);
    update public.pets set stats = stats || jsonb_build_object('buy', coalesce((stats->>'buy')::int, 0) + 1) where id = p.id;
    perform public.pet_log_internal(p.id, it.ic || ' 买了' || it.nm);
  end if;
  select * into p from public.pets where id = p.id;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $function$;

CREATE OR REPLACE FUNCTION public.pet_wear(p_slot text, p_item text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.pets := public.my_pet_row();
  it public.pet_items;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p_slot not in ('toy', 'paper', 'hat', 'face', 'neck', 'back') then return jsonb_build_object('ok', false, 'error', '位置不对'); end if;
  if p_item is not null and p_item <> '' then
    select * into it from public.pet_items where id = p_item;
    if it.id is null or it.slot <> p_slot or not (it.id = any(p.owned)) then
      return jsonb_build_object('ok', false, 'error', '还没有这个东西。');
    end if;
    if not public.pet_gear_ok(p.species, it.id) then return jsonb_build_object('ok', false, 'error', '这个不适合 ' || p.name || ' 穿。'); end if;
    update public.pets set wear = (wear || jsonb_build_object(p_slot, it.id))
                                  - (case when it.id = 'headlamp' then 'face'                                  -- 头灯跟眼部装备不能一起戴
                                          when p_slot = 'face' and wear->>'hat' = 'headlamp' then 'hat' else '' end)
     where id = p.id returning * into p;
  else
    update public.pets set wear = wear - p_slot where id = p.id returning * into p;
  end if;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $function$;

CREATE OR REPLACE FUNCTION public.pet_take_item_internal(p_pet uuid, p_item text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  it public.pet_items;
  p public.pets;
begin
  select * into it from public.pet_items where id = p_item;
  select * into p from public.pets where id = p_pet;
  if it.id is null or p.id is null or it.id = any(p.owned) then return; end if;
  if it.slot in ('wall', 'furn', 'bed', 'rug') then
    update public.pets set owned = array_append(owned, it.id),
           room = room || jsonb_build_array(jsonb_build_object('id', it.id, 'x', public.pet_room_spot(p.room, it.slot), 'y', 0))
     where id = p_pet;
  else
    -- V9.3：买到就穿上；这只宠物穿不了的只收进衣柜；头灯跟眼部装备互斥
    update public.pets set owned = array_append(owned, it.id),
           wear = case when not public.pet_gear_ok(p.species, it.id) then wear
                       else (wear || jsonb_build_object(it.slot, it.id))
                            - (case when it.id = 'headlamp' then 'face'
                                    when it.slot = 'face' and wear->>'hat' = 'headlamp' then 'hat' else '' end) end
     where id = p_pet;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.friend_gift(p_fid uuid, p_item text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  oid uuid;
  mp public.pets;
  op public.pets;
  it public.pet_items;
  price int;
  got int;
  today date := public.today_myt();
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  oid := case when f.a = me.id then f.b else f.a end;
  select * into mp from public.pets where student_id = me.id for update;
  select * into op from public.pets where student_id = oid for update;
  if mp.id is null then return jsonb_build_object('ok', false, 'error', '你要先领养宠物才能送礼'); end if;
  if op.id is null then return jsonb_build_object('ok', false, 'error', '对方还没领养宠物'); end if;
  if (select count(*) from public.friend_events where from_id = me.id and kind = 'gift' and day = today) >= 3 then
    return jsonb_build_object('ok', false, 'error', '今天已经送了 3 次礼，明天再送');
  end if;
  if exists (select 1 from public.friend_events where fid = f.id and from_id = me.id and kind = 'gift' and day = today) then
    return jsonb_build_object('ok', false, 'error', '今天已经送过他了，明天再送');
  end if;
  select * into it from public.pet_items where id = p_item;
  if it.id is null then return jsonb_build_object('ok', false, 'error', '没有这个东西'); end if;
  if it.slot = 'food' then return jsonb_build_object('ok', false, 'error', '食物要用「帮喂」'); end if;
  if it.earn is not null or (it.stage is not null and coalesce(it.price, 0) = 0) then return jsonb_build_object('ok', false, 'error', '这个是专属的，不能送'); end if;
  if it.fam is not null and it.fam <> (case when public.pet_is_bot(op.species) then 'bot' else 'pet' end) then
    return jsonb_build_object('ok', false, 'error', '这个是' || case when it.fam = 'bot' then '机器人' else '动物' end || '专用的，' || op.name || ' 用不到');
  end if;
  if it.season is not null and not (it.season = any(public.pet_seasons_on())) then return jsonb_build_object('ok', false, 'error', '节日过了，买不到'); end if;
  if not public.pet_gear_ok(op.species, it.id) then return jsonb_build_object('ok', false, 'error', '这个不适合 ' || op.name || ' 穿'); end if;
  if it.stage is not null and public.pet_stage_for(op) < it.stage then return jsonb_build_object('ok', false, 'error', op.name || ' 还没长到可以用这个'); end if;
  if it.id = any(op.owned) then return jsonb_build_object('ok', false, 'error', op.name || ' 已经有这个了'); end if;
  price := public.pet_price(it);
  if mp.bones < price then return jsonb_build_object('ok', false, 'error', '能量不够：要 ' || price || ' ⚡'); end if;
  update public.pets set bones = bones - price where id = mp.id;
  perform public.pet_take_item_internal(op.id, it.id);
  perform public.pet_log_internal(mp.id, '🎁 送了 ' || it.ic || ' ' || it.nm || ' 给 ' || (select name from public.students where id = oid) || ' 的 ' || op.name);
  perform public.pet_log_internal(op.id, '🎁 ' || me.name || ' 送你 ' || it.ic || ' ' || it.nm || '！');
  got := public.fr_event_internal(f.id, me.id, oid, 'gift', it.id, price, 3);
  select * into mp from public.pets where id = mp.id;
  return jsonb_build_object('ok', true, 'pts', got, 'bones', mp.bones);
end $function$;

-- 每日 3 题的宠物头像也要看得到装备：skill_pet 多回传 wear（只读）
create or replace function public.skill_pet(p_student uuid) returns jsonb
  language sql stable security definer set search_path to 'public' as $$
  select (select jsonb_build_object('name', p.name, 'species', p.species, 'stage', public.pet_stage_for(p), 'wear', p.wear)
            from public.pets p where p.student_id = p_student);
$$;

commit;

select '装备商品' as what, count(*)::text as n from public.pet_items where id in ('party','cap','chef','beanie','headlamp','santa','explorer','pirate','wizard','grad','crown','helmet','antlers','glasses','stars','goggles','shades','bow','bell','tie','scarf','medal','mentor','pouch','backpack','jetwing')
union all select '机械狗能穿侧身背包', public.pet_gear_ok('mechdog','backpack')::text
union all select '企鹅不能穿侧身背包', (not public.pet_gear_ok('penguin','backpack'))::text
union all select 'pet_buy 有锁', (position('for update' in pg_get_functiondef('public.pet_buy(text)'::regprocedure)) > 0)::text;
