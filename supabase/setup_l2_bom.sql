-- =================================================================
-- 自动工程实作课 · L2 每周零件清单对齐 + 跨周保留只算下一堂还用的零件（2026-12-21）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- 1. L2 每周零件清单（inv_bom）：照《L2_全年零件采购及作品BOM清单》课程BOM（对过每周教案【准备】和老师版程序），
--    改 8 周：W12、W18、W25、W29、W30、W31、W32、W36。其他周本来就对，不动。
-- 2. L2 跨周保留（app_settings.inv_hold）：W7–8、W9–12、W13–14、W16–17、W18–19、W21–22、W23–24、W26–27、W30–32
--    设定了 inv_hold 的 Level 照这里；没设定的（L1 等）照旧用「跨周作品」（inv_proj 有两周以上）
-- 3. 两堂中间「还装着」的零件 = 前一堂和下一堂都会用的零件（数量取小的），全部 Level 一样
--    （之前是前一堂整份 BOM 都算还装着，例如 W18 挑战的电位器 W19 不用，也被占住）
-- 作品带回家／成品化的作品清单（inv_proj、inv_proj_items）不动。
-- =================================================================

-- ---------- 1. L2 每周零件清单 ----------
-- W12：－红色 LED、－220Ω 电阻
delete from public.inv_bom where level = 'L2' and week = 'W12';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W12', 'bb', 1), ('L2', 'W12', 'c_jumper', 1), ('L2', 'W12', 'lcd', 1), ('L2', 'W12', 'psu5v', 1), ('L2', 'W12', 'servo', 1), ('L2', 'W12', 'ultra', 1), ('L2', 'W12', 'uno', 1);
-- W18：＋10kΩ 电位器
delete from public.inv_bom where level = 'L2' and week = 'W18';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W18', 'bb', 1), ('L2', 'W18', 'c_jumper', 1), ('L2', 'W18', 'cap1000', 1), ('L2', 'W18', 'pot', 1), ('L2', 'W18', 'psu5v', 1), ('L2', 'W18', 'r330', 1), ('L2', 'W18', 'strip', 1), ('L2', 'W18', 'uno', 1);
-- W25：＋DHT11 温湿度模块、－光敏传感器模块、－YL-83 雨滴模块
delete from public.inv_bom where level = 'L2' and week = 'W25';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W25', 'bb', 1), ('L2', 'W25', 'c_jumper', 1), ('L2', 'W25', 'dht11', 1), ('L2', 'W25', 'mic', 1), ('L2', 'W25', 'soil', 1), ('L2', 'W25', 'uno', 1);
-- W29：－按钮模块、－无源蜂鸣器模块、－1000µF/10V 电容、－光敏传感器模块、－红色 LED、－MAX4466 声音模块、－SSD1306 OLED 0.96寸（I2C）、独立稳压 5V 电源 2→1、－220Ω 电阻、－330/470Ω 电阻（灯条数据线）、－YL-83 雨滴模块、－电容式土壤湿度模块 AO、－WS2812B 灯条 16 灯珠、－SW-420 震动模块
delete from public.inv_bom where level = 'L2' and week = 'W29';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W29', 'bb', 1), ('L2', 'W29', 'c_jumper', 1), ('L2', 'W29', 'dht11', 1), ('L2', 'W29', 'lcd', 1), ('L2', 'W29', 'mb102', 1), ('L2', 'W29', 'pir', 1), ('L2', 'W29', 'psu5v', 1), ('L2', 'W29', 'servo', 1), ('L2', 'W29', 'ultra', 1), ('L2', 'W29', 'uno', 1);
-- W30：＋按钮模块、＋无源蜂鸣器模块、＋I2C LCD1602
delete from public.inv_bom where level = 'L2' and week = 'W30';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W30', 'bb', 1), ('L2', 'W30', 'btn', 1), ('L2', 'W30', 'buzz', 1), ('L2', 'W30', 'c_jumper', 1), ('L2', 'W30', 'c_paper', 1), ('L2', 'W30', 'dht11', 1), ('L2', 'W30', 'lcd', 1), ('L2', 'W30', 'ldr', 1), ('L2', 'W30', 'led_r', 1), ('L2', 'W30', 'pir', 1), ('L2', 'W30', 'r220', 1), ('L2', 'W30', 'soil', 1), ('L2', 'W30', 'ultra', 1), ('L2', 'W30', 'uno', 1);
-- W31：－1000µF/10V 电容、－MAX4466 声音模块、－SSD1306 OLED 0.96寸（I2C）、－独立稳压 5V 电源、－330/470Ω 电阻（灯条数据线）、－YL-83 雨滴模块、－SG90 舵机、－WS2812B 灯条 16 灯珠、－SW-420 震动模块
delete from public.inv_bom where level = 'L2' and week = 'W31';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W31', 'bb', 1), ('L2', 'W31', 'btn', 1), ('L2', 'W31', 'buzz', 1), ('L2', 'W31', 'c_jumper', 1), ('L2', 'W31', 'dht11', 1), ('L2', 'W31', 'lcd', 1), ('L2', 'W31', 'ldr', 1), ('L2', 'W31', 'led_r', 1), ('L2', 'W31', 'pir', 1), ('L2', 'W31', 'r220', 1), ('L2', 'W31', 'soil', 1), ('L2', 'W31', 'ultra', 1), ('L2', 'W31', 'uno', 1);
-- W32：－1000µF/10V 电容、－MAX4466 声音模块、－SSD1306 OLED 0.96寸（I2C）、－独立稳压 5V 电源、－330/470Ω 电阻（灯条数据线）、－YL-83 雨滴模块、－SG90 舵机、－WS2812B 灯条 16 灯珠、－SW-420 震动模块
delete from public.inv_bom where level = 'L2' and week = 'W32';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W32', 'bb', 1), ('L2', 'W32', 'btn', 1), ('L2', 'W32', 'buzz', 1), ('L2', 'W32', 'c_jumper', 1), ('L2', 'W32', 'c_paper', 1), ('L2', 'W32', 'dht11', 1), ('L2', 'W32', 'lcd', 1), ('L2', 'W32', 'ldr', 1), ('L2', 'W32', 'led_r', 1), ('L2', 'W32', 'pir', 1), ('L2', 'W32', 'r220', 1), ('L2', 'W32', 'soil', 1), ('L2', 'W32', 'ultra', 1), ('L2', 'W32', 'uno', 1);
-- W36：－红色 LED、－220Ω 电阻
delete from public.inv_bom where level = 'L2' and week = 'W36';
insert into public.inv_bom (level, week, item_id, qty) values ('L2', 'W36', 'bb', 1), ('L2', 'W36', 'btn', 1), ('L2', 'W36', 'buzz', 1), ('L2', 'W36', 'c_jumper', 1), ('L2', 'W36', 'c_paper', 1), ('L2', 'W36', 'uno', 1);

-- ---------- 2. L2 跨周保留 ----------
insert into public.app_settings (key, value) values ('inv_hold', '{}'::jsonb) on conflict (key) do nothing;
update public.app_settings set value = jsonb_set(value, '{L2}', '[["W7", "W8"], ["W9", "W10", "W11", "W12"], ["W13", "W14"], ["W16", "W17"], ["W18", "W19"], ["W21", "W22"], ["W23", "W24"], ["W26", "W27"], ["W30", "W31", "W32"]]'::jsonb, true) where key = 'inv_hold';

-- ---------- 3. 两堂是不是同一个作品还装着 ----------
create or replace function public._inv_hold_span(p_level text, p_wa text, p_wb text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.app_settings s where s.key = 'inv_hold' and jsonb_typeof(s.value -> p_level) = 'array')
      then exists (select 1 from public.app_settings s, jsonb_array_elements(s.value -> p_level) sp
                    where s.key = 'inv_hold' and sp ? p_wa and sp ? p_wb and p_wa <> p_wb)
    else exists (select 1 from public.inv_proj p where p.level = p_level and p.status <> 'off' and cardinality(p.weeks) > 1
                    and p_wa = any (p.weeks) and p_wb = any (p.weeks))
  end;
$$;
revoke all on function public._inv_hold_span(text, text, text) from public, anon, authenticated;
grant execute on function public._inv_hold_span(text, text, text) to service_role;

create or replace function public.inv_need(p_days integer default 14)
returns table(item_id text, need integer, cls text, week text, d date, held integer)
language sql stable security definer set search_path = public as $$
  with ev as (select e.*, row_number() over (partition by e.class_id order by e.d, e.t) k from public._inv_events(p_days) e),
  -- 跨周作品：这一堂跟下一堂是同一个作品 → 两堂中间零件还装着
  hold as (
    select a.class_id, a.level, a.d d_from, b.d d_to, a.t t_from, b.t t_to, a.week, b.week week_to
      from ev a join ev b on b.class_id = a.class_id and b.k = a.k + 1
     where public._inv_hold_span(a.level, a.week, b.week)
  ),
  -- 某个班某样零件要从公共库存拿几个（专属零件扣掉已经发到的学生）
  per as (
    select e.class_id, e.class_name, e.d, e.t, e.week, b.item_id,
           (b.qty * greatest(e.n - case when i.share = 'own' then (select count(*) from public.inv_alloc a join public.students s on s.id = a.student_id
                                                                   where a.item_id = b.item_id and a.returned_at is null and s.class_id = e.class_id) else 0 end, 0))::int q
      from ev e join public.inv_bom b on b.level = e.level and b.week = e.week join public.inv_items i on i.id = b.item_id
     where e.d >= (now() at time zone 'Asia/Kuala_Lumpur')::date and i.active and i.cat <> 'cons'
  ),
  -- 还装着的：前一堂和下一堂都用的零件，数量取小的
  heldq as (
    select h.*, b.item_id, (least(b.qty, b2.qty) * greatest(ev.n - case when i.share = 'own' then (select count(*) from public.inv_alloc a join public.students s on s.id = a.student_id
                                                                   where a.item_id = b.item_id and a.returned_at is null and s.class_id = h.class_id) else 0 end, 0))::int q
      from hold h join ev on ev.class_id = h.class_id and ev.d = h.d_from and ev.week = h.week
      join public.inv_bom b on b.level = h.level and b.week = h.week
      join public.inv_bom b2 on b2.level = h.level and b2.week = h.week_to and b2.item_id = b.item_id
      join public.inv_items i on i.id = b.item_id where i.active and i.cat <> 'cons'
  ),
  tot as (
    select p.item_id, p.class_name, p.week, p.d, p.q,
           coalesce((select sum(hq.q) from heldq hq where hq.item_id = p.item_id and hq.class_id <> p.class_id
                      and (hq.d_from, hq.t_from) < (p.d, p.t) and (p.d, p.t) < (hq.d_to, hq.t_to)), 0)::int h
      from per p where p.q > 0
  ),
  x as (select tot.*, row_number() over (partition by item_id order by q + h desc, d) rn from tot)
  select item_id, (q + h)::int, class_name, week, d, h from x where rn = 1;
$$;

-- 结果：每一段两堂中间还装着什么
select '跨周保留 ' || (sp ->> 0) || '→' || (sp ->> (jsonb_array_length(sp) - 1)) as 项目,
       (select string_agg(i.name || case when least(a.qty, b.qty) > 1 then '×' || least(a.qty, b.qty) else '' end, '、' order by i.sort)
          from public.inv_bom a join public.inv_bom b on b.level = 'L2' and b.week = (sp ->> 1) and b.item_id = a.item_id
          join public.inv_items i on i.id = a.item_id
         where a.level = 'L2' and a.week = (sp ->> 0) and i.cat <> 'cons') as 第一段中间还装着
  from public.app_settings s, jsonb_array_elements(s.value -> 'L2') sp where s.key = 'inv_hold';
