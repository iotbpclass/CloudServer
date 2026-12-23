-- V8.9.10 每周「学到什么」（给家长看）+ 给家长看加上宠物技能
-- 要先跑过 setup_v899_parent_view.sql。重复跑没关系：已经有的「学到什么」不会被盖掉（你在 app 改过的会留着）。
-- 跑法：Supabase → SQL Editor → 整份贴上 → Run。

create table if not exists public.course_learn (
  level text not null,
  week text not null check (week ~ '^W([1-9]|[12][0-9]|3[0-6])$'),
  learn text not null default '' check (char_length(learn) <= 120),
  updated_at timestamptz not null default now(),
  primary key (level, week)
);
alter table public.course_learn enable row level security;
drop policy if exists "course_learn read" on public.course_learn;
create policy "course_learn read" on public.course_learn for select to authenticated using (true);
grant select on public.course_learn to authenticated;

-- 老师改：上过的周也可以改（这只是给家长看的说明，不影响课程）
create or replace function public.course_learn_set(p_level text, p_week text, p_learn text) returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  insert into public.course_learn(level, week, learn) values (p_level, p_week, left(btrim(coalesce(p_learn, '')), 120))
  on conflict (level, week) do update set learn = excluded.learn, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.course_learn_set(text, text, text) to authenticated;

-- 初稿：照「每周教案_L1L2_finalised.xlsx」写的
insert into public.course_learn(level, week, learn) values
  ('L1','W1','接线安全 · 面包板怎么连 · 点亮第一颗 LED'),
  ('L1','W2','装好 mBlock · 让灯闪烁 · 跑马灯 · 「重复执行」'),
  ('L1','W3','按钮输入 · 「如果…那么」判断'),
  ('L1','W4','用一个按钮切换三种状态 · 第一次用变量'),
  ('L1','W5','「如果…否则」· 按一下开、再按一下关（消抖）'),
  ('L1','W6','蜂鸣器发声原理 · 播放音调 · 门铃和警报声'),
  ('L1','W7','两段计时 · 「重复执行几次」· 灯号加声音'),
  ('L1','W8','PWM 调亮度 · 认识板子上的 ~ 脚位'),
  ('L1','W9','RGB 三原色混色 · 呼吸灯 · 乘除运算'),
  ('L1','W10','旋钮（模拟输入 0–1023）· 串口看数字 · 旋钮调亮度和音高'),
  ('L1','W11','计时器 · 用变量记饱足值 · 5 颗灯当血条'),
  ('L1','W12','RGB 表情 · 提醒只响一次 · 做成宠物装进盒子'),
  ('L1','W13','磁簧开关（门磁）· 上拉电阻 · 万用表量通断'),
  ('L1','W14','先画设计图再接线 · 门磁一离开就警报'),
  ('L1','W15','警报锁住 · 按钮才能解除 · 装进抽屉实测'),
  ('L1','W16','记住上一次的状态 · 计时判断「开太久」'),
  ('L1','W17','侦测「打开→关上」的动作 · 按钮清除通知'),
  ('L1','W18','作品诊所：五步排错 · 挑旧作品加新功能'),
  ('L1','W19','行动电源独立供电 · 「与 / 或」判断 · 四种闪灯模式'),
  ('L1','W20','随机数 · 随机变色灯'),
  ('L1','W21','7 颗灯排成骰子 · 随机 1–6'),
  ('L1','W22','摇骰动画 · 「或」组合判断 · 掷 60 次测公平'),
  ('L1','W23','光敏传感器 · 自己测量定门槛 · 天黑自动亮'),
  ('L1','W24','三档亮度 · 两颗旋钮调门槛和亮度'),
  ('L1','W25','分辨短按和长按 · 读书模式 · 装盒'),
  ('L1','W26','光敏计数：遮一下加 1 · 达标提示'),
  ('L1','W27','随机等待 · 两人抢按 · 记录反应时间'),
  ('L1','W28','全年复习 · 旧作品改造'),
  ('L1','W29','自己选题 · 画接线图和流程图 · 定验收标准'),
  ('L1','W30','照设计图制作 · 一个模块一个测试'),
  ('L1','W31','整合功能 · 写排错记录 · 存版本'),
  ('L1','W32','装壳 · 真实场景测试'),
  ('L1','W33','上台发表：问题、示范、原理、改进'),
  ('L1','W34','抽题卡，40 分钟独立完成'),
  ('L1','W35','补考 · 体验 L2 的人体感应和超声波'),
  ('L1','W36','成品化：复原、装壳、功能验收、带回家'),
  ('L2','W1','认识 Arduino 程序：setup / loop · 看懂错误讯息'),
  ('L2','W2','PIR 人体红外感应 · digitalRead · if / else'),
  ('L2','W3','else if · 用 millis 计时不卡住 · 厕所占用灯'),
  ('L2','W4','超声波测距 · 第一次用库 · 串口除错'),
  ('L2','W5','超声波三段距离 · 蜂鸣器警报 · 按钮静音'),
  ('L2','W6','I2C LCD 显示屏 · 显示文字和距离'),
  ('L2','W7','自己写函数 · return 回传值 · LCD 电子宠物'),
  ('L2','W8','OLED 画图和表情 · 函数参数 · String 文字'),
  ('L2','W9','舵机转角度 · analogRead 读光敏'),
  ('L2','W10','超声波加舵机自动开盖 · && || ! 逻辑判断'),
  ('L2','W11','机构设计：力臂和角度 · 盖子慢慢开合'),
  ('L2','W12','变量型别 int / long / float · 找错、改代码'),
  ('L2','W13','DHT11 温湿度 · 读不到要显示 Error'),
  ('L2','W14','湿度两个门槛 · 持续够久才警报 · const 常数'),
  ('L2','W15','map / constrain 换算 · 越近闪越快'),
  ('L2','W16','声音传感器 · 算相对音量 · 自己校准门槛'),
  ('L2','W17','数拍手次数 · i++ · 拍 2 下开、3 下关'),
  ('L2','W18','WS2812 彩色灯条 · for 循环'),
  ('L2','W19','平滑读数 · 音量灯条：绿、黄、红'),
  ('L2','W20','作品诊所：五步排错'),
  ('L2','W21','震动传感器 · 数 1 秒震几次 · 算安静多久'),
  ('L2','W22','switch / case 状态机 · 洗衣机洗好通知'),
  ('L2','W23','土壤湿度传感器 · 校准干湿 · 换算成百分比'),
  ('L2','W24','+= / -= · 两个门槛 · 浇花提醒'),
  ('L2','W25','串口绘图器：把传感器读数画成曲线'),
  ('L2','W26','雨滴传感器 · 校准 · 两个门槛复习'),
  ('L2','W27','下雨状态机 · 按钮确认 · 收衣提醒'),
  ('L2','W28','选修作品'),
  ('L2','W29','面包板电源规划 · 五个零件同时运作 · 共地'),
  ('L2','W30','期末规划：系统图、零件清单、引脚表、流程'),
  ('L2','W31','分阶段实作 · 一个零件一个测试 · 存版本'),
  ('L2','W32','整合测试 · 警报确认 · 30 分钟稳定测试'),
  ('L2','W33','模拟通关'),
  ('L2','W34','抽题卡，40 分钟独立实作'),
  ('L2','W35','成品化：复原、装壳、功能验收、带回家'),
  ('L2','W36','L3 体验：自己定规格、设计流程、做原型')
on conflict (level, week) do nothing;

-- 给家长看：多带「学到什么」和宠物技能（只用来显示学会了什么，不显示答错、忘了）
create or replace function public.my_parent_view() returns jsonb
  language plpgsql stable security definer
  set search_path to 'public'
as $$
declare
  s public.students;
  c public.classes;
begin
  select * into s from public.students where auth_user_id = auth.uid();
  if s.id is null then return jsonb_build_object('ok', false, 'error', '只有学生账号可以看'); end if;
  select * into c from public.classes where id = s.class_id;
  return jsonb_build_object(
    'ok', true,
    'name', s.name, 'level', s.level,
    'cls', coalesce(c.name, ''),
    'sessions', coalesce(c.sessions, '{}'::jsonb),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('w', p.week, 'date', p.date, 'att', p.attend,
                                                            'sum', p.ai_summary, 'ph', p.hw_photos))
                            from public.progress p where p.student_id = s.id), '[]'::jsonb),
    'words', coalesce((select jsonb_object_agg(to_char(r.month, 'YYYY-MM'), r.words)
                         from public.monthly_reports r
                        where r.student_id = s.id and btrim(r.words) <> ''), '{}'::jsonb),
    'learn', coalesce((select jsonb_object_agg(l.week, l.learn) from public.course_learn l
                        where l.level = s.level and btrim(l.learn) <> ''), '{}'::jsonb),
    'skills', coalesce((select jsonb_agg(jsonb_build_object('w', k.week, 'box', k.box,
                                                          'at', to_char(k.learned_at at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD')))
                          from public.pet_skills k where k.student_id = s.id and k.level = s.level), '[]'::jsonb)
  );
end $$;
revoke all on function public.my_parent_view() from public, anon;
grant execute on function public.my_parent_view() to authenticated;
