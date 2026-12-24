/* 自动工程实作课 · 🧰 零件库存（setup3m.sql + setup3z.sql）—— 只有老师页
   零件 / 工具记数量；消耗品（跳线、焊锡…）只记「充足 / 快没了 / 没了」
   上课不扣；老师在带回家页按「📦 实体交付」确认之后才照作品的带回家清单扣（预览 → 确认 → 可撤销）
   补货、损坏、点货、交付都有纪录；下 2 周不够用、低于最低库存会亮红点 */

var INV = { alertN: 0, d: null, tab: "stock", filter: "all", q: "", lv: "", logk: "all", at: 0 };
var INV_CAT = { part: "零件", tool: "工具", cons: "消耗品" };
var INV_ST = { ok: ["🟢", "充足"], low: ["🟡", "快没了"], out: ["🔴", "没了"] };
var INV_LOGK = { buy: "🛒 补货", takehome: "📦 带回家（旧）", takehome_undo: "↩️ 取消带回家（旧）", broken: "💥 坏掉 / 弄丢", count: "🔢 点货", nobom: "⚠️ 没有零件清单", deliver: "📦 实体交付", deliver_undo: "↩️ 撤销交付" };
var INV_SHARE = { own: "个人专属", shared: "共享", na: "不适用" };
var INV_PST = { draft: ["🟡", "待确认"], ok: ["✅", "已确认"], nomat: ["⚪", "无需实体材料"], off: ["⏸", "停用"] };
function invRM(v) { if (v == null || v === "") return ""; var n = Number(v); return "RM " + (Math.round(n * 100) === n * 100 ? n.toFixed(2) : String(+n.toFixed(4))); }
function invUuid() { return crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); }); }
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
    + ".inv-tool{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}.inv-tool input{flex:1;min-width:160px}"
    + ".inv-row.off{opacity:.55}.inv-unit{font-size:12px;color:var(--ink3);font-weight:700;margin-left:2px}"
    + ".inv-cnt{display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid var(--line)}.inv-cnt .nm{flex:1;min-width:0}.inv-cnt .nm small{display:block;color:var(--ink3);font-size:12px}.inv-cnt input{width:86px;text-align:right}.inv-cnt.chg{background:var(--accent-soft)}"
    + ".inv-tbl{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:8px}.inv-tbl th,.inv-tbl td{padding:6px 6px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}.inv-tbl th:first-child,.inv-tbl td:first-child{text-align:left;white-space:normal}.inv-tbl tr.bad td{color:var(--bad);font-weight:800}.inv-tbl tr.cons td{color:var(--ink3)}"
    + ".inv-line{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border:1px solid var(--line);border-radius:12px;margin-top:6px;background:var(--panel)}.inv-line.bad{border-color:var(--bad)}.inv-line .sp{flex:1;min-width:0}.inv-line small{display:block;color:var(--ink3)}"
    + ".inv-pick{display:flex;gap:8px;align-items:center;padding:7px 4px;border-bottom:1px solid var(--line)}.inv-pick input{width:auto}.inv-pick .sp{flex:1}"
    + "@media (max-width:600px){.inv-tbl .hm{display:none}}";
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
    + "<b>什么时候扣</b>：上课用的不扣（用完收回来）；学生选了带回家也还不扣。东西<b>真的交给学生</b>时，在带回家页按「📦 实体交付」，照那个作品的<b>带回家清单</b>预览、确认后才扣；交错了可以撤销。<br>"
    + "<b>作品 BOM</b>：一个作品一份带回家清单（跨周作品只算一份）。要「已确认」才可以交付。<br>"
    + "<b>可用</b> = 实物 − 学生专属 − 占用。跨周作品中间那星期，前后两堂都会用的零件系统会自己当成还装着。<br>"
    + "<b>🛒 采购</b>：照时间表算接下来要多少（含备品 %），成品化日前 2 周有东西要买会亮红点，可以导出 Excel。<br>"
    + "<b>红点</b>：下 2 周要用的零件 × 班上人数不够、低于你设的最低库存、数量变负数（帐对不上，要点货）、消耗品快没了。<br>"
    + "还没「点货」的零件显示「?」，不当成 0；补货也不会让它变成「点过」。先用「🔢 批量点货」点一次。");
  var am = INV.tab === "alloc";   // V8.9.7：🎒 专属零件变成「作品带回家」底下自己的分页
  if (am) ip = infoPair("每个学生一份<b>专属零件</b>（UNO、面包板…）。发给学生只扣「可用」，实物数量不变；学生离开时可以收回。");
  var tools = am ? '<button class="btn sm" onclick="if(INV.d)invAllocSheet()">＋ 发专属零件给全班</button>' : '<button class="btn ghost sm" onclick="if(INV.d)invCountBulk()">🔢 批量点货</button><button class="btn sm" onclick="if(INV.d)invEdit(null)">＋ 新增零件</button>';
  var tc = typeof thClass === "function" && thClass(); if (tc) INV.acls = tc.id;
  $("app").innerHTML = (typeof thNavHTML === "function" ? thNavHTML(am ? "alloc" : "inv", tools, ip) : moreSeg(am ? "alloc" : "inv") + ip.btn + ip.box) + '<div id="invMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  var r = await sb.rpc("inv_data");
  if (r.error) { $("invMain").innerHTML = '<div class="card"><div class="err">' + esc(/inv_data/.test(r.error.message || "") ? "还没跑 setup3m.sql。" : friendlyDbError(r.error)) + "</div></div>"; return; }
  INV.d = r.data; INV.alertN = r.data.alerts.n || 0; INV.alerts = r.data.alerts; INV.at = Date.now();
  try { var rh = await sb.from("app_settings").select("value").eq("key", "inv_hold").maybeSingle(); INV.hold = (rh && !rh.error && rh.data && rh.data.value) || {}; } catch (e) { INV.hold = {}; }   // 跨周保留（setup_l2_bom.sql）
  paintNav("t", TEACHER_NAV, navActive(), navDots());
  if (!INV.lv) { var lv = (T && T.classes || []).filter(function (c) { return !c.archived && !c.demo; }).map(function (c) { return c.level; }); INV.lv = INV_LEVELS.filter(function (x) { return lv.indexOf(x) >= 0; })[0] || "L1"; }
  invDraw();
}
function invItem(id) { return INV.d && INV.d.items.filter(function (x) { return x.id === id; })[0]; }
async function invReload() { var r = await sb.rpc("inv_data"); if (!r.error) { INV.d = r.data; INV.alertN = r.data.alerts.n || 0; INV.alerts = r.data.alerts; INV.at = Date.now(); paintNav("t", TEACHER_NAV, navActive(), navDots()); invDraw(); } }

function invDraw() {
  var el = $("invMain"), d = INV.d; if (!el || !d) return;
  var a = d.alerts, h = "";
  if (INV.tab === "alloc") { el.innerHTML = invAllocHTML(); return; }
  if (a.daily) h += '<div class="inv-chk" id="invDaily"><i class="p521-dot d-red"></i><b>今天还没确认库存</b><span class="muted">看一眼数量对不对' + (a.daily_last ? " · 上次确认 " + esc(String(a.daily_last).slice(5).replace("-", "/")) : "") + '</span><span class="sp"></span><button class="btn ghost sm" onclick="invCountBulk()">🔢 去点货</button><button class="btn sm" onclick="invDailyOk()">✔ 今天库存正确</button></div>';
  // 提醒（红点的最后一步）
  if ((a.n - (a.daily ? 1 : 0)) > 0 || a.uncounted > 0 || a.draft > 0 || a.pending > 0 || a.buy > 0) {
    var rows = [];
    a.short.forEach(function (x) { rows.push(['🔴 <b>' + esc(x.name) + "</b> 下 2 周不够：" + (x.d ? esc(String(x.d).slice(5).replace("-", "/")) + " " : "") + esc(x.cls) + " " + esc(x.week) + " 要 " + x.need + (x.held ? "（含别班跨周作品占着的 " + x.held + "）" : "") + "，可用 " + x.qty, x.id, "buy"]); });
    a.neg.forEach(function (x) { rows.push(['🔴 <b>' + esc(x.name) + "</b> 变负数（" + x.qty + "）：帐对不上，去点一次货", x.id, "count"]); });
    a.low.forEach(function (x) { rows.push(['🟡 <b>' + esc(x.name) + "</b> 低于最低库存：" + x.qty + " / " + x.min, x.id, "buy"]); });
    a.cons.forEach(function (x) { rows.push([INV_ST[x.status][0] + " <b>" + esc(x.name) + "</b> " + INV_ST[x.status][1], x.id, "cons"]); });
    h += '<div class="nextbar ' + (a.n - (a.daily ? 1 : 0) ? "t-warn" : "") + '"><div class="sp"><b>' + (a.n - (a.daily ? 1 : 0) ? "⚠️ " + (a.n - (a.daily ? 1 : 0)) + " 样要处理" : "✅ 没有要处理的") + "</b>"
      + (a.buy ? '<div><b><i class="p521-dot d-orange"></i>🛒 成品化 ' + esc(String(a.fin).slice(5).replace("-", "/")) + ' 前要买 ' + a.buy + ' 样</b> <button class="btn sm" onclick="INV.tab=\'buy\';INV.buyDays=\'fin\';invDraw()">看采购建议</button></div>' : "")
      + (a.draft ? '<div class="muted"><i class="p521-dot d-purple"></i>📋 ' + a.draft + ' 个作品的带回家清单还没确认（没确认就不能交付） <button class="btn ghost sm" onclick="INV.tab=\'proj\';invDraw()">去确认</button></div>' : "")
      + (a.pending ? '<div class="muted">📦 ' + a.pending + ' 件带回家还没实体交付（交给学生时去带回家页按「📦 实体交付」）</div>' : "")
      + (a.uncounted ? '<div class="muted">还有 ' + a.uncounted + ' 样下 2 周要用的零件<b>没点过货</b>，不知道够不够 <button class="btn ghost sm" onclick="INV.tab=\'stock\';INV.filter=\'uncounted\';invDraw()">去点货</button></div>' : "")
      + '<div class="inv-alert">' + rows.map(function (x) {
        var btn = x[2] === "buy" ? "🛒 补货" : x[2] === "count" ? "🔢 点货" : "改状态";
        return '<div class="al"><span>' + x[0] + '</span><button class="btn sm" onclick="invAct(' + jsq(x[1]) + ',\'' + x[2] + '\')">' + btn + "</button></div>";
      }).join("") + "</div></div></div>";
  }
  h += '<div class="seg" style="margin:8px 0">' + [["stock", "🧰 库存"], ["bom", "📋 每周零件"], ["proj", "📦 作品 BOM"], ["buy", "🛒 采购"], ["deliv", "🎁 交付"], ["log", "🧾 纪录"]].map(function (t) { return '<button class="' + (INV.tab === t[0] ? "on" : "") + '" onclick="INV.tab=\'' + t[0] + '\';invDraw()">' + t[1] + "</button>"; }).join("") + "</div>";
  if (INV.tab === "stock") h += invStockHTML(); else if (INV.tab === "bom") h += invBomHTML(); else if (INV.tab === "proj") h += invProjHTML(); else if (INV.tab === "deliv") h += invDelivHTML(); else if (INV.tab === "alloc") h += invAllocHTML(); else if (INV.tab === "buy") { h += '<div id="invBuy"><div class="card"><div class="muted">算采购建议中…</div></div></div>'; setTimeout(invBuyLoad, 0); } else h += invLogHTML();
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
    if (q && (x.name + " " + (x.en || "") + " " + x.loc + " " + x.note).toLowerCase().indexOf(q) < 0) return false;
    if (INV.filter === "off") return x.active === false;
    if (x.active === false) return false;
    if (INV.filter === "all") return true;
    if (INV.filter === "warn") return !!bad[x.id];
    if (INV.filter === "uncounted") return x.cat !== "cons" && !x.counted;
    return x.cat === INV.filter;
  });
  var h = '<div class="card"><div class="inv-tool"><input id="invQ" placeholder="🔍 找零件（名称、位置）" value="' + esc(INV.q) + '" oninput="INV.q=this.value;INV.qFocus=true;invDraw()">'
    + ''
    + dots("Excel", [["⬇️ 下载模板", function () { invExcel("tpl"); }], ["⬇️ 导出现在的库存", function () { invExcel("out"); }], ["⬆️ 导入 Excel", invImport, "", "同名的更新数量 / 位置 / 价钱，没有的新增"]]) + "</div>"
    + '<div class="chips" style="margin-top:8px">' + [["all", "全部"], ["part", "零件"], ["tool", "工具"], ["cons", "消耗品"], ["warn", "⚠️ 要注意"], ["uncounted", "🔢 还没点货"], ["off", "⏸ 停用"]].map(function (f) {
      return '<button class="chip' + (INV.filter === f[0] ? " on" : "") + '" onclick="INV.filter=\'' + f[0] + '\';invDraw()">' + f[1] + "</button>";
    }).join("") + "</div>";
  if (!list.length) h += '<div class="empty">' + (INV.filter === "uncounted" ? "全部都点过货了 👍" : "没有") + "</div>";
  list.forEach(function (x) {
    var sub = [INV_CAT[x.cat], x.share ? INV_SHARE[x.share] : "", x.loc ? "📍 " + x.loc : "", x.price != null ? invRM(x.price) + " / " + (x.unit || "个") : "", x.min_qty ? "最低 " + x.min_qty : "", x.plan_qty != null ? "计划采购 " + x.plan_qty : ""].filter(Boolean).join(" · ");
    if (x.cat === "cons") {
      h += '<div class="inv-row" onclick="invOpen(' + jsq(x.id) + ')"><div class="nm"><b>' + esc(x.name) + "</b><small>" + esc(sub) + '</small></div><div class="inv-st" onclick="event.stopPropagation()">'
        + ["ok", "low", "out"].map(function (k) { return '<button class="' + (x.status === k ? "on" : "") + '" onclick="invSetStatus(' + jsq(x.id) + ",'" + k + "')\">" + INV_ST[k][0] + " " + INV_ST[k][1] + "</button>"; }).join("") + "</div></div>";
    } else {
      var n = invNeedOf(x.id), cls = !x.counted ? "unk" : x.qty < 0 || (n && x.qty < n.need) ? "bad" : (x.min_qty && x.qty < x.min_qty) ? "warn" : "";
      h += '<div class="inv-row' + (x.active === false ? " off" : "") + '" onclick="invOpen(' + jsq(x.id) + ')"><div class="nm"><b>' + esc(x.name) + "</b><small>" + esc(sub) + (n ? " · 下 2 周要 " + n.need : "") + (x.counted && (x.alloc || x.occ) ? " · 可用 " + x.avail + "（专属 " + (x.alloc || 0) + "、占用 " + (x.occ || 0) + "）" : "") + '</small></div><div class="inv-qty ' + cls + '" title="' + (x.counted ? "" : "还没点货：数量不知道") + '">' + (x.counted ? x.qty : "?") + '<span class="inv-unit">' + esc(x.unit || "") + "</span></div></div>";
    }
  });
  return h + "</div>";
}
function invOpen(id) {
  var x = invItem(id); if (!x) return;
  var uses = INV.d.bom.filter(function (b) { return b.item === id; });
  var logs = INV.d.log.filter(function (l) { return l.item_id === id; }).slice(0, 8);
  var n = invNeedOf(id);
  var projs = (INV.d.proj_items || []).filter(function (p) { return p.item === id; }).map(function (p) { var pr = invProj(p.proj); return pr ? { pr: pr, qty: p.qty } : null; }).filter(Boolean);
  var h = "<h2>" + esc(x.name) + (x.active === false ? ' <span class="pill">⏸ 停用</span>' : "") + '</h2><div class="muted">' + esc(INV_CAT[x.cat]) + (x.en ? " · " + esc(x.en) : "") + (x.spec ? " · " + esc(x.spec) : "") + (x.share ? " · " + esc(INV_SHARE[x.share]) : "") + (x.loc ? " · 📍 " + esc(x.loc) : "") + (x.price != null ? " · " + invRM(x.price) + " / " + esc(x.unit || "个") : "") + (x.plan_qty != null ? " · 计划采购 " + x.plan_qty : "") + (x.url ? ' · <a href="' + esc(x.url) + '" target="_blank" rel="noopener">购买链接</a>' : "") + "</div>";
  if (x.cat !== "cons") h += '<div class="row" style="margin-top:10px;gap:14px"><div><div class="muted">实物</div><div class="inv-qty" style="text-align:left">' + (x.counted ? x.qty : "?（还没点货）") + "</div></div>"
    + (x.counted && (x.alloc || x.occ) ? '<div><div class="muted">可用</div><div class="inv-qty" style="text-align:left">' + x.avail + '</div><div class="muted">专属 ' + (x.alloc || 0) + " · 占用 " + (x.occ || 0) + "</div></div>" : "")
    + (n ? '<div><div class="muted">下 2 周同一时间最多要</div><div class="inv-qty" style="text-align:left">' + n.need + '</div><div class="muted">' + esc((n.d ? String(n.d).slice(5).replace("-", "/") + " " : "") + n.cls + " " + n.week) + (n.held ? " · 含别班跨周作品 " + n.held : "") + "</div></div>" : "") + "</div>";
  if (x.note) h += '<div class="muted" style="margin-top:6px">📝 ' + esc(x.note) + "</div>";
  h += '<div class="actlist acts2" style="margin-top:12px">'
    + (x.cat !== "cons" ? actItemHTML(["🔢 点货", null, "", "直接填现在实际有几个"], "count", 0) + actItemHTML(["🛒 补货", null, "", "买回来了：+数量、花多少钱"], "buy", 1) + actItemHTML(["💥 坏掉 / 弄丢", null, "", "例如：接反烧掉、学生弄丢"], "broken", 2) : "")
    + actItemHTML(["✏️ 改资料", null, "", "名称、分类、单位、位置、最低库存、单价、计划采购"], "edit", 3)
    + (x.active === false ? actItemHTML(["↩ 恢复使用", null, ""], "restore", 4) : actItemHTML(["🗑️ 停用 / 删除", null, "red", "有纪录或清单用到的只会停用，历史不会不见"], "del", 4)) + "</div>";
  if (projs.length) h += '<h3 style="margin:14px 2px 4px">📦 用在哪些作品（带回家清单，每件）</h3><div class="inv-chips">' + projs.map(function (p) { return '<button type="button" class="inv-chip" onclick="closeSheets();invProjEdit(' + jsq(p.pr.id) + ')">' + esc(p.pr.level + " " + p.pr.name) + " ×" + p.qty + " " + INV_PST[p.pr.status][0] + "</button>"; }).join("") + "</div>";
  if (uses.length) h += '<h3 style="margin:14px 2px 4px">📋 上课用在哪几周（每人）</h3><div class="inv-chips">' + uses.sort(function (a, b) { return (INV_LEVELS.indexOf(a.level) - INV_LEVELS.indexOf(b.level)) || (parseInt(a.week.slice(1), 10) - parseInt(b.week.slice(1), 10)); }).map(function (u) { return '<span class="inv-chip">' + esc(u.level + " " + u.week) + " ×" + u.qty + "</span>"; }).join("") + "</div>";
  if (logs.length) h += '<h3 style="margin:14px 2px 4px">🧾 最近纪录</h3><div class="evlist">' + logs.map(invLogRow).join("") + "</div>";
  var b = openSheet(h);
  b.querySelectorAll(".ai").forEach(function (btn) { btn.onclick = function () { b.close(); invAct(id, btn.getAttribute("data-k")); }; });
}
function invAct(id, k) {
  if (k === "count") invCountSheet(id); else if (k === "buy") invBuySheet(id); else if (k === "broken") invBrokenSheet(id);
  else if (k === "edit") invEdit(id); else if (k === "del") invDel(id); else if (k === "cons") invOpen(id);
  else if (k === "restore") invRpc("inv_restore", { p_id: id }).then(function (j) { if (j.ok) { toast("↩ 恢复使用"); invReload(); } else toast(j.error || "不成功", true); });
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
  var b = invSheetForm("🛒 补货：" + esc(x.name), (x.counted ? "" : '<div class="nextbar t-warn"><div class="sp"><b>这个零件还没点过货</b><div class="muted">会记下「买了几个、花多少」，但旧的库存还是不知道，数量继续显示「?」。东西到齐后去点一次货。</div></div></div>') + '<label>买了几个（' + esc(x.unit || "个") + '）</label><input id="ivN" type="number" min="1" inputmode="numeric">'
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>单价 RM</label><input id="ivU" type="number" min="0" step="0.01" inputmode="decimal" value="' + (x.price != null ? x.price : "") + '"></div><div style="flex:1"><label>或者 总共 RM</label><input id="ivT" type="number" min="0" step="0.01" inputmode="decimal"></div></div>'
    + '<label class="row" style="gap:6px;margin-top:8px;font-weight:700"><input id="ivK" type="checkbox" checked style="width:auto"> 以后都用这个单价</label>'
    + '<label>备注（可以不填）</label><input id="ivNote" maxlength="60" placeholder="例如：Shopee 某某店">', "🛒 加进库存", async function (bb) {
      var n = parseInt(bb.querySelector("#ivN").value, 10); if (!(n >= 1)) return { ok: false, error: "买了几个？" };
      var u = bb.querySelector("#ivU").value, t = bb.querySelector("#ivT").value;
      var j = await invRpc("inv_buy", { p_id: id, p_qty: n, p_unit: t ? null : (u === "" ? null : Number(u)), p_total: t === "" ? null : Number(t), p_keep: bb.querySelector("#ivK").checked, p_note: bb.querySelector("#ivNote").value });
      if (j.ok) j.toast = "🛒 +" + n + " " + x.name + (j.cost != null ? "（RM " + Number(j.cost).toFixed(2) + "）" : "") + (j.counted === false ? " · 记得点货" : "");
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
  var x = id ? invItem(id) : { name: "", cat: "part", unit: "个", en: "", spec: "", loc: "", min_qty: 0, price: null, url: "", note: "", plan_qty: null, share: null };
  var lvProj = (INV.d.proj || []).filter(function (p) { return p.status !== "off"; });
  var b = invSheetForm(id ? "✏️ 改资料" : "＋ 新增零件", '<label>名称</label><input id="ivName" maxlength="80" value="' + esc(x.name) + '" autocomplete="off"><div id="ivDup" class="muted" style="font-size:12.5px"></div>'
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:2"><label>分类</label><select id="ivCat">' + Object.keys(INV_CAT).map(function (k) { return '<option value="' + k + '"' + (x.cat === k ? " selected" : "") + ">" + INV_CAT[k] + (k === "cons" ? "（只记充足 / 快没了 / 没了）" : "") + "</option>"; }).join("") + '</select></div><div style="flex:1"><label>单位</label><input id="ivUnit" maxlength="8" value="' + esc(x.unit || "个") + '"></div></div>'
    + (id ? "" : '<label>现在实际有几个（不知道就留空 = 还没点货）</label><input id="ivQty" type="number" min="0" step="1" inputmode="numeric" placeholder="留空 = ?">')
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>单价 RM</label><input id="ivPrice" type="number" min="0" step="0.01" inputmode="decimal" value="' + (x.price != null ? x.price : "") + '"></div><div style="flex:1"><label>最低库存</label><input id="ivMin" type="number" min="0" step="1" inputmode="numeric" value="' + (x.min_qty || 0) + '"></div></div>'
    + '<details style="margin-top:10px"' + (id ? " open" : "") + '><summary style="cursor:pointer;font-weight:800">更多资料（英文名、规格、位置、配置、计划采购、链接）</summary>'
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>英文名</label><input id="ivEn" maxlength="60" value="' + esc(x.en || "") + '"></div><div style="flex:1"><label>规格</label><input id="ivSpec" maxlength="60" value="' + esc(x.spec || "") + '"></div></div>'
    + '<div class="row" style="gap:10px;flex-wrap:nowrap"><div style="flex:1"><label>放在哪里</label><input id="ivLoc" maxlength="40" placeholder="例如：B3 抽屉" value="' + esc(x.loc) + '"></div><div style="flex:1"><label>配置方式</label><select id="ivShare"><option value="">—</option>' + Object.keys(INV_SHARE).map(function (k) { return '<option value="' + k + '"' + (x.share === k ? " selected" : "") + ">" + INV_SHARE[k] + "</option>"; }).join("") + "</select></div></div>"
    + '<label>采购备品 %（建议采购时多买几成）</label><input id="ivSpare" type="number" min="0" max="300" step="5" inputmode="numeric" value="' + (x.spare_pct != null ? x.spare_pct : 20) + '">'
    + '<label>计划采购（一年）</label><input id="ivPlan" type="number" min="0" step="1" inputmode="numeric" value="' + (x.plan_qty != null ? x.plan_qty : "") + '" placeholder="只是计划，不会算进库存">'
    + '<label>购买链接</label><input id="ivUrl" maxlength="300" placeholder="https://shopee.com.my/…" value="' + esc(x.url) + '">'
    + '<label>备注</label><input id="ivNote" maxlength="200" value="' + esc(x.note) + '"></details>'
    + (id ? "" : '<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:800">关联到作品的带回家清单（可以不选，之后再加）</summary><div class="muted" style="font-size:12.5px">勾选的作品会加上这个零件（每件几个）。</div>'
      + lvProj.map(function (p) { return '<label class="inv-pick"><input type="checkbox" class="ivPj" value="' + esc(p.id) + '"><span class="sp">' + esc(p.level + " · " + p.name) + ' <small class="muted">' + esc((p.weeks || []).join("、")) + " " + INV_PST[p.status][1] + '</small></span><input type="number" min="1" step="1" value="1" class="ivPjQ" data-p="' + esc(p.id) + '" style="width:64px"></label>'; }).join("") + "</details>"),
    "✔ 存", async function (bb) {
      var v = function (s) { var e = bb.querySelector(s); return e ? e.value.trim() : ""; };
      var cat = v("#ivCat");
      var j = await invRpc("inv_save2", { p: { id: id || "", name: v("#ivName"), cat: cat, unit: v("#ivUnit"), en: v("#ivEn"), spec: v("#ivSpec"), loc: v("#ivLoc"), min: v("#ivMin") || "0", price: v("#ivPrice"), url: v("#ivUrl"), note: v("#ivNote"), plan_qty: v("#ivPlan"), share: v("#ivShare"), qty: id ? "" : v("#ivQty") } });
      if (!j.ok) return j;
      var sp = v("#ivSpare"); if (sp !== "" && +sp !== (x.spare_pct != null ? x.spare_pct : 20)) { var k0 = await invRpc("inv_spare", { p_id: j.id, p_pct: parseInt(sp, 10) }); if (!k0.ok) return k0; }
      if (!id) {
        var picks = [].slice.call(bb.querySelectorAll(".ivPj:checked")).map(function (c) { return c.value; });
        if (picks.length && cat === "tool") { j.toast = "✔ 存好了 · 工具不放进带回家清单"; return j; }
        for (var i = 0; i < picks.length; i++) {
          var pid = picks[i], pr = invProj(pid), q = parseInt((bb.querySelector('.ivPjQ[data-p="' + pid + '"]') || {}).value, 10) || 1;
          var items = invProjItems(pid).map(function (r) { return { item: r.item, qty: r.qty }; }).concat([{ item: j.id, qty: q }]);
          var k = await invRpc("inv_proj_save", { p_id: pid, p_items: items, p_status: pr.status === "ok" ? "draft" : pr.status, p_note: null });
          if (!k.ok) { toast(pr.name + "：" + (k.error || "关联不成功"), true); }
        }
        if (picks.length) { j.toast = "✔ 存好了 · 加进 " + picks.length + " 个作品（那些清单变回「待确认」）"; return j; }
      }
      j.toast = "✔ 存好了"; return j;
    });
  var nm = b.querySelector("#ivName"), dupBox = b.querySelector("#ivDup");
  nm.addEventListener("input", function () {
    var q = nm.value.trim().toLowerCase(); if (q.length < 2) { dupBox.innerHTML = ""; return; }
    var hits = INV.d.items.filter(function (o) { return o.id !== id && (o.name.toLowerCase().indexOf(q) >= 0 || (o.en || "").toLowerCase().indexOf(q) >= 0); }).slice(0, 4);
    dupBox.innerHTML = hits.length ? "已经有：" + hits.map(function (o) { return '<a href="javascript:void 0" data-o="' + esc(o.id) + '">' + esc(o.name) + "</a>"; }).join("、") + " → 是同一样的话直接补货，不要新增" : "";
    dupBox.querySelectorAll("[data-o]").forEach(function (a) { a.onclick = function () { closeSheets(true); invBuySheet(a.getAttribute("data-o")); }; });
  });
}
async function invDel(id) {
  var x = invItem(id);
  var uses = INV.d.bom.filter(function (b) { return b.item === id; }).length + (INV.d.proj_items || []).filter(function (p) { return p.item === id; }).length;
  var hasLog = INV.d.log.some(function (l) { return l.item_id === id; });
  if (!(await ask({ title: (uses || hasLog ? "停用" : "删除") + "「" + x.name + "」？", text: uses || hasLog ? "有清单或纪录用到它，所以只会停用：库存列表看不到，历史和清单都留着，之后可以恢复。" : "没有任何纪录或清单用到它，会真的删掉。", yes: uses || hasLog ? "停用" : "删除", danger: true }))) return;
  var j = await invRpc("inv_delete", { p_id: id }); if (!j.ok) { toast(j.error || "不成功", true); return; }
  toast(j.archived ? "⏸ 停用了（在「停用」里可以恢复）" : "删除了"); invReload();
}
async function invSetStatus(id, st) { var j = await invRpc("inv_status", { p_id: id, p_status: st }); if (!j.ok) { toast(j.error || "不成功", true); return; } invReload(); }

/* ---------- Excel ---------- */
var INV_COLS = ["名称", "分类", "数量", "位置", "最低库存", "单价", "购买链接"];
var INV_COLS_OUT = INV_COLS.concat(["单位", "英文名", "规格", "配置", "计划采购", "状态"]);
async function invExcel(mode) {
  try { await loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"); } catch (e) { alertBox("Excel 工具载入失败，检查网络。"); return; }
  var rows = [mode === "tpl" ? INV_COLS : INV_COLS_OUT];
  if (mode === "tpl") rows.push(["LED（5mm 红黄绿）", "零件", 200, "A1 抽屉", 50, 0.25, "https://shopee.com.my/…"], ["跳线（公公 / 公母）", "消耗品", "", "B2", "", "", ""]);
  else INV.d.items.forEach(function (x) { rows.push([x.name, INV_CAT[x.cat], x.cat === "cons" ? INV_ST[x.status][1] : (x.counted ? x.qty : ""), x.loc, x.min_qty || "", x.price != null ? Number(x.price) : "", x.url, x.unit || "", x.en || "", x.spec || "", x.share ? INV_SHARE[x.share] : "", x.plan_qty != null ? x.plan_qty : "", x.active === false ? "停用" : (x.cat !== "cons" && !x.counted ? "还没点货" : "")]); });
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
  var h = '<div class="card"><div class="row" style="justify-content:space-between"><b>每个学生做那一周的作品要用的零件</b>' + tipI("上课要准备的零件（不扣库存），用来算下 2 周够不够（× 班上人数）。带回家扣库存是看「📦 作品 BOM」。草稿是照每周教案的【准备】自动建的，期末这种「按选题」的周是空的，可以自己加。面包板、工具不放进来。") + "</div>"
    + '<div class="seg" style="margin:8px 0">' + INV_LEVELS.map(function (l) { return '<button class="' + (INV.lv === l ? "on" : "") + '" onclick="INV.lv=\'' + l + '\';invDraw()">' + l + "</button>"; }).join("") + "</div>";
  for (var i = 1; i <= 36; i++) {
    var wk = "W" + i, b = invBomOf(INV.lv, wk), tp = typeof topicOf === "function" ? topicOf(INV.lv, wk) : "";
    h += '<div class="inv-wk" onclick="invBomEdit(\'' + wk + '\')"><span class="w">' + wk + '</span><div class="t"><b>' + esc(tp || "—") + "</b>"
      + (b.length ? '<div class="inv-chips">' + b.map(function (x) { var it = invItem(x.item); return '<span class="inv-chip">' + esc(it ? it.name : x.item) + " ×" + x.qty + "</span>"; }).join("") + "</div>" : '<div class="muted" style="font-size:12.5px;margin-top:3px">没有零件清单</div>') + "</div></div>";
  }
  return h + "</div>";
}
function invBomEdit(wk) {
  var lv = INV.lv, rows = invBomOf(lv, wk).map(function (x) { return { item: x.item, qty: x.qty }; });
  var opts = INV.d.items.filter(function (x) { return x.cat === "part" && (x.active !== false || rows.some(function (r) { return r.item === x.id; })); });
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
    if (typeof crsAfterBom === "function") crsAfterBom(lv, wk);   // 从 📘 课程编辑页打开的，回去刷新
  };
}

/* ---------- 🧾 纪录 ---------- */
function invLogRow(l) {
  var who = l.student_name ? "（" + esc(l.student_name) + "）" : "";
  var amt = l.kind === "nobom" ? "" : (l.delta > 0 ? "+" : "") + l.delta + " ";
  return '<div class="ev"><span>' + esc(INV_LOGK[l.kind] || l.kind) + " " + (l.item_name ? "<b>" + esc(l.item_name) + "</b> " : "") + esc(amt) + who
    + (l.qty_before != null && l.qty_after != null ? ' <span class="muted">(' + l.qty_before + " → " + l.qty_after + ")</span>" : "") + (l.cost != null ? " · RM " + Number(l.cost).toFixed(2) : "") + (l.note ? ' <span class="muted">' + esc(l.note) + "</span>" : "") + (l.undone ? ' <span class="pill">已补回</span>' : "") + "</span><small>" + esc(String(l.at).slice(5, 16).replace("T", " ")) + (l.kind === "buy" ? ' <button class="btn ghost sm" style="padding:2px 8px;min-height:0" title="删除这笔补货（数量扣回去、钱不再算）" onclick="invLogDel(' + l.id + ')">🗑</button>' : "") + "</small></div>";
}
async function invLogDel(id) {
  var l = INV.d.log.filter(function (x) { return x.id === id; })[0]; if (!l) return;
  if (!(await ask({ title: "删除这笔补货？", text: (l.item_name || "") + " +" + l.delta + (l.cost != null ? "，RM " + Number(l.cost).toFixed(2) : "") + "\n\n库存会扣回 " + l.delta + " 个，每个月花费也会重算。", yes: "删除", danger: true }))) return;
  var j = await invRpc("inv_log_delete", { p_id: id });
  if (!j.ok) { alertBox(j.error || "不成功"); return; }
  toast("🗑 删掉了，库存和花费都重算了"); invReload();
}
function invLogHTML() {
  var d = INV.d, logs = d.log.filter(function (l) { return INV.logk === "all" || l.kind === INV.logk || (INV.logk === "takehome" && (l.kind === "takehome_undo" || l.kind === "nobom")) || (INV.logk === "deliver" && l.kind === "deliver_undo"); });
  var h = '<div class="card"><h3 style="margin-top:0">💰 每个月买零件花了多少</h3>' + (d.spend.length ? '<div class="muted" style="font-size:12.5px">买错 / 记错：在下面纪录的「🛒 补货」那笔按 🗑 删除，这里会重算。</div><div class="inv-chips">' + d.spend.map(function (s) { return '<span class="inv-chip" style="font-size:13.5px">' + esc(s.m) + "：RM " + Number(s.sum).toFixed(2) + "</span>"; }).join("") + "</div>" : '<div class="muted">还没有补货纪录</div>') + "</div>";
  h += '<div class="card"><div class="chips">' + [["all", "全部"], ["buy", "🛒 补货"], ["deliver", "📦 交付"], ["broken", "💥 坏掉"], ["count", "🔢 点货"], ["takehome", "旧的带回家"]].map(function (f) {
    return '<button class="chip' + (INV.logk === f[0] ? " on" : "") + '" onclick="INV.logk=\'' + f[0] + '\';invDraw()">' + f[1] + "</button>";
  }).join("") + "</div>" + (logs.length ? '<div class="evlist" style="margin-top:8px">' + logs.map(invLogRow).join("") + "</div>" : '<div class="empty">没有纪录</div>') + '<div class="muted" style="margin-top:8px">显示最近 300 笔</div></div>';
  return h;
}

async function invDailyOk() {
  var j = await invRpc("inv_daily_ok", {});
  if (!j.ok) { toast(j.error || "不成功", true); return; }
  toast("✔ 今天的库存确认好了"); invReload(); if (typeof refreshDots === "function") refreshDots();
}

/* ---------- 🔢 批量点货：留空 = 不改；0 = 点过、真的没有 ---------- */
function invCountBulk() {
  var vals = {}, f = { q: "", only: true };
  var b = openSheet('<h2>🔢 批量点货</h2><div class="muted">填<b>教室里实际有的总数</b>（包括学生专属在用的、还没拆的作品）。<b>留空 = 不改</b>；填 0 = 点过了、真的没有。可以点一部分先存。</div>'
    + '<div class="inv-tool"><input id="ivCq" placeholder="🔍 找零件"><label class="row" style="gap:6px;font-weight:700"><input id="ivCo" type="checkbox" checked style="width:auto"> 只看还没点货的</label></div>'
    + '<div id="ivCl" style="max-height:52vh;overflow:auto;margin-top:6px"></div>'
    + '<div class="acts"><button class="btn" id="ivCok">预览</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivCmsg" class="err" style="display:none"></div>');
  function list() {
    var q = f.q.toLowerCase();
    return INV.d.items.filter(function (x) { return x.active !== false && x.cat !== "cons" && (!f.only || !x.counted || vals[x.id] != null) && (!q || (x.name + " " + (x.en || "")).toLowerCase().indexOf(q) >= 0); });
  }
  function paint() {
    var L = list(), box = b.querySelector("#ivCl");
    box.innerHTML = L.length ? L.map(function (x) {
      var v = vals[x.id] != null ? vals[x.id] : "";
      return '<div class="inv-cnt' + (v !== "" ? " chg" : "") + '"><div class="nm"><b>' + esc(x.name) + "</b><small>" + esc(INV_CAT[x.cat]) + " · 现在 " + (x.counted ? x.qty : "?") + " " + esc(x.unit || "") + (x.loc ? " · 📍 " + esc(x.loc) : "") + '</small></div><input type="number" min="0" step="1" inputmode="numeric" data-id="' + esc(x.id) + '" value="' + esc(v) + '" placeholder="不改"></div>';
    }).join("") : '<div class="empty">' + (f.only ? "全部都点过货了 👍（取消勾选可以重点）" : "没有") + "</div>";
    box.querySelectorAll("input[data-id]").forEach(function (inp) {
      inp.oninput = function () { var id = inp.getAttribute("data-id"), t = inp.value.trim(); if (t === "") delete vals[id]; else vals[id] = t; inp.closest(".inv-cnt").classList.toggle("chg", t !== ""); };
      inp.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); var all = [].slice.call(box.querySelectorAll("input[data-id]")), i = all.indexOf(inp); if (all[i + 1]) all[i + 1].focus(); } };
    });
  }
  b.querySelector("#ivCq").oninput = function () { f.q = this.value.trim(); paint(); };
  b.querySelector("#ivCo").onchange = function () { f.only = this.checked; paint(); };
  paint();
  b.querySelector("#ivCok").onclick = async function () {
    var msg = b.querySelector("#ivCmsg"), ids = Object.keys(vals);
    msg.style.display = "none";
    if (!ids.length) { msg.style.display = ""; msg.textContent = "还没填任何数量"; return; }
    var badOnes = ids.filter(function (id) { return !/^\d{1,6}$/.test(vals[id]); });
    if (badOnes.length) { msg.style.display = ""; msg.textContent = "数量要 0 以上的整数：" + badOnes.map(function (id) { return invItem(id).name + "「" + vals[id] + "」"; }).join("、"); return; }
    var rows = ids.map(function (id) { var x = invItem(id), n = +vals[id]; return { x: x, n: n }; });
    var txt = rows.map(function (r) { return r.x.name + "：" + (r.x.counted ? r.x.qty : "?") + " → " + r.n; }).join("\n");
    if (!(await ask({ title: "存 " + rows.length + " 样的点货？", text: txt, yes: "存" }))) return;
    var j = await invRpc("inv_count_bulk", { p_rows: rows.map(function (r) { return { id: r.x.id, qty: r.n }; }) });
    if (!j.ok) { msg.style.display = ""; msg.textContent = j.error || "不成功"; return; }
    b.close(); toast("🔢 点好 " + j.n + " 样"); invReload();
  };
}

/* ---------- 📦 作品 BOM（带回家清单） ---------- */
function invProj(id) { return (INV.d.proj || []).filter(function (p) { return p.id === id; })[0]; }
function invProjItems(id) { return (INV.d.proj_items || []).filter(function (p) { return p.proj === id; }); }
function invCourseWorks() {   // 课程表里的作品：同名连续周合成一个
  var out = [];
  Object.keys(typeof CURR !== "undefined" ? CURR : {}).forEach(function (lv) {
    var c = CURR[lv]; if (!c || !c.works) return;
    (c.works || []).forEach(function (w, i) {
      var nm = String(w || "").trim(), kind = (c.kinds || [])[i];
      if (!nm || (kind && kind !== "作品")) return;
      nm = nm.replace(/（.*?）|\(.*?\)/g, "").trim() || nm;
      var last = out[out.length - 1], wk = "W" + (i + 1);
      if (last && last.level === lv && last.name === nm) last.weeks.push(wk);
      else { var ex = out.filter(function (o) { return o.level === lv && o.name === nm; })[0]; if (ex) ex.weeks.push(wk); else out.push({ level: lv, name: nm, weeks: [wk] }); }
    });
  });
  return out;
}
async function invProjSync(lv, silent) {
  lv = lv || INV.lv;
  var list = invCourseWorks().filter(function (w) { return w.level === lv; });
  if (!list.length) { if (!silent) alertBox("课程表还没载入（course.json），等一下再按。"); return 0; }
  var have = {}; (INV.d.proj || []).forEach(function (p) { have[p.level + "|" + p.name] = 1; });
  var add = list.filter(function (w) { return !have[w.level + "|" + w.name]; });
  if (silent) { if (!add.length) return 0; var js = await invRpc("inv_proj_sync", { p_list: list }); if (js.ok) { var r0 = await sb.rpc("inv_data"); if (!r0.error) INV.d = r0.data; } return js.added || 0; }
  if (!(await ask({ title: "从课程表建立 " + lv + " 的作品清单？", text: add.length ? "会新增 " + add.length + " 个作品（草稿 = 那几周上课清单里，每个零件取最多的那一周，不是加起来）。全部是「待确认」，要你看过、按确认才可以交付。已经有的作品不会改。" : "课程表的作品都已经有了，只会更新周次。", yes: "建立" }))) return;
  var j = await invRpc("inv_proj_sync", { p_list: list });
  if (!j.ok) { alertBox(j.error || "不成功"); return; }
  toast("📦 新增 " + j.added + " 个作品草稿"); invReload();
}
function invProjHTML() {
  var ps = (INV.d.proj || []).filter(function (p) { return p.level === INV.lv; });
  var h = '<div class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>每个作品带回家要扣哪些零件（每件）</b><button class="btn ghost sm" onclick="invProjSync()">↻ 从课程表建立作品</button></div>'
    + '<div class="muted" style="font-size:12.5px;margin-top:4px">跨周的作品（例如电子宠物 W11–W12）只有一份清单，照最后装好的实际数量。只有「✅ 已确认」的才可以交付；纯软件的选「无需实体材料」。工具不放进来；消耗品只列出、不扣数量。</div>'
    + '<div class="seg" style="margin:8px 0">' + INV_LEVELS.map(function (l) { return '<button class="' + (INV.lv === l ? "on" : "") + '" onclick="INV.lv=\'' + l + '\';invDraw()">' + l + "</button>"; }).join("") + "</div>";
  if (!ps.length) h += '<div class="empty">' + esc(INV.lv) + ' 还没有作品清单。按上面「从课程表建立作品」。</div>';
  ps.forEach(function (p) {
    var it = invProjItems(p.id), st = INV_PST[p.status];
    h += '<div class="inv-wk" onclick="invProjEdit(' + jsq(p.id) + ')"><span class="w">' + esc((p.weeks || [])[0] || "—") + '</span><div class="t"><b>' + esc(p.name) + (p.gift ? ' <span class="pill ok">🎁 赠送</span>' : "") + ' <span class="pill' + (p.status === "draft" ? " warn" : p.status === "ok" ? " ok" : "") + '">' + st[0] + " " + st[1] + "</span></b>"
      + '<div class="muted" style="font-size:12px">' + esc((p.weeks || []).join("、")) + invProjCost(p.id) + "</div>"
      + (it.length ? '<div class="inv-chips">' + it.map(function (x) { var o = invItem(x.item); return '<span class="inv-chip">' + esc(o ? o.name : x.item) + " ×" + x.qty + (o && o.cat === "cons" ? "（不扣）" : "") + "</span>"; }).join("") + "</div>" : '<div class="muted" style="font-size:12.5px;margin-top:3px">' + (p.status === "nomat" ? "不用实体材料" : "清单是空的") + "</div>") + "</div></div>";
  });
  return h + "</div>";
}
function invProjEdit(pid) {
  var p = invProj(pid); if (!p) return;
  var rows = invProjItems(pid).map(function (x) { return { item: x.item, qty: x.qty }; }), status = p.status;
  var opts = INV.d.items.filter(function (x) { return x.cat !== "tool" && (x.active !== false || rows.some(function (r) { return r.item === x.id; })); });
  var b = openSheet("<h2>📦 " + esc(p.level + " · " + p.name) + "</h2><div class=\"muted\">" + esc((p.weeks || []).join("、")) + " · 每件作品带回家" + (p.gift ? " · 🎁 赠送" : "") + "</div>"
    + (p.note ? '<div class="muted" style="margin-top:4px">📝 ' + esc(p.note) + "</div>" : "")
    + '<div id="ivPr"></div><div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn ghost sm" id="ivPadd">＋ 加一样</button><button class="btn ghost sm" id="ivPgen">↻ 用上课清单重算草稿</button></div>'
    + '<label style="margin-top:12px">状态</label><div class="seg" id="ivPst">' + ["draft", "ok", "nomat", "off"].map(function (k) { return '<button type="button" data-st="' + k + '" class="' + (status === k ? "on" : "") + '">' + INV_PST[k][0] + " " + INV_PST[k][1] + "</button>"; }).join("") + "</div>"
    + '<div class="muted" style="font-size:12px;margin-top:4px">改清单只影响以后的交付，已经交付的照当时的数量。</div>'
    + '<div class="acts"><button class="btn" id="ivPsave">✔ 存</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivPmsg" class="err" style="display:none"></div>');
  function paint() {
    var box = b.querySelector("#ivPr"), cnt = {};
    rows.forEach(function (r) { if (r.item) cnt[r.item] = (cnt[r.item] || 0) + 1; });
    box.innerHTML = rows.map(function (r, i) {
      var o = invItem(r.item);
      return '<div class="inv-bomrow"><select data-i="' + i + '" class="ivSel"><option value="">— 选零件 —</option>' + opts.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === r.item ? " selected" : "") + ">" + esc(x.name) + (x.cat === "cons" ? "（消耗品·不扣）" : "") + "</option>"; }).join("") + "</select>"
        + '<input data-i="' + i + '" class="ivQty" type="number" min="1" max="999" step="1" inputmode="numeric" value="' + r.qty + '"><button class="btn ghost sm" data-del="' + i + '">✕</button></div>'
        + (cnt[r.item] > 1 ? '<div class="err" style="font-size:12px">重复了：存的时候会合并</div>' : "") + (o && o.active === false ? '<div class="muted" style="font-size:12px">⏸ 这个零件停用了</div>' : "");
    }).join("") || '<div class="muted" style="margin-top:8px">还没有零件</div>';
    box.querySelectorAll(".ivSel").forEach(function (s) { s.onchange = function () { rows[+s.getAttribute("data-i")].item = s.value; paint(); }; });
    box.querySelectorAll(".ivQty").forEach(function (s) { s.oninput = function () { rows[+s.getAttribute("data-i")].qty = s.value; }; });
    box.querySelectorAll("[data-del]").forEach(function (s) { s.onclick = function () { rows.splice(+s.getAttribute("data-del"), 1); paint(); }; });
  }
  paint();
  b.querySelector("#ivPadd").onclick = function () { rows.push({ item: "", qty: 1 }); paint(); };
  b.querySelector("#ivPgen").onclick = function () {
    var mx = {};
    INV.d.bom.forEach(function (x) { if (x.level === p.level && (p.weeks || []).indexOf(x.week) >= 0) { var o = invItem(x.item); if (o && o.cat !== "tool") mx[x.item] = Math.max(mx[x.item] || 0, x.qty); } });
    if (mx.uno && !mx.bb && invItem("bb")) mx.bb = 1;   // 带回家的成品要有自己的面包板（专属那份留在中心）
    rows = Object.keys(mx).map(function (k) { return { item: k, qty: mx[k] }; }); status = "draft";
    b.querySelectorAll("#ivPst button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-st") === status); });
    paint(); toast("↻ 草稿：同一个零件取最多的那一周（还没存）");
  };
  b.querySelectorAll("#ivPst button").forEach(function (x) { x.onclick = function () { status = x.getAttribute("data-st"); b.querySelectorAll("#ivPst button").forEach(function (y) { y.classList.toggle("on", y === x); }); }; });
  b.querySelector("#ivPsave").onclick = async function () {
    var msg = b.querySelector("#ivPmsg"), sum = {}, bad = false;
    rows.forEach(function (r) { if (!r.item) return; var q = String(r.qty).trim(); if (!/^\d{1,3}$/.test(q) || +q < 1) bad = true; else sum[r.item] = (sum[r.item] || 0) + (+q); });
    if (bad) { msg.style.display = ""; msg.textContent = "数量要 1–999 的整数"; return; }
    var out = Object.keys(sum).map(function (k) { return { item: k, qty: sum[k] }; });
    var j = await invRpc("inv_proj_save", { p_id: pid, p_items: out, p_status: status, p_note: null });
    if (!j.ok) { msg.style.display = ""; msg.textContent = j.error || "不成功"; return; }
    b.close(); toast("✔ " + p.name + "：" + INV_PST[status][1]); invReload();
  };
}

/* ---------- 🎁 交付纪录 + 撤销 ---------- */
function invDelivHTML() {
  var ds = INV.d.deliv || [];
  var h = '<div class="card"><b>实体交付纪录</b><div class="muted" style="font-size:12.5px">交付要在「带回家」页按「📦 实体交付」。这里看纪录、撤销（登记错误 / 实物退回，各只能撤一次）。</div>';
  if (!ds.length) h += '<div class="empty">还没有交付纪录</div>';
  ds.forEach(function (d) {
    var n = (d.items || []).filter(function (x) { return !x.cons; }).reduce(function (a, x) { return a + (+x.qty || 0); }, 0);
    h += '<div class="inv-line' + (d.status === "undone" ? " " : "") + '" style="cursor:pointer" onclick="invDelivOpen(' + jsq(d.id) + ')"><div class="sp"><b>' + esc(d.student_name || "—") + "</b> · " + esc(d.level + " " + (d.proj_name || d.week)) + (d.kind === "gift" ? ' <span class="pill ok">🎁 赠送</span>' : "") + (d.legacy ? ' <span class="pill">旧纪录</span>' : "")
      + (d.status === "undone" ? ' <span class="pill">↩ 已撤销（' + (d.undo_kind === "returned" ? "实物退回" : "登记错误") + "）</span>" : "") + "<small>" + esc(String(d.at).slice(0, 16).replace("T", " ")) + " · 扣了 " + n + " 件零件" + (d.reason ? " · 调整：" + esc(d.reason) : "") + "</small></div></div>";
  });
  return h + "</div>";
}
function invDelivOpen(id) {
  var d = (INV.d.deliv || []).filter(function (x) { return x.id === id; })[0]; if (!d) return;
  var h = "<h2>📦 " + esc(d.student_name) + " · " + esc(d.level + " " + (d.proj_name || d.week)) + "</h2><div class=\"muted\">" + esc(String(d.at).slice(0, 16).replace("T", " ")) + (d.kind === "gift" ? " · 🎁 赠送" : "") + (d.legacy ? " · 旧的「选了就扣」纪录" : "") + "</div>"
    + '<table class="inv-tbl"><tr><th>零件</th><th>数量</th></tr>' + (d.items || []).map(function (x) { return '<tr class="' + (x.cons ? "cons" : "") + '"><td>' + esc(x.name || x.item) + (x.cons ? "（消耗品·没扣）" : "") + "</td><td>" + x.qty + "</td></tr>"; }).join("") + "</table>"
    + (d.reason ? '<div class="muted" style="margin-top:6px">调整原因：' + esc(d.reason) + "</div>" : "");
  if (d.status === "undone") h += '<div class="okbox" style="margin-top:10px">↩ 已撤销（' + (d.undo_kind === "returned" ? "实物退回" : "登记错误") + "）" + (d.undo_note ? "：" + esc(d.undo_note) : "") + "</div>";
  else h += '<label style="margin-top:12px">撤销原因（可以不填）</label><input id="ivUn" maxlength="80"><div class="acts"><button class="btn ghost" id="ivUe">↩ 登记错误</button><button class="btn ghost" id="ivUr">↩ 实物退回</button></div>'
    + '<div class="muted" style="font-size:12px">撤销会把零件加回库存，交付纪录保留。学生取消选择不等于退回，东西真的拿回来才按「实物退回」。退款 / 免费名额照带回家原本的规则，不会自动改。</div>';
  var b = openSheet(h);
  ["e", "r"].forEach(function (k) {
    var btn = b.querySelector("#ivU" + k); if (!btn) return;
    btn.onclick = async function () {
      if (!(await ask({ title: k === "e" ? "撤销（登记错误）？" : "实物退回？", text: "零件会加回库存。只能撤一次。", yes: "确定" }))) return;
      var j = await invRpc("inv_deliver_undo", { p_id: id, p_kind: k === "e" ? "error" : "returned", p_note: b.querySelector("#ivUn").value.trim() });
      if (!j.ok) { alertBox(j.error || "不成功"); return; }
      b.close(); toast("↩ 撤销了，零件加回库存"); if ($("invMain")) invReload(); if (location.hash === "#/t/takehome") invThMark();
    };
  });
}

/* ---------- 带回家页：📦 实体交付 ---------- */
var INVD = { state: {}, cls: null };
async function invThMark() {   // 在带回家页的每一条纪录上标「已交付 / 待交付」
  var c = typeof thClass === "function" ? thClass() : null; if (!c) return;
  var r = await sb.rpc("inv_deliv_state", { p_class: c.id });
  if (r.error) return;   // 还没跑 setup3z.sql：不显示
  var st = {}; (r.data || []).forEach(function (x) { if (x.takehome_id) st[x.takehome_id] = x; });
  INVD.state = st; INVD.gifts = (r.data || []).filter(function (x) { return x.kind === "gift"; }); INVD.cls = c.id;
  document.querySelectorAll("[data-th-id]").forEach(function (el) {
    var id = el.getAttribute("data-th-id"), rec = (T.takehome || []).filter(function (x) { return x.id === id; })[0], old = el.querySelector(".inv-thp");
    if (old) old.remove();
    if (!rec || (rec.choice !== "now" && rec.choice !== "picked")) return;
    var sp = document.createElement("span"); sp.className = "pill inv-thp " + (st[id] ? "ok" : "warn"); sp.textContent = st[id] ? "✅ 已交付" : "⏳ 待交付";
    var box = el.querySelector(".sp") || el; box.appendChild(document.createTextNode(" ")); box.appendChild(sp);
  });
  var btn = $("invDelivBtn");
  if (btn) {
    var n = (T.takehome || []).filter(function (x) { return x.class_id === c.id && (x.choice === "now" || x.choice === "picked") && !st[x.id]; }).length;
    btn.hidden = false; btn.innerHTML = "📦 实体交付" + (n ? ' <span class="pill warn">' + n + "</span>" : "");
  }
}
async function invDeliverSheet() {
  var c = thClass(); if (!c) return;
  var r = await sb.rpc("inv_data");
  if (r.error) { alertBox(/inv_data/.test(r.error.message || "") ? "还没跑 setup3z.sql。" : friendlyDbError(r.error)); return; }
  INV.d = r.data; await invThMark();
  var studs = studentsOf(c), sid = {}; studs.forEach(function (s) { sid[s.id] = s; });
  var recs = (T.takehome || []).filter(function (x) { return x.class_id === c.id && (x.choice === "now" || x.choice === "picked") && !INVD.state[x.id] && sid[x.student_id]; });
  var gifts = (INV.d.proj || []).filter(function (p) { return p.gift && p.level === c.level && p.status !== "off"; });
  var gotGift = {}; (INVD.gifts || []).forEach(function (g) { gotGift[g.student_id + "|" + g.proj_id] = 1; });
  var rows = [];
  recs.forEach(function (x) { rows.push({ key: "t" + x.id, row: { th: x.id }, label: x.name + " · " + x.week + " " + (x.project || topicOf(c.level, x.week)), on: true }); });
  gifts.forEach(function (p) { studs.forEach(function (s) { if (!gotGift[s.id + "|" + p.id]) rows.push({ key: "g" + s.id + p.id, row: { gift: true, student: s.id, proj: p.id }, label: s.name + " · 🎁 " + p.name + "（赠送）", on: false }); }); });
  if (!rows.length) { alertBox("这个班没有要交付的：学生确定要带回家的都交付了。"); return; }
  var req = null, prev = null;
  var b = openSheet('<h2>📦 实体交付 · ' + esc(c.name) + '</h2><div class="muted">选今天<b>真的交到学生手上</b>的。先预览：照每个作品「已确认」的带回家清单算要扣多少。</div>'
    + '<div class="row" style="gap:6px;margin-top:8px"><button class="btn ghost sm" id="ivDall">全选</button><button class="btn ghost sm" id="ivDnone">全不选</button></div>'
    + '<div id="ivDl" style="max-height:34vh;overflow:auto;margin-top:6px"></div><div id="ivDp"></div>'
    + '<div class="acts"><button class="btn ghost" id="ivDpre">预览</button><button class="btn" id="ivDok" disabled>✔ 确认交付、扣库存</button></div><div id="ivDmsg" class="err" style="display:none"></div>');
  function paintList() {
    b.querySelector("#ivDl").innerHTML = rows.map(function (x, i) {
      return '<label class="inv-pick"><input type="checkbox" data-i="' + i + '"' + (x.on ? " checked" : "") + '><span class="sp">' + esc(x.label) + (x.row.items ? ' <span class="pill warn">已调整</span>' : "") + "</span></label>";
    }).join("");
    b.querySelectorAll("#ivDl input").forEach(function (cb) { cb.onchange = function () { rows[+cb.getAttribute("data-i")].on = cb.checked; dirty(); }; });
  }
  function dirty() { req = null; prev = null; b.querySelector("#ivDok").disabled = true; b.querySelector("#ivDp").innerHTML = ""; }
  function sel() { return rows.filter(function (x) { return x.on; }); }
  async function preview() {
    var msg = b.querySelector("#ivDmsg"); msg.style.display = "none";
    var S = sel(); if (!S.length) { msg.style.display = ""; msg.textContent = "先勾要交付的"; return; }
    var rr = await sb.rpc("inv_deliver_preview", { p_rows: S.map(function (x) { return x.row; }) });
    if (rr.error) { msg.style.display = ""; msg.textContent = friendlyDbError(rr.error); return; }
    prev = rr.data; req = invUuid();
    var bad = prev.lines.filter(function (l) { return !l.ok; });
    var h = '<h3 style="margin:12px 2px 4px">预览</h3>' + prev.lines.map(function (l, i) {
      return '<div class="inv-line' + (l.ok ? "" : " bad") + '"><div class="sp"><b>' + esc(l.name || "") + "</b> · " + esc(l.proj_name || "") + (l.nomat ? " · 无需实体材料" : "")
        + "<small>" + (l.ok ? esc((l.items || []).map(function (y) { return y.name + "×" + y.qty + (y.cons ? "（不扣）" : ""); }).join("、") || "不扣零件") + (l.reason ? " · 调整：" + esc(l.reason) : "") : "⚠ " + esc(l.problem)) + "</small></div>"
        + (l.ok && !l.nomat ? '<button class="btn ghost sm" data-adj="' + i + '">调整</button>' : "") + "</div>";
    }).join("");
    if (prev.items.length) h += '<table class="inv-tbl"><tr><th>零件</th><th class="hm">可用</th><th>要扣</th><th>实物剩</th><th>缺</th></tr>' + prev.items.map(function (a) {
      if (a.cons) return '<tr class="cons"><td>' + esc(a.name) + "（消耗品·只列出）</td><td class=\"hm\">—</td><td>" + a.take + "</td><td>—</td><td>—</td></tr>";
      var unk = !a.counted, short = a.short > 0;
      return '<tr class="' + (unk || short ? "bad" : "") + '"><td>' + esc(a.name) + (a.release ? '<div class="muted" style="font-size:11.5px">含释放这个作品的占用 ' + a.release + "</div>" : "") + (a.alloc ? '<div class="muted" style="font-size:11.5px">学生专属 ' + a.alloc + " 个不动</div>" : "") + '</td><td class="hm">' + (unk ? "?" : a.have) + "</td><td>" + a.take + "</td><td>" + (unk ? "?" : a.after) + "</td><td>" + (unk ? "没点货" : short ? a.short : "") + "</td></tr>";
    }).join("") + "</table>";
    var block = bad.length || prev.blocked;
    if (block) h += '<div class="nextbar t-warn" style="margin-top:8px"><div class="sp"><b>还不能交付</b><div class="muted">' + (bad.length ? "有 " + bad.length + " 件有问题（红框）：取消勾选那几件，或先去确认清单。" : "") + (prev.blocked ? " 有零件不够或还没点货：先去点货 / 补货，或只勾库存够的学生再预览。" : "") + '</div><div class="row" style="gap:6px;margin-top:6px"><button class="btn ghost sm" onclick="closeSheets();go(\'#/t/inv\')">去零件库存</button></div></div></div>';
    b.querySelector("#ivDp").innerHTML = h;
    b.querySelector("#ivDok").disabled = !!block;
    b.querySelectorAll("[data-adj]").forEach(function (x) { x.onclick = function () { adjust(S[+x.getAttribute("data-adj")], prev.lines[+x.getAttribute("data-adj")]); }; });
  }
  function adjust(row, line) {
    var items = (line.items || []).map(function (y) { return { item: y.item, name: y.name, qty: y.qty }; });
    var opts = INV.d.items.filter(function (x) { return x.cat !== "tool" && x.active !== false; });
    var s2 = openSheet("<h2>调整：" + esc(line.name) + "</h2><div class=\"muted\">只改这一次的实际用量（例如挑战版多一个按钮、换型号），标准清单不会变。</div><div id=\"ivAj\"></div>"
      + '<div class="inv-bomrow"><select id="ivAjN"><option value="">＋ 加一样…</option>' + opts.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.name) + "</option>"; }).join("") + "</select></div>"
      + '<label>原因（一定要写）</label><input id="ivAjR" maxlength="80" value="' + esc(row.row.reason || "") + '" placeholder="例如：挑战版多加一个按钮"><div class="acts"><button class="btn" id="ivAjOk">✔ 用这个数量</button>' + (row.row.items ? '<button class="btn ghost" id="ivAjReset">恢复标准清单</button>' : "") + '</div><div id="ivAjM" class="err" style="display:none"></div>');
    function p2() {
      s2.querySelector("#ivAj").innerHTML = items.map(function (y, i) { return '<div class="inv-bomrow"><span style="flex:1">' + esc(y.name) + '</span><input type="number" min="0" step="1" data-i="' + i + '" value="' + y.qty + '"></div>'; }).join("");
      s2.querySelectorAll("#ivAj input").forEach(function (inp) { inp.oninput = function () { items[+inp.getAttribute("data-i")].qty = inp.value; }; });
    }
    p2();
    s2.querySelector("#ivAjN").onchange = function () { var v = this.value; if (!v) return; if (!items.some(function (y) { return y.item === v; })) items.push({ item: v, name: invItem(v).name, qty: 1 }); this.value = ""; p2(); };
    s2.querySelector("#ivAjOk").onclick = function () {
      var m = s2.querySelector("#ivAjM"), why = s2.querySelector("#ivAjR").value.trim();
      if (items.some(function (y) { return !/^\d{1,3}$/.test(String(y.qty).trim()); })) { m.style.display = ""; m.textContent = "数量要 0 以上的整数"; return; }
      if (!why) { m.style.display = ""; m.textContent = "要写调整原因"; return; }
      row.row.items = items.filter(function (y) { return +y.qty > 0; }).map(function (y) { return { item: y.item, qty: +y.qty }; }); row.row.reason = why;
      s2.close(); paintList(); dirty(); preview();
    };
    var rs = s2.querySelector("#ivAjReset"); if (rs) rs.onclick = function () { delete row.row.items; delete row.row.reason; s2.close(); paintList(); dirty(); preview(); };
  }
  b.querySelector("#ivDall").onclick = function () { rows.forEach(function (x) { x.on = true; }); paintList(); dirty(); };
  b.querySelector("#ivDnone").onclick = function () { rows.forEach(function (x) { x.on = false; }); paintList(); dirty(); };
  b.querySelector("#ivDpre").onclick = preview;
  b.querySelector("#ivDok").onclick = async function () {
    var btn = this, msg = b.querySelector("#ivDmsg"), S = sel();
    if (!prev || !req) return;
    if (!(await ask({ title: "确认交付 " + S.length + " 件？", text: "会照预览的数量扣库存。交错了可以在「零件库存 → 交付」撤销。", yes: "确认交付" }))) return;
    btn.disabled = true; msg.style.display = "none";
    var rr;
    try { rr = await sb.rpc("inv_deliver", { p_req: req, p_rows: S.map(function (x) { return x.row; }) }); } catch (e) { rr = { error: { message: String(e) } }; }
    if (rr.error) { msg.style.display = ""; msg.textContent = "不确定有没有成功（网络问题）。按「✔ 确认交付」再试一次：同一次请求不会扣两次。"; btn.disabled = false; return; }
    if (!rr.data.ok) { msg.style.display = ""; msg.textContent = rr.data.error || "不成功"; btn.disabled = false; req = null; prev = null; btn.disabled = true; return; }
    b.close(); toast("📦 交付了 " + rr.data.n + " 件，库存扣好了"); invAlertRefresh(true); invThMark();
  };
  paintList();
}

/* ---------- 作品成本（照已确认清单 × 单价；消耗品不算） ---------- */
function invProjCost(pid) {
  var sum = 0, miss = 0, any = false;
  invProjItems(pid).forEach(function (r) { var o = invItem(r.item); if (!o || o.cat === "cons") return; any = true; if (o.price == null) miss++; else sum += Number(o.price) * r.qty; });
  if (!any) return "";
  return " · 成本 RM " + sum.toFixed(2) + (miss ? "（" + miss + " 样没单价）" : "");
}

/* ---------- 🎒 专属 / 占用 ---------- */
function invClasses() { return (T.classes || []).filter(function (c) { return !c.archived && !c.demo; }); }
function invAllocHTML() {
  var cs = invClasses(); if (!cs.length) return '<div class="card"><div class="empty">还没有班</div></div>';
  var tc = typeof thClass === "function" && thClass(); if (tc && cs.some(function (c) { return c.id === tc.id; })) INV.acls = tc.id;
  if (!INV.acls || !cs.some(function (c) { return c.id === INV.acls; })) INV.acls = cs[0].id;
  var c = findClass(INV.acls), studs = studentsOf(c), al = (INV.d.alloc || []), oc = (INV.d.occ || []).filter(function (o) { return o.class_id === c.id; });
  var got = studs.filter(function (s) { return al.some(function (a) { return a.student_id === s.id; }); }), miss = studs.filter(function (s) { return got.indexOf(s) < 0; });
  var actOc = oc.filter(function (o) { return o.status === "active"; });
  var L = '<div class="card t2-m"><small>已经发了</small><b>' + got.length + " / " + studs.length + " 人</b>" + (miss.length ? '<p class="muted">' + miss.map(function (s) { return esc(s.name); }).join("、") + " 还没有</p>" : "") + "</div>"
    + '<div class="card t2-m"><small>📌 占用中</small><b>' + actOc.length + ' 项</b><p class="muted">作品留到下星期、帮班留料才记</p><button class="btn ghost sm" style="margin-top:8px" onclick="invOccSheet()">＋ 记占用</button></div>'
    + '<div class="card t2-m"><p class="muted" style="margin:0">放在中心、一年都是那个学生在用的（UNO、面包板）。发了就不算「可用」；交付作品不会动到专属盒。退班 / 升班按「收回」。</p></div>';
  var h = '<div class="card th-list">';
  // 专属
  h += '<div class="th-row al-row th-hd"><div>学生</div><div>专属零件</div><div></div></div>';
  if (!studs.length) h += '<div class="empty">这个班还没有学生</div>';
  studs.forEach(function (s) {
    var mine = al.filter(function (a) { return a.student_id === s.id; });
    h += '<div class="th-row al-row"><div><b>' + esc(s.name) + "</b>" + (typeof pinTag === "function" ? pinTag(s) : "") + '</div><div class="th-cards">' + (mine.length ? mine.map(function (a) { var o = invItem(a.item_id); return '<span class="th-ch">' + esc((o ? o.name : a.item_id) + " ×" + a.qty) + "</span>"; }).join("") : '<span class="muted">还没有专属零件</span>') + '</div><div class="th-act">'
      + (mine.length ? '<button class="btn ghost sm" onclick="invAllocReturn(' + jsq(s.id) + ')">↩ 收回</button>' : "") + "</div></div>";
  });
  // 别班的学生也有专属（升班后）
  var other = al.filter(function (a) { return a.class_id === c.id && !studs.some(function (s) { return s.id === a.student_id; }); });
  if (other.length) h += '<div class="muted" style="margin-top:8px">⚠ 之前在这个班发的、学生已经不在这个班：' + other.map(function (a) { return esc(a.student_name + " " + ((invItem(a.item_id) || {}).name || "") + "×" + a.qty); }).join("、") + ' <button class="btn ghost sm" onclick="invAllocReturnIds(' + jsq(other.map(function (a) { return a.id; }).join(",")) + ')">全部收回</button></div>';
  // 占用
  var multi = (INV.d.proj || []).filter(function (p) { return p.level === c.level && p.status !== "off" && (p.weeks || []).length > 1; });
  var spans = (INV.hold || {})[c.level];
  if (Array.isArray(spans)) multi = spans.map(function (w) { return { name: "", weeks: w }; });
  h += '</div><div class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><h3 style="margin:0">📌 占用（作品还没拆、预留）</h3><button class="btn ghost sm" onclick="invOccSheet()">＋ 记占用</button></div>'
    + '<div class="muted" style="font-size:12.5px">平常当堂借、当堂还的<b>不用记</b>。学生把那个作品带回家（实体交付）时会自动释放。</div>'
    + (multi.length ? '<div class="muted" style="font-size:12.5px;margin-top:4px">🔁 跨周作品系统会自己算（两堂中间，前后两堂都会用的零件当作还装着）：' + multi.map(function (p) { return esc((p.name ? p.name + " " : "") + p.weeks[0] + "–" + p.weeks[p.weeks.length - 1]); }).join("、") + "</div>" : "");
  var act = oc.filter(function (o) { return o.status === "active"; }), today = todayMYT();
  if (!act.length) h += '<div class="empty">没有占用</div>';
  act.forEach(function (o) {
    var late = o.until && o.until < today;
    h += '<div class="inv-line' + (late ? " bad" : "") + '"><div class="sp"><b>' + esc(o.label) + "</b>" + (o.until ? ' <span class="pill' + (late ? " warn" : "") + '">到 ' + esc(o.until.slice(5).replace("-", "/")) + (late ? " · 过期了" : "") + "</span>" : "")
      + "<small>" + (o.items || []).map(function (e) { var x = invItem(e.item); return esc((x ? x.name : e.item) + " ×" + e.qty); }).join("、") + (o.note ? " · " + esc(o.note) : "") + "</small></div>"
      + '<button class="btn ghost sm" onclick="invOccRelease(' + jsq(o.id) + ')">归还</button></div>';
  });
  var done = oc.filter(function (o) { return o.status === "released"; });
  if (done.length) h += '<div class="muted" style="margin-top:8px;font-size:12.5px">最近还了：' + done.slice(0, 5).map(function (o) { return esc(o.label); }).join("、") + "</div>";
  return '<div class="qa-2"><div class="qa-l">' + L + '</div><div class="qa-r">' + h + "</div></div></div>";
}
async function invAllocFor(cid) {   // 课堂工作台用：先载入库存资料
  if (!INV.d || !INV.d.alloc) { var r = await sb.rpc("inv_data"); if (r.error) { alertBox(/inv_data|inv_alloc/.test(r.error.message || "") ? "还没跑 setup4a.sql。" : friendlyDbError(r.error)); return; } INV.d = r.data; }
  INV.acls = cid; invAllocSheet(true);
}
function invAllocSheet(fromCenter) {
  var c = findClass(INV.acls), studs = studentsOf(c), al = INV.d.alloc || [];
  var opts = INV.d.items.filter(function (x) { return x.active !== false && x.cat === "part"; }).sort(function (a, b) { return (b.share === "own") - (a.share === "own"); });
  var b = openSheet("<h2>🎒 发专属零件 · " + esc(c.name) + '</h2><div class="muted">每个学生发几个（已经有的学生会跳过）。只会改「可用」，实物数量不变。</div><div id="ivAs" style="max-height:46vh;overflow:auto;margin-top:6px">'
    + opts.map(function (x) {
      var have = al.filter(function (a) { return a.item_id === x.id && studs.some(function (s) { return s.id === a.student_id; }); }).length;
      return '<label class="inv-pick"><input type="checkbox" value="' + esc(x.id) + '"><span class="sp">' + esc(x.name) + ' <small class="muted">' + (x.share === "own" ? "个人专属 · " : "") + "可用 " + (x.counted ? x.avail : "?") + (have ? " · 已经有 " + have + " 人" : "") + '</small></span>每人 <input type="number" min="1" max="9" value="1" data-q="' + esc(x.id) + '" style="width:56px"></label>';
    }).join("") + '</div><div class="acts"><button class="btn" id="ivAok">发给全班</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivAm" class="err" style="display:none"></div>');
  b.querySelector("#ivAok").onclick = async function () {
    var m = b.querySelector("#ivAm"), items = [].slice.call(b.querySelectorAll('#ivAs input[type=checkbox]:checked')).map(function (cb) { return { item: cb.value, qty: parseInt(b.querySelector('[data-q="' + cb.value + '"]').value, 10) || 0 }; });
    if (!items.length) { m.style.display = ""; m.textContent = "先勾要发的零件"; return; }
    var txt = items.map(function (i) { var x = invItem(i.item), n = studs.filter(function (s) { return !al.some(function (a) { return a.student_id === s.id && a.item_id === i.item; }); }).length; return x.name + "：" + n + " 人 × " + i.qty + " = " + n * i.qty; }).join("\n");
    if (!(await ask({ title: "发给 " + c.name + "？", text: txt, yes: "发" }))) return;
    var j = await invRpc("inv_alloc_class", { p_class: c.id, p_items: items });
    if (!j.ok) { m.style.display = ""; m.textContent = j.error || "不成功"; return; }
    b.close(); toast("🎒 发了 " + j.n + " 个"); if ($("invMain")) invReload(); else { var r2 = await sb.rpc("inv_data"); if (!r2.error) INV.d = r2.data; }
  };
}
async function invAllocReturn(sid) {
  var mine = (INV.d.alloc || []).filter(function (a) { return a.student_id === sid; }); if (!mine.length) return;
  if (!(await ask({ title: "收回 " + mine[0].student_name + " 的专属零件？", text: mine.map(function (a) { return ((invItem(a.item_id) || {}).name || a.item_id) + " ×" + a.qty; }).join("\n") + "\n\n收回来就回到「可用」。坏了 / 不见的，收回后再记「坏掉 / 弄丢」。", yes: "收回" }))) return;
  invAllocReturnIds(mine.map(function (a) { return a.id; }).join(","), true);
}
async function invAllocReturnIds(ids, noAsk) {
  if (!noAsk && !(await ask({ title: "全部收回？", text: "收回来就回到「可用」。", yes: "收回" }))) return;
  var j = await invRpc("inv_alloc_return", { p_ids: ids.split(","), p_note: "" });
  if (!j.ok) { toast(j.error || "不成功", true); return; }
  toast("↩ 收回 " + j.n + " 笔"); invReload();
}
async function invOccSheet() {
  var c = findClass(INV.acls), n = studentsOf(c).length;
  var added = await invProjSync(c.level, true);   // 课程表的作品还没建的，先自动建（草稿）
  var ps = (INV.d.proj || []).filter(function (p) { return p.level === c.level && p.status !== "off"; });
  var wks = {}; INV.d.bom.forEach(function (x) { if (x.level === c.level) wks[x.week] = 1; });
  var wkList = Object.keys(wks).sort(function (a, b) { return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10); });
  var opts = INV.d.items.filter(function (x) { return x.active !== false && x.cat !== "cons"; });
  var rows = [];
  var b = openSheet("<h2>📌 记占用 · " + esc(c.name) + "</h2>"
    + '<label>哪个作品 / 哪一周（选了会照清单 × ' + n + ' 个学生帮你填）</label><select id="ivOp"><option value="">— 自己填 —</option>'
    + '<optgroup label="作品（带回家清单）">' + ps.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name + " · " + (p.weeks || []).join("、")) + (p.status === "draft" ? "（草稿）" : "") + "</option>"; }).join("") + "</optgroup>"
    + '<optgroup label="每周上课清单">' + wkList.map(function (w) { return '<option value="wk:' + w + '">' + w + " " + esc(topicOf(c.level, w) || "") + "</option>"; }).join("") + "</optgroup></select>"
    + (added ? '<div class="muted" style="font-size:12px">（刚刚从课程表补建了 ' + added + " 个作品草稿）</div>" : "")
    + '<label>名称</label><input id="ivOl" maxlength="40" placeholder="例如：电子宠物还没拆">'
    + '<label>零件</label><div id="ivOr"></div><div class="inv-bomrow"><select id="ivOn"><option value="">＋ 加一样…</option>' + opts.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.name) + "（可用 " + (o.counted ? o.avail : "?") + "）</option>"; }).join("") + "</select></div>"
    + '<label>占到哪天（可以不填）</label><input id="ivOu" type="date">'
    + '<div class="acts"><button class="btn" id="ivOok">✔ 记下</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivOm" class="err" style="display:none"></div>');
  function paint() {
    b.querySelector("#ivOr").innerHTML = rows.map(function (r, i) { return '<div class="inv-bomrow"><span style="flex:1">' + esc(invItem(r.item).name) + '</span><input type="number" min="0" step="1" data-i="' + i + '" value="' + r.qty + '"><button class="btn ghost sm" data-del="' + i + '">✕</button></div>'; }).join("") || '<div class="muted">还没有零件</div>';
    b.querySelectorAll("#ivOr input").forEach(function (x) { x.oninput = function () { rows[+x.getAttribute("data-i")].qty = x.value; }; });
    b.querySelectorAll("#ivOr [data-del]").forEach(function (x) { x.onclick = function () { rows.splice(+x.getAttribute("data-del"), 1); paint(); }; });
  }
  paint();
  b.querySelector("#ivOp").onchange = function () {
    var pid = this.value; if (!pid) return;
    if (pid.indexOf("wk:") === 0) {
      var w = pid.slice(3);
      rows = INV.d.bom.filter(function (x) { var o = invItem(x.item); return x.level === c.level && x.week === w && o && o.cat !== "cons"; }).map(function (x) { return { item: x.item, qty: x.qty * n }; });
      b.querySelector("#ivOl").value = w + " " + (topicOf(c.level, w) || "") + "（还没拆）";
    } else {
      rows = invProjItems(pid).filter(function (r) { var o = invItem(r.item); return o && o.cat !== "cons"; }).map(function (r) { return { item: r.item, qty: r.qty * n }; });
      b.querySelector("#ivOl").value = invProj(pid).name + "（还没拆）";
    }
    paint();
  };
  b.querySelector("#ivOn").onchange = function () { var v = this.value; if (v && !rows.some(function (r) { return r.item === v; })) rows.push({ item: v, qty: 1 }); this.value = ""; paint(); };
  b.querySelector("#ivOok").onclick = async function () {
    var m = b.querySelector("#ivOm");
    if (rows.some(function (r) { return !/^\d{1,4}$/.test(String(r.qty).trim()); })) { m.style.display = ""; m.textContent = "数量要 0 以上的整数"; return; }
    var pv = b.querySelector("#ivOp").value;
    var j = await invRpc("inv_occ_add", { p_class: c.id, p_proj: pv && pv.indexOf("wk:") !== 0 ? pv : null, p_label: b.querySelector("#ivOl").value.trim(), p_items: rows.map(function (r) { return { item: r.item, qty: +r.qty }; }), p_until: b.querySelector("#ivOu").value || null, p_note: "" });
    if (!j.ok) { m.style.display = ""; m.textContent = j.error || "不成功"; return; }
    b.close(); toast("📌 记下了"); invReload();
  };
}
function invOccRelease(oid) {
  var o = (INV.d.occ || []).filter(function (x) { return x.id === oid; })[0]; if (!o) return;
  var b = openSheet("<h2>归还：" + esc(o.label) + '</h2><div class="muted">默认全部归还；只还一部分就改数量。</div><div id="ivRr">'
    + (o.items || []).map(function (e) { return '<div class="inv-bomrow"><span style="flex:1">' + esc((invItem(e.item) || {}).name || e.item) + ' <small class="muted">占着 ' + e.qty + '</small></span><input type="number" min="0" max="' + e.qty + '" step="1" data-it="' + esc(e.item) + '" value="' + e.qty + '"></div>'; }).join("")
    + '</div><div class="acts"><button class="btn" id="ivRok">↩ 归还</button><button class="btn ghost" onclick="closeSheets()">取消</button></div><div id="ivRm" class="err" style="display:none"></div>');
  b.querySelector("#ivRok").onclick = async function () {
    var m = b.querySelector("#ivRm"), items = [].slice.call(b.querySelectorAll("#ivRr input")).map(function (x) { return { item: x.getAttribute("data-it"), qty: x.value.trim() }; });
    if (items.some(function (r) { return !/^\d{1,4}$/.test(r.qty); })) { m.style.display = ""; m.textContent = "数量要 0 以上的整数"; return; }
    var j = await invRpc("inv_occ_release", { p_id: oid, p_items: items.map(function (r) { return { item: r.item, qty: +r.qty }; }) });
    if (!j.ok) { m.style.display = ""; m.textContent = j.error || "不成功"; return; }
    b.close(); toast(j.done ? "↩ 全部还了" : "↩ 还了 " + j.back + " 个，其他继续占着"); invReload();
  };
}

/* ---------- 🛒 采购建议 ---------- */
async function invBuyLoad() {
  var box = $("invBuy"); if (!box) return;
  var a = INV.d.alerts || {}, days = INV.buyDays || 14;
  if (days === "fin") { var f = a.fin || ((INV.buy && INV.buy.fins) || [])[0]; days = f ? Math.max(7, Math.round((new Date(f) - new Date(todayMYT())) / 864e5) + 1) : 14; }
  var r = await sb.rpc("inv_purchase", { p_days: days });
  if (!$("invBuy")) return;
  if (r.error) { box.innerHTML = '<div class="card"><div class="err">' + esc(/inv_purchase/.test(r.error.message || "") ? "还没跑 setup4a.sql。" : friendlyDbError(r.error)) + "</div></div>"; return; }
  INV.buy = r.data; box.innerHTML = invBuyHTML();
}
function invBuyHTML() {
  var B = INV.buy, rows = B.rows || [], sel = INV.buyDays || 14, total = 0, miss = 0;
  var fins = B.fins || [];
  var h = '<div class="card"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><b>🛒 采购建议（接下来 ' + B.days + ' 天）</b><button class="btn ghost sm" onclick="invBuyExport()">⬇ 导出 Excel</button></div>'
    + '<div class="seg" style="margin:8px 0;flex-wrap:wrap">' + [[14, "下 2 周"], [30, "30 天"], ["fin", fins.length ? "到成品化 " + fins[0].slice(5).replace("-", "/") : "到下个成品化日"], [60, "60 天"]].map(function (o) { return '<button class="' + (String(sel) === String(o[0]) ? "on" : "") + '" onclick="INV.buyDays=' + (o[0] === "fin" ? "'fin'" : o[0]) + ';invBuyLoad()">' + o[1] + "</button>"; }).join("") + "</div>"
    + '<div class="muted" style="font-size:12.5px">上课要 = 照时间表，同一时间最多要几个（共享零件取人数最多的班 + 那时别班跨周作品占着的；专属只算还没发到的学生）。交付要 = 学生已确定还没交付的作品 + 这段时间内的赠送。建议买 = (上课 + 交付) × (1 + 备品%) − 可用。</div>'
    + (B.unknown_proj ? '<div class="nextbar t-warn" style="margin-top:6px"><div class="sp">⚠ 有 ' + B.unknown_proj + ' 件已确定的带回家，作品清单还没确认 → 没算进去 <button class="btn ghost sm" onclick="INV.tab=\'proj\';invDraw()">去确认</button></div></div>' : "")
    + (B.later ? '<div class="muted" style="margin-top:4px">📝 还有 ' + B.later + " 件带回家学生还没选（之后再挑），没算进去。</div>" : "");
  if (!rows.length) return h + '<div class="empty">这段时间没有要用的零件 👍</div></div>';
  h += '<table class="inv-tbl"><tr><th>零件</th><th>上课要</th><th>交付要</th><th class="hm">备品</th><th class="hm">目标</th><th>可用</th><th>建议买</th><th class="hm">金额</th></tr>';
  rows.forEach(function (x) {
    var amt = x.buy != null && x.price != null ? x.buy * Number(x.price) : null;
    if (x.buy > 0) { if (amt != null) total += amt; else miss++; }
    var at = x.teach_at ? String(x.teach_at.d || "").slice(5).replace("-", "/") + " " + x.teach_at.cls + " " + x.teach_at.week + (x.teach_at.held ? "（含跨周 " + x.teach_at.held + "）" : "") : "";
    h += '<tr class="' + (x.buy > 0 ? "bad" : "") + '" style="cursor:pointer" onclick="invBuySpare(' + jsq(x.item) + ')"><td>' + esc(x.name) + (at ? '<div class="muted" style="font-size:11.5px;font-weight:400">' + esc(at) + "</div>" : "") + "</td><td>" + (x.teach || "") + "</td><td>" + (x.deliv || "") + '</td><td class="hm">' + x.spare + '%</td><td class="hm">' + x.target + "</td><td>" + (x.counted ? x.avail : "?") + "</td><td>" + (x.buy == null ? "未知" : x.buy || "") + '</td><td class="hm">' + (x.buy > 0 ? (amt != null ? amt.toFixed(2) : "待填") : "") + "</td></tr>";
  });
  h += "</table>";
  var unk = rows.filter(function (x) { return x.buy == null; }).length;
  h += '<div style="margin-top:8px"><b>预计金额 RM ' + total.toFixed(2) + "</b>" + (miss ? ' <span class="muted">（' + miss + " 样没单价）</span>" : "") + (unk ? ' <span class="muted">· ' + unk + ' 样还没点货 → 未知</span>' : "") + '</div><div class="muted" style="font-size:12px">按一行可以改那样零件的备品 %。</div>';
  return h + "</div>";
}
async function invBuySpare(id) {
  var x = invItem(id); if (!x) return;
  var b = invSheetForm("备品 %：" + esc(x.name), '<label>建议采购时多买几成（0 = 不多买）</label><input id="ivSp" type="number" min="0" max="300" step="5" value="' + (x.spare_pct != null ? x.spare_pct : 20) + '">', "✔ 存", async function (bb) {
    var j = await invRpc("inv_spare", { p_id: id, p_pct: parseInt(bb.querySelector("#ivSp").value, 10) });
    if (j.ok) { j.toast = "✔ 存好了"; x.spare_pct = parseInt(bb.querySelector("#ivSp").value, 10); setTimeout(invBuyLoad, 50); }
    return j;
  });
}
async function invBuyExport() {
  var B = INV.buy; if (!B) { toast("等一下再按", true); return; }
  try { await loadScript("https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"); } catch (e) { alertBox("Excel 工具载入失败，检查网络。"); return; }
  var rows = [["零件", "规格", "单位", "用途（同一时间最多要的那堂）", "需要日期", "上课要", "交付要", "备品%", "目标", "现在可用", "建议买", "单价 RM", "预计金额 RM", "购买链接"]];
  (B.rows || []).forEach(function (x) {
    var amt = x.buy != null && x.price != null ? +(x.buy * Number(x.price)).toFixed(2) : (x.buy > 0 ? "待填" : "");
    var at = x.teach_at || {};
    rows.push([x.name, x.spec || "", x.unit || "", [at.cls ? at.cls + " " + at.week + "（上课）" : "", x.deliv ? "交付 / 赠送" : ""].filter(Boolean).join(" + "), at.d || "", x.teach || 0, x.deliv || 0, x.spare, x.target, x.counted ? x.avail : "未点货", x.buy == null ? "未知" : x.buy, x.price != null ? Number(x.price) : "待填", amt, x.url || ""]);
  });
  var wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 26 }, { wch: 14 }, { wch: 6 }, { wch: 26 }, { wch: 11 }, { wch: 7 }, { wch: 7 }, { wch: 6 }, { wch: 6 }, { wch: 9 }, { wch: 8 }, { wch: 8 }, { wch: 11 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws, "采购建议");
  XLSX.writeFile(wb, "采购建议_" + todayMYT() + "_" + B.days + "天.xlsx");
}
