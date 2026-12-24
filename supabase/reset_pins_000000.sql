-- =====================================================================
-- 一次性：把现在全部学生的 PIN 改成 000000，第一次登入要换（2026-12-24）
-- 先跑 setup_v9_pin_first.sql，再跑这份。只跑一次（再跑会把大家改好的 PIN 又洗掉）。
-- 同名的学生：第一个 000000，第二个 000001……（下面会列出来）
-- =====================================================================
begin;

-- 先全部改成暂时的 PIN，避免跟同名的人撞
update public.students set pin = lpad((900000 + row_number)::text, 6, '0')
  from (select id, row_number() over (order by created_at, id) as row_number from public.students where left_at is null) x
 where students.id = x.id;

-- 再按加入的先后，一个一个给预设 PIN
do $$
declare r record;
begin
  for r in select id, name from public.students where left_at is null order by created_at, id loop
    update public.students set pin = public._default_pin(r.name, r.id), pin_changed_at = null where id = r.id;
  end loop;
end $$;

commit;

-- 结果：PIN 不是 000000 的就是同名的人，要告诉他自己的 PIN
select name as "学生", pin as "PIN", case when pin = '000000' then '' else '⚠ 同名，告诉他这个 PIN' end as "备注"
  from public.students where left_at is null order by (pin <> '000000') desc, name;
