/* V9.0 🎮 问答与游戏：共用导航（标题 / 班级 / 分页）+ 总览页
   班级只选一次（UI.qgCid），每个分页进来都跟着这个班。 */
var QG_KEYS = ["qg", "quiz", "prac", "chal", "games", "stars", "pets", "petskills", "friends"];
var QG_TABS = [["qg", "总览"], ["quiz", "当堂问答"], ["prac", "语法练习"], ["chal", "挑战"], ["games", "小游戏"], "|", ["stars", "星星榜"], "|", ["pets", "宠物"], ["petskills", "宠物技能"], ["friends", "好友"]];

function qgClasses() { return (typeof classesByNow === "function" ? classesByNow() : (T.classes || [])).filter(function (c) { return !c.archived; }); }
// 现在选的班：之前选过的 → 正在上课的 → 第一个
function qgCid() {
  var list = qgClasses();
  if (UI.qgCid && list.some(function (c) { return c.id === UI.qgCid; })) return UI.qgCid;
  var live = list.filter(function (c) { return typeof inClassToday === "function" && inClassToday(c) && !c.demo; })[0];
  var first = list.filter(function (c) { return !c.demo; })[0] || list[0];
  UI.qgCid = live ? live.id : (first ? first.id : "");
  return UI.qgCid;
}
// 选班：每个分页自己的「现在的班」一起换
function qgPick(id) {
  UI.qgCid = id;
  var c = findClass(id) || {};
  if (typeof QA !== "undefined") { QA.cid = id; if (c.level) QA.bl = c.level; }
  if (typeof PR !== "undefined") PR.cid = id;
  if (typeof CHT !== "undefined") CHT.cid = id;
  if (typeof PSK !== "undefined") PSK.cid = id;
  if (typeof SPICK !== "undefined") { try { SPICK = id; } catch (e) {} }
  if (typeof FA !== "undefined" && c.level) FA.lv = c.level;
  if (typeof route === "function") route();
}
function qgSync() {   // 分页进来时：照共用的班设好
  var id = qgCid(); if (!id) return "";
  var c = findClass(id) || {};
  if (typeof QA !== "undefined" && !c.demo) { if (QA.cid !== id) { QA.cid = id; QA.bl = c.level; } }
  if (typeof PR !== "undefined") PR.cid = id;
  if (typeof CHT !== "undefined") CHT.cid = id;
  if (typeof PSK !== "undefined" && !c.demo) PSK.cid = id;
  if (typeof FA !== "undefined" && c.level && FA.lv !== c.level && !c.demo) FA.lv = c.level;
  if (typeof SPICK !== "undefined") SPICK = id;
  return id;
}
function qgDue(c) { return !!(c && !c.demo && typeof gamesDue === "function" && gamesDue(c).length); }
function qgNavHTML(active) {
  var cid = qgSync(), list = qgClasses();
  var dot = typeof navDots === "function" ? navDots() : {};
  var seg = '<div class="seg t2-cls">' + list.map(function (c) {
    var n = typeof studentsOf === "function" ? studentsOf(c).length : 0;
    return '<button type="button" class="' + (c.id === cid ? "on" : "") + '" onclick="qgPick(' + jsq(c.id).replace(/"/g, "&quot;") + ')">' + esc(c.name) + (c.demo ? " · 体验班" : "") + "<small>" + n + "</small>" + (qgDue(c) ? '<span class="segdot" title="这班有本周该开的游戏"></span>' : "") + "</button>";
  }).join("") + "</div>";
  var tabs = '<div class="seg t2-tabs qg-tabs">' + QG_TABS.map(function (t) {
    if (t === "|") return '<i class="qg-sep" aria-hidden="true"></i>';
    var red = t[0] === "games" && qgDue(list.filter(function (c) { return c.id === cid; })[0]);
    return '<button type="button" class="' + (active === t[0] ? "on" : "") + '" onclick="go(\'#/t/' + t[0] + '\')">' + t[1] + (red ? '<span class="segdot"></span>' : "") + "</button>";
  }).join("") + "</div>";
  return '<div class="qg-nav"><div class="t2-head"><h1>🎮 问答与游戏</h1></div>' + (list.length ? '<div class="t2-clsrow">' + seg + "</div>" : "") + '<div class="t2-bar">' + tabs + "</div></div>";
}

/* ---------- 总览 ---------- */
async function pageQg() {
  var app = $("app"); if (!app || !T) return;
  app.innerHTML = qgNavHTML("qg") + '<div id="qgMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  try { await Promise.all([typeof loadQuizOpen === "function" ? loadQuizOpen() : null, typeof pracTeacherLoad === "function" && !T.pracBank ? pracTeacherLoad() : null]); } catch (e) {}
  if (location.hash !== "#/t/qg") return;
  qgDraw();
}
function qgDraw() {
  var el = $("qgMain"); if (!el) return;
  var c = findClass(qgCid());
  if (!c) { el.innerHTML = '<div class="card">' + emptyState("none", "还没有班", "先去时间表开班。") + "</div>"; return; }
  var id = jsq(c.id), wk = c.week || "W1", n = studentsOf(c).length, demo = !!c.demo;
  var qo = (T.quizOpen || {})[c.id];
  var left = '<div class="card t2-m"><small>这一课</small><b>' + esc(wk) + '</b><div class="r2-sub">' + esc(topicOf(c.level, wk) || "") + (((c.sessions || {})[wk]) ? " · " + esc(String(c.sessions[wk]).slice(5).replace("-", "/")) : "") + "</div></div>"
    + '<div class="card t2-m"><small>学生</small><b>' + n + " 人</b></div>"
    + (qo ? '<div class="card t2-m"><small>当堂问答交了</small><b>' + (qo.done || 0) + " / " + n + "</b></div>" : "");
  var tile = function (ic, title, pill, sub, btns, go_) {
    return '<div class="card qg-tile"><div class="qg-th"><b>' + ic + " " + title + "</b>" + pill + '<span class="sp"></span><button type="button" class="t2-b" title="打开" onclick="go(\'#/t/' + go_ + '\')">›</button></div><div class="qg-sub">' + sub + '</div><div class="qg-btns">' + btns + "</div></div>";
  };
  var pl = function (k, t) { return '<span class="qg-pl ' + k + '">' + t + "</span>"; };
  var tiles = [];
  // 📝 当堂问答
  if (demo) tiles.push(tile("📝", "当堂问答", pl("gr", "体验班没有"), "体验班不开当堂问答。", "", "quiz"));
  else tiles.push(tile("📝", "当堂问答", qo ? pl("g", "● 开着") : pl("gr", "没开"), qo ? "交了 " + (qo.done || 0) + " / " + n + " · " + esc(qo.week || wk) : esc(wk) + " · 本周 5 题 + 上周 5 题",
    qo ? '<button class="btn ghost sm" type="button" onclick="QA.cid=' + id + ';QA.autoRace=true;go(\'#/t/quiz\')">📽 投影</button><button class="btn red sm" type="button" onclick="qaClose(' + id + ').then(function(){if(location.hash===\'#/t/qg\')pageQg()})">■ 关掉</button>'
       : '<button class="btn sm" type="button" onclick="qaOpen(' + id + ').then(function(ok){if(ok&&location.hash===\'#/t/qg\')pageQg()})">▶ 开放问答</button>', "quiz"));
  // ✏️ 语法练习
  var pn = typeof pracN === "function" ? pracN(c.level, wk) : 0;
  var pOpen = pn && typeof pracIsOpen === "function" && (pracIsOpen(c, wk) || (typeof pracAuto === "function" && pracAuto(c, wk)));
  tiles.push(tile("✏️", "语法练习", !pn ? pl("gr", "没题库") : pOpen ? pl("g", "开着") : pl("gr", "没开"), pn ? esc(wk) + " 有 " + pn + " 题" : esc(c.level) + " " + esc(wk) + " 还没有语法练习题",
    pn && !demo && typeof pracBtnHTML === "function" ? pracBtnHTML(c).replace(/class="btn( ghost)?"/, 'class="btn$1 sm"') : "", "prac"));
  // 🧩 挑战
  tiles.push(tile("🧩", "挑战", pl("gr", esc(wk)), "🕵️ 代码侦探、🔌 接线挑战：那一课上课当天自动解锁，之前的可以补做。", '<button class="btn ghost sm" type="button" onclick="go(\'#/t/chal\')">看谁做了 ›</button>', "chal"));
  // 🎮 小游戏
  var gd = typeof gamesDue === "function" ? gamesDue(c) : [], gOpen = (c.games || []).length;
  tiles.push(tile("🎮", "小游戏", gd.length ? pl("y", "这一课该开 " + gd.length + " 个") : pl(gOpen ? "g" : "gr", "开了 " + gOpen + " 个"),
    gd.length ? esc(gd.map(function (g) { return typeof gameName === "function" ? gameName(g) : g; }).join("、")) : (gOpen ? "学生在「互动」玩得到。" : "还没开放游戏。"),
    gd.length ? '<button class="btn sm" type="button" onclick="gamesOpenDue(' + id + ')">▶ 开这一课的游戏</button>' : '<button class="btn ghost sm" type="button" onclick="go(\'#/t/games\')">管理游戏 ›</button>', "games"));
  // 🧠 宠物技能
  var pet = demo ? "" : '<div class="card qg-tile qg-wide"><div class="qg-th"><b>🧠 宠物技能</b><span class="sp"></span><button type="button" class="t2-b" onclick="go(\'#/t/petskills\')">›</button></div><div class="qg-sub">学生的宠物快忘记哪几课了 → 课堂上可以带全班复习。</div><div class="qg-btns"><button class="btn ghost sm" type="button" onclick="go(\'#/t/petskills\')">看建议先复习哪几课 ›</button><button class="btn ghost sm" type="button" onclick="go(\'#/t/stars\')">⭐ 星星榜 ›</button></div></div>';
  el.innerHTML = '<div class="t2-grid"><div class="t2-left">' + left + '</div><div class="qg-tiles">' + tiles.join("") + pet + "</div></div>";
}
