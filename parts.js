/* 自动工程实作课 · 🧩 零件碎片 + 📖 零件图鉴（setup3l.sql）
   活动掉碎片（扭蛋动画）→ 集满合成零件卡 → 集满一套送专属家具；重复 3 片换 1 片；好友可以送碎片（不能交换） */

var PARTS = { defs: null, by: {}, view: null, busy: false };
var RARE = [null, { zh: "普通", en: "Common", c: "#22d3ee" }, { zh: "稀有", en: "Rare", c: "#a78bfa" }, { zh: "传说", en: "Legendary", c: "#fbbf24" }];
var PART_SETS = [["L1", "L1 基础套装", "L1 Starter Set", "s_neon"], ["L2", "L2 传感器套装", "L2 Sensor Set", "s_radar"], ["L3", "L3 工程师套装", "L3 Engineer Set", "s_bench"], ["L4", "L4 联网套装", "L4 Network Set", "s_router"], ["L5", "L5 物联网套装", "L5 IoT Set", "s_panel"]];
var PART_SRC = { daily: ["📝 每日 3 题全对", "Daily 3 all correct"], det: ["🕵️ 侦探过关", "Detective solved"], wire: ["🔌 接线过关", "Wiring passed"], boss: ["⚔️ 打赢 Boss", "Boss defeated"], check: ["✅ 作品验收", "Project checked"], game: ["🎮 小游戏 Boss", "Mini-game Boss"], teacher: ["👩‍🏫 老师送的", "From teacher"], recycle: ["♻️ 3 换 1", "Recycled"], gift: ["🎁 好友送的", "Gift from a friend"], test: ["🧪 测试", "Test"] };
function pT(zh, en) { return (typeof LANG !== "undefined" && LANG === "en") ? en : zh; }
function partNeed(r) { return r === 3 ? 12 : r === 2 ? 8 : 5; }
function partName(d) { return d ? pT(d.nm, d.en) : "?"; }
async function partsDefs() {
  if (PARTS.defs) return PARTS.defs;
  var r = await sb.rpc("parts_defs");
  if (r.error || !r.data) return [];
  PARTS.defs = r.data; PARTS.by = {}; PARTS.defs.forEach(function (d) { PARTS.by[d.id] = d; });
  return PARTS.defs;
}

/* ---------- 样式 ---------- */
(function () {
  var css = ""
    // 扭蛋
    + ".gacha{position:fixed;inset:0;z-index:9500;background:radial-gradient(circle at 50% 45%,rgba(14,30,58,.92),rgba(2,6,16,.97));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#e8f2ff;animation:fade .25s both;overflow:hidden}"
    + ".gacha:before{content:'';position:absolute;inset:0;background-image:linear-gradient(rgba(34,211,238,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(34,211,238,.07) 1px,transparent 1px);background-size:28px 28px;pointer-events:none}"
    + ".gc-top{font-family:var(--mono);font-size:12px;letter-spacing:3px;color:#22d3ee;position:relative}"
    + ".gc-stage{position:relative;width:240px;height:240px;display:grid;place-items:center}"
    + ".gc-ball{position:absolute;width:150px;height:150px;border-radius:50%;cursor:pointer;filter:drop-shadow(0 0 22px var(--rc));animation:gcShake .5s ease-in-out infinite}"
    + ".gc-ball .h1,.gc-ball .h2{position:absolute;left:0;width:150px;height:75px;overflow:hidden}.gc-ball .h1{top:0;border-radius:75px 75px 0 0;background:linear-gradient(160deg,#fff,var(--rc));transition:transform .5s cubic-bezier(.3,1.6,.5,1)}"
    + ".gc-ball .h2{bottom:0;border-radius:0 0 75px 75px;background:linear-gradient(180deg,#1e293b,#0f172a);transition:transform .5s cubic-bezier(.3,1.6,.5,1)}"
    + ".gc-ball .band{position:absolute;left:-4px;right:-4px;top:69px;height:12px;border-radius:6px;background:#0b1220;box-shadow:0 0 0 2px var(--rc)}.gc-ball .btn0{position:absolute;left:57px;top:57px;width:36px;height:36px;border-radius:50%;background:#0b1220;box-shadow:0 0 0 4px var(--rc),0 0 16px var(--rc)}"
    + ".gc-ball.open{animation:none}.gc-ball.open .h1{transform:translateY(-90px) rotate(-25deg);opacity:.25}.gc-ball.open .h2{transform:translateY(90px) rotate(12deg);opacity:.25}.gc-ball .h1,.gc-ball .h2{transition:transform .5s cubic-bezier(.3,1.6,.5,1),opacity .6s .2s}.gc-ball.open .band,.gc-ball.open .btn0{opacity:0;transition:opacity .2s}"
    + "@keyframes gcShake{0%,100%{transform:rotate(0)}20%{transform:rotate(-12deg)}40%{transform:rotate(10deg)}60%{transform:rotate(-6deg)}80%{transform:rotate(4deg)}}"
    + ".gc-burst{position:absolute;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,var(--rc) 0%,transparent 65%);opacity:0;transform:scale(.2)}.gc-burst.go{animation:gcBurst .9s ease-out both}"
    + "@keyframes gcBurst{0%{opacity:.95;transform:scale(.2)}100%{opacity:0;transform:scale(1.6)}}"
    + ".gc-rays{position:absolute;width:320px;height:320px;opacity:0;background:repeating-conic-gradient(from 0deg,rgba(251,191,36,.35) 0 10deg,transparent 10deg 30deg);border-radius:50%;-webkit-mask:radial-gradient(circle,#000 30%,transparent 70%);mask:radial-gradient(circle,#000 30%,transparent 70%)}.gc-rays.go{opacity:1;animation:gcSpin 6s linear infinite}"
    + "@keyframes gcSpin{to{transform:rotate(360deg)}}"
    + ".gc-card{position:relative;width:190px;padding:18px 14px 14px;border-radius:22px;text-align:center;background:linear-gradient(160deg,#111c33,#0b1220);border:2px solid var(--rc);box-shadow:0 0 30px var(--rc),inset 0 0 30px rgba(255,255,255,.04);opacity:0;transform:scale(.4) translateY(30px)}"
    + ".gc-card.go{animation:gcCard .55s .25s cubic-bezier(.2,1.5,.4,1) both}@keyframes gcCard{to{opacity:1;transform:none}}"
    + ".gc-card .ic{font-size:64px;line-height:1.1;display:block;filter:drop-shadow(0 0 12px var(--rc))}.gc-card b{display:block;font-size:19px;margin-top:6px}"
    + ".gc-card .rr{display:inline-block;margin-top:6px;font-size:12px;font-weight:900;letter-spacing:2px;color:#0b1220;background:var(--rc);border-radius:999px;padding:2px 10px}"
    + ".gc-card small{display:block;margin-top:8px;color:#b4c6e0;font-size:12.5px}.gc-card .gbar{height:8px;border-radius:5px;background:rgba(255,255,255,.12);margin-top:8px;overflow:hidden}.gc-card .gbar i{display:block;height:100%;background:var(--rc)}"
    + ".gc-ready{margin-top:8px;font-weight:900;color:#fbbf24;animation:ftpulse 1.2s ease-in-out infinite}"
    + ".gc-src{position:relative;font-size:13px;color:#8ea3c2}.gc-tip{position:relative;font-size:13px;color:#b4c6e0}"
    + ".gc-acts{position:relative;display:flex;gap:10px}.gc-acts button{border:1px solid rgba(34,211,238,.5);background:rgba(34,211,238,.12);color:#e8f2ff;border-radius:14px;padding:10px 18px;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit}.gc-acts button.main{background:#22d3ee;color:#04121c;border-color:#22d3ee}"
    + "@media (prefers-reduced-motion:reduce){.gc-ball,.gc-rays.go,.gc-burst.go,.gc-card.go{animation:none!important;opacity:1;transform:none}}"
    // 图鉴
    + ".pset{margin-top:12px}.pset-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.pset-hd h3{margin:0}"
    + ".pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px;margin-top:10px}"
    + ".pcard{position:relative;border-radius:16px;padding:10px 8px 9px;text-align:center;cursor:pointer;font-family:inherit;color:var(--ink);background:var(--panel2);border:2px solid var(--line);overflow:hidden;transition:transform .12s}"
    + ".pcard:hover{transform:translateY(-2px)}.pcard .ic{font-size:34px;line-height:1.2;display:block}.pcard b{display:block;font-size:13px;margin-top:3px;line-height:1.25}"
    + ".pcard small{display:block;font-size:11.5px;color:var(--ink3);margin-top:3px}.pcard .pbar2{height:6px;border-radius:4px;background:var(--line2);margin-top:6px;overflow:hidden}.pcard .pbar2 i{display:block;height:100%;background:var(--rc)}"
    + ".pcard .rdot{position:absolute;top:6px;left:7px;width:8px;height:8px;border-radius:50%;background:var(--rc);box-shadow:0 0 6px var(--rc)}"
    + ".pcard .dup{position:absolute;top:5px;right:6px;font-size:11px;font-weight:900;color:var(--accent)}"
    + ".pcard.lock{cursor:default;opacity:.6}.pcard.lock .ic{filter:grayscale(1) brightness(.2)}.pcard.lock:hover{transform:none}"
    + ".pcard.col .ic{filter:grayscale(.85);opacity:.7}"
    + ".pcard.ready{border-color:var(--rc);box-shadow:0 0 14px var(--rc);animation:ftpulse 1.4s ease-in-out infinite}.pcard.ready .ic{filter:none;opacity:1}"
    + ".pcard.made{border-color:var(--rc);background:linear-gradient(160deg,var(--panel),var(--panel2))}"
    + ".pcard.made:after{content:'';position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.35) 45%,transparent 60%);background-size:250% 100%;animation:pholo 3.5s linear infinite;pointer-events:none}"
    + "@keyframes pholo{0%{background-position:150% 0}100%{background-position:-100% 0}}"
    + ".pbig{text-align:center;padding:16px 12px;border-radius:20px;border:2px solid var(--rc);background:linear-gradient(160deg,var(--panel),var(--panel2));box-shadow:0 0 22px var(--rc)}"
    + ".pbig{clear:both;margin-top:44px}.pbig .ic{font-size:60px;display:block}.pbig h2{margin:6px 0 0;text-align:center;float:none}.pbig .en{color:var(--ink3);font-size:13px}"
    + ".pinfo{margin-top:12px;display:flex;flex-direction:column;gap:8px}.pinfo div{background:var(--panel2);border:1px solid var(--line2);border-radius:12px;padding:9px 11px;font-size:14px}.pinfo b{display:block;font-size:12px;color:var(--ink3);margin-bottom:2px}"
    + ".pchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.pchip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--rc);border-radius:999px;padding:2px 9px;font-size:13px;font-weight:800;background:var(--panel)}"
    + "@media (prefers-reduced-motion:reduce){.pcard.ready,.pcard.made:after{animation:none}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ---------- 套装家具（games.js 房间会来 SOC_RM 找） ---------- */
(function () {
  window.SOC_RM = window.SOC_RM || {};
  SOC_RM.s_neon = function () {
    return '<g transform="translate(320 40)"><rect width="160" height="80" rx="14" fill="#0b1220" stroke="#22d3ee" stroke-width="4" filter="url(#nglow)"/><text x="80" y="50" text-anchor="middle" font-size="26" font-weight="900" fill="#f472b6" font-family="sans-serif" filter="url(#nglow)">IoT ⚡</text><path d="M16 66 h128" stroke="#a3e635" stroke-width="3" stroke-dasharray="6 6" filter="url(#nglow)"/><path d="M40 0 L36 -18 M120 0 L124 -18" stroke="#6D4C41" stroke-width="2"/></g>';
  };
  SOC_RM.s_panel = function () {
    var g = "", i;
    for (i = 0; i < 6; i++) g += '<rect x="' + (14 + (i % 3) * 46) + '" y="' + (40 + Math.floor(i / 3) * 34) + '" width="38" height="26" rx="5" fill="' + ["#164e63", "#1e3a8a", "#14532d", "#4c1d95", "#7c2d12", "#164e63"][i] + '" stroke="#22d3ee" stroke-width="1.5"/><circle class="rm-blink" style="animation-delay:' + (-i * 0.4) + 's" cx="' + (26 + (i % 3) * 46) + '" cy="' + (53 + Math.floor(i / 3) * 34) + '" r="4" fill="' + ["#7CFFB2", "#facc15", "#7CFFB2", "#f472b6", "#fb923c", "#7CFFB2"][i] + '"/>';
    return '<g transform="translate(322 30)"><rect width="156" height="118" rx="10" fill="#0f172a" stroke="#64748b" stroke-width="4"/><rect x="8" y="8" width="140" height="22" rx="4" fill="#082f49"/><text x="78" y="24" text-anchor="middle" font-size="12" font-weight="900" fill="#22d3ee" font-family="monospace">HOME CONTROL</text>' + g + "</g>";
  };
  SOC_RM.s_radar = function () {
    return '<ellipse cx="640" cy="306" rx="60" ry="8" fill="#000" opacity=".12"/><g transform="translate(640 306)"><path d="M-40 0 L-26 -60 H26 L40 0 Z" fill="#475569"/><rect x="-6" y="-112" width="12" height="54" fill="#64748b"/><g transform="translate(0 -118)"><path d="M-46 -6 Q0 -60 46 -6 Q0 -22 -46 -6 Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="3"/><path d="M0 -18 V-46" stroke="#94a3b8" stroke-width="3"/><circle class="rm-blink" cy="-48" r="5" fill="#f43f5e"/></g><circle cx="-14" cy="-30" r="5" fill="#22d3ee" class="rm-blink"/><circle cx="2" cy="-30" r="5" fill="#a3e635" class="rm-blink" style="animation-delay:-.5s"/><circle cx="18" cy="-30" r="5" fill="#facc15" class="rm-blink" style="animation-delay:-1s"/></g>';
  };
  SOC_RM.s_bench = function () {
    return '<ellipse cx="610" cy="306" rx="96" ry="9" fill="#000" opacity=".12"/><g transform="translate(520 220)"><rect width="180" height="14" rx="3" fill="#8D6E63"/><rect x="8" y="14" width="10" height="72" fill="#6D4C41"/><rect x="162" y="14" width="10" height="72" fill="#6D4C41"/><rect x="18" y="56" width="144" height="8" fill="#795548"/>'
      + '<rect x="14" y="-30" width="60" height="30" rx="4" fill="#00979D"/><rect x="20" y="-24" width="16" height="10" fill="#B0BEC5"/><circle cx="62" cy="-20" r="3" fill="#7CFFB2" class="rm-blink"/>'
      + '<rect x="96" y="-34" width="34" height="34" rx="4" fill="#facc15" stroke="#a16207" stroke-width="2"/><rect x="101" y="-28" width="24" height="12" rx="2" fill="#1f2937"/><text x="113" y="-19" text-anchor="middle" font-size="8" font-weight="900" fill="#7CFFB2" font-family="monospace">5.0V</text>'
      + '<path d="M146 -2 L172 -26" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/><path d="M172 -26 l6 -6" stroke="#cbd5e1" stroke-width="3"/><rect x="138" y="-6" width="24" height="6" rx="2" fill="#475569"/></g>';
  };
  SOC_RM.s_router = function () {
    return '<ellipse cx="640" cy="306" rx="56" ry="7" fill="#000" opacity=".12"/><g transform="translate(640 300)"><rect x="-44" y="-26" width="88" height="26" rx="8" fill="#1e293b" stroke="#22d3ee" stroke-width="2"/><path d="M-30 -26 L-38 -76 M30 -26 L38 -76" stroke="#334155" stroke-width="6" stroke-linecap="round"/>'
      + '<circle class="rm-blink" cx="-26" cy="-13" r="3.5" fill="#7CFFB2"/><circle class="rm-blink" style="animation-delay:-.3s" cx="-14" cy="-13" r="3.5" fill="#7CFFB2"/><circle class="rm-blink" style="animation-delay:-.6s" cx="-2" cy="-13" r="3.5" fill="#facc15"/>'
      + '<g fill="none" stroke="#22d3ee" stroke-width="4" stroke-linecap="round" filter="url(#nglow)"><path class="rm-blink" d="M-12 -92 Q0 -102 12 -92"/><path class="rm-blink" style="animation-delay:-.4s" d="M-24 -104 Q0 -122 24 -104"/><path class="rm-blink" style="animation-delay:-.8s" d="M-36 -116 Q0 -142 36 -116"/></g></g>';
  };
})();

/* =====================================================================
   🎰 扭蛋动画：有新碎片就一颗一颗开
   ===================================================================== */
async function partsCheck() {
  if (!ME || ME.role !== "student" || PARTS.busy || document.querySelector(".gacha")) return;
  var r = await sb.rpc("part_unseen");
  if (r.error || !r.data) return;
  partSetDot(r.data.length);
  if (r.data.length) { await partsDefs(); partGacha(r.data); }
}
function partSetDot(n) { var d = document.getElementById("partDot"); if (!d) return; d.textContent = n > 9 ? "9+" : String(n); d.style.display = n > 0 ? "" : "none"; }
function partGacha(list) {
  PARTS.busy = true;
  var i = 0, ov = document.createElement("div"), have = {};
  ov.className = "gacha";
  document.body.appendChild(ov);
  // 拿最新的数量（显示「x / 需要」）
  var vp = sb.rpc("part_view").then(function (r) { if (!r.error && r.data && r.data.ok) { PARTS.view = r.data; have = r.data.have || {}; } });
  function done() {
    sb.rpc("part_seen", { p_ids: list.map(function (x) { return x.id; }) }).then(function () {});
    ov.remove(); PARTS.busy = false; partSetDot(0);
    if (location.hash === "#/s/parts") stuParts(true);
  }
  function show() {
    var dr = list[i], d = PARTS.by[dr.part] || { ic: "❔", nm: dr.part, en: dr.part, r: dr.rare }, rc = RARE[dr.rare] || RARE[1];
    var src = PART_SRC[dr.src] || ["", ""];
    ov.style.setProperty("--rc", rc.c);
    ov.innerHTML = '<div class="gc-top">PART DROP · ' + (i + 1) + " / " + list.length + '</div><div class="gc-src">' + esc(pT(src[0], src[1])) + "</div>"
      + '<div class="gc-stage"><div class="gc-rays"></div><div class="gc-burst"></div><div class="gc-ball"><div class="h1"></div><div class="h2"></div><div class="band"></div><div class="btn0"></div></div><div class="gc-card"></div></div>'
      + '<div class="gc-tip">' + pT("点一下打开 👆", "Tap to open 👆") + '</div><div class="gc-acts"></div>';
    var ball = ov.querySelector(".gc-ball"), opened = false;
    function open() {
      if (opened) return; opened = true;
      vp.then(function () {
        var h = have[dr.part] || { n: 0 }, need = partNeed(d.r), ready = !h.card && h.n >= need;
        ball.classList.add("open"); ov.querySelector(".gc-burst").classList.add("go");
        if (dr.rare === 3) ov.querySelector(".gc-rays").classList.add("go");
        var card = ov.querySelector(".gc-card");
        card.innerHTML = '<span class="ic">' + d.ic + "</span><b>" + esc(partName(d)) + '</b><span class="rr">' + esc(pT(rc.zh, rc.en)) + "</span>"
          + (h.card ? "<small>" + pT("已经有这张卡了 · 重复 ", "Already have this card · spares ") + h.n + "</small>"
             : '<div class="gbar"><i style="width:' + Math.min(100, Math.round(h.n / need * 100)) + '%"></i></div><small>' + pT("碎片 ", "Pieces ") + h.n + " / " + need + "</small>" + (ready ? '<div class="gc-ready">✨ ' + pT("可以合成了！", "Ready to build!") + "</div>" : ""));
        card.classList.add("go");
        ov.querySelector(".gc-tip").textContent = dr.rare === 3 ? pT("🌟 传说零件！！", "🌟 LEGENDARY!!") : dr.rare === 2 ? pT("💎 稀有零件！", "💎 Rare part!") : "";
        var acts = ov.querySelector(".gc-acts"), last = i === list.length - 1;
        acts.innerHTML = (last ? "" : '<button id="gcAll">' + pT("全部跳过", "Skip all") + "</button>") + '<button class="main" id="gcNext">' + (last ? pT("好！", "Nice!") : pT("下一颗 ›", "Next ›")) + "</button>";
        if (navigator.vibrate) try { navigator.vibrate(dr.rare >= 2 ? [40, 40, 80] : 30); } catch (e) {}
        acts.querySelector("#gcNext").onclick = function () { if (last) done(); else { i++; show(); } };
        var al = acts.querySelector("#gcAll"); if (al) al.onclick = done;
      });
    }
    ball.onclick = open;
    setTimeout(open, 1600);   // 不点也会自己打开
  }
  show();
}

/* =====================================================================
   学生：📖 零件图鉴
   ===================================================================== */
async function stuParts(quiet) {
  if (!quiet) $("app").innerHTML = (typeof socialSeg === "function" ? socialSeg("parts") : "") + '<div class="card" id="partView"><div class="loading"><i></i><i></i><i></i></div></div>';
  if (typeof loadPetItems === "function") await loadPetItems();
  await partsDefs();
  var r = await sb.rpc("part_view");
  var v = $("partView"); if (!v) return;
  if (r.error || !r.data || !r.data.ok) { v.innerHTML = '<div class="err">' + esc(r.error ? (/part_view/.test(r.error.message || "") ? "还没跑 setup3l.sql" : friendlyDbError(r.error)) : (r.data && r.data.error) || "读不到") + "</div>"; return; }
  PARTS.view = r.data; partDraw();
  if (r.data.unseen && r.data.unseen.length && !quiet) partGacha(r.data.unseen);
}
function partSetsFor(level) {
  if (level === "快车道") return ["L1", "L2", "L3"];
  var ord = ["L1", "L2", "L3", "L4", "L5"], me = ord.indexOf(level);
  return [ord[me]].concat(ord.slice(0, me).reverse(), ord.slice(me + 1));
}
function partWeekKey(level, d) { return d.w[level] != null ? level : (d.w[d.set] != null ? d.set : Object.keys(d.w)[0]); }
function partDraw() {
  var v = $("partView"), V = PARTS.view; if (!v || !V) return;
  var el = {}; (V.eligible || []).forEach(function (id) { el[id] = 1; });
  var have = V.have || {}, cards = Object.keys(have).filter(function (k) { return have[k].card; }).length;
  var frags = Object.keys(have).reduce(function (s, k) { return s + (have[k].n || 0); }, 0);
  var h = '<div class="row" style="justify-content:space-between"><h1 style="margin:0">📖 ' + pT("零件图鉴", "Parts Collection") + " " + tipI(pT("<b>🧩 碎片怎么拿</b>：每日 3 题全对、侦探 / 接线过关、作品验收、当堂 Boss 打赢、小游戏 Boss 过关，都会随机掉 1 片（一天最多 8 片）。侦探 / 接线一次就过、打赢 Boss 比较容易掉稀有的。<br>只会掉<b>已经教过的</b>零件，没教到的会锁着。<br><b>合成</b>：普通 5 片、💎 稀有 8 片、🌟 传说 12 片。集满一整套送专属家具。<br><b>♻️ 重复的</b>：卡合成以后多出来的，3 片换 1 片随机碎片。<br>🎁 碎片可以送好友（算进送礼次数），不能交换。", "Finish activities to get random pieces (max 8 a day). Common 5 / Rare 8 / Legendary 12 pieces build a card. Complete a set for an exclusive item. Spare pieces: 3 → 1 random. You can gift pieces to friends.")) + "</h1>"
    + '<span class="pill acc">' + cards + " / " + V.defs.length + "</span></div>"
    + '<div class="muted" style="margin-top:4px">🧩 ' + pT("手上碎片 ", "Pieces ") + frags + " · " + pT("今天拿了 ", "Today ") + V.today + " / 8</div>";
  partSetsFor(V.level).forEach(function (lv, k) {
    var info = PART_SETS.filter(function (x) { return x[0] === lv; })[0];
    var list = V.defs.filter(function (d) { return d.set === lv; });
    if (!list.length) return;
    var got = list.filter(function (d) { return have[d.id] && have[d.id].card; }).length;
    var anyEl = list.some(function (d) { return el[d.id]; });
    var it = typeof itemOf === "function" ? itemOf(info[3]) : null, done = V.sets && V.sets[lv];
    var head = '<div class="pset-hd"><h3>' + esc(pT(info[1], info[2])) + '</h3><span class="pill' + (done ? " ok" : "") + '">' + got + " / " + list.length + "</span>"
      + (it ? '<span class="pill' + (done ? " ok" : "") + '">' + (done ? "✅ " : "🎁 ") + esc(it.ic + " " + it.nm) + "</span>" : "") + (anyEl ? "" : '<span class="pill">🔒 ' + pT("还没开始", "Not yet") + "</span>") + "</div>";
    var body = '<div class="pgrid">' + list.map(function (d) {
      var hv = have[d.id] || { n: 0 }, need = partNeed(d.r), rc = RARE[d.r].c, lock = !el[d.id] && !hv.n && !hv.card;
      var cls = lock ? "lock" : hv.card ? "made" : hv.n >= need ? "ready" : "col";
      var sub = lock ? (V.level === d.set || (V.level === "快车道" && d.w["快车道"] != null) ? "W" + d.w[partWeekKey(V.level, d)] + pT(" 解锁", " unlock") : pT("还没学", "Not yet"))
              : hv.card ? (hv.n ? pT("重复 ", "Spare ") + hv.n : "✓ " + pT("已收集", "Collected")) : hv.n + " / " + need;
      return '<button type="button" class="pcard ' + cls + '" style="--rc:' + rc + '"' + (lock ? "" : ' onclick="partOpen(' + jsq(d.id) + ')"') + '><span class="rdot"></span>' + (hv.card && hv.n >= 3 ? '<span class="dup">♻️</span>' : "")
        + '<span class="ic">' + (lock ? d.ic : d.ic) + "</span><b>" + esc(lock ? "？？？" : partName(d)) + "</b><small>" + esc(sub) + "</small>"
        + (!lock && !hv.card ? '<div class="pbar2"><i style="width:' + Math.min(100, Math.round(hv.n / need * 100)) + '%"></i></div>' : "")
        + (cls === "ready" ? '<small style="color:var(--warn);font-weight:900">✨ ' + pT("合成！", "Build!") + "</small>" : "") + "</button>";
    }).join("") + "</div>";
    h += foldHTML("pset_" + lv, k === 0 || anyEl && got < list.length, head, body, "card pset", k === 0);
  });
  v.innerHTML = h;
}
function partOpen(id) {
  var d = PARTS.by[id], V = PARTS.view; if (!d || !V) return;
  var hv = (V.have || {})[id] || { n: 0 }, need = partNeed(d.r), rc = RARE[d.r];
  var wk = d.w[partWeekKey(V.level, d)];
  var h = '<div class="pbig" style="--rc:' + rc.c + '"><span class="ic">' + d.ic + "</span><h2>" + esc(d.nm) + '</h2><div class="en">' + esc(d.en) + '</div><span class="pill" style="margin-top:6px;border-color:' + rc.c + ";color:" + rc.c + '">' + esc(pT(rc.zh, rc.en)) + "</span></div>"
    + '<div class="pinfo"><div><b>' + pT("它是干嘛的", "What it does") + "</b>" + esc(d.d) + "</div><div><b>" + pT("脚位", "Pins") + "</b>" + esc(d.pins) + "</div><div><b>" + pT("什么时候学", "When you learn it") + "</b>" + esc(d.set + " W" + wk + " · " + d.proj) + "</div>"
    + "<div><b>" + pT("碎片", "Pieces") + "</b>" + (hv.card ? pT("✓ 卡已经合成 · 重复 ", "✓ Card built · spares ") + hv.n : hv.n + " / " + need) + "</div></div>"
    + '<div class="acts">' + (!hv.card && hv.n >= need ? '<button class="btn" id="pMake">✨ ' + pT("合成零件卡", "Build card") + "</button>" : "")
    + (hv.card && hv.n >= 3 ? '<button class="btn ghost" id="pRec">♻️ ' + pT("3 片换 1 片随机", "Trade 3 for 1 random") + "</button>" : "") + "</div>";
  var b = openSheet(h);
  var mk = b.querySelector("#pMake");
  if (mk) mk.onclick = async function () {
    mk.disabled = true;
    var r = await sb.rpc("part_make", { p_part: id }), j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    if (!j.ok) { toast(j.error || "不成功", true); mk.disabled = false; return; }
    b.close();
    if (typeof sentFx === "function") try { sentFx(pT("零件卡加进图鉴了", "Added to your collection"), pT("合成成功！", "Card built!"), d.ic); } catch (e) {}
    else toast("📖 " + pT("合成成功！", "Card built!"));
    await stuParts(true);
    if (j.set_done) {
      var it = typeof itemOf === "function" ? itemOf(j.item) : null;
      openSheet("<h2>🏆 " + pT("集满一整套！", "Set complete!") + '</h2><div class="pbig" style="--rc:#fbbf24;margin-top:10px"><span class="ic">' + (it ? it.ic : "🎁") + "</span><h2>" + esc(j.set_name) + '</h2><div class="en">' + pT("送你专属家具：", "Exclusive item: ") + esc(it ? it.nm : "") + "</div></div>"
        + '<div class="acts"><button class="btn" onclick="closeSheets();go(\'#/s/pet\')">' + pT("去房间摆", "Place it in my room") + '</button><button class="btn ghost" onclick="closeSheets()">' + pT("好", "OK") + "</button></div>");
    }
  };
  var rc2 = b.querySelector("#pRec");
  if (rc2) rc2.onclick = async function () {
    rc2.disabled = true;
    var r = await sb.rpc("part_recycle", { p_part: id }), j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
    if (!j.ok) { toast(j.error || "不成功", true); rc2.disabled = false; return; }
    b.close(); await stuParts(true); partsCheck();
  };
}

/* =====================================================================
   🎁 送碎片给好友（social.js 的送礼面板叫这个）
   ===================================================================== */
async function partGiftHTML(fid) {
  await partsDefs();
  var r = await sb.rpc("part_view");
  if (r.error || !r.data || !r.data.ok) return "";
  PARTS.view = r.data;
  var have = r.data.have || {}, ids = Object.keys(have).filter(function (k) { return have[k].n > 0 && PARTS.by[k]; });
  ids.sort(function (a, b) { return (have[b].card ? 1 : 0) - (have[a].card ? 1 : 0) || have[b].n - have[a].n; });
  return '<h3 style="margin:14px 2px 4px">🧩 ' + pT("送零件碎片", "Gift a part piece") + ' <span class="muted" style="font-weight:600">' + pT("（重复的排前面）", "(spares first)") + "</span></h3>"
    + (ids.length ? '<div class="gift-grid">' + ids.map(function (k) {
      var d = PARTS.by[k], rc = RARE[d.r];
      return '<button data-part="' + esc(k) + '" style="border-color:' + rc.c + '"><span class="ic">' + d.ic + "</span><b>" + esc(partName(d)) + "</b><small>" + (have[k].card ? pT("重复 ", "spare ") : pT("有 ", "have ")) + have[k].n + pT(" 片", "") + "</small></button>";
    }).join("") + "</div>" : '<div class="muted">' + pT("你还没有碎片", "No pieces yet") + "</div>");
}
async function partGiftSend(fid, part, f, sheet) {
  var d = PARTS.by[part], hv = (PARTS.view.have || {})[part] || {};
  var warn = !hv.card ? pT("\n⚠️ 这张卡你还没合成，送了就少一片。", "\n⚠️ You haven't built this card yet.") : "";
  if (!(await ask({ title: pT("送这片碎片？", "Gift this piece?"), text: d.ic + " " + partName(d) + pT(" × 1 送给 ", " × 1 to ") + f.name + warn, yes: "🎁 " + pT("送", "Send") }))) return;
  var j = await petApi("friend_gift_part", { p_fid: fid, p_part: part });
  if (!j.ok) { toast(j.error || "不成功", true); return; }
  toast("🎁 " + pT("送出了！", "Sent!") + (j.pts ? "（+" + j.pts + " 🤝）" : ""));
  sheet.close(); if (typeof palAfter === "function") palAfter();
}

/* --- 参观好友：他的图鉴 --- */
async function partVisitHTML(fid) {
  await partsDefs();
  var r = await sb.rpc("friend_parts", { p_fid: fid });
  if (r.error || !r.data || !r.data.ok) return "";
  var cards = r.data.cards || [], sets = r.data.sets || [];
  return '<div class="vbadges"><b>📖 ' + pT("零件图鉴 ", "Parts ") + cards.length + " / " + (PARTS.defs || []).length + "</b>"
    + (sets.length ? '<div class="bdg-show">' + sets.map(function (lv) { var s = PART_SETS.filter(function (x) { return x[0] === lv; })[0]; return '<span class="bdg-chip">🏆 ' + esc(s ? pT(s[1], s[2]) : lv) + "</span>"; }).join("") + "</div>" : "")
    + (cards.length ? '<div class="pchips">' + cards.map(function (k) { var d = PARTS.by[k]; return d ? '<span class="pchip" style="--rc:' + RARE[d.r].c + ';border-color:' + RARE[d.r].c + '">' + d.ic + " " + esc(partName(d)) + "</span>" : ""; }).join("") + "</div>" : '<div class="muted" style="margin-top:6px">' + pT("还没有零件卡", "No cards yet") + "</div>")
    + "</div>";
}
