/* =================================================================
   petplus.js · E 组：宠物 / 机器人 / 商店 / 图鉴
   E01 商店筛选 · E02 试穿预览 · E04 房间家具一次收好几件 · E05 图鉴筛选
   全部用 games.js / pet-room.js / parts.js 原本的资料和函数；
   预览只用临时副本画，不会写进资料库，不会扣能量。
   ================================================================= */
var PSF = { own: "all", q: "" };          // E01 商店筛选
var PT_TRY = null;                         // E02 试穿视窗的状态

/* ---------- E01 商店筛选（只是藏起来，不重画，房间动画不会重来） ---------- */
function psBarHTML() {
  return '<div class="ps-bar" role="group" aria-label="' + cT("筛选商店", "Filter shop") + '">'
    + '<input type="search" id="psQ" data-nodirty placeholder="' + cT("找名字…", "Search name…") + '" value="' + esc(PSF.q) + '" oninput="PSF.q=this.value;psApply()" aria-label="' + cT("找东西", "Search items") + '">'
    + '<div class="ps-chips">' + [["all", cT("全部", "All")], ["own", cT("已拥有", "Owned")], ["not", cT("还没有", "Not owned")], ["wear", cT("穿着 / 摆着", "In use")]].map(function (x) {
      return '<button type="button" data-ps="' + x[0] + '" class="' + (PSF.own === x[0] ? "on" : "") + '" aria-pressed="' + (PSF.own === x[0]) + '" onclick="PSF.own=\'' + x[0] + '\';psApply()">' + x[1] + ' <span class="n"></span></button>';
    }).join("") + '</div><small class="muted" id="psCount" role="status"></small></div>';
}
function psApply() {
  var q = String(PSF.q || "").trim().toLowerCase(), cnt = { all: 0, own: 0, not: 0, wear: 0 }, shown = 0;
  var items = document.querySelectorAll(".shop .item[data-ps-nm]");
  items.forEach(function (el) {
    var hitQ = !q || el.getAttribute("data-ps-nm").indexOf(q) >= 0;
    var own = el.getAttribute("data-ps-own") === "1", wear = el.getAttribute("data-ps-wear") === "1";
    if (hitQ) { cnt.all++; if (own) cnt.own++; else cnt.not++; if (wear) cnt.wear++; }
    var ok = hitQ && (PSF.own === "all" || (PSF.own === "own" && own) || (PSF.own === "not" && !own) || (PSF.own === "wear" && wear));
    el.hidden = !ok; if (ok) shown++;
  });
  document.querySelectorAll(".ps-chips button[data-ps]").forEach(function (b) { var k = b.getAttribute("data-ps"); b.classList.toggle("on", PSF.own === k); b.setAttribute("aria-pressed", String(PSF.own === k)); b.querySelector(".n").textContent = cnt[k]; });
  var c = $("psCount"); if (c) c.textContent = items.length ? cT("显示 " + shown + " / " + items.length + " 件", "Showing " + shown + " / " + items.length) : "";
  var e = $("psEmpty"); if (e) e.hidden = shown > 0 || !items.length;
}
function psItemAttrs(it, own, wearing) {
  var nm = [it.id, it.nm, it.nm_en, it.tip, it.tip_en].filter(Boolean).join(" ").toLowerCase();   // 「已装备」一定算「已拥有」
  return ' data-ps-nm="' + esc(nm) + '" data-ps-own="' + (own || wearing ? 1 : 0) + '" data-ps-wear="' + (wearing ? 1 : 0) + '"';
}
function psCatName(slot, bot) {
  var g = { hat: cT("头部", "Head"), neck: cT("颈部", "Neck"), face: cT("眼部", "Eyes"), back: cT("侧身", "Side") };   // V9.3 独立装备
  if (g[slot]) return g[slot];
  var m = bot ? { toy: cT("工具", "Tools"), paper: cT("墙板", "Wall panels"), wall: cT("墙上", "Wall"), furn: cT("设备", "Equipment"), bed: cT("充电舱", "Charging pod"), rug: cT("地板", "Floor") }
    : { toy: cT("玩具", "Toys"), paper: cT("墙纸", "Wallpaper"), wall: cT("墙上", "Wall"), furn: cT("家具", "Furniture"), bed: cT("小窝", "Bed"), rug: cT("地毯", "Rug") };
  return m[slot] || slot;
}

/* ---------- E02 试穿：临时副本，不扣能量、不写装备 ---------- */
var PT_WEARABLE = { hat: 1, face: 1, neck: 1, back: 1 };   // V9.3：独立装备可以试穿（不扣能量、不写资料库）
function petTryBtn(it, own, wearing) {
  if (!PT_WEARABLE[it.slot] || wearing) return "";
  return '<button type="button" class="ps-try" onclick="petTry(' + jsq(it.id) + ')" aria-label="' + cT("试穿 ", "Try on ") + esc(it.nm) + '">👀 ' + cT("试穿", "Try on") + "</button>";
}
// V9.3：试穿跟房间用同一个装备渲染器；可以看左右、不同动作（走路会四帧轮播）
var PT_POSES = [["idle", "待机", "Idle"], ["move", "走路", "Walk"], ["greet", "打招呼", "Greet"], ["sleep", "睡觉", "Sleep"], ["celebrate", "庆祝", "Celebrate"], ["think", "思考", "Think"], ["debug", "排错", "Debug"], ["help", "求助", "Help"]];
function petTryArt(p, dir, pose, frame) {
  var R = window.PetRoom4B, st = Math.max(0, Math.min(4, Number(p.stage) || 0)), still = R.formAsset(p.species, st), key = pose || "idle";
  var list = key === "idle" ? [still] : R.poseList(p.species, st, key), i = key === "move" ? (frame || 0) % 4 : 0, src = list[i] || still;
  var gp = key === "move" ? "move-0" + (i + 1) : key;
  return '<div class="p5-adopt-art pt-art' + (dir === "left" ? " p4b-left" : "") + '"><span class="p5-art" style="--growth:1"><img class="p5-sprite" alt="" src="' + src + '" onerror="this.onerror=null;this.src=\'' + still + '\'">' + R.gearSVG(p, src === still ? "idle" : gp, p.wear || {}) + "</span></div>";
}
function petTryWear(p, it) {   // 试穿后的穿戴：同一部位换掉；头灯跟眼部装备互斥
  var w = {}; ["hat", "face", "neck", "back"].forEach(function (k) { if ((p.wear || {})[k]) w[k] = p.wear[k]; });
  w[it.slot] = it.id;
  if (it.id === "headlamp") delete w.face;
  if (it.slot === "face" && w.hat === "headlamp") delete w.hat;
  return w;
}
function petTry(id) {
  var p = PD && PD.pet, it = itemOf(id); if (!p || !it || !PT_WEARABLE[it.slot]) return;
  PT_TRY = { id: id, stage: p.stage, dir: "right", pose: "idle", frame: 0 };
  var b = openSheet('<div class="petpg pt-sheet" id="ptSheet"></div>');
  b.querySelector(".sheet").classList.add("pt-sheet-wrap");
  petTryDraw();
}
function petTryDraw() {
  var box = $("ptSheet"), p = PD && PD.pet; if (!box || !p || !PT_TRY) return;
  var it = itemOf(PT_TRY.id), own = (p.owned || []).indexOf(it.id) >= 0, BOT = IOTPET.isBot(p);
  // 两份临时副本：「现在」和「试穿后」，阶段可以切换看看长大以后的样子
  var base = JSON.parse(JSON.stringify(p)); base.stage = PT_TRY.stage; base.hospital = false;
  var tryp = JSON.parse(JSON.stringify(base)); tryp.wear = petTryWear(base, it);
  var fits = !window.PetRoom4B || !PetRoom4B.gearFits || !PetRoom4B.gearReady() || PetRoom4B.gearFits(p.species, it.id);
  clearTimeout(PT_TRY.timer);
  if (PT_TRY.pose === "move" && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) PT_TRY.timer = setTimeout(function () { if (!$("ptSheet") || !PT_TRY) return; PT_TRY.frame = (PT_TRY.frame + 1) % 4; petTryDraw(); }, 200);
  var stages = IOTPET.STAGES.map(function (s, i) { return '<button type="button" class="' + (PT_TRY.stage === i ? "on" : "") + '" aria-pressed="' + (PT_TRY.stage === i) + '" onclick="PT_TRY.stage=' + i + ';petTryDraw()">' + esc(IOTPET.stageName(p, i)) + (i === p.stage ? " 📍" : "") + "</button>"; }).join("");
  var act;
  if (!fits) act = '<span class="pill">' + cT("不适合 " + esc(p.name), "Does not fit " + esc(p.name)) + "</span>";
  else if (own) act = '<button class="btn" type="button" onclick="closeSheets();petWear(' + jsq(it.slot) + "," + jsq(it.id) + ')">' + cT("穿上", "Wear it") + "</button>";
  else if (it.stage && p.stage < it.stage) act = '<span class="pill">' + cT((BOT ? "升到" : "长到") + "「" + IOTPET.stageName(p, it.stage) + "」送你", "Unlocks at \"" + IOTPET.stageName(p, it.stage) + "\"") + "</span>";
  else if (it.earn) act = '<span class="pill">🏅 ' + cT("买不到，只能赚", "Earn only") + "</span>";
  else act = '<button class="btn" type="button"' + (p.bones < salePrice(it) ? " disabled" : "") + ' onclick="closeSheets();petBuy(' + jsq(it.id) + ')">' + cT("买（", "Buy (") + priceTxt(it) + cT(" ⚡）", " ⚡)") + "</button>" + (p.bones < salePrice(it) ? '<small class="muted">' + cT("能量不够", "Not enough energy") + "</small>" : "");
  box.innerHTML = "<h2>👀 " + cT("试穿", "Try on") + " · " + esc(it.nm) + "</h2>"
    + '<div class="pt-cols"><figure><figcaption>' + cT("现在", "Now") + "</figcaption>" + petTryArt(base, PT_TRY.dir, PT_TRY.pose, PT_TRY.frame) + '</figure><figure class="pt-new"><figcaption>' + cT("试穿后", "With it") + "</figcaption>" + petTryArt(tryp, PT_TRY.dir, PT_TRY.pose, PT_TRY.frame) + "</figure></div>"
    + '<div class="pt-ctl"><span class="muted">' + cT("方向", "Facing") + '</span><div class="seg"><button type="button" class="' + (PT_TRY.dir === "right" ? "on" : "") + '" onclick="PT_TRY.dir=\'right\';petTryDraw()">' + cT("→ 往右", "→ Right") + '</button><button type="button" class="' + (PT_TRY.dir === "left" ? "on" : "") + '" onclick="PT_TRY.dir=\'left\';petTryDraw()">' + cT("← 往左", "← Left") + "</button></div></div>"
    + '<div class="pt-ctl"><span class="muted">' + cT("动作", "Pose") + '</span><div class="seg pt-poses">' + PT_POSES.map(function (x) { return '<button type="button" class="' + (PT_TRY.pose === x[0] ? "on" : "") + '" aria-pressed="' + (PT_TRY.pose === x[0]) + '" onclick="PT_TRY.pose=\'' + x[0] + '\';PT_TRY.frame=0;petTryDraw()">' + cT(x[1], x[2]) + "</button>"; }).join("") + "</div></div>"
    + '<div class="pt-ctl"><span class="muted">' + cT("成长阶段", "Stage") + '</span><div class="seg pt-stages">' + stages + "</div></div>"
    + '<div class="rules" style="margin:10px 0 0">' + cT("只是看看：不会扣能量，也不会真的穿上。关掉就恢复原样。", "Preview only: no energy is spent and nothing is worn. Close to go back.") + "</div>"
    + '<div class="acts">' + act + '<button class="btn ghost" type="button" onclick="closeSheets()">' + cT("关掉", "Close") + "</button></div>";
}

/* ---------- E04 布置模式：一次收好几件（不是卖掉，东西还是你的） ---------- */
function petMultiHTML() {
  if (!PEDIT || !PEDIT.room.length) return "";
  if (!PEDIT.multi) return '<button type="button" onclick="PEDIT.multi=true;PEDIT.mpick={};PEDIT.sel=-1;petDraw()">' + cT("📦 一次收好几件", "📦 Put away several") + "</button>";
  var n = Object.keys(PEDIT.mpick).filter(function (k) { return PEDIT.mpick[k]; }).length;
  return '<div class="pm-box"><div class="pm-hd"><b>' + cT("勾要收起来的：", "Pick items to put away:") + '</b><button type="button" onclick="petMultiAll(true)">' + cT("全选", "All") + '</button><button type="button" onclick="petMultiAll(false)">' + cT("取消", "None") + "</button></div>"
    + '<div class="pm-list">' + PEDIT.room.map(function (r) {
      var it = itemOf(r.id); if (!it) return "";
      return '<label class="pm-it' + (PEDIT.mpick[r.id] ? " on" : "") + '"><input type="checkbox"' + (PEDIT.mpick[r.id] ? " checked" : "") + ' onchange="petMultiPick(' + jsq(r.id) + ',this.checked)"> ' + it.ic + " " + esc(it.nm) + ' <small class="muted">' + esc(psCatName(it.slot, IOTPET.isBot(PD.pet))) + "</small></label>";
    }).join("") + "</div>"
    + '<div class="pm-hd"><button type="button" class="eb-done"' + (n ? "" : " disabled") + ' onclick="petStashMany()">' + cT("📦 收起选的 " + n + " 件", "📦 Put away " + n) + '</button><button type="button" onclick="PEDIT.multi=false;PEDIT.mpick={};petDraw()">' + cT("不收了", "Cancel") + "</button></div></div>";
}
function petMultiPick(id, on) { if (!PEDIT) return; PEDIT.mpick[id] = !!on; petDraw(); }
function petMultiAll(on) { if (!PEDIT) return; PEDIT.mpick = {}; if (on) PEDIT.room.forEach(function (r) { PEDIT.mpick[r.id] = true; }); petDraw(); }
async function petStashMany() {
  if (!PEDIT || PET_ACTION) return;
  var ids = Object.keys(PEDIT.mpick).filter(function (k) { return PEDIT.mpick[k] && PEDIT.room.some(function (r) { return r.id === k; }); });
  if (!ids.length) return;
  var names = ids.map(function (id) { var it = itemOf(id); return it ? it.ic + " " + it.nm : id; });
  var epoch = SESSION_EPOCH;
  if (!(await ask({ title: cT("收起 " + ids.length + " 件？", "Put away " + ids.length + " items?"), text: names.join("\n") + "\n\n" + cT("只是收起来，不会卖掉，东西还是你的，之后可以在「📦 收着的」再摆出来。你刚才的其他布置也会一起存。", "They're only stored, not sold — you can place them again from \"📦 Stored\". Your other changes are saved too."), yes: cT("收起来", "Put away") }))) return;
  if (!sessionAlive(epoch) || !PEDIT) return;
  var back = PEDIT.room.slice(), next = PEDIT.room.filter(function (r) { return ids.indexOf(r.id) < 0; }), ok = false;
  PEDIT.room = next; PEDIT.sel = -1; PEDIT.multi = false; PEDIT.mpick = {};
  await petAction("pet_room", { p_room: JSON.parse(JSON.stringify(next)) }, null, function () { ok = true; PEDIT = null; PDRAG = null; toast("📦 " + cT("收好 " + ids.length + " 件", "Put away " + ids.length)); });
  if (!ok && PEDIT) { PEDIT.room = back; petDraw(); }   // 没存成功：画面恢复成本来的样子
}

/* ---------- E05 图鉴筛选（类别 / 稀有度 / 状态），只藏起来不重画 ---------- */
var PFL = { set: "", r: "", st: "" };
function pflBarHTML(V) {
  var sets = partSetsFor(V.level).filter(function (lv) { return V.defs.some(function (d) { return d.set === lv; }); });
  var o = function (v, t, cur) { return '<option value="' + esc(v) + '"' + (cur === v ? " selected" : "") + ">" + esc(t) + "</option>"; };
  return '<div class="pfl-bar card flat"><div class="pfl-grid">'
    + '<div><label for="pflSet">' + pT("套装", "Set") + '</label><select id="pflSet" data-nodirty onchange="PFL.set=this.value;pflApply()">' + o("", pT("全部套装", "All sets"), PFL.set) + sets.map(function (lv) { var x = PART_SETS.filter(function (s) { return s[0] === lv; })[0]; return o(lv, x ? pT(x[1], x[2]) : lv, PFL.set); }).join("") + "</select></div>"
    + '<div><label for="pflR">' + pT("稀有度", "Rarity") + '</label><select id="pflR" data-nodirty onchange="PFL.r=this.value;pflApply()">' + o("", pT("全部", "All"), PFL.r) + [1, 2, 3].map(function (r) { return o(String(r), pT(RARE[r].zh, RARE[r].en), PFL.r); }).join("") + "</select></div>"
    + '<div><label for="pflSt">' + pT("状态", "Status") + '</label><select id="pflSt" data-nodirty onchange="PFL.st=this.value;pflApply()">' + o("", pT("全部", "All"), PFL.st) + o("made", pT("✓ 已合成", "✓ Built"), PFL.st) + o("ready", pT("✨ 可以合成", "✨ Ready"), PFL.st) + o("col", pT("🧩 收集中", "🧩 Collecting"), PFL.st) + o("lock", pT("🔒 还没解锁", "🔒 Locked"), PFL.st) + "</select></div>"
    + '</div><div class="row" style="margin-top:6px"><small class="muted" id="pflCount" role="status"></small><span class="sp"></span><button type="button" class="btn ghost sm" id="pflClr" onclick="pflReset()" hidden>' + pT("清除筛选", "Clear") + "</button></div></div>";
}
function pflApply() {
  var n = 0, tot = 0;
  [["pflSet", "set"], ["pflR", "r"], ["pflSt", "st"]].forEach(function (x) { var el = $(x[0]); if (el && el.value !== PFL[x[1]]) el.value = PFL[x[1]]; });
  document.querySelectorAll("#partView .pcard[data-pid]").forEach(function (c) {
    tot++;
    var ok = (!PFL.set || c.getAttribute("data-set") === PFL.set) && (!PFL.r || c.getAttribute("data-r") === PFL.r) && (!PFL.st || c.classList.contains(PFL.st));
    c.hidden = !ok; if (ok) n++;
  });
  document.querySelectorAll("#partView .pset").forEach(function (f) {
    var any = !!f.querySelector(".pcard[data-pid]:not([hidden])"); f.hidden = !any;
    if (any && (PFL.set || PFL.r || PFL.st) && f.classList.contains("fold") && !f.classList.contains("open")) { var hd = f.querySelector(".fh"); if (hd) hd.click(); }
  });
  var on = !!(PFL.set || PFL.r || PFL.st);
  if ($("pflCount")) $("pflCount").textContent = on ? pT("显示 " + n + " / " + tot + " 种", "Showing " + n + " / " + tot) : pT("共 " + tot + " 种零件", tot + " parts");
  if ($("pflClr")) $("pflClr").hidden = !on;
  if ($("pflEmpty")) $("pflEmpty").hidden = n > 0;
}
function pflReset() { PFL = { set: "", r: "", st: "" }; ["pflSet", "pflR", "pflSt"].forEach(function (id) { if ($(id)) $(id).value = ""; }); pflApply(); }
// 还没解锁的零件：只给看卡片上本来就看得到的（图示、稀有度、哪一周解锁），名字、用途、脚位都不给
function partOpenLocked(id) {
  var d = PARTS.by[id], V = PARTS.view; if (!d || !V) return;
  var rc = RARE[d.r], mine = V.level === d.set || (V.level === "快车道" && d.w["快车道"] != null);
  openSheet('<div class="pbig" style="--rc:' + rc.c + ';opacity:.85"><span class="ic">' + d.ic + "</span><h2>？？？</h2>"
    + '<span class="pill" style="margin-top:6px;border-color:' + rc.c + ";color:" + rc.c + '">' + esc(pT(rc.zh, rc.en)) + "</span></div>"
    + '<div class="ptinfo"><div><b>🔒 ' + pT("还没解锁", "Locked") + "</b>" + esc(mine ? pT("上到 W" + d.w[partWeekKey(V.level, d)] + " 就会开始掉碎片。", "Pieces start dropping at W" + d.w[partWeekKey(V.level, d)] + ".") : pT("你的课程还没学到这个。", "Your course hasn't reached this yet.")) + "</div>"
    + "<div><b>" + pT("碎片", "Pieces") + "</b>0 / " + partNeed(d.r) + "</div></div>"
    + '<div class="acts"><button class="btn ghost" type="button" onclick="closeSheets()">' + pT("好", "OK") + "</button></div>");
}
