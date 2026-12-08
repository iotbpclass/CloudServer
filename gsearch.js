/* =================================================================
   gsearch.js · C01 老师全局搜索（Ctrl / ⌘ + K，或顶栏的 🔍）
   只搜老师账号已经载入的资料（学生、班、周次、课程主题、文件），
   点结果用 jump.js 的 jumpTo 跳过去，所以左上角会有「← 返回」。
   ================================================================= */
var GS = { sel: 0, items: [] };
var GS_MAX = 8;

function gsNorm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }
function gsMark(text, q) {
  var t = String(text || ""), i = q ? t.toLowerCase().indexOf(q) : -1;
  if (i < 0) return esc(t);
  return esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length));
}
function gsOpen() {
  if (!ME || ME.role !== "teacher" || !T) { if (ME && ME.role === "student") toast(studentText("搜索只给老师用", "Search is for teachers")); return; }
  var old = $("gsIn"); if (old) { old.focus(); old.select(); return; }
  var b = openSheet('<div class="gs" id="gsBox"><div class="gs-in"><span class="ui-glyph" data-ui-icon="search" aria-hidden="true"></span><input id="gsIn" type="search" data-nodirty autocomplete="off" spellcheck="false" placeholder="搜学生、班、W3、课程主题、文件名…" aria-label="全局搜索" aria-controls="gsList" aria-autocomplete="list"></div>'
    + '<div id="gsList" class="gs-list" role="listbox" aria-label="搜索结果"></div><div class="gs-foot muted"><span><kbd>↑</kbd><kbd>↓</kbd> 选</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关</span><span class="sp"></span><span>只搜这个老师账号看得到的资料</span></div></div>', null, { wide: true });
  b.querySelector(".sheet").classList.add("gs-sheet");
  var inp = b.querySelector("#gsIn");
  inp.addEventListener("input", function () { gsRun(inp.value); });
  inp.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); gsMove(e.key === "ArrowDown" ? 1 : -1); }
    else if (e.key === "Enter") { e.preventDefault(); gsPick(GS.sel); }
  });
  gsRun("");
  setTimeout(function () { inp.focus(); }, 30);
}
function gsMove(d) {
  if (!GS.items.length) return;
  GS.sel = (GS.sel + d + GS.items.length) % GS.items.length;
  document.querySelectorAll("#gsList .gs-it").forEach(function (el, i) { el.classList.toggle("on", i === GS.sel); el.setAttribute("aria-selected", String(i === GS.sel)); if (i === GS.sel) el.scrollIntoView({ block: "nearest" }); });
}
function gsPick(i) { var it = GS.items[i]; if (!it) return; closeSheets(true); it.go(); }

// 「W3」「w 3」「3」「第3周」都当成周次
function gsWeekOf(q) { var m = /^(?:w|第)?\s*(\d{1,2})\s*周?$/.exec(q); if (!m) return ""; var n = parseInt(m[1], 10); return n >= 1 && n <= 36 ? "W" + n : ""; }

function gsRun(raw) {
  var q = gsNorm(raw), el = $("gsList"); if (!el) return;
  var groups = [], all = [];
  function add(title, list, more) { if (list.length) groups.push({ title: title, list: list.slice(0, GS_MAX), more: list.length - GS_MAX }); }
  if (!q) {
    GS.items = []; GS.sel = 0;
    el.innerHTML = '<div class="gs-hint">试试打：<button type="button" onclick="gsTry(\'W3\')">W3</button><button type="button" onclick="gsTry(\'' + esc((T.students[0] || { name: "Amy" }).name) + '\')">学生名字</button><button type="button" onclick="gsTry(\'.ino\')">.ino</button><button type="button" onclick="gsTry(\'L2\')">L2</button><div class="muted" style="margin-top:8px">会找：学生（名字、年级、学校）、班（名字、Code、Level）、周次、课程主题、已发布的文件。</div></div>';
    return;
  }
  var act = T.classes.filter(function (c) { return !c.demo; });
  // 学生
  add("👤 学生", T.students.filter(function (s) { return [s.name, s.grade, s.school].some(function (x) { return gsNorm(x).indexOf(q) >= 0; }); })
    .sort(function (a, b) { var x = gsNorm(a.name).indexOf(q) === 0 ? 0 : 1, y = gsNorm(b.name).indexOf(q) === 0 ? 0 : 1; return x - y || String(a.name).localeCompare(String(b.name)); })
    .map(function (s) {
      var c = findClass(s.class_id);
      return { html: "<b>" + gsMark(s.name, q) + '</b><span class="lvl">' + esc(s.level) + '</span><small class="muted">' + esc(c ? c.name : "⚠ 还没绑班") + (s.left_at ? " · 已离开" : "") + ([s.grade, s.school].filter(Boolean).length ? " · " + gsMark([s.grade, s.school].filter(Boolean).join(" · "), q) : "") + "</small>", hint: "打开资料", go: function () { gsGoStudent(s.id); } };
    }));
  // 班
  add("🏫 班", T.classes.filter(function (c) { return [c.name, c.code, c.level].some(function (x) { return gsNorm(x).indexOf(q) >= 0; }); }).map(function (c) {
    return { html: "<b>" + gsMark(c.name, q) + '</b><span class="lvl">' + esc(c.level) + '</span><small class="muted">Code ' + gsMark(c.code, q) + " · " + studentsOf(c).length + " 人 · 现在 " + esc(c.week || "—") + (c.archived ? " · 已归档" : "") + (c.demo ? " · 体验班" : "") + "</small>", hint: c.archived || c.demo ? "看名单" : "去工作台", go: function () { gsGoClass(c.id); } };
  }));
  // 周次
  var w = gsWeekOf(q);
  if (w) add("📅 " + w, act.filter(function (c) { return !c.archived; }).map(function (c) {
    var d = (c.sessions || {})[w];
    return { html: "<b>" + esc(w) + " · " + esc(c.name) + '</b><span class="lvl">' + esc(c.level) + '</span><small class="muted">' + esc(topicOf(c.level, w) || "") + (d ? " · " + esc(d) : "") + (c.week === w ? " · 📍 本周" : "") + "</small>", hint: "看完成度", go: function () { gsGoWeek(c.id, w); } };
  }));
  // 课程主题
  if (q.length >= 2 && !w) {
    var tl = [];
    LEVELS.forEach(function (l) { WEEKS.forEach(function (wk) { var t = topicOf(l, wk); if (t && gsNorm(t).indexOf(q) >= 0) tl.push({ l: l, w: wk, t: t }); }); });
    add("📘 课程主题", tl.map(function (x) {
      return { html: "<b>" + esc(x.l) + " " + esc(x.w) + "</b> " + gsMark(x.t, q), hint: "看这周资料", go: function () { gsGoTopic(x.l, x.w); } };
    }));
  }
  // 文件
  add("📄 文件", (T.files || []).filter(function (f) { return gsNorm(f.filename).indexOf(q) >= 0 || gsNorm(f.description).indexOf(q) >= 0; }).map(function (f) {
    return { html: '<span class="fi">' + fileIcon(f.filename) + "</span><b>" + gsMark(f.filename, q) + '</b><small class="muted">' + esc(fileTargetName(f)) + " · " + esc(f.week || "通用") + (f.description ? " · " + gsMark(f.description, q) : "") + "</small>", hint: "去文件", go: function () { gsGoFile(f.id); } };
  }));
  GS.items = []; GS.sel = 0;
  if (!groups.length) {
    el.innerHTML = '<div class="gs-empty">' + emptyState("search", "找不到「" + raw.trim() + "」", "这里只搜学生、班、周次、课程主题和已发布的文件。学生交的 Code 去「Code 检查」搜。", '<button class="btn ghost sm" type="button" onclick="gsTry(\'\')">清空</button>') + "</div>";
    return;
  }
  var h = "";
  groups.forEach(function (g) {
    h += '<div class="gs-sec">' + esc(g.title) + "</div>";
    g.list.forEach(function (it) {
      var i = GS.items.length; GS.items.push(it);
      h += '<button type="button" class="gs-it' + (i === 0 ? " on" : "") + '" role="option" aria-selected="' + (i === 0) + '" onmousemove="gsHover(' + i + ')" onclick="gsPick(' + i + ')"><span class="sp">' + it.html + '</span><span class="gs-go">' + esc(it.hint) + " ›</span></button>";
    });
    if (g.more > 0) h += '<div class="gs-more muted">还有 ' + g.more + " 个，打多几个字缩小范围</div>";
  });
  el.innerHTML = h;
}
function gsHover(i) { if (GS.sel === i) return; GS.sel = i; document.querySelectorAll("#gsList .gs-it").forEach(function (el, j) { el.classList.toggle("on", j === i); el.setAttribute("aria-selected", String(j === i)); }); }
function gsTry(q) { var inp = $("gsIn"); if (!inp) return; inp.value = q; gsRun(q); inp.focus(); }

/* ---------- 跳过去（都用 jumpTo，回得来） ---------- */
function gsGoStudent(sid) {
  var s = findStudent(sid); if (!s) { toast("这个学生已经不在了", true); return; }
  var cid = s.class_id && findClass(s.class_id) ? s.class_id : "__unbound__";
  jumpTo("#/t/tracker", function () {
    UI.trackerCls = cid; UI.trackerTab = "students"; UI.rosterQ = ""; UI.pickMode = false; UI.picks = {};
    if (cid !== "__unbound__") try { localStorage.setItem("iot_tracker_cls", cid); } catch (e) {}
  }, { after: function () {
    var row = document.querySelector('#p52Roster .lrow[data-sid="' + sid + '"]') || (document.querySelector('.bk-ub-cb[value="' + sid + '"]') || {}).parentNode;
    if (!row) return false;
    navFlash(row); openStudent(sid);
  } });
}
function gsGoClass(cid) {
  var c = findClass(cid); if (!c) return;
  if (c.archived || c.demo) { jumpTo("#/t/tracker", function () { UI.trackerCls = cid; UI.trackerTab = "students"; UI.rosterQ = ""; }); return; }
  navCenter(cid);
}
function gsGoWeek(cid, w) {
  jumpTo("#/t/tracker", function () {
    UI.trackerCls = cid; UI.trackerTab = "progress"; UI.week = w; UI.onlyTodo = false; UI.picks = {}; UI.bulk = false;
    try { localStorage.setItem("iot_tracker_cls", cid); } catch (e) {}
  }, { after: function () { var el = document.querySelector(".wkpick") || document.querySelector("#app .card"); if (!el) return false; navFlash(el); } });
}
function gsGoTopic(level, w) {
  jumpTo("#/t/files", function () { UI.fl = { q: "", cls: "", lvl: level, wk: w, type: "" }; }, { after: function () { var el = document.querySelector(".fl-bar"); if (!el) return false; navFlash(el); } });
}
function gsGoFile(fid) {
  var f = (T.files || []).filter(function (x) { return x.id === fid; })[0]; if (!f) return;
  jumpTo("#/t/files", function () { UI.fl = { q: f.filename, cls: "", lvl: "", wk: "", type: "" }; }, { after: function () {
    var row = document.querySelector('.file[data-fid="' + fid + '"]'); if (!row) return false;
    row.scrollIntoView({ block: "center" }); navFlash(row);
  } });
}
