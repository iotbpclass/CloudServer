-- V9.3 装备回滚：函数改回 V9.3 之前的样子，拿掉 26 件装备（已经买的从衣柜和身上拿掉，不退能量——要退请先跟老师确认）
begin;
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
  p := public.my_pet_row();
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
  if it.stage is not null and public.pet_stage(p.xp) < it.stage then
    return jsonb_build_object('ok', false, 'error', '长到「' || public.pet_stage_name(p.species, it.stage) || '」才拿得到。');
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
  if p_slot not in ('toy', 'paper') then return jsonb_build_object('ok', false, 'error', '位置不对'); end if;
  if p_item is not null and p_item <> '' then
    select * into it from public.pet_items where id = p_item;
    if it.id is null or it.slot <> p_slot or not (it.id = any(p.owned)) then
      return jsonb_build_object('ok', false, 'error', '还没有这个东西。');
    end if;
    update public.pets set wear = wear || jsonb_build_object(p_slot, it.id) where id = p.id returning * into p;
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
    update public.pets set owned = array_append(owned, it.id), wear = wear || jsonb_build_object(it.slot, it.id) where id = p_pet;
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
  if it.stage is not null and public.pet_stage(op.xp) < it.stage then return jsonb_build_object('ok', false, 'error', op.name || ' 还没长到可以用这个'); end if;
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
update public.pets set owned = array(select x from unnest(owned) x where x not in ('party','cap','chef','beanie','headlamp','santa','explorer','pirate','wizard','grad','crown','helmet','antlers','glasses','stars','goggles','shades','bow','bell','tie','scarf','medal','mentor','pouch','backpack','jetwing')),
       wear = wear - 'hat' - 'face' - 'neck' - 'back';
delete from public.pet_items where id in ('party','cap','chef','beanie','headlamp','santa','explorer','pirate','wizard','grad','crown','helmet','antlers','glasses','stars','goggles','shades','bow','bell','tie','scarf','medal','mentor','pouch','backpack','jetwing');
create or replace function public.skill_pet(p_student uuid) returns jsonb
  language sql stable security definer set search_path to 'public' as $$
  select (select jsonb_build_object('name', p.name, 'species', p.species, 'stage', public.pet_stage_for(p))
            from public.pets p where p.student_id = p_student);
$$;
drop function if exists public.pet_gear_ok(text, text);
commit;
