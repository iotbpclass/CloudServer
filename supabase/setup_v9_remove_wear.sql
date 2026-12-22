-- V9-1 宠物系统 V9：身上不再穿任何装备
-- 2026-12-22 林伟航决定（设计见项目文件 claude/宠物系统V9设计.md）：
--   帽子 / 脸 / 颈部装备全部删掉（之前已删背部、舞狮头、腰带、面罩）；已经有的收走，不退能量。
--   不做换颜色。原本送装备的奖励改送 300 ⚡：
--     长到「IoT 工程师」（原本安全帽）、徽章「百日修行」（原本鹿角）、徽章「挑战狂人」（原本钻石项链）。
--   已经是「IoT 工程师」的宠物补送 300 ⚡。
-- 整段在一个 transaction 里：任何一步出错就全部不改。
begin;

-- 1. 删掉帽子 / 脸 / 颈部，穿着的脱掉、拥有的收走（包括还没领养时先存着的）
create temp table _gone as select id, nm from public.pet_items where slot in ('hat', 'face', 'neck', 'back');
update public.pets
   set wear  = wear - 'hat' - 'face' - 'neck' - 'back',
       owned = array(select x from unnest(owned) x where x not in (select id from _gone))
 where wear ?| array['hat','face','neck','back'] or owned && (select coalesce(array_agg(id), '{}') from _gone);
update public.pet_pending
   set items = array(select x from unnest(items) x where x not in (select id from _gone))
 where items && (select coalesce(array_agg(id), '{}') from _gone);
delete from public.pet_items where slot in ('hat', 'face', 'neck', 'back');

-- 2. 已经是「IoT 工程师」的宠物补送 300 ⚡（只送一次）
create temp table _bonus as select id, name from public.pets where public.pet_stage(xp) >= 4 and not coalesce((stats->>'grown_bonus')::boolean, false);
update public.pets set bones = bones + 300, stats = stats || '{"grown_bonus":true}'::jsonb where id in (select id from _bonus);

-- 3. 奖励改送能量、穿戴只剩玩具 / 墙纸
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
  {"id":"c2_20","ic":"💎","nm":"挑战狂人","t":3,"d":"挑战2 累计过关 20 次","en":"Challenge Maniac","den":"Pass Challenge 2 twenty times","bones":300,"g":"code"},
  {"id":"home10","ic":"🏠","nm":"在家也拼","t":1,"d":"在家交 Code 10 次","en":"Home Grinder","den":"Submit code from home 10 times","g":"code"},
  {"id":"daily7","ic":"📝","nm":"每日打卡","t":1,"d":"每日 3 题连续 7 天","en":"Daily Streak","den":"Daily 3 for 7 days in a row","g":"chal"},
  {"id":"daily30","ic":"🔥","nm":"停不下来","t":2,"d":"每日 3 题连续 30 天","en":"Unstoppable","den":"Daily 3 for 30 days in a row","g":"chal"},
  {"id":"daily100","ic":"🌋","nm":"百日修行","t":3,"d":"每日 3 题累计 100 天","en":"100-Day Training","den":"Finish Daily 3 on 100 days","bones":300,"g":"chal"},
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
    if not 'grown' = any(have) and public.pet_stage(p.xp) >= 4 then got := got || 'grown'::text; end if;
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

create or replace function public.pet_wear(p_slot text, p_item text) returns jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
end $$;

commit;

select 'deleted' as what, (select count(*) from _gone)::text as n
union all select 'still wearing', count(*)::text from public.pets where wear ?| array['hat','face','neck','back']
union all select 'items left hat/face/neck/back', count(*)::text from public.pet_items where slot in ('hat','face','neck','back')
union all select 'badge daily100 / c2_20', (select string_agg(coalesce(x->>'bones','?') || ' ⚡', ' / ' order by x->>'id' desc) from jsonb_array_elements(public.badge_defs()) x where x->>'id' in ('daily100','c2_20'))
union all select 'engineer bonus given', (select count(*) from _bonus)::text;
