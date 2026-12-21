-- =================================================================
-- 修：上传 quiz_bank.json 出现「DELETE requires a WHERE clause」（2026-12-21）
-- Supabase 从网页呼叫时不准没有 WHERE 的 DELETE（防止一次删光整张表），
-- quiz_bank_import 里的 delete 补上 where true。其他照旧。可以重跑。
-- =================================================================
create or replace function public.quiz_bank_import(p_bank jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  lv text;
  wk text;
  v jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if jsonb_typeof(p_bank) <> 'object' then raise exception '这不是 quiz_bank.json 的格式'; end if;
  for lv in select k from jsonb_object_keys(p_bank) k loop
    if jsonb_typeof(p_bank->lv) <> 'object' then raise exception '「%」下面应该是一周一周的题目', lv; end if;
  end loop;
  delete from public.quiz_bank_default where true;
  for lv, wk, v in select l.key, w.key, w.value from jsonb_each(p_bank) l, jsonb_each(l.value) w loop
    if wk ~ '^W([1-9]|[12][0-9]|3[0-6])$' and jsonb_typeof(v) = 'array' then
      insert into public.quiz_bank_default (level, week, qs) values (lv, wk, v);
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'weeks', n);
end $$;
