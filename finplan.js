/* =================================================================
   finplan.js · 成品化日期（每年设定一次）+ 红点
   · 设定存在 app_settings 的 finishing_plan（只有老师读写）：
       { "2027": { "days": ["2027-03-27", ...], "bought": { "2027-03-27": "2027-03-10" } } }
   · 设定的日期 = 那一个「成品化周」；每个班在那个星期里自己上课的那天做成品化
     （星期六班 = 星期六，星期日班 = 隔天星期日）
   · 成品化日不占课程编号：按「开始成品化」只开课、开成品化，周次和上课日期都不动（setup3v.sql）
   · 红点：12 月起还没设定明年 / 1–11 月还没设定今年；成品化前 3 周提醒买零件，按「已经买好」才消失；
     当天提醒「今天是成品化日」
   ================================================================= */
var FP_KEY = "finishing_plan", FP_LEAD = 21;

async function fpLoad() {
  try {
    var r = await sb.from("app_settings").select("value").eq("key", FP_KEY).maybeSingle();
    if (!r.error && T) T.finPlan = (r.data && r.data.value) || {};
  } catch (e) {}
}
function fpPlan() { return (T && T.finPlan) || {}; }
function fpDate(s) { return new Date(String(s) + "T00:00:00Z"); }
function fpIso(d) { return d.toISOString().slice(0, 10); }
function fpAdd(s, n) { var d = fpDate(s); d.setUTCDate(d.getUTCDate() + n); return fpIso(d); }
function fpDiff(a, b) { return Math.round((fpDate(b) - fpDate(a)) / 86400000); }   // b - a（天）
// 默认：3、7、11 月最后一个星期六（跟带回家规则一样）
function fpDefaultDays(y) {
  return [3, 7, 11].map(function (m) {
    var d = new Date(Date.UTC(y, m, 0));   // 这个月最后一天
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));   // 往回找星期六
    // 第五个星期六不上课的话，往前一个（「最后一个会上课的星期六」，例如 2027 年 7 月是 7/24 不是 7/31）
    var cal = typeof schCal === "function" ? schCal() : null;
    // 也避开公共假期（「最后一个有上课的星期六」）：一直往前找到可以上课的那个
    var hol = ((cal && cal.holidays) || []).filter(function (h) { return h && h.off !== false; }).map(function (h) { return h.d; });
    // 第五周补课开着、这个月有公假 → 第五个星期六有上课，可以当成品化日
    for (var k = 0; k < 4 && (((!cal || cal.fifth_off !== false) && d.getUTCDate() >= 29 && !(typeof schFifthMakeup === "function" && schFifthMakeup(fpIso(d)))) || hol.indexOf(fpIso(d)) >= 0); k++) d.setUTCDate(d.getUTCDate() - 7);
    return fpIso(d);
  });
}
// level 不给 = 全部日期；给了 = 只要这个 Level 会做的（V8.9.11：某个日期可以只给某些 Level，例如 1 月那个只给 L1）
function fpDays(level) {
  var P = fpPlan(), out = [];
  Object.keys(P).forEach(function (y) { var e = P[y] || {}; (e.days || []).forEach(function (d) { if (!level || fpDayFor(e, d, level)) out.push(d); }); });
  return out.sort();
}
function fpDayFor(e, d, level) { var L = e && e.levels && e.levels[d]; return !L || !L.length || L.indexOf(level) >= 0; }
function fpDayLevels(d) { var e = fpPlan()[String(d).slice(0, 4)]; return (e && e.levels && e.levels[d]) || []; }
function fpBought(day) { var y = String(day).slice(0, 4), e = fpPlan()[y]; return !!(e && e.bought && e.bought[day]); }
// 这个班在「day 那个星期」上课的日期（星期一到星期日）
function fpClassDay(c, day) {
  var wd = weekdayOf(day), cw = c && c.date ? weekdayOf(c.date) : null;
  if (wd === null || cw === null) return day;
  return fpAdd(day, cw - wd);
}
// 某个班在某个日期是不是成品化日
function fpIsFinDayFor(c, date) {
  if (!c || c.demo || c.archived) return false;
  return fpDays(c.level).some(function (d) { return fpClassDay(c, d) === date; });
}

/* ---------- 红点项目（接进 teacherClassPending） ---------- */
function fpPending(cs) {
  if (!T || !T.finPlan) return [];
  var out = [], today = todayMYT(), y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), P = fpPlan();
  if (m === 12 && !P[y + 1]) out.push({ kind: "finset", cid: "", name: String(y + 1) + " 年", year: y + 1 });
  else if (m < 12 && !P[y]) out.push({ kind: "finset", cid: "", name: String(y) + " 年", year: y });
  fpDays().forEach(function (d) {
    var left = fpDiff(today, d);
    if (left >= 0 && left <= FP_LEAD && !fpBought(d)) out.push({ kind: "finbuy", cid: "", name: d, day: d, left: left });
  });
  (cs || []).forEach(function (c) {
    if (fpIsFinDayFor(c, today) && !(c.open && c.fin_day)) out.push({ kind: "finday", cid: c.id, name: c.name });
  });
  return out;
}
function fpPendingRow(x) {
  if (x.kind === "finset") return { title: "📦 设定成品化日期", desc: x.year + " 年的成品化周还没设定（默认 3、7、11 月最后一个星期六）", action: "fpSheet(" + x.year + ")", label: "去设定" };
  if (x.kind === "finbuy") return { title: "🛒 成品化要买零件", desc: x.day + "（" + (x.left ? "还有 " + x.left + " 天" : "就是今天") + "）· 买好了按「已经买好」，红点才会消失", action: "fpBuySheet(" + jsq(x.day) + ")", label: "处理" };
  if (x.kind === "finday") return { title: "📦 今天是成品化日", desc: "按「开始成品化」：不算课程周，下次照常上下一课", action: "openClass(" + jsq(x.cid) + ")", label: "开始成品化" };
  return null;
}

/* ---------- 设定成品化日期 ---------- */
function fpSheet(year) {
  var y = Number(year) || Number(todayMYT().slice(0, 4)), P = fpPlan(), cur = (P[y] && P[y].days) || fpDefaultDays(y), isNew = !P[y];
  var b = openSheet('<h2>📦 ' + y + ' 年成品化周</h2>'
    + '<div class="muted">每一个日期就是一个「成品化周」。每个班在那个星期里自己上课的那天做成品化（星期日班就是隔天）。</div>'
    + (isNew ? '<div class="nextbar t-warn" style="margin-top:8px"><div class="sp"><b>还没设定</b><div class="muted">下面先帮你填了默认的 3、7、11 月最后一个星期六，改好按「保存」才算数。</div></div></div>' : "")
    + '<div id="fpRows" class="fp-rows"></div>'
    + '<button class="btn ghost sm" type="button" id="fpAdd" style="margin-top:6px">＋ 加一个成品化周</button>'
    + '<div class="rules" style="margin-top:10px">成品化日<b>不占课程编号</b>：那天在班上按「📦 开始成品化」，课程编号不会往前跳，下一次照常上下一课。<br>成品化前 3 个星期会亮红点提醒你买零件。</div>'
    + '<div class="acts"><button class="btn" type="button" id="fpSave">保存</button><button class="btn ghost" type="button" onclick="closeSheets()">取消</button></div>', null, {});
  var rows = b.querySelector("#fpRows"), list = cur.slice(), lvs = JSON.parse(JSON.stringify((P[y] && P[y].levels) || {}));
  var ALL_LV = (typeof LEVELS !== "undefined" ? LEVELS : ["L1", "L2", "L3", "L4", "L5", "快车道"]);
  function paint() {
    rows.innerHTML = list.map(function (d, i) {
      var cal = typeof schCal === "function" ? schCal() : null, fifth = d && Number(d.slice(8, 10)) >= 29 && (!cal || cal.fifth_off !== false) && !(typeof schFifthMakeup === "function" && schFifthMakeup(d));
      var wd = weekdayOf(d), warn = d && d.slice(0, 4) !== String(y) ? "不是 " + y + " 年" : (wd !== null && wd !== 5 ? "不是星期六（星期" + WD[wd] + "）" : (fifth ? "这天是第五个星期六（平常不上课），成品化照样会做" : ""));
      return '<div class="fp-row"><span class="fp-n">' + "①②③④⑤⑥⑦⑧"[i] + '</span><input type="date" value="' + esc(d) + '" min="' + y + '-01-01" max="' + y + '-12-31" data-i="' + i + '" aria-label="成品化周 ' + (i + 1) + '">'
        + (warn ? '<small class="fp-warn">⚠ ' + esc(warn) + "</small>" : '<small class="muted">' + (d ? "星期" + WD[wd] : "") + "</small>")
        + '<button class="btn ghost sm" type="button" data-del="' + i + '" aria-label="删掉这个">✕</button>'
        + '<div class="fp-lv">' + (function () { var L = (d && lvs[d]) || []; return '<span class="muted">给：</span><button type="button" class="chip' + (!L.length ? " on" : "") + '" data-lvall="' + i + '">全部</button>' + ALL_LV.map(function (lv) { return '<button type="button" class="chip' + (L.indexOf(lv) >= 0 ? " on" : "") + '" data-lv="' + i + '|' + esc(lv) + '">' + esc(lv) + "</button>"; }).join(""); })() + "</div></div>";
    }).join("") || '<div class="muted">今年没有成品化周。</div>';
    rows.querySelectorAll("input[type=date]").forEach(function (inp) { inp.addEventListener("change", function () { var i = +inp.getAttribute("data-i"), old = list[i]; list[i] = inp.value; if (old && lvs[old]) { lvs[inp.value] = lvs[old]; delete lvs[old]; } paint(); }); });
    rows.querySelectorAll("[data-del]").forEach(function (btn) { btn.addEventListener("click", function () { list.splice(+btn.getAttribute("data-del"), 1); paint(); }); });
    rows.querySelectorAll("[data-lvall]").forEach(function (btn) { btn.addEventListener("click", function () { var d = list[+btn.getAttribute("data-lvall")]; if (d) delete lvs[d]; paint(); }); });
    rows.querySelectorAll("[data-lv]").forEach(function (btn) { btn.addEventListener("click", function () { var p = btn.getAttribute("data-lv").split("|"), d = list[+p[0]]; if (!d) { alertBox("先选日期"); return; } var L = (lvs[d] || []).slice(), k = L.indexOf(p[1]); if (k >= 0) L.splice(k, 1); else L.push(p[1]); if (L.length) lvs[d] = L; else delete lvs[d]; paint(); }); });
    b.querySelector("#fpAdd").disabled = list.length >= 8;
  }
  b.querySelector("#fpAdd").addEventListener("click", function () { list.push(""); paint(); });
  paint();
  var busy = false;
  b.querySelector("#fpSave").addEventListener("click", async function () {
    if (busy) return;
    var days = list.filter(Boolean);
    if (days.some(function (d) { return d.slice(0, 4) !== String(y); })) { alertBox("日期都要在 " + y + " 年里面。"); return; }
    if (days.length !== new Set(days).size) { alertBox("有两个一样的日期。"); return; }
    days.sort();
    busy = true;
    var plan = JSON.parse(JSON.stringify(fpPlan())), old = (plan[y] && plan[y].bought) || {}, bought = {};
    days.forEach(function (d) { if (old[d]) bought[d] = old[d]; });   // 日期没改的，「已经买好」留着
    var levels = {}; days.forEach(function (d) { if (lvs[d] && lvs[d].length) levels[d] = lvs[d]; });
    plan[y] = { days: days, bought: bought, levels: levels, set_at: todayMYT() };
    var ok = await fpSave(plan);
    busy = false;
    if (!ok) return;
    closeSheets(true); toast("📦 " + y + " 年成品化周存好了（" + days.length + " 个）"); route();
  });
}
async function fpSave(plan) {
  var epoch = SESSION_EPOCH;
  var r = await sb.from("app_settings").upsert({ key: FP_KEY, value: plan }, { onConflict: "key" });
  if (!sessionAlive(epoch)) return false;
  if (r.error) { alertBox("存不进去：" + friendlyDbError(r.error)); return false; }
  T.finPlan = plan;
  if (typeof schClear === "function") schClear();   // 成品化日期变了 → 周次重算
  if (location.hash === "#/t/sched" && typeof pageSchedule === "function") pageSchedule();
  if (typeof paintNav === "function" && typeof TEACHER_NAV !== "undefined") paintNav("t", TEACHER_NAV, navActive(), navDots());
  return true;
}
function fpBuySheet(day) {
  var left = fpDiff(todayMYT(), day);
  openSheet('<h2>🛒 成品化要用的零件</h2><div class="nextbar"><div class="sp"><b>成品化周：' + esc(day) + '</b><div class="muted">' + (left > 0 ? "还有 " + left + " 天" : left === 0 ? "就是今天" : "已经过了") + "</div></div></div>"
    + '<div class="muted" style="margin-top:8px">外壳、螺丝、热熔胶、魔术贴…成品化会用到的东西，记得趁这 3 个星期买好。零件库存页可以对照现在还有多少。</div>'
    + '<div class="acts"><button class="btn" type="button" onclick="fpMarkBought(' + jsq(day) + ')">✓ 已经买好</button><button class="btn ghost" type="button" onclick="closeSheets();go(\'#/t/inv\')">🧰 看零件库存</button></div>');
}
async function fpMarkBought(day) {
  var y = String(day).slice(0, 4), plan = JSON.parse(JSON.stringify(fpPlan()));
  if (!plan[y]) return;
  plan[y].bought = plan[y].bought || {}; plan[y].bought[day] = todayMYT();
  if (await fpSave(plan)) { closeSheets(true); toast("✓ 记下了：" + day + " 的零件买好了"); route(); }
}
// 设定页的卡片
function fpSettingsCard() {
  var y = Number(todayMYT().slice(0, 4)), P = fpPlan(), ys = [y, y + 1];
  return '<div class="card"><h2>📦 成品化周 ' + tipI("成品化日<b>不占课程编号</b>：那天按「📦 开始成品化」，周次不会往前跳，作品和周次不会错开。<br>每年 12 月起会提醒你设定明年；成品化前 3 个星期提醒你买零件。") + "</h2>"
    + ys.map(function (yy) {
      var e = P[yy];
      return '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><b>' + yy + " 年</b>" + (e ? (e.days || []).map(function (d) { return '<span class="pill' + (fpBought(d) ? " ok" : "") + '">' + esc(d.slice(5).replace("-", "/")) + (fpDayLevels(d).length ? " · 只给 " + esc(fpDayLevels(d).join("、")) : "") + (fpBought(d) ? " ✓买好" : "") + "</span>"; }).join("") || '<span class="muted">没有成品化周</span>' : '<span class="pill warn">还没设定</span>')
        + '<span class="sp"></span><button class="btn ghost sm" type="button" onclick="fpSheet(' + yy + ')">' + (e ? "修改" : "设定") + "</button></div>";
    }).join("") + "</div>";
}
// 开课视窗：今天是成品化日的话，主按钮换成「开始成品化」
function fpOpenClassHTML(c) {
  if (c.open && c.fin_day) return '<div class="okbox">📦 成品化中（不算课程周）· 上一堂是 ' + esc(c.week) + " · 下次照常上 " + esc(nextWeek(c.week)) + "</div>";
  if (!fpIsFinDayFor(c, todayMYT())) return "";
  return '<div class="nextbar t-ok fp-today"><div class="sp"><b>📦 今天是成品化日</b><div class="muted">按下面的「开始成品化」：学生可以在「带回家」挑作品，<b>不算课程周</b>，周次停在 ' + esc(c.week) + "，下次照常上 " + esc(nextWeek(c.week)) + "。这一堂课堂上不交 Code。</div></div>"
    + '<button class="btn green" type="button" onclick="startFinishing(' + jsq(c.id) + ')">📦 开始成品化</button></div>'
    + '<div class="muted" style="margin-top:6px">真的要照常上课（不做成品化）才用下面的「开始上课」。</div>';
}
async function startFinishing(id) {
  var c = findClass(id); if (!c) return;
  var epoch = SESSION_EPOCH;
  var r = await sb.rpc("start_finishing", { p_id: id, p_date: todayMYT(), p_time: nowHM() });
  if (!sessionAlive(epoch)) return;
  if (r.error) { alertBox(/start_finishing|function|schema cache/i.test(errText(r.error)) ? "还没跑 setup3v.sql（成品化日）。先去 Supabase 跑一次。" : friendlyDbError(r.error)); return; }
  closeSheets(); await refreshTeacher(true); toast("📦 开始成品化：" + c.name + "（不算课程周）");
}

(function () { var st = document.createElement("style"); st.textContent = ".fp-row{flex-wrap:wrap}.fp-lv{grid-column:1/-1;flex-basis:100%;display:flex!important;flex-direction:row!important;flex-wrap:wrap;gap:4px;align-items:center;margin:2px 0 8px 30px}.fp-lv .chip{font-size:12px;padding:3px 10px;white-space:nowrap;width:auto!important;min-width:0!important;writing-mode:horizontal-tb}"; document.head.appendChild(st); })();
