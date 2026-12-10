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
function schWk(x) { var w = weekdayOf(x); return w === null ? x : fpAdd(x, -w); }   // 那一星期的星期一
function schInWeek(list, d) { var k = schWk(d); return (list || []).filter(function (x) { return schWk(x) === k; }); }
function schIsMk12(x) { return !!x && x.kind === "lesson" && x.note === "12月补课"; }
function schIsMk12Free(x) { return !!x && x.kind === "over" && x.note === "12月补课"; }   // 留给补课的 12 月日子，但 W36 已经上完
async function schPatchClass(cid, obj) {
  var epoch = SESSION_EPOCH;
  var r = await sb.from("classes").update(obj).eq("id", cid).select().single();
  if (!sessionAlive(epoch)) return false;
  if (r.error) { alertBox(/review|column/i.test(errText(r.error)) ? "还没跑 setup3y.sql。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return false; }
  var i = T.classes.findIndex(function (x) { return x.id === cid; }); if (i >= 0) T.classes[i] = Object.assign(T.classes[i], r.data);
  schClear(cid); return true;
}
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
// 以前是视窗；现在「📅 时间表」是第一级页面。从别的地方叫 schSheet 就直接跳到时间表页的那个班
function schSheet(cid) { SCH.tab = cid; closeSheets(true); if (location.hash === "#/t/sched") pageSchedule(); else go("#/t/sched"); }
// 一个班的时间表（时间、月历、补课、停课），放进任何一个容器
async function schMount(body, cid) {
  var c = findClass(cid); if (!c) return;
  body.innerHTML = '<div class="loading"><i></i><i></i><i></i></div>';
  async function draw(force) {
    c = findClass(cid); if (!c || !body.isConnected) return;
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
          + '<span class="sch-k">' + (lesson ? "<b>" + esc(x.week) + "</b>" + (isExtra ? ' <span class="pill">补课</span>' : schIsMk12(x) ? ' <span class="pill warn">12 月补课</span>' : "") + ' <small class="muted">' + esc(x.t_start) + "–" + esc(x.t_end) + (topicOf(c.level, x.week) ? " · " + esc(topicOf(c.level, x.week)) : "") + "</small>" : esc(SCH_KIND[x.kind] || x.kind) + (x.note ? ' <small class="muted">' + esc(x.note) + "</small>" : "")) + "</span>"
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
      if (k === "lesson" || k === "mk12") { if (past) { toast("已经过了的课不能停"); return; } schDayMenu(d, function (act) { if (act === "cancel") listEdit("cancel", d, true, true); else classReview(d, true); }, c.name); return; }
      if (k === "cancel") { listEdit("cancel", d, false); return; }
      if (k === "holiday" || k === "fifth" || k === "dec") { toast((cell.getAttribute("title") || "") + " · 要改的话去「⚙️ 设定 → 🗓 行事历」"); return; }
      if (k === "review") {
        if (past) { toast("复习周 · 不算课程周"); return; }
        if (schInWeek(c.review, d).length) { classReview(d, false); return; }
        toast("这是「全部班」的复习周 · 要取消去上面「全部班」点那一天"); return;
      }
      if (k === "mk12o") { toast("12 月补课日 · W36 已经上完，前面插复习周 / 成品化，这天才会排到课"); return; }
      if (k === "fin") { toast((cell.getAttribute("title") || "") + " · 不算课程周"); return; }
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
  async function classReview(d, on) {
    c = findClass(cid);
    var list = (c.review || []).slice(), hit = schInWeek(list, d);
    if (on && hit.length) { toast("这一星期已经是复习周了"); return; }
    if (!(await ask({ title: on ? "这一星期当复习周？（只有 " + c.name + "）" : "取消这个复习周？", text: on ? schMD(d) + " 那一星期，" + c.name + " 上复习课：照样自动开课、记出席，但不算课程周，后面的周次往后推一周。别的班不受影响。" : schMD(d) + " 那一星期变回正常上课，后面的周次往前拉一周（只有 " + c.name + "）。", yes: on ? "当复习周" : "取消复习周" }))) return;
    list = list.filter(function (x) { return schWk(x) !== schWk(d); }); if (on) list.push(d); list.sort();
    if (await schPatchClass(cid, { review: list })) { toast(on ? "📚 加好复习周（只有这个班）" : "复习周取消了"); draw(true); if ($("schYear")) schYearCheck(); }
  }
  async function listEdit(field, val, add, noAsk) {
    c = findClass(cid);
    var list = (c[field] || []).slice();
    if (field === "cancel") { list = list.filter(function (x) { return x !== val; }); if (add) list.push(val); }
    else { var d = add ? val.d : val; list = list.filter(function (x) { return x.d !== d; }); if (add) list.push(val); }
    list.sort(function (a, b) { var x = a.d || a, y = b.d || b; return x < y ? -1 : x > y ? 1 : 0; });
    if (field === "cancel" && add && !noAsk && !(await ask({ title: "这天停课？", text: schMD(val) + " " + schWD(val) + " 停课。\n后面的周次会自动往后推一周。", yes: "停课" }))) return;
    var o = {}; o[field] = list;
    if (await patch(o, field === "cancel" ? (add ? "⛔ 停课了，后面的周次往后推" : "↩ 恢复上课") : (add ? "＋ 补课加好了" : "删掉补课了"))) { draw(true); if ($("schYear")) schYearCheck(); }
  }
  draw(false);
}

/* ---------- 月历 ---------- */
var MC_LABEL = { lesson: "", extra: "补课", mk12: "12月补", mk12o: "补课日", fin: "成品化", review: "复习周", holiday: "假期", fifth: "第五周", dec: "12月休", cancel: "停课", over: "已上完" };
function schStartYM(c) { var t = todayMYT(); return (c.first_day && c.first_day > t ? c.first_day : t).slice(0, 7); }
function schYMAdd(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + "-" + String(m + 1).padStart(2, "0"); }
function schMonthHTML(c, rows, ym) {
  var by = {}; (rows || []).forEach(function (x) { if (x.d.slice(0, 7) === ym) (by[x.d] = by[x.d] || []).push(x); });
  var hol = {}; (schCal().holidays || []).forEach(function (h) { if (String(h.d).slice(0, 7) === ym) hol[h.d] = h; });
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = weekdayOf(ym + "-01"), today = todayMYT();
  var lessons = (rows || []).filter(function (x) { return x.d.slice(0, 7) === ym && x.kind === "lesson"; });   // 含补课、12 月补课
  var h = '<div class="mc"><div class="mc-nav"><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, -1) + '" aria-label="上个月">‹</button><b>' + y + " 年 " + m + ' 月</b><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, 1) + '" aria-label="下个月">›</button>'
    + (ym !== today.slice(0, 7) ? '<button class="btn ghost sm" type="button" data-ym="' + today.slice(0, 7) + '">今天</button>' : "") + '<span class="sp"></span><small class="muted">' + (lessons.length ? "这个月 " + lessons.length + " 堂 · " + lessons[0].week + (lessons.length > 1 ? "–" + lessons[lessons.length - 1].week : "") : "这个月没有课") + "</small></div>"
    + '<div class="mc-grid" role="grid">' + ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="mc-wd">' + w + "</div>"; }).join("");
  for (var i = 0; i < lead; i++) h += '<div class="mc-pad"></div>';
  for (var dnum = 1; dnum <= days; dnum++) {
    var d = ym + "-" + String(dnum).padStart(2, "0"), list = by[d] || [], x = list.filter(function (r) { return r.note === "补课"; })[0] || list[0], hd = hol[d];
    var k = x ? (x.note === "补课" ? "extra" : schIsMk12(x) ? "mk12" : schIsMk12Free(x) ? "mk12o" : x.kind) : "", lab = "", title = "";
    if (x) {
      if (k === "lesson" || k === "extra" || k === "mk12") { lab = x.week; title = x.week + " · " + x.t_start + "–" + x.t_end + (topicOf(c.level, x.week) ? " · " + topicOf(c.level, x.week) : "") + (k === "extra" ? "（补课）" : k === "mk12" ? "（12 月自动补课：前面停课太多，W36 还没上完）" : "") + (d >= today ? " · 点一下" + (k === "extra" ? "删掉补课" : "停课 / 复习周") : ""); }
      else if (k === "mk12o") { lab = MC_LABEL[k]; title = "12 月补课日（前面停了课留的），但 W36 已经上完了 → 在前面插复习周 / 成品化，这天才会排到课"; }
      else { lab = MC_LABEL[k] || k; title = (SCH_KIND[k] || k) + (x.note ? "：" + x.note : "") + (x.week && k !== "over" ? "（上一堂 " + x.week + "）" : ""); if (k === "cancel") title += " · 点一下恢复"; }
    } else if (hd) { title = "🎉 " + (hd.n || "假期") + (hd.off === false ? "（照常上课）" : ""); }
    else if (d >= today && c.first_day && d >= c.first_day) title = "点一下加补课";
    h += '<button type="button" class="mc-day' + (k ? " k-" + k : "") + (d === today ? " today" : "") + (d < today ? " past" : "") + (hd && !x ? " hol-dot" : "") + '" data-d="' + d + '" data-k="' + k + '" title="' + esc(title) + '" aria-label="' + esc(schMD(d) + " " + (title || "")) + '"><span class="mc-n">' + dnum + "</span>" + (lab ? '<span class="mc-b">' + esc(lab) + "</span>" : "") + "</button>";
  }
  h += "</div>";
  h += '<div class="mc-legend">' + [["lesson", "上课（W 几）"], ["extra", "补课"], ["mk12", "12 月补课"], ["cancel", "停课"], ["holiday", "公共假期"], ["fin", "成品化"], ["review", "复习周"], ["fifth", "第五个星期六 / 12 月"]].map(function (l) { return '<span class="mc-lg k-' + l[0] + '"><i></i>' + l[1] + "</span>"; }).join("") + "</div>"
    + '<div class="muted" style="font-size:12px;margin-top:4px">点上课日 = 停课 / 复习周（只有这个班）· 点停课 = 恢复 · 点空白日子 = 加补课。停课、假期都会让后面的周次往后推；停了几次课，12 月就从第一个星期开始补几堂。</div></div>';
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
    + '<div class="acts"><button class="btn" type="button" onclick="go(\'#/t/sched\')">📅 去时间表</button><button class="btn ghost" type="button" onclick="schCalSheet()">🗓 行事历（假期 / 复习周）</button></div></div>';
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


/* ---------- 点上课日：停课 or 当复习周 ---------- */
function schDayMenu(d, cb, cname) {
  var b = openSheet('<h2>' + esc(schMD(d)) + " " + esc(schWD(d)) + (cname ? " · " + esc(cname) : "") + '</h2><div class="muted">这一天要怎样？（只影响这个班）</div>'
    + '<div class="sch-menu"><button class="btn red" type="button" data-act="cancel">⛔ 这天停课<small>只有这个班；后面的周次往后推一周</small></button>'
    + '<button class="btn" type="button" data-act="review">📚 这一星期当复习周<small>只有这个班；照样自动开课、记出席，不算课程周</small></button></div>'
    + '<div class="muted" style="font-size:12px;margin-top:8px">要全部班一起停课 / 复习周 → 去上面「全部班」点那一天。</div>'
    + '<div class="acts"><button class="btn ghost" type="button" onclick="closeSheets()">算了</button></div>', null, {});
  b.querySelectorAll("[data-act]").forEach(function (x) { x.addEventListener("click", function () { var a = x.getAttribute("data-act"); closeSheets(true); cb(a); }); });
}
async function schReviewToggle(d, on, after) {
  var cal = JSON.parse(JSON.stringify(schCal())); cal.review = cal.review || [];
  // 复习周是「那一星期」：同一星期已经有的就当成同一个
  var wk = function (x) { var w = weekdayOf(x); return fpAdd(x, -w); }, key = wk(d);
  var hit = cal.review.filter(function (x) { return wk(x) === key; });
  if (on && hit.length) { toast("这一星期已经是复习周了"); return; }
  if (!on && !hit.length) return;
  if (!(await ask({ title: on ? "这一星期当复习周？" : "取消这个复习周？", text: on ? schMD(d) + " 那一星期，全部班都是复习周：照样自动开课、记出席，但不算课程周，后面的周次往后推一周。" : schMD(d) + " 那一星期变回正常上课，后面的周次往前拉一周（全部班）。", yes: on ? "当复习周" : "取消复习周" }))) return;
  cal.review = on ? cal.review.concat([d]) : cal.review.filter(function (x) { return wk(x) !== key; });
  var epoch = SESSION_EPOCH;
  var r = await sb.from("app_settings").upsert({ key: "class_calendar", value: cal }, { onConflict: "key" });
  if (!sessionAlive(epoch)) return;
  if (r.error) { alertBox("存不进去：" + friendlyDbError(r.error)); return; }
  T.calendar = cal; schClear(); toast(on ? "📚 加好复习周，周次已经往后推" : "复习周取消了"); if (after) after();
  if ($("schYear")) schYearCheck();   // 在时间表页：年度检查跟着重算
}

/* ---------- 第一级页面：📅 时间表（全部班总览 + 每个班） ---------- */
function schClassesList() { return (T.classes || []).filter(function (c) { return !c.archived && !c.demo; }); }
async function pageSchedule() {
  var app = $("app"); if (!app || !T) return;
  var cs = schClassesList();
  if (SCH.tab !== "all" && !cs.some(function (c) { return c.id === SCH.tab; })) SCH.tab = "all";
  var h = '<div class="p52-pagehead"><div><div class="tc-kicker">SCHEDULE</div><h1>📅 时间表</h1><p class="muted">周次自动算：假期、停课、补课、成品化、复习周都会自动顺延。</p></div>'
    + '<div class="row" style="gap:6px"><button class="btn ghost sm" type="button" onclick="schCalSheet()">🗓 行事历（假期 / 复习周）</button><button class="btn ghost sm" type="button" onclick="fpSheet()">📦 成品化周</button></div></div>';
  h += '<div id="schYear"></div>';
  h += '<div class="seg sch-tabs" role="tablist"><button type="button" role="tab" class="' + (SCH.tab === "all" ? "on" : "") + '" onclick="SCH.tab=\'all\';pageSchedule()">全部班</button>' + cs.map(function (c) {
    return '<button type="button" role="tab" class="' + (SCH.tab === c.id ? "on" : "") + '" onclick="SCH.tab=' + jsq(c.id).replace(/"/g, "&quot;") + ';pageSchedule()">' + esc(c.name) + (schIsAuto(c) ? "" : " ⚠") + "</button>";
  }).join("") + "</div>";
  h += '<div class="card" id="schMain"></div>';
  app.innerHTML = h;
  var main = $("schMain");
  if (SCH.tab === "all") schOverview(main); else schMount(main, SCH.tab);
  schYearCheck();
}

/* 全部班总览：每格最多 2 个标签，其余「+N」；点日子看当天全部班 */
async function schOverview(box) {
  box.innerHTML = '<div class="loading"><i></i><i></i><i></i></div>';
  var cs = schClassesList(), autos = cs.filter(schIsAuto), noAuto = cs.filter(function (c) { return !schIsAuto(c); });
  var plans = await Promise.all(autos.map(function (c) { return schPlan(c.id); }));
  if (!box.isConnected) return;
  var ym = SCH.oym || todayMYT().slice(0, 7), today = todayMYT();
  var colors = ["#0f766e", "#7c3aed", "#2563eb", "#db2777", "#ca8a04", "#0891b2", "#65a30d", "#ea580c"];
  var col = {}; autos.forEach(function (c, i) { col[c.id] = colors[i % colors.length]; });
  var byDay = {};
  autos.forEach(function (c, i) { (plans[i] || []).forEach(function (x) { if (x.d.slice(0, 7) !== ym) return; (byDay[x.d] = byDay[x.d] || []).push({ c: c, x: x }); }); });
  Object.keys(byDay).forEach(function (d) { byDay[d].sort(function (a, b) { return (a.x.t_start || "") < (b.x.t_start || "") ? -1 : 1; }); });
  var hol = {}; (schCal().holidays || []).forEach(function (h) { if (String(h.d).slice(0, 7) === ym && h.off !== false) hol[h.d] = h; });
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = weekdayOf(ym + "-01");
  var chipTxt = function (it) { if (schIsMk12Free(it.x)) return "补课日"; var k = it.x.note === "补课" ? "extra" : it.x.kind; return (k === "lesson" || k === "extra") ? it.x.week : (MC_LABEL[k] || k); };
  var h = '<div class="mc ov"><div class="mc-nav"><button class="btn ghost sm" type="button" data-oym="' + schYMAdd(ym, -1) + '" aria-label="上个月">‹</button><b>' + y + " 年 " + m + ' 月</b><button class="btn ghost sm" type="button" data-oym="' + schYMAdd(ym, 1) + '" aria-label="下个月">›</button>'
    + (ym !== today.slice(0, 7) ? '<button class="btn ghost sm" type="button" data-oym="' + today.slice(0, 7) + '">今天</button>' : "") + '<span class="sp"></span>'
    + '<span class="ov-keys">' + autos.map(function (c) { return '<span class="ov-key"><i style="background:' + col[c.id] + '"></i>' + esc(c.name) + "</span>"; }).join("") + "</span></div>"
    + '<div class="mc-grid">' + ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="mc-wd">' + w + "</div>"; }).join("");
  for (var i = 0; i < lead; i++) h += '<div class="mc-pad"></div>';
  for (var dn = 1; dn <= days; dn++) {
    var d = ym + "-" + String(dn).padStart(2, "0"), list = byDay[d] || [], show = list.slice(0, 2), more = list.length - show.length;
    var any = list.some(function (it) { return it.x.kind === "lesson"; });
    h += '<button type="button" class="mc-day ov-day' + (d === today ? " today" : "") + (d < today ? " past" : "") + (SCH.oday === d ? " sel" : "") + (hol[d] ? " ov-hol" : "") + (any ? " ov-has" : "") + '" data-oday="' + d + '" aria-label="' + esc(schMD(d) + " " + list.length + " 个班") + '"><span class="mc-n">' + dn + "</span>"
      + show.map(function (it) { var k = it.x.note === "补课" ? "extra" : it.x.kind, on = k === "lesson" || k === "extra"; return '<span class="ov-chip' + (on ? "" : " off") + '" style="--cc:' + col[it.c.id] + '"><span class="ov-cn">' + esc(it.c.name.replace(/\s+/g, "")) + " </span>" + esc(chipTxt(it)) + "</span>"; }).join("")
      + (more > 0 ? '<span class="ov-more">+' + more + "</span>" : "") + "</button>";
  }
  h += "</div>";
  // 当天全部班
  var od = SCH.oday && SCH.oday.slice(0, 7) === ym ? SCH.oday : null;
  if (od) {
    var L = byDay[od] || [];
    h += '<div class="ov-detail"><h3>' + esc(schMD(od)) + " " + esc(schWD(od)) + (hol[od] ? ' <span class="pill warn">🎉 ' + esc(hol[od].n || "假期") + "</span>" : "") + "</h3>"
      + (L.length ? L.map(function (it) {
        var k = it.x.note === "补课" ? "extra" : it.x.kind, on = k === "lesson" || k === "extra";
        return '<div class="ov-row"><i style="background:' + col[it.c.id] + '"></i><b>' + esc(it.c.name) + '</b><span class="sp">' + (on ? "<b>" + esc(it.x.week) + "</b> · " + esc(it.x.t_start) + "–" + esc(it.x.t_end) + (k === "extra" ? ' <span class="pill">补课</span>' : schIsMk12(it.x) ? ' <span class="pill warn">12 月补课</span>' : "") + (topicOf(it.c.level, it.x.week) ? ' <small class="muted">' + esc(topicOf(it.c.level, it.x.week)) + "</small>" : "") : '<span class="muted">' + esc(SCH_KIND[k] || k) + (it.x.note && k !== "extra" ? "：" + esc(it.x.note) : "") + "</span>") + '</span><button class="btn ghost sm" type="button" onclick="SCH.tab=' + jsq(it.c.id).replace(/"/g, "&quot;") + ";SCH.ym[" + jsq(it.c.id).replace(/"/g, "&quot;") + "]=" + jsq(od.slice(0, 7)).replace(/"/g, "&quot;") + ';pageSchedule()">看这个班 ›</button></div>';
      }).join("") : '<div class="muted">这天没有班上课。</div>') + schOvActs(od, L) + "</div>";
  } else h += '<div class="muted" style="font-size:12.5px;margin-top:8px">点任何一天，下面会列出那天全部班：几点、W 几、上课还是停课。</div>';
  if (noAuto.length) h += '<div class="nextbar t-warn" style="margin-top:10px"><div class="sp"><b>⚠ 还没设定自动上课</b><div class="muted">' + esc(noAuto.map(function (c) { return c.name; }).join("、")) + "：不会出现在总览里。在上面切到那个班，填好第一堂日期和时间。</div></div></div>";
  h += "</div>";
  box.innerHTML = h;
  box.querySelectorAll("[data-oym]").forEach(function (x) { x.addEventListener("click", function () { SCH.oym = x.getAttribute("data-oym"); SCH.oday = null; schOverview(box); }); });
  box.querySelectorAll("[data-oday]").forEach(function (x) { x.addEventListener("click", function () { SCH.oday = x.getAttribute("data-oday"); schOverview(box); }); });
  box.querySelectorAll("[data-oact]").forEach(function (x) { x.addEventListener("click", function () { schOvAct(x.getAttribute("data-oact"), od, byDay[od] || [], function () { schOverview(box); if ($("schYear")) schYearCheck(); }); }); });
}
/* 全部班月历：点了那天之后，下面的「全部班一起」按钮 */
function schOvActs(d, L) {
  if (d < todayMYT()) return "";
  var lessonN = L.filter(function (it) { return it.x.kind === "lesson" && it.x.note !== "补课"; }).length;
  var cancelN = L.filter(function (it) { return it.x.kind === "cancel"; }).length;
  var gRev = schInWeek(schCal().review, d).length > 0;
  var b = [];
  if (lessonN) b.push('<button class="btn red sm" type="button" data-oact="cancel">⛔ 这天全部班停课（' + lessonN + ' 个班）</button>');
  if (cancelN) b.push('<button class="btn ghost sm" type="button" data-oact="uncancel">↩ 全部班恢复上课（' + cancelN + ' 个班）</button>');
  if (gRev) b.push('<button class="btn ghost sm" type="button" data-oact="unreview">取消全部班复习周</button>');
  else if (lessonN) b.push('<button class="btn sm" type="button" data-oact="review">📚 这一星期全部班复习周</button>');
  return b.length ? '<div class="ov-acts"><div class="muted" style="font-size:12px">全部班一起（只改一个班 → 按「看这个班」去那个班的月历点）</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">' + b.join("") + "</div></div>" : "";
}
async function schOvAct(act, d, L, after) {
  if (act === "review" || act === "unreview") { await schReviewToggle(d, act === "review", after); return; }
  var add = act === "cancel";
  var hit = L.filter(function (it) { return add ? (it.x.kind === "lesson" && it.x.note !== "补课") : it.x.kind === "cancel"; });
  if (!hit.length) return;
  var names = hit.map(function (it) { return it.c.name; }).join("、");
  if (!(await ask({ title: add ? "这天全部班停课？" : "全部班恢复上课？", text: schMD(d) + " " + schWD(d) + "：" + names + (add ? "\n都停课，每个班后面的周次往后推一周（W36 排不完的话会自动补在 12 月）。" : "\n都恢复上课，后面的周次往前拉回来。"), yes: add ? "全部停课" : "恢复上课" }))) return;
  var okN = 0;
  for (var i = 0; i < hit.length; i++) {
    var c = findClass(hit[i].c.id); if (!c) continue;
    var list = (c.cancel || []).filter(function (x) { return x !== d; }); if (add) list.push(d); list.sort();
    if (await schPatchClass(c.id, { cancel: list })) okN++; else break;
  }
  toast(add ? "⛔ " + okN + " 个班停课了" : "↩ " + okN + " 个班恢复上课");
  if (after) after();
}

/* 年度检查：今年 W36 落在哪天、W36 之后还有几个空的上课日、排不排得完 */
async function schYearCheck() {
  var box = $("schYear"); if (!box) return;
  var autos = schClassesList().filter(schIsAuto);
  if (!autos.length) { box.innerHTML = ""; return; }
  var plans = await Promise.all(autos.map(function (c) { return schPlan(c.id); }));
  if (!$("schYear")) return;
  var t = todayMYT(), out = [];
  autos.forEach(function (c, i) {
    var rows = plans[i] || [], y = c.first_day > t ? c.first_day.slice(0, 4) : (t.slice(5, 7) === "12" ? String(+t.slice(0, 4) + 1) : t.slice(0, 4));
    var inY = rows.filter(function (x) { return x.d.slice(0, 4) === y; });
    var w36 = inY.filter(function (x) { return x.kind === "lesson" && x.week === "W36"; })[0];
    var lessons = inY.filter(function (x) { return x.kind === "lesson"; });
    var empty = inY.filter(function (x) { return x.kind === "over" && !schIsMk12Free(x); });
    var freeMk = inY.filter(schIsMk12Free);
    if (!inY.length) return;
    if (!w36) out.push({ lv: "bad", html: "<b>" + esc(c.name) + "</b>：" + y + " 年只排得到 <b>" + esc((lessons[lessons.length - 1] || {}).week || "W0") + "</b>，连 12 月都补完了还差 <b>" + (36 - lessons.length) + " 堂</b>。可以少设复习周、加补课，或把第五个星期六改成上课。" });
    else if (w36.d.slice(5, 7) === "12") { var mk = inY.filter(schIsMk12); out.push({ lv: "warn", html: "<b>" + esc(c.name) + "</b>：停课 / 假期太多，W36 要补到 <b>" + esc(schMD(w36.d)) + "</b>（12 月自动补 " + mk.length + " 堂：" + esc(mk.map(function (x) { return schMD(x.d); }).join("、")) + "）。不想补到 12 月 → 少设复习周，或平常加补课。" }); }
    else if (freeMk.length) out.push({ lv: "warn", html: "<b>" + esc(c.name) + "</b>：12 月留了 <b>" + freeMk.length + " 个补课日</b>（" + esc(freeMk.map(function (x) { return schMD(x.d); }).join("、")) + "），但 W36 在 <b>" + esc(schMD(w36.d)) + "</b> 就上完了" + (empty.length ? "，中间还空 " + empty.length + " 个上课日（" + esc(empty.map(function (x) { return schMD(x.d); }).join("、")) + "）" : "") + " → 再插 <b>" + (empty.length + freeMk.length) + " 个复习周 / 成品化</b>，W36 就会刚好落在 " + esc(schMD(freeMk[freeMk.length - 1].d)) + " 补课日。" });
    else if (empty.length) out.push({ lv: "warn", html: "<b>" + esc(c.name) + "</b>：W36 在 <b>" + esc(schMD(w36.d)) + "</b> 就上完，之后还有 <b>" + empty.length + " 个空的上课日</b>（" + esc(empty.map(function (x) { return schMD(x.d); }).join("、")) + "）→ 可以插复习周，W36 会往后推。" });
    else out.push({ lv: "ok", html: "<b>" + esc(c.name) + "</b>：W36 在 <b>" + esc(schMD(w36.d)) + "</b>，没有空档 👍" });
  });
  box.innerHTML = out.length ? '<div class="card sch-year"><h2>🔎 年度检查</h2>' + out.map(function (o) { return '<div class="sch-yr ' + o.lv + '">' + (o.lv === "ok" ? "✅" : o.lv === "warn" ? "🟡" : "🔴") + " " + o.html + "</div>"; }).join("") + "</div>" : "";
}

/* ---------- 学生端：下一堂课 ---------- */
async function stuNextFill() {
  var box = $("stNextClass"); if (!box || !ME || ME.role !== "student") return;
  var epoch = SESSION_EPOCH, c = STU.nextCls;
  if (!c || c.ep !== epoch || Date.now() - c.at > 300000) {   // 换了账号（epoch 变了）就重读，不会看到上一个学生的
    var r = await sb.rpc("my_next_class");
    if (!sessionAlive(epoch)) return;
    if (r.error) { box.innerHTML = ""; return; }
    c = STU.nextCls = { at: Date.now(), ep: epoch, rows: r.data || [] };
  }
  box = $("stNextClass"); if (!box) return;
  var rows = c.rows, today = todayMYT();
  var hmNow = new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 16);   // 马来西亚时间
  rows = rows.filter(function (x) { return !(x.d === today && x.t_end && x.t_end <= hmNow); });   // 今天已经下课的不算
  var nx = rows.filter(function (x) { return x.kind === "lesson" || x.kind === "review" || x.kind === "fin"; })[0];
  var icalBtn = typeof icalStuBtnHTML === "function" ? icalStuBtnHTML() : "";   // 📅 订阅日历（ical.js）
  if (!nx) { box.innerHTML = icalBtn; return; }
  var skips = rows.filter(function (x) { return x.d < nx.d && (x.kind === "holiday" || x.kind === "cancel" || x.kind === "fifth" || x.kind === "dec"); });
  var decs = skips.filter(function (x) { return x.kind === "dec"; });
  if (decs.length > 1) skips = skips.filter(function (x) { return x.kind !== "dec"; }).concat([decs[0]]).sort(function (a, b) { return a.d < b.d ? -1 : 1; });   // 12 月连续好几个星期六：合成一行
  var wd = weekdayOf(nx.d), wdT = wd === null ? "" : studentText("星期" + WD[wd], ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][wd]);
  var when = nx.d === today ? studentText("今天", "Today") : schMD(nx.d) + "（" + wdT + "）";
  var what = nx.kind === "lesson" ? nx.week + (topicOf(ME.level, nx.week) ? " · " + topicOf(ME.level, nx.week) : "") + (nx.note === "12月补课" ? studentText("（12 月补课）", " (December make-up)") : nx.note === "补课" ? studentText("（补课）", " (make-up)") : "") : nx.kind === "review" ? studentText("📚 复习课（可以补做旧周）", "📚 Review class") : studentText("📦 成品化（挑一件作品带回家）", "📦 Finishing day");
  var why = { holiday: studentText("公共假期", "Public holiday"), cancel: studentText("停课", "No class"), fifth: studentText("第五个星期六", "5th week"), dec: studentText("12 月不上课", "December break") };
  box.innerHTML = '<div class="st-next-cls"><div class="sp"><div class="st-kicker">' + studentText("下一堂课", "NEXT CLASS") + '</div><b>' + esc(when) + " " + esc(nx.t_start) + "–" + esc(nx.t_end) + '</b><div class="muted">' + esc(what) + "</div>"
    + skips.map(function (x) { var w = weekdayOf(x.d); return '<div class="st-skip">⚠ ' + esc(schMD(x.d)) + (w === null ? "" : "（" + esc(studentText("星期" + WD[w], ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][w])) + "）") + " " + esc(why[x.kind] || "") + (x.note && x.kind === "holiday" ? " · " + esc(x.note) : "") + " — " + esc(studentText("不上课", "no class")) + "</div>"; }).join("")
    + '</div><span class="st-next-ic" aria-hidden="true">📅</span></div>' + icalBtn;
}
