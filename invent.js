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
  function drag(el, layer, edit) {
    var on = false, sx, sy, ox, oy, moved = false;
    el.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      if (!edit) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); return; }   // 平时点一下只会跳一下；要搬去别的地方按「布置」
      on = true; moved = false; sx = e.clientX; sy = e.clientY; ox = parseFloat(el.style.left); oy = parseFloat(el.style.top);
      try { el.setPointerCapture(e.pointerId); } catch (x) {} el.classList.add("dragging"); e.preventDefault();
    });
    el.addEventListener("pointermove", function (e) {
      if (!on) return; var r = layer.getBoundingClientRect();
      var dx = (e.clientX - sx) / r.width * 100, dy = (e.clientY - sy) / r.height * 100; if (Math.abs(dx) + Math.abs(dy) > 0.6) moved = true;
      el.style.left = Math.max(6, Math.min(94, ox + dx)) + "%"; el.style.top = Math.max(52, Math.min(98, oy + dy)) + "%"; scale(el);
    });
    function up() {
      if (!on) return; on = false; el.classList.remove("dragging");
      if (!moved) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); return; }
      var x = Math.round(parseFloat(el.style.left) * 10) / 10, y = Math.round(parseFloat(el.style.top) * 10) / 10, id = el.getAttribute("data-id");
      ST.pend[id] = { x: x, y: y };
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
    ".inv-place{position:absolute;width:13%;transform:translate(-50%,-100%) scale(var(--s,1));transform-origin:50% 100%;pointer-events:auto;cursor:pointer;filter:drop-shadow(0 3px 2px rgba(90,60,30,.18))}",
    ".inv-layer.edit .inv-place{cursor:grab;touch-action:none;outline:2px dashed rgba(106,90,200,.55);outline-offset:4px;border-radius:10px}",
    ".inv-place.dragging{cursor:grabbing;filter:drop-shadow(0 10px 8px rgba(90,60,30,.3))}",
    "@keyframes ivPop{0%{transform:translate(-50%,-100%) scale(var(--s,1))}40%{transform:translate(-50%,-108%) scale(calc(var(--s,1)*1.08))}100%{transform:translate(-50%,-100%) scale(var(--s,1))}}.inv-place.pop{animation:ivPop .4s ease-out}",
    /* 商店 */
    ".inv-shop h3{font-size:17px}.inv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:10px}",
    ".inv-card{border:1px solid var(--line,#e6e1f2);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:4px;background:var(--card,#fff)}",
    ".inv-card.locked .inv-thumb{opacity:.55}.inv-thumb{background:linear-gradient(#fdf8f1,#f4e9db);border-radius:10px;display:flex;justify-content:center;align-items:flex-end;height:132px;overflow:hidden}",
    ".inv-thumb .inv{height:118px;width:auto;margin-bottom:6px}.inv-thumb .inv.inv-radar{height:auto;width:96%}",
    ".inv-nm{font-size:14px}.inv-st{font-size:12px;color:var(--mute,#7a7396);line-height:1.4}.inv-st.ok{color:#2e8a4f}.inv-st.bad{color:#a86200;font-weight:700}.inv-st.lock{color:var(--mute,#7a7396)}",
    ".inv-make{margin-top:4px}",
    "html[data-theme=dark] .inv-thumb{background:linear-gradient(#2c2a3a,#24222f)}"
  ].join("\n");
  function css() { if (document.getElementById("invCss")) return; var s = document.createElement("style"); s.id = "invCss"; s.textContent = CSS; document.head.appendChild(s); }
  if (typeof document !== "undefined") css();
  window.INVENT = { DEF: DEF, render: render, load: load, shopHTML: shopHTML, make: make, attach: attach, commit: commit, state: ST, css: css };
})();
