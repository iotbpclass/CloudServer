-- =================================================================
-- 自动工程实作课 · L2 审查后同步（2026-12-21）
-- 在 Supabase → SQL Editor 整份贴进去 → Run。可以重跑。
--
-- 1. 课程编辑页 L2 W1–W36：主题、挑战1、挑战2、作品名、类型照《每周教案_20261221》
--    （W30–W32 挑战清空；停用周 W20／W28／W33／W35 类型＝其他、没有挑战）
--    备注：原本有写的照留，只补上还没有的那几句（等待类排错提示、W12 找错、W30–W34 说明）
--    已经有班上过、锁住的周不会改，最后会列出来
-- 2. 语法小游戏 L2 开放周照新语法周重排；balloon／mono／matrix／arcade／report 从 L2 拿掉
-- =================================================================

create temp table if not exists _l2sync (week text, topic text, ch1 text, ch2 text, work text, kind text, note text);
truncate _l2sync;
insert into _l2sync (week, topic, ch1, ch2, work, kind, note) values
  ('W1', '开学：复习 + 认识代码', '', '', '', '技能', ''),
  ('W2', 'PIR 人体红外｜原理与接线', '反过来亮：预热后：有感应 → 灭；没有感应 → 亮。', '量一量延时：老师调延时旋钮，比较两次灯亮多久。', '', '技能', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W3', 'PIR：厕所占用指示灯', '暗的时候才启用：暗 → 照原本的占用指示；亮 → 两灯都灭。', '连续有人就闪红灯：连续感应满 60 秒，红灯开始闪（课堂先测 10 秒）。', '厕所占用指示灯', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W4', '超声波｜原理与接线', '距离音效：越近哔得越快：< 30 cm 很快、30–100 cm 慢、更远或量不到不响。', '', '', '技能', ''),
  ('W5', '超声波：书包防偷器', '数一数有几次靠近：离开到 50 cm 外再回来 < 50 cm，才算一次；串口印出次数。', '按两次才静音：1 秒内按两次才静音，按一次没用（防止小偷乱按）。', '书包防偷器', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W6', 'I2C LCD｜原理与接线', '自订图案：在 LCD 上画一颗爱心。', '跑马灯：文字从右边跑进来，一直往左滚。', '', '技能', ''),
  ('W7', '电子宠物（1）：LCD 显示状态', '开机说 Hello：开机先显示 Hello, 宠物名字，停一下再开始。', '开机小图案：开机先画 3 只小宠物。', 'LCD 电子宠物', '作品', ''),
  ('W8', 'OLED → 电子宠物换上 OLED', '按钮换页：按 D6：脸 ↔ 大字饱足值，两页切换。', '显示中文：用现成的中文字库，让宠物说中文。', 'OLED 电子宠物', '作品', ''),
  ('W9', '舵机｜原理与接线', '扫描雷达：舵机在 30–150° 来回扫，串口印“角度,距离”。', '直接跳 vs 慢慢转：比较两种转法，说出哪个比较好、为什么。', '', '技能', ''),
  ('W10', '舵机：自动开盖垃圾桶', '缓慢开合：盖子慢慢开、慢慢关，不要“啪”一下。', '桶满了亮红灯：桶内垃圾离盖子不到 5 cm：红灯亮。', '自动开盖垃圾桶', '作品', ''),
  ('W11', '舵机｜机构周', '开盖响一声、关盖前提示：开盖短响一声；关盖前 1 秒提示一次。', '关盖途中有人就重开：关盖关到一半，又有人靠近：马上重新打开。', '智能垃圾桶模型', '作品', ''),
  ('W12', '代码强化周：看懂 + 改写', '重复的数字取名字：把程序里重复出现的数字（8、500、5000）改成有名字的变量。', '改两组参数比较：各改两次近距和关盖时间，记录结果。', '', '技能', 'W12_Task02 学生版故意有 3 个错（找错关卡）：编译会“通过”，要看实际行为。 等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W13', 'DHT11 温湿度｜原理与接线', '舒适度：温度 ≥ 30 而且湿度 ≥ 70：LCD 显示 Stuffy（闷），否则 OK。', '最高温、最低温、最高湿度：一直记住最高温、最低温、最高湿度，串口印出来。', '', '技能', ''),
  ('W14', 'DHT11：衣柜发霉警报器', '最高湿度和几分钟前：按着 D2：第二行显示最高湿度和几分钟前。', '除湿与恢复提醒：湿太久显示 Risk! Dry it out；刚恢复干的 10 秒显示 Recovered。', '衣柜发霉警报器', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W15', '组合周：停车定位器', '记住最佳停车位置：车停好时按 D7：记下这个距离当 STOP 的位置。', 'OLED 进度条：越近进度条越长。', '停车定位器', '作品', ''),
  ('W16', '声音传感器｜原理与接线', '教室音量地图：每 5 秒印出这 5 秒最大的音量。', '两下之间多久？：贴近吹两下：印出两下之间差几毫秒。', '', '技能', ''),
  ('W17', '声音：拍手开关', '拍手密码：4 下 = 密码：灯开变关、关变开。', 'LCD 显示结果：LCD 显示几下、ON／OFF、Accepted／Ignored。', '拍手开关', '作品', ''),
  ('W18', 'WS2812 灯条｜原理与接线', '电位器进度条：转电位器：亮的颗数跟着变。', '自创灯效：自己设计一个灯效：来回跑、彩虹、闪烁……', '', '技能', ''),
  ('W19', '组合周：教室音量灯', '安静奖励：亮不超过 4 颗，持续 10 秒：全条蓝色，OLED 显示 Great! Quiet。', '每秒纪录：每秒串口印：这一秒最大的 level、进红区几次。', '教室音量灯', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W20', '停用｜复习资源：作品诊所', '', '', '', '其他', ''),
  ('W21', '震动传感器｜原理与接线', '三段信号纪录：每秒串口印一行：第几秒、在不在震、安静几秒。', '暂停不算停：安静 5–30 秒显示 Paused；满 30 秒才 Stopped。', '', '技能', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W22', '震动：洗衣机洗好通知', '洗了多久：洗好时第二行显示洗了几秒。', '洗好几次：开机后累计洗好几次：每洗好一次只加 1。', '洗衣机洗好通知', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W23', '土壤湿度｜原理与接线', '重复测量：连读 5 次取平均，跟只读一次比较。', '加平滑：用 W19 的平滑：LCD 同时显示现在的 % 和平滑后的 %。', '', '技能', ''),
  ('W24', '土壤湿度：浇花提醒器', '累计干了多久：第一行显示开机以来总共干了几秒（浇水也不归零）。', '浇水确认：浇完水（干变湿那一下）：第二行显示 Thank you! 2 秒。', '浇花提醒器', '作品', '等很久没反应？打开串口看有没有印出来：有印、灯没变 = 零件或接线坏了。'),
  ('W25', '串口绘图器：把传感器画成曲线', '三条线：声音、土壤、温度三条线一起画。', '找最好的平滑：0.8、0.9、0.95 三种平滑一起画，选一个最好的。', '', '技能', ''),
  ('W26', '雨滴传感器｜原理与接线', '三段：Dry／Wet／Very wet（≥ 75%）。', '连续湿 30 秒才算下雨：湿满 30 秒才显示 Rain!；中间显示 Wet (checking)。', '', '技能', ''),
  ('W27', '雨滴：下雨收衣提醒器', '下了几场雨：第二行显示开机以来下了几场雨。', '越来越急：没确认：每次哔音调升高 200，最高 2000。', '下雨收衣提醒器', '作品', ''),
  ('W28', '停用｜复习资源：选修作品', '', '', '', '其他', ''),
  ('W29', '面包板电源规划：五个零件共存', '引脚规划表：五个零件接哪一脚、用哪个电源（注解填写）', '我家最需要守护的地方：地方、零件、什么时候动作、可能误报（注解填写）', '', '技能', '挑战 1、2 是注解填写（W29_Challenge01／02.ino），不是程序。'),
  ('W30', '期末：家庭守护者｜规划', '', '', '家庭守护者', '作品', '期末三周学生不给程序、不做挑战，学生资料只有简报。只能三选一（Home／Plant／Room）；设计书发纸，老师签名才领零件。不开语法练习。'),
  ('W31', '家庭守护者｜实作', '', '', '家庭守护者', '作品', '期末三周学生不给程序、不做挑战。卡住只指“回去看哪一周”，不直接帮写。不开语法练习。'),
  ('W32', '家庭守护者｜完成', '', '', '家庭守护者', '作品', '期末三周学生不给程序、不做挑战。30 分钟观察纸上记录；只做外壳尺寸规划，不装壳。不开语法练习。'),
  ('W33', '停用｜复习资源：模拟通关', '', '', '', '其他', ''),
  ('W34', '通关挑战：抽题卡限时实作', '', '', '通关挑战', '其他', '抽题卡 1–4、40 分钟；学生骨架 W34_card1–4_L2（脚位 ____ 没填不能编译，正常）。额外挑战：拍手开关（贴近吹气，不计分）。通关日不开语法练习。'),
  ('W35', '停用｜成品化③资源', '', '', '', '其他', ''),
  ('W36', 'L3 体验课：只给一句话', '', '', 'L3 体验：喝水提醒', '其他', '学生没有程序；老师参考 W36_water_L2，学生卡很久才按需展示。');

create temp table if not exists _l2skip (week text);
truncate _l2skip;

do $$
declare r record; old_note text; add_note text; s text;
begin
  for r in select * from _l2sync loop
    if public.course_week_taught('L2', r.week)
       and not coalesce((select unlocked from public.course_weeks where level = 'L2' and week = r.week), false)
       and exists (select 1 from public.course_weeks where level = 'L2' and week = r.week) then
      insert into _l2skip values (r.week); continue;
    end if;
    select note into old_note from public.course_weeks where level = 'L2' and week = r.week;
    old_note := coalesce(old_note, '');
    add_note := '';
    -- 新的备注一句一句补（原本已经有那一句就不重复）
    foreach s in array regexp_split_to_array(r.note, '(?<=。)\s*') loop
      s := btrim(s);
      if s <> '' and position(s in old_note) = 0 then add_note := add_note || s; end if;
    end loop;
    insert into public.course_weeks (level, week, topic, ch1, ch2, work, kind, note, updated_at)
    values ('L2', r.week, r.topic, r.ch1, r.ch2, r.work, r.kind, left(btrim(old_note || case when old_note <> '' and add_note <> '' then E'\n' else '' end || add_note), 1000), now())
    on conflict (level, week) do update set
      topic = excluded.topic, ch1 = excluded.ch1, ch2 = excluded.ch2, work = excluded.work,
      kind = excluded.kind, note = excluded.note, updated_at = now();
  end loop;
end $$;

-- 2. 语法小游戏：L2 开放周
insert into public.course_settings (key, value) values ('game_weeks', '{}'::jsonb) on conflict (key) do nothing;
update public.course_settings
   set value = jsonb_set(value, '{L2}', '{"led": 1, "ifelse": 2, "button": 3, "pet": 3, "tea": 7, "lcd": 8, "night": 9, "base": 10, "dam": 13, "potion": 14, "claw": 15, "clap": 17, "stage": 18, "vend": 22}'::jsonb, true), updated_at = now()
 where key = 'game_weeks';
update public.course_settings
   set value = jsonb_set(value, '{L2}', '{}'::jsonb, true),   -- 旧的跨周标签照旧周数写的，整个清掉
       updated_at = now()
 where key = 'game_week_labels';
-- 跟 sync_game_levels 一样：每个内建游戏属于哪些 Level
update public.games g set levels = coalesce(
    (select array_agg(k order by k) from public.course_settings cs, jsonb_each(cs.value) e(k, v)
      where cs.key = 'game_weeks' and jsonb_typeof(v) = 'object' and v ? g.id), '{}')
 where g.builtin or exists (select 1 from public.course_settings cs, jsonb_each(cs.value) e(k, v)
                             where cs.key = 'game_weeks' and jsonb_typeof(v) = 'object' and v ? g.id);

-- 结果
select '课程：改好的周' as 项目, count(*)::text as 结果 from _l2sync where week not in (select week from _l2skip)
union all
select '课程：锁住没改的周（有班上过）', coalesce(string_agg(week, '、'), '没有') from _l2skip
union all
select '小游戏：拿掉 L2 后变成「没有 Level」的（= 全部 Level 都看得到）',
       coalesce(string_agg(id, '、'), '没有') from public.games where id in ('balloon','mono','matrix','arcade','report') and cardinality(coalesce(levels, '{}')) = 0;

-- 3. 当堂问答「上周 5 题」跳过停用周
--    W 是课程编号，不是第几个星期：L2 停用 W20／W28／W33／W35，
--    所以 W21 的「上周」是 W19、W29 的是 W27、W34 的是 W32、W36 的是 W34。
--    停用周照「排课 → 停用」的设定（app_settings.course_layout），以后改停用周不用再改这里。
create or replace function public.quiz_prev_week(p_level text, p_week text)
returns text language sql stable security definer set search_path = public as $$
  select 'W' || n
    from generate_series(public.week_no(p_week) - 1, 1, -1) n
   where public.week_no(p_week) between 2 and 36
     and ('W' || n) not in (
       select jsonb_array_elements_text(coalesce((select value -> p_level -> 'off' from public.app_settings where key = 'course_layout'), '[]'::jsonb)))
   order by n desc
   limit 1;
$$;

create or replace function public.quiz_build(p_level text, p_week text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.q || jsonb_build_object('id', p_level || '|' || w.wk || '|' || (x.i - 1),
                                                        'src', case when w.ord = 1 and x.i > 5 then '上一级复习' else w.src end, 'week', w.wk)
                            order by w.ord, x.i), '[]'::jsonb)
  from (values (1, '本周', p_week),
               (2, '上周', public.quiz_prev_week(p_level, p_week))) w(ord, src, wk)
  cross join lateral jsonb_array_elements(public.quiz_week_qs(p_level, w.wk)) with ordinality x(q, i)
  where w.wk is not null
    and (x.i <= 5 or (w.ord = 1 and public.week_no(p_week) = 1 and x.i <= 10));
$$;
revoke all on function public.quiz_prev_week(text, text) from public, anon;
grant execute on function public.quiz_prev_week(text, text) to service_role;
revoke all on function public.quiz_build(text, text) from public, anon, authenticated;
grant execute on function public.quiz_build(text, text) to service_role;

select '问答：L2 W21 的上周' as 项目, coalesce(public.quiz_prev_week('L2', 'W21'), '（没有）') as 结果
union all select '问答：L2 W36 的上周', coalesce(public.quiz_prev_week('L2', 'W36'), '（没有）');
