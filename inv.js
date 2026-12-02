/* 自动工程实作课 · 🧰 零件库存（setup3m.sql）—— 只有老师页
   零件 / 工具记数量；消耗品（跳线、焊锡…）只记「充足 / 快没了 / 没了」
   带回家「确定」才自动扣（预选不扣）；补货、损坏、点货都有纪录；下 2 周不够用、低于最低库存会亮红点 */

var INV = { alertN: 0, d: null, tab: "stock", filter: "all", q: "", lv: "", logk: "all", at: 0 };
var INV_CAT = { part: "零件", tool: "工具", cons: "消耗品" };
var INV_ST = { ok: ["🟢", "充足"], low: ["🟡", "快没了"], out: ["🔴", "没了"] };
var INV_LOGK = { buy: "🛒 补货", takehome: "📦 带回家", takehome_undo: "↩️ 取消带回家", broken: "💥 坏掉 / 弄丢", count: "🔢 点货", nobom: "⚠️ 没有零件清单" };
var INV_LEVELS = ["L1", "L2", "L3", "L4", "L5", "快车道"];

(function () {
  var css = ""
    + ".inv-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-top:8px;cursor:pointer;transition:border-color .15s}"
    + ".inv-row:hover{border-color:var(--accent)}.inv-row .nm{flex:1;min-width:0}.inv-row .nm b{display:block;font-size:15px}.inv-row .nm small{color:var(--ink3);font-size:12.5px}"
    + ".inv-qty{font-family:var(--mono);font-weight:900;font-size:22px;min-width:56px;text-align:right}.inv-qty.bad{color:var(--bad)}.inv-qty.warn{color:var(--warn)}.inv-qty.unk{color:var(--ink3)}"
    + ".inv-st{display:inline-flex;gap:4px}.inv-st button{border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:999px;padding:4px 10px;font-weight:800;font-size:12.5px;cursor:pointer;font-family:inherit}"
    + ".inv-st button.on{border-color:var(--accent);background:var(--accent-soft)}"
    + ".inv-alert{display:flex;flex-direction:column;gap:6px;margin-top:6px}.inv-alert .al{display:flex;align-items:center;gap:8px;font-size:14px;padding:7px 10px;border-radius:12px;background:var(--panel2)}.inv-alert .al span{flex:1}"
    + ".inv-wk{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);margin-top:8px;cursor:pointer}.inv-wk:hover{border-color:var(--accent)}"
    + ".inv-wk .w{font-family:var(--mono);font-weight:900;color:var(--accent);min-width:40px}.inv-wk .t{flex:1;min-width:0}.inv-wk .t b{display:block;font-size:14px}"
    + ".inv-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}.inv-chip{font-size:12px;font-weight:700;border:1px solid var(--line);background:var(--panel2);border-radius:999px;padding:1px 8px}"
    + ".inv-bomrow{display:flex;gap:8px;align-items:center;margin-top:8px}.inv-bomrow select{flex:1;min-width:0}.inv-bomrow input{width:70px}"
    + ".inv-tool{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}.inv-tool input{flex:1;min-width:160px}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();

/* ---------- 红点：底部「带回家」→ 上面「零件库存」tab → 库存页最上面的提醒 ---------- */
async function invAlertRefresh(force) {
  if (!ME || ME.role !== "teacher") return;
  if (!force && Date.now() - INV.at < 60000) return;
  INV.at = Date.now();
  var r = await sb.rpc("inv_alerts");
  if (r.error || !r.data) return;
  var n = r.data.n || 0, ch = n !== INV.alertN;
  INV.alertN = n; INV.alerts = r.data;
  if (ch && typeof paintNav === "function" && /^#\/t\//.test(location.hash)) {
    paintNav("t", TEACHER_NAV, navActive(), navDots());
    if (location.hash === "#/t/takehome" && !document.querySelector(".sheet-wrap,.sheet")) pageTakehome();   // 上面「零件库存」tab 的红点也要跟着出来
  }
}
window.addEventListener("hashchange", function () { setTimeout(function () { invAlertRefresh(false); }, 800); });
setTimeout(function () { invAlertRefresh(true); }, 4000);

/* ---------- 页面 ---------- */
async function pageInv() {
  var ip = infoPair("<b>零件 / 工具</b>记数量；<b>消耗品</b>（跳线、焊锡、热熔胶、外壳…）太难数，只记「🟢 充足 / 🟡 快没了 / 🔴 没了」。<br>"
    + "<b>自动扣</b>：学生的带回家<b>确定</b>了（带回家页显示「现在带」或「挑选」）才照那一周的零件清单扣；预选的不扣；取消或删掉会补回去。上课用的零件不会扣（用完收回来）。<br>"
    + "<b>红点</b>：下 2 周要用的零件 × 班上人数不够、低于你设的最低库存、数量变负数（帐对不上，要点货）、消耗品快没了。<br>"
    + "还没「点货」的零件不会拿来算不够，先点一次货（直接填现在有几个）。");
  $("app").innerHTML = moreSeg("inv") + '<div class="row" style="margin-top:6px"><h1>🧰 零件库存</h1>' + ip.btn + "</div>" + ip.box + '<div id="invMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  var r = await sb.rpc("inv_data");
  if (r.error) { $("invMain").innerHTML = '<div class="card"><div class="err">' + esc(/inv_data/.test(r.error.message || "") ? "还没跑 setup3m.sql。" : friendlyDbError(r.error)) + "</div></div>"; return; }
  INV.d = r.data; INV.alertN = r.data.alerts.n || 0; INV.alerts = r.data.alerts; INV.at = Date.now();
  paintNav("t", TEACHER_NAV, navActive(), navDots());
  if (!INV.lv) { var lv = (T && T.classes || []).filter(function (c) { return !c.archived && !c.demo; }).map(function (c) { return c.level; }); INV.lv = INV_LEVELS.filter(function (x) { return lv.indexOf(x) >= 0; })[0] || "L1"; }
  invDraw();
}
function invItem(id) { return INV.d && INV.d.items.filter(function (x) { return x.id === id; })[0]; }
async function invReload() { var r = await sb.rpc("inv_data"); if (!r.error) { INV.d = r.data; INV.alertN = r.data.alerts.n || 0; INV.alerts = r.data.alerts; INV.at = Date.now(); paintNav("t", TEACHER_NAV, navActive(), navDots()); invDraw(); } }

function invDraw() {
  var el = $("invMain"), d = INV.d; if (!el || !d) return;
  var a = d.alerts, h = "";
  // 提醒（红点的最后一步）
  if (a.n > 0 || a.uncounted > 0) {
    var rows = [];
    a.short.forEach(function (x) { rows.push(['🔴 <b>' + esc(x.name) + "</b> 下 2 周不够：" + esc(x.cls) + " " + esc(x.week) + " 要 " + x.need + "，现在 " + x.qty, x.id, "buy"]); });
    a.neg.forEach(function (x) { rows.push(['🔴 <b>' + esc(x.name) + "</b> 变负数（" + x.qty + "）：帐对不上，去点一次货", x.id, "count"]); });
    a.low.forEach(function (x) { rows.push(['🟡 <b>' + esc(x.name) + "</b> 低于最低库存：" + x.qty + " / " + x.min, x.id, "buy"]); });
    a.cons.forEach(function (x) { rows.push([INV_ST[x.status][0] + " <b>" + esc(x.name) + "</b> " + INV_ST[x.status][1], x.id, "cons"]); });
    h += '<div class="nextbar ' + (a.n ? "t-warn" : "") + '"><div class="sp"><b>' + (a.n ? "⚠️ " + a.n + " 样要处理" : "✅ 没有要处理的") + "</b>"
      + (a.uncounted ? '<div class="muted">还有 ' + a.uncounted + ' 样下 2 周要用的零件<b>没点过货</b>，不知道够不够 <button class="btn ghost sm" onclick="INV.tab=\'stock\';INV.filter=\'uncounted\';invDraw()">去点货</button></div>' : "")
      + '<div class="inv-alert">' + rows.map(function (x) {
        var btn = x[2] === "buy" ? "🛒 补货" : x[2] === "count" ? "🔢 点货" : "改状态";
        return '<div class="al"><span>' + x[0] + '</span><button class="btn sm" onclick="invAct(' + jsq(x[1]) + ',\'' + x[2] + '\')">' + btn + "</button></div>";
      }).join("") + "</div></div></div>";
  }
  h += '<div class="seg" style="margin:8px 0">' + [["stock", "🧰 库存"], ["bom", "📋 每周零件"], ["log", "🧾 纪录"]].map(function (t) { return '<button class="' + (INV.tab === t[0] ? "on" : "") + '" onclick="INV.tab=\'' + t[0] + '\';invDraw()">' + t[1] + "</button>"; }).join("") + "</div>";
  if (INV.tab === "stock") h += invStockHTML(); else if (INV.tab === "bom") h += invBomHTML(); else h += invLogHTML();
  el.innerHTML = h;
  var q = $("invQ"); if (q && INV.qFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); INV.qFocus = false; }
}

/* ---------- 🧰 库存 ---------- */
function invNeedOf(id) { return (INV.d.need || []).filter(function (n) { return n.item_id === id; })[0]; }
function invStockHTML() {
  var d = INV.d, q = INV.q.trim().toLowerCase();
  var bad = {}; (d.alerts.short || []).concat(d.alerts.neg || [], d.alerts.low || [], d.alerts.cons || []).forEach(function (x) { bad[x.id] = 1; });
  var needIds = {}; (d.need || []).forEach(function (n) { needIds[n.item_id] = 1; });
  var list = d.items.filter(function (x) {
    if (q && (x.name + " " + x.loc + " " + x.note).toLowerCase().indexOf(q) < 0) return false;
    if (INV.filter === "all") return true;
    if (INV.filter === "warn") return !!bad[x.id];
    if (INV.filter === "uncounted") return x.cat !== "cons" && !x.counted && needIds[x.id];
    return x.cat === INV.filter;
  });
  var h = '<div class="card"><div class="inv-tool"><input id="invQ" placeholder="🔍 找零件（名称、位置）" value="' + esc(INV.q) + '" oninput="INV.q=this.value;INV.qFocus=true;invDraw()">'
    + '<button class="btn sm" onclick="invEdit(null)">＋ 新增</button>'
    + dots("Excel", [["⬇️ 下载模板", function () { invExcel("tpl"); }], ["⬇️ 导出现在的库存", function () { invExcel("out"); }], ["⬆️ 导入 Excel", invImport, "", "同名的更新数量 / 位置 / 价钱，没有的新增"]]) + "</div>"
    + '<div class="chips" style="margin-top:8px">' + [["all", "全部"], ["part", "零件"], ["tool", "工具"], ["cons", "消耗品"], ["warn", "⚠️ 要注意"], ["uncounted", "🔢 还没点货"]].map(function (f) {
      return '<button class="chip' + (INV.filter === f[0] ? " on" : "") + '" onclick="INV.filter=\'' + f[0] + '\';invDraw()">' + f[1] + "</button>";
    }).join("") + "</div>";
  if (!list.length) h += '<div class="empty">' + (INV.filter === "uncounted" ? "下 2 周要用的都点过货了 👍" : "没有") + "</div>";
  list.forEach(function (x) {
    var sub = [INV_CAT[x.cat], x.loc ? "📍 " + x.loc : "", x.price != null ? "RM " + Number(x.price).toFixed(2) : "", x.min_qty ? "最低 " + x.min_qty : ""].filter(Boolean).join(" · ");
    if (x.cat === "cons") {
      h += '<div class="inv-row" onclick="invOpen(' + jsq(x.id) + ')"><div class="nm"><b>' + esc(x.name) + "</b><small>" + esc(sub) + '</small></div><div class="inv-st" onclick="event.stopPropagation()">'
        + ["ok", "low", "out"].map(function (k) { return '<button class="' + (x.status === k ? "on" : "") + '" onclick="invSetStatus(' + jsq(x.id) + ",'" + k + "')\">" + INV_ST[k][0] + " " + INV_ST[k][1] + "</button>"; }).join("") + "</div></div>";
    } else {
      var n = invNeedOf(x.id), cls = !x.counted ? "unk" : x.qty < 0 || (n && x.qty < n.need) ? "bad" : (x.min_qty && x.qty < x.min_qty) ? "warn" : "";
      h += '<div class="inv-row" onclick="invOpen(' + jsq(x.id) + ')"><div class="nm"><b>' + esc(x.name) + "</b><small>" + esc(sub) + (n ? " · 下 2 周要 " + n.need : "") + '</small></div><div class="inv-qty ' + cls + '">' + (x.counted ? x.qty : "?") + "</div></div>";
    }
  });
  return h + "</div>";
}
function invOpen(id) {
  var x = invItem(id); if (!x) return;
  var uses = INV.d.bom.filter(function (b) { return b.item === id; });
  var logs = INV.d.log.filter(function (l) { return l.item_id === id; }).slice(0, 8);
  var n = invNeedOf(id);
  var h = "<h2>" + esc(x.name) + '</h2><div class="muted">' + esc(INV_CAT[x.cat]) + (x.loc ? " · 📍 " + esc(x.loc) : "") + (x.price != null ? " · RM " + Number(x.price).toFixed(2) + " / 个" : "") + (x.url ? ' · <a href="' + esc(x.url) + '" target="_blank" rel="noopener">购买链接</a>' : "") + "</div>";
  if (x.cat !== "cons") h += '<div class="row" style="margin-top:10px;gap:14px"><div><div class="muted">现在有</div><div class="inv-qty" style="text-align:left">' + (x.counted ? x.qty : "?（还没点货）") + "</div></div>"
    + (n ? '<div><div class="muted">下 2 周最多要</div><div class="inv-qty" style="text-align:left">' + n.need + '</div><div class="muted">' + esc(n.cls + " " + n.week) + "</div></div>" : "") + "</div>";
  if (x.note) h += '<div class="muted" style="margin-top:6px">📝 ' + esc(x.note) + "</div>";
  h += '<div class="actlist acts2" style="margin-top:12px">'
    + (x.cat !== "cons" ? actItemHTML(["🔢 点货", null, "", "直接填现在实际有几个"], "count", 0) + actItemHTML(["🛒 补货", null, "", "买回来了：+数量、花多少钱"], "buy", 1) + actItemHTML(["💥 坏掉 / 弄丢", null, "", "例如：接反烧掉、学生弄丢"], "broken", 2) : "")
    + actItemHTML(["✏️ 改资料", null, "", "名称、分类、位置、最低库存、单价、链接"], "edit", 3) + actItemHTML(["🗑️ 删除", null, "red"], "del", 4) + "</div>";
  if (uses.length) h += '<h3 style="margin:14px 2px 4px">📋 用在哪几周（每人）</h3><div class="inv-chips">' + uses.sort(function (a, b) { return (INV_LEVELS.indexOf(a.level) - INV_LEVELS.indexOf(b.level)) || (parseInt(a.week.slice(1), 10) - parseInt(b.week.slice(1), 10)); }).map(function (u) { return '<span class="inv-chip">' + esc(u.level + " " + u.week) + " ×" + u.qty + "</span>"; }).join("") + "</div>";
  if (logs.length) h += '<h3 style="margin:14px 2px 4px">🧾 最近纪录</h3><div class="evlist">' + logs.map(invLogRow).join("") + "</div>";
  var b = openSheet(h);
  b.querySelectorAll(".ai").forEach(function (btn) { btn.onclick = function () { b.close(); invAct(id, btn.getAttribute("data-k")); }; });
}
function invAct(id, k) {
  if (k === "count") invCountSheet(id); else if (k === "buy") invBuySheet(id); else if (k === "broken") invBrokenSheet(id);
  else if (k === "edit") invEdit(id); else if (k === "del") invDel(id); else if (k === "cons") invOpen(id);
}
function invSheetForm(title, inner, okText, fn) {
  var b = openSheet("<h2>" + title + "</h2>" + inner + '<div class="acts"><button class="btn" id="ivOk">' + okText + '</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivMsg" class="err" style="display:none"></div>');
  b.querySelector("#ivOk").onclick = async function () {
    var btn = this; btn.disabled = true;
    var j = await fn(b);
    if (!j || !j.ok) { var m = b.querySelector("#ivMsg"); m.style.display = ""; m.textContent = (j && j.error) || "不成功"; btn.disabled = false; return; }
    b.close(); if (j.toast) toast(j.toast); invReload();
  };
  var f = b.querySelector("input"); if (f) setTimeout(function () { f.focus(); }, 80);
  return b;
}
async function invRpc(fn, args) { var r = await sb.rpc(fn, args); return r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data; }
function invCountSheet(id) {
  var x = invItem(id);
  invSheetForm("🔢 点货：" + esc(x.name), '<label>现在实际有几个</label><input id="ivN" type="number" min="0" inputmode="numeric" value="' + (x.counted ? x.qty : "") + '">', "✔ 存", async function (b) {
    var n = parseInt(b.querySelector("#ivN").value, 10); if (isNaN(n)) return { ok: false, error: "要填数字" };
    var j = await invRpc("inv_count", { p_id: id, p_qty: n }); j.toast = "🔢 " + x.name + "：" + n; return j;
  });
}
function invBuySheet(id) {
  var x = invItem(id);
  var b = invSheetForm("🛒 补货：" + esc(x.name), '<label>买了几个</label><input id="ivN" type="number" min="1" inputmode="numeric">'
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>单价 RM</label><input id="ivU" type="number" min="0" step="0.01" inputmode="decimal" value="' + (x.price != null ? x.price : "") + '"></div><div style="flex:1"><label>或者 总共 RM</label><input id="ivT" type="number" min="0" step="0.01" inputmode="decimal"></div></div>'
    + '<label class="row" style="gap:6px;margin-top:8px;font-weight:700"><input id="ivK" type="checkbox" checked style="width:auto"> 以后都用这个单价</label>'
    + '<label>备注（可以不填）</label><input id="ivNote" maxlength="60" placeholder="例如：Shopee 某某店">', "🛒 加进库存", async function (bb) {
      var n = parseInt(bb.querySelector("#ivN").value, 10); if (!(n >= 1)) return { ok: false, error: "买了几个？" };
      var u = bb.querySelector("#ivU").value, t = bb.querySelector("#ivT").value;
      var j = await invRpc("inv_buy", { p_id: id, p_qty: n, p_unit: t ? null : (u === "" ? null : Number(u)), p_total: t === "" ? null : Number(t), p_keep: bb.querySelector("#ivK").checked, p_note: bb.querySelector("#ivNote").value });
      if (j.ok) j.toast = "🛒 +" + n + " " + x.name + (j.cost != null ? "（RM " + Number(j.cost).toFixed(2) + "）" : "");
      return j;
    });
  var tIn = b.querySelector("#ivT"), uIn = b.querySelector("#ivU"), nIn = b.querySelector("#ivN");
  tIn.oninput = function () { var n = parseInt(nIn.value, 10); if (tIn.value && n > 0) uIn.value = (Number(tIn.value) / n).toFixed(2); };
}
function invBrokenSheet(id) {
  var x = invItem(id);
  invSheetForm("💥 坏掉 / 弄丢：" + esc(x.name), '<label>几个</label><input id="ivN" type="number" min="1" inputmode="numeric" value="1"><label>原因（可以不填）</label><input id="ivNote" maxlength="60" placeholder="例如：接反烧掉、学生弄丢">', "💥 扣掉", async function (b) {
    var n = parseInt(b.querySelector("#ivN").value, 10); if (!(n >= 1)) return { ok: false, error: "几个？" };
    var j = await invRpc("inv_broken", { p_id: id, p_qty: n, p_note: b.querySelector("#ivNote").value }); j.toast = "💥 −" + n + " " + x.name; return j;
  });
}
function invEdit(id) {
  var x = id ? invItem(id) : { name: "", cat: "part", loc: "", min_qty: 0, price: null, url: "", note: "" };
  invSheetForm(id ? "✏️ 改资料" : "＋ 新增零件", '<label>名称</label><input id="ivName" maxlength="80" value="' + esc(x.name) + '">'
    + '<label>分类</label><select id="ivCat">' + Object.keys(INV_CAT).map(function (k) { return '<option value="' + k + '"' + (x.cat === k ? " selected" : "") + ">" + INV_CAT[k] + (k === "cons" ? "（只记充足 / 快没了 / 没了）" : "") + "</option>"; }).join("") + "</select>"
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>放在哪里</label><input id="ivLoc" maxlength="40" placeholder="例如：B3 抽屉" value="' + esc(x.loc) + '"></div><div style="flex:1"><label>最低库存</label><input id="ivMin" type="number" min="0" inputmode="numeric" value="' + (x.min_qty || 0) + '"></div></div>'
    + '<label>单价 RM</label><input id="ivPrice" type="number" min="0" step="0.01" inputmode="decimal" value="' + (x.price != null ? x.price : "") + '">'
    + '<label>购买链接</label><input id="ivUrl" maxlength="300" placeholder="https://shopee.com.my/…" value="' + esc(x.url) + '">'
    + '<label>备注</label><input id="ivNote" maxlength="120" value="' + esc(x.note) + '">', "✔ 存", async function (b) {
      var pr = b.querySelector("#ivPrice").value;
      var j = await invRpc("inv_save", { p_id: id, p_name: b.querySelector("#ivName").value, p_cat: b.querySelector("#ivCat").value, p_loc: b.querySelector("#ivLoc").value,
        p_min: parseInt(b.querySelector("#ivMin").value, 10) || 0, p_price: pr === "" ? null : Number(pr), p_url: b.querySelector("#ivUrl").value, p_note: b.querySelector("#ivNote").value });
      j.toast = "✔ 存好了"; return j;
    });
}
async function invDel(id) {
  var x = invItem(id);
  var uses = INV.d.bom.filter(function (b) { return b.item === id; }).length;
  if (!(await ask({ title: "删除「" + x.name + "」？", text: uses ? "每周零件清单里有 " + uses + " 个地方用到它，会一起拿掉。" : "纪录会留着。", yes: "删除", danger: true }))) return;
  var j = await invRpc("inv_delete", { p_id: id }); if (!j.ok) { toast(j.error || "不成功", true); return; }
  toast("删除了"); invReload();
}
async function invSetStatus(id, st) { var j = await invRpc("inv_status", { p_id: id, p_status: st }); if (!j.ok) { toast(j.error || "不成功", true); return; } invReload(); }

/* ---------- Excel ---------- */
var INV_COLS = ["名称", "分类", "数量", "位置", "最低库存", "单价", "购买链接"];
async function invExcel(mode) {
  try { await loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"); } catch (e) { alertBox("Excel 工具载入失败，检查网络。"); return; }
  var rows = [INV_COLS];
  if (mode === "tpl") rows.push(["LED（5mm 红黄绿）", "零件", 200, "A1 抽屉", 50, 0.25, "https://shopee.com.my/…"], ["跳线（公公 / 公母）", "消耗品", "", "B2", "", "", ""]);
  else INV.d.items.forEach(function (x) { rows.push([x.name, INV_CAT[x.cat], x.cat === "cons" ? INV_ST[x.status][1] : (x.counted ? x.qty : ""), x.loc, x.min_qty || "", x.price != null ? Number(x.price) : "", x.url]); });
  var wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 30 }, { wch: 8 }, { wch: 8 }, { wch: 14 }, { wch: 10 }, { wch: 8 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws, "零件库存");
  XLSX.writeFile(wb, (mode === "tpl" ? "零件库存_模板" : "零件库存_" + todayMYT()) + ".xlsx");
}
function invImport() {
  var inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xlsx,.xls,.csv";
  inp.onchange = async function () {
    var f = inp.files[0]; if (!f) return;
    try { await loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"); } catch (e) { alertBox("Excel 工具载入失败，检查网络。"); return; }
    var wb = XLSX.read(await f.arrayBuffer()), ws = wb.Sheets[wb.SheetNames[0]];
    var raw = XLSX.utils.sheet_to_json(ws, { defval: "" });
    var rows = raw.map(function (r) {
      var qv = String(r["数量"]).trim();
      return { name: String(r["名称"] || "").trim(), cat: String(r["分类"] || "").trim(), qty: /^\d+$/.test(qv) ? qv : "", loc: String(r["位置"] || "").trim(),
        min: /^\d+$/.test(String(r["最低库存"]).trim()) ? String(r["最低库存"]).trim() : "", price: String(r["单价"]).trim() !== "" && !isNaN(Number(r["单价"])) ? String(Number(r["单价"])) : "", url: String(r["购买链接"] || "").trim() };
    }).filter(function (r) { return r.name; });
    if (!rows.length) { alertBox("读不到资料。第一行要是：" + INV_COLS.join("、")); return; }
    if (!(await ask({ title: "导入 " + rows.length + " 行？", text: "同名的会更新（有填的栏才更新），没有的会新增。", yes: "导入" }))) return;
    var j = await invRpc("inv_import", { p_rows: rows });
    if (!j.ok) { alertBox(j.error || "不成功"); return; }
    toast("⬆️ 新增 " + j.added + "、更新 " + j.updated); invReload();
  };
  inp.click();
}

/* ---------- 📋 每周零件清单 ---------- */
function invBomOf(lv, wk) { return INV.d.bom.filter(function (b) { return b.level === lv && b.week === wk; }); }
function invBomHTML() {
  var h = '<div class="card"><div class="row" style="justify-content:space-between"><b>每个学生做那一周的作品要用的零件</b>' + tipI("带回家「确定」时照这里扣；也用来算下 2 周够不够（× 班上人数）。草稿是照每周教案的【准备】自动建的，期末这种「按选题」的周是空的，可以自己加。面包板、工具不放进来。") + "</div>"
    + '<div class="seg" style="margin:8px 0">' + INV_LEVELS.map(function (l) { return '<button class="' + (INV.lv === l ? "on" : "") + '" onclick="INV.lv=\'' + l + '\';invDraw()">' + l + "</button>"; }).join("") + "</div>";
  for (var i = 1; i <= 36; i++) {
    var wk = "W" + i, b = invBomOf(INV.lv, wk), tp = typeof topicOf === "function" ? topicOf(INV.lv, wk) : "";
    h += '<div class="inv-wk" onclick="invBomEdit(\'' + wk + '\')"><span class="w">' + wk + '</span><div class="t"><b>' + esc(tp || "—") + "</b>"
      + (b.length ? '<div class="inv-chips">' + b.map(function (x) { var it = invItem(x.item); return '<span class="inv-chip">' + esc(it ? it.name : x.item) + " ×" + x.qty + "</span>"; }).join("") + "</div>" : '<div class="muted" style="font-size:12.5px;margin-top:3px">没有零件清单（带回家不会扣）</div>') + "</div></div>";
  }
  return h + "</div>";
}
function invBomEdit(wk) {
  var lv = INV.lv, rows = invBomOf(lv, wk).map(function (x) { return { item: x.item, qty: x.qty }; });
  var opts = INV.d.items.filter(function (x) { return x.cat === "part"; });
  function rowHTML(r, i) {
    return '<div class="inv-bomrow"><select data-i="' + i + '" class="ivSel">' + '<option value="">— 选零件 —</option>' + opts.map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === r.item ? " selected" : "") + ">" + esc(o.name) + "</option>"; }).join("") + "</select>"
      + '<input data-i="' + i + '" class="ivQty" type="number" min="1" max="99" inputmode="numeric" value="' + r.qty + '"><button class="btn ghost sm" data-del="' + i + '">✕</button></div>';
  }
  var b = openSheet("<h2>📋 " + esc(lv + " " + wk) + "</h2><div class=\"muted\">" + esc(typeof topicOf === "function" ? topicOf(lv, wk) : "") + " · 每个学生</div><div id=\"ivRows\"></div>"
    + '<button class="btn ghost sm" id="ivAdd" style="margin-top:10px">＋ 加一样</button><div class="acts"><button class="btn" id="ivSave">✔ 存</button><button class="btn ghost" onclick="closeSheets()">取消</button></div>');
  function paint() {
    var box = b.querySelector("#ivRows"); box.innerHTML = rows.map(rowHTML).join("") || '<div class="muted" style="margin-top:8px">还没有零件</div>';
    box.querySelectorAll(".ivSel").forEach(function (s) { s.onchange = function () { rows[+s.getAttribute("data-i")].item = s.value; }; });
    box.querySelectorAll(".ivQty").forEach(function (s) { s.oninput = function () { rows[+s.getAttribute("data-i")].qty = parseInt(s.value, 10) || 1; }; });
    box.querySelectorAll("[data-del]").forEach(function (s) { s.onclick = function () { rows.splice(+s.getAttribute("data-del"), 1); paint(); }; });
  }
  paint();
  b.querySelector("#ivAdd").onclick = function () { rows.push({ item: "", qty: 1 }); paint(); };
  b.querySelector("#ivSave").onclick = async function () {
    var items = {}, out = [];
    rows.forEach(function (r) { if (r.item) items[r.item] = (items[r.item] || 0) + Math.max(1, Math.min(99, r.qty || 1)); });
    Object.keys(items).forEach(function (k) { out.push({ item: k, qty: items[k] }); });
    var j = await invRpc("inv_bom_set", { p_level: lv, p_week: wk, p_items: out });
    if (!j.ok) { toast(j.error || "不成功", true); return; }
    b.close(); toast("✔ " + lv + " " + wk + " 存好了"); invReload();
  };
}

/* ---------- 🧾 纪录 ---------- */
function invLogRow(l) {
  var who = l.student_name ? "（" + esc(l.student_name) + "）" : "";
  var amt = l.kind === "nobom" ? "" : (l.delta > 0 ? "+" : "") + l.delta + " ";
  return '<div class="ev"><span>' + esc(INV_LOGK[l.kind] || l.kind) + " " + (l.item_name ? "<b>" + esc(l.item_name) + "</b> " : "") + esc(amt) + who
    + (l.cost != null ? " · RM " + Number(l.cost).toFixed(2) : "") + (l.note ? ' <span class="muted">' + esc(l.note) + "</span>" : "") + (l.undone ? ' <span class="pill">已补回</span>' : "") + "</span><small>" + esc(String(l.at).slice(5, 16).replace("T", " ")) + "</small></div>";
}
function invLogHTML() {
  var d = INV.d, logs = d.log.filter(function (l) { return INV.logk === "all" || l.kind === INV.logk || (INV.logk === "takehome" && l.kind === "takehome_undo"); });
  var h = '<div class="card"><h3 style="margin-top:0">💰 每个月买零件花了多少</h3>' + (d.spend.length ? '<div class="inv-chips">' + d.spend.map(function (s) { return '<span class="inv-chip" style="font-size:13.5px">' + esc(s.m) + "：RM " + Number(s.sum).toFixed(2) + "</span>"; }).join("") + "</div>" : '<div class="muted">还没有补货纪录</div>') + "</div>";
  h += '<div class="card"><div class="chips">' + [["all", "全部"], ["buy", "🛒 补货"], ["takehome", "📦 带回家"], ["broken", "💥 坏掉"], ["count", "🔢 点货"], ["nobom", "⚠️ 没清单"]].map(function (f) {
    return '<button class="chip' + (INV.logk === f[0] ? " on" : "") + '" onclick="INV.logk=\'' + f[0] + '\';invDraw()">' + f[1] + "</button>";
  }).join("") + "</div>" + (logs.length ? '<div class="evlist" style="margin-top:8px">' + logs.map(invLogRow).join("") + "</div>" : '<div class="empty">没有纪录</div>') + '<div class="muted" style="margin-top:8px">显示最近 300 笔</div></div>';
  return h;
}
