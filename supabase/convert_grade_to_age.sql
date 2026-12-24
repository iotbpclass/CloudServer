-- =====================================================================
-- 把学生资料里的「年级」换算成「年龄」（2026-12-24）
--   4年级 / 四年级 / 小四 / Std 4 / Year 4 → 10 岁（年级 + 6）
--   F1 / Form 1 / 中一 / 初一            → 13 岁（+ 12）
--   高一 → 16 岁
--   已经是数字的不动；看不懂的不动（最后会列出来，你自己改）
-- 可以重复跑（换过的已经是数字，不会再动）。
-- =====================================================================

create or replace function public._grade_to_age(g text)
returns text language plpgsql immutable set search_path = public as $$
declare t text := lower(regexp_replace(btrim(coalesce(g, '')), '\s+', '', 'g')); m text[]; n int;
begin
  if t = '' or t ~ '^\d{1,2}$' then return btrim(coalesce(g, '')); end if;
  t := translate(t, '一二三四五六', '123456');
  m := regexp_match(t, '^(?:f|form|tingkatan|中|初)([1-5])$');
  if m is not null then return (m[1]::int + 12)::text; end if;
  m := regexp_match(t, '^高([1-3])$');
  if m is not null then return (m[1]::int + 15)::text; end if;
  m := regexp_match(t, '^(?:小|std|standard|darjah|year|p|primary)([1-6])$');
  if m is not null then return (m[1]::int + 6)::text; end if;
  m := regexp_match(t, '^([1-6])(?:年级|年級)$');
  if m is not null then return (m[1]::int + 6)::text; end if;
  return btrim(g);
end $$;

-- 1. 预览：原本填的 → 换算后
select name as "学生", grade as "原本填的", public._grade_to_age(grade) as "换算成年龄",
       case when grade <> '' and public._grade_to_age(grade) !~ '^\d{1,2}$' then '⚠ 看不懂，请自己改' else '' end as "备注"
  from public.students where left_at is null order by name;

-- 2. 换算（看过预览没问题再跑这一句）
update public.students set grade = public._grade_to_age(grade)
 where grade is distinct from public._grade_to_age(grade);
