/* 自动工程实作课 · 🧩 零件碎片 + 📖 零件图鉴（setup3l.sql）
   活动掉碎片（可主动查看奖励清单）→ 集满合成零件卡 → 集满一套送专属家具；重复 3 片换 1 片；好友可以送碎片（不能交换） */

var PARTS = { defs: null, by: {}, view: null, busy: false, known: null };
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
    + ".ptinfo{margin-top:12px;display:flex;flex-direction:column;gap:8px}.ptinfo div{background:var(--panel2);border:1px solid var(--line2);border-radius:12px;padding:9px 11px;font-size:14px}.ptinfo b{display:block;font-size:12px;color:var(--ink3);margin-bottom:2px}"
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
   新碎片：主动查看已发放的奖励
   ===================================================================== */
// Rewards are already granted by the server. Viewing them never performs a draw.
async function partsCheck(announce) {
  if (!ME || ME.role !== "student") return;
  var epoch = SESSION_EPOCH;
  try {
    var r = await sb.rpc("part_unseen");
    if (!sessionAlive(epoch) || r.error || !Array.isArray(r.data)) return;
    var list = r.data, maxId = list.reduce(function (m, x) { return Math.max(m, Number(x.id) || 0); }, 0);
    partSetDot(list.length);
    // 6.1：刚做完活动（每日 3 题 / 侦探 / 接线 / Boss）→ 有新碎片就直接弹出来
    var fresh = PARTS.known == null ? (announce ? list : []) : list.filter(function (x) { return Number(x.id) > PARTS.known; });
    PARTS.known = Math.max(PARTS.known || 0, maxId);
    if (announce && fresh.length && !document.querySelector("#modals .back")) { await partsDefs(); if (sessionAlive(epoch)) partGacha(fresh); }
  } catch (_) { /* badge indicator is optional */ }
}
function partSetDot(n) {
  var d = document.getElementById("partDot"); if (d) { d.textContent = n > 9 ? "9+" : String(n); d.style.display = n > 0 ? "" : "none"; }
  // 底部导航「互动」也亮红点 → 进去后「图鉴」分页有数字 → 图鉴页最上面有「查看」
  if (typeof STU_DOTS === "object" && STU_DOTS.pet !== (n > 0 ? "yellow" : false)) {
    STU_DOTS.pet = n > 0 ? "yellow" : false;   // 🟡 通知
    var sp = (location.hash.split("/")[2] || "").split("?")[0];
    if (location.hash.indexOf("#/s/") === 0 && typeof paintNav === "function") paintNav("s", studentNav(), stuNavActive(sp), STU_DOTS);
  }
}
function partProgress(h, d) {
  h = h || {};
  var n = Math.max(0, Number(h.n) || 0), need = partNeed(d.r);
  return { n:n, need:need, ready:!h.card && n >= need, pct:h.card ? 100 : Math.min(100, Math.round(n / need * 100)) };
}
function partGacha(list) {
  if (!ME || ME.role !== "student" || PARTS.busy || !Array.isArray(list) || !list.length) return;
  var epoch = SESSION_EPOCH, V = PARTS.view || {}, have = V.have || {};
  if(document.querySelector("#g4Seen")) return;
  var h = '<h2>🧩 ' + pT("新获得的零件", "Recently earned parts") + '</h2><p class="muted">' + pT("这些碎片已经进入你的图鉴。查看不会消耗能量。", "These pieces are already in your collection. Viewing costs no energy.") + '</p><div class="g4-rewards">' + list.map(function(dr) {
    var d=PARTS.by[dr.part] || {ic:"🧩",nm:dr.part,en:dr.part,r:dr.rare}, src=PART_SRC[dr.src] || ["",""], x=partProgress(have[dr.part],d);
    return '<div class="g4-reward"><span class="g4-reward-icon">'+esc(d.ic)+'</span><div><b>'+esc(partName(d))+' · +1</b><small>'+esc(pT(src[0],src[1]))+'</small><small>'+esc(have[dr.part] && have[dr.part].card ? pT("已有卡 · 备用碎片 ","Card built · spares ")+x.n : x.n+" / "+x.need+(x.ready?pT(" · 可合成"," · Ready to build"):""))+'</small></div></div>';
  }).join("") + '</div><button class="btn wide" id="g4Seen">'+pT("标记为已查看","Mark as viewed")+'</button><div class="muted" id="g4SeenState" role="status"></div>';
  var sheet=openSheet(h), btn=sheet.querySelector("#g4Seen"), state=sheet.querySelector("#g4SeenState");
  btn.onclick=async function(){
    if(PARTS.busy || !sessionAlive(epoch)) return;
    PARTS.busy=true; btn.disabled=true;
    state.textContent=pT("正在确认…","Confirming…");
    try {
      var r=await sb.rpc("part_seen",{p_ids:list.map(function(x){return x.id;})});
      if(r.error || (r.data && r.data.ok===false)) throw Error(r.error ? friendlyDbError(r.error) : r.data.error);
      if(!sessionAlive(epoch)) return;
      sheet.close();
      if(location.hash==="#/s/parts") await stuParts(true);
      else await partsCheck();
    } catch(e) {
      if(sessionAlive(epoch)) {state.textContent=pT("未确认查看状态，请重试。","View status not confirmed. Please retry.");btn.disabled=false;}
    } finally {PARTS.busy=false;}
  };
}
/* =====================================================================
   学生：📖 零件图鉴
   ===================================================================== */
async function stuParts(quiet) {
  if (!quiet) $("app").innerHTML = (typeof socialSeg === "function" ? socialSeg("parts") : "") + '<div class="card" id="partView"><div class="loading"><i></i><i></i><i></i></div></div>';
  var epoch=SESSION_EPOCH, v=$("partView"), r;
  if(!v) return;
  try {
    if (typeof loadPetItems === "function") await loadPetItems();
    await partsDefs();
    if(!sessionAlive(epoch) || $("partView")!==v) return;
    r=await sb.rpc("part_view");
  } catch(e) {r={error:e};}
  if(!sessionAlive(epoch) || $("partView")!==v) return;
  if (r.error || !r.data || !r.data.ok) { v.innerHTML = '<div class="err">' + esc(r.error ? (/part_view/.test(r.error.message || "") ? "还没跑 setup3l.sql" : friendlyDbError(r.error)) : (r.data && r.data.error) || "读不到") + '</div><button class="btn wide" onclick="stuParts(true)">↻ Retry / 重试</button>'; return; }
  PARTS.view = r.data; (r.data.defs || []).forEach(function(d){PARTS.by[d.id]=d;}); partDraw(); partsCheck();
  partSetDot((r.data.unseen || []).length);
}
function partSetsFor(level) {
  if (level === "快车道") return ["L1", "L2", "L3"];
  var ord = ["L1", "L2", "L3", "L4", "L5"], me = ord.indexOf(level);
  if(me < 0) return ord;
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
    + '<div class="muted" style="margin-top:4px">🧩 ' + pT("手上碎片 ", "Pieces ") + frags + "</div>";
  var ready=V.defs.filter(function(d){return partProgress(have[d.id],d).ready;});
  h+='<div class="g4-hero"><div><small>'+pT("学习收藏","Learning collection")+'</small><h2>'+cards+" / "+V.defs.length+'</h2><div class="g4-meter"><i style="width:'+(V.defs.length?Math.min(100,cards/V.defs.length*100):0)+'%"></i></div><small>'+pT("已合成零件卡","Built part cards")+'</small></div><div><b>'+pT("可合成","Ready to build")+' · '+ready.length+'</b><div class="g4-actions">'+ready.map(function(d){return '<button class="btn ghost sm" onclick="partOpen('+jsq(d.id)+')">'+esc(d.ic+" "+partName(d))+'</button>';}).join("")+'</div>'+(!ready.length?'<small>'+pT("学习时慢慢收集即可。","Collect naturally as you learn.")+'</small>':"")+'</div></div><div class="g4-actions"><button class="btn ghost" onclick="partGacha(PARTS.view.unseen || [])" '+((V.unseen||[]).length?"":"disabled")+'>🧩 '+pT("查看新碎片","View new pieces")+' · '+(V.unseen||[]).length+'</button><button class="btn ghost" onclick="stuParts(true)">↻ '+pT("刷新","Refresh")+'</button></div>';
  if (typeof pflBarHTML === "function") h += pflBarHTML(V);   // E05：套装 / 稀有度 / 状态筛选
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
      return '<button type="button" class="pcard ' + cls + '" data-pid="' + esc(d.id) + '" data-set="' + esc(d.set) + '" data-r="' + d.r + '" style="--rc:' + rc + '"' + (lock ? ' aria-label="' + esc(pT("还没解锁的零件", "Locked part")) + '" onclick="partOpenLocked(' + jsq(d.id) + ')"' : ' onclick="partOpen(' + jsq(d.id) + ')"') + '><span class="rdot"></span>' + (hv.card && hv.n >= 3 ? '<span class="dup">♻️</span>' : "")
        + '<span class="ic">' + (lock ? d.ic : d.ic) + "</span><b>" + esc(lock ? "？？？" : partName(d)) + "</b><small>" + esc(sub) + "</small>"
        + (!lock && !hv.card ? '<div class="pbar2"><i style="width:' + Math.min(100, Math.round(hv.n / need * 100)) + '%"></i></div>' : "")
        + (cls === "ready" ? '<small style="color:var(--warn);font-weight:900">✨ ' + pT("合成！", "Build!") + "</small>" : "") + "</button>";
    }).join("") + "</div>";
    h += foldHTML("pset_" + lv, k === 0 || anyEl && got < list.length, head, body, "card pset", k === 0);
  });
  h += '<div class="card" id="pflEmpty" hidden>' + (typeof emptyState === "function" ? emptyState("search", pT("没有符合的零件", "No parts match"), pT("换个条件，或清除筛选。", "Try other filters, or clear them.")) : "") + "</div>";
  v.innerHTML = h;
  if (typeof pflApply === "function") pflApply();
}
function partOpen(id) {
  var d = PARTS.by[id], V = PARTS.view; if (!d || !V) return;
  var hv = (V.have || {})[id] || { n: 0 }, need = partNeed(d.r), rc = RARE[d.r];
  var wk = d.w[partWeekKey(V.level, d)];
  var h = '<div class="pbig" style="--rc:' + rc.c + '"><span class="ic">' + d.ic + "</span><h2>" + esc(d.nm) + '</h2><div class="en">' + esc(d.en) + '</div><span class="pill" style="margin-top:6px;border-color:' + rc.c + ";color:" + rc.c + '">' + esc(pT(rc.zh, rc.en)) + "</span></div>"
    + '<div class="ptinfo"><div><b>' + pT("它是干嘛的", "What it does") + "</b>" + esc(d.d) + "</div><div><b>" + pT("脚位", "Pins") + "</b>" + esc(d.pins) + "</div><div><b>" + pT("什么时候学", "When you learn it") + "</b>" + esc(d.set + " W" + wk + " · " + d.proj) + "</div>"
    + "<div><b>" + pT("碎片", "Pieces") + "</b>" + (hv.card ? pT("✓ 卡已经合成 · 重复 ", "✓ Card built · spares ") + hv.n : hv.n + " / " + need) + "</div></div>"
    + '<div class="acts">' + (!hv.card && hv.n >= need ? '<button class="btn" id="pMake">✨ ' + pT("合成零件卡", "Build card") + "</button>" : "")
    + (hv.card && hv.n >= 3 ? '<button class="btn ghost" id="pRec">♻️ ' + pT("3 片换 1 片随机", "Trade 3 for 1 random") + "</button>" : "") + "</div>";
  if(PARTS.busy || document.querySelector("#pMake,#pRec"))return;
  var b = openSheet(h), epoch=SESSION_EPOCH, view=$("partView");
  var mk = b.querySelector("#pMake");
  if (mk) mk.onclick = async function () {
    if(PARTS.busy || !sessionAlive(epoch) || $("partView")!==view || location.hash!=="#/s/parts") return;
    PARTS.busy=true; mk.disabled=true;
    var j;
    try {var r=await sb.rpc("part_make",{p_part:id}); j=r.error?{ok:false,error:friendlyDbError(r.error)}:r.data;}
    catch(e){j={ok:false,error:pT("结果未确认，请先刷新图鉴。","Result unconfirmed. Refresh collection first.")};}
    if(!sessionAlive(epoch)) {PARTS.busy=false;return;}
    if (!j || !j.ok) { toast((j && j.error) || "结果未确认，请刷新图鉴。", true); b.close(); try{await stuParts(true);}finally{PARTS.busy=false;} return; }
    b.close();
    toast("📖 " + pT("合成成功！", "Card built!"));
    try{await stuParts(true);}finally{PARTS.busy=false;}
    if (sessionAlive(epoch) && location.hash==="#/s/parts" && j.set_done) {
      var it = typeof itemOf === "function" ? itemOf(j.item) : null;
      openSheet("<h2>🏆 " + pT("集满一整套！", "Set complete!") + '</h2><div class="pbig" style="--rc:#fbbf24;margin-top:10px"><span class="ic">' + (it ? it.ic : "🎁") + "</span><h2>" + esc(j.set_name) + '</h2><div class="en">' + pT("送你专属家具：", "Exclusive item: ") + esc(it ? it.nm : "") + "</div></div>"
        + '<div class="acts"><button class="btn" onclick="closeSheets();go(\'#/s/pet\')">' + pT("去房间摆", "Place it in my room") + '</button><button class="btn ghost" onclick="closeSheets()">' + pT("好", "OK") + "</button></div>");
    }
  };
  var rc2 = b.querySelector("#pRec");
  if (rc2) rc2.onclick = async function () {
    if(PARTS.busy || !sessionAlive(epoch) || $("partView")!==view || location.hash!=="#/s/parts") return;
    PARTS.busy=true; rc2.disabled=true;
    try {
      if(!await ask({title:pT("回收备用碎片？","Recycle spare pieces?"),text:pT("消耗 3 片备用碎片，换 1 片随机碎片。","Uses 3 spare pieces for 1 random piece."),yes:pT("确认回收","Recycle")})) return;
      if(!sessionAlive(epoch) || $("partView")!==view || location.hash!=="#/s/parts") return;
      var r=await sb.rpc("part_recycle",{p_part:id});
      if(r.error || !r.data || !r.data.ok) throw Error(r.error?friendlyDbError(r.error):r.data && r.data.error || "Failed");
      if(!sessionAlive(epoch)) return;
      b.close(); toast(pT("回收已完成，请查看图鉴。","Recycled. Check your collection."));
      await stuParts(true); partsCheck();
    } catch(e) {if(sessionAlive(epoch)){toast(pT("结果未确认，请先刷新图鉴。","Result unconfirmed. Refresh collection first."),true); b.close(); stuParts(true);}}
    finally {PARTS.busy=false;if(sessionAlive(epoch))rc2.disabled=false;}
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
  sheet.close(); if (typeof palAfter === "function") palAfter();
  if (typeof socFly === "function") socFly(d.ic, "🧩 " + pT("送给 ", "Sent to ") + esc(f.name) + "！" + (j.pts ? " +" + j.pts + " 🤝" : ""), ["🧩", "✨", "💖"]);
  else toast("🎁 " + pT("送出了！", "Sent!"));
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
