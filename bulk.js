/* =================================================================
   bulk.js · B 组：多选 + 批量操作
   B01 名单勾选 · B02/B03 批量换班 · B04/B05 批量出席 / 完成度
   B09/B10/B11 打包 ZIP · B12 月报选人发送（在 report.js）· B13 只导出勾选
   全部用 index.html 原本的函数（saveCell、refresh_pending、downloadFile…），
   不另外写一套规则。
   ================================================================= */

function bkIds(map) { return Object.keys(map || {}).filter(function (k) { return map[k]; }); }

// 换账号 / 登出：把所有勾选清掉，不留上一个人的东西
function bkResetAll() {
  if (typeof UI !== "undefined" && UI) {
    UI.picks = {}; UI.pickMode = false; UI.bulk = false; UI.ubPicks = {}; UI.filePicks = {}; UI.upQ = null;
    if (UI.code) UI.code.picks = {};
  }
  if (typeof STU !== "undefined" && STU) { STU.nextCls = null; STU.filePicks = {}; STU.filePick = false; STU.codePicks = {}; STU.codePick = false; }
  BK_ZIP.cancel = true;
}

/* ---------- B01 名单：勾选、全选（只选搜索显示中的）、取消 ---------- */
function rosterVisibleIds() {
  return [].slice.call(document.querySelectorAll("#p52Roster .lrow[data-sid]")).filter(function (r) { return !r.hidden; }).map(function (r) { return r.getAttribute("data-sid"); });
}
function rosterPick(id, on) {
  if (on) UI.picks[id] = true; else delete UI.picks[id];
  rosterBarPaint();
}
function rosterPickAll(on) {
  UI.picks = {};
  if (on) rosterVisibleIds().forEach(function (id) { UI.picks[id] = true; });
  document.querySelectorAll("#p52Roster .lrow[data-sid] .pickbox").forEach(function (cb) { cb.checked = !!UI.picks[cb.closest(".lrow").getAttribute("data-sid")]; });
  rosterBarPaint();
}
function rosterBarHTML() {
  return '<div class="card flat bk-bar" id="p52PickBar"><div class="row"><span>已选 <b id="p52PickN">0</b> 位</span>'
    + '<button class="btn ghost sm" type="button" onclick="rosterPickAll(true)">☑ 全选显示中的</button><button class="btn ghost sm" type="button" onclick="rosterPickAll(false)">取消全选</button><span class="sp"></span>'
    + '<button class="btn ghost sm bk-need" type="button" onclick="bkMoveSheet(bkIds(UI.picks),bkAfterRosterMove)">🔀 换班</button>'
    + '<button class="btn ghost sm bk-need" type="button" onclick="exportExcel(bkIds(UI.picks))"><span class=ui-glyph data-ui-icon=download aria-hidden=true></span> 导出勾选</button>'
    + '<button class="btn red sm bk-need" type="button" onclick="deletePicked()"><span class=ui-glyph data-ui-icon=trash aria-hidden=true></span> 删除</button></div>'
    + '<div class="muted" id="p52PickHid" style="margin-top:4px" hidden></div></div>';
}
function rosterBarPaint() {
  var ids = bkIds(UI.picks), n = $("p52PickN"); if (!n) return;
  n.textContent = ids.length;
  document.querySelectorAll("#p52PickBar .bk-need").forEach(function (b) { b.disabled = !ids.length; });
  var vis = rosterVisibleIds(), hid = ids.filter(function (id) { return vis.indexOf(id) < 0; }).length, el = $("p52PickHid");
  if (el) { el.hidden = !hid; el.textContent = "其中 " + hid + " 位不在目前的搜索结果里（还是算选了）。"; }
}
function bkAfterRosterMove() { UI.picks = {}; pageTracker(); }

/* ---------- B02 / B03 批量换班 ---------- */
var BK_MOVE_WHY = { same: "本来就在这个班", changed: "刚被改过班（没动他，请刷新再看）", level: "Level 不一样", left: "已经离开", missing: "找不到这位学生" };
function bkMoveSheet(ids, after) {
  var studs = (ids || []).map(findStudent).filter(Boolean);
  if (!studs.length) { alertBox("先打勾要换班的学生。"); return; }
  var lv = {}; studs.forEach(function (s) { lv[s.level] = (lv[s.level] || 0) + 1; });
  var lvs = Object.keys(lv);
  if (lvs.length > 1) { alertBox("一次只能换同一个 Level 的学生。\n你选了：" + lvs.map(function (l) { return l + " " + lv[l] + " 位"; }).join("、") + "\n先取消其中一个 Level 的勾，再换班。"); return; }
  var level = lvs[0];
  var targets = T.classes.filter(function (c) { return c.level === level && !c.archived && !c.demo; });
  if (!targets.length) { alertBox("没有可以换去的 " + level + " 班（归档班和体验班不能放学生进去）。"); return; }
  var snap = {}; studs.forEach(function (s) { snap[s.id] = s.class_id || null; });
  var busy = false;
  var b = openSheet('<h2>🔀 换班 · ' + studs.length + ' 位 <span class="lvl">' + esc(level) + "</span></h2>"
    + '<label for="bkMvT">换去哪个班</label><select id="bkMvT" data-nodirty><option value="">— 选班 —</option>' + targets.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + " · " + studentsOf(c).length + " 人</option>"; }).join("") + "</select>"
    + '<div id="bkMvPrev" class="bk-prev"></div><div class="acts"><button class="btn" id="bkMvGo" type="button" disabled>确认换班</button></div>', null, {});
  var sel = b.querySelector("#bkMvT"), prev = b.querySelector("#bkMvPrev"), go = b.querySelector("#bkMvGo");
  function plan(tid) {
    return studs.map(function (s) {
      var why = s.left_at ? "left" : (s.class_id === tid ? "same" : "");
      var src = s.class_id ? findClass(s.class_id) : null;
      return { s: s, src: src, why: why, live: !!(src && !why && typeof inClassToday === "function" && inClassToday(src)) };
    });
  }
  function paint() {
    var tid = sel.value, t = tid ? findClass(tid) : null;
    if (!t) { prev.innerHTML = '<div class="muted">选好班，下面会列出每一位从哪里换到哪里。</div>'; go.disabled = true; go.textContent = "确认换班"; return; }
    var P = plan(tid), ok = P.filter(function (x) { return !x.why; }), live = ok.filter(function (x) { return x.live; });
    prev.innerHTML = '<div class="bk-sum">' + ok.length + " 位会换到 <b>" + esc(t.name) + "</b>（" + esc(t.level) + "），换完这班有 " + (studentsOf(t).length + ok.length) + " 人" + (P.length - ok.length ? " · " + (P.length - ok.length) + " 位不用换" : "") + "</div>"
      + (live.length ? '<div class="nextbar t-warn"><div class="sp"><b>⚠ 原班今天还在上课</b><div class="muted">' + esc(live.map(function (x) { return x.s.name; }).join("、")) + " 的原班现在开着课。换班以后，这堂课的 Code 和出席还是记在原班。</div></div></div>" : "")
      + '<table class="bk-tbl"><tr><th>学生</th><th>原班</th><th></th><th>新班</th></tr>' + P.map(function (x) {
        return '<tr class="' + (x.why ? "skip" : "") + '"><td>' + esc(x.s.name) + "</td><td>" + esc(x.src ? x.src.name : "⚠ 还没绑班") + "</td><td>→</td><td>" + (x.why ? '<span class="muted">' + esc(BK_MOVE_WHY[x.why]) + "</span>" : "<b>" + esc(t.name) + "</b>") + "</td></tr>";
      }).join("") + "</table>";
    go.disabled = !ok.length; go.textContent = ok.length ? "确认换 " + ok.length + " 位到 " + t.name : "没有要换的";
  }
  sel.addEventListener("change", paint); paint();
  go.addEventListener("click", async function () {
    if (busy) return;
    var tid = sel.value, t = findClass(tid), P = plan(tid).filter(function (x) { return !x.why; });
    if (!t || !P.length) return;
    busy = true; go.disabled = true; go.textContent = "换班中…";
    var epoch = SESSION_EPOCH;
    var r = await sb.rpc("students_move", { p_moves: P.map(function (x) { return { id: x.s.id, from: snap[x.s.id] }; }), p_target: tid });
    if (!sessionAlive(epoch)) return;
    if (r.error) {
      busy = false; paint();
      alertBox(/students_move|function|schema cache/i.test(errText(r.error)) ? "还没跑 setup3u.sql（批量换班）。先去 Supabase 跑一次。" : /archived/.test(errText(r.error)) ? "这个班已经归档了，不能放学生进去。" : friendlyDbError(r.error));
      return;
    }
    var moved = (r.data && r.data.moved) || [], skipped = (r.data && r.data.skipped) || [];
    moved.forEach(function (id) { var s = findStudent(id); if (s) s.class_id = tid; });
    closeSheets(true);
    toast("✅ 换好了 " + moved.length + " 位 → " + t.name);
    if (skipped.length) alertBox("这些没有换：\n" + skipped.map(function (x) { var s = findStudent(x.id); return "· " + (s ? s.name : x.id) + "：" + (BK_MOVE_WHY[x.reason] || x.reason); }).join("\n"));
    if (after) after(); else pageTracker();
  });
}

/* ---------- B03 未绑班：同一个 Level 一起选，再绑班 ---------- */
function ubPick(id, on) { UI.ubPicks = UI.ubPicks || {}; if (on) UI.ubPicks[id] = true; else delete UI.ubPicks[id]; ubBarPaint(); }
function ubPickLevel(level, on) {
  UI.ubPicks = {};
  if (on) unbound().forEach(function (s) { if (s.level === level) UI.ubPicks[s.id] = true; });
  document.querySelectorAll(".bk-ub-cb").forEach(function (cb) { cb.checked = !!UI.ubPicks[cb.value]; });
  ubBarPaint();
}
function ubBarPaint() {
  var ids = bkIds(UI.ubPicks), el = $("bkUbBar"); if (!el) return;
  el.hidden = !ids.length;
  var lv = {}; ids.forEach(function (id) { var s = findStudent(id); if (s) lv[s.level] = 1; });
  $("bkUbN").textContent = ids.length;
  $("bkUbWarn").hidden = Object.keys(lv).length < 2;
  $("bkUbGo").disabled = Object.keys(lv).length !== 1;
}
function ubAfterMove() { UI.ubPicks = {}; pageTracker(); }

/* ---------- B04 / B05 完成度页：批量出席、批量完成度 ---------- */
function bkTrkToggle() { UI.bulk = !UI.bulk; UI.picks = {}; pageTracker(); }
function bkTrkCB(s) {
  return '<input type="checkbox" class="bk-cb" data-bk-sid="' + esc(s.id) + '"' + (UI.picks[s.id] ? " checked" : "") + ' onchange="bkTrkPick(' + jsq(s.id) + ',this.checked)" aria-label="选 ' + esc(s.name) + '">';
}
function bkTrkPick(id, on) { if (on) UI.picks[id] = true; else delete UI.picks[id]; bkTrkPaint(); }
function bkTrkAll(on) {
  UI.picks = {};
  document.querySelectorAll(".bk-cb[data-bk-sid]").forEach(function (cb) { cb.checked = !!on; if (on) UI.picks[cb.getAttribute("data-bk-sid")] = true; });
  bkTrkPaint();
}
function bkTrkPaint() {
  var n = bkIds(UI.picks).length, el = $("bkTrkN"); if (el) el.textContent = n;
  document.querySelectorAll("#bkTrkBar .bk-need").forEach(function (b) { b.disabled = !n; });
}
function bkTrkBarHTML(c, wk) {
  var B = function (txt, kind, v, cls) { return '<button class="btn sm bk-need ' + (cls || "ghost") + '" type="button" onclick="bkTrkApply(\'' + kind + "','" + v + "')\">" + txt + "</button>"; };
  return '<div class="pickbar bk-trkbar" id="bkTrkBar"><b class="mono">' + esc(wk) + "</b><b>已选 <span id=\"bkTrkN\">0</span></b>"
    + '<button class="btn ghost sm" type="button" onclick="bkTrkAll(true)">全选</button><button class="btn ghost sm" type="button" onclick="bkTrkAll(false)">取消</button>'
    + '<span class="bk-sep">出席</span>' + B("✓ 出席", "attend", "✓") + B("缺席", "attend", "缺") + B("清除", "attend", "")
    + '<span class="bk-sep">完成度</span>' + B("基础", "complete", TASKS[0] + " ✓") + B("挑1", "complete", TASKS[1] + " ✓") + B("挑2", "complete", TASKS[2] + " ✓") + B("未完成", "complete", "未完成")
    + "</div>";
}
function bkShowVal(kind, v) {
  if (kind === "attend") return v === "✓" ? "✓ 出席" : v === "缺" ? "缺席" : v ? v : "—";
  return completeRank(v) ? v : (v ? v : "—");
}
function bkTrkApply(kind, value) {
  var c = trackerClass(); if (!c) return;
  var W = UI.week, field = kind;
  var ids = bkIds(UI.picks).filter(function (id) { var s = findStudent(id); return s && s.class_id === c.id; });
  if (!ids.length) { toast("先勾学生"); return; }
  var rows = ids.map(function (id) {
    var p = cellOf(id, W), cur = p[field] || "";
    var same = kind === "attend" ? cur === value : (completeRank(cur) === completeRank(value) && (completeRank(value) > 0 || !cur || cur === value));
    var pend = kind === "complete" && completeRank(value) > 0 && !!p.pending;
    return { id: id, s: findStudent(id), cur: cur, same: same, pend: pend };
  });
  var busy = false;
  var title = kind === "attend" ? "批量出席" : "批量完成度";
  var b = openSheet("<h2>" + title + " · " + esc(c.name) + ' · <span class="mono">' + esc(W) + "</span></h2>"
    + '<div class="muted">改成：<b>' + esc(bkShowVal(kind, value)) + "</b>。" + (kind === "attend" ? "只改出席，不会动完成度、总结、备注。" : "只改完成度，不会动出席、总结、备注。验收通过的奖励不会重复给。") + "</div>"
    + '<div id="bkTrkPrev" class="bk-prev"></div><div class="acts"><button class="btn" id="bkTrkGo" type="button">确认</button></div>', null, {});
  var prev = b.querySelector("#bkTrkPrev"), go = b.querySelector("#bkTrkGo");
  function todo() { var incl = b.querySelector("#bkInclPend"); return rows.filter(function (r) { return !r.same && (!r.pend || (incl && incl.checked)); }); }
  function paint() {
    var pend = rows.filter(function (r) { return r.pend && !r.same; }), T2 = todo();
    prev.innerHTML = (pend.length ? '<div class="nextbar t-warn"><div class="sp"><b>🟡 ' + pend.length + " 位有交 Code 还没检查</b><div class=\"muted\">" + esc(pend.map(function (r) { return r.s.name; }).join("、")) + "。批量改完成度<b>不会</b>帮你确认他们的 Code，所以默认先跳过。</div>"
        + '<label style="margin-top:6px;display:flex;gap:6px;align-items:center;font-weight:700"><input type="checkbox" id="bkInclPend" data-nodirty' + (b.querySelector("#bkInclPend") && b.querySelector("#bkInclPend").checked ? " checked" : "") + "> 他们也一起改</label></div></div>" : "")
      + '<table class="bk-tbl"><tr><th>学生</th><th>现在</th><th></th><th>改成</th></tr>' + rows.map(function (r) {
        var skip = r.same || (r.pend && T2.indexOf(r) < 0);
        return '<tr class="' + (skip ? "skip" : "") + '"><td>' + esc(r.s.name) + "</td><td>" + esc(bkShowVal(kind, r.cur)) + "</td><td>→</td><td>" + (r.same ? '<span class="muted">不变</span>' : skip ? '<span class="muted">跳过（待检查）</span>' : "<b>" + esc(bkShowVal(kind, value)) + "</b>") + "</td></tr>";
      }).join("") + "</table>";
    var inc = prev.querySelector("#bkInclPend"); if (inc) inc.addEventListener("change", paint);
    go.disabled = !T2.length; go.textContent = T2.length ? "确认改 " + T2.length + " 位" : "没有要改的";
  }
  paint();
  go.addEventListener("click", async function () {
    if (busy) return;
    var list = todo(); if (!list.length) return;
    busy = true; go.disabled = true;
    var epoch = SESSION_EPOCH;
    // 防撞车：写之前再读一次，跟上面看到的不一样的就跳过
    go.textContent = "检查最新资料…";
    var fresh = await sb.from("progress").select("student_id," + field).eq("week", W).in("student_id", list.map(function (r) { return r.id; }));
    if (!sessionAlive(epoch)) return;
    if (fresh.error) { busy = false; paint(); alertBox(friendlyDbError(fresh.error)); return; }
    var now = {}; (fresh.data || []).forEach(function (x) { now[x.student_id] = x[field] || ""; });
    var clash = list.filter(function (r) { return (now[r.id] || "") !== (r.cur || ""); });
    list = list.filter(function (r) { return clash.indexOf(r) < 0; });
    var ok = 0, fail = [];
    for (var i = 0; i < list.length; i++) {
      if (!sessionAlive(epoch) || UI.week !== W) { fail.push("（换了周或换了账号，后面的没改）"); break; }
      go.textContent = "写入中 " + (i + 1) + "/" + list.length + "…";
      var r = list[i];
      if (await saveCell(r.id, field, value, W)) {
        ok++;
        if (kind === "complete") { var rp = await sb.rpc("refresh_pending", { p_student: r.id, p_week: W }); if (!rp.error && T.progress[r.id] && T.progress[r.id][W]) T.progress[r.id][W].pending = rp.data || ""; }
      } else { fail.push(r.s.name); break; }
    }
    if (!sessionAlive(epoch)) return;
    closeSheets(true);
    UI.picks = {};
    toast("✅ 改好了 " + ok + " 位（" + esc(W) + "）");
    var msg = [];
    if (clash.length) msg.push("这些刚被别人（或别的视窗）改过，没有动：\n· " + clash.map(function (r) { return r.s.name + "（现在是 " + bkShowVal(kind, now[r.id] || "") + "）"; }).join("\n· "));
    if (fail.length) msg.push("没改到：" + fail.join("、"));
    if (msg.length) alertBox(msg.join("\n\n"));
    pageTracker();
  });
}

/* ---------- 打包 ZIP（老师资料、学生资料、学生 Code 共用） ---------- */
var BK_ZIP = { busy: false, cancel: false };
var BK_ZIP_LIMIT = 300 * 1024 * 1024;   // 一个 zip 最多 300 MB，太大手机 / 平板会卡死
function bkSafePart(p) {
  var t = String(p || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "");
  return (t || "file").slice(0, 100);
}
function bkSafePath(path) { return String(path || "").split("/").filter(Boolean).map(bkSafePart).join("/") || "file"; }
function bkUnique(path, used) {
  var k = path.toLowerCase(); if (!used[k]) { used[k] = 1; return path; }
  var m = path.match(/^(.*?)(\.[^./]*)?$/), base = m[1], ext = m[2] || "", n = 2;
  while (used[(base + " (" + n + ")" + ext).toLowerCase()]) n++;
  var p = base + " (" + n + ")" + ext; used[p.toLowerCase()] = 1; return p;
}
function bkZipUI(txt, pct) {
  var el = $("bkZipUI");
  if (txt === null) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "bkZipUI"; el.className = "bk-zipui"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.innerHTML = '<span class="sp">' + esc(txt) + '</span><span class="bk-zipbar"><i style="width:' + Math.round(pct || 0) + '%"></i></span><button class="btn ghost sm" type="button" onclick="BK_ZIP.cancel=true">' + esc(studentText("停止", "Stop")) + "</button>";
}
// entries: [{ path: "W03/x.ino", size: 123（可以没有）, get: async function () { return Blob 或 字符串 } }]
async function bkZip(entries, zipName) {
  if (BK_ZIP.busy) { toast(studentText("正在打包，请等一下", "Already zipping, please wait")); return; }
  if (!entries.length) return;
  BK_ZIP.busy = true; BK_ZIP.cancel = false;
  var epoch = SESSION_EPOCH, used = {}, missing = [], total = 0, n = 0;
  try {
    await loadScript("https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js");
    var zip = new window.JSZip();
    for (var i = 0; i < entries.length; i++) {
      if (BK_ZIP.cancel || !sessionAlive(epoch)) { bkZipUI(null); if (sessionAlive(epoch)) toast(studentText("已停止，没有下载", "Stopped, nothing downloaded")); return; }
      var e = entries[i], path = bkUnique(bkSafePath(e.path), used);
      bkZipUI(studentText("下载中 ", "Fetching ") + (i + 1) + "/" + entries.length + " · " + path.split("/").pop(), i * 90 / entries.length);
      if (e.size && total + e.size > BK_ZIP_LIMIT) { missing.push(path + studentText("（超过 300 MB 上限，没放进去）", " (over the 300 MB limit, skipped)")); continue; }
      try {
        var data = await e.get();
        var sz = data && (data.size != null ? data.size : String(data).length) || 0;
        if (total + sz > BK_ZIP_LIMIT) { missing.push(path + studentText("（超过 300 MB 上限，没放进去）", " (over the 300 MB limit, skipped)")); continue; }
        total += sz; zip.file(path, data); n++;
      } catch (err) { missing.push(path + "：" + errText(err)); }
      await new Promise(function (ok) { setTimeout(ok, 0); });   // 让画面喘口气，不会整个卡住
    }
    if (!sessionAlive(epoch)) { bkZipUI(null); return; }
    if (!n) { bkZipUI(null); alertBox(studentText("一个文件都没有下载到：\n", "Couldn't fetch any file:\n") + missing.join("\n")); return; }
    if (missing.length) zip.file("_missing_files.txt", missing.join("\r\n"));   // 系统生成的名字一律英文，Windows 解压不会乱码
    var blob = await zip.generateAsync({ type: "blob" }, function (m) { if (BK_ZIP.cancel) throw Error("cancel"); bkZipUI(studentText("打包中…", "Zipping…"), 90 + m.percent / 10); });
    if (!sessionAlive(epoch) || BK_ZIP.cancel) { bkZipUI(null); return; }
    saveBlob(blob, zipName);
    bkZipUI(null);
    toast("✅ " + studentText("下载了 ", "Downloaded ") + n + studentText(" 个文件", " files"));
    if (missing.length) alertBox(studentText("这些没有放进 zip：\n", "These were not added:\n") + missing.join("\n"));
  } catch (e) {
    bkZipUI(null);
    if (!BK_ZIP.cancel && sessionAlive(epoch)) alertBox(studentText("打包失败：", "Zip failed: ") + errText(e));
  } finally { BK_ZIP.busy = false; }
}
function bkStamp() { return todayMYT().replace(/-/g, ""); }
async function bkBucketBlob(stored) { var r = await sb.storage.from(BUCKET).download(stored); if (r.error) throw r.error; return r.data; }

/* B09 老师：已发布资料勾选 → ZIP（同一个文件发给几个班，只放一次） */
function bkFilePick(id, on) { UI.filePicks = UI.filePicks || {}; if (on) UI.filePicks[id] = true; else delete UI.filePicks[id]; bkFileBarPaint(); }
function bkFilePickAll(on) {
  UI.filePicks = {};
  document.querySelectorAll(".bk-fcb").forEach(function (cb) { var vis = !cb.closest("[hidden]"); cb.checked = !!(on && vis); if (on && vis) UI.filePicks[cb.value] = true; });   // C06：只选筛选后看得到的
  bkFileBarPaint();
}
function bkFileBarPaint() {
  var n = bkIds(UI.filePicks).length, el = $("bkFileBar"); if (!el) return;
  el.hidden = !n; $("bkFileN").textContent = n;
}
async function bkFileZip() {
  // 同一个文件发给几个班（同名、同周、同大小）只放一次
  var seen = {}, list = bkIds(UI.filePicks).map(function (id) { return T.files.filter(function (f) { return f.id === id; })[0]; }).filter(function (f) { if (!f) return false; var k = (f.week || "") + "|" + f.filename + "|" + f.size; if (seen[k]) return false; seen[k] = 1; return true; });
  if (!list.length) return;
  await bkZip(list.map(function (f) { return { path: (f.week || "General") + "/" + f.filename, size: Number(f.size) || 0, get: function () { return bkBucketBlob(f.stored); } }; }), "IoT_Files_" + bkStamp() + ".zip");
}

/* B10 学生：课堂资料勾选 → ZIP（只会有自己看得到的资料） */
function stuFilePickToggle() { STU.filePick = !STU.filePick; STU.filePicks = {}; stuFiles(); }
function stuFilePick(id, on) { STU.filePicks = STU.filePicks || {}; if (on) STU.filePicks[id] = true; else delete STU.filePicks[id]; stuFileBarPaint(); }
function stuFilePickAll(on) {
  STU.filePicks = {};
  document.querySelectorAll(".bk-sfcb").forEach(function (cb) { var row = cb.closest("[data-p53-file-search]"), vis = row && !row.hidden && !(row.closest("[data-p53-file-group]") || {}).hidden; cb.checked = !!(on && vis); if (on && vis) STU.filePicks[cb.value] = true; });
  stuFileBarPaint();
}
function stuFileBarPaint() { var el = $("bkSfN"); if (el) el.textContent = bkIds(STU.filePicks).length; var g = $("bkSfGo"); if (g) g.disabled = !bkIds(STU.filePicks).length; }
async function stuFileZip() {
  var list = bkIds(STU.filePicks).map(function (id) { return (S.files || []).filter(function (f) { return f.id === id; })[0]; }).filter(Boolean);
  if (!list.length) return;
  await bkZip(list.map(function (f) { return { path: (f.week || "General") + "/" + f.filename, get: function () { return bkBucketBlob(f.stored); } }; }), "IoT_Materials_" + bkStamp() + ".zip");
  STU.filePicks = {}; STU.filePick = false; if (location.hash === "#/s/files") stuFiles();
}

/* B11 学生：我的 Code 勾选 → ZIP（每份作品一个资料夹：ino / mBlock / 照片） */
function stuCodePickToggle() { STU.codePick = !STU.codePick; STU.codePicks = {}; studentLibraryRender(); }
function stuCodePick(key, on) { STU.codePicks = STU.codePicks || {}; if (on) STU.codePicks[key] = true; else delete STU.codePicks[key]; stuCodeBarPaint(); }
function stuCodePickAll(on) {
  STU.codePicks = {};
  document.querySelectorAll(".bk-sccb").forEach(function (cb) { cb.checked = !!on; if (on) STU.codePicks[cb.value] = true; });
  stuCodeBarPaint();
}
function stuCodeBarPaint() { var n = bkIds(STU.codePicks).length, el = $("bkScN"); if (el) el.textContent = n; var g = $("bkScGo"); if (g) g.disabled = !n; }
function stuCodeCB(key, label) {
  return '<label class="lrow bk-pickrow"><input type="checkbox" class="bk-sccb" value="' + esc(key) + '"' + ((STU.codePicks || {})[key] ? " checked" : "") + ' onchange="stuCodePick(this.value,this.checked)"><span class="sp">' + label + "</span></label>";
}
async function stuCodeZip() {
  var L = CL.lib || {}, entries = [];
  bkIds(STU.codePicks).forEach(function (key) {
    var id = key.slice(2);
    if (key.indexOf("s:") === 0) {
      var s = (L.subs || []).filter(function (x) { return x.id === id; })[0]; if (!s) return;
      var dir = wkTitle(s.week, s.task, s.level, s.review ? s.date : null, s.day_kind) + "_" + String(s.created_at || "").slice(0, 10).replace(/-/g, "") + "/";
      if (s.kind === "mblock") entries.push({ path: dir + subInoName(s), get: function () { return clBlob(s.file_path); } });
      else entries.push({ path: dir + subInoName(s).replace(/\.ino$/, "") + "/" + subInoName(s), get: function () { return Promise.resolve(new Blob([s.code || ""], { type: "text/plain;charset=utf-8" })); } });
      (s.photos || []).forEach(function (p, i) { entries.push({ path: dir + "photo_" + (i + 1) + ".jpg", get: function () { return clBlob(p); } }); });
    } else {
      var f = (L.files || []).filter(function (x) { return x.id === id; })[0]; if (!f) return;
      var dir2 = "Saved/";
      if (f.kind === "ino") entries.push({ path: dir2 + safeTitle(f.title) + "/" + fileDlName(f), get: function () { return Promise.resolve(new Blob([f.code || ""], { type: "text/plain;charset=utf-8" })); } });
      else entries.push({ path: dir2 + fileDlName(f), get: function () { return clBlob(f.file_path); } });
    }
  });
  if (!entries.length) return;
  await bkZip(entries, "IoT_MyCode_" + bkStamp() + ".zip");
  STU.codePicks = {}; STU.codePick = false; if (location.hash === "#/s/code") studentLibraryRender();
}
