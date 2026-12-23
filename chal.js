/* =================================================================
   🧩 挑战：🕵️ 代码侦探 + 🔌 接线挑战（setup3i.sql）
   答案都在资料库：网页只拿得到题目，点了 / 交了才知道对错
   ================================================================= */
(function () {
  var css = ""
  + ".chalpg h1{margin:0}.chalpg .ccard{display:flex;align-items:center;gap:12px;cursor:pointer;padding:14px 16px;margin-bottom:10px}"
  + ".chalpg .ccard .ic{font-size:30px;line-height:1}.chalpg .ccard .sp{flex:1;min-width:0}.chalpg .ccard b{font-size:16px}"
  + ".chalpg .ccard.todo{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft),var(--shadow)}.chalpg .ccard.ok{opacity:.85}"
  + ".chalpg .wk{display:grid;grid-template-columns:52px 1fr 1fr;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line2)}"
  + ".chalpg .wk:first-child{border-top:0}.chalpg .wk b{font-family:var(--mono)}"
  + ".chalpg .wk button{text-align:left;background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:12px;padding:8px 10px;cursor:pointer;font-size:13px;min-height:40px}"
  + ".chalpg .wk button.done{border-color:var(--ok);background:var(--ok-soft)}.chalpg .wk .none{color:var(--ink3);font-size:12px}"
  /* 侦探 */
  + ".detpg .story{color:var(--ink2);line-height:1.6;margin:4px 0 0}.detpg .steps{display:flex;gap:6px;margin:12px 0 8px}.detpg .steps i{flex:1;height:6px;border-radius:6px;background:var(--line2)}.detpg .steps i.on{background:var(--accent)}.detpg .steps i.done{background:var(--ok)}"
  + ".detpg .ask{font-weight:800;margin:12px 0 8px;font-size:16px}"
  + ".detpg .code{background:#070d1a;border:1px solid var(--line);border-radius:14px;overflow:hidden;font-family:var(--mono);font-size:14px;color:#e6f0ff}"
  + ".detpg .ln{display:flex;cursor:pointer;border-left:4px solid transparent}.detpg .ln:hover{background:#0f1a30}"
  + ".detpg .ln .n{width:38px;text-align:right;padding:5px 8px 5px 0;color:#4b5d80;user-select:none;flex:none}.detpg .ln pre{margin:0;padding:5px 8px;white-space:pre-wrap;flex:1;font-family:inherit}"
  + ".detpg .ln.right{background:rgba(52,211,153,.16);border-left-color:#34d399}.detpg .ln.wrong{background:rgba(248,113,113,.16);border-left-color:#f87171;animation:dshake .35s}"
  + "@keyframes dshake{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}"
  + ".detpg .kw{color:#c084fc}.detpg .fn{color:#60a5fa}.detpg .num{color:#fbbf24}.detpg .str{color:#86efac}.detpg .cm{color:#64748b}"
  + ".detpg .opts{display:grid;gap:8px}.detpg .opts button{text-align:left;background:var(--panel2);border:1px solid var(--line);color:var(--ink);padding:12px 14px;border-radius:14px;font-family:var(--mono);font-size:14px;cursor:pointer;white-space:pre-wrap}"
  + ".detpg .opts button.right{border-color:var(--ok);background:var(--ok-soft)}.detpg .opts button.wrong{border-color:var(--bad);background:var(--bad-soft)}"
  + ".detpg .msg,.wirepg .msg{margin-top:10px;padding:12px 14px;border-radius:14px;line-height:1.6}.detpg .msg.ok,.wirepg .msg.ok{background:var(--ok-soft);border:1px solid var(--ok)}.detpg .msg.bad,.wirepg .msg.bad{background:var(--bad-soft);border:1px solid var(--bad)}.detpg .msg.hint{background:var(--warn-soft);border:1px solid var(--warn)}"
  + ".detpg .win,.wirepg .win{text-align:center;padding:16px;border-radius:18px;background:linear-gradient(135deg,var(--accent-soft),rgba(167,139,250,.15));border:1px solid var(--accent);margin-top:12px}.detpg .win b,.wirepg .win b{font-size:24px;display:block;margin:4px 0}"
  + ".detpg .stamp{display:inline-block;transform:rotate(-8deg);border:3px solid var(--ok);color:var(--ok);font-weight:900;padding:4px 14px;border-radius:10px;font-size:20px;letter-spacing:2px}"
  /* 接线 */
  + ".wirepg .bwrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin-top:10px}.wirepg .bwrap svg{min-width:820px}"
  + ".wirepg svg.board{width:100%;height:auto;background:#060b16;border:1px solid var(--line);border-radius:16px;margin-top:10px;touch-action:manipulation}"
  + ".wirepg .hit,.wirepg .pp{cursor:pointer}.wirepg .legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--ink3);margin-top:8px}.wirepg .legend i{display:inline-block;width:16px;height:6px;border-radius:3px;margin-right:4px;vertical-align:middle}"
  + ".wirepg .res{margin:0;padding-left:18px}.wirepg .res li{margin:4px 0}.wirepg .res .ok{color:var(--ok)}.wirepg .res .bad{color:var(--bad)}"
  + ".wtip{position:fixed;pointer-events:none;background:#0f172a;border:1px solid #22d3ee;color:#fff;font-weight:800;padding:6px 10px;border-radius:10px;font-size:14px;display:none;z-index:50}"
  /* 老师进度 */
  + ".chalgrid{overflow:auto}.chalgrid table{border-collapse:collapse;font-size:13px}.chalgrid th,.chalgrid td{border:1px solid var(--line2);padding:4px 6px;text-align:center;white-space:nowrap}"
  + ".chalgrid td.n{text-align:left;font-weight:700;position:sticky;left:0;background:var(--panel)}.chalgrid .c2{background:var(--ok-soft);color:var(--ok);font-weight:800}.chalgrid .c1{background:var(--warn-soft);color:var(--warn)}.chalgrid .c0{color:var(--ink3)}";
  var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
})();

function cT(zh, en) { return (typeof LANG !== "undefined" && LANG === "en") ? en : zh; }
function chalWeekParam() { var p = location.hash.split("/")[3] || ""; return /^W([1-9]|[12][0-9]|3[0-6])$/.test(p) ? p : ""; }

/* ---------------- 挑战首页 ---------------- */
var CHAL = null;
async function stuChal() {
  $("app").innerHTML = (ME.role === "student" ? whoHTML() : "") + '<div class="chalpg"><div class="row" style="gap:8px;align-items:center;margin-bottom:10px"><h1>🧩 ' + cT("挑战", "Challenges") + "</h1>"
    + tipI(esc(cT("每天 3 题 + 每周一个代码侦探、一个接线挑战。每题第一次过关有奖励：一次就过 +20 ⚡ +1 经验，其他 +10 ⚡。", "Daily 3 + one code case and one wiring puzzle a week. First clear only: first try +20 ⚡ +1 XP, otherwise +10 ⚡.")))
    + '</div><div id="saleBanner"></div><div id="dailyBanner"></div><div id="pracBanner"></div><div id="chalMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div></div>';
  if (ME.role === "student") { refreshDailyBanner(true); if (typeof refreshPracBanner === "function") refreshPracBanner("chal"); }
  var epoch=SESSION_EPOCH, el=$("chalMain"), r;
  try{r=await sb.rpc("chal_list");}catch(e){r={error:e};}
  if(!sessionAlive(epoch) || $("chalMain")!==el) return;
  if (r.error || !r.data || !r.data.ok) { el.innerHTML = '<div class="card"><div class="bad">' + esc(r.error ? friendlyDbError(r.error) : ((r.data && r.data.error) || cT("读不到", "Couldn't load"))) + "</div></div>" + chalGamesBtn(); return; }
  CHAL = r.data;
  var ws = CHAL.weeks || [], cur = "W" + CHAL.maxw, now = ws.filter(function (w) { return w.week === cur; })[0];
  var tasks=ws.flatMap(function(w){return [w.det,w.wire].filter(Boolean);}), done=tasks.filter(function(x){return x.done;}).length;
  var current=now?[now.det,now.wire].filter(Boolean):[], currentDone=current.filter(function(x){return x.done;}).length;
  var h='<div class="g4-hero"><div><small>'+cT("本周学习挑战","This week’s challenges")+'</small><h2>'+currentDone+' / '+current.length+'</h2><div class="g4-meter"><i style="width:'+(current.length?currentDone/current.length*100:0)+'%"></i></div><small>'+cT("按自己的节奏完成","Learn at your own pace")+'</small></div><div><b>'+cT("历周完成","All weeks completed")+' · '+done+' / '+tasks.length+'</b><small>'+cT("每项挑战第一次通过才有奖励。","Rewards are granted on the first clear only.")+'</small></div></div>';
  h += '<div id="chalRev"></div>';   // 🔁 没上课的星期：复习案（setup_review.sql）
  if (now && now.det) h += chalCard("det", now.week, now.det, true);
  if (now && now.wire) h += chalCard("wire", now.week, now.wire, true);
  if (!now) h += '<div class="card"><div class="empty">' + cT("这一周没有侦探和接线题。下面可以补做之前的周。", "No new puzzles this week. Catch up on earlier weeks below.") + "</div></div>";
  h += chalGamesBtn();   // 小游戏放在「补做旧周」上面：旧周展开很长，放下面会被挤到看不见
  var old = ws.filter(function (w) { return w.week !== cur; }).reverse();
  if (old.length) {
    var left = 0; old.forEach(function (w) { if (w.det && !w.det.done) left++; if (w.wire && !w.wire.done) left++; });
    h += foldHTML("chal_old", left > 0, "📚 " + cT("补做旧周", "Earlier weeks") + (left ? ' <span class="pill warn">' + cT(left + " 题还没过", left + " to do") + "</span>" : ' <span class="pill ok">✓</span>'),
      old.map(function (w) {
        return '<div class="wk"><b>' + w.week + "</b>" + chalMini("det", w.week, w.det) + chalMini("wire", w.week, w.wire) + "</div>";
      }).join(""));
  }
  el.innerHTML = h;
  revFill(epoch);
}
/* 🔁 复习案：没上新课的星期，侦探 / 接线各一题（从错过的题里挑） */
async function revFill(epoch) {
  var box = $("chalRev"); if (!box || ME.role !== "student") return;
  var r; try { r = await sb.rpc("rev_list"); } catch (e) { return; }
  if (!sessionAlive(epoch) || !$("chalRev") || r.error || !r.data || !r.data.on) return;
  var h = "";
  ["det", "wire"].forEach(function (k) {
    var x = r.data[k]; if (!x) return;
    var nm = k === "det" ? cT("代码侦探", "Code detective") : cT("接线挑战", "Wiring challenge"), ic = k === "det" ? "🕵️" : "🔌";
    var sub = x.done ? "✅ " + cT("复习过关", "Review cleared") + (x.bones ? " · +" + x.bones + " ⚡" : "")
      : (x.started ? (x.bad ? cT("你之前错过这题 · 一次就对 +15 ⚡", "You missed this before · first try +15 ⚡") : cT("答对 +10 ⚡", "Correct: +10 ⚡")) : cT("这个星期没上新课，来复习一题 · 答对 +10～15 ⚡", "No new class this week — review one · +10–15 ⚡"));
    h += '<div class="card ccard v85-' + k + ' v85-review ' + (x.done ? "ok" : "todo") + '" onclick="go(\'#/s/' + k + '/R\')"><span class="ic">🔁</span><div class="sp"><div class="muted">' + ic + " " + nm + " · " + cT("本周复习", "This week's review") + (x.week ? " · " + esc(x.week) : "") + "</div><b>" + esc(x.title || cT("复习案", "Review case")) + '</b><div class="muted">' + sub + "</div></div><span>›</span></div>";
  });
  box.innerHTML = h;
}
function chalRevParam() { return (location.hash.split("/")[3] || "") === "R"; }
function chalGamesBtn() {
  return '<div class="card ccard v85-game-card" onclick="go(\'#/s/games\')"><span class="ic">🎮</span><div class="sp"><b>' + cT("语法小游戏", "Syntax games") + '</b><div class="muted">' + cT("老师开给你班的游戏", "Games your teacher opened for your class") + "</div></div><span>›</span></div>";
}
function chalCard(kind, week, x, isNow) {
  var nm = kind === "det" ? cT("代码侦探", "Code detective") : cT("接线挑战", "Wiring challenge");
  var ic = kind === "det" ? "🕵️" : "🔌";
  var sub = x.done ? "✅ " + cT("过关了", "Cleared") + (x.bones ? " · +" + x.bones + " ⚡" : "") : (x.started ? cT("做到一半", "In progress") : cT("一次就过 +20 ⚡ +1 经验", "First try: +20 ⚡ +1 XP"));
  return '<div class="card ccard v85-' + kind + ' ' + (x.done ? "ok" : "todo") + '" onclick="go(\'#/s/' + kind + "/" + week + '\')"><span class="ic">' + (x.badge && kind === "det" ? x.badge : ic) + '</span><div class="sp"><div class="muted">' + ic + " " + nm + " · " + week + (isNow ? cT("（本周）", " (this week)") : "") + "</div><b>" + esc(x.title) + '</b><div class="muted">' + sub + "</div></div><span>›</span></div>";
}
function chalMini(kind, week, x) {
  if (!x) return '<span class="none">—</span>';
  return '<button class="' + (x.done ? "done" : "") + '" onclick="go(\'#/s/' + kind + "/" + week + '\')">' + (kind === "det" ? "🕵️ " : "🔌 ") + esc(x.title) + (x.done ? " ✓" : "") + "</button>";
}

/* V9：侦探、接线 = 帮宠物除错。宠物资料用只读的 social_home（不会触发任何奖励），每个登入只抓一次 */
var CHALPET = null;
function chalPetGet(redraw) {
  if (!window.ME || ME.role !== "student") return null;
  if (CHALPET && CHALPET.ep === SESSION_EPOCH && CHALPET.id === ME.id) return CHALPET.pet;
  if (CHALPET && CHALPET.loading === SESSION_EPOCH) return null;
  var epoch = SESSION_EPOCH, id = ME.id;
  CHALPET = { loading: epoch };
  sb.rpc("social_home").then(function (r) {
    if (!sessionAlive(epoch) || !ME || ME.id !== id) return;
    CHALPET = { ep: epoch, id: id, pet: (!r.error && r.data && r.data.ok) ? r.data.my_pet || null : null };
    if (typeof redraw === "function") redraw();
  }, function () { if (sessionAlive(epoch)) CHALPET = { ep: epoch, id: id, pet: null }; });
  return null;
}
function chalBot(p) { return !!(p && window.IOTPET && IOTPET.isBot(p)); }
function chalSay(kind, d, redraw) {
  if (!window.PetRoom4B || !PetRoom4B.say) return "";
  var p = chalPetGet(redraw), bot = chalBot(p), seed = (d.level || "") + "|" + d.week + "|" + kind, key, topic = (d.paid && d.paid.skill && d.paid.skill.topic) || "";
  if (!d.done) key = kind === "det" ? "det_ask" : "wire_ask";
  else { var res = d.paid && d.paid.skill && d.paid.skill.res; key = res === "learned" ? "done_learned" : res === "up" ? "done_up" : "done_other"; }
  // V9.1 姿势：刚开始 = 求助；动手排错中 = 调试；过关学会 / 复习技能 = 庆祝，其他过关 = 开心
  var pose;
  if (!d.done) {
    var busy = kind === "det" ? (d.step > 1 || !!d.hint || !!(window.DETUI && DETUI.wrongLine)) : !!(window.WG && ((WG.w && WG.w.length) || WG.res));
    pose = busy ? "debug" : "help";
  } else pose = key === "done_learned" || key === "done_up" ? "celebrate" : "happy";
  var text = PetRoom4B.say(key, { bot: bot, topic: topic, seed: seed });
  // V9.1：一进来宠物先跳出来求助；刚过关再跳出来一次（重新打开已过关的案子不跳）
  var caseKey = kind + "|" + (d.level || "") + "|" + d.week + "|" + (d.review ? "r" : "") + "|" + (p && p.id || "");
  if (p && PetRoom4B.popup) {
    if (!d.done) { CHALSEEN[caseKey] = 1; setTimeout(function () { PetRoom4B.popup(p, text, pose, "start|" + caseKey); }, 0); }
    else if (CHALSEEN[caseKey] === 1) { CHALSEEN[caseKey] = 2; setTimeout(function () { PetRoom4B.popup(p, text, pose, "done|" + caseKey); }, 0); }
  }
  return PetRoom4B.askHTML(p, text, pose);
}
var CHALSEEN = {};

/* ---------------- 🕵️ 代码侦探 ---------------- */
var DET = null, DETUI = {};
function detHL(s) {
  s = esc(s);
  var cm = ""; var k = s.indexOf("//"); if (k >= 0) { cm = '<span class="cm">' + s.slice(k) + "</span>"; s = s.slice(0, k); }
  s = s.replace(/(&quot;.*?&quot;|'.')/g, '<span class="str">$1</span>')
    .replace(/\b(if|else|for|while|return|int|void|bool|float|double|unsigned|long|const|true|false|char|byte|String|switch|case|break|default|struct|#define|#include)\b/g, '<span class="kw">$1</span>')
    .replace(/\b(0x[0-9A-Fa-f]+|\d+(?:\.\d+)?UL|\d+(?:\.\d+)?)\b/g, '<span class="num">$1</span>')
    .replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)(?=\()/g, '<span class="fn">$1</span>');
  return s + cm;
}
var DET_REV = false;
async function stuDet() {
  var w = chalWeekParam(); DET_REV = chalRevParam(); if (!w && !DET_REV) { go("#/s/chal"); return; }
  DET = null; DETUI = {};
  $("app").innerHTML = '<div class="card detpg" id="detView"><div class="loading"><i></i><i></i><i></i></div></div>';
  var epoch=SESSION_EPOCH, view=$("detView"), r;
  try {r=DET_REV?await sb.rpc("rev_det_get"):await sb.rpc("det_get",{p_week:w});}catch(e){r={error:e};}
  if(!sessionAlive(epoch)||$("detView")!==view)return;
  DET = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data; detDraw();
}
function detDraw() {
  var v = $("detView"); if (!v) return;
  var back = '<button class="btn ghost sm" onclick="go(\'#/s/chal\')">← ' + cT("挑战", "Challenges") + "</button>";
  if (!DET || !DET.ok) { v.innerHTML = back + '<div class="bad" style="margin-top:12px">' + esc((DET && DET.error) || "?") + "</div>"; return; }
  var d = DET, st = d.step;
  var h = back + '<div class="row" style="gap:12px;align-items:flex-start;margin-top:10px"><div style="font-size:40px;line-height:1">' + esc(d.badge || "🕵️") + '</div><div class="sp"><div class="muted">' + (d.review ? "🔁 " + cT("复习", "Review") + " · " : "") + "🕵️ " + cT("代码侦探", "Code detective") + " · " + d.week + "</div><h1 style=\"margin:2px 0\">" + esc(d.title) + '</h1><div class="story">' + esc(d.story) + "</div></div></div>" + (d.pre ? '<div class="msg" style="background:var(--panel2);border:1px solid var(--line);margin-top:10px"><b>📋 ' + cT("前置条件", "Setup") + "</b><br>" + esc(d.pre) + "</div>" : "");
  h += chalSay("det", d, detDraw);
  h += '<div class="steps"><i class="' + (st > 1 ? "done" : "on") + '"></i><i class="' + (st > 2 ? "done" : st === 2 ? "on" : "") + '"></i><i class="' + (d.done ? "done" : "") + '"></i></div>';
  h += '<div class="ask">' + (st === 1 ? cT("① 哪一行有问题？点它。", "① Which line is wrong? Tap it.") : (d.done ? cT("✅ 破案了", "✅ Case closed") : "② " + esc(d.ask))) + "</div>";
  h += '<div class="code">' + d.code.map(function (l, k) {
    var n = k + 1, cls = (d.bug && n === d.bug) ? "right" : (DETUI.wrongLine === n ? "wrong" : "");
    return '<div class="ln ' + cls + '" onclick="detLine(' + n + ')"><span class="n">' + n + "</span><pre>" + (detHL(l) || " ") + "</pre></div>";
  }).join("") + "</div>";
  if (st === 1) {
    h += '<div class="row" style="margin-top:10px;gap:8px"><button class="btn ghost sm" onclick="detHint()" ' + (d.hint || DETUI.busy || DETUI.unconfirmed ? "disabled" : "") + ">🔎 " + cT("线索", "Clue") + "</button>" + (d.hint ? "" : '<span class="muted">' + (d.review ? (d.bad ? cT("看线索就拿不到 +15", "Using the clue loses the +15") : "") : cT("看线索奖励会减半", "Using the clue halves the reward")) + "</span>") + '<span class="sp"></span>' + (d.misses ? '<span class="muted">' + cT("点错 " + d.misses + " 次", d.misses + " wrong") + "</span>" : "") + "</div>";
    if (DETUI.wrongLine) h += '<div class="msg bad">' + cT("这一行看起来没问题，再找找。", "This line looks fine. Keep looking.") + "</div>";
  } else if (d.opts) {
    h += '<div class="opts" style="margin-top:4px">' + d.opts.map(function (o, k) {
      var cls = d.done ? (o === d.answer ? "right" : (DETUI.pick === o ? "wrong" : "")) : (DETUI.pick === o ? "wrong" : "");
      return '<button class="' + cls + '" onclick="detFix(' + k + ')" ' + (d.done || DETUI.busy || DETUI.unconfirmed ? "disabled" : "") + ">" + esc(o) + "</button>";
    }).join("") + "</div>";
    if (!d.done && DETUI.pick) h += '<div class="msg bad">' + cT("这样改还是不对，再想想。", "That fix doesn't work. Think again.") + "</div>";
  }
  if (d.hint && !d.done) h += '<div class="msg hint">🔎 ' + esc(d.hint) + "</div>";
  if (d.done) {
    h += '<div class="msg ok">💡 ' + esc(d.why) + "</div>";
    h += '<div class="win"><span class="stamp">' + cT("破案", "SOLVED") + "</span><b>" + (d.bones ? "+" + d.bones + " ⚡" + (d.xp ? "　+" + d.xp + " " + cT("经验", "XP") : "") : cT("（已经领过奖励）", "(reward already claimed)")) + '</b><div style="margin-top:10px"><button class="btn" onclick="go(\'#/s/chal\')">' + cT("回挑战页", "Back to challenges") + "</button></div></div>";
  }
  if(DETUI.unconfirmed)h+='<div class="g4-notice">'+cT("结果未确认","Result unconfirmed")+' <button class="btn ghost sm" onclick="stuDet()">↻ '+cT("重新载入","Reload")+'</button></div>';
  v.innerHTML = h;
}
async function detAction(fn,args,after){
  if(!DET || !DET.ok || DET.done || DETUI.busy || DETUI.unconfirmed)return;
  var ui=DETUI, epoch=SESSION_EPOCH, view=$("detView");
  ui.busy=true; detDraw();
  try{
    var r=DET_REV?await sb.rpc("rev_"+fn,args):await sb.rpc(fn,Object.assign({p_week:DET.week},args));
    if(!sessionAlive(epoch)||DETUI!==ui||$("detView")!==view)return;
    if(r.error || !r.data || r.data.ok===false)throw Error(r.error?friendlyDbError(r.error):r.data&&r.data.error||"Failed");
    DET=r.data; after(r.data);
  }catch(e){if(sessionAlive(epoch)&&DETUI===ui&&$("detView")===view){ui.unconfirmed=true;toast(cT("结果未确认，请刷新题目核对。","Result unconfirmed. Reload the challenge to check."),true);}}
  finally{if(sessionAlive(epoch)&&DETUI===ui&&$("detView")===view){ui.busy=false;detDraw();}}
}
async function detLine(n){if(!DET||DET.step!==1)return;return detAction("det_line",{p_line:n},function(d){DETUI.wrongLine=d.right?0:n;});}
async function detHint(){if(!DET||DET.step!==1||DET.hint)return;return detAction("det_hint",{},function(){});}
async function detFix(k){
  if(!DET||DET.step!==2||!DET.opts||DET.opts[k]===undefined)return;
  var o=DET.opts[k];
  return detAction("det_fix",{p_answer:o},function(d){
    DETUI.pick=d.right?null:o;
    if(d.done && typeof partsCheck==="function") partsCheck(true);
    if(d.paid) toast(cT("破案成功！奖励已确认。","Solved! Reward confirmed."));
  });
}

/* ---------------- 🔌 接线挑战 ---------------- */
var WC = { pwr: "#ef4444", gnd: "#1f2937", sig: "#facc15", sda: "#22c55e", scl: "#3b82f6" };
function wUnoPins() {
  var P = [], t1 = ["SCL", "SDA", "AREF", "GND", "13", "12", "~11", "~10", "~9", "8"], t2 = ["7", "~6", "~5", "4", "~3", "2", "TX→1", "RX←0"];
  t1.forEach(function (n, i) { P.push({ id: "T1_" + i, lab: n, x: 18.0 + i * 2.54, y: 50.8 }); });
  t2.forEach(function (n, i) { P.push({ id: "T2_" + i, lab: n, x: 44.45 + i * 2.54, y: 50.8 }); });
  ["", "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "VIN"].forEach(function (n, i) { P.push({ id: "P_" + i, lab: n, x: 27.94 + i * 2.54, y: 2.54 }); });
  ["A0", "A1", "A2", "A3", "A4", "A5"].forEach(function (n, i) { P.push({ id: "A_" + i, lab: n, x: 50.8 + i * 2.54, y: 2.54 }); });
  return P;
}
function wEspPins() {
  var P = [];
  ["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"].forEach(function (n, i) { P.push({ id: "ET_" + i, lab: n, x: 44.5 - i * 2.54, y: 25.4 }); });
  ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"].forEach(function (n, i) { P.push({ id: "EB_" + i, lab: n, x: 44.5 - i * 2.54, y: 2.6 }); });
  return P;
}
var WBOARDS = { UNO: { w: 68.6, h: 53.3, S: 8, ox: 40, oy: 105, pins: wUnoPins() }, ESP: { w: 51.5, h: 28, S: 12, ox: 40, oy: 160, pins: wEspPins() } };
function wNorm(lab) { return String(lab).replace("~", "").replace(/TX→|RX←/, ""); }
function wPxy(B, p) { return [B.ox + p.x * B.S, B.oy + (B.h - p.y) * B.S]; }
function wDrawUNO(B) {
  var S = B.S, x = B.ox, y = B.oy, W = B.w * S, H = B.h * S, s = "";
  s += '<path d="M' + x + " " + (y + 10) + " q0 -10 10 -10 h" + (W - 40) + " l30 30 v" + (H - 60) + " l-30 30 h-" + (W - 40) + ' q-10 0 -10 -10z" fill="#00797f" stroke="#00585c" stroke-width="3"/>';
  [[14, 2.5], [15.3, 50.7], [66.1, 7.6], [66.1, 35.5]].forEach(function (h) { s += '<circle cx="' + (x + h[0] * S) + '" cy="' + (y + (B.h - h[1]) * S) + '" r="12" fill="#060b16" stroke="#c0c0c0" stroke-width="3"/>'; });
  s += '<rect x="' + (x - 50) + '" y="' + (y + (B.h - 44) * S) + '" width="' + (16 * S) + '" height="' + (12 * S) + '" rx="4" fill="#b8bec7" stroke="#8a919b" stroke-width="2"/><text x="' + (x - 50 + 8 * S) + '" y="' + (y + (B.h - 38) * S + 5) + '" text-anchor="middle" font-size="13" fill="#4b5563" font-weight="700">USB</text>';
  s += '<rect x="' + (x - 20) + '" y="' + (y + (B.h - 12.5) * S) + '" width="' + (14 * S) + '" height="' + (9 * S) + '" rx="4" fill="#111827"/><text x="' + (x - 20 + 7 * S) + '" y="' + (y + (B.h - 8) * S + 5) + '" text-anchor="middle" font-size="12" fill="#6b7280">DC</text>';
  var cx = x + 33 * S, cy = y + (B.h - 14) * S; s += '<rect x="' + cx + '" y="' + (cy - 20) + '" width="' + (35 * S) + '" height="' + (7.5 * S) + '" rx="4" fill="#1f2937"/>';
  for (var i = 0; i < 14; i++) s += '<rect x="' + (cx + 8 + i * 20) + '" y="' + (cy - 26) + '" width="6" height="6" fill="#cbd5e1"/><rect x="' + (cx + 8 + i * 20) + '" y="' + (cy - 20 + 7.5 * S) + '" width="6" height="6" fill="#cbd5e1"/>';
  s += '<text x="' + (cx + 17.5 * S) + '" y="' + (cy + 15) + '" text-anchor="middle" font-size="13" fill="#94a3b8">ATMEGA328P</text>';
  s += '<text x="' + (x + 40 * S) + '" y="' + (y + 24 * S) + '" text-anchor="middle" font-size="34" font-weight="800" fill="rgba(255,255,255,.85)" letter-spacing="2">UNO</text>';
  s += '<text x="' + (x + 40 * S) + '" y="' + (y + 24 * S + 24) + '" text-anchor="middle" font-size="13" fill="rgba(255,255,255,.6)">DIGITAL (PWM ~)</text><text x="' + (x + 40 * S) + '" y="' + (y + 24 * S + 44) + '" text-anchor="middle" font-size="13" fill="rgba(255,255,255,.45)">5V</text>';
  s += '<text x="' + (x + 36 * S) + '" y="' + (y + (B.h - 9.5) * S) + '" text-anchor="middle" font-size="12" fill="rgba(255,255,255,.7)">POWER</text><text x="' + (x + 57 * S) + '" y="' + (y + (B.h - 9.5) * S) + '" text-anchor="middle" font-size="12" fill="rgba(255,255,255,.7)">ANALOG IN</text>';
  s += '<rect x="' + (x + 16.7 * S) + '" y="' + (y + (B.h - 52) * S) + '" width="' + (26 * S) + '" height="' + (2.6 * S) + '" fill="#111"/><rect x="' + (x + 43.2 * S) + '" y="' + (y + (B.h - 52) * S) + '" width="' + (20.6 * S) + '" height="' + (2.6 * S) + '" fill="#111"/>';
  s += '<rect x="' + (x + 26.7 * S) + '" y="' + (y + (B.h - 3.84) * S) + '" width="' + (20.6 * S) + '" height="' + (2.6 * S) + '" fill="#111"/><rect x="' + (x + 49.5 * S) + '" y="' + (y + (B.h - 3.84) * S) + '" width="' + (15.6 * S) + '" height="' + (2.6 * S) + '" fill="#111"/>';
  return s;
}
function wDrawESP(B) {
  var S = B.S, x = B.ox, y = B.oy, W = B.w * S, H = B.h * S, s = "";
  s += '<rect x="' + x + '" y="' + y + '" width="' + W + '" height="' + H + '" rx="10" fill="#111827" stroke="#334155" stroke-width="3"/>';
  var mx = x + W - 20 * S, my = y + 5 * S; s += '<rect x="' + mx + '" y="' + my + '" width="' + (18 * S) + '" height="' + (18 * S) + '" rx="4" fill="#1e3a8a"/>';
  s += '<rect x="' + (mx + S) + '" y="' + (my + 1.5 * S) + '" width="' + (12 * S) + '" height="' + (15 * S) + '" rx="3" fill="#c7ccd4" stroke="#9aa1ab"/><text x="' + (mx + 7 * S) + '" y="' + (my + 9 * S) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#475569">ESP32</text><text x="' + (mx + 7 * S) + '" y="' + (my + 9 * S + 18) + '" text-anchor="middle" font-size="10" fill="#64748b">WROOM-32</text>';
  s += '<path d="M' + (mx + 14.5 * S) + " " + (my + 2 * S) + ' h20 v20 h-14 v20 h14 v20 h-14 v20 h14 v20 h-14 v20 h14" fill="none" stroke="#d4af37" stroke-width="4"/>';
  s += '<rect x="' + (x - 22) + '" y="' + (y + H / 2 - 4 * S) + '" width="' + (7 * S) + '" height="' + (8 * S) + '" rx="4" fill="#b8bec7" stroke="#8a919b" stroke-width="2"/><text x="' + (x - 22 + 3.5 * S) + '" y="' + (y + H / 2 + 5) + '" text-anchor="middle" font-size="11" fill="#4b5563" font-weight="700">USB</text>';
  [["EN", x + 10 * S, y + 7 * S], ["BOOT", x + 10 * S, y + H - 7 * S]].forEach(function (b) { s += '<rect x="' + (b[1] - 18) + '" y="' + (b[2] - 14) + '" width="36" height="28" rx="4" fill="#9ca3af"/><circle cx="' + b[1] + '" cy="' + b[2] + '" r="8" fill="#374151"/><text x="' + (b[1] + 28) + '" y="' + (b[2] + 5) + '" font-size="11" fill="#cbd5e1">' + b[0] + "</text>"; });
  s += '<text x="' + (x + 18 * S) + '" y="' + (y + H / 2 - 4) + '" text-anchor="middle" font-size="15" fill="rgba(255,255,255,.6)">3.3V</text><text x="' + (x + 18 * S) + '" y="' + (y + H / 2 + 16) + '" text-anchor="middle" font-size="12" fill="rgba(255,255,255,.45)">WiFi ON → ADC2 ✗</text>';
  s += '<rect x="' + (x + 7.6 * S) + '" y="' + (y + (B.h - 26.7) * S) + '" width="' + (38.2 * S) + '" height="' + (2.6 * S) + '" fill="#000"/><rect x="' + (x + 7.6 * S) + '" y="' + (y + (B.h - 3.9) * S) + '" width="' + (38.2 * S) + '" height="' + (2.6 * S) + '" fill="#000"/>';
  return s;
}
var WIRE = null, WG = null;
var WIRE_REV = false;
async function stuWire() {
  var w = chalWeekParam(); WIRE_REV = chalRevParam(); if (!w && !WIRE_REV) { go("#/s/chal"); return; }
  WIRE = null; WG = { sel: null, w: [], res: null, busy: false, L: null };
  if (!$("wtip")) { var t = document.createElement("div"); t.id = "wtip"; t.className = "wtip"; document.body.appendChild(t); }
  $("app").innerHTML = '<div class="card wirepg" id="wireView"><div class="loading"><i></i><i></i><i></i></div></div>';
  var epoch=SESSION_EPOCH, view=$("wireView"), r;
  try {r=WIRE_REV?await sb.rpc("rev_wire_get"):await sb.rpc("wire_get",{p_week:w});}catch(e){r={error:e};}
  if(!sessionAlive(epoch)||$("wireView")!==view)return;
  WIRE = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (WIRE && WIRE.ok && WIRE.last) wRestore(WIRE.last);
  wireDraw();
}
function wB() { return WBOARDS[WIRE.board] || WBOARDS.UNO; }
/* 版面：板子在上，面包板电源轨（有的话）在板子下面，零件排在最下面 */
// 来源脚 = 所有零件的每一支脚，编号 k 照顺序；key = "零件名.脚名"
function wSrc() {
  var out = [];
  (WIRE.parts || []).forEach(function (p, pi) { p.pins.forEach(function (pp, j) { out.push({ k: out.length, pi: pi, j: j, part: p, name: pp[0], type: pp[1], key: p.name + "." + pp[0] }); }); });
  return out;
}
function wLayout() {
  if (WG.L) return WG.L;
  var B = wB(), bx0 = B.ox, bx1 = B.ox + B.w * B.S, by1 = B.oy + B.h * B.S, src = wSrc(), L = { src: src, holes: [], pos: {}, lane: {} };
  var hasRail = (WIRE.parts || []).some(function (p) { return p.rail; });
  var feed = src.filter(function (s) { return s.part.rail; }), cards = (WIRE.parts || []).filter(function (p) { return !p.rail; });
  var y = by1 + 30;
  if (hasRail) {
    y += 10 + feed.length * 10;                         // 板子和电源轨中间：电源轨进线的车道
    L.rail = { x: bx0 + 60, y: y, w: bx1 - bx0 + 120 };
    var n = 14;
    for (var i = 0; i < n; i++) {
      var hx = L.rail.x + 40 + i * ((L.rail.w - 60) / (n - 1));
      L.holes.push({ id: "R+_" + i, lab: "+", norm: "RAIL+", x: hx, y: y + 12 });
      L.holes.push({ id: "R-_" + i, lab: "−", norm: "RAIL-", x: hx, y: y + 34 });
    }
    feed.forEach(function (s, i) { L.pos[s.k] = [L.rail.x - 30, y + 12 + i * 22]; L.lane[s.k] = by1 + 22 + i * 10; });
    y += 60;
  }
  var srcCard = src.filter(function (s) { return !s.part.rail; });
  var laneTop = y + 14; y = laneTop + srcCard.length * 10 + 24;
  function lw(t) { var n = 0; String(t).split("").forEach(function (ch) { n += /[\u2E80-\uFFFF]/.test(ch) ? 13 : 8; }); return n; }
  var sps = cards.map(function (p) { return Math.max(44, Math.max.apply(null, p.pins.map(function (q) { return lw(q[0]); })) + 12); });
  var widths = cards.map(function (p, i) { return Math.max(150, p.pins.length * sps[i] + 30, lw(p.name) + 30); }), total = widths.reduce(function (a, b) { return a + b; }, 0) + (cards.length - 1) * 24;
  L.W = Math.max(1000, total + 40);
  var x = Math.max(20, (L.W - total) / 2), maxH = 0;
  L.cards = cards.map(function (p, ci) {
    var c = { p: p, x: x, y: y, w: widths[ci], sp: sps[ci], h: 92 + (p.remark ? 18 : 0) };
    maxH = Math.max(maxH, c.h); x += widths[ci] + 24; return c;
  });
  var ci = 0;
  L.cards.forEach(function (c) {
    c.p.pins.forEach(function (pp, j) {
      var s = srcCard.filter(function (z) { return z.part === c.p && z.j === j; })[0];
      L.pos[s.k] = [c.x + 15 + c.sp / 2 + j * c.sp, c.y]; L.lane[s.k] = laneTop + ci * 10; ci++;
    });
  });
  L.H = y + maxH + 20; L.sideX = bx1 + 26; L.topY = B.oy - 18;
  WG.L = L; return L;
}
function wTarget(id) {
  var B = wB(), p = B.pins.filter(function (z) { return z.id === id; })[0];
  if (p) { var xy = wPxy(B, p); return { x: xy[0], y: xy[1], top: p.y > 20, lab: p.lab, norm: wNorm(p.lab) }; }
  var h = wLayout().holes.filter(function (z) { return z.id === id; })[0];
  return h ? { x: h.x, y: h.y, top: false, lab: h.lab, norm: h.norm, hole: true } : null;
}
function wRoute(k, t) {
  var L = wLayout(), a = L.pos[k], ly = L.lane[k];
  if (t.top) { var sx = L.sideX + k * 12, ty = L.topY - k * 10; return "M" + a[0] + " " + a[1] + " L" + a[0] + " " + ly + " L" + sx + " " + ly + " L" + sx + " " + ty + " L" + t.x + " " + ty + " L" + t.x + " " + t.y; }
  return "M" + a[0] + " " + a[1] + " L" + a[0] + " " + ly + " L" + t.x + " " + ly + " L" + t.x + " " + t.y;
}
function wRestore(last) {
  var L = wLayout(), B = wB(), used = {};
  L.src.forEach(function (s) {
    var lab = last[s.key]; if (!lab) return;
    var cand = B.pins.filter(function (z) { return z.lab && wNorm(z.lab) === lab; }).map(function (z) { return z.id; }).concat(L.holes.filter(function (h) { return h.norm === lab; }).map(function (h) { return h.id; }));
    var id = cand.filter(function (c) { return !used[c]; })[0];
    if (id) { used[id] = 1; WG.w.push({ k: s.k, to: id }); }
  });
}
function wireSVG() {
  var B = wB(), L = wLayout(), s = WIRE.board === "ESP" ? wDrawESP(B) : wDrawUNO(B), st = {};
  (WG.res || []).forEach(function (x) { st[x.key || x.pin] = x.ok ? "ok" : "bad"; });
  if (L.rail) {
    var R = L.rail;
    s += '<rect x="' + R.x + '" y="' + R.y + '" width="' + R.w + '" height="46" rx="8" fill="#f1f5f9" stroke="#cbd5e1"/>';
    s += '<line x1="' + (R.x + 26) + '" y1="' + (R.y + 4) + '" x2="' + (R.x + R.w - 10) + '" y2="' + (R.y + 4) + '" stroke="#ef4444" stroke-width="2"/><line x1="' + (R.x + 26) + '" y1="' + (R.y + 42) + '" x2="' + (R.x + R.w - 10) + '" y2="' + (R.y + 42) + '" stroke="#3b82f6" stroke-width="2"/>';
    s += '<text x="' + (R.x + 12) + '" y="' + (R.y + 17) + '" font-size="15" font-weight="900" fill="#ef4444">+</text><text x="' + (R.x + 12) + '" y="' + (R.y + 39) + '" font-size="15" font-weight="900" fill="#3b82f6">−</text>';
    s += '<text x="' + (R.x + R.w / 2) + '" y="' + (R.y + 62) + '" text-anchor="middle" font-size="12" fill="#94a3b8">' + esc(cT("面包板电源轨：同一排的孔全部相通", "Breadboard power rail: holes in a row are connected")) + "</text>";
  }
  L.cards.forEach(function (c) {
    var p = c.p;
    s += '<rect x="' + c.x + '" y="' + (c.y - 6) + '" width="' + c.w + '" height="' + c.h + '" rx="12" fill="' + esc(p.color || "#334155") + '" stroke="rgba(255,255,255,.25)" stroke-width="2"/>';
    s += '<rect x="' + (c.x + 14) + '" y="' + (c.y - 12) + '" width="' + (p.pins.length * c.sp + 2) + '" height="14" rx="3" fill="#111"/>';
    s += '<text x="' + (c.x + c.w / 2) + '" y="' + (c.y + 58) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">' + esc(p.name) + "</text>";
    if (p.remark) s += '<text x="' + (c.x + c.w / 2) + '" y="' + (c.y + 76) + '" text-anchor="middle" font-size="11" fill="rgba(255,255,255,.8)">' + esc(p.remark) + "</text>";
  });
  WG.w.forEach(function (w) {
    var t = wTarget(w.to), sr = L.src[w.k], c = WC[sr.type] || "#facc15", d = wRoute(w.k, t), k = st[sr.key];
    if (k) s += '<path d="' + d + '" fill="none" stroke="' + (k === "ok" ? "#34d399" : "#f87171") + '" stroke-width="12" stroke-linejoin="round" opacity=".45"/>';
    s += '<path d="' + d + '" fill="none" stroke="#000" stroke-width="8" stroke-linejoin="round" opacity=".6"/><path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="5" stroke-linejoin="round"/>';
    s += '<rect x="' + (t.x - 6) + '" y="' + (t.y + (t.top ? -26 : 6)) + '" width="12" height="20" rx="2" fill="#111" stroke="' + c + '" stroke-width="2"/>';
  });
  var glow = WG.sel !== null && !WIRE.done;
  B.pins.forEach(function (p) {
    var c = wPxy(B, p), used = WG.w.some(function (w) { return w.to === p.id; }), top = p.y > 20;
    if (!p.lab) { s += '<rect x="' + (c[0] - 4) + '" y="' + (c[1] - 4) + '" width="8" height="8" fill="#333"/>'; return; }
    s += '<rect x="' + (c[0] - 4) + '" y="' + (c[1] - 4) + '" width="8" height="8" fill="' + (used ? "#fbbf24" : "#555") + '"/>';
    var ly = WIRE.board === "UNO" ? (top ? c[1] + 16 : c[1] - 16) : (top ? c[1] + 18 : c[1] - 18);
    s += '<text x="' + c[0] + '" y="' + ly + '" font-size="11" fill="#fff" font-weight="700" text-anchor="' + (top ? "end" : "start") + '" transform="rotate(-90 ' + c[0] + " " + ly + ')" dominant-baseline="middle">' + esc(p.lab) + "</text>";
    if (glow) s += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="8" fill="none" stroke="#22d3ee" stroke-width="2" opacity=".8"><animate attributeName="r" values="6;10;6" dur="1.2s" repeatCount="indefinite"/></circle>';
    s += '<circle class="hit" data-lab="' + esc(p.lab) + '" cx="' + c[0] + '" cy="' + c[1] + '" r="10" fill="transparent" onclick="wPickB(\'' + p.id + '\')"/>';
  });
  L.holes.forEach(function (h) {
    var used = WG.w.some(function (w) { return w.to === h.id; });
    s += '<rect x="' + (h.x - 4) + '" y="' + (h.y - 4) + '" width="8" height="8" fill="' + (used ? "#fbbf24" : "#64748b") + '"/>';
    if (glow) s += '<circle cx="' + h.x + '" cy="' + h.y + '" r="7" fill="none" stroke="#22d3ee" stroke-width="2" opacity=".6"/>';
    s += '<circle class="hit" data-lab="' + esc(cT(h.lab === "+" ? "电源轨 +" : "电源轨 −", h.lab === "+" ? "Rail +" : "Rail −")) + '" cx="' + h.x + '" cy="' + h.y + '" r="9" fill="transparent" onclick="wPickB(\'' + h.id + '\')"/>';
  });
  L.src.forEach(function (sr) {
    var a = L.pos[sr.k], sel = WG.sel === sr.k, col = WC[sr.type] || "#facc15";
    s += '<g class="pp" onclick="wPickP(' + sr.k + ')"><rect x="' + (a[0] - 10) + '" y="' + (a[1] - 10) + '" width="20" height="20" rx="4" fill="' + (sel ? "#fff" : "#222") + '" stroke="' + col + '" stroke-width="3"/><rect x="' + (a[0] - 3) + '" y="' + (a[1] - 3) + '" width="6" height="6" fill="#d4d4d8"/>';
    if (sr.part.rail) s += '<text x="' + (a[0] - 16) + '" y="' + (a[1] + 5) + '" text-anchor="end" font-size="12" font-weight="800" fill="#cbd5e1">' + esc(sr.name) + "</text></g>";
    else s += '<text x="' + a[0] + '" y="' + (a[1] + 30) + '" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">' + esc(sr.name) + "</text></g>";
  });
  return s;
}
function wireDraw() {
  var v = $("wireView"); if (!v) return;
  var back = '<button class="btn ghost sm" onclick="go(\'#/s/chal\')">← ' + cT("挑战", "Challenges") + "</button>";
  if (!WIRE || !WIRE.ok) { v.innerHTML = back + '<div class="bad" style="margin-top:12px">' + esc((WIRE && WIRE.error) || "?") + "</div>"; return; }
  var L = wLayout();
  var h = back + '<div class="muted" style="margin-top:10px">' + (WIRE.review ? "🔁 " + cT("复习", "Review") + " · " : "") + "🔌 " + cT("接线挑战", "Wiring challenge") + " · " + WIRE.week + (WIRE.review && WIRE.bad && !WIRE.done ? " · " + cT("你之前错过这题，一次就对 +15 ⚡", "You missed this before — first try +15 ⚡") : "") + '</div><h1 style="margin:2px 0">' + esc(WIRE.title) + '</h1>';
  h += chalSay("wire", WIRE, wireDraw);
  var sp = String(WIRE.story || "").split("📋");
  h += '<div class="muted" style="font-size:15px">' + esc(sp[0].trim()) + "</div>";
  if (sp[1]) h += '<div class="msg hint" style="margin-top:8px;background:var(--panel2);border:1px solid var(--line)"><b>📋 ' + cT("任务单", "Task") + '</b><ul class="res" style="margin-top:4px">' + sp[1].replace(/。$/, "").split("；").map(function (t) { return "<li>" + esc(t.trim()) + "</li>"; }).join("") + "</ul></div>";
  h += '<div class="legend"><span><i style="background:#ef4444"></i>VCC</span><span><i style="background:#1f2937;outline:1px solid #64748b"></i>GND</span><span><i style="background:#facc15"></i>' + cT("讯号", "Signal") + '</span><span><i style="background:#22c55e"></i>SDA</span><span><i style="background:#3b82f6"></i>SCL</span></div>';
  h += '<div class="bwrap"><svg class="board" viewBox="0 0 ' + Math.round(L.W) + " " + Math.round(L.H) + '">' + wireSVG() + "</svg></div>" + '<div class="muted" style="font-size:12px;margin-top:4px">' + cT("手机可以左右滑动看整块板子", "On phones, swipe sideways to see the whole board") + "</div>";
  if (!WIRE.done) h += '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn" onclick="wCheck()" ' + (WG.busy || WG.unconfirmed ? "disabled" : "") + ">✔ " + cT("检查接线", "Check") + '</button><button class="btn ghost" onclick="wUndo()">↶ ' + cT("拿掉最后一条", "Undo") + '</button><button class="btn ghost" onclick="wReset()">' + cT("重来", "Reset") + '</button><span class="sp"></span><span class="muted">' + (WG.sel === null ? cT("① 点零件的脚（下面）", "① Tap a part pin (below)") : cT("② 点板子或电源轨上要接的地方", "② Tap a board pin or rail hole")) + "</span></div>";
  h+='<div class="g4-wire-progress" role="status">'+cT("已连接 ","Connected ")+WG.w.length+" / "+L.src.length+'<div class="g4-meter"><i style="width:'+(L.src.length?Math.min(100,WG.w.length/L.src.length*100):0)+'%"></i></div></div>';
  if (WG.res) {
    var all = WG.res.every(function (x) { return x.ok; });
    h += '<div class="msg ' + (all ? "ok" : "bad") + '"><ul class="res">' + WG.res.map(function (x) { return '<li class="' + (x.ok ? "ok" : "bad") + '">' + (x.ok ? "✅ " : "❌ ") + esc(x.pin) + " → " + esc(wShow(x.to)) + "：" + esc(x.msg) + "</li>"; }).join("") + "</ul></div>";
  }
  if (WIRE.done) h += '<div class="win">🎉 ' + cT("接对了", "All correct") + "<b>" + (WIRE.bones ? "+" + WIRE.bones + " ⚡" + (WIRE.xp ? "　+" + WIRE.xp + " " + cT("经验", "XP") : "") : cT("（已经领过奖励）", "(reward already claimed)")) + '</b><div style="margin-top:10px"><button class="btn" onclick="go(\'#/s/chal\')">' + cT("回挑战页", "Back to challenges") + "</button></div></div>";
  if(WG.unconfirmed)h+='<div class="g4-notice">'+cT("结果未确认","Result unconfirmed")+' <button class="btn ghost sm" onclick="stuWire()">↻ '+cT("重新载入","Reload")+'</button></div>';
  v.innerHTML = h;
  wBindTip();
}
function wShow(n) { return n === "RAIL+" ? cT("电源轨 +", "Rail +") : n === "RAIL-" ? cT("电源轨 −", "Rail −") : (/^\d+$/.test(n) ? "D" + n : n); }
function wPickP(k) { if (!WIRE || WIRE.done || WG.busy) return; WG.sel = (WG.sel === k ? null : k); wireDraw(); }
function wPickB(id) {
  if (!WIRE || WIRE.done || WG.busy || WG.sel === null) return;
  WG.w = WG.w.filter(function (w) { return w.k !== WG.sel && w.to !== id; }); WG.w.push({ k: WG.sel, to: id }); WG.sel = null; WG.res = null; wireDraw();
}
function wUndo() { if (!WIRE || WIRE.done || WG.busy) return; WG.w.pop(); WG.res = null; wireDraw(); }
function wReset() { if (!WIRE || WIRE.done || WG.busy) return; WG.w = []; WG.sel = null; WG.res = null; wireDraw(); }
async function wCheck() {
  if(!WIRE || !WIRE.ok || WIRE.done || WG.busy || WG.unconfirmed)return;
  var L=wLayout(),need=L.src.length;
  if(WG.w.length<need){toast(cT("还有 "+(need-WG.w.length)+" 支脚没接",(need-WG.w.length)+" pins not connected"),true);return;}
  var m={}, model=WG, epoch=SESSION_EPOCH, view=$("wireView");
  WG.w.forEach(function(w){m[L.src[w.k].key]=wTarget(w.to).norm;});
  model.busy=true;wireDraw();
  try{
    var r=WIRE_REV?await sb.rpc("rev_wire_check",{p_wires:m}):await sb.rpc("wire_check",{p_week:WIRE.week,p_wires:m});
    if(!sessionAlive(epoch)||WG!==model||$("wireView")!==view)return;
    if(r.error||!r.data||!r.data.ok)throw Error(r.error?friendlyDbError(r.error):r.data&&r.data.error||"Failed");
    WIRE=Object.assign(WIRE,r.data);model.res=r.data.result||null;
    if(WIRE.done && typeof partsCheck==="function")partsCheck(true);
    if(r.data.paid)toast(cT("接线成功！奖励已确认。","Wiring passed! Reward confirmed."));
  }catch(e){if(sessionAlive(epoch)&&WG===model&&$("wireView")===view){model.unconfirmed=true;toast(cT("结果未确认，请刷新题目核对。","Result unconfirmed. Reload the challenge to check."),true);}}
  finally{if(sessionAlive(epoch)&&WG===model&&$("wireView")===view){model.busy=false;wireDraw();}}
}
function wBindTip() {
  var tip = $("wtip"); if (!tip) return;
  document.querySelectorAll(".wirepg .hit").forEach(function (el) {
    function show(e) { var t = e.touches ? e.touches[0] : e; tip.textContent = el.getAttribute("data-lab"); tip.style.display = "block"; tip.style.left = (t.clientX + 14) + "px"; tip.style.top = (t.clientY - 34) + "px"; }
    el.addEventListener("mousemove", show); el.addEventListener("touchstart", show, { passive: true });
    el.addEventListener("mouseleave", function () { tip.style.display = "none"; });
    el.addEventListener("touchend", function () { setTimeout(function () { tip.style.display = "none"; }, 600); });
  });
}

/* ---------------- 老师：🧩 挑战（全班进度 + 题库） ---------------- */
var CHT = { cid: "" };
async function pageChal() {
  var list = T.classes.filter(function (c) { return !c.archived; });
  if (!CHT.cid || !findClass(CHT.cid)) {
    var live = list.filter(function (c) { return typeof inClassToday === "function" && inClassToday(c); })[0];
    CHT.cid = live ? live.id : ((typeof QA !== "undefined" && QA.cid && findClass(QA.cid)) ? QA.cid : (list.length ? list[0].id : ""));
  }
  var ip = infoPair("每个 Level 每周一个 🕵️ 代码侦探（L1 没有）和一个 🔌 接线挑战，学生在底部「🧩 挑战」做。<br>那一周上课当天解锁；之前的周可以补做，在家也可以。每题只有第一次过关有奖励：一次就过 +20 ⚡ +1 经验，用了线索 / 点错 / 第二次才对 +10 ⚡。<br>体验班只有接线 W1–W3（用 L1 的题）。<br>格子：<b>★</b> 一次就过、<b>✓</b> 过了、<b>…</b> 做到一半。");
  var h = moreSeg("chal") + '<div class="row" style="margin-top:6px"><h1>🧩 挑战</h1>' + ip.btn + "</div>" + ip.box;
  h += '<div class="chips" style="margin:8px 0">' + list.map(function (x) { return '<button class="chip' + (x.id === CHT.cid ? " on" : "") + '" onclick="CHT.cid=' + jsq(x.id) + ';pageChal()">' + esc(x.name) + "<small>" + esc(x.level) + "</small></button>"; }).join("") + "</div>";
  h += '<div id="chtMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  h += '<div class="card"><h3 style="margin-top:0">📦 题库 ' + tipI("上传新版 detective_bank.json（代码侦探）或 wiring_bank.json（接线），会把档案里有的 Level 整个换掉；档案里没有的 Level 不动。学生的纪录不会被清掉。") + "</h3>"
    + '<div class="row" style="gap:8px;flex-wrap:wrap"><input type="file" id="chtDet" accept=".json"><button class="btn ghost sm" onclick="chalImport(\'det\')">🕵️ 上传侦探题库</button></div>'
    + '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><input type="file" id="chtWire" accept=".json"><button class="btn ghost sm" onclick="chalImport(\'wire\')">🔌 上传接线题库</button></div></div>';
  $("app").innerHTML = h;
  if (!CHT.cid) { $("chtMain").innerHTML = '<div class="card"><div class="empty">还没有班。</div></div>'; return; }
  var r = await sb.rpc("chal_class_view", { p_class: CHT.cid });
  var el = $("chtMain"); if (!el) return;
  if (r.error) { el.innerHTML = '<div class="card"><div class="err">' + esc(friendlyDbError(r.error)) + "（是不是还没跑 setup3i.sql？）</div></div>"; return; }
  var v = r.data, cw = weekNum(v.week || "W1");
  function grid(kind, weeks, label) {
    weeks = (weeks || []).filter(function (w) { return weekNum(w) <= cw; });
    if (!weeks.length) return '<div class="muted" style="margin:6px 0">' + label + "：这一班还没有解锁的题。</div>";
    var t = "<h3>" + label + '</h3><div class="chalgrid"><table><tr><th></th>' + weeks.map(function (w) { return "<th>" + w + "</th>"; }).join("") + "<th>过关</th></tr>";
    v.people.forEach(function (p) {
      var n = 0;
      t += '<tr><td class="n">' + esc(p.name) + "</td>" + weeks.map(function (w) {
        var x = p.runs.filter(function (r) { return r.kind === kind && r.week === w; })[0];
        if (!x) return '<td class="c0">·</td>';
        if (!x.done) return '<td class="c1" title="错 ' + x.misses + ' 次">…</td>';
        n++; var full = x.bones >= 20;
        return '<td class="c2" title="+' + x.bones + ' ⚡' + (kind === "det" ? "，错 " + x.misses + " 次" + (x.hint ? "，看了线索" : "") : "，检查 " + x.tries + " 次") + '">' + (full ? "★" : "✓") + "</td>";
      }).join("") + "<td><b>" + n + "</b>/" + weeks.length + "</td></tr>";
    });
    return t + "</table></div>";
  }
  el.innerHTML = '<div class="card">' + (v.people.length ? grid("det", v.det_weeks, "🕵️ 代码侦探") + grid("wire", v.wire_weeks, "🔌 接线挑战") : '<div class="empty">这一班还没有学生。</div>') + "</div>";
}
function weekNum(w) { return parseInt(String(w).replace(/\D/g, ""), 10) || 0; }
async function chalImport(kind) {
  var f = $(kind === "det" ? "chtDet" : "chtWire").files[0];
  if (!f) { alertBox("先选档案"); return; }
  var j; try { j = JSON.parse(await f.text()); } catch (e) { alertBox("这个档案不是 JSON"); return; }
  var r = await sb.rpc("chal_bank_import", { p_kind: kind, p_bank: j });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  toast("✅ 换好了：" + r.data.count + " 题"); pageChal();
}

/* ---------------- 老师：本周该开的小游戏（小红点） ---------------- */
var GAME_NAMES = { led: "灯塔守护者", base: "秘密基地大门", ifelse: "小E 的一天", night: "森林守夜人", stage: "演唱会灯光师", pet: "宠物保姆", tea: "奶茶店的传话小弟", claw: "抓娃娃机", dam: "大水库守门员", vend: "贩卖机大作战", balloon: "吹气球大赛", board: "大富翁棋盘大冒险", potion: "魔法药水实验室", matrix: "LED 点阵屏招牌店", arcade: "街机高分榜大作战", report: "成绩单大作战", button: "按钮那一招", lcd: "LCD 电子宠物会说话", clap: "拍手开关" };
function gameName(id) { var g = (typeof GZ !== "undefined" && GZ.games || []).filter(function (x) { return x.id === id; })[0]; return g ? g.title : (GAME_NAMES[id] || id); }
function gdKey(c) { return "iot_gskip:" + c.id + ":" + c.week; }
function gamesDue(c) {
  if (!c || c.archived || isDemoCls(c) || !COURSE || !COURSE.game_weeks) return [];
  var gw = COURSE.game_weeks[c.level] || {}, wk = weekNum(c.week || ""), skip = {};
  try { skip = JSON.parse(localStorage.getItem(gdKey(c)) || "{}"); } catch (e) {}
  return Object.keys(gw).filter(function (id) { return gw[id] === wk && (c.games || []).indexOf(id) < 0 && !skip[id]; });
}
function gamesDueBar(c, withName) {
  var gd = gamesDue(c); if (!gd.length) return "";
  var id = jsq(c.id);
  return '<div class="nextbar t-warn" style="margin-top:8px"><div class="sp"><b>🔴 ' + (withName ? esc(c.name) + " " : "") + '本周（' + esc(c.week) + '）该开小游戏</b><div class="muted">' + gd.map(function (g) { return esc(gameName(g)); }).join("、") + '</div></div><button class="btn sm" onclick="gamesOpenDue(' + id + ')">▶ 开</button><button class="btn ghost sm" onclick="gamesSkipDue(' + id + ')">这周不开</button></div>';
}
async function gamesOpenDue(cid) {
  var c = findClass(cid), gd = gamesDue(c); if (!gd.length) return;
  var r = await sb.rpc("games_set", { p_class: c.id, p_games: (c.games || []).concat(gd) });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  c.games = r.data.games || []; toast("✅ 开了：" + gd.map(gameName).join("、")); route();
}
function gamesSkipDue(cid) {
  var c = findClass(cid), skip = {};
  try { skip = JSON.parse(localStorage.getItem(gdKey(c)) || "{}"); } catch (e) {}
  gamesDue(c).forEach(function (g) { skip[g] = 1; });
  try { localStorage.setItem(gdKey(c), JSON.stringify(skip)); } catch (e) {}
  route();
}
