/* =====================================================================
   自动工程实作课 云端版 · 第 3b 阶段
   🎮 语法小游戏、🐾 宠物、⭐ 星星榜、📽 投影、🚚 体验班搬宠物
   （画宠物在 pet.js；这里用到 index.html 的 sb、esc、$、toast、ask、openSheet…）
   ===================================================================== */
var DEMO_LEVEL = "体验班";
var ASSETS = "private-assets";
var PET_SEASONS = [["cny", "🧧 农历新年"], ["raya", "🪁 开斋节 Hari Raya"], ["deepavali", "🪔 屠妖节 Deepavali"], ["xmas", "🎄 圣诞节"]];
function pinTag(x) {   // 老师页名字旁边的 PIN（投影时会藏起来）
  var s = x && typeof x === "object" ? x : (x && typeof findStudent === "function" && T ? findStudent(x) : null);
  if (s && !s.pin && s.id && T) s = findStudent(s.id);
  return s && s.pin ? '<span class="pin" title="PIN">' + esc(s.pin) + "</span>" : "";
}
function pinByName(name, classId) {
  var s = T && T.students.filter(function (x) { return x.class_id === classId && nameKey(x.name) === nameKey(name); })[0];
  return pinTag(s);
}

/* ---------- 商店清单（Supabase 的 pet_items） ---------- */
async function loadPetItems() {
  if (!window.IOTPET || (IOTPET.ITEMS && IOTPET.ITEMS.length)) return;
  var r = await sb.from("pet_items").select("*").order("sort");
  if (r.error) return;
  IOTPET.ITEMS = (r.data || []).map(function (x) {
    var o = {};
    Object.keys(x).forEach(function (k) { if (x[k] !== null && k !== "sort" && k !== "price_set") o[k] = x[k]; });
    if (x.price_set != null) o.price = x.price_set;   // 老师改过的价钱
    // 6.1 J05：EN 模式显示英文名（setup3r.sql 的 nm_en / tip_en；没填就用中文）
    var zn = x.nm, zt = x.tip, en = x.nm_en, et = x.tip_en;
    Object.defineProperty(o, "nm", { enumerable: true, configurable: true, get: function () { return LANG === "en" && en ? en : zn; } });
    Object.defineProperty(o, "tip", { enumerable: true, configurable: true, get: function () { return LANG === "en" && et ? et : (zt || undefined); } });
    o.nm_zh = zn;
    return o;
  });
}

/* ---------- 游戏照教案的周数排（course.json 的 game_weeks） ---------- */
function gameWeeks(level) { return ((COURSE && COURSE.game_weeks) || {})[level] || {}; }
function gameWeekLabel(level, gid) { return (((COURSE && COURSE.game_week_labels) || {})[level] || {})[gid] || null; }
function gameSameWeek() { return (COURSE && COURSE.game_same_week) || { base: 0, button: 1, ifelse: 2 }; }
function gameFits(g, level) { return level === DEMO_LEVEL || !g.levels || !g.levels.length || g.levels.indexOf(level) >= 0; }
function gamesForLevel(level, all) {
  if (level === DEMO_LEVEL) return all.slice().sort(function (a, b) { return a.no - b.no; });
  var w = gameWeeks(level), sw = gameSameWeek();
  return all.filter(function (g) { return gameFits(g, level); }).sort(function (a, b) {
    return ((w[a.id] || 999) - (w[b.id] || 999)) || ((sw[a.id] == null ? 9 : sw[a.id]) - (sw[b.id] == null ? 9 : sw[b.id])) || (a.no - b.no);
  });
}
function agoText(iso) {
  if (!iso) return "";
  var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (isNaN(m)) return "";
  if (m < 1) return cT("刚刚", "just now"); if (m < 60) return m + cT(" 分钟前", " min ago");
  var h = Math.round(m / 60); if (h < 24) return h + cT(" 小时前", " h ago");
  var d = Math.round(h / 24); return d < 30 ? d + cT(" 天前", " days ago") : fmtTime(iso).slice(0, 10);
}
var GX = {
  zh: { games: "小游戏", pet: "宠物", g_title: "🎮 语法小游戏", g_sub: "老师开放的游戏会出现在这里，拿到的星星会存起来。", g_none: "老师还没开放游戏给你们班。",
    g_noclass: "你还没有分到班，请问老师。", g_play: "开始玩", g_saved: "已存", g_missing: "老师还没放档案", g_adopt: "🐾 领养一只宠物", g_mypet: "我的宠物",
    g_exit: "← 退出游戏", g_loading: "游戏读取中…", g_fail: "读不到这个游戏：", g_teacher: "👩‍🏫 老师模式（星星不记录）" },
  en: { games: "Games", pet: "Pet", g_title: "🎮 Syntax Games", g_sub: "Games your teacher opened show up here. Your stars are saved.", g_none: "No games are open for your class yet.",
    g_noclass: "You are not in a class yet. Please ask your teacher.", g_play: "Play", g_saved: "Saved", g_missing: "File not ready", g_adopt: "🐾 Adopt a pet", g_mypet: "My pet",
    g_exit: "← Exit game", g_loading: "Loading game…", g_fail: "Cannot load this game: ", g_teacher: "👩‍🏫 Teacher mode (stars not saved)" }
};
function gx(k) { return (GX[LANG] && GX[LANG][k] != null) ? GX[LANG][k] : (GX.zh[k] || k); }
function hpHearts(p) { var v = Math.max(0, Math.min(100, p.hp || 0)), c = v <= 30 ? "#ef4444" : v < 70 ? "#f59e0b" : "#22c55e"; return '<span class="hpb"><i style="width:' + v + "%;background:" + c + '"></i></span> ' + v + "%"; }

/* =====================================================================
   学生：🎮 小游戏列表
   ===================================================================== */
var MYGAMES = null;
async function stuGames() {
  var app = $("app");
  if (!MYGAMES) app.innerHTML = '<div class="card"><div class="loading"><i></i><i></i><i></i></div></div>';
  var res = await Promise.all([sb.rpc("my_games"), sb.rpc("my_pet")]);
  if (location.hash !== "#/s/games") return;
  if (res[0].error) { app.innerHTML = '<div class="card"><div class="err">' + esc(friendlyDbError(res[0].error)) + "</div></div>"; return; }
  MYGAMES = res[0].data;
  var pd = res[1].data || {}, p = pd.pet;
  var order = {};
  gamesForLevel(MYGAMES.kind === "demo" ? DEMO_LEVEL : MYGAMES.level, MYGAMES.games.map(function (g) { return { id: g.id, no: g.no, levels: [] }; }))
    .forEach(function (g, i) { order[g.id] = i + 1; });
  var list = MYGAMES.games.slice().sort(function (a, b) { return order[a.id] - order[b.id]; });
  var h = '<button class="btn ghost sm" onclick="go(\'#/s/chal\')">← ' + cT("挑战", "Challenges") + '</button><div class="row" style="margin-top:6px"><h1>' + esc(gx("g_title")) + '</h1></div><div class="muted">' + esc(gx("g_sub")) + "</div>";
  h += '<div class="card petstrip" onclick="go(\'#/s/pet\')">' + (p
    ? '<span class="pv">' + IOTPET.svg(p, { size: 64 }) + '</span><div class="sp"><b>' + esc(p.name) + '</b> <span class="muted">' + esc(gx("g_mypet")) + '</span><div>' + (p.hospital ? "🏥" : hpHearts(p)) + "　⚡ " + p.bones + "</div></div><span>›</span>"
    : '<span class="pv" style="font-size:44px">🥚</span><div class="sp"><b>' + esc(gx("g_adopt")) + "</b>" + (pd.stars ? '<div class="muted">⭐ ' + pd.stars + " → " + (pd.stars * 10) + " ⚡</div>" : "") + "</div><span>›</span>") + "</div>";
  if (!MYGAMES.has_class) h += '<div class="card"><div class="err">' + esc(gx("g_noclass")) + "</div></div>";
  else if (!list.length) h += '<div class="card"><div class="empty">' + esc(gx("g_none")) + "</div></div>";
  h += '<div class="v85-game-grid">';
  list.forEach(function (g) {
    var stars = g.total ? "⭐ " + g.stars + " / " + g.total : "⭐ " + g.stars;
    var pct = Number.isFinite(Number(g.total)) && Number(g.total)>0 && g.stars!=null && Number.isFinite(Number(g.stars)) ? Math.max(0,Math.min(100,Number(g.stars)/Number(g.total)*100)) : null;
    h += '<div class="card gamerow"><div class="gno">' + order[g.id] + '</div><div class="sp"><div class="gtitle">' + esc(g.title) + '</div><div class="muted">' + esc(g.syntax) + "</div>" + (pct===null ? "" : '<div class="v85-game-meter" aria-hidden="true"><i style="width:'+pct+'%"></i></div>') + "</div>"
      + '<div class="gstar">' + esc(gx("g_saved")) + " " + stars + "</div>"
      + (g.ready ? '<button class="btn" onclick="go(\'#/s/play/' + encodeURIComponent(g.id) + '\')">' + esc(gx("g_play")) + "</button>" : '<span class="muted">' + esc(gx("g_missing")) + "</span>") + "</div>";
  });
  app.innerHTML = '<section class="v85-games">' + h + "</div></section>";
}

/* =====================================================================
   玩游戏：游戏 html 从私人 Storage 拿，放进 sandbox iframe（跟这个网页隔开）
   游戏里的小程序（GAME_BRIDGE）看到「⭐ n / t」就叫外面存星星；Boss 关叫外面算宠物
   ===================================================================== */
var GAME_HTML = {};
var PLAY = null;
function gameBridgeJS() {
  // 6.1 J05：这段会变成字串塞进游戏 iframe，那里没有 LANG / cT → 用外层函数传进去
  return "(function (LANG) { var cT = function (a, b) { return LANG === \"en\" ? b : a; }; (" + function () {
    var G = window.__IOT_GAME || {};
    var best = G.best || 0, total = G.total || 0, sending = false, PET = G.pet || null, lastV = null, sayT = null;
    var css = document.createElement("style");
    css.textContent = '#iotbox{position:fixed;left:10px;bottom:10px;z-index:9999;background:#fff;border:2px solid #1e293b;border-radius:16px;padding:6px 10px 6px 6px;font:700 13px system-ui,"Microsoft YaHei",sans-serif;color:#1e293b;box-shadow:0 4px 14px rgba(0,0,0,.18);display:flex;gap:8px;align-items:center;max-width:calc(100vw - 20px)}'
      + '#iotbox .pv{width:58px;height:58px;flex:none;cursor:pointer}#iotbox .pv svg{width:58px;height:58px}#iotbox .lnk{color:#2563eb;cursor:pointer}'
      + '#iotbox .col{display:flex;flex-direction:column;gap:2px}#iotbox .hp{font-size:12px;letter-spacing:-1px}#iotbox .msg{color:#16a34a}'
      + '#iotsay{position:fixed;left:16px;bottom:84px;z-index:9999;background:#fff;border:2.5px solid #1e293b;border-radius:14px 14px 14px 4px;padding:6px 12px;font:800 14px system-ui,"Microsoft YaHei",sans-serif;color:#1e293b;max-width:min(320px,80vw);box-shadow:0 4px 14px rgba(0,0,0,.18);animation:iotpop .25s ease-out}'
      + '@keyframes iotpop{from{transform:scale(.7);opacity:0}}';
    document.head.appendChild(css);
    var box = document.createElement("div"); box.id = "iotbox";
    var say = document.createElement("div"); say.id = "iotsay"; say.style.display = "none";
    function send(m) { m.iot = 1; try { parent.postMessage(m, "*"); } catch (e) {} }
    function hp(p) { return "❤️ " + Math.max(0, Math.min(100, p.hp || 0)) + "%"; }
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function petSvg(cls) { return (window.IOTPET && PET) ? window.IOTPET.svg(PET, { size: 58, cls: cls || "" }) : ""; }
    function render(msg, cls) {
      var who = G.teacher ? cT("👩‍🏫 老师模式（星星不记录）", "👩‍🏫 Teacher mode (stars not saved)") : ((G.who ? esc(G.who) + "　" : "") + cT("已存 🌟 ", "Saved 🌟 ") + best + (total ? " / " + total : ""));
      var pet = PET ? '<div class="pv" title="' + cT('去看 ', 'Visit ') + esc(PET.name) + '" data-pet="1">' + petSvg(cls) + "</div>" : "";
      var line2 = PET ? '<span class="hp">' + (PET.hospital ? cT("🏥 住院中", "🏥 In hospital") : hp(PET)) + "　⚡ " + PET.bones + "</span>" : (G.teacher ? "" : '<span class="lnk" data-pet="1">🐾 ' + cT('领养宠物', 'Adopt a pet') + '</span>');
      box.innerHTML = pet + '<div class="col">' + (PET ? "<span><b>" + esc(PET.name) + "</b></span>" : "") + "<span>" + who + "</span>" + line2 + (msg ? '<span class="msg">' + esc(msg) + "</span>" : "") + "</div>";
    }
    box.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-pet]")) send({ type: "open_pet" }); });
    function talk(text, cls, ms) {
      if (!PET || !text) return;
      say.textContent = text; say.style.display = "block"; render("", cls);
      clearTimeout(sayT); sayT = setTimeout(function () { say.style.display = "none"; render(""); }, ms || 2800);
    }
    var CHEER = LANG === "en" ? { dog: "Woof! Amazing!", cat: "Meow~ great job!", rabbit: "Thump thump! You passed!", robot: "Beep boop! Success!" } : { dog: "汪汪！好厉害！", cat: "喵～你好棒！", rabbit: "噗噗！过关了！", robot: "哔哔！成功！" };
    function onVerdict() {
      var el = document.querySelector(".verdict");
      if (!el || el === lastV) { if (!el) lastV = null; return; }
      lastV = el;
      if (!PET || PET.hospital) return;
      if (el.classList.contains("ok")) talk(CHEER[PET.species] || cT("好厉害！", "Amazing!"), "jump");
      else if (el.classList.contains("bad")) talk((LANG === "en" ? ["Don't worry, try again!", "Just find what's wrong!", "Take your time, I'm here."] : ["别怕，再试一次！", "找到哪里不对就好了！", "慢慢来，我陪你。"])[Math.floor(Math.random() * 3)], "shake");
    }
    window.__IOT_PET = function (ev) { if (G.teacher || !ev || ev.type !== "boss") return; send({ type: "boss", ok: !!ev.ok }); };
    window.addEventListener("message", function (e) {
      if (e.source !== parent) return;
      var d = e.data || {};
      if (!d.iot) return;
      if (d.type === "saved") {
        sending = false;
        if (d.ok) { best = d.stars; total = d.total || total; if (d.pet) PET = d.pet; render(cT("✔ 存好了", "✔ Saved")); if (d.bones) talk("+" + d.bones + cT(" ⚡ 谢谢你！", " ⚡ Thank you!"), "jump"); }
        else render("⚠ " + (d.error || cT("没存到", "Not saved")));
      }
      if (d.type === "pet" && d.pet) { PET = d.pet; talk(d.msg, d.ok ? "jump" : "shake", 5200); }
    });
    function scan() {
      onVerdict();
      var root = document.getElementById("root") || document.body;
      var m = (root.textContent || "").match(/⭐\s*(\d+)\s*\/\s*(\d+)/);
      if (!m) return;
      var n = +m[1], t = +m[2];
      if (t) total = t;
      if (G.teacher || n <= best || sending) return;
      sending = true;
      setTimeout(function () { sending = false; }, 8000);
      send({ type: "star", stars: n, total: t });
    }
    var timer = null;
    function later() { if (timer) return; timer = setTimeout(function () { timer = null; scan(); }, 400); }
    function start() {
      document.body.appendChild(box); document.body.appendChild(say); render("");
      if (PET && PET.hospital) talk(PET.name + cT(" 在医院……过这个游戏的 Boss 关就能接它回家！", " is in hospital… beat this game's Boss level to bring it home!"), "", 5000);
      else if (PET && PET.hp <= 30) talk(cT("我好虚弱……过 Boss 关帮我加油！", "I feel weak… beat the Boss level to cheer me up!"), "", 4000);
      new MutationObserver(later).observe(document.getElementById("root") || document.body, { subtree: true, childList: true, characterData: true });
      later();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }.toString() + ")(); })(" + JSON.stringify(typeof LANG !== "undefined" ? LANG : "zh") + ");";
}
var PET_JS_TEXT = "";
async function petJsText() {
  if (!PET_JS_TEXT) { try { var r = await fetch("pet.js"); if (r.ok) PET_JS_TEXT = await r.text(); } catch (e) {} }
  return PET_JS_TEXT;
}
function prepareGameHtml(raw, info) {
  var html = String(raw).replace(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/[^"]*)">/g, '<link rel="stylesheet" href="$1" media="print" onload="this.media=\'all\'">');
  var head = "<script>window.__IOT_GAME=" + JSON.stringify(info).replace(/</g, "\\u003c") + ";<\/script>";
  html = html.indexOf("<head>") >= 0 ? html.replace("<head>", "<head>" + head) : head + html;
  var tail = "<script>" + PET_JS_TEXT.replace(/<\/script/gi, "<\\/script") + "<\/script><script>" + gameBridgeJS() + "<\/script>";
  return html.indexOf("</body>") >= 0 ? html.replace("</body>", tail + "</body>") : html + tail;
}
async function playPage() {
  var parts = location.hash.split("/"), gid = decodeURIComponent(parts[3] || ""), teacher = ME.role === "teacher";
  var back = teacher ? "#/t/games" : "#/s/games";
  document.body.classList.add("playing");
  var app = $("app");
  app.innerHTML = '<div class="playbar"><button class="btn sm" onclick="go(\'' + back + '\')">' + esc(gx("g_exit")) + '</button><span class="ttl" id="plTitle"></span><span class="me" id="plMe"></span></div>'
    + '<div id="plBox" class="playbox"><div class="card"><div class="loading"><i></i><i></i><i></i></div><div class="muted">' + esc(gx("g_loading")) + "</div></div></div>";
  var title = gid, best = 0, total = 0, pet = null, who = "";
  try {
    if (teacher) {
      var gr = await sb.from("games").select("*").eq("id", gid).maybeSingle();
      if (gr.data) title = gr.data.title;
    } else {
      var res = await Promise.all([sb.rpc("my_games"), sb.rpc("my_pet")]);
      var g = ((res[0].data || {}).games || []).filter(function (x) { return x.id === gid; })[0];
      if (!g) throw new Error(LANG === "en" ? "not open for your class" : "这个游戏没有开放给你们班");
      title = g.title; best = g.stars; total = g.total; who = res[0].data.name;
      pet = res[1].data && res[1].data.pet;
      if (pet) pet = { id: pet.id, species: pet.species, name: pet.name, hp: pet.hp, hospital: pet.hospital, xp: pet.xp, bones: pet.bones, stage: pet.stage, wear: pet.wear };
    }
    await petJsText();
    var raw = GAME_HTML[gid];
    if (!raw) {
      var d = await sb.storage.from(ASSETS).download("games/" + gid + ".html");
      if (d.error) throw d.error;
      raw = await d.data.text();
      GAME_HTML[gid] = raw;
    }
    if (location.hash.split("/")[3] !== parts[3]) return;
    PLAY = { gid: gid, title: title, best: best, total: total, teacher: teacher, frame: null };
    $("plTitle").textContent = "🎮 " + title;
    paintPlayMe();
    var f = document.createElement("iframe");
    f.className = "playframe";
    f.setAttribute("sandbox", "allow-scripts");
    f.setAttribute("title", title);
    f.srcdoc = prepareGameHtml(raw, { id: gid, teacher: teacher, best: best, total: total, who: who, pet: pet });
    $("plBox").innerHTML = "";
    $("plBox").appendChild(f);
    PLAY.frame = f;
  } catch (e) {
    $("plBox").innerHTML = '<div class="card"><div class="err">' + esc(gx("g_fail") + friendlyDbError(e)) + "</div></div>";
  }
}
function paintPlayMe() {
  var el = $("plMe"); if (!el || !PLAY) return;
  el.textContent = PLAY.teacher ? gx("g_teacher") : "🌟 " + PLAY.best + (PLAY.total ? " / " + PLAY.total : "");
}
function toGame(msg) { if (PLAY && PLAY.frame && PLAY.frame.contentWindow) { msg.iot = 1; PLAY.frame.contentWindow.postMessage(msg, "*"); } }
window.addEventListener("message", async function (e) {
  if (!PLAY || !PLAY.frame || e.source !== PLAY.frame.contentWindow) return;
  var d = e.data || {};
  if (!d.iot || PLAY.teacher) return;
  if (d.type === "star") {
    var n = parseInt(d.stars, 10), t = parseInt(d.total, 10) || 0;
    if (!(n >= 0 && n <= 50)) return;
    var r = await sb.rpc("game_star", { p_game: PLAY.gid, p_stars: n, p_total: t });
    var j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    if (j.ok) { PLAY.best = j.stars; if (t) PLAY.total = t; paintPlayMe(); MYGAMES = null; }
    toGame({ type: "saved", ok: j.ok, stars: j.stars, total: t, bones: j.bones, pet: j.pet, error: j.error });
  } else if (d.type === "boss") {
    var b = await sb.rpc("pet_boss", { p_game: PLAY.gid, p_ok: !!d.ok });
    if (!b.error && b.data && b.data.ok && b.data.pet) toGame({ type: "pet", pet: b.data.pet, msg: b.data.msg, ok: !!d.ok });
  } else if (d.type === "open_pet") {
    go("#/s/pet");
  }
});

/* =====================================================================
   学生：🐾 我的宠物（从 Server.py 的宠物页搬过来）
   ===================================================================== */
async function petApi(fn, args) {
  var r = await sb.rpc(fn, args);
  if (r.error) return { ok: false, error: friendlyDbError(r.error) };
  return r.data || { ok: false };
}
async function stuPet() {
  var epoch=SESSION_EPOCH;
  $("app").innerHTML = (typeof socialSeg === "function" ? socialSeg("pet") : "") + '<div id="dailyBanner"></div><div class="card petpg"><div id="petView"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  if (typeof refreshDailyBanner === "function") refreshDailyBanner(true);
  PEDIT = null; PDRAG = null;
  try {await loadPetItems();} catch(e) {}
  if(!sessionAlive(epoch) || location.hash!=="#/s/pet") return;
  await petLoad();
}

/* ---------- 宠物页（从 Server.py 的 PET_PAGE 搬过来） ---------- */
var PD=null, PPICK='dog', PTAB='food', PSAY=null, PSAYT=null;
var PSOUND_ZH={dog:'汪！汪！',cat:'喵～',rabbit:'噗噗！',robot:'哔哔！',mechdog:'嗷呜——哔！',tank:'轰隆隆～',drone:'嗡嗡嗡～',mecha:'系统启动！'}, PSOUND_EN={dog:'Woof! Woof!',cat:'Meow~',rabbit:'Thump thump!',robot:'Beep boop!',mechdog:'Awoo— beep!',tank:'Rumble rumble~',drone:'Bzzzz~',mecha:'System online!'};
var PSOUND=new Proxy({}, {get:function(o,k){ return (LANG==='en'?PSOUND_EN:PSOUND_ZH)[k]; }});
var PMOOD=null;
async function petLoad(){
  var epoch=SESSION_EPOCH, view=$("petView"), r;
  if(PET_ACTION){if(view)view.innerHTML='<div class="g4-notice">'+cT('操作处理中，请稍后刷新。','Action pending. Refresh in a moment.')+' <button class="btn ghost" onclick="petLoad()">↻ Refresh</button></div>';return;}
  try{r=await sb.rpc("my_pet");}catch(e){r={error:e};}
  if(!sessionAlive(epoch) || $("petView")!==view || location.hash!=="#/s/pet") return;
  PD=r.error?null:r.data; petDraw(); if(typeof socAfterPetLoad==='function') socAfterPetLoad();
}
var PET_ACTION=null;
function petActionLive(a){return sessionAlive(a.epoch) && PET_ACTION===a && location.hash==="#/s/pet" && $("petView")===a.view && PD===a.model;}
async function petAction(fn, args, confirm, onSuccess){
  if(PET_ACTION || !PD || !PD.ok || PD.actionUnconfirmed) return;
  var a={epoch:SESSION_EPOCH,view:$("petView"),model:PD}; PET_ACTION=a;
  if(a.view && a.view.setAttribute)a.view.setAttribute("aria-busy","true");
  try{
    if(confirm && !await ask(confirm)) return;
    if(!petActionLive(a)) return;
    var j=await petApi(fn,args);
    if(!petActionLive(a)) return;
    if(!j || !j.ok || !j.pet){PD.actionUnconfirmed=true;toast((j&&j.error)||cT("操作未确认，请刷新宠物页核对。","Action not confirmed. Refresh the pet page to check."),true);petDraw();return;}
    PD.pet=j.pet;
    if(onSuccess) onSuccess(j);
    petDraw();
    try{if(fn==='pet_buy' && typeof itemOf==='function' && itemOf(args.p_item) && itemOf(args.p_item).slot==='food' && window.PetRoom4B)PetRoom4B.charge();}catch(_visualError){}
  } catch(e){if(petActionLive(a)){PD.actionUnconfirmed=true;toast(cT("操作结果未确认，请刷新宠物页核对。","Action not confirmed. Refresh the pet page to check."),true);petDraw();}}
  finally{if(PET_ACTION===a)PET_ACTION=null;if(a.view&&a.view.removeAttribute)a.view.removeAttribute("aria-busy");}
}
function petHub(p,nxt){
  var t=typeof sT==="function"?sT:function(z,e){return LANG==="en"?e:z;};
  var g=PetRoom4B.growth(p);
  return '<div class="g4-hero g4-pet v84-hub"><div class="v84-identity"><img class="v84-avatar" src="'+esc(g.image)+'" alt="" aria-hidden="true"><div><small>'+t("我的学习伙伴","My learning companion")+'</small><h2>'+esc(p.name)+' '+((p.bond_lv||1)>=8?'<span class="bondico" title="'+t('亲密度 Lv8+','Bond Lv8+')+'">💠</span>':'')+'<button type="button" class="v84-rename" onclick="petRename()" title="'+t('改名','Rename')+'" aria-label="'+t('改名','Rename')+'">'+PetRoom4B.icon('pencil')+'</button> '+tipI(t("宠物是学习记录的一部分，按自己的节奏学习就好。","Your pet is part of your learning journey. Learn at your own pace."))+'</h2><small>'+esc(IOTPET.spName(p.species)+' · '+IOTPET.stageName(p,p.stage))+'</small></div></div><span class="v84-energy">'+PetRoom4B.icon('energy')+esc(String(p.bones))+'</span><button type="button" class="v841-refresh" onclick="petLoad()" title="'+t('刷新','Refresh')+'" aria-label="'+t('刷新','Refresh')+'">'+PetRoom4B.icon('refresh')+'</button></div>';
}
var ROOMSLOT={paper:1,wall:1,furn:1,bed:1,rug:1}, ROOMFREE={wall:1,furn:1,bed:1,rug:1};
var PEDIT=null, PDRAG=null, PITEMBY=null;
var SPOTS={wall:[0,130,-130,260,-260,65,-65,195,-195],furn:[0,180,360,520,90,270,450],bed:[0,-180,-360,-520,-90,-270],rug:[0,-150,150,-75,75]};
function itemOf(id){ if(!PITEMBY){ PITEMBY={}; IOTPET.ITEMS.forEach(function(it){ PITEMBY[it.id]=it; }); } return PITEMBY[id]; }
function slotOf(id){ var it=itemOf(id); return it?it.slot:''; }
function spotFor(id, room){ var bot=!!(PD&&PD.pet&&IOTPET.isBot(PD.pet)),positions=PetRoom4B.layout(room,slotOf,bot); var q=PetRoom4B.findSpot(slotOf(id),id,room.map(function(v,i){return {id:v.id,x:positions[i].x,y:positions[i].y};}),slotOf,bot); return q?[Math.round(q.x),Math.round(q.y)]:null; }
function rmItem(id, day, pname){ var s=slotOf(id); return s==='wall'?rmWall(id,day):s==='furn'?rmFurn(id,day):s==='bed'?rmBed(id,pname):s==='rug'?rmRug(id):''; }
function rmPaper(id){
  var P='<pattern id="wp" width="W" height="W" patternUnits="userSpaceOnUse">';
  function pat(w,body){ return P.replace(/W/g,w)+body+'</pattern>'; }
  if(id==='wp_blue') return pat(48,'<rect width="48" height="48" fill="#E1F2FC"/><rect width="16" height="48" fill="#C9E7F9"/><path d="M2 0V48 M14 0V48" stroke="#f6fcff" stroke-width="1.2"/><path d="M30 0V48" stroke="#d5e8f4" stroke-width="1"/>');
  if(id==='wp_mint') return pat(48,'<rect width="48" height="48" fill="#E6F7EE"/><path d="M0 1 H48 M1 0 V48" stroke="#BFE6CF" stroke-width="3"/><path d="M0 25 H48 M25 0 V48" stroke="#D4EFDF" stroke-width="2"/><circle cx="25" cy="25" r="2" fill="#f8fff8"/>');
  if(id==='wp_dots') return pat(50,'<rect width="50" height="50" fill="#FFE8EF"/><circle cx="12" cy="12" r="6" fill="#FFC6D6"/><circle cx="37" cy="37" r="6" fill="#FFC6D6"/><circle cx="10" cy="10" r="2" fill="#fff4f7"/><circle cx="35" cy="35" r="2" fill="#fff4f7"/>');
  if(id==='wp_circuit') return pat(90,'<rect width="90" height="90" fill="#E3F4E6"/><path d="M0 22 H30 V52 H62 M62 52 V90 M45 0 V14 H78 M30 90 V74 H10" stroke="#A9D9B1" stroke-width="3" fill="none"/><circle cx="30" cy="22" r="4" fill="#81C784"/><circle cx="62" cy="52" r="4" fill="#81C784"/><circle cx="78" cy="14" r="4" fill="#81C784"/><circle cx="10" cy="74" r="4" fill="#81C784"/><rect x="50" y="64" width="18" height="12" rx="2" fill="#B5DDBB"/><rect x="53" y="67" width="12" height="6" rx="1" fill="#d7efda"/><path d="M54 62v-3 M60 62v-3 M54 78v3 M60 78v3" stroke="#83bd98" stroke-width="1.2"/>');
  if(id==='wp_space') return pat(120,'<rect width="120" height="120" fill="#232D5C"/><circle cx="14" cy="20" r="1.8" fill="#fff"/><circle cx="70" cy="12" r="1.2" fill="#fff" opacity=".7"/><circle cx="100" cy="60" r="2" fill="#fff"/><circle cx="40" cy="78" r="1.3" fill="#fff" opacity=".8"/><circle cx="88" cy="104" r="1.5" fill="#FFF59D"/><circle cx="18" cy="108" r="1" fill="#fff"/><path d="M60 50 l2 5 l5 1 l-4 3 l1 5 l-4 -3 l-4 3 l1 -5 l-4 -3 l5 -1 Z" fill="#FFE082"/><circle cx="104" cy="22" r="7" fill="#F48FB1" opacity=".55"/><path d="M94 22 h20" stroke="#F8BBD0" stroke-width="1.5" opacity=".6"/><circle cx="102" cy="20" r="2" fill="#ffe0e7" opacity=".7"/>');
  return pat(44,'<rect width="44" height="44" fill="#FFF1D6"/><path d="M0 22 h44" stroke="#FBE3B5" stroke-width="10"/><path d="M0 17h44 M0 27h44" stroke="#fff8eb" stroke-width="1.2"/>');
}
function rmSwing(x, dur, delay, body){
  return '<g transform="translate('+x+' 0)"><g><animateTransform attributeName="transform" type="rotate" values="-4;4;-4" dur="'+dur+'s" begin="'+delay+'s" repeatCount="indefinite"/>'+body+'</g></g>';
}
function rmWall(id, day){
  var i, g='';
  if(window.SOC_RM && SOC_RM[id]) return SOC_RM[id](day);
  if(id==='clock'){
    var d=new Date(), hh=d.getHours()%12, mm=d.getMinutes(), ss=d.getSeconds();
    for(i=0;i<12;i++) g+='<rect x="-1.5" y="-35" width="3" height="'+(i%3?5:9)+'" fill="#5D4037" transform="rotate('+(i*30)+')"/>';
    return '<g transform="translate(400 100)"><circle r="46" fill="#8D6E63"/><circle r="38" fill="#FFFDF5"/>'+g+
      '<rect x="-3" y="-20" width="6" height="23" rx="3" fill="#3E2723" transform="rotate('+((hh+mm/60)*30)+')"/>'+
      '<rect x="-2" y="-31" width="4" height="34" rx="2" fill="#5D4037" transform="rotate('+(mm*6)+')"/>'+
      '<line y1="6" y2="-32" stroke="#E53935" stroke-width="1.5"><animateTransform attributeName="transform" type="rotate" from="'+(ss*6)+'" to="'+(ss*6+360)+'" dur="60s" repeatCount="indefinite"/></line><circle r="4" fill="#E53935"/></g>';
  }
  if(id==='painting') return '<path d="M345 40 L400 20 L455 40" stroke="#6D4C41" stroke-width="2" fill="none"/><circle cx="400" cy="20" r="3" fill="#6D4C41"/><g transform="translate(330 40)"><rect width="140" height="104" rx="4" fill="#A1887F"/><rect x="9" y="9" width="122" height="86" fill="#FFE0B2"/><circle cx="96" cy="34" r="12" fill="#FF8A65"/><path d="M9 95 L44 46 L66 72 L88 52 L131 95 Z" fill="#7986CB"/><path d="M44 46 l-8 11 h16 Z M88 52 l-7 9 h14 Z" fill="#fff"/><path d="M9 95 Q50 78 131 88 V95 Z" fill="#81C784"/></g>';
  if(id==='cork') return '<g transform="translate(320 38)"><rect width="160" height="112" rx="6" fill="#8D6E63"/><rect x="7" y="7" width="146" height="98" rx="3" fill="#D9A867"/>'+
    '<g transform="rotate(-6 38 35)"><rect x="18" y="16" width="40" height="38" fill="#FFF59D"/><path d="M24 30 h28 M24 38 h22 M24 46 h16" stroke="#C0B000" stroke-width="2"/></g>'+
    '<g transform="rotate(4 92 37)"><rect x="70" y="18" width="44" height="38" fill="#fff"/><rect x="74" y="22" width="36" height="24" fill="#90CAF9"/><circle cx="86" cy="32" r="5" fill="#FFD54F"/><path d="M74 46 l12 -10 l10 7 l14 -9 v12 Z" fill="#66BB6A"/></g>'+
    '<g transform="rotate(5 121 78)"><rect x="100" y="60" width="42" height="36" fill="#F8BBD0"/><path d="M110 72 q11 -10 22 0 q-11 18 -22 0" fill="#EC407A"/></g>'+
    '<g transform="rotate(-3 50 79)"><rect x="18" y="64" width="64" height="30" fill="#C5E1A5"/><text x="50" y="85" text-anchor="middle" font-size="13" font-weight="900" fill="#33691E" font-family="sans-serif">作业 ✓</text></g>'+
    '<circle cx="38" cy="18" r="4" fill="#E53935"/><circle cx="92" cy="20" r="4" fill="#1E88E5"/><circle cx="121" cy="62" r="4" fill="#43A047"/><circle cx="50" cy="66" r="4" fill="#FB8C00"/></g>';
  if(id==='poster') return '<g transform="translate(340 30)"><rect width="120" height="150" rx="4" fill="#fff" stroke="#B0BEC5" stroke-width="3"/><rect width="120" height="26" rx="3" fill="#1565C0"/><text x="60" y="18" text-anchor="middle" font-size="13" font-weight="900" fill="#fff" font-family="sans-serif">欧姆定律</text><text x="60" y="56" text-anchor="middle" font-size="20" font-weight="900" fill="#0D47A1" font-family="sans-serif">V = I × R</text>'+
    '<path d="M20 128 V80 H44 l4 -7 l6 14 l6 -14 l6 14 l6 -14 l4 7 H100 V128 Z" stroke="#37474F" stroke-width="2.5" fill="none" stroke-linejoin="round"/><rect x="52" y="120" width="16" height="16" fill="#fff"/><path d="M56 116 v24 M64 121 v14" stroke="#37474F" stroke-width="3"/><rect x="92" y="96" width="16" height="18" fill="#fff"/><path d="M93 98 h14 l-7 11 Z" fill="#EF5350"/><path d="M93 110 h14" stroke="#37474F" stroke-width="2.5"/><text x="60" y="94" text-anchor="middle" font-size="9" fill="#78909C" font-family="sans-serif">220Ω</text></g>';
  if(id==='neon') return '<g transform="translate(400 98)"><rect x="-92" y="-36" width="184" height="72" rx="14" fill="#263238" stroke="#37474F" stroke-width="4"/><text '+(day?'':'class="rm-neon" filter="url(#nglow)" ')+'y="12" text-anchor="middle" font-size="34" font-weight="900" font-family="sans-serif" fill="none" stroke="'+(day?'#F48FB1':'#FF4FA3')+'" stroke-width="2.5">IoT LAB</text></g>';
  if(id==='cert') return '<g transform="translate(340 36)"><rect width="120" height="92" rx="4" fill="#D4A017"/><rect x="7" y="7" width="106" height="78" fill="#FFF8E1"/><rect x="12" y="12" width="96" height="68" fill="none" stroke="#E0B84C" stroke-width="1.5"/><text x="60" y="40" text-anchor="middle" font-size="20" font-weight="900" fill="#B71C1C" font-family="sans-serif">奖 状</text><path d="M30 52 h60 M36 60 h48" stroke="#BCAAA4" stroke-width="2"/><path d="M88 76 l-5 14 l7 -3 l4 6 l2 -14" fill="#C62828"/><circle cx="92" cy="70" r="9" fill="#E53935"/><circle cx="92" cy="70" r="4" fill="#FFD54F"/></g>';
  if(id==='lantern'){
    var L='<path d="M0 0 V40" stroke="#B71C1C" stroke-width="2"/><rect x="-12" y="38" width="24" height="7" rx="2" fill="#FFC107"/><ellipse cy="68" rx="30" ry="25" fill="#E53935"/><path d="M-15 46 Q-23 68 -15 90 M0 43 V93 M15 46 Q23 68 15 90" stroke="#C62828" stroke-width="2" fill="none"/><rect x="-12" y="90" width="24" height="7" rx="2" fill="#FFC107"/><path d="M-4 97 v22 M0 97 v26 M4 97 v22" stroke="#FFC107" stroke-width="2"/><text y="76" text-anchor="middle" font-size="20" font-weight="900" fill="#FFD54F" font-family="sans-serif">福</text>';
    return rmSwing(345,3,0,L)+rmSwing(455,3,-1.5,L);
  }
  if(id==='ketupat_hang'){
    function K(len){ return '<path d="M0 0 V'+len+'" stroke="#558B2F" stroke-width="2"/><g transform="translate(0 '+(len+18)+')"><path d="M0 -18 L18 0 L0 18 L-18 0 Z" fill="#8BC34A" stroke="#558B2F" stroke-width="2"/><path d="M-9 -9 L9 9 M9 -9 L-9 9 M-4.5 -13.5 L13.5 4.5 M4.5 -13.5 L-13.5 4.5" stroke="#DCE775" stroke-width="2"/><path d="M0 18 q-3 10 -8 14 M0 18 q3 10 8 14" stroke="#558B2F" stroke-width="2" fill="none"/></g>'; }
    return rmSwing(340,3.4,0,K(40))+rmSwing(400,3,-1,K(70))+rmSwing(460,3.6,-2,K(50));
  }
  if(id==='fairy'){
    var pts=[[268,33],[298,44],[328,48],[358,43],[388,34],[418,35],[448,45],[478,48],[508,42],[536,31]], cs=['#EF5350','#FFEE58','#42A5F5','#66BB6A','#AB47BC'];
    g='<path d="M250 24 Q325 70 400 30 Q475 70 550 24" stroke="#33691E" stroke-width="2.5" fill="none"/>';
    pts.forEach(function(p,k){ g+='<g transform="translate('+p[0]+' '+p[1]+')"><rect x="-2.5" y="-3" width="5" height="5" fill="#33691E"/><path class="rm-blink" style="animation-delay:'+(-k*0.37).toFixed(2)+'s" d="M0 1 l3.2 6.6 l7.2 1 l-5.2 5 l1.2 7.2 l-6.4 -3.4 l-6.4 3.4 l1.2 -7.2 l-5.2 -5 l7.2 -1 Z" fill="'+cs[k%5]+'"/></g>'; });
    return g;
  }
  return '';
}
function rmBooks(y0, seed){
  var cs=['#E53935','#1E88E5','#43A047','#FDD835','#8E24AA','#FB8C00','#00ACC1','#6D4C41'], x=12, g='', k=seed;
  while(x<150){ var w=8+(k*7)%7, h=26+(k*11)%14; if(x+w>158) break; g+='<rect x="'+x+'" y="'+(y0-h)+'" width="'+w+'" height="'+h+'" rx="1.5" fill="'+cs[k%cs.length]+'"/>'; x+=w+2; k++; if(k%6===0) x+=8; }
  return g;
}
function rmFurn(id, day){
  var g='', i;
  if(window.SOC_RM && SOC_RM[id]) return SOC_RM[id](day);
  if(id==='plant'){
    var lv=[[-38,-95,-40],[-16,-120,-14],[12,-122,12],[36,-100,40],[-46,-66,-66],[46,-70,64]];
    lv.forEach(function(a){ g+='<path d="M0 -52 Q'+(a[0]/2)+' '+(a[1]/1.6)+' '+a[0]+' '+a[1]+'" stroke="#2E7D32" stroke-width="3" fill="none"/><g transform="translate('+a[0]+' '+a[1]+') rotate('+a[2]+')"><ellipse rx="15" ry="28" fill="#43A047"/><path d="M0 -24 V24" stroke="#2E7D32" stroke-width="2"/><path d="M-15 -4 l8 2 M15 6 l-8 -2" stroke="#E8F5E9" stroke-width="3"/></g>'; });
    return '<g transform="translate(120 306)"><g class="rm-sway">'+g+'</g><path d="M-28 -52 H28 L22 0 H-22 Z" fill="#E07A5F"/><rect x="-31" y="-58" width="62" height="10" rx="3" fill="#C8644B"/></g>';
  }
  if(id==='lamp') return '<g transform="translate(46 0)">'+(day?'':'<path d="M-26 182 L26 182 L84 304 L-60 304 Z" fill="#FFF59D" opacity=".22"/>')+'<ellipse cy="302" rx="22" ry="6" fill="#5D4037"/><rect x="-3" y="178" width="6" height="124" fill="#6D4C41"/><path d="M-26 182 L26 182 L16 146 L-16 146 Z" fill="'+(day?'#FFCC80':'#FFE082')+'"/>'+(day?'':'<ellipse cy="184" rx="20" ry="5" fill="#FFFDE7"/>')+'</g>';
  if(id==='bookshelf') return '<g transform="translate(28 196)"><rect width="170" height="110" rx="4" fill="#8D6E63"/><rect x="8" y="8" width="154" height="44" fill="#5D4037"/><rect x="8" y="60" width="154" height="44" fill="#5D4037"/>'+rmBooks(52,1)+rmBooks(104,4)+'</g>';
  if(id==='aquarium'){
    g='<rect x="36" y="252" width="160" height="54" rx="4" fill="#8D6E63"/><path d="M116 256 V302" stroke="#6D4C41" stroke-width="2"/><circle cx="108" cy="280" r="3" fill="#D7CCC8"/><circle cx="124" cy="280" r="3" fill="#D7CCC8"/>'+
      '<rect x="42" y="176" width="148" height="76" rx="6" fill="#81D4FA" opacity=".9" stroke="#90A4AE" stroke-width="4"/><rect x="44" y="178" width="144" height="8" fill="#B3E5FC"/><path d="M44 240 Q80 232 116 240 T188 238 V250 H44 Z" fill="#FFE0B2"/>'+
      '<path class="rm-sway" d="M62 248 q-8 -16 0 -30 q8 -14 0 -26" stroke="#2E7D32" stroke-width="5" fill="none"/><path class="rm-sway" style="animation-delay:-2s" d="M170 248 q8 -14 0 -26 q-8 -12 0 -22" stroke="#388E3C" stroke-width="5" fill="none"/>'+
      '<g class="rm-swim"><path d="M70 206 q12 -10 24 0 q-12 10 -24 0 Z M94 206 l9 -7 v14 Z" fill="#FF7043"/><circle cx="76" cy="204" r="1.8" fill="#263238"/></g>'+
      '<g class="rm-swim rm-swim2"><path d="M110 226 q9 -7 18 0 q-9 7 -18 0 Z M128 226 l7 -5 v10 Z" fill="#FFD54F"/><circle cx="115" cy="225" r="1.5" fill="#263238"/></g>';
    for(i=0;i<3;i++) g+='<circle class="rm-bub" style="animation-delay:'+(-i)+'s" cx="'+(150+i*6)+'" cy="236" r="'+(2+i)+'" fill="#E1F5FE"/>';
    return g;
  }
  if(id==='desk'){
    var cl=['#82B1FF','#FFAB40','#69F0AE','#FF80AB','#82B1FF'], ws=[50,38,58,30,44];
    for(i=0;i<5;i++) g+='<rect x="'+(88+(i%2)*8)+'" y="'+(186+i*7)+'" width="'+ws[i]+'" height="3.5" rx="1.5" fill="'+cl[i]+'"/>';
    return '<rect x="22" y="232" width="190" height="12" rx="3" fill="#8D6E63"/><rect x="30" y="244" width="8" height="60" fill="#6D4C41"/><rect x="196" y="244" width="8" height="60" fill="#6D4C41"/>'+
      '<rect x="78" y="174" width="88" height="56" rx="4" fill="#37474F"/><rect x="83" y="179" width="78" height="46" fill="#102027"/>'+g+'<rect class="rm-blink" x="88" y="221" width="6" height="3.5" fill="#fff"/><rect x="70" y="228" width="104" height="5" rx="2" fill="#90A4AE"/>'+
      '<rect x="40" y="214" width="16" height="18" rx="3" fill="#EF5350"/><path d="M56 218 q7 0 7 6 q0 6 -7 6" stroke="#EF5350" stroke-width="3" fill="none"/><path d="M44 208 q3 -5 0 -9 M51 208 q3 -5 0 -9" stroke="#B0BEC5" stroke-width="1.5" fill="none" opacity=".8"/>'+
      '<rect x="180" y="220" width="26" height="12" rx="2" fill="#00979D"/><circle class="rm-blink" cx="200" cy="225" r="2" fill="#7CFFB2"/>';
  }
  if(id==='printer3d') return '<rect x="44" y="258" width="150" height="48" rx="4" fill="#78909C"/><rect x="56" y="268" width="34" height="18" rx="2" fill="#263238"/><text x="73" y="281" text-anchor="middle" font-size="10" font-weight="900" fill="#7CFFB2" font-family="monospace">62%</text><circle cx="176" cy="277" r="5" fill="#B0BEC5"/>'+
    '<rect x="62" y="166" width="114" height="94" rx="4" fill="none" stroke="#37474F" stroke-width="7"/><rect x="72" y="244" width="94" height="8" fill="#455A64"/>'+
    '<rect x="106" y="226" width="26" height="18" rx="2" fill="#FF9800"><animate attributeName="height" values="2;18;18" dur="8s" repeatCount="indefinite"/><animate attributeName="y" values="242;226;226" dur="8s" repeatCount="indefinite"/></rect>'+
    '<rect x="66" y="194" width="106" height="5" fill="#90A4AE"/><g class="rm-head"><rect x="104" y="188" width="30" height="20" rx="3" fill="#FF7043"/><path d="M116 208 l3 9 l3 -9 Z" fill="#37474F"/></g>';
  if(id==='mandarin'){
    var os=[[96,196],[122,180],[146,200],[108,224],[136,228],[84,232],[158,234],[122,206],[100,256],[146,254]];
    os.forEach(function(o){ g+='<circle cx="'+o[0]+'" cy="'+o[1]+'" r="7" fill="#FB8C00"/><circle cx="'+(o[0]-2)+'" cy="'+(o[1]-2)+'" r="2" fill="#FFCC80"/>'; });
    return '<circle cx="120" cy="216" r="50" fill="#2E7D32"/><circle cx="90" cy="232" r="30" fill="#388E3C"/><circle cx="152" cy="230" r="30" fill="#388E3C"/>'+g+'<rect x="128" y="236" width="12" height="18" rx="1" fill="#E53935"/><path d="M84 306 L156 306 L164 262 L76 262 Z" fill="#C62828"/><rect x="72" y="256" width="96" height="10" rx="3" fill="#B71C1C"/><text x="120" y="294" text-anchor="middle" font-size="22" font-weight="900" fill="#FFD54F" font-family="sans-serif">福</text>';
  }
  if(id==='pelita'){
    [[60,210],[115,190],[170,220]].forEach(function(p,k){
      g+='<rect x="'+(p[0]-3)+'" y="'+p[1]+'" width="6" height="'+(306-p[1])+'" fill="#C8A165"/><path d="M'+(p[0]-3)+' '+(p[1]+30)+' h6 M'+(p[0]-3)+' '+(p[1]+62)+' h6" stroke="#8D6E63" stroke-width="2"/>'+
        '<path d="M'+(p[0]-11)+' '+p[1]+' h22 l-4 -9 h-14 Z" fill="#8D6E63"/><path class="rm-flame" style="animation-delay:'+(-k*0.07)+'s" d="M'+p[0]+' '+(p[1]-9)+' q-6 -9 0 -20 q6 11 0 20 Z" fill="#FFCA28"/>'; });
    return g;
  }
  if(id==='xmastree'){
    var cs=['#E53935','#FDD835','#42A5F5','#AB47BC'], bs=[[104,214],[136,224],[92,252],[120,246],[150,258],[78,282],[110,278],[142,286],[166,280]];
    bs.forEach(function(b,k){ g+='<circle class="rm-blink" style="animation-delay:'+(-k*0.3).toFixed(1)+'s" cx="'+b[0]+'" cy="'+b[1]+'" r="5" fill="'+cs[k%4]+'"/>'; });
    return '<rect x="110" y="284" width="20" height="22" fill="#6D4C41"/><path d="M120 226 L190 292 H50 Z" fill="#43A047"/><path d="M120 196 L176 262 H64 Z" fill="#388E3C"/><path d="M120 168 L164 232 H76 Z" fill="#2E7D32"/>'+g+'<path d="M120 152 l4 9 l10 1 l-7 6 l2 10 l-9 -5 l-9 5 l2 -10 l-7 -6 l10 -1 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="1.5"/>';
  }
  return '';
}
function rmBed(id, name){
  var sh='<ellipse cx="640" cy="336" rx="88" ry="10" fill="#000" opacity=".12"/>', g='', i;
  if(id==='basket') return sh+'<g transform="translate(640 318)"><ellipse cy="-30" rx="84" ry="20" fill="#8D6630"/><ellipse cy="-30" rx="70" ry="13" fill="#FFCC80"/><ellipse cx="-14" cy="-33" rx="26" ry="6" fill="#FFE0B2"/><path d="M-84 -30 Q-82 14 -70 22 Q0 40 70 22 Q82 14 84 -30 Q80 -12 0 -10 Q-80 -12 -84 -30 Z" fill="#C8A165"/><path d="M-80 -12 Q0 8 80 -12 M-76 2 Q0 22 76 2 M-70 14 Q0 32 70 14" stroke="#9C7536" stroke-width="2.5" fill="none"/><path d="M-60 -8 l-4 30 M-30 -4 l-2 32 M0 -2 v34 M30 -4 l2 32 M60 -8 l4 30" stroke="#9C7536" stroke-width="2" opacity=".6"/><path d="M-84 -30 Q0 -10 84 -30" stroke="#A67C3D" stroke-width="7" fill="none" stroke-linecap="round"/></g>';
  if(id==='beanbag') return sh+'<path d="M572 330 Q560 270 610 252 Q650 238 690 262 Q724 284 712 330 Q640 346 572 330 Z" fill="#FF7043"/><path d="M600 268 Q640 250 676 270" stroke="#FFAB91" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M618 302 q22 10 44 0" stroke="#E64A19" stroke-width="3" fill="none"/>';
  if(id==='tent') return sh+'<path d="M640 196 L724 332 H556 Z" fill="#FFB74D"/><path d="M640 196 L598 332 M640 196 L682 332" stroke="#FB8C00" stroke-width="5"/><path d="M640 254 L678 332 H602 Z" fill="#5D4037"/><path d="M640 254 L602 332 H622 Z" fill="#FFCC80"/><path d="M630 186 L650 206 M650 186 L630 206" stroke="#8D6E63" stroke-width="3"/><path d="M640 196 V172" stroke="#5D4037" stroke-width="3"/><path d="M640 172 l18 6 l-18 6 Z" fill="#E53935"/>';
  if(id==='cabin'){
    var nm=String(name||'').slice(0,5);
    return sh+'<rect x="575" y="250" width="130" height="82" fill="#A1887F"/><path d="M575 266 h130 M575 282 h130 M575 298 h130 M575 314 h130" stroke="#8D6E63" stroke-width="2"/><path d="M560 256 L640 196 L720 256" fill="#E53935" stroke="#B71C1C" stroke-width="6" stroke-linejoin="round"/><path d="M612 332 V296 Q640 266 668 296 V332 Z" fill="#4E342E"/><ellipse cx="640" cy="328" rx="22" ry="5" fill="#B39DDB"/><rect x="612" y="228" width="56" height="16" rx="3" fill="#FFF8E1" stroke="#8D6E63" stroke-width="1.5"/><text x="640" y="240" text-anchor="middle" font-size="11" font-weight="900" fill="#5D4037" font-family="sans-serif">'+esc(nm)+'</text>';
  }
  if(id==='spacepod'){
    for(i=0;i<5;i++) g+='<circle class="rm-blink" style="animation-delay:'+(-i*0.3).toFixed(1)+'s" cx="'+(590+i*25)+'" cy="316" r="4" fill="#7CFFB2"/>';
    return sh+'<path d="M590 326 l-12 12 M690 326 l12 12" stroke="#90A4AE" stroke-width="5" stroke-linecap="round"/><ellipse cx="640" cy="302" rx="88" ry="32" fill="#ECEFF1" stroke="#B0BEC5" stroke-width="4"/><path d="M572 298 Q640 222 708 298 Z" fill="#B3E5FC" opacity=".8" stroke="#81D4FA" stroke-width="3"/><path d="M596 282 Q620 254 650 250" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".85"/>'+g;
  }
  return '<ellipse cx="640" cy="320" rx="80" ry="22" fill="#8E6BBF"/><ellipse cx="640" cy="312" rx="64" ry="14" fill="#B39DDB"/>';
}
function rmRug(id){
  var g='', i;
  if(window.SOC_RM && SOC_RM[id]) return SOC_RM[id]();
  if(id==='rug_blue') return '<ellipse cx="400" cy="345" rx="250" ry="30" fill="#64B5F6"/><ellipse cx="400" cy="345" rx="234" ry="24" fill="#90CAF9"/><ellipse cx="400" cy="345" rx="248" ry="29" fill="none" stroke="#E3F2FD" stroke-width="4" stroke-dasharray="2 7"/>';
  if(id==='rug_soccer') return '<ellipse cx="400" cy="345" rx="250" ry="30" fill="#43A047"/><ellipse cx="400" cy="345" rx="236" ry="24" fill="none" stroke="#fff" stroke-width="3"/><path d="M400 321 V369" stroke="#fff" stroke-width="3"/><ellipse cx="400" cy="345" rx="42" ry="10" fill="none" stroke="#fff" stroke-width="3"/><path d="M178 336 h22 v18 h-22 M622 336 h-22 v18 h22" stroke="#fff" stroke-width="3" fill="none"/>';
  if(id==='rug_rainbow'){
    ['#EF5350','#FFA726','#FFEE58','#66BB6A','#42A5F5','#7E57C2'].forEach(function(c,k){ g+='<ellipse cx="400" cy="345" rx="'+(250-k*36)+'" ry="'+(30-k*4.3).toFixed(1)+'" fill="'+c+'"/>'; });
    return g;
  }
  if(id==='kolam'){
    var cs=['#E91E63','#FF9800','#FFEB3B','#4CAF50','#2196F3','#9C27B0'];
    g='<ellipse cx="400" cy="345" rx="250" ry="30" fill="#FFF8E1"/><ellipse cx="400" cy="345" rx="240" ry="26" fill="none" stroke="#E91E63" stroke-width="2" stroke-dasharray="3 5"/>';
    for(i=0;i<18;i++){ var a=i/18*Math.PI*2; g+='<circle cx="'+(400+Math.cos(a)*190).toFixed(1)+'" cy="'+(345+Math.sin(a)*20).toFixed(1)+'" r="5" fill="'+cs[i%6]+'"/>'; }
    for(i=0;i<12;i++){ var b=i/12*Math.PI*2; g+='<ellipse cx="'+(400+Math.cos(b)*100).toFixed(1)+'" cy="'+(345+Math.sin(b)*11).toFixed(1)+'" rx="12" ry="4" fill="'+cs[(i+3)%6]+'"/>'; }
    return g+'<ellipse cx="400" cy="345" rx="30" ry="7" fill="#E91E63"/><ellipse cx="400" cy="345" rx="12" ry="3" fill="#FFEB3B"/>';
  }
  return '<ellipse cx="400" cy="345" rx="250" ry="30" fill="#E57373" opacity=".45"/>';
}
function roomSVG(hosp, hr, w, pname, room, editing, bot, night){
  if(hosp) return '<svg class="bg" viewBox="0 0 800 380"><rect width="800" height="380" fill="#F1F8FB"/><rect y="290" width="800" height="90" fill="#CFE3EA"/><rect x="40" y="40" width="150" height="110" rx="8" fill="#BFE3F5" stroke="#fff" stroke-width="8"/><g transform="translate(640 70)"><rect x="-40" y="-30" width="80" height="60" rx="10" fill="#fff" stroke="#E53935" stroke-width="5"/><path d="M-12 0 h24 M0 -12 v24" stroke="#E53935" stroke-width="9"/></g><text x="640" y="130" text-anchor="middle" font-size="18" font-weight="900" fill="#C62828" font-family="sans-serif">宠物医院</text><rect x="230" y="250" width="340" height="40" rx="10" fill="#90A4AE"/><rect x="220" y="170" width="18" height="140" rx="6" fill="#78909C"/><rect x="250" y="226" width="320" height="34" rx="12" fill="#ECEFF1"/><rect x="342" y="198" width="116" height="50" rx="20" fill="#B3E5FC"/><g transform="translate(150 120)"><rect x="-4" y="0" width="8" height="170" fill="#B0BEC5"/><rect x="-16" y="-6" width="32" height="44" rx="8" fill="#E1F5FE" stroke="#81D4FA" stroke-width="3"/><path d="M0 38 Q20 80 90 120" stroke="#81D4FA" stroke-width="3" fill="none"/></g></svg>';
  w=w||{}; room=room||[];
  var positions=PetRoom4B.layout(room,slotOf,!!bot);
  var day=typeof night==="boolean"?!night:hr>=7&&hr<18, wallH='', rugs='', fl=[], hasBed=false;
  function obj(slot,id,q,body,cls,i){
    var d=PetRoom4B.depth(slot,q);
    return '<g class="'+cls+'" data-slot="'+slot+'" data-item="'+esc(id||'')+'" data-i="'+i+'" data-x="'+q.x+'" data-y="'+q.y+'"'+(slot==='bed'||slot==='furn'||slot==='bowl'?' data-depth="'+(slot==='bowl'?328:d)+'"':'')+' transform="translate('+q.x+' '+q.y+')"><g class="rmb">'+body+'</g></g>';
  }
  room.forEach(function(r,i){
    var s=slotOf(r.id); if(!ROOMFREE[s]) return;
    var q=positions[i],g=obj(s,r.id,q,PetRoom4B.decoration(rmItem(r.id,day,pname),r.id,s,bot),'rmi'+(editing&&PEDIT&&PEDIT.sel===i?' sel':''),i);
    if(s==='wall')wallH+=g;
    else if(s==='rug')rugs+=g;
    else {if(s==='bed')hasBed=true;fl.push({k:PetRoom4B.depth(s,q),i:i,g:g});}
  });
  if(!hasBed)fl.push({k:304,i:-1,g:obj('bed','',{x:0,y:0},PetRoom4B.decoration(rmBed('',pname),'','bed',bot),'p4b-default-bed',-1)});
  if(!bot)fl.push({k:328,i:-2,g:obj('bowl','',{x:0,y:0},PetRoom4B.bowl(),'p6-default-bowl',-2)});
  fl.sort(function(a,b){ return a.k-b.k || a.i-b.i; });
  return '<svg class="bg" viewBox="0 '+PetRoom4B.top+' 800 '+PetRoom4B.height+'"><defs>'+rmPaper(w.paper)+'<filter id="nglow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'+
    PetRoom4B.shell(!!bot,day,w.paper,0)+PetRoom4B.lighting(!!bot,room,positions,slotOf)+wallH+rugs+fl.map(function(x){return x.g;}).join('')+'</svg>';

}
function hpStr(p){ return hpHearts(p); }
function saleOn(it){ var s=PD&&PD.sale; return !!(s && s.pct>0 && (it.slot!=='food' || s.food)); }
function salePrice(it){ return saleOn(it) ? Math.round(it.price*(100-PD.sale.pct)/100) : it.price; }
function priceTxt(it){ return saleOn(it) ? '<s style="opacity:.6">'+it.price+'</s> '+salePrice(it) : String(it.price); }
/* V9：宠物学会的技能（快忘了、忘了的排前面） */
function petSkillsHTML(p){
  var sk=p&&p.skills; if(!sk||!sk.list)return '';
  var lab={ok:cT('🟢 记得','🟢 Remembers'),soon:cT('🟡 快忘了','🟡 Fading'),gone:cT('⚪ 忘了','⚪ Forgot')}, ord={gone:0,soon:1,ok:2};
  var today=new Date(Date.now()+8*3600e3).toISOString().slice(0,10);
  function when(d){var n=Math.round((Date.parse(d)-Date.parse(today))/864e5);return n<=0?cT('今天要复习','Review today'):n===1?cT('明天复习','Review tomorrow'):cT(n+' 天后复习','Review in '+n+' days');}
  var list=sk.list.slice().sort(function(a,b){return (ord[a.state]-ord[b.state])||(a.state==='ok'?String(a.due).localeCompare(String(b.due)):0)||(parseInt(String(a.week).slice(1),10)-parseInt(String(b.week).slice(1),10));});
  var h='<section class="card v9-skills"><h3 style="margin:0">🧠 '+cT('宠物学会的技能','Skills your pet knows')+' <span class="muted" style="font-weight:400">('+list.length+')</span></h3>';
  if(!list.length) return h+'<div class="muted" style="margin-top:6px">'+cT('还没学会任何技能。去做 📝 每日 3 题，或上课时的当堂问答，就能教它！','No skills yet. Do 📝 Daily 3 or a class quiz to teach it!')+'</div></section>';
  h+='<div class="muted" style="margin:4px 0 8px">'+cT('一个上过的周 = 一个技能。复习答对就记得更久（1 → 3 → 7 → 14 → 30 天）；太久没复习会慢慢忘记。','Each week you have had = one skill. Right reviews keep it longer (1 → 3 → 7 → 14 → 30 days); skip reviews and it slowly fades.')+'</div><ul class="v9-skill-list">';
  list.forEach(function(s){
    h+='<li class="v9-sk-'+esc(s.state)+'"><b>'+esc(s.week)+'</b> '+esc(s.topic||s.week)+'<span class="v9-sk-st">'+lab[s.state]+'</span><small>'+(s.state==='ok'?when(s.due):cT('去 📝 每日 3 题复习','Review in 📝 Daily 3'))+'</small></li>';
  });
  return h+'</ul></section>';
}
function petGrowthHTML(p){
  var g=PetRoom4B.growth(p);
  return '<section class="p64-growth"><div class="p64-growth-head"><div><small>'+cT("成长记录","Growth journal")+'</small><b>'+esc(g.names[g.stage])+'</b></div><span class="pill">'+cT("阶段","Stage")+' '+(g.stage+1)+' / 5</span></div><div class="p64-stages">'+g.names.map(function(n,i){
    return '<div class="p64-stage'+(i===g.stage?' current':i<g.stage?' reached':' future')+'"'+(i===g.stage?' aria-current="step"':'')+'><div class="p64-stage-art"><img alt="" src="'+g.images[i]+'" style="--stage-size:'+g.scales[i]+'"></div><b>'+esc(n)+'</b><small>'+(g.unit==='skill'?'🧠 ':'☆ ')+g.thresholds[i]+'</small></div>';
  }).join('')+'</div><div class="p64-progress-label"><span>'+(g.unit==='skill'?cT("学会的技能","Skills learned"):cT("学习星星","Learning stars"))+'</span><b>'+esc(String(g.xp))+(g.stage<4?' / '+g.thresholds[g.stage+1]:'')+'</b></div><div class="p64-progress" role="progressbar" aria-label="'+cT("当前阶段进度","Current stage progress")+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+g.progress+'"><i style="width:'+g.progress+'%"></i></div>'+(g.skills?'<div class="v9-skillsum">🟢 '+cT('记得 ','Remembers ')+g.skills.ok+' · 🟡 '+cT('快忘了 ','Fading ')+g.skills.soon+' · ⚪ '+cT('忘了 ','Forgot ')+g.skills.gone+(g.skills.soon||g.skills.gone?' <a href="#/s/daily">'+cT('去教它 →','Teach it →')+'</a>':'')+'</div>':'')+'</section>';
}
/* 6.1 J05：日记是服务器写的中文 → EN 模式逐句换成英文（课程名字先保留中文） */
var PBADGE_EN = null, PBADGE_LOADING = false;
var PLOG_EN = [
  ["🏅 拿到专属装扮「小工具腰带」：第一件作品带回家！", "🏅 Got the exclusive outfit \"Tool belt\": first project taken home!"],
  ["👾 全班打赢了 Bug 大魔王！+20 ⚡", "👾 The whole class beat the Bug Boss! +20 ⚡"],
  ["✅ 作品验收通过 +30 ⚡ +1 经验", "✅ Project check passed +30 ⚡ +1 XP"],
  ["💥 Boss 战大爆炸，全班的宠物都被炸到 −10% 健康", "💥 Boss explosion! Every pet in class lost 10% health"],
  ["🏅 之前拿到的专属装扮已经帮你穿上！", "🏅 Your earlier exclusive outfits are now on!"],
  [" 太久没吃东西，饿到住院了……过一个 Boss 关接它回家", " went too long without food and is in hospital… beat a Boss level to bring it home"],
  [" 被打到住院了……过一个 Boss 关接它回家", " got knocked into hospital… beat a Boss level to bring it home"],
  ["🚚 从体验班搬过来了！以后是 ", "🚚 Moved over from the trial class! Now in "],
  ["🧪 老师测试：亲密度改成 ", "🧪 Teacher test: bond set to "],
  ["，这次一定更厉害！", " — even better this time!"],
  ["，全对 +1 经验！", ", all correct +1 XP!"],
  [" 从医院接回家了！", " is home from hospital!"],
  [" 治好了，❤️ 满满", " is healed, ❤️ full"],
  [" 治好了，健康满满", " is healed, full health"],
  ["⛑️ 拿到工程师安全帽！", "⛑️ Got the engineer hard hat!"],
  [" Boss 战答对 ", " Boss battle: got "],
  ["当堂问答答对 ", "Class quiz: got "],
  ["🏅 拿到专属装扮「", "🏅 Got the exclusive outfit \""],
  ["🏅 拿到徽章「", "🏅 Got the badge \""],
  ["📖 合成零件卡「", "📖 Made the part card \""],
  ["❤️ 亲密度升到 Lv", "❤️ Bond went up to Lv"],
  ["📝 每日 3 题答对 ", "📝 Daily 3: got "],
  ["👩‍🏫 老师奖励 +", "👩‍🏫 Teacher reward +"],
  ["👩‍🏫 老师把 ", "👩‍🏫 Teacher gave "],
  ["🎁 之前存着的 ", "🎁 Your saved "],
  ["长大了！现在是「", "grew up! Now a \""],
  ["升级了！现在是「", "upgraded! Now a \""],
  ["🧪 老师测试：", "🧪 Teacher test: "],
  ["」！送你 ", "\"! You get "],
  [" 作品验收通过（", " project check passed ("],
  ["👾 全班打赢了", "👾 The whole class beat"],
  [" ⚡ 全部给你！", " ⚡ all for you!"],
  [" 颗星换成 ", " stars turned into "],
  [" 帮你喂了 ", " fed your pet "],
  ["（一次就过）", " (first try)"],
  ["🕵️ 破案：", "🕵️ Solved: "],
  ["🔌 接线：", "🔌 Wiring: "],
  ["🕵️ 破案过关", "🕵️ Detective passed"],
  ["🔌 接线过关", "🔌 Wiring passed"],
  ["🐾 领养了 ", "🐾 Adopted "],
  ["🏆 集满「", "🏆 Completed the set \""],
  ["🍖 帮 ", "🍖 Fed "],
  ["🎁 送了 ", "🎁 Gave "],
  ["📈 升上 ", "📈 Moved up to "],
  ["🔁 重读 ", "🔁 Repeating "],
  ["✏️ 改名：", "✏️ Renamed: "],
  ["⭐ 在《", "⭐ In \""],
  ["》多拿 ", "\" got "],
  [" 颗星，+", " more stars, +"],
  ["之前拿的 ", "Earlier "],
  [" ⚡ 送你", " ⚡ for you"],
  ["（减半）", " (half)"],
  [" Boss 战", " Boss battle"],
  [" 当堂问答", " class quiz"],
  ["做完功课", "Homework done"],
  [" +1 经验", " +1 XP"],
  [" 的宠物", "'s pet"],
  [" 吃了", " ate"],
  [" 喂了 ", " fed "],
  [" 买了", " bought"],
  [" 送你 ", " gave you "],
  ["答对 ", "Got "],
  [" 题", " right"],
  ["，送你 ", ", you get "],
  ["，把 ", ", "],
  [" 给 ", " to "],
  ["了！", "!"],
  [" 的 ", "'s "],
  ["「", "\""], ["」", "\""], ["：", ": "], ["，", ", "], ["！", "!"], ["（", " ("], ["）", ")"]
];
function petLogText(msg) {
  if (typeof LANG === "undefined" || LANG !== "en" || !msg) return msg;
  var t = String(msg);
  // 商品名字（中文 → 英文），长的先换
  (IOTPET.ITEMS || []).filter(function (it) { return it.nm_zh && it.nm !== it.nm_zh; })
    .sort(function (a, b) { return b.nm_zh.length - a.nm_zh.length; })
    .forEach(function (it) { if (t.indexOf(it.nm_zh) >= 0) t = t.split(it.nm_zh).join(it.nm); });
  [["IoT 工程师", "IoT Engineer"], ["小朋友", "Kid"], ["宝宝", "Baby"], ["少年", "Teen"], ["大人", "Grown-up"], ["零件包", "Parts kit"], ["原型机", "Prototype"], ["测试版", "Beta"], ["量产版", "Production model"], ["终极型", "Ultimate"]]
    .forEach(function (x) { var k = "「" + x[0] + "」"; if (t.indexOf(k) >= 0) t = t.split(k).join("「" + x[1] + "」"); });
  // 徽章名字：用 my_badges 的英文（第一次需要时才读一次）
  if (t.indexOf("徽章「") >= 0) {
    if (PBADGE_EN) Object.keys(PBADGE_EN).sort(function (a, b) { return b.length - a.length; }).forEach(function (zh) { var k = "「" + zh + "」"; if (t.indexOf(k) >= 0) t = t.split(k).join("「" + PBADGE_EN[zh] + "」"); });
    else if (!PBADGE_LOADING) {
      PBADGE_LOADING = true;
      sb.rpc("my_badges").then(function (r) {
        PBADGE_EN = {};
        ((r && r.data && r.data.defs) || []).forEach(function (d) { if (d.nm && d.en) PBADGE_EN[d.nm] = d.en; });
        if (location.hash === "#/s/pet" && typeof petDraw === "function" && !PEDIT) petDraw();
      }, function () { PBADGE_EN = {}; });
    }
  }
  PLOG_EN.forEach(function (x) { if (t.indexOf(x[0]) >= 0) t = t.split(x[0]).join(x[1]); });
  return t;
}
function petDraw(){
  if(window.PetRoom4B)PetRoom4B.stop(false);
  var v=document.getElementById('petView');
  if(!v) return;
  if(!PD || !PD.ok){ v.innerHTML='<div class="empty">'+cT('读不到宠物资料，请重试。','Unable to load companion data.')+'</div><button class="btn wide" onclick="petLoad()">↻ '+cT('重试','Retry')+'</button>'; return; }
  var p=PD.pet;
  if(!p){
    v.innerHTML=(PD.actionUnconfirmed?'<div class="g4-notice">'+cT('请先刷新核对领养状态。','Refresh to check the adoption status.')+' <button class="btn ghost sm" onclick="petLoad()">↻ Refresh</button></div>':"")+'<h1>🐾 '+cT('领养你的宠物','Adopt your companion')+' '+tipI(cT('选一只，帮它取名字。作品验收、当堂问答、语法小游戏都会喂它：拿星星给它能量，过 Boss 关让它健康。','Pick one and give it a name. Project checks, class quizzes and syntax games all feed it: stars become energy, and beating Boss levels keeps it healthy.'))+'</h1><p class="sub">'+(PD.stars?cT('你已经有 '+PD.stars+' 颗星，领养后马上换成 '+(PD.stars*10)+' ⚡！','You already have '+PD.stars+' stars — they turn into '+(PD.stars*10)+' ⚡ right after adopting!'):'')+(PD.pending_bones?cT(' 老师还奖励了你 '+PD.pending_bones+' ⚡，领养后一起给你！',' Your teacher also gave you '+PD.pending_bones+' ⚡ — you get it after adopting!'):'')+((PD.pending_items||[]).length?cT(' 你还拿到 '+PD.pending_items.length+' 件专属装扮，领养后马上穿上！',' You also earned '+PD.pending_items.length+' exclusive outfit(s) — worn right after adopting!'):'')+'</p>'+
      [['pet','🐾 '+cT('动物','Animals')],['bot','🤖 '+cT('机器人（商店卖的是零件，不是食物和衣服）','Robots (the shop sells parts, not food or clothes)')]].map(function(g){ return '<div class="adoptgrp">'+g[1]+'</div><div class="adopt">'+Object.keys(IOTPET.SP).filter(function(k){ return k!=='drone'&&(IOTPET.SP[k].bot?'bot':'pet')===g[0]; }).map(function(k){ return '<button class="'+(PPICK===k?'on':'')+'" onclick="PPICK=\''+k+'\';petDraw()">'+'<span class="p5-adopt-art">'+PetRoom4B.character({species:k,xp:30,stage:2},false)+'</span>'+IOTPET.spName(k)+'</button>'; }).join('')+'</div>'; }).join('')+
      '<label>'+cT('帮它取名字（最多 12 个字）','Give it a name (up to 12 characters)')+'</label><div class="namebox"><input id="pname" maxlength="12" placeholder="'+cT('例如：豆豆','e.g. Bean')+'"><button class="btn" style="width:auto;margin:0" onclick="petAdopt()">'+cT('领养！','Adopt!')+'</button></div>';
    return;
  }
  var st=IOTPET.STAGES, s=p.stage, nxt=st[s+1], cur=st[s][0], BOT=IOTPET.isBot(p), FAM=BOT?'bot':'pet';
  var mood=IOTPET.moodOf(p), hr=new Date().getHours();
  var h='';
  if(!PEDIT) h+=petHub(p,nxt);
  if(PD.actionUnconfirmed) h+='<div class="g4-notice" role="status">'+cT('操作结果未确认，请先刷新宠物资料。','Refresh to verify the previous action.')+' <button class="btn ghost sm" onclick="petLoad()">↻ Refresh</button></div>';
  if(PD.sale){ var zhe=(10-PD.sale.pct/10).toFixed(PD.sale.pct%10?1:0).replace(/\.0$/,''), left=PD.sale.until?Math.floor((new Date(PD.sale.until+'T23:59:59+08:00')-new Date())/86400000):null;
    h+='<div class="salebn" onclick="PTAB=\'hat\';petDraw();setTimeout(function(){var e=document.querySelector(\'.shop\');if(e)e.scrollIntoView({behavior:\'smooth\'});},50)"><div class="sb-l">🎉</div><div class="sb-m"><b>'+cT('全场 '+zhe+' 折！',PD.sale.pct+'% off everything!')+'</b><span>'+cT('所有装扮、家具便宜 '+PD.sale.pct+'%','All outfits and furniture '+PD.sale.pct+'% off')+(PD.sale.food?cT('，连食物也打折',', food too'):'')+(PD.sale.until?'　·　'+cT('有效期至 ','Until ')+esc(PD.sale.until):'')+'</span></div><div class="sb-r">'+cT('去逛 ›','Shop ›')+'</div></div>'; }
  var splitLayout=!PEDIT||p.hospital;
  if(splitLayout) h+='<div class="v841-layout"><div class="v842-shopping"><section class="v841-scene">';
  h+='<div class="p4b-room-heading"><div><small>'+cT('学习伙伴空间','Companion space')+'</small><b>'+(BOT?cT('科技实验室','Tech lab'):cT('温馨小屋','Pet cottage'))+'</b></div><span class="pill">'+(PetRoom4B.icon(BOT?'energy':'pet')+esc(IOTPET.stageName(p,s)))+'</span></div>'+ '<div class="room'+(p.hospital?' hosp':' p4b-room '+(BOT?'p4b-tech':'p4b-cottage'))+(PEDIT?' editing':'')+(!p.hospital&&PetRoom4B.nightDefault(hr)?' p4b-night':'')+((p.bond_lv||1)>=5?' neon':'')+'" data-night="'+PetRoom4B.nightDefault(hr)+'">'+roomSVG(p.hospital,hr,p.wear,p.name,PEDIT?PEDIT.room:p.room,!!PEDIT,BOT,PetRoom4B.nightDefault(hr))+'<div class="petlayer"><div class="petwalk'+(mood==='weak'||p.hospital?' still':'')+'" '+(p.hospital?'onclick="petPoke()"':'')+' id="petEl">'+(p.hospital?IOTPET.svg(p,{size:300}):PetRoom4B.character(p,false))+'</div></div>'+(!p.hospital?'<svg class="p6-foreground" aria-hidden="true" viewBox="0 '+PetRoom4B.top+' 800 '+PetRoom4B.height+'"></svg>':'')+(p.hospital?'<div class="blanket"><svg viewBox="0 0 800 380" preserveAspectRatio="none"><path d="M292 246 Q420 232 556 246 L566 292 L282 292 Z" fill="#90CAF9"/><path d="M292 246 Q420 232 556 246" stroke="#64B5F6" stroke-width="6" fill="none"/><path d="M330 262 h40 M400 270 h40 M470 262 h40" stroke="#E3F2FD" stroke-width="5" stroke-linecap="round"/></svg></div>':'')+(PSAY?'<div class="say">'+esc(PSAY)+'</div>':'')+'</div>';
  if(PEDIT && !p.hospital){ v.innerHTML=h+petEditBar(); petHookEdit(); if(window.INVENT&&INVENT.state.list) INVENT.attach(v,true); return; }
  // E06：常用的（走动 / 休息 / 互动 / 布置）放外面；夜晚、原装扮、说明收进「⋯ 更多」。按钮还是同一组 data-control，pet-room.js 照样认得到
  if(!p.hospital) h+='<div class="p4b-controls"><div class="p4b-tools p4b-main"><button type="button" data-control="pause">'+PetRoom4B.icon('pause')+'<span>'+cT('暂停','Pause')+'</span>'+'</button>'+
    '<button type="button" data-control="rest">'+PetRoom4B.icon('rest')+'<span>'+cT('休息','Rest')+'</span>'+'</button><button type="button" data-control="play">'+PetRoom4B.icon('heart')+'<span>'+cT('互动','Interact')+'</span>'+'</button>'+
    '<button type="button" onclick="petEditRoom()">'+PetRoom4B.icon('decorate')+'<span>'+cT('布置','Decorate')+'</span>'+'</button></div><small data-status role="status">'+(mood==='weak'?cT('休息中','Resting'): '' )+'</small></div>';
  if(p.hospital) h+='<div class="hospban">🏥 <b>'+esc(p.name)+'</b> '+cT('现在处于休息状态。<br>恢复方式（有空时再做即可）：<b>📝 每日 3 题答对 2 题</b>、<b>🕵️ 侦探 / 🔌 接线过关一题</b>（补做旧周也算）、或小游戏过一个 Boss 关。','is resting in hospital.<br>To bring it home (whenever you have time): <b>get 2 right in 📝 Daily 3</b>, <b>pass one 🕵️ detective / 🔌 wiring challenge</b> (old weeks count), or beat a Boss level in a mini game.')+'</div>';
  else if(mood==='weak') h+='<div class="weakban">😣 '+esc(p.name)+' '+cT('健康值较低。可以喂食或通过 Boss 关恢复。','is low on health. Feed it or beat a Boss level to recover.')+'</div>';
  if(splitLayout) h+='</section><section class="v841-info">';
  h+='<div class="pbar v84-pbar">'+
     '<div><small>'+PetRoom4B.icon('heart')+cT('健康','Health')+'</small><div class="hp">'+hpStr(p)+'</div><small>'+cT('每天自然饿 −3%｜吃东西、过 Boss 关会回来','−3% hunger each day | food and Boss wins bring it back')+'</small></div>'+
     '<div><small>'+PetRoom4B.icon('energy')+cT('能量','Energy')+'</small><b>⚡ '+p.bones+'</b><small>'+cT('1 颗星 = 10 ⚡','1 star = 10 ⚡')+'</small></div></div>';
  if(splitLayout) h+='<div class="v841-shop">';
  var tabs=BOT?[['food','🔋 '+cT('能量','Power')],['toy','🔧 '+cT('工具','Tools')]]
              :[['food','🍖 '+cT('食物','Food')],['toy','⚽ '+cT('玩具','Toys')]];
  var rtabs=BOT?[['paper','🧱 '+cT('墙板','Wall panels')],['wall','🖥️ '+cT('墙上','On the wall')],['furn','⚙️ '+cT('设备','Equipment')],['bed','🔋 '+cT('充电舱','Charging pod')],['rug','▧ '+cT('地板','Floor')]]:[['paper','🧱 '+cT('墙纸','Wallpaper')],['wall','🖼️ '+cT('墙上','On the wall')],['furn','🪴 '+cT('家具','Furniture')],['bed','🛏️ '+cT('小窝','Bed')],['rug','🟫 '+cT('地毯','Rugs')]];
  function tabBtn(x){
    var key=x[0],glyph=key==='food'&&BOT?'power':key==='toy'&&BOT?'tool':key==='bed'&&BOT?'power':key,label=x[1].replace(/^\S+\s+/,'');
    var sample=IOTPET.ITEMS.find(function(it){return it.slot===key&&(!it.fam||it.fam===FAM)&&!it.season&&!it.earn;});
    var art=sample&&key!=='paper'&&key!=='wall'&&PetRoom4B.shopPreview(sample,BOT,ROOMFREE[key]?rmItem(sample.id,!PetRoom4B.nightDefault(hr),p.name):'',key==='paper'?rmPaper(sample.id):'');
    if(key==='food'&&!BOT)art='<span class="v84-cat-art" aria-hidden="true"><svg viewBox="270 290 70 48">'+PetRoom4B.bowl()+'</svg></span>';
    return '<button class="'+(PTAB===key?'on':'')+'" onclick="PTAB=\''+key+'\';petDraw()">'+(art||PetRoom4B.icon(glyph))+'<span>'+label+'</span></button>';
  }
  h+='<div class="tabs"><span class="tlab">'+PetRoom4B.icon('classic')+cT('装扮','Outfits')+'</span>'+tabBtn(['all','🔎 '+cT('全部','All')])+tabs.map(tabBtn).join('')+'</div><div class="tabs roomtabs"><span class="tlab">'+PetRoom4B.icon('decorate')+cT('布置房间','Room')+'</span>'+rtabs.map(tabBtn).join('')+'</div>';
  if(ROOMSLOT[PTAB] && p.hospital) h+='<div class="rules" style="margin:0 0 10px">🏥 '+esc(p.name)+' '+cT('在住院，房间先看不到。东西还是可以买、可以换，接它回家就看得到。','is in hospital, so the room is hidden. You can still buy and swap things — you will see them when it comes home.')+'</div>';
  if(ROOMFREE[PTAB]) h+='<div class="rules" style="margin:0 0 10px">🏠 '+cT('这一类可以全部摆出来！买了会放进房间，再按房间下面的「✏️ 布置房间」拖到你喜欢的位置。','You can put out everything in this group! New items go into the room — tap "✏️ Decorate" under the room to drag them where you like.')+'</div>';
  if(PTAB!=='food') h+=psBarHTML();   // E01：找名字 + 已拥有 / 还没有 / 穿着中
  if(PTAB==='all') h+='<div class="rules" style="margin:0 0 10px">🔎 '+cT('所有装扮和房间的东西都在这里（食物除外），每件只出现一次。','Every outfit and room item in one list (food excluded), each shown once.')+'</div>';
  h+='<div class="shop">';
  var seasons=PD.seasons||[];
  if(PD.season_names && PD.season_names.length) h+='<div class="rules" style="background:#fff1f2;border-color:#fecdd3;margin:0 0 10px;grid-column:1/-1">🎊 '+cT('节日商店开张：','Festive shop is open: ')+PD.season_names.map(esc).join(cT('、',', '))+cT('！当前节日装扮。','! Seasonal outfits available now.')+'</div>';
  IOTPET.ITEMS.filter(function(it){ var own=(p.owned||[]).indexOf(it.id)>=0; return (PTAB==='all'?it.slot!=='food':it.slot===PTAB) && (!it.fam || it.fam===FAM || own) && (!it.season || seasons.indexOf(it.season)>=0 || own); }).forEach(function(it){
    var own=(p.owned||[]).indexOf(it.id)>=0, wearing=ROOMFREE[it.slot]?(p.room||[]).some(function(r){ return r.id===it.id; }):(p.wear||{})[it.slot]===it.id, btn;
    if(ROOMFREE[it.slot] && wearing) btn='<button class="wear" onclick="petRoomPut(\''+it.id+'\',false)">'+cT('✓ 在房间里，按一下收起来','✓ In the room — tap to put away')+'</button>';
    else if(ROOMFREE[it.slot] && own) btn='<button onclick="petRoomPut(\''+it.id+'\',true)">'+cT('摆进房间','Put in room')+'</button>';
    else if(it.slot==='food') btn='<button '+(p.bones<salePrice(it)||p.hospital||p.hp>=p.max_hp?'class="off" disabled':'')+' onclick="petBuy(\''+it.id+'\')">'+(BOT?cT('充电','Charge'):cT('喂它','Feed'))+cT('（',' (')+priceTxt(it)+cT(' ⚡）',' ⚡)')+'</button>';
    else if(wearing) btn='<button class="wear" onclick="petWear(\''+it.slot+'\',null)">'+(ROOMSLOT[it.slot]?cT('✓ 摆着，按一下收起来','✓ Placed — tap to put away'):cT('✓ 穿着，按一下脱掉','✓ Wearing — tap to take off'))+'</button>';
    else if(own) btn='<button onclick="petWear(\''+it.slot+'\',\''+it.id+'\')">'+(ROOMSLOT[it.slot]?cT('摆上','Place'):cT('穿上','Wear'))+'</button>';
    else if(it.stage) btn='<button class="off">'+cT((BOT?'升到':'长到')+'「'+IOTPET.stageName(p,it.stage)+'」送你','Unlocks at "'+IOTPET.stageName(p,it.stage)+'"')+'</button>';
    else if(it.earn) btn='<button class="off">🏅 '+cT('买不到，只能赚','Earn only, not for sale')+'</button>';
    else btn='<button '+(p.bones<salePrice(it)?'class="off" disabled':'')+' onclick="petBuy(\''+it.id+'\')">'+cT('买（','Buy (')+priceTxt(it)+cT(' ⚡）',' ⚡)')+'</button>';
    var tag=it.earn?cT('🏅 专属 · ','🏅 Exclusive · '):(it.season?cT('🎊 限定 · ','🎊 Limited · '):'');
    var preview=PetRoom4B.shopPreview(it,BOT,ROOMFREE[it.slot]?rmItem(it.id,!PetRoom4B.nightDefault(hr),p.name):'',it.slot==='paper'?rmPaper(it.id):'');
    h+='<div class="item'+(wearing?' wearing':'')+'"'+psItemAttrs(it,own,wearing)+(it.earn&&!own?' style="opacity:.75;border-style:dashed"':'')+'>'+(PTAB==='all'?'<span class="ps-cat">'+esc(psCatName(it.slot,BOT))+'</span>':'')+(preview||'<span class="ic">'+it.ic+'</span>')+'<b>'+esc(it.nm)+'</b><small>'+esc(tag+(it.tip||(own?cT('已经有了','Owned'):'')))+'</small>'+btn+petTryBtn(it,own,wearing)+'</div>';
  });
  h+='</div>';
  if(PTAB!=='food') h+='<div class="rules" id="psEmpty" hidden>'+cT('没有符合的东西。换个名字，或按「全部」。','Nothing matches. Try another name or tap "All".')+'</div>';
  if(splitLayout) h+='</div></section></div><section class="v842-records">';
  h+=petGrowthHTML(p)+petSkillsHTML(p)+(window.INVENT&&!PEDIT&&!p.hospital?'<div id="invSlot">'+INVENT.shopHTML(p.name)+'</div><div id="mvSlot">'+INVENT.movesHTML(p.name)+'</div>':'');
  if(typeof bondBar==='function') h+=bondBar(p);
  h+='<div class="log"><b>📖 '+cT(esc(p.name)+' 的日记',esc(p.name)+"'s diary")+'</b>'+(p.log||[]).map(function(x){ return '<div><small>'+esc(x.t.slice(5,16))+'</small>'+esc(petLogText(x.msg))+'</div>'; }).join('')+'</div>';
  h+='<div class="rules">'+cT('<b>怎样照顾它？</b><br>🧠 <b>教它</b>：📝 每日 3 题、当堂问答答对，它就学会那一周的技能；学会 3 / 8 / 16 / 28 个就长大。学会的要复习，不然会慢慢忘记（不会扣健康）。<br>⚡ <b>赚能量</b>：📝 每日 3 题（每对 1 题 +3）、🕵️ 侦探 / 🔌 接线（一次就过 +20）、✅ 作品验收（基础 +30、每个挑战 +20）、📝 当堂问答（每对 1 题 +3）、⭐ 小游戏（1 颗星 = 10）<br>❤️ <b>健康</b>：每天自然饿 −3%，吃东西会回来，小游戏过 Boss +10%、作品挑战过关 +10%<br>💔 小游戏 Boss 没过 −10%；当堂 Boss 战答错一题 −3%、大爆炸 −10%<br>🏥 健康到 0% 会住院：每日 3 题答对 2 题、侦探 / 接线过关一题、或小游戏过 Boss，就能接回家<br>🏠 能量也可以买墙纸、家具、小窝、地毯，把房间布置成你喜欢的样子<br>😊 每日 3 题、侦探、接线、练习做错都不会扣健康，放心试！','<b>How to look after it</b><br>🧠 <b>Teach it</b>: right answers in Daily 3 and class quizzes teach it that week\'s skill; it grows at 3 / 8 / 16 / 28 skills. Review them or it slowly forgets (no health loss).<br>⚡ <b>Earn energy</b>: 📝 Daily 3 (+3 per right answer), 🕵️ detective / 🔌 wiring (+20 on first try), ✅ project check (basic +30, each challenge +20), 📝 class quiz (+3 per right answer), ⭐ mini games (1 star = 10)<br>❤️ <b>Health</b>: −3% hunger each day; food brings it back; beating a mini-game Boss +10%, passing a project challenge +10%<br>💔 Losing a mini-game Boss −10%; each wrong answer in a class Boss battle −3%, a Boss explosion −10%<br>🏥 At 0% health it goes to hospital: get 2 right in Daily 3, pass one detective / wiring challenge, or beat a mini-game Boss to bring it home<br>🏠 Energy also buys wallpaper, furniture, beds and rugs — decorate the room your way<br>😊 Mistakes in Daily 3, detective, wiring and practice never cost health — try freely!')+'</div>';
  if(splitLayout) h+='</section></div>';
  v.innerHTML=h;
  if(PTAB!=='food')psApply();
  if(!p.hospital)PetRoom4B.mount(v,p,ROOMFREE,petPoke,PEDIT?null:PetRoom4B.observeEvolution(p,typeof ME!=='undefined'&&ME?ME.id:null));
  // V8.9 宠物发明：商店 + 房间里的作品（资料另外抓，抓到再补上）
  if(window.INVENT&&!p.hospital){
    if(INVENT.state.list) INVENT.attach(v,!!PEDIT);
    if(INVENT.moves.list&&!PEDIT) INVENT.attachBar(v);
    if(!INVENT.state.busy){ INVENT.state.busy=true; var ep=SESSION_EPOCH;
      Promise.all([INVENT.load(),INVENT.loadMoves()]).then(function(){ INVENT.state.busy=false; var ms=document.getElementById('mvSlot'); if(ms&&ep===SESSION_EPOCH) ms.innerHTML=INVENT.movesHTML(p.name); if(ep===SESSION_EPOCH&&!PEDIT) INVENT.attachBar(document.getElementById('petView')); if(ep!==SESSION_EPOCH||location.hash!=='#/s/pet')return; var slot=document.getElementById('invSlot'); if(slot) slot.innerHTML=INVENT.shopHTML(p.name); INVENT.attach(document.getElementById('petView'),!!PEDIT); }, function(){ INVENT.state.busy=false; });
    }
  }
}
function petPoke(){
  var p=PD && PD.pet; if(!p || location.hash!=="#/s/pet") return;
  if(window.SPRING&&!p.hospital) SPRING.squash(document.querySelector('#petEl .p5-sprite'),0.2);   // V8.9.2 点一下压扁回弹
  var fx=(typeof socPoke==='function' && !p.hospital && IOTPET.moodOf(p)!=='weak') ? socPoke(p) : null;
  PSAY=p.hospital?'Zzz……':IOTPET.moodOf(p)==='weak'?cT('好累……','So tired…'):(fx&&fx.say)||PSOUND[p.species]; PMOOD=fx&&fx.mood||null;
  var view=document.getElementById('petView'), el=document.getElementById('petEl'), room=view&&view.querySelector('.room'), epoch=SESSION_EPOCH;
  if(!room||!el)return;
  var say=room.querySelector('.say');if(!say){say=document.createElement('div');say.className='say';room.appendChild(say);}say.textContent=PSAY;
  clearTimeout(PSAYT);PSAYT=setTimeout(function(){if(!sessionAlive(epoch)||location.hash!=="#/s/pet")return;PSAY=null;PMOOD=null;var current=document.getElementById('petView'),bubble=current&&current.querySelector('.room .say');if(bubble)bubble.remove();var actor=document.getElementById('petEl'),old=actor&&actor.querySelector('svg');if(old&&old.classList.contains('m-smug')&&PD&&PD.pet)old.outerHTML=IOTPET.svg({...PD.pet,wear:{...PD.pet.wear,toy:null}},{size:300});},1600);
  if(!p.hospital){if(PMOOD){var old=el.querySelector('svg');if(old)old.outerHTML=IOTPET.svg({...p,wear:{...p.wear,toy:null}},{size:300,mood:PMOOD});}var sv=el.querySelector('svg'),anim=(fx&&fx.anim)||'jump';if(sv){sv.classList.remove('jump','spin');void sv.getBoundingClientRect();sv.classList.add(anim);}if(window.PetRoom4B)(window.INVENT&&INVENT.maybeDance()||PetRoom4B.react(anim));
    for(var i=0;i<3;i++){var hh=document.createElement('div');hh.className='hearts-fly';hh.textContent='💛';hh.style.setProperty('--dx',((i-1)*50)+'px');hh.style.animationDelay=(i*0.12)+'s';room.appendChild(hh);setTimeout(function(x){return function(){x.remove();};}(hh),1500);}
  }
}
async function petAdopt(){var n=$("pname").value.trim();if(!n){toast(cT("帮它取一个名字吧！","Give it a name!"));return;}return petAction("pet_adopt",{p_species:PPICK,p_name:n},null,function(){toast(cT("欢迎 "+n+"！","Welcome, "+n+"!"));});}
async function petRename(){
  if(PET_ACTION || !PD || !PD.pet || PD.actionUnconfirmed)return;
  var epoch=SESSION_EPOCH, model=PD, n=await ask({title:cT("新名字？","New name?"),input:true,value:PD.pet.name,yes:cT("改","Rename")});
  if(!n || !sessionAlive(epoch) || PD!==model || location.hash!=="#/s/pet")return;
  return petAction("pet_rename",{p_name:n},null,function(){toast(cT("名字已更新","Name updated"));});
}
async function petBuy(id){
  if(!PD || !PD.pet || PET_ACTION || PD.actionUnconfirmed)return;
  var it=itemOf(id), p=PD.pet;if(!it)return;
  var price=salePrice(it);
  if(p.bones<price || (it.slot==="food" && (p.hospital || p.hp>=p.max_hp)))return;
  return petAction("pet_buy",{p_item:id},{title:cT("确认购买？","Confirm purchase?"),text:it.nm+" · "+price+" ⚡ → "+(p.bones-price)+" ⚡ "+(LANG==="en"?"remaining":"剩余"),yes:LANG==="en"?"Buy":"确认购买"},function(){toast("✓ "+it.nm+" · "+(LANG==="en"?"Purchase confirmed":"购买成功"));});
}
async function petWear(slot,id){return petAction("pet_wear",{p_slot:slot,p_item:id},null);}
/* ---------- ✏️ 布置房间（自由摆放） ---------- */
function petEditRoom(){ PEDIT={room:JSON.parse(JSON.stringify(PD.pet.room||[])), sel:-1, bb:{}}; PSAY=null; petDraw(); var r=document.querySelector('.room'); if(r) r.scrollIntoView({behavior:'smooth',block:'start'}); }
function petEditBar(){
  var room=PEDIT.room, r=room[PEDIT.sel], it=r?itemOf(r.id):null, h='<div class="editbar">';
  h+='<div class="eb-tip">'+cT('✏️ <b>布置模式</b>：用手指或滑鼠<b>按住东西拖</b>，或者先点一下，再用箭头慢慢调。墙上的东西只能挂在墙上，家具只能放在地上。','✏️ <b>Decorate mode</b>: <b>press and drag</b> an item with your finger or mouse, or tap it and nudge with the arrows. Wall items stay on the wall; furniture stays on the floor.')+'</div>';
  if(window.INVENT&&(INVENT.state.list||[]).some(function(x){return x.owned;})) h+='<div class="eb-tip">'+cT('🛠️ 发明（有虚线框的）也可以直接按住拖，按「完成，存起来」才会存。','🛠️ Inventions (dashed outline) can be dragged too; they are saved when you tap Done.')+'</div>';
  if(it){
    h+='<div class="eb-row"><span class="eb-name">'+it.ic+' '+esc(it.nm)+'</span>'+
      '<button onclick="petNudge(-10,0)" title="'+cT('往左','Left')+'">◀</button><button onclick="petNudge(10,0)" title="'+cT('往右','Right')+'">▶</button><button onclick="petNudge(0,-10)" title="'+cT('往上','Up')+'">▲</button><button onclick="petNudge(0,10)" title="'+cT('往下','Down')+'">▼</button>'+
      (it.slot==='wall'?'<button onclick="petToFront()">'+cT('⬆ 放最前面','⬆ Bring to front')+'</button>':'')+'<button onclick="petStash()">'+cT('📦 收起来','📦 Put away')+'</button></div>';
  } else h+='<div class="eb-row"><span class="eb-name" style="color:#9a7a50">'+cT('👆 先点一下房间里的东西','👆 Tap something in the room first')+'</span></div>';
  if(room.length) h+='<div class="eb-row">'+petMultiHTML()+'</div>';   // E04：一次收好几件
  var store=(PD.pet.owned||[]).filter(function(id){ return ROOMFREE[slotOf(id)] && !room.some(function(x){ return x.id===id; }); });
  if(store.length) h+='<div class="eb-row"><span class="eb-name">'+cT('📦 收着的：','📦 Stored:')+'</span>'+store.map(function(id){ var x=itemOf(id); return '<button onclick="petPlace(\''+id+'\')">'+x.ic+' '+esc(x.nm)+'</button>'; }).join('')+'</div>';
  h+='<div class="eb-row"><button class="eb-done" onclick="petSaveRoom()">'+cT('✓ 完成，存起来','✓ Done, save')+'</button><button onclick="if(!PET_ACTION){PEDIT=null;PDRAG=null;petDraw()}">'+cT('取消','Cancel')+'</button></div></div>';
  return h;
}
function petClampPos(id, x, y){
  var q=PetRoom4B.offset(slotOf(id),x,y),slot=slotOf(id);
  if(PEDIT&&slot==='wall'){
    var wallPositions=PetRoom4B.layout(PEDIT.room,slotOf,IOTPET.isBot(PD.pet));
    if(PEDIT.room.some(function(v,i){return v.id!==id&&slotOf(v.id)==='wall'&&PetRoom4B.wallOverlap(wallPositions[i],q);}))return null;
  }
  if(PEDIT&&(slot==='furn'||slot==='bed')){
    var bot=IOTPET.isBot(PD.pet),r=PetRoom4B.footprint(slot,id,q,bot);
    var positions=PetRoom4B.layout(PEDIT.room,slotOf,bot),occupied=PEDIT.room.map(function(v,i){return v.id!==id&&['bed','furn'].includes(slotOf(v.id))?PetRoom4B.footprint(slotOf(v.id),v.id,positions[i],bot):null;}).filter(Boolean);
    if(slot==='furn'&&!PEDIT.room.some(function(v){return slotOf(v.id)==='bed';}))occupied.push(PetRoom4B.footprint('bed','',{x:0,y:0},bot));
    if(!bot)occupied.push(PetRoom4B.footprint('bowl','',{x:0,y:0},bot));
    if(occupied.some(function(b){return PetRoom4B.overlaps(b,r);}))return null;
  }
  return [Math.round(q.x),Math.round(q.y)];
}
function petHookEdit(){
  var svg=document.querySelector('.room>svg.bg'); if(!svg) return;
  svg.querySelectorAll('.rmi').forEach(function(g){ var r=PEDIT.room[+g.getAttribute('data-i')]; if(r && !PEDIT.bb[r.id]){ try{ var b=g.querySelector('.rmb').getBBox(); PEDIT.bb[r.id]={x:b.x,y:b.y,w:b.width,h:b.height}; }catch(e){} } });
  svg.onpointerdown=function(e){
    var g=e.target.closest ? e.target.closest('.rmi') : null;
    if(!g){ if(PEDIT.sel>=0){ PEDIT.sel=-1; petDraw(); } return; }
    var i=+g.getAttribute('data-i'), r=PEDIT.room[i];
    svg.querySelectorAll('.rmi.sel').forEach(function(x){ x.classList.remove('sel'); }); g.classList.add('sel');
    PEDIT.sel=i; var q={x:Number(g.dataset.x),y:Number(g.dataset.y)}; PDRAG={i:i, sx:e.clientX, sy:e.clientY, ox:q.x, oy:q.y, el:g, k:800/svg.getBoundingClientRect().width};
    try{ svg.setPointerCapture(e.pointerId); }catch(err){}
    e.preventDefault();
  };
  // V8.9.2 弹弹的手感：拉到墙边 / 撞到别的家具还可以再拉一点（橡皮筋），放手弹回最后能放的位置
  svg.onpointermove=function(e){
    if(!PDRAG) return;
    var r=PEDIT.room[PDRAG.i], rx=PDRAG.ox+(e.clientX-PDRAG.sx)*PDRAG.k, ry=PDRAG.oy+(e.clientY-PDRAG.sy)*PDRAG.k, q=petClampPos(r.id, rx, ry);
    if(q){ r.x=q[0]; r.y=q[1]; }
    var SP=window.SPRING, dx=SP?SP.rubber(rx-r.x,36):0, dy=SP?SP.rubber(ry-r.y,28):0;
    PDRAG.dx=dx; PDRAG.dy=dy; PDRAG.el.setAttribute('transform','translate('+(r.x+dx)+' '+(r.y+dy)+')');
  };
  svg.onpointerup=svg.onpointercancel=function(){
    if(!PDRAG) return;
    var d=PDRAG, r=PEDIT.room[d.i], SP=window.SPRING;
    if(SP&&(Math.abs(d.dx||0)>0.5||Math.abs(d.dy||0)>0.5)){
      PDRAG=null;
      SP.animate2(d.dx,d.dy,0,0,function(x,y){ d.el.setAttribute('transform','translate('+(r.x+x)+' '+(r.y+y)+')'); },function(){ if(PEDIT) petDraw(); },{k:260,c:12});
    } else { PDRAG=null; petDraw(); }
  };
}
function petNudge(dx,dy){ if(PET_ACTION||!PEDIT)return; var r=PEDIT.room[PEDIT.sel]; if(!r) return; var pos=PetRoom4B.layout(PEDIT.room,slotOf,IOTPET.isBot(PD.pet))[PEDIT.sel], q=petClampPos(r.id, pos.x+dx, pos.y+dy); if(!q){toast("位置已被占用 / Space occupied");return;} r.x=q[0]; r.y=q[1]; petDraw(); }
function petToFront(){ if(PET_ACTION||!PEDIT)return; var r=PEDIT.room.splice(PEDIT.sel,1)[0]; PEDIT.room.push(r); PEDIT.sel=PEDIT.room.length-1; petDraw(); }
function petStash(){ if(PET_ACTION||!PEDIT)return; PEDIT.room.splice(PEDIT.sel,1); PEDIT.sel=-1; petDraw(); }
function petPlace(id){ if(PET_ACTION||!PEDIT)return; var q=spotFor(id, PEDIT.room); if(!q){toast(cT("空间不足，请先收起家具","Not enough space — put some furniture away first"));return;} PEDIT.room.push({id:id, x:q[0], y:q[1]}); PEDIT.sel=PEDIT.room.length-1; petDraw(); }
async function petSaveRoom(){if(!PEDIT)return;if(window.INVENT)await INVENT.commit();return petAction("pet_room",{p_room:JSON.parse(JSON.stringify(PEDIT.room))},null,function(){PEDIT=null;PDRAG=null;toast(cT("🏠 房间布置好了！","🏠 Room saved!"));});}
async function petRoomPut(id,on){
  if(!PD || !PD.pet)return;
  var room=(PD.pet.room||[]).slice();
  if(on){if(room.some(function(r){return r.id===id;}))return;var q=spotFor(id,room);if(!q){toast(cT("空间不足，请先收起家具","Not enough space — put some furniture away first"));return;}room.push({id:id,x:q[0],y:q[1]});}
  else room=room.filter(function(r){return r.id!==id;});
  return petAction("pet_room",{p_room:room},null);
}

/* =====================================================================
   老师：🎮 小游戏（开放给哪个班、上传游戏档）
   ===================================================================== */
var GZ = { games: [], files: {}, at: 0 };
async function loadGamesCatalog(force) {
  if (!force && GZ.at && Date.now() - GZ.at < 30000) return;
  var res = await Promise.all([sb.from("games").select("*").order("no"), sb.storage.from(ASSETS).list("games", { limit: 1000 })]);
  if (res[0].error) throw res[0].error;
  GZ.games = res[0].data || [];
  GZ.files = {};
  (res[1].data || []).forEach(function (f) { GZ.files[f.name] = f; });
  GZ.at = Date.now();
}
function gameReady(g) { return !!GZ.files[g.id + ".html"]; }
async function pageGames() {
  if (typeof qgSync === "function") qgSync();
  var app = $("app");
  app.innerHTML = moreSeg("games") + '<div class="card"><div class="loading"><i></i><i></i><i></i></div></div>';
  try { await loadGamesCatalog(true); } catch (e) { app.innerHTML = moreSeg("games") + '<div class="card"><div class="err">' + esc(friendlyDbError(e)) + "</div></div>"; return; }
  if (location.hash !== "#/t/games") return;
  var ip = infoPair("按游戏按钮 = 开放给那个班／再按一次关掉。每个班只列出<b>自己 Level</b> 的游戏，照每周教案排好顺序；按钮右边的 <b>W8</b> = 建议第 8 周（那几个语法都教过了）以后才开。<br>体验班什么游戏都可以开；新开的体验班会自动打开 1–5。<br>学生在「🎮 小游戏」玩，只看得到自己班开放的游戏。");
  var miss = GZ.games.filter(function (g) { return !gameReady(g); });
  var h = moreSeg("games") + '<div class="row" style="margin-top:6px"><h1>🎮 语法小游戏</h1>' + ip.btn + '<span class="sp"></span><button class="btn ghost sm" onclick="go(\'#/t/stars\')">⭐ 星星榜</button></div>' + ip.box;
  if (miss.length) h += '<div class="nextbar t-warn"><div class="sp"><b>⚠ ' + miss.length + " 个游戏还没上传档案 " + tipI("没放档案的游戏学生打不开：<br>" + miss.map(function (g) { return esc(g.no + ". " + g.file); }).join("<br>")) + '</b></div><button class="btn sm" onclick="openGameFiles()">📤 去上传</button></div>';
  if (!COURSE || !COURSE.game_weeks) h += '<div class="nextbar t-warn"><div class="sp"><b>⚠ 还没有 course.json ' + tipI("没有 course.json（或里面没有 game_weeks），游戏没办法照周数排。去「⚙️ 设定」上传 course.json。") + '</b></div><button class="btn ghost sm" onclick="go(\'#/t/settings\')">⚙️ 设定</button></div>';
  var cls = classesByNow().filter(function (c) { return !c.archived && (typeof qgCid !== "function" || c.id === qgCid()); });
  if (typeof gamesDueBar === "function") cls.forEach(function (c) { h += gamesDueBar(c, true); });   // 🔴 本周该开的游戏（互动的红点就是这个）
  if (!cls.length) h += '<div class="card"><div class="empty">还没有班。先去「🏫 上课」开班。</div></div>';
  GZ.add = GZ.add || {};
  h += '<div class="flist">';
  cls.forEach(function (c) {
    var lv = isDemoCls(c) ? DEMO_LEVEL : c.level, list = gamesForLevel(lv, GZ.games), on = c.games || [];
    var opened = list.filter(function (g) { return on.indexOf(g.id) >= 0; }), closed = list.filter(function (g) { return on.indexOf(g.id) < 0; });
    var tg = function (g) {
      var o = on.indexOf(g.id) >= 0, k = list.indexOf(g), wk = gameWeeks(c.level)[g.id], lab = gameWeekLabel(c.level, g.id);
      return '<span class="tgl' + (o ? " on" : "") + (gameReady(g) ? "" : " nofile") + '" title="' + esc(g.syntax) + (o ? "（点一下关掉）" : "（点一下打开）") + '" onclick="gameToggle(' + jsq(c.id) + "," + jsq(g.id) + "," + (!o) + ')">' + (o ? "✅" : "＋") + " <b>" + (k + 1) + "</b> " + esc(g.title)
        + (!isDemoCls(c) && wk ? ' <small class="wk"' + (lab ? ' title="' + esc(lab[1] || "") + '"' : "") + ">" + esc(lab ? lab[0] : "W" + wk) + "</small>" : "") + "</span>";
    };
    var head = '<span class="nm">' + esc(c.name) + '</span><span class="lvl">' + esc(c.level) + "</span>" + (isDemoCls(c) ? '<span class="pill acc">🎪</span>' : "") + '<span class="sp"></span><span class="pill ' + (opened.length ? "ok" : "") + '">🎮 ' + opened.length + "/" + list.length + "</span>";
    var body = !list.length ? '<div class="muted">' + esc(c.level) + " 还没有小游戏。</div>"
      : (opened.length ? opened.map(tg).join("") : '<div class="muted">还没开任何游戏。</div>')
      + '<div class="acts">' + (closed.length ? '<button class="btn ghost sm" onclick="GZ.add[' + jsq(c.id) + ']=!GZ.add[' + jsq(c.id) + '];pageGames()">' + (GZ.add[c.id] ? "收起" : "＋ 加游戏（" + closed.length + "）") + "</button>" : "")
      + dots(c.name + " · 小游戏", [["✅ 全部开", function () { gamesAll(c.id, true); }], ["⬜ 全部关", function () { gamesAll(c.id, false); }]]) + "</div>"
      + (GZ.add[c.id] && closed.length ? '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line2)">' + closed.map(tg).join("") + "</div>" : "");
    h += foldHTML("gm:" + c.id, c.open, head, body, "gcls" + (c.open ? " glow" : ""), !!GZ.add[c.id]);
  });
  h += "</div>";
  var up = '<h3 style="margin:0 0 6px">📤 上传游戏档 ' + tipI("一次可以选很多个 .html（例如 Games 文件夹里全部）。<b>档名一样 = 换新版</b>；新的档名 = 加一个新游戏（名字用网页标题；html 里写 &lt;meta name=\"iot-level\" content=\"L2\"&gt; 或档名用「L2-」开头，就只给那个 Level）。档案放在 Supabase 的私人空间，只有登入的学生拿得到。") + "</h3>"
    + '<div class="filerow" style="margin-top:0"><input type="file" id="gUp" accept=".html,.htm,text/html" multiple><button class="btn" onclick="uploadGames()">📤 上传</button></div><div id="gUpMsg"></div>';
  var tb = '<h3 style="margin:16px 0 6px">📚 游戏清单（' + GZ.games.length + '）</h3><div class="scroll"><table><tr><th>#</th><th class="l">游戏</th><th class="l">语法</th><th>Level</th><th>档案</th><th></th></tr>';
  GZ.games.forEach(function (g) {
    var f = GZ.files[g.id + ".html"];
    tb += "<tr><td>" + g.no + '</td><td class="l"><b>' + esc(g.title) + '</b><div class="muted mono" style="font-size:12px">' + esc(g.file) + '</div></td><td class="l muted">' + esc(g.syntax) + "</td><td>" + esc((g.levels || []).join("、") || "全部") + "</td>"
      + "<td>" + (f ? '<span class="pill ok">✓ ' + Math.round(((f.metadata || {}).size || 0) / 1024) + " KB</span>" : '<span class="pill bad">没档案</span>') + "</td>"
      + "<td>" + (f ? '<button class="btn ghost sm" onclick="go(\'#/t/play/' + encodeURIComponent(g.id) + '\')">▶ 试玩</button>' : "") + (g.builtin ? "" : ' <button class="btn ghost sm" onclick="deleteGame(' + jsq(g.id) + ')">🗑</button>') + "</td></tr>";
  });
  tb += "</table></div>";
  h += '<div style="margin-top:14px" id="gFiles">' + foldHTML("gm:files", false, "<b>⚙️ 管理游戏档</b><span class=\"muted\">上传、试玩、清单</span><span class=\"sp\"></span>" + (miss.length ? '<span class="pill warn">' + miss.length + " 没档案</span>" : '<span class="pill ok">全部有档案</span>'), up + tb, "", false) + "</div>";
  app.innerHTML = h;
}
function openGameFiles() {
  var f = document.querySelector('.fold[data-k="gm:files"]'); if (!f) return;
  if (!f.classList.contains("open")) f.querySelector(".fh").click();
  setTimeout(function () { f.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" }); }, 250);
}
async function gameToggle(cid, gid, on) {
  var c = findClass(cid), cur = (c.games || []).slice();
  if (on && cur.indexOf(gid) < 0) cur.push(gid);
  if (!on) cur = cur.filter(function (x) { return x !== gid; });
  await gamesSave(c, cur);
}
async function gamesAll(cid, on) {
  var c = findClass(cid);
  await gamesSave(c, on ? gamesForLevel(isDemoCls(c) ? DEMO_LEVEL : c.level, GZ.games).map(function (g) { return g.id; }) : []);
}
async function gamesSave(c, list) {
  var r = await sb.rpc("games_set", { p_class: c.id, p_games: list });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  c.games = r.data.games || [];
  pageGames();
}
function parseGameMeta(text, filename) {
  var t = (/<title>([\s\S]*?)<\/title>/i.exec(text) || [])[1] || "";
  t = t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
  var title = t, syntax = "";
  var m = /^语法游戏[：:](.*)（([^）]+)）\s*$/.exec(t);
  if (m) { syntax = m[1].trim(); title = m[2].trim(); }
  var levels = [];
  var lm = /<meta\s+name=["']iot-level["']\s+content=["']([^"']+)["']/i.exec(text);
  if (lm) levels = lm[1].split(/[,，、 ]+/).filter(function (x) { return LEVELS.indexOf(x) >= 0; });
  var pm = /^(L[1-5]|快车道)[-_ ]/.exec(filename);
  if (!levels.length && pm) levels = [pm[1]];
  return { title: title.slice(0, 60), syntax: syntax.slice(0, 200), levels: levels };
}
async function uploadGames() {
  var files = Array.prototype.slice.call(($("gUp") || {}).files || []), msg = $("gUpMsg");
  if (!files.length) { alertBox("先选 .html 档"); return; }
  var ok = [], bad = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    msg.innerHTML = '<div class="muted">上传中 ' + (i + 1) + " / " + files.length + "：" + esc(f.name) + "</div>";
    try {
      if (!/\.html?$/i.test(f.name)) throw new Error("不是 .html");
      if (f.size > 10 * 1024 * 1024) throw new Error("超过 10 MB");
      var text = await f.text(), meta = parseGameMeta(text, f.name);
      var r = await sb.rpc("game_register", { p_file: f.name, p_title: meta.title, p_syntax: meta.syntax, p_levels: meta.levels });
      if (r.error) throw r.error;
      var u = await sb.storage.from(ASSETS).upload("games/" + r.data.id + ".html", new Blob([text], { type: "text/html" }), { upsert: true, contentType: "text/html; charset=utf-8", cacheControl: "60" });
      if (u.error) throw u.error;
      delete GAME_HTML[r.data.id];
      ok.push(f.name + (r.data.new ? "（新游戏）" : ""));
    } catch (e) { bad.push(f.name + "：" + friendlyDbError(e)); }
  }
  await pageGames();
  $("gUpMsg").innerHTML = (ok.length ? '<div class="okbox">✅ 上传好了 ' + ok.length + " 个：" + esc(ok.join("、")) + "</div>" : "") + (bad.length ? '<div class="err">' + esc(bad.join("\n")) + "</div>" : "");
}
async function deleteGame(gid) {
  var g = GZ.games.filter(function (x) { return x.id === gid; })[0];
  if (!g || !await ask({ title: "删掉这个游戏？", text: g.title + "\n学生在这个游戏拿的星星也会删掉。", yes: "删掉", danger: true })) return;
  await sb.storage.from(ASSETS).remove(["games/" + gid + ".html"]);
  var r = await sb.rpc("game_delete", { p_id: gid });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  T.classes.forEach(function (c) { if (c.games) c.games = c.games.filter(function (x) { return x !== gid; }); });
  pageGames();
}
function teacherPlay() { return playPage(); }

/* =====================================================================
   老师：⭐ 星星榜（排行榜、📽 投影、🐾 宠物墙、⚡ 奖励、🎊 节日商店、📒 奖励记录）
   ===================================================================== */
var SD = null, SPICK = null, SSEL = null, SRG = "", SLAST = "", _starsTimer = null;
var RW = { pick: {}, amt: 20, reason: "", cls: "", item: "", parts: 0 }, RW_OPEN = false;
var RW_AMTS = [0, 10, 20, 30, 50, 100], RW_WHY = ["今天很乖", "很专心", "帮同学", "最快完成", "有进步"];
async function starsFetch() {
  var res = await Promise.all([
    loadGamesCatalog(false), fetchAll("game_stars"), fetchAll("pets"), fetchAll("pet_pending"), fetchAll("reward_log", ["t"]),
    sb.from("app_settings").select("*").eq("key", "pet_seasons"), sb.from("demo_members").select("*"), sb.from("classes").select("id,games"),
    loadPetItems()
  ]);
  var stars = res[1], pets = res[2], pend = res[3], logs = res[4], seasonsOn = ((res[5].data || [])[0] || {}).value || [];
  T.demoMembers = res[6].data || T.demoMembers || [];
  (res[7].data || []).forEach(function (x) { var c = findClass(x.id); if (c) c.games = x.games; });
  var byStu = {}, byDemo = {}, petStu = {}, petDemo = {}, pendStu = {};
  stars.forEach(function (s) {
    var m = s.student_id ? (byStu[s.student_id] = byStu[s.student_id] || {}) : (byDemo[s.demo_member_id] = byDemo[s.demo_member_id] || {});
    m[s.game_id] = { stars: s.stars, total: s.total, time: s.updated_at };
  });
  pets.forEach(function (p) {
    var b = { id: p.id, species: p.species, name: p.name, hp: p.hp, hospital: p.hospital, xp: p.xp, bones: p.bones, stage: petStage(p.xp), wear: p.wear };
    if (p.student_id) petStu[p.student_id] = b; else petDemo[p.demo_member_id] = b;
  });
  pend.forEach(function (x) { if (x.student_id) pendStu[x.student_id] = x.bones; });
  var catalog = GZ.games.map(function (g) {
    var weeks = {}, wkl = {};
    LEVELS.forEach(function (lv) { var w = gameWeeks(lv)[g.id]; if (w) weeks[lv] = w; var l = gameWeekLabel(lv, g.id); if (l) wkl[lv] = l; });
    return { no: g.no, id: g.id, title: g.title, syntax: g.syntax, levels: g.levels || [], weeks: weeks, wklabel: wkl };
  });
  var classes = classesByNow().filter(function (c) { return !c.archived; }).map(function (c) {
    return { id: c.id, name: c.name, level: isDemoCls(c) ? DEMO_LEVEL : c.level, enabled: c.games || [], demo: isDemoCls(c) };
  });
  var students = [];
  T.students.forEach(function (s) {
    if (!s.class_id || !findClass(s.class_id)) return;
    students.push({ id: s.id, kind: "student", name: s.name, level: s.level, class_id: s.class_id, stars: byStu[s.id] || {}, pet: petStu[s.id] || null, pending_bones: pendStu[s.id] || 0 });
  });
  T.demoMembers.forEach(function (m) {
    students.push({ id: m.id, kind: "demo", name: m.name, level: DEMO_LEVEL, class_id: m.class_id, stars: byDemo[m.id] || {}, pet: petDemo[m.id] || null, pending_bones: 0 });
  });
  students.sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; });
  var nm = {}; T.students.forEach(function (s) { nm[s.id] = s.name; });
  return {
    catalog: catalog, classes: classes, students: students, seasons: PET_SEASONS, seasons_on: seasonsOn,
    reward_log: logs.map(function (r) { return { t: fmtTime(r.t), iso: r.t, class_id: r.class_id, level: r.level, sid: r.student_id, name: r.name, bones: r.bones, item: r.item, reason: r.reason, auto: r.auto }; })
  };
}
function petStage(xp) { return xp >= 100 ? 4 : xp >= 60 ? 3 : xp >= 30 ? 2 : xp >= 10 ? 1 : 0; }
async function pageStars() {
  if (typeof qgSync === "function") { SPICK = qgSync() || SPICK; }
  var app = $("app");
  if (!SD) app.innerHTML = moreSeg("stars") + '<div class="card"><div class="loading"><i></i><i></i><i></i></div></div>';
  else starsShell();
  await starsLoad(true);
  clearInterval(_starsTimer);
  _starsTimer = setInterval(function () { if (location.hash === "#/t/stars" && document.visibilityState === "visible" && !document.querySelector("#modals .back")) starsLoad(false); }, 10000);
}
// 星星榜分 4 个 tab，记住上次看的
function starsTab(t) {
  if (!t) { try { return localStorage.getItem("iot_stars_tab") || "rank"; } catch (e) { return "rank"; } }
  try { localStorage.setItem("iot_stars_tab", t); } catch (e) {}
  var g = $("gpg"); if (g) g.setAttribute("data-tab", t);
  document.querySelectorAll('.gpg .seg button[data-t], .seg button[data-t]').forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-t") === t); });
  if (t === "rw" && typeof RW_OPEN !== "undefined" && !RW_OPEN) { RW_OPEN = true; if (typeof rwDraw === "function") rwDraw(); }
}
function stLayout() {
  var g = $("gpg"); if (!g) return;
  var W = document.createElement("div"); W.className = "qa-2 st-2";
  var L = document.createElement("div"); L.className = "qa-l noproj";
  var R = document.createElement("div"); R.className = "qa-r";
  L.appendChild($("sum"));
  var top = g.querySelector(".row.noproj"), og = top && top.querySelector("button");
  if (top) og.insertAdjacentHTML("beforebegin", '<button class="btn ghost sm" onclick="starsProj(true)">📽 投影给学生看</button><button class="btn ghost sm" onclick="petWall(true)">🐾 宠物墙</button><button class="btn ghost sm" id="stRwBtn" onclick="starsTab(\'rw\')">⚡ 奖励能量</button>');
  if (top) top.classList.add("st-top");
  [g.querySelector(".seg"), $("rewardBox")].concat([].slice.call(g.querySelectorAll(".sbox"))).forEach(function (el) { if (el && el.parentNode === g) R.appendChild(el); });
  W.appendChild(L); W.appendChild(R); g.appendChild(W);
}
function starsShell() {
  $("app").innerHTML = '<div class="noproj">' + moreSeg("stars") + "</div>" + '<div class="gpg" id="gpg" data-tab="' + starsTab() + '">'
    + '<div class="row noproj" style="margin-top:6px"><h1>⭐ 星星榜</h1><span class="sp"></span><button class="btn ghost sm" onclick="go(\'#/t/games\')">🎮 开放游戏</button></div>'
    + '<div class="spills noproj" id="pills"></div>'
    + '<div class="seg noproj" style="margin:6px 0 10px">' + [["rank", "🏆 排行"], ["games", "📋 每个游戏"], ["season", "🎊 节日"]].map(function (t) { return '<button data-t="' + t[0] + '" class="' + (starsTab() === t[0] ? "on" : "") + '" onclick="starsTab(\'' + t[0] + '\')">' + t[1] + "</button>"; }).join("") + "</div>"
    + '<button class="btn ghost noproj tsec tab-rw" id="rwBtn" style="display:none;margin:4px 0 10px" onclick="RW_OPEN=!RW_OPEN;rwDraw()">⚡ 奖励能量</button>'
    + '<div class="sbox noproj rwbox tsec tab-rw" id="rewardBox" style="display:none">'
    + '<h3><span>⚡ 奖励能量 <button class="btn ghost sm" onclick="RW_OPEN=false;rwDraw();starsTab(\'rank\')">收起</button></span>' + tipI("今天表现好？点名字，给多少，按发出去。学生可以拿去买装扮。") + '</h3>'
    + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="mini" onclick="rwAll(true)">全班都选</button><button class="mini" onclick="rwAll(false)">全部不选</button></div>'
    + '<div id="rwNames" style="display:flex;gap:6px;flex-wrap:wrap"></div>'
    + '<div class="rwline"><b>多少：</b><span id="rwAmt"></span><input id="rwCustom" type="number" min="1" max="500" placeholder="自己打" style="width:90px" oninput="RW.amt=parseInt(this.value,10)||0;rwPaint()"></div>'
    + '<div class="rwline"><b>🏅 专属装扮：</b><span id="rwItem"></span></div>'
    + '<div class="rwline"><b>🧩 零件碎片：</b><span id="rwParts"></span>' + tipI("每人随机送几片（只会掉他已经学过的零件），学生下次打开互动会开扭蛋。") + '</div>'
    + '<div class="rwline"><b>为什么：</b><span id="rwWhy"></span><input id="rwReason" maxlength="40" placeholder="可以不写（学生的宠物日记会看到）" style="flex:1;min-width:200px" oninput="RW.reason=this.value"></div>'
    + '<button class="btn" id="rwGo" style="margin-top:12px" onclick="rwSend()">⚡ 发出去</button><div id="rwMsg" class="muted" style="margin-top:8px"></div></div>'
    + '<div id="petWall" class="petwall" style="display:none"><div class="row"><h2 id="pwTitle" style="margin:0"></h2><span class="sp"></span><button class="btn ghost" onclick="petWall(false)">✕ 关掉</button></div><div id="pwGrid" class="pwgrid"></div></div>'
    + '<div class="ssum noproj" id="sum"></div>'
    + '<div class="sbox tsec tab-rank"><h3><span id="rkTitle">🏆 排行榜 ' + '<span class="noproj">' + tipI("学生在语法小游戏拿过最多几颗星（看答案拿到的不算）。每 10 秒自动更新。") + "</span>" + '</span><span class="noproj stools"><label><input type="checkbox" id="onlyOpen" onchange="starsDraw()" checked> 只算已开放的游戏</label></span><button class="mini" id="exitProj" style="display:none" onclick="starsProj(false)">✕ 退出投影（Esc）</button></h3><div class="gt" id="gtabs"></div><div id="rank"></div></div>'
    + '<div class="sbox noproj tsec tab-rank" id="detBox" style="display:none"><h3><span id="detTitle"></span><button class="mini" onclick="SSEL=null;starsDraw()">关掉</button></h3><div class="det" id="det"></div></div>'
    + '<div class="sbox noproj tsec tab-games"><h3><span>📋 每个游戏 ' + tipI("格子 = 拿到 / 总共。绿色 = 满星，黄色 = 还没满，· = 还没玩。最下面一行是几个人满星。灰色的游戏这个班还没开。") + '</span></h3><div style="overflow:auto;max-height:70vh" id="grid"></div></div>'
    + '<div class="sbox noproj seasonbox tsec tab-season"><h3><span>🎊 节日商店 ' + tipI("打开了，学生的商店就会出现限定装扮；关掉就买不到（已经买的永远留着）。全部班一起。") + '</span></h3><div id="seasonPills" style="display:flex;gap:6px;flex-wrap:wrap"></div></div>'
    + '<div class="sbox noproj tsec tab-rw" id="logBox" style="display:none"><h3><span>📒 奖励记录 ' + tipI("从拿最少的排起。<b>很久没被奖励的学生</b>会排在最上面，用来提醒自己不要老是奖励同一批人。") + '</span><span class="stools"><select id="logPeriod" onchange="logDraw()" style="width:auto"><option value="month">这个月</option><option value="last">上个月</option><option value="all">全部</option></select></span></h3>'
    + '<div id="logTable"></div>'
    + '<details style="margin-top:10px"><summary class="muted" style="cursor:pointer;font-weight:700">最近 20 笔</summary><div id="logRecent"></div></details></div>'
    + "</div>";
  stLayout();
}
async function starsLoad(force) {
  var j;
  try { j = await starsFetch(); } catch (e) { if (!SD) $("app").innerHTML = moreSeg("stars") + '<div class="card"><div class="err">' + esc(friendlyDbError(e)) + "</div></div>"; return; }
  if (location.hash !== "#/t/stars") return;
  var sig = JSON.stringify(j);
  if (!force && sig === SLAST && $("rank")) return;
  SLAST = sig; SD = j;
  if (SPICK === null || !SD.classes.some(function (c) { return c.id === SPICK; })) SPICK = SD.classes.length ? SD.classes[0].id : "";
  if (!$("rank")) starsShell();
  starsDraw();
  if ($("petWall") && $("petWall").dataset.on === "1") petWall(true);
}
function sGamesOf(level) { return gamesForLevel(level, SD.catalog); }
function totalOf(g) { var t = 0; SD.students.forEach(function (s) { var r = s.stars[g.id]; if (r && r.total > t) t = r.total; }); return t; }
function petCell(s) {
  var p = s.pet; if (!p) return '<span class="s0">还没领养</span>';
  return '<span class="pmini">' + IOTPET.svg(p, { size: 34 }) + '</span><span class="pinfo2"><b>' + esc(p.name) + "</b><br>" + (p.hospital ? "🏥 住院" : '<span class="php">' + hpHearts(p) + "</span>") + " ⚡" + p.bones + "</span>"
    + ((p.hospital || p.hp < 100) ? '<button class="mini heal" onclick="starsHeal(' + jsq(p.id) + "," + jsq(s.name) + ')">治好</button>' : "");
}
function rwStudents() { return SD ? SD.students.filter(function (s) { return s.class_id === SPICK; }) : []; }
function rwDraw() {
  var cls = SD.classes.filter(function (c) { return c.id === SPICK; })[0];
  var box = $("rewardBox"), bt = $("rwBtn");
  if (!cls || cls.demo) { box.style.display = "none"; bt.style.display = "none"; return; }
  bt.style.display = "none"; box.style.display = RW_OPEN ? "" : "none";
  if (RW.cls !== SPICK) { RW.pick = {}; RW.cls = SPICK; }
  var list = rwStudents();
  $("rwNames").innerHTML = list.length ? list.map(function (s) {
    var on = !!RW.pick[s.id], p = s.pet;
    var sub = p ? ("⚡" + p.bones) : ("还没领养" + (s.pending_bones ? " · 先存 ⚡" + s.pending_bones : ""));
    return '<span class="spill' + (on ? " on" : "") + '" onclick="rwToggle(' + jsq(s.id) + ')">' + (on ? "✅ " : "") + esc(s.name) + pinTag(s.id) + "<small>" + esc(sub) + "</small></span>";
  }).join("") : '<span class="muted">这个班还没有学生。</span>';
  rwPaint();
}
function rwPaint() {
  $("rwAmt").innerHTML = RW_AMTS.map(function (n) { var on = RW.amt === n; return '<span class="spill' + (on ? " on" : "") + '" onclick="RW.amt=' + n + ";$('rwCustom').value='';rwPaint()\">" + (n || "不给") + "</span>"; }).join("");
  var earn = (IOTPET.ITEMS || []).filter(function (it) { return it.earn === "teacher"; });
  $("rwItem").innerHTML = '<span class="spill' + (RW.item ? "" : " on") + '" onclick="RW.item=\'\';rwPaint()">不颁发</span>' + earn.map(function (it) { var on = RW.item === it.id; return '<span class="spill' + (on ? " on" : "") + '" title="' + esc(it.tip || "") + '" onclick="RW.item=' + jsq(it.id) + ';rwPaint()">' + it.ic + " " + esc(it.nm) + "</span>"; }).join("");
  if ($("rwParts")) $("rwParts").innerHTML = [0, 1, 2, 3].map(function (n) { var on = RW.parts === n; return '<span class="spill' + (on ? " on" : "") + '" onclick="RW.parts=' + n + ';rwPaint()">' + (n ? n + " 片" : "不送") + "</span>"; }).join("");
  $("rwWhy").innerHTML = RW_WHY.map(function (w) { var on = RW.reason === w; return '<span class="spill' + (on ? " on" : "") + '" onclick="rwReason(' + jsq(w) + ')">' + esc(w) + "</span>"; }).join("");
  var n = Object.keys(RW.pick).filter(function (k) { return RW.pick[k]; }).length;
  var itn = RW.item ? ((IOTPET.ITEMS.filter(function (x) { return x.id === RW.item; })[0] || {}).nm || "") : "";
  $("rwGo").textContent = "⚡ 发出去" + (n ? "：" + n + " 位 × " + (RW.amt ? RW.amt + " 点" : "") + (RW.amt && itn ? " ＋ " : "") + (itn ? "「" + itn + "」" : "") + (RW.parts ? ((RW.amt || itn) ? " ＋ " : "") + "🧩" + RW.parts + " 片" : "") : "");
}
function rwReason(w) { RW.reason = (RW.reason === w ? "" : w); $("rwReason").value = RW.reason; rwPaint(); }
function rwToggle(id) { RW.pick[id] = !RW.pick[id]; rwDraw(); }
function rwAll(on) { RW.pick = {}; if (on) rwStudents().forEach(function (s) { RW.pick[s.id] = true; }); rwDraw(); }
async function rwSend() {
  var ids = Object.keys(RW.pick).filter(function (k) { return RW.pick[k]; });
  if (!ids.length) { alertBox("先点要奖励的学生。"); return; }
  if (!(RW.amt >= 0 && RW.amt <= 500) || (!RW.amt && !RW.item && !RW.parts)) { alertBox("能量要 1 到 500 点，或者选一个专属装扮 / 零件碎片。"); return; }
  var names = rwStudents().filter(function (s) { return RW.pick[s.id]; }).map(function (s) { return s.name; });
  var itn = RW.item ? (IOTPET.ITEMS.filter(function (x) { return x.id === RW.item; })[0] || {}).nm : "";
  if (!await ask({ title: "奖励 " + ids.length + " 位？", text: (RW.amt ? "每人 " + RW.amt + " 点 ⚡" : "") + (RW.amt && itn ? " ＋ " : "") + (itn ? "专属装扮「" + itn + "」" : "") + (RW.parts ? "\n🧩 零件碎片每人 " + RW.parts + " 片（随机）" : "") + (RW.reason ? "\n原因：" + RW.reason : "") + "\n\n" + names.join("、"), yes: "⚡ 发出去" })) return;
  var j = { ok: true, given: [], pending: [], bones: 0 };
  if (RW.amt || RW.item) {
    var r = await sb.rpc("pet_reward", { p_class: SPICK, p_students: ids, p_bones: RW.amt, p_item: RW.item || null, p_reason: RW.reason });
    j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    if (!j.ok) { alertBox(j.error || "不成功"); return; }
  }
  if (RW.parts) {
    var rp = await sb.rpc("part_reward", { p_class: SPICK, p_students: ids, p_n: RW.parts });
    if (rp.error || !rp.data.ok) { alertBox(rp.error ? friendlyDbError(rp.error) : rp.data.error); return; }
    if (!RW.amt && !RW.item) j.given = names;
  }
  var msg = "✅ 发好了：" + (j.given.length + j.pending.length) + " 位" + (j.bones ? " +" + j.bones + " ⚡" : "") + (itn ? " ＋「" + itn + "」" : "") + (RW.parts ? " ＋ 🧩" + RW.parts + " 片" : "");
  if (j.pending.length) msg += "；" + j.pending.join("、") + " 还没领养，先帮他存着，领养时一起给";
  RW.pick = {}; SLAST = ""; await starsLoad(true);
  $("rwMsg").textContent = msg;
}
function seasonDraw() {
  var on = SD.seasons_on || [];
  $("seasonPills").innerHTML = (SD.seasons || []).map(function (x) {
    var o = on.indexOf(x[0]) >= 0;
    var items = (IOTPET.ITEMS || []).filter(function (it) { return it.season === x[0]; }).map(function (it) { return it.ic; }).join("");
    return '<span class="spill' + (o ? " on hot" : "") + '" onclick="seasonSet(' + jsq(x[0]) + "," + (!o) + ')">' + (o ? "✅ " : "") + esc(x[1]) + "<small>" + items + (o ? " · 开着" : "") + "</small></span>";
  }).join("");
}
async function seasonSet(k, on) {
  var r = await sb.rpc("pet_season_set", { p_key: k, p_on: on });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  SD.seasons_on = r.data.seasons_on; seasonDraw(); SLAST = "";
}
function monthKey(off) { var d = myt(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + off); return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1); }
function logDraw() {
  var cls = SD.classes.filter(function (c) { return c.id === SPICK; })[0], box = $("logBox");
  if (!cls || cls.demo) { box.style.display = "none"; return; }
  box.style.display = "";
  var per = $("logPeriod").value, mk = per === "month" ? monthKey(0) : (per === "last" ? monthKey(-1) : "");
  var list = rwStudents(), ids = list.map(function (s) { return s.id; });
  var mine = (SD.reward_log || []).filter(function (r) { return ids.indexOf(r.sid) >= 0 && (!mk || String(r.t).slice(0, 7) === mk); });
  var by = {}; list.forEach(function (s) { by[s.id] = { id: s.id, n: s.name, bones: 0, times: 0, items: [], last: null }; });
  mine.forEach(function (r) { var b = by[r.sid]; if (!b) return; b.bones += r.bones || 0; if (!r.auto) b.times++; if (r.item) b.items.push(r.item); if (!b.last || r.iso > b.last.iso) b.last = r; });
  var rows = ids.map(function (i) { return by[i]; }).sort(function (a, b) { return (a.bones - b.bones) || (a.times - b.times) || a.n.localeCompare(b.n); });
  var mx = Math.max.apply(null, [1].concat(rows.map(function (r) { return r.bones; })));
  var IC = {}; (IOTPET.ITEMS || []).forEach(function (it) { IC[it.id] = it.ic; });
  var h = '<div class="scroll"><table class="st"><tr><th class="l">学生</th><th>⚡ 合计</th><th style="min-width:160px"></th><th>次数</th><th>🏅</th><th class="l">最后一次</th></tr>';
  rows.forEach(function (r) {
    var none = !r.times;
    h += "<tr" + (none ? ' class="none"' : "") + '><td class="nm">' + esc(r.n) + pinTag(r.id) + (none ? ' <span class="muted" style="color:var(--warn)">⚠ 还没奖励过</span>' : "") + "</td><td><b>" + r.bones + "</b></td>"
      + '<td><span class="sbar"><i style="width:' + (r.bones / mx * 100) + '%"></i></span></td><td>' + r.times + "</td><td>" + r.items.map(function (i) { return IC[i] || "🏅"; }).join("") + "</td>"
      + '<td class="l muted">' + (r.last ? esc(agoText(r.last.iso)) + (r.last.reason ? " · " + esc(r.last.reason) : "") : "—") + "</td></tr>";
  });
  $("logTable").innerHTML = h + "</table></div>";
  var recent = mine.slice().sort(function (a, b) { return a.iso < b.iso ? 1 : -1; }).slice(0, 20);
  $("logRecent").innerHTML = recent.length ? recent.map(function (r) { return '<div class="muted" style="padding:4px 0;border-bottom:1px dashed var(--line2)">' + esc(String(r.t).slice(5, 16)) + " · <b>" + esc(r.name) + "</b> " + (r.bones ? "+" + r.bones + " ⚡ " : "") + (r.item ? (IC[r.item] || "🏅") + " " : "") + esc(r.reason || "") + "</div>"; }).join("") : '<div class="muted">这段时间还没有奖励。</div>';
}
function petWall(on) {
  var w = $("petWall");
  if (!w) return;
  if (!on) { w.style.display = "none"; w.dataset.on = ""; if (document.fullscreenElement) document.exitFullscreen(); return; }
  var cls = SD.classes.filter(function (c) { return c.id === SPICK; })[0]; if (!cls) return;
  $("pwTitle").textContent = "🐾 " + cls.name + " 的宠物们";
  $("pwGrid").innerHTML = rwStudents().slice().sort(function (a, b) { return ((b.pet && b.pet.xp) || -1) - ((a.pet && a.pet.xp) || -1); }).map(function (s) {
    var p = s.pet;
    if (!p) return '<div class="pwc off"><div style="font-size:90px;line-height:170px">🥚</div><b>' + esc(s.name) + '</b><div class="muted">还没领养</div></div>';
    return '<div class="pwc">' + IOTPET.svg(p, { size: 170 }) + "<b>" + esc(p.name) + '</b><div class="muted">' + esc(s.name) + " · " + esc(IOTPET.stageName(p, p.stage)) + "</div></div>";
  }).join("") || '<div class="muted">这个班还没有学生。</div>';
  if (w.dataset.on !== "1" && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  w.style.display = "block"; w.dataset.on = "1";
}
async function starsHeal(pid, name) {
  if (!await ask({ title: "治好宠物？", text: "把 " + name + " 的宠物治好（❤️ 满）？", yes: "治好" })) return;
  var r = await sb.rpc("pet_heal", { p_pet: pid });
  if (r.error || !r.data.ok) { alertBox(r.error ? friendlyDbError(r.error) : r.data.error); return; }
  SLAST = ""; starsLoad(true);
}
function starsProj(on) {
  if (on) starsTab("rank");
  document.body.classList.toggle("proj", on);
  $("exitProj").style.display = on ? "" : "none";
  if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  if (!on && document.fullscreenElement) document.exitFullscreen();
}
document.addEventListener("keydown", function (e) {
  if (e.key !== "Escape") return;
  if (document.body.classList.contains("proj")) starsProj(false);
  if ($("petWall") && $("petWall").dataset.on === "1") petWall(false);
  if ($("projector")) closeProjector();
});
document.addEventListener("fullscreenchange", function () {
  if (document.fullscreenElement) return;
  if (document.body.classList.contains("proj")) starsProj(false);
});
function starsDraw() {
  rwDraw(); seasonDraw(); logDraw();
  var cls = SD.classes.filter(function (c) { return c.id === SPICK; })[0];
  $("pills").innerHTML = SD.classes.map(function (c) { var n = SD.students.filter(function (s) { return s.class_id === c.id; }).length; return '<span class="spill' + (c.id === SPICK ? " on" : "") + '" onclick="SPICK=' + jsq(c.id) + ";SSEL=null;SRG='';starsDraw()\">" + esc(c.name) + "<small>" + esc(c.level) + " · " + n + " 人</small></span>"; }).join("") || '<span class="muted">还没有班。</span>';
  if (!cls) { ["sum", "rank", "grid"].forEach(function (id) { $(id).innerHTML = ""; }); return; }
  var only = $("onlyOpen").checked;
  var all = sGamesOf(cls.level), open = all.filter(function (g) { return cls.enabled.indexOf(g.id) >= 0; });
  var cols = only ? open : all;
  var tot = {}; all.forEach(function (g) { tot[g.id] = totalOf(g); });
  var possible = cols.reduce(function (a, g) { return a + tot[g.id]; }, 0);
  var rows = SD.students.filter(function (s) { return s.class_id === cls.id; }).map(function (s) {
    var sum = 0, full = 0, played = 0, last = "";
    cols.forEach(function (g) { var r = s.stars[g.id]; if (r && r.stars) { sum += r.stars; played++; if (r.total && r.stars >= r.total) full++; if (r.time > last) last = r.time; } });
    return { s: s, sum: sum, full: full, played: played, last: last };
  }).sort(function (a, b) { return b.sum - a.sum || b.full - a.full || a.s.name.localeCompare(b.s.name); });
  var n = rows.length, none = rows.filter(function (r) { return !r.played; }).length, allStars = rows.reduce(function (a, r) { return a + r.sum; }, 0);
  var noneN = rows.filter(function (r) { return !r.played; }).map(function (r) { return esc(r.s.name); });
  $("sum").innerHTML = '<div class="card t2-m"><small>全班星星（' + n + ' 个学生）</small><b>⭐ ' + allStars + '</b></div><div class="card t2-m"><small>开放的游戏</small><b>' + open.length + " / " + all.length + '</b></div><div class="card t2-m"><small>还没玩过</small><b>' + none + " 人</b>" + (noneN.length ? '<p class="muted">' + noneN.join("、") + "</p>" : "") + "</div>";
  if (SRG && !cols.some(function (g) { return g.id === SRG; })) SRG = "";
  $("gtabs").innerHTML = '<span class="' + (SRG ? "" : "on") + '" onclick="SRG=\'\';starsDraw()">⭐ 全部合计</span>' + cols.map(function (g) { var k = all.indexOf(g) + 1; return '<span class="' + (SRG === g.id ? "on" : "") + '" onclick="SRG=' + jsq(g.id) + ';starsDraw()">' + k + ". " + esc(g.title) + "</span>"; }).join("");
  var rg = SRG ? cols.filter(function (g) { return g.id === SRG; })[0] : null;
  var list = rows.map(function (r) {
    if (!rg) return { r: r, v: r.sum, max: possible, sub: (r.full ? r.full + " 个满星 · " : "") + agoText(r.last) };
    var x = r.s.stars[rg.id] || {}, t = x.total || tot[rg.id];
    return { r: r, v: x.stars || 0, max: t, sub: x.stars ? (t && x.stars >= t ? "满星 · " : "") + agoText(x.time) : "还没玩" };
  }).sort(function (a, b) { return b.v - a.v || (rg ? 0 : b.r.full - a.r.full) || a.r.s.name.localeCompare(b.r.s.name); });
  $("rkTitle").textContent = "🏆 " + cls.name + " · " + (rg ? rg.title : "全部游戏合计");
  var h = "", prev = null, place = 0;
  list.forEach(function (it, i) {
    var r = it.r; if (it.v !== prev) { place = i + 1; prev = it.v; }
    var medal = it.v ? (place === 1 ? "🥇" : place === 2 ? "🥈" : place === 3 ? "🥉" : place) : "—";
    h += '<div class="rk' + (SSEL === r.s.id ? " sel" : "") + '" onclick="if(!document.body.classList.contains(\'proj\')){SSEL=' + jsq(r.s.id) + ";starsDraw();$('detBox').scrollIntoView({behavior:'smooth',block:'nearest'})}\"><span class=\"no\">" + medal + '</span><span class="nm">' + esc(r.s.name) + pinTag(r.s.kind === "student" ? r.s.id : null) + '</span><span class="sbar"><i style="width:' + (it.max ? Math.min(100, it.v / it.max * 100) : 0) + '%"></i></span><span class="st">⭐ ' + it.v + (it.max ? '<small> / ' + it.max + "</small>" : "") + '</span><span class="t">' + esc(it.sub) + "</span></div>";
  });
  $("rank").innerHTML = h || '<div class="muted">这个班还没有学生。</div>';
  var sr = rows.filter(function (r) { return r.s.id === SSEL; })[0];
  $("detBox").style.display = sr ? "" : "none";
  if (sr) {
    $("detTitle").textContent = "👤 " + sr.s.name + "：⭐ " + sr.sum + (possible ? " / " + possible : "") + "，" + sr.played + " 个游戏玩过";
    $("det").innerHTML = all.map(function (g, k) {
      var r = sr.s.stars[g.id], t = tot[g.id] || (r && r.total) || 0, got = r ? r.stars : 0;
      var c = !got ? "none" : (t && got >= t ? "full" : "");
      var stars = t && t <= 10 ? '<span class="ss">' + "★".repeat(Math.min(got, t)) + "☆".repeat(Math.max(0, t - got)) + "</span>" : (t ? '<div class="mb"><i style="width:' + Math.min(100, got / t * 100) + '%"></i></div>' : "");
      return '<div class="' + c + '"><b>' + (k + 1) + ". " + esc(g.title) + (cls.enabled.indexOf(g.id) < 0 ? ' <span class="muted">（没开）</span>' : "") + "</b>" + stars + '<div class="muted">' + (got ? got + (t ? " / " + t : "") + " 颗 · " + esc(agoText(r.time)) : "还没玩") + "</div></div>";
    }).join("");
  }
  var t = '<table class="st"><tr><th class="l">学生</th><th>🐾 宠物</th>';
  all.forEach(function (g, k) { var off = cls.enabled.indexOf(g.id) < 0; t += '<th class="' + (off ? "off" : "") + '" title="' + esc(g.title + "：" + g.syntax) + '">' + (k + 1) + '<br><span style="font-weight:400;font-size:11px">' + esc(g.title.slice(0, 6)) + '</span><a class="try" href="#/t/play/' + encodeURIComponent(g.id) + '" title="老师试玩">▶</a></th>'; });
  t += "<th>合计</th></tr>";
  rows.forEach(function (r) {
    var sum = 0; t += '<tr><td class="nm">' + esc(r.s.name) + pinTag(r.s.kind === "student" ? r.s.id : null) + '</td><td class="petc">' + petCell(r.s) + "</td>";
    all.forEach(function (g) {
      var x = r.s.stars[g.id]; if (!x || !x.stars) { t += '<td class="s0">·</td>'; return; }
      sum += x.stars; var tt = x.total || tot[g.id];
      t += '<td class="' + (tt && x.stars >= tt ? "sfull" : "spart") + '" title="' + esc(fmtTime(x.time)) + '">' + x.stars + (tt ? " / " + tt : "") + "</td>";
    });
    t += "<td><b>" + sum + "</b></td></tr>";
  });
  if (rows.length) {
    t += '<tr class="foot"><td class="nm">满星人数</td><td></td>';
    all.forEach(function (g) { var c = rows.filter(function (r) { var x = r.s.stars[g.id]; var tt = x && (x.total || tot[g.id]); return x && tt && x.stars >= tt; }).length; t += "<td>" + (c ? c + " / " + rows.length : "·") + "</td>"; });
    t += "<td></td></tr>";
  }
  var gb = $("grid"), sl = gb.scrollLeft, stp = gb.scrollTop;
  gb.innerHTML = t + "</table>"; gb.scrollLeft = sl; gb.scrollTop = stp;
}

/* =====================================================================
   老师：📽 投影（上课页）：大字班名、网址、体验班 Code、交了几个人（不会露出 PIN）
   ===================================================================== */
var PJ = { cid: "", timer: null };
function openProjector(cid) {
  var open = T.classes.filter(function (c) { return inClassToday(c); });
  PJ.cid = cid || (open[0] && open[0].id) || "";
  drawProjector();
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  clearInterval(PJ.timer);
  PJ.timer = setInterval(async function () { if (!$("projector")) { clearInterval(PJ.timer); return; } await loadTeacherP2(); drawProjector(); }, 10000);
}
function closeProjector() {
  clearInterval(PJ.timer);
  var el = $("projector"); if (el) el.remove();
  if (document.fullscreenElement) document.exitFullscreen();
}
var QR_LIB = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", QR_CACHE = {};
function qrSVG(text) {   // 投影用：学生扫了就打开网址（体验班会自动填好班级 Code）
  if (QR_CACHE[text]) return QR_CACHE[text];
  if (!window.qrcode) return "";
  try { var qr = window.qrcode(0, "M"); qr.addData(text); qr.make(); QR_CACHE[text] = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); } catch (e) { return ""; }
  return QR_CACHE[text];
}
function projectorURL(n) { return n && isDemoCls(n) ? APP_URL + "#/demo/" + n.code : APP_URL; }
function drawProjector() {
  var el = $("projector");
  if (!el) { el = document.createElement("div"); el.id = "projector"; document.body.appendChild(el); }
  var open = T.classes.filter(function (c) { return inClassToday(c); });
  var n = findClass(PJ.cid) || open[0] || null;
  var h = '<button class="pj-x" onclick="closeProjector()">✕ 退出投影（Esc）</button>';
  if (open.length > 1) h += '<div class="pj-pick">' + open.map(function (c) { return '<button class="' + (n && c.id === n.id ? "on" : "") + '" onclick="PJ.cid=' + jsq(c.id) + ';drawProjector()">' + esc(c.name) + "</button>"; }).join("") + "</div>";
  var url = projectorURL(n), qr = qrSVG(url);
  if (!qr && !window.qrcode) loadScript(QR_LIB).then(function () { if ($("projector")) drawProjector(); }).catch(function () {});
  var qrBox = qr ? '<div class="pj-qr"><div class="qrbox">' + qr + "</div><b>📱 用手机扫" + (n && isDemoCls(n) ? "（Code 自动填好）" : "") + "</b></div>" : "";
  var info;
  if (!n) info = '<div class="pj-cls">现在没有在上课的班</div><div class="pj-label">学生网址</div><div class="pj-url">' + esc(APP_URL) + "</div>";
  else {
    var demo = isDemoCls(n);
    info = '<div class="pj-cls">' + esc(n.name) + (demo ? " · 🎪 体验班" : " · " + esc(n.level) + " · " + esc(n.week)) + "</div>";
    if (!demo && topicOf(n.level, n.week)) info += '<div class="pj-topic">' + esc(topicOf(n.level, n.week)) + "</div>";
    if (demo) info += '<div class="pj-label">班级 Code</div><div class="pj-code">' + esc(n.code) + "</div>";
    info += '<div class="pj-label">在电脑或手机打开' + (demo ? " → 🎪 体验班" : "，用名字 + PIN 登入") + '</div><div class="pj-url">' + esc(APP_URL) + "</div>";
  }
  h += '<div class="pj-wrap"><div class="pj-info">' + info + "</div>" + qrBox + "</div>";
  if (n && inClassToday(n)) {
    var ss = sessionStats(n);
    h += '<div class="pj-row"><div><b>' + (ss.total ? ss.submitted + " / " + ss.total : ss.submitted) + "</b><span>已经交 Code</span></div>"
      + "<div><b>" + waitingHelp(n.id).length + "</b><span>🙋 在排队等老师</span></div>"
      + ((T.quizOpen || {})[n.id] ? "<div><b>" + T.quizOpen[n.id].done + (ss.total ? " / " + ss.total : "") + "</b><span>📝 当堂问答已作答</span></div>" : "") + "</div>";
  } else if (n) h += '<div class="pj-topic">老师还没按「开始上课」</div>';
  el.innerHTML = h;
}

/* =====================================================================
   老师：🚚 体验班的宠物、星星搬给正式学生（报名之后，🧹 清空之前）
   ===================================================================== */
async function openDemoTransfer(cid) {
  var c = findClass(cid);
  var mem = demoMembersOf(c), ids = mem.map(function (m) { return m.id; });
  var res = await Promise.all([
    ids.length ? sb.from("pets").select("id,demo_member_id,species,name,hp,hospital,xp,bones,wear").in("demo_member_id", ids) : { data: [] },
    ids.length ? sb.from("game_stars").select("demo_member_id,stars").in("demo_member_id", ids) : { data: [] },
    sb.from("pets").select("student_id").not("student_id", "is", null)
  ]);
  await loadPetItems();
  var petOf = {}, starOf = {}, hasPet = {};
  (res[0].data || []).forEach(function (p) { petOf[p.demo_member_id] = p; });
  (res[1].data || []).forEach(function (s) { starOf[s.demo_member_id] = (starOf[s.demo_member_id] || 0) + s.stars; });
  (res[2].data || []).forEach(function (p) { hasPet[p.student_id] = 1; });
  var stuOpts = T.students.slice().sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }).map(function (s) {
    var cl = findClass(s.class_id);
    return '<option value="' + esc(s.id) + '">' + esc(s.name + " · " + s.level + (cl ? " · " + cl.name : "") + (hasPet[s.id] ? "（已经有宠物）" : "")) + "</option>";
  }).join("");
  var list = mem.filter(function (m) { return petOf[m.id] || starOf[m.id]; });
  var h = "<h2>🚚 搬宠物给正式学生 " + tipI("体验班的人报名了？把他养的宠物（能量、装扮、房间）和小游戏星星搬给名单上的正式学生。要在 🧹 清空之前做，清空后就没了。<br>正式学生已经有宠物的话，只搬星星。") + "</h2>";
  if (!list.length) h += '<div class="empty">这个体验班还没有人养宠物或拿星星。</div>';
  list.forEach(function (m) {
    var p = petOf[m.id];
    h += '<div class="file"><span class="fi" style="width:52px;height:52px">' + (p ? IOTPET.svg(p, { size: 52 }) : "⭐") + '</span><div class="sp"><div class="fn">' + esc(m.name) + (p ? " 的 " + esc(p.name) + ' <span class="muted">⚡' + p.bones + "</span>" : "") + '</div><div class="muted">⭐ ' + (starOf[m.id] || 0) + " 颗星</div>"
      + '<div class="row" style="gap:6px;margin-top:6px"><select id="tr_' + esc(m.id) + '" style="flex:1;min-width:160px"><option value="">— 搬给谁？—</option>' + stuOpts + '</select><button class="btn sm" onclick="doDemoTransfer(' + jsq(cid) + "," + jsq(m.id) + ')">🚚 搬过去</button></div></div></div>';
  });
  closeSheets();
  openSheet(h);
}
async function doDemoTransfer(cid, mid) {
  var sid = ($("tr_" + mid) || {}).value;
  if (!sid) { alertBox("先选要搬给哪个学生"); return; }
  var s = findStudent(sid), m = (T.demoMembers || []).filter(function (x) { return x.id === mid; })[0];
  if (!await ask({ title: "搬过去？", text: "把体验班「" + (m ? m.name : "") + "」的宠物和星星搬给 " + s.name + "？", yes: "🚚 搬" })) return;
  var r = await sb.rpc("demo_pet_transfer", { p_member: mid, p_student: sid });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  toast("✅ 搬好了：" + (r.data.pet ? "🐾 " + r.data.pet_name + " + " : "") + "⭐ " + r.data.stars + " 颗 → " + r.data.student);
  openDemoTransfer(cid);
}

/* =====================================================================
   course.json：放 Supabase 私人空间（不放公开的 GitHub repo）
   ===================================================================== */
var COURSE_SRC = "";
async function loadCourseFromCloud() {
  COURSE = null; COURSE_SRC = "";
  // 新的做法：课程表在数据库（📘 课程编辑页改）。还没导入 / 还没跑 setup_course.sql → 退回 course.json
  try {
    var g = await sb.rpc("course_get");
    if (!g.error && g.data && g.data.curriculum) { COURSE = g.data; COURSE_SRC = "db"; }
  } catch (e) { COURSE = null; }
  if (!COURSE) try {
    var d = await sb.storage.from(ASSETS).download("course.json");
    if (!d.error) { COURSE = JSON.parse(await d.data.text()); COURSE_SRC = "cloud"; }
  } catch (e) { COURSE = null; }
  if (!COURSE) {   // 旧的做法：repo 里的 course.json（搬好就要删掉）
    try {
      var r = await fetch("course.json", { cache: "no-cache" });
      if (r.ok) { COURSE = await r.json(); COURSE_SRC = "repo"; }
    } catch (e) {}
  }
  CURR = buildCurriculum((COURSE && COURSE.curriculum) || {});
}
async function repoCourseStillThere() {
  try { var r = await fetch("course.json?check=" + Date.now(), { cache: "no-store" }); return r.ok && /json/i.test(r.headers.get("content-type") || ""); } catch (e) { return false; }
}
async function uploadCourse() {
  var f = (($("courseUp") || {}).files || [])[0];
  if (!f) { alertBox("先选 course.json"); return; }
  var text = await f.text(), j;
  try { j = JSON.parse(text); } catch (e) { alertBox("这个档案不是正确的 JSON：" + e.message); return; }
  if (!j || typeof j !== "object" || !j.curriculum) { alertBox("这个 JSON 里没有 curriculum，看起来不是 course.json。"); return; }
  var u = await sb.storage.from(ASSETS).upload("course.json", new Blob([text], { type: "application/json" }), { upsert: true, contentType: "application/json; charset=utf-8", cacheControl: "60" });
  if (u.error) { alertBox(friendlyDbError(u.error)); return; }
  if (j.game_weeks) { var s = await sb.rpc("sync_game_levels", { p_weeks: j.game_weeks }); if (s.error) toast("游戏 Level 没更新：" + friendlyDbError(s.error), true); }
  await loadCourseFromCloud();
  toast("✅ course.json 上传好了");
  route();
}

/* =================================================================
   老师：🐾 宠物（商店价钱、健康规则）—— setup3j.sql
   ================================================================= */
var PSHOP = { rows: null, fam: "pet" };
var PSLOT = { food: "🍖 吃的（加健康）", hat: "🎩 头部", neck: "🎀 脖子 / 胸口", face: "👓 脸", back: "🦸 背后", toy: "⚽ 玩具 / 工具", paper: "🧱 墙纸", wall: "🖼️ 墙上", furn: "🪴 家具", bed: "🛏️ 小窝", rug: "🟫 地毯" };
async function pagePetShop() {
  var ip = infoPair("<b>健康（0–100%）</b>：每天自然饿 −3%；吃东西加回来；小游戏过 Boss +10%、没过 −10%；当堂 Boss 战自己答错一题 −3%（重来的不扣），大爆炸全班 −10%（一场只扣一次）；作品挑战过关 +10%。<br>健康到 0 就住院（饿到、或 Boss 战被打到）。出院（回到 30%）：每日 3 题答对 2 题以上、侦探 / 接线过关一题（补做旧周也算）、小游戏 Boss 过关，或你在「⭐ 星星榜」按「治好」（回到 100%）。<br><b>价钱</b>：建议价是照「一星期 + 每日题才买得起一件装饰」算的。你可以每一样自己改，改了马上生效；清空 = 用回建议价。买过的东西不会因为改价被收回。");
  var h = moreSeg("pets") + '<div class="row" style="margin-top:6px"><h1>🐾 宠物商店</h1>' + ip.btn + "</div>" + ip.box;
  h += '<div class="card" id="psSale"><div class="loading"><i></i><i></i><i></i></div></div>';
  h += '<div class="muted" style="margin:4px 2px 0">🧪 测试宠物规则搬到「⚙️ 设定 → 🧪 功能测试」了</div>';
  h += '<div class="seg" style="margin:8px 0"><button class="' + (PSHOP.fam === "pet" ? "on" : "") + '" onclick="PSHOP.fam=\'pet\';psDraw()">🐾 动物</button><button class="' + (PSHOP.fam === "bot" ? "on" : "") + '" onclick="PSHOP.fam=\'bot\';psDraw()">🤖 机器人</button></div><div id="psMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  $("app").innerHTML = h;
  var r = await sb.from("pet_items").select("*").order("sort");
  if (r.error) { $("psMain").innerHTML = '<div class="card"><div class="err">' + esc(friendlyDbError(r.error)) + "</div></div>"; return; }
  PSHOP.rows = r.data || [];
  var rs = await sb.from("pet_sale").select("*").eq("id", 1).maybeSingle();
  PSHOP.sale = rs.error ? null : rs.data; psSaleDraw();
  if (!("price_set" in (PSHOP.rows[0] || {}))) { $("psMain").innerHTML = '<div class="card"><div class="err">还没跑 setup3j.sql，不能改价钱。</div></div>'; return; }
  psDraw();
}
function psDraw() {
  var el = $("psMain"); if (!el || !PSHOP.rows) return;
  document.querySelectorAll(".seg button").forEach(function (b) { if (b.textContent.indexOf("动物") >= 0) b.classList.toggle("on", PSHOP.fam === "pet"); if (b.textContent.indexOf("机器人") >= 0) b.classList.toggle("on", PSHOP.fam === "bot"); });
  var rows = PSHOP.rows.filter(function (x) { return !x.fam || x.fam === PSHOP.fam; }), h = "";
  Object.keys(PSLOT).forEach(function (sl) {
    var list = rows.filter(function (x) { return x.slot === sl; }); if (!list.length) return;
    h += '<div class="card"><h3 style="margin-top:0">' + PSLOT[sl] + '</h3><div style="overflow:auto"><table class="tbl" style="width:100%;font-size:14px;table-layout:fixed;min-width:520px"><colgroup><col style="width:46%"><col style="width:14%"><col style="width:18%"><col style="width:22%"></colgroup><tr><th style="text-align:left">东西</th><th style="text-align:center">建议价</th><th style="text-align:center">现在卖</th><th></th></tr>'
      + list.map(function (x) {
        var nosell = x.earn || (x.stage != null && !x.price);
        var tag = nosell ? '<span class="pill">' + (x.earn ? "赚的" : "长大送的") + "，不卖</span>" : (x.season ? '<span class="pill warn">节日限定</span>' : "");
        var cur = x.price_set != null ? x.price_set : x.price;
        return '<tr><td style="text-align:left;overflow:hidden;text-overflow:ellipsis">' + esc(x.ic) + " " + esc(x.nm) + " " + tag + (x.slot === "food" && x.hp ? ' <span class="muted">+' + x.hp + "% 健康</span>" : "") + "</td><td class=\"mono\" style=\"text-align:center\">" + x.price + "</td>"
          + "<td style=\"text-align:center\">" + (nosell ? "—" : '<input type="number" min="0" max="99999" style="width:90px;text-align:center" value="' + (x.price_set != null ? x.price_set : "") + '" placeholder="' + x.price + '" onchange="psSet(' + jsq(x.id) + ',this.value)">') + "</td>"
          + "<td>" + (x.price_set != null ? '<button class="btn ghost sm" onclick="psSet(' + jsq(x.id) + ',\'\')" title="用回建议价">↺</button>' : "") + (x.price_set != null && !nosell ? ' <span class="pill acc">改过：' + cur + " ⚡</span>" : "") + "</td></tr>";
      }).join("") + "</table></div></div>";
  });
  el.innerHTML = h;
}
async function psSet(id, v) {
  var n = String(v).trim() === "" ? null : Math.max(0, Math.min(99999, parseInt(v, 10) || 0));
  var r = await sb.rpc("pet_item_price_set", { p_id: id, p_price: n });
  if (r.error || !r.data.ok) { toast(r.error ? friendlyDbError(r.error) : r.data.error, true); return; }
  PSHOP.rows.forEach(function (x) { if (x.id === id) x.price_set = n; });
  toast(n == null ? "↺ 用回建议价" : "✅ 改好了：" + n + " ⚡"); psDraw();
}

function psSaleDraw() {
  var el = $("psSale"); if (!el) return;
  var s = PSHOP.sale || { pct: 0, until: null, food: false }, on = s.pct > 0 && (!s.until || s.until >= todayMYT());
  el.innerHTML = '<h3 style="margin-top:0">🏷️ 全场打折 ' + (on ? '<span class="pill ok">打折中：便宜 ' + s.pct + '%' + (s.until ? "，到 " + esc(s.until) : "") + "</span>" : '<span class="pill">没有打折</span>') + " " + tipI("填「便宜几 %」：例如 20 = 打 8 折。全部可以买的东西一起打折（你改过价的，照你的价再打折）。可以设结束日期，过了自动恢复原价。食物预设不打折，免得大家囤吃的。") + "</h3>"
    + '<div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-end"><div><label>便宜几 %</label><input type="number" id="psPct" min="0" max="90" style="width:90px" value="' + (s.pct || "") + '" placeholder="例如 20"></div>'
    + '<div><label>到哪一天（可以空白）</label><input type="date" id="psUntil" value="' + (s.until || "") + '"></div>'
    + '<label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" id="psFood"' + (s.food ? " checked" : "") + "> 食物也打折</label>"
    + '<button class="btn sm" onclick="psSaleSave()">💾 开始打折</button>' + (on ? '<button class="btn ghost sm" onclick="psSaleSave(true)">停止打折</button>' : "") + "</div>";
}
async function psSaleSave(stop) {
  var pct = stop ? 0 : Math.max(0, Math.min(90, parseInt($("psPct").value, 10) || 0));
  var r = await sb.rpc("pet_sale_set", { p_pct: pct, p_until: stop ? null : ($("psUntil").value || null), p_food: stop ? false : $("psFood").checked });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  PSHOP.sale = { pct: pct, until: stop ? null : ($("psUntil").value || null), food: stop ? false : $("psFood").checked };
  toast(pct ? "🎉 全场便宜 " + pct + "% 开始了" : "已经停止打折"); psSaleDraw();
}

async function ptDo(a) {
  var sid = $("ptStu") && $("ptStu").value; if (!sid) { toast("先选学生", true); return; }
  var r = await sb.rpc("pet_test", { p_student: sid, p_action: a });
  if (r.error || !r.data.ok) { toast(r.error ? friendlyDbError(r.error) : r.data.error, true); return; }
  var d = r.data; $("ptRes").innerHTML = "🐾 " + esc(d.name) + "：健康 <b>" + d.hp + "%</b>" + (d.hospital ? " · 🏥 住院中" : "") + " · ⚡ " + d.bones + "　→ 用这个学生登入看看";
}

/* =================================================================
   老师：🧠 宠物技能（V9.2）—— 全班宠物记得哪几周。只读，setup_v92_teacher_skills.sql
   ================================================================= */
var PSK = { cid: "" };
async function pagePetSkills() {
  if (typeof qgSync === "function") qgSync();
  var psel = typeof qgCid === "function" ? findClass(qgCid()) : null;
  if (psel && psel.demo) { $("app").innerHTML = moreSeg("petskills") + '<div class="card"><div class="empty">体验班没有宠物技能纪录。</div></div>'; return; }
  var list = T.classes.filter(function (c) { return !c.archived && !c.demo; });
  if (!PSK.cid || !findClass(PSK.cid)) {
    var live = list.filter(function (c) { return typeof inClassToday === "function" && inClassToday(c); })[0];
    PSK.cid = live ? live.id : (list.length ? list[0].id : "");
  }
  var ip = infoPair("学生每学会一周（每日 3 题、当堂问答答对，或侦探、接线过关），宠物就学会那一周的技能。<br>复习间隔 1 → 3 → 7 → 14 → 30 天：🟢 记得、🟡 快忘了（到期了）、⚪ 忘了（过期 3 天）、空白 = 还没学会。<br>看哪一周很多人🟡⚪，上课就可以先复习那一周。这一页只能看，不会改任何资料。");
  var h = moreSeg("petskills") + '<div class="row" style="margin-top:6px"><h1>🧠 宠物技能</h1>' + ip.btn + "</div>" + ip.box;
  h += '<div id="pskMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  $("app").innerHTML = h;
  if (!PSK.cid) { $("pskMain").innerHTML = '<div class="card"><div class="empty">还没有班。</div></div>'; return; }
  var cid = PSK.cid, epoch = SESSION_EPOCH, r;
  try { r = await sb.rpc("teacher_pet_skills", { p_class: cid }); } catch (e) { r = { error: e }; }
  if (!sessionAlive(epoch) || PSK.cid !== cid || !$("pskMain")) return;
  if (r.error || !r.data || !r.data.ok) { $("pskMain").innerHTML = '<div class="card"><div class="err">' + esc(r.error ? friendlyDbError(r.error) : (r.data && r.data.error) || "读不到") + '</div><div class="muted" style="margin-top:6px">如果是「找不到函数」，要先在 Supabase 跑 setup_v92_teacher_skills.sql。</div></div>'; return; }
  $("pskMain").innerHTML = pskDraw(r.data);
}
function pskDraw(d) {
  var W = d.weeks || [], S = d.students || [], n = S.length;
  if (!n) return '<div class="card"><div class="empty">这个班还没有学生。</div></div>';
  var dot = { ok: "🟢", soon: "🟡", gone: "⚪" };
  // 1) 每周全班：记得几个人，最需要复习的排前面
  var worst = W.map(function (w) { return { w: w, need: w.soon + w.gone, none: n - w.ok - w.soon - w.gone }; })
    .filter(function (x) { return x.need > 0; }).sort(function (a, b) { return b.need - a.need; }).slice(0, 3);
  var h = '<div class="qa-2"><div class="qa-l"><div class="card t2-m"><small>' + esc(d.class) + " · " + esc(d.level) + '</small><b>上到 ' + esc(d.week) + '</b></div><div class="card"><h3 style="margin-top:0">📌 建议先复习</h3>';
  h += worst.length ? worst.map(function (x) { return '<div class="psk-rv"><span><b>' + esc(x.w.week) + "</b> " + esc(x.w.topic) + '</span><span class="muted">' + (x.w.soon ? x.w.soon + " 人快忘" : "") + (x.w.soon && x.w.gone ? " · " : "") + (x.w.gone ? x.w.gone + " 人忘了" : "") + "</span></div>"; }).join("")
    : '<div class="muted">全班的宠物都还记得，没有要复习的周。</div>';
  h += '</div><div class="card psk-lg"><span><i class="psk-ok"></i>记得</span><span><i class="psk-soon"></i>快忘了</span><span><i class="psk-gone"></i>忘了</span><span><i class="psk-none"></i>还没学会</span><p class="muted">🧠 = 一共学会几个技能（各 Level 加起来）</p></div></div><div class="qa-r">';
  // 2) 表格：学生 × 周
  h += '<div class="card"><h3 style="margin-top:0">每个学生的宠物记得哪几课</h3><div class="psk-wrap"><table class="psk"><tr><th class="l">学生</th><th>🧠</th>'
    + W.map(function (w) { return '<th title="' + esc(w.topic) + '">' + esc(w.week) + "</th>"; }).join("") + "</tr>";
  S.forEach(function (s) {
    var pet = s.pet ? esc(s.pet.name) + ' <small class="muted">' + esc(IOTPET.spName(s.pet.species)) + "</small>" : '<small class="muted">（还没领养）</small>';
    h += '<tr><td class="l"><b>' + esc(s.name) + "</b><br>" + pet + "</td><td>" + (s.learned || 0) + "</td>"
      + W.map(function (w) { var st = (s.cells || {})[w.week]; return '<td class="psk-' + (st || "none") + '"><i></i></td>'; }).join("") + "</tr>";
  });
  h += '<tr class="psk-sum"><td class="l">记得的人</td><td></td>' + W.map(function (w) { return "<td>" + w.ok + "/" + n + "</td>"; }).join("") + "</tr></table></div>";
  h += "</div></div></div>";
  return h;
}
