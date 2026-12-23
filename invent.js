/* V8.9 宠物发明：学会那周的技能 + 花能量 → 房间里会动的小作品（图：林伟航用 Gemini 画，assets/inventions/）
   技能忘了 → 坏掉（变灰、停住、冒烟）；复习回来自动修好。数据库：setup_v89_inventions.sql */
(function () {
  var A = "assets/inventions/";
  function T(zh, en) { return typeof LANG !== "undefined" && LANG === "en" ? en : zh; }
  function img(n, cls, style) { return '<img class="ivl ' + (cls || "") + '" src="' + A + n + '.webp" alt="" draggable="false" loading="lazy"' + (style ? ' style="' + style + '"' : "") + ">"; }
  var SMOKE = '<i class="iv-smoke"><b></b><b></b><b></b></i>';
  // 每个发明：长宽比（照图片）＋ 一层层的图和动画
  var DEF = {
    lamp: { en: "Desk lamp", ar: "258/360", html: function () {
      return '<i class="iv-glow" style="left:74%;top:33%"></i>' + img("lamp_on") + '<i class="iv-dust" style="left:72%;top:42%"><b></b><b></b><b></b></i>'; } },
    bell: { en: "Doorbell", ar: "345/360", html: function () {
      return img("bell_up", "iv-up") + img("bell_down", "iv-down") + img("bell_head", "iv-head")
        + '<svg class="iv-waves" viewBox="0 0 100 100" style="left:0;top:0;width:60%;height:45%"><path d="M14 30 q-8 14 0 28"/><path d="M6 24 q-12 20 0 40"/><path d="M58 30 q8 14 0 28"/></svg>'; } },
    music: { en: "Music box", ar: "281/360", html: function () {
      return img("music_closed", "iv-f0") + img("music_half", "iv-f1") + img("music_open", "iv-f2")
        + '<i class="iv-notes" style="left:50%;top:40%"><b>♪</b><b>♫</b><b>♩</b></i>'; } },
    radar: { en: "Parking radar", ar: "600/360", html: function () {
      return img("wall", "", "left:60%;top:0;width:40%;height:auto")
        + '<span class="iv-car" style="left:0;top:28%;width:56%">' + img("car", "", "position:relative;width:100%")
        + '<i class="iv-roof" style="left:53.3%;top:7%"></i>'
        + '<svg class="iv-sonar" viewBox="0 0 40 60" style="left:86%;top:38%;width:18%"><path d="M4 18 q10 12 0 24"/><path d="M14 10 q16 20 0 40"/></svg></span>'; } },
    night: { en: "Night light", ar: "247/360", html: function () {
      return '<i class="iv-halo" style="left:50%;top:30%"></i>' + img("night_off", "iv-day") + img("night_on", "iv-night")
        + '<i class="iv-sky" style="right:2%;top:2%"><b class="s">☀️</b><b class="m">🌙</b></i><i class="iv-fly"><b style="left:12%;top:24%"></b><b style="left:84%;top:40%"></b></i>'; } },
    flag: { en: "Flag waver", ar: "224/360", html: function () {
      return img("flag_pole", "iv-pole") + img("flag_base") + '<i class="iv-conf"><b style="left:20%"></b><b style="left:70%"></b><b style="left:45%"></b></i>'; } },
    lcd: { en: "LCD sign", ar: "264/360", html: function () {
      return img("lcd") + '<span class="iv-screen"><span class="iv-txt">HELLO! ^_^  I CAN CODE</span><i class="iv-cur"></i></span><i class="iv-heart">❤</i>'; } },
    rgb: { en: "Rainbow light", ar: "227/360", html: function () {
      return '<i class="iv-aura"></i>' + img("rgb") + '<i class="iv-tint"></i><i class="iv-orbit"><b></b><b></b><b></b></i>'; } }
  };
  function render(id, opt) {
    var d = DEF[id]; if (!d) return "";
    opt = opt || {};
    return '<span class="inv inv-' + id + (opt.broken ? " broken" : "") + (opt.still ? " still" : "") + '" style="aspect-ratio:' + d.ar + '" data-inv="' + id + '">' + d.html() + SMOKE + "</span>";
  }

  /* ---------------- 资料 ---------------- */
  var ST = { list: null, bones: 0, err: "", pend: {} };
  async function load() {
    var r = await sb.rpc("my_inventions");
    if (r.error) { ST.err = /my_inventions/.test(r.error.message || "") ? "setup" : (r.error.message || "err"); ST.list = null; return ST; }
    var d = r.data || {};
    if (!d.ok) { ST.err = d.demo ? "demo" : (d.error || ""); ST.list = null; return ST; }
    ST.err = ""; ST.list = d.items || []; ST.bones = d.bones || 0; return ST;
  }
  function broken(x) { return x.owned && x.skill && x.skill.state === "gone"; }
  function name(x) { return T(x.nm, (DEF[x.id] || {}).en || x.nm); }

  /* ---------------- 宠物页：发明商店 ---------------- */
  function shopHTML(petName) {
    if (ST.err === "demo") return "";
    if (ST.err === "setup") return '<div class="card inv-shop"><h3>🛠️ ' + T("宠物发明", "Inventions") + '</h3><div class="muted">' + T("还没开放（老师要先跑 setup_v89_inventions.sql）。", "Not available yet.") + "</div></div>";
    if (!ST.list) return "";
    var show = ST.list.filter(function (x) { return x.owned || x.hint || (x.skill && x.skill.state !== "none"); });
    if (!show.length) return "";
    var h = '<div class="card inv-shop" id="invShop"><div class="row" style="align-items:center"><h3 style="margin:0">🛠️ ' + T("宠物发明", "Inventions") + "</h3>"
      + (typeof tipI === "function" ? tipI(T("教会" + petName + "那一周的技能，再花能量，它就会做出一个会动的小作品，摆在房间里。<br>技能忘了，作品会坏掉；帮它复习就会自己修好。", "Teach " + petName + " the skill, then spend energy to build it. If the skill is forgotten the invention breaks — review to fix it.")) : "")
      + '<span class="sp"></span><span class="pill">⚡ ' + ST.bones + "</span></div><div class=\"inv-grid\">";
    show.forEach(function (x) {
      var sk = x.skill || {}, st = sk.state || "none", topic = sk.topic || (x.hint && x.hint.topic) || "", wk = sk.week || (x.hint && x.hint.week) || "";
      var status, btn = "";
      if (x.owned && st === "gone") status = '<span class="inv-st bad">⚠ ' + T("坏了：帮" + petName + "复习「" + topic + "」就会修好", "Broken — review “" + topic + "” to fix") + "</span>";
      else if (x.owned) status = '<span class="inv-st ok">✅ ' + T("在房间里（按「布置」可以搬位置）", "In your room (use Arrange to move it)") + "</span>";
      else if (st === "none") status = '<span class="inv-st lock">🔒 ' + T("先教会" + petName + " " + wk + "「" + topic + "」", "Teach " + wk + " “" + topic + "” first") + "</span>";
      else if (st === "gone") status = '<span class="inv-st lock">🔒 ' + T(petName + "把「" + topic + "」忘了，先复习", "“" + topic + "” was forgotten — review first") + "</span>";
      else { status = '<span class="inv-st">' + T("用上：", "Uses: ") + esc(wk + " " + topic) + "</span>"; btn = '<button type="button" class="btn sm inv-make"' + (ST.bones < x.price ? " disabled" : "") + ' onclick="INVENT.make(' + "'" + x.id + "'" + ',this)">🛠️ ' + T("做出来", "Build") + " · " + x.price + " ⚡</button>"; }
      h += '<div class="inv-card' + (x.owned ? " own" : "") + (st === "none" && !x.owned ? " locked" : "") + '"><div class="inv-thumb">' + render(x.id, { broken: broken(x), still: !x.owned }) + "</div>"
        + '<b class="inv-nm">' + esc(x.ic + " " + name(x)) + "</b>" + (x.owned ? "" : '<small class="muted">' + x.price + " ⚡</small>") + status + btn + "</div>";
    });
    return h + "</div></div>";
  }
  async function make(id, btn) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; }
    var r = await sb.rpc("inv_make", { p_inv: id });
    var d = r.data || {};
    if (r.error || !d.ok) { if (btn) btn.disabled = false; alertBox((r.error && friendlyDbError(r.error)) || d.error || T("没做成", "Failed")); return; }
    toast("🛠️ " + T("做出来了！已经摆在房间里", "Built! It's in your room now"));
    ST.list = null; if (typeof stuPet === "function") stuPet();
  }

  /* ---------------- 房间：摆出来、可以拖 ---------------- */
  // edit = 房间在「布置」模式：发明可以拖，按「完成，存起来」才存（commit）；取消就回到原位
  function attach(view, edit) {
    var room = view && view.querySelector(".p4b-room"); if (!room || !ST.list) return;
    if (!edit) ST.pend = {};
    var own = ST.list.filter(function (x) { return x.owned; }); if (!own.length) return;
    var old = room.querySelector(".inv-layer"); if (old) old.remove();
    var layer = document.createElement("div"); layer.className = "inv-layer" + (edit ? " edit" : "");
    layer.innerHTML = own.map(function (x) {
      var q = ST.pend[x.id] || x;
      return '<span class="inv-place" data-id="' + x.id + '" style="left:' + (q.x == null ? 50 : q.x) + "%;top:" + (q.y == null ? 75 : q.y) + '%" title="' + esc(name(x)) + (edit ? T("（拖去别的地方）", " (drag to move)") : "") + '">' + render(x.id, { broken: broken(x) }) + "</span>";
    }).join("");
    var pl = room.querySelector(".petlayer"); room.insertBefore(layer, pl || null);
    layer.querySelectorAll(".inv-place").forEach(function (el) { drag(el, layer, !!edit); scale(el); });
  }
  function scale(el) { var y = parseFloat(el.style.top) || 75; el.style.setProperty("--s", String(0.7 + Math.max(0, Math.min(1, (y - 50) / 47)) * 0.35)); el.style.zIndex = String(Math.round(y)); }
  // 拖：拉出范围有橡皮筋阻力，放手弹回范围里，落地压扁一下（SPRING 在 spring.js）
  var BX = [6, 94], BY = [52, 98];
  function clampv(v, b) { return Math.max(b[0], Math.min(b[1], v)); }
  function drag(el, layer, edit) {
    var on = false, sx, sy, ox, oy, moved = false, rx = 0, ry = 0, sp = null;
    var SP = window.SPRING;
    function put(x, y) { el.style.left = x + "%"; el.style.top = y + "%"; scale(el); }
    el.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      if (!edit) { if (SP) SP.squash(el, 0.22); return; }   // 平时点一下只会弹一下；要搬去别的地方按「布置」
      if (sp) { sp.stop(); sp = null; }
      on = true; moved = false; sx = e.clientX; sy = e.clientY; ox = parseFloat(el.style.left); oy = parseFloat(el.style.top); rx = ox; ry = oy;
      try { el.setPointerCapture(e.pointerId); } catch (x) {} el.classList.add("dragging"); e.preventDefault();
    });
    el.addEventListener("pointermove", function (e) {
      if (!on) return; var r = layer.getBoundingClientRect(); if (!r.width) return;
      var dx = (e.clientX - sx) / r.width * 100, dy = (e.clientY - sy) / r.height * 100; if (Math.abs(dx) + Math.abs(dy) > 0.6) moved = true;
      rx = ox + dx; ry = oy + dy;
      var cx = clampv(rx, BX), cy = clampv(ry, BY);
      put(cx + (SP ? SP.rubber(rx - cx, 5) : 0), cy + (SP ? SP.rubber(ry - cy, 4) : 0));
    });
    function up() {
      if (!on) return; on = false; el.classList.remove("dragging");
      if (!moved) { if (SP) SP.squash(el, 0.2); return; }
      var tx = Math.round(clampv(rx, BX) * 10) / 10, ty = Math.round(clampv(ry, BY) * 10) / 10, id = el.getAttribute("data-id");
      ST.pend[id] = { x: tx, y: ty };
      var fx = parseFloat(el.style.left), fy = parseFloat(el.style.top);
      if (SP && (Math.abs(fx - tx) > 0.1 || Math.abs(fy - ty) > 0.1)) sp = SP.animate2(fx, fy, tx, ty, put, function () { sp = null; SP.squash(el, 0.16); }, { k: 260, c: 13 });
      else { put(tx, ty); if (SP) SP.squash(el, 0.16); }
    }
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }

  // 「布置」按「完成，存起来」之后：把拖过的发明位置存进数据库
  async function commit() {
    var pend = ST.pend, ids = Object.keys(pend); ST.pend = {}; if (!ids.length) return;
    var bad = 0;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i], q = pend[id];
      var r = await sb.rpc("inv_place", { p_inv: id, p_x: q.x, p_y: q.y });
      if (r.error || !(r.data && r.data.ok)) { bad++; continue; }
      (ST.list || []).forEach(function (it) { if (it.id === id) { it.x = q.x; it.y = q.y; } });
    }
    if (bad) toast(T("有 " + bad + " 个发明的位置没存到，再试一次", bad + " invention position(s) not saved"), true);
  }

  /* ---------------- 学新动作（setup_v892_moves.sql） ---------------- */
  var MV = { list: null, err: "", stage: 0 };
  var MS = { jelly: 2000, hop: 2200, wiggle: 2400, spin: 2000, wave: 2600, roll: 1800, moon: 2800, star: 2200 };
  var MV_EN = { jelly: "Jelly bounce", hop: "Hop hop", wiggle: "Wiggle", spin: "Spin", wave: "Wave dance", roll: "Forward roll", moon: "Moonwalk", star: "Star jump" };
  async function loadMoves() {
    var r = await sb.rpc("my_moves");
    if (r.error) { MV.err = /my_moves/.test(r.error.message || "") ? "setup" : "err"; MV.list = null; return MV; }
    var d = r.data || {}; if (!d.ok) { MV.list = null; MV.err = d.error || ""; return MV; }
    MV.err = ""; MV.list = d.items || []; MV.stage = d.stage || 0; ST.bones = d.bones != null ? d.bones : ST.bones; return MV;
  }
  function movesHTML(petName) {
    if (MV.err === "setup") return '<div class="card inv-shop"><h3>💃 ' + T("学新动作", "New moves") + '</h3><div class="muted">' + T("还没开放（老师要先跑 setup_v892_moves.sql）。", "Not available yet.") + "</div></div>";
    if (!MV.list) return "";
    var h = '<div class="card inv-shop" id="mvShop"><div class="row" style="align-items:center"><h3 style="margin:0">💃 ' + T("学新动作", "New moves") + "</h3>"
      + (typeof tipI === "function" ? tipI(T("花能量教" + petName + "跳舞。学会了按「▶ 跳给我看」，它就会在房间里表演；点它的时候也会偶尔跳一下。", "Spend energy to teach " + petName + " a dance. Tap ▶ to watch it perform.")) : "")
      + '<span class="sp"></span><span class="pill">⚡ ' + ST.bones + '</span></div><div class="mv-grid">';
    MV.list.forEach(function (x) {
      var nm = T(x.nm, MV_EN[x.id] || x.nm), btn;
      if (x.learned) btn = '<button type="button" class="btn sm" onclick="INVENT.play(' + "'" + x.id + "'" + ')">▶ ' + T("跳给我看", "Perform") + "</button>";
      else if (MV.stage < x.stage) btn = '<span class="inv-st lock">🔒 ' + T("长到「" + x.stage_nm + "」才学得会", "Grows to “" + x.stage_nm + "” first") + "</span>";
      else btn = '<button type="button" class="btn ghost sm"' + (ST.bones < x.price ? " disabled" : "") + ' onclick="INVENT.learn(' + "'" + x.id + "'" + ',this)">' + T("学", "Learn") + " · " + x.price + " ⚡</button>";
      h += '<div class="mv-card' + (x.learned ? " own" : "") + (!x.learned && MV.stage < x.stage ? " locked" : "") + '"><span class="mv-ic mv-demo-' + x.id + '">' + x.ic + '</span><b>' + esc(nm) + "</b>" + btn + "</div>";
    });
    return h + "</div></div>";
  }
  async function learn(id, btn) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; }
    var r = await sb.rpc("move_learn", { p_move: id }), d = r.data || {};
    if (r.error || !d.ok) { if (btn) btn.disabled = false; alertBox((r.error && friendlyDbError(r.error)) || d.error || T("没学成", "Failed")); return; }
    toast("💃 " + T("学会了！马上跳给你看", "Learned! Watch this"));
    MV.list = null; ST.list = null; JUST = id; setTimeout(function () { JUST = ""; }, 8000);
    if (typeof stuPet === "function") await stuPet();
    setTimeout(function () { play(id); }, 900);
  }
  function play(id) {
    var room = document.querySelector("#petView .p4b-room"); if (room) room.scrollIntoView({ behavior: "smooth", block: "center" });
    var ok = window.PetRoom4B && PetRoom4B.perform(id, MS[id] || 2200);
    if (!ok) toast(T("它现在不能跳（在休息或生病）", "It can't dance right now"), true);
  }
  // 房间上面的快捷按钮：学会的动作一按就跳（刚学会的那个会闪一下）
  var JUST = "";
  function barHTML() {
    var l = (MV.list || []).filter(function (x) { return x.learned; }); if (!l.length) return "";
    return '<div class="mv-bar" role="group" aria-label="' + T("跳舞", "Dance") + '"><span class="mv-bar-t">💃</span>' + l.map(function (x) {
      return '<button type="button" class="mv-chip' + (x.id === JUST ? " new" : "") + '" onclick="INVENT.play(' + "'" + x.id + "'" + ')">' + x.ic + " " + esc(T(x.nm, MV_EN[x.id] || x.nm)) + "</button>";
    }).join("") + "</div>";
  }
  function attachBar(view) {
    var room = view && view.querySelector(".p4b-room"); if (!room) return;
    var old = view.querySelector(".mv-bar"); if (old) old.remove();
    var h = barHTML(); if (!h) return;
    room.insertAdjacentHTML("beforebegin", h);
  }
  function learned() { return (MV.list || []).filter(function (x) { return x.learned; }).map(function (x) { return x.id; }); }
  // 点宠物的时候，偶尔（三分之一）跳一个学会的动作
  function maybeDance() { var l = learned(); if (!l.length || Math.random() > 0.34) return false; var id = l[Math.floor(Math.random() * l.length)]; return !!(window.PetRoom4B && PetRoom4B.perform(id, MS[id] || 2200)); }

  /* ---------------- 样式 ---------------- */
  var CSS = [
    ".inv{position:relative;display:block;width:100%;height:auto;user-select:none;-webkit-user-select:none}",
    ".inv>*{position:absolute}.inv>.ivl{left:0;top:0;width:100%;height:100%;object-fit:contain;pointer-events:none}",
    ".inv i,.inv b{font-style:normal;font-weight:400;pointer-events:none}",
    /* 台灯 */
    "@keyframes ivGlow{0%,100%{opacity:.35;transform:translate(-50%,-50%) scale(.9)}50%{opacity:.95;transform:translate(-50%,-50%) scale(1.06)}}",
    ".inv .iv-glow{width:70%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,rgba(255,240,150,.95),rgba(255,214,90,.35) 40%,rgba(255,214,90,0) 70%);transform:translate(-50%,-50%);animation:ivGlow 2s ease-in-out infinite;z-index:2;mix-blend-mode:screen}",
    "@keyframes ivUp{0%{transform:translate(0,0);opacity:0}25%{opacity:1}100%{transform:translate(var(--dx,0),-46px);opacity:0}}",
    ".inv .iv-dust b,.inv .iv-fly b{position:absolute;width:6px;height:6px;border-radius:50%;background:#fff6b8;box-shadow:0 0 6px 2px rgba(255,236,140,.9)}",
    ".inv .iv-dust b{animation:ivUp 2.6s ease-out infinite}.inv .iv-dust b:nth-child(2){left:14px;--dx:8px;animation-delay:.9s}.inv .iv-dust b:nth-child(3){left:-12px;--dx:-6px;animation-delay:1.7s}",
    /* 门铃 */
    "@keyframes ivUpF{0%,55%,85%,100%{opacity:1}60%,80%{opacity:0}}@keyframes ivDnF{0%,55%,85%,100%{opacity:0}60%,80%{opacity:1}}",
    ".inv .iv-up{animation:ivUpF 2.2s steps(1) infinite}.inv .iv-down{opacity:0;animation:ivDnF 2.2s steps(1) infinite}",
    "@keyframes ivRing{0%,60%,100%{transform:rotate(0)}66%{transform:rotate(14deg)}72%{transform:rotate(-12deg)}78%{transform:rotate(8deg)}84%{transform:rotate(-4deg)}}",
    ".inv .iv-head{transform-origin:28% 4%;animation:ivRing 2.2s ease-in-out infinite}",
    "@keyframes ivWave{0%,60%{opacity:0;transform:scale(.7)}68%{opacity:1}95%,100%{opacity:0;transform:scale(1.25)}}",
    ".inv .iv-waves{overflow:visible}.inv .iv-waves path{fill:none;stroke:#f2b347;stroke-width:4;stroke-linecap:round;transform-box:fill-box;transform-origin:center;animation:ivWave 2.2s ease-out infinite}",
    /* 音乐盒：关 → 半开 → 全开 → 半开 → 关 */
    "@keyframes ivF0{0%,18%,92%,100%{opacity:1}24%,86%{opacity:0}}@keyframes ivF1{0%,16%{opacity:0}20%,28%{opacity:1}32%,80%{opacity:0}84%,90%{opacity:1}94%,100%{opacity:0}}@keyframes ivF2{0%,26%{opacity:0}30%,82%{opacity:1}86%,100%{opacity:0}}",
    ".inv .iv-f0{animation:ivF0 6s linear infinite}.inv .iv-f1{opacity:0;animation:ivF1 6s linear infinite}.inv .iv-f2{opacity:0;animation:ivF2 6s linear infinite}",
    "@keyframes ivNote{0%,30%{transform:translate(0,10px);opacity:0}40%{opacity:1}78%{transform:translate(var(--dx),-70px) rotate(var(--r));opacity:0}100%{opacity:0}}",
    ".inv .iv-notes b{position:absolute;font-size:clamp(14px,2.2em,26px);font-weight:800;opacity:0;text-shadow:0 1px 0 #7a5a44;animation:ivNote 6s ease-out infinite}",
    ".inv .iv-notes b:nth-child(1){color:#a57ae8;--dx:-24px;--r:-20deg}.inv .iv-notes b:nth-child(2){color:#ef7aa5;--dx:18px;--r:16deg;animation-delay:.7s}.inv .iv-notes b:nth-child(3){color:#5fb3e6;--dx:-2px;--r:6deg;animation-delay:1.4s}",
    /* 倒车雷达 */
    "@keyframes ivCar{0%,8%{transform:translate(0,0)}52%,70%{transform:translate(13%,4%)}100%{transform:translate(0,0)}}",
    ".inv .iv-car{display:block;animation:ivCar 4s ease-in-out infinite}",
    "@keyframes ivRoof{0%,40%,78%,100%{opacity:0}46%,72%{opacity:1}}",
    ".inv .iv-roof{position:absolute;width:7%;aspect-ratio:1;border-radius:50%;background:#ff5b5b;box-shadow:0 0 10px 4px rgba(255,80,80,.7);transform:translate(-50%,-50%);opacity:0;animation:ivRoof 4s steps(1) infinite}",
    "@keyframes ivSon{0%{opacity:0;transform:translateX(0)}30%{opacity:1}100%{opacity:0;transform:translateX(14px)}}",
    ".inv .iv-sonar{position:absolute;overflow:visible}.inv .iv-sonar path{fill:none;stroke:#56b6f0;stroke-width:3.5;stroke-linecap:round;animation:ivSon 1s ease-out infinite}.inv .iv-sonar path+path{animation-delay:.5s}",
    /* 小夜灯：白天 / 黑夜交替 */
    "@keyframes ivDay{0%,40%,100%{opacity:1}50%,90%{opacity:0}}@keyframes ivNight{0%,40%,100%{opacity:0}50%,90%{opacity:1}}",
    ".inv .iv-day{animation:ivDay 8s ease-in-out infinite}.inv .iv-night{opacity:0;animation:ivNight 8s ease-in-out infinite}",
    ".inv .iv-halo{width:95%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);background:radial-gradient(circle,rgba(255,236,150,.8),rgba(255,236,150,0) 65%);opacity:0;animation:ivNight 8s ease-in-out infinite}",
    ".inv .iv-sky{width:22%;aspect-ratio:1}.inv .iv-sky b{position:absolute;inset:0;font-size:clamp(12px,1.8em,24px);display:flex;align-items:center;justify-content:center}.inv .iv-sky .s{animation:ivDay 8s ease-in-out infinite}.inv .iv-sky .m{opacity:0;animation:ivNight 8s ease-in-out infinite}",
    "@keyframes ivFly{0%,100%{transform:translate(0,0)}25%{transform:translate(10px,-12px)}50%{transform:translate(20px,0)}75%{transform:translate(8px,10px)}}",
    ".inv .iv-fly{inset:0;opacity:0;animation:ivNight 8s ease-in-out infinite}.inv .iv-fly b{animation:ivFly 3s ease-in-out infinite}.inv .iv-fly b+b{animation-delay:-1.4s}",
    /* 摇旗机 */
    "@keyframes ivPole{0%,100%{transform:rotate(-24deg)}50%{transform:rotate(24deg)}}",
    ".inv .iv-pole{transform-origin:37.5% 51%;animation:ivPole 1.8s ease-in-out infinite}",
    "@keyframes ivConf{0%{transform:translateY(0) rotate(0);opacity:0}12%{opacity:1}100%{transform:translateY(120px) rotate(260deg);opacity:0}}",
    ".inv .iv-conf{inset:0}.inv .iv-conf b{position:absolute;top:2%;width:6px;height:10px;border-radius:2px;background:#7bd46d;animation:ivConf 2.8s linear infinite}.inv .iv-conf b:nth-child(2){background:#5fb3e6;animation-delay:.9s}.inv .iv-conf b:nth-child(3){background:#ef7aa5;animation-delay:1.8s}",
    /* 小招牌 */
    ".inv .iv-screen{left:11.6%;top:12.4%;width:68.5%;height:41%;transform:skewY(14.6deg);transform-origin:0 0;overflow:hidden;border-radius:3px;display:flex;align-items:center}",
    "@keyframes ivBack{0%,100%{background:rgba(190,255,160,.0)}50%{background:rgba(230,255,200,.35)}}",
    ".inv .iv-screen{animation:ivBack 2.6s ease-in-out infinite}",
    "@keyframes ivScroll{from{transform:translateX(100%)}to{transform:translateX(-100%)}}",
    ".inv .iv-txt{position:absolute;white-space:nowrap;font:800 clamp(10px,1.9em,26px)/1 ui-monospace,Menlo,Consolas,monospace;color:#23533a;letter-spacing:.06em;animation:ivScroll 5.5s linear infinite}",
    "@keyframes ivCur{0%,49%{opacity:1}50%,100%{opacity:0}}.inv .iv-cur{position:absolute;right:6%;bottom:14%;width:6%;height:16%;background:#23533a;animation:ivCur 1s steps(1) infinite}",
    "@keyframes ivHeart{0%,100%{transform:scale(1)}15%{transform:scale(1.3)}30%{transform:scale(1)}45%{transform:scale(1.2)}}",
    ".inv .iv-heart{right:-2%;top:0;color:#ef5f6a;font-size:clamp(12px,1.9em,26px);animation:ivHeart 1.4s ease-in-out infinite}",
    /* 彩虹灯 */
    "@keyframes ivRgb{0%,100%{background:#ff5e7e}17%{background:#ffa63b}33%{background:#ffe14d}50%{background:#5ed67a}67%{background:#4fa8ff}83%{background:#a16bff}}",
    ".inv .iv-tint{left:10.5%;top:1.4%;width:79%;height:44%;border-radius:50% 50% 8% 8%/62% 62% 8% 8%;mix-blend-mode:multiply;opacity:.62;animation:ivRgb 4s linear infinite}",
    ".inv .iv-aura{left:50%;top:24%;width:150%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);filter:blur(14px);opacity:.38;animation:ivRgb 4s linear infinite}",
    "@keyframes ivOrb{to{transform:rotate(360deg)}}",
    ".inv .iv-orbit{left:50%;top:24%;width:0;height:0;animation:ivOrb 4s linear infinite}.inv .iv-orbit b{position:absolute;width:9px;height:9px;border-radius:50%;margin:-4.5px;box-shadow:0 0 6px 2px rgba(255,255,255,.8)}",
    ".inv .iv-orbit b:nth-child(1){background:#ff5e7e;transform:translate(0,-60px)}.inv .iv-orbit b:nth-child(2){background:#5ed67a;transform:translate(52px,30px)}.inv .iv-orbit b:nth-child(3){background:#4fa8ff;transform:translate(-52px,30px)}",
    /* 坏掉：变灰、停住、冒烟 */
    ".inv .iv-smoke{display:none}",
    ".inv.broken>*:not(.iv-smoke){animation:none!important}.inv.broken *{animation-play-state:paused!important}",
    ".inv.broken .ivl{filter:grayscale(1) brightness(.92) opacity(.75)}.inv.broken .iv-glow,.inv.broken .iv-halo,.inv.broken .iv-aura,.inv.broken .iv-tint,.inv.broken .iv-orbit,.inv.broken .iv-dust,.inv.broken .iv-notes,.inv.broken .iv-waves,.inv.broken .iv-sonar,.inv.broken .iv-roof,.inv.broken .iv-fly,.inv.broken .iv-conf,.inv.broken .iv-heart,.inv.broken .iv-screen,.inv.broken .iv-sky{display:none}",
    ".inv.broken .iv-down,.inv.broken .iv-f1,.inv.broken .iv-f2,.inv.broken .iv-night{opacity:0!important}.inv.broken .iv-up,.inv.broken .iv-f0,.inv.broken .iv-day{opacity:1!important}",
    "@keyframes ivPuff{0%{transform:translateY(8px) scale(.5);opacity:0}30%{opacity:.85}100%{transform:translateY(-30px) scale(1.3);opacity:0}}",
    ".inv.broken .iv-smoke{display:block;left:50%;top:4%;width:30%;height:30%}.inv.broken .iv-smoke b{position:absolute;left:30%;width:40%;aspect-ratio:1;border-radius:50%;background:#bdb6c4;animation:ivPuff 2.4s ease-out infinite!important;animation-play-state:running!important}.inv.broken .iv-smoke b:nth-child(2){left:5%;animation-delay:.8s!important}.inv.broken .iv-smoke b:nth-child(3){left:55%;animation-delay:1.6s!important}",
    ".inv.still *{animation-play-state:paused!important}",
    "@media (prefers-reduced-motion:reduce){.inv *{animation:none!important}.inv .iv-down,.inv .iv-f1,.inv .iv-night,.inv .iv-halo,.inv .iv-fly,.inv .iv-sky .m{opacity:0}}",
    /* 房间 */
    ".inv-layer{position:absolute;inset:0;z-index:3;pointer-events:none}",
    ".inv-place{position:absolute;width:13%;transform:translate(-50%,-100%) scale(calc(var(--s,1)*var(--sqx,1)),calc(var(--s,1)*var(--sqy,1)));transform-origin:50% 100%;pointer-events:auto;cursor:pointer;filter:drop-shadow(0 3px 2px rgba(90,60,30,.18))}",
    ".inv-layer.edit .inv-place{cursor:grab;touch-action:none;outline:2px dashed rgba(106,90,200,.55);outline-offset:4px;border-radius:10px}",
    ".inv-place.dragging{cursor:grabbing;filter:drop-shadow(0 14px 10px rgba(90,60,30,.32));--sqx:1.06;--sqy:1.06}",
    
    /* 商店 */
    ".inv-shop h3{font-size:17px}.inv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:10px}",
    ".inv-card{border:1px solid var(--line,#e6e1f2);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:4px;background:var(--card,#fff)}",
    ".inv-card.locked .inv-thumb{opacity:.55}.inv-thumb{background:linear-gradient(#fdf8f1,#f4e9db);border-radius:10px;display:flex;justify-content:center;align-items:flex-end;height:132px;overflow:hidden}",
    ".inv-thumb .inv{height:118px;width:auto;margin-bottom:6px}.inv-thumb .inv.inv-radar{height:auto;width:96%}",
    ".inv-nm{font-size:14px}.inv-st{font-size:12px;color:var(--mute,#7a7396);line-height:1.4}.inv-st.ok{color:#2e8a4f}.inv-st.bad{color:#a86200;font-weight:700}.inv-st.lock{color:var(--mute,#7a7396)}",
    ".inv-make{margin-top:4px}",
    "html[data-theme=dark] .inv-thumb{background:linear-gradient(#2c2a3a,#24222f)}",
    /* 学新动作：卡片 */
    ".mv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:10px;margin-top:10px}",
    ".mv-card{border:1px solid var(--line,#e6e1f2);border-radius:14px;padding:10px;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;background:var(--card,#fff)}",
    ".mv-card.own{border-color:#b9e3c6;background:linear-gradient(#fff,#f2fbf5)}.mv-card.locked{opacity:.6}.mv-card b{font-size:14px}",
    ".mv-ic{font-size:30px;display:inline-block;transform-origin:50% 100%}.mv-card:hover .mv-ic{animation:mvJelly .9s ease-in-out}",
    "html[data-theme=dark] .mv-card.own{background:linear-gradient(#24302a,#1f2a24)}",
    ".mv-bar{display:flex;gap:8px;align-items:center;overflow-x:auto;padding:2px 2px 10px;scrollbar-width:none}.mv-bar::-webkit-scrollbar{display:none}",
    ".mv-bar-t{font-size:20px;flex:none}.mv-chip{flex:none;border:1px solid var(--line,#e6e1f2);background:var(--card,#fff);border-radius:999px;padding:7px 14px;font-weight:800;font-size:14px;cursor:pointer;color:inherit;box-shadow:0 2px 6px rgba(60,40,120,.08)}",
    "@keyframes mvNew{0%,100%{box-shadow:0 0 0 0 rgba(255,184,0,.55)}50%{box-shadow:0 0 0 8px rgba(255,184,0,0)}}.mv-chip.new{border-color:#f5b400;background:#fff6d6;animation:mvNew 1.2s ease-out 4}",
    "html[data-theme=dark] .mv-chip.new{background:#4a3a0e}",
    /* 宠物：点一下压扁回弹（--sqx/--sqy 由 spring.js 控制） */
    ".petpg .p4b-room .p5-sprite{transform:scale(var(--p91-fit,1)) scale(var(--sqx,1),var(--sqy,1));transform-origin:50% 100%}",
    /* 学新动作：宠物在房间里表演 */
    "@keyframes mvJelly{0%,100%{transform:scale(var(--p91-fit,1)) scale(1,1)}12%{transform:scale(var(--p91-fit,1)) scale(1.25,.75)}24%{transform:scale(var(--p91-fit,1)) scale(.8,1.22)}36%{transform:scale(var(--p91-fit,1)) scale(1.15,.88)}48%{transform:scale(var(--p91-fit,1)) scale(.92,1.08)}60%{transform:scale(var(--p91-fit,1)) scale(1.05,.96)}72%{transform:scale(var(--p91-fit,1)) scale(.98,1.02)}}",
    "@keyframes mvHop{0%,100%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1,1)}8%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.18,.82)}18%{transform:scale(var(--p91-fit,1)) translateY(-34%) scale(.9,1.12)}28%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.2,.8)}36%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.1,.9)}46%{transform:scale(var(--p91-fit,1)) translateY(-30%) scale(.9,1.12)}56%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.2,.8)}64%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.1,.9)}76%{transform:scale(var(--p91-fit,1)) translateY(-38%) scale(.88,1.14)}88%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.22,.78)}94%{transform:scale(var(--p91-fit,1)) scale(.96,1.04)}}",
    "@keyframes mvWiggle{0%,100%{transform:scale(var(--p91-fit,1)) rotate(0)}10%,30%,50%,70%{transform:scale(var(--p91-fit,1)) rotate(-13deg) translateX(-4%)}20%,40%,60%,80%{transform:scale(var(--p91-fit,1)) rotate(13deg) translateX(4%)}90%{transform:scale(var(--p91-fit,1)) rotate(-4deg)}}",
    "@keyframes mvSpin{0%{transform:scale(var(--p91-fit,1)) scaleX(1) translateY(0)}15%{transform:scale(var(--p91-fit,1)) scaleX(.2) translateY(-10%)}30%{transform:scale(var(--p91-fit,1)) scaleX(-1) translateY(-16%)}45%{transform:scale(var(--p91-fit,1)) scaleX(-.2) translateY(-10%)}60%{transform:scale(var(--p91-fit,1)) scaleX(1) translateY(0)}70%{transform:scale(var(--p91-fit,1)) scale(1.15,.85)}80%{transform:scale(var(--p91-fit,1)) scale(.95,1.06)}100%{transform:scale(var(--p91-fit,1)) scale(1)}}",
    "@keyframes mvWave{0%,100%{transform:scale(var(--p91-fit,1)) skewX(0) translateY(0)}12%{transform:scale(var(--p91-fit,1)) skewX(14deg) translateY(-4%)}25%{transform:scale(var(--p91-fit,1)) skewX(-14deg) translateY(0)}37%{transform:scale(var(--p91-fit,1)) skewX(14deg) translateY(-4%)}50%{transform:scale(var(--p91-fit,1)) skewX(-14deg) translateY(0)}62%{transform:scale(var(--p91-fit,1)) skewX(14deg) translateY(-4%)}75%{transform:scale(var(--p91-fit,1)) skewX(-14deg) translateY(0)}87%{transform:scale(var(--p91-fit,1)) skewX(6deg)}}",
    "@keyframes mvRoll{0%{transform:scale(var(--p91-fit,1)) translateY(0) rotate(0) scale(1)}12%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.15,.85)}50%{transform:scale(var(--p91-fit,1)) translateY(-42%) rotate(180deg) scale(.9)}82%{transform:scale(var(--p91-fit,1)) translateY(0) rotate(360deg) scale(1)}90%{transform:scale(var(--p91-fit,1)) scale(1.18,.82) rotate(360deg)}100%{transform:scale(var(--p91-fit,1)) scale(1) rotate(360deg)}}",
    "@keyframes mvMoon{0%,100%{transform:scale(var(--p91-fit,1)) translateX(0) translateY(0)}10%,30%,50%,70%{transform:scale(var(--p91-fit,1)) translateY(-4%)}20%{transform:scale(var(--p91-fit,1)) translateX(-14%)}40%{transform:scale(var(--p91-fit,1)) translateX(-28%)}60%{transform:scale(var(--p91-fit,1)) translateX(-14%)}80%{transform:scale(var(--p91-fit,1)) translateX(-4%)}}",
    "@keyframes mvStar{0%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1)}15%{transform:scale(var(--p91-fit,1)) translateY(0) scale(1.25,.75)}45%{transform:scale(var(--p91-fit,1)) translateY(-60%) rotate(-360deg) scale(1.08)}70%{transform:scale(var(--p91-fit,1)) translateY(0) rotate(-360deg) scale(1.28,.72)}80%{transform:scale(var(--p91-fit,1)) rotate(-360deg) scale(.9,1.1)}90%{transform:scale(var(--p91-fit,1)) rotate(-360deg) scale(1.05,.95)}100%{transform:scale(var(--p91-fit,1)) rotate(-360deg) scale(1)}}",
    ".p892-move .p5-sprite{transform-origin:50% 100%}",
    "#petEl.p892-move[data-move=jelly] .p5-sprite,.petpg #petEl.p892-move[data-move=jelly] .p5-sprite{animation:mvJelly 2s ease-in-out!important}",
    "#petEl.p892-move[data-move=hop] .p5-sprite,.petpg #petEl.p892-move[data-move=hop] .p5-sprite{animation:mvHop 2.2s cubic-bezier(.3,.6,.4,1)!important}",
    "#petEl.p892-move[data-move=wiggle] .p5-sprite,.petpg #petEl.p892-move[data-move=wiggle] .p5-sprite{animation:mvWiggle 2.4s ease-in-out!important}",
    "#petEl.p892-move[data-move=spin] .p5-sprite,.petpg #petEl.p892-move[data-move=spin] .p5-sprite{animation:mvSpin 1s ease-in-out 2!important}",
    "#petEl.p892-move[data-move=wave] .p5-sprite,.petpg #petEl.p892-move[data-move=wave] .p5-sprite{animation:mvWave 2.6s ease-in-out!important}",
    "#petEl.p892-move[data-move=roll] .p5-sprite,.petpg #petEl.p892-move[data-move=roll] .p5-sprite{transform-origin:50% 60%;animation:mvRoll 1.8s cubic-bezier(.4,.1,.4,1)!important}",
    "#petEl.p892-move[data-move=moon] .p5-sprite,.petpg #petEl.p892-move[data-move=moon] .p5-sprite{animation:mvMoon 2.8s linear!important}",
    "#petEl.p892-move[data-move=star] .p5-sprite,.petpg #petEl.p892-move[data-move=star] .p5-sprite{animation:mvStar 2.2s cubic-bezier(.3,.6,.4,1)!important}",
    "@keyframes mvSpark{0%{opacity:0;transform:translate(-50%,0) scale(.4)}30%{opacity:1}100%{opacity:0;transform:translate(-50%,-140%) scale(1.4)}}",
    ".p892-move[data-move=star]::after,.p892-move[data-move=hop]::after,.p892-move[data-move=jelly]::after{content:'✨';position:absolute;left:50%;top:0;font-size:28px;pointer-events:none;animation:mvSpark 1.1s ease-out 3}",
    "@media (prefers-reduced-motion:reduce){.p892-move .p5-sprite{animation:none!important}}"
  ].join("\n");
  function css() { if (document.getElementById("invCss")) return; var s = document.createElement("style"); s.id = "invCss"; s.textContent = CSS; document.head.appendChild(s); }
  if (typeof document !== "undefined") css();
  window.INVENT = { DEF: DEF, render: render, load: load, shopHTML: shopHTML, make: make, attach: attach, commit: commit, state: ST, css: css,
    moves: MV, loadMoves: loadMoves, movesHTML: movesHTML, learn: learn, play: play, maybeDance: maybeDance, MS: MS, attachBar: attachBar };
})();
