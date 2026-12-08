/* =====================================================================
   jump.js · A 组：链接与快捷跳转
   A12 底层：记住从哪里来、卷动位置；跳过去顶部有「← 返回」，按了回原处
   A01–A11：各个数字、名字、周次的捷径都经过 jumpTo()
   用到 index.html 的：ME, UI, STU, S, T, go, route, closeSheets, findClass, findStudent, studentText, toast, reduceMotion
   ===================================================================== */
var NAV = { stack: [], scroll: {}, from: null, after: null, top: false, who: null };

function navWho() { return ME ? (ME.role + ":" + (ME.student_id || ME.id || ME.email || "")) : null; }
function navReset() { NAV.stack = [location.hash]; NAV.scroll = {}; NAV.from = null; NAV.after = null; NAV.top = false; NAV.who = navWho(); }
function navCheckWho() { if (NAV.who !== navWho()) navReset(); }   // 登出 / 换账号：全部清掉，不留上一个人的东西
NAV.stack = [location.hash];

// 卷动位置（每一页各自记）
var NAV_ST = 0;
window.addEventListener("scroll", function () { clearTimeout(NAV_ST); var h = location.hash; NAV_ST = setTimeout(function () { if (location.hash === h) NAV.scroll[h] = window.scrollY; }, 120); }, { passive: true });

// 换页：判断是不是「返回」，是的话恢复卷动位置（index.html 的 route() 先跑，这里接着跑）
window.addEventListener("hashchange", function () {
  navCheckWho();
  var h = location.hash, st = NAV.stack;
  if (st.length >= 2 && st[st.length - 2] === h) {
    st.pop();
    if (NAV.from && NAV.from.hash === h) NAV.from = null;
    navRestore(NAV.scroll[h] || 0);
  } else {
    st.push(h); if (st.length > 40) st.shift();
    if (NAV.top) { NAV.top = false; window.scrollTo(0, 0); }
  }
  navRunAfter();
  navChip();
});
function navRestore(y) {
  if (!y) return;
  var t0 = Date.now();
  (function tryIt() {
    if (document.documentElement.scrollHeight >= y + window.innerHeight * 0.6 || Date.now() - t0 > 1800) { window.scrollTo(0, y); return; }
    requestAnimationFrame(tryIt);
  })();
}
// 跳过去之后要做的事（例如卷到某个学生）：页面可能晚一点才画好，最多等 2.5 秒
function navRunAfter() {
  var fn = NAV.after; if (!fn) return; NAV.after = null;
  var t0 = Date.now();
  (function tryIt() { var ok = false; try { ok = fn() !== false; } catch (e) { ok = true; } if (!ok && Date.now() - t0 < 2500) setTimeout(tryIt, 120); })();
}
function navLabel(h) {
  var m = {
    "#/t/classes": "课堂工作台", "#/t/code": "Code 检查", "#/t/tracker": "学生进度", "#/t/takehome": "带回家", "#/t/files": "教学资源", "#/t/students": "学生名单",
    "#/s/submit": studentText("今日", "Today"), "#/s/progress": studentText("成长", "Growth"), "#/s/files": studentText("资源", "Resources"), "#/s/code": studentText("我的 Code", "My Code"),
  };
  return m[h] || studentText("上一页", "previous page");
}
/* 主角：跳到 hash。setup() 先设好筛选；after() 画好后执行（回传 false = 还没画好，等一下再试） */
function jumpTo(hash, setup, opt) {
  navCheckWho();
  opt = opt || {};
  NAV.scroll[location.hash] = window.scrollY;
  NAV.from = { hash: location.hash, label: opt.label || navLabel(location.hash), scroll: window.scrollY, target: hash };
  if (typeof closeSheets === "function") closeSheets(true);
  if (setup) setup();
  NAV.after = opt.after || null;
  if (location.hash === hash) { route(); window.scrollTo(0, 0); navRunAfter(); navChip(); }
  else { NAV.top = true; go(hash); }
}
function jumpBack() {
  var f = NAV.from; if (!f) return;
  NAV.from = null;
  var st = NAV.stack;
  if (st.length >= 2 && st[st.length - 2] === f.hash) { NAV.scroll[f.hash] = f.scroll; history.back(); }
  else { go(f.hash); navRestore(f.scroll); }
}
function navChip() {
  var app = document.getElementById("app"); if (!app) return;
  var old = document.getElementById("navBack"), f = NAV.from;
  var want = f && f.target === location.hash && ME;
  if (!want) { if (old) old.remove(); return; }
  if (old && old.parentNode === app && app.firstChild === old) return;
  if (old) old.remove();
  var d = document.createElement("div");
  d.id = "navBack"; d.className = "navback";
  d.innerHTML = '<button class="btn ghost sm" type="button" onclick="jumpBack()">← ' + esc(studentText("返回「", "Back to “") + f.label + studentText("」", "”")) + "</button>";
  app.insertBefore(d, app.firstChild);
}
// 页面重画（自动刷新）后，把「← 返回」补回去
(function () {
  var app = document.getElementById("app");
  if (!app || !window.MutationObserver) return;
  new MutationObserver(function () { if (NAV.from && !document.getElementById("navBack")) navChip(); }).observe(app, { childList: true });
})();
function navFlash(el) {
  if (!el) return false;
  el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "center" });
  el.classList.remove("nav-flash"); void el.offsetWidth; el.classList.add("nav-flash");
  setTimeout(function () { el.classList.remove("nav-flash"); }, 1800);
  return true;
}

/* ================= 老师端 ================= */
// Code 检查：设好班 / 周 / 日期 / 只看待检查 / 现场或在家 / 某个学生
function navCode(o) {
  o = o || {};
  jumpTo("#/t/code", function () {
    var F = UI.code;
    F.cls = o.cls || ""; F.wk = o.wk || ""; F.date = o.date || ""; F.q = ""; F.task = "";
    F.todo = !!o.todo; F.src = o.src || ""; F.sid = o.sid || ""; F.picks = {}; F.open = {};
  });
}
// A01：工作台四张统计卡
function navMetric(cid, k) {
  var c = findClass(cid); if (!c) return;
  if (k === "help") { teacherHelpFocus(cid); return; }
  if (!c.date) { toast("这个班还没有上课日期", true); return; }
  navCode({ cls: cid, wk: c.week, date: c.date, todo: k === "pending", src: k === "people" ? "live" : "" });
}
// A02：点班名 → 设成工作台的班
function navCenter(cid) {
  if (location.hash !== "#/t/classes") { jumpTo("#/t/classes", function () { UI.centerClass = cid; }); return; }
  teacherCenterPick(cid);
  var el = document.querySelector(".tc-center"); if (el) navFlash(el);
}
// A04：学生资料的五个捷径
function navStuCode(sid) { var s = findStudent(sid); navCode({ cls: s && s.class_id || "", sid: sid }); }
function navStuTrack(sid, heat) {
  var s = findStudent(sid), c = s && findClass(s.class_id); if (!c) { toast("这个学生还没有班", true); return; }
  jumpTo("#/t/tracker", function () {
    UI.trackerCls = c.id; try { localStorage.setItem("iot_tracker_cls", c.id); } catch (e) {}
    UI.trackerTab = "progress"; UI.week = c.week || ""; UI.onlyTodo = false;
  }, { after: function () {
    if (heat) { var i = document.querySelector('.heat i[data-s="' + sid + '"]'); return i ? navFlash(i.closest("tr")) : false; }
    var f = document.querySelector('.fold[data-k="trk:' + sid + '"]'); if (!f) return false;
    if (!f.classList.contains("open")) { var fh = f.querySelector(".fh"); if (fh) fh.click(); }
    return navFlash(f);
  } });
}
function navStuReport(sid) {
  var s = findStudent(sid), c = s && findClass(s.class_id); if (!c) { toast("这个学生还没有班", true); return; }
  jumpTo("#/t/tracker", function () {
    UI.trackerCls = c.id; try { localStorage.setItem("iot_tracker_cls", c.id); } catch (e) {}
    UI.trackerTab = "report";
  }, { after: function () {
    if (typeof repMonthsOf !== "function" || !REP.at || !document.querySelector(".rp-row, .rp-row + *, .empty")) return false;   // 等月报资料载完、列表画好
    var months = repMonthsOf(c);
    if (!months.length) { toast("这个班还没有月报可以看"); return true; }
    var m = REP.month[c.id] || months[0];
    if (typeof repEligible === "function" && !repEligible(c, m).some(function (x) { return x.id === sid; })) { toast(s.name + " 在 " + m + " 没有上课，不用月报"); return true; }
    setTimeout(function () { if (location.hash === "#/t/tracker") repOpen(sid, m); }, 150); return true;
  } });
}
function navStuTake(sid) {
  var s = findStudent(sid), c = s && findClass(s.class_id); if (!c) { toast("这个学生还没有班", true); return; }
  jumpTo("#/t/takehome", function () { UI.th.cls = c.id; UI.th.sem = ""; UI.th.filter = ""; }, { after: function () { return navFlash(document.querySelector('[data-th-sid="' + sid + '"]')); } });
}
function navShortcutsHTML(sid) {
  return '<div class="navsc"><span class="muted">快捷：</span>'
    + '<button class="btn ghost sm" onclick="navStuCode(' + jsq(sid) + ')">💾 Code</button>'
    + '<button class="btn ghost sm" onclick="navStuTrack(' + jsq(sid) + ')">🙋 出席 / 完成度</button>'
    + '<button class="btn ghost sm" onclick="navStuTrack(' + jsq(sid) + ',true)">🗺 成长（全年）</button>'
    + '<button class="btn ghost sm" onclick="navStuReport(' + jsq(sid) + ')">📨 月报</button>'
    + '<button class="btn ghost sm" onclick="navStuTake(' + jsq(sid) + ')">📦 带回家</button></div>';
}
// A05：追踪表的待检查数字 → 只看那一周的待检查
function navPendingWeek(cid, wk) { navCode({ cls: cid, wk: wk, todo: true }); }
// A06：Code 检查每一堂 → 那周资料 / 完成度
function navWeekFiles(cid, wk) {
  jumpTo("#/t/files", function () { UI.filesTarget = "class:" + cid; UI.filesWeek = wk || ""; });
}
function navWeekTrack(cid, wk) {
  jumpTo("#/t/tracker", function () { UI.trackerCls = cid; try { localStorage.setItem("iot_tracker_cls", cid); } catch (e) {} UI.trackerTab = "progress"; UI.week = wk || ""; UI.onlyTodo = false; });
}
// Code 检查：显示「只看现场 / 只看某个学生」的标签，可以按 ✕ 拿掉
function navCodeChipsHTML() {
  var F = UI.code, out = [];
  if (F.src === "live") out.push(['src', "只看现场提交（不含在家交）"]);
  if (F.src === "home") out.push(['src', "只看在家交"]);
  if (F.sid) { var s = findStudent(F.sid); out.push(['sid', "只看：" + (s ? s.name : "这个学生")]); }
  if (!out.length) return "";
  return '<div class="navchips">' + out.map(function (x) { return '<button class="chip on" type="button" onclick="UI.code.' + x[0] + '=\'\';UI.code.picks={};pageCode()">' + esc(x[1]) + " ✕</button>"; }).join("") + "</div>";
}
// A08：带回家统计 → 筛选
function navThFilter(k) { UI.th.filter = UI.th.filter === k ? "" : k; pageTakehome(); }

/* ================= 学生端 ================= */
// A09：成长地图某一周 → 那周资料 / 我那周交的 Code
function navStuWeekFiles(w) { jumpTo("#/s/files", function () { STU.filesWeek = w; }); }
function navStuWeekCode(w, task) {
  jumpTo("#/s/code", function () { STU.libraryFilter = { week: w, scope: "subs" }; }, task ? { after: function () {
    if (typeof CL === "undefined" || !CL.lib || !document.querySelector(".clrow, .st-lib-panel")) return false;
    var x = (CL.lib.subs || []).filter(function (s) { return s.week === w && s.task === task; })[0];
    if (x) clOpenSub(x.id); else toast(studentText("找不到这份记录", "Record not found"));
    return true;
  } } : null);
}
// A10：今日页「已提交 / 已验收」→ 那份记录
function navMySub(task) {
  var w = ME && ME.class_week; if (!w) return;
  navStuWeekCode(w, task);
}
// A11：资料页的周次 → 那周的进度
function navStuWeekProgress(w) {
  jumpTo("#/s/progress", function () { STU.growthWeek = w; }, { after: function () {
    var d = document.getElementById("stGrowthDetail"); if (!d) return false;
    if (typeof growthSelect === "function") growthSelect(w);
    return navFlash(d);
  } });
}

/* ================= 样式 ================= */
(function () {
  var css = ".navback{margin:0 0 8px}.navback .btn{font-weight:800}"
    + ".nav-flash{animation:navflash 1.6s ease}@keyframes navflash{0%,100%{box-shadow:none}20%,60%{box-shadow:0 0 0 3px var(--accent,#0e7490)}}"
    + ".navsc{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0 2px}.navchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}"
    + ".tc-metrics>button{all:unset;box-sizing:border-box;cursor:pointer;display:block}.tc-metrics>button:focus-visible{outline:2px solid var(--accent,#0e7490);outline-offset:2px;border-radius:12px}.tc-metrics>button:hover b{text-decoration:underline}"
    + ".navlink{all:unset;cursor:pointer;color:inherit;font:inherit}.navlink:hover{text-decoration:underline}.navlink:focus-visible{outline:2px solid var(--accent,#0e7490);border-radius:4px}"
    + "button.pill{cursor:pointer;border:0;font:inherit}button.pill:hover{filter:brightness(.96)}button.pill.on{outline:2px solid currentColor}"
    + "@media (prefers-reduced-motion:reduce){.nav-flash{animation:none;outline:3px solid var(--accent,#0e7490)}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();
