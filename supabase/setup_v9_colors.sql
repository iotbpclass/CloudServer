-- V9-1 宠物系统 V9：删掉全部贴在身上的装备，改成整只换颜色
-- 2026-12-22 林伟航决定（设计见项目文件 claude/宠物系统V9设计.md）：
--   帽子 / 脸 / 颈部装备全部删掉（之前已删背部、舞狮头、腰带、面罩）；已经有的收走，不退能量。
--   新增 10 种颜色（slot = 'color'）：7 种可以买（100–300 ⚡），3 种只能赚：
--     闪亮金 = 长到「IoT 工程师」送（取代安全帽）；冰晶蓝 = 徽章「挑战狂人」（取代钻石项链）；
--     彩虹 = 徽章「百日修行」（取代鹿角）。
-- 整段在一个 transaction 里：任何一步出错就全部不改。
begin;

-- 1. slot 可以是 color
alter table public.pet_items drop constraint pet_items_slot_check;
alter table public.pet_items add constraint pet_items_slot_check
  check (slot = any (array['food','hat','neck','face','toy','back','paper','wall','furn','bed','rug','color']));

-- 2. 删掉帽子 / 脸 / 颈部，穿着的脱掉、拥有的收走
create temp table _gone as select id, nm from public.pet_items where slot in ('hat', 'face', 'neck');
update public.pets
   set wear  = wear - 'hat' - 'face' - 'neck' - 'back',
       owned = array(select x from unnest(owned) x where x not in (select id from _gone))
 where wear ?| array['hat','face','neck','back'] or owned && (select coalesce(array_agg(id), '{}') from _gone);
update public.pet_pending
   set items = array(select x from unnest(items) x where x not in (select id from _gone))
 where items && (select coalesce(array_agg(id), '{}') from _gone);
delete from public.pet_items where slot in ('hat', 'face', 'neck');

-- 3. 10 种颜色
insert into public.pet_items (id, sort, fam, slot, nm, ic, price, stage, earn, tip, nm_en, tip_en) values
  ('c_pink',    901, null, 'color', '樱花粉', '🌸', 100, null, null,    null, 'Sakura pink', null),
  ('c_blue',    902, null, 'color', '海洋蓝', '🌊', 120, null, null,    null, 'Ocean blue', null),
  ('c_mint',    903, null, 'color', '薄荷绿', '🌿', 120, null, null,    null, 'Mint green', null),
  ('c_purple',  904, null, 'color', '葡萄紫', '🍇', 150, null, null,    null, 'Grape purple', null),
  ('c_choco',   905, null, 'color', '巧克力', '🍫', 150, null, null,    null, 'Chocolate', null),
  ('c_snow',    906, null, 'color', '雪白',   '❄️', 200, null, null,    null, 'Snow white', null),
  ('c_night',   907, null, 'color', '夜空黑', '🌙', 300, null, null,    null, 'Night sky', null),
  ('c_gold',    908, null, 'color', '闪亮金', '✨', 0,   4,    null,    '长到「IoT 工程师」送你', 'Shiny gold', 'Unlocks at "IoT Engineer"'),
  ('c_ice',     909, null, 'color', '冰晶蓝', '💎', 0,   null, 'badge', '徽章「挑战狂人」送你', 'Ice crystal', 'From the "Challenge Maniac" badge'),
  ('c_rainbow', 910, null, 'color', '彩虹',   '🌈', 0,   null, 'badge', '徽章「百日修行」送你', 'Rainbow', 'From the "100 Days" badge')
on conflict (id) do update set sort = excluded.sort, fam = excluded.fam, slot = excluded.slot, nm = excluded.nm, ic = excluded.ic,
  price = excluded.price, stage = excluded.stage, earn = excluded.earn, tip = excluded.tip, nm_en = excluded.nm_en, tip_en = excluded.tip_en;

-- 4. 已经是「IoT 工程师」的宠物，补送闪亮金
update public.pets set owned = array_append(owned, 'c_gold')
 where public.pet_stage(xp) >= 4 and not ('c_gold' = any(owned));

-- 5. 徽章改送颜色、长大改送颜色、穿戴只剩颜色 / 玩具 / 墙纸
create or replace function public.badge_defs() returns jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select '[
  {"id":"first_code","ic":"🔌","nm":"第一次通电","t":1,"d":"第一次交 Code","en":"Power On","den":"Submit code for the first time","g":"code"},
  {"id":"att4","ic":"📅","nm":"全勤小将","t":1,"d":"连续 4 堂出席","en":"Show-up Rookie","den":"Attend 4 classes in a row","g":"code"},
  {"id":"att12","ic":"🗓️","nm":"风雨无阻","t":2,"d":"连续 12 堂出席","en":"Rain or Shine","den":"Attend 12 classes in a row","g":"code"},
  {"id":"att_year","ic":"🏆","nm":"全年无休","t":3,"d":"同一年里出席至少 40 堂、一堂都没缺","en":"Perfect Year","den":"40+ classes in one year with zero absences","item":"b_calendar","g":"code"},
  {"id":"c1_first","ic":"🧗","nm":"挑战者","t":1,"d":"第一次挑战1 过关","en":"Challenger","den":"Pass Challenge 1 for the first time","g":"code"},
  {"id":"triple","ic":"🚀","nm":"双挑王","t":2,"d":"同一周基础、挑1、挑2 全部过关","en":"Double Challenge King","den":"Pass basic, C1 and C2 in the same week","g":"code"},
  {"id":"c2_20","ic":"💎","nm":"挑战狂人","t":3,"d":"挑战2 累计过关 20 次","en":"Challenge Maniac","den":"Pass Challenge 2 twenty times","item":"c_ice","g":"code"},
  {"id":"home10","ic":"🏠","nm":"在家也拼","t":1,"d":"在家交 Code 10 次","en":"Home Grinder","den":"Submit code from home 10 times","g":"code"},
  {"id":"daily7","ic":"📝","nm":"每日打卡","t":1,"d":"每日 3 题连续 7 天","en":"Daily Streak","den":"Daily 3 for 7 days in a row","g":"chal"},
  {"id":"daily30","ic":"🔥","nm":"停不下来","t":2,"d":"每日 3 题连续 30 天","en":"Unstoppable","den":"Daily 3 for 30 days in a row","g":"chal"},
  {"id":"daily100","ic":"🌋","nm":"百日修行","t":3,"d":"每日 3 题累计 100 天","en":"100-Day Training","den":"Finish Daily 3 on 100 days","item":"c_rainbow","g":"chal"},
  {"id":"det10","ic":"🕵️","nm":"见习侦探","t":1,"d":"侦探破案 10 个","en":"Junior Detective","den":"Solve 10 detective cases","g":"chal"},
  {"id":"det30","ic":"🔍","nm":"名侦探","t":2,"d":"侦探破案 30 个","en":"Master Detective","den":"Solve 30 detective cases","g":"chal"},
  {"id":"wire10","ic":"🪛","nm":"接线新手","t":1,"d":"接线挑战过关 10 题","en":"Wiring Rookie","den":"Pass 10 wiring challenges","g":"chal"},
  {"id":"wire30","ic":"⚡","nm":"接线大师","t":2,"d":"接线挑战过关 30 题","en":"Wiring Master","den":"Pass 30 wiring challenges","g":"chal"},
  {"id":"first20","ic":"🎯","nm":"一次就过","t":2,"d":"侦探 / 接线一次就过累计 20 题","en":"First Try","den":"Pass 20 detective/wiring tasks on the first try","g":"chal"},
  {"id":"boss1","ic":"⚔️","nm":"初战告捷","t":1,"d":"第一次打赢当堂 Boss","en":"First Victory","den":"Win a class Boss battle","g":"boss"},
  {"id":"boss6","ic":"👑","nm":"屠龙者","t":3,"d":"6 只大 Boss 全部打赢过","en":"Dragon Slayer","den":"Beat all 6 big Bosses","item":"b_sword","g":"boss"},
  {"id":"boss_perfect","ic":"💯","nm":"神准","t":2,"d":"一场 Boss 战全对","en":"Sharpshooter","den":"Get every answer right in a Boss battle","g":"boss"},
  {"id":"comeback","ic":"🛡️","nm":"绝地反击","t":2,"d":"护盾破过、最后还是打赢","en":"Comeback","den":"Win a Boss battle after the shield broke","g":"boss"},
  {"id":"adopt","ic":"🐣","nm":"领养成功","t":1,"d":"领养第一只宠物","en":"New Buddy","den":"Adopt your first pet","g":"pet"},
  {"id":"grown","ic":"🎓","nm":"毕业了","t":3,"d":"宠物长到最后一个阶段","en":"All Grown Up","den":"Your pet reaches its final stage","item":"b_podium","g":"pet"},
  {"id":"rescued","ic":"🏥","nm":"起死回生","t":1,"d":"宠物住院后，自己做题把它救回来","en":"Back from the Brink","den":"Rescue your pet from hospital yourself","g":"pet"},
  {"id":"shop15","ic":"🛍️","nm":"购物狂","t":2,"d":"在商店买过 15 样东西（食物不算）","en":"Shopaholic","den":"Buy 15 things in the shop (food doesn''t count)","g":"pet"},
  {"id":"room6","ic":"🏡","nm":"室内设计师","t":2,"d":"房间摆出 6 样东西（墙上、家具、小窝、地毯都算）","en":"Interior Designer","den":"Place 6 things in your room","g":"pet"},
  {"id":"bond10","ic":"❤️","nm":"灵魂伙伴","t":3,"d":"亲密度到第 10 级","en":"Soulmate","den":"Reach bond level 10","item":"b_rug_star","g":"pet"},
  {"id":"friend1","ic":"🤝","nm":"第一个朋友","t":1,"d":"加到第一个好友","en":"First Friend","den":"Make your first friend","g":"friend"},
  {"id":"gift20","ic":"🎁","nm":"慷慨大方","t":2,"d":"送礼累计 20 次","en":"Generous","den":"Send 20 gifts","g":"friend"},
  {"id":"feed20","ic":"🍖","nm":"爱心饲养员","t":2,"d":"帮好友喂 20 次","en":"Kind Feeder","den":"Feed friends'' pets 20 times","g":"friend"},
  {"id":"legend","ic":"🌟","nm":"传说搭档","t":3,"d":"跟某个好友友情值到第 7 级","en":"Legendary Duo","den":"Reach friendship level 7 with a friend","item":"b_photo","g":"friend"}
  ]'::jsonb;
$$;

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
  st1 := public.pet_stage(p.xp);
  if st1 > st0 then
    perform public.pet_log_internal(p_pet, '🎉 ' || case when public.pet_is_bot(p.species) then '升级了！现在是「' else '长大了！现在是「' end
                                           || public.pet_stage_name(p.species, st1) || '」');
    if st1 >= 4 and not ('c_gold' = any(p.owned)) then
      update public.pets set owned = array_append(owned, 'c_gold') where id = p_pet;
      perform public.pet_log_internal(p_pet, '✨ 拿到专属颜色「闪亮金」！去商店的「颜色」换上吧。');
    end if;
  end if;
end $$;

create or replace function public.pet_wear(p_slot text, p_item text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets := public.my_pet_row();
  it public.pet_items;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p_slot not in ('color', 'toy', 'paper') then return jsonb_build_object('ok', false, 'error', '位置不对'); end if;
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
end $$;

commit;

select 'deleted' as what, (select count(*) from _gone)::text as n
union all select 'colours', count(*)::text from public.pet_items where slot = 'color'
union all select 'still wearing hat/face/neck/back', count(*)::text from public.pets where wear ?| array['hat','face','neck','back']
union all select 'badge daily100 / c2_20', (select string_agg(x->>'item', ' / ' order by x->>'id' desc) from jsonb_array_elements(public.badge_defs()) x where x->>'id' in ('daily100','c2_20'))
union all select 'gold given', count(*)::text from public.pets where 'c_gold' = any(owned);
