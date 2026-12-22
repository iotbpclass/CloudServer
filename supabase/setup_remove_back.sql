-- V8.5.5 删除全部背部装备（披风、翅膀、喷射背包……）
-- 2026-12-22 林伟航决定：背后的装备全部拿掉；已经买的直接收走、不退能量；
-- 徽章「百日修行」的奖品从 🌋 b_flame 改成 🦌 antlers（鹿角）。
-- 整段在一个 transaction 里：任何一步出错就全部不改。
begin;

-- 0. 鹿角一定要存在，不然徽章会送空气
do $$ begin
  if not exists (select 1 from public.pet_items where id = 'antlers') then
    raise exception '找不到 antlers（鹿角），先停下来，什么都没改';
  end if;
end $$;

-- 1. 先看看会删掉哪些（结果在下面 select 显示）
create temp table _back_items as
  select id, nm, fam, price, earn, stage from public.pet_items where slot = 'back';

-- 2. 宠物身上穿着的脱掉；拥有的收走（不退能量）
update public.pets
   set wear  = wear - 'back',
       owned = array(select x from unnest(owned) x where x not in (select id from _back_items))
 where wear ? 'back' or owned && (select array_agg(id) from _back_items);

-- 3. 徽章「百日修行」改送鹿角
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
  {"id":"c2_20","ic":"💎","nm":"挑战狂人","t":3,"d":"挑战2 累计过关 20 次","en":"Challenge Maniac","den":"Pass Challenge 2 twenty times","item":"b_diamond","g":"code"},
  {"id":"home10","ic":"🏠","nm":"在家也拼","t":1,"d":"在家交 Code 10 次","en":"Home Grinder","den":"Submit code from home 10 times","g":"code"},
  {"id":"daily7","ic":"📝","nm":"每日打卡","t":1,"d":"每日 3 题连续 7 天","en":"Daily Streak","den":"Daily 3 for 7 days in a row","g":"chal"},
  {"id":"daily30","ic":"🔥","nm":"停不下来","t":2,"d":"每日 3 题连续 30 天","en":"Unstoppable","den":"Daily 3 for 30 days in a row","g":"chal"},
  {"id":"daily100","ic":"🌋","nm":"百日修行","t":3,"d":"每日 3 题累计 100 天","en":"100-Day Training","den":"Finish Daily 3 on 100 days","item":"antlers","g":"chal"},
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

-- 4. 不能再穿背部
create or replace function public.pet_wear(p_slot text, p_item text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets := public.my_pet_row();
  it public.pet_items;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p_slot not in ('hat', 'neck', 'face', 'toy', 'paper') then return jsonb_build_object('ok', false, 'error', '位置不对'); end if;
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

-- 5. 商店删掉背部装备
delete from public.pet_items where slot = 'back';

commit;

-- 6. 检查结果
select 'deleted' as what, count(*)::text || '：' || coalesce(string_agg(nm, '、'), '') as n from _back_items
union all select 'still worn', count(*)::text from public.pets where wear ? 'back'
union all select 'still owned', count(*)::text from public.pets p where exists (select 1 from _back_items b where b.id = any(p.owned))
union all select 'daily100 item', (select x->>'item' from jsonb_array_elements(public.badge_defs()) x where x->>'id'='daily100')
union all select 'items left in back slot', count(*)::text from public.pet_items where slot = 'back';
