/* =================================================================
   course.js · 📘 课程编辑（#/t/course）
   - 课程表在数据库（course_weeks / course_settings，setup_course.sql）
   - 每一周一张卡：主题、挑战1、挑战2、作品、类型、备注、零件（inv_bom）、简报 / 程序链接（course_links）
   - 有班上过的周 🔒 锁住（数据库也会挡）
   - 🔄 重新扫描链接：叫 IoT 账号的 Apps Script（课程链接扫描.gs），没扫完会自己接着扫；
     断掉了就按「▶ 继续扫」，从上次的进度接下去
   - Apps Script 网址和 token 存在 app_settings（只有老师读得到），不放 config.js
   ================================================================= */
var CRS = { lv: "", rows: null, links: null, bom: null, items: null, cfg: null, scan: null, busy: false, onlyIssue: false, err: "" };

(function () {
  var css = ""
    + ".crs-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}"
    + ".crs-wk{border:1px solid var(--line);border-radius:16px;background:var(--panel);padding:12px 14px;margin-top:10px}"
    + ".crs-wk.lock{background:var(--panel2)}.crs-wk.off{opacity:.62}"
    + ".crs-hd{display:flex;gap:10px;align-items:flex-start}.crs-hd .w{font-family:var(--mono);font-weight:900;color:var(--accent);min-width:42px;font-size:15px}"
    + ".crs-hd .t{flex:1;min-width:0}.crs-hd .t b{font-size:15px}"
    + ".crs-tag{display:inline-block;font-size:11.5px;font-weight:800;border-radius:999px;padding:1px 8px;margin-left:6px;border:1px solid var(--line);background:var(--panel2);vertical-align:2px}"
    + ".crs-tag.lk{border-color:transparent;background:#fde68a;color:#78350f}.crs-tag.of{border-color:transparent;background:#fecdd3;color:#881337}"
    + ".crs-ln{font-size:13.5px;margin-top:4px;color:var(--ink2)}.crs-ln i{font-style:normal;color:var(--ink3);font-weight:700;margin-right:4px}"
    + ".crs-sec{margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}.crs-sec>small{color:var(--ink3);font-weight:800;min-width:34px}"
    + ".crs-chip{display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:700;border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:2px 9px;color:var(--ink);text-decoration:none;max-width:100%}"
    + ".crs-chip:hover{border-color:var(--accent)}.crs-chip.t{border-style:dashed}.crs-chip.bad{border-color:var(--bad);color:var(--bad)}"
    + ".crs-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".crs-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}"
    + ".crs-um{font-size:12.5px;color:var(--ink3);margin-top:4px;word-break:break-all}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

function crsW(w) { var m = /^W0*(\d{1,2})$/i.exec(String(w || "")); return m ? "W" + Number(m[1]) : ""; }
function crsRow(wk) { return (CRS.rows || []).filter(function (r) { return r.week === wk; })[0] || null; }
function crsLinks(wk) { return (CRS.links || []).filter(function (l) { return l.week === wk; }); }
function crsBomOf(wk) { return (CRS.bom || []).filter(function (b) { return b.week === wk; }); }
function crsItemName(id) { var it = (CRS.items || []).filter(function (x) { return x.id === id; })[0]; return it ? it.name : id; }

// 这一周有没有班上过（含已归档；体验班不算）——数据库也会再检查一次
function crsTaught(lv, wk) {
  var today = todayMYT();
  return ((T && T.classes) || []).some(function (c) {
    var d = String((c.sessions || {})[wk] || "");
    return c.level === lv && !c.demo && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today;
  });
}
function crsLocked(lv, wk) { var r = crsRow(wk); return crsTaught(lv, wk) && !(r && r.unlocked); }
function crsOff(lv, wk) { return typeof schOff === "function" && schOff(lv).indexOf(wk) >= 0; }

// 一周有什么问题（给「只看有问题的周」用）
function crsIssues(wk) {
  var L = crsLinks(wk), out = [];
  if (!(crsRow(wk) || {}).topic) out.push("没有主题");
  if (CRS.links && CRS.links.length && !L.some(function (l) { return (l.kind === "deck" || l.kind === "pdf") && l.audience === "student"; })) out.push("没有学生简报");
  if (L.some(function (l) { return l.audience === "student" && !l.link_ok; })) out.push("学生链接没开");
  if (L.some(function (l) { return l.audience === "teacher" && l.link_ok; })) out.push("🚨 老师的文件链接开着");
  return out;
}

/* ---------- 载入 ---------- */
async function crsLoad() {
  var lv = CRS.lv;
  var res = await Promise.all([
    sb.from("course_weeks").select("*").eq("level", lv),
    sb.from("course_links").select("*").eq("level", lv),
    sb.from("inv_bom").select("level,week,item_id,qty").eq("level", lv),
    sb.from("inv_items").select("id,name"),
    sb.from("app_settings").select("value").eq("key", "drive_scan").maybeSingle(),
    sb.from("course_links").select("scanned_at").order("scanned_at", { ascending: false }).limit(1),
    sb.from("course_learn").select("week,learn").eq("level", lv),
  ]);
  CRS.learn = {}; if (res[6] && !res[6].error) (res[6].data || []).forEach(function (x) { CRS.learn[x.week] = x.learn; });
  if (res[0].error) { CRS.err = /course_weeks|relation|does not exist|schema cache/i.test(res[0].error.message || "") ? "还没跑 setup_course.sql（在 Supabase SQL Editor 跑一次）。" : friendlyDbError(res[0].error); return; }
  CRS.err = "";
  CRS.rows = res[0].data || [];
  CRS.links = res[1].error ? [] : (res[1].data || []);
  CRS.bom = res[2].error ? [] : (res[2].data || []).map(function (b) { return { week: b.week, item: b.item_id, qty: b.qty }; });
  CRS.items = res[3].error ? [] : (res[3].data || []);
  CRS.cfg = (res[4].data && res[4].data.value) || null;
  CRS.lastScan = (res[5].data && res[5].data[0] && res[5].data[0].scanned_at) || "";
}

async function pageCourse() {
  if (!CRS.lv) {
    var lvs = ((T && T.classes) || []).filter(function (c) { return !c.archived && !c.demo; }).map(function (c) { return c.level; });
    CRS.lv = LEVELS.filter(function (x) { return lvs.indexOf(x) >= 0; })[0] || "L1";
  }
  $("app").innerHTML = crsHead() + '<div id="crsMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  await crsLoad();
  crsDraw();
}
function crsHead() {
  var ip = infoPair("一课一行：简报、程序链接有没有开好、零件、开给学生到哪里。按 <b>▾</b> 看全部链接和每个班的开放进度。<br>"
    + "<b>🔒 上过了</b>：有任何一个班上过那一课，内容就锁住不能改（每周「学到什么」还是可以改）。<br>"
    + "<b>链接</b>：按「🔄 扫描简报链接」，叫 Apps Script 扫 Google Drive，按文件名（L1_W01_…、W02_Task01…）对进每一课。红色 🔒 = 学生的文件还没开「知道链接的人可以查看」。<br>"
    + "<b>零件</b>跟「零件库存 → 每周零件」是同一份。");
  return resNavHTML("course", ip);
}
// V9.0 教学资源导航：每一课 / 发文件（发文件页也用）
function resNavHTML(tab, ip) {
  return '<div class="t2-head"><h1>📚 教学资源</h1><span class="sp"></span><div class="row t2-tools">' + (ip ? ip.btn : "")
    + (tab === "course" ? '<button class="btn ghost sm" type="button" onclick="crsCfgSheet()">⚙️ 扫描设定</button><button class="btn sm" id="crsScanBtn" type="button" onclick="crsScan(true)"' + (CRS.busy ? " disabled" : "") + ">🔄 扫描简报链接</button>" : "")
    + '</div></div><div class="t2-bar"><div class="seg t2-tabs"><button type="button" class="' + (tab === "course" ? "on" : "") + '" onclick="go(\'#/t/course\')">每一课</button><button type="button" class="' + (tab === "files" ? "on" : "") + '" onclick="go(\'#/t/files\')">发文件</button></div></div>' + (ip ? ip.box : "");
}

function crsDraw() {
  var el = $("crsMain"); if (!el) return;
  if (CRS.err) { el.innerHTML = '<div class="card"><div class="err">' + esc(CRS.err) + "</div></div>"; return; }
  var lv = CRS.lv, h = "";

  // ---- 课程表来源 ----
  if (!CRS.rows.length || COURSE_SRC !== "db") {
    h += '<div class="card glow"><h2>📥 先把课程表搬进数据库</h2>'
      + '<div class="sub">' + (COURSE_SRC === "db" ? "这个 Level 在数据库里还没有资料。" : "现在 app 还在用旧的 course.json。搬一次之后就在这一页改，不用再上传 course.json。") + "</div>"
      + (COURSE && COURSE_SRC !== "db" ? '<div class="acts"><button class="btn" onclick="crsImport(COURSE)">📥 把现在用的 course.json 搬进数据库</button></div>' : "")
      + '<div class="filerow" style="margin-top:10px"><input type="file" id="crsUp" accept=".json,application/json"><button class="btn ghost" onclick="crsImportFile()">📥 选 course.json 导入</button></div>'
      + '<div class="muted" style="margin-top:6px">已经上过的周不会被盖掉。</div></div>';
  }

  // ---- 链接扫描：有消息才显示 ----
  var L = CRS.links || [], stuClosed = L.filter(function (l) { return l.audience === "student" && !l.link_ok; }).length;
  var teaOpen = L.filter(function (l) { return l.audience === "teacher" && l.link_ok; }).length;
  var scanMsg = crsScanStHTML() + (teaOpen ? '<div class="err" style="margin-top:8px">🚨 ' + lv + " 有 " + teaOpen + " 个老师的文件，知道链接的人就看得到。去 Drive 把上层文件夹的共享改回「受限制」。</div>" : "")
    + (stuClosed ? '<div class="err" style="margin-top:8px">' + lv + " 有 " + stuClosed + " 个学生的文件还没开链接（学生点不开）。在 Apps Script 跑 shareStudentFiles。</div>" : "");
  h += '<div id="crsScanSt">' + (scanMsg ? '<div class="card" style="margin-bottom:10px">' + scanMsg + "</div>" : "") + "</div>";

  // ---- Level ----
  h += '<div class="t2-clsrow"><div class="seg t2-cls">' + LEVELS.map(function (l) { return '<button type="button" class="' + (lv === l ? "on" : "") + '" onclick="CRS.lv=\'' + l + '\';CRS.open={};pageCourse()">' + l + "</button>"; }).join("") + "</div></div>";

  // ---- 左：数字　右：一课一行 ----
  var offN = WEEKS.filter(function (w) { return crsOff(lv, w); }).length;
  var issueW = WEEKS.filter(function (w) { return !crsOff(lv, w) && crsIssues(w).length; });
  var noBom = WEEKS.filter(function (w) { return !crsOff(lv, w) && !crsBomOf(w).length; });
  var left = '<div class="card t2-m"><small>' + esc(lv) + ' 课程</small><b>' + (WEEKS.length - offN) + ' 课</b>' + (offN ? '<div class="r2-sub">' + esc(WEEKS.filter(function (w) { return crsOff(lv, w); }).join("、")) + " 停用</div>" : "") + "</div>"
    + '<div class="card t2-m"><small>链接有问题</small><b' + (issueW.length ? ' style="color:#b42318"' : "") + ">" + issueW.length + "</b>" + '<div class="r2-sub">' + (issueW.length ? esc(issueW.slice(0, 6).join("、")) + (issueW.length > 6 ? " …" : "") + " · " : "") + (CRS.lastScan ? "最后扫描 " + esc(fmtTime(CRS.lastScan)) : "还没扫描过") + "</div></div>"
    + '<div class="card t2-m"><small>没零件清单</small><b' + (noBom.length ? ' style="color:#b45309"' : "") + ">" + noBom.length + "</b></div>"
    + '<div class="card t2-m"><label class="t2-only"><input type="checkbox" ' + (CRS.onlyIssue ? "checked" : "") + ' onchange="CRS.onlyIssue=this.checked;crsDraw()"> 只看有问题的</label></div>';
  var cls = ((T && T.classes) || []).filter(function (c) { return c.level === lv && !c.archived && !c.demo; });
  var rows = WEEKS.filter(function (wk) { return !CRS.onlyIssue || crsIssues(wk).length; }).map(function (wk) { return crsRow2HTML(lv, wk, cls); }).join("");
  if (!rows) rows = '<div class="muted" style="padding:16px">没有问题 👍 每一课都有主题、学生简报，链接也都开好了。</div>';
  h += '<div class="t2-grid"><div class="t2-left">' + left + '</div><div class="card t2-tbl r2-tbl"><div class="r2-tr r2-th"><span>课</span><span>课程</span><span>简报 / 程序</span><span>零件</span><span>开给学生</span><span></span></div>' + rows + "</div></div>";
  el.innerHTML = h;
}

CRS.open = CRS.open || {};
function crsRow2HTML(lv, wk, cls) {
  var r = crsRow(wk) || {}, locked = crsLocked(lv, wk), off = crsOff(lv, wk), L = crsLinks(wk), b = crsBomOf(wk);
  var decks = L.filter(function (l) { return (l.kind === "deck" || l.kind === "pdf") && l.audience === "student"; });
  var codes = L.filter(function (l) { return l.kind === "code" && l.audience === "student"; });
  var scanned = (CRS.links || []).length > 0;
  var st = function (name, list) {
    if (!scanned) return '<span class="r2-mu">' + name + " —</span>";
    if (!list.length) return '<span class="r2-bad">' + name + " ✗</span>";
    return list.some(function (l) { return !l.link_ok; }) ? '<span class="r2-bad" title="有学生的文件链接还没开">' + name + " 🔒</span>" : '<span class="r2-ok">' + name + " ✓</span>";
  };
  var rel = off ? '<span class="pl gr">⛔ 停用</span>' : cls.map(function (c) {
    var ch = crsChain(lv, wk), txt, k;
    if (crsAutoOpen(c, wk)) { var chs = ch.filter(function (t) { return /^挑战/.test(t); }), on = chs.filter(function (t) { return crsIsRel(c.id, wk, t); }).length; txt = "上过了" + (chs.length ? " · 挑战 " + on + "/" + chs.length : ""); k = "g"; }
    else if (!ch.length) { txt = "没有程序"; k = "gr"; }
    else { var n = crsOpenN(c, wk); txt = n >= ch.length ? "全开了" : n ? "开了 " + n + "/" + ch.length : (((c.sessions || {})[wk]) ? "还没开" : "还没上"); k = n >= ch.length ? "g" : n ? "y" : "gr"; }
    return '<span class="pl ' + k + '" title="' + esc(c.name) + '">' + (cls.length > 1 ? esc(c.name) + " " : "") + esc(txt) + "</span>";
  }).join("");
  var open = !!CRS.open[wk];
  var h = '<div class="r2-row' + (off ? " off" : "") + (open ? " open" : "") + '" id="crs-' + wk + '"><div class="r2-tr">'
    + '<span class="r2-w">' + wk + "</span>"
    + '<div class="r2-t"><b>' + esc(r.topic || "—") + "</b>" + (locked ? ' <span class="r2-tag" title="有班上过，内容锁住">🔒</span>' : "")
    + ((r.ch1 || r.ch2) ? '<div class="r2-ch">' + [r.ch1, r.ch2].filter(Boolean).map(function (x, i) { return "★" + (i + 1) + " " + esc(x); }).join(" · ") + "</div>" : "") + "</div>"
    + "<span>" + st("简报", decks) + " · " + st("程序", codes) + "</span>"
    + "<span>" + (b.length ? "🧰 " + b.length + " 项" : '<span class="r2-mu">没设</span>') + "</span>"
    + '<span class="r2-rel">' + (rel || '<span class="r2-mu">没有班</span>') + "</span>"
    + '<span class="r2-acts"><button type="button" class="t2-b" title="看全部链接、开放进度" onclick="CRS.open[\'' + wk + '\']=!CRS.open[\'' + wk + '\'];crsDraw()">' + (open ? "▴" : "▾") + "</button>"
    + '<button type="button" class="t2-b" onclick="crsEdit(\'' + wk + '\')">' + (locked ? "🔒 内容" : "✎ 内容") + "</button>"
    + '<button type="button" class="t2-b" onclick="crsBom(\'' + wk + '\')">🧰 零件</button></span></div>';
  if (open) {
    var allD = L.filter(function (l) { return l.kind === "deck" || l.kind === "pdf"; });
    var allC = L.filter(function (l) { return l.kind === "code"; }).sort(function (a, b) { return crsTaskRank(a.task) - crsTaskRank(b.task) || String(a.task).localeCompare(String(b.task)) || (a.audience === "student" ? -1 : 1); });
    h += '<div class="r2-more">'
      + (r.work ? '<div class="crs-ln"><i>作品</i>' + esc(r.work) + "</div>" : "") + (r.note ? '<div class="crs-ln"><i>备注</i>' + esc(r.note) + "</div>" : "")
      + '<div class="crs-sec"><small>简报</small>' + (allD.length ? allD.map(crsChip).join("") : '<span class="muted" style="font-size:12.5px">没有</span>') + "</div>"
      + '<div class="crs-sec"><small>程序</small>' + (allC.length ? allC.map(crsChip).join("") : '<span class="muted" style="font-size:12.5px">没有</span>') + "</div>"
      + '<div class="crs-sec"><small>零件</small>' + (b.length ? b.map(function (x) { return '<span class="crs-chip"><span>' + esc(crsItemName(x.item)) + " ×" + x.qty + "</span></span>"; }).join("") : '<span class="muted" style="font-size:12.5px">没有零件清单</span>') + "</div>"
      + crsRelRowHTML(lv, wk) + "</div>";
  }
  return h + "</div>";
}
function crsScanStHTML() {
  var s = CRS.scan;
  if (!s) return "";
  if (s.state === "run") return '<div class="okbox" style="margin-top:8px">⏳ ' + esc(s.msg || "扫描中…") + "</div>";
  if (s.state === "fail") return '<div class="err" style="margin-top:8px">⚠ ' + esc(s.msg) + "</div>"
    + (s.canContinue ? '<div class="crs-bar"><button class="btn" onclick="crsScan(false)">▶ 继续扫</button><span class="muted" style="font-size:13px">从上次的进度接下去，不会从头来</span></div>' : "");
  if (s.state === "done") {
    var um = s.unmatched || [];
    return '<div class="okbox" style="margin-top:8px">✅ ' + esc(s.msg) + "</div>"
      + (s.errors && s.errors.length ? '<div class="err" style="margin-top:6px">' + s.errors.map(esc).join("<br>") + "</div>" : "")
      + (um.length ? '<details style="margin-top:6px"><summary class="muted" style="cursor:pointer">认不出的 ' + um.length + " 个（不会放进任何一周）</summary>"
        + um.slice(0, 200).map(function (u) { return '<div class="crs-um">' + esc((u.path ? u.path + "/" : "") + u.name) + "</div>"; }).join("") + "</details>" : "");
  }
  return "";
}

function crsWeekHTML(lv, wk) {
  var r = crsRow(wk) || {}, locked = crsLocked(lv, wk), off = crsOff(lv, wk), L = crsLinks(wk), b = crsBomOf(wk);
  var tags = (locked ? '<span class="crs-tag lk">🔒 上过了</span>' : (crsTaught(lv, wk) ? '<span class="crs-tag lk">🔓 解锁中</span>' : ""))
    + (off ? '<span class="crs-tag of">⛔ 停用</span>' : "") + (r.kind ? '<span class="crs-tag">' + esc(r.kind) + "</span>" : "");
  var h = '<div class="crs-wk' + (locked ? " lock" : "") + (off ? " off" : "") + '" id="crs-' + wk + '"><div class="crs-hd"><span class="w">' + wk + '</span><div class="t"><b>' + esc(r.topic || "—") + "</b>" + tags;
  if (r.ch1) h += '<div class="crs-ln"><i>挑战1</i>' + esc(r.ch1) + "</div>";
  if (r.ch2) h += '<div class="crs-ln"><i>挑战2</i>' + esc(r.ch2) + "</div>";
  if (r.work) h += '<div class="crs-ln"><i>作品</i>' + esc(r.work) + "</div>";
  if (r.note) h += '<div class="crs-ln"><i>备注</i>' + esc(r.note) + "</div>";
  h += "</div></div>";

  // 简报 / 讲义
  var decks = L.filter(function (l) { return l.kind === "deck" || l.kind === "pdf"; });
  if (decks.length) h += '<div class="crs-sec"><small>简报</small>' + decks.map(crsChip).join("") + "</div>";
  // 程序：照任务排（Task1、Task2…、挑战1、挑战2、完整版、其他）
  var codes = L.filter(function (l) { return l.kind === "code"; }).sort(function (a, b) { return crsTaskRank(a.task) - crsTaskRank(b.task) || String(a.task).localeCompare(String(b.task)) || (a.audience === "student" ? -1 : 1); });
  if (codes.length) h += '<div class="crs-sec"><small>程序</small>' + codes.map(crsChip).join("") + "</div>";
  // 零件
  h += '<div class="crs-sec"><small>零件</small>' + (b.length ? b.map(function (x) { return '<span class="crs-chip"><span>' + esc(crsItemName(x.item)) + " ×" + x.qty + "</span></span>"; }).join("") : '<span class="muted" style="font-size:12.5px">没有零件清单</span>') + "</div>";

  h += crsRelRowHTML(lv, wk);
  h += '<div class="crs-acts"><button class="btn ghost sm" onclick="crsEdit(\'' + wk + '\')">' + (locked ? "🔒 看内容" : "✏️ 改内容") + "</button>"
    + '<button class="btn ghost sm" onclick="crsBom(\'' + wk + '\')">📋 改零件</button></div></div>';
  return h;
}
// 程序的顺序（跟数据库 course_task_rank 一样）：Task1, Task2… → 其他名字 → 完整版 → 挑战1 → 挑战2
function crsTaskRank(t) {
  var m;
  if ((m = /^Task(\d+)$/.exec(t || ""))) return Number(m[1]);
  if (t === "完整版") return 200;
  if ((m = /^挑战(\d+)$/.exec(t || ""))) return 300 + Number(m[1]);
  return 100;
}
function crsChip(l) {
  var label = l.kind === "code" ? (l.task ? crsTaskLabel(l.task) : l.title) : (l.kind === "pdf" ? "PDF" : "简报");
  var who = l.audience === "teacher" ? "👨‍🏫 " : "";
  var bad = (l.audience === "student" && !l.link_ok) || (l.audience === "teacher" && l.link_ok);
  var tip = l.name + (l.audience === "teacher" ? "（老师）" : "（学生）") + (l.audience === "student" && !l.link_ok ? " · 链接还没开，学生点不开" : "") + (l.audience === "teacher" && l.link_ok ? " · 🚨 老师的文件链接开着" : "");
  return '<a class="crs-chip' + (l.audience === "teacher" ? " t" : "") + (bad ? " bad" : "") + '" href="' + esc(l.url) + '" target="_blank" rel="noopener" title="' + esc(tip) + '">'
    + (bad ? "🔒 " : "") + "<span>" + esc(who + label) + "</span></a>";
}

/* ---------- 改一周 ---------- */
function crsEdit(wk) {
  var lv = CRS.lv, r = crsRow(wk) || {}, locked = crsLocked(lv, wk), dis = locked ? " disabled" : "";
  var b = openSheet("<h2>" + esc(lv + " " + wk) + (locked ? " 🔒" : "") + "</h2>"
    + (locked ? '<div class="err">已经有班上过这一周，锁住不能改。</div>' : "")
    + '<label>主题</label><input id="ceTopic" maxlength="200" value="' + esc(r.topic || "") + '"' + dis + ">"
    + '<label>挑战 1</label><textarea id="ceCh1" maxlength="500" rows="2"' + dis + ">" + esc(r.ch1 || "") + "</textarea>"
    + '<label>挑战 2</label><textarea id="ceCh2" maxlength="500" rows="2"' + dis + ">" + esc(r.ch2 || "") + "</textarea>"
    + '<div class="grid2"><div><label>作品名（家长月报用）</label><input id="ceWork" maxlength="100" value="' + esc(r.work || "") + '"' + dis + "></div>"
    + '<div><label>类型</label><select id="ceKind"' + dis + ">" + ["", "作品", "技能", "其他"].map(function (k) { return '<option value="' + k + '"' + (k === (r.kind || "") ? " selected" : "") + ">" + (k || "—") + "</option>"; }).join("") + "</select></div></div>"
    + '<label>学到什么（给家长看，上过的周也可以改）</label><input id="ceLearn" maxlength="120" placeholder="例如：超声波测距 · if / else · 串口除错" value="' + esc((CRS.learn || {})[wk] || "") + '">'
    + '<label>备注（只有老师看得到）</label><textarea id="ceNote" maxlength="1000" rows="2"' + dis + ">" + esc(r.note || "") + "</textarea>"
    + '<div class="acts"><button class="btn" id="ceSave">✔ 存</button><button class="btn ghost" onclick="closeSheets()">取消</button></div>');
  var sv = b.querySelector("#ceSave"); if (!sv) return;
  sv.onclick = async function () {
    sv.disabled = true;
    var v = function (id) { return b.querySelector(id).value; };
    var newLearn = v("#ceLearn").trim();
    if (newLearn !== ((CRS.learn || {})[wk] || "")) {
      var rl = await sb.rpc("course_learn_set", { p_level: lv, p_week: wk, p_learn: newLearn });
      if (rl.error) { sv.disabled = false; toast(/course_learn/.test(rl.error.message || "") ? "还没跑 setup_v8910_learn.sql" : friendlyDbError(rl.error), true); return; }
      CRS.learn[wk] = newLearn;
    }
    if (locked) { b.close(); toast("✔ 学到什么存好了"); crsDraw(); return; }
    var r2 = await sb.rpc("course_week_set", { p_level: lv, p_week: wk, p_topic: v("#ceTopic"), p_ch1: v("#ceCh1"), p_ch2: v("#ceCh2"), p_work: v("#ceWork"), p_kind: v("#ceKind"), p_note: v("#ceNote") });
    var j = r2.error ? { ok: false, error: friendlyDbError(r2.error) } : r2.data;
    if (!j || !j.ok) { sv.disabled = false; toast((j && j.error) || "不成功", true); return; }
    b.close(); toast("✔ " + lv + " " + wk + " 存好了");
    await loadCourseFromCloud();
    await crsLoad(); crsDraw();
    var el = $("crs-" + wk); if (el) el.scrollIntoView({ block: "center" });
  };
}

/* ---------- 零件：用零件库存页原本的编辑面板 ---------- */
async function crsBom(wk) {
  if (!INV.d) {
    var r = await sb.rpc("inv_data");
    if (r.error) { toast(/inv_data/.test(r.error.message || "") ? "零件库存还没设定（setup3m.sql）" : friendlyDbError(r.error), true); return; }
    INV.d = r.data;
  }
  INV.lv = CRS.lv;
  invBomEdit(wk);
}
async function crsAfterBom(lv, wk) {
  if (!/^#\/t\/course/.test(location.hash) || lv !== CRS.lv) return;
  await crsLoad(); crsDraw();
  var el = $("crs-" + wk); if (el) el.scrollIntoView({ block: "center" });
}

/* ---------- 从 course.json 导入 ---------- */
function crsSplitCh(text) {   // 跟 challengesOf 一样的拆法
  return String(text || "").split("★").slice(1).map(function (p) { return p.trim().replace(/^\/+|\/+$/g, "").trim(); }).filter(Boolean).slice(0, 2);
}
async function crsImportFile() {
  var f = (($("crsUp") || {}).files || [])[0];
  if (!f) { alertBox("先选 course.json"); return; }
  var j;
  try { j = JSON.parse(await f.text()); } catch (e) { alertBox("这个档案不是正确的 JSON：" + e.message); return; }
  crsImport(j);
}
async function crsImport(j) {
  if (!j || typeof j !== "object" || !j.curriculum) { alertBox("这个 JSON 里没有 curriculum，看起来不是 course.json。"); return; }
  var rows = [], per = {};
  Object.keys(j.curriculum).forEach(function (lv) {
    var d = j.curriculum[lv] || {}, w = d.w || [];
    w.forEach(function (wk, i) {
      var week = crsW(wk); if (!week) return;
      var ch = crsSplitCh((d.challenges || [])[i]);
      rows.push({ level: lv, week: week, topic: String((d.topics || [])[i] || ""), ch1: ch[0] || "", ch2: ch[1] || "", work: String((d.works || [])[i] || ""), kind: String((d.kinds || [])[i] || "") });
      per[lv] = (per[lv] || 0) + 1;
    });
  });
  if (!rows.length) { alertBox("course.json 里没有任何一周的资料。"); return; }
  var settings = {};
  ["game_weeks", "game_week_labels", "game_same_week", "grade_level", "takehome"].forEach(function (k) { if (j[k] != null) settings[k] = j[k]; });
  var ok = await ask({ title: "搬进数据库？", text: Object.keys(per).map(function (l) { return l + "：" + per[l] + " 周"; }).join("\n")
    + "\n\n另外：" + (Object.keys(settings).join("、") || "（没有其他设定）") + "\n\n已经有班上过的周不会被盖掉。", yes: "📥 搬进去" });
  if (!ok) return;
  var r = await sb.rpc("course_import", { p_rows: rows, p_settings: settings });
  var res = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (!res || !res.ok) { alertBox((res && res.error) || "不成功"); return; }
  if (j.game_weeks) { var s = await sb.rpc("sync_game_levels", { p_weeks: j.game_weeks }); if (s.error) toast("游戏 Level 没更新：" + friendlyDbError(s.error), true); }
  await loadCourseFromCloud();
  toast("✅ 搬好了：" + res.weeks + " 周" + (res.skipped ? "（" + res.skipped + " 周已经上过，没有盖掉）" : ""));
  await crsLoad(); crsDraw();
}

/* ---------- 扫描设定（网址 + token，只有老师读得到） ---------- */
function crsCfgSheet() {
  var c = CRS.cfg || {};
  var b = openSheet("<h2>⚙️ 扫描设定</h2>"
    + '<div class="sub">在 IoT 账号的 Apps Script「部署 → 网页应用程式」拿网址；token 是跑 setupToken 印出来的那串。存在数据库里只有老师看得到，不会放进 GitHub。</div>'
    + '<label>网页应用程式网址（…/exec）</label><input id="cfgUrl" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(c.url || "") + '">'
    + '<label>token</label><input id="cfgTok" type="password" autocomplete="off" placeholder="' + (c.token ? "（已经存了，不改就留空）" : "") + '">'
    + '<div class="acts"><button class="btn" id="cfgSave">✔ 存</button><button class="btn ghost" onclick="closeSheets()">取消</button></div>');
  b.querySelector("#cfgSave").onclick = async function () {
    var url = b.querySelector("#cfgUrl").value.trim(), tok = b.querySelector("#cfgTok").value.trim() || c.token || "";
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) { toast("网址不对：要 https://script.google.com/macros/s/…/exec", true); return; }
    if (!/^[A-Za-z0-9]{20,}$/.test(tok)) { toast("token 不对（setupToken 印出来的那串英文数字）", true); return; }
    var r = await sb.from("app_settings").upsert({ key: "drive_scan", value: { url: url, token: tok }, updated_at: new Date().toISOString() });
    if (r.error) { toast(friendlyDbError(r.error), true); return; }
    CRS.cfg = { url: url, token: tok };
    b.close(); toast("✔ 存好了");
  };
}

/* ---------- 🔄 扫描 ---------- */
function crsScanPaint() {
  var e = $("crsScanSt"), m = crsScanStHTML(); if (e) e.innerHTML = m ? '<div class="card" style="margin-bottom:10px">' + m + "</div>" : "";
  var btn = $("crsScanBtn"); if (btn) btn.disabled = CRS.busy;
}
// restart = true：丢掉旧进度从头扫；false：接着上次的进度（▶ 继续扫）
async function crsScan(restart) {
  if (CRS.busy) return;
  var c = CRS.cfg;
  if (!c || !c.url || !c.token) { crsCfgSheet(); toast("先填 Apps Script 的网址和 token", true); return; }
  CRS.busy = true;
  var t0 = Date.now();
  for (var round = 0; round < 8; round++) {
    CRS.scan = { state: "run", msg: (round ? "接着扫（第 " + (round + 1) + " 轮）…" : "扫描中…Google 那边在跑，大概 1–2 分钟，不要关这一页。") };
    crsScanPaint();
    var url = c.url + "?token=" + encodeURIComponent(c.token) + "&action=scan" + (restart && round === 0 ? "&restart=1" : "");
    var j;
    try {
      var resp = await fetch(url, { method: "GET", redirect: "follow", cache: "no-store" });
      j = await resp.json();
    } catch (e) {
      CRS.busy = false;
      CRS.scan = { state: "fail", canContinue: true, msg: "连不上 Apps Script（网络断了、网址不对，或 Google 那边超时）。进度有存起来。" };
      crsScanPaint(); return;
    }
    if (!j || !j.ok) {
      CRS.busy = false;
      var msg = (j && j.error) || "不知道的错误";
      if (/token/.test(msg)) msg += " → 按「⚙️ 扫描设定」重新贴 token";
      CRS.scan = { state: "fail", canContinue: !!(j && j.busy) || !/token/.test(msg), msg: msg };
      crsScanPaint(); return;
    }
    if (!j.done) {
      var p = j.progress || {};
      CRS.scan = { state: "run", msg: "扫了 " + (p.folders_done || 0) + " 个文件夹，还剩 " + (p.folders_left || 0) + " 个，接着扫…" };
      crsScanPaint();
      continue;
    }
    // 扫完：整份换掉
    var files = (j.files || []).map(function (f) {
      return { id: f.id, level: f.level, week: crsW(f.week), kind: f.kind, task: f.task || "", audience: f.audience, title: f.title || "", name: f.name, url: f.url, path: f.path || "", link_ok: !!f.link_ok, modified: f.modified || "" };
    }).filter(function (f) { return f.week; });
    var r = await sb.rpc("course_links_replace", { p_files: files });
    var res = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    CRS.busy = false;
    if (!res || !res.ok) { CRS.scan = { state: "fail", canContinue: false, msg: "扫完了但存不进数据库：" + ((res && res.error) || "") }; crsScanPaint(); return; }
    var stuClosed = files.filter(function (f) { return f.audience === "student" && !f.link_ok; }).length;
    var teaOpen = files.filter(function (f) { return f.audience === "teacher" && f.link_ok; }).length;
    CRS.scan = { state: "done", unmatched: j.unmatched || [], errors: j.errors || [],
      msg: "扫好了（" + Math.round((Date.now() - t0) / 1000) + " 秒）：对进 " + res.n + " 个文件" + ((j.unmatched || []).length ? "，认不出 " + j.unmatched.length + " 个" : "")
        + (stuClosed ? " · " + stuClosed + " 个学生文件还没开链接" : "") + (teaOpen ? " · 🚨 " + teaOpen + " 个老师文件链接开着" : "") };
    await crsLoad(); crsDraw();
    return;
  }
  CRS.busy = false;
  CRS.scan = { state: "fail", canContinue: true, msg: "扫了 8 轮还没扫完（文件太多）。进度有存起来。" };
  crsScanPaint();
}

/* =================================================================
   「完整版」开放（每个班、每一周分开）+ 学生端「📘 每周资料」
   setup_course2.sql：course_release、course_release_set、my_course_links
   ================================================================= */
// 学生版程序一样一样开：Task1 → Task2 → …（其他名字）→ 完整版 → 挑战1 → 挑战2；上课隔天整条自动开
// 老师：每个 Level × 周有哪些程序（照链的顺序）、每个班开到哪里（loadTeacher 时载入）
async function crsTeacherLoad() {
  if (!T) return;
  try {
    var r = await Promise.all([
      sb.from("course_links").select("level,week,task").eq("kind", "code").eq("audience", "student"),
      sb.from("course_release").select("*"),
    ]);
    var chain = {}, rel = {};
    if (!r[0].error) (r[0].data || []).forEach(function (x) { var k = x.level + "|" + x.week; chain[k] = chain[k] || []; if (chain[k].indexOf(x.task) < 0) chain[k].push(x.task); });
    Object.keys(chain).forEach(function (k) { chain[k].sort(crsTaskCmp); });
    if (!r[1].error) (r[1].data || []).forEach(function (x) { rel[x.class_id + "|" + x.week + "|" + (x.what || "完整版")] = true; });
    T.crsChain = chain; T.crsRel = rel;
  } catch (e) {}
}
function crsTaskCmp(a, b) { return crsTaskRank(a) - crsTaskRank(b) || String(a).localeCompare(String(b)); }
function crsChain(lv, wk) { return (T && T.crsChain && T.crsChain[lv + "|" + wk]) || []; }
function crsIsRel(cid, wk, task) { return !!(T && T.crsRel && T.crsRel[cid + "|" + wk + "|" + task]); }
// 这个班开到第几样（前面连续开着的数量）
function crsOpenN(c, wk) { var ch = crsChain(c.level, wk), n = 0; while (n < ch.length && crsIsRel(c.id, wk, ch[n])) n++; return n; }
// 这个班这一周已经过了上课那天 → 自动全开
function crsAutoOpen(c, wk) { var d = String((c && c.sessions || {})[wk] || ""); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < todayMYT(); }
// 「完整版」只是数据库里的名字；学生版 W0x_L2 现在是填空起点，画面上一律叫「作品版」（2026-12-21）
function crsTaskLabel(t) { var m; if ((m = /^Task(\d+)$/.exec(t || ""))) return "Task " + m[1]; if ((m = /^挑战(\d+)$/.exec(t || ""))) return "挑战 " + m[1]; if (t === "完整版") return "作品版"; return t; }
async function crsRelToggle(cid, wk, task, on) {
  var c = findClass(cid), nm = crsTaskLabel(task);
  if (!on) {
    var ch = c ? crsChain(c.level, wk) : [], after = ch.slice(ch.indexOf(task) + 1).filter(function (t) { return crsIsRel(cid, wk, t); });
    if (!(await ask({ title: "收回 " + nm + "？", text: (c ? c.name + " " : "") + wk + "：学生看不到 " + nm + (after.length ? "，后面的 " + after.map(crsTaskLabel).join("、") + " 也一起收回" : "") + "。\n（上课隔天还是会全部自动开。）", yes: "收回" }))) return;
  }
  var r = await sb.rpc("course_release_set", { p_class: cid, p_week: wk, p_on: !!on, p_what: task });
  var j = r.error ? { ok: false, error: /course_release_set|function/.test(r.error.message || "") ? "还没跑 setup_course3.sql" : friendlyDbError(r.error) } : r.data;
  if (!j || !j.ok) { toast((j && j.error) || "不成功", true); return; }
  T.crsRel = T.crsRel || {};
  if (on) T.crsRel[cid + "|" + wk + "|" + task] = true;
  else if (c) crsChain(c.level, wk).slice(crsChain(c.level, wk).indexOf(task)).forEach(function (t) { delete T.crsRel[cid + "|" + wk + "|" + t]; });
  toast(on ? "🔓 " + (c ? c.name + " " : "") + wk + " " + nm + " 开放了" : "🔒 收回了");
  if (/^#\/t\/course/.test(location.hash)) crsDraw(); else route();
}
// 课堂工作台：「🔓 开放 下一样」+「↩ 收回 上一样」（已经自动全开的周不出）
function crsRelBtnHTML(c) {
  if (!c || isDemoCls(c) || crsAutoOpen(c, c.week)) return "";
  var ch = crsChain(c.level, c.week); if (!ch.length) return "";
  var n = crsOpenN(c, c.week), h = "";
  var done = ch.slice(0, n).map(crsTaskLabel).join("、");
  if (n < ch.length) h += '<button class="btn" onclick="crsRelToggle(' + jsq(c.id) + "," + jsq(c.week) + "," + jsq(ch[n]) + ',true)" title="'
    + esc((done ? "已开放：" + done + "。" : "程序还没开放。") + "按一下让学生在「📚 资源」看得到 " + crsTaskLabel(ch[n]) + "（不按的话，上课隔天全部自动开）") + '">🔓 开放 ' + esc(crsTaskLabel(ch[n])) + "</button>";
  else h += '<span class="tc-status" title="' + esc("已开放：" + done) + '"><span></span>✅ ' + esc(c.week) + " 程序全开了</span>";
  if (n > 0) h += '<button class="btn ghost sm" onclick="crsRelToggle(' + jsq(c.id) + "," + jsq(c.week) + "," + jsq(ch[n - 1]) + ',false)" title="' + esc("已开放：" + done) + '">↩ 收回 ' + esc(crsTaskLabel(ch[n - 1])) + "</button>";
  return h;
}
// 📘 课程编辑页：每个班一行，照顺序显示开到哪里；点「下一样」开、点「最后开的」收
function crsRelRowHTML(lv, wk) {
  var ch = crsChain(lv, wk);
  var cls = ((T && T.classes) || []).filter(function (c) { return c.level === lv && !c.archived && !c.demo; });
  if (!ch.length || !cls.length) return "";
  return cls.map(function (c) {
    if (crsAutoOpen(c, wk)) {   // V9.0：上过了 → 程序自动开，挑战除外（要老师开）
      var chs = ch.filter(function (t) { return /^挑战/.test(t); });
      return '<div class="crs-sec"><small>' + esc(c.name) + '</small><span class="muted" style="font-size:12.5px">✅ 上过了，程序自动开放' + (chs.length ? "；挑战要另外开：" : "") + "</span>" + chs.map(function (t) {
        var on = crsIsRel(c.id, wk, t), lab = esc(crsTaskLabel(t));
        return '<button type="button" class="crs-chip' + (on ? "" : " t") + '" onclick="crsRelToggle(' + jsq(c.id) + "," + jsq(wk) + "," + jsq(t) + "," + (!on) + ')" title="' + (on ? "整班开着，按一下收回" : "按一下开给整班") + '"><span>' + (on ? "🔓 " : "🔒 ") + lab + "</span></button>";
      }).join("") + "</div>";
    }
    var n = crsOpenN(c, wk);
    return '<div class="crs-sec"><small title="这个班的程序开放进度">' + esc(c.name) + "</small>" + ch.map(function (t, i) {
      var lab = esc(crsTaskLabel(t));
      if (i < n) return i === n - 1
        ? '<button type="button" class="crs-chip" onclick="crsRelToggle(' + jsq(c.id) + "," + jsq(wk) + "," + jsq(t) + ',false)" title="开放了，按一下收回"><span>🔓 ' + lab + "</span></button>"
        : '<span class="crs-chip" title="开放了"><span>🔓 ' + lab + "</span></span>";
      if (i === n) return '<button type="button" class="crs-chip t" onclick="crsRelToggle(' + jsq(c.id) + "," + jsq(wk) + "," + jsq(t) + ',true)" title="下一样，按一下开放"><span>🔒 ' + lab + " ▸</span></button>";
      return '<span class="crs-chip t" style="opacity:.5" title="要先开前面的"><span>🔒 ' + lab + "</span></span>";
    }).join("") + "</div>";
  }).join("");
}

// 学生：📚 资源 页最上面
function stuCrsTask(t) {
  var m;
  if ((m = /^Task(\d+)$/.exec(t || ""))) return "Task " + m[1];
  if ((m = /^挑战(\d+)$/.exec(t || ""))) return studentText("挑战 " + m[1], "Challenge " + m[1]);
  if (t === "完整版") return studentText("作品版", "Project");
  return t;
}
// Student-only: keep real link targets, use the existing line-icon language.
function stuCrsResourceLink(l, icon, label) {
  return '<a class="v862-resource-link" href="' + esc(l.url) + '" target="_blank" rel="noopener" title="' + esc(l.name || label) + '">' + uiIcon(icon) + '<span>' + esc(label) + '</span></a>';
}
function stuCourseHTML() {
  var L = (S && S.course) || [];
  if (!L.length || ME.role !== "student") return "";
  var weeks = [];
  L.forEach(function (l) { if (weeks.indexOf(l.week) < 0) weeks.push(l.week); });
  var dOf = {}; L.forEach(function (l) { if (l.date && (!dOf[l.week] || l.date > dOf[l.week])) dOf[l.week] = l.date; });
  var cur = ME.class_week || "";
  weeks.sort(function (a, b) { return (b === cur) - (a === cur) || String(dOf[b] || "").localeCompare(String(dOf[a] || "")) || weekNum(b) - weekNum(a); });
  function wkHTML(wk) {
    var its = L.filter(function (l) { return l.week === wk; }), topic = topicOf(ME.level, wk) || "";
    var decks = its.filter(function (l) { return l.kind === "deck" || l.kind === "pdf"; });
    var codes = its.filter(function (l) { return l.kind === "code"; }).sort(function (a, b) { return crsTaskRank(a.task) - crsTaskRank(b.task) || String(a.task).localeCompare(String(b.task)); });
    return '<div class="crs-wk"><div class="crs-hd"><span class="w">' + esc(wk) + '</span><div class="t"><b>' + esc(topic || wk) + "</b></div></div>"
      + (decks.length ? '<div class="v862-resource-grid">' + decks.map(function (l) { return stuCrsResourceLink(l, l.kind === "pdf" ? "file" : "monitor", l.kind === "pdf" ? studentText("讲义", "Notes") : studentText("简报", "Slides")); }).join("") + "</div>" : "")
      + (codes.length ? '<div class="v862-resource-label">' + studentText("程序", "Code") + '</div><div class="v862-resource-grid">' + codes.map(function (l) { return stuCrsResourceLink(l, l.task === "完整版" ? "box" : /^挑战(\d+)$/.test(l.task || "") ? "puzzle" : "file", stuCrsTask(l.task) || l.title); }).join("") + "</div>" : "")
      + "</div>";
  }
  var recent = weeks.slice(0, 2), older = weeks.slice(2);
  return '<section class="card v862-weekly-materials"><div class="p52-sectionhead"><h2>' + uiIcon("book") + " " + studentText("每一课的资料", "Lesson materials") + " " + tipI(studentText("上过的每一课的简报和程序，在 Google Drive 打开。上课时老师开到哪里就看得到哪里；上完课隔天，那一课的程序会出现；挑战的程序要老师开才看得到。程序打开后按右上角的下载，再用 Arduino IDE 打开。", "Slides and code for every lesson you've had. During class you see what your teacher opens; the day after class, that lesson\'s code appears; challenge code appears only when your teacher opens it. They open in Google Drive — download the code and open it in Arduino IDE.")) + "</h2></div>"
    + recent.map(wkHTML).join("")
    + (older.length ? '<details style="margin-top:10px"><summary class="muted" style="cursor:pointer;font-weight:700">' + studentText("以前的 " + older.length + " 课", older.length + " earlier lessons") + "</summary>" + older.map(wkHTML).join("") + "</details>" : "")
    + "</section>";
}
