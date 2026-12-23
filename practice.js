/* =====================================================================
   practice.js · 📝 语法练习（2026-12-21，setup_practice.sql）
   - 老师：课堂工作台「📝 开放语法练习（W5，n 题）」；互动 →「✏️ 语法练习」看全班结果、上传题库
   - 学生：今日页 / 挑战页的入口 → #/s/prac（程序填空，交了马上看对错 + 正确写法 + why）
   - ⚡：同一题只看第一次交，第一次就全对 +10 ⚡（数据库算，答案不送到学生网页）
   - 跟当堂问答完全分开（不同页面、不同题库、不同表）
   用到 index.html 的：sb, $, esc, jsq, toast, tipI, foldHTML, ask, alertBox, go, route, findClass, classesByNow,
   isDemoCls, todayMYT, weekNum, whoHTML, studentText, friendlyDbError, moreSeg, sessionAlive, SESSION_EPOCH, ME, T, LANG
   ===================================================================== */

(function () {
  if (document.getElementById("prCss")) return;
  var s = document.createElement("style"); s.id = "prCss";
  s.textContent = [
    ".pr-q{border:1px solid var(--line);border-radius:18px;padding:14px;margin-top:12px;background:var(--panel)}",
    ".pr-q .hd{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pr-q .hd b{font-size:16px}.pr-q .hd .sp{flex:1}",
    ".pr-q .task{margin:6px 0 10px;color:var(--ink2)}",
    ".pr-code{font-family:var(--mono);font-size:14px;line-height:2.1;white-space:pre-wrap;word-break:break-word;background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:10px 12px;overflow-x:auto;color:var(--ink)}",
    ".pr-code input.pr-in{display:inline-block;font-family:var(--mono);font-size:14px!important;line-height:1.5!important;height:1.75em!important;min-height:0!important;padding:0 6px!important;margin:0 2px;border:2px solid var(--accent)!important;border-radius:7px!important;background:var(--panel)!important;color:var(--ink);min-width:4ch;max-width:100%;box-sizing:content-box!important;vertical-align:baseline;box-shadow:none}",
    ".pr-code input.pr-in:focus{outline:none;box-shadow:0 0 0 3px var(--accent-soft)}",
    ".pr-code input.pr-in.ok{border-color:var(--ok)!important;background:var(--ok-soft)!important}.pr-code input.pr-in.bad{border-color:var(--bad)!important;background:var(--bad-soft)!important;text-decoration:line-through}",
    ".pr-ans{margin-top:10px}.pr-ans mark{background:#fde047;color:#1f2937;border-radius:4px;padding:0 3px;font-weight:700}",
    ".pr-why{margin-top:8px;padding:8px 12px;border-left:4px solid var(--accent);background:var(--accent-soft);border-radius:8px;color:var(--ink)}",
    ".pr-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap}",
    ".pr-fx{position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);font-size:44px;font-weight:900;color:#facc15;text-shadow:0 2px 12px rgba(0,0,0,.45);pointer-events:none;z-index:9999;animation:prUp 1.3s ease-out forwards}",
    "@keyframes prUp{0%{opacity:0;transform:translate(-50%,-30%) scale(.7)}20%{opacity:1;transform:translate(-50%,-50%) scale(1.1)}100%{opacity:0;transform:translate(-50%,-120%) scale(1)}}",
    "@media (prefers-reduced-motion:reduce){.pr-fx{animation:none;opacity:0}}",
    ".pr-tbl{width:100%;border-collapse:collapse;font-size:14px}.pr-tbl th,.pr-tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:center}.pr-tbl td:first-child,.pr-tbl th:first-child{text-align:left}",
    ".pr-low{color:var(--bad);font-weight:700}",
    ".pr-ban{cursor:pointer}"
  ].join("\n");
  document.head.appendChild(s);
})();

var PR = { data: null, cid: "", week: "", view: null, timer: null };

function prT(zh, en) { return typeof studentText === "function" ? studentText(zh, en) : zh; }
function prItemsLabel(n) { return n + " 题"; }

/* ---------- 代码：____ 变输入框；⟦答案⟧ 变黄色 ---------- */
function prCodeInputs(studentCode, qkey, vals, marks, lock) {
  var parts = String(studentCode || "").split("____"), h = "";
  parts.forEach(function (p, i) {
    h += esc(p);
    if (i < parts.length - 1) {
      var v = (vals && vals[i] != null) ? String(vals[i]) : "", m = marks && marks[i];
      h += '<input class="pr-in' + (m === true ? " ok" : m === false ? " bad" : "") + '" data-q="' + esc(qkey) + '" data-i="' + i + '" value="' + esc(v) + '"'
        + ' autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="width:' + Math.max(4, v.length + 1) + 'ch"'
        + (lock ? " readonly" : ' oninput="prGrow(this)" onkeydown="prKey(event,this)"') + ' aria-label="' + esc(prT("第 " + (i + 1) + " 个空格", "Blank " + (i + 1))) + '">';
    }
  });
  return '<div class="pr-code">' + h + "</div>";
}
function prCodeAnswer(code) {
  return '<div class="pr-code pr-ans">' + String(code || "").split(/(⟦[^⟧]*⟧)/).map(function (p) {
    var m = /^⟦([^⟧]*)⟧$/.exec(p); return m ? "<mark>" + esc(m[1]) + "</mark>" : esc(p);
  }).join("") + "</div>";
}
function prGrow(el) { el.style.width = Math.max(4, el.value.length + 1) + "ch"; }
function prKey(e, el) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  var all = Array.prototype.slice.call(document.querySelectorAll('.pr-in[data-q="' + el.dataset.q + '"]:not([readonly])')), k = all.indexOf(el);
  if (k >= 0 && k < all.length - 1) all[k + 1].focus();
  else { var b = document.getElementById("prGo_" + el.dataset.q); if (b) b.click(); }
}

/* =====================================================================
   学生
   ===================================================================== */
async function prLoad() {
  var r;
  try { r = await sb.rpc("my_practice"); } catch (e) { r = { error: e }; }
  if (r.error || !r.data || !r.data.ok) return null;
  PR.data = r.data;
  return r.data;
}
function prTodo(w) { return (w.items || []).filter(function (it) { return !it.tries; }).length; }

// 入口卡：今日页（只在有还没做的题时出现）、挑战页（有开过的周就出现）
async function refreshPracBanner(where) {
  clearTimeout(PR.timer);
  var el = $("pracBanner");
  if (!el || !ME || ME.role !== "student") return;
  var epoch = typeof SESSION_EPOCH !== "undefined" ? SESSION_EPOCH : 0;
  var d = await prLoad();
  if ($("pracBanner")!==el || (typeof sessionAlive === "function" && !sessionAlive(epoch))) return;
  var ws = (d && d.weeks) || [], todo = 0, todoW = [];
  ws.forEach(function (w) { var n = prTodo(w); if (n) { todo += n; todoW.push(w.week); } });
  if(el.closest("#v861Page")){
    var detail=!d?v861Text("暂时无法载入","Status unavailable"):!ws.length?v861Text("老师尚未开放","Not open yet"):todo?v861Text("还有 "+todo+" 题没做",todo+" to do"):v861Text("已完成 · 可以再练","Done · practise again");
    el.innerHTML=v861ActivityHTML("prac","practice",v861Text("语法练习","Syntax practice"),detail,!d||!ws.length?"idle":todo?"open":"done");
  } else if (!ws.length || (where !== "chal" && !todo)) el.innerHTML = "";
  else el.innerHTML = '<div class="card qbanner pr-ban" role="button" tabindex="0" onclick="go(\'#/s/prac\')" onkeydown="if(event.key===\'Enter\')go(\'#/s/prac\')"><span class="ic">✏️</span><div class="sp"><b>'
    + esc(prT("语法练习", "Syntax practice")) + '</b><div class="muted">'
    + esc(todo ? prT(todoW.join("、") + " 还有 " + todo + " 题没做", todo + " to do · " + todoW.join(", ")) : prT("都做过了 ✓ 可以再练", "All done ✓ practise again any time"))
    + "</div></div><span>›</span></div>";
  if (where !== "chal") PR.timer = setTimeout(function () { if (location.hash === "#/s/submit") refreshPracBanner(); }, 15000);
}

async function stuPrac() {
  var app = $("app"), epoch = typeof SESSION_EPOCH !== "undefined" ? SESSION_EPOCH : 0;
  app.innerHTML = whoHTML() + '<div class="row" style="gap:8px;align-items:center"><h1>✏️ ' + esc(prT("语法练习", "Syntax practice")) + "</h1>"
    + tipI(esc(prT("把 ____ 填好按「交这一题」，马上看对错和正确写法。每一题只看第一次交：第一次就全对 +10 ⚡；之后可以一直再练，但没有 ⚡。大小写要对，空格不管。",
      "Fill every ____ and submit to see the right answer at once. Only your FIRST try counts: all correct first time = +10 ⚡. You can practise again after that, without ⚡. Case matters, spaces don't.")))
    + '</div><div id="prMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  var d = await prLoad();
  if ((typeof sessionAlive === "function" && !sessionAlive(epoch)) || location.hash.indexOf("#/s/prac") !== 0) return;
  var el = $("prMain"); if (!el) return;
  if (!d) { el.innerHTML = '<div class="card"><div class="err">' + esc(prT("读不到语法练习，等一下再试。", "Couldn't load. Try again later.")) + "</div></div>"; return; }
  var ws = d.weeks || [];
  if (!ws.length) { el.innerHTML = '<div class="card"><div class="empty">' + esc(prT("老师还没开放语法练习。", "No syntax practice is open yet.")) + "</div></div>"; return; }
  var want = (location.hash.split("/")[3] || "");
  var first = ws.filter(function (w) { return w.week === want; })[0] || ws.filter(function (w) { return prTodo(w); })[0] || ws[0];
  var rest = ws.filter(function (w) { return w !== first; });
  el.innerHTML = prWeekHTML(first, true)
    + (rest.length ? foldHTML("prac_old", false, "📚 " + esc(prT("其他周", "Other weeks")) + " <small class=\"muted\">" + rest.length + "</small>", rest.map(function (w) { return prWeekHTML(w, false); }).join("")) : "");
}
function prWeekHTML(w, big) {
  var its = w.items || [], firstOk = its.filter(function (it) { return it.first_ok; }).length, todo = prTodo(w);
  return '<section class="card" id="prW_' + esc(w.week) + '" style="margin-top:10px"><div class="row" style="gap:8px;align-items:center"><span class="pill">' + esc(w.week) + "</span>"
    + "<b>" + esc(its.map(function (it) { return it.title; }).join("、")) + "</b>"
    + '<span class="sp" style="flex:1"></span>'
    + (todo ? '<span class="pill warn">' + esc(prT(todo + " 题没做", todo + " to do")) + "</span>" : '<span class="pill ok">⚡ ' + firstOk + " / " + its.length + "</span>")
    + "</div>" + its.map(function (it) { return prItemHTML(w.week, it); }).join("") + "</section>";
}
function prItemHTML(week, it) {
  var key = week + "_" + it.no, done = !!it.tries, last = it.last || {};
  var badge = !done ? '<span class="pill">' + esc(prT("还没交", "Not tried")) + "</span>"
    : it.first_ok ? '<span class="pill ok">⚡ +10 ' + esc(prT("一次就对", "first try")) + "</span>"
    : it.ever_ok ? '<span class="pill ok">✓ ' + esc(prT("练对了（没有 ⚡）", "Got it (no ⚡)")) + "</span>"
    : '<span class="pill warn">✗ ' + esc(prT("再练练", "Keep practising")) + "</span>";
  var h = '<div class="pr-q" id="prQ_' + esc(key) + '"><div class="hd"><b>' + it.no + ". " + esc(it.title || "") + '</b><span class="sp"></span>' + badge + "</div>"
    + '<div class="task">' + esc(it.task || "") + "</div>";
  if (done && !PR["again_" + key]) {
    h += prCodeInputs(it.student_code, key, last.answers, last.marks, true)
      + '<div class="muted" style="margin-top:10px">' + esc(prT("正确写法", "Correct code")) + "</div>" + prCodeAnswer(it.code)
      + (it.why ? '<div class="pr-why">💡 ' + esc(it.why) + "</div>" : "")
      + '<div class="pr-acts"><button class="btn ghost sm" onclick="prAgain(' + jsq(key) + ')">🔁 ' + esc(prT("再练一次（没有 ⚡）", "Practise again (no ⚡)")) + "</button></div>";
  } else {
    h += prCodeInputs(it.student_code, key, null, null, false)
      + '<div class="pr-acts">' + (done ? '<span class="muted" style="align-self:center">' + esc(prT("练习，不算 ⚡", "Practice — no ⚡")) + "</span>" : "")
      + '<button class="btn" id="prGo_' + esc(key) + '" onclick="prSubmit(' + jsq(week) + "," + it.no + ')">' + esc(prT("交这一题", "Submit")) + "</button></div>";
  }
  return h + "</div>";
}
function prFind(week, no) {
  var w = ((PR.data && PR.data.weeks) || []).filter(function (x) { return x.week === week; })[0];
  return w ? (w.items || []).filter(function (x) { return x.no === no; })[0] : null;
}
function prAgain(key) {
  PR["again_" + key] = true;
  var p = key.split("_"), it = prFind(p[0], Number(p[1])), box = $("prQ_" + key);
  if (it && box) { box.outerHTML = prItemHTML(p[0], it); var f = document.querySelector('.pr-in[data-q="' + key + '"]'); if (f) f.focus(); }
}
async function prSubmit(week, no) {
  var key = week + "_" + no, ins = Array.prototype.slice.call(document.querySelectorAll('.pr-in[data-q="' + key + '"]'));
  var vals = ins.map(function (x) { return x.value; });
  if (vals.some(function (v) { return !String(v).trim(); })) {
    if (!(await ask({ title: prT("还有空格没填", "Some blanks are empty"), text: prT("空着交会算错，而且只有第一次交才有 ⚡。确定要交吗？", "Empty blanks count as wrong, and only your first try earns ⚡. Submit anyway?"), yes: prT("交", "Submit") }))) return;
  }
  var btn = $("prGo_" + key); if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
  var r;
  try { r = await sb.rpc("practice_submit", { p_week: week, p_no: no, p_answers: vals }); } catch (e) { r = { error: e }; }
  var j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (!j || !j.ok) { if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); } toast((j && j.error) || prT("交不出去", "Couldn't submit"), true); return; }
  var it = prFind(week, no);
  if (it) {
    it.tries = (it.tries || 0) + 1;
    if (j.first) it.first_ok = !!j.correct;
    if (j.correct) it.ever_ok = true;
    it.last = { answers: vals, marks: j.marks, ok: j.correct };
    it.code = j.code; it.answers = j.answers; it.why = j.why;
  }
  delete PR["again_" + key];
  var wobj = ((PR.data && PR.data.weeks) || []).filter(function (x) { return x.week === week; })[0], sec = $("prW_" + week);
  if (sec && wobj) sec.outerHTML = prWeekHTML(wobj, true);
  // V8.9.4 弹弹：答对弹一下、答错抖一抖
  var qel = document.querySelector('.pr-in[data-q="' + key + '"]'); qel = qel && qel.closest(".pr-q");
  if (window.SPRING && qel) SPRING.judge(qel, !!j.correct);
  if (j.bones > 0) { prFx("+" + j.bones + " ⚡"); toast("🎉 " + prT("一次就对！+" + j.bones + " ⚡", "First try! +" + j.bones + " ⚡")); }
  else if (j.correct) toast("✓ " + prT("对了", "Correct"));
  else toast(prT("有空格不对，看看正确写法", "Some blanks are wrong — check the correct code"), true);
}
function prFx(text) {
  var d = document.createElement("div"); d.className = "pr-fx"; d.textContent = text; document.body.appendChild(d);
  setTimeout(function () { d.remove(); }, 1400);
}

/* =====================================================================
   老师
   ===================================================================== */
async function pracTeacherLoad() {
  if (!T) return;
  try {
    var r = await Promise.all([sb.rpc("practice_bank_list"), sb.from("practice_open").select("class_id,week")]);
    var bank = {}, open = {};
    if (!r[0].error) (r[0].data || []).forEach(function (x) { bank[x.level + "|" + x.week] = x.n; });
    if (!r[1].error) (r[1].data || []).forEach(function (x) { open[x.class_id + "|" + x.week] = true; });
    T.pracBank = bank; T.pracOpen = open; T.pracReady = !r[0].error;
  } catch (e) {}
}
function pracN(level, week) { return (T && T.pracBank || {})[level + "|" + week] || 0; }
function pracAuto(c, wk) { var d = String((c && c.sessions || {})[wk] || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < todayMYT(); }
function pracIsOpen(c, wk) { return !!(T && T.pracOpen || {})[c.id + "|" + wk]; }

// 课堂工作台按钮
function pracBtnHTML(c) {
  if (!c || (typeof isDemoCls === "function" && isDemoCls(c))) return "";
  var wk = c.week, n = pracN(c.level, wk); if (!n) return "";
  if (pracIsOpen(c, wk)) return '<button class="btn ghost" onclick="pracToggle(' + jsq(c.id) + "," + jsq(wk) + ',false)" title="学生在「今日」页最上面看得到入口；按一下收回">✅ 语法练习开着（' + esc(wk) + "）· 收回</button>";
  if (pracAuto(c, wk)) return '<span class="tc-status" title="上课日期已经过了，学生自动看得到"><span></span>✅ ' + esc(wk) + " 语法练习已自动开放</span>";
  return '<button class="btn" onclick="pracToggle(' + jsq(c.id) + "," + jsq(wk) + ',true)" title="语法讲完再按：这一周全部题一次开放；开了就一直开着">📝 开放语法练习（' + esc(wk) + "，" + n + " 题）</button>";
}
async function pracToggle(cid, wk, on) {
  var c = findClass(cid);
  if (!on && !(await ask({ title: "收回语法练习？", text: (c ? c.name + " " : "") + wk + "：学生暂时看不到这一周的语法练习（已经交的纪录和 ⚡ 不会删）。\n上课隔天还是会自动开放。", yes: "收回" }))) return;
  var r;
  try { r = await sb.rpc("practice_open_set", { p_class: cid, p_week: wk, p_on: !!on }); } catch (e) { r = { error: e }; }
  var j = r.error ? { ok: false, error: /practice_open_set|function/.test((r.error && r.error.message) || "") ? "还没跑 setup_practice.sql" : friendlyDbError(r.error) } : r.data;
  if (!j || !j.ok) { toast((j && j.error) || "不成功", true); return; }
  T.pracOpen = T.pracOpen || {};
  if (on) T.pracOpen[cid + "|" + wk] = true; else delete T.pracOpen[cid + "|" + wk];
  toast(on ? "📝 " + (c ? c.name + " " : "") + wk + " 语法练习开放了（" + j.n + " 题）" : "收回了");
  if (location.hash === "#/t/prac") pagePrac(); else route();
}

// 🎮 互动 → ✏️ 语法练习
function pracClasses() { return classesByNow().filter(function (c) { return !c.archived && !isDemoCls(c) && Object.keys((T && T.pracBank) || {}).some(function (k) { return k.indexOf(c.level + "|") === 0; }); }); }
function pracWeeksOf(level) { return Object.keys((T && T.pracBank) || {}).filter(function (k) { return k.indexOf(level + "|") === 0; }).map(function (k) { return k.split("|")[1]; }).sort(function (a, b) { return weekNum(a) - weekNum(b); }); }
async function pagePrac() {
  var app = $("app");
  if (!T.pracBank) await pracTeacherLoad();
  var ip = infoPairSafe("老师在课堂工作台按「📝 开放语法练习」→ 这一周全部题一次开放给全班；上课隔天自动开放（缺课的在家补做）。<br>学生只看第一次交：第一次就全对 +10 ⚡。<br>这里看谁做了、每题第一次答对率（< 50% 标红）、常见错答。");
  var h = moreSeg("prac") + '<div class="row" style="margin-top:6px"><h1>✏️ 语法练习</h1>' + ip.btn + "</div>" + ip.box;
  if (T.pracReady === false) { app.innerHTML = h + '<div class="card"><div class="err">还没跑 setup_practice.sql。</div></div>'; return; }
  var list = pracClasses();
  if (!list.length) { app.innerHTML = h + '<div class="card"><div class="empty">没有班的 Level 有语法练习题库（L1 没有）。</div></div>' + pracBankBox(); return; }
  if (!PR.cid || !list.some(function (c) { return c.id === PR.cid; })) PR.cid = list[0].id;
  var c = findClass(PR.cid), weeks = pracWeeksOf(c.level);
  if (!PR.week || weeks.indexOf(PR.week) < 0) PR.week = weeks.indexOf(c.week) >= 0 ? c.week : (weeks.filter(function (w) { return weekNum(w) <= weekNum(c.week); }).pop() || weeks[0]);
  h += '<div class="chips" style="margin:8px 0">' + list.map(function (x) { return '<button class="chip' + (x.id === PR.cid ? " on" : "") + '" onclick="PR.cid=' + jsq(x.id) + ';PR.week=\'\';pagePrac()">' + esc(x.name) + "<small>" + esc(x.level + " · " + x.week) + "</small></button>"; }).join("") + "</div>";
  h += '<div class="chips" style="margin:0 0 8px">' + weeks.map(function (w) { return '<button class="chip' + (w === PR.week ? " on" : "") + '" onclick="PR.week=' + jsq(w) + ';pagePrac()">' + esc(w) + "<small>" + pracN(c.level, w) + " 题" + (pracIsOpen(c, w) || pracAuto(c, w) ? " · 开" : "") + "</small></button>"; }).join("") + "</div>";
  h += '<div id="prTMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>' + pracBankBox();
  app.innerHTML = h;
  var r;
  try { r = await sb.rpc("practice_class_view", { p_class: PR.cid, p_week: PR.week }); } catch (e) { r = { error: e }; }
  if (location.hash !== "#/t/prac" || !$("prTMain")) return;
  if (r.error || !r.data || !r.data.ok) { $("prTMain").innerHTML = '<div class="card"><div class="err">' + esc(r.error ? friendlyDbError(r.error) : "读不到") + "</div></div>"; return; }
  PR.view = r.data;
  $("prTMain").innerHTML = pracViewHTML(c, PR.week, r.data);
}
function infoPairSafe(html) { return typeof infoPair === "function" ? infoPair(html) : { btn: tipI(html), box: "" }; }
function pracViewHTML(c, wk, v) {
  var items = v.items || [], studs = v.students || [], runs = v.runs || [];
  var by = {}; runs.forEach(function (r) { var k = r.sid + "|" + r.no; (by[k] = by[k] || []).push(r); });
  var openTxt = v.opened ? '<span class="pill ok">开着</span>' : v.visible ? '<span class="pill ok">已自动开放</span>' : '<span class="pill">还没开放</span>';
  var btn = v.opened ? '<button class="btn ghost sm" onclick="pracToggle(' + jsq(c.id) + "," + jsq(wk) + ',false)">收回</button>'
    : v.visible ? "" : '<button class="btn sm" onclick="pracToggle(' + jsq(c.id) + "," + jsq(wk) + ',true)">📝 开放（' + items.length + " 题）</button>";
  var h = '<div class="card"><div class="row" style="gap:8px;align-items:center"><h2 style="margin:0">' + esc(c.name + " · " + wk) + "</h2>" + openTxt + '<span style="flex:1"></span>' + btn
    + '<button class="btn ghost sm" onclick="pagePrac()">↻ 刷新</button></div>';
  // 每题：第一次答对率 + 常见错答
  h += '<div style="margin-top:10px">' + items.map(function (it, i) {
    var no = i + 1, firsts = runs.filter(function (r) { return r.no === no && r.first; }), ok = firsts.filter(function (r) { return r.ok; }).length;
    var rate = firsts.length ? Math.round(ok / firsts.length * 100) : null;
    var wrong = {};
    firsts.forEach(function (r) { (r.marks || []).forEach(function (m, k) { if (m === false) { var key = "空格 " + (k + 1) + "：「" + String((r.answers || [])[k] || "").trim() + "」"; wrong[key] = (wrong[key] || 0) + 1; } }); });
    var top = Object.keys(wrong).sort(function (a, b) { return wrong[b] - wrong[a]; }).slice(0, 3);
    return '<div class="file" style="margin-top:6px"><span class="fi">' + no + '</span><div class="sp"><div class="fn">' + esc(it.title || "") + " "
      + tipI(esc(it.task || "") + "<br><code>" + esc(it.code || "") + "</code><br>答案：" + esc((it.answers || []).join(" ／ ")) + "<br>💡 " + esc(it.why || "")) + "</div>"
      + '<div class="muted">第一次答对 ' + (rate == null ? "—" : '<span class="' + (rate < 50 ? "pr-low" : "") + '">' + ok + " / " + firsts.length + "（" + rate + "%）</span>")
      + (top.length ? " · 常错：" + top.map(function (k) { return esc(k) + " ×" + wrong[k]; }).join("、") : "") + "</div></div></div>";
  }).join("") + "</div>";
  // 每个人
  h += '<div style="overflow-x:auto;margin-top:12px"><table class="pr-tbl"><tr><th>学生</th>' + items.map(function (it, i) { return "<th>" + (i + 1) + "</th>"; }).join("") + "<th>⚡</th></tr>"
    + studs.map(function (s) {
      var bones = 0;
      return "<tr><td>" + esc(s.name) + "</td>" + items.map(function (it, i) {
        var rs = by[s.id + "|" + (i + 1)] || [], f = rs.filter(function (r) { return r.first; })[0], ever = rs.some(function (r) { return r.ok; });
        if (f && f.ok) bones += 10;
        var t = !rs.length ? '<span class="muted">–</span>' : f && f.ok ? "✅" : ever ? '<span title="第一次错，之后练对">◐</span>' : "❌";
        return '<td title="' + esc(rs.length ? "交了 " + rs.length + " 次" : "还没做") + '">' + t + "</td>";
      }).join("") + "<td>" + (bones ? "+" + bones : "") + "</td></tr>";
    }).join("") + "</table></div>"
    + '<div class="muted" style="margin-top:6px">✅ 第一次就对（+10 ⚡）　◐ 第一次错、后来练对　❌ 还没对　– 没做</div></div>';
  return h;
}
function pracBankBox() {
  var ks = Object.keys((T && T.pracBank) || {}), lv = {};
  ks.forEach(function (k) { var p = k.split("|"); lv[p[0]] = lv[p[0]] || { w: 0, n: 0 }; lv[p[0]].w++; lv[p[0]].n += T.pracBank[k]; });
  var sum = Object.keys(lv).map(function (l) { return l + "：" + lv[l].w + " 周 " + lv[l].n + " 题"; }).join("　") || "还没有题库";
  return foldHTML("prac_bank", false, "📦 语法练习题库 <small class=\"muted\">" + esc(sum) + "</small>",
    '<div class="file"><span class="fi">📤</span><div class="sp"><div class="fn">上传 Lx_Wxx_语法练习.json ' + tipI("可以一次选很多个。同一个 Level、同一周再传 = 整份换掉（学生的作答纪录不会删；题目顺序改了，旧纪录会对到新的同号题）。") + '</div>'
    + '<input type="file" id="prUp" accept=".json,application/json" multiple style="margin-top:6px"></div><button class="btn ghost sm" onclick="pracImport()">📤 上传</button></div>');
}
async function pracImport() {
  var fs = ($("prUp") && $("prUp").files) || [];
  if (!fs.length) { alertBox("先选 json 文件"); return; }
  var ok = [], bad = [];
  for (var i = 0; i < fs.length; i++) {
    var f = fs[i], j;
    try { j = JSON.parse(await f.text()); } catch (e) { bad.push(f.name + "：不是 JSON"); continue; }
    var r;
    try { r = await sb.rpc("practice_bank_import", { p_file: j }); } catch (e) { r = { error: e }; }
    var d = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    if (d && d.ok) ok.push(d.level + " " + d.week + "（" + d.n + " 题）"); else bad.push(f.name + "：" + ((d && d.error) || "不成功"));
  }
  await pracTeacherLoad();
  alertBox((ok.length ? "✅ 上传好了：" + ok.join("、") : "") + (bad.length ? (ok.length ? "\n\n" : "") + "❌ 没上传：\n" + bad.join("\n") : ""));
  pagePrac();
}
