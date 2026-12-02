/* 自动工程实作课 · 📈 学生升下一个 Level + 🚪 已离开 + 📜 历年纪录（setup3n.sql）
   旧进度存进历年纪录，新 Level 从 W1 开始；账号、PIN、宠物、⚡、徽章、图鉴、Code 库、好友、带回家纪录都跟着走 */

var NEXT_LV = { L1: "L2", L2: "L3", L3: "L4", L4: "L5", L5: null, "快车道": "L4" };

(function () {
  var css = ""
    + ".pm-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--panel2);margin-top:6px}"
    + ".pm-row b{flex:1;min-width:0;font-size:14.5px}.pm-row select{width:auto;min-width:140px;margin:0}"
    + ".pm-grp{margin-top:12px;padding:10px 12px;border:1px solid var(--accent);border-radius:14px;background:var(--accent-soft)}.pm-grp h3{margin:0 0 6px;font-size:15px}"
    + ".hist{margin-top:10px}.hist .stuheat{margin-top:8px}.hist-sum{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ---------- W33 以后：班卡提醒 + 「上课」红点 ---------- */
function promoteDue(c) { return !!(c && !c.demo && !c.archived && weekNum(c.week || "W1") >= 33 && studentsOf(c).length > 0); }
function promoteDueBar(c) {
  if (!promoteDue(c)) return "";
  var n = studentsOf(c).length;
  return '<div class="nextbar t-warn" style="margin-top:8px"><div class="sp"><b>📈 准备升级</b><div class="muted">已经 ' + esc(c.week) + "，班上还有 " + n + " 人还没处理（升级 / 重读 / 已离开）</div></div>"
    + '<button class="btn sm" onclick="promoteSheet(' + jsq(c.id) + ')">📈 升级</button></div>';
}

/* ---------- 升级面板（整班 或 单个学生） ---------- */
function promoteSheet(cid, onlySid) {
  var c = cid ? findClass(cid) : null;
  var list = onlySid ? [findStudent(onlySid)].filter(Boolean) : (c ? studentsOf(c) : []);
  if (!list.length) { toast("这个班没有学生", true); return; }
  var pick = {};
  list.forEach(function (s) { pick[s.id] = NEXT_LV[s.level] ? "up" : "leave"; });
  var ip = infoPair("<b>📈 升级</b>：旧进度存进「📜 历年纪录」，新 Level 从 W1 开始。账号、PIN、宠物、⚡、徽章、图鉴、我的 Code、带回家纪录、好友都留着。<br>"
    + "<b>🔁 重读</b>：一样存档，从 W1 重新开始同一个 Level。<br><b>🚪 已离开</b>：登入不了、名单藏起来，资料留着，追踪表「🚪 已离开」可以一键恢复。<br><b>先不处理</b>：什么都不改。");
  var title = onlySid ? "📈 " + esc(list[0].name) + "：升级 / 重读" : "📈 升级：" + esc(c.name);
  var b = openSheet("<h2>" + title + " " + ip.btn + "</h2>" + ip.box + '<div id="pmBody"></div><div class="acts"><button class="btn" id="pmGo">✔ 确定</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="pmMsg" class="err" style="display:none"></div>');
  function clsOptions(lv, sel) {
    var cs = T.classes.filter(function (x) { return !x.demo && !x.archived && x.level === lv; });
    return cs.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === sel ? " selected" : "") + ">" + esc(x.name) + "（" + esc(x.week || "W1") + "，" + studentsOf(x).length + " 人）</option>"; }).join("")
      + '<option value="__new__"' + (!cs.length || sel === "__new__" ? " selected" : "") + ">＋ 开一个新班</option>";
  }
  var grpSel = {};   // 目标 Level → 选的班
  function groups() {
    var g = {};
    list.forEach(function (s) {
      var a = pick[s.id], lv = a === "up" ? NEXT_LV[s.level] : a === "repeat" ? s.level : null;
      if (!lv) return;
      (g[lv] = g[lv] || []).push(s);
    });
    return g;
  }
  function paint() {
    var h = list.map(function (s) {
      var nx = NEXT_LV[s.level];
      var opts = (nx ? [["up", "📈 升 " + nx]] : []).concat([["repeat", "🔁 重读 " + s.level], ["leave", s.level === "L5" ? "🎓 结业（已离开）" : "🚪 已离开"], ["skip", "先不处理"]]);
      return '<div class="pm-row"><b>' + esc(s.name) + ' <span class="lvl">' + esc(s.level) + '</span></b><select data-s="' + esc(s.id) + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (pick[s.id] === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div>";
    }).join("");
    var g = groups();
    Object.keys(g).forEach(function (lv) {
      if (!grpSel[lv]) { var cs = T.classes.filter(function (x) { return !x.demo && !x.archived && x.level === lv; }); grpSel[lv] = cs.length ? cs[0].id : "__new__"; }
      h += '<div class="pm-grp"><h3>' + esc(lv) + " · " + g[lv].length + " 人放进哪一班？</h3>"
        + '<select data-g="' + esc(lv) + '">' + clsOptions(lv, grpSel[lv]) + "</select>"
        + (grpSel[lv] === "__new__" ? '<label>新班的班名（不用写 Level）</label><input data-n="' + esc(lv) + '" placeholder="例如：星期六 10am" value="' + esc((c && c.name ? c.name.replace(/\s*(L[1-5]|快车道)\s*/g, " ").trim() : "")) + '">' : "")
        + "</div>";
    });
    var nLeave = list.filter(function (s) { return pick[s.id] === "leave"; }).length;
    if (nLeave) h += '<div class="muted" style="margin-top:10px">🚪 ' + nLeave + " 人设为已离开（之后可以恢复）</div>";
    var box = b.querySelector("#pmBody"); box.innerHTML = h;
    box.querySelectorAll("[data-s]").forEach(function (el) { el.onchange = function () { pick[el.getAttribute("data-s")] = el.value; paint(); }; });
    box.querySelectorAll("[data-g]").forEach(function (el) { el.onchange = function () { grpSel[el.getAttribute("data-g")] = el.value; paint(); }; });
  }
  paint();
  b.querySelector("#pmGo").onclick = async function () {
    var btn = this, msg = b.querySelector("#pmMsg"), g = groups();
    var leave = list.filter(function (s) { return pick[s.id] === "leave"; }).map(function (s) { return s.id; });
    if (!Object.keys(g).length && !leave.length) { msg.style.display = ""; msg.textContent = "全部都是「先不处理」，没有要改的。"; return; }
    // 新班的名字
    for (var lv in g) if (grpSel[lv] === "__new__") {
      var inp = b.querySelector('[data-n="' + lv + '"]'), nm = cleanName(inp ? inp.value : "");
      if (!nm) { msg.style.display = ""; msg.textContent = "填一下 " + lv + " 新班的班名"; return; }
    }
    var lines = [];
    Object.keys(g).forEach(function (lv) { var cl = grpSel[lv] === "__new__" ? "新班「" + cleanName(b.querySelector('[data-n="' + lv + '"]').value) + "」" : (findClass(grpSel[lv]) || {}).name; lines.push("· " + g[lv].length + " 人 → " + lv + "（" + cl + "）：" + g[lv].map(function (s) { return s.name; }).join("、")); });
    if (leave.length) lines.push("· 🚪 已离开：" + list.filter(function (s) { return pick[s.id] === "leave"; }).map(function (s) { return s.name; }).join("、"));
    if (!(await ask({ title: "确定？", text: lines.join("\n") + "\n\n旧进度会存进历年纪录，新 Level 从 W1 开始。", yes: "✔ 确定" }))) return;
    btn.disabled = true;
    try {
      for (var lv2 in g) {
        var cid2 = grpSel[lv2];
        if (cid2 === "__new__") {
          var nm2 = cleanName(b.querySelector('[data-n="' + lv2 + '"]').value);
          var r0 = await sb.from("classes").insert({ name: nm2, level: lv2 }).select().single();
          if (r0.error) throw r0.error;
          T.classes.push(r0.data); cid2 = r0.data.id;
        }
        var r1 = await sb.rpc("student_promote", { p_students: g[lv2].map(function (s) { return s.id; }), p_level: lv2, p_class: cid2 });
        if (r1.error) throw r1.error; if (!r1.data.ok) throw new Error(r1.data.error);
      }
      if (leave.length) { var r2 = await sb.rpc("student_leave", { p_students: leave, p_left: true }); if (r2.error) throw r2.error; }
    } catch (e) { btn.disabled = false; msg.style.display = ""; msg.textContent = friendlyDbError(e); return; }
    closeSheets();
    toast("✅ 处理好了");
    if (c && !onlySid && !studentsOfAfter(c, list, pick)) toast("这个班已经没有学生了，可以在班卡 ⋯ 归档");
    await refreshTeacher(true); route();
  };
}
function studentsOfAfter(c, list, pick) { return list.some(function (s) { return pick[s.id] === "skip"; }); }

/* ---------- 单个学生：已离开 / 恢复 ---------- */
async function leaveStudent(sid, left) {
  var s = findStudent(sid) || (T.leftStudents || []).filter(function (x) { return x.id === sid; })[0]; if (!s) return;
  if (left && !(await ask({ title: "🚪 " + s.name + " 设为已离开？", text: "登入不了、名单上藏起来；进度、宠物、作品纪录都留着。之后在追踪表「🚪 已离开」可以恢复。", yes: "🚪 设为已离开" }))) return;
  var r = await sb.rpc("student_leave", { p_students: [sid], p_left: !!left });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  closeSheets(); toast(left ? "🚪 " + s.name + " 设为已离开" : "↩ " + s.name + " 恢复了");
  await refreshTeacher(true); route();
}
function leftChipHTML(on) {
  var n = (T.leftStudents || []).length; if (!n) return "";
  return '<button class="chip' + (on ? " on" : "") + '" onclick="setTrackerCls(\'__left__\')">🚪 已离开<small>' + n + " 人</small></button>";
}
function leftStudentsHTML() {
  var L = (T.leftStudents || []).slice().sort(function (a, b) { return String(b.left_at).localeCompare(String(a.left_at)); });
  if (!L.length) return '<div class="card"><div class="empty">没有已离开的学生</div></div>';
  return '<div class="card"><div class="row" style="margin-bottom:4px"><b>🚪 已离开的学生</b>' + tipI("登入不了、不会出现在名单和点名里，资料都还在。按「↩ 恢复」就回到原本的班。") + "</div>" + L.map(function (s) {
    var c = findClass(s.class_id);
    return '<div class="pm-row"><b>' + esc(s.name) + ' <span class="lvl">' + esc(s.level) + '</span> <span class="muted" style="font-weight:600">' + esc(c ? c.name : "没班") + " · " + esc(String(s.left_at || "").slice(0, 10)) + "</span></b>"
      + '<button class="btn ghost sm" onclick="historySheet(' + jsq(s.id) + ')">📜</button><button class="btn sm" onclick="leaveStudent(' + jsq(s.id) + ',false)">↩ 恢复</button></div>';
  }).join("") + "</div>";
}

/* ---------- 📜 历年纪录 ---------- */
function historyHTML(list, en) {
  if (!list || !list.length) return '<div class="card"><div class="empty">' + (en ? "No past levels yet." : "还没有历年纪录。升上下一个 Level 以后，旧的进度会放在这里。") + "</div></div>";
  return list.map(function (L) {
    var W = L.weeks || {}, att = 0, ab = 0, base = 0, chal = 0;
    Object.keys(W).forEach(function (w) { var p = W[w], rk = completeRank(p.complete); if (isPresent(p.attend)) att++; if (p.attend === "缺") ab++; if (rk >= 1) base++; if (rk >= 2) chal++; });
    var span = (L.from ? String(L.from).slice(0, 7) : "") + " ~ " + String(L.to || "").slice(0, 7);
    var nx = L.next ? (L.next === L.level ? (en ? "→ repeated" : "→ 重读") : "→ " + L.next) : "";
    return '<div class="card hist"><div class="row" style="gap:8px"><span class="lvl" style="font-size:15px">' + esc(L.level) + "</span><b>" + esc(L.class_name || "") + '</b><span class="sp"></span><span class="muted">' + esc(span) + " " + esc(nx) + "</span></div>"
      + '<div class="heat stuheat"><div class="strip">' + WEEKS.map(function (w) {
        var p = W[w] || {}, rk = completeRank(p.complete);
        var cls = rk >= 2 ? "h-c" : (rk === 1 ? "h-b" : (p.attend === "缺" ? "h-x" : (isPresent(p.attend) ? "h-a" : "")));
        return '<i class="' + cls + '" title="' + esc(w + " · " + topicOf(L.level, w) + (p.complete ? " · " + p.complete : "") + (p.summary ? "\n" + p.summary : "")) + '"></i>';
      }).join("") + "</div></div>"
      + '<div class="hist-sum"><span class="pill acc">🙋 ' + (en ? "Attended " : "出席 ") + att + '</span><span class="pill">' + (en ? "Absent " : "缺席 ") + ab + '</span><span class="pill ok">✅ ' + (en ? "Done " : "完成 ") + base + '</span><span class="pill ok">⭐ ' + (en ? "Challenges " : "挑战 ") + chal + "</span></div>"
      + (Object.keys(W).some(function (w) { return W[w].summary; }) ? foldHTML("hist_" + L.id, false, "💬 " + (en ? "Teacher notes" : "老师的总结"), '<div class="evlist">' + WEEKS.filter(function (w) { return W[w] && W[w].summary; }).map(function (w) { return '<div class="ev"><span><b>' + w + "</b> " + esc(W[w].summary) + "</span></div>"; }).join("") + "</div>", "") : "")
      + "</div>";
  }).join("");
}
async function historySheet(sid) {
  var s = findStudent(sid) || (T.leftStudents || []).filter(function (x) { return x.id === sid; })[0];
  var b = openSheet("<h2>📜 " + esc(s ? s.name : "") + " 的历年纪录</h2><div id=\"hsBody\"><div class=\"loading\"><i></i><i></i><i></i></div></div>");
  var r = await sb.rpc("student_history", { p_student: sid });
  var box = b.querySelector("#hsBody"); if (!box) return;
  box.innerHTML = r.error ? '<div class="err">' + esc(friendlyDbError(r.error)) + "</div>" : historyHTML(r.data.list, false);
}
async function stuHistory() {
  var en = LANG === "en";
  $("app").innerHTML = whoHTML() + progSeg("h") + "<h1>📜 " + (en ? "Past levels" : "历年纪录") + '</h1><div id="hsBody"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  var r = await sb.rpc("my_history");
  var box = $("hsBody"); if (!box) return;
  box.innerHTML = r.error ? '<div class="card"><div class="err">' + esc(/my_history/.test(r.error.message || "") ? "还没跑 setup3n.sql" : friendlyDbError(r.error)) + "</div></div>" : historyHTML(r.data.list, en);
}
