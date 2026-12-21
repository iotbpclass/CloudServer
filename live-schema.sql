--
-- PostgreSQL database dump
--

\restrict lPdXI3S5zX5N19qOTanYmHyoAUGW8fK0OYIPMbX5FKIUGZsQmxcc0ueMVNT1eFy

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12 (Debian 17.12-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: pg_database_owner
--

CREATE SCHEMA public;


ALTER SCHEMA public OWNER TO pg_database_owner;

--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: pg_database_owner
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: storage; Type: SCHEMA; Schema: -; Owner: supabase_admin
--

CREATE SCHEMA storage;


ALTER SCHEMA storage OWNER TO supabase_admin;

--
-- Name: buckettype; Type: TYPE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TYPE storage.buckettype AS ENUM (
    'STANDARD',
    'ANALYTICS',
    'VECTOR'
);


ALTER TYPE storage.buckettype OWNER TO supabase_storage_admin;

--
-- Name: _class_off(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._class_off(p_class uuid) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select array(select distinct w from (
    select unnest(public._lv_off(c.level)) w from public.classes c where c.id = p_class
    union all
    select jsonb_array_elements_text(coalesce(c.skip, '[]'::jsonb)) from public.classes c where c.id = p_class) x
   where w ~ '^W([1-9]|[12][0-9]|3[0-6])$');
$_$;


ALTER FUNCTION public._class_off(p_class uuid) OWNER TO postgres;

--
-- Name: _class_plan(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._class_plan(p_id uuid, p_to date) RETURNS TABLE(d date, kind text, week text, t_start text, t_end text, note text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
-- SKIP-WRAPPER v2（setup_lessons.sql）：锁定历史 + Level 停用 + 班级跳过
#variable_conflict use_variable
declare
  c public.classes%rowtype; offs text[]; lab text[]; r record;
  fz date; lastw int := 0; i int := 0; curw text := null; nlab int;
begin
  select * into c from public.classes x where x.id = p_id;
  if not found or c.first_day is null then return; end if;
  offs := public._class_off(p_id);

  -- ① 已经锁定的日子（这一轮开课日之后、今天之前）
  select max(h.d) into fz from public.class_plan_hist h
   where h.class_id = p_id and h.d >= c.first_day and h.d < public.today_myt();
  if fz is not null then
    for r in select * from public.class_plan_hist h where h.class_id = p_id and h.d >= c.first_day and h.d <= least(fz, p_to)
              order by h.d, h.t_start loop
      d := r.d; kind := r.kind; week := r.week; t_start := r.t_start; t_end := r.t_end; note := r.note;
      if r.kind = 'lesson' and public.week_no(r.week) <= 36 then lastw := greatest(lastw, public.week_no(r.week)); curw := r.week; end if;
      return next;
    end loop;
    if p_to <= fz then return; end if;
    if lastw > 0 then curw := 'W' || lastw; end if;
  end if;

  -- ② 还没锁定的：有效的 W（最后上过的 W 之后、不是停用 / 跳过的）
  lab := array(select 'W' || g from generate_series(lastw + 1, 36) g where not (('W' || g) = any (offs)) order by g);
  nlab := coalesce(array_length(lab, 1), 0);
  for r in select * from public._class_plan_base(p_id, p_to) b where fz is null or b.d > fz order by b.d, b.t_start loop
    d := r.d; kind := r.kind; t_start := r.t_start; t_end := r.t_end; note := r.note;
    if r.kind = 'lesson' then
      i := i + 1;
      if i <= nlab then week := lab[i]; curw := week; else kind := 'over'; week := null; curw := null; end if;
    elsif r.kind = 'over' then
      week := null; curw := null;   -- 全部上完之后：跟原本一样不显示 W
    else
      week := curw;   -- 不上课的日子：显示「上一堂是哪个 W」
    end if;
    return next;
  end loop;
end $$;


ALTER FUNCTION public._class_plan(p_id uuid, p_to date) OWNER TO postgres;

--
-- Name: _class_plan_base(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._class_plan_base(p_id uuid, p_to date) RETURNS TABLE(d date, kind text, week text, t_start text, t_end text, note text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  c public.classes%rowtype;
  cal jsonb; fin jsonb; n int := 0; r record; hn text; owe int := 0;   -- owe：停了几次课，12 月要补几堂
  need int;
begin
  select * into c from public.classes x where x.id = p_id;
  if not found or c.first_day is null or c.t_start is null or c.t_end is null or p_to < c.first_day then return; end if;
  need := 36 - coalesce(array_length(public._class_off(p_id), 1), 0);
  select value into cal from public.app_settings where key = 'class_calendar';
  select value into fin from public.app_settings where key = 'finishing_plan';
  cal := coalesce(cal, '{}'::jsonb); fin := coalesce(fin, '{}'::jsonb);
  for r in
    select x.dd, x.src, x.ts, x.te from (
      select g::date dd, 'reg'::text src, c.t_start ts, c.t_end te
        from generate_series(c.first_day::timestamp, p_to::timestamp, interval '7 day') g
      union all
      select (e->>'d')::date, 'extra', coalesce(nullif(e->>'s', ''), c.t_start), coalesce(nullif(e->>'e', ''), c.t_end)
        from jsonb_array_elements(c.extra) e
       where (e->>'d') ~ '^\d{4}-\d{2}-\d{2}$' and (e->>'d')::date between c.first_day and p_to
    ) x order by x.dd, x.ts
  loop
    hn := null; note := null;
    if r.src = 'extra' then kind := 'lesson'; note := '补课';
    elsif c.cancel ? r.dd::text then kind := 'cancel'; if extract(month from r.dd) <> 12 then owe := owe + 1; end if;
    else
      select h->>'n' into hn from jsonb_array_elements(coalesce(cal->'holidays', '[]'::jsonb)) h
       where h->>'d' = r.dd::text and coalesce((h->>'off')::boolean, true) limit 1;
      if hn is not null then kind := 'holiday'; note := hn;
      elsif coalesce((cal->>'dec_off')::boolean, true) and extract(month from r.dd) = 12 then
        if (owe > 0 or n < need) and r.dd - c.first_day > 180 and not (coalesce((cal->>'fifth_off')::boolean, true) and extract(day from r.dd) >= 29) then
          note := '12月补课'; owe := greatest(owe - 1, 0);
          kind := case when n < need then 'lesson' else 'over' end;
        else kind := 'dec'; end if;
      elsif exists (select 1 from jsonb_each(fin) y, jsonb_array_elements_text(coalesce(y.value->'days', '[]'::jsonb)) f
                     where f ~ '^\d{4}-\d{2}-\d{2}$' and date_trunc('week', f::date) = date_trunc('week', r.dd)) then kind := 'fin';
      elsif exists (select 1 from jsonb_array_elements_text(coalesce(cal->'review', '[]'::jsonb) || coalesce(c.review, '[]'::jsonb)) v
                     where v ~ '^\d{4}-\d{2}-\d{2}$' and date_trunc('week', v::date) = date_trunc('week', r.dd)) then kind := 'review';
      elsif coalesce((cal->>'fifth_off')::boolean, true) and extract(day from r.dd) >= 29 then
        -- 第五周补课（setup_fifth_makeup.sql）：这个月有一堂碰到公假放假 → 第五个星期拿来上课
        if coalesce((cal->>'fifth_makeup')::boolean, false) and exists (
             select 1 from jsonb_array_elements(coalesce(cal->'holidays', '[]'::jsonb)) h
              where coalesce((h->>'off')::boolean, true)
                and (h->>'d') ~ '^\d{4}-\d{2}-\d{2}$'
                and date_trunc('month', (h->>'d')::date) = date_trunc('month', r.dd)
                and extract(dow from (h->>'d')::date) = extract(dow from r.dd)
                and (h->>'d')::date >= c.first_day
                and (h->>'d')::date <> r.dd) then
          kind := 'lesson'; note := '第五周补课';
        else
          kind := 'fifth';
        end if;
      else kind := 'lesson';
      end if;
    end if;
    if kind = 'lesson' then
      n := n + 1;
      if n > need then kind := 'over'; week := null; else week := 'W' || n; end if;
    else
      week := case when n between 1 and need then 'W' || n else null end;
    end if;
    d := r.dd; t_start := r.ts; t_end := r.te;
    return next;
  end loop;
end $_$;


ALTER FUNCTION public._class_plan_base(p_id uuid, p_to date) OWNER TO postgres;

--
-- Name: _inv_deliv_line(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_deliv_line(p_row jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare th public.takehome; st record; pr public.inv_proj; items jsonb; prob text := null; done boolean;
begin
  if p_row ? 'th' then
    select * into th from public.takehome where id = (p_row->>'th')::uuid;
    if th.id is null then return jsonb_build_object('ok', false, 'problem', '找不到这条带回家纪录'); end if;
    select * into pr from public.inv_proj p where p.level = th.level and th.week = any (p.weeks) and p.status <> 'off' order by (p.status = 'ok') desc limit 1;
    done := exists (select 1 from public.inv_deliv d where d.takehome_id = th.id and d.status = 'done');
    if th.choice not in ('now', 'picked') then prob := '学生还没确定要带这件（预选不交付）'; end if;
    select null::uuid id, null::text name, null::uuid class_id, null::text level into st;
  else
    select s.id, s.name, s.class_id, s.level into st from public.students s where s.id = (p_row->>'student')::uuid;
    if st.id is null then return jsonb_build_object('ok', false, 'problem', '找不到学生'); end if;
    select * into pr from public.inv_proj where id = p_row->>'proj';
    if pr.id is not null and not pr.gift then prob := '「' || pr.name || '」不是赠送作品：要先在带回家登记'; end if;
    done := exists (select 1 from public.inv_deliv d where d.student_id = st.id and d.proj_id = pr.id and d.kind = 'gift' and d.status = 'done');
  end if;
  if done then prob := '已经交付过了'; end if;
  if pr.status = 'off' then prob := coalesce(prob, '「' || pr.name || '」的清单停用了'); end if;
  if pr.id is null then prob := coalesce(prob, '这个作品还没有带回家清单（去「作品 BOM」建立）');
  elsif pr.status = 'draft' then prob := coalesce(prob, '「' || pr.name || '」的清单还没确认');
  end if;
  if p_row ? 'items' then
    items := (select coalesce(jsonb_agg(jsonb_build_object('item', i.id, 'name', i.name, 'qty', (x->>'qty')::int, 'cons', i.cat = 'cons', 'tool', i.cat = 'tool')), '[]')
                from jsonb_array_elements(p_row->'items') x join public.inv_items i on i.id = x->>'item' where (x->>'qty') ~ '^\d{1,3}$' and (x->>'qty')::int > 0);
    if exists (select 1 from jsonb_array_elements(p_row->'items') x where coalesce(x->>'qty', '') !~ '^\d{1,3}$') then prob := coalesce(prob, '调整的数量要 0 以上的整数'); end if;
    if exists (select 1 from jsonb_array_elements(items) y where (y->>'tool')::boolean) then prob := coalesce(prob, '工具不能交付给学生'); end if;
  elsif pr.id is not null then
    items := (select coalesce(jsonb_agg(jsonb_build_object('item', i.id, 'name', i.name, 'qty', pi.qty, 'cons', i.cat = 'cons') order by i.sort), '[]')
                from public.inv_proj_items pi join public.inv_items i on i.id = pi.item_id where pi.proj_id = pr.id);
  else items := '[]';
  end if;
  return jsonb_build_object('ok', prob is null, 'problem', prob,
    'kind', case when th.id is not null then 'takehome' else 'gift' end,
    'th', th.id, 'student', coalesce(th.student_id, st.id), 'name', coalesce(th.name, st.name), 'class', coalesce(th.class_id, st.class_id),
    'level', coalesce(th.level, pr.level), 'week', coalesce(th.week, pr.weeks[1], ''),
    'proj', pr.id, 'proj_name', coalesce(pr.name, th.project, ''), 'proj_status', pr.status, 'proj_version', pr.version,
    'nomat', pr.status = 'nomat', 'items', case when pr.status = 'nomat' and not (p_row ? 'items') then '[]'::jsonb else items end,
    'reason', coalesce(p_row->>'reason', ''));
end $_$;


ALTER FUNCTION public._inv_deliv_line(p_row jsonb) OWNER TO postgres;

--
-- Name: _inv_events(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_events(p_days integer) RETURNS TABLE(class_id uuid, class_name text, level text, d date, t text, week text, n integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare c record; today date := (now() at time zone 'Asia/Kuala_Lumpur')::date; r record; g int;
begin
  for c in select x.*, (select count(*) from public.students s where s.class_id = x.id and s.left_at is null)::int nn
             from public.classes x where not x.archived and not coalesce(x.demo, false) loop
    if c.nn = 0 then continue; end if;
    if coalesce(c.auto, false) and c.first_day is not null and c.t_start is not null then
      for r in select * from public._class_plan(c.id, today + p_days) p where p.d >= today - 14 and p.kind = 'lesson' and p.week is not null loop
        class_id := c.id; class_name := c.name; level := c.level; d := r.d; t := coalesce(r.t_start, c.t_start); week := r.week; n := c.nn; return next;
      end loop;
    else
      for g in 1..2 loop
        if public.week_no(c.week) + g > 36 then continue; end if;
        class_id := c.id; class_name := c.name; level := c.level; d := today + 7 * g; t := '00:00'; week := 'W' || (public.week_no(c.week) + g); n := c.nn; return next;
      end loop;
    end if;
  end loop;
end $$;


ALTER FUNCTION public._inv_events(p_days integer) OWNER TO postgres;

--
-- Name: _inv_hold_span(text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_hold_span(p_level text, p_wa text, p_wb text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case
    when exists (select 1 from public.app_settings s where s.key = 'inv_hold' and jsonb_typeof(s.value -> p_level) = 'array')
      then exists (select 1 from public.app_settings s, jsonb_array_elements(s.value -> p_level) sp
                    where s.key = 'inv_hold' and sp ? p_wa and sp ? p_wb and p_wa <> p_wb)
    else exists (select 1 from public.inv_proj p where p.level = p_level and p.status <> 'off' and cardinality(p.weeks) > 1
                    and p_wa = any (p.weeks) and p_wb = any (p.weeks))
  end;
$$;


ALTER FUNCTION public._inv_hold_span(p_level text, p_wa text, p_wb text) OWNER TO postgres;

--
-- Name: _inv_occ_release_plan(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_occ_release_plan(p_lines jsonb) RETURNS TABLE(occ_id uuid, item_id text, qty integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare pr record; o record; e jsonb; want int; got int;
begin
  for pr in
    select l->>'class' cls, l->>'proj' proj, y->>'item' item, sum((y->>'qty')::int) q
      from jsonb_array_elements(p_lines) l, jsonb_array_elements(l->'items') y
     where (l->>'ok')::boolean and not (y->>'cons')::boolean and l->>'class' is not null and l->>'proj' is not null
     group by 1, 2, 3
  loop
    want := pr.q;
    for o in select * from public.inv_occ x where x.status = 'active' and x.class_id = pr.cls::uuid and x.proj_id = pr.proj order by x.at loop
      exit when want <= 0;
      select coalesce((select (z->>'qty')::int from jsonb_array_elements(o.items) z where z->>'item' = pr.item limit 1), 0) into got;
      got := least(got, want);
      if got > 0 then occ_id := o.id; item_id := pr.item; qty := got; return next; want := want - got; end if;
    end loop;
  end loop;
end $$;


ALTER FUNCTION public._inv_occ_release_plan(p_lines jsonb) OWNER TO postgres;

--
-- Name: _inv_occ_take(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_occ_take(p_id uuid, p_item text, p_qty integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare o public.inv_occ; left_ jsonb := '[]'; e jsonb; q int;
begin
  select * into o from public.inv_occ where id = p_id for update;
  for e in select * from jsonb_array_elements(o.items) loop
    q := (e->>'qty')::int - case when e->>'item' = p_item then p_qty else 0 end;
    if q > 0 then left_ := left_ || jsonb_build_array(jsonb_build_object('item', e->>'item', 'qty', q)); end if;
  end loop;
  update public.inv_occ set items = left_, status = case when jsonb_array_length(left_) = 0 then 'released' else status end,
         released_at = case when jsonb_array_length(left_) = 0 then now() else released_at end where id = p_id;
  insert into public.inv_log (item_id, item_name, delta, kind, note)
  select p_item, i.name, 0, 'occ_release', o.class_name || ' 交付时释放占用 ' || p_qty || ' 个：' || o.label from public.inv_items i where i.id = p_item;
end $$;


ALTER FUNCTION public._inv_occ_take(p_id uuid, p_item text, p_qty integer) OWNER TO postgres;

--
-- Name: _inv_pool(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._inv_pool() RETURNS TABLE(item_id text, qty integer, counted boolean, alloc integer, occ integer, avail integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select i.id, i.qty, i.counted,
         coalesce((select sum(a.qty) from public.inv_alloc a where a.item_id = i.id and a.returned_at is null), 0)::int,
         coalesce((select sum((e->>'qty')::int) from public.inv_occ o, jsonb_array_elements(o.items) e where o.status = 'active' and e->>'item' = i.id), 0)::int,
         (i.qty - coalesce((select sum(a.qty) from public.inv_alloc a where a.item_id = i.id and a.returned_at is null), 0)
                - coalesce((select sum((e->>'qty')::int) from public.inv_occ o, jsonb_array_elements(o.items) e where o.status = 'active' and e->>'item' = i.id), 0))::int
    from public.inv_items i;
$$;


ALTER FUNCTION public._inv_pool() OWNER TO postgres;

--
-- Name: _lv_off(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._lv_off(p_level text) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(array(select jsonb_array_elements_text(value->p_level->'off') from public.app_settings where key = 'course_layout'), '{}');
$$;


ALTER FUNCTION public._lv_off(p_level text) OWNER TO postgres;

--
-- Name: _plan_freeze(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._plan_freeze() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare c record; today date := public.today_myt(); n int := 0; k int; last_d date;
begin
  for c in select * from public.classes where auto and not archived and not demo and first_day is not null and t_start is not null loop
    if c.first_day >= today then continue; end if;
    select max(h.d) into last_d from public.class_plan_hist h where h.class_id = c.id and h.d >= c.first_day;
    -- 昨天以前的都存过了就不用再算
    if last_d is not null and not exists (select 1 from public._class_plan_base(c.id, today - 1) b where b.d > last_d and b.d < today) then continue; end if;
    insert into public.class_plan_hist (class_id, d, kind, week, t_start, t_end, note)
    select c.id, p.d, p.kind, p.week, p.t_start, p.t_end, p.note
      from public._class_plan(c.id, today - 1) p
     where p.d < today and p.d >= c.first_day
    on conflict (class_id, d, kind, t_start) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;


ALTER FUNCTION public._plan_freeze() OWNER TO postgres;

--
-- Name: _rev_cur(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_cur(p_kind text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me(); s jsonb; rr public.chal_review;
begin
  s := public._rev_state(me);
  if not coalesce((s->>'on')::boolean, false) then return jsonb_build_object('ok', false, 'error', '这个星期没有复习案（有上新课）。'); end if;
  rr := public._rev_pick(me, p_kind, (s->>'wk')::date);
  if rr.id is null then return jsonb_build_object('ok', false, 'error', '没有可以复习的题了，全部都复习过关 👍'); end if;
  return jsonb_build_object('ok', true, 'me', me, 'id', rr.id);
end $$;


ALTER FUNCTION public._rev_cur(p_kind text) OWNER TO postgres;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: chal_review; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.chal_review (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    kind text NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    wk date NOT NULL,
    bad boolean DEFAULT false NOT NULL,
    line_ok boolean DEFAULT false NOT NULL,
    hint boolean DEFAULT false NOT NULL,
    misses integer DEFAULT 0 NOT NULL,
    tries integer DEFAULT 0 NOT NULL,
    done boolean DEFAULT false NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    last jsonb,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    done_at timestamp with time zone,
    CONSTRAINT chal_review_kind_check CHECK ((kind = ANY (ARRAY['det'::text, 'wire'::text])))
);


ALTER TABLE public.chal_review OWNER TO postgres;

--
-- Name: _rev_det_view(jsonb, public.chal_review); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_det_view(me jsonb, rr public.chal_review) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare d jsonb; opts jsonb; seed text;
begin
  select data into d from public.det_bank where level = rr.level and week = rr.week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一题不见了。'); end if;
  seed := rr.id::text;   -- 选项顺序跟原本那一周不一样
  select jsonb_agg(o order by md5(seed || o)) into opts from jsonb_array_elements_text(d->'opts') o;
  return jsonb_build_object('ok', true, 'review', true, 'bad', rr.bad, 'week', rr.week, 'level', rr.level,
    'title', d->>'title', 'badge', d->>'badge', 'story', d->>'story', 'pre', d->>'pre', 'code', d->'code',
    'step', case when rr.done then 3 when rr.line_ok then 2 else 1 end,
    'misses', rr.misses, 'hint', case when rr.hint or rr.done then d->>'hint' end,
    'bug', case when rr.line_ok or rr.done then (d->>'bug')::int end,
    'ask', case when rr.line_ok or rr.done then d->>'ask' end,
    'opts', case when rr.line_ok or rr.done then opts end,
    'done', rr.done,
    'answer', case when rr.done then d->'opts'->>((d->>'ans')::int) end,
    'why', case when rr.done then d->>'why' end,
    'bones', rr.bones, 'xp', 0);
end $$;


ALTER FUNCTION public._rev_det_view(me jsonb, rr public.chal_review) OWNER TO postgres;

--
-- Name: _rev_pay(jsonb, public.chal_review, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_pay(me jsonb, rr public.chal_review, p_full boolean, p_title text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare b int := case when p_full and rr.bad then 15 else 10 end;
        icon text := case when rr.kind = 'det' then '🔁🕵️ 复习破案' else '🔁🔌 复习接线' end;
begin
  update public.chal_review set done = true, done_at = now(), bones = b where id = rr.id;
  perform public.pet_give_internal((me->>'sid')::uuid, null::uuid,
          icon || '：' || rr.week || ' ' || coalesce(p_title, '') || (case when b = 15 then '（以前错过，这次一次就对）' else '' end), b, 0, 0, null, false);
  perform public.pet_discharge_internal((me->>'sid')::uuid, null::uuid, icon || '过关');
  return jsonb_build_object('bones', b, 'xp', 0, 'full', p_full);
end $$;


ALTER FUNCTION public._rev_pay(me jsonb, rr public.chal_review, p_full boolean, p_title text) OWNER TO postgres;

--
-- Name: _rev_pick(jsonb, text, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_pick(me jsonb, p_kind text, p_wk date) RETURNS public.chal_review
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare rr public.chal_review; w text; isbad boolean;
begin
  select * into rr from public.chal_review where student_id = (me->>'sid')::uuid and kind = p_kind and wk = p_wk;
  if rr.id is not null then return rr; end if;
  with bank as (
    select b.week from public.det_bank b where p_kind = 'det' and b.level = me->>'level'
    union all
    select b.week from public.wire_bank b where p_kind = 'wire' and b.level = me->>'level'
  ),
  cand as (
    select b.week, r.id rid,
           (r.id is not null and ((r.done and r.bones < 20) or (not r.done and (r.misses > 0 or r.hint or r.tries > 0)))) bad,
           greatest(coalesce(r.done_at, r.started_at, '1970-01-01'::timestamptz),
                    coalesce((select max(x.started_at) from public.chal_review x
                               where x.student_id = (me->>'sid')::uuid and x.kind = p_kind and x.week = b.week), '1970-01-01'::timestamptz)) touched
      from bank b
      left join public.chal_runs r on r.student_id = (me->>'sid')::uuid and r.kind = p_kind and r.level = me->>'level' and r.week = b.week
     where public.week_no(b.week) <= (me->>'maxw')::int
       and not (coalesce(me->'off', '[]'::jsonb) ? b.week)   -- 停用 / 跳过的周不出复习案
       and not exists (select 1 from public.chal_review x where x.student_id = (me->>'sid')::uuid and x.kind = p_kind
                          and x.level = me->>'level' and x.week = b.week and x.done)
  )
  select c.week, c.bad into w, isbad from cand c
   order by c.bad desc, case when c.bad then c.touched end asc nulls last, random()
   limit 1;
  if w is null then return null; end if;
  insert into public.chal_review (student_id, kind, level, week, wk, bad)
  values ((me->>'sid')::uuid, p_kind, me->>'level', w, p_wk, isbad)
  on conflict (student_id, kind, wk) do nothing
  returning * into rr;
  if rr.id is null then
    select * into rr from public.chal_review where student_id = (me->>'sid')::uuid and kind = p_kind and wk = p_wk;
  end if;
  return rr;
end $$;


ALTER FUNCTION public._rev_pick(me jsonb, p_kind text, p_wk date) OWNER TO postgres;

--
-- Name: _rev_state(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_state(me jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students; c public.classes; cj jsonb;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  mon date := date_trunc('week', (now() at time zone 'Asia/Kuala_Lumpur'))::date;
begin
  if me is null or not (me ? 'sid') then return jsonb_build_object('on', false); end if;
  select * into st from public.students where id = (me->>'sid')::uuid;
  select * into c from public.classes where id = st.class_id;
  if c.id is null then return jsonb_build_object('on', false); end if;
  cj := to_jsonb(c);
  if not coalesce((cj->>'auto')::boolean, false) or coalesce(cj->>'first_day', '') = '' or coalesce((cj->>'demo')::boolean, false) then
    return jsonb_build_object('on', false);
  end if;
  -- 还没上过课：没有东西可以复习
  if not exists (select 1 from public._class_plan(c.id, mon - 1) p where p.kind = 'lesson' and p.week is not null and p.d < mon) then
    return jsonb_build_object('on', false);
  end if;
  -- 这个星期有上新的 W → 不是复习周
  if exists (select 1 from public._class_plan(c.id, mon + 6) p where p.d between mon and mon + 6 and p.kind = 'lesson' and p.week is not null) then
    return jsonb_build_object('on', false, 'wk', mon);
  end if;
  return jsonb_build_object('on', true, 'wk', mon, 'today', today);
end $$;


ALTER FUNCTION public._rev_state(me jsonb) OWNER TO postgres;

--
-- Name: _rev_wire_view(public.chal_review); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rev_wire_view(rr public.chal_review) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare d jsonb;
begin
  select data into d from public.wire_bank where level = rr.level and week = rr.week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一题不见了。'); end if;
  return jsonb_build_object('ok', true, 'review', true, 'bad', rr.bad, 'week', rr.week, 'level', rr.level, 'title', d->>'title', 'story', d->>'story',
    'board', d->>'board', 'parts', d->'parts', 'tries', rr.tries, 'done', rr.done, 'last', rr.last, 'bones', rr.bones, 'xp', 0);
end $$;


ALTER FUNCTION public._rev_wire_view(rr public.chal_review) OWNER TO postgres;

--
-- Name: _rt_ping(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rt_ping(p_topic text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if p_topic is null then return; end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then return; end if;
  execute 'select realtime.send($1, $2, $3, false)' using jsonb_build_object('at', now()), 'refresh', p_topic;
exception when others then
  return;   -- 发不出去不影响原本的修改
end $_$;


ALTER FUNCTION public._rt_ping(p_topic text) OWNER TO postgres;

--
-- Name: _rt_trg(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._rt_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r jsonb; o jsonb;
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_table_name = 'classes' then
    if tg_op = 'UPDATE' then
      o := to_jsonb(old);
      if (r - 'updated_at') = (o - 'updated_at') then return null; end if;
    end if;
    perform public._rt_ping('cls-' || (r->>'id'));
    return null;
  end if;
  if not coalesce(public.is_teacher(), false) then return null; end if;
  if tg_table_name = 'app_settings' then
    if (r->>'key') like 'inv\_%' then return null; end if;   -- 库存自己的纪录，学生用不到
    perform public._rt_ping('iot-all');
  elsif tg_table_name = 'games' then
    perform public._rt_ping('iot-all');
  elsif tg_table_name = 'students' then
    perform public._rt_ping('stu-' || (r->>'id'));
  elsif tg_table_name in ('take_auth', 'teacher_files', 'quiz_sessions') then
    if r->>'class_id' is not null then perform public._rt_ping('cls-' || (r->>'class_id'));
    else perform public._rt_ping('iot-all'); end if;
  elsif r->>'student_id' is not null then   -- takehome、progress、help_queue、code_remarks、pet_pending
    perform public._rt_ping('stu-' || (r->>'student_id'));
  end if;
  return null;
end $$;


ALTER FUNCTION public._rt_trg() OWNER TO postgres;

--
-- Name: _special_day(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._special_day(p_class uuid, p_day date) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select p.kind from public._class_plan(p_class, p_day) p
                    where p.d = p_day and p.kind in ('review', 'fin')
                      and exists (select 1 from public.classes c where c.id = p_class and coalesce(c.auto, false) and c.first_day is not null)
                    limit 1), '');
$$;


ALTER FUNCTION public._special_day(p_class uuid, p_day date) OWNER TO postgres;

--
-- Name: _take_can(uuid, date, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_can(p_student uuid, p_day date, p_level text, p_week text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from jsonb_array_elements(public._take_options(p_student, p_day)) o
                  where o->>'level' = p_level and o->>'week' = p_week);
$$;


ALTER FUNCTION public._take_can(p_student uuid, p_day date, p_level text, p_week text) OWNER TO postgres;

--
-- Name: _take_is_gift(text, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_is_gift(p_level text, p_weeks text[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.inv_proj p where p.gift and p.level = p_level and p.weeks && p_weeks);
$$;


ALTER FUNCTION public._take_is_gift(p_level text, p_weeks text[]) OWNER TO postgres;

--
-- Name: _take_options(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_options(p_student uuid, p_day date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students; c public.classes; taught text[] := '{}'; out jsonb := '[]'; w record; lv text; past text[];
begin
  select * into st from public.students where id = p_student;
  select * into c from public.classes where id = st.class_id;
  if st.id is null or c.id is null then return out; end if;
  -- ① 这个班教过的 W（成品化日之前）
  if coalesce(c.auto, false) and c.first_day is not null then
    taught := array(select distinct p.week from public._class_plan(c.id, p_day - 1) p where p.kind = 'lesson' and p.week is not null);
    -- 还没到的成品化：班级「现在上到」之前的也算教过（老师手动调进度 / 测试用）
    if p_day > public.today_myt() and c.week is not null then
      taught := taught || array(select 'W' || g from generate_series(1, least(36, public.week_no(c.week))) g
                                 where not (('W' || g) = any (public._class_off(c.id))));
    end if;
  else
    taught := array(select 'W' || g from generate_series(1, least(36, public.week_no(c.week))) g
                     where not (('W' || g) = any (public._class_off(c.id))));
  end if;
  for w in select * from public._take_works(c.level) loop
    if public._take_is_gift(c.level, w.weeks) then continue; end if;
    if w.last = any (taught) then
      out := out || jsonb_build_array(jsonb_build_object('level', c.level, 'week', w.last, 'weeks', to_jsonb(w.weeks), 'why', 'taught'));
    elsif exists (select 1 from public.take_auth a where a.class_id = c.id and a.level = c.level and a.week = w.last) then
      out := out || jsonb_build_array(jsonb_build_object('level', c.level, 'week', w.last, 'weeks', to_jsonb(w.weeks), 'why', 'auth'));
    end if;
  end loop;
  -- ② 老师开放的别的 Level 作品 + ③ 自己以前上过的别的 Level
  for lv in select distinct x from (select a.level x from public.take_auth a where a.class_id = c.id and a.level <> c.level
                                     union select pa.level from public.progress_archive pa where pa.student_id = st.id and pa.level <> c.level) z loop
    past := array(select distinct pa.week from public.progress_archive pa where pa.student_id = st.id and pa.level = lv);
    for w in select * from public._take_works(lv) loop
      if public._take_is_gift(lv, w.weeks) then continue; end if;
      if w.last = any (past) then
        out := out || jsonb_build_array(jsonb_build_object('level', lv, 'week', w.last, 'weeks', to_jsonb(w.weeks), 'why', 'past'));
      elsif exists (select 1 from public.take_auth a where a.class_id = c.id and a.level = lv and a.week = w.last) then
        out := out || jsonb_build_array(jsonb_build_object('level', lv, 'week', w.last, 'weeks', to_jsonb(w.weeks), 'why', 'auth'));
      end if;
    end loop;
  end loop;
  return out;
end $$;


ALTER FUNCTION public._take_options(p_student uuid, p_day date) OWNER TO postgres;

--
-- Name: _take_pickable(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_pickable(p_level text, p_max integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case
    when jsonb_array_length(coalesce((select value->p_level from public.app_settings where key = 'course_works'), '[]')) = 0 then true
    else exists (
      select 1 from jsonb_array_elements((select value->p_level from public.app_settings where key = 'course_works')) g
       where public.week_no(g->>(jsonb_array_length(g) - 1)) <= coalesce(p_max, 0)
         and not exists (select 1 from jsonb_array_elements_text(g) w, public.inv_proj p
                          where p.gift and p.level = p_level and w = any (p.weeks)))
  end;
$$;


ALTER FUNCTION public._take_pickable(p_level text, p_max integer) OWNER TO postgres;

--
-- Name: _take_round_extra(uuid, integer, text, text, text, uuid, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_round_extra(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_remove uuid, p_by text, p_force boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare st public.students; info jsonb; rd jsonb; yr text; x public.takehome; rid uuid; sem text; lv text;
begin
  select * into st from public.students where id = p_student;
  if st.id is null or st.class_id is null then return jsonb_build_object('ok', false, 'error', '这个学生还没有绑班'); end if;
  lv := coalesce(nullif(p_level, ''), (select level from public.classes where id = st.class_id), st.level);
  info := public._take_rounds(st.id); yr := info->>'year';
  select r into rd from jsonb_array_elements(info->'rounds') r where (r->>'k')::int = p_round;
  if rd is null then return jsonb_build_object('ok', false, 'error', '还没设定这一次成品化的日期'); end if;
  if coalesce((rd->>'skip')::boolean, false) then return jsonb_build_object('ok', false, 'error', '这一次成品化带回的是赠送作品，不用选'); end if;
  if not p_force and rd->>'state' in ('locked', 'done') then return jsonb_build_object('ok', false, 'error', '已经锁定了（成品化前 3 个星期）。要改请问老师。'); end if;
  if not p_force and rd->>'state' = 'wait' then return jsonb_build_object('ok', false, 'error', '上一次成品化锁定之后才可以选这一次'); end if;
  if p_remove is not null then
    select * into x from public.takehome where id = p_remove and student_id = st.id and extra;
    if x.id is null then return jsonb_build_object('ok', false, 'error', '找不到这一件'); end if;
    if exists (select 1 from public.inv_deliv d where d.takehome_id = x.id and d.status = 'done') then
      return jsonb_build_object('ok', false, 'error', '这一件已经交付了，不能取消'); end if;
    if x.paid then return jsonb_build_object('ok', false, 'error', '这一件已经付钱了，要取消请问老师'); end if;
    delete from public.takehome where id = x.id;
    perform public.recompute_fees(st.id, x.year, x.semester);
    return jsonb_build_object('ok', true);
  end if;
  if rd->'pick' is null or jsonb_typeof(rd->'pick') = 'null' then return jsonb_build_object('ok', false, 'error', '先选这一次免费的那一件，再多带'); end if;
  if coalesce(p_week, '') !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  if exists (select 1 from public.inv_proj p where p.gift and p.level = lv and p_week = any (p.weeks)) then
    return jsonb_build_object('ok', false, 'error', '这件是赠送的，已经带回家了，不用选'); end if;
  if not exists (select 1 from jsonb_array_elements(rd->'options') o where o->>'level' = lv and o->>'week' = p_week) then
    return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 现在不能选：还没教到、停用 / 跳过，或不是作品周。要的话请老师「开放作品」。');
  end if;
  if exists (select 1 from public.takehome t where t.student_id = st.id and t.year = yr and t.level = lv and t.week = p_week and t.choice in ('now', 'picked')) then
    return jsonb_build_object('ok', false, 'error', '这件已经选过 / 带回家了'); end if;
  if (select count(*) from public.takehome t where t.student_id = st.id and t.year = yr and t.round = p_round and t.extra) >= 3 then
    return jsonb_build_object('ok', false, 'error', '一次最多多带 3 件'); end if;
  sem := public.period_of(lv, p_week);
  insert into public.takehome (student_id, name, class_id, class_name, level, week, date, year, semester, project, choice, decided_at, decided_by, round, extra, keep_paid, fee)
  select st.id, st.name, c.id, coalesce(c.name, ''), lv, p_week, (rd->>'day')::date, yr, sem, left(coalesce(p_project, ''), 120), 'picked', now(), p_by, p_round, true, true, '自费'
    from public.classes c where c.id = st.class_id
  returning id into rid;
  perform public.recompute_fees(st.id, yr, sem);
  return jsonb_build_object('ok', true, 'id', rid);
end $_$;


ALTER FUNCTION public._take_round_extra(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_remove uuid, p_by text, p_force boolean) OWNER TO postgres;

--
-- Name: _take_round_set(uuid, integer, text, text, text, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_round_set(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_by text, p_force boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare st public.students; info jsonb; rd jsonb; yr text; cur public.takehome; other public.takehome; rid uuid; lv text;
begin
  select * into st from public.students where id = p_student;
  if st.id is null or st.class_id is null then return jsonb_build_object('ok', false, 'error', '这个学生还没有绑班'); end if;
  lv := coalesce(nullif(p_level, ''), (select level from public.classes where id = st.class_id), st.level);
  info := public._take_rounds(st.id); yr := info->>'year';
  select x into rd from jsonb_array_elements(info->'rounds') x where (x->>'k')::int = p_round;
  if rd is null then return jsonb_build_object('ok', false, 'error', '还没设定这一次成品化的日期'); end if;
  if coalesce((rd->>'skip')::boolean, false) then return jsonb_build_object('ok', false, 'error', '这一次成品化带回的是赠送作品，不用选'); end if;
  if rd->>'state' = 'done' then return jsonb_build_object('ok', false, 'error', '这一次的作品已经交付了，不能再改'); end if;
  if not p_force and rd->>'state' = 'locked' then return jsonb_build_object('ok', false, 'error', '已经锁定了（成品化前 3 个星期）。要改请问老师。'); end if;
  if not p_force and rd->>'state' = 'wait' then return jsonb_build_object('ok', false, 'error', '上一次成品化锁定之后才可以选这一次'); end if;
  if p_week is not null then
    if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
    if exists (select 1 from public.inv_proj p where p.gift and p.level = lv and p_week = any (p.weeks)) then
      return jsonb_build_object('ok', false, 'error', '这件是赠送的，已经带回家了，不用选');
    end if;
    if not exists (select 1 from jsonb_array_elements(rd->'options') o where o->>'level' = lv and o->>'week' = p_week) then
      return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 现在不能选：还没教到、停用 / 跳过，或不是作品周。要的话请老师「开放作品」。');
    end if;
    select * into other from public.takehome t where t.student_id = st.id and t.year = yr and t.level = lv and t.week = p_week and t.choice in ('now', 'picked')
       and not (t.round is not distinct from p_round and not t.extra) limit 1;
    if other.id is not null then return jsonb_build_object('ok', false, 'error', '这件已经选过 / 带回家了'); end if;
  end if;
  select * into cur from public.takehome t where t.student_id = st.id and t.year = yr and t.round = p_round and not t.extra and t.choice in ('now', 'picked') limit 1;
  if cur.id is not null and cur.week = p_week and cur.level = lv then return jsonb_build_object('ok', true, 'id', cur.id); end if;
  if cur.id is not null then
    delete from public.takehome where id = cur.id;   -- 还没交付，可以换
  end if;
  if p_week is not null then
    rid := public.set_takehome_lv(st.class_id, st.id, lv, p_week, (rd->>'day')::date, 'picked', p_by, left(coalesce(p_project, ''), 120));
    update public.takehome set round = p_round, project = case when coalesce(p_project, '') <> '' then left(p_project, 120) else project end where id = rid;
  end if;
  perform public.recompute_fees(st.id, yr, public.period_of(lv, coalesce(p_week, 'W1')));
  return jsonb_build_object('ok', true, 'id', rid);
end $_$;


ALTER FUNCTION public._take_round_set(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_by text, p_force boolean) OWNER TO postgres;

--
-- Name: _take_rounds(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_rounds(p_student uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students; c public.classes; fp jsonb; yr text; days date[]; today date := public.today_myt();
  out jsonb := '[]'; k int; n int := 0; f date; lk date; prevlk date := null; mx int; rec public.takehome; dv boolean; state text; skip boolean; opts jsonb;
begin
  select * into st from public.students where id = p_student;
  select * into c from public.classes where id = st.class_id;
  select value into fp from public.app_settings where key = 'finishing_plan';
  select y into yr from (select j.k y, max(d::date) last_d from jsonb_each(coalesce(fp, '{}')) j(k, v), jsonb_array_elements_text(j.v->'days') d group by j.k) z
   where last_d >= today order by y limit 1;
  if yr is null then return jsonb_build_object('year', null, 'rounds', '[]'::jsonb); end if;
  select array_agg(d::date order by d::date) into days from jsonb_array_elements_text(fp->yr->'days') d;
  for k in 1..coalesce(array_length(days, 1), 0) loop
    f := days[k]; lk := f - 21;
    mx := null;
    if c.id is not null and coalesce(c.auto, false) and c.first_day is not null then
      select max(public.week_no(p.week)) into mx from public._class_plan(c.id, f - 1) p where p.kind = 'lesson' and p.week is not null;
    end if;
    if c.id is not null and c.week is not null and (mx is null or f > today) then mx := greatest(coalesce(mx, 0), public.week_no(c.week)); end if;
    opts := public._take_options(st.id, f);
    select * into rec from public.takehome t where t.student_id = st.id and t.year = yr and t.round = k and not t.extra and t.choice in ('now', 'picked') limit 1;
    dv := rec.id is not null and exists (select 1 from public.inv_deliv d where d.takehome_id = rec.id and d.status = 'done');
    skip := rec.id is null and jsonb_array_length(opts) = 0;   -- 这一次之前没有可以选的（只有赠送作品）
    if skip then
      state := 'gift';
    else
      n := n + 1;
      state := case when dv then 'done'
                    when today >= lk then 'locked'
                    when prevlk is null or today >= prevlk then 'open'
                    else 'wait' end;
    end if;
    out := out || jsonb_build_object('k', k, 'n', case when skip then null else n end, 'skip', skip, 'day', f, 'lock', lk,
             'opens', case when skip then null else prevlk end, 'state', state, 'max_week', coalesce(mx, 0), 'options', opts,
             'extras', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'level', t.level, 'week', t.week, 'project', t.project, 'fee', t.fee, 'paid', t.paid,
                         'delivered', exists (select 1 from public.inv_deliv d where d.takehome_id = t.id and d.status = 'done')) order by t.created_at)
                         from public.takehome t where t.student_id = st.id and t.year = yr and t.round = k and t.extra and t.choice in ('now', 'picked')), '[]'::jsonb),
             'pick', case when rec.id is null then null else jsonb_build_object('id', rec.id, 'level', rec.level, 'week', rec.week, 'project', rec.project, 'delivered', dv, 'fee', rec.fee) end);
    if not skip then prevlk := lk; end if;
  end loop;
  return jsonb_build_object('year', yr, 'rounds', out);
end $$;


ALTER FUNCTION public._take_rounds(p_student uuid) OWNER TO postgres;

--
-- Name: _take_works(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public._take_works(p_level text) RETURNS TABLE(weeks text[], last text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select array(select jsonb_array_elements_text(g)), g->>(jsonb_array_length(g) - 1)
    from public.app_settings s, jsonb_array_elements(coalesce(s.value->p_level, '[]'::jsonb)) g
   where s.key = 'course_works' and jsonb_typeof(g) = 'array' and jsonb_array_length(g) > 0;
$$;


ALTER FUNCTION public._take_works(p_level text) OWNER TO postgres;

--
-- Name: apply_checks_internal(uuid, text, uuid, date, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.apply_checks_internal(p_student uuid, p_week text, p_class uuid, p_date date, p_unchecked_task text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  best int;
  cur int;
begin
  select coalesce(max(greatest(public.task_rank(task), 1)), 0) into best
  from public.submissions where student_id = p_student and week = p_week and not review and checked;
  insert into public.progress (student_id, week, class_id, date) values (p_student, p_week, p_class, p_date)
  on conflict (student_id, week) do nothing;
  select public.complete_rank(complete) into cur from public.progress where student_id = p_student and week = p_week;
  if best > cur then
    update public.progress set complete = public.complete_text(best) where student_id = p_student and week = p_week;
  elsif p_unchecked_task is not null and cur = greatest(public.task_rank(p_unchecked_task), 1) and best < cur then
    update public.progress set complete = public.complete_text(best) where student_id = p_student and week = p_week;
  end if;
  update public.progress set class_id = coalesce(class_id, p_class), date = coalesce(date, p_date)
   where student_id = p_student and week = p_week;
  perform public.refresh_pending_internal(p_student, p_week);
end $$;


ALTER FUNCTION public.apply_checks_internal(p_student uuid, p_week text, p_class uuid, p_date date, p_unchecked_task text) OWNER TO postgres;

--
-- Name: ask_help(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.ask_help(p_task text, p_problem text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  dm public.demo_members;
  c public.classes;
  h public.help_queue;
  who_name text;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then
    select * into dm from public.demo_members where auth_user_id = auth.uid();
    if dm.id is null then raise exception '找不到你的账号，请问老师'; end if;
    select * into c from public.classes where id = dm.class_id;
    who_name := dm.name;
  else
    select * into c from public.classes where id = me.class_id;
    who_name := me.name;
  end if;
  if c.id is null then raise exception '你还没有分到班，请老师在追踪表帮你选班。'; end if;
  if c.archived or not c.open or c.date is distinct from public.today_myt() then
    raise exception '举手要在上课的时候。老师还没开始上课（或已经下课）。';
  end if;
  select * into h from public.help_queue
   where status = 'waiting' and class_id = c.id and week = c.week and date = c.date
     and ((me.id is not null and student_id = me.id) or (dm.id is not null and demo_member_id = dm.id))
   order by created_at limit 1;
  if h.id is not null then
    update public.help_queue set problem = coalesce(nullif(left(coalesce(p_problem, ''), 300), ''), problem),
                                 task = coalesce(nullif(coalesce(p_task, ''), ''), task)
     where id = h.id;
  else
    insert into public.help_queue (student_id, demo_member_id, name, class_id, level, week, date, task, problem)
    values (me.id, dm.id, who_name, c.id, c.level, c.week, c.date, coalesce(p_task, ''), left(coalesce(p_problem, ''), 300))
    returning * into h;
  end if;
  return jsonb_build_object('ok', true, 'id', h.id, 'position', public.help_position(h.id));
end $$;


ALTER FUNCTION public.ask_help(p_task text, p_problem text) OWNER TO postgres;

--
-- Name: att_best_run(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.att_best_run(p_student uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with r as (select public.week_no(week) w, attend <> '缺' pres from public.progress where student_id = p_student and attend <> ''),
       g as (select pres, row_number() over (order by w) - row_number() over (partition by pres order by w) grp from r)
  select coalesce(max(c), 0)::int from (select count(*) c from g where pres group by grp) x;
$$;


ALTER FUNCTION public.att_best_run(p_student uuid) OWNER TO postgres;

--
-- Name: auto_class_tick(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.auto_class_tick() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c record; r record; n int := 0;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  nowt text := to_char(now() at time zone 'Asia/Kuala_Lumpur', 'HH24:MI');
begin
  perform public._plan_freeze();
  for c in select * from public.classes where auto and not archived and not demo and first_day is not null and t_start is not null loop
    -- 之前忘了下课的（昨天或更早）：先关掉
    if c.open and c.date is not null and c.date < today then
      update public.classes set open = false, finishing = false, fin_day = false, special = null, closed_at = now() where id = c.id;
      update public.help_queue set status = 'expired', done_at = now() where class_id = c.id and status = 'waiting';
      c.open := false; n := n + 1;
    end if;
    select * into r from public._class_plan(c.id, today) p where p.d = today and p.kind in ('lesson', 'fin', 'review') order by p.t_start limit 1;
    if not found then continue; end if;
    if nowt >= r.t_start and nowt < r.t_end and not c.open and c.auto_day is distinct from today then
      if r.kind = 'fin' then
        update public.classes set open = true, finishing = true, fin_day = true, special = null, date = today, time = r.t_start, opened_at = now(), auto_day = today where id = c.id;
      elsif r.kind = 'review' then
        update public.classes set open = true, finishing = false, fin_day = false, special = 'review', date = today, time = r.t_start, opened_at = now(), auto_day = today where id = c.id;
      else
        update public.classes set week = r.week, date = today, time = r.t_start, open = true, opened_at = now(), fin_day = false, special = null, auto_day = today,
               sessions = sessions || jsonb_build_object(r.week, today::text) where id = c.id;
      end if;
      n := n + 1;
    elsif nowt >= r.t_end and c.open and c.date = today then
      update public.classes set open = false, finishing = false, fin_day = false, special = null, closed_at = now(), auto_day = today where id = c.id;
      update public.help_queue set status = 'expired', done_at = now() where class_id = c.id and status = 'waiting';
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;


ALTER FUNCTION public.auto_class_tick() OWNER TO postgres;

--
-- Name: auto_class_tick_now(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.auto_class_tick_now() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then return 0; end if;
  return public.auto_class_tick();
end $$;


ALTER FUNCTION public.auto_class_tick_now() OWNER TO postgres;

--
-- Name: backup_status(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.backup_status() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  g private.google;
  b private.backup_state;
begin
  if not public.is_teacher() then return null; end if;
  select * into g from private.google where id = 1;
  select * into b from private.backup_state where id = 1;
  return jsonb_build_object(
    'connected', g.refresh_token is not null, 'email', g.email, 'connected_at', g.connected_at,
    'last_at', b.last_at, 'last_try', b.last_try, 'last_error', b.last_error);
end $$;


ALTER FUNCTION public.backup_status() OWNER TO postgres;

--
-- Name: badge_check_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.badge_check_internal(p_student uuid) RETURNS jsonb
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
      '🏅 拿到徽章「' || (d->>'nm') || '」' || case when d ? 'item' then '，送你 ' || coalesce((select ic || ' ' || nm from public.pet_items where id = d->>'item'), '') else '' end,
      0, 0, 0, d->>'item', false);
    outj := outj || jsonb_build_array(d);
  end loop;
  return outj;
end $$;


ALTER FUNCTION public.badge_check_internal(p_student uuid) OWNER TO postgres;

--
-- Name: badge_defs(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.badge_defs() RETURNS jsonb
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
  {"id":"daily100","ic":"🌋","nm":"百日修行","t":3,"d":"每日 3 题累计 100 天","en":"100-Day Training","den":"Finish Daily 3 on 100 days","item":"b_flame","g":"chal"},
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


ALTER FUNCTION public.badge_defs() OWNER TO postgres;

--
-- Name: badge_pick(text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.badge_pick(p_ids text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  sid uuid := (select id from public.students where auth_user_id = auth.uid());
  ids text[];
begin
  if sid is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  select coalesce(array_agg(x order by o), '{}') into ids
    from unnest(coalesce(p_ids, '{}')) with ordinality u(x, o)
   where exists (select 1 from public.student_badges where student_id = sid and badge = x);
  ids := ids[1:3];
  update public.pets set badge_show = ids where student_id = sid;
  if not found then return jsonb_build_object('ok', false, 'error', '先领养一只宠物'); end if;
  return jsonb_build_object('ok', true, 'show', to_jsonb(ids));
end $$;


ALTER FUNCTION public.badge_pick(p_ids text[]) OWNER TO postgres;

--
-- Name: quiz_battles; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_battles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    state text DEFAULT 'lobby'::text NOT NULL,
    carry numeric DEFAULT 1.0 NOT NULL,
    base numeric,
    hp_left numeric,
    won boolean DEFAULT false NOT NULL,
    won_at timestamp with time zone,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    ended_at timestamp with time zone,
    cleared boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'boss'::text NOT NULL,
    boss text DEFAULT 'bulb'::text NOT NULL,
    tier integer DEFAULT 1 NOT NULL,
    mob text DEFAULT 'bug'::text NOT NULL,
    nmob integer DEFAULT 1 NOT NULL,
    shield integer DEFAULT 10 NOT NULL,
    shield_max integer DEFAULT 10 NOT NULL,
    broke boolean DEFAULT false NOT NULL,
    retry integer DEFAULT 0 NOT NULL,
    nwrong integer DEFAULT 0 NOT NULL,
    nheal integer DEFAULT 0 NOT NULL,
    nrefill integer DEFAULT 0 NOT NULL,
    bonus integer DEFAULT 0 NOT NULL,
    hp_hit boolean DEFAULT false NOT NULL,
    CONSTRAINT quiz_battles_state_check CHECK ((state = ANY (ARRAY['lobby'::text, 'live'::text, 'over'::text])))
);


ALTER TABLE public.quiz_battles OWNER TO postgres;

--
-- Name: battle_active(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_active(p_sess uuid) RETURNS public.quiz_battles
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select * from public.quiz_battles where session_id = p_sess and not cleared;
$$;


ALTER FUNCTION public.battle_active(p_sess uuid) OWNER TO postgres;

--
-- Name: battle_answer(uuid, integer, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_answer(p_sid uuid, p_pos integer, p_answer text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  s public.quiz_sessions;
  b public.quiz_battles;
  pl public.battle_players;
  q jsonb;
  qi int;
  lim int;
  el numeric;
  late boolean;
  ok boolean;
  ans text := left(btrim(coalesce(p_answer, '')), 120);
  f numeric;
  pct numeric := 0;
  hp numeric;
  n int;
  hit_shield boolean := false;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  select * into s from public.quiz_sessions where id = p_sid and class_id = st.class_id and closed_at is null and not makeup;
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'Boss 战已经结束了。'); end if;
  b := public.battle_active(s.id);
  if b.id is null or b.state <> 'live' then return jsonb_build_object('ok', false, 'error', 'Boss 战已经结束了。'); end if;
  select * into pl from public.battle_players where battle_id = b.id and student_id = st.id for update;
  if pl.battle_id is null or pl.done then return jsonb_build_object('ok', false, 'error', 'Boss 战已经结束了。'); end if;
  if p_pos is distinct from pl.i then return jsonb_build_object('ok', true, 'stale', true); end if;
  n := jsonb_array_length(s.qs);
  qi := pl.ord[pl.i + 1];
  q := s.qs->qi;
  lim := public.battle_limit(q);
  el := extract(epoch from now() - coalesce(pl.shown_at, now()));
  late := el > lim + 1.5;
  ok := not late and public.quiz_is_right(q, ans);
  update public.battle_players set answers[qi + 1] = ans, marks[qi + 1] = ok, i = i + 1, shown_at = null
   where battle_id = b.id and student_id = st.id;
  if ok then
    f := public.battle_speed(el, lim);
    update public.quiz_battles set hp_left = hp_left - f where id = b.id returning hp_left into hp;
    pct := round(f / b.base * 100, 1);
    insert into public.battle_hits (battle_id, name, pct, fast) values (b.id, st.name, pct, f >= 0.95);
    if hp <= 0 then update public.quiz_battles set won = true, won_at = now() where id = b.id and not won; end if;
  elsif not late and not b.won then
    -- 答错（不是时间到）：Boss 打护盾。不记是谁
    hit_shield := true;
    if b.retry = 0 then perform public.pet_hp_internal(st.id, -3, null); end if;   -- 自己的宠物 −3%（重来的不扣）
    update public.quiz_battles set nwrong = nwrong + 1, shield = greatest(0, shield - 1) where id = b.id returning * into b;
    if b.shield = 0 and b.nwrong > 0 and (b.nheal = 0 or b.nheal <= b.nrefill) then
      update public.quiz_battles set broke = true, nheal = nheal + 1, hp_left = least(base, hp_left + base * 0.12) where id = b.id;
    end if;
  end if;
  if pl.i + 1 >= n then perform public.battle_finish_player_internal(b.id, st.id); end if;
  perform public.battle_check_done_internal(b.id);
  return jsonb_build_object('ok', true, 'right', ok, 'late', late, 'correct', public.quiz_right_text(q), 'why', coalesce(q->>'why', ''),
                            'pct', pct, 'secs', round(el, 1), 'shield_hit', hit_shield);
end $$;


ALTER FUNCTION public.battle_answer(p_sid uuid, p_pos integer, p_answer text) OWNER TO postgres;

--
-- Name: battle_check_done_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_check_done_internal(p_battle uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if exists (select 1 from public.quiz_battles where id = p_battle and state = 'live')
     and exists (select 1 from public.battle_players where battle_id = p_battle)
     and not exists (select 1 from public.battle_players where battle_id = p_battle and not done) then
    perform public.battle_over_internal(p_battle);
  end if;
end $$;


ALTER FUNCTION public.battle_check_done_internal(p_battle uuid) OWNER TO postgres;

--
-- Name: battle_finish_player_internal(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_finish_player_internal(p_battle uuid, p_student uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  pl public.battle_players;
  b public.quiz_battles;
begin
  select * into pl from public.battle_players where battle_id = p_battle and student_id = p_student;
  if pl.battle_id is null or pl.done then return; end if;
  update public.battle_players set done = true, shown_at = null where battle_id = p_battle and student_id = p_student;
  select * into b from public.quiz_battles where id = p_battle;
  perform public.quiz_record_internal(b.session_id, p_student, pl.answers, true);
end $$;


ALTER FUNCTION public.battle_finish_player_internal(p_battle uuid, p_student uuid) OWNER TO postgres;

--
-- Name: battle_hp_mult(public.quiz_battles); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_hp_mult(b public.quiz_battles) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  select case b.kind when 'minion' then 0.5 when 'swarm' then 0.75 else case when b.tier >= 2 then 1.1 else 1.0 end end;
$$;


ALTER FUNCTION public.battle_hp_mult(b public.quiz_battles) OWNER TO postgres;

--
-- Name: battle_limit(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_limit(q jsonb) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$ select case when q->>'type' = 'fill' then 30 else 20 end; $$;


ALTER FUNCTION public.battle_limit(q jsonb) OWNER TO postgres;

--
-- Name: battle_new_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_new_internal(p_sess uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.quiz_sessions;
  e jsonb;
  bid uuid;
begin
  select * into s from public.quiz_sessions where id = p_sess;
  e := public.quiz_enemy(s.level, s.week);
  update public.quiz_battles set cleared = true where session_id = p_sess and not cleared;
  insert into public.quiz_battles (session_id, carry, kind, boss, tier, mob, nmob)
  values (p_sess, 1.0, e->>'kind', e->>'boss', (e->>'tier')::int, e->>'mob', (e->>'nmob')::int)
  returning id into bid;
  return bid;
end $$;


ALTER FUNCTION public.battle_new_internal(p_sess uuid) OWNER TO postgres;

--
-- Name: battle_over_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_over_internal(p_battle uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  b public.quiz_battles;
  pl record;
  rw int;
begin
  select * into b from public.quiz_battles where id = p_battle for update;
  if b.id is null or b.state = 'over' then return; end if;
  if b.state = 'lobby' then delete from public.quiz_battles where id = p_battle; return; end if;
  for pl in select student_id from public.battle_players where battle_id = p_battle and not done loop
    perform public.battle_finish_player_internal(p_battle, pl.student_id);
  end loop;
  rw := case when b.won then public.battle_reward(b) else 0 end;
  update public.quiz_battles set state = 'over', ended_at = now(), bonus = rw where id = p_battle;
  -- 打不死（大爆炸）：全班宠物 −10%，同一场只扣一次
  if not b.won and not b.hp_hit then
    update public.quiz_battles set hp_hit = true where id = p_battle;
    for pl in select student_id from public.battle_players where battle_id = p_battle loop
      perform public.pet_hp_internal(pl.student_id, -10, '💥 Boss 战大爆炸，全班的宠物都被炸到 −10% 健康');
    end loop;
  end if;
  if b.won and rw > 0 then
    for pl in select student_id from public.battle_players where battle_id = p_battle loop
      perform public.pet_give_internal(pl.student_id, null,
        '👾 全班打赢了' || public.enemy_name(b.kind, b.boss, b.tier, b.mob) || '！+' || rw || ' ⚡'
        || case when b.retry > 0 or b.broke then '（减半）' else '' end, rw, 0, 0, null, false);
    end loop;
  end if;
end $$;


ALTER FUNCTION public.battle_over_internal(p_battle uuid) OWNER TO postgres;

--
-- Name: battle_pct(public.quiz_battles); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_pct(b public.quiz_battles) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when b.base is null or b.base = 0 then round(b.carry * 100, 1) else round(greatest(0, b.hp_left) / b.base * 100, 1) end;
$$;


ALTER FUNCTION public.battle_pct(b public.quiz_battles) OWNER TO postgres;

--
-- Name: battle_reward(public.quiz_battles); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_reward(b public.quiz_battles) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select (case b.kind when 'minion' then 10 when 'swarm' then 20 else 50 end)
         / case when b.retry > 0 or b.broke then 2 else 1 end;
$$;


ALTER FUNCTION public.battle_reward(b public.quiz_battles) OWNER TO postgres;

--
-- Name: battle_speed(numeric, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_speed(elapsed numeric, lim integer) RETURNS numeric
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when elapsed <= 3 then 1.0 else greatest(0.5, 1 - 0.5 * (elapsed - 3) / greatest(1, lim - 3)) end;
$$;


ALTER FUNCTION public.battle_speed(elapsed numeric, lim integer) OWNER TO postgres;

--
-- Name: battle_tick_internal(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_tick_internal(p_battle uuid, p_student uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  pl public.battle_players;
  qs jsonb;
  n int;
  q jsonb;
  changed boolean := false;
begin
  select s.qs into qs from public.quiz_battles b join public.quiz_sessions s on s.id = b.session_id where b.id = p_battle;
  n := jsonb_array_length(qs);
  loop
    select * into pl from public.battle_players where battle_id = p_battle and student_id = p_student;
    exit when pl.battle_id is null or pl.done or pl.shown_at is null or pl.i >= n;
    q := qs->(pl.ord[pl.i + 1]);
    exit when extract(epoch from now() - pl.shown_at) <= public.battle_limit(q) + 1.5 + 3;
    update public.battle_players set i = i + 1, shown_at = null where battle_id = p_battle and student_id = p_student;
    changed := true;
  end loop;
  select * into pl from public.battle_players where battle_id = p_battle and student_id = p_student;
  if pl.battle_id is not null and not pl.done and pl.i >= n then
    perform public.battle_finish_player_internal(p_battle, p_student);
    changed := true;
  end if;
  if changed then perform public.battle_check_done_internal(p_battle); end if;
end $$;


ALTER FUNCTION public.battle_tick_internal(p_battle uuid, p_student uuid) OWNER TO postgres;

--
-- Name: battle_view_extra(public.quiz_battles); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.battle_view_extra(b public.quiz_battles) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select jsonb_build_object('kind', b.kind, 'boss', b.boss, 'tier', b.tier, 'mob', b.mob, 'nmob', b.nmob,
    'name', public.enemy_name(b.kind, b.boss, b.tier, b.mob),
    'shield', b.shield, 'shield_max', b.shield_max, 'broke', b.broke, 'retry', b.retry,
    'half', b.retry > 0 or b.broke, 'reward', public.battle_reward(b),
    'nwrong', b.nwrong, 'nheal', b.nheal, 'nrefill', b.nrefill);
$$;


ALTER FUNCTION public.battle_view_extra(b public.quiz_battles) OWNER TO postgres;

--
-- Name: bond_add_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_add_internal(p_pet uuid, p_kind text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets;
  today date := public.today_myt();
  c jsonb;
  n int;
  tot int;
  lim int;
  got int := 0;
begin
  perform public.bond_tick_internal(p_pet);
  select * into p from public.pets where id = p_pet for update;
  if p.id is null then return 0; end if;
  c := case when p.bond_day = today then p.bond_cnt else '{}'::jsonb end;
  n := coalesce((c->>p_kind)::int, 0);
  tot := coalesce((c->>'tot')::int, 0);
  lim := case p_kind when 'open' then 1 when 'food' then 2 when 'daily' then 1 when 'act' then 2 else 0 end;
  if n < lim and tot < 6 then got := 1; end if;
  update public.pets set bond = bond + got, bond_day = today, bond_seen = today,
         bond_cnt = c || jsonb_build_object(p_kind, n + got, 'tot', tot + got)
   where id = p.id;
  if got > 0 and public.bond_lv(p.bond + got) > public.bond_lv(p.bond) then
    perform public.pet_log_internal(p.id, '❤️ 亲密度升到 Lv' || public.bond_lv(p.bond + got) || '「' || public.bond_name(public.bond_lv(p.bond + got)) || '」！');
  end if;
  return got;
end $$;


ALTER FUNCTION public.bond_add_internal(p_pet uuid, p_kind text) OWNER TO postgres;

--
-- Name: bond_add_who_internal(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_add_who_internal(p_student uuid, p_demo uuid, p_kind text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare pid uuid;
begin
  select id into pid from public.pets
   where (p_student is not null and student_id = p_student) or (p_demo is not null and demo_member_id = p_demo);
  if pid is null then return 0; end if;
  return public.bond_add_internal(pid, p_kind);
end $$;


ALTER FUNCTION public.bond_add_who_internal(p_student uuid, p_demo uuid, p_kind text) OWNER TO postgres;

--
-- Name: bond_lv(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_lv(b integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when b >= 3200 then 10 when b >= 2200 then 9 when b >= 1500 then 8 when b >= 1000 then 7 when b >= 650 then 6
              when b >= 400 then 5 when b >= 220 then 4 when b >= 100 then 3 when b >= 30 then 2 else 1 end;
$$;


ALTER FUNCTION public.bond_lv(b integer) OWNER TO postgres;

--
-- Name: bond_name(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_name(lv integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select (array['初次启动', '认得你', '熟悉', '好朋友', '好伙伴', '最佳拍档', '心灵相通', '形影不离', '并肩作战', '灵魂伙伴'])[greatest(1, least(10, lv))];
$$;


ALTER FUNCTION public.bond_name(lv integer) OWNER TO postgres;

--
-- Name: bond_need(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_need(lv integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select (array[0, 30, 100, 220, 400, 650, 1000, 1500, 2200, 3200])[greatest(1, least(10, lv))];
$$;


ALTER FUNCTION public.bond_need(lv integer) OWNER TO postgres;

--
-- Name: bond_tick_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.bond_tick_internal(p_pet uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets;
  g int;
begin
  select * into p from public.pets where id = p_pet for update;
  if p.id is null or p.bond_seen is null then return; end if;
  g := public.today_myt() - p.bond_seen;
  if g <= 3 then return; end if;
  update public.pets set bond = greatest(public.bond_need(public.bond_lv(p.bond)), p.bond - (g - 3)),
         bond_seen = public.today_myt() - 3
   where id = p.id;
end $$;


ALTER FUNCTION public.bond_tick_internal(p_pet uuid) OWNER TO postgres;

--
-- Name: can_read_asset(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_read_asset(path text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  me record;
  gid text;
begin
  if public.is_teacher() then return true; end if;
  select * into me from public.me_player();
  if me.o_kind is null then return false; end if;
  if path = 'course.json' then return true; end if;
  gid := substring(path from '^games/([a-z0-9_-]+)\.html$');
  return gid is not null and public.game_enabled_for(me.o_class, gid);
end $_$;


ALTER FUNCTION public.can_read_asset(path text) OWNER TO postgres;

--
-- Name: can_read_file(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_read_file(path text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_teacher() or exists (select 1 from public.my_files() f where f.stored = path);
$$;


ALTER FUNCTION public.can_read_file(path text) OWNER TO postgres;

--
-- Name: can_read_student_file(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.can_read_student_file(p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select split_part(p_name, '/', 1) = auth.uid()::text
      or exists (select 1 from public.submissions s join public.students me on me.id = s.student_id
                 where me.auth_user_id = auth.uid() and (s.file_path = p_name or p_name = any(s.photos)));
$$;


ALTER FUNCTION public.can_read_student_file(p_name text) OWNER TO postgres;

--
-- Name: cancel_help(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.cancel_help(p_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.help_queue h set status = 'cancelled', done_at = now()
  where h.id = p_id and h.status = 'waiting'
    and (h.student_id in (select id from public.students where auth_user_id = auth.uid())
         or h.demo_member_id in (select id from public.demo_members where auth_user_id = auth.uid()));
$$;


ALTER FUNCTION public.cancel_help(p_id uuid) OWNER TO postgres;

--
-- Name: chal_bank_import(text, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_bank_import(p_kind text, p_bank jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare lv text; wk text; n int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_kind not in ('det', 'wire') or jsonb_typeof(p_bank) <> 'object' then raise exception '这不是题库的格式'; end if;
  for lv in select jsonb_object_keys(p_bank) loop
    if lv not in ('L1', 'L2', 'L3', 'L4', 'L5', '快车道') then continue; end if;
    if p_kind = 'det' then delete from public.det_bank where level = lv; else delete from public.wire_bank where level = lv; end if;
    for wk in select jsonb_object_keys(p_bank->lv) loop
      if wk !~ '^W([1-9]|[12][0-9]|3[0-6])$' then continue; end if;
      if p_kind = 'det' then insert into public.det_bank (level, week, data) values (lv, wk, p_bank->lv->wk);
      else insert into public.wire_bank (level, week, data) values (lv, wk, p_bank->lv->wk); end if;
      n := n + 1;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'count', n);
end $_$;


ALTER FUNCTION public.chal_bank_import(p_kind text, p_bank jsonb) OWNER TO postgres;

--
-- Name: chal_class_view(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_class_view(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare c public.classes; lv text; offs text[];
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then return jsonb_build_object('ok', false); end if;
  lv := case when c.demo then 'L1' else c.level end;
  offs := case when c.demo then '{}'::text[] else public._class_off(c.id) end;
  -- 停用 / 跳过的周：不出现在格子里；但如果已经有学生做过（以前的纪录），照样显示
  return jsonb_build_object('ok', true, 'level', lv, 'week', c.week, 'off', to_jsonb(offs),
    'det_weeks', coalesce((select jsonb_agg(week order by substr(week, 2)::int) from public.det_bank where level = lv and not c.demo
                              and (not (week = any (offs)) or exists (select 1 from public.chal_runs r join public.students s on s.id = r.student_id
                                                                       where s.class_id = c.id and r.level = lv and r.kind = 'det' and r.week = det_bank.week))), '[]'::jsonb),
    'wire_weeks', coalesce((select jsonb_agg(week order by substr(week, 2)::int) from public.wire_bank where level = lv
                              and (not c.demo or substr(week, 2)::int <= 3)
                              and (not (week = any (offs)) or exists (select 1 from public.chal_runs r join public.students s on s.id = r.student_id
                                                                       where s.class_id = c.id and r.level = lv and r.kind = 'wire' and r.week = wire_bank.week))), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'runs', coalesce((
               select jsonb_agg(jsonb_build_object('kind', r.kind, 'week', r.week, 'done', r.done, 'bones', r.bones,
                        'misses', r.misses, 'hint', r.hint, 'tries', r.tries))
                 from public.chal_runs r where r.level = lv and (r.student_id = p.id or r.demo_member_id = p.id)), '[]'::jsonb)) order by p.name)
        from (select s.id, s.name from public.students s where s.class_id = c.id and not c.demo
              union all select m.id, m.name from public.demo_members m where m.class_id = c.id and c.demo) p), '[]'::jsonb));
end $$;


ALTER FUNCTION public.chal_class_view(p_class uuid) OWNER TO postgres;

--
-- Name: chal_list(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_list() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me jsonb := public.chal_me();
begin
  if me is null then return jsonb_build_object('ok', false, 'error', '要先登入。'); end if;
  return jsonb_build_object('ok', true, 'level', me->>'level', 'maxw', (me->>'maxw')::int, 'demo', (me->>'demo')::boolean,
    'weeks', coalesce((
      select jsonb_agg(jsonb_build_object('week', 'W' || n,
               'det', case when d.data is null or (me->>'demo')::boolean then null else jsonb_build_object('title', d.data->>'title', 'badge', d.data->>'badge',
                        'done', coalesce(rd.done, false), 'bones', coalesce(rd.bones, 0), 'started', rd.id is not null) end,
               'wire', case when w.data is null then null else jsonb_build_object('title', w.data->>'title',
                        'done', coalesce(rw.done, false), 'bones', coalesce(rw.bones, 0), 'started', rw.id is not null) end) order by n)
        from generate_series(1, (me->>'maxw')::int) n
        left join public.det_bank d on d.level = me->>'level' and d.week = 'W' || n
        left join public.wire_bank w on w.level = me->>'level' and w.week = 'W' || n
        left join lateral (select * from public.chal_run_get(me, 'det', 'W' || n)) rd on true
        left join lateral (select * from public.chal_run_get(me, 'wire', 'W' || n)) rw on true
       where (d.data is not null or w.data is not null)
         and not (coalesce(me->'off', '[]'::jsonb) ? ('W' || n))), '[]'::jsonb));   -- 停用 / 跳过的周不列出来
end $$;


ALTER FUNCTION public.chal_list() OWNER TO postgres;

--
-- Name: chal_me(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_me() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  m public.demo_members;
  c public.classes;
begin
  if st.id is not null then
    select * into c from public.classes where id = st.class_id;
    if c.id is null then return null; end if;
    return jsonb_build_object('sid', st.id, 'level', c.level, 'maxw', greatest(1, least(36, coalesce(public.week_no(c.week), 1))), 'demo', false,
                              'off', to_jsonb(public._class_off(c.id)));   -- 这个班不排的 W（Level 停用 + 跳过）
  end if;
  select * into m from public.demo_members where auth_user_id = auth.uid();
  if m.id is not null then
    return jsonb_build_object('did', m.id, 'level', 'L1', 'maxw', 3, 'demo', true);
  end if;
  return null;
end $$;


ALTER FUNCTION public.chal_me() OWNER TO postgres;

--
-- Name: chal_runs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.chal_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    demo_member_id uuid,
    kind text NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    line_ok boolean DEFAULT false NOT NULL,
    hint boolean DEFAULT false NOT NULL,
    misses integer DEFAULT 0 NOT NULL,
    tries integer DEFAULT 0 NOT NULL,
    done boolean DEFAULT false NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    last jsonb,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    done_at timestamp with time zone,
    CONSTRAINT chal_runs_check CHECK ((num_nonnulls(student_id, demo_member_id) = 1)),
    CONSTRAINT chal_runs_kind_check CHECK ((kind = ANY (ARRAY['det'::text, 'wire'::text])))
);


ALTER TABLE public.chal_runs OWNER TO postgres;

--
-- Name: chal_pay(jsonb, public.chal_runs, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_pay(me jsonb, r public.chal_runs, p_full boolean, p_title text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  b int := case when p_full then 20 else 10 end;
  x int := case when p_full then 1 else 0 end;
  icon text := case when r.kind = 'det' then '🕵️ 破案' else '🔌 接线' end;
begin
  update public.chal_runs set done = true, done_at = now(), bones = b, xp = x where id = r.id;
  perform public.pet_give_internal((me->>'sid')::uuid, (me->>'did')::uuid,
          icon || '：' || r.week || ' ' || p_title || (case when p_full then '（一次就过）' else '' end), b, x, 0, null, false);
  perform public.pet_discharge_internal((me->>'sid')::uuid, (me->>'did')::uuid, icon || '过关');   -- 住院的宠物接回家
  return jsonb_build_object('bones', b, 'xp', x, 'full', p_full);
end $$;


ALTER FUNCTION public.chal_pay(me jsonb, r public.chal_runs, p_full boolean, p_title text) OWNER TO postgres;

--
-- Name: chal_run_get(jsonb, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_run_get(me jsonb, p_kind text, p_week text) RETURNS public.chal_runs
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select * from public.chal_runs
   where kind = p_kind and level = me->>'level' and week = p_week
     and ((me ? 'sid' and student_id = (me->>'sid')::uuid) or (me ? 'did' and demo_member_id = (me->>'did')::uuid));
$$;


ALTER FUNCTION public.chal_run_get(me jsonb, p_kind text, p_week text) OWNER TO postgres;

--
-- Name: chal_run_new(jsonb, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_run_new(me jsonb, p_kind text, p_week text) RETURNS public.chal_runs
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.chal_runs;
begin
  r := public.chal_run_get(me, p_kind, p_week);
  if r.id is not null then return r; end if;
  insert into public.chal_runs (student_id, demo_member_id, kind, level, week)
  values ((me->>'sid')::uuid, (me->>'did')::uuid, p_kind, me->>'level', p_week) returning * into r;
  return r;
end $$;


ALTER FUNCTION public.chal_run_new(me jsonb, p_kind text, p_week text) OWNER TO postgres;

--
-- Name: chal_week_ok(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.chal_week_ok(me jsonb, p_week text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $_$
  select me is not null and p_week ~ '^W([1-9]|[12][0-9]|3[0-6])$' and substr(p_week, 2)::int <= (me->>'maxw')::int
     and not (coalesce(me->'off', '[]'::jsonb) ? p_week);   -- 停用 / 跳过的周：不推送
$_$;


ALTER FUNCTION public.chal_week_ok(me jsonb, p_week text) OWNER TO postgres;

--
-- Name: change_my_pin(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.change_my_pin(p_old text, p_new text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare me public.students; n text := btrim(coalesce(p_new, ''));
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  if me.pin is distinct from btrim(coalesce(p_old, '')) then return jsonb_build_object('ok', false, 'error', '旧 PIN 不对'); end if;
  if n !~ '^\d{6}$' then return jsonb_build_object('ok', false, 'error', '新 PIN 要 6 位数字'); end if;
  if n = me.pin then return jsonb_build_object('ok', false, 'error', '新 PIN 跟旧的一样'); end if;
  if n ~ '^(\d)\1{5}$' or position(n in '01234567890') > 0 or position(n in '09876543210') > 0 then
    return jsonb_build_object('ok', false, 'error', '太容易猜了（例如 111111、123456），换一个'); end if;
  if exists (select 1 from public.students where pin = n and id <> me.id) then
    return jsonb_build_object('ok', false, 'error', '这个 PIN 不能用，换一个'); end if;
  update public.students set pin = n, pin_changed_at = now() where id = me.id;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.change_my_pin(p_old text, p_new text) OWNER TO postgres;

--
-- Name: check_submission(uuid, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.check_submission(p_id uuid, p_checked boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.submissions;
  r record;
  out_p public.progress;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into s from public.submissions where id = p_id;
  if s.id is null then raise exception '找不到这份'; end if;
  -- 同组一起交的：打勾一次，全部人都算
  update public.submissions set checked = p_checked, checked_at = case when p_checked then now() else null end
   where id = p_id or (s.group_id is not null and group_id = s.group_id);
  for r in select * from public.submissions where (id = p_id or (s.group_id is not null and group_id = s.group_id)) and student_id is not null loop
    continue when r.review;   -- 复习课的 Code：打勾不影响 W 的完成度
    perform public.apply_checks_internal(r.student_id, r.week, r.class_id, r.date, case when p_checked then null else r.task end);
  end loop;
  select * into out_p from public.progress where student_id = s.student_id and week = s.week;
  return jsonb_build_object('ok', true, 'in_list', s.student_id is not null,
                            'complete', coalesce(out_p.complete, ''), 'pending', coalesce(out_p.pending, ''));
end $$;


ALTER FUNCTION public.check_submission(p_id uuid, p_checked boolean) OWNER TO postgres;

--
-- Name: class_plan(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.class_plan(p_id uuid, p_to date) RETURNS TABLE(d date, kind text, week text, t_start text, t_end text, note text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return query select * from public._class_plan(p_id, p_to);
end $$;


ALTER FUNCTION public.class_plan(p_id uuid, p_to date) OWNER TO postgres;

--
-- Name: classes_guard_past(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.classes_guard_past() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare fz date; lastw int; x text;
begin
  select max(h.d) into fz from public.class_plan_hist h where h.class_id = old.id and h.d >= old.first_day;
  if fz is null then return new; end if;
  -- 新的一年：开课日改到锁定的日子之后 → 可以
  if new.first_day is distinct from old.first_day then
    if new.first_day is null or new.first_day > fz then return new; end if;
    raise exception '这个班 % 之前的课已经锁定，开课日不能改到 % 之前。新的一年请把开课日设在 % 之后。', to_char(fz, 'MM/DD'), to_char(fz, 'MM/DD'), to_char(fz, 'MM/DD');
  end if;
  for x in
    select v from (select jsonb_array_elements_text(coalesce(old.cancel, '[]')) v except select jsonb_array_elements_text(coalesce(new.cancel, '[]'))) a
    union select v from (select jsonb_array_elements_text(coalesce(new.cancel, '[]')) v except select jsonb_array_elements_text(coalesce(old.cancel, '[]'))) b
    union select v from (select jsonb_array_elements_text(coalesce(old.review, '[]')) v except select jsonb_array_elements_text(coalesce(new.review, '[]'))) c
    union select v from (select jsonb_array_elements_text(coalesce(new.review, '[]')) v except select jsonb_array_elements_text(coalesce(old.review, '[]'))) e
    union select e2->>'d' from (select jsonb_array_elements(coalesce(old.extra, '[]')) e2 except select jsonb_array_elements(coalesce(new.extra, '[]'))) f
    union select e2->>'d' from (select jsonb_array_elements(coalesce(new.extra, '[]')) e2 except select jsonb_array_elements(coalesce(old.extra, '[]'))) g
  loop
    if x ~ '^\d{4}-\d{2}-\d{2}$' and x::date <= fz then
      raise exception '% 已经过了、锁定了，不能再改停课 / 复习周 / 补课。真的要更正，先用「解锁」。', to_char(x::date, 'MM/DD');
    end if;
  end loop;
  select max(public.week_no(h.week)) into lastw from public.class_plan_hist h where h.class_id = old.id and h.d >= old.first_day and h.kind = 'lesson';
  for x in
    select v from (select jsonb_array_elements_text(coalesce(old.skip, '[]')) v except select jsonb_array_elements_text(coalesce(new.skip, '[]'))) a
    union select v from (select jsonb_array_elements_text(coalesce(new.skip, '[]')) v except select jsonb_array_elements_text(coalesce(old.skip, '[]'))) b
  loop
    if public.week_no(x) <= coalesce(lastw, 0) then
      raise exception '% 在已经上过的课之前（已经上到 W%），不能再跳过 / 恢复。', x, lastw;
    end if;
  end loop;
  return new;
end $_$;


ALTER FUNCTION public.classes_guard_past() OWNER TO postgres;

--
-- Name: classes_mark_absent(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.classes_mark_absent() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not old.demo and not coalesce(old.fin_day, false) and old.special is null and old.open and old.week is not null and old.date is not null
     and (not new.open or new.week is distinct from old.week or new.date is distinct from old.date) then
    perform public.mark_absent_internal(old.id, old.week, old.date);
  end if;
  return null;
end $$;


ALTER FUNCTION public.classes_mark_absent() OWNER TO postgres;

--
-- Name: classes_quiz_follow(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.classes_quiz_follow() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.quiz_sessions;
begin
  select * into s from public.quiz_sessions where class_id = new.id and closed_at is null and not makeup;
  if s.id is null then return null; end if;
  if not new.open or new.archived then
    perform public.quiz_close_internal(new.id);
  elsif new.week is distinct from s.week then
    if public.quiz_open_internal(new.id, new.week) is null then perform public.quiz_close_internal(new.id); end if;
  end if;
  return null;
end $$;


ALTER FUNCTION public.classes_quiz_follow() OWNER TO postgres;

--
-- Name: code_file_delete(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_file_delete(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare f public.code_files; drops text[];
begin
  select f2.* into f from public.code_files f2 join public.students me on me.id = f2.student_id
   where f2.id = p_id and me.auth_user_id = auth.uid();
  if f.id is null then raise exception '找不到这份'; end if;
  select coalesce(array_agg(file_path) filter (where file_path <> ''), '{}') into drops from public.code_file_versions where file_id = f.id;
  if f.file_path <> '' then drops := drops || f.file_path; end if;
  delete from public.code_files where id = f.id;
  return jsonb_build_object('ok', true, 'drop', to_jsonb(drops));
end $$;


ALTER FUNCTION public.code_file_delete(p_id uuid) OWNER TO postgres;

--
-- Name: code_file_rename(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_file_rename(p_id uuid, p_title text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  p_title := left(btrim(coalesce(p_title, '')), 80);
  if p_title = '' then raise exception '名字不能空'; end if;
  if p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '名字只能用英文字母、数字、_ 和 -（Arduino 不收中文名字）'; end if;
  update public.code_files f set title = p_title from public.students me
   where f.id = p_id and f.student_id = me.id and me.auth_user_id = auth.uid();
  if not found then raise exception '找不到这份'; end if;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.code_file_rename(p_id uuid, p_title text) OWNER TO postgres;

--
-- Name: code_file_restore(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_file_restore(p_id uuid, p_ver uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare f public.code_files; v public.code_file_versions;
begin
  select f2.* into f from public.code_files f2 join public.students me on me.id = f2.student_id
   where f2.id = p_id and me.auth_user_id = auth.uid();
  if f.id is null then raise exception '找不到这份'; end if;
  select * into v from public.code_file_versions where id = p_ver and file_id = f.id;
  if v.id is null then raise exception '找不到这个版本'; end if;
  insert into public.code_file_versions (file_id, code, file_path, size, created_at) values (f.id, f.code, f.file_path, f.size, f.updated_at);
  update public.code_files set code = v.code, file_path = v.file_path, size = v.size, updated_at = now() where id = f.id;
  delete from public.code_file_versions where id = v.id;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.code_file_restore(p_id uuid, p_ver uuid) OWNER TO postgres;

--
-- Name: code_file_save(uuid, text, text, text, text, integer, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_file_save(p_id uuid, p_title text, p_kind text, p_code text, p_path text, p_size integer, p_src uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  me public.students; f public.code_files; n int; drops text[] := '{}';
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  p_title := left(btrim(coalesce(p_title, '')), 80);
  p_code := coalesce(p_code, ''); p_path := coalesce(p_path, '');
  if length(p_code) > 200000 then raise exception 'Code 太长了（最多 200 KB）'; end if;
  if p_path <> '' and split_part(p_path, '/', 1) <> auth.uid()::text then raise exception '文件路径不对，请重新上传。'; end if;
  if p_id is null then
    if p_kind not in ('ino', 'mblock', 'photo') then raise exception '不支持这种文件'; end if;
    if p_title = '' then raise exception '帮它取个名字'; end if;
  if p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '名字只能用英文字母、数字、_ 和 -（Arduino 不收中文名字）'; end if;
    if p_kind = 'ino' and btrim(p_code) = '' then raise exception 'Code 是空的'; end if;
    if p_kind <> 'ino' and p_path = '' then raise exception '还没选文件'; end if;
    if p_kind = 'photo' then
      select count(*) into n from public.code_files where student_id = me.id and kind = 'photo';
      if n >= 20 then raise exception '照片满了（最多 20 张），先删掉一些旧的。'; end if;
    else
      select count(*) into n from public.code_files where student_id = me.id and kind <> 'photo';
      if n >= 50 then raise exception 'Code 库满了（最多 50 份），先删掉一些旧的。'; end if;
    end if;
    insert into public.code_files (student_id, title, kind, code, file_path, size, src_sub)
    values (me.id, p_title, p_kind, case when p_kind = 'ino' then p_code else '' end, case when p_kind = 'ino' then '' else p_path end, coalesce(p_size, 0), p_src)
    returning * into f;
    return jsonb_build_object('ok', true, 'id', f.id, 'drop', to_jsonb(drops));
  end if;
  select * into f from public.code_files where id = p_id and student_id = me.id;
  if f.id is null then raise exception '找不到这份'; end if;
  if f.kind = 'photo' then raise exception '照片不能存新版本'; end if;
  if f.kind = 'ino' and btrim(p_code) = '' then raise exception 'Code 是空的'; end if;
  if f.kind = 'mblock' and p_path = '' then raise exception '还没选文件'; end if;
  if p_title <> '' and p_title !~ '^[A-Za-z0-9][A-Za-z0-9_-]*$' then raise exception '名字只能用英文字母、数字、_ 和 -（Arduino 不收中文名字）'; end if;
  insert into public.code_file_versions (file_id, code, file_path, size, created_at) values (f.id, f.code, f.file_path, f.size, f.updated_at);
  update public.code_files set title = coalesce(nullif(p_title, ''), title),
         code = case when kind = 'ino' then p_code else '' end, file_path = case when kind = 'ino' then '' else p_path end,
         size = coalesce(p_size, 0), updated_at = now() where id = f.id;
  -- 只留最近 5 个旧版本
  with old as (select id, file_path from public.code_file_versions where file_id = f.id order by created_at desc offset 5),
       del as (delete from public.code_file_versions v using old where v.id = old.id returning old.file_path)
  select coalesce(array_agg(file_path) filter (where file_path <> ''), '{}') into drops from del;
  return jsonb_build_object('ok', true, 'id', f.id, 'drop', to_jsonb(drops));
end $_$;


ALTER FUNCTION public.code_file_save(p_id uuid, p_title text, p_kind text, p_code text, p_path text, p_size integer, p_src uuid) OWNER TO postgres;

--
-- Name: code_file_versions_of(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_file_versions_of(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare f public.code_files;
begin
  select f2.* into f from public.code_files f2 join public.students me on me.id = f2.student_id
   where f2.id = p_id and (me.auth_user_id = auth.uid() or public.is_teacher());
  if f.id is null then raise exception '找不到这份'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'code', v.code, 'file_path', v.file_path, 'size', v.size, 'created_at', v.created_at) order by v.created_at desc)
                   from public.code_file_versions v where v.file_id = f.id), '[]'::jsonb);
end $$;


ALTER FUNCTION public.code_file_versions_of(p_id uuid) OWNER TO postgres;

--
-- Name: code_lib_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_lib_internal(p_sid uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'subs', coalesce((select jsonb_agg(to_jsonb(x) order by x.level desc, x.wn desc, x.review, x.date desc, x.task) from (
        select distinct on (s.level, s.week, s.task, (case when s.review then s.date end)) s.id, s.week, s.task, s.review, s.day_kind, s.date, s.kind, s.code, s.file_path, s.photos, s.checked, s.home,
               s.created_at, s.class_name, s.level, s.board, s.partners,
               coalesce(nullif(regexp_replace(s.week, '\D', '', 'g'), ''), '0')::int as wn
        from public.submissions s where s.student_id = p_sid
        order by s.level, s.week, s.task, (case when s.review then s.date end), s.created_at desc) x), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'kind', f.kind, 'code', f.code, 'file_path', f.file_path,
                        'size', f.size, 'src_sub', f.src_sub, 'created_at', f.created_at, 'updated_at', f.updated_at,
                        'nver', (select count(*) from public.code_file_versions v where v.file_id = f.id)) order by f.updated_at desc)
        from public.code_files f where f.student_id = p_sid), '[]'::jsonb),
    'max_files', 50, 'max_photos', 20);
$$;


ALTER FUNCTION public.code_lib_internal(p_sid uuid) OWNER TO postgres;

--
-- Name: code_lib_of(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.code_lib_of(p_student uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '只有老师可以看'; end if;
  return public.code_lib_internal(p_student);
end $$;


ALTER FUNCTION public.code_lib_of(p_student uuid) OWNER TO postgres;

--
-- Name: compile_results_trim(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.compile_results_trim() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  delete from public.compile_results
   where submission_id = new.submission_id
     and id not in (select id from public.compile_results where submission_id = new.submission_id order by created_at desc, id desc limit 5);
  return null;
end $$;


ALTER FUNCTION public.compile_results_trim() OWNER TO postgres;

--
-- Name: complete_rank(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.complete_rank(t text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select case
    when t = '挑战 ✓' then 2
    when right(coalesce(t, ''), 2) = ' ✓' then public.task_rank(left(t, length(t) - 2))
    else 0 end
$$;


ALTER FUNCTION public.complete_rank(t text) OWNER TO postgres;

--
-- Name: complete_text(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.complete_text(r integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case r when 1 then '基础 ✓' when 2 then '挑战1 ✓' when 3 then '挑战2 ✓' else '未完成' end
$$;


ALTER FUNCTION public.complete_text(r integer) OWNER TO postgres;

--
-- Name: confirm_progress(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.confirm_progress(p_student uuid, p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  last public.submissions;
  out_p public.progress;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.submissions set checked = true, checked_at = now() where student_id = p_student and week = p_week and not review and not checked;
  select * into last from public.submissions where student_id = p_student and week = p_week and not review order by created_at desc limit 1;
  perform public.apply_checks_internal(p_student, p_week, last.class_id, last.date, null);
  select * into out_p from public.progress where student_id = p_student and week = p_week;
  return jsonb_build_object('ok', true, 'complete', coalesce(out_p.complete, ''), 'pending', coalesce(out_p.pending, ''));
end $$;


ALTER FUNCTION public.confirm_progress(p_student uuid, p_week text) OWNER TO postgres;

--
-- Name: course_get(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_get() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when not exists (select 1 from public.course_weeks) then null else
    jsonb_build_object(
      'curriculum', (
        select coalesce(jsonb_object_agg(level, obj), '{}'::jsonb) from (
          select level, jsonb_build_object(
            'w',          jsonb_agg(week  order by substr(week, 2)::int),
            'topics',     jsonb_agg(topic order by substr(week, 2)::int),
            'challenges', jsonb_agg(case when ch1 = '' and ch2 = '' then '' else '★' || ch1 || '★' || ch2 end order by substr(week, 2)::int),
            'works',      jsonb_agg(work  order by substr(week, 2)::int),
            'kinds',      jsonb_agg(kind  order by substr(week, 2)::int)
          ) obj
          from public.course_weeks group by level
        ) x
      ),
      'game_weeks',       coalesce((select value from public.course_settings where key = 'game_weeks'), '{}'::jsonb),
      'game_week_labels', coalesce((select value from public.course_settings where key = 'game_week_labels'), '{}'::jsonb),
      'game_same_week',   (select value from public.course_settings where key = 'game_same_week'),
      'grade_level',      coalesce((select value from public.course_settings where key = 'grade_level'), '{}'::jsonb),
      'takehome',         (select value from public.course_settings where key = 'takehome'),
      '_src', 'db'
    ) end;
$$;


ALTER FUNCTION public.course_get() OWNER TO postgres;

--
-- Name: course_import(jsonb, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_import(p_rows jsonb, p_settings jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare r jsonb; n int := 0; skipped int := 0; k text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if coalesce(r->>'week', '') !~ '^W([1-9]|[12][0-9]|3[0-6])$' or coalesce(r->>'level', '') = '' then continue; end if;
    if public.course_week_taught(r->>'level', r->>'week')
       and not coalesce((select unlocked from public.course_weeks where level = r->>'level' and week = r->>'week'), false)
       and exists (select 1 from public.course_weeks where level = r->>'level' and week = r->>'week') then
      skipped := skipped + 1; continue;
    end if;
    insert into public.course_weeks (level, week, topic, ch1, ch2, work, kind, updated_at)
    values (r->>'level', r->>'week', left(coalesce(r->>'topic', ''), 200), left(coalesce(r->>'ch1', ''), 500), left(coalesce(r->>'ch2', ''), 500),
            left(coalesce(r->>'work', ''), 100),
            case when coalesce(r->>'kind', '') in ('作品', '技能', '其他') then r->>'kind' else '' end, now())
    on conflict (level, week) do update set
      topic = excluded.topic, ch1 = excluded.ch1, ch2 = excluded.ch2, work = excluded.work, kind = excluded.kind, updated_at = now();
    n := n + 1;
  end loop;
  for k in select * from jsonb_object_keys(coalesce(p_settings, '{}'::jsonb)) loop
    if k in ('game_weeks', 'game_week_labels', 'game_same_week', 'grade_level', 'takehome') and p_settings->k is not null and p_settings->k <> 'null'::jsonb then
      insert into public.course_settings (key, value, updated_at) values (k, p_settings->k, now())
      on conflict (key) do update set value = excluded.value, updated_at = now();
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'weeks', n, 'skipped', skipped);
end $_$;


ALTER FUNCTION public.course_import(p_rows jsonb, p_settings jsonb) OWNER TO postgres;

--
-- Name: course_links_replace(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_links_replace(p_files jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if jsonb_typeof(p_files) <> 'array' then return jsonb_build_object('ok', false, 'error', '资料格式不对'); end if;
  delete from public.course_links where true;
  insert into public.course_links (id, level, week, kind, task, audience, title, name, url, path, link_ok, modified, scanned_at)
  select distinct on (x->>'id')
         x->>'id', x->>'level', x->>'week', x->>'kind', coalesce(x->>'task', ''),
         case when x->>'audience' = 'student' then 'student' else 'teacher' end,
         coalesce(x->>'title', ''), x->>'name', x->>'url', coalesce(x->>'path', ''),
         coalesce((x->>'link_ok')::boolean, false), nullif(x->>'modified', '')::timestamptz, now()
    from jsonb_array_elements(p_files) x
   where coalesce(x->>'id', '') <> '' and coalesce(x->>'url', '') ~ '^https://(drive|docs)\.google\.com/'
     and coalesce(x->>'week', '') ~ '^W([1-9]|[12][0-9]|3[0-6])$';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $_$;


ALTER FUNCTION public.course_links_replace(p_files jsonb) OWNER TO postgres;

--
-- Name: course_off_set(text, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_off_set(p_level text, p_weeks text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v jsonb; ws text[];
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_level is null or p_level not in ('L1', 'L2', 'L3', 'L4', 'L5', '快车道') then raise exception 'Level 不对：%', p_level; end if;
  ws := array(select distinct w from unnest(coalesce(p_weeks, '{}')) w where w ~ '^W([1-9]|[12][0-9]|3[0-6])$' order by 1);
  if exists (select 1 from unnest(coalesce(p_weeks, '{}')) w where w !~ '^W([1-9]|[12][0-9]|3[0-6])$') then raise exception '周次不对（只能 W1–W36）'; end if;
  if coalesce(array_length(ws, 1), 0) >= 36 then raise exception '不能全部停用'; end if;
  ws := array(select w from unnest(ws) w order by public.week_no(w));
  select coalesce(value, '{}') into v from public.app_settings where key = 'course_layout';
  v := coalesce(v, '{}'::jsonb);
  v := jsonb_set(v, array[p_level], coalesce(v->p_level, '{}'::jsonb) || jsonb_build_object('off', to_jsonb(ws)));
  insert into public.app_settings (key, value) values ('course_layout', v) on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'layout', v);
end $_$;


ALTER FUNCTION public.course_off_set(p_level text, p_weeks text[]) OWNER TO postgres;

--
-- Name: course_release_set(uuid, text, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_release_set(p_class uuid, p_week text, p_on boolean, p_what text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare lv text; miss text; rk int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  select level into lv from public.classes where id = p_class;
  if lv is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if not exists (select 1 from public.course_links where level = lv and week = p_week and kind = 'code' and audience = 'student' and task = p_what) then
    return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 没有「' || coalesce(p_what, '') || '」这个程序');
  end if;
  rk := public.course_task_rank(p_what);
  if p_on then
    -- 前面每一样都要先开
    select string_agg(t, '、' order by public.course_task_rank(t), t) into miss
      from (select distinct task t from public.course_links
             where level = lv and week = p_week and kind = 'code' and audience = 'student'
               and (public.course_task_rank(task), task) < (rk, p_what)) x
     where not exists (select 1 from public.course_release r where r.class_id = p_class and r.week = p_week and r.what = x.t);
    if miss is not null then return jsonb_build_object('ok', false, 'error', '要先开放：' || miss); end if;
    insert into public.course_release (class_id, week, what) values (p_class, p_week, p_what) on conflict do nothing;
  else
    -- 收回这一样 + 后面全部
    delete from public.course_release r
     where r.class_id = p_class and r.week = p_week
       and (public.course_task_rank(r.what), r.what) >= (rk, p_what);
  end if;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.course_release_set(p_class uuid, p_week text, p_on boolean, p_what text) OWNER TO postgres;

--
-- Name: course_task_rank(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_task_rank(t text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $_$
  select case when t ~ '^Task\d+$' then substr(t, 5)::int
              when t = '完整版' then 200
              when t = '挑战1' then 301
              when t = '挑战2' then 302
              else 100 end;
$_$;


ALTER FUNCTION public.course_task_rank(t text) OWNER TO postgres;

--
-- Name: course_week_set(text, text, text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare ul boolean;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  if coalesce(p_kind, '') not in ('', '作品', '技能', '其他') then return jsonb_build_object('ok', false, 'error', '作品类型只能是 作品 / 技能 / 其他'); end if;
  select unlocked into ul from public.course_weeks where level = p_level and week = p_week;
  if public.course_week_taught(p_level, p_week) and not coalesce(ul, false) then
    return jsonb_build_object('ok', false, 'error', '这一周已经有班上过了，锁住不能改。');
  end if;
  insert into public.course_weeks (level, week, topic, ch1, ch2, work, kind, note, updated_at)
  values (p_level, p_week, btrim(coalesce(p_topic, '')), btrim(coalesce(p_ch1, '')), btrim(coalesce(p_ch2, '')),
          btrim(coalesce(p_work, '')), coalesce(p_kind, ''), btrim(coalesce(p_note, '')), now())
  on conflict (level, week) do update set
    topic = excluded.topic, ch1 = excluded.ch1, ch2 = excluded.ch2, work = excluded.work,
    kind = excluded.kind, note = excluded.note, updated_at = now();
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text) OWNER TO postgres;

--
-- Name: course_week_taught(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.course_week_taught(p_level text, p_week text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  select exists (
    select 1 from public.classes c
     where c.level = p_level and not c.demo
       and coalesce(c.sessions, '{}'::jsonb) ? p_week
       and (c.sessions->>p_week) ~ '^\d{4}-\d{2}-\d{2}$'
       and (c.sessions->>p_week)::date <= (now() at time zone 'Asia/Kuala_Lumpur')::date
  );
$_$;


ALTER FUNCTION public.course_week_taught(p_level text, p_week text) OWNER TO postgres;

--
-- Name: daily_best_run(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_best_run(p_student uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with d as (select day from public.daily_sets where student_id = p_student and done_at is not null),
       s as (select day - (row_number() over (order by day))::int grp from d)
  select coalesce(max(c), 0)::int from (select count(*) c from s group by grp) x;
$$;


ALTER FUNCTION public.daily_best_run(p_student uuid) OWNER TO postgres;

--
-- Name: daily_get(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_get() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  c public.classes;
  d date := public.today_myt();
  mx int;
  picks jsonb := '[]'::jsonb;
  r record;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入（名字 + PIN）。'); end if;
  if exists (select 1 from public.daily_sets where student_id = st.id and day = d) then return public.daily_view(st.id, d); end if;
  select * into c from public.classes where id = st.class_id;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的班。'); end if;
  mx := greatest(1, least(36, coalesce(public.week_no(c.week), 1)));
  -- ① 到期的复习题（同一个 Level）
  for r in select qid from public.daily_review
            where student_id = st.id and due <= d and split_part(qid, '|', 1) = c.level order by due, qid limit 3 loop
    if public.daily_q(r.qid, '复习') is not null then picks := picks || jsonb_build_array(public.daily_q(r.qid, '复习')); end if;
  end loop;
  -- ② 补满 3 题：已经上过的周（W1 到现在这一周），最近 5 天出过的不再出
  if jsonb_array_length(picks) < 3 then
    for r in
      select c.level || '|W' || n || '|' || (i - 1) as qid
        from generate_series(1, mx) n
        cross join lateral jsonb_array_elements(public.quiz_week_qs(c.level, 'W' || n)) with ordinality x(q, i)
       where not (('W' || n) = any (public._class_off(c.id)))   -- 停用 / 跳过的周不出题
         and not exists (select 1 from jsonb_array_elements(picks) p where p->>'id' = c.level || '|W' || n || '|' || (i - 1))
         and not exists (select 1 from public.daily_sets s, jsonb_array_elements(s.qs) sq
                          where s.student_id = st.id and s.day > d - 5 and sq->>'id' = c.level || '|W' || n || '|' || (i - 1))
       order by md5(st.id::text || d::text || n || '-' || i)
       limit 3 - jsonb_array_length(picks)
    loop
      picks := picks || jsonb_build_array(public.daily_q(r.qid, '每日'));
    end loop;
  end if;
  if jsonb_array_length(picks) = 0 then return jsonb_build_object('ok', false, 'error', '你的 Level 还没有题目。'); end if;
  insert into public.daily_sets (student_id, day, qs) values (st.id, d, picks) on conflict do nothing;
  return public.daily_view(st.id, d);
end $$;


ALTER FUNCTION public.daily_get() OWNER TO postgres;

--
-- Name: daily_q(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_q(p_qid text, p_src text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when q is null then null else q || jsonb_build_object('id', p_qid, 'src', p_src, 'week', split_part(p_qid, '|', 2)) end
  from (select public.quiz_week_qs(split_part(p_qid, '|', 1), split_part(p_qid, '|', 2)) -> (split_part(p_qid, '|', 3)::int) as q) x;
$$;


ALTER FUNCTION public.daily_q(p_qid text, p_src text) OWNER TO postgres;

--
-- Name: daily_status(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_status() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare st public.students := public.quiz_me_student();
begin
  if st.id is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true,
    'done', exists (select 1 from public.daily_sets where student_id = st.id and day = public.today_myt() and done_at is not null),
    'streak', public.daily_streak(st.id),
    'due', (select count(*) from public.daily_review where student_id = st.id and due <= public.today_myt()));
end $$;


ALTER FUNCTION public.daily_status() OWNER TO postgres;

--
-- Name: daily_streak(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_streak(p_student uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with d as (select day from public.daily_sets where student_id = p_student and done_at is not null),
       s as (select day, day - (row_number() over (order by day))::int as grp from d)
  select coalesce((select count(*)::int from s
                    where grp = (select grp from s where day = (select max(day) from d))
                      and (select max(day) from d) >= public.today_myt() - 1), 0);
$$;


ALTER FUNCTION public.daily_streak(p_student uuid) OWNER TO postgres;

--
-- Name: daily_submit(text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_submit(p_answers text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  d date := public.today_myt();
  ds public.daily_sets;
  ans text[];
  n int; ok int := 0; i int; q jsonb; isok boolean; rv public.daily_review;
  v_bones int; v_xp int;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入（名字 + PIN）。'); end if;
  select * into ds from public.daily_sets where student_id = st.id and day = d for update;
  if ds.student_id is null then return jsonb_build_object('ok', false, 'error', '今天的题目还没拿，重新整理一下。'); end if;
  if ds.done_at is not null then return public.daily_view(st.id, d); end if;
  n := jsonb_array_length(ds.qs);
  select coalesce(array_agg(left(btrim(coalesce(p_answers[k], '')), 120) order by k), '{}') into ans from generate_series(1, n) k;
  for i in 1..n loop
    q := ds.qs -> (i - 1);
    isok := public.quiz_is_right(q, ans[i]);
    if isok then ok := ok + 1; end if;
    select * into rv from public.daily_review where student_id = st.id and qid = q->>'id';
    if not isok then
      insert into public.daily_review (student_id, qid, due, box) values (st.id, q->>'id', d + 2, 0)
      on conflict (student_id, qid) do update set due = d + 2, box = 0;
    elsif rv.student_id is not null then
      if rv.box >= 1 then delete from public.daily_review where student_id = st.id and qid = rv.qid;
      else update public.daily_review set box = rv.box + 1, due = d + 7 where student_id = st.id and qid = rv.qid; end if;
    end if;
  end loop;
  v_bones := ok * 3; v_xp := case when ok = n then 1 else 0 end;
  update public.daily_sets set answers = ans, score = ok, bones = v_bones, xp = v_xp, done_at = now() where student_id = st.id and day = d;
  if v_bones > 0 or v_xp > 0 then
    perform public.pet_give_internal(st.id, null, '📝 每日 3 题答对 ' || ok || ' 题', v_bones, v_xp, 0, null, false);
  end if;
  if ok >= 2 then perform public.pet_discharge_internal(st.id, null, '📝 每日 3 题答对 ' || ok || ' 题'); end if;   -- 住院的宠物接回家
  return public.daily_view(st.id, d);
end $$;


ALTER FUNCTION public.daily_submit(p_answers text[]) OWNER TO postgres;

--
-- Name: daily_view(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.daily_view(p_student uuid, p_day date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare ds public.daily_sets; seed text;
begin
  select * into ds from public.daily_sets where student_id = p_student and day = p_day;
  if ds.student_id is null then return jsonb_build_object('ok', true, 'none', true); end if;
  seed := p_student::text || p_day::text;
  if ds.done_at is null then
    return jsonb_build_object('ok', true, 'done', false, 'day', p_day, 'streak', public.daily_streak(p_student),
      'qs', (select jsonb_agg(public.quiz_public(q, seed) order by i) from jsonb_array_elements(ds.qs) with ordinality x(q, i)));
  end if;
  return jsonb_build_object('ok', true, 'done', true, 'day', p_day, 'streak', public.daily_streak(p_student),
    'score', ds.score, 'total', jsonb_array_length(ds.qs), 'bones', ds.bones, 'xp', ds.xp,
    'review', (select jsonb_agg(public.quiz_review(q, ds.answers[i], seed) order by i) from jsonb_array_elements(ds.qs) with ordinality x(q, i)));
end $$;


ALTER FUNCTION public.daily_view(p_student uuid, p_day date) OWNER TO postgres;

--
-- Name: demo_classmates(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_classmates() RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select o.name from public.demo_members me
  join public.demo_members o on o.class_id = me.class_id and o.id <> me.id
  where me.auth_user_id = auth.uid()
  order by lower(o.name);
$$;


ALTER FUNCTION public.demo_classmates() OWNER TO postgres;

--
-- Name: demo_clear(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_clear(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  n_sub int;
  n_people int;
  n_pets int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null or not c.demo then raise exception '只有体验班可以这样清空'; end if;
  select count(*), count(distinct lower(name)) into n_sub, n_people from public.submissions where class_id = p_class and student_id is null;
  select count(*) into n_pets from public.pets p join public.demo_members m on m.id = p.demo_member_id where m.class_id = p_class;
  delete from public.submissions where class_id = p_class and student_id is null;
  delete from public.help_queue where class_id = p_class;
  delete from public.demo_members where class_id = p_class;   -- 宠物、星星、存着的奖励跟着删
  return jsonb_build_object('ok', true, 'count', n_sub, 'people', n_people, 'pets', n_pets);
end $$;


ALTER FUNCTION public.demo_clear(p_class uuid) OWNER TO postgres;

--
-- Name: demo_default_games(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_default_games() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if new.demo and coalesce(array_length(new.games, 1), 0) = 0 then
    new.games := array['led', 'base', 'ifelse', 'night', 'stage'];
  end if;
  return new;
end $$;


ALTER FUNCTION public.demo_default_games() OWNER TO postgres;

--
-- Name: demo_my_submissions(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_my_submissions() RETURNS TABLE(task text, checked boolean, home boolean, date date, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select s.task, s.checked, false, s.date, s.created_at
  from public.demo_members m
  join public.classes c on c.id = m.class_id
  join public.submissions s on s.student_id is null and s.class_id = c.id and s.week = c.week and s.date = c.date
                            and lower(s.name) = lower(m.name)
  where m.auth_user_id = auth.uid()
  order by s.created_at;
$$;


ALTER FUNCTION public.demo_my_submissions() OWNER TO postgres;

--
-- Name: demo_pet_transfer(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_pet_transfer(p_member uuid, p_student uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  m public.demo_members;
  s public.students;
  p public.pets;
  pend public.pet_pending;
  n_stars int := 0;
  r record;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into m from public.demo_members where id = p_member;
  if m.id is null then raise exception '找不到这个体验班的人（可能已经清空了）'; end if;
  select * into s from public.students where id = p_student;
  if s.id is null then raise exception '找不到这个学生'; end if;
  select * into p from public.pets where demo_member_id = m.id;
  if p.id is not null and exists (select 1 from public.pets where student_id = s.id) then
    raise exception '% 已经有宠物了，不能再搬一只过去', s.name;
  end if;
  -- 星星：每个游戏留比较多的那个
  for r in select * from public.game_stars where demo_member_id = m.id loop
    insert into public.game_stars (student_id, game_id, stars, total) values (s.id, r.game_id, r.stars, r.total)
    on conflict (student_id, game_id) where student_id is not null
    do update set stars = greatest(public.game_stars.stars, excluded.stars), total = greatest(public.game_stars.total, excluded.total);
    n_stars := n_stars + r.stars;
  end loop;
  delete from public.game_stars where demo_member_id = m.id;
  if p.id is not null then
    update public.pets set student_id = s.id, demo_member_id = null where id = p.id;
    perform public.pet_log_internal(p.id, '🚚 从体验班搬过来了！以后是 ' || s.name || ' 的宠物');
    select * into pend from public.pet_pending where student_id = s.id;
    if pend.id is not null then perform public.pet_merge_pending_internal(p.id, pend.id); end if;
    perform public.pet_grow_internal(p.id, 0);
  end if;
  -- 体验班里还没领养时存着的奖励
  select * into pend from public.pet_pending where demo_member_id = m.id;
  if pend.id is not null then
    if p.id is not null then perform public.pet_merge_pending_internal(p.id, pend.id);
    elsif not exists (select 1 from public.pet_pending where student_id = s.id) then
      update public.pet_pending set student_id = s.id, demo_member_id = null where id = pend.id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'pet', p.id is not null, 'pet_name', coalesce(p.name, ''), 'stars', n_stars, 'student', s.name);
end $$;


ALTER FUNCTION public.demo_pet_transfer(p_member uuid, p_student uuid) OWNER TO postgres;

--
-- Name: demo_sub_pet_reward(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_sub_pet_reward() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.checked and not new.pet_paid and new.demo_member_id is not null and new.student_id is null then
    perform public.pet_give_internal(null, new.demo_member_id, '✅ 作品验收通过 +30 ⚡ +1 经验', 30, 1, 0, null, false);
    update public.submissions set pet_paid = true where id = new.id;
  end if;
  return null;
end $$;


ALTER FUNCTION public.demo_sub_pet_reward() OWNER TO postgres;

--
-- Name: demo_submit(text, text, text, text, text, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  m public.demo_members;
  c public.classes;
  names text[];
  pname text;
  gid uuid;
  nm text;
  existed boolean;
  self_updated boolean := false;
  ntask int;
begin
  select * into m from public.demo_members where auth_user_id = auth.uid();
  if m.id is null then raise exception '找不到你，请重新打班级 Code 和名字进来。'; end if;
  select * into c from public.classes where id = m.class_id;
  if c.id is null or not c.demo or c.archived then raise exception '这个体验班已经结束了。'; end if;
  if not (c.open and c.date = public.today_myt()) then raise exception '老师还没开始上课（或已经下课），现在交不了。'; end if;
  if coalesce(btrim(p_code), '') = '' then raise exception '代码是空的，贴了 code 才能提交。'; end if;
  if length(p_code) > 200000 then raise exception '代码太长了，是不是贴错东西？'; end if;
  ntask := cardinality(public.demo_task_names(c.id));
  if p_task !~ '^T\d{1,2}$' or substring(p_task from 2)::int > ntask then p_task := 'T1'; end if;
  if p_board not in ('Arduino Uno', 'ESP32') then p_board := 'Arduino Uno'; end if;

  names := array[m.name];
  foreach pname in array coalesce(p_partners, '{}') loop
    pname := btrim(regexp_replace(coalesce(pname, ''), '\s+', ' ', 'g'));
    continue when pname = '' or lower(pname) = any(select lower(x) from unnest(names) x);
    names := names || left(pname, 40);
  end loop;
  if cardinality(names) > 4 then raise exception '一台电脑最多 4 个人一起交。'; end if;
  gid := case when cardinality(names) > 1 then gen_random_uuid() else null end;

  foreach nm in array names loop
    select exists (select 1 from public.submissions where student_id is null and class_id = c.id and week = c.week
                   and date = c.date and task = p_task and lower(name) = lower(nm)) into existed;
    if nm = m.name then self_updated := existed; end if;
    insert into public.submissions as s (student_id, demo_member_id, name, class_id, class_name, level, week, date, slot, task, board,
                                         problem, code, log, home, group_id, partners, submitted_by, checked, checked_at)
    values (null, case when nm = m.name then m.id else null end, nm, c.id, c.name, '体验班', c.week, c.date, coalesce(c.time, ''),
            p_task, p_board, left(coalesce(p_problem, ''), 300), p_code, left(coalesce(p_log, ''), 20000), false, gid,
            array(select x from unnest(names) x where x <> nm), case when gid is null then '' else m.name end, false, null)
    on conflict (class_id, week, date, task, lower(name)) where student_id is null do update
      set board = excluded.board, problem = excluded.problem, code = excluded.code, log = excluded.log,
          group_id = excluded.group_id, partners = excluded.partners, submitted_by = excluded.submitted_by,
          demo_member_id = coalesce(s.demo_member_id, excluded.demo_member_id),
          checked = false, checked_at = null, created_at = now();
  end loop;

  return jsonb_build_object('ok', true, 'updated', self_updated, 'class_name', c.name, 'week', c.week, 'task', p_task,
                            'task_name', (public.demo_task_names(c.id))[substring(p_task from 2)::int],
                            'home', false, 'partners', to_jsonb(names[2:]));
end $_$;


ALTER FUNCTION public.demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]) OWNER TO postgres;

--
-- Name: demo_task_names(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.demo_task_names(p_class uuid) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select array(
    select coalesce(nullif(btrim(t), ''), '任务 ' || i)
    from unnest(case when cardinality(c.demo_tasks) = 0 then array[''] else c.demo_tasks[1:10] end) with ordinality as x(t, i)
    order by i)
  from public.classes c where c.id = p_class;
$$;


ALTER FUNCTION public.demo_task_names(p_class uuid) OWNER TO postgres;

--
-- Name: det_fix(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.det_fix(p_week text, p_answer text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me(); r public.chal_runs; d jsonb; pay jsonb;
begin
  if not public.chal_week_ok(me, p_week) or (me->>'demo')::boolean then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  select data into d from public.det_bank where level = me->>'level' and week = p_week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一周没有侦探题。'); end if;
  r := public.chal_run_get(me, 'det', p_week);
  if r.id is null or not r.line_ok then return jsonb_build_object('ok', false, 'error', '先找出有问题的那一行。'); end if;
  if r.done then return public.det_view(me, p_week) || jsonb_build_object('right', true); end if;
  if p_answer = d->'opts'->>((d->>'ans')::int) then
    pay := public.chal_pay(me, r, (not r.hint) and r.misses = 0, d->>'title');
    return public.det_view(me, p_week) || jsonb_build_object('right', true, 'paid', pay);
  end if;
  update public.chal_runs set misses = misses + 1 where id = r.id;
  return public.det_view(me, p_week) || jsonb_build_object('right', false, 'picked', p_answer);
end $$;


ALTER FUNCTION public.det_fix(p_week text, p_answer text) OWNER TO postgres;

--
-- Name: det_get(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.det_get(p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me();
begin
  if not public.chal_week_ok(me, p_week) then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  if (me->>'demo')::boolean then return jsonb_build_object('ok', false, 'error', '体验班没有代码侦探。'); end if;
  return public.det_view(me, p_week);
end $$;


ALTER FUNCTION public.det_get(p_week text) OWNER TO postgres;

--
-- Name: det_hint(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.det_hint(p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me(); r public.chal_runs;
begin
  if not public.chal_week_ok(me, p_week) or (me->>'demo')::boolean then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  if not exists (select 1 from public.det_bank where level = me->>'level' and week = p_week) then return jsonb_build_object('ok', false, 'error', '这一周没有侦探题。'); end if;
  r := public.chal_run_new(me, 'det', p_week);
  if not r.done then update public.chal_runs set hint = true where id = r.id; end if;
  return public.det_view(me, p_week);
end $$;


ALTER FUNCTION public.det_hint(p_week text) OWNER TO postgres;

--
-- Name: det_line(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.det_line(p_week text, p_line integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me(); r public.chal_runs; d jsonb; ok boolean;
begin
  if not public.chal_week_ok(me, p_week) or (me->>'demo')::boolean then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  select data into d from public.det_bank where level = me->>'level' and week = p_week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一周没有侦探题。'); end if;
  r := public.chal_run_new(me, 'det', p_week);
  if r.done or r.line_ok then return public.det_view(me, p_week) || jsonb_build_object('right', true); end if;
  ok := p_line = (d->>'bug')::int;
  if ok then update public.chal_runs set line_ok = true where id = r.id;
  else update public.chal_runs set misses = misses + 1 where id = r.id; end if;
  return public.det_view(me, p_week) || jsonb_build_object('right', ok, 'picked', p_line);
end $$;


ALTER FUNCTION public.det_line(p_week text, p_line integer) OWNER TO postgres;

--
-- Name: det_view(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.det_view(me jsonb, p_week text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  d jsonb;
  r public.chal_runs;
  seed text;
  opts jsonb;
begin
  select data into d from public.det_bank where level = me->>'level' and week = p_week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一周没有侦探题。'); end if;
  r := public.chal_run_get(me, 'det', p_week);
  seed := coalesce(me->>'sid', me->>'did') || p_week;
  select jsonb_agg(o order by md5(seed || o)) into opts from jsonb_array_elements_text(d->'opts') o;
  return jsonb_build_object('ok', true, 'week', p_week, 'level', me->>'level',
    'title', d->>'title', 'badge', d->>'badge', 'story', d->>'story', 'pre', d->>'pre', 'code', d->'code',
    'step', case when coalesce(r.done, false) then 3 when coalesce(r.line_ok, false) then 2 else 1 end,
    'misses', coalesce(r.misses, 0), 'hint', case when coalesce(r.hint, false) or coalesce(r.done, false) then d->>'hint' end,
    'bug', case when coalesce(r.line_ok, false) or coalesce(r.done, false) then (d->>'bug')::int end,
    'ask', case when coalesce(r.line_ok, false) or coalesce(r.done, false) then d->>'ask' end,
    'opts', case when coalesce(r.line_ok, false) or coalesce(r.done, false) then opts end,
    'done', coalesce(r.done, false),
    'answer', case when coalesce(r.done, false) then d->'opts'->>((d->>'ans')::int) end,
    'why', case when coalesce(r.done, false) then d->>'why' end,
    'bones', coalesce(r.bones, 0), 'xp', coalesce(r.xp, 0));
end $$;


ALTER FUNCTION public.det_view(me jsonb, p_week text) OWNER TO postgres;

--
-- Name: enemy_kind(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.enemy_kind(p_level text, p_week text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select kind from public.quiz_enemy_edit where level = p_level and week = p_week),
                  public.enemy_kind_default(public.week_no(p_week)));
$$;


ALTER FUNCTION public.enemy_kind(p_level text, p_week text) OWNER TO postgres;

--
-- Name: enemy_kind_default(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.enemy_kind_default(n integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case (greatest(n, 1) - 1) % 3 when 0 then 'boss' when 1 then 'minion' else 'swarm' end;
$$;


ALTER FUNCTION public.enemy_kind_default(n integer) OWNER TO postgres;

--
-- Name: enemy_name(text, text, integer, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.enemy_name(p_kind text, p_boss text, p_tier integer, p_mob text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when p_kind = 'boss' then
      (case p_boss when 'bulb' then '💡 坏掉的巨型灯泡' when 'button' then '🔘 按钮巨兽' when 'octo' then '🐙 电线章鱼'
                   when 'eye' then '👁️ 传感器眼魔' when 'gear' then '⚙️ 齿轮马达兽' else '🧠 芯片大魔王' end)
      || case when p_tier >= 2 then '・强化版' else '' end
    when p_kind = 'swarm' then '👾 小怪群来袭'
    else (case p_mob when 'bug' then '🐛 Bug 虫机器人' when 'drone' then '🛸 小无人机' when 'resistor' then '🔌 电阻爬虫' else '⚡ 火花精灵' end)
  end;
$$;


ALTER FUNCTION public.enemy_name(p_kind text, p_boss text, p_tier integer, p_mob text) OWNER TO postgres;

--
-- Name: fr_cls_name(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_cls_name(p_class uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select name from public.classes where id = p_class), '');
$$;


ALTER FUNCTION public.fr_cls_name(p_class uuid) OWNER TO postgres;

--
-- Name: fr_event_internal(uuid, uuid, uuid, text, text, integer, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_event_internal(p_fid uuid, p_from uuid, p_to uuid, p_kind text, p_item text, p_n integer, p_pts integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  f public.friendships;
  today date := public.today_myt();
  used int;
  got int := greatest(0, coalesce(p_pts, 0));
begin
  select * into f from public.friendships where id = p_fid for update;
  if got > 0 and p_kind in ('say', 'emo') and
     (select count(*) from public.friend_events where fid = p_fid and from_id = p_from and day = today and kind in ('say', 'emo') and pts > 0) >= 2 then
    got := 0;
  end if;
  if got > 0 then
    select coalesce(sum(pts), 0) into used from public.friend_events where fid = p_fid and day = today;
    got := greatest(0, least(got, 5 - used));
  end if;
  insert into public.friend_events (fid, from_id, to_id, kind, item, n, pts) values (p_fid, p_from, p_to, p_kind, p_item, p_n, got);
  if got > 0 and f.id is not null then
    update public.friendships set pts = pts + got, updated_at = now() where id = p_fid;
    if public.fr_lv(f.pts + got) > public.fr_lv(f.pts) then
      insert into public.friend_events (fid, from_id, to_id, kind, n) values (p_fid, f.a, f.b, 'lvup', public.fr_lv(f.pts + got));
      insert into public.friend_events (fid, from_id, to_id, kind, n) values (p_fid, f.b, f.a, 'lvup', public.fr_lv(f.pts + got));
    end if;
  end if;
  return got;
end $$;


ALTER FUNCTION public.fr_event_internal(p_fid uuid, p_from uuid, p_to uuid, p_kind text, p_item text, p_n integer, p_pts integer) OWNER TO postgres;

--
-- Name: fr_lv(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_lv(p integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when p >= 800 then 7 when p >= 500 then 6 when p >= 300 then 5 when p >= 150 then 4
              when p >= 60 then 3 when p >= 20 then 2 else 1 end;
$$;


ALTER FUNCTION public.fr_lv(p integer) OWNER TO postgres;

--
-- Name: friendships; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.friendships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    a uuid NOT NULL,
    b uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    pts integer DEFAULT 0 NOT NULL,
    title text,
    title_req text,
    title_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    ok_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT friendships_check CHECK ((a <> b)),
    CONSTRAINT friendships_pts_check CHECK ((pts >= 0)),
    CONSTRAINT friendships_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'ok'::text])))
);


ALTER TABLE public.friendships OWNER TO postgres;

--
-- Name: fr_mine_internal(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_mine_internal(p_fid uuid, p_me uuid) RETURNS public.friendships
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select * from public.friendships where id = p_fid and (a = p_me or b = p_me) and status = 'ok';
$$;


ALTER FUNCTION public.fr_mine_internal(p_fid uuid, p_me uuid) OWNER TO postgres;

--
-- Name: fr_need(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_need(lv integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select (array[0, 20, 60, 150, 300, 500, 800])[greatest(1, least(7, lv))];
$$;


ALTER FUNCTION public.fr_need(lv integer) OWNER TO postgres;

--
-- Name: fr_titles(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.fr_titles() RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select '{"zhanyou":["战友",2,"Comrades"],"dadang":["搭档",2,"Partners"],
           "xiongdi":["兄弟",3,"Bros"],"guimi":["闺蜜",3,"Besties"],"jiemei":["姐妹",3,"Sisters"],"xiongmei":["兄妹",3,"Bro & Sis"],"jiedi":["姐弟",3,"Sis & Bro"],
           "sidang":["死党",4,"Ride-or-die"],"zuiqiang":["最强拍档",5,"Ultimate Duo"],"yisheng":["一生挚友",6,"Friends for Life"],
           "chuanshuo":["传说搭档",7,"Legendary Duo"]}'::jsonb;
$$;


ALTER FUNCTION public.fr_titles() OWNER TO postgres;

--
-- Name: friend_answer(uuid, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_answer(p_fid uuid, p_ok boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships;
begin
  if me.id is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  select * into f from public.friendships where id = p_fid and b = me.id and status = 'pending';
  if f.id is null then return jsonb_build_object('ok', false, 'error', '这个申请已经不在了'); end if;
  if not p_ok then delete from public.friendships where id = f.id; return jsonb_build_object('ok', true); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  update public.friendships set status = 'ok', ok_at = now(), updated_at = now() where id = f.id;
  insert into public.friend_events (fid, from_id, to_id, kind) values (f.id, me.id, f.a, 'friend');
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.friend_answer(p_fid uuid, p_ok boolean) OWNER TO postgres;

--
-- Name: friend_feed(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_feed(p_fid uuid, p_item text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  oid uuid;
  mp public.pets;
  op public.pets;
  it public.pet_items;
  price int;
  got int;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  oid := case when f.a = me.id then f.b else f.a end;
  select * into mp from public.pets where student_id = me.id for update;
  select * into op from public.pets where student_id = oid for update;
  if mp.id is null then return jsonb_build_object('ok', false, 'error', '你要先领养宠物'); end if;
  if op.id is null then return jsonb_build_object('ok', false, 'error', '对方还没领养宠物'); end if;
  perform public.pet_tick_internal(op.id);
  select * into op from public.pets where id = op.id;
  if exists (select 1 from public.friend_events where fid = f.id and from_id = me.id and kind = 'feed' and day = public.today_myt()) then
    return jsonb_build_object('ok', false, 'error', '今天已经帮他喂过了，明天再来');
  end if;
  if op.hospital then return jsonb_build_object('ok', false, 'error', op.name || ' 在住院，吃不了。要它的主人自己做题接它回家'); end if;
  if op.hp >= 100 then return jsonb_build_object('ok', false, 'error', op.name || ' 已经饱饱的了'); end if;
  select * into it from public.pet_items where id = p_item and slot = 'food';
  if it.id is null then return jsonb_build_object('ok', false, 'error', '要选食物'); end if;
  if it.fam is not null and it.fam <> (case when public.pet_is_bot(op.species) then 'bot' else 'pet' end) then
    return jsonb_build_object('ok', false, 'error', op.name || ' 吃不了这个');
  end if;
  price := public.pet_price(it);
  if mp.bones < price then return jsonb_build_object('ok', false, 'error', '能量不够：要 ' || price || ' ⚡'); end if;
  update public.pets set bones = bones - price where id = mp.id;
  update public.pets set hp = least(100, hp + coalesce(it.hp, 20)) where id = op.id;
  perform public.pet_log_internal(mp.id, '🍖 帮 ' || (select name from public.students where id = oid) || ' 喂了 ' || op.name || ' ' || it.ic || ' ' || it.nm);
  perform public.pet_log_internal(op.id, '🍖 ' || me.name || ' 帮你喂了 ' || it.ic || ' ' || it.nm || '，' || coalesce(it.tip, ''));
  got := public.fr_event_internal(f.id, me.id, oid, 'feed', it.id, price, 2);
  select * into mp from public.pets where id = mp.id;
  return jsonb_build_object('ok', true, 'pts', got, 'bones', mp.bones);
end $$;


ALTER FUNCTION public.friend_feed(p_fid uuid, p_item text) OWNER TO postgres;

--
-- Name: friend_gift(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_gift(p_fid uuid, p_item text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
end $$;


ALTER FUNCTION public.friend_gift(p_fid uuid, p_item text) OWNER TO postgres;

--
-- Name: friend_gift_part(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_gift_part(p_fid uuid, p_part text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  oid uuid;
  d jsonb;
  sp public.student_parts;
  got int;
  today date := public.today_myt();
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  oid := case when f.a = me.id then f.b else f.a end;
  if (select count(*) from public.friend_events where from_id = me.id and kind = 'gift' and day = today) >= 3 then
    return jsonb_build_object('ok', false, 'error', '今天已经送了 3 次礼，明天再送');
  end if;
  if exists (select 1 from public.friend_events where fid = f.id and from_id = me.id and kind = 'gift' and day = today) then
    return jsonb_build_object('ok', false, 'error', '今天已经送过他了，明天再送');
  end if;
  select x into d from jsonb_array_elements(public.parts_defs()) x where x->>'id' = p_part;
  if d is null then return jsonb_build_object('ok', false, 'error', '没有这个零件'); end if;
  select * into sp from public.student_parts where student_id = me.id and part = p_part for update;
  if coalesce(sp.n, 0) < 1 then return jsonb_build_object('ok', false, 'error', '你没有这种碎片'); end if;
  update public.student_parts set n = n - 1 where student_id = me.id and part = p_part;
  insert into public.student_parts (student_id, part, n) values (oid, p_part, 1)
  on conflict (student_id, part) do update set n = public.student_parts.n + 1;
  insert into public.part_drops (student_id, part, rare, src) values (oid, p_part, (d->>'r')::int, 'gift');
  got := public.fr_event_internal(f.id, me.id, oid, 'gift', 'p:' || p_part, 0, 3);
  return jsonb_build_object('ok', true, 'pts', got);
end $$;


ALTER FUNCTION public.friend_gift_part(p_fid uuid, p_part text) OWNER TO postgres;

--
-- Name: friend_parts(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_parts(p_fid uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  oid uuid;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '只有好友才能看'); end if;
  oid := case when f.a = me.id then f.b else f.a end;
  return jsonb_build_object('ok', true,
    'cards', coalesce((select jsonb_agg(part order by card_at) from public.student_parts where student_id = oid and card_at is not null), '[]'::jsonb),
    'sets', coalesce((select jsonb_agg(lv order by lv) from public.part_sets where student_id = oid), '[]'::jsonb));
end $$;


ALTER FUNCTION public.friend_parts(p_fid uuid) OWNER TO postgres;

--
-- Name: friend_remove(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_remove(p_fid uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students := public.soc_me();
begin
  if me.id is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  delete from public.friendships where id = p_fid and (a = me.id or b = me.id);
  return jsonb_build_object('ok', found);
end $$;


ALTER FUNCTION public.friend_remove(p_fid uuid) OWNER TO postgres;

--
-- Name: friend_request(text, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_request(p_code text, p_sid uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  me public.students := public.soc_me();
  o public.students;
  f public.friendships;
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if me.id is null then return jsonb_build_object('ok', false, 'error', '只有正式学生有好友功能'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  if p_sid is not null then
    select * into o from public.students where id = p_sid and class_id = me.class_id;
  else
    if code !~ '^[A-Z]{2}[0-9]{4}$' then return jsonb_build_object('ok', false, 'error', '好友码是 2 个英文字母 + 4 个数字，例如 KQ4821'); end if;
    select * into o from public.students where fcode = code;
  end if;
  if o.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个好友码，再检查一次'); end if;
  if o.id = me.id then return jsonb_build_object('ok', false, 'error', '这是你自己的好友码啦 😂'); end if;
  if o.level <> me.level then return jsonb_build_object('ok', false, 'error', '只能加同一个 Level 的同学'); end if;
  select * into f from public.friendships where least(a, b) = least(o.id, me.id) and greatest(a, b) = greatest(o.id, me.id);
  if f.id is not null then
    if f.status = 'ok' then return jsonb_build_object('ok', false, 'error', '你们已经是好友了'); end if;
    if f.a = me.id then return jsonb_build_object('ok', false, 'error', '已经申请了，等 ' || o.name || ' 同意'); end if;
    -- 对方早就申请过我 → 直接成为好友
    update public.friendships set status = 'ok', ok_at = now(), updated_at = now() where id = f.id;
    insert into public.friend_events (fid, from_id, to_id, kind) values (f.id, me.id, o.id, 'friend');
    return jsonb_build_object('ok', true, 'friend', true, 'name', o.name);
  end if;
  if (select count(*) from public.friendships where a = me.id and status = 'pending') >= 10 then
    return jsonb_build_object('ok', false, 'error', '你已经有 10 个申请还在等，等他们回复再加');
  end if;
  if (select count(*) from public.friendships where (a = me.id or b = me.id) and status = 'ok') >= 60 then
    return jsonb_build_object('ok', false, 'error', '好友最多 60 个');
  end if;
  insert into public.friendships (a, b) values (me.id, o.id);
  return jsonb_build_object('ok', true, 'friend', false, 'name', o.name);
end $_$;


ALTER FUNCTION public.friend_request(p_code text, p_sid uuid) OWNER TO postgres;

--
-- Name: friend_say(uuid, text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_say(p_fid uuid, p_kind text, p_n integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  oid uuid;
  got int;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  if p_kind not in ('emo', 'say') or p_n is null or p_n < 0 or p_n > (case when p_kind = 'emo' then 11 else 15 end) then
    return jsonb_build_object('ok', false, 'error', '没有这个');
  end if;
  if (select count(*) from public.friend_events where fid = f.id and from_id = me.id and kind in ('say', 'emo') and day = public.today_myt()) >= 20 then
    return jsonb_build_object('ok', false, 'error', '今天跟他说太多了，明天再聊 😆');
  end if;
  oid := case when f.a = me.id then f.b else f.a end;
  got := public.fr_event_internal(f.id, me.id, oid, p_kind, null, p_n, 1);
  return jsonb_build_object('ok', true, 'pts', got);
end $$;


ALTER FUNCTION public.friend_say(p_fid uuid, p_kind text, p_n integer) OWNER TO postgres;

--
-- Name: friend_title_answer(uuid, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_title_answer(p_fid uuid, p_ok boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
begin
  if f.id is null or f.title_req is null then return jsonb_build_object('ok', false, 'error', '这个申请已经不在了'); end if;
  if f.title_by = me.id then return jsonb_build_object('ok', false, 'error', '要等对方同意'); end if;
  if p_ok then
    update public.friendships set title = title_req, title_req = null, title_by = null, updated_at = now() where id = f.id;
    insert into public.friend_events (fid, from_id, to_id, kind, item) values (f.id, me.id, f.title_by, 'title', f.title_req);
  else
    update public.friendships set title_req = null, title_by = null, updated_at = now() where id = f.id;
    insert into public.friend_events (fid, from_id, to_id, kind, item) values (f.id, me.id, f.title_by, 'title_no', f.title_req);
  end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.friend_title_answer(p_fid uuid, p_ok boolean) OWNER TO postgres;

--
-- Name: friend_title_ask(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_title_ask(p_fid uuid, p_key text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  t jsonb := public.fr_titles()->p_key;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if public.friends_off(me.level) then return jsonb_build_object('ok', false, 'error', '老师暂时关了好友功能'); end if;
  if t is null then return jsonb_build_object('ok', false, 'error', '没有这个称呼'); end if;
  if f.title = p_key then return jsonb_build_object('ok', false, 'error', '你们已经是「' || (t->>0) || '」了'); end if;
  if public.fr_lv(f.pts) < (t->>1)::int then
    return jsonb_build_object('ok', false, 'error', '友情值要到 Lv' || (t->>1) || ' 才可以申请「' || (t->>0) || '」');
  end if;
  update public.friendships set title_req = p_key, title_by = me.id, updated_at = now() where id = f.id;
  insert into public.friend_events (fid, from_id, to_id, kind, item) values (f.id, me.id, case when f.a = me.id then f.b else f.a end, 'title_ask', p_key);
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.friend_title_ask(p_fid uuid, p_key text) OWNER TO postgres;

--
-- Name: friend_title_drop(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_title_drop(p_fid uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '你们还不是好友'); end if;
  if f.title is null and f.title_req is null then return jsonb_build_object('ok', true); end if;
  update public.friendships set title = null, title_req = null, title_by = null, updated_at = now() where id = f.id;
  if f.title is not null then
    insert into public.friend_events (fid, from_id, to_id, kind, item) values (f.id, me.id, case when f.a = me.id then f.b else f.a end, 'title_drop', f.title);
  end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.friend_title_drop(p_fid uuid) OWNER TO postgres;

--
-- Name: friend_visit(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friend_visit(p_fid uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  f public.friendships := public.fr_mine_internal(p_fid, me.id);
  o public.students;
  p public.pets;
begin
  if f.id is null then return jsonb_build_object('ok', false, 'error', '只有好友才能参观'); end if;
  select * into o from public.students where id = case when f.a = me.id then f.b else f.a end;
  select * into p from public.pets where student_id = o.id;
  if p.id is not null then perform public.pet_tick_internal(p.id); select * into p from public.pets where id = p.id; end if;
  return jsonb_build_object('ok', true, 'fid', f.id, 'name', o.name, 'cls', public.fr_cls_name(o.class_id),
    'pts', f.pts, 'lv', public.fr_lv(f.pts), 'title', f.title,
    'pet', case when p.id is null then null else jsonb_build_object('species', p.species, 'name', p.name, 'hp', p.hp, 'hospital', p.hospital,
             'xp', p.xp, 'stage', public.pet_stage(p.xp), 'wear', p.wear, 'room', p.room, 'owned', to_jsonb(p.owned), 'max_hp', 100,
             'bond_lv', public.bond_lv(p.bond), 'badge_show', to_jsonb(p.badge_show), 'born', p.born) end,
    'badges', coalesce((select jsonb_object_agg(badge, at) from public.student_badges where student_id = o.id), '{}'::jsonb),
    'defs', public.badge_defs());
end $$;


ALTER FUNCTION public.friend_visit(p_fid uuid) OWNER TO postgres;

--
-- Name: friends_admin(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friends_admin(p_level text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return jsonb_build_object('ok', true,
    'off', coalesce((select value from public.app_settings where key = 'friends_off'), '[]'::jsonb),
    'titles', public.fr_titles(), 'defs', public.badge_defs(),
    'pairs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'status', f.status, 'pts', f.pts, 'lv', public.fr_lv(f.pts),
        'title', f.title, 'title_req', f.title_req, 'at', coalesce(f.ok_at, f.created_at),
        'a', sa.name, 'a_cls', public.fr_cls_name(sa.class_id), 'b', sb.name, 'b_cls', public.fr_cls_name(sb.class_id)) order by f.status desc, f.pts desc)
      from public.friendships f join public.students sa on sa.id = f.a join public.students sb on sb.id = f.b
      where sa.level = p_level), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'item', e.item, 'n', e.n, 'pts', e.pts,
        'from', sf.name, 'to', st.name) order by e.at desc)
      from (select e.* from public.friend_events e join public.students s on s.id = e.from_id
             where s.level = p_level and e.kind in ('gift', 'feed', 'title', 'friend', 'title_drop') order by e.at desc limit 200) e
      left join public.students sf on sf.id = e.from_id left join public.students st on st.id = e.to_id), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'cls', public.fr_cls_name(s.class_id), 'code', s.fcode,
        'bond', coalesce(p.bond, 0), 'bond_lv', public.bond_lv(coalesce(p.bond, 0)), 'has_pet', p.id is not null,
        'badges', coalesce((select jsonb_agg(badge order by at) from public.student_badges b where b.student_id = s.id), '[]'::jsonb),
        'friends', (select count(*) from public.friendships f where (f.a = s.id or f.b = s.id) and f.status = 'ok'),
        'gifts', (select count(*) from public.friend_events e where e.from_id = s.id and e.kind = 'gift'),
        'gifts_got', (select count(*) from public.friend_events e where e.to_id = s.id and e.kind = 'gift'))
        order by lower(s.name))
      from public.students s left join public.pets p on p.student_id = s.id where s.level = p_level), '[]'::jsonb));
end $$;


ALTER FUNCTION public.friends_admin(p_level text) OWNER TO postgres;

--
-- Name: friends_admin_remove(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friends_admin_remove(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  delete from public.friendships where id = p_id;
  return jsonb_build_object('ok', found);
end $$;


ALTER FUNCTION public.friends_admin_remove(p_id uuid) OWNER TO postgres;

--
-- Name: friends_level_set(text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friends_level_set(p_level text, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare cur jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  cur := coalesce((select value from public.app_settings where key = 'friends_off'), '[]'::jsonb);
  cur := coalesce((select jsonb_agg(x) from jsonb_array_elements_text(cur) x where x <> p_level), '[]'::jsonb);
  if not p_on then cur := cur || to_jsonb(p_level); end if;
  insert into public.app_settings (key, value, updated_at) values ('friends_off', cur, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('ok', true, 'off', cur);
end $$;


ALTER FUNCTION public.friends_level_set(p_level text, p_on boolean) OWNER TO postgres;

--
-- Name: friends_off(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.friends_off(p_level text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select value ? p_level from public.app_settings where key = 'friends_off'), false);
$$;


ALTER FUNCTION public.friends_off(p_level text) OWNER TO postgres;

--
-- Name: game_delete(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.game_delete(p_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if exists (select 1 from public.games where id = p_id and builtin) then raise exception '原本的 19 个游戏不能删，只能换新版'; end if;
  update public.classes set games = array_remove(games, p_id) where p_id = any(games);
  delete from public.games where id = p_id;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.game_delete(p_id text) OWNER TO postgres;

--
-- Name: game_enabled_for(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.game_enabled_for(p_class uuid, p_game text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.classes c join public.games g on g.id = p_game
                  where c.id = p_class and p_game = any(c.games) and not c.archived
                    and (c.demo or cardinality(g.levels) = 0 or c.level = any(g.levels)));
$$;


ALTER FUNCTION public.game_enabled_for(p_class uuid, p_game text) OWNER TO postgres;

--
-- Name: game_register(text, text, text, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.game_register(p_file text, p_title text, p_syntax text, p_levels text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  g public.games;
  gid text;
  fname text := btrim(coalesce(p_file, ''));
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if fname !~* '\.html?$' or char_length(fname) > 120 then raise exception '只收 .html 档'; end if;
  select * into g from public.games where lower(file) = lower(fname);
  if g.id is not null then
    if not g.builtin then
      update public.games set title = coalesce(nullif(left(btrim(p_title), 60), ''), title),
             syntax = coalesce(nullif(left(btrim(p_syntax), 200), ''), syntax),
             levels = case when cardinality(coalesce(p_levels, '{}')) > 0 then p_levels else levels end
       where id = g.id returning * into g;
    end if;
    return jsonb_build_object('ok', true, 'id', g.id, 'new', false);
  end if;
  gid := left(regexp_replace(lower(regexp_replace(fname, '\.html?$', '', 'i')), '[^a-z0-9_-]', '', 'g'), 36);
  if gid = '' then gid := 'game'; end if;
  while exists (select 1 from public.games where id = gid) loop gid := gid || 'x'; end loop;
  insert into public.games (id, no, file, title, syntax, levels)
  values (gid, coalesce((select max(no) from public.games), 0) + 1, fname,
          coalesce(nullif(left(btrim(p_title), 60), ''), regexp_replace(fname, '\.html?$', '', 'i')),
          coalesce(nullif(left(btrim(p_syntax), 200), ''), '（自己上传的）'), coalesce(p_levels, '{}'))
  returning * into g;
  return jsonb_build_object('ok', true, 'id', g.id, 'new', true);
end $_$;


ALTER FUNCTION public.game_register(p_file text, p_title text, p_syntax text, p_levels text[]) OWNER TO postgres;

--
-- Name: game_star(text, integer, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.game_star(p_game text, p_stars integer, p_total integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  old_s int := 0;
  old_t int := 0;
  delta int;
  p public.pets;
  g public.games;
  v_bones int := 0;
  best int;
begin
  select * into me from public.me_player();
  if me.o_kind is null then return jsonb_build_object('ok', false, 'error', '要先登入，星星才存得到。'); end if;
  if not public.game_enabled_for(me.o_class, p_game) then
    return jsonb_build_object('ok', false, 'error', '这个游戏没有开放给你们班');
  end if;
  if p_stars is null or p_stars < 0 or p_stars > 50 or coalesce(p_total, 0) < 0 or coalesce(p_total, 0) > 50
     or (coalesce(p_total, 0) > 0 and p_stars > p_total) then
    return jsonb_build_object('ok', false, 'error', '星星数不对');
  end if;
  select * into g from public.games where id = p_game;
  select stars, total into old_s, old_t from public.game_stars
   where game_id = p_game and ((me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo));
  old_s := coalesce(old_s, 0); old_t := coalesce(old_t, 0);
  if p_stars > old_s or (coalesce(p_total, 0) > 0 and p_total <> old_t) then
    if me.o_student is not null then
      insert into public.game_stars (student_id, game_id, stars, total) values (me.o_student, p_game, p_stars, coalesce(p_total, 0))
      on conflict (student_id, game_id) where student_id is not null
      do update set stars = greatest(public.game_stars.stars, excluded.stars),
                    total = case when excluded.total > 0 then excluded.total else public.game_stars.total end;
    else
      insert into public.game_stars (demo_member_id, game_id, stars, total) values (me.o_demo, p_game, p_stars, coalesce(p_total, 0))
      on conflict (demo_member_id, game_id) where demo_member_id is not null
      do update set stars = greatest(public.game_stars.stars, excluded.stars),
                    total = case when excluded.total > 0 then excluded.total else public.game_stars.total end;
    end if;
    delta := p_stars - old_s;
    p := public.my_pet_row();
    if delta > 0 and p.id is not null then
      v_bones := delta * 10;
      update public.pets set xp = xp + delta, bones = bones + delta * 10 where id = p.id;
      perform public.pet_log_internal(p.id, '⭐ 在《' || g.title || '》多拿 ' || delta || ' 颗星，+' || v_bones || ' ⚡');
      perform public.pet_grow_internal(p.id, p.xp);
    end if;
  end if;
  best := greatest(old_s, p_stars);
  p := public.my_pet_row();
  return jsonb_build_object('ok', true, 'stars', best, 'bones', v_bones, 'pet', public.pet_brief(p));
end $$;


ALTER FUNCTION public.game_star(p_game text, p_stars integer, p_total integer) OWNER TO postgres;

--
-- Name: games_set(uuid, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.games_set(p_class uuid, p_games text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  bad text;
  ok_list text[];
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then raise exception '找不到这个班'; end if;
  select g.title into bad from unnest(coalesce(p_games, '{}')) x(id) join public.games g on g.id = x.id
   where not c.demo and cardinality(g.levels) > 0 and not (c.level = any(g.levels)) limit 1;
  if bad is not null then raise exception '「%」不是 % 的游戏，不能开给这个班', bad, c.level; end if;
  select coalesce(array_agg(g.id order by g.no), '{}') into ok_list from public.games g where g.id = any(coalesce(p_games, '{}'));
  update public.classes set games = ok_list where id = p_class;
  return jsonb_build_object('ok', true, 'games', to_jsonb(ok_list));
end $$;


ALTER FUNCTION public.games_set(p_class uuid, p_games text[]) OWNER TO postgres;

--
-- Name: gen_class_code(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.gen_class_code() RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  c text;
begin
  loop
    c := (1000 + floor(random() * 9000))::int::text;
    exit when not exists (select 1 from public.classes where code = c);
  end loop;
  return c;
end $$;


ALTER FUNCTION public.gen_class_code() OWNER TO postgres;

--
-- Name: gen_fcode(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.gen_fcode() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  ab text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  c text;
begin
  loop
    c := substr(ab, 1 + floor(random() * 24)::int, 1) || substr(ab, 1 + floor(random() * 24)::int, 1)
         || lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (select 1 from public.students where fcode = c);
  end loop;
  return c;
end $$;


ALTER FUNCTION public.gen_fcode() OWNER TO postgres;

--
-- Name: gen_pin(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.gen_pin() RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  p text;
begin
  loop
    p := (100000 + floor(random() * 900000))::int::text;
    exit when not exists (select 1 from public.students where pin = p);
  end loop;
  return p;
end $$;


ALTER FUNCTION public.gen_pin() OWNER TO postgres;

--
-- Name: help_done(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.help_done(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  h public.help_queue;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.help_queue set status = 'done', done_at = now(),
         waited_seconds = greatest(0, extract(epoch from now() - created_at))::int
   where id = p_id returning * into h;
  if h.id is null then raise exception '找不到'; end if;
  -- 学生写了卡在哪里，而追踪表那一格还空着，就顺便填进去
  if h.student_id is not null and h.problem <> '' and h.week ~ '^W\d+$' then
    insert into public.progress (student_id, week, class_id, date, stuck) values (h.student_id, h.week, h.class_id, h.date, h.problem)
    on conflict (student_id, week) do update set stuck = excluded.stuck where public.progress.stuck = '';
  end if;
end $_$;


ALTER FUNCTION public.help_done(p_id uuid) OWNER TO postgres;

--
-- Name: help_position(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.help_position(p_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when h.status <> 'waiting' then 0 else
    (select count(*)::int from public.help_queue x
      where x.status = 'waiting' and x.class_id = h.class_id and x.week = h.week and x.date is not distinct from h.date
        and x.created_at <= h.created_at) end
  from public.help_queue h where h.id = p_id;
$$;


ALTER FUNCTION public.help_position(p_id uuid) OWNER TO postgres;

--
-- Name: history_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.history_internal(p_student uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'level', l.level, 'class_name', l.class_name, 'from', l.from_date, 'to', l.to_date, 'next', l.next_level,
    'weeks', coalesce((select jsonb_object_agg(a.week, jsonb_build_object('attend', a.row->>'attend', 'complete', a.row->>'complete',
              'summary', a.row->>'ai_summary', 'note', a.row->>'teacher_note', 'date', a.row->>'date')) from public.progress_archive a where a.stint_id = l.id), '{}'::jsonb))
    order by l.created_at desc), '[]'::jsonb)
  from public.student_levels l where l.student_id = p_student;
$$;


ALTER FUNCTION public.history_internal(p_student uuid) OWNER TO postgres;

--
-- Name: ical_new_token(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.ical_new_token() RETURNS text
    LANGUAGE sql
    SET search_path TO 'public'
    AS $$
  select encode(extensions.gen_random_bytes(20), 'hex');   -- 40 个字，猜不到
$$;


ALTER FUNCTION public.ical_new_token() OWNER TO postgres;

--
-- Name: ical_reset(uuid, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.ical_reset(p_student uuid DEFAULT NULL::uuid, p_all_students boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
declare
  n int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_all_students then
    delete from private.ical_tokens where not is_teacher;
    get diagnostics n = row_count;
  elsif p_student is not null then
    delete from private.ical_tokens where student_id = p_student;
    get diagnostics n = row_count;
  else
    delete from private.ical_tokens where is_teacher;
    insert into private.ical_tokens (token, is_teacher) values (public.ical_new_token(), true);
    n := 1;
  end if;
  return jsonb_build_object('ok', true, 'n', n);
end $$;


ALTER FUNCTION public.ical_reset(p_student uuid, p_all_students boolean) OWNER TO postgres;

--
-- Name: inv_alerts(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_alerts() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  low jsonb; short jsonb; cons jsonb; neg jsonb; uncounted int; draft int; pend int; fin date; buy int := 0; today date := (now() at time zone 'Asia/Kuala_Lumpur')::date; pu jsonb;
  last_ok date; daily boolean;
begin
  if not public.is_teacher() then return jsonb_build_object('n', 0); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'qty', p.avail, 'need', n.need, 'cls', n.cls, 'week', n.week, 'd', n.d, 'held', n.held) order by n.d, i.sort), '[]') into short
    from public.inv_need(14) n join public.inv_items i on i.id = n.item_id join public._inv_pool() p on p.item_id = i.id
   where i.active and i.counted and p.avail < n.need;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'qty', qty, 'min', min_qty) order by sort), '[]') into low
    from public.inv_items where active and cat <> 'cons' and counted and min_qty > 0 and qty < min_qty and qty >= 0
     and not exists (select 1 from jsonb_array_elements(short) x where x->>'id' = inv_items.id);
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'qty', qty) order by sort), '[]') into neg
    from public.inv_items where active and cat <> 'cons' and counted and qty < 0;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'status', status) order by status desc, sort), '[]') into cons
    from public.inv_items where active and cat = 'cons' and status <> 'ok';
  select count(*) into uncounted from public.inv_need(14) n join public.inv_items i on i.id = n.item_id where i.active and not i.counted;
  select count(*) into draft from public.inv_proj where status = 'draft';
  select count(*) into pend from public.takehome t
   where t.choice in ('now', 'picked') and not exists (select 1 from public.inv_deliv d where d.takehome_id = t.id and d.status = 'done');
  select min(d) into fin from (select (jsonb_array_elements_text(v->'days'))::date d
                                 from public.app_settings s, jsonb_each(s.value) j(k, v) where s.key = 'finishing_plan') z where d between today and today + 14;
  if fin is not null then
    pu := public.inv_purchase(fin - today + 1);
    select count(*) into buy from jsonb_array_elements(pu->'rows') r where (r->>'buy')::int > 0;
  end if;
  select (value #>> '{}')::date into last_ok from public.app_settings where key = 'inv_daily_ok';
  daily := last_ok is null or last_ok < today;
  return jsonb_build_object('n', jsonb_array_length(low) + jsonb_array_length(short) + jsonb_array_length(cons) + jsonb_array_length(neg)
                               + case when buy > 0 then 1 else 0 end + case when daily then 1 else 0 end,
    'low', low, 'short', short, 'cons', cons, 'neg', neg, 'uncounted', uncounted, 'draft', draft, 'pending', pend, 'fin', fin, 'buy', buy,
    'daily', daily, 'daily_last', last_ok);
end $$;


ALTER FUNCTION public.inv_alerts() OWNER TO postgres;

--
-- Name: inv_alloc_class(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_alloc_class(p_class uuid, p_items jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare x jsonb; it public.inv_items; pl record; need int; n int := 0; c public.classes;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return jsonb_build_object('ok', false, 'error', '先选要发的零件'); end if;
  for x in select * from jsonb_array_elements(p_items) loop
    if coalesce(x->>'qty', '') !~ '^\d{1,2}$' or (x->>'qty')::int < 1 then return jsonb_build_object('ok', false, 'error', '每人数量要 1–99 的整数'); end if;
    select * into it from public.inv_items where id = x->>'item' for update;
    if it.id is null or it.cat <> 'part' then return jsonb_build_object('ok', false, 'error', '只有零件可以发专属'); end if;
    if not it.counted then return jsonb_build_object('ok', false, 'error', it.name || ' 还没点过货：先点货才知道够不够发'); end if;
    select count(*) * (x->>'qty')::int into need from public.students s
     where s.class_id = p_class and s.left_at is null
       and not exists (select 1 from public.inv_alloc a where a.student_id = s.id and a.item_id = it.id and a.returned_at is null);
    select * into pl from public._inv_pool() p where p.item_id = it.id;
    if need > pl.avail then return jsonb_build_object('ok', false, 'error', it.name || ' 不够发：要 ' || need || '，可用只有 ' || pl.avail); end if;
  end loop;
  for x in select * from jsonb_array_elements(p_items) loop
    select * into it from public.inv_items where id = x->>'item';
    with ins as (
      insert into public.inv_alloc (item_id, student_id, student_name, class_id, qty)
      select it.id, s.id, s.name, p_class, (x->>'qty')::int from public.students s
       where s.class_id = p_class and s.left_at is null
         and not exists (select 1 from public.inv_alloc a where a.student_id = s.id and a.item_id = it.id and a.returned_at is null)
      returning qty
    )
    select coalesce(sum(qty), 0) into need from ins;
    if need > 0 then
      insert into public.inv_log (item_id, item_name, delta, kind, note) values (it.id, it.name, 0, 'alloc', c.name || '：发专属 ' || need || ' 个（实物不变，可用 −' || need || '）');
      n := n + need;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'n', n);
end $_$;


ALTER FUNCTION public.inv_alloc_class(p_class uuid, p_items jsonb) OWNER TO postgres;

--
-- Name: inv_alloc_return(uuid[], text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_alloc_return(p_ids uuid[], p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare a public.inv_alloc; n int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for a in select * from public.inv_alloc where id = any (coalesce(p_ids, '{}')) and returned_at is null for update loop
    update public.inv_alloc set returned_at = now(), note = coalesce(nullif(p_note, ''), note) where id = a.id;
    insert into public.inv_log (item_id, item_name, delta, kind, note, student_name)
    select a.item_id, i.name, 0, 'alloc_return', '收回专属 ' || a.qty || ' 个' || case when coalesce(p_note, '') <> '' then '：' || p_note else '' end, a.student_name
      from public.inv_items i where i.id = a.item_id;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'n', n);
end $$;


ALTER FUNCTION public.inv_alloc_return(p_ids uuid[], p_note text) OWNER TO postgres;

--
-- Name: inv_bom_set(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_bom_set(p_level text, p_week text, p_items jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then return jsonb_build_object('ok', false, 'error', '周次不对'); end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x where coalesce(x->>'qty', '') !~ '^\d{1,2}$' or (x->>'qty')::int < 1) then
    return jsonb_build_object('ok', false, 'error', '数量要 1–99 的整数');
  end if;
  delete from public.inv_bom where level = p_level and week = p_week;
  insert into public.inv_bom (level, week, item_id, qty)
  select p_level, p_week, x->>'item', (x->>'qty')::int
    from jsonb_array_elements(coalesce(p_items, '[]')) x
   where exists (select 1 from public.inv_items i where i.id = x->>'item' and i.active)
  on conflict (level, week, item_id) do update set qty = excluded.qty;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.inv_bom_set(p_level text, p_week text, p_items jsonb) OWNER TO postgres;

--
-- Name: inv_broken(text, integer, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_broken(p_id text, p_qty integer, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare it public.inv_items;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 100000 then return jsonb_build_object('ok', false, 'error', '数量要 1 以上的整数'); end if;
  select * into it from public.inv_items where id = p_id for update;
  if it.id is null then return jsonb_build_object('ok', false, 'error', '找不到'); end if;
  if it.counted and p_qty > it.qty then return jsonb_build_object('ok', false, 'error', '现在只有 ' || it.qty || ' 个，扣不了 ' || p_qty || ' 个。先点一次货。'); end if;
  update public.inv_items set qty = qty - p_qty, updated_at = now() where id = p_id;
  insert into public.inv_log (item_id, item_name, delta, kind, note, qty_before, qty_after)
  values (it.id, it.name, -p_qty, 'broken', coalesce(nullif(trim(p_note), ''), '坏掉 / 弄丢'), case when it.counted then it.qty end, case when it.counted then it.qty - p_qty end);
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.inv_broken(p_id text, p_qty integer, p_note text) OWNER TO postgres;

--
-- Name: inv_buy(text, integer, numeric, numeric, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare it public.inv_items; u numeric; t numeric;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 100000 then return jsonb_build_object('ok', false, 'error', '数量要 1 以上的整数'); end if;
  if (p_unit is not null and p_unit < 0) or (p_total is not null and p_total < 0) then return jsonb_build_object('ok', false, 'error', '价钱不能是负数'); end if;
  select * into it from public.inv_items where id = p_id for update;
  if it.id is null then return jsonb_build_object('ok', false, 'error', '找不到'); end if;
  u := coalesce(p_unit, case when p_total is not null then round(p_total / p_qty, 4) end, it.price);
  t := coalesce(p_total, case when u is not null then round(u * p_qty, 2) end);
  update public.inv_items set qty = qty + p_qty, updated_at = now(),
         price = case when p_keep and u is not null then u else price end
   where id = p_id;
  insert into public.inv_log (item_id, item_name, delta, kind, cost, unit_price, note, qty_before, qty_after)
  values (it.id, it.name, p_qty, 'buy', t, u,
          coalesce(nullif(p_note, ''), '') || case when it.counted then '' else case when coalesce(p_note, '') = '' then '' else ' · ' end || '还没点过货：旧库存不知道，要点货才准' end,
          case when it.counted then it.qty end, case when it.counted then it.qty + p_qty end);
  return jsonb_build_object('ok', true, 'cost', t, 'unit', u, 'counted', it.counted);
end $$;


ALTER FUNCTION public.inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text) OWNER TO postgres;

--
-- Name: inv_count(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_count(p_id text, p_qty integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare it public.inv_items;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 100000 then return jsonb_build_object('ok', false, 'error', '数量要 0 以上的整数'); end if;
  select * into it from public.inv_items where id = p_id for update;
  if it.id is null then return jsonb_build_object('ok', false, 'error', '找不到'); end if;
  if it.cat = 'cons' then return jsonb_build_object('ok', false, 'error', '消耗品只记充足 / 快没了 / 没了'); end if;
  update public.inv_items set qty = p_qty, counted = true, updated_at = now() where id = p_id;
  if p_qty <> it.qty or not it.counted then
    insert into public.inv_log (item_id, item_name, delta, kind, note, qty_before, qty_after)
    values (it.id, it.name, case when it.counted then p_qty - it.qty else 0 end, 'count',
            case when it.counted then '点货：' || it.qty || ' → ' || p_qty else '第一次点货：' || p_qty end, case when it.counted then it.qty end, p_qty);
  end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.inv_count(p_id text, p_qty integer) OWNER TO postgres;

--
-- Name: inv_count_bulk(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_count_bulk(p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare x jsonb; it public.inv_items; q int; n int := 0; bad text[] := '{}';
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    if x->'qty' is null or jsonb_typeof(x->'qty') = 'null' or trim(x->>'qty') = '' then continue; end if;
    if (x->>'qty') !~ '^\d{1,6}$' then bad := bad || (coalesce(x->>'id', '?') || '：' || (x->>'qty')); continue; end if;
    if not exists (select 1 from public.inv_items where id = x->>'id' and cat <> 'cons') then bad := bad || (coalesce(x->>'id', '?') || '：找不到'); end if;
  end loop;
  if array_length(bad, 1) > 0 then return jsonb_build_object('ok', false, 'error', '这些数量不对（要 0 以上的整数）：' || array_to_string(bad, '、')); end if;
  for x in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    if x->'qty' is null or jsonb_typeof(x->'qty') = 'null' or trim(x->>'qty') = '' then continue; end if;
    q := (x->>'qty')::int;
    select * into it from public.inv_items where id = x->>'id' for update;
    update public.inv_items set qty = q, counted = true, updated_at = now() where id = it.id;
    if q <> it.qty or not it.counted then
      insert into public.inv_log (item_id, item_name, delta, kind, note, qty_before, qty_after)
      values (it.id, it.name, case when it.counted then q - it.qty else 0 end, 'count',
              case when it.counted then '批量点货：' || it.qty || ' → ' || q else '第一次点货：' || q end, case when it.counted then it.qty end, q);
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'n', n);
end $_$;


ALTER FUNCTION public.inv_count_bulk(p_rows jsonb) OWNER TO postgres;

--
-- Name: inv_daily_ok(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_daily_ok() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  insert into public.app_settings (key, value) values ('inv_daily_ok', to_jsonb(today::text))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'date', today);
end $$;


ALTER FUNCTION public.inv_daily_ok() OWNER TO postgres;

--
-- Name: inv_data(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_data() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return jsonb_build_object('ok', true,
    'items', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('alloc', p.alloc, 'occ', p.occ, 'avail', p.avail) order by i.sort, i.name)
                         from public.inv_items i join public._inv_pool() p on p.item_id = i.id), '[]'),
    'bom', coalesce((select jsonb_agg(jsonb_build_object('level', level, 'week', week, 'item', item_id, 'qty', qty)) from public.inv_bom), '[]'),
    'proj', coalesce((select jsonb_agg(to_jsonb(p) order by p.level, (select min(substr(w, 2)::int) from unnest(p.weeks) w), p.name) from public.inv_proj p), '[]'),
    'proj_items', coalesce((select jsonb_agg(jsonb_build_object('proj', proj_id, 'item', item_id, 'qty', qty)) from public.inv_proj_items), '[]'),
    'deliv', coalesce((select jsonb_agg(to_jsonb(d) order by d.at desc) from (select * from public.inv_deliv order by at desc limit 500) d), '[]'),
    'alloc', coalesce((select jsonb_agg(to_jsonb(a) order by a.student_name, a.item_id) from public.inv_alloc a where a.returned_at is null), '[]'),
    'occ', coalesce((select jsonb_agg(to_jsonb(o) order by o.at desc) from public.inv_occ o where o.status = 'active' or o.released_at > now() - interval '30 days'), '[]'),
    'need', coalesce((select jsonb_agg(to_jsonb(n)) from public.inv_need(14) n), '[]'),
    'log', coalesce((select jsonb_agg(to_jsonb(l) order by l.at desc) from (select * from public.inv_log order by at desc limit 300) l), '[]'),
    'spend', coalesce((select jsonb_agg(jsonb_build_object('m', m, 'sum', s) order by m desc) from
              (select to_char(day, 'YYYY-MM') m, sum(cost) s from public.inv_log where kind = 'buy' and cost is not null group by 1) x), '[]'),
    'alerts', public.inv_alerts());
end $$;


ALTER FUNCTION public.inv_data() OWNER TO postgres;

--
-- Name: inv_delete(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_delete(p_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if exists (select 1 from public.inv_log where item_id = p_id) or exists (select 1 from public.inv_bom where item_id = p_id)
     or exists (select 1 from public.inv_proj_items where item_id = p_id) then
    update public.inv_items set active = false, updated_at = now() where id = p_id;
    return jsonb_build_object('ok', found, 'archived', true);
  end if;
  delete from public.inv_items where id = p_id;
  return jsonb_build_object('ok', found, 'archived', false);
end $$;


ALTER FUNCTION public.inv_delete(p_id text) OWNER TO postgres;

--
-- Name: inv_deliv_state(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_deliv_state(p_class uuid) RETURNS TABLE(takehome_id uuid, delivery_id uuid, student_id uuid, proj_id text, kind text, at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select d.takehome_id, d.id, d.student_id, d.proj_id, d.kind, d.at from public.inv_deliv d
   where public.is_teacher() and d.status = 'done' and (d.class_id = p_class or d.takehome_id in (select id from public.takehome where class_id = p_class));
$$;


ALTER FUNCTION public.inv_deliv_state(p_class uuid) OWNER TO postgres;

--
-- Name: inv_deliver(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_deliver(p_req uuid, p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb; l jsonb; y jsonb; it public.inv_items; did uuid; lines jsonb := '[]'; n int := 0; need record; pl record; rp record; o public.inv_occ;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_req is null then return jsonb_build_object('ok', false, 'error', '少了请求编号'); end if;
  perform pg_advisory_xact_lock(hashtext('inv_deliver'));
  if exists (select 1 from public.inv_deliv where req = p_req) then
    return jsonb_build_object('ok', true, 'again', true, 'n', (select count(*) from public.inv_deliv where req = p_req));
  end if;
  begin
    for x in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
      l := public._inv_deliv_line(x);
      if not (l->>'ok')::boolean then raise exception '%', coalesce(l->>'name', '') || '：' || (l->>'problem'); end if;
      if (x ? 'items') and coalesce(trim(x->>'reason'), '') = '' then raise exception '%', coalesce(l->>'name', '') || '：数量跟标准清单不一样，要写原因'; end if;
      lines := lines || jsonb_build_array(l);
    end loop;
    if jsonb_array_length(lines) = 0 then raise exception '没有选要交付的'; end if;
    -- 先释放这个班这个作品的占用（同一个交易：不成功就全部还原）
    for rp in select * from public._inv_occ_release_plan(lines) loop
      select * into o from public.inv_occ where id = rp.occ_id for update;
      perform public._inv_occ_take(o.id, rp.item_id, rp.qty);
    end loop;
    for need in
      select e->>'item' item, sum((e->>'qty')::int) q
        from jsonb_array_elements(lines) l2, jsonb_array_elements(l2->'items') e where not (e->>'cons')::boolean group by 1 order by 1
    loop
      select * into it from public.inv_items where id = need.item for update;
      if not it.counted then raise exception '%', it.name || ' 还没点过货，不知道够不够。先点货。'; end if;
      select * into pl from public._inv_pool() p where p.item_id = it.id;
      if pl.avail < need.q then raise exception '%', it.name || ' 不够：要 ' || need.q || '，可用只有 ' || pl.avail || case when pl.alloc + pl.occ > 0 then '（实物 ' || pl.qty || '，专属 ' || pl.alloc || '，占用 ' || pl.occ || '）' else '' end; end if;
    end loop;
    for l in select * from jsonb_array_elements(lines) loop
      insert into public.inv_deliv (req, kind, takehome_id, student_id, student_name, class_id, proj_id, proj_name, level, week, proj_version, items, reason)
      values (p_req, l->>'kind', (l->>'th')::uuid, (l->>'student')::uuid, coalesce(l->>'name', ''), (l->>'class')::uuid, l->>'proj', coalesce(l->>'proj_name', ''),
              coalesce(l->>'level', ''), coalesce(l->>'week', ''), (l->>'proj_version')::int, l->'items', coalesce(l->>'reason', ''))
      returning id into did;
      for y in select * from jsonb_array_elements(l->'items') loop
        if (y->>'cons')::boolean then continue; end if;
        update public.inv_items set qty = qty - (y->>'qty')::int, updated_at = now() where id = y->>'item' returning * into it;
        insert into public.inv_log (item_id, item_name, delta, kind, note, takehome_id, student_name, delivery_id, qty_before, qty_after)
        values (it.id, it.name, -(y->>'qty')::int, 'deliver', coalesce(l->>'level', '') || ' ' || coalesce(l->>'proj_name', '') || case when l->>'kind' = 'gift' then '（赠送）' else '' end
                || case when coalesce(l->>'reason', '') <> '' then ' · 调整：' || (l->>'reason') else '' end,
                (l->>'th')::uuid, coalesce(l->>'name', ''), did, it.qty + (y->>'qty')::int, it.qty);
      end loop;
      n := n + 1;
    end loop;
  exception
    when unique_violation then return jsonb_build_object('ok', false, 'error', '有一件刚刚已经交付过了，重新整理再看');
    when raise_exception then return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'n', n);
end $$;


ALTER FUNCTION public.inv_deliver(p_req uuid, p_rows jsonb) OWNER TO postgres;

--
-- Name: inv_deliver_preview(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_deliver_preview(p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare lines jsonb; agg jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select coalesce(jsonb_agg(public._inv_deliv_line(x)), '[]') into lines from jsonb_array_elements(coalesce(p_rows, '[]')) x;
  select coalesce(jsonb_agg(jsonb_build_object('item', i.id, 'name', i.name, 'unit', i.unit, 'cons', i.cat = 'cons', 'counted', i.counted, 'active', i.active,
           'have', p.avail + coalesce(r.q, 0), 'qty', i.qty, 'alloc', p.alloc, 'occ', p.occ, 'release', coalesce(r.q, 0),
           'take', s.q, 'after', i.qty - s.q,
           'short', case when i.cat = 'cons' then 0 when not i.counted then null else greatest(s.q - (p.avail + coalesce(r.q, 0)), 0) end) order by i.sort), '[]')
    into agg
    from (select y->>'item' item, sum((y->>'qty')::int) q
            from jsonb_array_elements(lines) l, jsonb_array_elements(l->'items') y
           where (l->>'ok')::boolean group by 1) s
    join public.inv_items i on i.id = s.item
    join public._inv_pool() p on p.item_id = i.id
    left join (select rp.item_id, sum(rp.qty)::int q from public._inv_occ_release_plan(lines) rp group by 1) r on r.item_id = i.id;
  return jsonb_build_object('ok', true, 'lines', lines, 'items', agg,
    'blocked', exists (select 1 from jsonb_array_elements(agg) a where not (a->>'cons')::boolean and (not (a->>'counted')::boolean or (a->>'short')::int > 0)));
end $$;


ALTER FUNCTION public.inv_deliver_preview(p_rows jsonb) OWNER TO postgres;

--
-- Name: inv_deliver_undo(uuid, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_deliver_undo(p_id uuid, p_kind text, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare d public.inv_deliv; y jsonb; it public.inv_items;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_kind not in ('error', 'returned') then return jsonb_build_object('ok', false, 'error', '要选「登记错误」还是「实物退回」'); end if;
  select * into d from public.inv_deliv where id = p_id for update;
  if d.id is null then return jsonb_build_object('ok', false, 'error', '找不到这次交付'); end if;
  if d.status = 'undone' then return jsonb_build_object('ok', false, 'error', '这次交付已经撤销过了'); end if;
  for y in select * from jsonb_array_elements(d.items) loop
    if coalesce((y->>'cons')::boolean, false) or y->>'item' is null then continue; end if;
    update public.inv_items set qty = qty + (y->>'qty')::int, updated_at = now() where id = y->>'item' returning * into it;
    if it.id is not null then
      insert into public.inv_log (item_id, item_name, delta, kind, note, takehome_id, student_name, delivery_id, qty_before, qty_after)
      values (it.id, it.name, (y->>'qty')::int, 'deliver_undo', case when p_kind = 'error' then '撤销交付（登记错误）' else '实物退回' end || case when coalesce(p_note, '') <> '' then '：' || p_note else '' end,
              d.takehome_id, d.student_name, d.id, it.qty - (y->>'qty')::int, it.qty);
    end if;
  end loop;
  update public.inv_deliv set status = 'undone', undo_kind = p_kind, undo_note = coalesce(p_note, ''), undone_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.inv_deliver_undo(p_id uuid, p_kind text, p_note text) OWNER TO postgres;

--
-- Name: inv_import(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_import(p_rows jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb; it public.inv_items; ins int := 0; upd int := 0; c text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    if coalesce(trim(x->>'name'), '') = '' then continue; end if;
    c := case when x->>'cat' in ('消耗品', 'cons') then 'cons' when x->>'cat' in ('工具', 'tool') then 'tool' else 'part' end;
    select * into it from public.inv_items where lower(name) = lower(trim(x->>'name')) limit 1;
    if it.id is null then
      insert into public.inv_items (name, cat, qty, counted, loc, min_qty, price, url, sort)
      values (trim(x->>'name'), c, coalesce(nullif(x->>'qty', '')::int, 0), nullif(x->>'qty', '') is not null, coalesce(x->>'loc', ''),
              coalesce(nullif(x->>'min', '')::int, 0), nullif(x->>'price', '')::numeric, coalesce(x->>'url', ''), coalesce((select max(sort) from public.inv_items), 0) + 1);
      ins := ins + 1;
    else
      update public.inv_items set
        cat = c,
        qty = coalesce(nullif(x->>'qty', '')::int, qty), counted = counted or nullif(x->>'qty', '') is not null,
        loc = coalesce(nullif(x->>'loc', ''), loc), min_qty = coalesce(nullif(x->>'min', '')::int, min_qty),
        price = coalesce(nullif(x->>'price', '')::numeric, price), url = coalesce(nullif(x->>'url', ''), url), updated_at = now()
       where id = it.id;
      if nullif(x->>'qty', '') is not null and (x->>'qty')::int <> it.qty then
        insert into public.inv_log (item_id, item_name, delta, kind, note) values (it.id, it.name, (x->>'qty')::int - it.qty, 'count', 'Excel 导入：' || it.qty || ' → ' || (x->>'qty'));
      end if;
      upd := upd + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'added', ins, 'updated', upd);
end $$;


ALTER FUNCTION public.inv_import(p_rows jsonb) OWNER TO postgres;

--
-- Name: inv_log_delete(bigint); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_log_delete(p_id bigint) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare l public.inv_log; it public.inv_items;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into l from public.inv_log where id = p_id for update;
  if l.id is null then return jsonb_build_object('ok', false, 'error', '找不到这笔纪录'); end if;
  if l.kind <> 'buy' then return jsonb_build_object('ok', false, 'error', '只有补货纪录可以删除'); end if;
  select * into it from public.inv_items where id = l.item_id for update;
  if it.id is not null then
    if it.counted and it.qty - l.delta < 0 then
      return jsonb_build_object('ok', false, 'error', it.name || ' 现在只有 ' || it.qty || ' 个，扣回 ' || l.delta || ' 个会变负数。先点一次货再删。');
    end if;
    update public.inv_items set qty = qty - l.delta, updated_at = now() where id = it.id;
    insert into public.inv_log (item_id, item_name, delta, kind, note, qty_before, qty_after)
    values (it.id, it.name, -l.delta, 'count', '删除了一笔补货纪录（' || to_char(l.at at time zone 'Asia/Kuala_Lumpur', 'MM/DD') || ' 买 ' || l.delta || ' 个'
            || case when l.cost is not null then '，RM ' || to_char(l.cost, 'FM999990.00') else '' end || '）',
            case when it.counted then it.qty end, case when it.counted then it.qty - l.delta end);
  end if;
  delete from public.inv_log where id = p_id;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.inv_log_delete(p_id bigint) OWNER TO postgres;

--
-- Name: inv_need(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_need(p_days integer DEFAULT 14) RETURNS TABLE(item_id text, need integer, cls text, week text, d date, held integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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


ALTER FUNCTION public.inv_need(p_days integer) OWNER TO postgres;

--
-- Name: inv_occ_add(uuid, text, text, jsonb, date, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare x jsonb; it public.inv_items; pl record; c public.classes; v_id uuid; clean jsonb := '[]';
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if jsonb_typeof(p_items) <> 'array' then return jsonb_build_object('ok', false, 'error', '先选零件'); end if;
  for x in select * from jsonb_array_elements(p_items) loop
    if coalesce(x->>'qty', '') !~ '^\d{1,4}$' then return jsonb_build_object('ok', false, 'error', '数量要 0 以上的整数'); end if;
    if (x->>'qty')::int = 0 then continue; end if;
    select * into it from public.inv_items where id = x->>'item' for update;
    if it.id is null or it.cat = 'cons' then return jsonb_build_object('ok', false, 'error', '消耗品不用记占用'); end if;
    if not it.counted then return jsonb_build_object('ok', false, 'error', it.name || ' 还没点过货'); end if;
    select * into pl from public._inv_pool() p where p.item_id = it.id;
    if (x->>'qty')::int > pl.avail then return jsonb_build_object('ok', false, 'error', it.name || ' 可用只有 ' || pl.avail || '，占不了 ' || (x->>'qty')); end if;
    clean := clean || jsonb_build_array(jsonb_build_object('item', it.id, 'qty', (x->>'qty')::int));
  end loop;
  if jsonb_array_length(clean) = 0 then return jsonb_build_object('ok', false, 'error', '先选零件'); end if;
  insert into public.inv_occ (class_id, class_name, proj_id, label, items, until, note)
  values (p_class, coalesce(c.name, ''), nullif(p_proj, ''), coalesce(nullif(trim(p_label), ''), (select name from public.inv_proj where id = p_proj), '占用'), clean, p_until, coalesce(p_note, ''))
  returning id into v_id;
  insert into public.inv_log (item_id, item_name, delta, kind, note)
  select e->>'item', i.name, 0, 'occ', coalesce(c.name, '') || ' 占用 ' || (e->>'qty') || ' 个：' || coalesce(nullif(trim(p_label), ''), (select name from public.inv_proj where id = p_proj), '')
    from jsonb_array_elements(clean) e join public.inv_items i on i.id = e->>'item';
  return jsonb_build_object('ok', true, 'id', v_id);
end $_$;


ALTER FUNCTION public.inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text) OWNER TO postgres;

--
-- Name: inv_occ_release(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_occ_release(p_id uuid, p_items jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare o public.inv_occ; left_ jsonb; e jsonb; back int; total int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into o from public.inv_occ where id = p_id for update;
  if o.id is null or o.status <> 'active' then return jsonb_build_object('ok', false, 'error', '这笔占用已经还了'); end if;
  if p_items is not null and jsonb_typeof(p_items) = 'array'
     and exists (select 1 from jsonb_array_elements(p_items) x where coalesce(x->>'qty', '') !~ '^\d{1,4}$') then
    return jsonb_build_object('ok', false, 'error', '归还数量要 0 以上的整数');
  end if;
  left_ := '[]';
  for e in select * from jsonb_array_elements(o.items) loop
    back := case when p_items is null or jsonb_typeof(p_items) <> 'array' then (e->>'qty')::int
                 else least((e->>'qty')::int, coalesce((select (x->>'qty')::int from jsonb_array_elements(p_items) x where x->>'item' = e->>'item' limit 1), 0)) end;
    if back > 0 then
      insert into public.inv_log (item_id, item_name, delta, kind, note)
      select e->>'item', i.name, 0, 'occ_release', o.class_name || ' 归还 ' || back || ' 个：' || o.label from public.inv_items i where i.id = e->>'item';
      total := total + back;
    end if;
    if (e->>'qty')::int - back > 0 then left_ := left_ || jsonb_build_array(jsonb_build_object('item', e->>'item', 'qty', (e->>'qty')::int - back)); end if;
  end loop;
  update public.inv_occ set items = left_, status = case when jsonb_array_length(left_) = 0 then 'released' else 'active' end,
         released_at = case when jsonb_array_length(left_) = 0 then now() end where id = o.id;
  return jsonb_build_object('ok', true, 'back', total, 'done', jsonb_array_length(left_) = 0);
end $_$;


ALTER FUNCTION public.inv_occ_release(p_id uuid, p_items jsonb) OWNER TO postgres;

--
-- Name: inv_proj_save(text, jsonb, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare pr public.inv_proj; dup text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into pr from public.inv_proj where id = p_id for update;
  if pr.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个作品'); end if;
  if p_status not in ('draft', 'ok', 'nomat', 'off') then return jsonb_build_object('ok', false, 'error', '状态不对'); end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x where coalesce(x->>'qty', '') !~ '^\d{1,3}$' or (x->>'qty')::int < 1) then
    return jsonb_build_object('ok', false, 'error', '数量要 1–999 的整数');
  end if;
  select x->>'item' into dup from jsonb_array_elements(coalesce(p_items, '[]')) x group by x->>'item' having count(*) > 1 limit 1;
  if dup is not null then return jsonb_build_object('ok', false, 'error', '同一个零件出现两次，合并成一行'); end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x join public.inv_items i on i.id = x->>'item' where i.cat = 'tool') then
    return jsonb_build_object('ok', false, 'error', '工具不会送给学生，不能放进带回家清单');
  end if;
  if p_status = 'ok' and jsonb_array_length(coalesce(p_items, '[]')) = 0 then
    return jsonb_build_object('ok', false, 'error', '清单是空的：真的不用零件的话选「无需实体材料」');
  end if;
  delete from public.inv_proj_items where proj_id = p_id;
  insert into public.inv_proj_items (proj_id, item_id, qty)
  select p_id, x->>'item', (x->>'qty')::int from jsonb_array_elements(coalesce(p_items, '[]')) x
   where exists (select 1 from public.inv_items i where i.id = x->>'item');
  update public.inv_proj set status = p_status, note = coalesce(p_note, note), version = version + 1, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text) OWNER TO postgres;

--
-- Name: inv_proj_sync(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_proj_sync(p_list jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare x jsonb; pid text; ws text[]; n int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_list, '[]')) loop
    if coalesce(trim(x->>'name'), '') = '' or coalesce(x->>'level', '') = '' then continue; end if;
    select array_agg(w order by substr(w, 2)::int) into ws from jsonb_array_elements_text(coalesce(x->'weeks', '[]')) w where w ~ '^W\d{1,2}$';
    select id into pid from public.inv_proj where level = x->>'level' and name = trim(x->>'name');
    if pid is null then
      insert into public.inv_proj (level, name, weeks, status) values (x->>'level', left(trim(x->>'name'), 80), coalesce(ws, '{}'), 'draft') returning id into pid;
      insert into public.inv_proj_items (proj_id, item_id, qty)
      select pid, b.item_id, max(b.qty) from public.inv_bom b join public.inv_items i on i.id = b.item_id
       where b.level = x->>'level' and b.week = any (coalesce(ws, '{}')) and i.cat <> 'tool' and i.active
       group by b.item_id;
      -- 带回家的成品要有自己的 UNO + 面包板（学生的专属那份留在中心）
      if exists (select 1 from public.inv_proj_items where proj_id = pid and item_id = 'uno') then
        insert into public.inv_proj_items (proj_id, item_id, qty) select pid, 'bb', 1
         where exists (select 1 from public.inv_items where id = 'bb' and active) on conflict do nothing;
      end if;
      n := n + 1;
    else
      update public.inv_proj set weeks = coalesce(ws, weeks) where id = pid and weeks is distinct from coalesce(ws, weeks);
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'added', n);
end $_$;


ALTER FUNCTION public.inv_proj_sync(p_list jsonb) OWNER TO postgres;

--
-- Name: inv_purchase(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_purchase(p_days integer DEFAULT 14) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare today date := (now() at time zone 'Asia/Kuala_Lumpur')::date; teach jsonb; deliv jsonb; rows_ jsonb; unk int; later int; fins jsonb; fp jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  p_days := least(greatest(coalesce(p_days, 14), 7), 120);
  -- 交付要用：学生已确定、还没交付的作品（只算清单已确认的）+ 赠送作品（那一周在这段时间内、还没交的学生）
  with th as (
    select t.id, t.level, t.week, (select p.id from public.inv_proj p where p.level = t.level and t.week = any (p.weeks) and p.status <> 'off' order by (p.status = 'ok') desc limit 1) pid
      from public.takehome t
     where t.choice in ('now', 'picked') and not exists (select 1 from public.inv_deliv d where d.takehome_id = t.id and d.status = 'done')
  ), gifts as (
    select p.id pid, count(*) n
      from public.inv_proj p join public._inv_events(p_days) e on e.level = p.level and e.week = any (p.weeks)
      join public.students s on s.class_id = e.class_id and s.left_at is null
     where p.gift and p.status = 'ok' and e.d <= today + p_days
       and not exists (select 1 from public.inv_deliv d where d.student_id = s.id and d.proj_id = p.id and d.kind = 'gift' and d.status = 'done')
     group by p.id
  ), need as (
    select pi.item_id, sum(pi.qty)::int q from th join public.inv_proj p on p.id = th.pid and p.status = 'ok' join public.inv_proj_items pi on pi.proj_id = p.id group by 1
    union all
    select pi.item_id, sum(pi.qty * g.n)::int from gifts g join public.inv_proj_items pi on pi.proj_id = g.pid group by 1
  )
  select coalesce(jsonb_object_agg(item_id, q), '{}') into deliv from (select item_id, sum(q)::int q from need group by 1) z;
  select count(*) into unk from public.takehome t
   where t.choice in ('now', 'picked') and not exists (select 1 from public.inv_deliv d where d.takehome_id = t.id and d.status = 'done')
     and not exists (select 1 from public.inv_proj p where p.level = t.level and t.week = any (p.weeks) and p.status in ('ok', 'nomat'));
  select count(*) into later from public.takehome t where t.choice = 'later';
  select coalesce(jsonb_object_agg(n.item_id, jsonb_build_object('need', n.need, 'cls', n.cls, 'week', n.week, 'd', n.d, 'held', n.held)), '{}') into teach from public.inv_need(p_days) n;
  select coalesce(jsonb_agg(jsonb_build_object(
           'item', i.id, 'name', i.name, 'spec', i.spec, 'unit', i.unit, 'cat', i.cat, 'price', i.price, 'url', i.url, 'spare', i.spare_pct,
           'counted', i.counted, 'qty', i.qty, 'alloc', p.alloc, 'occ', p.occ, 'avail', p.avail,
           'teach', coalesce((teach->i.id->>'need')::int, 0), 'teach_at', teach->i.id,
           'deliv', coalesce((deliv->>i.id)::int, 0),
           'target', ceil((coalesce((teach->i.id->>'need')::int, 0) + coalesce((deliv->>i.id)::int, 0)) * (1 + i.spare_pct / 100.0))::int,
           'buy', case when not i.counted then null
                       else greatest(ceil((coalesce((teach->i.id->>'need')::int, 0) + coalesce((deliv->>i.id)::int, 0)) * (1 + i.spare_pct / 100.0))::int - p.avail, 0) end)
         order by i.sort), '[]')
    into rows_
    from public.inv_items i join public._inv_pool() p on p.item_id = i.id
   where i.active and i.cat <> 'cons' and (teach ? i.id or deliv ? i.id);
  -- 接下来的成品化日
  select value into fp from public.app_settings where key = 'finishing_plan';
  select coalesce(jsonb_agg(d order by d), '[]') into fins
    from (select (jsonb_array_elements_text(v->'days'))::date d from jsonb_each(coalesce(fp, '{}')) j(k, v)) z where d >= today and d <= today + 120;
  return jsonb_build_object('ok', true, 'days', p_days, 'today', today, 'rows', rows_, 'unknown_proj', unk, 'later', later, 'fins', fins);
end $$;


ALTER FUNCTION public.inv_purchase(p_days integer) OWNER TO postgres;

--
-- Name: inv_restore(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_restore(p_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.inv_items set active = true, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', found);
end $$;


ALTER FUNCTION public.inv_restore(p_id text) OWNER TO postgres;

--
-- Name: inv_save(text, text, text, text, integer, numeric, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_id text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if coalesce(trim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', '名称一定要填'); end if;
  if p_id is null then
    insert into public.inv_items (name, cat, loc, min_qty, price, url, note, sort)
    values (trim(p_name), coalesce(p_cat, 'part'), coalesce(p_loc, ''), greatest(0, coalesce(p_min, 0)), p_price, coalesce(p_url, ''), coalesce(p_note, ''),
            coalesce((select max(sort) from public.inv_items), 0) + 1)
    returning id into v_id;
  else
    update public.inv_items set name = trim(p_name), cat = coalesce(p_cat, cat), loc = coalesce(p_loc, ''), min_qty = greatest(0, coalesce(p_min, 0)),
           price = p_price, url = coalesce(p_url, ''), note = coalesce(p_note, ''), updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  return jsonb_build_object('ok', v_id is not null, 'id', v_id);
end $$;


ALTER FUNCTION public.inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text) OWNER TO postgres;

--
-- Name: inv_save2(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_save2(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare v_id text; nm text := trim(coalesce(p->>'name', '')); dup text; q int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if nm = '' or length(nm) > 80 then return jsonb_build_object('ok', false, 'error', '名称一定要填（80 字以内）'); end if;
  if coalesce(p->>'cat', 'part') not in ('part', 'tool', 'cons') then return jsonb_build_object('ok', false, 'error', '分类不对'); end if;
  if nullif(p->>'share', '') is not null and p->>'share' not in ('own', 'shared', 'na') then return jsonb_build_object('ok', false, 'error', '配置方式不对'); end if;
  if nullif(p->>'min', '') is not null and (p->>'min') !~ '^\d{1,6}$' then return jsonb_build_object('ok', false, 'error', '最低库存要 0 以上的整数'); end if;
  if nullif(p->>'plan_qty', '') is not null and (p->>'plan_qty') !~ '^\d{1,6}$' then return jsonb_build_object('ok', false, 'error', '计划采购要 0 以上的整数'); end if;
  if nullif(p->>'price', '') is not null and (p->>'price') !~ '^\d{1,6}(\.\d{1,4})?$' then return jsonb_build_object('ok', false, 'error', '单价要写数字，例如 2.90'); end if;
  select id into dup from public.inv_items where lower(name) = lower(nm) and id is distinct from nullif(p->>'id', '') limit 1;
  if dup is not null then return jsonb_build_object('ok', false, 'error', '已经有同名的零件了（' || nm || '）：直接在那一项补货就好', 'dup', dup); end if;
  if nullif(p->>'id', '') is null then
    if nullif(p->>'qty', '') is not null and (p->>'qty') !~ '^\d{1,6}$' then return jsonb_build_object('ok', false, 'error', '现在数量要 0 以上的整数，或留空（还没点货）'); end if;
    q := nullif(p->>'qty', '')::int;
    insert into public.inv_items (name, cat, unit, en, spec, loc, min_qty, price, url, note, plan_qty, share, qty, counted, sort)
    values (nm, coalesce(p->>'cat', 'part'), coalesce(nullif(trim(p->>'unit'), ''), '个'), coalesce(p->>'en', ''), coalesce(p->>'spec', ''), coalesce(p->>'loc', ''),
            coalesce(nullif(p->>'min', '')::int, 0), nullif(p->>'price', '')::numeric, coalesce(p->>'url', ''), coalesce(p->>'note', ''),
            nullif(p->>'plan_qty', '')::int, nullif(p->>'share', ''), coalesce(q, 0), q is not null and coalesce(p->>'cat', 'part') <> 'cons',
            coalesce((select max(sort) from public.inv_items), 0) + 1)
    returning id into v_id;
    if q is not null and coalesce(p->>'cat', 'part') <> 'cons' then
      insert into public.inv_log (item_id, item_name, delta, kind, note, qty_after) values (v_id, nm, 0, 'count', '新增时点货：' || q, q);
    end if;
  else
    update public.inv_items set name = nm, cat = coalesce(p->>'cat', cat), unit = coalesce(nullif(trim(p->>'unit'), ''), unit), en = coalesce(p->>'en', en),
           spec = coalesce(p->>'spec', spec), loc = coalesce(p->>'loc', loc), min_qty = coalesce(nullif(p->>'min', '')::int, 0),
           price = nullif(p->>'price', '')::numeric, url = coalesce(p->>'url', url), note = coalesce(p->>'note', note),
           plan_qty = nullif(p->>'plan_qty', '')::int, share = nullif(p->>'share', ''), updated_at = now()
     where id = p->>'id' returning id into v_id;
  end if;
  return jsonb_build_object('ok', v_id is not null, 'id', v_id);
end $_$;


ALTER FUNCTION public.inv_save2(p jsonb) OWNER TO postgres;

--
-- Name: inv_spare(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_spare(p_id text, p_pct integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_pct is null or p_pct < 0 or p_pct > 300 then return jsonb_build_object('ok', false, 'error', '备品 % 要 0–300'); end if;
  update public.inv_items set spare_pct = p_pct, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', found);
end $$;


ALTER FUNCTION public.inv_spare(p_id text, p_pct integer) OWNER TO postgres;

--
-- Name: inv_status(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_status(p_id text, p_status text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.inv_items set status = p_status, updated_at = now() where id = p_id and cat = 'cons';
  return jsonb_build_object('ok', found);
end $$;


ALTER FUNCTION public.inv_status(p_id text, p_status text) OWNER TO postgres;

--
-- Name: inv_trg_takehome(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.inv_trg_takehome() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  was boolean := tg_op <> 'INSERT' and old.choice in ('now', 'picked');
  now_ boolean := tg_op <> 'DELETE' and new.choice in ('now', 'picked');
  r record;
  n int := 0;
begin
  begin
    if now_ and not was then
      for r in select b.item_id, b.qty, i.name from public.inv_bom b join public.inv_items i on i.id = b.item_id
                where b.level = new.level and b.week = new.week and i.cat <> 'cons' loop
        update public.inv_items set qty = qty - r.qty, updated_at = now() where id = r.item_id;
        insert into public.inv_log (item_id, item_name, delta, kind, note, takehome_id, student_name)
        values (r.item_id, r.name, -r.qty, 'takehome', new.level || ' ' || new.week || ' ' || coalesce(new.project, ''), new.id, new.name);
        n := n + 1;
      end loop;
      if n = 0 then
        insert into public.inv_log (kind, note, takehome_id, student_name)
        values ('nobom', new.level || ' ' || new.week || ' ' || coalesce(new.project, '') || '：这周没有零件清单，没有扣', new.id, new.name);
      end if;
    elsif was and not now_ then
      for r in select * from public.inv_log where takehome_id = old.id and kind = 'takehome' and not undone and item_id is not null loop
        update public.inv_items set qty = qty - r.delta, updated_at = now() where id = r.item_id;
        update public.inv_log set undone = true where id = r.id;
        insert into public.inv_log (item_id, item_name, delta, kind, note, takehome_id, student_name)
        values (r.item_id, r.item_name, -r.delta, 'takehome_undo', '取消带回家：补回去', old.id, old.name);
      end loop;
    end if;
  exception when others then null;
  end;
  return null;
end $$;


ALTER FUNCTION public.inv_trg_takehome() OWNER TO postgres;

--
-- Name: is_teacher(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.is_teacher() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.teachers where user_id = auth.uid());
$$;


ALTER FUNCTION public.is_teacher() OWNER TO postgres;

--
-- Name: mark_absent_internal(uuid, text, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.mark_absent_internal(p_class uuid, p_week text, p_date date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n int;
begin
  insert into public.progress (student_id, week, attend, class_id, date)
  select s.id, p_week, '缺', p_class, p_date
    from public.students s
   where s.class_id = p_class and (s.start_date is null or s.start_date <= p_date)
  on conflict (student_id, week) do update
     set attend = '缺', class_id = coalesce(public.progress.class_id, excluded.class_id), date = coalesce(public.progress.date, excluded.date)
   where public.progress.attend = '';
  get diagnostics n = row_count;
  return n;
end $$;


ALTER FUNCTION public.mark_absent_internal(p_class uuid, p_week text, p_date date) OWNER TO postgres;

--
-- Name: me_player(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.me_player(OUT o_kind text, OUT o_student uuid, OUT o_demo uuid, OUT o_class uuid, OUT o_level text, OUT o_name text) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  select 'student', s.id, null::uuid, s.class_id, s.level, s.name
    into o_kind, o_student, o_demo, o_class, o_level, o_name
    from public.students s where s.auth_user_id = auth.uid();
  if found then return; end if;
  select 'demo', null::uuid, m.id, m.class_id, '体验班', m.name
    into o_kind, o_student, o_demo, o_class, o_level, o_name
    from public.demo_members m join public.classes c on c.id = m.class_id and c.demo and not c.archived
   where m.auth_user_id = auth.uid();
  if found then return; end if;
  o_kind := null;
end $$;


ALTER FUNCTION public.me_player(OUT o_kind text, OUT o_student uuid, OUT o_demo uuid, OUT o_class uuid, OUT o_level text, OUT o_name text) OWNER TO postgres;

--
-- Name: my_badges(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_badges() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  sid uuid := (select id from public.students where auth_user_id = auth.uid());
  nw jsonb;
begin
  if sid is null then return jsonb_build_object('ok', false, 'error', '体验班没有徽章'); end if;
  nw := public.badge_check_internal(sid);
  return jsonb_build_object('ok', true, 'defs', public.badge_defs(), 'new', nw,
    'have', coalesce((select jsonb_object_agg(badge, at) from public.student_badges where student_id = sid), '{}'::jsonb),
    'show', coalesce((select to_jsonb(badge_show) from public.pets where student_id = sid), '[]'::jsonb));
end $$;


ALTER FUNCTION public.my_badges() OWNER TO postgres;

--
-- Name: my_classmates(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_classmates() RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select o.name from public.students me
  join public.students o on o.class_id = me.class_id and o.id <> me.id
  where me.auth_user_id = auth.uid() and me.class_id is not null
  order by lower(o.name);
$$;


ALTER FUNCTION public.my_classmates() OWNER TO postgres;

--
-- Name: my_code_lib(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_code_lib() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  return public.code_lib_internal(me.id);
end $$;


ALTER FUNCTION public.my_code_lib() OWNER TO postgres;

--
-- Name: my_course_links(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_course_links() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  with me as (
    select s.level, s.class_id, c.sessions
      from public.students s join public.classes c on c.id = s.class_id
     where s.auth_user_id = auth.uid() and s.left_at is null and not c.demo
     limit 1
  ),
  today as (select (now() at time zone 'Asia/Kuala_Lumpur')::date d),
  off as (
    select jsonb_array_elements_text(coalesce(v.value -> me.level -> 'off', '[]'::jsonb)) w
      from me left join public.app_settings v on v.key = 'course_layout'
  ),
  wk as (
    select k.key w, k.value::date d
      from me, today, jsonb_each_text(coalesce(me.sessions, '{}'::jsonb)) k
     where k.key ~ '^W([1-9]|[12][0-9]|3[0-6])$'
       and k.value ~ '^\d{4}-\d{2}-\d{2}$'
       and k.value::date <= today.d
       and k.key not in (select w from off)
  )
  select coalesce(jsonb_agg(jsonb_build_object('week', l.week, 'date', wk.d, 'kind', l.kind, 'task', l.task, 'title', l.title, 'name', l.name, 'url', l.url)
                            order by wk.d desc, l.kind, public.course_task_rank(l.task), l.task), '[]'::jsonb)
    from public.course_links l
    join me on l.level = me.level
    join wk on wk.w = l.week
    cross join today
   where l.audience = 'student' and l.link_ok
     and (
       l.kind <> 'code'
       or wk.d < today.d   -- 上课隔天起自动全开
       or exists (select 1 from public.course_release r where r.class_id = me.class_id and r.week = l.week and r.what = l.task)
     );
$_$;


ALTER FUNCTION public.my_course_links() OWNER TO postgres;

--
-- Name: my_files(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_files() RETURNS TABLE(id uuid, filename text, stored text, week text, level text, description text, created_at timestamp with time zone, for_all boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  -- 正式学生：自己班的 + 发给自己 Level 全部班的
  select f.id, f.filename, f.stored, f.week, f.level, f.description, f.created_at, (f.class_id is null)
  from public.teacher_files f
  join public.students s on s.auth_user_id = auth.uid()
  where (f.class_id is not null and f.class_id = s.class_id)
     or (f.class_id is null and f.class_code is null and f.level = s.level)
  union all
  -- 体验班：发给这个体验班的
  select f.id, f.filename, f.stored, f.week, f.level, f.description, f.created_at, false
  from public.teacher_files f
  join public.demo_members m on m.auth_user_id = auth.uid()
  join public.classes c on c.id = m.class_id and c.demo and not c.archived
  where f.class_id = m.class_id;
$$;


ALTER FUNCTION public.my_files() OWNER TO postgres;

--
-- Name: my_games(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_games() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  c public.classes;
begin
  select * into me from public.me_player();
  if me.o_kind is null then raise exception '要先登入'; end if;
  select * into c from public.classes where id = me.o_class;
  return jsonb_build_object('ok', true, 'name', me.o_name, 'kind', me.o_kind, 'level', me.o_level,
    'class_name', coalesce(c.name, ''), 'has_class', c.id is not null,
    'games', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'no', g.no, 'title', g.title, 'syntax', g.syntax,
                 'stars', coalesce(s.stars, 0), 'total', coalesce(s.total, 0),
                 'ready', exists (select 1 from storage.objects o where o.bucket_id = 'private-assets' and o.name = 'games/' || g.id || '.html'))
               order by g.no)
      from public.games g
      left join public.game_stars s on s.game_id = g.id
            and ((me.o_student is not null and s.student_id = me.o_student) or (me.o_demo is not null and s.demo_member_id = me.o_demo))
      where public.game_enabled_for(me.o_class, g.id)), '[]'::jsonb));
end $$;


ALTER FUNCTION public.my_games() OWNER TO postgres;

--
-- Name: my_help(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_help() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(
    (select jsonb_build_object('id', h.id, 'status', h.status, 'position', public.help_position(h.id), 'done_at', h.done_at)
       from public.help_queue h
      where (h.student_id in (select id from public.students where auth_user_id = auth.uid())
             or h.demo_member_id in (select id from public.demo_members where auth_user_id = auth.uid()))
        and (h.status = 'waiting' or h.done_at > now() - interval '10 minutes')
      order by h.created_at desc limit 1),
    jsonb_build_object('status', 'none'));
$$;


ALTER FUNCTION public.my_help() OWNER TO postgres;

--
-- Name: my_history(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_history() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare sid uuid := (select id from public.students where auth_user_id = auth.uid());
begin
  if sid is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  return jsonb_build_object('ok', true, 'list', public.history_internal(sid));
end $$;


ALTER FUNCTION public.my_history() OWNER TO postgres;

--
-- Name: my_ical_token(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_ical_token() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $$
declare
  t   text;
  s   jsonb;
  lvl text;
  used timestamptz;
begin
  if public.is_teacher() then
    select token, last_used into t, used from private.ical_tokens where is_teacher;
    if t is null then
      insert into private.ical_tokens (token, is_teacher) values (public.ical_new_token(), true)
      on conflict do nothing;
      select token, last_used into t, used from private.ical_tokens where is_teacher;
    end if;
    return jsonb_build_object(
      'role', 'teacher', 'token', t, 'last_used', used,
      'students', (select count(*) from private.ical_tokens where not is_teacher),
      'students_used', (select count(*) from private.ical_tokens where not is_teacher and last_used is not null),
      'location', coalesce((select value->>'location' from public.app_settings where key = 'ical'), ''));
  end if;

  select to_jsonb(st) into s from public.students st where st.auth_user_id = auth.uid();
  if s is null then raise exception '要先登入'; end if;
  if coalesce(s->>'left_at', '') <> '' then raise exception '这个账号已经离开课程'; end if;
  select c.level into lvl from public.classes c where c.id = (s->>'class_id')::uuid;
  if lvl is null then raise exception '你还没有分班'; end if;
  if lvl = '体验班' then raise exception '体验班没有日历订阅'; end if;

  select token into t from private.ical_tokens where student_id = (s->>'id')::uuid;
  if t is null then
    insert into private.ical_tokens (token, student_id) values (public.ical_new_token(), (s->>'id')::uuid)
    on conflict (student_id) do nothing;
    select token into t from private.ical_tokens where student_id = (s->>'id')::uuid;
  end if;
  return jsonb_build_object('role', 'student', 'token', t);
end $$;


ALTER FUNCTION public.my_ical_token() OWNER TO postgres;

--
-- Name: my_next_class(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_next_class() RETURNS TABLE(d date, kind text, week text, t_start text, t_end text, note text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  cid uuid;
  today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  nxt date;
begin
  select s.class_id into cid from public.students s
   where s.auth_user_id = auth.uid() and s.left_at is null and s.class_id is not null limit 1;
  if cid is null then return; end if;
  if not exists (select 1 from public.classes c where c.id = cid and c.auto and not c.archived and not c.demo) then return; end if;
  select min(p.d) into nxt from public._class_plan(cid, today + 120) p where p.kind = 'lesson'
     and (p.d > today or (p.d = today and coalesce(p.t_end, '23:59') > to_char(now() at time zone 'Asia/Kuala_Lumpur', 'HH24:MI')));   -- 今天已经下课的就不算
  return query
    select p.d, p.kind, p.week, p.t_start, p.t_end, p.note
      from public._class_plan(cid, coalesce(nxt, today + 120)) p
     where p.d >= today and p.d <= coalesce(nxt, today + 120) and p.kind <> 'over'
     order by p.d, p.t_start
     limit 8;
end $$;


ALTER FUNCTION public.my_next_class() OWNER TO postgres;

--
-- Name: my_pet(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_pet() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  p public.pets;
  pend public.pet_pending;
  total int;
  on_list text[] := public.pet_seasons_on();
  nw jsonb := '[]'::jsonb;
  greet int := 0;
begin
  select * into me from public.me_player();
  if me.o_kind is null then return jsonb_build_object('ok', false, 'login', true); end if;
  p := public.my_pet_row();
  if p.id is not null then
    perform public.pet_tick_internal(p.id);
    greet := public.bond_add_internal(p.id, 'open');
  end if;
  if me.o_student is not null then
    begin nw := public.badge_check_internal(me.o_student); exception when others then nw := '[]'::jsonb; end;
  end if;
  p := public.my_pet_row();
  select * into pend from public.pet_pending
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  select coalesce(sum(stars), 0) into total from public.game_stars
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  return jsonb_build_object('ok', true, 'name', me.o_name, 'kind', me.o_kind, 'pet', public.pet_json(p), 'stars', total,
    'pending_bones', coalesce(pend.bones, 0), 'pending_items', to_jsonb(coalesce(pend.items, '{}')),
    'seasons', to_jsonb(on_list), 'sale', public.pet_sale_info(), 'first_today', greet > 0,
    'new_badges', nw, 'bond_today', case when p.bond_day = public.today_myt() then coalesce((p.bond_cnt->>'tot')::int, 0) else 0 end,
    'social', case when me.o_student is null then null else jsonb_build_object(
       'unseen', (select count(*) from public.friend_events where to_id = me.o_student and not seen),
       'req', (select count(*) from public.friendships where b = me.o_student and status = 'pending')) end,
    'season_names', coalesce((select jsonb_agg(x->1) from jsonb_array_elements(public.pet_seasons_all()) x where x->>0 = any(on_list)), '[]'::jsonb));
end $$;


ALTER FUNCTION public.my_pet() OWNER TO postgres;

--
-- Name: today_myt(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.today_myt() RETURNS date
    LANGUAGE sql STABLE
    AS $$ select (now() at time zone 'Asia/Kuala_Lumpur')::date $$;


ALTER FUNCTION public.today_myt() OWNER TO postgres;

--
-- Name: pets; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.pets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    demo_member_id uuid,
    species text NOT NULL,
    name text NOT NULL,
    hp integer DEFAULT 100 NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    owned text[] DEFAULT '{}'::text[] NOT NULL,
    wear jsonb DEFAULT '{}'::jsonb NOT NULL,
    room jsonb DEFAULT '[]'::jsonb NOT NULL,
    hospital boolean DEFAULT false NOT NULL,
    boss_day jsonb DEFAULT '{}'::jsonb NOT NULL,
    stats jsonb DEFAULT '{}'::jsonb NOT NULL,
    log jsonb DEFAULT '[]'::jsonb NOT NULL,
    born date DEFAULT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur'::text))::date NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    hp_pct boolean DEFAULT true NOT NULL,
    hp_day date DEFAULT public.today_myt() NOT NULL,
    bond integer DEFAULT 0 NOT NULL,
    bond_seen date,
    bond_day date,
    bond_cnt jsonb DEFAULT '{}'::jsonb NOT NULL,
    badge_show text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT pets_bones_check CHECK ((bones >= 0)),
    CONSTRAINT pets_check CHECK (((student_id IS NULL) <> (demo_member_id IS NULL))),
    CONSTRAINT pets_hp_check CHECK (((hp >= 0) AND (hp <= 100))),
    CONSTRAINT pets_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 12))),
    CONSTRAINT pets_species_check CHECK ((species = ANY (ARRAY['dog'::text, 'cat'::text, 'rabbit'::text, 'robot'::text, 'mechdog'::text, 'tank'::text, 'drone'::text, 'mecha'::text]))),
    CONSTRAINT pets_xp_check CHECK ((xp >= 0))
);


ALTER TABLE public.pets OWNER TO postgres;

--
-- Name: my_pet_row(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_pet_row() RETURNS public.pets
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p.* from public.pets p, public.me_player() m
   where (m.o_student is not null and p.student_id = m.o_student) or (m.o_demo is not null and p.demo_member_id = m.o_demo);
$$;


ALTER FUNCTION public.my_pet_row() OWNER TO postgres;

--
-- Name: my_practice(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_practice() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me record; cls uuid; out jsonb;
begin
  select * into me from public.me_player();
  if me.o_kind is distinct from 'student' or me.o_class is null then return jsonb_build_object('ok', true, 'weeks', '[]'::jsonb); end if;
  if exists (select 1 from public.students where id = me.o_student and left_at is not null) then return jsonb_build_object('ok', true, 'weeks', '[]'::jsonb); end if;
  cls := me.o_class;
  select coalesce(jsonb_agg(jsonb_build_object(
           'week', w.week, 'opened', w.opened, 'date', w.d,
           'items', (
             select jsonb_agg(
                      jsonb_build_object('no', x.i, 'title', x.it ->> 'title', 'task', x.it ->> 'task',
                                         'student_code', x.it ->> 'student_code', 'blanks', jsonb_array_length(x.it -> 'answers'))
                      || coalesce((
                        select jsonb_build_object(
                                 'tries', count(*),
                                 'first_ok', bool_or(r.first and r.ok),
                                 'ever_ok', bool_or(r.ok),
                                 'bones', coalesce(sum(r.bones), 0),
                                 'last', (select jsonb_build_object('answers', to_jsonb(r2.answers), 'marks', to_jsonb(r2.marks), 'ok', r2.ok)
                                            from public.practice_runs r2
                                           where r2.student_id = me.o_student and r2.level = me.o_level and r2.week = w.week and r2.no = x.i
                                           order by r2.created_at desc limit 1),
                                 'code', x.it ->> 'code', 'answers', x.it -> 'answers', 'why', x.it ->> 'why')
                          from public.practice_runs r
                         where r.student_id = me.o_student and r.level = me.o_level and r.week = w.week and r.no = x.i
                        having count(*) > 0), '{}'::jsonb)
                      order by x.i)
               from public.practice_bank b, jsonb_array_elements(b.items) with ordinality x(it, i)
              where b.level = me.o_level and b.week = w.week)
         ) order by coalesce(w.d, '9999-12-31'::date) desc, public.week_no(w.week) desc), '[]'::jsonb)
    into out
    from public.practice_weeks_for(cls, me.o_level) w;
  return jsonb_build_object('ok', true, 'weeks', out, 'class_week', (select week from public.classes where id = cls));
end $$;


ALTER FUNCTION public.my_practice() OWNER TO postgres;

--
-- Name: my_progress(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_progress() RETURNS TABLE(week text, attend text, complete text, pending text, summary text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p.week, p.attend, p.complete, p.pending, p.ai_summary
  from public.progress p
  join public.students s on s.id = p.student_id
  where s.auth_user_id = auth.uid();
$$;


ALTER FUNCTION public.my_progress() OWNER TO postgres;

--
-- Name: my_reports(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_reports() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare sid uuid := (select id from public.students where auth_user_id = auth.uid());
begin
  if sid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('month', month, 'token', token, 'lang', lang) order by month desc)
                     from public.monthly_reports
                    where student_id = sid and status = 'sent' and token is not null and not revoked
                      and (expires_at is null or expires_at > now())), '[]'::jsonb);
end $$;


ALTER FUNCTION public.my_reports() OWNER TO postgres;

--
-- Name: my_skip(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_skip() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select to_jsonb(public._class_off(c.id)) from public.students s join public.classes c on c.id = s.class_id
                    where s.auth_user_id = auth.uid() limit 1), '[]'::jsonb);
$$;


ALTER FUNCTION public.my_skip() OWNER TO postgres;

--
-- Name: my_sync_stamp(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_sync_stamp() RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students; c public.classes;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return ''; end if;
  select * into c from public.classes where id = me.class_id;
  return md5(concat_ws('|',
    to_jsonb(me) - 'updated_at',
    to_jsonb(c) - 'updated_at',
    (select string_agg(a.level || a.week, ',' order by a.level, a.week) from public.take_auth a where a.class_id = c.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.takehome where student_id = me.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.progress where student_id = me.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.quiz_sessions where class_id = c.id or student_id = me.id),
    (select count(*) || ':' || coalesce(string_agg(status, ''), '') from public.help_queue where student_id = me.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.teacher_files where class_id = c.id or (class_id is null and level = me.level)),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.code_remarks where student_id = me.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.pet_pending where student_id = me.id),
    (select coalesce(max(updated_at)::text, '') from public.app_settings where key not like 'inv\_%'),
    (select coalesce(max(updated_at)::text, '') from public.games)));
end $$;


ALTER FUNCTION public.my_sync_stamp() OWNER TO postgres;

--
-- Name: my_take_rounds(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_take_rounds() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students; r jsonb;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  if me.class_id is null then return jsonb_build_object('ok', false, 'error', '你还没有绑班'); end if;
  r := public._take_rounds(me.id);
  return r || jsonb_build_object('ok', true, 'level', me.level,
    'taken', coalesce((select jsonb_agg(t.week) from public.takehome t where t.student_id = me.id and t.year = r->>'year' and t.choice in ('now', 'picked') and t.level = me.level), '[]'),
    'taken_lv', coalesce((select jsonb_agg(jsonb_build_object('level', t.level, 'week', t.week)) from public.takehome t where t.student_id = me.id and t.year = r->>'year' and t.choice in ('now', 'picked')), '[]'),
    'gift_weeks', coalesce((select jsonb_agg(w) from public.inv_proj p, unnest(p.weeks) w where p.gift and p.level = me.level), '[]'));
end $$;


ALTER FUNCTION public.my_take_rounds() OWNER TO postgres;

--
-- Name: my_takehome(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_takehome() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  c public.classes;
  yr text;
  sem text;
  rule jsonb;
  nfree int;
  recs jsonb;
  cur jsonb;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '你还没有绑班，请老师在追踪表帮你选班。'); end if;
  -- 有成品化轮次 → 用成品化那一年（12 月就在选明年的）
  yr := coalesce(public._take_rounds(me.id)->>'year', to_char(coalesce(c.date, public.today_myt()), 'YYYY'));
  sem := public.period_of(me.level, c.week);
  rule := public.take_rule(me.level);
  nfree := coalesce((rule ->> 'free')::int, 1);
  select coalesce(jsonb_agg(to_jsonb(t) - 'student_id' order by public.week_no(t.week)), '[]'::jsonb) into recs
    from public.takehome t where t.student_id = me.id and t.year = yr and t.semester = sem;
  select to_jsonb(t) - 'student_id' into cur from public.takehome t where t.student_id = me.id and t.year = yr and t.semester = sem and t.level = me.level and t.week = c.week;   -- 第4批：加 Level
  return jsonb_build_object('ok', true, 'name', me.name, 'level', me.level, 'class_name', c.name,
    'open', c.open and not c.archived and c.date = public.today_myt(), 'week', c.week, 'semester', sem, 'year', yr,
    'finishing', c.finishing and c.open, 'rule', rule, 'allow_now', coalesce(rule ->> 'mode', 'semester') <> 'year',
    'free_total', nfree,
    'free_left', greatest(0, nfree - (select count(*) from public.takehome where student_id = me.id and year = yr and semester = sem and fee = '免费')),
    'current', cur, 'records', recs);
end $$;


ALTER FUNCTION public.my_takehome() OWNER TO postgres;

--
-- Name: my_week_submissions(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.my_week_submissions() RETURNS TABLE(task text, checked boolean, home boolean, date date, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select s.task, s.checked, s.home, s.date, s.created_at
  from public.students me
  join public.classes c on c.id = me.class_id
  join public.submissions s on s.student_id = me.id and s.week = c.week and (s.level = c.level or s.level = '') and not s.review   -- 第4批：加 Level
  where me.auth_user_id = auth.uid()
  order by s.created_at;
$$;


ALTER FUNCTION public.my_week_submissions() OWNER TO postgres;

--
-- Name: now_myt_text(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.now_myt_text() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select to_char((now() at time zone 'UTC') + interval '8 hours', 'YYYY-MM-DD HH24:MI');
$$;


ALTER FUNCTION public.now_myt_text() OWNER TO postgres;

--
-- Name: part_drop_internal(uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_drop_internal(p_student uuid, p_hard boolean, p_src text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  el text[] := public.part_eligible_internal(p_student);
  roll float := random();
  want int;
  pick jsonb;
begin
  if p_student is null or cardinality(el) = 0 then return null; end if;
  if p_src not in ('teacher', 'recycle', 'gift', 'test') and
     (select count(*) from public.part_drops where student_id = p_student and day = public.today_myt() and src not in ('teacher', 'recycle', 'gift', 'test')) >= 8 then
    return null;
  end if;
  want := case when p_hard then (case when roll < 0.10 then 3 when roll < 0.45 then 2 else 1 end)
               else (case when roll < 0.05 then 3 when roll < 0.30 then 2 else 1 end) end;
  select x into pick from jsonb_array_elements(public.parts_defs()) x
   where x->>'id' = any(el) and (x->>'r')::int = want order by random() limit 1;
  if pick is null then
    select x into pick from jsonb_array_elements(public.parts_defs()) x where x->>'id' = any(el) order by random() limit 1;
  end if;
  insert into public.student_parts (student_id, part, n) values (p_student, pick->>'id', 1)
  on conflict (student_id, part) do update set n = public.student_parts.n + 1;
  insert into public.part_drops (student_id, part, rare, src) values (p_student, pick->>'id', (pick->>'r')::int, p_src);
  return pick;
end $$;


ALTER FUNCTION public.part_drop_internal(p_student uuid, p_hard boolean, p_src text) OWNER TO postgres;

--
-- Name: part_eligible_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_eligible_internal(p_student uuid) RETURNS text[]
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students;
  wk int := 1;
  ord text[] := array['L1', 'L2', 'L3', 'L4', 'L5'];
  me int;
begin
  select * into s from public.students where id = p_student;
  if s.id is null then return '{}'; end if;
  select coalesce(public.week_no(c.week), 1) into wk from public.classes c where c.id = s.class_id;
  wk := coalesce(wk, 1);
  if s.level = '快车道' then
    return coalesce((select array_agg(x->>'id') from jsonb_array_elements(public.parts_defs()) x
                      where x->'w' ? '快车道' and (x->'w'->>'快车道')::int <= wk), '{}');
  end if;
  me := array_position(ord, s.level);
  if me is null then return '{}'; end if;
  return coalesce((select array_agg(x->>'id') from jsonb_array_elements(public.parts_defs()) x
                    where array_position(ord, x->>'set') < me
                       or (x->>'set' = s.level and (x->'w'->>s.level)::int <= wk)), '{}');
end $$;


ALTER FUNCTION public.part_eligible_internal(p_student uuid) OWNER TO postgres;

--
-- Name: part_make(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_make(p_part text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students := public.soc_me();
  d jsonb;
  sp public.student_parts;
  need int;
  v_lv text;
  done boolean;
  it public.pet_items;
begin
  if s.id is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  select x into d from jsonb_array_elements(public.parts_defs()) x where x->>'id' = p_part;
  if d is null then return jsonb_build_object('ok', false, 'error', '没有这个零件'); end if;
  need := public.part_need((d->>'r')::int);
  select * into sp from public.student_parts where student_id = s.id and part = p_part for update;
  if sp.card_at is not null then return jsonb_build_object('ok', false, 'error', '这张卡已经合成过了'); end if;
  if coalesce(sp.n, 0) < need then return jsonb_build_object('ok', false, 'error', '碎片不够：要 ' || need || ' 片，你有 ' || coalesce(sp.n, 0) || ' 片'); end if;
  update public.student_parts set n = n - need, card_at = now() where student_id = s.id and part = p_part;
  perform public.pet_give_internal(s.id, null, '📖 合成零件卡「' || (d->>'nm') || '」！', 0, 0, 0, null, false);
  v_lv := d->>'set';
  select not exists (
    select 1 from jsonb_array_elements(public.parts_defs()) x
     where x->>'set' = v_lv and not exists (select 1 from public.student_parts p where p.student_id = s.id and p.part = x->>'id' and p.card_at is not null))
    into done;
  if done and not exists (select 1 from public.part_sets ps where ps.student_id = s.id and ps.lv = v_lv) then
    insert into public.part_sets (student_id, lv) values (s.id, v_lv);
    select * into it from public.pet_items where id = public.part_set_item(v_lv);
    perform public.pet_give_internal(s.id, null, '🏆 集满「' || public.part_set_name(v_lv) || '」！送你 ' || it.ic || ' ' || it.nm, 0, 0, 0, it.id, false);
    return jsonb_build_object('ok', true, 'set_done', v_lv, 'set_name', public.part_set_name(v_lv), 'item', it.id);
  end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.part_make(p_part text) OWNER TO postgres;

--
-- Name: part_need(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_need(r integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$ select case r when 3 then 12 when 2 then 8 else 5 end; $$;


ALTER FUNCTION public.part_need(r integer) OWNER TO postgres;

--
-- Name: part_recycle(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_recycle(p_part text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students := public.soc_me();
  sp public.student_parts;
  got jsonb;
begin
  if s.id is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  select * into sp from public.student_parts where student_id = s.id and part = p_part for update;
  if sp.card_at is null then return jsonb_build_object('ok', false, 'error', '先合成这张卡，多出来的才可以换'); end if;
  if sp.n < 3 then return jsonb_build_object('ok', false, 'error', '要 3 片重复的才可以换'); end if;
  update public.student_parts set n = n - 3 where student_id = s.id and part = p_part;
  got := public.part_drop_internal(s.id, false, 'recycle');
  return jsonb_build_object('ok', true, 'part', got);
end $$;


ALTER FUNCTION public.part_recycle(p_part text) OWNER TO postgres;

--
-- Name: part_reward(uuid, uuid[], integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_reward(p_class uuid, p_students uuid[], p_n integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students;
  i int;
  cnt int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_n is null or p_n < 1 or p_n > 5 then return jsonb_build_object('ok', false, 'error', '每人 1 到 5 片'); end if;
  for s in select * from public.students where id = any(coalesce(p_students, '{}')) and class_id = p_class loop
    for i in 1..p_n loop perform public.part_drop_internal(s.id, false, 'teacher'); end loop;
    cnt := cnt + 1;
  end loop;
  return jsonb_build_object('ok', true, 'students', cnt, 'n', p_n);
end $$;


ALTER FUNCTION public.part_reward(p_class uuid, p_students uuid[], p_n integer) OWNER TO postgres;

--
-- Name: part_seen(bigint[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_seen(p_ids bigint[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s public.students := public.soc_me();
begin
  if s.id is null then return jsonb_build_object('ok', false); end if;
  update public.part_drops set seen = true where student_id = s.id and id = any(coalesce(p_ids, '{}'));
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.part_seen(p_ids bigint[]) OWNER TO postgres;

--
-- Name: part_set_item(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_set_item(lv text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case lv when 'L1' then 's_neon' when 'L2' then 's_radar' when 'L3' then 's_bench' when 'L4' then 's_router' when 'L5' then 's_panel' end;
$$;


ALTER FUNCTION public.part_set_item(lv text) OWNER TO postgres;

--
-- Name: part_set_name(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_set_name(lv text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case lv when 'L1' then 'L1 基础套装' when 'L2' then 'L2 传感器套装' when 'L3' then 'L3 工程师套装' when 'L4' then 'L4 联网套装' when 'L5' then 'L5 物联网套装' end;
$$;


ALTER FUNCTION public.part_set_name(lv text) OWNER TO postgres;

--
-- Name: part_test(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_test(p_student uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students;
  i int;
  x jsonb;
  lv text;
  wk text;
  v_n int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into s from public.students where id = p_student;
  if s.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个学生'); end if;
  if p_action = 'f5' then
    for i in 1..5 loop perform public.part_drop_internal(s.id, false, 'test'); end loop;
  elsif p_action = 'set' then
    lv := case when s.level = '快车道' then 'L1' else s.level end;
    for x in select y from jsonb_array_elements(public.parts_defs()) y where y->>'set' = lv loop
      insert into public.student_parts (student_id, part, n) values (s.id, x->>'id', public.part_need((x->>'r')::int))
      on conflict (student_id, part) do update set n = greatest(public.student_parts.n, public.part_need((x->>'r')::int)) where public.student_parts.card_at is null;
    end loop;
  elsif p_action = 'clear' then
    delete from public.student_parts where student_id = s.id;
    delete from public.part_drops where student_id = s.id;
    delete from public.part_sets where student_id = s.id;
  elsif p_action = 'chal' then
    select c.week into wk from public.classes c where c.id = s.class_id;
    delete from public.chal_runs where student_id = s.id and week = wk and kind in ('det', 'wire');
    get diagnostics v_n = row_count;
  else
    return jsonb_build_object('ok', false, 'error', '不知道要做什么');
  end if;
  return jsonb_build_object('ok', true, 'name', s.name, 'week', wk, 'reset', v_n,
    'frags', coalesce((select sum(n) from public.student_parts where student_id = s.id), 0),
    'cards', (select count(*) from public.student_parts where student_id = s.id and card_at is not null),
    'today', (select count(*) from public.part_drops where student_id = s.id and day = public.today_myt()
               and src not in ('teacher', 'recycle', 'gift', 'test')));
end $$;


ALTER FUNCTION public.part_test(p_student uuid, p_action text) OWNER TO postgres;

--
-- Name: part_unseen(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_unseen() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s public.students := public.soc_me();
begin
  if s.id is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'part', part, 'rare', rare, 'src', src) order by id) from public.part_drops where student_id = s.id and not seen), '[]'::jsonb);
end $$;


ALTER FUNCTION public.part_unseen() OWNER TO postgres;

--
-- Name: part_view(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.part_view() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students := public.soc_me();
begin
  if s.id is null then return jsonb_build_object('ok', false, 'error', '只有正式学生有零件图鉴'); end if;
  return jsonb_build_object('ok', true, 'level', s.level, 'defs', public.parts_defs(),
    'eligible', to_jsonb(public.part_eligible_internal(s.id)),
    'have', coalesce((select jsonb_object_agg(part, jsonb_build_object('n', n, 'card', card_at)) from public.student_parts where student_id = s.id), '{}'::jsonb),
    'sets', coalesce((select jsonb_object_agg(lv, at) from public.part_sets where student_id = s.id), '{}'::jsonb),
    'today', (select count(*) from public.part_drops where student_id = s.id and day = public.today_myt() and src not in ('teacher', 'recycle', 'gift', 'test')),
    'unseen', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'part', part, 'rare', rare, 'src', src) order by id) from public.part_drops where student_id = s.id and not seen), '[]'::jsonb));
end $$;


ALTER FUNCTION public.part_view() OWNER TO postgres;

--
-- Name: parts_defs(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_defs() RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select '[
  {"id":"led","set":"L1","ic":"💡","nm":"LED","en":"LED","r":1,"w":{"L1":1,"快车道":1},"d":"通电就会亮的小灯。长脚接 +，一定要串一颗电阻。","pins":"2 支脚：长脚 +、短脚 −","proj":"开学：马上让它亮起来"},
  {"id":"resistor","set":"L1","ic":"〰️","nm":"电阻","en":"Resistor","r":1,"w":{"L1":1,"快车道":1},"d":"限制电流，保护 LED 不烧掉。看色环就知道几欧姆。","pins":"2 支脚，没有正负","proj":"每一个 LED 作品"},
  {"id":"button","set":"L1","ic":"🔘","nm":"按钮","en":"Button","r":1,"w":{"L1":3,"快车道":2},"d":"按下去接通、放开断开。用 INPUT_PULLUP 就不用另外接电阻。","pins":"4 支脚（对角两两相通）","proj":"房门状态牌"},
  {"id":"buzzer","set":"L1","ic":"🔊","nm":"蜂鸣器","en":"Buzzer","r":1,"w":{"L1":6,"快车道":4},"d":"会发出声音。有源的给电就响，无源的用 tone() 唱音调。","pins":"2 支脚：+ 和 −","proj":"刷牙计时灯"},
  {"id":"rgb","set":"L1","ic":"🌈","nm":"RGB LED","en":"RGB LED","r":2,"w":{"L1":9,"快车道":5},"d":"一颗灯里有红、绿、蓝三颗，用 PWM 调亮度就能混出各种颜色。","pins":"4 支脚：R、G、B + 共阴（GND）","proj":"RGB 混色 + 呼吸小夜灯"},
  {"id":"pot","set":"L1","ic":"🎛️","nm":"旋钮（电位器）","en":"Potentiometer","r":1,"w":{"L1":10,"快车道":5},"d":"转一转，中间脚的电压就跟着变，analogRead 读到 0–1023。","pins":"3 支脚：5V、信号（中间）、GND","proj":"电子宠物"},
  {"id":"reed","set":"L1","ic":"🧲","nm":"磁簧开关","en":"Reed switch","r":2,"w":{"L1":13,"快车道":2},"d":"磁铁靠近就接通，用来知道门、抽屉有没有被打开。","pins":"2 支脚，当作开关接","proj":"抽屉防偷警报器"},
  {"id":"battery","set":"L1","ic":"🔋","nm":"电池盒","en":"Battery box","r":1,"w":{"L1":19,"快车道":18},"d":"让作品离开电脑也能跑。电压要对，正负极不要接反。","pins":"红线 +、黑线 −","proj":"书包安全闪灯"},
  {"id":"ldr","set":"L1","ic":"🌗","nm":"光敏电阻","en":"Light sensor (LDR)","r":2,"w":{"L1":23,"快车道":3},"d":"越亮电阻越小。配一颗电阻做分压，就能用 analogRead 读亮度。","pins":"2 支脚，没有正负","proj":"床头自动夜灯"},
  {"id":"uno","set":"L1","ic":"🟦","nm":"Arduino UNO","en":"Arduino UNO","r":3,"w":{"L1":1,"快车道":1},"d":"整个课程的大脑：读传感器、跑你的程序、控制输出。","pins":"D0–D13（~ 有 PWM）、A0–A5、5V、3.3V、GND","proj":"每一个作品"},
  {"id":"pir","set":"L2","ic":"👀","nm":"PIR 人体红外","en":"PIR motion sensor","r":1,"w":{"L2":2,"快车道":5},"d":"侦测有没有人在动，有人 → OUT 变 HIGH。","pins":"3 支脚：VCC、OUT、GND","proj":"厕所占用指示灯"},
  {"id":"ultra","set":"L2","ic":"🦇","nm":"超声波","en":"Ultrasonic sensor","r":1,"w":{"L2":4,"快车道":6},"d":"像蝙蝠一样发声波、听回音，算出距离（公分）。","pins":"4 支脚：VCC、Trig、Echo、GND","proj":"书包防偷器、停车定位器"},
  {"id":"lcd","set":"L2","ic":"📟","nm":"I2C LCD","en":"I2C LCD","r":2,"w":{"L2":6,"快车道":7},"d":"16×2 字的屏幕，I2C 只要 2 条信号线就能显示文字。","pins":"4 支脚：GND、VCC、SDA、SCL","proj":"电子宠物：LCD 显示状态"},
  {"id":"oled","set":"L2","ic":"🖥️","nm":"OLED","en":"OLED","r":2,"w":{"L2":8,"快车道":28},"d":"很清楚的小屏幕，可以画图、画表情，也是 I2C。","pins":"4 支脚：GND、VCC、SCL、SDA","proj":"电子宠物换上 OLED"},
  {"id":"servo","set":"L2","ic":"🦾","nm":"舵机","en":"Servo","r":1,"w":{"L2":9,"快车道":10},"d":"可以转到指定角度（0–180°），用来开盖、扫描、推东西。","pins":"3 条线：棕 GND、红 5V、橙 信号","proj":"自动开盖垃圾桶"},
  {"id":"dht11","set":"L2","ic":"🌡️","nm":"DHT11 温湿度","en":"DHT11","r":1,"w":{"L2":13,"快车道":8},"d":"一次读到温度和湿度。读太快会失败，大约 2 秒读一次。","pins":"3 支脚：VCC、DATA、GND","proj":"衣柜发霉警报器"},
  {"id":"sound","set":"L2","ic":"🎤","nm":"声音传感器","en":"Sound sensor","r":1,"w":{"L2":16,"快车道":14},"d":"听到大声就有反应，可以读有没有（数字），也可以读多大声（模拟）。","pins":"VCC、GND、DO（数字）/ AO（模拟）","proj":"拍手开关"},
  {"id":"ws2812","set":"L2","ic":"✨","nm":"WS2812 灯条","en":"WS2812 LED strip","r":3,"w":{"L2":18,"快车道":14},"d":"每一颗灯都可以单独设颜色，一条信号线就串起整条。","pins":"3 条线：5V、DIN、GND","proj":"教室音量灯"},
  {"id":"vibe","set":"L2","ic":"📳","nm":"震动传感器","en":"Vibration sensor","r":1,"w":{"L2":21,"快车道":13},"d":"被摇到、敲到就输出信号，用来知道机器还在不在动。","pins":"3 支脚：VCC、GND、DO","proj":"洗衣机洗好通知"},
  {"id":"soil","set":"L2","ic":"🌱","nm":"土壤湿度","en":"Soil moisture","r":1,"w":{"L2":23,"快车道":12},"d":"插进土里量湿度。每颗数值方向不一样，先测干、湿两个数。","pins":"VCC、GND、AO","proj":"浇花提醒器"},
  {"id":"rain","set":"L2","ic":"🌧️","nm":"雨滴传感器","en":"Rain sensor","r":1,"w":{"L2":26,"快车道":15},"d":"板子被水滴到就有反应，用来知道下雨了没。","pins":"VCC、GND、DO / AO","proj":"下雨收衣提醒器"},
  {"id":"psu","set":"L2","ic":"🔌","nm":"面包板电源模块","en":"Breadboard power module","r":2,"w":{"L2":29,"快车道":17},"d":"零件一多，Arduino 的 5V 不够力，就用它另外供电。GND 要接在一起。","pins":"插在面包板电源轨，输出 5V / 3.3V","proj":"五个零件共存"},
  {"id":"meter","set":"L3","ic":"🧮","nm":"万用表","en":"Multimeter","r":2,"w":{"L3":7,"快车道":24},"d":"量电压、电阻、通不通。找故障最好的帮手。","pins":"黑笔插 COM，红笔插 VΩ","proj":"万用表入门 + 欧姆定律"},
  {"id":"fsr","set":"L3","ic":"🪑","nm":"压力垫","en":"Pressure pad","r":1,"w":{"L3":10,"快车道":21},"d":"坐上去、压下去就接通，可以知道有人坐着。","pins":"2 条线，当开关或分压接","proj":"久坐提醒器"},
  {"id":"mosfet","set":"L3","ic":"⚡","nm":"晶体管 / MOSFET","en":"Transistor / MOSFET","r":1,"w":{"L3":13,"快车道":25},"d":"用 Arduino 的小电流，去开关风扇、马达这些大电流的东西。","pins":"3 支脚：G（控制）、D、S","proj":"鞋柜自动除臭机"},
  {"id":"keypad","set":"L3","ic":"🔢","nm":"矩阵键盘","en":"Matrix keypad","r":1,"w":{"L3":19,"快车道":28},"d":"4×4 按键只用 8 条线，扫描行和列就知道按了哪一颗。","pins":"8 条线：4 行 + 4 列","proj":"密码保险盒"},
  {"id":"rtc","set":"L3","ic":"⏰","nm":"DS3231 时钟模块","en":"DS3231 RTC","r":2,"w":{"L3":23,"快车道":31},"d":"断电也会继续走的时钟（有小电池），知道现在几点几分。","pins":"VCC、GND、SDA、SCL（I2C）","proj":"考试倒数牌"},
  {"id":"hx711","set":"L3","ic":"⚖️","nm":"HX711 + 称重传感器","en":"HX711 + load cell","r":2,"w":{"L3":24,"快车道":33},"d":"把称重传感器很小的信号放大，读出重量。用之前要先校准。","pins":"HX711：VCC、GND、DT、SCK","proj":"自学能力周"},
  {"id":"perf","set":"L3","ic":"🟫","nm":"洞洞板","en":"Perfboard","r":1,"w":{"L3":28,"快车道":32},"d":"把面包板上的电路焊死，作品就不会一碰就松掉。","pins":"一格一格的孔，自己用锡和线连","proj":"焊接实作：作品永久化"},
  {"id":"iron","set":"L3","ic":"🔥","nm":"电烙铁","en":"Soldering iron","r":3,"w":{"L3":28,"快车道":32},"d":"加热熔锡把零件焊上去。头很烫，用完一定放回架子。","pins":"（工具，没有脚 😎）","proj":"洞洞板焊接入门"},
  {"id":"esp32","set":"L4","ic":"📶","nm":"ESP32","en":"ESP32","r":2,"w":{"L4":1},"d":"会上网的大脑：有 WiFi、蓝牙，比 UNO 快很多。","pins":"3.3V 逻辑！开 WiFi 时 ADC2 不能用，模拟输入用 ADC1","proj":"欢迎来到 ESP32"},
  {"id":"relay","set":"L4","ic":"🔀","nm":"继电器","en":"Relay","r":1,"w":{"L4":5},"d":"用小信号控制一个真正的开关，可以开关家里的电器（一定要注意用电安全）。","pins":"控制端：VCC、GND、IN；开关端：COM、NO、NC","proj":"床头夜灯 2.0"},
  {"id":"irrx","set":"L4","ic":"📡","nm":"IR 接收器","en":"IR receiver","r":1,"w":{"L4":9},"d":"收遥控器发出的红外线，解码出按的是哪一颗键。","pins":"3 支脚：OUT、GND、VCC","proj":"偷学遥控器"},
  {"id":"irtx","set":"L4","ic":"🔦","nm":"IR 发射器","en":"IR transmitter","r":1,"w":{"L4":10},"d":"发出红外线，假装自己是遥控器。","pins":"2 支脚，要串电阻（或用晶体管推）","proj":"手机万能遥控"},
  {"id":"ds18b20","set":"L4","ic":"🌡️","nm":"DS18B20 防水温度","en":"DS18B20 waterproof temp","r":1,"w":{"L4":19},"d":"防水的温度探头，-55 到 125°C，一条线可以串很多颗。","pins":"3 条线：VCC、DATA、GND；DATA 要一颗 4.7kΩ 上拉","proj":"煮水提醒器、鱼缸水质监测器"},
  {"id":"cam","set":"L4","ic":"📸","nm":"ESP32-CAM","en":"ESP32-CAM","r":3,"w":{"L4":24},"d":"会拍照的 ESP32，可以把照片传到 Telegram。拍照要注意隐私。","pins":"5V 供电，用 USB 转 TTL 烧录","proj":"门铃升级：加上相机"},
  {"id":"ph","set":"L4","ic":"🧪","nm":"pH 传感器","en":"pH sensor","r":2,"w":{"L4":28},"d":"量水是酸还是碱（0–14）。用之前要用缓冲液校准。","pins":"模块：VCC、GND、PO（模拟输出）","proj":"鱼缸水质监测器"},
  {"id":"mq2","set":"L4","ic":"💨","nm":"MQ-6 瓦斯传感器","en":"MQ-6 gas sensor","r":2,"w":{"L4":30},"d":"闻到瓦斯、烟，数值就变高。要先预热几分钟才准。","pins":"VCC、GND、AO / DO","proj":"厨房瓦斯守护者"},
  {"id":"mqtt","set":"L5","ic":"📨","nm":"MQTT 讯息","en":"MQTT message","r":1,"w":{"L5":3},"d":"物联网的「群组聊天」：设备 publish 到主题，订阅的人全部收到。","pins":"（概念卡）topic、broker、publish / subscribe","proj":"ESP32 第一次 publish"},
  {"id":"nodered","set":"L5","ic":"🧩","nm":"Node-RED","en":"Node-RED","r":2,"w":{"L5":5},"d":"用拉线的方式做流程：收数据、加工、做看板、自动化。","pins":"（概念卡）inject → function → debug","proj":"第一个作品：网页看板"},
  {"id":"feeder","set":"L5","ic":"🍽️","nm":"喂食器机构","en":"Feeder mechanism","r":1,"w":{"L5":13},"d":"让舵机真的推出饲料的机构。卡住了怎么办，也要想好。","pins":"舵机 3 条线 + 你自己设计的机构","proj":"旗舰：宠物自动喂食器"},
  {"id":"rfid","set":"L5","ic":"💳","nm":"RFID 读卡器","en":"RFID reader","r":2,"w":{"L5":18},"d":"卡片靠近就读到卡号，用来签到、开门。","pins":"RC522：SDA、SCK、MOSI、MISO、RST、3.3V、GND","proj":"签到系统"},
  {"id":"pump","set":"L5","ic":"💧","nm":"水泵","en":"Water pump","r":1,"w":{"L5":25},"d":"抽水浇花。要用继电器或 MOSFET 控制，不能直接接在脚位上。","pins":"2 条线 + 外部供电","proj":"自动浇花 2.0"},
  {"id":"panel","set":"L5","ic":"🎛️","nm":"控制面板","en":"Control panel","r":3,"w":{"L5":32},"d":"一个画面看全屋、按一下控制全屋。五年学的全部合在一起。","pins":"（概念卡）Node-RED Dashboard + MQTT","proj":"全屋控制面板"}
  ]'::jsonb;
$$;


ALTER FUNCTION public.parts_defs() OWNER TO postgres;

--
-- Name: parts_trg_battle(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_trg_battle() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r record;
begin
  begin
    if not old.won and new.won then
      for r in select student_id from public.battle_players where battle_id = new.id loop
        perform public.part_drop_internal(r.student_id, true, 'boss');
      end loop;
    end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.parts_trg_battle() OWNER TO postgres;

--
-- Name: parts_trg_chal(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_trg_chal() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if not old.done and new.done and new.student_id is not null then
      perform public.part_drop_internal(new.student_id, new.xp >= 1, new.kind);
    end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.parts_trg_chal() OWNER TO postgres;

--
-- Name: parts_trg_daily(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_trg_daily() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if old.done_at is null and new.done_at is not null and new.score is not null and new.score >= jsonb_array_length(new.qs) then
      perform public.part_drop_internal(new.student_id, false, 'daily');
    end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.parts_trg_daily() OWNER TO postgres;

--
-- Name: parts_trg_game(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_trg_game() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if new.student_id is not null and new.boss_day is distinct from old.boss_day then
      perform public.part_drop_internal(new.student_id, false, 'game');
    end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.parts_trg_game() OWNER TO postgres;

--
-- Name: parts_trg_progress(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.parts_trg_progress() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if public.complete_rank(new.complete) > public.complete_rank(coalesce(case when tg_op = 'UPDATE' then old.complete end, '')) then
      perform public.part_drop_internal(new.student_id, false, 'check');
    end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.parts_trg_progress() OWNER TO postgres;

--
-- Name: pending_log_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pending_log_internal(p_id uuid, p_msg text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.pet_pending p set log = (
    select coalesce(jsonb_agg(x.e order by x.i), '[]'::jsonb)
    from jsonb_array_elements(jsonb_build_array(jsonb_build_object('t', public.now_myt_text(), 'msg', p_msg)) || p.log) with ordinality x(e, i)
    where x.i <= 30)
  where p.id = p_id;
$$;


ALTER FUNCTION public.pending_log_internal(p_id uuid, p_msg text) OWNER TO postgres;

--
-- Name: pending_text(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pending_text(r integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case r when 1 then '基础 待检查' when 2 then '挑战1 待检查' when 3 then '挑战2 待检查' else '' end
$$;


ALTER FUNCTION public.pending_text(r integer) OWNER TO postgres;

--
-- Name: period_of(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.period_of(p_level text, p_week text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$ select '全年'::text $$;


ALTER FUNCTION public.period_of(p_level text, p_week text) OWNER TO postgres;

--
-- Name: pet_adopt(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_adopt(p_species text, p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  p public.pets;
  pend public.pet_pending;
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 12);
  total int;
  e jsonb;
  it text;
begin
  select * into me from public.me_player();
  if me.o_kind is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  if (public.my_pet_row()).id is not null then
    return jsonb_build_object('ok', false, 'error', '你已经有宠物了。');
  end if;
  if p_species not in ('dog', 'cat', 'rabbit', 'robot', 'mechdog', 'tank', 'drone', 'mecha') then
    return jsonb_build_object('ok', false, 'error', '没有这种宠物');
  end if;
  if nm = '' then return jsonb_build_object('ok', false, 'error', '帮它取一个名字吧！'); end if;
  select coalesce(sum(stars), 0) into total from public.game_stars
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  insert into public.pets (student_id, demo_member_id, species, name, hp, bones, xp)
  values (me.o_student, me.o_demo, p_species, nm, 100, total * 10, total) returning * into p;
  perform public.pet_log_internal(p.id, '🐾 领养了 ' || nm || '！'
          || case when total > 0 then '之前拿的 ' || total || ' 颗星换成 ' || total * 10 || ' ⚡ 送你' else '' end);
  select * into pend from public.pet_pending
   where (me.o_student is not null and student_id = me.o_student) or (me.o_demo is not null and demo_member_id = me.o_demo);
  if pend.id is not null then
    perform public.pet_merge_pending_internal(p.id, pend.id);
  end if;
  perform public.pet_grow_internal(p.id, 0);
  select * into p from public.pets where id = p.id;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $$;


ALTER FUNCTION public.pet_adopt(p_species text, p_name text) OWNER TO postgres;

--
-- Name: pet_boss(text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_boss(p_game text, p_ok boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me record;
  p public.pets;
  g public.games;
  k text;
  today text := public.today_myt()::text;
  msg text;
begin
  select * into me from public.me_player();
  if me.o_kind is null then return jsonb_build_object('ok', false, 'error', '要先登入'); end if;
  if not public.game_enabled_for(me.o_class, p_game) then
    return jsonb_build_object('ok', false, 'error', '这个游戏没有开放给你们班');
  end if;
  p := public.my_pet_row();
  if p.id is null then return jsonb_build_object('ok', true, 'msg', '', 'pet', null); end if;
  perform public.pet_tick_internal(p.id);
  p := public.my_pet_row();
  k := 'pev:' || p.id;
  if (select count(*) from private.login_failures where name_key = k and at > now() - interval '10 minutes') >= 12 then
    return jsonb_build_object('ok', false, 'error', '太快了');
  end if;
  insert into private.login_failures (name_key) values (k);
  select * into g from public.games where id = p_game;
  if p_ok then
    update public.pets set stats = stats || jsonb_build_object('boss_win', coalesce((stats->>'boss_win')::int, 0) + 1) where id = p.id;
    if p.hospital then
      update public.pets set hospital = false, hp = 30, boss_day = boss_day || jsonb_build_object(p_game, today),
             stats = stats || jsonb_build_object('rescued', coalesce((stats->>'rescued')::int, 0) + 1) where id = p.id;
      msg := '🏠 过了《' || g.title || '》的 Boss，把 ' || p.name || ' 从医院接回家了！';
    elsif p.boss_day->>p_game = today then
      msg := '🏆 又过了《' || g.title || '》的 Boss（今天这个游戏已经加过健康了）';
    else
      update public.pets set boss_day = boss_day || jsonb_build_object(p_game, today), hp = least(100, hp + 10) where id = p.id;
      msg := case when p.hp < 100 then '🏆 过了《' || g.title || '》的 Boss，' || p.name || ' +10% 健康'
                  else '🏆 过了《' || g.title || '》的 Boss，' || p.name || ' 健康满满！' end;
    end if;
  else
    update public.pets set stats = stats || jsonb_build_object('boss_lose', coalesce((stats->>'boss_lose')::int, 0) + 1) where id = p.id;
    if p.hospital then
      msg := '💔 《' || g.title || '》的 Boss 没过，' || p.name || ' 还在医院等你';
    elsif p.hp <= 10 then
      update public.pets set hp = 0, hospital = true where id = p.id;
      msg := '🏥 《' || g.title || '》的 Boss 没过，' || p.name || ' 累倒住院了！再过任何一个 Boss 关就能接它回家';
    else
      update public.pets set hp = hp - 10 where id = p.id;
      msg := '💔 《' || g.title || '》的 Boss 没过，' || p.name || ' −10% 健康';
    end if;
  end if;
  perform public.pet_log_internal(p.id, msg);
  p := public.my_pet_row();
  return jsonb_build_object('ok', true, 'msg', msg, 'pet', public.pet_brief(p));
end $$;


ALTER FUNCTION public.pet_boss(p_game text, p_ok boolean) OWNER TO postgres;

--
-- Name: pet_brief(public.pets); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_brief(p public.pets) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select case when p.id is null then null else
    jsonb_build_object('id', p.id, 'species', p.species, 'name', p.name, 'hp', p.hp, 'hospital', p.hospital,
      'xp', p.xp, 'bones', p.bones, 'stage', public.pet_stage(p.xp), 'wear', p.wear, 'max_hp', 100,
      'bond_lv', public.bond_lv(p.bond)) end;
$$;


ALTER FUNCTION public.pet_brief(p public.pets) OWNER TO postgres;

--
-- Name: pet_buy(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_buy(p_item text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
end $$;


ALTER FUNCTION public.pet_buy(p_item text) OWNER TO postgres;

--
-- Name: pet_discharge_internal(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_discharge_internal(p_student uuid, p_demo uuid, p_why text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p public.pets;
begin
  select * into p from public.pets where (p_student is not null and student_id = p_student) or (p_demo is not null and demo_member_id = p_demo);
  if p.id is null or not p.hospital then return; end if;
  update public.pets set hospital = false, hp = 30, hp_day = public.today_myt(),
         stats = stats || jsonb_build_object('rescued', coalesce((stats->>'rescued')::int, 0) + 1) where id = p.id;
  perform public.pet_log_internal(p.id, '🏠 ' || coalesce(p_why, '做完功课') || '，把 ' || p.name || ' 从医院接回家了！');
end $$;


ALTER FUNCTION public.pet_discharge_internal(p_student uuid, p_demo uuid, p_why text) OWNER TO postgres;

--
-- Name: pet_give_internal(uuid, uuid, text, integer, integer, integer, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_give_internal(p_student uuid, p_demo uuid, p_msg text, p_bones integer, p_xp integer, p_hearts integer, p_item text, p_teacher boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets;
  pend public.pet_pending;
  msg text := p_msg;
begin
  select * into p from public.pets
   where (p_student is not null and student_id = p_student) or (p_demo is not null and demo_member_id = p_demo);
  if p.id is not null then
    perform public.pet_tick_internal(p.id);
    select * into p from public.pets where id = p.id;
    if p_item is not null and p_item <> '' then
      if p_item = any(p.owned) then return ''; end if;
      perform public.pet_take_item_internal(p.id, p_item);
    end if;
    update public.pets set xp = xp + coalesce(p_xp, 0), bones = bones + coalesce(p_bones, 0),
           stats = case when p_teacher and coalesce(p_bones, 0) > 0
                        then stats || jsonb_build_object('rewarded', coalesce((stats->>'rewarded')::int, 0) + p_bones) else stats end
     where id = p.id;
    if coalesce(p_hearts, 0) > 0 then
      if p.hospital then
        update public.pets set hospital = false, hp = 30 where id = p.id;
        msg := msg || '（把 ' || p.name || ' 从医院接回家了！）';
      else
        update public.pets set hp = least(100, hp + p_hearts * 10) where id = p.id;   -- 1 颗心 = 10%
      end if;
    end if;
    perform public.pet_log_internal(p.id, msg);
    perform public.pet_grow_internal(p.id, p.xp);
    return 'pet';
  end if;
  select * into pend from public.pet_pending
   where (p_student is not null and student_id = p_student) or (p_demo is not null and demo_member_id = p_demo);
  if pend.id is null then
    insert into public.pet_pending (student_id, demo_member_id) values (p_student, p_demo) returning * into pend;
  end if;
  if p_item is not null and p_item <> '' then
    if p_item = any(pend.items) then return ''; end if;
    update public.pet_pending set items = array_append(items, p_item) where id = pend.id;
  end if;
  update public.pet_pending set bones = bones + coalesce(p_bones, 0), xp = xp + coalesce(p_xp, 0),
         hearts = hearts + coalesce(p_hearts, 0),
         rewarded = rewarded + case when p_teacher then coalesce(p_bones, 0) else 0 end
   where id = pend.id;
  perform public.pending_log_internal(pend.id, msg);
  return 'pending';
end $$;


ALTER FUNCTION public.pet_give_internal(p_student uuid, p_demo uuid, p_msg text, p_bones integer, p_xp integer, p_hearts integer, p_item text, p_teacher boolean) OWNER TO postgres;

--
-- Name: pet_grow_internal(uuid, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_grow_internal(p_pet uuid, p_before integer) RETURNS void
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
    if st1 >= 4 and not ('helmet' = any(p.owned)) then
      update public.pets set owned = array_append(owned, 'helmet'), wear = wear || '{"hat":"helmet"}'::jsonb where id = p_pet;
      perform public.pet_log_internal(p_pet, '⛑️ 拿到工程师安全帽！');
    end if;
  end if;
end $$;


ALTER FUNCTION public.pet_grow_internal(p_pet uuid, p_before integer) OWNER TO postgres;

--
-- Name: pet_heal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_heal(p_pet uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.pets set hp = 100, hospital = false, hp_day = public.today_myt() where id = p_pet returning * into p;
  if p.id is null then return jsonb_build_object('ok', false, 'error', '这个学生还没有宠物'); end if;
  perform public.pet_log_internal(p.id, '👩‍🏫 老师把 ' || p.name || ' 治好了，健康满满');
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.pet_heal(p_pet uuid) OWNER TO postgres;

--
-- Name: pet_hp_internal(uuid, integer, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_hp_internal(p_student uuid, p_delta integer, p_msg text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p public.pets;
begin
  select * into p from public.pets where student_id = p_student;
  if p.id is null or p.hospital then return; end if;
  perform public.pet_tick_internal(p.id);
  select * into p from public.pets where id = p.id;
  if p.hospital then return; end if;
  update public.pets set hp = greatest(0, least(100, hp + p_delta)), hospital = (hp + p_delta) <= 0 where id = p.id;
  if p_msg is not null then perform public.pet_log_internal(p.id, p_msg); end if;
  if p.hp + p_delta <= 0 then perform public.pet_log_internal(p.id, '🏥 ' || p.name || ' 被打到住院了……过一个 Boss 关接它回家'); end if;
end $$;


ALTER FUNCTION public.pet_hp_internal(p_student uuid, p_delta integer, p_msg text) OWNER TO postgres;

--
-- Name: pet_is_bot(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_is_bot(p_species text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  select p_species in ('robot', 'mechdog', 'tank', 'drone', 'mecha');
$$;


ALTER FUNCTION public.pet_is_bot(p_species text) OWNER TO postgres;

--
-- Name: pet_item_price_set(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_item_price_set(p_id text, p_price integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.pet_items set price_set = p_price where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', '没有这个东西'); end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.pet_item_price_set(p_id text, p_price integer) OWNER TO postgres;

--
-- Name: pet_json(public.pets); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_json(p public.pets) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select case when p.id is null then null else
    jsonb_build_object('id', p.id, 'species', p.species, 'name', p.name, 'hp', p.hp, 'bones', p.bones, 'xp', p.xp,
      'owned', to_jsonb(p.owned), 'wear', p.wear, 'room', p.room, 'hospital', p.hospital, 'born', p.born,
      'log', p.log, 'stats', p.stats, 'stage', public.pet_stage(p.xp), 'max_hp', 100,
      'bond', p.bond, 'bond_lv', public.bond_lv(p.bond), 'badge_show', to_jsonb(p.badge_show)) end;
$$;


ALTER FUNCTION public.pet_json(p public.pets) OWNER TO postgres;

--
-- Name: pet_log_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_log_internal(p_pet uuid, p_msg text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.pets p set log = (
    select coalesce(jsonb_agg(x.e order by x.i), '[]'::jsonb)
    from jsonb_array_elements(jsonb_build_array(jsonb_build_object('t', public.now_myt_text(), 'msg', p_msg)) || p.log) with ordinality x(e, i)
    where x.i <= 30)
  where p.id = p_pet;
$$;


ALTER FUNCTION public.pet_log_internal(p_pet uuid, p_msg text) OWNER TO postgres;

--
-- Name: pet_merge_pending_internal(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_merge_pending_internal(p_pet uuid, p_pending uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  pend public.pet_pending;
  e jsonb;
  it text;
begin
  select * into pend from public.pet_pending where id = p_pending;
  if pend.id is null then return; end if;
  for e in select x from jsonb_array_elements(pend.log) with ordinality a(x, i) order by i desc loop
    perform public.pet_log_internal(p_pet, e->>'msg');
  end loop;
  if pend.bones > 0 then
    update public.pets set bones = bones + pend.bones,
           stats = stats || jsonb_build_object('rewarded', coalesce((stats->>'rewarded')::int, 0) + pend.rewarded)
     where id = p_pet;
    perform public.pet_log_internal(p_pet, '🎁 之前存着的 ' || pend.bones || ' ⚡ 全部给你！');
  end if;
  if pend.xp > 0 then update public.pets set xp = xp + pend.xp where id = p_pet; end if;
  if pend.hearts > 0 then update public.pets set hp = least(100, hp + pend.hearts * 10) where id = p_pet; end if;
  foreach it in array pend.items loop
    perform public.pet_take_item_internal(p_pet, it);
  end loop;
  if cardinality(pend.items) > 0 then
    perform public.pet_log_internal(p_pet, '🏅 之前拿到的专属装扮已经帮你穿上！');
  end if;
  delete from public.pet_pending where id = p_pending;
end $$;


ALTER FUNCTION public.pet_merge_pending_internal(p_pet uuid, p_pending uuid) OWNER TO postgres;

--
-- Name: pet_items; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.pet_items (
    id text NOT NULL,
    sort integer NOT NULL,
    fam text,
    slot text NOT NULL,
    nm text NOT NULL,
    ic text NOT NULL,
    price integer DEFAULT 0 NOT NULL,
    hp integer,
    stage integer,
    earn text,
    season text,
    tip text,
    price_set integer,
    nm_en text,
    tip_en text,
    CONSTRAINT pet_items_earn_check CHECK ((earn = ANY (ARRAY['takehome'::text, 'teacher'::text, 'badge'::text, 'parts'::text]))),
    CONSTRAINT pet_items_fam_check CHECK ((fam = ANY (ARRAY['pet'::text, 'bot'::text]))),
    CONSTRAINT pet_items_price_set_check CHECK (((price_set IS NULL) OR ((price_set >= 0) AND (price_set <= 99999)))),
    CONSTRAINT pet_items_slot_check CHECK ((slot = ANY (ARRAY['food'::text, 'hat'::text, 'neck'::text, 'face'::text, 'toy'::text, 'back'::text, 'paper'::text, 'wall'::text, 'furn'::text, 'bed'::text, 'rug'::text])))
);


ALTER TABLE public.pet_items OWNER TO postgres;

--
-- Name: pet_price(public.pet_items); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_price(it public.pet_items) RETURNS integer
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare base int := coalesce(it.price_set, it.price); s jsonb := public.pet_sale_info();
begin
  if s is null or (it.slot = 'food' and not (s->>'food')::boolean) then return base; end if;
  return round(base * (100 - (s->>'pct')::int) / 100.0);
end $$;


ALTER FUNCTION public.pet_price(it public.pet_items) OWNER TO postgres;

--
-- Name: pet_rename(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_rename(p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets := public.my_pet_row();
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 12);
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if nm = '' then return jsonb_build_object('ok', false, 'error', '名字不能空白。'); end if;
  perform public.pet_log_internal(p.id, '✏️ 改名：' || p.name || ' → ' || nm);
  update public.pets set name = nm where id = p.id returning * into p;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $$;


ALTER FUNCTION public.pet_rename(p_name text) OWNER TO postgres;

--
-- Name: pet_reward(uuid, uuid[], integer, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  s public.students;
  it public.pet_items;
  reason text := left(btrim(coalesce(p_reason, '')), 40);
  given text[] := '{}';
  pend text[] := '{}';
  r1 text;
  r2 text;
  got_item boolean;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null or c.demo then return jsonb_build_object('ok', false, 'error', '先选一个正式的班（体验班不用奖励）'); end if;
  if p_item is not null and p_item <> '' then
    select * into it from public.pet_items where id = p_item and earn = 'teacher';
    if it.id is null then return jsonb_build_object('ok', false, 'error', '这个装扮不能由老师颁发'); end if;
  end if;
  if p_bones is null or p_bones < 0 or p_bones > 500 or (p_bones = 0 and it.id is null) then
    return jsonb_build_object('ok', false, 'error', '能量要 1 到 500 点（或者选一个专属装扮）');
  end if;
  for s in select * from public.students where id = any(coalesce(p_students, '{}')) and class_id = p_class order by name loop
    r1 := ''; got_item := false;
    if p_bones > 0 then
      r1 := public.pet_give_internal(s.id, null, '👩‍🏫 老师奖励 +' || p_bones || ' ⚡' || case when reason <> '' then '：' || reason else '' end,
                                     p_bones, 0, 0, null, true);
    end if;
    if it.id is not null then
      r2 := public.pet_give_internal(s.id, null, '🏅 拿到专属装扮「' || it.nm || '」' || case when reason <> '' then '：' || reason else '' end,
                                     0, 0, 0, it.id, false);
      got_item := r2 <> '';
      if r1 = '' then r1 := r2; end if;
    end if;
    if exists (select 1 from public.pets where student_id = s.id) then given := array_append(given, s.name);
    else pend := array_append(pend, s.name); end if;
    insert into public.reward_log (class_id, level, student_id, name, bones, item, reason)
    values (c.id, c.level, s.id, s.name, p_bones, case when got_item then it.id else '' end, reason);
  end loop;
  if cardinality(given) + cardinality(pend) = 0 then return jsonb_build_object('ok', false, 'error', '先选要奖励的学生'); end if;
  return jsonb_build_object('ok', true, 'given', to_jsonb(given), 'pending', to_jsonb(pend), 'bones', p_bones);
end $$;


ALTER FUNCTION public.pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text) OWNER TO postgres;

--
-- Name: pet_room(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_room(p_room jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets := public.my_pet_row();
  e jsonb;
  out_room jsonb := '[]'::jsonb;
  seen text[] := '{}';
  iid text;
  x int;
  y int;
  n int := 0;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if jsonb_typeof(p_room) <> 'array' then return jsonb_build_object('ok', false, 'error', '房间资料不对'); end if;
  for e in select value from jsonb_array_elements(p_room) loop
    exit when n >= 40;
    continue when jsonb_typeof(e) <> 'object';
    iid := e->>'id';
    continue when iid is null or iid = any(seen) or not (iid = any(p.owned))
              or not exists (select 1 from public.pet_items where id = iid and slot in ('wall', 'furn', 'bed', 'rug'));
    begin
      x := round((e->>'x')::numeric); y := round((e->>'y')::numeric);
    exception when others then x := 0; y := 0;
    end;
    seen := array_append(seen, iid);
    out_room := out_room || jsonb_build_array(jsonb_build_object('id', iid, 'x', greatest(-800, least(800, coalesce(x, 0))),
                                                                 'y', greatest(-400, least(400, coalesce(y, 0)))));
    n := n + 1;
  end loop;
  update public.pets set room = out_room where id = p.id returning * into p;
  return jsonb_build_object('ok', true, 'pet', public.pet_json(p));
end $$;


ALTER FUNCTION public.pet_room(p_room jsonb) OWNER TO postgres;

--
-- Name: pet_room_spot(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_room_spot(p_room jsonb, p_slot text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  with sp as (select case p_slot
      when 'wall' then array[0, 130, -130, 260, -260, 65, -65, 195, -195]
      when 'furn' then array[0, 180, 360, 520, 90, 270, 450]
      when 'bed'  then array[0, -180, -360, -520, -90, -270]
      when 'rug'  then array[0, -150, 150, -75, 75]
      else array[0] end as a),
  n as (select count(*)::int as c from jsonb_array_elements(coalesce(p_room, '[]'::jsonb)) r
        join public.pet_items i on i.id = r->>'id' where i.slot = p_slot)
  select sp.a[(n.c % array_length(sp.a, 1)) + 1] from sp, n;
$$;


ALTER FUNCTION public.pet_room_spot(p_room jsonb, p_slot text) OWNER TO postgres;

--
-- Name: pet_sale_info(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_sale_info() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when s.pct > 0 and (s.until is null or s.until >= public.today_myt())
              then jsonb_build_object('pct', s.pct, 'until', s.until, 'food', s.food) else null end
    from public.pet_sale s where id = 1;
$$;


ALTER FUNCTION public.pet_sale_info() OWNER TO postgres;

--
-- Name: pet_sale_set(integer, date, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_sale_set(p_pct integer, p_until date, p_food boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.pet_sale set pct = greatest(0, least(90, coalesce(p_pct, 0))), until = p_until, food = coalesce(p_food, false) where id = 1;
  return jsonb_build_object('ok', true, 'sale', public.pet_sale_info());
end $$;


ALTER FUNCTION public.pet_sale_set(p_pct integer, p_until date, p_food boolean) OWNER TO postgres;

--
-- Name: pet_season_set(text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_season_set(p_key text, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  cur text[] := public.pet_seasons_on();
  nxt text[];
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if not exists (select 1 from jsonb_array_elements(public.pet_seasons_all()) x where x->>0 = p_key) then raise exception '没有这个节日'; end if;
  if p_on then cur := array_append(array_remove(cur, p_key), p_key); else cur := array_remove(cur, p_key); end if;
  select coalesce(array_agg(x->>0 order by i), '{}') into nxt
    from jsonb_array_elements(public.pet_seasons_all()) with ordinality a(x, i) where x->>0 = any(cur);
  insert into public.app_settings (key, value) values ('pet_seasons', to_jsonb(nxt))
  on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'seasons_on', to_jsonb(nxt));
end $$;


ALTER FUNCTION public.pet_season_set(p_key text, p_on boolean) OWNER TO postgres;

--
-- Name: pet_seasons_all(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_seasons_all() RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select '[["cny","🧧 农历新年"],["raya","🪁 开斋节 Hari Raya"],["deepavali","🪔 屠妖节 Deepavali"],["xmas","🎄 圣诞节"]]'::jsonb;
$$;


ALTER FUNCTION public.pet_seasons_all() OWNER TO postgres;

--
-- Name: pet_seasons_on(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_seasons_on() RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select array(select jsonb_array_elements_text(value)) from public.app_settings where key = 'pet_seasons'), '{}');
$$;


ALTER FUNCTION public.pet_seasons_on() OWNER TO postgres;

--
-- Name: pet_stage(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_stage(p_xp integer) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when p_xp >= 100 then 4 when p_xp >= 60 then 3 when p_xp >= 30 then 2 when p_xp >= 10 then 1 else 0 end;
$$;


ALTER FUNCTION public.pet_stage(p_xp integer) OWNER TO postgres;

--
-- Name: pet_stage_name(text, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_stage_name(p_species text, i integer) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when public.pet_is_bot(p_species)
    then (array['零件包', '原型机', '测试版', '量产版', '终极型'])[i + 1]
    else (array['宝宝', '小朋友', '少年', '大人', 'IoT 工程师'])[i + 1] end;
$$;


ALTER FUNCTION public.pet_stage_name(p_species text, i integer) OWNER TO postgres;

--
-- Name: pet_take_item_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_take_item_internal(p_pet uuid, p_item text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
end $$;


ALTER FUNCTION public.pet_take_item_internal(p_pet uuid, p_item text) OWNER TO postgres;

--
-- Name: pet_test(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_test(p_student uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p public.pets;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into p from public.pets where student_id = p_student;
  if p.id is null then return jsonb_build_object('ok', false, 'error', '这个学生还没有领养宠物'); end if;
  if p_action = 'hosp' then update public.pets set hp = 0, hospital = true where id = p.id;
  elsif p_action = 'hp30' then update public.pets set hp = 30, hospital = false where id = p.id;
  elsif p_action = 'hp100' then update public.pets set hp = 100, hospital = false where id = p.id;
  elsif p_action = 'day' then update public.pets set hp_day = hp_day - 1 where id = p.id; perform public.pet_tick_internal(p.id);
  elsif p_action = 'bones' then update public.pets set bones = bones + 500 where id = p.id;
  else return jsonb_build_object('ok', false, 'error', '不认识的动作'); end if;
  if p_action <> 'day' then perform public.pet_log_internal(p.id, '🧪 老师测试：' || p_action); end if;
  select * into p from public.pets where id = p.id;
  return jsonb_build_object('ok', true, 'hp', p.hp, 'hospital', p.hospital, 'bones', p.bones, 'name', p.name);
end $$;


ALTER FUNCTION public.pet_test(p_student uuid, p_action text) OWNER TO postgres;

--
-- Name: pet_tick_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_tick_internal(p_pet uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p public.pets; d int;
begin
  select * into p from public.pets where id = p_pet for update;
  if p.id is null then return; end if;
  d := public.today_myt() - p.hp_day;
  if d <= 0 then return; end if;
  if p.hospital then update public.pets set hp_day = public.today_myt() where id = p.id; return; end if;
  update public.pets set hp = greatest(0, hp - 3 * d), hp_day = public.today_myt(),
         hospital = (hp - 3 * d) <= 0 where id = p.id;
  if p.hp - 3 * d <= 0 then perform public.pet_log_internal(p.id, '🏥 ' || p.name || ' 太久没吃东西，饿到住院了……过一个 Boss 关接它回家'); end if;
end $$;


ALTER FUNCTION public.pet_tick_internal(p_pet uuid) OWNER TO postgres;

--
-- Name: pet_wear(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.pet_wear(p_slot text, p_item text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  p public.pets := public.my_pet_row();
  it public.pet_items;
begin
  if p.id is null then return jsonb_build_object('ok', false, 'error', '先领养一只宠物。'); end if;
  if p_slot not in ('hat', 'neck', 'face', 'toy', 'back', 'paper') then return jsonb_build_object('ok', false, 'error', '位置不对'); end if;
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


ALTER FUNCTION public.pet_wear(p_slot text, p_item text) OWNER TO postgres;

--
-- Name: ping(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.ping() RETURNS text
    LANGUAGE sql STABLE
    AS $$ select 'ok'::text $$;


ALTER FUNCTION public.ping() OWNER TO postgres;

--
-- Name: plan_unfreeze(uuid, date); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.plan_unfreeze(p_class uuid, p_from date) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare k int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  delete from public.class_plan_hist where class_id = p_class and d >= p_from;
  get diagnostics k = row_count;
  return jsonb_build_object('ok', true, 'n', k);
end $$;


ALTER FUNCTION public.plan_unfreeze(p_class uuid, p_from date) OWNER TO postgres;

--
-- Name: practice_bank_import(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_bank_import(p_file jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare lv text; wk text; it jsonb; i int := 0; nb int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  lv := btrim(coalesce(p_file ->> 'level', ''));
  wk := public.practice_wk(p_file ->> 'week');
  if lv = '' or wk is null then return jsonb_build_object('ok', false, 'error', '文件里要有 level 和 week（例如 "L2"、"W03"）'); end if;
  if jsonb_typeof(p_file -> 'items') <> 'array' or jsonb_array_length(p_file -> 'items') = 0 then
    return jsonb_build_object('ok', false, 'error', '文件里没有 items（题目）');
  end if;
  for it in select * from jsonb_array_elements(p_file -> 'items') loop
    i := i + 1;
    if jsonb_typeof(it -> 'answers') <> 'array' or coalesce(it ->> 'student_code', '') = '' or coalesce(it ->> 'code', '') = '' then
      return jsonb_build_object('ok', false, 'error', '第 ' || i || ' 题少了 code／answers／student_code');
    end if;
    nb := (char_length(it ->> 'student_code') - char_length(replace(it ->> 'student_code', '____', ''))) / 4;
    if nb <> jsonb_array_length(it -> 'answers') then
      return jsonb_build_object('ok', false, 'error', '第 ' || i || ' 题：student_code 有 ' || nb || ' 个 ____，answers 却有 ' || jsonb_array_length(it -> 'answers') || ' 个');
    end if;
  end loop;
  insert into public.practice_bank (level, week, items, updated_at) values (lv, wk, p_file -> 'items', now())
  on conflict (level, week) do update set items = excluded.items, updated_at = now();
  return jsonb_build_object('ok', true, 'level', lv, 'week', wk, 'n', i);
end $$;


ALTER FUNCTION public.practice_bank_import(p_file jsonb) OWNER TO postgres;

--
-- Name: practice_bank_list(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_bank_list() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when public.is_teacher() then
    coalesce((select jsonb_agg(jsonb_build_object('level', level, 'week', week, 'n', jsonb_array_length(items)) order by level, public.week_no(week))
                from public.practice_bank), '[]'::jsonb)
  else '[]'::jsonb end;
$$;


ALTER FUNCTION public.practice_bank_list() OWNER TO postgres;

--
-- Name: practice_class_view(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_class_view(p_class uuid, p_week text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare lv text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select level into lv from public.classes where id = p_class;
  return jsonb_build_object(
    'ok', true,
    'level', lv,
    'items', coalesce((select items from public.practice_bank where level = lv and week = p_week), '[]'::jsonb),
    'opened', exists (select 1 from public.practice_open where class_id = p_class and week = p_week),
    'visible', exists (select 1 from public.practice_weeks_for(p_class, lv) w where w.week = p_week),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                            from public.students s where s.class_id = p_class and s.left_at is null), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('sid', r.student_id, 'no', r.no, 'answers', to_jsonb(r.answers), 'marks', to_jsonb(r.marks),
                                                          'ok', r.ok, 'first', r.first, 'at', r.created_at) order by r.created_at)
                        from public.practice_runs r
                        join public.students s on s.id = r.student_id and s.class_id = p_class
                       where r.level = lv and r.week = p_week), '[]'::jsonb));
end $$;


ALTER FUNCTION public.practice_class_view(p_class uuid, p_week text) OWNER TO postgres;

--
-- Name: practice_norm(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_norm(t text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select regexp_replace(btrim(translate(normalize(coalesce(t, ''), NFKC), '“”‘’', '""''''')), '\s+', ' ', 'g');
$$;


ALTER FUNCTION public.practice_norm(t text) OWNER TO postgres;

--
-- Name: practice_open_set(uuid, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_open_set(p_class uuid, p_week text, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare lv text; dm boolean; n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select level, demo into lv, dm from public.classes where id = p_class;
  if lv is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  if dm then return jsonb_build_object('ok', false, 'error', '体验班没有语法练习'); end if;
  select jsonb_array_length(items) into n from public.practice_bank where level = lv and week = p_week;
  if n is null then return jsonb_build_object('ok', false, 'error', lv || ' ' || p_week || ' 没有语法练习题库'); end if;
  if p_on then
    insert into public.practice_open (class_id, week) values (p_class, p_week) on conflict do nothing;
  else
    delete from public.practice_open where class_id = p_class and week = p_week;
  end if;
  return jsonb_build_object('ok', true, 'n', n);
end $$;


ALTER FUNCTION public.practice_open_set(p_class uuid, p_week text, p_on boolean) OWNER TO postgres;

--
-- Name: practice_submit(text, integer, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_submit(p_week text, p_no integer, p_answers text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me record; it jsonb; ans jsonb; n int; k int; m boolean[] := '{}'; allok boolean := true; isfirst boolean; v_bones int := 0; a text;
begin
  select * into me from public.me_player();
  if me.o_kind is distinct from 'student' then return jsonb_build_object('ok', false, 'error', '只有正式学生可以做语法练习'); end if;
  if exists (select 1 from public.students where id = me.o_student and left_at is not null) then return jsonb_build_object('ok', false, 'error', '账号已经停用'); end if;
  if not exists (select 1 from public.practice_weeks_for(me.o_class, me.o_level) w where w.week = p_week) then
    return jsonb_build_object('ok', false, 'error', '这一周的语法练习还没开放');
  end if;
  select b.items -> (p_no - 1) into it from public.practice_bank b where b.level = me.o_level and b.week = p_week;
  if it is null or jsonb_typeof(it) <> 'object' then return jsonb_build_object('ok', false, 'error', '找不到这一题'); end if;
  ans := it -> 'answers'; n := jsonb_array_length(ans);
  if coalesce(array_length(p_answers, 1), 0) <> n then return jsonb_build_object('ok', false, 'error', '空格数量不对，重新整理再试'); end if;
  for k in 1..n loop
    a := p_answers[k];
    if a is null or char_length(a) > 200 then return jsonb_build_object('ok', false, 'error', '答案太长'); end if;
    m := m || (public.practice_norm(a) = public.practice_norm(ans ->> (k - 1)));
    if not m[k] then allok := false; end if;
  end loop;
  -- 一个人同一题同时交两次：锁住，只让一个当“第一次”
  perform pg_advisory_xact_lock(hashtext(me.o_student::text || '|' || me.o_level || '|' || p_week || '|' || p_no));
  isfirst := not exists (select 1 from public.practice_runs where student_id = me.o_student and level = me.o_level and week = p_week and no = p_no);
  if isfirst and allok then v_bones := 10; end if;
  insert into public.practice_runs (student_id, class_id, level, week, no, answers, marks, ok, first, bones)
  values (me.o_student, me.o_class, me.o_level, p_week, p_no, p_answers, m, allok, isfirst, v_bones);
  if v_bones > 0 then
    perform public.pet_give_internal(me.o_student, null, '📝 语法练习 ' || p_week || ' 第 ' || p_no || ' 题一次就对', v_bones, 0, 0, null, false);
  end if;
  return jsonb_build_object('ok', true, 'correct', allok, 'marks', to_jsonb(m), 'first', isfirst, 'bones', v_bones,
                            'code', it ->> 'code', 'answers', ans, 'why', it ->> 'why');
end $$;


ALTER FUNCTION public.practice_submit(p_week text, p_no integer, p_answers text[]) OWNER TO postgres;

--
-- Name: practice_weeks_for(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_weeks_for(p_class uuid, p_level text) RETURNS TABLE(week text, opened boolean, d date)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
  with c as (select * from public.classes where id = p_class and not demo),
  today as (select (now() at time zone 'Asia/Kuala_Lumpur')::date t),
  off as (
    select jsonb_array_elements_text(coalesce((select value -> p_level -> 'off' from public.app_settings where key = 'course_layout'), '[]'::jsonb)) w
  )
  select b.week,
         exists (select 1 from public.practice_open o where o.class_id = p_class and o.week = b.week) as opened,
         case when (c.sessions ->> b.week) ~ '^\d{4}-\d{2}-\d{2}$' then (c.sessions ->> b.week)::date end as d
    from public.practice_bank b cross join c cross join today
   where b.level = p_level
     and (
       exists (select 1 from public.practice_open o where o.class_id = p_class and o.week = b.week)
       or ((c.sessions ->> b.week) ~ '^\d{4}-\d{2}-\d{2}$'
           and (c.sessions ->> b.week)::date < today.t
           and b.week not in (select w from off))
     );
$_$;


ALTER FUNCTION public.practice_weeks_for(p_class uuid, p_level text) OWNER TO postgres;

--
-- Name: practice_wk(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.practice_wk(w text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $_$
  select case when upper(btrim(w)) ~ '^W0*([1-9]|[12][0-9]|3[0-6])$' then 'W' || (substring(upper(btrim(w)) from '^W0*(\d+)$'))::int else null end;
$_$;


ALTER FUNCTION public.practice_wk(w text) OWNER TO postgres;

--
-- Name: presence_class(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.presence_class(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes; d date := public.today_myt();
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
  return jsonb_build_object('ok', true, 'now', now(), 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'has_login', x.has_login,
             'seen_at', p.seen_at,
             'online', p.seen_at is not null and p.seen_at > now() - interval '90 seconds',
             'today', p.day = d,
             'first_at', case when p.day = d then p.first_at end) order by x.name)
      from (select s.id, s.name, s.auth_user_id is not null as has_login from public.students s
             where s.class_id = p_class and s.left_at is null and not c.demo
            union all
            select m.id, m.name, m.auth_user_id is not null from public.demo_members m
             where m.class_id = p_class and c.demo) x
      left join public.presence p on p.id = x.id), '[]'::jsonb));
end $$;


ALTER FUNCTION public.presence_class(p_class uuid) OWNER TO postgres;

--
-- Name: presence_ping(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.presence_ping() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_id uuid; v_class uuid; d date := public.today_myt();
begin
  select s.id, s.class_id into v_id, v_class from public.students s
   where s.auth_user_id = auth.uid() and s.left_at is null;
  if v_id is null then
    select m.id, m.class_id into v_id, v_class from public.demo_members m where m.auth_user_id = auth.uid();
  end if;
  if v_id is null then return jsonb_build_object('ok', false); end if;
  insert into public.presence (id, class_id, seen_at, day, first_at) values (v_id, v_class, now(), d, now())
  on conflict (id) do update
     set class_id = excluded.class_id, seen_at = now(),
         first_at = case when public.presence.day = d then public.presence.first_at else now() end,
         day = d;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.presence_ping() OWNER TO postgres;

--
-- Name: progress_all_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.progress_all_internal(p_student uuid) RETURNS TABLE(week text, attend text, complete text, date date)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select week, attend, complete, date from public.progress where student_id = p_student
  union all
  select week, coalesce(row->>'attend', ''), coalesce(row->>'complete', ''), nullif(row->>'date', '')::date from public.progress_archive where student_id = p_student;
$$;


ALTER FUNCTION public.progress_all_internal(p_student uuid) OWNER TO postgres;

--
-- Name: progress_pet_reward(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.progress_pet_reward() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  rk int := public.complete_rank(new.complete);
  paid int := coalesce(new.pet_paid, 0);
  r int;
  b int;
  hh int;
  lab text;
begin
  if rk <= paid then return null; end if;
  for r in paid + 1 .. least(rk, 3) loop
    b := case when r = 1 then 30 else 20 end;
    hh := case when r = 1 then 0 else 1 end;
    lab := (array['基础', '挑战 1', '挑战 2'])[r];
    perform public.pet_give_internal(new.student_id, null,
      '✅ ' || new.week || ' 作品验收通过（' || lab || '）+' || b || ' ⚡' || case when hh > 0 then ' +1 ❤️' else '' end || ' +1 经验',
      b, 1, hh, null, false);
  end loop;
  update public.progress set pet_paid = rk where student_id = new.student_id and week = new.week;
  return null;
end $$;


ALTER FUNCTION public.progress_pet_reward() OWNER TO postgres;

--
-- Name: quiz_bank_import(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_bank_import(p_bank jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
end $_$;


ALTER FUNCTION public.quiz_bank_import(p_bank jsonb) OWNER TO postgres;

--
-- Name: quiz_bank_reset(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_bank_reset(p_level text, p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  delete from public.quiz_bank_edit where level = p_level and week = p_week;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.quiz_bank_reset(p_level text, p_week text) OWNER TO postgres;

--
-- Name: quiz_bank_save(text, text, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_bank_save(p_level text, p_week text, p_qs jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  q jsonb;
  v_out jsonb := '[]'::jsonb;
  t text;
  txt text;
  ch jsonb;
  a int;
  fa jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' or coalesce(p_level, '') = '' then raise exception 'Level 或周次不对'; end if;
  if jsonb_typeof(p_qs) <> 'array' then raise exception '题目资料不对'; end if;
  if jsonb_array_length(p_qs) > 10 then raise exception '一周最多 10 题（问答只会出前 5 题）'; end if;
  for q in select value from jsonb_array_elements(p_qs) loop
    t := q->>'type';
    txt := left(btrim(coalesce(q->>'q', '')), 300);
    if txt = '' then raise exception '每一题都要有题目'; end if;
    if t = 'mc' then
      select coalesce(jsonb_agg(left(btrim(c), 120) order by i), '[]'::jsonb) into ch
        from jsonb_array_elements_text(coalesce(q->'choices', '[]'::jsonb)) with ordinality x(c, i) where btrim(c) <> '';
      if jsonb_array_length(ch) < 2 then raise exception '选择题至少要 2 个选项：%', txt; end if;
      if (select count(distinct v) from jsonb_array_elements_text(ch) v) <> jsonb_array_length(ch) then raise exception '选项不能一样：%', txt; end if;
      a := coalesce((q->>'ans')::int, 0);
      if a < 0 or a >= jsonb_array_length(ch) then raise exception '选择题的答案要是其中一个选项：%', txt; end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'mc', 'q', txt, 'choices', ch, 'ans', a,
               'why', left(btrim(coalesce(q->>'why', '')), 300), 'teach', left(btrim(coalesce(q->>'teach', '')), 800)));
    elsif t = 'fill' then
      select coalesce(jsonb_agg(left(btrim(x), 60) order by i), '[]'::jsonb) into fa
        from jsonb_array_elements_text(coalesce(q->'ans', '[]'::jsonb)) with ordinality y(x, i) where btrim(x) <> '';
      if jsonb_array_length(fa) = 0 then raise exception '填空题要写答案：%', txt; end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'fill', 'q', txt, 'ans', fa,
               'why', left(btrim(coalesce(q->>'why', '')), 300), 'teach', left(btrim(coalesce(q->>'teach', '')), 800)));
    else
      raise exception '题目类型不对';
    end if;
  end loop;
  insert into public.quiz_bank_edit (level, week, qs) values (p_level, p_week, v_out)
  on conflict (level, week) do update set qs = excluded.qs;
  return jsonb_build_object('ok', true);
end $_$;


ALTER FUNCTION public.quiz_bank_save(p_level text, p_week text, p_qs jsonb) OWNER TO postgres;

--
-- Name: quiz_battle(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_battle(p_class uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  s public.quiz_sessions;
  b public.quiz_battles;
  np int;
  n int;
  sm int;
  nb uuid;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  select * into s from public.quiz_sessions where class_id = p_class and closed_at is null and not makeup;
  if s.id is null then return jsonb_build_object('ok', false, 'error', '先开放当堂问答'); end if;
  b := public.battle_active(s.id);
  n := jsonb_array_length(s.qs);
  if p_action = 'lobby' then
    if b.id is not null and b.state in ('lobby', 'live') then return jsonb_build_object('ok', true); end if;
    perform public.battle_new_internal(s.id);
  elsif p_action = 'start' then
    if b.id is null or b.state <> 'lobby' then return jsonb_build_object('ok', false, 'error', '先开等候室'); end if;
    select count(*) into np from public.battle_players where battle_id = b.id;
    if np = 0 then return jsonb_build_object('ok', false, 'error', '还没有学生进来：叫学生打开网页，「交 Code」页最上面会有 👾 Boss 战的入口'); end if;
    sm := greatest(5, ceil(np * n * 0.2)::int);
    update public.quiz_battles set base = round(0.6 * np * n * public.battle_hp_mult(b), 2),
           hp_left = round(0.6 * np * n * public.battle_hp_mult(b), 2), shield = sm, shield_max = sm,
           state = 'live', started_at = now()
     where id = b.id;
    update public.battle_players set shown_at = null where battle_id = b.id;
  elsif p_action = 'shield' then
    if b.id is null or b.state <> 'live' then return jsonb_build_object('ok', false, 'error', 'Boss 战没在打'); end if;
    update public.quiz_battles set shield = shield_max, nrefill = nrefill + 1 where id = b.id;
  elsif p_action = 'retry' then
    -- 打不死 → 同一批题目、怪物满血、护盾满格再来一次；成绩只算第一次（quiz_results 已经有了就不会再写）
    if b.id is null or b.state <> 'over' or b.won then return jsonb_build_object('ok', false, 'error', '只有打不死的时候才能重新开始'); end if;
    update public.quiz_battles set cleared = true where id = b.id;
    insert into public.quiz_battles (session_id, carry, kind, boss, tier, mob, nmob, retry, base, hp_left, shield, shield_max, state, started_at, broke)
    values (s.id, 1.0, b.kind, b.boss, b.tier, b.mob, b.nmob, b.retry + 1, b.base, b.base, b.shield_max, b.shield_max, 'live', now(), b.broke)
    returning id into nb;
    insert into public.battle_players (battle_id, student_id, name, ord, answers, marks)
    select nb, bp.student_id, bp.name,
           (select array_agg(i - 1 order by md5(bp.name || s.id || 'boss' || (b.retry + 1) || i)) from generate_series(1, n) i),
           array_fill(''::text, array[n]), array_fill(false, array[n])
      from public.battle_players bp where bp.battle_id = b.id;
  elsif p_action = 'end' then
    if b.id is not null then perform public.battle_over_internal(b.id); end if;
  elsif p_action = 'cancel' then
    if b.id is not null and b.state = 'lobby' then delete from public.quiz_battles where id = b.id; end if;
  elsif p_action = 'clear' then
    if b.id is not null and b.state = 'over' then update public.quiz_battles set cleared = true where id = b.id; end if;
  else
    return jsonb_build_object('ok', false, 'error', '不知道要做什么');
  end if;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.quiz_battle(p_class uuid, p_action text) OWNER TO postgres;

--
-- Name: quiz_build(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_build(p_level text, p_week text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce(jsonb_agg(x.q || jsonb_build_object('id', p_level || '|' || w.wk || '|' || (x.i - 1),
                                                        'src', case when w.ord = 1 and x.i > 5 then '上一级复习' else w.src end, 'week', w.wk)
                            order by w.ord, x.i), '[]'::jsonb)
  from (values (1, '本周', p_week),
               (2, '上周', public.quiz_prev_week(p_level, p_week))) w(ord, src, wk)
  cross join lateral jsonb_array_elements(public.quiz_week_qs(p_level, w.wk)) with ordinality x(q, i)
  where w.wk is not null
    and (x.i <= 5 or (w.ord = 1 and public.week_no(p_week) = 1 and x.i <= 10));
$$;


ALTER FUNCTION public.quiz_build(p_level text, p_week text) OWNER TO postgres;

--
-- Name: quiz_close(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_close(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return jsonb_build_object('ok', public.quiz_close_internal(p_class));
end $$;


ALTER FUNCTION public.quiz_close(p_class uuid) OWNER TO postgres;

--
-- Name: quiz_close_internal(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_close_internal(p_class uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.quiz_sessions;
  b public.quiz_battles;
begin
  select * into s from public.quiz_sessions where class_id = p_class and closed_at is null and not makeup;
  if s.id is null then return false; end if;
  b := public.battle_active(s.id);
  if b.id is not null then perform public.battle_over_internal(b.id); end if;
  update public.quiz_sessions set closed_at = now() where id = s.id;
  return true;
end $$;


ALTER FUNCTION public.quiz_close_internal(p_class uuid) OWNER TO postgres;

--
-- Name: quiz_enemy(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_enemy(p_level text, p_week text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n int := least(public.week_no(p_week), 60);
  k text := public.enemy_kind(p_level, p_week);
  idx int := 0;
  i int;
  bosses text[] := array['bulb', 'button', 'octo', 'eye', 'gear', 'chip'];
  mobs text[] := array['bug', 'drone', 'resistor', 'spark'];
  v_boss text; v_tier int; v_mob text; v_n int;
begin
  for i in 1 .. greatest(n - 1, 0) loop
    if public.enemy_kind(p_level, 'W' || i) = 'boss' then idx := idx + 1; end if;
  end loop;
  v_boss := bosses[(idx % 6) + 1];
  v_tier := least(2, 1 + idx / 6);
  v_mob := mobs[(n % 4) + 1];
  v_n := case k when 'swarm' then 3 + (n % 3) else 1 end;
  return jsonb_build_object('kind', k, 'boss', v_boss, 'tier', v_tier, 'mob', v_mob, 'nmob', v_n,
                            'name', public.enemy_name(k, v_boss, v_tier, v_mob),
                            'edited', exists (select 1 from public.quiz_enemy_edit where level = p_level and week = p_week));
end $$;


ALTER FUNCTION public.quiz_enemy(p_level text, p_week text) OWNER TO postgres;

--
-- Name: quiz_enemy_list(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_enemy_list(p_level text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_list jsonb := '[]'::jsonb;
  i int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for i in 1 .. 36 loop
    v_list := v_list || jsonb_build_array(public.quiz_enemy(p_level, 'W' || i) || jsonb_build_object('week', 'W' || i));
  end loop;
  return v_list;
end $$;


ALTER FUNCTION public.quiz_enemy_list(p_level text) OWNER TO postgres;

--
-- Name: quiz_enemy_set(text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_enemy_set(p_level text, p_week text, p_kind text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_kind is null or p_kind = '' or p_kind = 'auto' then
    delete from public.quiz_enemy_edit where level = p_level and week = p_week;
  elsif p_kind in ('boss', 'minion', 'swarm') then
    insert into public.quiz_enemy_edit (level, week, kind) values (p_level, p_week, p_kind)
    on conflict (level, week) do update set kind = excluded.kind, updated_at = now();
  else
    return jsonb_build_object('ok', false, 'error', '不认识的敌人种类');
  end if;
  -- 那一周的问答开着、还在等候室：敌人马上换
  update public.quiz_battles b set kind = e->>'kind', boss = e->>'boss', tier = (e->>'tier')::int, mob = e->>'mob', nmob = (e->>'nmob')::int
    from public.quiz_sessions s, lateral (select public.quiz_enemy(s.level, s.week) e) x
   where b.session_id = s.id and s.level = p_level and s.week = p_week and s.closed_at is null and not s.makeup
     and not b.cleared and b.state = 'lobby';
  return jsonb_build_object('ok', true, 'enemy', public.quiz_enemy(p_level, p_week));
end $$;


ALTER FUNCTION public.quiz_enemy_set(p_level text, p_week text, p_kind text) OWNER TO postgres;

--
-- Name: quiz_is_right(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_is_right(q jsonb, a text) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
  select case
    when a is null or btrim(a) = '' then false
    when q->>'type' = 'mc' then a = public.quiz_right_text(q)
    else exists (select 1 from jsonb_array_elements_text(q->'ans') x where public.quiz_norm(x) = public.quiz_norm(a))
  end;
$$;


ALTER FUNCTION public.quiz_is_right(q jsonb, a text) OWNER TO postgres;

--
-- Name: quiz_live(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_live(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  s public.quiz_sessions;
  b public.quiz_battles;
  pl record;
  v_n int;
  bv jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  select * into s from public.quiz_sessions where class_id = p_class and closed_at is null and not makeup;
  if s.id is null then return jsonb_build_object('ok', true, 'open', false, 'class_name', c.name); end if;
  v_n := jsonb_array_length(s.qs);
  b := public.battle_active(s.id);
  if b.id is not null and b.state = 'live' then
    for pl in select student_id from public.battle_players where battle_id = b.id and not done loop
      perform public.battle_tick_internal(b.id, pl.student_id);
    end loop;
    b := public.battle_active(s.id);
  end if;
  if b.id is null then
    bv := jsonb_build_object('state', 'none', 'carry', 100) || jsonb_build_object('enemy', public.quiz_enemy(s.level, s.week));
  else
    bv := jsonb_build_object('state', b.state, 'hp', public.battle_pct(b), 'carry', 100, 'won', b.won, 'n', v_n, 'bonus', b.bonus,
      'players', coalesce((select jsonb_agg(jsonb_build_object('name', bp.name, 'i', bp.i, 'done', bp.done, 'pet', public.pet_brief(p)) order by bp.joined_at)
                           from public.battle_players bp left join public.pets p on p.student_id = bp.student_id where bp.battle_id = b.id), '[]'::jsonb),
      'hits', coalesce((select jsonb_agg(jsonb_build_object('name', h.name, 'pct', h.pct, 'fast', h.fast) order by h.id)
                        from (select * from public.battle_hits where battle_id = b.id order by id desc limit 300) h), '[]'::jsonb),
      'nhits', (select count(*) from public.battle_hits where battle_id = b.id),
      'bid', b.id) || public.battle_view_extra(b);
  end if;
  return jsonb_build_object('ok', true, 'open', true, 'class_name', c.name, 'week', s.week, 'total', v_n, 'battle', bv,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('name', st.name,
               'n', case when r.id is not null then v_n else least(v_n, coalesce(qp.n, 0)) end,
               'done', r.id is not null, 'score', coalesce(r.score, 0), 'pet', public.pet_brief(p)) order by lower(st.name))
      from public.students st
      left join public.quiz_results r on r.session_id = s.id and r.student_id = st.id
      left join public.quiz_progress qp on qp.session_id = s.id and qp.student_id = st.id
      left join public.pets p on p.student_id = st.id
      where st.class_id = p_class or r.id is not null), '[]'::jsonb));
end $$;


ALTER FUNCTION public.quiz_live(p_class uuid) OWNER TO postgres;

--
-- Name: quiz_me(text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_me(p_mk text DEFAULT NULL::text, p_again boolean DEFAULT false) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  c public.classes;
  s public.quiz_sessions;
  b public.quiz_battles;
  pl public.battle_players;
  r public.quiz_results;
  qs jsonb;
  n int;
  seed text;
  past jsonb;
  bv jsonb := null;
  q jsonb;
  lim int;
  v_out jsonb;
  p public.pets;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '体验班没有当堂问答。'); end if;
  select * into c from public.classes where id = st.class_id;
  past := public.quiz_past();
  if c.id is null then return jsonb_build_object('ok', true, 'open', false, 'name', st.name, 'past', past); end if;
  if p_mk is not null and p_mk <> '' then
    if not exists (select 1 from jsonb_array_elements(past) x where x->>'week' = p_mk) then
      return jsonb_build_object('ok', false, 'error', '这一周不能补做。');
    end if;
    select * into s from public.quiz_sessions where makeup and student_id = st.id and class_id = c.id and week = p_mk order by opened_at desc limit 1;
    if s.id is null or (p_again and exists (select 1 from public.quiz_results where session_id = s.id)) then
      qs := public.quiz_build(c.level, p_mk);
      if jsonb_array_length(qs) = 0 then return jsonb_build_object('ok', false, 'error', '这一周还没有题目。'); end if;
      insert into public.quiz_sessions (class_id, level, week, qs, makeup, student_id) values (c.id, c.level, p_mk, qs, true, st.id) returning * into s;
    end if;
  else
    select * into s from public.quiz_sessions where class_id = c.id and closed_at is null and not makeup;
  end if;
  if s.id is null then return jsonb_build_object('ok', true, 'open', false, 'name', st.name, 'past', past); end if;
  seed := st.name || '|' || s.id;
  n := jsonb_array_length(s.qs);
  select * into p from public.pets where student_id = st.id;
  if not s.makeup then
    b := public.battle_active(s.id);
    if b.id is not null and b.state in ('lobby', 'live') then
      insert into public.battle_players (battle_id, student_id, name, ord, answers, marks)
      select b.id, st.id, st.name,
             (select array_agg(i - 1 order by md5(st.name || s.id || 'boss' || b.retry || i)) from generate_series(1, n) i),
             array_fill(''::text, array[n]), array_fill(false, array[n])
      on conflict do nothing;
      perform public.battle_tick_internal(b.id, st.id);
      b := public.battle_active(s.id);
    end if;
    if b.id is not null then
      select * into pl from public.battle_players where battle_id = b.id and student_id = st.id;
      bv := jsonb_build_object('state', b.state, 'won', b.won, 'hp', public.battle_pct(b), 'n', n,
              'count', (select count(*) from public.battle_players where battle_id = b.id), 'carry', 100, 'bid', b.id)
            || public.battle_view_extra(b);
      if pl.battle_id is not null then
        bv := bv || jsonb_build_object('me', jsonb_build_object('i', pl.i, 'done', pl.done,
                 'score', (select count(*) from unnest(pl.marks) m where m)));
        if b.state = 'live' and not pl.done and pl.i < n then
          q := s.qs->(pl.ord[pl.i + 1]);
          if pl.shown_at is null then
            update public.battle_players set shown_at = now() where battle_id = b.id and student_id = st.id returning * into pl;
          end if;
          lim := public.battle_limit(q);
          bv := bv || jsonb_build_object('q', public.quiz_public(q, seed) || jsonb_build_object('limit', lim, 'pos', pl.i),
                                         'left', round(greatest(0, lim - extract(epoch from now() - pl.shown_at))::numeric, 1));
        end if;
      end if;
      if b.state = 'over' then
        bv := bv || jsonb_build_object('result', case when b.won then 'win' else 'lose' end,
                                       'bonus', case when b.won and pl.battle_id is not null then b.bonus else 0 end);
      end if;
    end if;
  end if;
  v_out := jsonb_build_object('ok', true, 'open', true, 'sid', s.id, 'week', s.week, 'name', st.name, 'class_name', c.name,
                            'makeup', s.makeup, 'past', past, 'battle', bv, 'pet', public.pet_brief(p));
  select * into r from public.quiz_results where session_id = s.id and student_id = st.id;
  if r.id is not null then
    v_out := v_out || jsonb_build_object('done', true, 'score', r.score, 'bones', r.bones, 'xp', r.xp, 'practice', r.practice,
      'review', (select jsonb_agg(public.quiz_review(q2, r.answers[i], seed) order by i) from jsonb_array_elements(s.qs) with ordinality t(q2, i)));
  else
    v_out := v_out || jsonb_build_object('done', false,
      'qs', (select coalesce(jsonb_agg(public.quiz_public(q2, seed) order by i), '[]'::jsonb) from jsonb_array_elements(s.qs) with ordinality t(q2, i)));
  end if;
  return v_out;
end $$;


ALTER FUNCTION public.quiz_me(p_mk text, p_again boolean) OWNER TO postgres;

--
-- Name: students; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.students (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    level text NOT NULL,
    name text NOT NULL,
    class_id uuid,
    pin text DEFAULT public.gen_pin() NOT NULL,
    grade text DEFAULT ''::text NOT NULL,
    school text DEFAULT ''::text NOT NULL,
    parent text DEFAULT ''::text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    join_date date,
    start_date date,
    note text DEFAULT ''::text NOT NULL,
    auth_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    fcode text DEFAULT public.gen_fcode(),
    left_at timestamp with time zone,
    report_lang text DEFAULT 'zh'::text NOT NULL,
    pin_changed_at timestamp with time zone,
    CONSTRAINT students_level_check CHECK ((level = ANY (ARRAY['L1'::text, 'L2'::text, 'L3'::text, 'L4'::text, 'L5'::text, '快车道'::text]))),
    CONSTRAINT students_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40))),
    CONSTRAINT students_pin_check CHECK ((pin ~ '^\d{6}$'::text)),
    CONSTRAINT students_report_lang_chk CHECK ((report_lang = ANY (ARRAY['zh'::text, 'en'::text, 'ms'::text])))
);


ALTER TABLE public.students OWNER TO postgres;

--
-- Name: quiz_me_student(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_me_student() RETURNS public.students
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select * from public.students where auth_user_id = auth.uid();
$$;


ALTER FUNCTION public.quiz_me_student() OWNER TO postgres;

--
-- Name: quiz_norm(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_norm(t text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select btrim(regexp_replace(lower(normalize(coalesce(t, ''), NFKC)), '\s+', '', 'g'), '。.,，!！?？、');
$$;


ALTER FUNCTION public.quiz_norm(t text) OWNER TO postgres;

--
-- Name: quiz_open(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_open(p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  sid uuid;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then raise exception '找不到这个班'; end if;
  if c.demo then return jsonb_build_object('ok', false, 'error', '体验班没有当堂问答。'); end if;
  sid := public.quiz_open_internal(p_class, coalesce(c.week, 'W1'));
  if sid is null then
    return jsonb_build_object('ok', false, 'error', c.level || ' ' || coalesce(c.week, 'W1') || ' 还没有题目。先在「📝 问答 › ✏️ 题库」加题。');
  end if;
  return jsonb_build_object('ok', true, 'sid', sid, 'week', c.week);
end $$;


ALTER FUNCTION public.quiz_open(p_class uuid) OWNER TO postgres;

--
-- Name: quiz_open_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_open_internal(p_class uuid, p_week text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  qs jsonb;
  sid uuid;
begin
  select * into c from public.classes where id = p_class;
  qs := public.quiz_build(c.level, p_week);
  if jsonb_array_length(qs) = 0 then return null; end if;
  perform public.quiz_close_internal(p_class);
  insert into public.quiz_sessions (class_id, level, week, qs) values (p_class, c.level, p_week, qs) returning id into sid;
  -- 一开放就是 Boss 战等候室
  perform public.battle_new_internal(sid);
  return sid;
end $$;


ALTER FUNCTION public.quiz_open_internal(p_class uuid, p_week text) OWNER TO postgres;

--
-- Name: quiz_past(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_past() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  c public.classes;
begin
  if st.id is null then return '[]'::jsonb; end if;
  select * into c from public.classes where id = st.class_id;
  if c.id is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('week', w, 'done', best.score is not null, 'score', best.score, 'total', best.total) order by n)
    from generate_series(1, least(36, public.week_no(c.week)) - 1) n
    cross join lateral (select 'W' || n as w) ww
    left join lateral (
      select r.score, r.total from public.quiz_results r join public.quiz_sessions s on s.id = r.session_id
       where r.student_id = st.id and s.class_id = c.id and s.week = ww.w and (not s.makeup or s.student_id = st.id)
       order by r.score desc, r.at desc limit 1) best on true
    where jsonb_array_length(public.quiz_week_qs(c.level, ww.w)) > 0
      and not (ww.w = any (public._class_off(c.id)))), '[]'::jsonb);   -- 停用 / 跳过的周不列出来
end $$;


ALTER FUNCTION public.quiz_past() OWNER TO postgres;

--
-- Name: quiz_prev_week(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_prev_week(p_level text, p_week text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select 'W' || n
    from generate_series(public.week_no(p_week) - 1, 1, -1) n
   where public.week_no(p_week) between 2 and 36
     and ('W' || n) not in (
       select jsonb_array_elements_text(coalesce((select value -> p_level -> 'off' from public.app_settings where key = 'course_layout'), '[]'::jsonb)))
   order by n desc
   limit 1;
$$;


ALTER FUNCTION public.quiz_prev_week(p_level text, p_week text) OWNER TO postgres;

--
-- Name: quiz_progress_set(uuid, integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_progress_set(p_sid uuid, p_n integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
begin
  if st.id is null then return; end if;
  if not exists (select 1 from public.quiz_sessions where id = p_sid and class_id = st.class_id and closed_at is null and not makeup) then return; end if;
  insert into public.quiz_progress (session_id, student_id, n) values (p_sid, st.id, greatest(0, least(50, coalesce(p_n, 0))))
  on conflict (session_id, student_id) do update set n = excluded.n, at = now();
end $$;


ALTER FUNCTION public.quiz_progress_set(p_sid uuid, p_n integer) OWNER TO postgres;

--
-- Name: quiz_public(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_public(q jsonb, seed text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select jsonb_build_object('id', q->>'id', 'type', q->>'type', 'q', q->>'q', 'src', q->>'src', 'week', q->>'week')
    || case when q->>'type' = 'mc' then jsonb_build_object('choices',
         (select jsonb_agg(c order by md5(seed || (q->>'id') || c)) from jsonb_array_elements_text(q->'choices') c)) else '{}'::jsonb end;
$$;


ALTER FUNCTION public.quiz_public(q jsonb, seed text) OWNER TO postgres;

--
-- Name: quiz_results; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    student_id uuid NOT NULL,
    name text NOT NULL,
    answers text[] NOT NULL,
    marks boolean[] NOT NULL,
    score integer NOT NULL,
    total integer NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    practice boolean DEFAULT false NOT NULL,
    battle boolean DEFAULT false NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.quiz_results OWNER TO postgres;

--
-- Name: quiz_record_internal(uuid, uuid, text[], boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean) RETURNS public.quiz_results
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.quiz_sessions;
  st public.students;
  r public.quiz_results;
  mk boolean[];
  sc int;
  n int;
  prac boolean;
  b int;
  x int;
begin
  select * into s from public.quiz_sessions where id = p_sess;
  select * into st from public.students where id = p_student;
  select * into r from public.quiz_results where session_id = p_sess and student_id = p_student;
  if r.id is not null then return r; end if;
  n := jsonb_array_length(s.qs);
  select coalesce(array_agg(public.quiz_is_right(q, p_answers[i]) order by i), '{}') into mk
    from jsonb_array_elements(s.qs) with ordinality t(q, i);
  sc := (select count(*) from unnest(mk) m where m);
  prac := exists (select 1 from public.quiz_paid where student_id = p_student and week = s.week);
  b := case when prac then 0 else sc * 3 end;
  x := case when not prac and n > 0 and sc = n then 1 else 0 end;
  insert into public.quiz_results (session_id, student_id, name, answers, marks, score, total, bones, xp, practice, battle)
  values (p_sess, p_student, st.name, (select coalesce(array_agg(coalesce(p_answers[i], '') order by i), '{}') from generate_series(1, n) i),
          mk, sc, n, b, x, prac, p_battle)
  returning * into r;
  if not prac then
    insert into public.quiz_paid (student_id, week) values (p_student, s.week) on conflict do nothing;
    if b > 0 or x > 0 then
      perform public.pet_give_internal(p_student, null,
        '📝 ' || s.week || case when p_battle then ' Boss 战' else ' 当堂问答' end || '答对 ' || sc || '/' || n || '，+' || b || ' ⚡'
        || case when x > 0 then '，全对 +1 经验！' else '' end, b, x, 0, null, false);
    end if;
  end if;
  return r;
end $$;


ALTER FUNCTION public.quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean) OWNER TO postgres;

--
-- Name: quiz_review(jsonb, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_review(q jsonb, a text, seed text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE
    AS $$
  select public.quiz_public(q, seed) || jsonb_build_object('answer', coalesce(a, ''), 'right', public.quiz_is_right(q, a),
                                                           'correct', public.quiz_right_text(q), 'why', coalesce(q->>'why', ''));
$$;


ALTER FUNCTION public.quiz_review(q jsonb, a text, seed text) OWNER TO postgres;

--
-- Name: quiz_right_text(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_right_text(q jsonb) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
  select case when q->>'type' = 'mc' then coalesce(q->'choices'->>((q->>'ans')::int), '') else coalesce(q->'ans'->>0, '') end;
$$;


ALTER FUNCTION public.quiz_right_text(q jsonb) OWNER TO postgres;

--
-- Name: quiz_session_view(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_session_view(p_class uuid, p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  s public.quiz_sessions;
  o public.quiz_sessions;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then raise exception '找不到这个班'; end if;
  select * into o from public.quiz_sessions where class_id = p_class and closed_at is null and not makeup;
  if o.id is not null and o.week = p_week then s := o;
  else select * into s from public.quiz_sessions where class_id = p_class and week = p_week and not makeup order by opened_at desc limit 1;
  end if;
  return jsonb_build_object('ok', true, 'level', c.level, 'week', p_week, 'open', o.id is not null and o.week = p_week,
    'open_other', case when o.id is not null and o.week <> p_week then o.week else '' end,
    'preview', public.quiz_build(c.level, p_week),
    'session', case when s.id is null then null else jsonb_build_object('id', s.id, 'week', s.week, 'date', s.date, 'opened', s.opened_at,
        'closed', s.closed_at, 'qs', s.qs,
        'results', coalesce((select jsonb_agg(jsonb_build_object('student_id', r.student_id, 'name', r.name, 'answers', to_jsonb(r.answers),
                    'marks', to_jsonb(r.marks), 'score', r.score, 'total', r.total, 'bones', r.bones, 'practice', r.practice, 'at', r.at))
                    from public.quiz_results r where r.session_id = s.id), '[]'::jsonb)) end,
    'roster', coalesce((select jsonb_agg(name order by lower(name)) from public.students where class_id = p_class), '[]'::jsonb),
    'makeups', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('name', r.name, 'week', ms.week, 'score', r.score, 'total', r.total, 'bones', r.bones, 'practice', r.practice,
               'at', r.at, 'wrong', (select coalesce(jsonb_agg(i), '[]'::jsonb) from unnest(r.marks) with ordinality m(v, i) where not v)) x
        from public.quiz_sessions ms join public.quiz_results r on r.session_id = ms.id
        where ms.class_id = p_class and ms.makeup order by r.at desc limit 60) y), '[]'::jsonb));
end $$;


ALTER FUNCTION public.quiz_session_view(p_class uuid, p_week text) OWNER TO postgres;

--
-- Name: quiz_status(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_status() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  s public.quiz_sessions;
  b public.quiz_battles;
begin
  if st.id is null then return jsonb_build_object('open', false); end if;
  select * into s from public.quiz_sessions where class_id = st.class_id and closed_at is null and not makeup;
  if s.id is null then return jsonb_build_object('open', false); end if;
  b := public.battle_active(s.id);
  return jsonb_build_object('open', true, 'week', s.week, 'battle', coalesce(b.state, ''),
    'done', exists (select 1 from public.quiz_results where session_id = s.id and student_id = st.id));
end $$;


ALTER FUNCTION public.quiz_status() OWNER TO postgres;

--
-- Name: quiz_submit(uuid, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_submit(p_sid uuid, p_answers text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  st public.students := public.quiz_me_student();
  s public.quiz_sessions;
  b public.quiz_battles;
  ans text[];
  n int;
begin
  if st.id is null then return jsonb_build_object('ok', false, 'error', '要先登入（名字 + PIN）。'); end if;
  select * into s from public.quiz_sessions where id = p_sid and class_id = st.class_id
     and ((not makeup and closed_at is null) or (makeup and student_id = st.id));
  if s.id is null then return jsonb_build_object('ok', false, 'error', '老师已经关掉这次问答了。'); end if;
  if exists (select 1 from public.quiz_results where session_id = s.id and student_id = st.id) then
    return jsonb_build_object('ok', false, 'error', '你已经交过了。');
  end if;
  b := public.battle_active(s.id);
  if not s.makeup and b.id is not null and b.state in ('lobby', 'live') then
    return jsonb_build_object('ok', false, 'error', '老师开了 Boss 战，重新整理一下就会看到。');
  end if;
  n := jsonb_array_length(s.qs);
  select coalesce(array_agg(left(btrim(coalesce(p_answers[i], '')), 120) order by i), '{}') into ans from generate_series(1, n) i;
  perform public.quiz_record_internal(s.id, st.id, ans, false);
  if s.makeup then update public.quiz_sessions set closed_at = now() where id = s.id; end if;
  return public.quiz_me(case when s.makeup then s.week else null end, false);
end $$;


ALTER FUNCTION public.quiz_submit(p_sid uuid, p_answers text[]) OWNER TO postgres;

--
-- Name: quiz_week_qs(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.quiz_week_qs(p_level text, p_week text) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select coalesce((select qs from public.quiz_bank_edit where level = p_level and week = p_week),
                  (select qs from public.quiz_bank_default where level = p_level and week = p_week), '[]'::jsonb);
$$;


ALTER FUNCTION public.quiz_week_qs(p_level text, p_week text) OWNER TO postgres;

--
-- Name: recompute_all_fees(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.recompute_all_fees() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r record;
begin
  if not public.is_teacher() and coalesce(auth.role(), '') <> 'service_role' then raise exception '要先登入老师账号'; end if;
  for r in select distinct student_id, year, semester from public.takehome loop
    perform public.recompute_fees(r.student_id, r.year, r.semester);
  end loop;
end $$;


ALTER FUNCTION public.recompute_all_fees() OWNER TO postgres;

--
-- Name: recompute_fees(uuid, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.recompute_fees(p_student uuid, p_year text, p_semester text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  lv text;
  n int;
begin
  select level into lv from public.students where id = p_student;
  n := coalesce((public.take_rule(lv) ->> 'free')::int, 1);

  -- 老师选了「保留自费」的：不占名额，永远自费
  update public.takehome set fee = '自费', can_free = false
   where student_id = p_student and year = p_year and semester = p_semester
     and choice in ('now', 'picked') and keep_paid and (fee <> '自费' or can_free);

  with ranked as (
    select id, row_number() over (order by decided_at, created_at) as rn
      from public.takehome
     where student_id = p_student and year = p_year and semester = p_semester
       and choice in ('now', 'picked') and not keep_paid)
  update public.takehome t
     set fee      = case when r.rn <= n and not t.paid then '免费' else '自费' end,
         can_free = (r.rn <= n and t.paid),          -- 已付却排进免费名额 → 提醒老师
         paid     = case when r.rn <= n and not t.paid then false else t.paid end,
         paid_at  = case when r.rn <= n and not t.paid then null else t.paid_at end
    from ranked r
   where t.id = r.id;

  -- 「先不决定」的：没付钱才清空；已付的保留（钱是真的收了）
  update public.takehome set fee = '', can_free = false
   where student_id = p_student and year = p_year and semester = p_semester and choice = 'later'
     and not paid and (fee <> '' or can_free);
  update public.takehome set can_free = false
   where student_id = p_student and year = p_year and semester = p_semester and choice = 'later'
     and paid and can_free;
end $$;


ALTER FUNCTION public.recompute_fees(p_student uuid, p_year text, p_semester text) OWNER TO postgres;

--
-- Name: refresh_pending(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.refresh_pending(p_student uuid, p_week text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return public.refresh_pending_internal(p_student, p_week);
end $$;


ALTER FUNCTION public.refresh_pending(p_student uuid, p_week text) OWNER TO postgres;

--
-- Name: refresh_pending_internal(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.refresh_pending_internal(p_student uuid, p_week text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  hi int;
  cur int;
  pend text;
begin
  select coalesce(max(greatest(public.task_rank(task), 1)), 0) into hi
  from public.submissions where student_id = p_student and week = p_week and not review and not checked;
  select public.complete_rank(complete) into cur from public.progress where student_id = p_student and week = p_week;
  pend := case when hi > coalesce(cur, 0) then public.pending_text(hi) else '' end;
  insert into public.progress (student_id, week, pending) values (p_student, p_week, pend)
  on conflict (student_id, week) do update set pending = excluded.pending
  where public.progress.pending is distinct from excluded.pending;
  return pend;
end $$;


ALTER FUNCTION public.refresh_pending_internal(p_student uuid, p_week text) OWNER TO postgres;

--
-- Name: regen_pin(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.regen_pin(p_student uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p text;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  p := public.gen_pin();
  update public.students set pin = p, pin_changed_at = null where id = p_student;
  return p;
end $$;


ALTER FUNCTION public.regen_pin(p_student uuid) OWNER TO postgres;

--
-- Name: report_link(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_link(p_id uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.monthly_reports;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_action = 'off' then update public.monthly_reports set revoked = true, updated_at = now() where id = p_id returning * into r;
  elsif p_action in ('on', 'extend') then
    update public.monthly_reports set revoked = false, expires_at = now() + interval '90 days', updated_at = now() where id = p_id returning * into r;
  elsif p_action = 'new' then
    update public.monthly_reports set token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
           revoked = false, expires_at = now() + interval '90 days', views = 0, last_view = null, updated_at = now()
     where id = p_id returning * into r;
  else raise exception '不懂这个动作'; end if;
  return to_jsonb(r);
end $$;


ALTER FUNCTION public.report_link(p_id uuid, p_action text) OWNER TO postgres;

--
-- Name: report_mark(uuid[], text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_mark(p_ids uuid[], p_status text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_status = 'sent' then
    update public.monthly_reports set status = 'sent', sent_at = now(), revoked = false,
           expires_at = greatest(coalesce(expires_at, now()), now() + interval '90 days'), updated_at = now()
     where id = any(p_ids) and status in ('ok', 'sent') and token is not null;
  elsif p_status = 'ok' then         -- 「其实还没发」：退回审核好了
    update public.monthly_reports set status = 'ok', sent_at = null, updated_at = now() where id = any(p_ids) and status = 'sent';
  elsif p_status in ('draft', 'skip') then
    update public.monthly_reports set status = p_status, updated_at = now() where id = any(p_ids);
  else raise exception '状态不对'; end if;
  get diagnostics n = row_count; return n;
end $$;


ALTER FUNCTION public.report_mark(p_ids uuid[], p_status text) OWNER TO postgres;

--
-- Name: report_photo_ok(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_photo_ok(p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.monthly_reports r
                 where r.photos @> array[p_name] and r.token is not null and not r.revoked
                   and r.status in ('ok', 'sent') and (r.expires_at is null or r.expires_at > now()));
$$;


ALTER FUNCTION public.report_photo_ok(p_name text) OWNER TO postgres;

--
-- Name: report_photo_used(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_photo_used(p_path text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.is_teacher() and exists (select 1 from public.monthly_reports where photos @> array[p_path]);
$$;


ALTER FUNCTION public.report_photo_used(p_path text) OWNER TO postgres;

--
-- Name: report_public(text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_public(p_token text, p_view boolean DEFAULT true) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.monthly_reports;
begin
  if p_token is null or length(p_token) < 40 then return jsonb_build_object('ok', false, 'error', 'none'); end if;
  select * into r from public.monthly_reports where token = p_token;
  if not found or r.status not in ('ok', 'sent') then return jsonb_build_object('ok', false, 'error', 'none'); end if;
  if r.revoked then return jsonb_build_object('ok', false, 'error', 'off', 'lang', r.lang); end if;
  if r.expires_at is not null and r.expires_at <= now() then return jsonb_build_object('ok', false, 'error', 'expired', 'lang', r.lang); end if;
  if p_view and not public.is_teacher() then
    update public.monthly_reports set views = views + 1, last_view = now() where id = r.id;
  end if;
  return jsonb_build_object('ok', true, 'data', r.data, 'words', r.words, 'lang', r.lang, 'month', r.month, 'expires_at', r.expires_at);
end $$;


ALTER FUNCTION public.report_public(p_token text, p_view boolean) OWNER TO postgres;

--
-- Name: report_save(uuid, date, text, jsonb, text, text, text[], uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_save(p_student uuid, p_month date, p_status text, p_data jsonb, p_words text, p_lang text, p_photos text[], p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.monthly_reports; m date := date_trunc('month', p_month)::date;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_status not in ('draft', 'ok') then raise exception '状态不对'; end if;
  if p_lang not in ('zh', 'en', 'ms') then p_lang := 'zh'; end if;
  insert into public.monthly_reports (student_id, month, class_id, status, lang, data, words, photos)
  values (p_student, m, p_class, p_status, p_lang, coalesce(p_data, '{}'::jsonb), coalesce(p_words, ''), coalesce(p_photos, '{}'))
  on conflict (student_id, month) do update
    set status = case when public.monthly_reports.status = 'sent' and excluded.status = 'ok' then 'sent' else excluded.status end,
        class_id = coalesce(excluded.class_id, public.monthly_reports.class_id),
        lang = excluded.lang, data = excluded.data, words = excluded.words, photos = excluded.photos, updated_at = now()
  returning * into r;
  if p_status = 'ok' then
    update public.monthly_reports
       set token = coalesce(token, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
           reviewed_at = now(), revoked = false,
           expires_at = greatest(coalesce(expires_at, now()), now() + interval '90 days')
     where id = r.id returning * into r;
  end if;
  update public.students set report_lang = p_lang where id = p_student and report_lang is distinct from p_lang;
  return to_jsonb(r);
end $$;


ALTER FUNCTION public.report_save(p_student uuid, p_month date, p_status text, p_data jsonb, p_words text, p_lang text, p_photos text[], p_class uuid) OWNER TO postgres;

--
-- Name: report_skip(uuid, date, uuid, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.report_skip(p_student uuid, p_month date, p_class uuid, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare r public.monthly_reports; m date := date_trunc('month', p_month)::date;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_on then
    insert into public.monthly_reports (student_id, month, class_id, status) values (p_student, m, p_class, 'skip')
    on conflict (student_id, month) do update set status = 'skip', updated_at = now() returning * into r;
  else
    update public.monthly_reports set status = 'draft', updated_at = now() where student_id = p_student and month = m returning * into r;
  end if;
  return to_jsonb(r);
end $$;


ALTER FUNCTION public.report_skip(p_student uuid, p_month date, p_class uuid, p_on boolean) OWNER TO postgres;

--
-- Name: rev_det_fix(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_det_fix(p_answer text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb := public._rev_cur('det'); rr public.chal_review; d jsonb; pay jsonb;
begin
  if not (x->>'ok')::boolean then return x; end if;
  select * into rr from public.chal_review where id = (x->>'id')::uuid for update;
  select data into d from public.det_bank where level = rr.level and week = rr.week;
  if not rr.line_ok and not rr.done then return jsonb_build_object('ok', false, 'error', '先找出有问题的那一行。'); end if;
  if rr.done then return public._rev_det_view(x->'me', rr) || jsonb_build_object('right', true); end if;
  if p_answer = d->'opts'->>((d->>'ans')::int) then
    pay := public._rev_pay(x->'me', rr, (not rr.hint) and rr.misses = 0, d->>'title');
    select * into rr from public.chal_review where id = rr.id;
    return public._rev_det_view(x->'me', rr) || jsonb_build_object('right', true, 'paid', pay);
  end if;
  update public.chal_review set misses = misses + 1 where id = rr.id returning * into rr;
  return public._rev_det_view(x->'me', rr) || jsonb_build_object('right', false, 'picked', p_answer);
end $$;


ALTER FUNCTION public.rev_det_fix(p_answer text) OWNER TO postgres;

--
-- Name: rev_det_get(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_det_get() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb := public._rev_cur('det'); rr public.chal_review;
begin
  if not (x->>'ok')::boolean then return x; end if;
  select * into rr from public.chal_review where id = (x->>'id')::uuid;
  return public._rev_det_view(x->'me', rr);
end $$;


ALTER FUNCTION public.rev_det_get() OWNER TO postgres;

--
-- Name: rev_det_hint(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_det_hint() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb := public._rev_cur('det'); rr public.chal_review;
begin
  if not (x->>'ok')::boolean then return x; end if;
  update public.chal_review set hint = true where id = (x->>'id')::uuid and not done returning * into rr;
  if rr.id is null then select * into rr from public.chal_review where id = (x->>'id')::uuid; end if;
  return public._rev_det_view(x->'me', rr);
end $$;


ALTER FUNCTION public.rev_det_hint() OWNER TO postgres;

--
-- Name: rev_det_line(integer); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_det_line(p_line integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb := public._rev_cur('det'); rr public.chal_review; d jsonb; ok boolean;
begin
  if not (x->>'ok')::boolean then return x; end if;
  select * into rr from public.chal_review where id = (x->>'id')::uuid for update;
  select data into d from public.det_bank where level = rr.level and week = rr.week;
  if rr.done or rr.line_ok then return public._rev_det_view(x->'me', rr) || jsonb_build_object('right', true); end if;
  ok := p_line = (d->>'bug')::int;
  if ok then update public.chal_review set line_ok = true where id = rr.id returning * into rr;
  else update public.chal_review set misses = misses + 1 where id = rr.id returning * into rr; end if;
  return public._rev_det_view(x->'me', rr) || jsonb_build_object('right', ok, 'picked', p_line);
end $$;


ALTER FUNCTION public.rev_det_line(p_line integer) OWNER TO postgres;

--
-- Name: rev_list(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_list() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me(); s jsonb; out jsonb := '{}'::jsonb; k text; rr public.chal_review; t text; has boolean;
begin
  s := public._rev_state(me);
  if not coalesce((s->>'on')::boolean, false) then return jsonb_build_object('on', false); end if;
  foreach k in array array['det', 'wire'] loop
    select * into rr from public.chal_review where student_id = (me->>'sid')::uuid and kind = k and wk = (s->>'wk')::date;
    if rr.id is not null then
      if k = 'det' then select data->>'title' into t from public.det_bank where level = rr.level and week = rr.week;
      else select data->>'title' into t from public.wire_bank where level = rr.level and week = rr.week; end if;
      out := out || jsonb_build_object(k, jsonb_build_object('week', rr.week, 'title', t, 'done', rr.done, 'bones', rr.bones, 'bad', rr.bad, 'started', true));
    else
      if k = 'det' then has := exists (select 1 from public.det_bank where level = me->>'level' and public.week_no(week) <= (me->>'maxw')::int and not (coalesce(me->'off', '[]'::jsonb) ? week));
      else has := exists (select 1 from public.wire_bank where level = me->>'level' and public.week_no(week) <= (me->>'maxw')::int and not (coalesce(me->'off', '[]'::jsonb) ? week)); end if;
      if has then out := out || jsonb_build_object(k, jsonb_build_object('started', false)); end if;
    end if;
  end loop;
  return jsonb_build_object('on', true, 'wk', s->'wk') || out;
end $$;


ALTER FUNCTION public.rev_list() OWNER TO postgres;

--
-- Name: rev_wire_check(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_wire_check(p_wires jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  x jsonb := public._rev_cur('wire'); rr public.chal_review;
  d jsonb; part jsonb; pin jsonb; k text; got text; rule jsonb; ok boolean; multi boolean;
  res jsonb := '[]'::jsonb; allok boolean := true; pay jsonb;
begin
  if not (x->>'ok')::boolean then return x; end if;
  select * into rr from public.chal_review where id = (x->>'id')::uuid for update;
  select data into d from public.wire_bank where level = rr.level and week = rr.week;
  if jsonb_typeof(p_wires) <> 'object' then return jsonb_build_object('ok', false, 'error', '接线资料不对。'); end if;
  multi := jsonb_array_length(d->'parts') > 1;
  for part in select * from jsonb_array_elements(d->'parts') loop
    for pin in select * from jsonb_array_elements(part->'pins') loop
      if p_wires->>((part->>'name') || '.' || (pin->>0)) is null then
        return jsonb_build_object('ok', false, 'error', '还有脚没接：' || (part->>'name') || ' ' || (pin->>0));
      end if;
    end loop;
  end loop;
  for part in select * from jsonb_array_elements(d->'parts') loop
    for pin in select * from jsonb_array_elements(part->'pins') loop
      k := (part->>'name') || '.' || (pin->>0); got := p_wires->>k; rule := d->'rule'->k;
      ok := coalesce(rule->'ok' ? got, false);
      if not ok then allok := false; end if;
      res := res || jsonb_build_array(jsonb_build_object('key', k, 'pin', case when multi then (part->>'name') || ' ' || (pin->>0) else pin->>0 end,
               'to', got, 'ok', ok, 'msg', case when ok then rule->>'msg' else coalesce(rule->'bad'->>got, public.wire_hint(d->>'board', rule->>'k', got), rule->>'msg') end));
    end loop;
  end loop;
  if rr.done then return public._rev_wire_view(rr) || jsonb_build_object('result', res, 'all', allok); end if;
  update public.chal_review set tries = tries + 1, misses = misses + case when allok then 0 else 1 end, last = p_wires where id = rr.id
  returning * into rr;
  if allok then
    pay := public._rev_pay(x->'me', rr, rr.tries = 1, d->>'title');
    select * into rr from public.chal_review where id = rr.id;
    return public._rev_wire_view(rr) || jsonb_build_object('result', res, 'all', true, 'paid', pay);
  end if;
  return public._rev_wire_view(rr) || jsonb_build_object('result', res, 'all', false);
end $$;


ALTER FUNCTION public.rev_wire_check(p_wires jsonb) OWNER TO postgres;

--
-- Name: rev_wire_get(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.rev_wire_get() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare x jsonb := public._rev_cur('wire'); rr public.chal_review;
begin
  if not (x->>'ok')::boolean then return x; end if;
  select * into rr from public.chal_review where id = (x->>'id')::uuid;
  return public._rev_wire_view(rr);
end $$;


ALTER FUNCTION public.rev_wire_get() OWNER TO postgres;

--
-- Name: set_course_works(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.set_course_works(p jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', '格式不对'); end if;
  insert into public.app_settings (key, value) values ('course_works', p)
  on conflict (key) do update set value = excluded.value where public.app_settings.value is distinct from excluded.value;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.set_course_works(p jsonb) OWNER TO postgres;

--
-- Name: set_takehome_internal(uuid, uuid, text, date, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.set_takehome_internal(p_class uuid, p_student uuid, p_week text, p_date date, p_choice text, p_by text, p_project text) RETURNS uuid
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.set_takehome_lv(p_class, p_student, null, p_week, p_date, p_choice, p_by, p_project);
$$;


ALTER FUNCTION public.set_takehome_internal(p_class uuid, p_student uuid, p_week text, p_date date, p_choice text, p_by text, p_project text) OWNER TO postgres;

--
-- Name: set_takehome_lv(uuid, uuid, text, text, date, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.set_takehome_lv(p_class uuid, p_student uuid, p_level text, p_week text, p_date date, p_choice text, p_by text, p_project text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare st public.students; c public.classes; yr text; sem text; rid uuid; lv text;
begin
  select * into st from public.students where id = p_student;
  select * into c from public.classes where id = p_class;
  lv := coalesce(nullif(p_level, ''), st.level);
  yr := to_char(coalesce(p_date, public.today_myt()), 'YYYY');
  sem := public.period_of(lv, p_week);
  insert into public.takehome (student_id, name, class_id, class_name, level, week, date, year, semester, project, choice, decided_at, decided_by)
  values (st.id, st.name, c.id, coalesce(c.name, ''), lv, p_week, coalesce(p_date, public.today_myt()), yr, sem,
          coalesce(p_project, ''), p_choice, now(), p_by)
  on conflict (student_id, year, semester, level, week) do update
    set choice = excluded.choice, decided_at = now(), decided_by = excluded.decided_by,
        project = case when public.takehome.project = '' then excluded.project else public.takehome.project end
  returning id into rid;
  perform public.recompute_fees(st.id, yr, sem);
  return rid;
end $$;


ALTER FUNCTION public.set_takehome_lv(p_class uuid, p_student uuid, p_level text, p_week text, p_date date, p_choice text, p_by text, p_project text) OWNER TO postgres;

--
-- Name: soc_me(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.soc_me() RETURNS public.students
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select s.* from public.students s where s.auth_user_id = auth.uid();
$$;


ALTER FUNCTION public.soc_me() OWNER TO postgres;

--
-- Name: soc_test(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.soc_test(p_student uuid, p_fid uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare p public.pets; f public.friendships;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_action in ('bond100', 'bond_max', 'bond0') then
    select * into p from public.pets where student_id = p_student;
    if p.id is null then return jsonb_build_object('ok', false, 'error', '这个学生还没有宠物'); end if;
    update public.pets set bond = case p_action when 'bond100' then bond + 100 when 'bond_max' then 3200 else 0 end, bond_seen = public.today_myt()
     where id = p.id returning * into p;
    perform public.pet_log_internal(p.id, '🧪 老师测试：亲密度改成 ' || p.bond);
    return jsonb_build_object('ok', true, 'bond', p.bond, 'lv', public.bond_lv(p.bond));
  elsif p_action in ('fr50', 'fr_max') then
    update public.friendships set pts = case p_action when 'fr50' then pts + 50 else 800 end, updated_at = now()
     where id = p_fid and status = 'ok' returning * into f;
    if f.id is null then return jsonb_build_object('ok', false, 'error', '找不到这对好友'); end if;
    return jsonb_build_object('ok', true, 'pts', f.pts, 'lv', public.fr_lv(f.pts));
  end if;
  return jsonb_build_object('ok', false, 'error', '不知道要做什么');
end $$;


ALTER FUNCTION public.soc_test(p_student uuid, p_fid uuid, p_action text) OWNER TO postgres;

--
-- Name: soc_trg_chal(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.soc_trg_chal() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if not old.done and new.done then perform public.bond_add_who_internal(new.student_id, new.demo_member_id, 'act'); end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.soc_trg_chal() OWNER TO postgres;

--
-- Name: soc_trg_daily(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.soc_trg_daily() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if old.done_at is null and new.done_at is not null then perform public.bond_add_who_internal(new.student_id, null, 'daily'); end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.soc_trg_daily() OWNER TO postgres;

--
-- Name: soc_trg_sub(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.soc_trg_sub() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  begin
    if new.student_id is not null then perform public.bond_add_who_internal(new.student_id, null, 'act'); end if;
  exception when others then null;
  end;
  return new;
end $$;


ALTER FUNCTION public.soc_trg_sub() OWNER TO postgres;

--
-- Name: social_home(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.social_home() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students := public.soc_me();
  today date := public.today_myt();
  mp public.pets;
begin
  if me.id is null then return jsonb_build_object('ok', false, 'error', '只有正式学生有好友功能'); end if;
  select * into mp from public.pets where student_id = me.id;
  return jsonb_build_object('ok', true, 'off', public.friends_off(me.level), 'code', me.fcode, 'name', me.name, 'level', me.level,
    'my_pet', public.pet_brief(mp), 'my_fam', case when mp.id is null then null when public.pet_is_bot(mp.species) then 'bot' else 'pet' end,
    'gifts_left', greatest(0, 3 - (select count(*) from public.friend_events where from_id = me.id and kind = 'gift' and day = today)),
    'titles', public.fr_titles(), 'seasons', to_jsonb(public.pet_seasons_on()), 'sale', public.pet_sale_info(),
    'friends', coalesce((select jsonb_agg(jsonb_build_object(
        'fid', f.id, 'sid', o.id, 'name', o.name, 'cls', public.fr_cls_name(o.class_id), 'same_cls', o.class_id = me.class_id,
        'pts', f.pts, 'lv', public.fr_lv(f.pts), 'next', case when public.fr_lv(f.pts) < 7 then public.fr_need(public.fr_lv(f.pts) + 1) else null end,
        'title', f.title, 'title_req', f.title_req, 'title_mine', f.title_by = me.id,
        'pet', public.pet_brief(op), 'owned', to_jsonb(coalesce(op.owned, '{}'::text[])),
        'gift_ok', not exists (select 1 from public.friend_events e where e.fid = f.id and e.from_id = me.id and e.kind = 'gift' and e.day = today),
        'feed_ok', not exists (select 1 from public.friend_events e where e.fid = f.id and e.from_id = me.id and e.kind = 'feed' and e.day = today),
        'today_pts', (select coalesce(sum(e.pts), 0) from public.friend_events e where e.fid = f.id and e.day = today))
        order by f.pts desc, lower(o.name))
      from public.friendships f
      join public.students o on o.id = case when f.a = me.id then f.b else f.a end
      left join public.pets op on op.student_id = o.id
      where (f.a = me.id or f.b = me.id) and f.status = 'ok'), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('fid', f.id, 'name', o.name, 'cls', public.fr_cls_name(o.class_id)) order by f.created_at)
      from public.friendships f join public.students o on o.id = f.a where f.b = me.id and f.status = 'pending'), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('fid', f.id, 'name', o.name) order by f.created_at)
      from public.friendships f join public.students o on o.id = f.b where f.a = me.id and f.status = 'pending'), '[]'::jsonb),
    'mates', coalesce((select jsonb_agg(jsonb_build_object('sid', o.id, 'name', o.name) order by lower(o.name))
      from public.students o where me.class_id is not null and o.class_id = me.class_id and o.level = me.level and o.id <> me.id
        and not exists (select 1 from public.friendships f where least(f.a, f.b) = least(o.id, me.id) and greatest(f.a, f.b) = greatest(o.id, me.id))), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'item', e.item, 'n', e.n, 'pts', e.pts,
        'mine', e.from_id = me.id, 'who', o.name, 'seen', e.seen) order by e.at desc)
      from (select * from public.friend_events where (to_id = me.id or from_id = me.id) and not (kind = 'lvup' and to_id <> me.id)
            order by at desc limit 40) e
      left join public.students o on o.id = case when e.from_id = me.id then e.to_id else e.from_id end), '[]'::jsonb),
    'unseen', (select count(*) from public.friend_events where to_id = me.id and not seen));
end $$;


ALTER FUNCTION public.social_home() OWNER TO postgres;

--
-- Name: social_seen(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.social_seen() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students := public.soc_me();
begin
  if me.id is null then return jsonb_build_object('ok', false); end if;
  update public.friend_events set seen = true where to_id = me.id and not seen;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.social_seen() OWNER TO postgres;

--
-- Name: start_class(uuid, text, date, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.start_class(p_id uuid, p_week text, p_date date, p_time text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then raise exception '周次不对'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '时间要用 24 小时制，例如 14:30'; end if;
  if exists (select 1 from public.classes where id = p_id and archived) then
    raise exception '这个班已经归档，先「取消归档」才能上课';
  end if;
  update public.classes
     set week = p_week, date = p_date, time = p_time, open = true, opened_at = now(), fin_day = false, special = null, auto_day = p_date,
         sessions = sessions || jsonb_build_object(p_week, p_date::text)
   where id = p_id;
  if not found then raise exception '找不到这个班'; end if;
end $_$;


ALTER FUNCTION public.start_class(p_id uuid, p_week text, p_date date, p_time text) OWNER TO postgres;

--
-- Name: start_finishing(uuid, date, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.start_finishing(p_id uuid, p_date date, p_time text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '时间要用 24 小时制，例如 14:30'; end if;
  if exists (select 1 from public.classes where id = p_id and archived) then raise exception '这个班已经归档，先「取消归档」才能上课'; end if;
  if exists (select 1 from public.classes where id = p_id and demo) then raise exception '体验班没有成品化'; end if;
  update public.classes set open = true, finishing = true, fin_day = true, special = null, date = p_date, time = p_time, opened_at = now(), auto_day = p_date where id = p_id;
  if not found then raise exception '找不到这个班'; end if;
end $_$;


ALTER FUNCTION public.start_finishing(p_id uuid, p_date date, p_time text) OWNER TO postgres;

--
-- Name: start_review(uuid, date, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.start_review(p_id uuid, p_date date, p_time text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '时间要用 24 小时制，例如 14:30'; end if;
  if exists (select 1 from public.classes where id = p_id and (archived or demo)) then raise exception '这个班不能开复习课'; end if;
  update public.classes set open = true, finishing = false, fin_day = false, special = 'review', date = p_date, time = p_time, opened_at = now(), auto_day = p_date where id = p_id;
  if not found then raise exception '找不到这个班'; end if;
end $_$;


ALTER FUNCTION public.start_review(p_id uuid, p_date date, p_time text) OWNER TO postgres;

--
-- Name: stop_class(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.stop_class(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.classes set open = false, finishing = false, fin_day = false, special = null, closed_at = now(),
         auto_day = (now() at time zone 'Asia/Kuala_Lumpur')::date where id = p_id;
  update public.help_queue set status = 'expired', done_at = now() where class_id = p_id and status = 'waiting';
end $$;


ALTER FUNCTION public.stop_class(p_id uuid) OWNER TO postgres;

--
-- Name: storage_usage(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.storage_usage() RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case when public.is_teacher() then coalesce(sum(size), 0)::bigint else 0 end from public.teacher_files;
$$;


ALTER FUNCTION public.storage_usage() OWNER TO postgres;

--
-- Name: student_history(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.student_history(p_student uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return jsonb_build_object('ok', true, 'list', public.history_internal(p_student));
end $$;


ALTER FUNCTION public.student_history(p_student uuid) OWNER TO postgres;

--
-- Name: student_leave(uuid[], boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.student_leave(p_students uuid[], p_left boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  update public.students
     set left_at = case when p_left then now() else null end,
         auth_user_id = case when p_left then null else auth_user_id end
   where id = any(coalesce(p_students, '{}'));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;


ALTER FUNCTION public.student_leave(p_students uuid[], p_left boolean) OWNER TO postgres;

--
-- Name: student_promote(uuid[], text, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.student_promote(p_students uuid[], p_level text, p_class uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  s public.students;
  c public.classes;
  oc public.classes;
  st uuid;
  cnt int := 0;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_level not in ('L1', 'L2', 'L3', 'L4', 'L5', '快车道') then return jsonb_build_object('ok', false, 'error', 'Level 不对'); end if;
  if p_class is not null then
    select * into c from public.classes where id = p_class;
    if c.id is null or c.demo then return jsonb_build_object('ok', false, 'error', '找不到这个班'); end if;
    if c.level <> p_level then return jsonb_build_object('ok', false, 'error', '这个班是 ' || c.level || '，不是 ' || p_level); end if;
  end if;
  for s in select * from public.students where id = any(coalesce(p_students, '{}')) loop
    select * into oc from public.classes where id = s.class_id;
    insert into public.student_levels (student_id, level, class_name, from_date, next_level)
    values (s.id, s.level, coalesce(oc.name, ''), coalesce(s.start_date, s.join_date), p_level)
    returning id into st;
    insert into public.progress_archive (stint_id, student_id, level, week, row)
    select st, s.id, s.level, p.week, to_jsonb(p) from public.progress p where p.student_id = s.id;
    delete from public.progress where student_id = s.id;
    update public.students set level = p_level, class_id = p_class, start_date = public.today_myt(), left_at = null where id = s.id;
    perform public.pet_give_internal(s.id, null,
      case when p_level = s.level then '🔁 重读 ' || p_level || '，这次一定更厉害！' else '📈 升上 ' || p_level || ' 了！' end, 0, 0, 0, null, false);
    cnt := cnt + 1;
  end loop;
  return jsonb_build_object('ok', true, 'n', cnt);
end $$;


ALTER FUNCTION public.student_promote(p_students uuid[], p_level text, p_class uuid) OWNER TO postgres;

--
-- Name: students_move(jsonb, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.students_move(p_moves jsonb, p_target uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  t public.classes%rowtype;
  m jsonb;
  s public.students%rowtype;
  v_from uuid;
  moved uuid[] := '{}';
  skipped jsonb := '[]'::jsonb;
begin
  if not public.is_teacher() then
    raise exception 'not_teacher' using errcode = '42501';
  end if;
  if p_moves is null or jsonb_typeof(p_moves) <> 'array' or jsonb_array_length(p_moves) = 0 then
    raise exception 'empty_moves';
  end if;
  if jsonb_array_length(p_moves) > 200 then
    raise exception 'too_many';
  end if;

  select * into t from public.classes where id = p_target;
  if not found then raise exception 'target_missing'; end if;
  if t.archived then raise exception 'target_archived'; end if;
  if t.demo then raise exception 'target_demo'; end if;

  for m in select * from jsonb_array_elements(p_moves) loop
    v_from := nullif(m->>'from', '')::uuid;
    select * into s from public.students where id = (m->>'id')::uuid for update;
    if not found then
      skipped := skipped || jsonb_build_object('id', m->>'id', 'reason', 'missing');
    elsif s.left_at is not null then
      skipped := skipped || jsonb_build_object('id', s.id, 'reason', 'left');
    elsif s.level is distinct from t.level then
      skipped := skipped || jsonb_build_object('id', s.id, 'reason', 'level');
    elsif s.class_id is not distinct from p_target then
      skipped := skipped || jsonb_build_object('id', s.id, 'reason', 'same');
    elsif s.class_id is distinct from v_from then
      skipped := skipped || jsonb_build_object('id', s.id, 'reason', 'changed');
    else
      update public.students set class_id = p_target where id = s.id;
      moved := moved || s.id;
    end if;
  end loop;

  return jsonb_build_object('moved', to_jsonb(moved), 'skipped', skipped);
end $$;


ALTER FUNCTION public.students_move(p_moves jsonb, p_target uuid) OWNER TO postgres;

--
-- Name: submission_mark_present(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.submission_mark_present() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.student_id is not null and not new.home and not coalesce(new.review, false)   -- 第5批：复习课的不改 W 的出席
     and not exists (select 1 from public.classes c where c.id = new.class_id and c.open and c.special is not null) then
    update public.progress set attend = '✓' where student_id = new.student_id and week = new.week and attend = '缺';
  end if;
  return null;
end $$;


ALTER FUNCTION public.submission_mark_present() OWNER TO postgres;

--
-- Name: submissions_block_fin_day(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.submissions_block_fin_day() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not coalesce(new.home, false)
     and exists (select 1 from public.classes c where c.id = new.class_id and c.open and c.fin_day) then
    raise exception '今天是成品化日：不用交 Code，去「带回家」挑作品就好' using errcode = 'P0001';
  end if;
  return new;
end $$;


ALTER FUNCTION public.submissions_block_fin_day() OWNER TO postgres;

--
-- Name: submit_code(text, text, text, text, text, text[], text, text, text[]); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.submit_code(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[], p_kind text DEFAULT 'ino'::text, p_file text DEFAULT ''::text, p_photos text[] DEFAULT '{}'::text[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  c public.classes;
  is_home boolean;
  d date;
  gid uuid;
  members uuid[];
  member_names text[];
  pname text;
  pid uuid;
  m uuid;
  mname text;
  existed boolean;
  updated_self boolean := false;
  rv boolean := false;
  dk text := '';
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有分到班，请老师在追踪表帮你选班。'; end if;
  if c.archived then raise exception '这个班已经结束（归档），现在交不了。下载文件还是可以。'; end if;
  p_kind := case when p_kind = 'mblock' then 'mblock' else 'ino' end;
  p_photos := coalesce(p_photos, '{}');
  -- 文件一定要是自己刚上传的（student-files 里自己的资料夹）
  if coalesce(p_file, '') <> '' and split_part(p_file, '/', 1) <> auth.uid()::text then raise exception '文件路径不对，请重新上传。'; end if;
  if exists (select 1 from unnest(p_photos) x where split_part(x, '/', 1) <> auth.uid()::text) then raise exception '照片路径不对，请重新上传。'; end if;
  if array_length(p_photos, 1) > 3 then raise exception '照片最多 3 张。'; end if;
  if p_kind = 'mblock' then
    if coalesce(p_file, '') = '' then raise exception '还没选 .mblock 文件。'; end if;
    p_code := '';
  elsif coalesce(btrim(p_code), '') = '' then raise exception '代码是空的，贴了 code 才能提交。'; end if;
  if length(p_code) > 200000 then raise exception '代码太长了，是不是贴错东西？'; end if;
  if p_task not in ('基础', '挑战1', '挑战2') then p_task := '基础'; end if;
  if p_board not in ('Arduino Uno', 'ESP32') then p_board := 'Arduino Uno'; end if;

  -- 老师按了开始上课、而且是今天 → 在中心交（算出席）；不然就是在家交
  is_home := not (c.open and c.date = public.today_myt());
  d := case when is_home then public.today_myt() else c.date end;
  -- 第5批：在中心、今天是复习课或成品化日 → 记成复习课自己的 Code（不算进任何一个 W、不动 W 的进度和出席）
  dk := case when is_home then '' else public._special_day(c.id, d) end;
  rv := dk <> '';

  -- 同组同学（共用一台电脑）：一定要是同班名单上的，最多再 3 位
  members := array[me.id];
  member_names := array[me.name];
  foreach pname in array coalesce(p_partners, '{}') loop
    pname := btrim(regexp_replace(coalesce(pname, ''), '\s+', ' ', 'g'));
    continue when pname = '' or lower(pname) = lower(me.name);
    select id, name into pid, mname from public.students
     where class_id = c.id and lower(name) = lower(pname) limit 1;
    if pid is null then raise exception '「%」不在这个班的名单里，同组同学只能选同班的。', pname; end if;
    continue when pid = any(members);
    members := members || pid;
    member_names := member_names || mname;
  end loop;
  if array_length(members, 1) > 4 then raise exception '一台电脑最多 4 个人一起交。'; end if;
  gid := case when array_length(members, 1) > 1 then gen_random_uuid() else null end;

  foreach m in array members loop
    select name into mname from public.students where id = m;
    select exists (select 1 from public.submissions where student_id = m and class_id = c.id and week = c.week and date = d and task = p_task) into existed;
    if m = me.id then updated_self := existed; end if;
    insert into public.submissions as s (student_id, name, class_id, class_name, level, week, date, slot, task, board, problem,
                                         code, log, home, group_id, partners, submitted_by, checked, checked_at, kind, file_path, photos, review, day_kind)
    values (m, mname, c.id, c.name, c.level, c.week, d, coalesce(c.time, ''), p_task, p_board, left(coalesce(p_problem, ''), 300),
            p_code, left(coalesce(p_log, ''), 20000), is_home, gid,
            array(select x from unnest(member_names) x where x <> mname), case when gid is null then '' else me.name end, false, null, p_kind, coalesce(p_file, ''), p_photos, rv, dk)
    on conflict (student_id, class_id, week, date, task) where student_id is not null do update
      set name = excluded.name, class_name = excluded.class_name, slot = excluded.slot, board = excluded.board,
          problem = excluded.problem, code = excluded.code, log = excluded.log, home = excluded.home,
          group_id = excluded.group_id, partners = excluded.partners, submitted_by = excluded.submitted_by,
          checked = false, checked_at = null, created_at = now(),
          kind = excluded.kind, file_path = excluded.file_path, photos = excluded.photos, review = excluded.review, day_kind = excluded.day_kind;

    continue when rv;   -- 复习课 / 成品化日：不动 W 的进度、出席、待检查
    -- 进度：在中心交 → 自动打出席（只填空白的，老师标的「缺」不会被改）；完成度只标「待检查」
    insert into public.progress (student_id, week, class_id, date) values (m, c.week, c.id, d)
    on conflict (student_id, week) do nothing;
    if not is_home then
      update public.progress set attend = '✓' where student_id = m and week = c.week and attend = '';
    end if;
    update public.progress set class_id = coalesce(class_id, c.id), date = coalesce(date, d) where student_id = m and week = c.week;
    perform public.refresh_pending_internal(m, c.week);
  end loop;

  return jsonb_build_object('ok', true, 'updated', updated_self, 'class_name', c.name, 'week', c.week, 'task', p_task,
                            'home', is_home, 'review', rv, 'day_kind', dk, 'date', d, 'partners', to_jsonb(member_names[2:]));
end $$;


ALTER FUNCTION public.submit_code(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[], p_kind text, p_file text, p_photos text[]) OWNER TO postgres;

--
-- Name: svc_backup_done(text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_backup_done(p_stamp text, p_folder text, p_error text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if p_error is null then
    update private.backup_state set last_stamp = p_stamp, last_at = now(), last_try = now(), last_error = null where id = 1;
    if p_folder is not null then
      update private.google set folder_id = p_folder where id = 1;
    end if;
  else
    update private.backup_state set last_try = now(), last_error = left(p_error, 500) where id = 1;
  end if;
end $$;


ALTER FUNCTION public.svc_backup_done(p_stamp text, p_folder text, p_error text) OWNER TO postgres;

--
-- Name: svc_backup_export(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_backup_export() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select public.svc_backup_export_with(false);
$$;


ALTER FUNCTION public.svc_backup_export() OWNER TO postgres;

--
-- Name: svc_backup_export_with(boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_backup_export_with(p_code boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'app', '自动工程实作课 云端版',
    'exported_at', now(),
    'with_code', p_code,
    'classes', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.classes c), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(to_jsonb(s) - 'auth_user_id' order by s.level, s.name) from public.students s), '[]'::jsonb),
    'progress', coalesce((select jsonb_agg(to_jsonb(p) order by p.student_id, p.week) from public.progress p), '[]'::jsonb),
    'class_notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.class_id, n.week) from public.class_notes n), '[]'::jsonb),
    'teacher_files', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.teacher_files f), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(case when p_code then to_jsonb(s) else to_jsonb(s) - 'code' - 'log' end order by s.created_at)
                             from public.submissions s), '[]'::jsonb),
    'takehome', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.takehome t), '[]'::jsonb),
    'demo_members', coalesce((select jsonb_agg(to_jsonb(m) - 'auth_user_id' order by m.created_at) from public.demo_members m), '[]'::jsonb),
    'games', coalesce((select jsonb_agg(to_jsonb(g) order by g.no) from public.games g), '[]'::jsonb),
    'game_stars', coalesce((select jsonb_agg(to_jsonb(s) order by s.updated_at) from public.game_stars s), '[]'::jsonb),
    'pets', coalesce((select jsonb_agg(to_jsonb(p) order by p.born) from public.pets p), '[]'::jsonb),
    'pet_pending', coalesce((select jsonb_agg(to_jsonb(p)) from public.pet_pending p), '[]'::jsonb),
    'reward_log', coalesce((select jsonb_agg(to_jsonb(r) order by r.t) from public.reward_log r), '[]'::jsonb),
    'quiz_bank_edit', coalesce((select jsonb_agg(to_jsonb(q) order by q.level, q.week) from public.quiz_bank_edit q), '[]'::jsonb),
    'quiz_sessions', coalesce((select jsonb_agg(to_jsonb(q) order by q.opened_at) from public.quiz_sessions q), '[]'::jsonb),
    'quiz_results', coalesce((select jsonb_agg(to_jsonb(q) order by q.at) from public.quiz_results q), '[]'::jsonb),
    'quiz_paid', coalesce((select jsonb_agg(to_jsonb(q)) from public.quiz_paid q), '[]'::jsonb),
    'app_settings', coalesce((select jsonb_object_agg(a.key, a.value) from public.app_settings a), '{}'::jsonb));
$$;


ALTER FUNCTION public.svc_backup_export_with(p_code boolean) OWNER TO postgres;

--
-- Name: svc_backup_force(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_backup_force() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update private.backup_state set last_stamp = null where id = 1;
$$;


ALTER FUNCTION public.svc_backup_force() OWNER TO postgres;

--
-- Name: svc_backup_info(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_backup_info() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select jsonb_build_object(
    'stamp', public.svc_data_stamp(),
    'last_stamp', (select last_stamp from private.backup_state where id = 1),
    'refresh_token', (select refresh_token from private.google where id = 1),
    'folder_id', (select folder_id from private.google where id = 1));
$$;


ALTER FUNCTION public.svc_backup_info() OWNER TO postgres;

--
-- Name: svc_cron_ok(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_cron_ok(p_secret text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from private.app_secrets where key = 'cron' and value = p_secret);
$$;


ALTER FUNCTION public.svc_cron_ok(p_secret text) OWNER TO postgres;

--
-- Name: svc_data_stamp(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_data_stamp() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select md5(concat_ws('|',
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.classes),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.students),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.progress),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.class_notes),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.teacher_files),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.submissions),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.takehome),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.app_settings),
    (select count(*) || ':' || coalesce(max(created_at)::text, '') from public.demo_members),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.games),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.game_stars),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.pets),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.pet_pending),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.reward_log),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.quiz_bank_edit),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.quiz_sessions),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.quiz_results),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from public.quiz_battles)));
$$;


ALTER FUNCTION public.svc_data_stamp() OWNER TO postgres;

--
-- Name: svc_demo_join(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_demo_join(p_code text, p_name text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  c public.classes;
  m public.demo_members;
  nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
begin
  select * into c from public.classes where code = btrim(coalesce(p_code, ''));
  if c.id is null then return jsonb_build_object('ok', false, 'code', 'no_class'); end if;
  if not c.demo then return jsonb_build_object('ok', false, 'code', 'not_demo'); end if;
  if c.archived then return jsonb_build_object('ok', false, 'code', 'ended'); end if;
  if nm = '' then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  select * into m from public.demo_members where class_id = c.id and lower(name) = lower(nm);
  if m.id is null then
    insert into public.demo_members (class_id, name) values (c.id, nm) returning * into m;
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'name', m.name, 'auth_user_id', m.auth_user_id, 'class_name', c.name);
end $$;


ALTER FUNCTION public.svc_demo_join(p_code text, p_name text) OWNER TO postgres;

--
-- Name: svc_fail_count(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_fail_count(p_key text) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select count(*)::int from private.login_failures where name_key = p_key and at > now() - interval '10 minutes';
$$;


ALTER FUNCTION public.svc_fail_count(p_key text) OWNER TO postgres;

--
-- Name: svc_find_student(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_find_student(p_key text, p_pin text) RETURNS TABLE(id uuid, name text, auth_user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select s.id, s.name, s.auth_user_id from public.students s
  where lower(regexp_replace(btrim(s.name), '\s+', ' ', 'g')) = p_key and s.pin = p_pin and s.left_at is null
  limit 1;
$$;


ALTER FUNCTION public.svc_find_student(p_key text, p_pin text) OWNER TO postgres;

--
-- Name: svc_folder_reset(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_folder_reset() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update private.google set folder_id = null where id = 1;
$$;


ALTER FUNCTION public.svc_folder_reset() OWNER TO postgres;

--
-- Name: svc_google_save(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_google_save(p_refresh text, p_email text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  update private.google
     set refresh_token = p_refresh, email = p_email,
         connected_at = case when p_refresh is null then null else now() end
   where id = 1;
  update private.backup_state set last_stamp = null, last_error = null where id = 1;   -- 马上备份一次
end $$;


ALTER FUNCTION public.svc_google_save(p_refresh text, p_email text) OWNER TO postgres;

--
-- Name: svc_ical_feed(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_ical_feed(p_token text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'private'
    AS $_$
declare
  tk     private.ical_tokens%rowtype;
  tid    uuid;
  today  date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
  v_to   date := today + 400;
  s      jsonb;
  sname  text := '';
  scls   uuid;
  c      record;
  cj     jsonb;
  plan   jsonb;
  out    jsonb := '[]'::jsonb;
  errs   jsonb := '[]'::jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{40}$' then return null; end if;
  select * into tk from private.ical_tokens where token = p_token;
  if not found then return null; end if;
  update private.ical_tokens set last_used = now()
   where token = p_token and (last_used is null or last_used < now() - interval '10 minutes');

  if not tk.is_teacher then
    select to_jsonb(st) into s from public.students st where st.id = tk.student_id;
    if s is null then return null; end if;
    sname := coalesce(s->>'name', '');
    -- 已离开：网址还在但日历是空的（恢复后又会有）
    if coalesce(s->>'left_at', '') = '' then scls := (s->>'class_id')::uuid; end if;
  end if;

  -- class_plan 是给老师用的：在这个交易里暂时当作老师来叫（跟老师在「📅 时间表」看到的一样）
  select user_id into tid from public.teachers order by created_at limit 1;
  if tid is null then return null; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', tid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', tid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  for c in
    select cl.* from public.classes cl
    where cl.level <> '体验班' and not cl.archived and not cl.demo
      and ((tk.is_teacher) or (cl.id = scls))
    order by cl.name
  loop
    cj := to_jsonb(c);
    if not coalesce((cj->>'auto')::boolean, false) or coalesce(cj->>'first_day', '') = '' then continue; end if;
    begin
      execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from public.class_plan(p_id => %L, p_to => %L) r', c.id, v_to)
        into plan;
    exception when others then
      plan := '[]'::jsonb;
      errs := errs || jsonb_build_array(c.name || '：' || sqlerrm);
    end;
    out := out || jsonb_build_array(jsonb_build_object(
      'id', c.id, 'name', c.name, 'level', c.level,
      't_start', coalesce(cj->>'t_start', ''), 't_end', coalesce(cj->>'t_end', ''),
      'plan', plan));
  end loop;

  return jsonb_build_object(
    'role', case when tk.is_teacher then 'teacher' else 'student' end,
    'student', sname,
    'today', today,
    'location', coalesce((select value->>'location' from public.app_settings where key = 'ical'), ''),
    'classes', out,
    'errors', errs);
end $_$;


ALTER FUNCTION public.svc_ical_feed(p_token text) OWNER TO postgres;

--
-- Name: svc_login_clear(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_login_clear(p_key text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  delete from private.login_failures where name_key = p_key;
$$;


ALTER FUNCTION public.svc_login_clear(p_key text) OWNER TO postgres;

--
-- Name: svc_login_fail(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_login_fail(p_key text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  delete from private.login_failures where at < now() - interval '1 day';
  insert into private.login_failures (name_key) values (p_key);
$$;


ALTER FUNCTION public.svc_login_fail(p_key text) OWNER TO postgres;

--
-- Name: svc_login_locked(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_login_locked(p_key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select count(*) >= 10 from private.login_failures
  where name_key = p_key and at > now() - interval '10 minutes';
$$;


ALTER FUNCTION public.svc_login_locked(p_key text) OWNER TO postgres;

--
-- Name: svc_push_all(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_push_all() RETURNS SETOF jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select p.sub from public.push_subs p;
$$;


ALTER FUNCTION public.svc_push_all() OWNER TO postgres;

--
-- Name: svc_push_remove(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_push_remove(p_endpoint text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  delete from public.push_subs where endpoint = p_endpoint;
$$;


ALTER FUNCTION public.svc_push_remove(p_endpoint text) OWNER TO postgres;

--
-- Name: svc_reminder_due(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_reminder_due() RETURNS SETOF jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  a private.teacher_activity;
  h int := extract(hour from (now() at time zone 'Asia/Kuala_Lumpur'));
begin
  select * into a from private.teacher_activity where id = 1;
  if a.last_seen is null or a.last_seen > now() - interval '6 days' then return; end if;
  if a.last_reminded is not null and a.last_reminded > now() - interval '20 hours' then return; end if;
  if h < 9 or h >= 21 then return; end if;
  update private.teacher_activity set last_reminded = now() where id = 1;
  return query select p.sub from public.push_subs p;
end $$;


ALTER FUNCTION public.svc_reminder_due() OWNER TO postgres;

--
-- Name: svc_set_auth_user(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_set_auth_user(p_student uuid, p_uid uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.students set auth_user_id = p_uid where id = p_student;
$$;


ALTER FUNCTION public.svc_set_auth_user(p_student uuid, p_uid uuid) OWNER TO postgres;

--
-- Name: svc_set_demo_auth(uuid, uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.svc_set_demo_auth(p_member uuid, p_uid uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  update public.demo_members set auth_user_id = p_uid where id = p_member;
$$;


ALTER FUNCTION public.svc_set_demo_auth(p_member uuid, p_uid uuid) OWNER TO postgres;

--
-- Name: sync_game_levels(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.sync_game_levels(p_weeks jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  n int;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if jsonb_typeof(coalesce(p_weeks, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false); end if;
  update public.games g set levels = coalesce(
      (select array_agg(k order by k) from jsonb_each(p_weeks) e(k, v) where jsonb_typeof(v) = 'object' and v ? g.id), '{}')
   where g.builtin or exists (select 1 from jsonb_each(p_weeks) e(k, v) where jsonb_typeof(v) = 'object' and v ? g.id);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'count', n);
end $$;


ALTER FUNCTION public.sync_game_levels(p_weeks jsonb) OWNER TO postgres;

--
-- Name: sync_takehome_rules(jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.sync_takehome_rules(p_rules jsonb) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  old jsonb;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_rules is null or jsonb_typeof(p_rules) <> 'object' then return false; end if;
  select value into old from public.app_settings where key = 'takehome';
  if old is not distinct from p_rules then return false; end if;
  insert into public.app_settings (key, value) values ('takehome', p_rules)
  on conflict (key) do update set value = excluded.value;
  perform public.recompute_all_fees();
  return true;
end $$;


ALTER FUNCTION public.sync_takehome_rules(p_rules jsonb) OWNER TO postgres;

--
-- Name: take_auth_set(uuid, text, text, boolean); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_level not in ('L1', 'L2', 'L3', 'L4', 'L5', '快车道') then raise exception 'Level 不对：%', p_level; end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then raise exception '周次不对'; end if;
  if not exists (select 1 from public._take_works(p_level) w where w.last = p_week) then raise exception '% % 不是作品（作品要照 course_works 的最后一周）', p_level, p_week; end if;
  if p_on then
    insert into public.take_auth (class_id, level, week) values (p_class, p_level, p_week) on conflict do nothing;
  else
    delete from public.take_auth where class_id = p_class and level = p_level and week = p_week;
  end if;
  return jsonb_build_object('ok', true, 'list', coalesce((select jsonb_agg(jsonb_build_object('level', level, 'week', week)) from public.take_auth where class_id = p_class), '[]'));
end $_$;


ALTER FUNCTION public.take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean) OWNER TO postgres;

--
-- Name: take_round_extra(integer, text, text, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  return public._take_round_extra(me.id, p_round, p_level, p_week, p_project, p_remove, '学生', false);
end $$;


ALTER FUNCTION public.take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text) OWNER TO postgres;

--
-- Name: take_round_extra_set(uuid, integer, text, text, uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return public._take_round_extra(p_student, p_round, p_level, p_week, p_project, p_remove, '老师', true);
end $$;


ALTER FUNCTION public.take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text) OWNER TO postgres;

--
-- Name: take_round_pick(integer, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_round_pick(p_round integer, p_week text, p_project text, p_level text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me public.students;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then return jsonb_build_object('ok', false, 'error', '找不到你的账号'); end if;
  return public._take_round_set(me.id, p_round, p_level, p_week, p_project, '学生', false);
end $$;


ALTER FUNCTION public.take_round_pick(p_round integer, p_week text, p_project text, p_level text) OWNER TO postgres;

--
-- Name: take_round_set(uuid, integer, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  return public._take_round_set(p_student, p_round, p_level, p_week, p_project, '老师', true);
end $$;


ALTER FUNCTION public.take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text) OWNER TO postgres;

--
-- Name: take_rounds_teacher(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_rounds_teacher() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare s record; r jsonb; x jsonb; out jsonb := '[]';
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  for s in select st.id, st.name, st.class_id from public.students st join public.classes c on c.id = st.class_id
            where st.left_at is null and not c.archived and not coalesce(c.demo, false) loop
    r := public._take_rounds(s.id);
    for x in select * from jsonb_array_elements(r->'rounds') loop
      out := out || jsonb_build_array(jsonb_build_object('student', s.id, 'name', s.name, 'class', s.class_id, 'year', r->>'year') || x);
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'today', public.today_myt(), 'rows', out);
end $$;


ALTER FUNCTION public.take_rounds_teacher() OWNER TO postgres;

--
-- Name: take_rule(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.take_rule(p_level text) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
  select '{"mode":"year","free":3,"rule":"一年三件免费：3、7、11 月最后一个星期六的成品化周，从之前的作品挑带回家，第四件起自费。作品做完先拍照、存程序、拆掉，不当场带回家。","rule_en":"3 free take-home projects a year: at the finishing week (last Saturday of March, July and November) pick from your earlier projects. The 4th one onwards costs extra. Projects are not taken home right after they are made."}'::jsonb
$$;


ALTER FUNCTION public.take_rule(p_level text) OWNER TO postgres;

--
-- Name: takehome_choose(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_choose(p_choice text, p_project text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  c public.classes;
  cur public.takehome;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有绑班，请老师在追踪表帮你选班。'; end if;
  if c.archived or not c.open or c.date is distinct from public.today_myt() then raise exception '要上课时才能选。'; end if;
  if p_choice not in ('now', 'later') then raise exception '选项不对'; end if;
  if p_choice = 'now' and public.take_rule(me.level) ->> 'mode' = 'year' then
    raise exception '这个 Level 作品不当场带回家：先拍照、存程序，成品化周再挑。';
  end if;
  select * into cur from public.takehome
   where student_id = me.id and week = c.week and year = to_char(c.date, 'YYYY') and semester = public.period_of(me.level, c.week);
  if cur.id is not null and cur.choice in ('now', 'picked') then raise exception '这件已经决定带回家了。要改的话问老师。'; end if;
  perform public.set_takehome_internal(c.id, me.id, c.week, c.date, p_choice, '学生', p_project);
  return public.my_takehome();
end $$;


ALTER FUNCTION public.takehome_choose(p_choice text, p_project text) OWNER TO postgres;

--
-- Name: takehome_delete(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_delete(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.takehome;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  delete from public.takehome where id = p_id returning * into r;
  if r.id is not null then perform public.recompute_fees(r.student_id, r.year, r.semester); end if;
end $$;


ALTER FUNCTION public.takehome_delete(p_id uuid) OWNER TO postgres;

--
-- Name: takehome_free_decide(uuid, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_free_decide(p_id uuid, p_action text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r public.takehome;
begin
  if not public.is_teacher() then return jsonb_build_object('ok', false, 'error', '要先登入老师账号'); end if;
  select * into r from public.takehome where id = p_id for update;
  if r.id is null then return jsonb_build_object('ok', false, 'error', '找不到这件作品'); end if;
  if not r.can_free then return jsonb_build_object('ok', false, 'error', '这件已经处理过了，重新整理看看'); end if;
  if p_action = 'refund' then
    update public.takehome
       set refund_amount = r.amount, refunded_at = now(),
           fee = '免费', paid = false, paid_at = null, can_free = false
     where id = p_id;
  elsif p_action = 'keep' then
    update public.takehome set keep_paid = true, can_free = false where id = p_id;
  else
    return jsonb_build_object('ok', false, 'error', '不认识的动作');
  end if;
  perform public.recompute_fees(r.student_id, r.year, r.semester);
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION public.takehome_free_decide(p_id uuid, p_action text) OWNER TO postgres;

--
-- Name: takehome_pet_reward(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_pet_reward() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  r text;
  s public.students;
begin
  if new.choice not in ('now', 'picked') then return null; end if;
  r := public.pet_give_internal(new.student_id, null, '🏅 拿到专属装扮「小工具腰带」：第一件作品带回家！', 0, 0, 0, 'toolbelt', false);
  if r <> '' then
    select * into s from public.students where id = new.student_id;
    insert into public.reward_log (class_id, level, student_id, name, bones, item, reason, auto)
    values (new.class_id, new.level, new.student_id, coalesce(s.name, new.name), 0, 'toolbelt', '第一件作品带回家（自动）', true);
  end if;
  return null;
end $$;


ALTER FUNCTION public.takehome_pet_reward() OWNER TO postgres;

--
-- Name: takehome_pick(uuid); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_pick(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me public.students;
  c public.classes;
  r public.takehome;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有绑班，请老师在追踪表帮你选班。'; end if;
  if not (c.finishing and c.open) then raise exception '老师还没开放成品化挑选。'; end if;
  select * into r from public.takehome where id = p_id and student_id = me.id;
  if r.id is null or r.choice <> 'later' then raise exception '这件不能挑（要是这一期「先不决定」的作品）。'; end if;
  perform public.set_takehome_internal(c.id, me.id, r.week, r.date, 'picked', '学生', r.project);
  return public.my_takehome();
end $$;


ALTER FUNCTION public.takehome_pick(p_id uuid) OWNER TO postgres;

--
-- Name: takehome_pick_week(text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_pick_week(p_week text, p_project text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  me public.students;
  c public.classes;
  cur public.takehome;
  d date;
begin
  select * into me from public.students where auth_user_id = auth.uid();
  if me.id is null then raise exception '找不到你的账号，请问老师'; end if;
  select * into c from public.classes where id = me.class_id;
  if c.id is null then raise exception '你还没有绑班，请老师在追踪表帮你选班。'; end if;
  if not (c.finishing and c.open and not c.archived and c.date = public.today_myt()) then
    raise exception '老师还没开放成品化挑选。';
  end if;
  if p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' or public.week_no(p_week) > public.week_no(c.week) then
    raise exception '只能挑已经上过的那几周的作品。';
  end if;
  if public.period_of(me.level, p_week) <> public.period_of(me.level, c.week) then
    raise exception '只能挑这一期的作品。';
  end if;
  select * into cur from public.takehome
   where student_id = me.id and year = to_char(c.date, 'YYYY') and semester = public.period_of(me.level, c.week) and week = p_week;
  if cur.id is not null and cur.choice in ('now', 'picked') then raise exception '这件已经带回家了。'; end if;
  d := coalesce(nullif(c.sessions ->> p_week, '')::date, c.date);
  perform public.set_takehome_internal(c.id, me.id, p_week, d, 'picked', '学生', left(coalesce(p_project, ''), 120));
  return public.my_takehome();
end $_$;


ALTER FUNCTION public.takehome_pick_week(p_week text, p_project text) OWNER TO postgres;

--
-- Name: takehome_set(uuid, uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare
  c public.classes;
  d date;
begin
  if not public.is_teacher() then raise exception '要先登入老师账号'; end if;
  if p_choice not in ('now', 'later', 'picked') or p_week !~ '^W([1-9]|[12][0-9]|3[0-6])$' then raise exception '资料不对'; end if;
  select * into c from public.classes where id = p_class;
  if c.id is null then raise exception '找不到这个班'; end if;
  d := coalesce(nullif(c.sessions ->> p_week, '')::date, case when c.week = p_week then c.date end, public.today_myt());
  return public.set_takehome_internal(c.id, p_student, p_week, d, p_choice, '老师', p_project);
end $_$;


ALTER FUNCTION public.takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text) OWNER TO postgres;

--
-- Name: task_rank(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.task_rank(t text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $$
  select case t when '基础' then 1 when '挑战1' then 2 when '挑战2' then 3 else 0 end
$$;


ALTER FUNCTION public.task_rank(t text) OWNER TO postgres;

--
-- Name: teacher_ping(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.teacher_ping() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if public.is_teacher() then
    update private.teacher_activity set last_seen = now() where id = 1;
  end if;
end $$;


ALTER FUNCTION public.teacher_ping() OWNER TO postgres;

--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;


ALTER FUNCTION public.touch_updated_at() OWNER TO postgres;

--
-- Name: week_no(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.week_no(w text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    AS $_$
  select coalesce(nullif(substring(w from '^W(\d+)$'), '')::int, 999)
$_$;


ALTER FUNCTION public.week_no(w text) OWNER TO postgres;

--
-- Name: whoami(); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.whoami() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select case
    when public.is_teacher() then jsonb_build_object('role', 'teacher')
    else coalesce(
      (select jsonb_build_object(
          'role', 'student', 'id', s.id, 'name', s.name, 'level', s.level,
          'class_id', s.class_id, 'class_name', coalesce(c.name, ''),
          'class_week', coalesce(c.week, ''), 'class_open', coalesce(c.open and not c.archived, false),
          'in_class', coalesce(c.open and not c.archived and c.date = public.today_myt(), false),
          'archived', coalesce(c.archived, false), 'finishing', coalesce(c.finishing and c.open, false))
       from public.students s left join public.classes c on c.id = s.class_id
       where s.auth_user_id = auth.uid()),
      (select jsonb_build_object(
          'role', 'demo', 'id', m.id, 'name', m.name, 'level', '体验班',
          'class_id', c.id, 'class_name', c.name, 'class_week', c.week,
          'in_class', c.open and not c.archived and c.date = public.today_myt(),
          'archived', c.archived, 'demo_tasks', to_jsonb(c.demo_tasks))
       from public.demo_members m join public.classes c on c.id = m.class_id
       where m.auth_user_id = auth.uid() and c.demo),
      jsonb_build_object('role', 'none'))
  end;
$$;


ALTER FUNCTION public.whoami() OWNER TO postgres;

--
-- Name: wire_check(text, jsonb); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.wire_check(p_week text, p_wires jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  me jsonb := public.chal_me();
  d jsonb; r public.chal_runs; part jsonb; pin jsonb; k text; got text; rule jsonb; ok boolean; multi boolean;
  res jsonb := '[]'::jsonb; allok boolean := true; pay jsonb;
begin
  if not public.chal_week_ok(me, p_week) then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  select data into d from public.wire_bank where level = me->>'level' and week = p_week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一周没有接线题。'); end if;
  if jsonb_typeof(p_wires) <> 'object' then return jsonb_build_object('ok', false, 'error', '接线资料不对。'); end if;
  multi := jsonb_array_length(d->'parts') > 1;
  for part in select * from jsonb_array_elements(d->'parts') loop
    for pin in select * from jsonb_array_elements(part->'pins') loop
      if p_wires->>((part->>'name') || '.' || (pin->>0)) is null then
        return jsonb_build_object('ok', false, 'error', '还有脚没接：' || (part->>'name') || ' ' || (pin->>0));
      end if;
    end loop;
  end loop;
  r := public.chal_run_new(me, 'wire', p_week);
  for part in select * from jsonb_array_elements(d->'parts') loop
    for pin in select * from jsonb_array_elements(part->'pins') loop
      k := (part->>'name') || '.' || (pin->>0); got := p_wires->>k; rule := d->'rule'->k;
      ok := coalesce(rule->'ok' ? got, false);
      if not ok then allok := false; end if;
      res := res || jsonb_build_array(jsonb_build_object('key', k, 'pin', case when multi then (part->>'name') || ' ' || (pin->>0) else pin->>0 end,
               'to', got, 'ok', ok, 'msg', case when ok then rule->>'msg' else coalesce(rule->'bad'->>got, public.wire_hint(d->>'board', rule->>'k', got), rule->>'msg') end));
    end loop;
  end loop;
  if r.done then return public.wire_view(me, p_week) || jsonb_build_object('result', res, 'all', allok); end if;
  update public.chal_runs set tries = tries + 1, misses = misses + case when allok then 0 else 1 end, last = p_wires where id = r.id
  returning * into r;
  if allok then
    pay := public.chal_pay(me, r, r.tries = 1, d->>'title');
    return public.wire_view(me, p_week) || jsonb_build_object('result', res, 'all', true, 'paid', pay);
  end if;
  return public.wire_view(me, p_week) || jsonb_build_object('result', res, 'all', false);
end $$;


ALTER FUNCTION public.wire_check(p_week text, p_wires jsonb) OWNER TO postgres;

--
-- Name: wire_get(text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.wire_get(p_week text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare me jsonb := public.chal_me();
begin
  if not public.chal_week_ok(me, p_week) then return jsonb_build_object('ok', false, 'error', '这一周还没开。'); end if;
  return public.wire_view(me, p_week);
end $$;


ALTER FUNCTION public.wire_get(p_week text) OWNER TO postgres;

--
-- Name: wire_hint(text, text, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.wire_hint(p_board text, p_k text, p_got text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    AS $_$
declare
  k text := split_part(coalesce(p_k, ''), '/', 1);
  isout boolean := coalesce(p_k, '') like '%/out';
  pwr boolean := p_got in ('5V', '3.3V', '3V3', 'VIN', 'RAIL+');
  gnd boolean := p_got in ('GND', 'RAIL-');
begin
  if k = 'RF' then return case when gnd then '接 GND 会短路！' end; end if;
  if k = 'RG' then return case when pwr then '接到电源会短路！' end; end if;
  if k in ('GND', 'GNDLED') then
    if pwr then return 'GND 接到电源会短路！'; end if;
    if k = 'GNDLED' then return '接反了：短脚是负极，要接 GND'; end if;
    return null;
  end if;
  if k in ('P5', 'PR', 'PV', 'P3', 'BAT') then
    if gnd then return '电源接到 GND 会短路！'; end if;
    if k = 'BAT' then return case p_got when '5V' then '6V 直接灌进 5V 脚，没有经过稳压，会伤板子！' when '3.3V' then '会烧掉！' end; end if;
    if k = 'PR' and p_board = 'ESP' and p_got = 'VIN' then return '电源轨已经接好了，从电源轨 + 拿（VIN 是 5V，3.3V 的零件接了会伤 ESP32）'; end if;
    if k = 'PR' and p_got in ('5V', '3V3', 'VIN') then return '这个电已经接去电源轨了，从电源轨 + 拿'; end if;
    if k = 'P5' and p_got = '3.3V' then return '这个零件要 5V，3.3V 不够力'; end if;
    if k = 'P5' and p_got = 'VIN' then return 'VIN 是外接电源进来的脚，零件接 5V'; end if;
    if k = 'PV' and p_got = '3V3' then return '3.3V 带不动这个零件（要 5V）'; end if;
    if k = 'P3' and p_got = 'VIN' then return 'VIN 是 5V：模块的讯号会超过 3.3V，伤 ESP32 的脚'; end if;
    if not pwr then return '电源要接电源脚，不是讯号脚'; end if;
    return null;
  end if;
  -- 讯号脚
  if p_got in ('RAIL+', 'RAIL-') then return '讯号脚不接电源轨，要接板子上的脚'; end if;
  if p_board = 'UNO' then
    if p_got in ('0', '1') then return '0、1 号是跟电脑传资料用的，接了会上传失败'; end if;
    if p_got in ('5V', '3.3V', 'VIN') then return '讯号脚接到电源，等于一直 HIGH，读不到也控制不了'; end if;
    if p_got = 'GND' then return '讯号脚接到 GND，等于一直 LOW'; end if;
    if k = 'PWM' and p_got ~ '^[0-9]+$' then return 'D' || p_got || ' 没有 ~，不能调亮度（只会全亮全灭）'; end if;
    if k = 'ANA' and p_got ~ '^[0-9]+$' then return '数字脚只读得到 HIGH / LOW，读不到 0–1023'; end if;
  else
    if p_got in ('TX0', 'RX0') then return 'TX0、RX0 是跟电脑传资料用的，接了会上传失败'; end if;
    if p_got = 'VIN' then return '讯号脚接到 VIN（5V）会伤 ESP32！'; end if;
    if p_got = '3V3' then return '讯号脚接到 3V3，等于一直 HIGH'; end if;
    if p_got = 'GND' then return '讯号脚接到 GND，等于一直 LOW'; end if;
    if k in ('ANA', 'ADC1') and p_got in ('D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'D4', 'D2', 'D15') then return p_got || ' 是 ADC2，WiFi 开着读不到！'; end if;
    if isout and p_got in ('D34', 'D35', 'VP', 'VN') then return p_got || ' 只能输入，不能输出'; end if;
    if p_got = 'D12' then return 'GPIO12 开机时不能被拉高，最好不要用'; end if;
  end if;
  return null;
end $_$;


ALTER FUNCTION public.wire_hint(p_board text, p_k text, p_got text) OWNER TO postgres;

--
-- Name: wire_view(jsonb, text); Type: FUNCTION; Schema: public; Owner: postgres
--

CREATE FUNCTION public.wire_view(me jsonb, p_week text) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare d jsonb; r public.chal_runs;
begin
  select data into d from public.wire_bank where level = me->>'level' and week = p_week;
  if d is null then return jsonb_build_object('ok', false, 'error', '这一周没有接线题。'); end if;
  r := public.chal_run_get(me, 'wire', p_week);
  return jsonb_build_object('ok', true, 'week', p_week, 'level', me->>'level', 'title', d->>'title', 'story', d->>'story',
    'board', d->>'board', 'parts', d->'parts', 'tries', coalesce(r.tries, 0), 'done', coalesce(r.done, false),
    'last', r.last, 'bones', coalesce(r.bones, 0), 'xp', coalesce(r.xp, 0));
end $$;


ALTER FUNCTION public.wire_view(me jsonb, p_week text) OWNER TO postgres;

--
-- Name: allow_any_operation(text[]); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.allow_any_operation(expected_operations text[]) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH current_operation AS (
    SELECT storage.operation() AS raw_operation
  ),
  normalized AS (
    SELECT CASE
      WHEN raw_operation LIKE 'storage.%' THEN substr(raw_operation, 9)
      ELSE raw_operation
    END AS current_operation
    FROM current_operation
  )
  SELECT EXISTS (
    SELECT 1
    FROM normalized n
    CROSS JOIN LATERAL unnest(expected_operations) AS expected_operation
    WHERE expected_operation IS NOT NULL
      AND expected_operation <> ''
      AND n.current_operation = CASE
        WHEN expected_operation LIKE 'storage.%' THEN substr(expected_operation, 9)
        ELSE expected_operation
      END
  );
$$;


ALTER FUNCTION storage.allow_any_operation(expected_operations text[]) OWNER TO supabase_storage_admin;

--
-- Name: allow_only_operation(text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.allow_only_operation(expected_operation text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH current_operation AS (
    SELECT storage.operation() AS raw_operation
  ),
  normalized AS (
    SELECT
      CASE
        WHEN raw_operation LIKE 'storage.%' THEN substr(raw_operation, 9)
        ELSE raw_operation
      END AS current_operation,
      CASE
        WHEN expected_operation LIKE 'storage.%' THEN substr(expected_operation, 9)
        ELSE expected_operation
      END AS requested_operation
    FROM current_operation
  )
  SELECT CASE
    WHEN requested_operation IS NULL OR requested_operation = '' THEN FALSE
    ELSE COALESCE(current_operation = requested_operation, FALSE)
  END
  FROM normalized;
$$;


ALTER FUNCTION storage.allow_only_operation(expected_operation text) OWNER TO supabase_storage_admin;

--
-- Name: can_insert_object(text, text, uuid, jsonb); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.can_insert_object(bucketid text, name text, owner uuid, metadata jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO "storage"."objects" ("bucket_id", "name", "owner", "metadata") VALUES (bucketid, name, owner, metadata);
  -- hack to rollback the successful insert
  RAISE sqlstate 'PT200' using
  message = 'ROLLBACK',
  detail = 'rollback successful insert';
END
$$;


ALTER FUNCTION storage.can_insert_object(bucketid text, name text, owner uuid, metadata jsonb) OWNER TO supabase_storage_admin;

--
-- Name: delete_lifecycle_objects(uuid[]); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.delete_lifecycle_objects(object_ids uuid[]) RETURNS TABLE(id uuid, is_delete_marker boolean, metadata jsonb)
    LANGUAGE plpgsql
    AS $$
DECLARE
    object_id uuid;
    deleted_row storage.objects%ROWTYPE;
    deleted_ids uuid[];
    deleted_markers boolean[];
    deleted_metadata jsonb[];
    bulk_deleted boolean := false;
BEGIN
    -- Surface pre-existing deferred violations instead of treating them as blocked rows.
    SET CONSTRAINTS ALL IMMEDIATE;
    PERFORM set_config('storage.allow_delete_query', 'true', true);

    -- One subxact keeps the subxid cache from overflowing; rows return only once it commits.
    BEGIN
        WITH deleted AS (
            DELETE FROM storage.objects AS object_row
              WHERE object_row.id = ANY(object_ids) AND object_row.archived_at IS NOT NULL
              RETURNING object_row.id, object_row.is_delete_marker, object_row.metadata
        )
        SELECT array_agg(deleted.id), array_agg(deleted.is_delete_marker), array_agg(deleted.metadata)
          INTO deleted_ids, deleted_markers, deleted_metadata
          FROM deleted;
        bulk_deleted := true;
    EXCEPTION
        WHEN OTHERS THEN
            -- User triggers may use insufficient_privilege to block a row.
            IF SQLSTATE <> '42501' AND left(SQLSTATE, 2) IN ('08', '40', '42', '53', '55', '57', '58', 'XX') THEN
                RAISE;
            END IF;
    END;
    IF bulk_deleted THEN
        RETURN QUERY SELECT * FROM unnest(deleted_ids, deleted_markers, deleted_metadata);
        RETURN;
    END IF;

    FOREACH object_id IN ARRAY object_ids LOOP
        BEGIN
            DELETE FROM storage.objects AS object_row
              WHERE object_row.id = object_id AND object_row.archived_at IS NOT NULL
              RETURNING object_row.* INTO deleted_row;
            IF FOUND THEN
                id := deleted_row.id;
                is_delete_marker := deleted_row.is_delete_marker;
                metadata := deleted_row.metadata;
                RETURN NEXT;
            END IF;
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLSTATE <> '42501' AND left(SQLSTATE, 2) IN ('08', '40', '42', '53', '55', '57', '58', 'XX') THEN
                    RAISE;
                END IF;
        END;
    END LOOP;
END;
$$;


ALTER FUNCTION storage.delete_lifecycle_objects(object_ids uuid[]) OWNER TO supabase_storage_admin;

--
-- Name: enforce_bucket_lifecycle_service_role(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.enforce_bucket_lifecycle_service_role() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  IF current_user::text IS DISTINCT FROM TG_ARGV[0] THEN
    -- Keep this check AFTER caller RLS accepts the proposed row. The API
    -- recognizes this exact signal after rolling back its permission probe.
    RAISE EXCEPTION 'bucket control columns may only be changed by the configured storage service role'
      USING ERRCODE = 'PST01',
            SCHEMA = TG_TABLE_SCHEMA,
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_NAME;
  END IF;

  RETURN NULL;
END;
$$;


ALTER FUNCTION storage.enforce_bucket_lifecycle_service_role() OWNER TO supabase_storage_admin;

--
-- Name: enforce_bucket_name_length(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.enforce_bucket_name_length() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
    if length(new.name) > 100 then
        raise exception 'bucket name "%" is too long (% characters). Max is 100.', new.name, length(new.name);
    end if;
    return new;
end;
$$;


ALTER FUNCTION storage.enforce_bucket_name_length() OWNER TO supabase_storage_admin;

--
-- Name: enforce_versioning_status_transition(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.enforce_versioning_status_transition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.versioning_status = OLD.versioning_status THEN
        RETURN NEW;
    END IF;

    IF NEW.versioning_status = 'DISABLED' OR
       (OLD.versioning_status = 'DISABLED' AND NEW.versioning_status = 'SUSPENDED') THEN
        RAISE EXCEPTION 'Cannot transition bucket versioning status from % to %',
            OLD.versioning_status, NEW.versioning_status;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION storage.enforce_versioning_status_transition() OWNER TO supabase_storage_admin;

--
-- Name: extension(text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.extension(name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT reverse(split_part(reverse((string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]), '.', 1))
$$;


ALTER FUNCTION storage.extension(name text) OWNER TO supabase_storage_admin;

--
-- Name: filename(text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.filename(name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
$$;


ALTER FUNCTION storage.filename(name text) OWNER TO supabase_storage_admin;

--
-- Name: foldername(text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.foldername(name text) RETURNS text[]
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1]
$$;


ALTER FUNCTION storage.foldername(name text) OWNER TO supabase_storage_admin;

--
-- Name: get_common_prefix(text, text, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.get_common_prefix(p_key text, p_prefix text, p_delimiter text) RETURNS text
    LANGUAGE sql IMMUTABLE
    AS $$
SELECT CASE
    WHEN p_delimiter <> ''
         AND position(p_delimiter IN substring(p_key FROM length(p_prefix) + 1)) > 0
    THEN left(
        p_key,
        length(p_prefix)
            + position(p_delimiter IN substring(p_key FROM length(p_prefix) + 1))
            + length(p_delimiter) - 1
    )
    ELSE NULL
END;
$$;


ALTER FUNCTION storage.get_common_prefix(p_key text, p_prefix text, p_delimiter text) OWNER TO supabase_storage_admin;

--
-- Name: get_size_by_bucket(text, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.get_size_by_bucket(noncurrent_versions text DEFAULT 'include'::text, delete_markers text DEFAULT 'include'::text) RETURNS TABLE(size bigint, bucket_id text)
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'include');
    delete_markers := COALESCE(delete_markers, 'include');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'include';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'include';
    END IF;

    return query
        select sum((metadata->>'size')::bigint)::bigint as size, obj.bucket_id
        from "storage".objects as obj
        where (noncurrent_versions != 'exclude' OR obj.archived_at IS NULL)
          and (noncurrent_versions != 'only' OR obj.archived_at IS NOT NULL)
          and (delete_markers != 'exclude' OR NOT obj.is_delete_marker)
          and (delete_markers != 'only' OR obj.is_delete_marker)
        group by obj.bucket_id;
END
$$;


ALTER FUNCTION storage.get_size_by_bucket(noncurrent_versions text, delete_markers text) OWNER TO supabase_storage_admin;

--
-- Name: list_multipart_uploads_with_delimiter(text, text, text, integer, text, text, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.list_multipart_uploads_with_delimiter(bucket_id text, prefix_param text, delimiter_param text, max_keys integer DEFAULT 100, next_key_token text DEFAULT ''::text, next_upload_token text DEFAULT ''::text, raw_prefix_param text DEFAULT NULL::text) RETURNS TABLE(key text, id text, created_at timestamp with time zone)
    LANGUAGE sql STABLE
    AS $_$
WITH candidates AS (
    SELECT
        upload.key AS object_key,
        CASE
            WHEN position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1)) > 0
            THEN left(
                upload.key,
                length(coalesce($7, $2))
                    + position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1))
                    + length($3) - 1
            )
            ELSE upload.key
        END AS result_key,
        upload.id,
        upload.created_at,
        position($3 IN substring(upload.key FROM length(coalesce($7, $2)) + 1)) > 0 AS is_common_prefix
    FROM storage.s3_multipart_uploads AS upload
    WHERE upload.bucket_id = $1
      AND upload.key COLLATE "C" LIKE $2 || '%'
), filtered AS (
    SELECT candidate.*
    FROM candidates AS candidate
    WHERE $5 = ''
       OR candidate.result_key COLLATE "C" > $5
       OR (
           candidate.result_key COLLATE "C" = $5
           AND NOT candidate.is_common_prefix
           AND $6 <> ''
           -- A completed or aborted marker repeats the remaining same-key uploads.
           AND COALESCE(
               (candidate.created_at, candidate.id COLLATE "C") > (
                   SELECT marker.created_at, marker.id COLLATE "C"
                   FROM storage.s3_multipart_uploads AS marker
                   WHERE marker.bucket_id = $1
                     AND marker.key COLLATE "C" = $5
                     AND marker.id = $6
               ),
               TRUE
           )
       )
), ranked AS (
    SELECT
        filtered.*,
        row_number() OVER (
            PARTITION BY filtered.result_key COLLATE "C"
            ORDER BY filtered.created_at, filtered.id COLLATE "C"
        ) AS prefix_rank
    FROM filtered
)
SELECT ranked.result_key, ranked.id, ranked.created_at
FROM ranked
WHERE NOT ranked.is_common_prefix OR ranked.prefix_rank = 1
ORDER BY ranked.result_key COLLATE "C", ranked.created_at, ranked.id COLLATE "C"
LIMIT $4;
$_$;


ALTER FUNCTION storage.list_multipart_uploads_with_delimiter(bucket_id text, prefix_param text, delimiter_param text, max_keys integer, next_key_token text, next_upload_token text, raw_prefix_param text) OWNER TO supabase_storage_admin;

--
-- Name: list_objects_with_delimiter(text, text, text, integer, text, text, text, text, text, timestamp with time zone, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.list_objects_with_delimiter(_bucket_id text, prefix_param text, delimiter_param text, max_keys integer DEFAULT 100, start_after text DEFAULT ''::text, next_token text DEFAULT ''::text, sort_order text DEFAULT 'asc'::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, next_token_archived_at timestamp with time zone DEFAULT NULL::timestamp with time zone, next_token_version text DEFAULT ''::text) RETURNS TABLE(name text, id uuid, metadata jsonb, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_peek_name TEXT;
    v_current RECORD;
    v_common_prefix TEXT;

    -- Configuration
    v_is_asc BOOLEAN;
    v_prefix TEXT;
    v_start TEXT;
    v_start_relative TEXT;
    v_upper_bound TEXT;
    v_file_batch_size INT;
    v_version_filter TEXT;

    -- true when noncurrent_versions can return >1 row per name; keeps them
    -- ordered most-recent-first and lets pagination resume mid-key
    v_multi_row BOOLEAN;
    v_name_order TEXT;
    v_exact_range_predicate TEXT;
    v_strict_range_predicate TEXT;
    v_inclusive_range_predicate TEXT;

    -- Seek state for the current name. archived_at is normalized to JavaScript's
    -- millisecond precision and version breaks ties within the same millisecond.
    -- Current rows use 'infinity'; NULL means no tiebreak has been established.
    v_next_seek TEXT;
    v_next_seek_at TIMESTAMPTZ;
    v_next_seek_version TEXT;
    v_next_seek_strict BOOLEAN := false;
    v_cursor_is_folder BOOLEAN;
    v_count INT := 0;
    v_previous_seek TEXT;
    v_previous_seek_at TIMESTAMPTZ;
    v_previous_seek_version TEXT;
    v_previous_count INT;

    -- Dynamic SQL for batch query only
    v_batch_query TEXT;
    v_batch_query_strict TEXT;
    v_delete_marker_peek_query TEXT;
    v_delete_marker_peek_query_strict TEXT;

BEGIN
    -- ========================================================================
    -- INITIALIZATION
    -- ========================================================================
    v_is_asc := lower(coalesce(sort_order, 'asc')) = 'asc';
    v_prefix := coalesce(prefix_param, '');
    v_start := CASE WHEN coalesce(next_token, '') <> '' THEN next_token ELSE coalesce(start_after, '') END;
    v_file_batch_size := LEAST(GREATEST(max_keys * 2, 100), 1000);
    v_next_seek_at := NULL;
    v_next_seek_version := '';

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    v_multi_row := noncurrent_versions IN ('only', 'include');
    v_name_order := CASE WHEN v_is_asc THEN 'ASC' ELSE 'DESC' END;

    v_version_filter := '';
    IF noncurrent_versions = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NULL';
    ELSIF noncurrent_versions = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NOT NULL';
    END IF;
    IF delete_markers = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND NOT o.is_delete_marker';
    ELSIF delete_markers = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.is_delete_marker';
    END IF;

    -- Calculate upper bound for prefix filtering (bytewise, using COLLATE "C")
    IF v_prefix = '' THEN
        v_upper_bound := NULL;
    ELSE
        v_upper_bound := left(v_prefix, -1) || chr(ascii(right(v_prefix, 1)) + 1);
    END IF;

    -- Keep caller-provided cursors inside the requested prefix range.
    IF v_start <> '' AND v_upper_bound IS NOT NULL THEN
        IF v_is_asc THEN
            IF v_start COLLATE "C" < v_prefix COLLATE "C" THEN
                v_start := '';
            ELSIF v_start COLLATE "C" >= v_upper_bound COLLATE "C" THEN
                RETURN;
            END IF;
        ELSE
            IF v_start COLLATE "C" < v_prefix COLLATE "C" THEN
                RETURN;
            ELSIF v_start COLLATE "C" >= v_upper_bound COLLATE "C" THEN
                v_start := '';
            END IF;
        END IF;
    END IF;

    v_start_relative := substring(v_start FROM length(v_prefix) + 1);

    -- Direction affects only the indexed name range and its ordering. Cursor
    -- state transitions and within-key version ordering stay shared.
    IF v_is_asc THEN
        v_exact_range_predicate := 'TRUE';
        v_strict_range_predicate := 'o.name COLLATE "C" > $2';
        v_inclusive_range_predicate := 'o.name COLLATE "C" >= $2';
        IF v_upper_bound IS NOT NULL THEN
            v_exact_range_predicate := 'o.name COLLATE "C" < $3';
            v_strict_range_predicate := v_strict_range_predicate || ' AND o.name COLLATE "C" < $3';
            v_inclusive_range_predicate := v_inclusive_range_predicate || ' AND o.name COLLATE "C" < $3';
        END IF;
    ELSE
        v_exact_range_predicate := 'TRUE';
        v_strict_range_predicate := 'o.name COLLATE "C" < $2';
        v_inclusive_range_predicate := 'o.name COLLATE "C" < $2';
        IF v_prefix <> '' THEN
            v_exact_range_predicate := 'o.name COLLATE "C" >= $3';
            v_strict_range_predicate := v_strict_range_predicate || ' AND o.name COLLATE "C" >= $3';
            v_inclusive_range_predicate := v_inclusive_range_predicate || ' AND o.name COLLATE "C" >= $3';
        END IF;
    END IF;

    -- Build batch query (dynamic SQL - called infrequently, amortized over many rows)
    -- The multi-row order matches the externally serialized cursor exactly:
    -- archived_at at millisecond precision, then version as the final tiebreak.
    --
    -- When v_multi_row, the seek is a keyset tuple comparison ("name > $2 OR
    -- (name = $2 AND tiebreak)") - Postgres won't split that OR into indexable
    -- form (confirmed even with fully literal values), so as one WHERE clause
    -- it forces a full bucket scan filtered row-by-row. Splitting it into two
    -- independently-indexable branches (exact name match with the tiebreak
    -- filter, vs. strictly-past names) combined with UNION ALL lets each
    -- branch keep name as a real index condition; the outer ORDER BY/LIMIT
    -- re-merges them into the same page the single query used to produce.
    IF v_multi_row THEN
        v_batch_query := format(
            $sql$
            SELECT *
            FROM (
                (
                    SELECT o.name, o.id, o.updated_at, o.created_at,
                           o.last_accessed_at, o.metadata, o.version,
                           o.archived_at, o.is_delete_marker, o.is_versioned
                    FROM storage.objects o
                    WHERE o.bucket_id = $1
                      AND o.name COLLATE "C" = $2
                      AND %s
                      AND NOT $7::boolean
                      AND (
                          $5::timestamptz IS NULL
                          OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < $5
                          OR (
                              COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = $5
                              AND COALESCE(o.version, '') > $6
                          )
                      )
                      %s
                    ORDER BY
                        COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC,
                        COALESCE(o.version, '') ASC
                    LIMIT $4
                )
                UNION ALL
                (
                    SELECT o.name, o.id, o.updated_at, o.created_at,
                           o.last_accessed_at, o.metadata, o.version,
                           o.archived_at, o.is_delete_marker, o.is_versioned
                    FROM storage.objects o
                    WHERE o.bucket_id = $1
                      AND %s
                      %s
                    ORDER BY
                        o.name COLLATE "C" %s,
                        COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC,
                        COALESCE(o.version, '') ASC
                    LIMIT $4
                )
            ) sub
            ORDER BY
                sub.name COLLATE "C" %s,
                COALESCE(date_trunc('milliseconds', sub.archived_at), 'infinity'::timestamptz) DESC,
                COALESCE(sub.version, '') ASC
            LIMIT $4
            $sql$,
            v_exact_range_predicate,
            v_version_filter,
            v_strict_range_predicate,
            v_version_filter,
            v_name_order,
            v_name_order
        );
    ELSE
        v_batch_query := format(
            $sql$
            SELECT o.name, o.id, o.updated_at, o.created_at,
                   o.last_accessed_at, o.metadata, o.version,
                   o.archived_at, o.is_delete_marker, o.is_versioned
            FROM storage.objects o
            WHERE o.bucket_id = $1
              AND %s
              %s
            ORDER BY o.name COLLATE "C" %s, o.archived_at DESC
            LIMIT $4
            $sql$,
            v_inclusive_range_predicate,
            v_version_filter,
            v_name_order
        );

        -- Strict counterpart of the query above: used once the single-row
        -- ASC batch advance (below) has left v_next_seek pointing at the
        -- last row already emitted, so an inclusive predicate would
        -- re-match it forever. Only single-row mode ever sets strict mode,
        -- so this variant is never needed when v_multi_row.
        v_batch_query_strict := format(
            $sql$
            SELECT o.name, o.id, o.updated_at, o.created_at,
                   o.last_accessed_at, o.metadata, o.version,
                   o.archived_at, o.is_delete_marker, o.is_versioned
            FROM storage.objects o
            WHERE o.bucket_id = $1
              AND %s
              %s
            ORDER BY o.name COLLATE "C" %s, o.archived_at DESC
            LIMIT $4
            $sql$,
            v_strict_range_predicate,
            v_version_filter,
            v_name_order
        );
    END IF;

    -- The static peek predicates cannot use the partial delete-marker index
    -- once PL/pgSQL switches to a generic plan because whether
    -- is_delete_marker is required remains parameter-dependent. Reuse the
    -- already-specialized batch query with a one-row limit for this sparse
    -- filter so the plan sees a literal `o.is_delete_marker` predicate.
    IF delete_markers = 'only' THEN
        v_delete_marker_peek_query :=
            'SELECT marker_page.name FROM (' || v_batch_query || ') marker_page LIMIT 1';
        IF NOT v_multi_row THEN
            v_delete_marker_peek_query_strict :=
                'SELECT marker_page.name FROM (' || v_batch_query_strict || ') marker_page LIMIT 1';
        END IF;
    END IF;

    -- ========================================================================
    -- SEEK INITIALIZATION: Determine starting position
    -- ========================================================================
    IF v_start = '' THEN
        IF v_is_asc THEN
            v_next_seek := v_prefix;
        ELSE
            -- DESC without cursor performs one specialized initial seek so
            -- partial current-version and delete-marker indexes remain available.
            EXECUTE format(
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1%s%s ORDER BY o.name COLLATE "C" DESC LIMIT 1',
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND o.name COLLATE "C" >= $2 AND o.name COLLATE "C" < $3'
                    ELSE ''
                END,
                v_version_filter
            )
            INTO v_next_seek
            USING _bucket_id, v_prefix, v_upper_bound;

            IF v_next_seek IS NOT NULL THEN
                v_next_seek := v_next_seek || delimiter_param;
            ELSE
                RETURN;
            END IF;
        END IF;
    ELSE
        -- Folder continuation tokens retain their trailing delimiter. A
        -- delimiter-less startAfter is always a literal key boundary.
        v_cursor_is_folder := delimiter_param <> ''
            AND v_start_relative <> ''
            AND right(v_start_relative, length(delimiter_param)) = delimiter_param;

        IF v_cursor_is_folder THEN
            v_next_seek := CASE
                WHEN right(v_start, length(delimiter_param)) = delimiter_param
                    THEN v_start
                ELSE v_start || delimiter_param
            END;
            IF v_is_asc THEN
                v_next_seek := left(v_next_seek, -1)
                    || chr(ascii(right(v_next_seek, 1)) + 1);
            END IF;
            v_next_seek_strict := NOT v_is_asc;
        ELSE
            -- leaf object: when v_multi_row, stay on v_start with the
            -- caller-supplied tiebreak so a page boundary mid-key resumes
            -- that key's remaining rows instead of skipping them. Truncate
            -- to milliseconds like every other v_next_seek_at assignment -
            -- harmless today since object.ts's cursor always round-trips
            -- through JS Date first, but this shouldn't rely on that.
            IF v_multi_row THEN
                v_next_seek := v_start;
                v_next_seek_at := date_trunc('milliseconds', next_token_archived_at);
                v_next_seek_version := coalesce(next_token_version, '');
                v_next_seek_strict := coalesce(next_token, '') = '';
            ELSIF v_is_asc THEN
                v_next_seek := v_start;
                v_next_seek_strict := true;
            ELSE
                v_next_seek := v_start;
            END IF;
        END IF;
    END IF;

    -- ========================================================================
    -- MAIN LOOP: Hybrid peek-then-batch algorithm
    -- Uses STATIC SQL for peek (hot path) and DYNAMIC SQL for batch
    -- ========================================================================
    LOOP
        EXIT WHEN v_count >= max_keys;

        v_previous_seek := v_next_seek;
        v_previous_seek_at := v_next_seek_at;
        v_previous_seek_version := v_next_seek_version;
        v_previous_count := v_count;

        -- STEP 1: PEEK using STATIC SQL (plan cached, very fast)
        -- v_multi_row is branched here (rather than folded into the WHERE
        -- clause as a bound parameter) so each concrete query keeps an
        -- unconditional seek predicate - once PL/pgSQL switches to its
        -- cached generic plan (after 5 calls), a parameter-gated
        -- "(NOT v_multi_row AND name >= $x) OR (v_multi_row AND ...)"
        -- predicate stops the planner from using name as an index
        -- condition at all, degrading every subsequent peek to a full
        -- index scan filtered row-by-row instead of a bounded range scan.
        -- v_multi_row's seek predicate is a keyset tuple comparison
        -- ("name > x OR (name = x AND tiebreak)") - Postgres does not
        -- split this OR into indexable form even with fully literal
        -- values, so it falls back to a full scan filtered row-by-row.
        -- Splitting it into two independently-indexable branches (exact
        -- name match with the tiebreak filter, vs. strictly-past name)
        -- combined with UNION ALL lets each branch keep name as a real
        -- index condition; the outer ORDER BY/LIMIT picks whichever of
        -- the (at most 2) rows sorts first.
        IF delete_markers = 'only' THEN
            EXECUTE CASE WHEN v_next_seek_strict AND NOT v_multi_row
                THEN v_delete_marker_peek_query_strict
                ELSE v_delete_marker_peek_query
            END
                INTO v_peek_name
                USING _bucket_id, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix) ELSE v_prefix END,
                    1, v_next_seek_at, v_next_seek_version, v_next_seek_strict;
        ELSIF v_multi_row THEN
            IF v_is_asc THEN
                IF v_upper_bound IS NOT NULL THEN
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND o.name COLLATE "C" < v_upper_bound
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" > v_next_seek AND o.name COLLATE "C" < v_upper_bound
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" ASC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" > v_next_seek
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" ASC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSE
                IF v_upper_bound IS NOT NULL THEN
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND o.name COLLATE "C" >= v_prefix
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" < v_next_seek AND o.name COLLATE "C" >= v_prefix
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" DESC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" DESC LIMIT 1;
                ELSE
                    SELECT sub.name INTO v_peek_name FROM (
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" = v_next_seek
                           AND NOT v_next_seek_strict
                           AND (v_next_seek_at IS NULL
                                OR COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) < v_next_seek_at
                                OR (COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) = v_next_seek_at
                                    AND COALESCE(o.version, '') > v_next_seek_version))
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY COALESCE(date_trunc('milliseconds', o.archived_at), 'infinity'::timestamptz) DESC, COALESCE(o.version, '') ASC LIMIT 1)
                        UNION ALL
                        (SELECT o.name FROM storage.objects o
                         WHERE o.bucket_id = _bucket_id AND o.name COLLATE "C" < v_next_seek
                           AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                           AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                           AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                           AND (delete_markers != 'only' OR o.is_delete_marker)
                         ORDER BY o.name COLLATE "C" DESC LIMIT 1)
                    ) sub ORDER BY sub.name COLLATE "C" DESC LIMIT 1;
                END IF;
            END IF;
        ELSE
            -- Single-row mode is always noncurrent_versions='exclude'. Keep
            -- this predicate literal so generic plans use the current index.
            IF v_is_asc THEN
                IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" > v_next_seek
                      AND o.name COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSIF v_next_seek_strict THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" > v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSIF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" >= v_next_seek
                      AND o.name COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" >= v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSE
                IF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" < v_next_seek
                      AND o.name COLLATE "C" >= v_prefix
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" DESC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = _bucket_id
                      AND o.name COLLATE "C" < v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                      AND (delete_markers != 'only' OR o.is_delete_marker)
                    ORDER BY o.name COLLATE "C" DESC LIMIT 1;
                END IF;
            END IF;
        END IF;

        EXIT WHEN v_peek_name IS NULL;

        -- STEP 2: Check if this is a FOLDER or FILE
        v_common_prefix := storage.get_common_prefix(v_peek_name, v_prefix, delimiter_param);

        IF v_common_prefix IS NOT NULL THEN
            -- FOLDER: Emit and skip to next folder (no heap access needed)
            name := v_common_prefix;
            id := NULL;
            updated_at := NULL;
            created_at := NULL;
            last_accessed_at := NULL;
            metadata := NULL;
            version := NULL;
            archived_at := NULL;
            is_delete_marker := NULL;
            is_versioned := NULL;
            RETURN NEXT;
            v_count := v_count + 1;

            -- Advance seek past the folder range
            IF v_is_asc THEN
                v_next_seek := left(v_common_prefix, -1)
                    || chr(ascii(right(v_common_prefix, 1)) + 1);
            ELSE
                v_next_seek := v_common_prefix;
            END IF;
            v_next_seek_at := NULL;
            v_next_seek_version := '';
            v_next_seek_strict := NOT v_is_asc;
        ELSE
            -- FILE: Batch fetch using DYNAMIC SQL (overhead amortized over many rows)
            -- For ASC: upper_bound is the exclusive upper limit (< condition)
            -- For DESC: prefix is the inclusive lower limit (>= condition)
            FOR v_current IN EXECUTE CASE WHEN v_next_seek_strict AND NOT v_multi_row THEN v_batch_query_strict ELSE v_batch_query END
                USING _bucket_id, v_next_seek,
                CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix) ELSE v_prefix END, v_file_batch_size, v_next_seek_at, v_next_seek_version,
                v_next_seek_strict
            LOOP
                v_common_prefix := storage.get_common_prefix(v_current.name, v_prefix, delimiter_param);

                IF v_common_prefix IS NOT NULL THEN
                    -- Hit a folder: exit batch, let peek handle it. Reset
                    -- strict mode too it may have been set by an earlier
                    -- row in this same batch (see the single-row ASC advance
                    -- below), and v_next_seek here is the folder-triggering
                    -- row's own name, which the next peek must find inclusively.
                    v_next_seek := CASE
                        WHEN v_is_asc THEN v_current.name
                        ELSE v_current.name || delimiter_param
                    END;
                    v_next_seek_at := NULL;
                    v_next_seek_version := '';
                    v_next_seek_strict := false;
                    EXIT;
                END IF;

                -- Emit file
                name := v_current.name;
                id := v_current.id;
                updated_at := v_current.updated_at;
                created_at := v_current.created_at;
                last_accessed_at := v_current.last_accessed_at;
                metadata := v_current.metadata;
                version := v_current.version;
                archived_at := v_current.archived_at;
                is_delete_marker := v_current.is_delete_marker;
                is_versioned := v_current.is_versioned;
                RETURN NEXT;
                v_count := v_count + 1;

                -- when v_multi_row, stay on this name and record its
                -- archived_at as the new tiebreak so remaining rows for the
                -- same key are picked up before moving to the next name
                IF v_multi_row THEN
                    v_next_seek := v_current.name;
                    v_next_seek_at := COALESCE(date_trunc('milliseconds', v_current.archived_at), 'infinity'::timestamptz);
                    v_next_seek_version := COALESCE(v_current.version, '');
                    v_next_seek_strict := false;
                ELSIF v_is_asc THEN
                    -- Appending the delimiter as a fake lexical successor
                    -- would skip a real key like `name || '!'` (or any
                    -- character sorting below the delimiter), which sorts
                    -- between `name` and `name || delimiter`. Track the real
                    -- name and mark the next comparison strict instead.
                    v_next_seek := v_current.name;
                    v_next_seek_strict := true;
                ELSE
                    v_next_seek := v_current.name;
                END IF;

                EXIT WHEN v_count >= max_keys;
            END LOOP;
        END IF;

        IF v_count = v_previous_count
           AND v_next_seek IS NOT DISTINCT FROM v_previous_seek
           AND v_next_seek_at IS NOT DISTINCT FROM v_previous_seek_at
           AND v_next_seek_version IS NOT DISTINCT FROM v_previous_seek_version THEN
            RAISE EXCEPTION 'storage.list_objects_with_delimiter made no progress at seek (%, %, %)',
                v_next_seek, v_next_seek_at, v_next_seek_version;
        END IF;
    END LOOP;
END;
$_$;


ALTER FUNCTION storage.list_objects_with_delimiter(_bucket_id text, prefix_param text, delimiter_param text, max_keys integer, start_after text, next_token text, sort_order text, noncurrent_versions text, delete_markers text, next_token_archived_at timestamp with time zone, next_token_version text) OWNER TO supabase_storage_admin;

--
-- Name: operation(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.operation() RETURNS text
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
    RETURN current_setting('storage.operation', true);
END;
$$;


ALTER FUNCTION storage.operation() OWNER TO supabase_storage_admin;

--
-- Name: protect_active_lifecycle_states(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.protect_active_lifecycle_states() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM storage.bucket_lifecycle_states
        WHERE bucket_id = OLD.id
          AND NOT (
              continuation IS NULL
              OR (continuation @> '{"continuationVersion": 1}' AND continuation #> '{batch,inFlight}' IS NULL)
          )
    ) THEN
        RAISE EXCEPTION 'update or delete on table "buckets" violates foreign key constraint "bucket_lifecycle_states_bucket_id_fkey" on table "bucket_lifecycle_states"'
            USING ERRCODE = 'foreign_key_violation',
                  DETAIL = format('Key (id)=(%s) is still referenced from table "bucket_lifecycle_states".', OLD.id),
                  SCHEMA = 'storage',
                  TABLE = 'bucket_lifecycle_states',
                  CONSTRAINT = 'bucket_lifecycle_states_bucket_id_fkey';
    END IF;
    RETURN OLD;
END;
$$;


ALTER FUNCTION storage.protect_active_lifecycle_states() OWNER TO supabase_storage_admin;

--
-- Name: protect_bucket_control_columns(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.protect_bucket_control_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  configuration_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lifecycle_configuration IS NOT NULL
       OR NEW.lifecycle_configuration_generation IS NOT NULL THEN
      IF NOT pg_has_role(current_user, TG_ARGV[0], 'MEMBER') THEN
        RAISE EXCEPTION 'only members of the configured storage service role may insert lifecycle policy state'
          USING ERRCODE = '42501',
                HINT = format(
                  'Insert with both lifecycle columns NULL and configure lifecycle through the Storage API afterward, or insert as a member of %I.',
                  TG_ARGV[0]
                );
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  configuration_changed =
    OLD.lifecycle_configuration IS DISTINCT FROM NEW.lifecycle_configuration
    OR OLD.lifecycle_configuration_generation IS DISTINCT FROM NEW.lifecycle_configuration_generation;

  IF NOT configuration_changed THEN
    RETURN NEW;
  END IF;

  IF NEW.type IS DISTINCT FROM 'STANDARD' THEN
    RAISE EXCEPTION 'bucket versioning and lifecycle controls require a Standard bucket'
      USING ERRCODE = '0A000';
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     AND NEW.lifecycle_configuration_generation IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     OR NEW.lifecycle_configuration_generation IS NULL
     OR OLD.lifecycle_configuration IS NOT DISTINCT FROM NEW.lifecycle_configuration
     OR OLD.lifecycle_configuration_generation IS NOT DISTINCT FROM NEW.lifecycle_configuration_generation THEN
    RAISE EXCEPTION 'a changed lifecycle policy requires a new non-null generation'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION storage.protect_bucket_control_columns() OWNER TO supabase_storage_admin;

--
-- Name: protect_delete(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.protect_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Check if storage.allow_delete_query is set to 'true'
    IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true' THEN
        RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
            USING HINT = 'This prevents accidental data loss from orphaned objects.',
                  ERRCODE = '42501';
    END IF;
    RETURN NULL;
END;
$$;


ALTER FUNCTION storage.protect_delete() OWNER TO supabase_storage_admin;

--
-- Name: reconcile_lifecycle_state(text, boolean); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
    bucket storage.buckets%ROWTYPE;
    active boolean;
    idle boolean;
    state_generation uuid;
BEGIN
    SELECT * INTO bucket FROM storage.buckets WHERE id = target_bucket_id FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT continuation IS NULL OR (
               continuation @> '{"continuationVersion": 1}'
               AND continuation #> '{batch,inFlight}' IS NULL
           ), generation
    INTO idle, state_generation
    FROM storage.bucket_lifecycle_states
    WHERE bucket_id = target_bucket_id
    FOR UPDATE;

    IF bucket.lifecycle_configuration IS NULL THEN
        DELETE FROM storage.bucket_lifecycle_states
        WHERE bucket_id = target_bucket_id
          AND idle IS TRUE;

        UPDATE storage.bucket_lifecycle_states
        SET next_run_at = clock_timestamp(), updated_at = clock_timestamp()
        WHERE bucket_id = target_bucket_id
          AND idle IS NOT TRUE;
        RETURN;
    END IF;

    active := bucket.versioning_status <> 'DISABLED'
        AND bucket.lifecycle_configuration @> '{"rules":[{"status":"Enabled"}]}'::jsonb;

    -- The state row records the generation it was reconciled with so callers need not detect
    -- policy changes. Rows without a recorded generation keep their work.
    policy_changed := policy_changed OR (
        state_generation IS NOT NULL AND state_generation <> bucket.lifecycle_configuration_generation
    );

    INSERT INTO storage.bucket_lifecycle_states AS state (bucket_id, generation, next_run_at)
    VALUES (bucket.id, bucket.lifecycle_configuration_generation, CASE WHEN active THEN clock_timestamp() END)
    ON CONFLICT (bucket_id) DO UPDATE
    SET next_run_at = CASE
            WHEN policy_changed THEN
                CASE WHEN active OR idle IS NOT TRUE THEN clock_timestamp() END
            ELSE EXCLUDED.next_run_at
        END,
        generation = EXCLUDED.generation,
        claim_id = CASE WHEN policy_changed AND idle IS TRUE
                        THEN NULL ELSE state.claim_id END,
        claim_until = CASE WHEN policy_changed AND idle IS TRUE
                           THEN NULL ELSE state.claim_until END,
        continuation = CASE WHEN policy_changed AND idle IS TRUE
                            THEN NULL ELSE state.continuation END,
        failure_count = CASE WHEN policy_changed AND idle IS TRUE
                             THEN 0 ELSE state.failure_count END,
        last_error = CASE WHEN policy_changed AND idle IS TRUE
                          THEN NULL ELSE state.last_error END,
        updated_at = clock_timestamp()
    WHERE policy_changed OR (state.next_run_at IS NULL AND EXCLUDED.next_run_at IS NOT NULL);
END;
$$;


ALTER FUNCTION storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) OWNER TO supabase_storage_admin;

--
-- Name: search(text, text, integer, integer, integer, text, text, text, text, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.search(prefix text, bucketname text, limits integer DEFAULT 100, levels integer DEFAULT 1, offsets integer DEFAULT 0, search text DEFAULT ''::text, sortcolumn text DEFAULT 'name'::text, sortorder text DEFAULT 'asc'::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text) RETURNS TABLE(name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_peek_name TEXT;
    v_current RECORD;
    v_common_prefix TEXT;
    v_delimiter CONSTANT TEXT := '/';

    -- Configuration
    v_limit INT;
    v_prefix TEXT;
    v_prefix_lower TEXT;
    v_prefix_len INT;
    v_prefix_start INT;
    v_combined_levels INT;
    v_is_asc BOOLEAN;
    v_order_by TEXT;
    v_sort_order TEXT;
    v_upper_bound TEXT;
    v_file_batch_size INT;
    v_version_filter TEXT;
    v_multi_row BOOLEAN;

    -- Dynamic SQL for batch query only
    v_batch_query TEXT;
    v_delete_marker_peek_query TEXT;
    v_delete_marker_peek_query_strict TEXT;

    -- Seek state
    v_next_seek TEXT;
    v_next_seek_at TIMESTAMPTZ;
    v_next_seek_version TEXT;
    v_next_seek_strict BOOLEAN := false;
    v_count INT := 0;
    v_skipped INT := 0;
    v_previous_seek TEXT;
    v_previous_seek_at TIMESTAMPTZ;
    v_previous_seek_version TEXT;
    v_previous_count INT;
    v_previous_skipped INT;
BEGIN
    -- ========================================================================
    -- INITIALIZATION
    -- ========================================================================
    v_limit := LEAST(coalesce(limits, 100), 1500);
    v_prefix := coalesce(prefix, '') || coalesce(search, '');
    v_prefix_lower := lower(v_prefix);
    v_prefix_len := length(coalesce(prefix, ''));
    v_prefix_start := coalesce(array_length(string_to_array(coalesce(prefix, ''), v_delimiter), 1), 1);
    v_combined_levels := coalesce(array_length(string_to_array(v_prefix, v_delimiter), 1), 1);
    v_is_asc := lower(coalesce(sortorder, 'asc')) = 'asc';
    v_file_batch_size := LEAST(GREATEST(v_limit * 2, 100), 1000);
    v_next_seek_at := NULL;
    v_next_seek_version := '';

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    v_multi_row := noncurrent_versions IN ('only', 'include');

    v_version_filter := '';
    IF noncurrent_versions = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NULL';
    ELSIF noncurrent_versions = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.archived_at IS NOT NULL';
    END IF;
    IF delete_markers = 'exclude' THEN
        v_version_filter := v_version_filter || ' AND NOT o.is_delete_marker';
    ELSIF delete_markers = 'only' THEN
        v_version_filter := v_version_filter || ' AND o.is_delete_marker';
    END IF;

    -- Validate sort column
    CASE lower(coalesce(sortcolumn, 'name'))
        WHEN 'name' THEN v_order_by := 'name';
        WHEN 'updated_at' THEN v_order_by := 'updated_at';
        WHEN 'created_at' THEN v_order_by := 'created_at';
        WHEN 'last_accessed_at' THEN v_order_by := 'last_accessed_at';
        ELSE v_order_by := 'name';
    END CASE;

    v_sort_order := CASE WHEN v_is_asc THEN 'asc' ELSE 'desc' END;

    -- ========================================================================
    -- NON-NAME SORTING: Use path_tokens approach
    -- ========================================================================
    IF v_order_by != 'name' THEN
        RETURN QUERY EXECUTE format(
            $sql$
            WITH folders AS (
                SELECT array_to_string(path_tokens[$1:$2], '/') AS folder
                FROM storage.objects
                WHERE objects.name ILIKE $3 || '%%'
                  AND bucket_id = $4
                  AND array_length(objects.path_tokens, 1) <> $2
                  AND ($7 != 'exclude' OR objects.archived_at IS NULL)
                  AND ($7 != 'only' OR objects.archived_at IS NOT NULL)
                  AND ($8 != 'exclude' OR NOT objects.is_delete_marker)
                  AND ($8 != 'only' OR objects.is_delete_marker)
                GROUP BY folder
                ORDER BY folder %s
            )
            (SELECT folder AS "name",
                   NULL::uuid AS id,
                   NULL::timestamptz AS updated_at,
                   NULL::timestamptz AS created_at,
                   NULL::timestamptz AS last_accessed_at,
                   NULL::jsonb AS metadata,
                   NULL::text AS version,
                   NULL::timestamptz AS archived_at,
                   NULL::boolean AS is_delete_marker,
                   NULL::boolean AS is_versioned FROM folders)
            UNION ALL
            (SELECT array_to_string(path_tokens[$1:$2], '/') AS "name",
                   id, updated_at, created_at, last_accessed_at, metadata,
                   version, archived_at, is_delete_marker, is_versioned
             FROM storage.objects
             WHERE objects.name ILIKE $3 || '%%'
               AND bucket_id = $4
               AND array_length(objects.path_tokens, 1) = $2
               AND ($7 != 'exclude' OR objects.archived_at IS NULL)
               AND ($7 != 'only' OR objects.archived_at IS NOT NULL)
               AND ($8 != 'exclude' OR NOT objects.is_delete_marker)
               AND ($8 != 'only' OR objects.is_delete_marker)
             -- name, then version, as tiebreaks so two versions of the same
             -- key tying on the sort column still sort deterministically
             ORDER BY %I %s, name COLLATE "C" %s, COALESCE(version, '') %s)
            LIMIT $5 OFFSET $6
            $sql$, v_sort_order, v_order_by, v_sort_order, v_sort_order, v_sort_order
        ) USING v_prefix_start, v_combined_levels, v_prefix, bucketname, v_limit, offsets, noncurrent_versions, delete_markers;
        RETURN;
    END IF;

    -- ========================================================================
    -- NAME SORTING: Hybrid skip-scan with batch optimization
    -- ========================================================================

    -- Calculate upper bound for prefix filtering
    IF v_prefix_lower = '' THEN
        v_upper_bound := NULL;
    ELSIF right(v_prefix_lower, 1) = v_delimiter THEN
        v_upper_bound := left(v_prefix_lower, -1) || chr(ascii(v_delimiter) + 1);
    ELSE
        v_upper_bound := left(v_prefix_lower, -1) || chr(ascii(right(v_prefix_lower, 1)) + 1);
    END IF;

    -- Build a resume-safe batch query. The exact-name branch returns remaining
    -- versions after the current (archived_at, version) boundary; the strict
    -- name branch returns subsequent keys. UNION ALL keeps both predicates
    -- independently indexable.
    IF v_is_asc THEN
        IF v_upper_bound IS NOT NULL THEN
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" > $2 AND lower(o.name) COLLATE "C" < $3' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" ASC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        ELSE
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" > $2' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" ASC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        END IF;
    ELSE
        IF v_upper_bound IS NOT NULL THEN
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" < $2 AND lower(o.name) COLLATE "C" >= $3' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" DESC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        ELSE
            v_batch_query := 'SELECT * FROM (' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" = $2 AND ($5::timestamptz IS NULL OR COALESCE(o.archived_at, ''infinity''::timestamptz) < $5 OR (COALESCE(o.archived_at, ''infinity''::timestamptz) = $5 AND COALESCE(o.version, '''') > $6))' ||
                v_version_filter || ' ORDER BY COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4) UNION ALL ' ||
                '(SELECT o.name, o.id, o.updated_at, o.created_at, o.last_accessed_at, o.metadata, o.version, o.archived_at, o.is_delete_marker, o.is_versioned FROM storage.objects o ' ||
                'WHERE o.bucket_id = $1 AND lower(o.name) COLLATE "C" < $2' || v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC, COALESCE(o.archived_at, ''infinity''::timestamptz) DESC, COALESCE(o.version, '''') ASC LIMIT $4)' ||
                ') sub ORDER BY lower(sub.name) COLLATE "C" DESC, COALESCE(sub.archived_at, ''infinity''::timestamptz) DESC, COALESCE(sub.version, '''') ASC LIMIT $4';
        END IF;
    END IF;

    -- Keep the delete-marker predicate literal so the cached generic
    -- plan can use idx_objects_delete_markers during the main-loop peek.
    IF delete_markers = 'only' THEN
        IF v_multi_row THEN
            v_delete_marker_peek_query :=
                'SELECT marker_page.name FROM (' || v_batch_query || ') marker_page LIMIT 1';
        ELSIF v_is_asc THEN
            -- Two separate literal query strings, not one gated by a bound
            -- boolean: folding "$n AND op1 OR NOT $n AND op2" into a single
            -- query defeats the generic plan's ability to push either
            -- comparison into the index. Branching in PL/pgSQL control flow
            -- instead keeps each query's index condition intact.
            v_delete_marker_peek_query :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" >= $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" < $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1';
            -- Strict variant: used once the single-row ASC batch advance
            -- (below) has left v_next_seek pointing at the last row already
            -- emitted, so a plain >= would re-match it forever.
            v_delete_marker_peek_query_strict :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" > $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" < $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1';
        ELSE
            v_delete_marker_peek_query :=
                'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1 ' ||
                'AND lower(o.name) COLLATE "C" < $2' ||
                CASE WHEN v_upper_bound IS NOT NULL
                    THEN ' AND lower(o.name) COLLATE "C" >= $3'
                    ELSE ''
                END ||
                v_version_filter ||
                ' ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1';
        END IF;
    END IF;

    -- Initialize seek position
    IF v_is_asc THEN
        v_next_seek := v_prefix_lower;
    ELSE
        -- DESC performs one specialized initial seek so partial current-version
        -- and delete-marker indexes remain available.
        EXECUTE format(
            'SELECT o.name FROM storage.objects o WHERE o.bucket_id = $1%s%s ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1',
            CASE WHEN v_upper_bound IS NOT NULL
                THEN ' AND lower(o.name) COLLATE "C" >= $2 AND lower(o.name) COLLATE "C" < $3'
                ELSE ''
            END,
            v_version_filter
        )
        INTO v_peek_name
        USING bucketname, v_prefix_lower, v_upper_bound;

        IF v_peek_name IS NOT NULL THEN
            v_next_seek := lower(v_peek_name) || v_delimiter;
        ELSE
            RETURN;
        END IF;
    END IF;

    -- ========================================================================
    -- MAIN LOOP: Hybrid peek-then-batch algorithm
    -- Uses STATIC SQL for peek (hot path) and DYNAMIC SQL for batch and
    -- the delete-marker-only path
    -- ========================================================================
    LOOP
        EXIT WHEN v_count >= v_limit;

        v_previous_seek := v_next_seek;
        v_previous_seek_at := v_next_seek_at;
        v_previous_seek_version := v_next_seek_version;
        v_previous_count := v_count;
        v_previous_skipped := v_skipped;

        -- STEP 1: PEEK
        v_peek_name := NULL;
        IF delete_markers = 'only' THEN
            EXECUTE CASE WHEN v_next_seek_strict
                THEN v_delete_marker_peek_query_strict
                ELSE v_delete_marker_peek_query
            END
                INTO v_peek_name
                USING bucketname, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix_lower) ELSE v_prefix_lower END,
                    1, v_next_seek_at, v_next_seek_version;
        ELSIF v_multi_row AND v_next_seek_at IS NOT NULL THEN
            SELECT o.name INTO v_peek_name
            FROM storage.objects o
            WHERE o.bucket_id = bucketname
              AND lower(o.name) COLLATE "C" = v_next_seek
              AND (COALESCE(o.archived_at, 'infinity'::timestamptz) < v_next_seek_at
                   OR (COALESCE(o.archived_at, 'infinity'::timestamptz) = v_next_seek_at
                       AND COALESCE(o.version, '') > v_next_seek_version))
              AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
              AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
              AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
              AND (delete_markers != 'only' OR o.is_delete_marker)
            ORDER BY COALESCE(o.archived_at, 'infinity'::timestamptz) DESC,
                     COALESCE(o.version, '') ASC
            LIMIT 1;

            -- The current key is exhausted. Clear its version boundary and
            -- make the following ASC name peek strict. Appending '/' is not a
            -- valid lexical successor because keys ending in characters such
            -- as '!' sort between the exhausted name and name || '/'.
            IF v_peek_name IS NULL THEN
                IF v_is_asc THEN
                    v_next_seek_strict := true;
                END IF;
                v_next_seek_at := NULL;
                v_next_seek_version := '';
            END IF;
        END IF;

        -- Single-row mode is always noncurrent_versions='exclude'. Keep the
        -- current-row predicate literal so generic plans use the current index.
        IF delete_markers != 'only' AND v_peek_name IS NULL AND NOT v_multi_row THEN
            IF v_is_asc THEN
                IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSIF v_next_seek_strict THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSIF v_upper_bound IS NOT NULL THEN
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                ELSE
                    SELECT o.name INTO v_peek_name FROM storage.objects o
                    WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek
                      AND o.archived_at IS NULL
                      AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                    ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
                END IF;
            ELSIF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek AND lower(o.name) COLLATE "C" >= v_prefix_lower
                  AND o.archived_at IS NULL
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek
                  AND o.archived_at IS NULL
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            END IF;
        ELSIF delete_markers != 'only' AND v_peek_name IS NULL AND v_is_asc THEN
            IF v_next_seek_strict AND v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSIF v_next_seek_strict THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" > v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSIF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek AND lower(o.name) COLLATE "C" < v_upper_bound
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" >= v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" ASC LIMIT 1;
            END IF;
        ELSIF delete_markers != 'only' AND v_peek_name IS NULL THEN
            IF v_upper_bound IS NOT NULL THEN
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek AND lower(o.name) COLLATE "C" >= v_prefix_lower
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            ELSE
                SELECT o.name INTO v_peek_name FROM storage.objects o
                WHERE o.bucket_id = bucketname AND lower(o.name) COLLATE "C" < v_next_seek
                  AND (noncurrent_versions != 'exclude' OR o.archived_at IS NULL)
                  AND (noncurrent_versions != 'only' OR o.archived_at IS NOT NULL)
                  AND (delete_markers != 'exclude' OR NOT o.is_delete_marker)
                  AND (delete_markers != 'only' OR o.is_delete_marker)
                ORDER BY lower(o.name) COLLATE "C" DESC LIMIT 1;
            END IF;
        END IF;

        EXIT WHEN v_peek_name IS NULL;

        -- If the peek landed on a different key than we were tracking, any
        -- version boundary belongs to the OLD key and must not leak into the
        -- new one - e.g. the deleteMarkers='only' peek doesn't know or care
        -- whether it's continuing the same key or jumping to a new one, so
        -- it never clears these itself.
        IF lower(v_peek_name) IS DISTINCT FROM v_next_seek THEN
            v_next_seek_at := NULL;
            v_next_seek_version := '';
        END IF;

        -- The peek is authoritative for the next key to process. This is
        -- especially important after exhausting a multi-version key: the
        -- version boundary has been cleared, so executing the batch against
        -- a stale v_next_seek would replay every version of that old key.
        v_next_seek := lower(v_peek_name);
        v_next_seek_strict := false;

        -- STEP 2: Check if this is a FOLDER or FILE
        v_common_prefix := storage.get_common_prefix(lower(v_peek_name), v_prefix_lower, v_delimiter);

        IF v_common_prefix IS NOT NULL THEN
            -- FOLDER: Handle offset, emit if needed, skip to next folder
            IF v_skipped < offsets THEN
                v_skipped := v_skipped + 1;
            ELSE
                name := substring(rtrim(storage.get_common_prefix(v_peek_name, v_prefix, v_delimiter), v_delimiter) from v_prefix_len + 1);
                id := NULL;
                updated_at := NULL;
                created_at := NULL;
                last_accessed_at := NULL;
                metadata := NULL;
                version := NULL;
                archived_at := NULL;
                is_delete_marker := NULL;
                is_versioned := NULL;
                RETURN NEXT;
                v_count := v_count + 1;
            END IF;

            -- Advance seek past the folder range
            IF v_is_asc THEN
                v_next_seek := lower(left(v_common_prefix, -1)) || chr(ascii(v_delimiter) + 1);
            ELSE
                v_next_seek := lower(v_common_prefix);
            END IF;
            v_next_seek_at := NULL;
            v_next_seek_version := '';
        ELSE
            -- FILE: Batch fetch using DYNAMIC SQL (overhead amortized over many rows)
            -- For ASC: upper_bound is the exclusive upper limit (< condition)
            -- For DESC: prefix_lower is the inclusive lower limit (>= condition)
            FOR v_current IN EXECUTE v_batch_query
                USING bucketname, v_next_seek,
                    CASE WHEN v_is_asc THEN COALESCE(v_upper_bound, v_prefix_lower) ELSE v_prefix_lower END, v_file_batch_size,
                    v_next_seek_at, v_next_seek_version
            LOOP
                v_common_prefix := storage.get_common_prefix(lower(v_current.name), v_prefix_lower, v_delimiter);

                IF v_common_prefix IS NOT NULL THEN
                    -- Hit a folder: exit batch, let peek handle it. Reset
                    -- strict mode too - it may have been set by an earlier
                    -- row in this same batch (see the single-row ASC advance
                    -- below), and v_next_seek here is the folder-triggering
                    -- row's own name, which the next peek must find inclusively.
                    v_next_seek := CASE
                        WHEN v_is_asc THEN lower(v_current.name)
                        ELSE lower(v_current.name) || v_delimiter
                    END;
                    v_next_seek_at := NULL;
                    v_next_seek_version := '';
                    v_next_seek_strict := false;
                    EXIT;
                END IF;

                -- Handle offset skipping
                IF v_skipped < offsets THEN
                    v_skipped := v_skipped + 1;
                ELSE
                    -- Emit file
                    name := substring(v_current.name from v_prefix_len + 1);
                    id := v_current.id;
                    updated_at := v_current.updated_at;
                    created_at := v_current.created_at;
                    last_accessed_at := v_current.last_accessed_at;
                    metadata := v_current.metadata;
                    version := v_current.version;
                    archived_at := v_current.archived_at;
                    is_delete_marker := v_current.is_delete_marker;
                    is_versioned := v_current.is_versioned;
                    RETURN NEXT;
                    v_count := v_count + 1;
                END IF;

                -- Multi-row mode must remain on this key until all of its
                -- versions have crossed the internal batch boundary.
                IF v_multi_row THEN
                    v_next_seek := lower(v_current.name);
                    v_next_seek_at := COALESCE(v_current.archived_at, 'infinity'::timestamptz);
                    v_next_seek_version := COALESCE(v_current.version, '');
                ELSIF v_is_asc THEN
                    -- Appending the delimiter as a fake lexical successor would
                    -- skip a real key like `name || '!'` (or any character
                    -- sorting below the delimiter), which sorts between `name`
                    -- and `name || delimiter`. Track the real name and mark the
                    -- next comparison strict instead - same fix as the
                    -- exhausted-key case above.
                    v_next_seek := lower(v_current.name);
                    v_next_seek_strict := true;
                ELSE
                    v_next_seek := lower(v_current.name);
                END IF;

                EXIT WHEN v_count >= v_limit;
            END LOOP;
        END IF;

        IF v_count = v_previous_count
           AND v_skipped = v_previous_skipped
           AND v_next_seek IS NOT DISTINCT FROM v_previous_seek
           AND v_next_seek_at IS NOT DISTINCT FROM v_previous_seek_at
           AND v_next_seek_version IS NOT DISTINCT FROM v_previous_seek_version THEN
            RAISE EXCEPTION 'storage.search made no progress at seek (%, %, %)',
                v_next_seek, v_next_seek_at, v_next_seek_version;
        END IF;
    END LOOP;
END;
$_$;


ALTER FUNCTION storage.search(prefix text, bucketname text, limits integer, levels integer, offsets integer, search text, sortcolumn text, sortorder text, noncurrent_versions text, delete_markers text) OWNER TO supabase_storage_admin;

--
-- Name: search_by_timestamp(text, text, integer, integer, text, text, text, text, text, text, text); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.search_by_timestamp(p_prefix text, p_bucket_id text, p_limit integer, p_level integer, p_start_after text, p_sort_order text, p_sort_column text, p_sort_column_after text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, p_start_after_version text DEFAULT ''::text) RETURNS TABLE(key text, name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $_$
DECLARE
    v_cursor_op text;
    v_query text;
    v_prefix text;
    v_prefix_pattern text;
    v_sort_order text;
    v_sort_column text;
    v_version_tiebreak text;
BEGIN
    v_prefix := coalesce(p_prefix, '');
    -- Keep the raw prefix for common-prefix calculations and escape only LIKE metacharacters.
    v_prefix_pattern := replace(v_prefix, chr(92), chr(92) || chr(92));
    v_prefix_pattern := replace(v_prefix_pattern, '%', chr(92) || '%');
    v_prefix_pattern := replace(v_prefix_pattern, '_', chr(92) || '_');

    -- COALESCE first: NULL NOT IN (...) evaluates to NULL (not TRUE), so a
    -- bare NOT IN check silently leaves an explicit NULL argument unreset.
    noncurrent_versions := COALESCE(noncurrent_versions, 'exclude');
    delete_markers := COALESCE(delete_markers, 'exclude');
    IF noncurrent_versions NOT IN ('exclude', 'only', 'include') THEN
        noncurrent_versions := 'exclude';
    END IF;
    IF delete_markers NOT IN ('exclude', 'only', 'include') THEN
        delete_markers := 'exclude';
    END IF;

    -- $9 is only populated in multi-row mode; it's always '' otherwise, so
    -- only use each row's real version as a tiebreak in multi-row mode.
    v_version_tiebreak := CASE WHEN noncurrent_versions IN ('only', 'include') THEN 'COALESCE(version, '''')' ELSE '''''' END;

    -- Defense-in-depth: this function is independently reachable and must
    -- not trust p_sort_order/p_sort_column to already be validated by a
    -- caller. Normalize to the same strict allow-list storage.search_v2
    -- uses before interpolating anything into dynamic SQL below.
    v_sort_order := lower(coalesce(p_sort_order, 'asc'));
    IF v_sort_order NOT IN ('asc', 'desc') THEN
        v_sort_order := 'asc';
    END IF;

    v_sort_column := lower(coalesce(p_sort_column, 'updated_at'));
    IF v_sort_column NOT IN ('updated_at', 'created_at') THEN
        v_sort_column := 'updated_at';
    END IF;

    IF v_sort_order = 'asc' THEN
        v_cursor_op := '>';
    ELSE
        v_cursor_op := '<';
    END IF;

    v_query := format($sql$
        WITH raw_objects AS (
            SELECT
                o.name AS obj_name,
                o.id AS obj_id,
                o.updated_at AS obj_updated_at,
                o.created_at AS obj_created_at,
                o.last_accessed_at AS obj_last_accessed_at,
                o.metadata AS obj_metadata,
                o.version AS obj_version,
                o.archived_at AS obj_archived_at,
                o.is_delete_marker AS obj_is_delete_marker,
                o.is_versioned AS obj_is_versioned,
                storage.get_common_prefix(o.name, $1, '/') AS common_prefix
            FROM storage.objects o
            WHERE o.bucket_id = $2
              AND o.name COLLATE "C" LIKE $10 || '%%'
              AND ($7 != 'exclude' OR o.archived_at IS NULL)
              AND ($7 != 'only' OR o.archived_at IS NOT NULL)
              AND ($8 != 'exclude' OR NOT o.is_delete_marker)
              AND ($8 != 'only' OR o.is_delete_marker)
        ),
        -- Aggregate common prefixes (folders)
        -- Both created_at and updated_at use MIN(obj_created_at) to match the old prefixes table behavior
        aggregated_prefixes AS (
            SELECT
                common_prefix AS name,
                NULL::uuid AS id,
                MIN(obj_created_at) AS updated_at,
                MIN(obj_created_at) AS created_at,
                NULL::timestamptz AS last_accessed_at,
                NULL::jsonb AS metadata,
                NULL::text AS version,
                NULL::timestamptz AS archived_at,
                NULL::boolean AS is_delete_marker,
                NULL::boolean AS is_versioned,
                TRUE AS is_prefix
            FROM raw_objects
            WHERE common_prefix IS NOT NULL
            GROUP BY common_prefix
        ),
        leaf_objects AS (
            SELECT
                obj_name AS name,
                obj_id AS id,
                obj_updated_at AS updated_at,
                obj_created_at AS created_at,
                obj_last_accessed_at AS last_accessed_at,
                obj_metadata AS metadata,
                obj_version AS version,
                obj_archived_at AS archived_at,
                obj_is_delete_marker AS is_delete_marker,
                obj_is_versioned AS is_versioned,
                FALSE AS is_prefix
            FROM raw_objects
            WHERE common_prefix IS NULL
        ),
        combined AS (
            SELECT * FROM aggregated_prefixes
            UNION ALL
            SELECT * FROM leaf_objects
        ),
        filtered AS (
            SELECT *
            FROM combined
            WHERE (
                $5 = ''
                OR ROW(
                    COALESCE(date_trunc('milliseconds', %I), 'epoch'::timestamptz),
                    name COLLATE "C",
                    %s
                ) %s ROW(
                    -- truncated the same way as the stored value above
                    date_trunc('milliseconds', COALESCE(NULLIF($6, '')::timestamptz, 'epoch'::timestamptz)),
                    $5,
                    $9
                )
            )
        )
        SELECT
            split_part(name, '/', $3) AS key,
            name,
            id,
            updated_at,
            created_at,
            last_accessed_at,
            metadata,
            version,
            archived_at,
            is_delete_marker,
            is_versioned
        FROM filtered
        ORDER BY
            COALESCE(date_trunc('milliseconds', %I), 'epoch'::timestamptz) %s,
            name COLLATE "C" %s,
            COALESCE(version, '') %s
        LIMIT $4
    $sql$,
        v_sort_column,
        v_version_tiebreak,
        v_cursor_op,
        v_sort_column,
        v_sort_order,
        v_sort_order,
        v_sort_order
    );

    -- version is the third tiebreak component for two versions of the same
    -- key tying on both timestamp and name (see filtered CTE / ORDER BY above)
    RETURN QUERY EXECUTE v_query
    USING v_prefix, p_bucket_id, p_level, p_limit, p_start_after, p_sort_column_after, noncurrent_versions, delete_markers, coalesce(p_start_after_version, ''), v_prefix_pattern;
END;
$_$;


ALTER FUNCTION storage.search_by_timestamp(p_prefix text, p_bucket_id text, p_limit integer, p_level integer, p_start_after text, p_sort_order text, p_sort_column text, p_sort_column_after text, noncurrent_versions text, delete_markers text, p_start_after_version text) OWNER TO supabase_storage_admin;

--
-- Name: search_v2(text, text, integer, integer, text, text, text, text, text, text, timestamp with time zone, text, boolean); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.search_v2(prefix text, bucket_name text, limits integer DEFAULT 100, levels integer DEFAULT 1, start_after text DEFAULT ''::text, sort_order text DEFAULT 'asc'::text, sort_column text DEFAULT 'name'::text, sort_column_after text DEFAULT ''::text, noncurrent_versions text DEFAULT 'exclude'::text, delete_markers text DEFAULT 'exclude'::text, start_after_archived_at timestamp with time zone DEFAULT NULL::timestamp with time zone, start_after_version text DEFAULT ''::text, start_after_is_continuation boolean DEFAULT false) RETURNS TABLE(key text, name text, id uuid, updated_at timestamp with time zone, created_at timestamp with time zone, last_accessed_at timestamp with time zone, metadata jsonb, version text, archived_at timestamp with time zone, is_delete_marker boolean, is_versioned boolean)
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE
    v_sort_col text;
    v_sort_ord text;
    v_limit int;
BEGIN
    -- Cap limit to maximum of 1500 records
    v_limit := LEAST(coalesce(limits, 100), 1500);

    -- Validate and normalize sort_order
    v_sort_ord := lower(coalesce(sort_order, 'asc'));
    IF v_sort_ord NOT IN ('asc', 'desc') THEN
        v_sort_ord := 'asc';
    END IF;

    -- Validate and normalize sort_column
    v_sort_col := lower(coalesce(sort_column, 'name'));
    IF v_sort_col NOT IN ('name', 'updated_at', 'created_at') THEN
        v_sort_col := 'name';
    END IF;

    -- Route to appropriate implementation
    IF v_sort_col = 'name' THEN
        -- Use list_objects_with_delimiter for name sorting (most efficient: O(k * log n))
        RETURN QUERY
        SELECT
            split_part(l.name, '/', levels) AS key,
            l.name AS name,
            l.id,
            l.updated_at,
            l.created_at,
            l.last_accessed_at,
            l.metadata,
            l.version,
            l.archived_at,
            l.is_delete_marker,
            l.is_versioned
        FROM storage.list_objects_with_delimiter(
            bucket_name,
            coalesce(prefix, ''),
            '/',
            v_limit,
            CASE WHEN start_after_is_continuation THEN '' ELSE start_after END,
            CASE WHEN start_after_is_continuation THEN start_after ELSE '' END,
            v_sort_ord,
            noncurrent_versions,
            delete_markers,
            start_after_archived_at,
            start_after_version
        ) l;
    ELSE
        -- Use aggregation approach for timestamp sorting
        -- Not efficient for large datasets but supports correct pagination
        RETURN QUERY SELECT * FROM storage.search_by_timestamp(
            prefix, bucket_name, v_limit, levels, start_after,
            v_sort_ord, v_sort_col, sort_column_after,
            noncurrent_versions, delete_markers, start_after_version
        );
    END IF;
END;
$$;


ALTER FUNCTION storage.search_v2(prefix text, bucket_name text, limits integer, levels integer, start_after text, sort_order text, sort_column text, sort_column_after text, noncurrent_versions text, delete_markers text, start_after_archived_at timestamp with time zone, start_after_version text, start_after_is_continuation boolean) OWNER TO supabase_storage_admin;

--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW; 
END;
$$;


ALTER FUNCTION storage.update_updated_at_column() OWNER TO supabase_storage_admin;

--
-- Name: wake_lifecycle_state(); Type: FUNCTION; Schema: storage; Owner: supabase_storage_admin
--

CREATE FUNCTION storage.wake_lifecycle_state() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.lifecycle_configuration IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM storage.reconcile_lifecycle_state(NEW.id, false);
    RETURN NEW;
END;
$$;


ALTER FUNCTION storage.wake_lifecycle_state() OWNER TO supabase_storage_admin;

--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.app_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.app_settings OWNER TO postgres;

--
-- Name: battle_hits; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.battle_hits (
    id bigint NOT NULL,
    battle_id uuid NOT NULL,
    name text NOT NULL,
    pct numeric NOT NULL,
    fast boolean DEFAULT false NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.battle_hits OWNER TO postgres;

--
-- Name: battle_hits_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.battle_hits_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.battle_hits_id_seq OWNER TO postgres;

--
-- Name: battle_hits_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.battle_hits_id_seq OWNED BY public.battle_hits.id;


--
-- Name: battle_players; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.battle_players (
    battle_id uuid NOT NULL,
    student_id uuid NOT NULL,
    name text NOT NULL,
    ord integer[] NOT NULL,
    i integer DEFAULT 0 NOT NULL,
    shown_at timestamp with time zone,
    answers text[] NOT NULL,
    marks boolean[] NOT NULL,
    done boolean DEFAULT false NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.battle_players OWNER TO postgres;

--
-- Name: class_notes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.class_notes (
    class_id uuid NOT NULL,
    week text NOT NULL,
    date date,
    stuck text DEFAULT ''::text NOT NULL,
    equipment text DEFAULT ''::text NOT NULL,
    next text DEFAULT ''::text NOT NULL,
    photo text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT class_notes_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.class_notes OWNER TO postgres;

--
-- Name: class_plan_hist; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.class_plan_hist (
    id bigint NOT NULL,
    class_id uuid NOT NULL,
    d date NOT NULL,
    kind text NOT NULL,
    week text,
    t_start text,
    t_end text,
    note text,
    frozen_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.class_plan_hist OWNER TO postgres;

--
-- Name: class_plan_hist_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.class_plan_hist_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.class_plan_hist_id_seq OWNER TO postgres;

--
-- Name: class_plan_hist_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.class_plan_hist_id_seq OWNED BY public.class_plan_hist.id;


--
-- Name: classes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.classes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    level text NOT NULL,
    code text DEFAULT public.gen_class_code() NOT NULL,
    week text DEFAULT 'W1'::text NOT NULL,
    date date,
    "time" text,
    open boolean DEFAULT false NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    demo boolean DEFAULT false NOT NULL,
    finishing boolean DEFAULT false NOT NULL,
    sessions jsonb DEFAULT '{}'::jsonb NOT NULL,
    opened_at timestamp with time zone,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    demo_tasks text[] DEFAULT '{}'::text[] NOT NULL,
    games text[] DEFAULT '{}'::text[] NOT NULL,
    boss_carry numeric DEFAULT 1.0 NOT NULL,
    fin_day boolean DEFAULT false NOT NULL,
    first_day date,
    t_start text,
    t_end text,
    auto boolean DEFAULT false NOT NULL,
    extra jsonb DEFAULT '[]'::jsonb NOT NULL,
    cancel jsonb DEFAULT '[]'::jsonb NOT NULL,
    auto_day date,
    special text,
    review jsonb DEFAULT '[]'::jsonb NOT NULL,
    skip jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT classes_code_check CHECK ((code ~ '^\d{4,6}$'::text)),
    CONSTRAINT classes_level_check CHECK ((level = ANY (ARRAY['L1'::text, 'L2'::text, 'L3'::text, 'L4'::text, 'L5'::text, '快车道'::text, '体验班'::text]))),
    CONSTRAINT classes_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40)))
);


ALTER TABLE public.classes OWNER TO postgres;

--
-- Name: code_file_versions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.code_file_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    file_id uuid NOT NULL,
    code text DEFAULT ''::text NOT NULL,
    file_path text DEFAULT ''::text NOT NULL,
    size integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.code_file_versions OWNER TO postgres;

--
-- Name: code_files; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.code_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    title text NOT NULL,
    kind text NOT NULL,
    code text DEFAULT ''::text NOT NULL,
    file_path text DEFAULT ''::text NOT NULL,
    size integer DEFAULT 0 NOT NULL,
    src_sub uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT code_files_kind_check CHECK ((kind = ANY (ARRAY['ino'::text, 'mblock'::text, 'photo'::text])))
);


ALTER TABLE public.code_files OWNER TO postgres;

--
-- Name: code_remarks; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.code_remarks (
    id bigint NOT NULL,
    submission_id uuid,
    student_id uuid,
    name text,
    class_name text,
    level text,
    week text,
    task text,
    body text NOT NULL,
    compile jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT code_remarks_body_check CHECK (((length(body) >= 1) AND (length(body) <= 2000)))
);


ALTER TABLE public.code_remarks OWNER TO postgres;

--
-- Name: code_remarks_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.code_remarks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.code_remarks_id_seq OWNER TO postgres;

--
-- Name: code_remarks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.code_remarks_id_seq OWNED BY public.code_remarks.id;


--
-- Name: compile_results; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.compile_results (
    id bigint NOT NULL,
    submission_id uuid NOT NULL,
    student_id uuid,
    board text NOT NULL,
    source_hash text NOT NULL,
    status text NOT NULL,
    errors integer DEFAULT 0 NOT NULL,
    warnings integer DEFAULT 0 NOT NULL,
    is_copy boolean DEFAULT false NOT NULL,
    memory jsonb DEFAULT '{}'::jsonb NOT NULL,
    diagnostics jsonb DEFAULT '[]'::jsonb NOT NULL,
    toolchain jsonb DEFAULT '{}'::jsonb NOT NULL,
    seconds numeric(6,1),
    sub_version text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT compile_results_board_check CHECK ((board = ANY (ARRAY['uno'::text, 'esp32'::text]))),
    CONSTRAINT compile_results_status_check CHECK ((status = ANY (ARRAY['pass'::text, 'fail'::text, 'timeout'::text, 'error'::text])))
);


ALTER TABLE public.compile_results OWNER TO postgres;

--
-- Name: compile_results_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.compile_results_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.compile_results_id_seq OWNER TO postgres;

--
-- Name: compile_results_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.compile_results_id_seq OWNED BY public.compile_results.id;


--
-- Name: course_links; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.course_links (
    id text NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    kind text NOT NULL,
    task text DEFAULT ''::text NOT NULL,
    audience text NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    name text NOT NULL,
    url text NOT NULL,
    path text DEFAULT ''::text NOT NULL,
    link_ok boolean DEFAULT false NOT NULL,
    modified timestamp with time zone,
    scanned_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT course_links_audience_check CHECK ((audience = ANY (ARRAY['student'::text, 'teacher'::text])))
);


ALTER TABLE public.course_links OWNER TO postgres;

--
-- Name: course_release; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.course_release (
    class_id uuid NOT NULL,
    week text NOT NULL,
    released_at timestamp with time zone DEFAULT now() NOT NULL,
    what text DEFAULT '完整版'::text NOT NULL,
    CONSTRAINT course_release_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text)),
    CONSTRAINT course_release_what_len CHECK (((char_length(what) >= 1) AND (char_length(what) <= 60)))
);


ALTER TABLE public.course_release OWNER TO postgres;

--
-- Name: course_settings; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.course_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT course_settings_key_check CHECK ((key = ANY (ARRAY['game_weeks'::text, 'game_week_labels'::text, 'game_same_week'::text, 'grade_level'::text, 'takehome'::text])))
);


ALTER TABLE public.course_settings OWNER TO postgres;

--
-- Name: course_weeks; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.course_weeks (
    level text NOT NULL,
    week text NOT NULL,
    topic text DEFAULT ''::text NOT NULL,
    ch1 text DEFAULT ''::text NOT NULL,
    ch2 text DEFAULT ''::text NOT NULL,
    work text DEFAULT ''::text NOT NULL,
    kind text DEFAULT ''::text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    unlocked boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT course_weeks_ch1_check CHECK ((char_length(ch1) <= 500)),
    CONSTRAINT course_weeks_ch2_check CHECK ((char_length(ch2) <= 500)),
    CONSTRAINT course_weeks_kind_check CHECK ((kind = ANY (ARRAY[''::text, '作品'::text, '技能'::text, '其他'::text]))),
    CONSTRAINT course_weeks_note_check CHECK ((char_length(note) <= 1000)),
    CONSTRAINT course_weeks_topic_check CHECK ((char_length(topic) <= 200)),
    CONSTRAINT course_weeks_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text)),
    CONSTRAINT course_weeks_work_check CHECK ((char_length(work) <= 100))
);


ALTER TABLE public.course_weeks OWNER TO postgres;

--
-- Name: daily_review; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.daily_review (
    student_id uuid NOT NULL,
    qid text NOT NULL,
    due date NOT NULL,
    box integer DEFAULT 0 NOT NULL
);


ALTER TABLE public.daily_review OWNER TO postgres;

--
-- Name: daily_sets; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.daily_sets (
    student_id uuid NOT NULL,
    day date NOT NULL,
    qs jsonb NOT NULL,
    answers text[],
    score integer,
    bones integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    done_at timestamp with time zone
);


ALTER TABLE public.daily_sets OWNER TO postgres;

--
-- Name: demo_members; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.demo_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid NOT NULL,
    name text NOT NULL,
    auth_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT demo_members_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 40)))
);


ALTER TABLE public.demo_members OWNER TO postgres;

--
-- Name: det_bank; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.det_bank (
    level text NOT NULL,
    week text NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT det_bank_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.det_bank OWNER TO postgres;

--
-- Name: friend_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.friend_events (
    id bigint NOT NULL,
    fid uuid,
    from_id uuid,
    to_id uuid,
    kind text NOT NULL,
    item text,
    n integer,
    pts integer DEFAULT 0 NOT NULL,
    day date DEFAULT public.today_myt() NOT NULL,
    seen boolean DEFAULT false NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT friend_events_kind_check CHECK ((kind = ANY (ARRAY['friend'::text, 'gift'::text, 'feed'::text, 'say'::text, 'emo'::text, 'title_ask'::text, 'title'::text, 'title_no'::text, 'title_drop'::text, 'lvup'::text])))
);


ALTER TABLE public.friend_events OWNER TO postgres;

--
-- Name: friend_events_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.friend_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.friend_events_id_seq OWNER TO postgres;

--
-- Name: friend_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.friend_events_id_seq OWNED BY public.friend_events.id;


--
-- Name: game_stars; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.game_stars (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    demo_member_id uuid,
    game_id text NOT NULL,
    stars integer DEFAULT 0 NOT NULL,
    total integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT game_stars_check CHECK (((student_id IS NULL) <> (demo_member_id IS NULL))),
    CONSTRAINT game_stars_stars_check CHECK (((stars >= 0) AND (stars <= 50))),
    CONSTRAINT game_stars_total_check CHECK (((total >= 0) AND (total <= 50)))
);


ALTER TABLE public.game_stars OWNER TO postgres;

--
-- Name: games; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.games (
    id text NOT NULL,
    no integer NOT NULL,
    file text NOT NULL,
    title text NOT NULL,
    syntax text DEFAULT ''::text NOT NULL,
    levels text[] DEFAULT '{}'::text[] NOT NULL,
    builtin boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT games_file_check CHECK (((char_length(file) >= 6) AND (char_length(file) <= 120))),
    CONSTRAINT games_id_check CHECK ((id ~ '^[a-z0-9_-]{1,40}$'::text)),
    CONSTRAINT games_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 60)))
);


ALTER TABLE public.games OWNER TO postgres;

--
-- Name: help_queue; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.help_queue (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    name text NOT NULL,
    class_id uuid,
    level text DEFAULT ''::text NOT NULL,
    week text DEFAULT ''::text NOT NULL,
    date date,
    task text DEFAULT ''::text NOT NULL,
    problem text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'waiting'::text NOT NULL,
    done_at timestamp with time zone,
    waited_seconds integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    demo_member_id uuid,
    CONSTRAINT help_queue_status_check CHECK ((status = ANY (ARRAY['waiting'::text, 'done'::text, 'cancelled'::text, 'expired'::text])))
);


ALTER TABLE public.help_queue OWNER TO postgres;

--
-- Name: inv_alloc; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_alloc (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    item_id text NOT NULL,
    student_id uuid NOT NULL,
    student_name text DEFAULT ''::text NOT NULL,
    class_id uuid,
    qty integer NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    returned_at timestamp with time zone,
    CONSTRAINT inv_alloc_qty_check CHECK (((qty >= 1) AND (qty <= 99)))
);


ALTER TABLE public.inv_alloc OWNER TO postgres;

--
-- Name: inv_bom; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_bom (
    level text NOT NULL,
    week text NOT NULL,
    item_id text NOT NULL,
    qty integer NOT NULL,
    CONSTRAINT inv_bom_qty_check CHECK (((qty >= 1) AND (qty <= 99)))
);


ALTER TABLE public.inv_bom OWNER TO postgres;

--
-- Name: inv_deliv; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_deliv (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    req uuid NOT NULL,
    kind text NOT NULL,
    takehome_id uuid,
    student_id uuid,
    student_name text DEFAULT ''::text NOT NULL,
    class_id uuid,
    proj_id text,
    proj_name text DEFAULT ''::text NOT NULL,
    level text DEFAULT ''::text NOT NULL,
    week text DEFAULT ''::text NOT NULL,
    proj_version integer,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'done'::text NOT NULL,
    legacy boolean DEFAULT false NOT NULL,
    undo_kind text,
    undo_note text DEFAULT ''::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    undone_at timestamp with time zone,
    CONSTRAINT inv_deliv_kind_check CHECK ((kind = ANY (ARRAY['takehome'::text, 'gift'::text]))),
    CONSTRAINT inv_deliv_status_check CHECK ((status = ANY (ARRAY['done'::text, 'undone'::text]))),
    CONSTRAINT inv_deliv_undo_kind_check CHECK (((undo_kind IS NULL) OR (undo_kind = ANY (ARRAY['error'::text, 'returned'::text]))))
);


ALTER TABLE public.inv_deliv OWNER TO postgres;

--
-- Name: inv_items; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_items (
    id text DEFAULT ('i'::text || substr(md5((random())::text), 1, 8)) NOT NULL,
    name text NOT NULL,
    cat text DEFAULT 'part'::text NOT NULL,
    qty integer DEFAULT 0 NOT NULL,
    counted boolean DEFAULT false NOT NULL,
    status text DEFAULT 'ok'::text NOT NULL,
    loc text DEFAULT ''::text NOT NULL,
    min_qty integer DEFAULT 0 NOT NULL,
    price numeric(10,2),
    url text DEFAULT ''::text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    sort integer DEFAULT 999 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    unit text DEFAULT '个'::text NOT NULL,
    en text DEFAULT ''::text NOT NULL,
    spec text DEFAULT ''::text NOT NULL,
    plan_qty integer,
    share text,
    active boolean DEFAULT true NOT NULL,
    spare_pct integer DEFAULT 20 NOT NULL,
    CONSTRAINT inv_items_cat_check CHECK ((cat = ANY (ARRAY['part'::text, 'tool'::text, 'cons'::text]))),
    CONSTRAINT inv_items_min_qty_check CHECK ((min_qty >= 0)),
    CONSTRAINT inv_items_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80))),
    CONSTRAINT inv_items_plan_qty_check CHECK (((plan_qty IS NULL) OR (plan_qty >= 0))),
    CONSTRAINT inv_items_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric))),
    CONSTRAINT inv_items_share_check CHECK (((share IS NULL) OR (share = ANY (ARRAY['own'::text, 'shared'::text, 'na'::text])))),
    CONSTRAINT inv_items_spare_pct_check CHECK (((spare_pct >= 0) AND (spare_pct <= 300))),
    CONSTRAINT inv_items_status_check CHECK ((status = ANY (ARRAY['ok'::text, 'low'::text, 'out'::text])))
);


ALTER TABLE public.inv_items OWNER TO postgres;

--
-- Name: inv_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_log (
    id bigint NOT NULL,
    item_id text,
    item_name text DEFAULT ''::text NOT NULL,
    delta integer DEFAULT 0 NOT NULL,
    kind text NOT NULL,
    cost numeric(10,2),
    unit_price numeric(10,2),
    note text DEFAULT ''::text NOT NULL,
    takehome_id uuid,
    student_name text DEFAULT ''::text NOT NULL,
    undone boolean DEFAULT false NOT NULL,
    day date DEFAULT public.today_myt() NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    delivery_id uuid,
    qty_before integer,
    qty_after integer,
    CONSTRAINT inv_log_kind_check CHECK ((kind = ANY (ARRAY['buy'::text, 'takehome'::text, 'takehome_undo'::text, 'broken'::text, 'count'::text, 'nobom'::text, 'deliver'::text, 'deliver_undo'::text, 'alloc'::text, 'alloc_return'::text, 'occ'::text, 'occ_release'::text])))
);


ALTER TABLE public.inv_log OWNER TO postgres;

--
-- Name: inv_log_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.inv_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.inv_log_id_seq OWNER TO postgres;

--
-- Name: inv_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.inv_log_id_seq OWNED BY public.inv_log.id;


--
-- Name: inv_occ; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_occ (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid,
    class_name text DEFAULT ''::text NOT NULL,
    proj_id text,
    label text DEFAULT ''::text NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    until date,
    status text DEFAULT 'active'::text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    released_at timestamp with time zone,
    CONSTRAINT inv_occ_status_check CHECK ((status = ANY (ARRAY['active'::text, 'released'::text])))
);


ALTER TABLE public.inv_occ OWNER TO postgres;

--
-- Name: inv_proj; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_proj (
    id text DEFAULT ('p'::text || substr(md5((random())::text), 1, 8)) NOT NULL,
    level text NOT NULL,
    name text NOT NULL,
    weeks text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    gift boolean DEFAULT false NOT NULL,
    CONSTRAINT inv_proj_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80))),
    CONSTRAINT inv_proj_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'ok'::text, 'nomat'::text, 'off'::text])))
);


ALTER TABLE public.inv_proj OWNER TO postgres;

--
-- Name: inv_proj_items; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.inv_proj_items (
    proj_id text NOT NULL,
    item_id text NOT NULL,
    qty integer NOT NULL,
    CONSTRAINT inv_proj_items_qty_check CHECK (((qty >= 1) AND (qty <= 999)))
);


ALTER TABLE public.inv_proj_items OWNER TO postgres;

--
-- Name: monthly_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.monthly_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    month date NOT NULL,
    class_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    lang text DEFAULT 'zh'::text NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    words text DEFAULT ''::text NOT NULL,
    photos text[] DEFAULT '{}'::text[] NOT NULL,
    token text,
    revoked boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone,
    views integer DEFAULT 0 NOT NULL,
    last_view timestamp with time zone,
    reviewed_at timestamp with time zone,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monthly_reports_lang_check CHECK ((lang = ANY (ARRAY['zh'::text, 'en'::text, 'ms'::text]))),
    CONSTRAINT monthly_reports_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'ok'::text, 'sent'::text, 'skip'::text])))
);


ALTER TABLE public.monthly_reports OWNER TO postgres;

--
-- Name: part_drops; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.part_drops (
    id bigint NOT NULL,
    student_id uuid NOT NULL,
    part text NOT NULL,
    rare integer NOT NULL,
    src text NOT NULL,
    day date DEFAULT public.today_myt() NOT NULL,
    seen boolean DEFAULT false NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.part_drops OWNER TO postgres;

--
-- Name: part_drops_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.part_drops_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.part_drops_id_seq OWNER TO postgres;

--
-- Name: part_drops_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.part_drops_id_seq OWNED BY public.part_drops.id;


--
-- Name: part_sets; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.part_sets (
    student_id uuid NOT NULL,
    lv text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.part_sets OWNER TO postgres;

--
-- Name: pet_pending; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.pet_pending (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    demo_member_id uuid,
    bones integer DEFAULT 0 NOT NULL,
    rewarded integer DEFAULT 0 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    hearts integer DEFAULT 0 NOT NULL,
    items text[] DEFAULT '{}'::text[] NOT NULL,
    log jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pet_pending_check CHECK (((student_id IS NULL) <> (demo_member_id IS NULL)))
);


ALTER TABLE public.pet_pending OWNER TO postgres;

--
-- Name: pet_sale; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.pet_sale (
    id integer DEFAULT 1 NOT NULL,
    pct integer DEFAULT 0 NOT NULL,
    until date,
    food boolean DEFAULT false NOT NULL,
    CONSTRAINT pet_sale_id_check CHECK ((id = 1)),
    CONSTRAINT pet_sale_pct_check CHECK (((pct >= 0) AND (pct <= 90)))
);


ALTER TABLE public.pet_sale OWNER TO postgres;

--
-- Name: practice_bank; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.practice_bank (
    level text NOT NULL,
    week text NOT NULL,
    items jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT practice_bank_items_check CHECK ((jsonb_typeof(items) = 'array'::text)),
    CONSTRAINT practice_bank_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.practice_bank OWNER TO postgres;

--
-- Name: practice_open; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.practice_open (
    class_id uuid NOT NULL,
    week text NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT practice_open_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.practice_open OWNER TO postgres;

--
-- Name: practice_runs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.practice_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    class_id uuid,
    level text NOT NULL,
    week text NOT NULL,
    no integer NOT NULL,
    answers text[] DEFAULT '{}'::text[] NOT NULL,
    marks boolean[] DEFAULT '{}'::boolean[] NOT NULL,
    ok boolean DEFAULT false NOT NULL,
    first boolean DEFAULT false NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.practice_runs OWNER TO postgres;

--
-- Name: presence; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.presence (
    id uuid NOT NULL,
    class_id uuid,
    seen_at timestamp with time zone DEFAULT now() NOT NULL,
    day date DEFAULT public.today_myt() NOT NULL,
    first_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.presence OWNER TO postgres;

--
-- Name: progress; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.progress (
    student_id uuid NOT NULL,
    week text NOT NULL,
    attend text DEFAULT ''::text NOT NULL,
    complete text DEFAULT ''::text NOT NULL,
    pending text DEFAULT ''::text NOT NULL,
    ai_summary text DEFAULT ''::text NOT NULL,
    teacher_note text DEFAULT ''::text NOT NULL,
    stuck text DEFAULT ''::text NOT NULL,
    class_id uuid,
    date date,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    pet_paid integer DEFAULT 0 NOT NULL,
    hw_photos text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT progress_attend_check CHECK ((attend = ANY (ARRAY[''::text, '✓'::text, '迟'::text, '补'::text, '缺'::text]))),
    CONSTRAINT progress_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.progress OWNER TO postgres;

--
-- Name: progress_archive; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.progress_archive (
    id bigint NOT NULL,
    stint_id uuid,
    student_id uuid NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    "row" jsonb NOT NULL,
    archived_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.progress_archive OWNER TO postgres;

--
-- Name: progress_archive_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.progress_archive_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.progress_archive_id_seq OWNER TO postgres;

--
-- Name: progress_archive_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.progress_archive_id_seq OWNED BY public.progress_archive.id;


--
-- Name: push_subs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.push_subs (
    endpoint text NOT NULL,
    sub jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.push_subs OWNER TO postgres;

--
-- Name: quiz_bank_default; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_bank_default (
    level text NOT NULL,
    week text NOT NULL,
    qs jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT quiz_bank_default_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.quiz_bank_default OWNER TO postgres;

--
-- Name: quiz_bank_edit; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_bank_edit (
    level text NOT NULL,
    week text NOT NULL,
    qs jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT quiz_bank_edit_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.quiz_bank_edit OWNER TO postgres;

--
-- Name: quiz_enemy_edit; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_enemy_edit (
    level text NOT NULL,
    week text NOT NULL,
    kind text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT quiz_enemy_edit_kind_check CHECK ((kind = ANY (ARRAY['boss'::text, 'minion'::text, 'swarm'::text])))
);


ALTER TABLE public.quiz_enemy_edit OWNER TO postgres;

--
-- Name: quiz_paid; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_paid (
    student_id uuid NOT NULL,
    week text NOT NULL
);


ALTER TABLE public.quiz_paid OWNER TO postgres;

--
-- Name: quiz_progress; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_progress (
    session_id uuid NOT NULL,
    student_id uuid NOT NULL,
    n integer DEFAULT 0 NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.quiz_progress OWNER TO postgres;

--
-- Name: quiz_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.quiz_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    class_id uuid NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    date date DEFAULT public.today_myt() NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    qs jsonb NOT NULL,
    makeup boolean DEFAULT false NOT NULL,
    student_id uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.quiz_sessions OWNER TO postgres;

--
-- Name: reward_log; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.reward_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    t timestamp with time zone DEFAULT now() NOT NULL,
    class_id uuid,
    level text DEFAULT ''::text NOT NULL,
    student_id uuid,
    name text NOT NULL,
    bones integer DEFAULT 0 NOT NULL,
    item text DEFAULT ''::text NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    auto boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.reward_log OWNER TO postgres;

--
-- Name: student_badges; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.student_badges (
    student_id uuid NOT NULL,
    badge text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.student_badges OWNER TO postgres;

--
-- Name: student_levels; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.student_levels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    level text NOT NULL,
    class_name text DEFAULT ''::text NOT NULL,
    from_date date,
    to_date date DEFAULT public.today_myt() NOT NULL,
    next_level text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.student_levels OWNER TO postgres;

--
-- Name: student_parts; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.student_parts (
    student_id uuid NOT NULL,
    part text NOT NULL,
    n integer DEFAULT 0 NOT NULL,
    card_at timestamp with time zone,
    CONSTRAINT student_parts_n_check CHECK ((n >= 0))
);


ALTER TABLE public.student_parts OWNER TO postgres;

--
-- Name: submissions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.submissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid,
    name text NOT NULL,
    class_id uuid,
    class_name text DEFAULT ''::text NOT NULL,
    level text DEFAULT ''::text NOT NULL,
    week text NOT NULL,
    date date NOT NULL,
    slot text DEFAULT ''::text NOT NULL,
    task text DEFAULT '基础'::text NOT NULL,
    board text DEFAULT 'Arduino Uno'::text NOT NULL,
    problem text DEFAULT ''::text NOT NULL,
    code text NOT NULL,
    log text DEFAULT ''::text NOT NULL,
    home boolean DEFAULT false NOT NULL,
    group_id uuid,
    partners text[] DEFAULT '{}'::text[] NOT NULL,
    submitted_by text DEFAULT ''::text NOT NULL,
    checked boolean DEFAULT false NOT NULL,
    checked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    demo_member_id uuid,
    pet_paid boolean DEFAULT false NOT NULL,
    kind text DEFAULT 'ino'::text NOT NULL,
    file_path text DEFAULT ''::text NOT NULL,
    photos text[] DEFAULT '{}'::text[] NOT NULL,
    review boolean DEFAULT false NOT NULL,
    day_kind text DEFAULT ''::text NOT NULL,
    CONSTRAINT submissions_kind_chk CHECK ((kind = ANY (ARRAY['ino'::text, 'mblock'::text]))),
    CONSTRAINT submissions_task_check CHECK (((task = ANY (ARRAY['基础'::text, '挑战1'::text, '挑战2'::text])) OR (task ~ '^T\d{1,2}$'::text)))
);


ALTER TABLE public.submissions OWNER TO postgres;

--
-- Name: take_auth; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.take_auth (
    class_id uuid NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    by_name text DEFAULT '老师'::text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT take_auth_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.take_auth OWNER TO postgres;

--
-- Name: takehome; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.takehome (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    student_id uuid NOT NULL,
    name text NOT NULL,
    class_id uuid,
    class_name text DEFAULT ''::text NOT NULL,
    level text NOT NULL,
    week text NOT NULL,
    date date,
    year text NOT NULL,
    semester text NOT NULL,
    project text DEFAULT ''::text NOT NULL,
    choice text NOT NULL,
    fee text DEFAULT ''::text NOT NULL,
    paid boolean DEFAULT false NOT NULL,
    paid_at timestamp with time zone,
    amount numeric(10,2),
    decided_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_by text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    can_free boolean DEFAULT false NOT NULL,
    keep_paid boolean DEFAULT false NOT NULL,
    refunded_at timestamp with time zone,
    refund_amount numeric(10,2),
    round integer,
    extra boolean DEFAULT false NOT NULL,
    CONSTRAINT takehome_amount_check CHECK (((amount IS NULL) OR ((amount >= (0)::numeric) AND (amount <= (100000)::numeric)))),
    CONSTRAINT takehome_choice_check CHECK ((choice = ANY (ARRAY['now'::text, 'later'::text, 'picked'::text]))),
    CONSTRAINT takehome_round_check CHECK (((round IS NULL) OR ((round >= 1) AND (round <= 6))))
);


ALTER TABLE public.takehome OWNER TO postgres;

--
-- Name: teacher_files; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.teacher_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    filename text NOT NULL,
    stored text NOT NULL,
    class_id uuid,
    class_code text,
    level text DEFAULT ''::text NOT NULL,
    week text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    size bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT teacher_files_filename_check CHECK (((char_length(filename) >= 1) AND (char_length(filename) <= 120)))
);


ALTER TABLE public.teacher_files OWNER TO postgres;

--
-- Name: teachers; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.teachers (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.teachers OWNER TO postgres;

--
-- Name: wire_bank; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.wire_bank (
    level text NOT NULL,
    week text NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT wire_bank_week_check CHECK ((week ~ '^W([1-9]|[12][0-9]|3[0-6])$'::text))
);


ALTER TABLE public.wire_bank OWNER TO postgres;

--
-- Name: bucket_lifecycle_states; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.bucket_lifecycle_states (
    bucket_id text NOT NULL,
    generation uuid,
    next_run_at timestamp with time zone,
    claim_id uuid,
    claim_until timestamp with time zone,
    continuation jsonb,
    last_started_at timestamp with time zone,
    last_completed_at timestamp with time zone,
    last_success_at timestamp with time zone,
    last_result jsonb,
    failure_count integer DEFAULT 0 NOT NULL,
    last_error jsonb,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bucket_lifecycle_continuation_object_check CHECK (((continuation IS NULL) OR (jsonb_typeof(continuation) = 'object'::text))),
    CONSTRAINT bucket_lifecycle_failure_count_check CHECK ((failure_count >= 0)),
    CONSTRAINT bucket_lifecycle_last_result_object_check CHECK (((last_result IS NULL) OR (jsonb_typeof(last_result) = 'object'::text))),
    CONSTRAINT bucket_lifecycle_recovery_due_check CHECK (((next_run_at IS NOT NULL) OR (NOT jsonb_path_exists(COALESCE(continuation, '{}'::jsonb), '$."batch"."inFlight"'::jsonpath))))
);


ALTER TABLE storage.bucket_lifecycle_states OWNER TO supabase_storage_admin;

--
-- Name: buckets; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.buckets (
    id text NOT NULL,
    name text NOT NULL,
    owner uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    public boolean DEFAULT false,
    avif_autodetection boolean DEFAULT false,
    file_size_limit bigint,
    allowed_mime_types text[],
    owner_id text,
    type storage.buckettype DEFAULT 'STANDARD'::storage.buckettype NOT NULL,
    versioning_status text DEFAULT 'DISABLED'::text NOT NULL,
    lifecycle_configuration jsonb,
    lifecycle_configuration_generation uuid,
    CONSTRAINT buckets_lifecycle_configuration_pair_check CHECK (((lifecycle_configuration IS NULL) = (lifecycle_configuration_generation IS NULL))),
    CONSTRAINT buckets_lifecycle_configuration_shape_check CHECK (((lifecycle_configuration IS NULL) OR ((jsonb_typeof(lifecycle_configuration) = 'object'::text) AND (lifecycle_configuration ? 'rules'::text) AND
CASE
    WHEN (jsonb_typeof((lifecycle_configuration -> 'rules'::text)) = 'array'::text) THEN ((jsonb_array_length((lifecycle_configuration -> 'rules'::text)) >= 1) AND (jsonb_array_length((lifecycle_configuration -> 'rules'::text)) <= 1000))
    ELSE false
END))),
    CONSTRAINT buckets_lifecycle_configuration_standard_only_check CHECK (((type = 'STANDARD'::storage.buckettype) OR ((lifecycle_configuration IS NULL) AND (lifecycle_configuration_generation IS NULL)))),
    CONSTRAINT buckets_versioning_standard_only_check CHECK (((type = 'STANDARD'::storage.buckettype) OR (versioning_status = 'DISABLED'::text))),
    CONSTRAINT buckets_versioning_status_check CHECK ((versioning_status = ANY (ARRAY['DISABLED'::text, 'ENABLED'::text, 'SUSPENDED'::text])))
);


ALTER TABLE storage.buckets OWNER TO supabase_storage_admin;

--
-- Name: COLUMN buckets.owner; Type: COMMENT; Schema: storage; Owner: supabase_storage_admin
--

COMMENT ON COLUMN storage.buckets.owner IS 'Field is deprecated, use owner_id instead';


--
-- Name: buckets_analytics; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.buckets_analytics (
    name text NOT NULL,
    type storage.buckettype DEFAULT 'ANALYTICS'::storage.buckettype NOT NULL,
    format text DEFAULT 'ICEBERG'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    deleted_at timestamp with time zone
);


ALTER TABLE storage.buckets_analytics OWNER TO supabase_storage_admin;

--
-- Name: buckets_vectors; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.buckets_vectors (
    id text NOT NULL,
    type storage.buckettype DEFAULT 'VECTOR'::storage.buckettype NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE storage.buckets_vectors OWNER TO supabase_storage_admin;

--
-- Name: lifecycle_abandoned_artifacts; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.lifecycle_abandoned_artifacts (
    bucket_id text NOT NULL,
    key text NOT NULL,
    name text NOT NULL,
    version text,
    attempted_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE storage.lifecycle_abandoned_artifacts OWNER TO supabase_storage_admin;

--
-- Name: migrations; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.migrations (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    hash character varying(40) NOT NULL,
    executed_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE storage.migrations OWNER TO supabase_storage_admin;

--
-- Name: objects; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.objects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bucket_id text,
    name text,
    owner uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    last_accessed_at timestamp with time zone DEFAULT now(),
    metadata jsonb,
    path_tokens text[] GENERATED ALWAYS AS (string_to_array(name, '/'::text)) STORED,
    version text,
    owner_id text,
    user_metadata jsonb,
    archived_at timestamp with time zone,
    is_delete_marker boolean DEFAULT false NOT NULL,
    is_versioned boolean DEFAULT false NOT NULL
);


ALTER TABLE storage.objects OWNER TO supabase_storage_admin;

--
-- Name: COLUMN objects.owner; Type: COMMENT; Schema: storage; Owner: supabase_storage_admin
--

COMMENT ON COLUMN storage.objects.owner IS 'Field is deprecated, use owner_id instead';


--
-- Name: s3_multipart_uploads; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.s3_multipart_uploads (
    id text NOT NULL,
    in_progress_size bigint DEFAULT 0 NOT NULL,
    upload_signature text NOT NULL,
    bucket_id text NOT NULL,
    key text NOT NULL COLLATE pg_catalog."C",
    version text NOT NULL,
    owner_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_metadata jsonb,
    metadata jsonb
);


ALTER TABLE storage.s3_multipart_uploads OWNER TO supabase_storage_admin;

--
-- Name: s3_multipart_uploads_parts; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.s3_multipart_uploads_parts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    upload_id text NOT NULL,
    size bigint DEFAULT 0 NOT NULL,
    part_number integer NOT NULL,
    bucket_id text NOT NULL,
    key text NOT NULL COLLATE pg_catalog."C",
    etag text NOT NULL,
    owner_id text,
    version text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE storage.s3_multipart_uploads_parts OWNER TO supabase_storage_admin;

--
-- Name: vector_indexes; Type: TABLE; Schema: storage; Owner: supabase_storage_admin
--

CREATE TABLE storage.vector_indexes (
    id text DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL COLLATE pg_catalog."C",
    bucket_id text NOT NULL,
    data_type text NOT NULL,
    dimension integer NOT NULL,
    distance_metric text NOT NULL,
    metadata_configuration jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE storage.vector_indexes OWNER TO supabase_storage_admin;

--
-- Name: battle_hits id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_hits ALTER COLUMN id SET DEFAULT nextval('public.battle_hits_id_seq'::regclass);


--
-- Name: class_plan_hist id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_plan_hist ALTER COLUMN id SET DEFAULT nextval('public.class_plan_hist_id_seq'::regclass);


--
-- Name: code_remarks id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_remarks ALTER COLUMN id SET DEFAULT nextval('public.code_remarks_id_seq'::regclass);


--
-- Name: compile_results id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.compile_results ALTER COLUMN id SET DEFAULT nextval('public.compile_results_id_seq'::regclass);


--
-- Name: friend_events id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friend_events ALTER COLUMN id SET DEFAULT nextval('public.friend_events_id_seq'::regclass);


--
-- Name: inv_log id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_log ALTER COLUMN id SET DEFAULT nextval('public.inv_log_id_seq'::regclass);


--
-- Name: part_drops id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.part_drops ALTER COLUMN id SET DEFAULT nextval('public.part_drops_id_seq'::regclass);


--
-- Name: progress_archive id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress_archive ALTER COLUMN id SET DEFAULT nextval('public.progress_archive_id_seq'::regclass);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (key);


--
-- Name: battle_hits battle_hits_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_hits
    ADD CONSTRAINT battle_hits_pkey PRIMARY KEY (id);


--
-- Name: battle_players battle_players_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_players
    ADD CONSTRAINT battle_players_pkey PRIMARY KEY (battle_id, student_id);


--
-- Name: chal_review chal_review_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_review
    ADD CONSTRAINT chal_review_pkey PRIMARY KEY (id);


--
-- Name: chal_review chal_review_student_id_kind_wk_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_review
    ADD CONSTRAINT chal_review_student_id_kind_wk_key UNIQUE (student_id, kind, wk);


--
-- Name: chal_runs chal_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_runs
    ADD CONSTRAINT chal_runs_pkey PRIMARY KEY (id);


--
-- Name: class_notes class_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_notes
    ADD CONSTRAINT class_notes_pkey PRIMARY KEY (class_id, week);


--
-- Name: class_plan_hist class_plan_hist_class_id_d_kind_t_start_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_plan_hist
    ADD CONSTRAINT class_plan_hist_class_id_d_kind_t_start_key UNIQUE (class_id, d, kind, t_start);


--
-- Name: class_plan_hist class_plan_hist_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_plan_hist
    ADD CONSTRAINT class_plan_hist_pkey PRIMARY KEY (id);


--
-- Name: classes classes_code_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_code_key UNIQUE (code);


--
-- Name: classes classes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.classes
    ADD CONSTRAINT classes_pkey PRIMARY KEY (id);


--
-- Name: code_file_versions code_file_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_file_versions
    ADD CONSTRAINT code_file_versions_pkey PRIMARY KEY (id);


--
-- Name: code_files code_files_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_files
    ADD CONSTRAINT code_files_pkey PRIMARY KEY (id);


--
-- Name: code_remarks code_remarks_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_remarks
    ADD CONSTRAINT code_remarks_pkey PRIMARY KEY (id);


--
-- Name: compile_results compile_results_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.compile_results
    ADD CONSTRAINT compile_results_pkey PRIMARY KEY (id);


--
-- Name: course_links course_links_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.course_links
    ADD CONSTRAINT course_links_pkey PRIMARY KEY (id);


--
-- Name: course_release course_release_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.course_release
    ADD CONSTRAINT course_release_pkey PRIMARY KEY (class_id, week, what);


--
-- Name: course_settings course_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.course_settings
    ADD CONSTRAINT course_settings_pkey PRIMARY KEY (key);


--
-- Name: course_weeks course_weeks_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.course_weeks
    ADD CONSTRAINT course_weeks_pkey PRIMARY KEY (level, week);


--
-- Name: daily_review daily_review_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.daily_review
    ADD CONSTRAINT daily_review_pkey PRIMARY KEY (student_id, qid);


--
-- Name: daily_sets daily_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.daily_sets
    ADD CONSTRAINT daily_sets_pkey PRIMARY KEY (student_id, day);


--
-- Name: demo_members demo_members_auth_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.demo_members
    ADD CONSTRAINT demo_members_auth_user_id_key UNIQUE (auth_user_id);


--
-- Name: demo_members demo_members_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.demo_members
    ADD CONSTRAINT demo_members_pkey PRIMARY KEY (id);


--
-- Name: det_bank det_bank_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.det_bank
    ADD CONSTRAINT det_bank_pkey PRIMARY KEY (level, week);


--
-- Name: friend_events friend_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friend_events
    ADD CONSTRAINT friend_events_pkey PRIMARY KEY (id);


--
-- Name: friendships friendships_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_pkey PRIMARY KEY (id);


--
-- Name: game_stars game_stars_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.game_stars
    ADD CONSTRAINT game_stars_pkey PRIMARY KEY (id);


--
-- Name: games games_file_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_file_key UNIQUE (file);


--
-- Name: games games_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.games
    ADD CONSTRAINT games_pkey PRIMARY KEY (id);


--
-- Name: help_queue help_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.help_queue
    ADD CONSTRAINT help_queue_pkey PRIMARY KEY (id);


--
-- Name: inv_alloc inv_alloc_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_alloc
    ADD CONSTRAINT inv_alloc_pkey PRIMARY KEY (id);


--
-- Name: inv_bom inv_bom_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_bom
    ADD CONSTRAINT inv_bom_pkey PRIMARY KEY (level, week, item_id);


--
-- Name: inv_deliv inv_deliv_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_deliv
    ADD CONSTRAINT inv_deliv_pkey PRIMARY KEY (id);


--
-- Name: inv_items inv_items_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_items
    ADD CONSTRAINT inv_items_pkey PRIMARY KEY (id);


--
-- Name: inv_log inv_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_log
    ADD CONSTRAINT inv_log_pkey PRIMARY KEY (id);


--
-- Name: inv_occ inv_occ_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_occ
    ADD CONSTRAINT inv_occ_pkey PRIMARY KEY (id);


--
-- Name: inv_proj_items inv_proj_items_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_proj_items
    ADD CONSTRAINT inv_proj_items_pkey PRIMARY KEY (proj_id, item_id);


--
-- Name: inv_proj inv_proj_level_name_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_proj
    ADD CONSTRAINT inv_proj_level_name_key UNIQUE (level, name);


--
-- Name: inv_proj inv_proj_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_proj
    ADD CONSTRAINT inv_proj_pkey PRIMARY KEY (id);


--
-- Name: monthly_reports monthly_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_pkey PRIMARY KEY (id);


--
-- Name: monthly_reports monthly_reports_student_id_month_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_student_id_month_key UNIQUE (student_id, month);


--
-- Name: monthly_reports monthly_reports_token_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_token_key UNIQUE (token);


--
-- Name: part_drops part_drops_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.part_drops
    ADD CONSTRAINT part_drops_pkey PRIMARY KEY (id);


--
-- Name: part_sets part_sets_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.part_sets
    ADD CONSTRAINT part_sets_pkey PRIMARY KEY (student_id, lv);


--
-- Name: pet_items pet_items_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_items
    ADD CONSTRAINT pet_items_pkey PRIMARY KEY (id);


--
-- Name: pet_pending pet_pending_demo_member_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_pending
    ADD CONSTRAINT pet_pending_demo_member_id_key UNIQUE (demo_member_id);


--
-- Name: pet_pending pet_pending_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_pending
    ADD CONSTRAINT pet_pending_pkey PRIMARY KEY (id);


--
-- Name: pet_pending pet_pending_student_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_pending
    ADD CONSTRAINT pet_pending_student_id_key UNIQUE (student_id);


--
-- Name: pet_sale pet_sale_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_sale
    ADD CONSTRAINT pet_sale_pkey PRIMARY KEY (id);


--
-- Name: pets pets_demo_member_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_demo_member_id_key UNIQUE (demo_member_id);


--
-- Name: pets pets_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_pkey PRIMARY KEY (id);


--
-- Name: pets pets_student_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_student_id_key UNIQUE (student_id);


--
-- Name: practice_bank practice_bank_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.practice_bank
    ADD CONSTRAINT practice_bank_pkey PRIMARY KEY (level, week);


--
-- Name: practice_open practice_open_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.practice_open
    ADD CONSTRAINT practice_open_pkey PRIMARY KEY (class_id, week);


--
-- Name: practice_runs practice_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.practice_runs
    ADD CONSTRAINT practice_runs_pkey PRIMARY KEY (id);


--
-- Name: presence presence_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.presence
    ADD CONSTRAINT presence_pkey PRIMARY KEY (id);


--
-- Name: progress_archive progress_archive_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress_archive
    ADD CONSTRAINT progress_archive_pkey PRIMARY KEY (id);


--
-- Name: progress progress_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress
    ADD CONSTRAINT progress_pkey PRIMARY KEY (student_id, week);


--
-- Name: push_subs push_subs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.push_subs
    ADD CONSTRAINT push_subs_pkey PRIMARY KEY (endpoint);


--
-- Name: quiz_bank_default quiz_bank_default_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_bank_default
    ADD CONSTRAINT quiz_bank_default_pkey PRIMARY KEY (level, week);


--
-- Name: quiz_bank_edit quiz_bank_edit_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_bank_edit
    ADD CONSTRAINT quiz_bank_edit_pkey PRIMARY KEY (level, week);


--
-- Name: quiz_battles quiz_battles_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_battles
    ADD CONSTRAINT quiz_battles_pkey PRIMARY KEY (id);


--
-- Name: quiz_enemy_edit quiz_enemy_edit_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_enemy_edit
    ADD CONSTRAINT quiz_enemy_edit_pkey PRIMARY KEY (level, week);


--
-- Name: quiz_paid quiz_paid_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_paid
    ADD CONSTRAINT quiz_paid_pkey PRIMARY KEY (student_id, week);


--
-- Name: quiz_progress quiz_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_progress
    ADD CONSTRAINT quiz_progress_pkey PRIMARY KEY (session_id, student_id);


--
-- Name: quiz_results quiz_results_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_results
    ADD CONSTRAINT quiz_results_pkey PRIMARY KEY (id);


--
-- Name: quiz_results quiz_results_session_id_student_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_results
    ADD CONSTRAINT quiz_results_session_id_student_id_key UNIQUE (session_id, student_id);


--
-- Name: quiz_sessions quiz_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_sessions
    ADD CONSTRAINT quiz_sessions_pkey PRIMARY KEY (id);


--
-- Name: reward_log reward_log_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.reward_log
    ADD CONSTRAINT reward_log_pkey PRIMARY KEY (id);


--
-- Name: student_badges student_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_badges
    ADD CONSTRAINT student_badges_pkey PRIMARY KEY (student_id, badge);


--
-- Name: student_levels student_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_levels
    ADD CONSTRAINT student_levels_pkey PRIMARY KEY (id);


--
-- Name: student_parts student_parts_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_parts
    ADD CONSTRAINT student_parts_pkey PRIMARY KEY (student_id, part);


--
-- Name: students students_auth_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_auth_user_id_key UNIQUE (auth_user_id);


--
-- Name: students students_pin_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_pin_key UNIQUE (pin);


--
-- Name: students students_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_pkey PRIMARY KEY (id);


--
-- Name: submissions submissions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.submissions
    ADD CONSTRAINT submissions_pkey PRIMARY KEY (id);


--
-- Name: take_auth take_auth_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.take_auth
    ADD CONSTRAINT take_auth_pkey PRIMARY KEY (class_id, level, week);


--
-- Name: takehome takehome_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.takehome
    ADD CONSTRAINT takehome_pkey PRIMARY KEY (id);


--
-- Name: teacher_files teacher_files_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.teacher_files
    ADD CONSTRAINT teacher_files_pkey PRIMARY KEY (id);


--
-- Name: teacher_files teacher_files_stored_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.teacher_files
    ADD CONSTRAINT teacher_files_stored_key UNIQUE (stored);


--
-- Name: teachers teachers_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_pkey PRIMARY KEY (user_id);


--
-- Name: wire_bank wire_bank_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.wire_bank
    ADD CONSTRAINT wire_bank_pkey PRIMARY KEY (level, week);


--
-- Name: bucket_lifecycle_states bucket_lifecycle_states_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.bucket_lifecycle_states
    ADD CONSTRAINT bucket_lifecycle_states_pkey PRIMARY KEY (bucket_id);


--
-- Name: buckets_analytics buckets_analytics_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.buckets_analytics
    ADD CONSTRAINT buckets_analytics_pkey PRIMARY KEY (id);


--
-- Name: buckets buckets_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.buckets
    ADD CONSTRAINT buckets_pkey PRIMARY KEY (id);


--
-- Name: buckets_vectors buckets_vectors_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.buckets_vectors
    ADD CONSTRAINT buckets_vectors_pkey PRIMARY KEY (id);


--
-- Name: lifecycle_abandoned_artifacts lifecycle_abandoned_artifacts_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.lifecycle_abandoned_artifacts
    ADD CONSTRAINT lifecycle_abandoned_artifacts_pkey PRIMARY KEY (bucket_id, key);


--
-- Name: migrations migrations_name_key; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.migrations
    ADD CONSTRAINT migrations_name_key UNIQUE (name);


--
-- Name: migrations migrations_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.migrations
    ADD CONSTRAINT migrations_pkey PRIMARY KEY (id);


--
-- Name: objects objects_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT objects_pkey PRIMARY KEY (id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_pkey PRIMARY KEY (id);


--
-- Name: s3_multipart_uploads s3_multipart_uploads_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.s3_multipart_uploads
    ADD CONSTRAINT s3_multipart_uploads_pkey PRIMARY KEY (id);


--
-- Name: vector_indexes vector_indexes_pkey; Type: CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.vector_indexes
    ADD CONSTRAINT vector_indexes_pkey PRIMARY KEY (id);


--
-- Name: battle_hits_b; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX battle_hits_b ON public.battle_hits USING btree (battle_id, id);


--
-- Name: chal_runs_demo; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX chal_runs_demo ON public.chal_runs USING btree (demo_member_id, kind, level, week) WHERE (demo_member_id IS NOT NULL);


--
-- Name: chal_runs_stu; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX chal_runs_stu ON public.chal_runs USING btree (student_id, kind, level, week) WHERE (student_id IS NOT NULL);


--
-- Name: class_plan_hist_cd; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX class_plan_hist_cd ON public.class_plan_hist USING btree (class_id, d);


--
-- Name: code_file_versions_file; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX code_file_versions_file ON public.code_file_versions USING btree (file_id, created_at DESC);


--
-- Name: code_files_student; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX code_files_student ON public.code_files USING btree (student_id, updated_at DESC);


--
-- Name: code_remarks_stu_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX code_remarks_stu_idx ON public.code_remarks USING btree (student_id, created_at DESC);


--
-- Name: code_remarks_sub_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX code_remarks_sub_idx ON public.code_remarks USING btree (submission_id, created_at DESC);


--
-- Name: compile_results_sub_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX compile_results_sub_idx ON public.compile_results USING btree (submission_id, created_at DESC);


--
-- Name: course_links_lw; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX course_links_lw ON public.course_links USING btree (level, week);


--
-- Name: demo_members_class_name; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX demo_members_class_name ON public.demo_members USING btree (class_id, lower(name));


--
-- Name: friend_events_fid_day; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX friend_events_fid_day ON public.friend_events USING btree (fid, day);


--
-- Name: friend_events_from_day; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX friend_events_from_day ON public.friend_events USING btree (from_id, day);


--
-- Name: friend_events_to; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX friend_events_to ON public.friend_events USING btree (to_id, at DESC);


--
-- Name: friendships_b; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX friendships_b ON public.friendships USING btree (b);


--
-- Name: friendships_pair; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX friendships_pair ON public.friendships USING btree (LEAST(a, b), GREATEST(a, b));


--
-- Name: game_stars_demo; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX game_stars_demo ON public.game_stars USING btree (demo_member_id, game_id) WHERE (demo_member_id IS NOT NULL);


--
-- Name: game_stars_stu; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX game_stars_stu ON public.game_stars USING btree (student_id, game_id) WHERE (student_id IS NOT NULL);


--
-- Name: help_waiting; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX help_waiting ON public.help_queue USING btree (class_id, week, date, created_at) WHERE (status = 'waiting'::text);


--
-- Name: inv_alloc_once; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX inv_alloc_once ON public.inv_alloc USING btree (student_id, item_id) WHERE (returned_at IS NULL);


--
-- Name: inv_deliv_gift_once; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX inv_deliv_gift_once ON public.inv_deliv USING btree (student_id, proj_id) WHERE ((status = 'done'::text) AND (kind = 'gift'::text));


--
-- Name: inv_deliv_req; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX inv_deliv_req ON public.inv_deliv USING btree (req);


--
-- Name: inv_deliv_th_once; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX inv_deliv_th_once ON public.inv_deliv USING btree (takehome_id) WHERE ((status = 'done'::text) AND (takehome_id IS NOT NULL));


--
-- Name: inv_log_at; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX inv_log_at ON public.inv_log USING btree (at DESC);


--
-- Name: inv_log_deliv; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX inv_log_deliv ON public.inv_log USING btree (delivery_id);


--
-- Name: inv_log_th; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX inv_log_th ON public.inv_log USING btree (takehome_id);


--
-- Name: monthly_reports_month; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX monthly_reports_month ON public.monthly_reports USING btree (month);


--
-- Name: monthly_reports_photos; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX monthly_reports_photos ON public.monthly_reports USING gin (photos);


--
-- Name: part_drops_day; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX part_drops_day ON public.part_drops USING btree (student_id, day);


--
-- Name: part_drops_stu; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX part_drops_stu ON public.part_drops USING btree (student_id, seen);


--
-- Name: practice_runs_cw; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX practice_runs_cw ON public.practice_runs USING btree (class_id, week);


--
-- Name: practice_runs_first; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX practice_runs_first ON public.practice_runs USING btree (student_id, level, week, no) WHERE first;


--
-- Name: practice_runs_sw; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX practice_runs_sw ON public.practice_runs USING btree (student_id, level, week, no);


--
-- Name: progress_archive_stu; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX progress_archive_stu ON public.progress_archive USING btree (student_id);


--
-- Name: quiz_battle_active; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX quiz_battle_active ON public.quiz_battles USING btree (session_id) WHERE (NOT cleared);


--
-- Name: quiz_open_one; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX quiz_open_one ON public.quiz_sessions USING btree (class_id) WHERE ((closed_at IS NULL) AND (NOT makeup));


--
-- Name: quiz_sessions_cw; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX quiz_sessions_cw ON public.quiz_sessions USING btree (class_id, week);


--
-- Name: reward_log_t; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX reward_log_t ON public.reward_log USING btree (t);


--
-- Name: student_levels_stu; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX student_levels_stu ON public.student_levels USING btree (student_id, created_at);


--
-- Name: students_fcode_key; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX students_fcode_key ON public.students USING btree (fcode);


--
-- Name: students_level_name; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX students_level_name ON public.students USING btree (level, lower(name));


--
-- Name: submissions_demo_one; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX submissions_demo_one ON public.submissions USING btree (class_id, week, date, task, lower(name)) WHERE (student_id IS NULL);


--
-- Name: submissions_group; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX submissions_group ON public.submissions USING btree (group_id) WHERE (group_id IS NOT NULL);


--
-- Name: submissions_one_per_task; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX submissions_one_per_task ON public.submissions USING btree (student_id, class_id, week, date, task) WHERE (student_id IS NOT NULL);


--
-- Name: submissions_student_week; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX submissions_student_week ON public.submissions USING btree (student_id, week);


--
-- Name: takehome_once_lv; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX takehome_once_lv ON public.takehome USING btree (student_id, year, semester, level, week);


--
-- Name: takehome_round; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX takehome_round ON public.takehome USING btree (student_id, year, round);


--
-- Name: bname; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX bname ON storage.buckets USING btree (name);


--
-- Name: bucket_lifecycle_states_due_idx; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX bucket_lifecycle_states_due_idx ON storage.bucket_lifecycle_states USING btree (next_run_at, bucket_id) WHERE (next_run_at IS NOT NULL);


--
-- Name: buckets_analytics_unique_name_idx; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX buckets_analytics_unique_name_idx ON storage.buckets_analytics USING btree (name) WHERE (deleted_at IS NULL);


--
-- Name: idx_multipart_uploads_list; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX idx_multipart_uploads_list ON storage.s3_multipart_uploads USING btree (bucket_id, key, created_at);


--
-- Name: idx_multipart_uploads_parts_upload_part; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX idx_multipart_uploads_parts_upload_part ON storage.s3_multipart_uploads_parts USING btree (upload_id, part_number);


--
-- Name: idx_objects_bucket_id_name; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX idx_objects_bucket_id_name ON storage.objects USING btree (bucket_id, name COLLATE "C");


--
-- Name: idx_objects_bucket_id_name_lower; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX idx_objects_bucket_id_name_lower ON storage.objects USING btree (bucket_id, lower(name) COLLATE "C");


--
-- Name: idx_objects_current_version; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX idx_objects_current_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (archived_at IS NULL);


--
-- Name: idx_objects_delete_markers; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX idx_objects_delete_markers ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE is_delete_marker;


--
-- Name: idx_objects_null_version; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX idx_objects_null_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (NOT is_versioned);


--
-- Name: lifecycle_abandoned_artifacts_attempted_at_idx; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX lifecycle_abandoned_artifacts_attempted_at_idx ON storage.lifecycle_abandoned_artifacts USING btree (attempted_at);


--
-- Name: name_prefix_search; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX name_prefix_search ON storage.objects USING btree (name text_pattern_ops);


--
-- Name: objects_archived_due_idx; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE INDEX objects_archived_due_idx ON storage.objects USING btree (bucket_id, archived_at, name COLLATE "C") INCLUDE (id, version, is_delete_marker) WHERE (archived_at IS NOT NULL);


--
-- Name: objects_archived_order_uq; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX objects_archived_order_uq ON storage.objects USING btree (bucket_id, name COLLATE "C", archived_at) WHERE (archived_at IS NOT NULL);


--
-- Name: objects_bucket_id_name_version_key; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX objects_bucket_id_name_version_key ON storage.objects USING btree (bucket_id, name COLLATE "C", version) NULLS NOT DISTINCT;


--
-- Name: vector_indexes_name_bucket_id_idx; Type: INDEX; Schema: storage; Owner: supabase_storage_admin
--

CREATE UNIQUE INDEX vector_indexes_name_bucket_id_idx ON storage.vector_indexes USING btree (name, bucket_id);


--
-- Name: submissions block_fin_day; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER block_fin_day BEFORE INSERT ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.submissions_block_fin_day();


--
-- Name: compile_results compile_results_trim; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER compile_results_trim AFTER INSERT ON public.compile_results FOR EACH ROW EXECUTE FUNCTION public.compile_results_trim();


--
-- Name: classes demo_default_games; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER demo_default_games BEFORE INSERT ON public.classes FOR EACH ROW EXECUTE FUNCTION public.demo_default_games();


--
-- Name: submissions demo_pet_reward; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER demo_pet_reward AFTER UPDATE OF checked ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.demo_sub_pet_reward();


--
-- Name: classes guard_past; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER guard_past BEFORE UPDATE OF cancel, review, extra, skip, first_day ON public.classes FOR EACH ROW EXECUTE FUNCTION public.classes_guard_past();


--
-- Name: classes mark_absent; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER mark_absent AFTER UPDATE OF open, week, date ON public.classes FOR EACH ROW EXECUTE FUNCTION public.classes_mark_absent();


--
-- Name: submissions mark_present; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER mark_present AFTER INSERT ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.submission_mark_present();


--
-- Name: quiz_battles parts_drop_battle; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER parts_drop_battle AFTER UPDATE ON public.quiz_battles FOR EACH ROW EXECUTE FUNCTION public.parts_trg_battle();


--
-- Name: chal_runs parts_drop_chal; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER parts_drop_chal AFTER UPDATE ON public.chal_runs FOR EACH ROW EXECUTE FUNCTION public.parts_trg_chal();


--
-- Name: daily_sets parts_drop_daily; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER parts_drop_daily AFTER UPDATE ON public.daily_sets FOR EACH ROW EXECUTE FUNCTION public.parts_trg_daily();


--
-- Name: pets parts_drop_game; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER parts_drop_game AFTER UPDATE OF boss_day ON public.pets FOR EACH ROW EXECUTE FUNCTION public.parts_trg_game();


--
-- Name: progress parts_drop_progress; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER parts_drop_progress AFTER INSERT OR UPDATE OF complete ON public.progress FOR EACH ROW EXECUTE FUNCTION public.parts_trg_progress();


--
-- Name: progress pet_reward; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER pet_reward AFTER INSERT OR UPDATE OF complete ON public.progress FOR EACH ROW EXECUTE FUNCTION public.progress_pet_reward();


--
-- Name: takehome pet_reward; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER pet_reward AFTER INSERT OR UPDATE OF choice ON public.takehome FOR EACH ROW EXECUTE FUNCTION public.takehome_pet_reward();


--
-- Name: classes quiz_follow; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER quiz_follow AFTER UPDATE OF week, open, archived ON public.classes FOR EACH ROW EXECUTE FUNCTION public.classes_quiz_follow();


--
-- Name: chal_runs soc_bond_chal; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER soc_bond_chal AFTER UPDATE ON public.chal_runs FOR EACH ROW EXECUTE FUNCTION public.soc_trg_chal();


--
-- Name: daily_sets soc_bond_daily; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER soc_bond_daily AFTER UPDATE ON public.daily_sets FOR EACH ROW EXECUTE FUNCTION public.soc_trg_daily();


--
-- Name: submissions soc_bond_sub; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER soc_bond_sub AFTER INSERT ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.soc_trg_sub();


--
-- Name: app_settings touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: class_notes touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.class_notes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: classes touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: game_stars touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.game_stars FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: games touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: pet_pending touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.pet_pending FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: pets touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.pets FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: progress touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.progress FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: quiz_bank_edit touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.quiz_bank_edit FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: quiz_battles touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.quiz_battles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: quiz_results touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.quiz_results FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: quiz_sessions touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.quiz_sessions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: reward_log touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.reward_log FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: students touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: submissions touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: takehome touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.takehome FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: teacher_files touch; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER touch BEFORE UPDATE ON public.teacher_files FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: app_settings zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: classes zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.classes FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: code_remarks zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.code_remarks FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: games zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: help_queue zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.help_queue FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: pet_pending zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.pet_pending FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: progress zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.progress FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: quiz_sessions zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.quiz_sessions FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: students zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.students FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: take_auth zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.take_auth FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: takehome zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.takehome FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: teacher_files zz_rt_sync; Type: TRIGGER; Schema: public; Owner: postgres
--

CREATE TRIGGER zz_rt_sync AFTER INSERT OR DELETE OR UPDATE ON public.teacher_files FOR EACH ROW EXECUTE FUNCTION public._rt_trg();


--
-- Name: buckets enforce_bucket_name_length_trigger; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER enforce_bucket_name_length_trigger BEFORE INSERT OR UPDATE OF name ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_name_length();


--
-- Name: buckets enforce_versioning_status_transition; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER enforce_versioning_status_transition BEFORE UPDATE OF versioning_status ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_versioning_status_transition();


--
-- Name: buckets protect_active_lifecycle_states; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_active_lifecycle_states BEFORE DELETE ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_active_lifecycle_states();


--
-- Name: buckets protect_bucket_control_insert; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_bucket_control_insert BEFORE INSERT ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns('service_role');


--
-- Name: buckets protect_bucket_control_update; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_bucket_control_update BEFORE UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns();


--
-- Name: buckets protect_bucket_control_update_role; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_bucket_control_update_role AFTER UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_lifecycle_service_role('service_role');


--
-- Name: buckets protect_buckets_delete; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_buckets_delete BEFORE DELETE ON storage.buckets FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();


--
-- Name: objects protect_objects_delete; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER protect_objects_delete BEFORE DELETE ON storage.objects FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete();


--
-- Name: objects update_objects_updated_at; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER update_objects_updated_at BEFORE UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION storage.update_updated_at_column();


--
-- Name: buckets wake_lifecycle_on_policy_write; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER wake_lifecycle_on_policy_write AFTER INSERT OR UPDATE OF lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.wake_lifecycle_state();


--
-- Name: buckets wake_lifecycle_on_versioning_enable; Type: TRIGGER; Schema: storage; Owner: supabase_storage_admin
--

CREATE TRIGGER wake_lifecycle_on_versioning_enable AFTER UPDATE OF versioning_status ON storage.buckets FOR EACH ROW WHEN ((new.lifecycle_configuration IS NOT NULL)) EXECUTE FUNCTION storage.wake_lifecycle_state();


--
-- Name: battle_hits battle_hits_battle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_hits
    ADD CONSTRAINT battle_hits_battle_id_fkey FOREIGN KEY (battle_id) REFERENCES public.quiz_battles(id) ON DELETE CASCADE;


--
-- Name: battle_players battle_players_battle_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_players
    ADD CONSTRAINT battle_players_battle_id_fkey FOREIGN KEY (battle_id) REFERENCES public.quiz_battles(id) ON DELETE CASCADE;


--
-- Name: battle_players battle_players_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.battle_players
    ADD CONSTRAINT battle_players_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: chal_review chal_review_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_review
    ADD CONSTRAINT chal_review_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: chal_runs chal_runs_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_runs
    ADD CONSTRAINT chal_runs_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE CASCADE;


--
-- Name: chal_runs chal_runs_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chal_runs
    ADD CONSTRAINT chal_runs_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: class_notes class_notes_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_notes
    ADD CONSTRAINT class_notes_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: class_plan_hist class_plan_hist_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.class_plan_hist
    ADD CONSTRAINT class_plan_hist_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: code_file_versions code_file_versions_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_file_versions
    ADD CONSTRAINT code_file_versions_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.code_files(id) ON DELETE CASCADE;


--
-- Name: code_files code_files_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_files
    ADD CONSTRAINT code_files_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: code_remarks code_remarks_submission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.code_remarks
    ADD CONSTRAINT code_remarks_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.submissions(id) ON DELETE SET NULL;


--
-- Name: compile_results compile_results_submission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.compile_results
    ADD CONSTRAINT compile_results_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.submissions(id) ON DELETE CASCADE;


--
-- Name: course_release course_release_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.course_release
    ADD CONSTRAINT course_release_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: daily_review daily_review_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.daily_review
    ADD CONSTRAINT daily_review_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: daily_sets daily_sets_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.daily_sets
    ADD CONSTRAINT daily_sets_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: demo_members demo_members_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.demo_members
    ADD CONSTRAINT demo_members_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: demo_members demo_members_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.demo_members
    ADD CONSTRAINT demo_members_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: friend_events friend_events_fid_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friend_events
    ADD CONSTRAINT friend_events_fid_fkey FOREIGN KEY (fid) REFERENCES public.friendships(id) ON DELETE SET NULL;


--
-- Name: friend_events friend_events_from_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friend_events
    ADD CONSTRAINT friend_events_from_id_fkey FOREIGN KEY (from_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: friend_events friend_events_to_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friend_events
    ADD CONSTRAINT friend_events_to_id_fkey FOREIGN KEY (to_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: friendships friendships_a_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_a_fkey FOREIGN KEY (a) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: friendships friendships_b_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.friendships
    ADD CONSTRAINT friendships_b_fkey FOREIGN KEY (b) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: game_stars game_stars_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.game_stars
    ADD CONSTRAINT game_stars_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE CASCADE;


--
-- Name: game_stars game_stars_game_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.game_stars
    ADD CONSTRAINT game_stars_game_id_fkey FOREIGN KEY (game_id) REFERENCES public.games(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: game_stars game_stars_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.game_stars
    ADD CONSTRAINT game_stars_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: help_queue help_queue_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.help_queue
    ADD CONSTRAINT help_queue_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: help_queue help_queue_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.help_queue
    ADD CONSTRAINT help_queue_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE CASCADE;


--
-- Name: help_queue help_queue_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.help_queue
    ADD CONSTRAINT help_queue_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: inv_alloc inv_alloc_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_alloc
    ADD CONSTRAINT inv_alloc_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.inv_items(id);


--
-- Name: inv_bom inv_bom_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_bom
    ADD CONSTRAINT inv_bom_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.inv_items(id) ON DELETE CASCADE;


--
-- Name: inv_deliv inv_deliv_proj_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_deliv
    ADD CONSTRAINT inv_deliv_proj_id_fkey FOREIGN KEY (proj_id) REFERENCES public.inv_proj(id) ON DELETE SET NULL;


--
-- Name: inv_log inv_log_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_log
    ADD CONSTRAINT inv_log_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.inv_items(id) ON DELETE SET NULL;


--
-- Name: inv_occ inv_occ_proj_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_occ
    ADD CONSTRAINT inv_occ_proj_id_fkey FOREIGN KEY (proj_id) REFERENCES public.inv_proj(id) ON DELETE SET NULL;


--
-- Name: inv_proj_items inv_proj_items_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_proj_items
    ADD CONSTRAINT inv_proj_items_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.inv_items(id);


--
-- Name: inv_proj_items inv_proj_items_proj_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.inv_proj_items
    ADD CONSTRAINT inv_proj_items_proj_id_fkey FOREIGN KEY (proj_id) REFERENCES public.inv_proj(id) ON DELETE CASCADE;


--
-- Name: monthly_reports monthly_reports_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: monthly_reports monthly_reports_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.monthly_reports
    ADD CONSTRAINT monthly_reports_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: part_drops part_drops_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.part_drops
    ADD CONSTRAINT part_drops_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: part_sets part_sets_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.part_sets
    ADD CONSTRAINT part_sets_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: pet_pending pet_pending_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_pending
    ADD CONSTRAINT pet_pending_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE CASCADE;


--
-- Name: pet_pending pet_pending_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pet_pending
    ADD CONSTRAINT pet_pending_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: pets pets_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE CASCADE;


--
-- Name: pets pets_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: practice_open practice_open_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.practice_open
    ADD CONSTRAINT practice_open_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: practice_runs practice_runs_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.practice_runs
    ADD CONSTRAINT practice_runs_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: progress_archive progress_archive_stint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress_archive
    ADD CONSTRAINT progress_archive_stint_id_fkey FOREIGN KEY (stint_id) REFERENCES public.student_levels(id) ON DELETE CASCADE;


--
-- Name: progress_archive progress_archive_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress_archive
    ADD CONSTRAINT progress_archive_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: progress progress_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress
    ADD CONSTRAINT progress_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: progress progress_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.progress
    ADD CONSTRAINT progress_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: quiz_battles quiz_battles_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_battles
    ADD CONSTRAINT quiz_battles_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.quiz_sessions(id) ON DELETE CASCADE;


--
-- Name: quiz_paid quiz_paid_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_paid
    ADD CONSTRAINT quiz_paid_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: quiz_progress quiz_progress_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_progress
    ADD CONSTRAINT quiz_progress_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.quiz_sessions(id) ON DELETE CASCADE;


--
-- Name: quiz_progress quiz_progress_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_progress
    ADD CONSTRAINT quiz_progress_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: quiz_results quiz_results_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_results
    ADD CONSTRAINT quiz_results_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.quiz_sessions(id) ON DELETE CASCADE;


--
-- Name: quiz_results quiz_results_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_results
    ADD CONSTRAINT quiz_results_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: quiz_sessions quiz_sessions_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_sessions
    ADD CONSTRAINT quiz_sessions_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: quiz_sessions quiz_sessions_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.quiz_sessions
    ADD CONSTRAINT quiz_sessions_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: reward_log reward_log_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.reward_log
    ADD CONSTRAINT reward_log_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: reward_log reward_log_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.reward_log
    ADD CONSTRAINT reward_log_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE SET NULL;


--
-- Name: student_badges student_badges_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_badges
    ADD CONSTRAINT student_badges_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: student_levels student_levels_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_levels
    ADD CONSTRAINT student_levels_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: student_parts student_parts_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.student_parts
    ADD CONSTRAINT student_parts_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: students students_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: students students_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.students
    ADD CONSTRAINT students_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: submissions submissions_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.submissions
    ADD CONSTRAINT submissions_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: submissions submissions_demo_member_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.submissions
    ADD CONSTRAINT submissions_demo_member_id_fkey FOREIGN KEY (demo_member_id) REFERENCES public.demo_members(id) ON DELETE SET NULL;


--
-- Name: submissions submissions_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.submissions
    ADD CONSTRAINT submissions_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: take_auth take_auth_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.take_auth
    ADD CONSTRAINT take_auth_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE CASCADE;


--
-- Name: takehome takehome_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.takehome
    ADD CONSTRAINT takehome_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: takehome takehome_student_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.takehome
    ADD CONSTRAINT takehome_student_id_fkey FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;


--
-- Name: teacher_files teacher_files_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.teacher_files
    ADD CONSTRAINT teacher_files_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.classes(id) ON DELETE SET NULL;


--
-- Name: teachers teachers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.teachers
    ADD CONSTRAINT teachers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: bucket_lifecycle_states bucket_lifecycle_states_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.bucket_lifecycle_states
    ADD CONSTRAINT bucket_lifecycle_states_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) ON DELETE CASCADE;


--
-- Name: objects objects_bucketId_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.objects
    ADD CONSTRAINT "objects_bucketId_fkey" FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads s3_multipart_uploads_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.s3_multipart_uploads
    ADD CONSTRAINT s3_multipart_uploads_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id);


--
-- Name: s3_multipart_uploads_parts s3_multipart_uploads_parts_upload_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.s3_multipart_uploads_parts
    ADD CONSTRAINT s3_multipart_uploads_parts_upload_id_fkey FOREIGN KEY (upload_id) REFERENCES storage.s3_multipart_uploads(id) ON DELETE CASCADE;


--
-- Name: vector_indexes vector_indexes_bucket_id_fkey; Type: FK CONSTRAINT; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE ONLY storage.vector_indexes
    ADD CONSTRAINT vector_indexes_bucket_id_fkey FOREIGN KEY (bucket_id) REFERENCES storage.buckets_vectors(id);


--
-- Name: games all_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY all_read ON public.games FOR SELECT TO authenticated USING (true);


--
-- Name: pet_items all_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY all_read ON public.pet_items FOR SELECT TO authenticated USING (true);


--
-- Name: pet_sale all_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY all_read ON public.pet_sale FOR SELECT TO authenticated USING (true);


--
-- Name: app_settings; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: battle_hits; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.battle_hits ENABLE ROW LEVEL SECURITY;

--
-- Name: battle_players; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.battle_players ENABLE ROW LEVEL SECURITY;

--
-- Name: chal_review; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.chal_review ENABLE ROW LEVEL SECURITY;

--
-- Name: chal_runs; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.chal_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: class_notes; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.class_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: class_plan_hist; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.class_plan_hist ENABLE ROW LEVEL SECURITY;

--
-- Name: classes; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;

--
-- Name: code_file_versions; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.code_file_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: code_files; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.code_files ENABLE ROW LEVEL SECURITY;

--
-- Name: code_remarks; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.code_remarks ENABLE ROW LEVEL SECURITY;

--
-- Name: code_remarks code_remarks_teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY code_remarks_teacher_all ON public.code_remarks TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: compile_results; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.compile_results ENABLE ROW LEVEL SECURITY;

--
-- Name: compile_results compile_results_teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY compile_results_teacher_all ON public.compile_results TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: course_links; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.course_links ENABLE ROW LEVEL SECURITY;

--
-- Name: course_release; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.course_release ENABLE ROW LEVEL SECURITY;

--
-- Name: course_settings; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.course_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: course_weeks; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.course_weeks ENABLE ROW LEVEL SECURITY;

--
-- Name: daily_review; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.daily_review ENABLE ROW LEVEL SECURITY;

--
-- Name: daily_sets; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.daily_sets ENABLE ROW LEVEL SECURITY;

--
-- Name: demo_members; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.demo_members ENABLE ROW LEVEL SECURITY;

--
-- Name: det_bank; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.det_bank ENABLE ROW LEVEL SECURITY;

--
-- Name: friend_events; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.friend_events ENABLE ROW LEVEL SECURITY;

--
-- Name: friendships; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

--
-- Name: game_stars; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.game_stars ENABLE ROW LEVEL SECURITY;

--
-- Name: games; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

--
-- Name: help_queue; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.help_queue ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_alloc; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_alloc ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_bom; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_bom ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_deliv; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_deliv ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_items; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_items ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_log; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_log ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_occ; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_occ ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_proj; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_proj ENABLE ROW LEVEL SECURITY;

--
-- Name: inv_proj_items; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.inv_proj_items ENABLE ROW LEVEL SECURITY;

--
-- Name: monthly_reports; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.monthly_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: part_drops; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.part_drops ENABLE ROW LEVEL SECURITY;

--
-- Name: part_sets; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.part_sets ENABLE ROW LEVEL SECURITY;

--
-- Name: pet_items; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.pet_items ENABLE ROW LEVEL SECURITY;

--
-- Name: pet_pending; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.pet_pending ENABLE ROW LEVEL SECURITY;

--
-- Name: pet_sale; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.pet_sale ENABLE ROW LEVEL SECURITY;

--
-- Name: pets; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.pets ENABLE ROW LEVEL SECURITY;

--
-- Name: practice_bank; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.practice_bank ENABLE ROW LEVEL SECURITY;

--
-- Name: practice_open; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.practice_open ENABLE ROW LEVEL SECURITY;

--
-- Name: practice_runs; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.practice_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: presence; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.presence ENABLE ROW LEVEL SECURITY;

--
-- Name: progress; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.progress ENABLE ROW LEVEL SECURITY;

--
-- Name: progress_archive; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.progress_archive ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subs; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.push_subs ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_bank_default; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_bank_default ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_bank_edit; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_bank_edit ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_battles; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_battles ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_enemy_edit; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_enemy_edit ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_paid; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_paid ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_progress; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_progress ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_results; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;

--
-- Name: quiz_sessions; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.quiz_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: course_settings read_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY read_all ON public.course_settings FOR SELECT TO authenticated USING (true);


--
-- Name: course_weeks read_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY read_all ON public.course_weeks FOR SELECT TO authenticated USING (true);


--
-- Name: monthly_reports reports: teacher all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY "reports: teacher all" ON public.monthly_reports TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: reward_log; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.reward_log ENABLE ROW LEVEL SECURITY;

--
-- Name: student_badges; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.student_badges ENABLE ROW LEVEL SECURITY;

--
-- Name: student_levels; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.student_levels ENABLE ROW LEVEL SECURITY;

--
-- Name: student_parts; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.student_parts ENABLE ROW LEVEL SECURITY;

--
-- Name: students; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;

--
-- Name: submissions; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

--
-- Name: take_auth; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.take_auth ENABLE ROW LEVEL SECURITY;

--
-- Name: takehome; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.takehome ENABLE ROW LEVEL SECURITY;

--
-- Name: app_settings teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.app_settings TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: battle_hits teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.battle_hits TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: battle_players teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.battle_players TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: class_notes teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.class_notes TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: classes teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.classes TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: demo_members teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.demo_members TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: game_stars teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.game_stars TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: games teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.games TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: help_queue teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.help_queue TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: inv_bom teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.inv_bom TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: inv_items teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.inv_items TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: pet_items teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.pet_items TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: pet_pending teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.pet_pending TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: pets teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.pets TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: progress teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.progress TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: push_subs teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.push_subs TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_bank_default teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_bank_default TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_bank_edit teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_bank_edit TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_battles teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_battles TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_enemy_edit teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_enemy_edit TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_paid teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_paid TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_progress teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_progress TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_results teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_results TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: quiz_sessions teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.quiz_sessions TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: reward_log teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.reward_log TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: students teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.students TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: submissions teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.submissions TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: take_auth teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.take_auth TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: takehome teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.takehome TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: teacher_files teacher_all; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_all ON public.teacher_files TO authenticated USING (public.is_teacher()) WITH CHECK (public.is_teacher());


--
-- Name: teacher_files; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.teacher_files ENABLE ROW LEVEL SECURITY;

--
-- Name: chal_runs teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.chal_runs FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: class_plan_hist teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.class_plan_hist FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: code_file_versions teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.code_file_versions FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: code_files teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.code_files FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: course_links teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.course_links FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: course_release teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.course_release FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: daily_review teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.daily_review FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: daily_sets teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.daily_sets FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: det_bank teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.det_bank FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: friend_events teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.friend_events FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: friendships teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.friendships FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_alloc teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_alloc FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_deliv teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_deliv FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_log teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_log FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_occ teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_occ FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_proj teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_proj FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: inv_proj_items teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.inv_proj_items FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: part_drops teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.part_drops FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: part_sets teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.part_sets FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: practice_bank teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.practice_bank FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: practice_open teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.practice_open FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: practice_runs teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.practice_runs FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: progress_archive teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.progress_archive FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: student_badges teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.student_badges FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: student_levels teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.student_levels FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: student_parts teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.student_parts FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: wire_bank teacher_read; Type: POLICY; Schema: public; Owner: postgres
--

CREATE POLICY teacher_read ON public.wire_bank FOR SELECT TO authenticated USING (public.is_teacher());


--
-- Name: teachers; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;

--
-- Name: wire_bank; Type: ROW SECURITY; Schema: public; Owner: postgres
--

ALTER TABLE public.wire_bank ENABLE ROW LEVEL SECURITY;

--
-- Name: objects assets: player read; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "assets: player read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'private-assets'::text) AND public.can_read_asset(name)));


--
-- Name: objects assets: teacher all; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "assets: teacher all" ON storage.objects TO authenticated USING (((bucket_id = 'private-assets'::text) AND public.is_teacher())) WITH CHECK (((bucket_id = 'private-assets'::text) AND public.is_teacher()));


--
-- Name: bucket_lifecycle_states; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.bucket_lifecycle_states ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets_analytics; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.buckets_analytics ENABLE ROW LEVEL SECURITY;

--
-- Name: buckets_vectors; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.buckets_vectors ENABLE ROW LEVEL SECURITY;

--
-- Name: lifecycle_abandoned_artifacts; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.lifecycle_abandoned_artifacts ENABLE ROW LEVEL SECURITY;

--
-- Name: migrations; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.migrations ENABLE ROW LEVEL SECURITY;

--
-- Name: objects; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

--
-- Name: objects report photos: in a live report; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "report photos: in a live report" ON storage.objects FOR SELECT TO authenticated, anon USING (((bucket_id = 'report-photos'::text) AND public.report_photo_ok(name)));


--
-- Name: objects report photos: teacher all; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "report photos: teacher all" ON storage.objects TO authenticated USING (((bucket_id = 'report-photos'::text) AND public.is_teacher())) WITH CHECK (((bucket_id = 'report-photos'::text) AND public.is_teacher()));


--
-- Name: s3_multipart_uploads; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.s3_multipart_uploads ENABLE ROW LEVEL SECURITY;

--
-- Name: s3_multipart_uploads_parts; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.s3_multipart_uploads_parts ENABLE ROW LEVEL SECURITY;

--
-- Name: objects student files: own delete; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "student files: own delete" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'student-files'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)));


--
-- Name: objects student files: own upload; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "student files: own upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'student-files'::text) AND (split_part(name, '/'::text, 1) = (auth.uid())::text)));


--
-- Name: objects student files: read; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "student files: read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'student-files'::text) AND public.can_read_student_file(name)));


--
-- Name: objects student files: teacher read; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "student files: teacher read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'student-files'::text) AND public.is_teacher()));


--
-- Name: objects teacher files: student read; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "teacher files: student read" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'teacher-files'::text) AND public.can_read_file(name)));


--
-- Name: objects teacher files: teacher all; Type: POLICY; Schema: storage; Owner: supabase_storage_admin
--

CREATE POLICY "teacher files: teacher all" ON storage.objects TO authenticated USING (((bucket_id = 'teacher-files'::text) AND public.is_teacher())) WITH CHECK (((bucket_id = 'teacher-files'::text) AND public.is_teacher()));


--
-- Name: vector_indexes; Type: ROW SECURITY; Schema: storage; Owner: supabase_storage_admin
--

ALTER TABLE storage.vector_indexes ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: SCHEMA storage; Type: ACL; Schema: -; Owner: supabase_admin
--

GRANT USAGE ON SCHEMA storage TO postgres WITH GRANT OPTION;
GRANT USAGE ON SCHEMA storage TO anon;
GRANT USAGE ON SCHEMA storage TO authenticated;
GRANT USAGE ON SCHEMA storage TO service_role;
GRANT ALL ON SCHEMA storage TO supabase_storage_admin WITH GRANT OPTION;
GRANT ALL ON SCHEMA storage TO dashboard_user;


--
-- Name: FUNCTION _class_off(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._class_off(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public._class_off(p_class uuid) TO service_role;


--
-- Name: FUNCTION _class_plan(p_id uuid, p_to date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._class_plan(p_id uuid, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public._class_plan(p_id uuid, p_to date) TO service_role;


--
-- Name: FUNCTION _class_plan_base(p_id uuid, p_to date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._class_plan_base(p_id uuid, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public._class_plan_base(p_id uuid, p_to date) TO service_role;


--
-- Name: FUNCTION _inv_deliv_line(p_row jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_deliv_line(p_row jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_deliv_line(p_row jsonb) TO service_role;


--
-- Name: FUNCTION _inv_events(p_days integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_events(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_events(p_days integer) TO service_role;


--
-- Name: FUNCTION _inv_hold_span(p_level text, p_wa text, p_wb text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_hold_span(p_level text, p_wa text, p_wb text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_hold_span(p_level text, p_wa text, p_wb text) TO service_role;


--
-- Name: FUNCTION _inv_occ_release_plan(p_lines jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_occ_release_plan(p_lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_occ_release_plan(p_lines jsonb) TO service_role;


--
-- Name: FUNCTION _inv_occ_take(p_id uuid, p_item text, p_qty integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_occ_take(p_id uuid, p_item text, p_qty integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_occ_take(p_id uuid, p_item text, p_qty integer) TO service_role;


--
-- Name: FUNCTION _inv_pool(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._inv_pool() FROM PUBLIC;
GRANT ALL ON FUNCTION public._inv_pool() TO service_role;


--
-- Name: FUNCTION _lv_off(p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._lv_off(p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._lv_off(p_level text) TO service_role;


--
-- Name: FUNCTION _plan_freeze(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._plan_freeze() FROM PUBLIC;
GRANT ALL ON FUNCTION public._plan_freeze() TO service_role;


--
-- Name: FUNCTION _rev_cur(p_kind text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_cur(p_kind text) FROM PUBLIC;


--
-- Name: TABLE chal_review; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.chal_review TO service_role;


--
-- Name: FUNCTION _rev_det_view(me jsonb, rr public.chal_review); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_det_view(me jsonb, rr public.chal_review) FROM PUBLIC;


--
-- Name: FUNCTION _rev_pay(me jsonb, rr public.chal_review, p_full boolean, p_title text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_pay(me jsonb, rr public.chal_review, p_full boolean, p_title text) FROM PUBLIC;


--
-- Name: FUNCTION _rev_pick(me jsonb, p_kind text, p_wk date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_pick(me jsonb, p_kind text, p_wk date) FROM PUBLIC;


--
-- Name: FUNCTION _rev_state(me jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_state(me jsonb) FROM PUBLIC;


--
-- Name: FUNCTION _rev_wire_view(rr public.chal_review); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rev_wire_view(rr public.chal_review) FROM PUBLIC;


--
-- Name: FUNCTION _rt_ping(p_topic text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rt_ping(p_topic text) FROM PUBLIC;


--
-- Name: FUNCTION _rt_trg(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._rt_trg() FROM PUBLIC;


--
-- Name: FUNCTION _special_day(p_class uuid, p_day date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._special_day(p_class uuid, p_day date) FROM PUBLIC;


--
-- Name: FUNCTION _take_can(p_student uuid, p_day date, p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_can(p_student uuid, p_day date, p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_can(p_student uuid, p_day date, p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION _take_is_gift(p_level text, p_weeks text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_is_gift(p_level text, p_weeks text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_is_gift(p_level text, p_weeks text[]) TO service_role;


--
-- Name: FUNCTION _take_options(p_student uuid, p_day date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_options(p_student uuid, p_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_options(p_student uuid, p_day date) TO service_role;


--
-- Name: FUNCTION _take_pickable(p_level text, p_max integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_pickable(p_level text, p_max integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_pickable(p_level text, p_max integer) TO service_role;


--
-- Name: FUNCTION _take_round_extra(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_remove uuid, p_by text, p_force boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_round_extra(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_remove uuid, p_by text, p_force boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_round_extra(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_remove uuid, p_by text, p_force boolean) TO service_role;


--
-- Name: FUNCTION _take_round_set(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_by text, p_force boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_round_set(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_by text, p_force boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_round_set(p_student uuid, p_round integer, p_level text, p_week text, p_project text, p_by text, p_force boolean) TO service_role;


--
-- Name: FUNCTION _take_rounds(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_rounds(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_rounds(p_student uuid) TO service_role;


--
-- Name: FUNCTION _take_works(p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public._take_works(p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._take_works(p_level text) TO service_role;


--
-- Name: FUNCTION apply_checks_internal(p_student uuid, p_week text, p_class uuid, p_date date, p_unchecked_task text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.apply_checks_internal(p_student uuid, p_week text, p_class uuid, p_date date, p_unchecked_task text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_checks_internal(p_student uuid, p_week text, p_class uuid, p_date date, p_unchecked_task text) TO service_role;


--
-- Name: FUNCTION ask_help(p_task text, p_problem text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.ask_help(p_task text, p_problem text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ask_help(p_task text, p_problem text) TO service_role;
GRANT ALL ON FUNCTION public.ask_help(p_task text, p_problem text) TO authenticated;


--
-- Name: FUNCTION att_best_run(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.att_best_run(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.att_best_run(p_student uuid) TO service_role;


--
-- Name: FUNCTION auto_class_tick(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.auto_class_tick() FROM PUBLIC;
GRANT ALL ON FUNCTION public.auto_class_tick() TO service_role;


--
-- Name: FUNCTION auto_class_tick_now(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.auto_class_tick_now() TO authenticated;


--
-- Name: FUNCTION backup_status(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.backup_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.backup_status() TO authenticated;
GRANT ALL ON FUNCTION public.backup_status() TO service_role;


--
-- Name: FUNCTION badge_check_internal(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.badge_check_internal(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.badge_check_internal(p_student uuid) TO service_role;


--
-- Name: FUNCTION badge_defs(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.badge_defs() FROM PUBLIC;
GRANT ALL ON FUNCTION public.badge_defs() TO service_role;
GRANT ALL ON FUNCTION public.badge_defs() TO authenticated;


--
-- Name: FUNCTION badge_pick(p_ids text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.badge_pick(p_ids text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.badge_pick(p_ids text[]) TO service_role;
GRANT ALL ON FUNCTION public.badge_pick(p_ids text[]) TO authenticated;


--
-- Name: TABLE quiz_battles; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_battles TO authenticated;
GRANT ALL ON TABLE public.quiz_battles TO service_role;


--
-- Name: FUNCTION battle_active(p_sess uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_active(p_sess uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_active(p_sess uuid) TO service_role;


--
-- Name: FUNCTION battle_answer(p_sid uuid, p_pos integer, p_answer text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_answer(p_sid uuid, p_pos integer, p_answer text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_answer(p_sid uuid, p_pos integer, p_answer text) TO authenticated;
GRANT ALL ON FUNCTION public.battle_answer(p_sid uuid, p_pos integer, p_answer text) TO service_role;


--
-- Name: FUNCTION battle_check_done_internal(p_battle uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_check_done_internal(p_battle uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_check_done_internal(p_battle uuid) TO service_role;


--
-- Name: FUNCTION battle_finish_player_internal(p_battle uuid, p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_finish_player_internal(p_battle uuid, p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_finish_player_internal(p_battle uuid, p_student uuid) TO service_role;


--
-- Name: FUNCTION battle_limit(q jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_limit(q jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_limit(q jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.battle_limit(q jsonb) TO service_role;


--
-- Name: FUNCTION battle_new_internal(p_sess uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_new_internal(p_sess uuid) FROM PUBLIC;


--
-- Name: FUNCTION battle_over_internal(p_battle uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_over_internal(p_battle uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_over_internal(p_battle uuid) TO service_role;


--
-- Name: FUNCTION battle_pct(b public.quiz_battles); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_pct(b public.quiz_battles) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_pct(b public.quiz_battles) TO service_role;


--
-- Name: FUNCTION battle_speed(elapsed numeric, lim integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_speed(elapsed numeric, lim integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_speed(elapsed numeric, lim integer) TO authenticated;
GRANT ALL ON FUNCTION public.battle_speed(elapsed numeric, lim integer) TO service_role;


--
-- Name: FUNCTION battle_tick_internal(p_battle uuid, p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.battle_tick_internal(p_battle uuid, p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.battle_tick_internal(p_battle uuid, p_student uuid) TO service_role;


--
-- Name: FUNCTION bond_add_internal(p_pet uuid, p_kind text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_add_internal(p_pet uuid, p_kind text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_add_internal(p_pet uuid, p_kind text) TO service_role;


--
-- Name: FUNCTION bond_add_who_internal(p_student uuid, p_demo uuid, p_kind text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_add_who_internal(p_student uuid, p_demo uuid, p_kind text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_add_who_internal(p_student uuid, p_demo uuid, p_kind text) TO service_role;


--
-- Name: FUNCTION bond_lv(b integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_lv(b integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_lv(b integer) TO service_role;
GRANT ALL ON FUNCTION public.bond_lv(b integer) TO authenticated;


--
-- Name: FUNCTION bond_name(lv integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_name(lv integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_name(lv integer) TO service_role;
GRANT ALL ON FUNCTION public.bond_name(lv integer) TO authenticated;


--
-- Name: FUNCTION bond_need(lv integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_need(lv integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_need(lv integer) TO service_role;
GRANT ALL ON FUNCTION public.bond_need(lv integer) TO authenticated;


--
-- Name: FUNCTION bond_tick_internal(p_pet uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.bond_tick_internal(p_pet uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bond_tick_internal(p_pet uuid) TO service_role;


--
-- Name: FUNCTION can_read_asset(path text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.can_read_asset(path text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_read_asset(path text) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_asset(path text) TO service_role;


--
-- Name: FUNCTION can_read_file(path text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.can_read_file(path text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_read_file(path text) TO authenticated;
GRANT ALL ON FUNCTION public.can_read_file(path text) TO service_role;


--
-- Name: FUNCTION cancel_help(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.cancel_help(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_help(p_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.cancel_help(p_id uuid) TO authenticated;


--
-- Name: FUNCTION chal_bank_import(p_kind text, p_bank jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_bank_import(p_kind text, p_bank jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chal_bank_import(p_kind text, p_bank jsonb) TO authenticated;


--
-- Name: FUNCTION chal_class_view(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_class_view(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chal_class_view(p_class uuid) TO authenticated;


--
-- Name: FUNCTION chal_list(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_list() FROM PUBLIC;
GRANT ALL ON FUNCTION public.chal_list() TO authenticated;


--
-- Name: FUNCTION chal_me(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_me() FROM PUBLIC;


--
-- Name: TABLE chal_runs; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.chal_runs TO authenticated;
GRANT ALL ON TABLE public.chal_runs TO service_role;


--
-- Name: FUNCTION chal_pay(me jsonb, r public.chal_runs, p_full boolean, p_title text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_pay(me jsonb, r public.chal_runs, p_full boolean, p_title text) FROM PUBLIC;


--
-- Name: FUNCTION chal_run_get(me jsonb, p_kind text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_run_get(me jsonb, p_kind text, p_week text) FROM PUBLIC;


--
-- Name: FUNCTION chal_run_new(me jsonb, p_kind text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_run_new(me jsonb, p_kind text, p_week text) FROM PUBLIC;


--
-- Name: FUNCTION chal_week_ok(me jsonb, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.chal_week_ok(me jsonb, p_week text) FROM PUBLIC;


--
-- Name: FUNCTION change_my_pin(p_old text, p_new text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.change_my_pin(p_old text, p_new text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.change_my_pin(p_old text, p_new text) TO authenticated;
GRANT ALL ON FUNCTION public.change_my_pin(p_old text, p_new text) TO service_role;


--
-- Name: FUNCTION check_submission(p_id uuid, p_checked boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.check_submission(p_id uuid, p_checked boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.check_submission(p_id uuid, p_checked boolean) TO authenticated;
GRANT ALL ON FUNCTION public.check_submission(p_id uuid, p_checked boolean) TO service_role;


--
-- Name: FUNCTION class_plan(p_id uuid, p_to date); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.class_plan(p_id uuid, p_to date) TO authenticated;


--
-- Name: FUNCTION classes_guard_past(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.classes_guard_past() FROM PUBLIC;


--
-- Name: FUNCTION classes_mark_absent(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.classes_mark_absent() FROM PUBLIC;
GRANT ALL ON FUNCTION public.classes_mark_absent() TO service_role;


--
-- Name: FUNCTION classes_quiz_follow(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.classes_quiz_follow() FROM PUBLIC;
GRANT ALL ON FUNCTION public.classes_quiz_follow() TO service_role;


--
-- Name: FUNCTION code_lib_internal(p_sid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.code_lib_internal(p_sid uuid) FROM PUBLIC;


--
-- Name: FUNCTION compile_results_trim(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.compile_results_trim() FROM PUBLIC;


--
-- Name: FUNCTION complete_rank(t text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.complete_rank(t text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.complete_rank(t text) TO authenticated;
GRANT ALL ON FUNCTION public.complete_rank(t text) TO service_role;


--
-- Name: FUNCTION complete_text(r integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.complete_text(r integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.complete_text(r integer) TO authenticated;
GRANT ALL ON FUNCTION public.complete_text(r integer) TO service_role;


--
-- Name: FUNCTION confirm_progress(p_student uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.confirm_progress(p_student uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_progress(p_student uuid, p_week text) TO authenticated;
GRANT ALL ON FUNCTION public.confirm_progress(p_student uuid, p_week text) TO service_role;


--
-- Name: FUNCTION course_get(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_get() FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_get() TO authenticated;


--
-- Name: FUNCTION course_import(p_rows jsonb, p_settings jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_import(p_rows jsonb, p_settings jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_import(p_rows jsonb, p_settings jsonb) TO authenticated;


--
-- Name: FUNCTION course_links_replace(p_files jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_links_replace(p_files jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_links_replace(p_files jsonb) TO authenticated;


--
-- Name: FUNCTION course_off_set(p_level text, p_weeks text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_off_set(p_level text, p_weeks text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_off_set(p_level text, p_weeks text[]) TO authenticated;


--
-- Name: FUNCTION course_release_set(p_class uuid, p_week text, p_on boolean, p_what text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_release_set(p_class uuid, p_week text, p_on boolean, p_what text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_release_set(p_class uuid, p_week text, p_on boolean, p_what text) TO authenticated;


--
-- Name: FUNCTION course_task_rank(t text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.course_task_rank(t text) TO authenticated;


--
-- Name: FUNCTION course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_week_set(p_level text, p_week text, p_topic text, p_ch1 text, p_ch2 text, p_work text, p_kind text, p_note text) TO authenticated;


--
-- Name: FUNCTION course_week_taught(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.course_week_taught(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.course_week_taught(p_level text, p_week text) TO authenticated;


--
-- Name: FUNCTION daily_best_run(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_best_run(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.daily_best_run(p_student uuid) TO service_role;


--
-- Name: FUNCTION daily_get(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_get() FROM PUBLIC;
GRANT ALL ON FUNCTION public.daily_get() TO authenticated;


--
-- Name: FUNCTION daily_q(p_qid text, p_src text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_q(p_qid text, p_src text) FROM PUBLIC;


--
-- Name: FUNCTION daily_status(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.daily_status() TO authenticated;


--
-- Name: FUNCTION daily_streak(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_streak(p_student uuid) FROM PUBLIC;


--
-- Name: FUNCTION daily_submit(p_answers text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_submit(p_answers text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.daily_submit(p_answers text[]) TO authenticated;


--
-- Name: FUNCTION daily_view(p_student uuid, p_day date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.daily_view(p_student uuid, p_day date) FROM PUBLIC;


--
-- Name: FUNCTION demo_classmates(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_classmates() FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_classmates() TO authenticated;
GRANT ALL ON FUNCTION public.demo_classmates() TO service_role;


--
-- Name: FUNCTION demo_clear(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_clear(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_clear(p_class uuid) TO service_role;
GRANT ALL ON FUNCTION public.demo_clear(p_class uuid) TO authenticated;


--
-- Name: FUNCTION demo_default_games(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_default_games() FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_default_games() TO service_role;


--
-- Name: FUNCTION demo_my_submissions(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_my_submissions() FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_my_submissions() TO authenticated;
GRANT ALL ON FUNCTION public.demo_my_submissions() TO service_role;


--
-- Name: FUNCTION demo_pet_transfer(p_member uuid, p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_pet_transfer(p_member uuid, p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_pet_transfer(p_member uuid, p_student uuid) TO authenticated;
GRANT ALL ON FUNCTION public.demo_pet_transfer(p_member uuid, p_student uuid) TO service_role;


--
-- Name: FUNCTION demo_sub_pet_reward(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_sub_pet_reward() FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_sub_pet_reward() TO service_role;


--
-- Name: FUNCTION demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]) TO authenticated;
GRANT ALL ON FUNCTION public.demo_submit(p_task text, p_board text, p_problem text, p_code text, p_log text, p_partners text[]) TO service_role;


--
-- Name: FUNCTION demo_task_names(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.demo_task_names(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.demo_task_names(p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.demo_task_names(p_class uuid) TO service_role;


--
-- Name: FUNCTION det_fix(p_week text, p_answer text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.det_fix(p_week text, p_answer text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.det_fix(p_week text, p_answer text) TO authenticated;


--
-- Name: FUNCTION det_get(p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.det_get(p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.det_get(p_week text) TO authenticated;


--
-- Name: FUNCTION det_hint(p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.det_hint(p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.det_hint(p_week text) TO authenticated;


--
-- Name: FUNCTION det_line(p_week text, p_line integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.det_line(p_week text, p_line integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.det_line(p_week text, p_line integer) TO authenticated;


--
-- Name: FUNCTION det_view(me jsonb, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.det_view(me jsonb, p_week text) FROM PUBLIC;


--
-- Name: FUNCTION fr_cls_name(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_cls_name(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_cls_name(p_class uuid) TO service_role;


--
-- Name: FUNCTION fr_event_internal(p_fid uuid, p_from uuid, p_to uuid, p_kind text, p_item text, p_n integer, p_pts integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_event_internal(p_fid uuid, p_from uuid, p_to uuid, p_kind text, p_item text, p_n integer, p_pts integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_event_internal(p_fid uuid, p_from uuid, p_to uuid, p_kind text, p_item text, p_n integer, p_pts integer) TO service_role;


--
-- Name: FUNCTION fr_lv(p integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_lv(p integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_lv(p integer) TO service_role;
GRANT ALL ON FUNCTION public.fr_lv(p integer) TO authenticated;


--
-- Name: TABLE friendships; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.friendships TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.friendships TO authenticated;
GRANT ALL ON TABLE public.friendships TO service_role;


--
-- Name: FUNCTION fr_mine_internal(p_fid uuid, p_me uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_mine_internal(p_fid uuid, p_me uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_mine_internal(p_fid uuid, p_me uuid) TO service_role;


--
-- Name: FUNCTION fr_need(lv integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_need(lv integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_need(lv integer) TO service_role;
GRANT ALL ON FUNCTION public.fr_need(lv integer) TO authenticated;


--
-- Name: FUNCTION fr_titles(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.fr_titles() FROM PUBLIC;
GRANT ALL ON FUNCTION public.fr_titles() TO service_role;
GRANT ALL ON FUNCTION public.fr_titles() TO authenticated;


--
-- Name: FUNCTION friend_answer(p_fid uuid, p_ok boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_answer(p_fid uuid, p_ok boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_answer(p_fid uuid, p_ok boolean) TO service_role;
GRANT ALL ON FUNCTION public.friend_answer(p_fid uuid, p_ok boolean) TO authenticated;


--
-- Name: FUNCTION friend_feed(p_fid uuid, p_item text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_feed(p_fid uuid, p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_feed(p_fid uuid, p_item text) TO service_role;
GRANT ALL ON FUNCTION public.friend_feed(p_fid uuid, p_item text) TO authenticated;


--
-- Name: FUNCTION friend_gift(p_fid uuid, p_item text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_gift(p_fid uuid, p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_gift(p_fid uuid, p_item text) TO service_role;
GRANT ALL ON FUNCTION public.friend_gift(p_fid uuid, p_item text) TO authenticated;


--
-- Name: FUNCTION friend_gift_part(p_fid uuid, p_part text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_gift_part(p_fid uuid, p_part text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_gift_part(p_fid uuid, p_part text) TO service_role;
GRANT ALL ON FUNCTION public.friend_gift_part(p_fid uuid, p_part text) TO authenticated;


--
-- Name: FUNCTION friend_parts(p_fid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_parts(p_fid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_parts(p_fid uuid) TO service_role;
GRANT ALL ON FUNCTION public.friend_parts(p_fid uuid) TO authenticated;


--
-- Name: FUNCTION friend_remove(p_fid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_remove(p_fid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_remove(p_fid uuid) TO service_role;
GRANT ALL ON FUNCTION public.friend_remove(p_fid uuid) TO authenticated;


--
-- Name: FUNCTION friend_request(p_code text, p_sid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_request(p_code text, p_sid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_request(p_code text, p_sid uuid) TO service_role;
GRANT ALL ON FUNCTION public.friend_request(p_code text, p_sid uuid) TO authenticated;


--
-- Name: FUNCTION friend_say(p_fid uuid, p_kind text, p_n integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_say(p_fid uuid, p_kind text, p_n integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_say(p_fid uuid, p_kind text, p_n integer) TO service_role;
GRANT ALL ON FUNCTION public.friend_say(p_fid uuid, p_kind text, p_n integer) TO authenticated;


--
-- Name: FUNCTION friend_title_answer(p_fid uuid, p_ok boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_title_answer(p_fid uuid, p_ok boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_title_answer(p_fid uuid, p_ok boolean) TO service_role;
GRANT ALL ON FUNCTION public.friend_title_answer(p_fid uuid, p_ok boolean) TO authenticated;


--
-- Name: FUNCTION friend_title_ask(p_fid uuid, p_key text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_title_ask(p_fid uuid, p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_title_ask(p_fid uuid, p_key text) TO service_role;
GRANT ALL ON FUNCTION public.friend_title_ask(p_fid uuid, p_key text) TO authenticated;


--
-- Name: FUNCTION friend_title_drop(p_fid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_title_drop(p_fid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_title_drop(p_fid uuid) TO service_role;
GRANT ALL ON FUNCTION public.friend_title_drop(p_fid uuid) TO authenticated;


--
-- Name: FUNCTION friend_visit(p_fid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friend_visit(p_fid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friend_visit(p_fid uuid) TO service_role;
GRANT ALL ON FUNCTION public.friend_visit(p_fid uuid) TO authenticated;


--
-- Name: FUNCTION friends_admin(p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friends_admin(p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friends_admin(p_level text) TO service_role;
GRANT ALL ON FUNCTION public.friends_admin(p_level text) TO authenticated;


--
-- Name: FUNCTION friends_admin_remove(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friends_admin_remove(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friends_admin_remove(p_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.friends_admin_remove(p_id uuid) TO authenticated;


--
-- Name: FUNCTION friends_level_set(p_level text, p_on boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friends_level_set(p_level text, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friends_level_set(p_level text, p_on boolean) TO service_role;
GRANT ALL ON FUNCTION public.friends_level_set(p_level text, p_on boolean) TO authenticated;


--
-- Name: FUNCTION friends_off(p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.friends_off(p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.friends_off(p_level text) TO service_role;
GRANT ALL ON FUNCTION public.friends_off(p_level text) TO authenticated;


--
-- Name: FUNCTION game_delete(p_id text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.game_delete(p_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.game_delete(p_id text) TO authenticated;
GRANT ALL ON FUNCTION public.game_delete(p_id text) TO service_role;


--
-- Name: FUNCTION game_enabled_for(p_class uuid, p_game text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.game_enabled_for(p_class uuid, p_game text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.game_enabled_for(p_class uuid, p_game text) TO authenticated;
GRANT ALL ON FUNCTION public.game_enabled_for(p_class uuid, p_game text) TO service_role;


--
-- Name: FUNCTION game_register(p_file text, p_title text, p_syntax text, p_levels text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.game_register(p_file text, p_title text, p_syntax text, p_levels text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.game_register(p_file text, p_title text, p_syntax text, p_levels text[]) TO authenticated;
GRANT ALL ON FUNCTION public.game_register(p_file text, p_title text, p_syntax text, p_levels text[]) TO service_role;


--
-- Name: FUNCTION game_star(p_game text, p_stars integer, p_total integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.game_star(p_game text, p_stars integer, p_total integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.game_star(p_game text, p_stars integer, p_total integer) TO authenticated;
GRANT ALL ON FUNCTION public.game_star(p_game text, p_stars integer, p_total integer) TO service_role;


--
-- Name: FUNCTION games_set(p_class uuid, p_games text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.games_set(p_class uuid, p_games text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.games_set(p_class uuid, p_games text[]) TO authenticated;
GRANT ALL ON FUNCTION public.games_set(p_class uuid, p_games text[]) TO service_role;


--
-- Name: FUNCTION gen_class_code(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.gen_class_code() FROM PUBLIC;
GRANT ALL ON FUNCTION public.gen_class_code() TO authenticated;
GRANT ALL ON FUNCTION public.gen_class_code() TO service_role;


--
-- Name: FUNCTION gen_fcode(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.gen_fcode() FROM PUBLIC;
GRANT ALL ON FUNCTION public.gen_fcode() TO service_role;
GRANT ALL ON FUNCTION public.gen_fcode() TO authenticated;


--
-- Name: FUNCTION gen_pin(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.gen_pin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.gen_pin() TO authenticated;
GRANT ALL ON FUNCTION public.gen_pin() TO service_role;


--
-- Name: FUNCTION help_done(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.help_done(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.help_done(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.help_done(p_id uuid) TO service_role;


--
-- Name: FUNCTION help_position(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.help_position(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.help_position(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.help_position(p_id uuid) TO service_role;


--
-- Name: FUNCTION history_internal(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.history_internal(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.history_internal(p_student uuid) TO service_role;


--
-- Name: FUNCTION ical_new_token(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.ical_new_token() FROM PUBLIC;


--
-- Name: FUNCTION ical_reset(p_student uuid, p_all_students boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.ical_reset(p_student uuid, p_all_students boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ical_reset(p_student uuid, p_all_students boolean) TO authenticated;
GRANT ALL ON FUNCTION public.ical_reset(p_student uuid, p_all_students boolean) TO service_role;


--
-- Name: FUNCTION inv_alerts(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_alerts() FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_alerts() TO service_role;
GRANT ALL ON FUNCTION public.inv_alerts() TO authenticated;


--
-- Name: FUNCTION inv_alloc_class(p_class uuid, p_items jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_alloc_class(p_class uuid, p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_alloc_class(p_class uuid, p_items jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.inv_alloc_class(p_class uuid, p_items jsonb) TO service_role;


--
-- Name: FUNCTION inv_alloc_return(p_ids uuid[], p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_alloc_return(p_ids uuid[], p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_alloc_return(p_ids uuid[], p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_alloc_return(p_ids uuid[], p_note text) TO service_role;


--
-- Name: FUNCTION inv_bom_set(p_level text, p_week text, p_items jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_bom_set(p_level text, p_week text, p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_bom_set(p_level text, p_week text, p_items jsonb) TO service_role;
GRANT ALL ON FUNCTION public.inv_bom_set(p_level text, p_week text, p_items jsonb) TO authenticated;


--
-- Name: FUNCTION inv_broken(p_id text, p_qty integer, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_broken(p_id text, p_qty integer, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_broken(p_id text, p_qty integer, p_note text) TO service_role;
GRANT ALL ON FUNCTION public.inv_broken(p_id text, p_qty integer, p_note text) TO authenticated;


--
-- Name: FUNCTION inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text) TO service_role;
GRANT ALL ON FUNCTION public.inv_buy(p_id text, p_qty integer, p_unit numeric, p_total numeric, p_keep boolean, p_note text) TO authenticated;


--
-- Name: FUNCTION inv_count(p_id text, p_qty integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_count(p_id text, p_qty integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_count(p_id text, p_qty integer) TO service_role;
GRANT ALL ON FUNCTION public.inv_count(p_id text, p_qty integer) TO authenticated;


--
-- Name: FUNCTION inv_count_bulk(p_rows jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_count_bulk(p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_count_bulk(p_rows jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.inv_count_bulk(p_rows jsonb) TO service_role;


--
-- Name: FUNCTION inv_daily_ok(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_daily_ok() FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_daily_ok() TO authenticated;
GRANT ALL ON FUNCTION public.inv_daily_ok() TO service_role;


--
-- Name: FUNCTION inv_data(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_data() FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_data() TO service_role;
GRANT ALL ON FUNCTION public.inv_data() TO authenticated;


--
-- Name: FUNCTION inv_delete(p_id text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_delete(p_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_delete(p_id text) TO service_role;
GRANT ALL ON FUNCTION public.inv_delete(p_id text) TO authenticated;


--
-- Name: FUNCTION inv_deliv_state(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_deliv_state(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_deliv_state(p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.inv_deliv_state(p_class uuid) TO service_role;


--
-- Name: FUNCTION inv_deliver(p_req uuid, p_rows jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_deliver(p_req uuid, p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_deliver(p_req uuid, p_rows jsonb) TO service_role;
GRANT ALL ON FUNCTION public.inv_deliver(p_req uuid, p_rows jsonb) TO authenticated;


--
-- Name: FUNCTION inv_deliver_preview(p_rows jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_deliver_preview(p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_deliver_preview(p_rows jsonb) TO service_role;
GRANT ALL ON FUNCTION public.inv_deliver_preview(p_rows jsonb) TO authenticated;


--
-- Name: FUNCTION inv_deliver_undo(p_id uuid, p_kind text, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_deliver_undo(p_id uuid, p_kind text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_deliver_undo(p_id uuid, p_kind text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_deliver_undo(p_id uuid, p_kind text, p_note text) TO service_role;


--
-- Name: FUNCTION inv_import(p_rows jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_import(p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_import(p_rows jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.inv_import(p_rows jsonb) TO service_role;


--
-- Name: FUNCTION inv_log_delete(p_id bigint); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_log_delete(p_id bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_log_delete(p_id bigint) TO authenticated;
GRANT ALL ON FUNCTION public.inv_log_delete(p_id bigint) TO service_role;


--
-- Name: FUNCTION inv_need(p_days integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_need(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_need(p_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.inv_need(p_days integer) TO service_role;


--
-- Name: FUNCTION inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_occ_add(p_class uuid, p_proj text, p_label text, p_items jsonb, p_until date, p_note text) TO service_role;


--
-- Name: FUNCTION inv_occ_release(p_id uuid, p_items jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_occ_release(p_id uuid, p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_occ_release(p_id uuid, p_items jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.inv_occ_release(p_id uuid, p_items jsonb) TO service_role;


--
-- Name: FUNCTION inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_proj_save(p_id text, p_items jsonb, p_status text, p_note text) TO service_role;


--
-- Name: FUNCTION inv_proj_sync(p_list jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_proj_sync(p_list jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_proj_sync(p_list jsonb) TO service_role;
GRANT ALL ON FUNCTION public.inv_proj_sync(p_list jsonb) TO authenticated;


--
-- Name: FUNCTION inv_purchase(p_days integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_purchase(p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_purchase(p_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.inv_purchase(p_days integer) TO service_role;


--
-- Name: FUNCTION inv_restore(p_id text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_restore(p_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_restore(p_id text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_restore(p_id text) TO service_role;


--
-- Name: FUNCTION inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_save(p_id text, p_name text, p_cat text, p_loc text, p_min integer, p_price numeric, p_url text, p_note text) TO service_role;


--
-- Name: FUNCTION inv_save2(p jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_save2(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_save2(p jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.inv_save2(p jsonb) TO service_role;


--
-- Name: FUNCTION inv_spare(p_id text, p_pct integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_spare(p_id text, p_pct integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_spare(p_id text, p_pct integer) TO authenticated;
GRANT ALL ON FUNCTION public.inv_spare(p_id text, p_pct integer) TO service_role;


--
-- Name: FUNCTION inv_status(p_id text, p_status text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_status(p_id text, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_status(p_id text, p_status text) TO authenticated;
GRANT ALL ON FUNCTION public.inv_status(p_id text, p_status text) TO service_role;


--
-- Name: FUNCTION inv_trg_takehome(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.inv_trg_takehome() FROM PUBLIC;
GRANT ALL ON FUNCTION public.inv_trg_takehome() TO service_role;


--
-- Name: FUNCTION is_teacher(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.is_teacher() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_teacher() TO authenticated;
GRANT ALL ON FUNCTION public.is_teacher() TO service_role;


--
-- Name: FUNCTION mark_absent_internal(p_class uuid, p_week text, p_date date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.mark_absent_internal(p_class uuid, p_week text, p_date date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.mark_absent_internal(p_class uuid, p_week text, p_date date) TO service_role;


--
-- Name: FUNCTION me_player(OUT o_kind text, OUT o_student uuid, OUT o_demo uuid, OUT o_class uuid, OUT o_level text, OUT o_name text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.me_player(OUT o_kind text, OUT o_student uuid, OUT o_demo uuid, OUT o_class uuid, OUT o_level text, OUT o_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.me_player(OUT o_kind text, OUT o_student uuid, OUT o_demo uuid, OUT o_class uuid, OUT o_level text, OUT o_name text) TO service_role;


--
-- Name: FUNCTION my_badges(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_badges() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_badges() TO service_role;
GRANT ALL ON FUNCTION public.my_badges() TO authenticated;


--
-- Name: FUNCTION my_classmates(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_classmates() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_classmates() TO authenticated;
GRANT ALL ON FUNCTION public.my_classmates() TO service_role;


--
-- Name: FUNCTION my_course_links(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_course_links() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_course_links() TO authenticated;


--
-- Name: FUNCTION my_files(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_files() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_files() TO authenticated;
GRANT ALL ON FUNCTION public.my_files() TO service_role;


--
-- Name: FUNCTION my_games(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_games() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_games() TO authenticated;
GRANT ALL ON FUNCTION public.my_games() TO service_role;


--
-- Name: FUNCTION my_help(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_help() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_help() TO service_role;
GRANT ALL ON FUNCTION public.my_help() TO authenticated;


--
-- Name: FUNCTION my_history(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_history() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_history() TO authenticated;
GRANT ALL ON FUNCTION public.my_history() TO service_role;


--
-- Name: FUNCTION my_ical_token(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_ical_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_ical_token() TO authenticated;
GRANT ALL ON FUNCTION public.my_ical_token() TO service_role;


--
-- Name: FUNCTION my_next_class(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_next_class() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_next_class() TO authenticated;


--
-- Name: FUNCTION my_pet(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_pet() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_pet() TO service_role;
GRANT ALL ON FUNCTION public.my_pet() TO authenticated;


--
-- Name: FUNCTION today_myt(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.today_myt() FROM PUBLIC;
GRANT ALL ON FUNCTION public.today_myt() TO authenticated;
GRANT ALL ON FUNCTION public.today_myt() TO service_role;


--
-- Name: TABLE pets; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.pets TO authenticated;
GRANT ALL ON TABLE public.pets TO service_role;


--
-- Name: FUNCTION my_pet_row(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_pet_row() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_pet_row() TO service_role;


--
-- Name: FUNCTION my_practice(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_practice() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_practice() TO authenticated;


--
-- Name: FUNCTION my_progress(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_progress() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_progress() TO authenticated;
GRANT ALL ON FUNCTION public.my_progress() TO service_role;


--
-- Name: FUNCTION my_reports(); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.my_reports() TO authenticated;


--
-- Name: FUNCTION my_skip(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_skip() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_skip() TO authenticated;


--
-- Name: FUNCTION my_sync_stamp(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_sync_stamp() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_sync_stamp() TO authenticated;


--
-- Name: FUNCTION my_take_rounds(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_take_rounds() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_take_rounds() TO service_role;
GRANT ALL ON FUNCTION public.my_take_rounds() TO authenticated;


--
-- Name: FUNCTION my_takehome(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_takehome() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_takehome() TO service_role;
GRANT ALL ON FUNCTION public.my_takehome() TO authenticated;


--
-- Name: FUNCTION my_week_submissions(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.my_week_submissions() FROM PUBLIC;
GRANT ALL ON FUNCTION public.my_week_submissions() TO authenticated;
GRANT ALL ON FUNCTION public.my_week_submissions() TO service_role;


--
-- Name: FUNCTION now_myt_text(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.now_myt_text() FROM PUBLIC;
GRANT ALL ON FUNCTION public.now_myt_text() TO authenticated;
GRANT ALL ON FUNCTION public.now_myt_text() TO service_role;


--
-- Name: FUNCTION part_drop_internal(p_student uuid, p_hard boolean, p_src text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_drop_internal(p_student uuid, p_hard boolean, p_src text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_drop_internal(p_student uuid, p_hard boolean, p_src text) TO service_role;


--
-- Name: FUNCTION part_eligible_internal(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_eligible_internal(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_eligible_internal(p_student uuid) TO service_role;


--
-- Name: FUNCTION part_make(p_part text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_make(p_part text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_make(p_part text) TO service_role;
GRANT ALL ON FUNCTION public.part_make(p_part text) TO authenticated;


--
-- Name: FUNCTION part_need(r integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_need(r integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_need(r integer) TO service_role;
GRANT ALL ON FUNCTION public.part_need(r integer) TO authenticated;


--
-- Name: FUNCTION part_recycle(p_part text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_recycle(p_part text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_recycle(p_part text) TO service_role;
GRANT ALL ON FUNCTION public.part_recycle(p_part text) TO authenticated;


--
-- Name: FUNCTION part_reward(p_class uuid, p_students uuid[], p_n integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_reward(p_class uuid, p_students uuid[], p_n integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_reward(p_class uuid, p_students uuid[], p_n integer) TO service_role;
GRANT ALL ON FUNCTION public.part_reward(p_class uuid, p_students uuid[], p_n integer) TO authenticated;


--
-- Name: FUNCTION part_seen(p_ids bigint[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_seen(p_ids bigint[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_seen(p_ids bigint[]) TO service_role;
GRANT ALL ON FUNCTION public.part_seen(p_ids bigint[]) TO authenticated;


--
-- Name: FUNCTION part_set_item(lv text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_set_item(lv text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_set_item(lv text) TO service_role;
GRANT ALL ON FUNCTION public.part_set_item(lv text) TO authenticated;


--
-- Name: FUNCTION part_set_name(lv text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_set_name(lv text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_set_name(lv text) TO service_role;
GRANT ALL ON FUNCTION public.part_set_name(lv text) TO authenticated;


--
-- Name: FUNCTION part_test(p_student uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_test(p_student uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_test(p_student uuid, p_action text) TO service_role;
GRANT ALL ON FUNCTION public.part_test(p_student uuid, p_action text) TO authenticated;


--
-- Name: FUNCTION part_unseen(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_unseen() FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_unseen() TO service_role;
GRANT ALL ON FUNCTION public.part_unseen() TO authenticated;


--
-- Name: FUNCTION part_view(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.part_view() FROM PUBLIC;
GRANT ALL ON FUNCTION public.part_view() TO service_role;
GRANT ALL ON FUNCTION public.part_view() TO authenticated;


--
-- Name: FUNCTION parts_defs(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_defs() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_defs() TO service_role;
GRANT ALL ON FUNCTION public.parts_defs() TO authenticated;


--
-- Name: FUNCTION parts_trg_battle(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_trg_battle() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_trg_battle() TO service_role;


--
-- Name: FUNCTION parts_trg_chal(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_trg_chal() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_trg_chal() TO service_role;


--
-- Name: FUNCTION parts_trg_daily(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_trg_daily() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_trg_daily() TO service_role;


--
-- Name: FUNCTION parts_trg_game(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_trg_game() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_trg_game() TO service_role;


--
-- Name: FUNCTION parts_trg_progress(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.parts_trg_progress() FROM PUBLIC;
GRANT ALL ON FUNCTION public.parts_trg_progress() TO service_role;


--
-- Name: FUNCTION pending_log_internal(p_id uuid, p_msg text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pending_log_internal(p_id uuid, p_msg text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pending_log_internal(p_id uuid, p_msg text) TO service_role;


--
-- Name: FUNCTION pending_text(r integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pending_text(r integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pending_text(r integer) TO authenticated;
GRANT ALL ON FUNCTION public.pending_text(r integer) TO service_role;


--
-- Name: FUNCTION period_of(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.period_of(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.period_of(p_level text, p_week text) TO authenticated;
GRANT ALL ON FUNCTION public.period_of(p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION pet_adopt(p_species text, p_name text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_adopt(p_species text, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_adopt(p_species text, p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_adopt(p_species text, p_name text) TO service_role;


--
-- Name: FUNCTION pet_boss(p_game text, p_ok boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_boss(p_game text, p_ok boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_boss(p_game text, p_ok boolean) TO authenticated;
GRANT ALL ON FUNCTION public.pet_boss(p_game text, p_ok boolean) TO service_role;


--
-- Name: FUNCTION pet_brief(p public.pets); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_brief(p public.pets) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_brief(p public.pets) TO service_role;
GRANT ALL ON FUNCTION public.pet_brief(p public.pets) TO authenticated;


--
-- Name: FUNCTION pet_buy(p_item text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_buy(p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_buy(p_item text) TO service_role;
GRANT ALL ON FUNCTION public.pet_buy(p_item text) TO authenticated;


--
-- Name: FUNCTION pet_discharge_internal(p_student uuid, p_demo uuid, p_why text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_discharge_internal(p_student uuid, p_demo uuid, p_why text) FROM PUBLIC;


--
-- Name: FUNCTION pet_give_internal(p_student uuid, p_demo uuid, p_msg text, p_bones integer, p_xp integer, p_hearts integer, p_item text, p_teacher boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_give_internal(p_student uuid, p_demo uuid, p_msg text, p_bones integer, p_xp integer, p_hearts integer, p_item text, p_teacher boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_give_internal(p_student uuid, p_demo uuid, p_msg text, p_bones integer, p_xp integer, p_hearts integer, p_item text, p_teacher boolean) TO service_role;


--
-- Name: FUNCTION pet_grow_internal(p_pet uuid, p_before integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_grow_internal(p_pet uuid, p_before integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_grow_internal(p_pet uuid, p_before integer) TO service_role;


--
-- Name: FUNCTION pet_heal(p_pet uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_heal(p_pet uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_heal(p_pet uuid) TO authenticated;
GRANT ALL ON FUNCTION public.pet_heal(p_pet uuid) TO service_role;


--
-- Name: FUNCTION pet_hp_internal(p_student uuid, p_delta integer, p_msg text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_hp_internal(p_student uuid, p_delta integer, p_msg text) FROM PUBLIC;


--
-- Name: FUNCTION pet_is_bot(p_species text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_is_bot(p_species text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_is_bot(p_species text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_is_bot(p_species text) TO service_role;


--
-- Name: FUNCTION pet_item_price_set(p_id text, p_price integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_item_price_set(p_id text, p_price integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_item_price_set(p_id text, p_price integer) TO authenticated;


--
-- Name: FUNCTION pet_json(p public.pets); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_json(p public.pets) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_json(p public.pets) TO service_role;
GRANT ALL ON FUNCTION public.pet_json(p public.pets) TO authenticated;


--
-- Name: FUNCTION pet_log_internal(p_pet uuid, p_msg text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_log_internal(p_pet uuid, p_msg text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_log_internal(p_pet uuid, p_msg text) TO service_role;


--
-- Name: FUNCTION pet_merge_pending_internal(p_pet uuid, p_pending uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_merge_pending_internal(p_pet uuid, p_pending uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_merge_pending_internal(p_pet uuid, p_pending uuid) TO service_role;


--
-- Name: TABLE pet_items; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.pet_items TO authenticated;
GRANT ALL ON TABLE public.pet_items TO service_role;


--
-- Name: FUNCTION pet_rename(p_name text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_rename(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_rename(p_name text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_rename(p_name text) TO service_role;


--
-- Name: FUNCTION pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_reward(p_class uuid, p_students uuid[], p_bones integer, p_item text, p_reason text) TO service_role;


--
-- Name: FUNCTION pet_room(p_room jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_room(p_room jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_room(p_room jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.pet_room(p_room jsonb) TO service_role;


--
-- Name: FUNCTION pet_room_spot(p_room jsonb, p_slot text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_room_spot(p_room jsonb, p_slot text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_room_spot(p_room jsonb, p_slot text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_room_spot(p_room jsonb, p_slot text) TO service_role;


--
-- Name: FUNCTION pet_sale_set(p_pct integer, p_until date, p_food boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_sale_set(p_pct integer, p_until date, p_food boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_sale_set(p_pct integer, p_until date, p_food boolean) TO authenticated;


--
-- Name: FUNCTION pet_season_set(p_key text, p_on boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_season_set(p_key text, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_season_set(p_key text, p_on boolean) TO authenticated;
GRANT ALL ON FUNCTION public.pet_season_set(p_key text, p_on boolean) TO service_role;


--
-- Name: FUNCTION pet_seasons_all(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_seasons_all() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_seasons_all() TO authenticated;
GRANT ALL ON FUNCTION public.pet_seasons_all() TO service_role;


--
-- Name: FUNCTION pet_seasons_on(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_seasons_on() FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_seasons_on() TO authenticated;
GRANT ALL ON FUNCTION public.pet_seasons_on() TO service_role;


--
-- Name: FUNCTION pet_stage(p_xp integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_stage(p_xp integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_stage(p_xp integer) TO authenticated;
GRANT ALL ON FUNCTION public.pet_stage(p_xp integer) TO service_role;


--
-- Name: FUNCTION pet_stage_name(p_species text, i integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_stage_name(p_species text, i integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_stage_name(p_species text, i integer) TO authenticated;
GRANT ALL ON FUNCTION public.pet_stage_name(p_species text, i integer) TO service_role;


--
-- Name: FUNCTION pet_take_item_internal(p_pet uuid, p_item text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_take_item_internal(p_pet uuid, p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_take_item_internal(p_pet uuid, p_item text) TO service_role;


--
-- Name: FUNCTION pet_test(p_student uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_test(p_student uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_test(p_student uuid, p_action text) TO authenticated;


--
-- Name: FUNCTION pet_tick_internal(p_pet uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_tick_internal(p_pet uuid) FROM PUBLIC;


--
-- Name: FUNCTION pet_wear(p_slot text, p_item text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.pet_wear(p_slot text, p_item text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pet_wear(p_slot text, p_item text) TO authenticated;
GRANT ALL ON FUNCTION public.pet_wear(p_slot text, p_item text) TO service_role;


--
-- Name: FUNCTION ping(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.ping() FROM PUBLIC;
GRANT ALL ON FUNCTION public.ping() TO anon;
GRANT ALL ON FUNCTION public.ping() TO authenticated;
GRANT ALL ON FUNCTION public.ping() TO service_role;


--
-- Name: FUNCTION plan_unfreeze(p_class uuid, p_from date); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.plan_unfreeze(p_class uuid, p_from date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.plan_unfreeze(p_class uuid, p_from date) TO authenticated;


--
-- Name: FUNCTION practice_bank_import(p_file jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_bank_import(p_file jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_bank_import(p_file jsonb) TO authenticated;


--
-- Name: FUNCTION practice_bank_list(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_bank_list() FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_bank_list() TO authenticated;


--
-- Name: FUNCTION practice_class_view(p_class uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_class_view(p_class uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_class_view(p_class uuid, p_week text) TO authenticated;


--
-- Name: FUNCTION practice_norm(t text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_norm(t text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_norm(t text) TO authenticated;


--
-- Name: FUNCTION practice_open_set(p_class uuid, p_week text, p_on boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_open_set(p_class uuid, p_week text, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_open_set(p_class uuid, p_week text, p_on boolean) TO authenticated;


--
-- Name: FUNCTION practice_submit(p_week text, p_no integer, p_answers text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_submit(p_week text, p_no integer, p_answers text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_submit(p_week text, p_no integer, p_answers text[]) TO authenticated;


--
-- Name: FUNCTION practice_weeks_for(p_class uuid, p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_weeks_for(p_class uuid, p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_weeks_for(p_class uuid, p_level text) TO service_role;


--
-- Name: FUNCTION practice_wk(w text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.practice_wk(w text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.practice_wk(w text) TO authenticated;


--
-- Name: FUNCTION presence_class(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.presence_class(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.presence_class(p_class uuid) TO authenticated;


--
-- Name: FUNCTION presence_ping(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.presence_ping() FROM PUBLIC;
GRANT ALL ON FUNCTION public.presence_ping() TO authenticated;


--
-- Name: FUNCTION progress_all_internal(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.progress_all_internal(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_all_internal(p_student uuid) TO service_role;


--
-- Name: FUNCTION progress_pet_reward(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.progress_pet_reward() FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_pet_reward() TO service_role;


--
-- Name: FUNCTION quiz_bank_import(p_bank jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_bank_import(p_bank jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_bank_import(p_bank jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_bank_import(p_bank jsonb) TO service_role;


--
-- Name: FUNCTION quiz_bank_reset(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_bank_reset(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_bank_reset(p_level text, p_week text) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_bank_reset(p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION quiz_bank_save(p_level text, p_week text, p_qs jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_bank_save(p_level text, p_week text, p_qs jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_bank_save(p_level text, p_week text, p_qs jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_bank_save(p_level text, p_week text, p_qs jsonb) TO service_role;


--
-- Name: FUNCTION quiz_battle(p_class uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_battle(p_class uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_battle(p_class uuid, p_action text) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_battle(p_class uuid, p_action text) TO service_role;


--
-- Name: FUNCTION quiz_build(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_build(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_build(p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION quiz_close(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_close(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_close(p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_close(p_class uuid) TO service_role;


--
-- Name: FUNCTION quiz_close_internal(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_close_internal(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_close_internal(p_class uuid) TO service_role;


--
-- Name: FUNCTION quiz_enemy_list(p_level text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.quiz_enemy_list(p_level text) TO authenticated;


--
-- Name: FUNCTION quiz_enemy_set(p_level text, p_week text, p_kind text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.quiz_enemy_set(p_level text, p_week text, p_kind text) TO authenticated;


--
-- Name: FUNCTION quiz_is_right(q jsonb, a text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_is_right(q jsonb, a text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_is_right(q jsonb, a text) TO service_role;


--
-- Name: FUNCTION quiz_live(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_live(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_live(p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_live(p_class uuid) TO service_role;


--
-- Name: FUNCTION quiz_me(p_mk text, p_again boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_me(p_mk text, p_again boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_me(p_mk text, p_again boolean) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_me(p_mk text, p_again boolean) TO service_role;


--
-- Name: TABLE students; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.students TO authenticated;
GRANT ALL ON TABLE public.students TO service_role;


--
-- Name: FUNCTION quiz_me_student(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_me_student() FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_me_student() TO service_role;


--
-- Name: FUNCTION quiz_norm(t text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_norm(t text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_norm(t text) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_norm(t text) TO service_role;


--
-- Name: FUNCTION quiz_open(p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_open(p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_open(p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_open(p_class uuid) TO service_role;


--
-- Name: FUNCTION quiz_open_internal(p_class uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_open_internal(p_class uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_open_internal(p_class uuid, p_week text) TO service_role;


--
-- Name: FUNCTION quiz_past(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_past() FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_past() TO authenticated;
GRANT ALL ON FUNCTION public.quiz_past() TO service_role;


--
-- Name: FUNCTION quiz_prev_week(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_prev_week(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_prev_week(p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION quiz_progress_set(p_sid uuid, p_n integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_progress_set(p_sid uuid, p_n integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_progress_set(p_sid uuid, p_n integer) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_progress_set(p_sid uuid, p_n integer) TO service_role;


--
-- Name: FUNCTION quiz_public(q jsonb, seed text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_public(q jsonb, seed text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_public(q jsonb, seed text) TO service_role;


--
-- Name: TABLE quiz_results; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_results TO authenticated;
GRANT ALL ON TABLE public.quiz_results TO service_role;


--
-- Name: FUNCTION quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_record_internal(p_sess uuid, p_student uuid, p_answers text[], p_battle boolean) TO service_role;


--
-- Name: FUNCTION quiz_review(q jsonb, a text, seed text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_review(q jsonb, a text, seed text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_review(q jsonb, a text, seed text) TO service_role;


--
-- Name: FUNCTION quiz_right_text(q jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_right_text(q jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_right_text(q jsonb) TO service_role;


--
-- Name: FUNCTION quiz_session_view(p_class uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_session_view(p_class uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_session_view(p_class uuid, p_week text) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_session_view(p_class uuid, p_week text) TO service_role;


--
-- Name: FUNCTION quiz_status(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_status() FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_status() TO authenticated;
GRANT ALL ON FUNCTION public.quiz_status() TO service_role;


--
-- Name: FUNCTION quiz_submit(p_sid uuid, p_answers text[]); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_submit(p_sid uuid, p_answers text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_submit(p_sid uuid, p_answers text[]) TO authenticated;
GRANT ALL ON FUNCTION public.quiz_submit(p_sid uuid, p_answers text[]) TO service_role;


--
-- Name: FUNCTION quiz_week_qs(p_level text, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.quiz_week_qs(p_level text, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quiz_week_qs(p_level text, p_week text) TO service_role;


--
-- Name: FUNCTION recompute_all_fees(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.recompute_all_fees() FROM PUBLIC;
GRANT ALL ON FUNCTION public.recompute_all_fees() TO authenticated;
GRANT ALL ON FUNCTION public.recompute_all_fees() TO service_role;


--
-- Name: FUNCTION recompute_fees(p_student uuid, p_year text, p_semester text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.recompute_fees(p_student uuid, p_year text, p_semester text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recompute_fees(p_student uuid, p_year text, p_semester text) TO service_role;


--
-- Name: FUNCTION refresh_pending(p_student uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.refresh_pending(p_student uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_pending(p_student uuid, p_week text) TO authenticated;
GRANT ALL ON FUNCTION public.refresh_pending(p_student uuid, p_week text) TO service_role;


--
-- Name: FUNCTION refresh_pending_internal(p_student uuid, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.refresh_pending_internal(p_student uuid, p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refresh_pending_internal(p_student uuid, p_week text) TO service_role;


--
-- Name: FUNCTION regen_pin(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.regen_pin(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.regen_pin(p_student uuid) TO service_role;
GRANT ALL ON FUNCTION public.regen_pin(p_student uuid) TO authenticated;


--
-- Name: FUNCTION report_link(p_id uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_link(p_id uuid, p_action text) TO authenticated;


--
-- Name: FUNCTION report_mark(p_ids uuid[], p_status text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_mark(p_ids uuid[], p_status text) TO authenticated;


--
-- Name: FUNCTION report_photo_ok(p_name text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_photo_ok(p_name text) TO anon;
GRANT ALL ON FUNCTION public.report_photo_ok(p_name text) TO authenticated;


--
-- Name: FUNCTION report_photo_used(p_path text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_photo_used(p_path text) TO authenticated;


--
-- Name: FUNCTION report_public(p_token text, p_view boolean); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_public(p_token text, p_view boolean) TO anon;
GRANT ALL ON FUNCTION public.report_public(p_token text, p_view boolean) TO authenticated;


--
-- Name: FUNCTION report_save(p_student uuid, p_month date, p_status text, p_data jsonb, p_words text, p_lang text, p_photos text[], p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_save(p_student uuid, p_month date, p_status text, p_data jsonb, p_words text, p_lang text, p_photos text[], p_class uuid) TO authenticated;


--
-- Name: FUNCTION report_skip(p_student uuid, p_month date, p_class uuid, p_on boolean); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.report_skip(p_student uuid, p_month date, p_class uuid, p_on boolean) TO authenticated;


--
-- Name: FUNCTION rev_det_fix(p_answer text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_det_fix(p_answer text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_det_fix(p_answer text) TO authenticated;


--
-- Name: FUNCTION rev_det_get(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_det_get() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_det_get() TO authenticated;


--
-- Name: FUNCTION rev_det_hint(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_det_hint() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_det_hint() TO authenticated;


--
-- Name: FUNCTION rev_det_line(p_line integer); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_det_line(p_line integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_det_line(p_line integer) TO authenticated;


--
-- Name: FUNCTION rev_list(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_list() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_list() TO authenticated;


--
-- Name: FUNCTION rev_wire_check(p_wires jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_wire_check(p_wires jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_wire_check(p_wires jsonb) TO authenticated;


--
-- Name: FUNCTION rev_wire_get(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.rev_wire_get() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rev_wire_get() TO authenticated;


--
-- Name: FUNCTION set_course_works(p jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.set_course_works(p jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_course_works(p jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.set_course_works(p jsonb) TO service_role;


--
-- Name: FUNCTION set_takehome_internal(p_class uuid, p_student uuid, p_week text, p_date date, p_choice text, p_by text, p_project text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.set_takehome_internal(p_class uuid, p_student uuid, p_week text, p_date date, p_choice text, p_by text, p_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_takehome_internal(p_class uuid, p_student uuid, p_week text, p_date date, p_choice text, p_by text, p_project text) TO service_role;


--
-- Name: FUNCTION set_takehome_lv(p_class uuid, p_student uuid, p_level text, p_week text, p_date date, p_choice text, p_by text, p_project text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.set_takehome_lv(p_class uuid, p_student uuid, p_level text, p_week text, p_date date, p_choice text, p_by text, p_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_takehome_lv(p_class uuid, p_student uuid, p_level text, p_week text, p_date date, p_choice text, p_by text, p_project text) TO service_role;


--
-- Name: FUNCTION soc_me(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.soc_me() FROM PUBLIC;
GRANT ALL ON FUNCTION public.soc_me() TO service_role;


--
-- Name: FUNCTION soc_test(p_student uuid, p_fid uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.soc_test(p_student uuid, p_fid uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.soc_test(p_student uuid, p_fid uuid, p_action text) TO service_role;
GRANT ALL ON FUNCTION public.soc_test(p_student uuid, p_fid uuid, p_action text) TO authenticated;


--
-- Name: FUNCTION soc_trg_chal(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.soc_trg_chal() FROM PUBLIC;
GRANT ALL ON FUNCTION public.soc_trg_chal() TO service_role;


--
-- Name: FUNCTION soc_trg_daily(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.soc_trg_daily() FROM PUBLIC;
GRANT ALL ON FUNCTION public.soc_trg_daily() TO service_role;


--
-- Name: FUNCTION soc_trg_sub(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.soc_trg_sub() FROM PUBLIC;
GRANT ALL ON FUNCTION public.soc_trg_sub() TO service_role;


--
-- Name: FUNCTION social_home(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.social_home() FROM PUBLIC;
GRANT ALL ON FUNCTION public.social_home() TO service_role;
GRANT ALL ON FUNCTION public.social_home() TO authenticated;


--
-- Name: FUNCTION social_seen(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.social_seen() FROM PUBLIC;
GRANT ALL ON FUNCTION public.social_seen() TO service_role;
GRANT ALL ON FUNCTION public.social_seen() TO authenticated;


--
-- Name: FUNCTION start_class(p_id uuid, p_week text, p_date date, p_time text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.start_class(p_id uuid, p_week text, p_date date, p_time text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.start_class(p_id uuid, p_week text, p_date date, p_time text) TO authenticated;
GRANT ALL ON FUNCTION public.start_class(p_id uuid, p_week text, p_date date, p_time text) TO service_role;


--
-- Name: FUNCTION start_finishing(p_id uuid, p_date date, p_time text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.start_finishing(p_id uuid, p_date date, p_time text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.start_finishing(p_id uuid, p_date date, p_time text) TO authenticated;


--
-- Name: FUNCTION start_review(p_id uuid, p_date date, p_time text); Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON FUNCTION public.start_review(p_id uuid, p_date date, p_time text) TO authenticated;


--
-- Name: FUNCTION stop_class(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.stop_class(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stop_class(p_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.stop_class(p_id uuid) TO authenticated;


--
-- Name: FUNCTION storage_usage(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.storage_usage() FROM PUBLIC;
GRANT ALL ON FUNCTION public.storage_usage() TO authenticated;
GRANT ALL ON FUNCTION public.storage_usage() TO service_role;


--
-- Name: FUNCTION student_history(p_student uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.student_history(p_student uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.student_history(p_student uuid) TO authenticated;
GRANT ALL ON FUNCTION public.student_history(p_student uuid) TO service_role;


--
-- Name: FUNCTION student_leave(p_students uuid[], p_left boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.student_leave(p_students uuid[], p_left boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.student_leave(p_students uuid[], p_left boolean) TO authenticated;
GRANT ALL ON FUNCTION public.student_leave(p_students uuid[], p_left boolean) TO service_role;


--
-- Name: FUNCTION student_promote(p_students uuid[], p_level text, p_class uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.student_promote(p_students uuid[], p_level text, p_class uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.student_promote(p_students uuid[], p_level text, p_class uuid) TO authenticated;
GRANT ALL ON FUNCTION public.student_promote(p_students uuid[], p_level text, p_class uuid) TO service_role;


--
-- Name: FUNCTION students_move(p_moves jsonb, p_target uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.students_move(p_moves jsonb, p_target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.students_move(p_moves jsonb, p_target uuid) TO authenticated;


--
-- Name: FUNCTION submission_mark_present(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.submission_mark_present() FROM PUBLIC;
GRANT ALL ON FUNCTION public.submission_mark_present() TO service_role;


--
-- Name: FUNCTION svc_backup_done(p_stamp text, p_folder text, p_error text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_backup_done(p_stamp text, p_folder text, p_error text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_backup_done(p_stamp text, p_folder text, p_error text) TO service_role;


--
-- Name: FUNCTION svc_backup_export(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_backup_export() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_backup_export() TO service_role;


--
-- Name: FUNCTION svc_backup_export_with(p_code boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_backup_export_with(p_code boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_backup_export_with(p_code boolean) TO service_role;


--
-- Name: FUNCTION svc_backup_force(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_backup_force() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_backup_force() TO service_role;


--
-- Name: FUNCTION svc_backup_info(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_backup_info() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_backup_info() TO service_role;


--
-- Name: FUNCTION svc_cron_ok(p_secret text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_cron_ok(p_secret text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_cron_ok(p_secret text) TO service_role;


--
-- Name: FUNCTION svc_data_stamp(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_data_stamp() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_data_stamp() TO service_role;


--
-- Name: FUNCTION svc_demo_join(p_code text, p_name text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_demo_join(p_code text, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_demo_join(p_code text, p_name text) TO service_role;


--
-- Name: FUNCTION svc_fail_count(p_key text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_fail_count(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_fail_count(p_key text) TO service_role;


--
-- Name: FUNCTION svc_find_student(p_key text, p_pin text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_find_student(p_key text, p_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_find_student(p_key text, p_pin text) TO service_role;


--
-- Name: FUNCTION svc_folder_reset(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_folder_reset() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_folder_reset() TO service_role;


--
-- Name: FUNCTION svc_google_save(p_refresh text, p_email text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_google_save(p_refresh text, p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_google_save(p_refresh text, p_email text) TO service_role;


--
-- Name: FUNCTION svc_ical_feed(p_token text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_ical_feed(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_ical_feed(p_token text) TO service_role;


--
-- Name: FUNCTION svc_login_clear(p_key text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_login_clear(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_login_clear(p_key text) TO service_role;


--
-- Name: FUNCTION svc_login_fail(p_key text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_login_fail(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_login_fail(p_key text) TO service_role;


--
-- Name: FUNCTION svc_login_locked(p_key text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_login_locked(p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_login_locked(p_key text) TO service_role;


--
-- Name: FUNCTION svc_push_all(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_push_all() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_push_all() TO service_role;


--
-- Name: FUNCTION svc_push_remove(p_endpoint text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_push_remove(p_endpoint text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_push_remove(p_endpoint text) TO service_role;


--
-- Name: FUNCTION svc_reminder_due(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_reminder_due() FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_reminder_due() TO service_role;


--
-- Name: FUNCTION svc_set_auth_user(p_student uuid, p_uid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_set_auth_user(p_student uuid, p_uid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_set_auth_user(p_student uuid, p_uid uuid) TO service_role;


--
-- Name: FUNCTION svc_set_demo_auth(p_member uuid, p_uid uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.svc_set_demo_auth(p_member uuid, p_uid uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.svc_set_demo_auth(p_member uuid, p_uid uuid) TO service_role;


--
-- Name: FUNCTION sync_game_levels(p_weeks jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.sync_game_levels(p_weeks jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_game_levels(p_weeks jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.sync_game_levels(p_weeks jsonb) TO service_role;


--
-- Name: FUNCTION sync_takehome_rules(p_rules jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.sync_takehome_rules(p_rules jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_takehome_rules(p_rules jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.sync_takehome_rules(p_rules jsonb) TO service_role;


--
-- Name: FUNCTION take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean) TO service_role;
GRANT ALL ON FUNCTION public.take_auth_set(p_class uuid, p_level text, p_week text, p_on boolean) TO authenticated;


--
-- Name: FUNCTION take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text) TO service_role;
GRANT ALL ON FUNCTION public.take_round_extra(p_round integer, p_week text, p_project text, p_remove uuid, p_level text) TO authenticated;


--
-- Name: FUNCTION take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text) TO service_role;
GRANT ALL ON FUNCTION public.take_round_extra_set(p_student uuid, p_round integer, p_week text, p_project text, p_remove uuid, p_level text) TO authenticated;


--
-- Name: FUNCTION take_round_pick(p_round integer, p_week text, p_project text, p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_round_pick(p_round integer, p_week text, p_project text, p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_round_pick(p_round integer, p_week text, p_project text, p_level text) TO service_role;
GRANT ALL ON FUNCTION public.take_round_pick(p_round integer, p_week text, p_project text, p_level text) TO authenticated;


--
-- Name: FUNCTION take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text) TO service_role;
GRANT ALL ON FUNCTION public.take_round_set(p_student uuid, p_round integer, p_week text, p_project text, p_level text) TO authenticated;


--
-- Name: FUNCTION take_rounds_teacher(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_rounds_teacher() FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_rounds_teacher() TO authenticated;
GRANT ALL ON FUNCTION public.take_rounds_teacher() TO service_role;


--
-- Name: FUNCTION take_rule(p_level text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.take_rule(p_level text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_rule(p_level text) TO authenticated;
GRANT ALL ON FUNCTION public.take_rule(p_level text) TO service_role;


--
-- Name: FUNCTION takehome_choose(p_choice text, p_project text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_choose(p_choice text, p_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_choose(p_choice text, p_project text) TO authenticated;
GRANT ALL ON FUNCTION public.takehome_choose(p_choice text, p_project text) TO service_role;


--
-- Name: FUNCTION takehome_delete(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_delete(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_delete(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.takehome_delete(p_id uuid) TO service_role;


--
-- Name: FUNCTION takehome_free_decide(p_id uuid, p_action text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_free_decide(p_id uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_free_decide(p_id uuid, p_action text) TO authenticated;


--
-- Name: FUNCTION takehome_pet_reward(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_pet_reward() FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_pet_reward() TO service_role;


--
-- Name: FUNCTION takehome_pick(p_id uuid); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_pick(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_pick(p_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.takehome_pick(p_id uuid) TO service_role;


--
-- Name: FUNCTION takehome_pick_week(p_week text, p_project text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_pick_week(p_week text, p_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_pick_week(p_week text, p_project text) TO authenticated;
GRANT ALL ON FUNCTION public.takehome_pick_week(p_week text, p_project text) TO service_role;


--
-- Name: FUNCTION takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text) TO authenticated;
GRANT ALL ON FUNCTION public.takehome_set(p_class uuid, p_student uuid, p_week text, p_choice text, p_project text) TO service_role;


--
-- Name: FUNCTION task_rank(t text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.task_rank(t text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_rank(t text) TO authenticated;
GRANT ALL ON FUNCTION public.task_rank(t text) TO service_role;


--
-- Name: FUNCTION teacher_ping(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.teacher_ping() FROM PUBLIC;
GRANT ALL ON FUNCTION public.teacher_ping() TO authenticated;
GRANT ALL ON FUNCTION public.teacher_ping() TO service_role;


--
-- Name: FUNCTION touch_updated_at(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.touch_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.touch_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.touch_updated_at() TO service_role;


--
-- Name: FUNCTION week_no(w text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.week_no(w text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.week_no(w text) TO authenticated;
GRANT ALL ON FUNCTION public.week_no(w text) TO service_role;


--
-- Name: FUNCTION whoami(); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.whoami() FROM PUBLIC;
GRANT ALL ON FUNCTION public.whoami() TO service_role;
GRANT ALL ON FUNCTION public.whoami() TO authenticated;


--
-- Name: FUNCTION wire_check(p_week text, p_wires jsonb); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.wire_check(p_week text, p_wires jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wire_check(p_week text, p_wires jsonb) TO authenticated;


--
-- Name: FUNCTION wire_get(p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.wire_get(p_week text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wire_get(p_week text) TO authenticated;


--
-- Name: FUNCTION wire_view(me jsonb, p_week text); Type: ACL; Schema: public; Owner: postgres
--

REVOKE ALL ON FUNCTION public.wire_view(me jsonb, p_week text) FROM PUBLIC;


--
-- Name: FUNCTION delete_lifecycle_objects(object_ids uuid[]); Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON FUNCTION storage.delete_lifecycle_objects(object_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION storage.delete_lifecycle_objects(object_ids uuid[]) TO service_role;


--
-- Name: FUNCTION protect_active_lifecycle_states(); Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON FUNCTION storage.protect_active_lifecycle_states() FROM PUBLIC;


--
-- Name: FUNCTION reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean); Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON FUNCTION storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) TO service_role;


--
-- Name: FUNCTION wake_lifecycle_state(); Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON FUNCTION storage.wake_lifecycle_state() FROM PUBLIC;


--
-- Name: TABLE app_settings; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.app_settings TO authenticated;
GRANT ALL ON TABLE public.app_settings TO service_role;


--
-- Name: TABLE battle_hits; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.battle_hits TO authenticated;
GRANT ALL ON TABLE public.battle_hits TO service_role;


--
-- Name: SEQUENCE battle_hits_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.battle_hits_id_seq TO authenticated;
GRANT SELECT,USAGE ON SEQUENCE public.battle_hits_id_seq TO service_role;


--
-- Name: TABLE battle_players; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.battle_players TO authenticated;
GRANT ALL ON TABLE public.battle_players TO service_role;


--
-- Name: TABLE class_notes; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.class_notes TO authenticated;
GRANT ALL ON TABLE public.class_notes TO service_role;


--
-- Name: TABLE class_plan_hist; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.class_plan_hist TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.class_plan_hist TO service_role;


--
-- Name: TABLE classes; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.classes TO authenticated;
GRANT ALL ON TABLE public.classes TO service_role;


--
-- Name: TABLE code_file_versions; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_file_versions TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_file_versions TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_file_versions TO service_role;


--
-- Name: TABLE code_files; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_files TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_files TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_files TO service_role;


--
-- Name: TABLE code_remarks; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.code_remarks TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.code_remarks TO service_role;


--
-- Name: SEQUENCE code_remarks_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.code_remarks_id_seq TO authenticated;


--
-- Name: TABLE compile_results; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.compile_results TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.compile_results TO service_role;


--
-- Name: SEQUENCE compile_results_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.compile_results_id_seq TO authenticated;


--
-- Name: TABLE course_links; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_links TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_links TO service_role;


--
-- Name: TABLE course_release; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_release TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_release TO service_role;


--
-- Name: TABLE course_settings; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_settings TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_settings TO service_role;


--
-- Name: TABLE course_weeks; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_weeks TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.course_weeks TO service_role;


--
-- Name: TABLE daily_review; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_review TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_review TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_review TO service_role;


--
-- Name: TABLE daily_sets; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_sets TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_sets TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.daily_sets TO service_role;


--
-- Name: TABLE demo_members; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.demo_members TO authenticated;
GRANT ALL ON TABLE public.demo_members TO service_role;


--
-- Name: TABLE det_bank; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.det_bank TO authenticated;
GRANT ALL ON TABLE public.det_bank TO service_role;


--
-- Name: TABLE friend_events; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.friend_events TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.friend_events TO authenticated;
GRANT ALL ON TABLE public.friend_events TO service_role;


--
-- Name: SEQUENCE friend_events_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.friend_events_id_seq TO service_role;


--
-- Name: TABLE game_stars; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.game_stars TO authenticated;
GRANT ALL ON TABLE public.game_stars TO service_role;


--
-- Name: TABLE games; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.games TO authenticated;
GRANT ALL ON TABLE public.games TO service_role;


--
-- Name: TABLE help_queue; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.help_queue TO authenticated;
GRANT ALL ON TABLE public.help_queue TO service_role;


--
-- Name: TABLE inv_alloc; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_alloc TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_alloc TO authenticated;
GRANT ALL ON TABLE public.inv_alloc TO service_role;


--
-- Name: TABLE inv_bom; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_bom TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_bom TO authenticated;
GRANT ALL ON TABLE public.inv_bom TO service_role;


--
-- Name: TABLE inv_deliv; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_deliv TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_deliv TO authenticated;
GRANT ALL ON TABLE public.inv_deliv TO service_role;


--
-- Name: TABLE inv_items; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_items TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_items TO authenticated;
GRANT ALL ON TABLE public.inv_items TO service_role;


--
-- Name: TABLE inv_log; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_log TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_log TO authenticated;
GRANT ALL ON TABLE public.inv_log TO service_role;


--
-- Name: SEQUENCE inv_log_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.inv_log_id_seq TO service_role;


--
-- Name: TABLE inv_occ; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_occ TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_occ TO authenticated;
GRANT ALL ON TABLE public.inv_occ TO service_role;


--
-- Name: TABLE inv_proj; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_proj TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_proj TO authenticated;
GRANT ALL ON TABLE public.inv_proj TO service_role;


--
-- Name: TABLE inv_proj_items; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_proj_items TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.inv_proj_items TO authenticated;
GRANT ALL ON TABLE public.inv_proj_items TO service_role;


--
-- Name: TABLE monthly_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.monthly_reports TO anon;
GRANT ALL ON TABLE public.monthly_reports TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.monthly_reports TO service_role;


--
-- Name: TABLE part_drops; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.part_drops TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.part_drops TO authenticated;
GRANT ALL ON TABLE public.part_drops TO service_role;


--
-- Name: SEQUENCE part_drops_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.part_drops_id_seq TO service_role;


--
-- Name: TABLE part_sets; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.part_sets TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.part_sets TO authenticated;
GRANT ALL ON TABLE public.part_sets TO service_role;


--
-- Name: TABLE pet_pending; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.pet_pending TO authenticated;
GRANT ALL ON TABLE public.pet_pending TO service_role;


--
-- Name: TABLE pet_sale; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.pet_sale TO authenticated;
GRANT ALL ON TABLE public.pet_sale TO service_role;


--
-- Name: TABLE practice_bank; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_bank TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_bank TO service_role;


--
-- Name: TABLE practice_open; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_open TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_open TO service_role;


--
-- Name: TABLE practice_runs; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_runs TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.practice_runs TO service_role;


--
-- Name: TABLE presence; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.presence TO service_role;


--
-- Name: TABLE progress; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.progress TO authenticated;
GRANT ALL ON TABLE public.progress TO service_role;


--
-- Name: TABLE progress_archive; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.progress_archive TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.progress_archive TO authenticated;
GRANT ALL ON TABLE public.progress_archive TO service_role;


--
-- Name: SEQUENCE progress_archive_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.progress_archive_id_seq TO service_role;


--
-- Name: TABLE push_subs; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.push_subs TO authenticated;
GRANT ALL ON TABLE public.push_subs TO service_role;


--
-- Name: TABLE quiz_bank_default; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_bank_default TO authenticated;
GRANT ALL ON TABLE public.quiz_bank_default TO service_role;


--
-- Name: TABLE quiz_bank_edit; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_bank_edit TO authenticated;
GRANT ALL ON TABLE public.quiz_bank_edit TO service_role;


--
-- Name: TABLE quiz_enemy_edit; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.quiz_enemy_edit TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.quiz_enemy_edit TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.quiz_enemy_edit TO service_role;


--
-- Name: TABLE quiz_paid; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_paid TO authenticated;
GRANT ALL ON TABLE public.quiz_paid TO service_role;


--
-- Name: TABLE quiz_progress; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_progress TO authenticated;
GRANT ALL ON TABLE public.quiz_progress TO service_role;


--
-- Name: TABLE quiz_sessions; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.quiz_sessions TO authenticated;
GRANT ALL ON TABLE public.quiz_sessions TO service_role;


--
-- Name: TABLE reward_log; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.reward_log TO authenticated;
GRANT ALL ON TABLE public.reward_log TO service_role;


--
-- Name: TABLE student_badges; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_badges TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_badges TO authenticated;
GRANT ALL ON TABLE public.student_badges TO service_role;


--
-- Name: TABLE student_levels; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_levels TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_levels TO authenticated;
GRANT ALL ON TABLE public.student_levels TO service_role;


--
-- Name: TABLE student_parts; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_parts TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.student_parts TO authenticated;
GRANT ALL ON TABLE public.student_parts TO service_role;


--
-- Name: TABLE submissions; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.submissions TO authenticated;
GRANT ALL ON TABLE public.submissions TO service_role;


--
-- Name: TABLE take_auth; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.take_auth TO authenticated;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.take_auth TO service_role;


--
-- Name: TABLE takehome; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.takehome TO authenticated;
GRANT ALL ON TABLE public.takehome TO service_role;


--
-- Name: TABLE teacher_files; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.teacher_files TO authenticated;
GRANT ALL ON TABLE public.teacher_files TO service_role;


--
-- Name: TABLE teachers; Type: ACL; Schema: public; Owner: postgres
--

GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.teachers TO anon;
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.teachers TO authenticated;
GRANT ALL ON TABLE public.teachers TO service_role;


--
-- Name: TABLE wire_bank; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.wire_bank TO authenticated;
GRANT ALL ON TABLE public.wire_bank TO service_role;


--
-- Name: TABLE bucket_lifecycle_states; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT ALL ON TABLE storage.bucket_lifecycle_states TO service_role;
GRANT SELECT ON TABLE storage.bucket_lifecycle_states TO postgres;


--
-- Name: TABLE buckets; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON TABLE storage.buckets FROM supabase_storage_admin;
GRANT ALL ON TABLE storage.buckets TO supabase_storage_admin WITH GRANT OPTION;
GRANT ALL ON TABLE storage.buckets TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.buckets TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.buckets TO anon;
GRANT ALL ON TABLE storage.buckets TO postgres WITH GRANT OPTION;


--
-- Name: TABLE buckets_analytics; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT ALL ON TABLE storage.buckets_analytics TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.buckets_analytics TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.buckets_analytics TO anon;


--
-- Name: TABLE buckets_vectors; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT SELECT ON TABLE storage.buckets_vectors TO service_role;
GRANT SELECT ON TABLE storage.buckets_vectors TO anon;
GRANT SELECT ON TABLE storage.buckets_vectors TO authenticated;


--
-- Name: TABLE lifecycle_abandoned_artifacts; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT ALL ON TABLE storage.lifecycle_abandoned_artifacts TO service_role;
GRANT SELECT ON TABLE storage.lifecycle_abandoned_artifacts TO postgres;


--
-- Name: TABLE objects; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

REVOKE ALL ON TABLE storage.objects FROM supabase_storage_admin;
GRANT ALL ON TABLE storage.objects TO supabase_storage_admin WITH GRANT OPTION;
GRANT ALL ON TABLE storage.objects TO service_role;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.objects TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE storage.objects TO anon;
GRANT ALL ON TABLE storage.objects TO postgres WITH GRANT OPTION;


--
-- Name: TABLE s3_multipart_uploads; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT ALL ON TABLE storage.s3_multipart_uploads TO service_role;
GRANT SELECT ON TABLE storage.s3_multipart_uploads TO authenticated;
GRANT SELECT ON TABLE storage.s3_multipart_uploads TO anon;


--
-- Name: TABLE s3_multipart_uploads_parts; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT ALL ON TABLE storage.s3_multipart_uploads_parts TO service_role;
GRANT SELECT ON TABLE storage.s3_multipart_uploads_parts TO authenticated;
GRANT SELECT ON TABLE storage.s3_multipart_uploads_parts TO anon;


--
-- Name: TABLE vector_indexes; Type: ACL; Schema: storage; Owner: supabase_storage_admin
--

GRANT SELECT ON TABLE storage.vector_indexes TO service_role;
GRANT SELECT ON TABLE storage.vector_indexes TO anon;
GRANT SELECT ON TABLE storage.vector_indexes TO authenticated;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: supabase_admin
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: storage; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: storage; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: storage; Owner: postgres
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA storage GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict lPdXI3S5zX5N19qOTanYmHyoAUGW8fK0OYIPMbX5FKIUGZsQmxcc0ueMVNT1eFy

