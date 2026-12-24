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
    var r2 = await sb.from("app_settings").select("value").eq("key", "course_layout").maybeSingle();   // 永久停用（setup_lessons.sql）
    if (!r2.error && T) T.courseLayout = (r2.data && r2.data.value) || {};
  } catch (e) {}
}
// 某个 Level 永久停用的 W（只认 Level，不会影响别的 Level）
function schOff(level) { var L = (T && T.courseLayout) || {}; return ((L[level] || {}).off || []).filter(function (w) { return /^W([1-9]|[12][0-9]|3[0-6])$/.test(w); }); }
// 第五周补课（setup_fifth_makeup.sql）：这个月有一堂（同一个星期几）碰到公假放假 → 第五个星期拿来上课
function schFifthMakeup(iso) {
  var cal = schCal(); if (!cal.fifth_makeup || cal.fifth_off === false || !iso) return false;
  var wd = weekdayOf(iso);
  return (cal.holidays || []).some(function (h) { return h && h.off !== false && h.d !== iso && String(h.d).slice(0, 7) === iso.slice(0, 7) && weekdayOf(h.d) === wd; });
}
function schMakeupBtnHTML() {
  var cal = schCal(), on = !!cal.fifth_makeup && cal.fifth_off !== false;
  if (cal.fifth_off === false) return "";
  return '<button class="btn ' + (on ? "" : "ghost ") + 'sm" type="button" onclick="schMakeupToggle()" title="' + (on
    ? "开着：这个月有一堂碰到公假、又刚好有第五个星期 → 第五个星期拿来上课；只有四个星期的月份，碰到公假照样休息。按一下关掉。"
    : "关着：第五个星期一律不上课，碰到公假课往后推。按一下打开「第五周补课」。") + '">5️⃣ 第五周补课：' + (on ? "开" : "关") + "</button>";
}
async function schMakeupToggle() {
  var cal = JSON.parse(JSON.stringify(schCal())), on = !cal.fifth_makeup;
  if (!(await ask({ title: on ? "打开第五周补课？" : "关掉第五周补课？",
    text: on ? "某个月有一堂课碰到公共假期，而那个月刚好有第五个星期六 / 星期日 → 第五个星期拿来上课。\n只有四个星期的月份，碰到公假照样休息。\n\n全部班的周次会重新算（已经上过的不会变）。"
             : "第五个星期一律不上课，碰到公假课往后推。\n\n全部班的周次会重新算（已经上过的不会变）。", yes: on ? "打开" : "关掉" }))) return;
  cal.fifth_makeup = on;
  var epoch = SESSION_EPOCH, r = await sb.from("app_settings").upsert({ key: "class_calendar", value: cal }, { onConflict: "key" });
  if (!sessionAlive(epoch)) return;
  if (r.error) { alertBox("存不进去：" + friendlyDbError(r.error)); return; }
  T.calendar = cal; schClear(); toast(on ? "5️⃣ 第五周补课打开了，周次已经重新算" : "第五周补课关掉了，周次已经重新算"); route();
}
function schGraceMin() { var g = schCal().grace_min; return g == null ? 30 : g; }
function schGraceEdit() {
  var b = openSheet('<h2>🕐 下课后几分钟内交还算出席？</h2><div class="muted">学生比较慢的话，下课后这段时间内交 Code / 成品照片，一样算出席。超过就照收，但不算出席。<b>全部班一起用</b>。</div>'
    + '<div class="row" style="gap:8px;margin-top:12px"><input type="number" id="grMin" min="0" max="180" step="5" value="' + schGraceMin() + '" style="width:110px"> <b>分钟</b></div>'
    + '<div class="acts"><button class="btn" type="button" id="grSave">保存</button><button class="btn ghost" type="button" onclick="closeSheets()">取消</button></div>', null, {});
  b.querySelector("#grSave").addEventListener("click", async function () {
    var v = Math.round(+b.querySelector("#grMin").value);
    if (!(v >= 0 && v <= 180)) { alertBox("填 0 到 180 分钟。"); return; }
    var cal = JSON.parse(JSON.stringify(schCal())); cal.grace_min = v;
    var r = await sb.from("app_settings").upsert({ key: "class_calendar", value: cal }, { onConflict: "key" });
    if (r.error) { alertBox("存不进去：" + friendlyDbError(r.error)); return; }
    T.calendar = cal; closeSheets(true); toast("🕐 改好了：下课后 " + v + " 分钟内交还算出席"); route();
  });
}
function schCal() { return (T && T.calendar) || { fifth_off: true, dec_off: true, holidays: [], review: [] }; }
function schIsAuto(c) { return !!(c && c.auto && c.first_day && c.t_start && c.t_end && !c.demo && !c.archived); }
function schHM(v) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? v : ""; }
function schWk(x) { var w = weekdayOf(x); return w === null ? x : fpAdd(x, -w); }   // 那一星期的星期一
function schInWeek(list, d) { var k = schWk(d); return (list || []).filter(function (x) { return schWk(x) === k; }); }
// 颜色用的种类：正常上课 lesson、补课 extra、公假课 mk5（第五周补课）、12 月补课 mk12、停课 cancel、成品化 fin、复习 review…
function schColorKind(x) { if (!x) return ""; if (x.note === "补课") return "extra"; if (x.kind === "lesson" && x.note === "第五周补课") return "mk5"; if (schIsMk12(x)) return "mk12"; if (schIsMk12Free(x)) return "mk12o"; return x.kind; }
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

/* ---------- ⏭ 跳过某一堂 + 第几堂（配 setup_skip.sql） ----------
   · classes.skip = ["W13", …]：W 编号不动，跳过的那堂不上，后面的课往前拉（资料库 _class_plan 已经换好周次）
   · 第几堂 = 这个班真正上了几次课：一般课、补课、复习周、成品化日都算；只有老师看得到 */
function schWN(w) { var m = /^W(\d+)$/.exec(String(w || "")); return m ? parseInt(m[1], 10) : 0; }
function schSkips(c) { return (c && Array.isArray(c.skip) ? c.skip : []).filter(function (w) { var n = schWN(w); return n >= 1 && n <= 36; }); }
function schOffAll(c) { var o = schOff(c && c.level); schSkips(c).forEach(function (w) { if (o.indexOf(w) < 0) o.push(w); }); return o; }   // 停用 + 跳过
function schNeed(c) { return 36 - schOffAll(c).length; }
function schLastWeek(c) { var sk = schOffAll(c); for (var n = 36; n >= 1; n--) if (sk.indexOf("W" + n) < 0) return "W" + n; return ""; }
function schIsSess(x) { return !!x && (x.kind === "lesson" || x.kind === "review" || x.kind === "fin"); }
function schHeld(c, x) {   // 这一堂是不是已经上过 / 正在上
  var t = todayMYT(); if (x.d < t) return true; if (x.d > t) return false;
  return !!(x.t_start && nowHM() >= x.t_start);
}
function schSessNo(c, rows, d) {   // 到 d 那天（含）是第几堂
  var f = (c && c.first_day) || "";
  return (rows || []).filter(function (x) { return x.d >= f && x.d <= d && schIsSess(x); }).length;
}
function schSkipBefore(c, w) { var n = schWN(w); return schSkips(c).filter(function (x) { return schWN(x) < n; }).length; }
// 「 · 第 13 堂」＋ 比较小的「跳过 1 堂」（老师页用）
function schSessHTML(c, rows, x) {
  if (!x || !schIsSess(x)) return "";
  var h = ' · 第 ' + schSessNo(c, rows, x.d) + ' 堂';
  var sk = x.kind === "lesson" ? schSkipBefore(c, x.week) : 0;
  if (sk) h += ' <small class="sch-skipn" title="' + esc(schSkips(c).filter(function (w) { return schWN(w) < schWN(x.week); }).join("、")) + '">跳过 ' + sk + ' 堂</small>';
  return h;
}
function schWeekRow(rows, w) {   // 某个 W 的那一堂（上过的取最后一次，不然取下一次）
  var L = (rows || []).filter(function (x) { return x.kind === "lesson" && x.week === w; });
  if (!L.length) return null;
  var t = todayMYT(), past = L.filter(function (x) { return x.d <= t; });
  return past.length ? past[past.length - 1] : L[0];
}
// 班卡、课堂工作台：index.html 放了 <span class="sch-sess" data-cid> 的地方自动填「第几堂」
function schSessFillAll() {
  var els = document.querySelectorAll(".sch-sess[data-cid]:not([data-done])");
  els.forEach(function (el) {
    el.setAttribute("data-done", "1");
    var c = findClass(el.getAttribute("data-cid"));
    if (!c || !schIsAuto(c)) return;
    schPlan(c.id).then(function (rows) {
      if (!el.isConnected || !rows) return;
      var cc = findClass(c.id) || c, x = schTodayRow(rows);
      if (!x || !schIsSess(x)) x = schWeekRow(rows, cc.week);
      el.innerHTML = schSessHTML(cc, rows, x);
    });
  });
}
(function () {
  if (typeof MutationObserver !== "function") return;
  var pend = false;
  new MutationObserver(function () { if (pend) return; pend = true; setTimeout(function () { pend = false; if (typeof ME === "undefined" || !ME) return; if (ME.role === "teacher" && typeof T !== "undefined" && T) schSessFillAll(); else if (ME.role === "student") schStuSkipFill(); }, 80); })
    .observe(document.documentElement, { childList: true, subtree: true });
})();

/* 学生「成长地图」：自己班跳过的那几格变灰（不写「跳过」） */
var SCH_MYSKIP = { at: 0, ep: 0, list: null, busy: false };
function schStuSkipPaint() {
  var L = SCH_MYSKIP.list || [];
  document.querySelectorAll(".st-week[data-growth-week]").forEach(function (b) {
    var on = L.indexOf(b.getAttribute("data-growth-week")) >= 0 && b.classList.contains("st-empty");
    b.classList.toggle("st-skipw", on);
  });
}
async function schStuSkipFill() {
  if (typeof ME === "undefined" || !ME || ME.role !== "student" || !document.querySelector(".st-week[data-growth-week]")) return;
  var epoch = SESSION_EPOCH;
  if (SCH_MYSKIP.list && SCH_MYSKIP.ep === epoch && Date.now() - SCH_MYSKIP.at < 300000) { schStuSkipPaint(); return; }
  if (SCH_MYSKIP.busy) return; SCH_MYSKIP.busy = true;
  try {
    var r = await sb.rpc("my_skip");
    if (!sessionAlive(epoch)) return;
    SCH_MYSKIP = { at: Date.now(), ep: epoch, list: (!r.error && Array.isArray(r.data)) ? r.data : [], busy: false };
    schStuSkipPaint();
  } catch (e) {} finally { SCH_MYSKIP.busy = false; }
}

/* 一年可以上几次课（只扣第五个星期 + 公共假期），算到 11 月最后一堂；细节放进 ⓘ */
function schYearOf(c) { var t = todayMYT(); return c.first_day > t ? c.first_day.slice(0, 4) : (t.slice(5, 7) === "12" ? String(+t.slice(0, 4) + 1) : t.slice(0, 4)); }
function schYearInfo(c, rows) {
  var y = schYearOf(c), from = c.first_day > y + "-01-01" ? c.first_day : y + "-01-01", to = y + "-11-30";
  var inY = (rows || []).filter(function (x) { return x.d >= from && x.d <= to; });
  if (!inY.length) return null;
  var reg = inY.filter(function (x) { return x.note !== "补课"; }), extra = inY.filter(function (x) { return x.note === "补课" && x.kind === "lesson"; });
  var by = function (k) { return reg.filter(function (x) { return x.kind === k; }); };
  var fifth = by("fifth"), hol = by("holiday"), fin = by("fin"), rev = by("review"), can = by("cancel");
  var avail = reg.length - fifth.length - hol.length;
  var content = avail - fin.length - rev.length - can.length + extra.length;
  var need = schNeed(c), diff = content - need, sk = schSkips(c);
  var total = avail - can.length + extra.length;   // 一共会上几堂（复习周、成品化也算）
  var held = inY.filter(function (x) { return schIsSess(x) && x.d >= c.first_day && schHeld(c, x); }).length;
  var dec = (rows || []).filter(function (x) { return x.d.slice(0, 7) === y + "-12" && x.kind === "lesson"; });
  var wdn = weekdayOf(c.first_day), wd = wdn === null ? "上课日" : "星期" + WD[wdn];
  var list = function (a) { return a.length ? "（" + a.map(function (x) { return schMD(x.d) + (x.note && x.kind === "holiday" ? " " + x.note : ""); }).join("、") + "）" : ""; };
  var tip = "<b>" + y + " 年怎么算</b>（算到 11 月最后一堂）<br>"
    + schMD(from) + " – " + schMD(reg[reg.length - 1].d) + " 每个" + wd + "：<b>" + reg.length + "</b> 个<br>"
    + "− 第五个" + wd + " " + fifth.length + " 个" + esc(list(fifth)) + "<br>"
    + "− 公共假期 " + hol.length + " 个" + esc(list(hol)) + "<br>"
    + "= 可以上课 <b>" + avail + "</b> 个" + wd + "<br><br>"
    + "− 📦 成品化 " + fin.length + " 个" + esc(list(fin)) + "<br>"
    + "− 📚 复习周 " + rev.length + " 个" + esc(list(rev)) + "<br>"
    + "− ⛔ 停课 " + can.length + " 个" + esc(list(can)) + "<br>"
    + (extra.length ? "＋ 补课 " + extra.length + " 个" + esc(list(extra)) + "<br>" : "")
    + "= 上课程内容 <b>" + content + "</b> 堂（学生的进度就用这个当总数）<br>"
    + "课程需要 <b>" + need + "</b> 堂（W1–W36" + (schOff(c.level).length ? "，" + esc(c.level) + " 停用 " + esc(schOff(c.level).join("、")) : "") + (sk.length ? "，这班跳过 " + esc(sk.join("、")) : "") + "）<br>"
    + (diff === 0 ? "✅ 刚好" : diff > 0 ? "🟡 多 " + diff + " 堂（可以插复习周）" : "🔴 不够 " + (-diff) + " 堂（会补到 12 月）")
    + (dec.length ? "<br>12 月补课：" + dec.length + " 堂" : "") + "<br><br>"
    + "一共会上 <b>" + total + "</b> 堂（复习周、成品化也算）<br>到今天已经上了 <b>" + held + "</b> 堂";
  var heldL = inY.filter(function (x) { return x.kind === "lesson" && x.d >= c.first_day && schHeld(c, x); }).length;
  return { y: y, avail: avail, wd: wd, diff: diff, held: held, total: total, content: content, heldL: heldL, tip: tip,
    html: '<span class="sch-ycount">' + y + " 年 · 可以上课 <b>" + avail + "</b> 个" + wd + " " + tipI(tip) + "</span>" };
}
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
    if (!schIsAuto(c)) {
      body.innerHTML = '<div class="s2-empty"><div class="s2-big">还没设定时间表</div><div class="muted">填好第一堂日期、上下课时间，勾「自动上课」，系统就会自己排课、换周。</div>'
        + '<div class="row" style="gap:6px;margin-top:12px"><button class="btn" type="button" data-a="time">⏰ 设定时间表</button><button class="btn ghost" type="button" onclick="manualClassSheet(' + jsq(cid) + ')">临时开课 / 改周</button></div></div>';
      body.querySelector('[data-a="time"]').addEventListener("click", timeSheet);
      return;
    }
    var t = todayMYT(), tr = schTodayRow(rows), nl = schNextLesson(rows);
    SCH.sel = SCH.sel || {};
    var sel = SCH.sel[cid] || (tr && tr.kind === "lesson" ? tr.d : nl ? nl.d : t);
    var ym = SCH.ym[cid] || sel.slice(0, 7);
    var yi = schYearInfo(c, rows), items = schYearItems(c, rows).filter(function (o) { return o.lv !== "ok"; });
    // 左：选到的那天 / 进度 + 年度检查 / 上课时间
    var left = '<div class="card s2-day">' + schDayCardHTML(c, rows, sel) + "</div>";
    left += '<div class="card s2-prog">' + (yi ? '<div class="s2-row"><span class="s2-lab">' + yi.y + " 进度 " + tipI(yi.tip) + '</span><span class="sp"></span><b>' + yi.heldL + " / " + yi.content + ' 堂</b></div><div class="s2-bar"><i style="width:' + Math.min(100, Math.round(yi.heldL * 100 / Math.max(1, yi.content))) + '%"></i></div>' : '<div class="muted">今年还没有课</div>')
      + items.map(function (o) { return '<div class="s2-warn ' + o.lv + '">' + (o.lv === "bad" ? "🔴 " : "🟡 ") + (o.short || o.html) + (o.empty ? '<div class="row" style="gap:6px;margin-top:8px"><button class="btn ghost sm" type="button" data-a="goreview">📖 去插复习周</button><button class="btn ghost sm" type="button" data-a="goempty" data-d="' + esc(o.empty) + '">看日期</button></div>' : "") + "</div>"; }).join("") + "</div>";
    var wdn = weekdayOf(c.first_day), sks = schSkips(c);
    left += '<div class="card s2-time"><div class="s2-row"><span class="s2-lab">⏰ 上课时间</span><span class="sp"></span><b>' + (wdn === null ? "" : WD[wdn] + " ") + esc(c.t_start) + "–" + esc(c.t_end) + "</b></div>"
      + '<div class="s2-sub">W1 从 ' + esc(schMD(c.first_day)) + " 开始 · 🤖 自动上课</div>"
      + '<div class="s2-sub">🕐 下课后 <b>' + schGraceMin() + ' 分钟</b>内交还算出席 <button type="button" class="s2-link" onclick="schGraceEdit()">改</button></div>'
      + (sks.length ? '<div class="s2-sub">⏭ 跳过：' + sks.slice().sort(function (a, b) { return schWN(a) - schWN(b); }).map(function (w) { return esc(w) + ' <button class="btn ghost sm" type="button" data-unskip="' + esc(w) + '">↩</button>'; }).join(" ") + "</div>" : "")
      + '<div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn ghost sm" type="button" data-a="time">改时间表</button><button class="btn ghost sm" type="button" onclick="manualClassSheet(' + jsq(cid) + ')">临时开课 / 改周</button></div></div>';
    // 右：月历 / 列表
    var right = '<div class="card s2-cal">';
    if (SCH.view === "list") {
      right += '<div class="mc-nav"><b>接下来</b><span class="sp"></span>' + schViewSegHTML() + "</div>" + '<div class="sch-list">' + schNextRows(rows, 12).map(function (x) {
        var lesson = x.kind === "lesson", canCancel = (lesson && x.note !== "补课"), isExtra = x.note === "补课", canSkip = lesson && x.d > t || (lesson && x.d === t && !c.open);
        return '<div class="sch-row k-' + esc(schColorKind(x)) + '"><span class="sch-d">' + esc(schMD(x.d)) + ' <small>' + esc(schWD(x.d)) + "</small></span>"
          + '<span class="sch-k">' + (lesson ? "<b>" + esc(x.week) + "</b>" + schSessHTML(c, rows, x) + (isExtra ? ' <span class="pill">补课</span>' : schIsMk12(x) ? ' <span class="pill warn">12 月补课</span>' : x.note === "第五周补课" ? ' <span class="pill">公假课</span>' : "") + ' <small class="muted">' + esc(x.t_start) + "–" + esc(x.t_end) + (topicOf(c.level, x.week) ? " · " + esc(topicOf(c.level, x.week)) : "") + "</small>" : esc(SCH_KIND[x.kind] || x.kind) + (x.note ? ' <small class="muted">' + esc(x.note) + "</small>" : "")) + "</span>"
          + (canCancel ? '<button class="btn ghost sm" type="button" data-cancel="' + esc(x.d) + '">停课</button>' : "")
          + (canSkip ? '<button class="btn ghost sm" type="button" data-skip="' + esc(x.week) + '">⏭ 跳过</button>' : "")
          + (x.kind === "cancel" ? '<button class="btn ghost sm" type="button" data-uncancel="' + esc(x.d) + '">恢复</button>' : "")
          + (isExtra ? '<button class="btn ghost sm" type="button" data-unextra="' + esc(x.d) + '">删掉补课</button>' : "")
          + "</div>";
      }).join("") + "</div>";
    } else right += schMonthHTML(c, rows, ym, sel);
    right += "</div>";
    body.innerHTML = '<div class="s2-grid"><div class="s2-left">' + left + "</div>" + right + "</div>";
    schBomLoad(c.level, function () { var el = body.querySelector(".s2-parts"); if (el && body.isConnected) el.outerHTML = schPartsHTML(c, findRow(rows, sel)); });
    // 事件
    body.querySelectorAll('[data-a="time"]').forEach(function (x) { x.addEventListener("click", timeSheet); });
    body.querySelectorAll("[data-view]").forEach(function (x) { x.addEventListener("click", function () { SCH.view = x.getAttribute("data-view"); draw(false); }); });
    body.querySelectorAll("[data-ym]").forEach(function (x) { x.addEventListener("click", function () { SCH.ym[cid] = x.getAttribute("data-ym"); draw(false); }); });
    body.querySelectorAll(".mc-day[data-d]").forEach(function (cell) { cell.addEventListener("click", function () { SCH.sel[cid] = cell.getAttribute("data-d"); SCH.ym[cid] = SCH.sel[cid].slice(0, 7); draw(false); }); });
    body.querySelectorAll("[data-dact]").forEach(function (x) { x.addEventListener("click", function () {
      var a = x.getAttribute("data-dact"), d = x.getAttribute("data-d");
      if (a === "cancel") listEdit("cancel", d, true);
      else if (a === "uncancel") listEdit("cancel", d, false);
      else if (a === "review") classReview(d, true);
      else if (a === "unreview") classReview(d, false);
      else if (a === "unextra") listEdit("extra", d, false);
      else if (a === "extra") extraSheet(d);
      else if (a === "bom") schBomEdit(c.level, x.getAttribute("data-w"));
    }); });
    var gr = body.querySelector('[data-a="goreview"]'); if (gr) gr.addEventListener("click", function () { var n = schNextLesson(rows); if (!n) return; SCH.sel[cid] = n.d; SCH.ym[cid] = n.d.slice(0, 7); SCH.view = "cal"; draw(false); toast("📖 在有课的日子按右上角的 📖，那一星期就改成复习周"); });
    body.querySelectorAll('[data-a="goempty"]').forEach(function (x) { x.addEventListener("click", function () { var d = x.getAttribute("data-d"); SCH.sel[cid] = d; SCH.ym[cid] = d.slice(0, 7); SCH.view = "cal"; draw(false); }); });
    body.querySelectorAll("[data-cancel]").forEach(function (x) { x.addEventListener("click", function () { listEdit("cancel", x.getAttribute("data-cancel"), true); }); });
    body.querySelectorAll("[data-uncancel]").forEach(function (x) { x.addEventListener("click", function () { listEdit("cancel", x.getAttribute("data-uncancel"), false); }); });
    body.querySelectorAll("[data-skip]").forEach(function (x) { x.addEventListener("click", function () { skipEdit(x.getAttribute("data-skip"), true); }); });
    body.querySelectorAll("[data-unskip]").forEach(function (x) { x.addEventListener("click", function () { skipEdit(x.getAttribute("data-unskip"), false); }); });
    body.querySelectorAll("[data-unextra]").forEach(function (x) { x.addEventListener("click", function () { listEdit("extra", x.getAttribute("data-unextra"), false); }); });
  }
  function findRow(rows, d) { var L = (rows || []).filter(function (x) { return x.d === d; }); return L.filter(function (x) { return x.note === "补课"; })[0] || L[0] || null; }
  // ⏰ 改时间表（原本的表格，搬进弹出窗）
  function timeSheet() {
    c = findClass(cid);
    var b = openSheet('<h2>⏰ ' + esc(c.name) + ' 时间表</h2><div class="grid2"><div><label>第一堂课（W1）日期</label><input type="date" id="schFirst" value="' + esc(c.first_day || "") + '"></div>'
      + '<div class="grid2" style="gap:8px"><div><label>上课</label><input type="time" id="schStart" value="' + esc(c.t_start || "10:00") + '"></div><div><label>下课</label><input type="time" id="schEnd" value="' + esc(c.t_end || "12:00") + '"></div></div></div>'
      + '<label class="sch-toggle"><input type="checkbox" id="schAuto"' + (c.auto || !c.first_day ? " checked" : "") + '> 🤖 自动上课（时间到自动开课、下课，自动换周）</label>'
      + '<div class="acts" style="margin-top:6px"><button class="btn" type="button" id="schSave">保存时间表</button><button class="btn ghost" type="button" onclick="closeSheets()">取消</button></div>', null, {});
    b.querySelector("#schSave").addEventListener("click", function () { save(b); });
  }
  // ＋ 补课（日期已经选好，只要确认时间）
  function extraSheet(d) {
    c = findClass(cid);
    var b = openSheet('<h2>＋ 补课 · ' + esc(schMD(d)) + " " + esc(schWD(d)) + '</h2><div class="muted">补课算下一周，后面的周次自动往后推。到时间一样会自动开课。</div>'
      + '<div class="grid2" style="gap:8px;margin-top:10px"><div><label>上课</label><input type="time" id="schXs" value="' + esc(c.t_start) + '"></div><div><label>下课</label><input type="time" id="schXe" value="' + esc(c.t_end) + '"></div></div>'
      + '<div class="acts"><button class="btn" type="button" id="schXadd">加补课</button><button class="btn ghost" type="button" onclick="closeSheets()">取消</button></div>', null, {});
    b.querySelector("#schXadd").addEventListener("click", function () {
      var s = schHM(b.querySelector("#schXs").value), e = schHM(b.querySelector("#schXe").value);
      if (!s || !e || e <= s) { alertBox("补课时间要填好，下课要比上课晚。"); return; }
      closeSheets(true); listEdit("extra", { d: d, s: s, e: e }, true, true);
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
  async function save(sh) {
    var q = function (id) { return (sh || body).querySelector(id); };
    var f = q("#schFirst").value, s = schHM(q("#schStart").value), e = schHM(q("#schEnd").value), a = q("#schAuto").checked;
    if (a && (!f || !s || !e)) { alertBox("要自动上课的话，第一堂日期和上下课时间都要填。"); return; }
    if (s && e && e <= s) { alertBox("下课要比上课晚。"); return; }
    if (await patch({ first_day: f || null, t_start: s || null, t_end: e || null, auto: !!a }, "📅 时间表存好了")) { closeSheets(true); await draw(true); schTickNow(); if ($("schYear")) schYearCheck(); }
  }
  async function classReview(d, on) {
    c = findClass(cid);
    var list = (c.review || []).slice(), hit = schInWeek(list, d);
    if (on && hit.length) { toast("这一星期已经是复习周了"); return; }
    if (!(await ask({ title: on ? "这一星期当复习周？（只有 " + c.name + "）" : "取消这个复习周？", text: on ? schMD(d) + " 那一星期，" + c.name + " 上复习课：照样自动开课、记出席，但不算课程周，后面的周次往后推一周。别的班不受影响。" : schMD(d) + " 那一星期变回正常上课，后面的周次往前拉一周（只有 " + c.name + "）。", yes: on ? "当复习周" : "取消复习周" }))) return;
    list = list.filter(function (x) { return schWk(x) !== schWk(d); }); if (on) list.push(d); list.sort();
    if (await schPatchClass(cid, { review: list })) { toast(on ? "📚 加好复习周（只有这个班）" : "复习周取消了"); draw(true); if ($("schYear")) schYearCheck(); }
  }
  async function skipEdit(w, add) {
    c = findClass(cid);
    if (!schWN(w)) return;
    var rows = await schPlan(cid, true) || [], t = todayMYT(), list = schSkips(c);
    if (add) {
      if (list.indexOf(w) >= 0) { toast(w + " 已经跳过了"); return; }
      if (schOff(c.level).indexOf(w) >= 0) { toast(w + " 是 " + c.level + " 停用的课，本来就不排"); return; }
      var row = rows.filter(function (x) { return x.kind === "lesson" && x.week === w; })[0];
      if (!row) { toast("找不到 " + w + " 这一堂"); return; }
      if (row.d < t || (row.d === t && c.open)) { toast("已经上过 / 正在上的课不能跳过"); return; }
      if (list.length >= 35) { alertBox("不能全部跳过。"); return; }
      var cur = CURR[c.level] || {}, i = schWN(w) - 1, warn = "";
      if ((cur.kinds || [])[i] === "技能") {
        for (var j = i + 1; j < 36; j++) if ((cur.kinds || [])[j] === "作品") { warn = "\n\n⚠ " + w + " 是技能周，后面 W" + (j + 1) + "「" + (cur.works[j] || topicOf(c.level, "W" + (j + 1))) + "」可能要用到它教的东西。"; break; }
      }
      if (!(await ask({ title: "跳过 " + w + "？（只有 " + c.name + "）", text: w + (topicOf(c.level, w) ? " · " + topicOf(c.level, w) : "") + "\n" + schMD(row.d) + " 改上下一堂，后面的课全部往前拉一堂。W 编号不变，进度、题库都照原本的 W。" + warn, yes: "跳过" }))) return;
      list.push(w);
    } else {
      if (list.indexOf(w) < 0) return;
      var after = rows.filter(function (x) { return x.kind === "lesson" && schWN(x.week) > schWN(w); })[0];
      if (after && schHeld(c, after)) { alertBox("不能恢复 " + w + "：后面的 " + after.week + " 已经在 " + schMD(after.d) + " 上过了，恢复会把已经上过的课次弄乱。\n要补上 " + w + " 的话，用「复习周」那天上它。"); return; }
      if (!(await ask({ title: "恢复 " + w + "？", text: w + " 放回原本的位置，后面的课全部往后推一堂。", yes: "恢复" }))) return;
      list = list.filter(function (x) { return x !== w; });
    }
    list.sort(function (a, b) { return schWN(a) - schWN(b); });
    var epoch = SESSION_EPOCH;
    var r = await sb.from("classes").update({ skip: list }).eq("id", cid).select().single();
    if (!sessionAlive(epoch)) return;
    if (r.error) { alertBox(/锁定|已经上过/.test(errText(r.error)) ? errText(r.error).replace(/^.*?ERROR:\s*/, "") : /skip/i.test(errText(r.error)) ? "还没跑 setup_lessons.sql。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return; }
    var k = T.classes.findIndex(function (x) { return x.id === cid; }); if (k >= 0) T.classes[k] = Object.assign(T.classes[k], r.data);
    schClear(cid); toast(add ? "⏭ " + w + " 跳过了，后面的课往前拉" : "↩ " + w + " 恢复了"); draw(true); if ($("schYear")) schYearCheck();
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
function schMonthHTML(c, rows, ym, sel) {
  var by = {}; (rows || []).forEach(function (x) { if (x.d.slice(0, 7) === ym) (by[x.d] = by[x.d] || []).push(x); });
  var hol = {}; (schCal().holidays || []).forEach(function (h) { if (String(h.d).slice(0, 7) === ym) hol[h.d] = h; });
  var y = +ym.slice(0, 4), m = +ym.slice(5, 7), days = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = weekdayOf(ym + "-01"), today = todayMYT();
  var lessons = (rows || []).filter(function (x) { return x.d.slice(0, 7) === ym && x.kind === "lesson"; });   // 含补课、12 月补课
  var h = '<div class="mc"><div class="mc-nav"><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, -1) + '" aria-label="上个月">‹</button><b>' + y + " 年 " + m + ' 月</b><button class="btn ghost sm" type="button" data-ym="' + schYMAdd(ym, 1) + '" aria-label="下个月">›</button>'
    + (ym !== today.slice(0, 7) ? '<button class="btn ghost sm" type="button" data-ym="' + today.slice(0, 7) + '">今天</button>' : "") + " " + tipI(schLegendHTML()) + '<span class="sp"></span><small class="muted">' + (lessons.length ? "这个月 " + lessons.length + " 堂 · " + lessons[0].week + (lessons.length > 1 ? "–" + lessons[lessons.length - 1].week : "") : "这个月没有课") + "</small>" + (sel !== undefined ? schViewSegHTML() : "") + "</div>"
    + '<div class="mc-grid" role="grid">' + ["一", "二", "三", "四", "五", "六", "日"].map(function (w) { return '<div class="mc-wd">' + w + "</div>"; }).join("");
  for (var i = 0; i < lead; i++) h += '<div class="mc-pad"></div>';
  for (var dnum = 1; dnum <= days; dnum++) {
    var d = ym + "-" + String(dnum).padStart(2, "0"), list = by[d] || [], x = list.filter(function (r) { return r.note === "补课"; })[0] || list[0], hd = hol[d];
    var k = schColorKind(x), lab = "", title = "";
    if (x) {
      if (k === "lesson" || k === "extra" || k === "mk12" || k === "mk5") { lab = x.week; title = x.week + " · 第 " + schSessNo(c, rows, d) + " 堂 · " + x.t_start + "–" + x.t_end + (topicOf(c.level, x.week) ? " · " + topicOf(c.level, x.week) : "") + (k === "extra" ? "（补课）" : k === "mk12" ? "（12 月自动补课：前面停课太多，W36 还没上完）" : ""); }
      else if (k === "mk12o") { lab = MC_LABEL[k]; title = "12 月补课日（前面停了课留的），但 W36 已经上完了 → 在前面插复习周 / 成品化，这天才会排到课"; }
      else { lab = MC_LABEL[k] || k; title = (SCH_KIND[k] || k) + (x.note ? "：" + x.note : "") + (x.week && k !== "over" ? "（上一堂 " + x.week + "）" : ""); }
      if (k === "mk5") title += " · 公假课（第五周补课：这个月有一堂碰到公假）";
    } else if (hd) { title = "🎉 " + (hd.n || "假期") + (hd.off === false ? "（照常上课）" : ""); }
    
    h += '<button type="button" class="mc-day' + (k ? " k-" + k : "") + (d === today ? " today" : "") + (sel === d ? " sel" : "") + (d < today ? " past" : "") + (hd && !x ? " hol-dot" : "") + '" data-d="' + d + '" data-k="' + k + '" data-w="' + esc(x && x.week || "") + '" title="' + esc(title) + '" aria-label="' + esc(schMD(d) + " " + (title || "")) + '"><span class="mc-n">' + dnum + "</span>" + (lab ? '<span class="mc-b">' + esc(lab) + "</span>" : "") + "</button>";
  }
  for (var pad = lead + days; pad < 42; pad++) h += '<div class="mc-pad"></div>';
  h += "</div>";
  h += "</div>";
  return h;
}


function schLegendHTML() {
  return '<div class="mc-legend s2-legend">' + [["lesson", "正常上课（W 几）"], ["extra", "补课"], ["mk5", "公假课（第五周补课）"], ["cancel", "停课"], ["fin", "成品化课"], ["review", "复习课"], ["mk12", "12 月补课"], ["holiday", "公共假期"], ["fifth", "第五个星期六 / 12 月"]].map(function (l) { return '<span class="mc-lg k-' + l[0] + '"><i></i>' + l[1] + "</span>"; }).join("") + "</div>";
}
function schViewSegHTML() { return '<span class="seg sch-view s2-seg"><button type="button" data-view="cal" class="' + (SCH.view !== "list" ? "on" : "") + '">月历</button><button type="button" data-view="list" class="' + (SCH.view === "list" ? "on" : "") + '">列表</button></span>'; }
/* 选到的那一天：左边那张卡 */
function schDayCardHTML(c, rows, d) {
  var L = (rows || []).filter(function (x) { return x.d === d; }), x = L.filter(function (r) { return r.note === "补课"; })[0] || L[0] || null;
  var t = todayMYT(), fut = d > t || (d === t && !c.open), k = schColorKind(x);
  var hol = (schCal().holidays || []).filter(function (h) { return h.d === d; })[0];
  var top = esc(schMD(d)) + " " + esc(schWD(d).replace("星期", "")), btn = [], big = "", sub = "", parts = "";
  var sq = function (a, label, cls, inner) { return '<button type="button" class="s2-sq ' + (cls || "") + '" data-dact="' + a + '" data-d="' + esc(d) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + inner + "</button>"; };
  if (x && x.kind === "lesson") {
    top += " · " + esc(x.t_start) + "–" + esc(x.t_end);
    big = esc(x.week) + " " + esc(topicOf(c.level, x.week) || "");
    sub = "第 " + schSessNo(c, rows, d) + " 堂" + (k === "extra" ? " · 补课" : k === "mk12" ? " · 12 月补课" : k === "mk5" ? " · 公假课" : "") + (d < t || (d === t && c.open) ? (d === t ? " · 正在上" : " · 上过了") : "");
    parts = schPartsHTML(c, x);
    if (fut) {
      if (k === "extra") btn.push(sq("unextra", "删掉这堂补课", "stop", "<i></i>"));
      else btn.push(sq("cancel", "这天停课", "stop", "<i></i>"));
      btn.push(sq("review", "这一星期改成复习周", "", "📖"));
    }
  } else if (x && x.kind === "cancel") {
    big = '<span class="s2-red">停课</span>'; sub = "后面的课都往后推一周";
    if (fut) btn.push(sq("uncancel", "恢复上课", "", "↺"));
  } else if (x && x.kind === "review") {
    big = '<span class="s2-blue">📚 复习周</span>'; sub = "照样开课、记出席，不算课程周";
    if (fut && schInWeek(c.review, d).length) btn.push(sq("unreview", "取消复习周，恢复上课", "", "↺"));
    else if (fut) sub += " · 这是全部班的复习周，要取消去「全部班」";
  } else if (x && x.kind === "fin") {
    big = '<span class="s2-purple">📦 成品化</span>'; sub = "不占课程编号，下一次照常上下一课";
  } else if (x && (x.kind === "holiday" || x.kind === "fifth" || x.kind === "dec")) {
    big = '<span class="s2-grey">' + esc(x.kind === "holiday" ? "🎉 " + (x.note || "公共假期") : x.kind === "fifth" ? "第五个星期六" : "12 月休息") + "</span>"; sub = "不上课 · 要改去「假期 / 复习周」";
  } else {
    big = '<span class="s2-grey">' + (x && x.kind === "over" ? "课程已上完" : "没有课") + "</span>";
    if (hol) sub = "🎉 " + esc(hol.n || "假期");
    if (fut && c.first_day && d >= c.first_day) btn.push(sq("extra", "加补课", "add", "＋"));
  }
  return '<div class="s2-btns">' + btn.join("") + '</div><div class="s2-top">' + top + '</div><div class="s2-big">' + big + "</div>" + (sub ? '<div class="s2-sub">' + sub + "</div>" : "") + parts;
}
/* 这一课要的零件（零件库存 → 每周零件，每人数量 × 班上人数） */
SCH.bom = {};
function schBomLoad(level, cb) {
  if (SCH.bom[level] && SCH.bom[level].ok) return;
  if (SCH.bom[level] && SCH.bom[level].busy) return;
  SCH.bom[level] = { busy: true };
  Promise.all([sb.from("inv_bom").select("week,item_id,qty").eq("level", level), sb.from("inv_items").select("id,name")]).then(function (r) {
    var by = {}, nm = {};
    if (!r[1].error) (r[1].data || []).forEach(function (it) { nm[it.id] = it.name; });
    if (!r[0].error) (r[0].data || []).forEach(function (b) { (by[b.week] = by[b.week] || []).push({ n: nm[b.item_id] || b.item_id, q: b.qty }); });
    SCH.bom[level] = { ok: true, by: by, err: !!(r[0].error || r[1].error) };
    if (cb) cb();
  }).catch(function () { SCH.bom[level] = { ok: true, by: {}, err: true }; if (cb) cb(); });
}
function schPartsHTML(c, x) {
  if (!x || x.kind !== "lesson") return '<div class="s2-parts"></div>';
  var B = SCH.bom[c.level];
  if (!B || !B.ok) return '<div class="s2-parts"><span class="muted" style="font-size:12.5px">零件载入中…</span></div>';
  var list = B.by[x.week] || [], n = (T.students || []).filter(function (s) { return s.class_id === c.id; }).length || 1;
  return '<div class="s2-parts">' + (list.length ? list.map(function (p) { return '<span class="s2-pc">' + esc(p.n) + "<b>" + (p.q * n) + "</b></span>"; }).join("") : '<span class="muted" style="font-size:12.5px">' + (B.err ? "零件清单读不到" : "这一课还没设零件清单") + "</span>")
    + ' <button type="button" class="s2-link" data-dact="bom" data-d="' + esc(x.d) + '" data-w="' + esc(x.week) + '">' + (list.length ? "改零件" : "去设") + "</button></div>";
}
async function schBomEdit(level, wk) {
  if (!INV.d) { var r = await sb.rpc("inv_data"); if (r.error) { toast(/inv_data/.test(r.error.message || "") ? "零件库存还没设定（setup3m.sql）" : friendlyDbError(r.error), true); return; } INV.d = r.data; }
  INV.lv = level; delete SCH.bom[level]; invBomEdit(wk);
}

/* ---------- 开课视窗：自动上课的资讯 + 帮你选好周次 ---------- */
async function schOpenClassFill(c) {
  var box = $("schOcBox"); if (!box) return;
  if (!schIsAuto(c)) { box.innerHTML = '<div class="sch-oc off"><span>🤖 还没设定自动上课</span><button class="btn ghost sm" type="button" onclick="closeSheets();schSheet(' + jsq(c.id) + ')">📅 设定时间表</button></div>'; return; }
  var rows = await schPlan(c.id);
  if (!$("schOcBox")) return;
  var tr = schTodayRow(rows), nl = schNextLesson(rows), txt;
  if (tr && tr.kind === "lesson") txt = "今天 <b>" + esc(tr.week) + "</b>" + schSessHTML(c, rows, tr) + " · " + esc(tr.t_start) + "–" + esc(tr.t_end) + (c.open ? "（上课中，下课时间到会自动下课）" : "（时间到自动开课）");
  else if (tr && tr.kind === "review") txt = "今天是 <b>📚 复习周</b>（不算课程周）" + (c.open ? "" : " · " + esc(tr.t_start) + " 自动开课");
  else if (tr && tr.kind === "fin") txt = "今天是 <b>📦 成品化日</b>";
  else txt = (tr ? "今天" + esc(SCH_KIND[tr.kind] || "") + (tr.note ? "（" + esc(tr.note) + "）" : "") + "，" : "") + (nl ? "下一堂 <b>" + esc(nl.week) + "</b>" + schSessHTML(c, rows, nl) + " · " + esc(schMD(nl.d)) + " " + esc(schWD(nl.d)) + " " + esc(nl.t_start) : "接下来没有课了");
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
      + '<label class="sch-toggle"><input type="checkbox" id="calMk"' + (cal.fifth_makeup ? " checked" : "") + (cal.fifth_off === false ? " disabled" : "") + '> <b>第五周补课</b>：这个月有一堂碰到公假、又刚好有第五个星期，第五个星期就拿来上课（只有四个星期的月份照样休息）</label>'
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
    body.querySelector("#calFifth").onchange = function () { cal.fifth_off = this.checked; body.querySelector("#calMk").disabled = !this.checked; };
    body.querySelector("#calMk").onchange = function () { cal.fifth_makeup = this.checked; };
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

/* ---------- ⛔ 课程停用（Level 为单位，setup_lessons.sql） ---------- */
var SCH_OFFLV = "L2";
function courseOffCard() {
  var lv = SCH_OFFLV, off = schOff(lv), tip = "停用 = 这个 Level <b>不排正式课</b>、不推送那一周的任务、不算完成率。<br>"
    + "W 编号、题目、作品、学生的历史纪录<b>全部保留</b>，复习周、选修、成品化还是可以用。<br>"
    + "只影响你选的 Level：停用 L2 的 W20，L1 的 W20 照常上。<br>已经上过的课不会被改（历史锁定），只影响以后的排课。";
  var cls = (T.classes || []).filter(function (c) { return c.level === lv && !c.archived && !c.demo; });
  return '<div class="card" id="courseOffCard"><h2>⛔ 课程停用 ' + tipI(tip) + "</h2>"
    + '<div class="chips" role="group" aria-label="选 Level">' + LEVELS.map(function (l) { var n = schOff(l).length; return '<button type="button" class="chip' + (l === lv ? " on" : "") + '" onclick="SCH_OFFLV=' + jsq(l).replace(/"/g, "&quot;") + ';courseOffRedraw()">' + esc(l) + (n ? " · 停用 " + n : "") + "</button>"; }).join("") + "</div>"
    + '<div class="muted" style="margin:8px 0 6px">' + esc(lv) + "：正式课 <b>" + (36 - off.length) + "</b> 堂" + (off.length ? "，停用 " + esc(off.join("、")) : "，没有停用") + (cls.length ? " · " + cls.length + " 个班会跟着变" : "") + "</div>"
    + '<div class="coff-grid">' + Array.apply(null, Array(36)).map(function (_, i) { var w = "W" + (i + 1), on = off.indexOf(w) >= 0, tp = typeof topicOf === "function" ? topicOf(lv, w) : ""; return '<button type="button" class="coff' + (on ? " on" : "") + '" data-w="' + w + '" title="' + esc(w + (tp ? " · " + tp : "")) + '" aria-pressed="' + on + '" onclick="this.classList.toggle(\'on\');this.setAttribute(\'aria-pressed\',this.classList.contains(\'on\'))">' + (i + 1) + "</button>"; }).join("") + "</div>"
    + '<div class="acts"><button class="btn" type="button" onclick="courseOffSave()">保存 ' + esc(lv) + " 的停用</button></div></div>";
}
function courseOffRedraw() { var el = $("courseOffCard"); if (el) el.outerHTML = courseOffCard(); }
async function courseOffSave() {
  var lv = SCH_OFFLV, ws = Array.prototype.map.call(document.querySelectorAll("#courseOffCard .coff.on"), function (b) { return b.getAttribute("data-w"); });
  var old = schOff(lv), add = ws.filter(function (w) { return old.indexOf(w) < 0; }), del = old.filter(function (w) { return ws.indexOf(w) < 0; });
  if (!add.length && !del.length) { toast("没有改变"); return; }
  if (!(await ask({ title: "改 " + lv + " 的停用？", text: (add.length ? "停用：" + add.join("、") + "\n" : "") + (del.length ? "恢复：" + del.join("、") + "\n" : "") + "\n只影响 " + lv + "。已经上过的课不会变，只影响以后的排课。", yes: "保存" }))) return;
  var epoch = SESSION_EPOCH, r = await sb.rpc("course_off_set", { p_level: lv, p_weeks: ws });
  if (!sessionAlive(epoch)) return;
  if (r.error) { alertBox(/course_off_set/.test(errText(r.error)) ? "还没跑 setup_lessons.sql。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return; }
  T.courseLayout = (r.data && r.data.layout) || T.courseLayout; schClear(); toast("✅ " + lv + " 停用存好了，排课已经重新算"); courseOffRedraw();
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
function schDayMenu(d, cb, cname, week) {
  var b = openSheet('<h2>' + esc(schMD(d)) + " " + esc(schWD(d)) + (cname ? " · " + esc(cname) : "") + '</h2><div class="muted">这一天要怎样？（只影响这个班）</div>'
    + '<div class="sch-menu"><button class="btn red" type="button" data-act="cancel">⛔ 这天停课<small>只有这个班；后面的周次往后推一周</small></button>'
    + '<button class="btn" type="button" data-act="review">📚 这一星期当复习周<small>只有这个班；照样自动开课、记出席，不算课程周</small></button>'
    + (schWN(week) ? '<button class="btn ghost" type="button" data-act="skip">⏭ 跳过这堂（' + esc(week) + '）<small>只有这个班；' + esc(week) + ' 不上，后面的课往前拉，W 编号不变</small></button>' : "") + "</div>"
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
  var h = '<div class="s2-head"><h1>📅 时间表</h1><div class="seg sch-tabs s2-tabs" role="tablist"><button type="button" role="tab" class="' + (SCH.tab === "all" ? "on" : "") + '" onclick="SCH.tab=\'all\';pageSchedule()">全部班</button>' + cs.map(function (c) {
    return '<button type="button" role="tab" class="' + (SCH.tab === c.id ? "on" : "") + '" onclick="SCH.tab=' + jsq(c.id).replace(/"/g, "&quot;") + ';pageSchedule()">' + esc(c.name) + (schIsAuto(c) ? "" : " ⚠") + "</button>";
  }).join("") + '</div><span class="sp"></span><div class="row s2-tools" style="gap:6px"><button class="btn ghost sm" type="button" id="schRevBtn" onclick="schCalSheet()">🗓 假期 / 复习周</button>' + schMakeupBtnHTML() + '<button class="btn ghost sm" type="button" onclick="fpSheet()">📦 成品化周</button><button class="btn ghost sm" type="button" onclick="schGraceEdit()" title="下课后这段时间内交 Code / 照片还算出席">🕐 下课后 ' + schGraceMin() + ' 分钟算出席</button></div></div>';
  h += '<div id="schYear"></div>';
  h += '<div id="schMain"' + (SCH.tab === "all" ? ' class="card"' : "") + '></div>';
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
        return '<div class="ov-row"><i style="background:' + col[it.c.id] + '"></i><b>' + esc(it.c.name) + '</b><span class="sp">' + (on ? "<b>" + esc(it.x.week) + "</b>" + schSessHTML(it.c, plans[autos.indexOf(it.c)], it.x) + " · " + esc(it.x.t_start) + "–" + esc(it.x.t_end) + (k === "extra" ? ' <span class="pill">补课</span>' : schIsMk12(it.x) ? ' <span class="pill warn">12 月补课</span>' : "") + (topicOf(it.c.level, it.x.week) ? ' <small class="muted">' + esc(topicOf(it.c.level, it.x.week)) + "</small>" : "") : '<span class="muted">' + esc(SCH_KIND[k] || k) + (it.x.note && k !== "extra" ? "：" + esc(it.x.note) : "") + "</span>") + '</span><button class="btn ghost sm" type="button" onclick="SCH.tab=' + jsq(it.c.id).replace(/"/g, "&quot;") + ";SCH.ym[" + jsq(it.c.id).replace(/"/g, "&quot;") + "]=" + jsq(od.slice(0, 7)).replace(/"/g, "&quot;") + ';pageSchedule()">看这个班 ›</button></div>';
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
function schYearItems(c, rows) {
  rows = rows || [];
  var out = [], y = schYearOf(c), lastW = schLastWeek(c), need = schNeed(c), yi = schYearInfo(c, rows), yl = yi ? '<div class="sch-yline sm">' + yi.html + "</div>" : "";
  var inY = rows.filter(function (x) { return x.d.slice(0, 4) === y; });
  if (!inY.length) return out;
  var w36 = inY.filter(function (x) { return x.kind === "lesson" && x.week === lastW; })[0];
  var lessons = inY.filter(function (x) { return x.kind === "lesson"; });
  var empty = inY.filter(function (x) { return x.kind === "over" && !schIsMk12Free(x); });
  var freeMk = inY.filter(schIsMk12Free);
  // 📦 成品化日撞到公假 / 停课：那天变成假期，成品化就排不到了
  var fdays = (typeof fpDays === "function" ? fpDays(c.level) : []).filter(function (fd) { return fd.slice(0, 4) === y; });
  var wdC = weekdayOf(c.first_day);
  fdays.forEach(function (fd) {
    var wdF = weekdayOf(fd), cd = (wdC === null || wdF === null) ? fd : fpAdd(fd, wdC - wdF);
    var x = rows.filter(function (r) { return r.d === cd && r.note !== "补课"; })[0];
    if (!x || x.kind === "fin") return;
    var why = x.kind === "holiday" ? "公共假期" + (x.note ? "（" + x.note + "）" : "") : x.kind === "cancel" ? "停课" : (SCH_KIND[x.kind] || x.kind);
    out.push({ c: c, lv: "bad", short: "<b>成品化 " + esc(schMD(cd)) + " 排不到</b>（那天是" + esc(why) + "）", html: "📦 成品化 <b>" + esc(schMD(cd)) + "</b> 那天是 <b>" + esc(why) + "</b>，成品化没有排到 → 去「成品化周」把日期改到前一个有上课的星期。" });
  });
  var diffTxt = yi && yi.diff > 0 ? "<b>多 " + yi.diff + " 堂</b>：" : "";
  if (!w36) out.push({ c: c, yl: yl, lv: "bad", short: "<b>少 " + (need - lessons.length) + " 堂</b><div class=\"s2-wsub\">现在只排到 " + esc((lessons[lessons.length - 1] || {}).week || "W0") + "</div>", html: y + " 年只排得到 <b>" + esc((lessons[lessons.length - 1] || {}).week || "W0") + "</b>，连 12 月都补完了还差 <b>" + (need - lessons.length) + " 堂</b>。可以少设复习周、加补课，或把第五个星期六改成上课。" });
  else if (w36.d.slice(5, 7) === "12") { var mk = inY.filter(schIsMk12); out.push({ c: c, yl: yl, lv: "warn", short: "<b>要补到 12 月</b><div class=\"s2-wsub\">现在 " + esc(schMD(w36.d)) + " 才上完</div>", html: "停课 / 假期太多，" + esc(lastW) + " 要补到 <b>" + esc(schMD(w36.d)) + "</b>（12 月自动补 " + mk.length + " 堂：" + esc(mk.map(function (x) { return schMD(x.d); }).join("、")) + "）。不想补到 12 月 → 少设复习周，或平常加补课。" }); }
  else if (freeMk.length) out.push({ c: c, yl: yl, lv: "warn", empty: (empty[0] || freeMk[0]).d, short: "<b>多 " + (yi && yi.diff > 0 ? yi.diff : empty.length + freeMk.length) + " 堂</b><div class=\"s2-wsub\">现在 " + esc(schMD(w36.d)) + " 就上完</div>", html: diffTxt + "12 月留了 <b>" + freeMk.length + " 个补课日</b>（" + esc(freeMk.map(function (x) { return schMD(x.d); }).join("、")) + "），但 " + esc(lastW) + " 在 <b>" + esc(schMD(w36.d)) + "</b> 就上完了" + (empty.length ? "，中间还空 " + empty.length + " 个上课日（" + esc(empty.map(function (x) { return schMD(x.d); }).join("、")) + "）" : "") + " → 再插 <b>" + (empty.length + freeMk.length) + " 个复习周 / 成品化</b>，" + esc(lastW) + " 就会刚好落在 " + esc(schMD(freeMk[freeMk.length - 1].d)) + " 补课日。" });
  else if (empty.length) out.push({ c: c, yl: yl, lv: "warn", empty: empty[0].d, short: "<b>多 " + (yi && yi.diff > 0 ? yi.diff : empty.length) + " 堂</b><div class=\"s2-wsub\">现在 " + esc(schMD(w36.d)) + " 就上完</div>", html: diffTxt + esc(lastW) + " 在 <b>" + esc(schMD(w36.d)) + "</b> 就上完，之后还有 <b>" + empty.length + " 个空的上课日</b>（" + esc(empty.map(function (x) { return schMD(x.d); }).join("、")) + "）→ 可以插复习周，" + esc(lastW) + " 会往后推。" });
  else out.push({ c: c, yl: yl, lv: "ok", html: esc(lastW) + " 在 <b>" + esc(schMD(w36.d)) + "</b>，没有空档 👍" });
  return out;
}
/* 年度检查：「全部班」显示每个班；单一班级放在左边进度卡里。有提醒的话「假期 / 复习周」亮黄点 */
async function schYearCheck() {
  var box = $("schYear"); if (!box) return;
  var autos = schClassesList().filter(schIsAuto);
  var plans = await Promise.all(autos.map(function (c) { return schPlan(c.id); }));
  if (!$("schYear")) return;
  var out = [];
  autos.forEach(function (c, i) { out = out.concat(schYearItems(c, plans[i] || [])); });
  var warn = out.some(function (o) { return o.lv !== "ok"; }), btn = $("schRevBtn");
  if (btn) btn.classList.toggle("s2-dot", warn);
  box.innerHTML = SCH.tab === "all" && out.length ? '<div class="card sch-year"><h2>🔎 年度检查</h2>' + out.map(function (o) { var sh = o.short ? String(o.short).replace('<div class="s2-wsub">', " · ").replace("</div>", "") : o.html; return '<div class="sch-yr ' + o.lv + '">' + (o.lv === "ok" ? "✅" : o.lv === "warn" ? "🟡" : "🔴") + " <b>" + esc(o.c.name) + "</b>：" + sh + " " + (o.short ? tipI(o.html) : "") + "</div>"; }).join("") + "</div>" : "";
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
