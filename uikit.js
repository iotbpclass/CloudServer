/* =====================================================================
   uikit.js · D 组：界面精修共用元件
   D08 文件图示（线条 + 类型小标签）
   D09 空白状态（没资料 / 搜不到 / 载入中 / 没权限 / 网络错误）
   ⌨ 电脑快捷键（老师端；按 ? 看全部）
   ===================================================================== */

/* ---------------- D08 文件图示 ---------------- */
var FICON = {
  ino: ["INO", "code"], mblock: ["MB", "block"], pdf: ["PDF", "pdf"], zip: ["ZIP", "zip"], rar: ["ZIP", "zip"], "7z": ["ZIP", "zip"],
  ppt: ["PPT", "ppt"], pptx: ["PPT", "ppt"], xls: ["XLS", "xls"], xlsx: ["XLS", "xls"], csv: ["CSV", "xls"], doc: ["DOC", "doc"], docx: ["DOC", "doc"],
  png: ["IMG", "img"], jpg: ["IMG", "img"], jpeg: ["IMG", "img"], gif: ["IMG", "img"], webp: ["IMG", "img"], heic: ["IMG", "img"],
  mp4: ["MP4", "vid"], mov: ["MP4", "vid"], txt: ["TXT", "txt"], h: ["H", "code"], cpp: ["CPP", "code"], py: ["PY", "code"], json: ["JSON", "txt"],
};
function ficon(ext, title) {
  var e = String(ext || "").toLowerCase(), m = FICON[e] || ["", "file"];
  return '<span class="ficon t-' + m[1] + '" role="img" aria-label="' + esc(title || (m[0] || "文件")) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2.8h8.2L19 7.6v13.6H6Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 2.8v5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>' + (m[0] ? "<b>" + m[0] + "</b>" : "") + "</span>";
}
function ficonFor(name) { var n = String(name || ""), i = n.lastIndexOf("."); return ficon(i >= 0 ? n.slice(i + 1) : "", n); }
function ficonKind(k) { return ficon(k === "photo" ? "png" : k === "mblock" ? "mblock" : k === "ino" || !k ? "ino" : k, k); }

/* ---------------- D09 空白状态 ---------------- */
// kind：none（还没有资料）/ search（搜不到）/ loading / denied（没权限）/ error（网络或读取失败）
var ES_ICON = { none: "📭", search: "🔍", loading: "", denied: "🔒", error: "📡" };
function emptyState(kind, title, sub, actions) {
  kind = kind || "none";
  if (kind === "loading") return '<div class="es es-loading" role="status" aria-live="polite"><div class="loading"><i></i><i></i><i></i></div><div class="es-t">' + esc(title || studentText("载入中…", "Loading…")) + "</div></div>";
  return '<div class="es es-' + kind + '"' + (kind === "error" ? ' role="alert"' : "") + '><div class="es-i" aria-hidden="true">' + ES_ICON[kind] + '</div><div class="es-t">' + esc(title || "") + "</div>"
    + (sub ? '<div class="es-s">' + sub + "</div>" : "") + (actions ? '<div class="es-a">' + actions + "</div>" : "") + "</div>";
}

/* ---------------- ⌨ 快捷键 ---------------- */
var KB_TEACHER = [
  ["?", "显示这个快捷键说明"],
  ["Ctrl + K", "全局搜索（学生、班、W3、主题、文件）；Mac 用 ⌘ + K"],
  ["/", "跳到这页的搜索框"],
  ["Alt + 1…6", "切换左边的页面（课堂、学生、教学资源…）"],
  ["Esc", "关掉最上面的视窗"],
  ["← / →", "学生资料视窗：上一位 / 下一位（照你打开前的列表顺序）"],
  ["—", "Code 检查页"],
  ["R", "开始连续检查（会先自动 Verify）"],
  ["—", "打开一份 Code 时（连续检查或点开作品）"],
  ["A", "✓ 通过（连续检查会跳下一份）"],
  ["S", "暂时跳过，下一份（只有连续检查）"],
  ["← / →", "上一份 / 下一份（只有连续检查，不改状态）"],
  ["V", "▶ Verify 编译"],
  ["E", "✏️ 测试副本（开 / 关）"],
  ["N", "📝 写备注（光标跳到备注框）"],
  ["Ctrl + Enter", "在备注框里：存备注"],
];
var KB_STUDENT = [["?", "Show shortcuts / 显示快捷键"], ["/", "Search on this page / 跳到搜索框"], ["Esc", "Close the window / 关掉视窗"]];
function kbHelp() {
  var L = ME && ME.role === "teacher" ? KB_TEACHER : KB_STUDENT;
  openSheet("<h2>⌨ " + studentText("电脑快捷键", "Keyboard shortcuts") + '</h2><div class="kb-list">' + L.map(function (x) {
    return x[0] === "—" ? '<div class="kb-sec">' + esc(x[1]) + "</div>" : '<div class="kb-row"><span>' + x[0].split(" / ").map(function (k) { return k.split(" + ").map(function (p) { return "<kbd>" + esc(p) + "</kbd>"; }).join(" + "); }).join(" / ") + "</span><span>" + esc(x[1]) + "</span></div>";
  }).join("") + '</div><div class="muted" style="margin-top:10px">' + studentText("在输入框里打字时，单个字母的快捷键不会触发。", "Single-letter shortcuts are ignored while you are typing.") + "</div>");
}
function kbTyping(t) {
  if (!t) return false;
  if (t.isContentEditable || (t.closest && t.closest(".cm-editor"))) return true;
  var tag = (t.tagName || "").toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") { var ty = (t.type || "text").toLowerCase(); return ["checkbox", "radio", "button", "submit", "range", "color", "file"].indexOf(ty) < 0; }
  return false;
}
function kbTopSheet() { var all = document.querySelectorAll("#modals .back"); return all.length ? all[all.length - 1] : null; }
function kbClick(root, sel) { var b = root && root.querySelector(sel); if (b && !b.disabled) { b.click(); return true; } return false; }
// 现在画面上「主要的那一份 Code」：连续检查那份，或是打开的第一份（还没检查的优先）
function kbCurrentCC() {
  var top = kbTopSheet(); if (!top) return null;
  var all = top.querySelectorAll(".cc[data-cc]"); if (!all.length) return null;
  for (var i = 0; i < all.length; i++) { var s = subById(all[i].getAttribute("data-cc")); if (s && !s.checked) return all[i]; }
  return all[0];
}
document.addEventListener("keydown", function (e) {
  if (!ME || e.defaultPrevented) return;
  var t = e.target, typing = kbTyping(t), k = e.key, top = kbTopSheet();
  // 备注框：Ctrl / ⌘ + Enter 存
  if (typing && (e.ctrlKey || e.metaKey) && k === "Enter" && t.classList && t.classList.contains("cc-remt")) {
    var cc = t.closest(".cc[data-cc]"); if (cc) { e.preventDefault(); ccRemSave(cc.getAttribute("data-cc"), cc.querySelector(".cc-rem .btn.sm:not(.ghost)")); }
    return;
  }
  // C01：Ctrl / ⌘ + K 全局搜索（打字中也可以叫出来）
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === "k" || k === "K") && ME.role === "teacher" && typeof gsOpen === "function") { e.preventDefault(); gsOpen(); return; }
  if (typing || e.ctrlKey || e.metaKey) return;
  // Alt + 数字：切换左边导航
  if (e.altKey && /^[1-9]$/.test(k) && ME.role === "teacher") {
    var links = document.querySelectorAll("#navIn a[href^='#/t/']");
    var a = links[+k - 1]; if (a) { e.preventDefault(); if (typeof go === "function") go(a.getAttribute("href")); else location.hash = a.getAttribute("href"); }
    return;
  }
  if (e.altKey) return;
  if (k === "?") { e.preventDefault(); kbHelp(); return; }
  if (k === "/") {
    var root = top ? top.querySelector(".sheet") : document;
    var inp = root.querySelector('input[type=search], #codeSearch, #stLibSearch, #p53FileSearch, #stuSearch, input[placeholder*="🔍"], input[aria-label*="搜"], input[aria-label*="找"]');
    if (inp) { e.preventDefault(); inp.focus(); inp.select && inp.select(); }
    return;
  }
  if (ME.role !== "teacher") return;
  var key = k.length === 1 ? k.toLowerCase() : k;
  // 连续检查
  if (typeof REVIEW !== "undefined" && REVIEW && top && REVIEW.sheet === top) {
    if (key === "a") { if (kbClick(top, "[data-review-approve]")) e.preventDefault(); return; }
    if (key === "s") { if (kbClick(top, "[data-review-skip]")) e.preventDefault(); return; }
    if (k === "ArrowRight") { e.preventDefault(); reviewMove(1); return; }
    if (k === "ArrowLeft") { e.preventDefault(); reviewMove(-1); return; }
  }
  // C08：学生资料视窗：← / → 上一位 / 下一位
  if (top && (k === "ArrowLeft" || k === "ArrowRight") && top.querySelector(".sp-nav")) {
    if (kbClick(top, k === "ArrowLeft" ? "[data-spnav='-1']:not([disabled])" : "[data-spnav='1']:not([disabled])")) e.preventDefault();
    return;
  }
  var cc = kbCurrentCC();
  if (cc) {
    var id = cc.getAttribute("data-cc");
    if (key === "v") { e.preventDefault(); ccVerify(id); return; }
    if (key === "e") { e.preventDefault(); ccEditToggle(id); return; }
    if (key === "n") { var ta = cc.querySelector(".cc-remt"); if (ta) { e.preventDefault(); ta.focus(); ta.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" }); } return; }
    if (key === "a" && !(REVIEW && REVIEW.sheet === top)) {   // 不是连续检查：通过这一份
      var s = subById(id); if (s && !s.checked) { e.preventDefault(); toggleCheck(id, true, false).then(function () { toast("✓ 已通过"); }); }
      return;
    }
  }
  if (!top && key === "r" && location.hash === "#/t/code") { e.preventDefault(); startReviewQueue(); return; }
});

/* ---------------- 样式 ---------------- */
(function () {
  var css = ""
    // D08
    + ".ficon{position:relative;display:inline-flex;align-items:center;justify-content:center;width:30px;height:34px;flex:none;color:var(--muted);vertical-align:middle}"
    + ".ficon svg{width:100%;height:100%}.ficon b{position:absolute;left:50%;bottom:5px;transform:translateX(-50%);font-size:8.5px;line-height:1;font-weight:900;letter-spacing:.02em;padding:2px 3px;border-radius:3px;color:#fff;background:#64748b;white-space:nowrap}"
    + ".ficon.t-code b{background:#0e7490}.ficon.t-block b{background:#7c3aed}.ficon.t-pdf b{background:#dc2626}.ficon.t-zip b{background:#a16207}.ficon.t-ppt b{background:#ea580c}"
    + ".ficon.t-xls b{background:#15803d}.ficon.t-doc b{background:#2563eb}.ficon.t-img b{background:#db2777}.ficon.t-vid b{background:#4f46e5}.ficon.t-txt b{background:#475569}"
    + "h2 .ficon,h3 .ficon{width:24px;height:28px;margin-right:4px}.fi .ficon{width:30px;height:34px}"
    // D09
    + ".es{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:26px 16px;color:var(--muted)}.es-i{font-size:30px;line-height:1;opacity:.9}"
    + ".es-t{font-weight:800;color:var(--ink);font-size:15px}.es-s{font-size:13.5px;max-width:460px}.es-a{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:6px}"
    + ".es-error .es-t{color:var(--bad,#b91c1c)}.es-denied .es-t{color:var(--warn,#b45309)}"
    // ⌨
    + ".kb-list{display:flex;flex-direction:column;gap:2px;margin-top:6px}.kb-row{display:grid;grid-template-columns:minmax(120px,auto) 1fr;gap:12px;align-items:center;padding:6px 4px;border-bottom:1px dashed var(--line)}"
    + ".kb-sec{margin-top:12px;font-weight:900;font-size:12.5px;color:var(--accent,#0e7490)}"
    + "kbd{display:inline-block;min-width:22px;padding:2px 6px;border-radius:6px;border:1px solid var(--line);border-bottom-width:2px;background:var(--panel2);font:700 12px/1.4 ui-monospace,Menlo,Consolas,monospace;text-align:center;color:var(--ink)}"
    + ".kbhint{font-size:12px;color:var(--muted)}.kbhint kbd{font-size:11px;padding:1px 5px}"
    + "@media (pointer:coarse){.kbhint{display:none!important}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();
