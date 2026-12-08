/* =================================================================
   sched.js · 自动换周 + 自动开课 / 下课（配 setup3w.sql）
   · 每个班：第一堂（W1）日期 + 上课 / 下课时间 → 系统自己数今天是第几周
   · 行事历（全部班共用）：公共假期（每个有开关）、第五个星期六（开关）、12 月不上课、复习周
   · 补课 = 算下一周；临时停课 = 那天跳过，后面往后推
   · 真正的计算在资料库（_class_plan），这里只负责显示和设定，两边不会算出不一样的周次
   ================================================================= */
var SCH = { plans: {}, tickT: null, view: "cal", ym: {} };
var SCH_KIND = { lesson: "上课", fin: "📦 成品化", review: "📚 复习周", holiday: "🎉 假期", fifth: "第五个星期六", dec: "12 月不上课", cancel: "⛔ 停课", over: "36 周已上完" };

async function schCalLoad() {
  try {
    var r = await sb.from("app_settings").select("value").eq("key", "class_calendar").maybeSingle();
    if (!r.error && T) T.calendar = (r.data && r.data.value) || null;
  } catch (e) {}
}
function schCal() { return (T && T.calendar) || { fifth_off: true, dec_off: true, holidays: [], review: [] }; }
function schIsAuto(c) { return !!(c && c.auto && c.first_day && c.t_start && c.t_end && !c.demo && !c.archived); }
function schHM(v) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? v : ""; }
function schMD(d) { return String(d || "").slice(5).replace("-", "/"); }
function schWD(d) { var w = weekdayOf(d); return w === null ? "" : "星期" + WD[w]; }

// 一个班的上课计划（资料库算的），存起来几分钟内不重读
async function schPlan(cid, force) {
  var p = SCH.plans[cid];
  if (!force && p && Date.now() - p.at < 120000) return p.rows;
  var to = fpAdd(todayMYT(), 400);
  var r = await sb.rpc("class_plan", { p_id: cid, p_to: to });
  if (r.error) return null;
  SCH.plans[cid] = { at: Date.now(), rows: r.data || [] };
  return SCH.plans[cid].rows;
}
function schClear(cid) { if (cid) delete SCH.plans[cid]; else SCH.plans = {}; }
function schTodayRow(rows) { var t = todayMYT(); return (rows || []).filter(function (x) { return x.d === t; })[0] || null; }
function schNextRows(rows, n) { var t = todayMYT(); return (rows || []).filter(function (x) { return x.d >= t; }).slice(0, n || 8); }
function schNextLesson(rows) { var t = todayMYT(); return (rows || []).filter(function (x) { return x.d >= t && x.kind === "lesson"; })[0] || null; }

/* ---------- 开班视窗：时间表栏位 ---------- */
function schNewClassFields() {
  var y = Number(todayMYT().slice(0, 4)), m = Number(todayMYT().slice(5, 7)), sug = m === 12 ? (y + 1) + "-01-02" : todayMYT();
  return '<div id="ncSchBox" class="sch-new"><div class="muted" style="margin-top:12px"><b>🤖 自动上课</b>：设定好就不用每星期换周，时间到自动开课、下课。</div>'
    + '<div class="grid2"><div><label>第一堂课（W1）日期</label><input type="date" id="ncFirst" value="' + esc(sug) + '"></div>'
    + '<div class="grid2" style="gap:8px"><div><label>上课</label><input type="time" id="ncStart" value="10:00"></div><div><label>下课</label><input type="time" id="ncEnd" value="12:00"></div></div></div>'
    + '<div class="muted" id="ncSchHint" style="font-size:12.5px"></div></div>';
}
function schNewClassValues() {
  var f = $("ncFirst"), s = $("ncStart"), e = $("ncEnd");
  if (!f || !f.value) return {};
  var st = schHM(s && s.value), en = schHM(e && e.value);
  if (!st || !en || en <= st) return { error: "上课、下课时间要填好，下课要比上课晚。" };
  return { first_day: f.value, t_start: st, t_end: en, auto: true, date: f.value, time: st };
}

/* ---------- 一个班的时间表视窗（时间、补课、停课、接下来的课） ---------- */
async function schSheet(cid) {
  var c = findClass(cid); if (!c) return;
  var b = openSheet('<h2>📅 ' + esc(c.name) + ' · 上课时间表</h2><div id="schBody"><div class="loading"><i></i><i></i><i></i></div></div>', null, {});
  var body = b.querySelector("#schBody");
  async function draw(force) {
    c = findClass(cid); if (!c) return;
    var rows = schIsAuto(c) ? await schPlan(cid, force) : [];
    if (!body.isConnected) return;
    var nx = schNextRows(rows, 10), tr = schTodayRow(rows), nl = schNextLesson(rows);
    var h = '<div class="grid2"><div><label>第一堂课（W1）日期</label><input type="date" id="schFirst" value="' + esc(c.first_day || "") + '"></div>'
      + '<div class="grid2" style="gap:8px"><div><label>上课</label><input type="time" id="schStart" value="' + esc(c.t_start || "10:00") + '"></div><div><label>下课</label><input type="time" id="schEnd" value="' + esc(c.t_end || "12:00") + '"></div></div></div>'
      + '<label class="sch-toggle"><input type="checkbox" id="schAuto"' + (c.auto ? " checked" : "") + '> 🤖 自动上课（时间到自动开课、下课，自动换周）</label>'
      + '<div class="acts" style="margin-top:6px"><button class="btn" type="button" id="schSave">保存时间表</button></div>';
    if (schIsAuto(c)) {
      h += '<div class="sch-now">' + (tr ? "今天：" + esc(SCH_KIND[tr.kind] || tr.kind) + (tr.kind === "lesson" ? " <b>" + esc(tr.week) + "</b> · " + esc(tr.t_start) + "–" + esc(tr.t_end) : "") : (nl ? "下一堂：<b>" + esc(nl.week) + "</b> · " + esc(schMD(nl.d)) + " " + esc(schWD(nl.d)) + " " + esc(nl.t_start) + "–" + esc(nl.t_end) : "接下来没有课了")) + "</div>";
      h += '<div class="seg sch-view" style="margin-top:12px"><button type="button" data-view="cal" class="' + (SCH.view === "cal" ? "on" : "") + '">📅 月历</button><button type="button" data-view="list" class="' + (SCH.view === "list" ? "on" : "") + '">📋 列表</button></div>';
      if (SCH.view === "cal") h += schMonthHTML(c, rows, SCH.ym[cid] || schStartYM(c));
      else h += '<h3 class="sch-h">接下来</h3><div class="sch-list">' + nx.map(function (x) {
        var lesson = x.kind === "lesson", canCancel = (x.kind === "lesson" && x.note !== "补课"), isExtra = x.note === "补课";
        return '<div class="sch-row k-' + esc(x.kind) + '"><span class="sch-d">' + esc(schMD(x.d)) + ' <small>' + esc(schWD(x.d)) + "</small></span>"
          + '<span class="sch-k">' + (lesson ? "<b>" + esc(x.week) + "</b>" + (isExtra ? ' <span class="pill">补课</span>' : "") + ' <small class="muted">' + esc(x.t_start) + "–" + esc(x.t_end) + (topicOf(c.level, x.week) ? " · " + esc(topicOf(c.level, x.week)) : "") + "</small>" : esc(SCH_KIND[x.kind] || x.kind) + (x.note ? ' <small class="muted">' + esc(x.note) + "</small>" : "")) + "</span>"
          + (canCancel ? '<button class="btn ghost sm" type="button" data-cancel="' + esc(x.d) + '">停课</button>' : "")
          + (x.kind === "cancel" ? '<button class="btn ghost sm" type="button" data-uncancel="' + esc(x.d) + '">恢复</button>' : "")
          + (isExtra ? '<button class="btn ghost sm" type="button" data-unextra="' + esc(x.d) + '">删掉补课</button>' : "")
          + "</div>";
      }).join("") + "</div>";
      h += '<h3 class="sch-h">＋ 加一堂补课</h3><div class="muted" style="font-size:12.5px">补课算下一周，后面的周次自动往后推。到时间一样会自动开课。</div>'
        + '<div class="sch-extra"><input type="date" id="schXd" min="' + esc(c.first_day) + '"><input type="time" id="schXs" value="' + esc(c.t_start) + '"><input type="time" id="schXe" value="' + esc(c.t_end) + '"><button class="btn sm" type="button" id="schXadd">加补课</button></div>';
    } else h += '<div class="rules" style="margin-top:10px">填好第一堂日期、上下课时间，勾「自动上课」再保存，就不用每个星期自己换周。</div>';
    body.innerHTML = h;
    body.querySelector("#schSave").addEventListener("click", save);
    body.querySelectorAll("[data-view]").forEach(function (x) { x.addEventListener("click", function () { SCH.view = x.getAttribute("data-view"); draw(false); }); });
    body.querySelectorAll("[data-ym]").forEach(function (x) { x.addEventListener("click", function () { SCH.ym[cid] = x.getAttribute("data-ym"); draw(false); }); });
    // 月历：点日子
    body.querySelectorAll(".mc-day[data-d]").forEach(function (cell) { cell.addEventListener("click", function () {
      var d = cell.getAttribute("data-d"), k = cell.getAttribute("data-k") || "", past = d < todayMYT();
      if (k === "extra") { if (past) { toast("已经过了的补课不能删"); return; } listEdit("extra", d, false); return; }
      if (k === "lesson") { if (past) { toast("已经过了的课不能停"); return; } listEdit("cancel", d, true); return; }
      if (k === "cancel") { listEdit("cancel", d, false); return; }
      if (k === "holiday" || k === "fifth" || k === "dec") { toast((cell.getAttribute("title") || "") + " · 要改的话去「⚙️ 设定 → 🗓 行事历」"); return; }
      if (k === "fin" || k === "review") { toast((cell.getAttribute("title") || "") + " · 不算课程周"); return; }
      if (past) { toast("已经过了的日子不能加补课"); return; }
      var xd = body.querySelector("#schXd"); if (!xd) return;
      xd.value = d; var form = body.querySelector(".sch-extra"); form.scrollIntoView({ behavior: "smooth", block: "center" });
      form.classList.add("mc-flash"); setTimeout(function () { form.classList.remove("mc-flash"); }, 1400);
      toast("📌 " + schMD(d) + " " + schWD(d) + "：确认时间后按「加补课」");
    }); });
    body.querySelectorAll("[data-cancel]").forEach(function (x) { x.addEventListener("click", function () { listEdit("cancel", x.getAttribute("data-cancel"), true); }); });
    body.querySelectorAll("[data-uncancel]").forEach(function (x) { x.addEventListener("click", function () { listEdit("cancel", x.getAttribute("data-uncancel"), false); }); });
    body.querySelectorAll("[data-unextra]").forEach(function (x) { x.addEventListener("click", function () { listEdit("extra", x.getAttribute("data-unextra"), false); }); });
    var xa = body.querySelector("#schXadd"); if (xa) xa.addEventListener("click", function () {
      var d = body.querySelector("#schXd").value, s = schHM(body.querySelector("#schXs").value), e = schHM(body.querySelector("#schXe").value);
      if (!d) { alertBox("先选补课日期"); return; }
      if (!s || !e || e <= s) { alertBox("补课时间要填好，下课要比上课晚。"); return; }
      listEdit("extra", { d: d, s: s, e: e }, true);
    });
  }
  async function patch(obj, msg) {
    var epoch = SESSION_EPOCH;
    var r = await sb.from("classes").update(obj).eq("id", cid).select().single();
    if (!sessionAlive(epoch)) return false;
    if (r.error) { alertBox(/first_day|t_start|column/i.test(errText(r.error)) ? "还没跑 setup3w.sql（自动换周）。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return false; }
    var i = T.classes.findIndex(function (x) { return x.id === cid; }); if (i >= 0) T.classes[i] = Object.assign(T.classes[i], r.data);
    schClear(cid); if (msg) toast(msg);
    return true;
  }
  async function save() {
    var f = body.querySelector("#schFirst").value, s = schHM(body.querySelector("#schStart").value), e = schHM(body.querySelector("#schEnd").value), a = body.querySelector("#schAuto").checked;
    if (a && (!f || !s || !e)) { alertBox("要自动上课的话，第一堂日期和上下课时间都要填。"); return; }
    if (s && e && e <= s) { alertBox("下课要比上课晚。"); return; }
    if (await patch({ first_day: f || null, t_start: s || null, t_end: e || null, auto: !!a }, "📅 时间表存好了")) { await draw(true); schTickNow(); }
  }
  async function listEdit(field, val, add) {
    c = findClass(cid);
    var list = (c[field] || []).slice();
    if (field === "cancel") { list = list.filter(function (x) { return x !== val; }); if (add) list.push(val); }
    else { var d = add ? val.d : val; list = list.filter(function (x) { return x.d !== d; }); if (add) list.push(val); }
    list.sort(function (a, b) { var x = a.d || a, y = b.d || b; return x < y ? -1 : x > y ? 1 : 0; });
    if (field === "cancel" && add && !(await ask({ title: "这天停课？", text: schMD(val) + " " + schWD(val) + " 停课。\n后面的周次会自动往后推一周。", yes: "停课" }))) return;
    var o = {}; o[field] = list;
    if (await patch(o, field === "cancel" ? (add ? "⛔ 停课了，后面的周次往后推" : "↩ 恢复上课") : (add ? "＋ 补课加好了" : "删掉补课了"))) draw(true);
  }
  draw(false);
}

/* ---------- 月历 ---------- */
var MC_LABEL = { lesson: "", extra: "补课", fin: "成品化", review: "复习周", holiday: "假期", fifth: "第五周", dec: "12月休", cancel: "停课", over: "已上完" };
function schStartYM(c) { var t = todayMYT(); return (c.first_day && c.first_day > t ? c.first_day : t).slice(0, 7); }
function schYMAdd(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0"); }
function schMonthHTML(c, rows, ym) {
  var by = {}; (rows || []).forEach(function (x) { if (x.d.slice(0, 7) === ym) (by[x.d] = by[x.d] || []).push(x); });
  var hol = {}; (schCal().holidays || []).forEach(function (h) { if (String(h.d).slice(0, 7) === ym) hol[h.d] = h; });
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = weekdayOf(ym + "-01"), today = todayMYT();
  var lessons = (rows || []).filter(function (x) { return x.d.slice(0, 7) === ym && x.kind === "lesson"; });
  var h = '<div class="mc"><div class="mc-nav"><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, -1) + '" aria-label="上个月">‹</button><b>' + y + " 年 " + m + ' 月</b><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, 1) + '" aria-label="下个月">›</button>'
    + (ym !== today.slice(0, 7) ? '<button class="btn ghost sm" type="button" data-ym="' + today.slice(0, 7) + '">今天</button>' : "") + '<span class="sp"></span><small class="muted">' + (lessons.length ? "这个月 " + lessons.length + " 堂 · " + lessons[0].week + (lessons.length > 1 ? "–" + lessons[lessons.length - 1].week : "") : "这个月没有课") + "</small></div>"
    + '<div class="mc-grid" role="grid">' + ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="mc-wd">' + w + "</div>"; }).join("");
  for (var i = 0; i < lead; i++) h += '<div class="mc-pad"></div>';
  for (var dnum = 1; dnum <= days; dnum++) {
    var d = ym + "-" + String(dnum).padStart(2, "0"), list = by[d] || [], x = list.filter(function (r) { return r.note === "补课"; })[0] || list[0], hd = hol[d];
    var k = x ? (x.note === "补课" ? "extra" : x.kind) : "", lab = "", title = "";
    if (x) {
      if (k === "lesson" || k === "extra") { lab = x.week; title = x.week + " · " + x.t_start + "–" + x.t_end + (topicOf(c.level, x.week) ? " · " + topicOf(c.level, x.week) : "") + (k === "extra" ? "（补课）" : "") + (d >= today ? " · 点一下" + (k === "extra" ? "删掉补课" : "停课") : ""); }
      else { lab = MC_LABEL[k] || k; title = (SCH_KIND[k] || k) + (x.note ? "：" + x.note : "") + (x.week && k !== "over" ? "（上一堂 " + x.week + "）" : ""); if (k === "cancel") title += " · 点一下恢复"; }
    } else if (hd) { title = "🎉 " + (hd.n || "假期") + (hd.off === false ? "（照常上课）" : ""); }
    else if (d >= today && c.first_day && d >= c.first_day) title = "点一下加补课";
    h += '<button type="button" class="mc-day' + (k ? " k-" + k : "") + (d === today ? " today" : "") + (d < today ? " past" : "") + (hd && !x ? " hol-dot" : "") + '" data-d="' + d + '" data-k="' + k + '" title="' + esc(title) + '" aria-label="' + esc(schMD(d) + " " + (title || "")) + '"><span class="mc-n">' + dnum + "</span>" + (lab ? '<span class="mc-b">' + esc(lab) + "</span>" : "") + "</button>";
  }
  h += "</div>";
  h += '<div class="mc-legend">' + [["lesson", "上课（W 几）"], ["extra", "补课"], ["cancel", "停课"], ["holiday", "公共假期"], ["fin", "成品化"], ["review", "复习周"], ["fifth", "第五个星期六 / 12 月"]].map(function (l) { return '<span class="mc-lg k-' + l[0] + '"><i></i>' + l[1] + "</span>"; }).join("") + "</div>"
    + '<div class="muted" style="font-size:12px;margin-top:4px">点上课日 = 停课 · 点停课 = 恢复 · 点空白日子 = 加补课。停课、假期、补课都会让后面的周次自动往后推。</div></div>';
  return h;
}

/* ---------- 开课视窗：自动上课的资讯 + 帮你选好周次 ---------- */
async function schOpenClassFill(c) {
  var box = $("schOcBox"); if (!box) return;
  if (!schIsAuto(c)) { box.innerHTML = '<div class="sch-oc off"><span>🤖 还没设定自动上课</span><button class="btn ghost sm" type="button" onclick="closeSheets();schSheet(' + jsq(c.id) + ')">📅 设定时间表</button></div>'; return; }
  var rows = await schPlan(c.id);
  if (!$("schOcBox")) return;
  var tr = schTodayRow(rows), nl = schNextLesson(rows), txt;
  if (tr && tr.kind === "lesson") txt = "今天 <b>" + esc(tr.week) + "</b> · " + esc(tr.t_start) + "–" + esc(tr.t_end) + (c.open ? "（上课中，下课时间到会自动下课）" : "（时间到自动开课）");
  else if (tr && tr.kind === "review") txt = "今天是 <b>📚 复习周</b>（不算课程周）" + (c.open ? "" : " · " + esc(tr.t_start) + " 自动开课");
  else if (tr && tr.kind === "fin") txt = "今天是 <b>📦 成品化日</b>";
  else txt = (tr ? "今天" + esc(SCH_KIND[tr.kind] || "") + (tr.note ? "（" + esc(tr.note) + "）" : "") + "，" : "") + (nl ? "下一堂 <b>" + esc(nl.week) + "</b> · " + esc(schMD(nl.d)) + " " + esc(schWD(nl.d)) + " " + esc(nl.t_start) : "接下来没有课了");
  box.innerHTML = '<div class="sch-oc"><span class="sp">🤖 ' + txt + '</span><button class="btn ghost sm" type="button" onclick="closeSheets();schSheet(' + jsq(c.id) + ')">📅 时间表 / 补课 / 停课</button></div>'
    + (tr && tr.kind === "review" && !c.open ? '<div class="acts" style="margin-top:6px"><button class="btn" type="button" onclick="schStartReview(' + jsq(c.id) + ')">📚 开始复习课</button></div>' : "");
  // 「今天第几周」帮你选好：今天的课 → 那一周；不然 → 下一堂
  var sel = $("cWeek"), w = tr && tr.kind === "lesson" ? tr.week : (nl ? nl.week : "");
  if (sel && w && !c.open && sel.querySelector('option[value="' + w + '"]')) sel.value = w;
  var warn = $("schOcWarn");
  if (warn) warn.hidden = !!(tr && tr.kind === "lesson") || c.open;
}
async function schStartReview(id) {
  var epoch = SESSION_EPOCH;
  var r = await sb.rpc("start_review", { p_id: id, p_date: todayMYT(), p_time: nowHM() });
  if (!sessionAlive(epoch)) return;
  if (r.error) { alertBox(/start_review|function|schema cache/i.test(errText(r.error)) ? "还没跑 setup3w.sql。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return; }
  closeSheets(); await refreshTeacher(true); toast("📚 开始复习课（不算课程周）");
}

/* ---------- 行事历：假期开关、第五个星期六、12 月、复习周 ---------- */
function schCalSheet() {
  var cal = JSON.parse(JSON.stringify(schCal()));
  cal.holidays = cal.holidays || []; cal.review = cal.review || [];
  var b = openSheet('<h2>🗓 上课行事历（全部班）</h2><div id="calBody"></div>', null, { wide: true });
  var body = b.querySelector("#calBody");
  function draw() {
    var hs = cal.holidays.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    body.innerHTML = '<label class="sch-toggle"><input type="checkbox" id="calFifth"' + (cal.fifth_off !== false ? " checked" : "") + "> 一个月的<b>第五个星期六 / 星期日</b>不上课</label>"
      + '<label class="sch-toggle"><input type="checkbox" id="calDec"' + (cal.dec_off !== false ? " checked" : "") + "> <b>12 月</b>不上课（留作补课 / 展延）</label>"
      + '<h3 class="sch-h">📚 复习周 <small class="muted">照样自动开课、记出席，但不算课程周（W36 往后推）</small></h3>'
      + '<div class="cal-list">' + (cal.review.length ? cal.review.slice().sort().map(function (d) { return '<div class="cal-row"><span>' + esc(d) + " <small class=\"muted\">" + esc(schWD(d)) + '那一星期</small></span><button class="btn ghost sm" type="button" data-rv="' + esc(d) + '">✕</button></div>'; }).join("") : '<div class="muted">还没有复习周。</div>') + "</div>"
      + '<div class="sch-extra"><input type="date" id="calRvD"><button class="btn sm" type="button" id="calRvAdd">＋ 加复习周</button></div>'
      + '<h3 class="sch-h">🎉 公共假期 <small class="muted">勾「放假」= 那天不上课，课顺延到下一次</small></h3>'
      + '<div class="cal-list">' + (hs.length ? hs.map(function (h) {
        var wd = weekdayOf(h.d), wk = wd === 5 || wd === 6;
        return '<div class="cal-row' + (wk ? " wk" : "") + '"><span><b>' + esc(schMD(h.d)) + '</b> <small class="muted">' + esc(schWD(h.d)) + "</small> " + esc(h.n || "") + (wk ? ' <span class="pill warn">周末</span>' : "") + '</span><label class="cal-off"><input type="checkbox" data-hd="' + esc(h.d) + '"' + (h.off !== false ? " checked" : "") + '> 放假</label><button class="btn ghost sm" type="button" data-hdel="' + esc(h.d) + '" aria-label="删掉">✕</button></div>';
      }).join("") : '<div class="muted">没有假期。</div>') + "</div>"
      + '<div class="sch-extra"><input type="date" id="calHd"><input id="calHn" placeholder="名称（例如：学校假期）" maxlength="40"><button class="btn sm" type="button" id="calHadd">＋ 加假期</button></div>'
      + '<div class="muted" style="font-size:12.5px;margin-top:6px">2027 年柔佛的假期已经帮你填好（首相署公布的名单；元旦柔佛不放）。只有碰到星期六 / 星期日的才会影响上课，标了「周末」。补假日（例如星期日假期隔天补）没有列，因为不影响周末班。</div>'
      + '<div class="acts"><button class="btn" type="button" id="calSave">保存</button><button class="btn ghost" type="button" onclick="closeSheets()">取消</button></div>';
    body.querySelector("#calFifth").onchange = function () { cal.fifth_off = this.checked; };
    body.querySelector("#calDec").onchange = function () { cal.dec_off = this.checked; };
    body.querySelectorAll("[data-hd]").forEach(function (x) { x.onchange = function () { var h = cal.holidays.filter(function (y) { return y.d === x.getAttribute("data-hd"); })[0]; if (h) h.off = x.checked; }; });
    body.querySelectorAll("[data-hdel]").forEach(function (x) { x.onclick = function () { cal.holidays = cal.holidays.filter(function (y) { return y.d !== x.getAttribute("data-hdel"); }); draw(); }; });
    body.querySelectorAll("[data-rv]").forEach(function (x) { x.onclick = function () { cal.review = cal.review.filter(function (y) { return y !== x.getAttribute("data-rv"); }); draw(); }; });
    body.querySelector("#calRvAdd").onclick = function () { var d = body.querySelector("#calRvD").value; if (!d) return; if (cal.review.indexOf(d) < 0) cal.review.push(d); draw(); };
    body.querySelector("#calHadd").onclick = function () { var d = body.querySelector("#calHd").value, n = body.querySelector("#calHn").value.trim(); if (!d) return; cal.holidays = cal.holidays.filter(function (y) { return y.d !== d; }); cal.holidays.push({ d: d, n: n || "假期", off: true }); draw(); };
    body.querySelector("#calSave").onclick = async function () {
      var epoch = SESSION_EPOCH;
      var r = await sb.from("app_settings").upsert({ key: "class_calendar", value: cal }, { onConflict: "key" });
      if (!sessionAlive(epoch)) return;
      if (r.error) { alertBox("存不进去：" + friendlyDbError(r.error)); return; }
      T.calendar = cal; schClear(); closeSheets(true); toast("🗓 行事历存好了，周次已经重新算"); route();
    };
  }
  draw();
}
function schSettingsCard() {
  var cal = schCal(), y = todayMYT().slice(0, 4), hs = (cal.holidays || []).filter(function (h) { return h.off !== false; });
  var autoN = (T.classes || []).filter(schIsAuto).length, actN = (T.classes || []).filter(function (c) { return !c.archived && !c.demo; }).length;
  return '<div class="card"><h2>🤖 自动上课 / 行事历 ' + tipI("每个班设好第一堂日期和上下课时间，系统自己数周次，时间到自动开课、下课。<br>假期、第五个星期六、12 月、成品化周、复习周都会自动跳过。<br>自动开课要 Supabase 的 pg_cron（setup3w.sql 会帮你排好）；没开的话，老师页开着时也会帮忙开课。") + "</h2>"
    + '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><span class="pill' + (autoN === actN && actN ? " ok" : " warn") + '">' + autoN + " / " + actN + ' 个班自动上课</span><span class="pill">' + hs.length + " 个假期放假</span><span class=\"pill\">第五个星期六" + (cal.fifth_off !== false ? "不上" : "照上") + '</span><span class="pill">12 月' + (cal.dec_off !== false ? "不上" : "照上") + '</span><span class="pill">复习周 ' + (cal.review || []).length + "</span></div>"
    + '<div class="acts"><button class="btn ghost" type="button" onclick="schCalSheet()">🗓 行事历（假期 / 复习周）</button></div></div>';
}

/* ---------- 备用：老师页开着时，每分钟帮忙检查一次自动开课 / 下课 ---------- */
async function schTickNow() {
  if (!ME || ME.role !== "teacher" || !T) return;
  try {
    var r = await sb.rpc("auto_class_tick_now");
    if (!r.error && r.data > 0) { schClear(); await refreshTeacher(true); }
  } catch (e) {}
}
function schTickStart() { if (SCH.tickT) return; SCH.tickT = setInterval(function () { if (document.visibilityState === "visible") schTickNow(); }, 60000); setTimeout(schTickNow, 3000); }
