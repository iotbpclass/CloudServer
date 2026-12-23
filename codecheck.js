/* =====================================================================
   codecheck.js · F 组：老师 Code 检查（只有老师端会用到）
   F01/F02 阅读器（CodeMirror，第一次打开 Code 才载入 codeview.js）
   F03–F09 Verify：送到你电脑上的编译服务（http://127.0.0.1:8787）
   F11 批量编译 · F12 编译记录（Supabase compile_results，每份留 5 次）
   F13 前后对比 · F14 测试副本（不改学生原稿）
   用到 index.html 的：sb, esc, jsq, toast, openSheet, closeSheets, foldHTML, tipI, subById, fetchCode, subTaskName, copyText, LANG
   ===================================================================== */
var CC = {
  url: (function () { try { return localStorage.getItem("cc_url") || "http://127.0.0.1:8787"; } catch (e) { return "http://127.0.0.1:8787"; } })(),
  health: null, healthAt: 0, cvP: null,
  eds: {},        // submission id → { ed, orig, board, editing, result, sub }
  drafts: {},     // submission id → 测试副本（只存在这次打开的 app 里）
  hist: {},       // submission id → 最近编译记录
  noTable: false,
};
var CC_ESP32_HDR = ["WiFi.h", "WiFiClientSecure.h", "HTTPClient.h", "WebServer.h", "Preferences.h", "ArduinoOTA.h", "esp_now.h", "BluetoothSerial.h", "WiFiManager.h", "UniversalTelegramBot.h", "ESP32Servo.h", "BlynkSimpleEsp32.h"];

/* ---------------- 载入 CodeMirror ---------------- */
function ccLoadCV() {
  if (window.CodeView) return Promise.resolve(window.CodeView);
  if (CC.cvP) return CC.cvP;
  CC.cvP = new Promise(function (res, rej) {
    var s = document.createElement("script");
    s.src = "codeview.js?v=2";
    s.onload = function () { window.CodeView ? res(window.CodeView) : rej(new Error("codeview")); };
    s.onerror = function () { CC.cvP = null; rej(new Error("codeview")); };
    document.head.appendChild(s);
  });
  return CC.cvP;
}
function ccDark() { return document.documentElement.classList.contains("dark"); }

/* ---------------- 板子 ---------------- */
function ccIncludes(code) { var m, re = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm, out = []; while ((m = re.exec(code || ""))) out.push(m[1].split("/").pop()); return out; }
function ccBoardFor(sub, code) {
  var inc = ccIncludes(code), esp = inc.some(function (h) { return CC_ESP32_HDR.indexOf(h) >= 0; });
  if (esp) return { board: "esp32", why: sub && sub.board !== "ESP32" ? "Code 用了 ESP32 才有的库（" + inc.filter(function (h) { return CC_ESP32_HDR.indexOf(h) >= 0; })[0] + "），自动改成 ESP32" : "" };
  if (sub && sub.board === "ESP32") return { board: "esp32", why: "" };
  if (sub && /^L[45]$/.test(sub.level || "") && !(sub.board)) return { board: "esp32", why: "" };
  return { board: "uno", why: "" };
}
var CC_BOARD_NM = { uno: "UNO R3", esp32: "ESP32 Dev" };

/* ---------------- 编译服务 ---------------- */
async function ccHealth(force) {
  if (!force && CC.health && Date.now() - CC.healthAt < 30000) return CC.health;
  var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 2500), h;
  try {
    var r = await fetch(CC.url + "/health", { signal: ctl.signal, cache: "no-store" });
    h = r.ok ? await r.json() : { ok: false, error: "HTTP " + r.status };
  } catch (e) { h = { ok: false, error: "offline" }; }
  clearTimeout(t);
  CC.health = h; CC.healthAt = Date.now();
  return h;
}
async function ccSha(text) {
  try { var b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join(""); }
  catch (e) { var h = 0; for (var i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return "x" + (h >>> 0).toString(16); }
}
async function ccCompile(code, board, signal) {
  var r;
  try {
    r = await fetch(CC.url + "/compile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code, board: board }), signal: signal });
  } catch (e) {
    if (e && e.name === "AbortError") return { ok: false, status: "cancelled" };
    CC.health = { ok: false, error: "offline" }; CC.healthAt = Date.now();
    return { ok: false, status: "offline" };
  }
  var j = null; try { j = await r.json(); } catch (e) {}
  if (!r.ok || !j || !j.ok) return { ok: false, status: r.status === 503 ? "busy" : "error", error: (j && j.error) || ("HTTP " + r.status) };
  return j;
}

/* ---------------- F09 错误解释 ---------------- */
var CC_EXPLAIN = [
  [/expected ['‘’]?;['‘’]? before/, "漏了分号：错误那一行的「上一行」最后，可能少了 ;", "Missing semicolon: the line BEFORE this one probably needs a ; at the end"],
  [/expected ['‘’]?\}['‘’]? at end of input/, "少了 }：有 { 没有配对的 }，数一数括号", "Missing }: a { has no matching }. Count your braces"],
  [/expected ['‘’]?\)['‘’]? before/, "少了 ) 或多写了符号：看看括号有没有配对", "Missing ) or an extra symbol: check the brackets"],
  [/['‘’`]_{2,}['‘’`] (was not declared in this scope|does not name a type)/, "程序里还有 ____ 空位没填：学生版程序故意留空，把每个 ____ 换成答案再编译", "There is still a ____ blank: the student version has blanks on purpose — fill every ____ before compiling"],
  [/['‘’`]([^'‘’`]+)['‘’`] was not declared in this scope/, function (m) { return "「" + m[1] + "」没有宣告：名字拼错（大小写也算，例如 LED / led），或忘了在上面宣告这个变量 / 函数；如果是库的东西（例如 lcd），检查有没有 #include 和建立物件"; }, function (m) { return "\"" + m[1] + "\" is not declared: misspelled (case matters, e.g. LED vs led), or never declared above; if it comes from a library (e.g. lcd), check the #include and the object"; }],
  [/No such file or directory/, "找不到这个库：Library 没装，或 #include 的名字拼错", "Library not found: it isn't installed, or the #include name is misspelled"],
  [/stray ['‘’]?\\(3\d\d|2\d\d|342|357|302)/, "混进了全形符号：中文标点、智能引号（“ ” ‘ ’）、全形空格。改成英文半形", "A full-width character slipped in (Chinese punctuation, smart quotes, full-width space). Use plain ASCII"],
  [/stray ['‘’]?#/, "# 用错地方：#include / #define 要写在一行的开头", "# in the wrong place: #include / #define must start a line"],
  [/['‘’]else['‘’] without a previous ['‘’]if['‘’]/, "else 前面没有 if：if 后面可能多打了 ;，或 } 位置不对", "else without if: maybe an extra ; after if(...), or a misplaced }"],
  [/too few arguments to function/, "参数太少：这个函数要的东西没给齐", "Too few arguments for this function"],
  [/too many arguments to function/, "参数太多：这个函数不用这么多东西", "Too many arguments for this function"],
  [/(invalid conversion from|cannot convert)/, "类型不对：例如把文字给了要数字的地方", "Wrong type: e.g. text where a number is expected"],
  [/redefinition of ['‘’`]?([^'‘’`]+)/, function (m) { return "重复了：「" + m[1].replace(/^(int|void|float|long|bool|char|byte)\s+/, "") + "」写了两次，删掉其中一个"; }, function (m) { return "Defined twice: \"" + m[1] + "\" appears two times — remove one"; }],
  [/undefined reference to [`'‘]setup/, "少了 setup()：每个程序都要有 void setup()（拼对、小写）", "Missing setup(): every sketch needs void setup() (spelled in lowercase)"],
  [/undefined reference to [`'‘]loop/, "少了 loop()：每个程序都要有 void loop()（拼对、小写）", "Missing loop(): every sketch needs void loop() (spelled in lowercase)"],
  [/undefined reference to/, "找不到函数本体：有宣告但没有写出来，或缺库", "Function body not found: declared but never written, or a library is missing"],
  [/lvalue required as left operand of assignment/, "= 用错了：比较要用 ==，或者 = 左边不能放这个", "Wrong =: use == to compare, or the left side can't be assigned"],
  [/suggest parentheses around assignment used as truth value/, "if 里面写了 = ：比较要用 ==", "Using = inside if: comparison needs =="],
  [/['‘’`]([^'‘’`]+)['‘’`] does not name a type/, function (m) { return "「" + m[1] + "」写在 setup() / loop() 外面，编译器看不懂它是什么。常见三种：① 打错字或多了一串乱码；② 动作写到函数外面了，要搬进 setup() 或 loop() 里；③ 用了库的类型（例如 LiquidCrystal_I2C、Servo）却忘了在最上面 #include"; }, function (m) { return "\"" + m[1] + "\" is outside setup()/loop() and the compiler doesn't know what it is. Usually: (1) a typo or stray text; (2) an action written outside a function — move it into setup() or loop(); (3) a library type (e.g. LiquidCrystal_I2C, Servo) used without its #include"; }],
  [/expected unqualified-id/, "多了符号或写错位置：常见是 } 太多，或 ; 放错", "Unexpected symbol: often an extra } or a misplaced ;"],
  [/expected primary-expression/, "式子不完整：可能少了数字或变量，或多了符号", "Incomplete expression: something is missing, or there's an extra symbol"],
  [/control reaches end of non-void function/, "函数少了 return：说要回传东西的函数，最后要 return", "Missing return: a non-void function must return a value"],
  [/unused variable/, "宣告了但没用到（只是提醒，不影响上传）", "Declared but never used (just a warning)"],
  [/comparison (of integer expressions of different signedness|between signed and unsigned)/, "有正负号和没正负号的数字比较（多数情况不影响，只是提醒）", "Comparing signed and unsigned numbers (usually harmless, just a warning)"],
  [/overflowed by|Sketch too big|text section exceeds/, "程序太大：板子的记忆体装不下", "Sketch too big for this board's memory"],
  [/Low memory available/, "RAM 快用完：可能会不稳定，长字串可以用 F(\"...\")", "Low RAM: may be unstable. Wrap long strings in F(\"...\")"],
];
function ccExplain(msg) {
  for (var i = 0; i < CC_EXPLAIN.length; i++) {
    var m = msg.match(CC_EXPLAIN[i][0]); if (!m) continue;
    var t = LANG === "en" ? CC_EXPLAIN[i][2] : CC_EXPLAIN[i][1];
    return typeof t === "function" ? t(m) : t;
  }
  return "";
}
function ccName(msg) { var m = /['‘’`]([^'‘’`]+)['‘’`]/.exec(msg); return m ? m[1] : ""; }

/* ---------------- 在 viewSubs 里面挂上去 ---------------- */
function ccSlotHTML(s, code) {
  // 先放纯文字（马上看得到），CodeMirror 载入后换掉
  var bf = ccBoardFor(s, code);
  return '<div class="cc" data-cc="' + esc(s.id) + '">'
    + '<div class="cc-bar"><select class="cc-board" aria-label="开发板" onchange="ccBoardChange(' + jsq(s.id) + ',this.value)">'
    + '<option value="uno"' + (bf.board === "uno" ? " selected" : "") + '>UNO R3</option><option value="esp32"' + (bf.board === "esp32" ? " selected" : "") + ">ESP32 Dev</option></select>"
    + '<button class="btn sm cc-verify" onclick="ccVerify(' + jsq(s.id) + ')">▶ Verify</button>'
    + '<button class="btn ghost sm" onclick="ccEditToggle(' + jsq(s.id) + ')" data-cc-edit>✏️ 测试副本</button>'
    + '<button class="btn ghost sm" onclick="ccDiffMenu(' + jsq(s.id) + ')">⇄ 对比</button>'
    + '<span class="sp"></span>'
    + '<button class="btn ghost sm" onclick="ccSearch(' + jsq(s.id) + ')" title="搜索（Ctrl+F）" aria-label="搜索">🔍</button>'
    + '<button class="btn ghost sm" onclick="ccFull(' + jsq(s.id) + ')" title="全屏阅读" aria-label="全屏">⛶</button>'
    + "</div>"
    + ccFileLine(s)
    + (bf.why ? '<div class="cc-note">ℹ️ ' + esc(bf.why) + "</div>" : "")
    + '<div class="cc-editbn" hidden>✏️ <b>测试副本</b>：这里改的东西<b>不会</b>改到学生的原稿，也不会自动打勾。<span class="sp"></span><button class="btn ghost sm" onclick="ccReset(' + jsq(s.id) + ')">↺ 还原</button><button class="btn ghost sm" onclick="ccCopyDraft(this,' + jsq(s.id) + ')">📋 复制副本</button></div>'
    + '<div class="cc-ed"><pre class="codev">' + esc(code || "") + "</pre></div>"
    + '<div class="cc-res" aria-live="polite"></div>'
    + '<div class="cc-hist"></div>'
    + '<div class="cc-rem"></div>'
    + "</div>";
}
// D02：这份是哪个文件、什么时候交的（学生重交会盖掉旧的，所以写「最后改」）
function ccFileLine(s) {
  var nm = (typeof sketchSafe === "function" ? sketchSafe(s.name) : "student") + "_" + (typeof subWkTag === "function" ? subWkTag(s) : s.week) + "_" + ((typeof TASK_SUFFIX !== "undefined" && TASK_SUFFIX[s.task]) || "base") + ".ino";
  var made = s.created_at ? fmtTime(s.created_at).slice(5, 16) : "", upd = s.updated_at && s.updated_at !== s.created_at ? fmtTime(s.updated_at).slice(5, 16) : "";
  return '<div class="cc-file">' + (typeof ficon === "function" ? ficon("ino") : "") + '<span class="mono">' + esc(nm) + '</span><span class="muted">' + (made ? "交于 " + esc(made) : "") + (upd && upd !== made ? " · 最后改 " + esc(upd) : "") + "</span></div>";
}
async function ccMount(root, list, codes) {
  var slots = root.querySelectorAll(".cc[data-cc]");
  if (!slots.length) return;
  var CV;
  try { CV = await ccLoadCV(); } catch (e) { return; }   // 载入失败就留着纯文字，不影响检查
  slots.forEach(function (el) {
    if (!el.isConnected) return;
    var id = el.getAttribute("data-cc"), s = subById(id), c = (codes[id] || {}).code || "";
    var box = el.querySelector(".cc-ed"); box.innerHTML = "";
    var old = CC.eds[id]; if (old && old.ed) try { old.ed.destroy(); } catch (e) {}
    var st = { ed: null, orig: c, board: el.querySelector(".cc-board").value, editing: false, result: null, sub: s };
    st.ed = CV.create(box, { doc: CC.drafts[id] != null ? CC.drafts[id] : c, readOnly: true, dark: ccDark(), onChange: function (t) { if (st.editing) { CC.drafts[id] = t; ccStale(id); } } });
    CC.eds[id] = st;
    if (CC.drafts[id] != null && CC.drafts[id] !== c) ccEditToggle(id, true);
    var pre = CC.pre[id];
    if (pre && pre.ok) {   // 连续检查先编好的结果
      st.result = pre;
      var sel = el.querySelector(".cc-board"); if (sel && pre.board) { sel.value = pre.board; st.board = pre.board; }
      el.querySelector(".cc-res").innerHTML = ccResultHTML(id, pre, {});
      ccRemDraw(id);
      st.ed.setDiagnostics((pre.diagnostics || []).filter(function (d) { return d.main; }));
      ccStale(id);
    }
  });
  ccHealthChip(root);
  var ids = Array.prototype.map.call(slots, function (el) { return el.getAttribute("data-cc"); });
  ccLoadHist(ids);
  ccRemLoad(ids);
}
async function ccHealthChip(root) {
  var h = await ccHealth();
  root.querySelectorAll(".cc-verify").forEach(function (b) {
    b.title = h.ok ? "送到你电脑上的编译服务" : "编译服务没开（只在你的电脑上）";
    b.classList.toggle("ghost", !h.ok);
  });
}
function ccBoardChange(id, v) { var st = CC.eds[id]; if (st) { st.board = v; ccStale(id); } }
function ccCode(id) { var st = CC.eds[id]; return st && st.ed ? st.ed.getDoc() : ((window._lastCodes || {})[id] || {}).code || ""; }
function ccEl(id) { return document.querySelector('.cc[data-cc="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); }

/* ---------------- F14 测试副本 ---------------- */
function ccEditToggle(id, force) {
  var st = CC.eds[id], el = ccEl(id); if (!st || !el) return;
  st.editing = force === true ? true : !st.editing;
  st.ed.setReadOnly(!st.editing);
  el.querySelector(".cc-editbn").hidden = !st.editing;
  el.classList.toggle("editing", st.editing);
  var b = el.querySelector("[data-cc-edit]"); if (b) b.textContent = st.editing ? "🔒 只看原稿" : "✏️ 测试副本";
  if (!st.editing) { // 回到原稿（副本还留着，再按一次就回来）
    st.ed.setDoc(st.orig);
  } else if (CC.drafts[id] != null) st.ed.setDoc(CC.drafts[id]);
  ccStale(id);
}
async function ccReset(id) {
  var st = CC.eds[id]; if (!st) return;
  if (CC.drafts[id] != null && CC.drafts[id] !== st.orig && !(await ask({ title: "还原成原稿？", text: "测试副本改的东西会丢掉。", yes: "还原" }))) return;
  delete CC.drafts[id]; st.ed.setDoc(st.orig); delete CC.drafts[id]; ccStale(id);
}
async function ccCopyDraft(btn, id) { flash(btn, (await copyText(ccCode(id))) ? "✅ 已复制" : "复制失败"); }
function ccSearch(id) { var st = CC.eds[id]; if (st && st.ed) st.ed.openSearch(); }
function ccFull(id) {
  var el = ccEl(id); if (!el) return;
  var on = !el.classList.contains("full"), sh = el.closest(".sheet");
  if (on) CC.fullScroll = sh ? sh.scrollTop : window.scrollY;   // D02：记住原本卷到哪里
  el.classList.toggle("full", on);
  document.body.classList.toggle("cc-full-on", on);
  if (on) {
    var esc1 = function (e) { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); document.removeEventListener("keydown", esc1, true); ccFull(id); } };
    document.addEventListener("keydown", esc1, true);
    var bx = el.querySelector(".cc-fullx"); if (!bx) { bx = document.createElement("button"); bx.type = "button"; bx.className = "btn sm cc-fullx"; bx.textContent = "✕ 离开全屏（Esc）"; bx.onclick = function () { document.removeEventListener("keydown", esc1, true); ccFull(id); }; el.insertBefore(bx, el.firstChild); }
  } else {
    var bx2 = el.querySelector(".cc-fullx"); if (bx2) bx2.remove();
    var y = CC.fullScroll || 0; requestAnimationFrame(function () { if (sh) sh.scrollTop = y; else window.scrollTo(0, y); el.scrollIntoView({ block: "nearest" }); });
  }
}

/* ---------------- Verify（F03–F09） ---------------- */
function ccStale(id) {
  var el = ccEl(id), st = CC.eds[id]; if (!el || !st || !st.result) return;
  ccSha(st.board + "\n" + ccCode(id)).then(function (h) {
    var stale = h !== st.result.source_hash;
    var r = el.querySelector(".cc-res"); if (r) r.classList.toggle("stale", stale);
    var n = el.querySelector(".cc-stale"); if (n) n.hidden = !stale;
  });
}
async function ccVerify(id) {
  var st = CC.eds[id], el = ccEl(id); if (!el) return;
  var code = ccCode(id), board = el.querySelector(".cc-board").value, res = el.querySelector(".cc-res");
  if (!code.trim()) { toast("没有 Code 可以编译", true); return; }
  var btn = el.querySelector(".cc-verify"); if (btn.disabled) return;
  btn.disabled = true; btn.textContent = "⏳ 编译中…";
  res.className = "cc-res"; res.innerHTML = '<div class="cc-run"><span class="cc-spin"></span>' + (board === "esp32" ? "ESP32 编译比较久（第一次可能 30–90 秒）…" : "编译中…") + "</div>";
  var r = await ccCompile(code, board);
  btn.disabled = false; btn.textContent = "▶ Verify";
  if (!el.isConnected) return;
  if (st) st.result = r.ok ? r : null;
  res.innerHTML = ccResultHTML(id, r, { copy: !!(st && st.editing && code !== st.orig) });
  if (st && st.ed) st.ed.setDiagnostics(r.ok ? (r.diagnostics || []).filter(function (d) { return d.main; }) : []);
  if (r.ok) ccSaveResult(id, r, !!(st && st.editing && code !== st.orig));
  // V8.8.8：编译通过 → 自动存进学生的「我的 Code」（测试副本改过的就存改好的版本）
  if (r.ok && r.status === "pass" && typeof teacherSaveCode === "function") teacherSaveCode(id, code, !!(st && st.editing && code !== st.orig));
  ccRemDraw(id);
}
function ccResultHTML(id, r, o) {
  if (!r.ok) {
    if (r.status === "offline") return '<div class="cc-off"><b>🔌 编译服务没开</b> ' + tipI("Verify 要用你电脑上的编译服务：<br>1. 打开 Docker Desktop<br>2. 双击「START.bat」<br>3. 回来再按 Verify<br>用手机或别的电脑检查时没办法编译，其他功能照常。") + '<div class="muted">只在你自己的电脑上才能编译。打开 Docker Desktop → 双击「START.bat」→ 再按一次。</div><button class="btn ghost sm" onclick="ccRetry(' + jsq(id) + ')">↻ 重试</button></div>';
    if (r.status === "busy") return '<div class="cc-off"><b>⏳ 编译服务正在忙</b><div class="muted">等几秒再按一次。</div></div>';
    if (r.status === "cancelled") return "";
    return '<div class="cc-off"><b>⚠ 编译服务出错</b><div class="muted">' + esc(r.error || "") + "</div></div>";
  }
  var errs = r.diagnostics.filter(function (d) { return d.severity === "error"; }), warns = r.diagnostics.filter(function (d) { return d.severity === "warning"; });
  var head = r.status === "pass"
    ? '<span class="cc-st pass">✓ 编译通过</span>' + (warns.length ? '<span class="cc-st warn">⚠ ' + warns.length + " 个警告</span>" : "")
    : r.status === "timeout" ? '<span class="cc-st err">⏱ 超时</span><span class="muted">（' + r.seconds + "s，不一定是学生的错，可以再试一次）</span>"
    : r.status === "error" ? '<span class="cc-st err">⚠ 编译服务的问题</span><span class="muted">（不是学生的 Code）</span>'
    : '<span class="cc-st err">✗ ' + errs.length + " 个错误</span>" + (warns.length ? '<span class="cc-st warn">⚠ ' + warns.length + " 个警告</span>" : "");
  var h = '<div class="cc-head">' + head + '<span class="muted">' + esc(CC_BOARD_NM[r.board] || r.board) + " · " + r.seconds + "s" + (o && o.copy ? " · 测试副本" : "") + '</span><span class="cc-stale" hidden>⚠ Code 或板子改过了，这是旧结果，再按一次 Verify</span></div>';
  // F08 记忆体
  if (r.memory && r.memory.flash_max) {
    var bar = function (nm, used, max, pct) { var cls = pct >= 90 ? "bad" : pct >= 75 ? "warn" : ""; return '<div class="cc-mem"><span>' + nm + "</span><div class=\"cc-memb " + cls + '"><i style="width:' + Math.min(100, pct) + '%"></i></div><b>' + pct + "%</b><small>" + used.toLocaleString() + " / " + max.toLocaleString() + " bytes</small></div>"; };
    h += bar("Flash", r.memory.flash_used, r.memory.flash_max, r.memory.flash_pct) + (r.memory.ram_max ? bar(r.board === "esp32" ? "RAM" : "SRAM", r.memory.ram_used, r.memory.ram_max, r.memory.ram_pct) : "");
  } else if (r.status === "pass") h += '<div class="muted">这块板没有提供记忆体用量。</div>';
  // F07 缺库
  (r.missing || []).forEach(function (m) {
    h += '<div class="cc-miss">📦 <b>' + esc(m.header) + "</b> " + (m.esp32_only ? "是 ESP32 才有的库 → 把上面的板子改成 <b>ESP32 Dev</b> 再试" : m.library ? "要用 Library「" + esc(m.library) + "」" + (/课程清单里没有/.test(m.library) ? "" : "：编译服务里本来就有，<b>检查 #include 名字有没有拼错</b>") : "不在课程 Library 清单里：可能拼错，或要在编译服务的 libraries.txt 加上") + "</div>";
  });
  // F05/F06 Problems
  var list = errs.concat(warns);
  if (list.length) {
    h += '<div class="cc-probs">' + list.map(function (d, i) {
      var ex = ccExplain(d.message), at = d.main && d.line ? "第 " + d.line + " 行" : d.file ? esc(d.file) + (d.line ? ":" + d.line : "") : "";
      return '<button type="button" class="cc-prob ' + d.severity + '"' + (d.main && d.line ? ' onclick="ccGoto(' + jsq(id) + "," + d.line + "," + (d.col || 1) + ')"' : " disabled") + ">"
        + '<span class="cc-sev">' + (d.severity === "error" ? "✗" : "⚠") + "</span><span class=\"cc-at\">" + at + '</span><span class="cc-msg">' + esc(d.message) + (ex ? "<em>💡 " + esc(ex) + "</em>" : "") + (!d.main && d.file && d.file !== "(linker)" ? "<em>（这个错误在 Library 里，不在学生的 Code）</em>" : "") + "</span></button>";
    }).join("") + "</div>";
  }
  h += foldHTML("cc:log", false, "<b>📜 完整编译记录</b>", '<pre class="codev log cc-log">' + esc(r.raw_log || "") + "</pre>");
  h += '<div class="muted cc-foot">编译通过 ≠ 接线对、逻辑对。只是语法和库没问题。</div>';
  return h;
}
function ccRetry(id) { CC.health = null; ccVerify(id); }
function ccGoto(id, line, col) { var st = CC.eds[id]; if (st && st.ed) st.ed.gotoLine(line, col); }

/* ---------------- F12 编译记录 ---------------- */
async function ccSaveResult(id, r, isCopy) {
  if (CC.noTable) return;
  var s = subById(id); if (!s) return;
  var errs = (r.diagnostics || []).filter(function (d) { return d.severity === "error"; }).length, warns = (r.diagnostics || []).filter(function (d) { return d.severity === "warning"; }).length;
  var row = { submission_id: id, student_id: s.student_id, board: r.board, source_hash: r.source_hash, status: r.status, errors: errs, warnings: warns, is_copy: !!isCopy,
    memory: r.memory || {}, diagnostics: (r.diagnostics || []).slice(0, 40), toolchain: r.toolchain || {}, seconds: r.seconds, sub_version: String(s.created_at || "") + "|" + String(s.updated_at || "") };
  var x = await sb.from("compile_results").insert(row);
  if (x.error) { if (/compile_results/.test(x.error.message || "") || x.error.code === "42P01") CC.noTable = true; return; }
  ccLoadHist([id]);
}
async function ccLoadHist(ids) {
  if (CC.noTable || !ids.length) return;
  var r = await sb.from("compile_results").select("id,submission_id,board,status,errors,warnings,is_copy,memory,seconds,created_at,sub_version,source_hash").in("submission_id", ids).order("created_at", { ascending: false });
  if (r.error) { if (/compile_results/.test(r.error.message || "") || r.error.code === "42P01") CC.noTable = true; return; }
  var by = {}; (r.data || []).forEach(function (x) { (by[x.submission_id] = by[x.submission_id] || []).push(x); });
  for (var ii = 0; ii < ids.length; ii++) {
    var id = ids[ii];
    CC.hist[id] = by[id] || [];
    var el = ccEl(id); if (!el) continue;
    // 「旧版」= 编译当时的 Code 跟现在学生的原稿不一样（学生后来重交了）
    var cur = CC.eds[id] ? CC.eds[id].orig : ((window._lastCodes || {})[id] || {}).code;
    var hs = cur != null ? [await ccSha("uno\n" + cur), await ccSha("esp32\n" + cur)] : null;
    var L = CC.hist[id];
    el.querySelector(".cc-hist").innerHTML = L.length ? '<div class="cc-hl"><span class="muted">🕘 编译记录：</span>' + L.map(function (x) {
      var old = !x.is_copy && hs && x.source_hash && hs.indexOf(x.source_hash) < 0;
      return '<span class="cc-hc ' + x.status + (old ? " old" : "") + '" title="' + esc(fmtTime(x.created_at)) + (old ? "（学生后来重交了，这是旧版本的结果）" : "") + '">' + (x.status === "pass" ? "✓" : x.status === "fail" ? "✗ " + x.errors : "⚠") + " " + esc(CC_BOARD_NM[x.board] || x.board) + (x.is_copy ? " · 副本" : "") + (old ? " · 旧版" : "") + " · " + esc(fmtTime(x.created_at).slice(5, 16)) + "</span>";
    }).join("") + "</div>" : "";
  }
}

/* ---------------- F13 对比 ---------------- */
function ccDiffMenu(id) {
  var st = CC.eds[id], s = subById(id); if (!s) return;
  var same = T.subs.filter(function (x) { return x.student_id === s.student_id && x.week === s.week && x.id !== id && x.kind !== "mblock"; });
  var others = T.subs.filter(function (x) { return x.week === s.week && x.class_id === s.class_id && x.task === s.task && x.student_id !== s.student_id && x.kind !== "mblock"; });
  var h = '<h2>⇄ 对比</h2><div class="muted" style="margin-bottom:8px">' + esc(s.name) + " · " + esc(typeof subWkLabel === "function" ? subWkLabel(s) : s.week) + " · " + esc(subTaskName(s)) + "</div>";
  var hasDraft = CC.drafts[id] != null && st && CC.drafts[id] !== st.orig;
  h += '<button class="btn wide" ' + (hasDraft ? "" : "disabled ") + 'onclick="ccDiff(' + jsq(id) + ",'draft')\">原稿 ⇄ 测试副本" + (hasDraft ? "" : "（还没改过）") + "</button>";
  if (same.length) h += '<div class="muted" style="margin:12px 0 4px">同一个学生、同一周的其他任务</div>' + same.map(function (x) { return '<button class="btn ghost wide" onclick="ccDiff(' + jsq(id) + "," + jsq(x.id) + ')">⇄ ' + esc(subTaskName(x)) + "</button>"; }).join("");
  if (others.length) h += '<div class="muted" style="margin:12px 0 4px">同班同任务的其他学生（看看是不是抄的）</div><select id="ccOther" class="wide">' + others.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + "</option>"; }).join("") + '</select><button class="btn ghost wide" style="margin-top:6px" onclick="ccDiff(' + jsq(id) + ',$(\'ccOther\').value)">⇄ 对比这位</button>';
  if (!hasDraft && !same.length && !others.length) h += '<div class="muted" style="margin-top:10px">没有别的版本可以比。学生重交会直接盖掉旧的，所以没有「上一版」。</div>';
  openSheet(h);
}
async function ccDiff(id, other) {
  var st = CC.eds[id], s = subById(id), a, b, la, lb;
  if (other === "draft") { a = st.orig; b = CC.drafts[id]; la = "学生原稿"; lb = "测试副本"; }
  else {
    var o = subById(other); var codes = await fetchCode([id, other]);
    a = (codes[other] || {}).code || ""; b = (codes[id] || {}).code || "";
    la = o ? (o.student_id === s.student_id ? subTaskName(o) : o.name + " · " + subTaskName(o)) : "另一份"; lb = s.student_id === (o || {}).student_id ? subTaskName(s) : s.name + " · " + subTaskName(s);
  }
  closeSheets(true);
  var wide = window.innerWidth >= 900;
  var bx = openSheet('<h2>⇄ ' + esc(la) + " → " + esc(lb) + '</h2><div class="muted">' + (wide ? "左：" + esc(la) + "　右：" + esc(lb) : "红色 = 只在「" + esc(la) + "」，绿色 = 只在「" + esc(lb) + "」") + (a === b ? "　<b>两份完全一样</b>" : "") + '</div><div class="cc-diff"></div>');
  var sh = bx.querySelector(".sheet"); if (wide) sh.classList.add("cc-wide");
  var CV = await ccLoadCV();
  var dv = CV.diff(bx.querySelector(".cc-diff"), { a: a, b: b, dark: ccDark(), sideBySide: wide });
  var obs = new MutationObserver(function () { if (!bx.isConnected) { try { dv.destroy(); } catch (e) {} obs.disconnect(); } }); obs.observe(document.body, { childList: true, subtree: true });
}

/* ---------------- F11 批量编译 ---------------- */
var CCB = null;
async function ccBatch(ids) {
  var subs = ids.map(subById).filter(Boolean);
  var skipped = subs.filter(function (s) { return s.kind === "mblock"; }).length;
  subs = subs.filter(function (s) { return s.kind !== "mblock"; });
  if (!subs.length) { toast(skipped ? "选到的都是 mBlock，没有 Code 可以编译" : "没有选到作品", true); return; }
  var h = await ccHealth(true);
  if (!h.ok) { alertBox("🔌 编译服务没开。\n\n打开 Docker Desktop → 双击「START.bat」→ 再按一次。\n（只在你自己的电脑上才能编译）"); return; }
  var codes; try { codes = await fetchCode(subs.map(function (s) { return s.id; })); } catch (e) { alertBox(friendlyDbError(e)); return; }
  // 同组 / 一样的 Code 只编一次
  var jobs = [], byKey = {};
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i], code = (codes[s.id] || {}).code || "", bf = ccBoardFor(s, code), key = bf.board + "|" + code;
    if (!code.trim()) { jobs.push({ s: s, code: "", board: bf.board, st: "empty" }); continue; }
    if (byKey[key]) { byKey[key].dups.push(s); continue; }
    var j = { s: s, code: code, board: bf.board, st: "wait", dups: [] }; byKey[key] = j; jobs.push(j);
  }
  CCB = { jobs: jobs, ctl: new AbortController(), running: true, skipped: skipped };
  var b = openSheet('<h2>▶ 批量 Verify ' + tipI("一次编译你勾选的作品。同组、Code 一模一样的只编一次。mBlock 没有文字 Code，会跳过。<br>编译通过 ≠ 接线对、逻辑对。") + '</h2><div id="ccbSum" class="muted"></div><div id="ccbList" class="cc-blist"></div><div class="row" style="margin-top:10px;gap:6px"><button class="btn ghost" id="ccbStop" onclick="ccBatchStop()">■ 停止</button><button class="btn ghost" id="ccbRetry" onclick="ccBatchRetry()" hidden>↻ 重试失败的</button></div>', function () { if (CCB) { CCB.ctl.abort(); CCB = null; } });
  ccBatchDraw();
  await ccBatchRun();
}
function ccBatchDraw() {
  if (!CCB || !$("ccbList")) return;
  var J = CCB.jobs, n = function (st) { return J.filter(function (j) { return j.st === st; }).length; };
  $("ccbSum").innerHTML = "共 " + J.length + " 份" + (CCB.skipped ? "（另外 " + CCB.skipped + " 份 mBlock 跳过）" : "") + "　✓ " + n("pass") + "　✗ " + n("fail") + "　⏳ " + (n("wait") + n("run")) + (n("error") + n("offline") + n("timeout") ? "　⚠ " + (n("error") + n("offline") + n("timeout")) : "");
  $("ccbList").innerHTML = J.map(function (j) {
    var r = j.r, lab = { wait: "等待中", run: '<span class="cc-spin"></span>编译中', pass: "✓ 通过" + (r && r.memory && r.memory.flash_pct != null ? " · Flash " + r.memory.flash_pct + "%" : "") + (r && countSev(r, "warning") ? " · ⚠ " + countSev(r, "warning") : ""), fail: "✗ " + (r ? countSev(r, "error") : "") + " 个错误", timeout: "⏱ 超时", error: "⚠ 服务问题", offline: "🔌 服务断了", empty: "（空白）", cancelled: "已停止" }[j.st] || j.st;
    var first = r && r.diagnostics ? r.diagnostics.filter(function (d) { return d.severity === "error"; })[0] : null;
    return '<div class="cc-bi ' + j.st + '"><b>' + esc(j.s.name) + "</b>" + (j.dups && j.dups.length ? '<span class="muted">＋' + j.dups.map(function (d) { return esc(d.name); }).join("、") + "</span>" : "") + '<span class="muted">' + esc(subTaskName(j.s)) + " · " + esc(CC_BOARD_NM[j.board]) + '</span><span class="sp"></span><span class="cc-bl">' + lab + "</span>"
      + '<button class="btn ghost sm" onclick="ccBatchOpen(' + jsq(j.s.id) + ')">打开</button>'
      + (first ? '<div class="cc-bfirst">' + (first.main && first.line ? "第 " + first.line + " 行：" : "") + esc(first.message) + (ccExplain(first.message) ? "<em>💡 " + esc(ccExplain(first.message)) + "</em>" : "") + "</div>" : "") + "</div>";
  }).join("");
  var busy = J.some(function (j) { return j.st === "wait" || j.st === "run"; });
  if ($("ccbStop")) $("ccbStop").style.display = busy ? "" : "none";
  if ($("ccbRetry")) $("ccbRetry").style.display = !busy && J.some(function (j) { return ["error", "offline", "timeout", "cancelled"].indexOf(j.st) >= 0; }) ? "" : "none";
}
function countSev(r, sev) { return (r.diagnostics || []).filter(function (d) { return d.severity === sev; }).length; }
async function ccBatchRun() {
  var me = CCB; if (!me) return;
  var next = function () { return me.jobs.filter(function (j) { return j.st === "wait"; })[0]; };
  var worker = async function () {
    var j;
    while (CCB === me && (j = next())) {
      j.st = "run"; ccBatchDraw();
      var r = await ccCompile(j.code, j.board, me.ctl.signal);
      if (CCB !== me) return;
      if (!r.ok) { j.st = r.status === "offline" ? "offline" : r.status === "cancelled" ? "cancelled" : "error"; j.r = null; }
      else {
        j.st = r.status; j.r = r;
        [j.s].concat(j.dups || []).forEach(function (s) { ccSaveResult(s.id, r, false); });
      }
      if (r.status === "offline") me.jobs.forEach(function (x) { if (x.st === "wait") x.st = "offline"; });
      ccBatchDraw();
    }
  };
  await Promise.all([worker(), worker()]);   // 同时最多 2 份
  if (CCB === me) ccBatchDraw();
}
function ccBatchStop() { if (!CCB) return; CCB.ctl.abort(); CCB.jobs.forEach(function (j) { if (j.st === "wait") j.st = "cancelled"; }); var c = CCB; CCB.ctl = new AbortController(); ccBatchDraw(); }
function ccBatchRetry() { if (!CCB) return; CCB.jobs.forEach(function (j) { if (["error", "offline", "timeout", "cancelled"].indexOf(j.st) >= 0) j.st = "wait"; }); CC.health = null; ccBatchDraw(); ccBatchRun(); }
function ccBatchOpen(id) {
  // 关掉批量视窗（结果已经存进编译记录），打开那份作品
  var s = subById(id); if (!s) return;
  closeSheets(true);
  var ids = T.subs.filter(function (x) { return x.student_id === s.student_id && x.week === s.week && !!x.review === !!s.review; }).map(function (x) { return x.id; });
  viewSubs(ids);
}

/* ---------------- Code 备注（setup3t.sql，只有老师看得到） ----------------
   写这份 Code 有什么问题；学生重交、作品删掉，备注都还在 */
CC.rem = {}; CC.noRem = false;
var CC_REM_CHIPS = ["漏分号", "名字拼错 / 大小写", "括号没配对", "缺 #include / 库", "写在 setup/loop 外面", "板子选错", "if 里用了 =", "接线脚位跟 Code 不一样", "跟别人一样（抄？）", "已经口头讲过", "下堂课再检查"];
function ccRemOf(s) {   // 这份作品的备注：同一个作品，或同一个学生同一周同一任务（重交前写的）
  return (CC.rem["s:" + s.student_id] || []).filter(function (r) { return r.submission_id === s.id || (r.week === s.week && r.task === s.task); });
}
async function ccRemLoad(ids) {
  if (CC.noRem) return;
  var subs = ids.map(subById).filter(Boolean); if (!subs.length) return;
  var sids = Array.from(new Set(subs.map(function (s) { return s.student_id; }).filter(Boolean)));
  if (sids.length) {
    var r = await sb.from("code_remarks").select("*").in("student_id", sids).order("created_at", { ascending: false });
    if (r.error) { if (/code_remarks/.test(r.error.message || "") || r.error.code === "42P01") { CC.noRem = true; subs.forEach(function (s) { ccRemDraw(s.id); }); } return; }
    sids.forEach(function (sid) { CC.rem["s:" + sid] = []; });
    (r.data || []).forEach(function (x) { (CC.rem["s:" + x.student_id] = CC.rem["s:" + x.student_id] || []).push(x); });
  }
  subs.forEach(function (s) { ccRemDraw(s.id); });
}
function ccRemDraw(id) {
  var el = ccEl(id), s = subById(id); if (!el || !s) return;
  var box = el.querySelector(".cc-rem"); if (!box) return;
  if (CC.noRem) { box.innerHTML = '<div class="muted cc-remoff">📝 备注功能要先在 Supabase 跑 setup3t.sql</div>'; return; }
  var L = ccRemOf(s), keep = box.querySelector("textarea") ? box.querySelector("textarea").value : "";
  var st = CC.eds[id], res = st && st.result;
  box.innerHTML = '<div class="cc-remh"><b>📝 备注</b> ' + tipI("写这份 Code 有什么问题，给自己以后看。<b>只有你看得到</b>，学生和家长看不到。<br>学生重交以后，之前的备注还会留着。<br>想看一个学生全部的备注：学生资料 →「📝 Code 备注」。") + (L.length ? '<span class="muted">' + L.length + " 条</span>" : "") + "</div>"
    + (L.length ? '<div class="cc-reml">' + L.map(function (r) { return ccRemItemHTML(r, id); }).join("") + "</div>" : "")
    + '<div class="cc-chips">' + (res && res.ok && res.diagnostics && res.diagnostics.some(function (d) { return d.severity === "error"; }) ? '<button type="button" class="chip hot" onclick="ccRemFromErr(' + jsq(id) + ')">＋ 用编译错误</button>' : "")
    + CC_REM_CHIPS.map(function (c) { return '<button type="button" class="chip" onclick="ccRemAdd(' + jsq(id) + ',this.textContent)">' + esc(c) + "</button>"; }).join("") + "</div>"
    + '<textarea class="cc-remt" rows="2" maxlength="2000" placeholder="例如：第 4 行漏分号；ledPin 拼成 ledpin。已经跟他讲了。">' + esc(keep) + "</textarea>"
    + '<div class="row" style="gap:6px;margin-top:6px"><button class="btn sm" onclick="ccRemSave(' + jsq(id) + ',this)">💾 存备注</button></div>';
}
function ccRemItemHTML(r, id) {
  var c = r.compile || {}, tag = c.status === "pass" ? '<span class="cc-hc pass">✓ 编译过</span>' : c.status === "fail" ? '<span class="cc-hc fail">✗ ' + (c.errors || 0) + " 错</span>" : "";
  var older = id && r.submission_id !== id ? '<span class="muted">（重交前）</span>' : "";
  return '<div class="cc-remi"><div class="cc-remm"><span class="muted">' + esc(fmtTime(r.created_at).slice(5, 16)) + "</span>" + tag + older + '<span class="sp"></span>'
    + '<button class="btn ghost sm" onclick="ccRemEdit(' + r.id + ')" aria-label="改">✏️</button><button class="btn ghost sm" onclick="ccRemDel(' + r.id + ')" aria-label="删">🗑</button></div>'
    + '<div class="cc-remb">' + esc(r.body) + "</div></div>";
}
function ccRemAdd(id, text) {
  var el = ccEl(id), t = el && el.querySelector(".cc-remt"); if (!t) return;
  t.value = t.value.trim() ? t.value.replace(/[；;，,\s]*$/, "") + "；" + text : text;
  t.focus();
}
function ccRemFromErr(id) {
  var st = CC.eds[id], r = st && st.result; if (!r || !r.ok) return;
  var parts = r.diagnostics.filter(function (d) { return d.severity === "error"; }).slice(0, 4).map(function (d) {
    var ex = ccExplain(d.message), short = ex ? ex.split(/[：:]/)[0] : d.message;
    return (d.main && d.line ? "第 " + d.line + " 行 " : "") + short;
  });
  ccRemAdd(id, parts.join("；"));
}
async function ccRemSave(id, btn) {
  var el = ccEl(id), s = subById(id), t = el && el.querySelector(".cc-remt"); if (!t || !s) return;
  var body = t.value.trim(); if (!body) { toast("先写点东西", true); t.focus(); return; }
  var st = CC.eds[id], r = st && st.result && st.result.ok ? st.result : null;
  var row = { submission_id: id, student_id: s.student_id, name: s.name, class_name: s.class_name, level: s.level, week: s.week, task: s.task, body: body,
    compile: r ? { status: r.status, errors: countSev(r, "error"), warnings: countSev(r, "warning"), board: r.board } : {} };
  btn.disabled = true;
  var x = await sb.from("code_remarks").insert(row);
  btn.disabled = false;
  if (x.error) { if (/code_remarks/.test(x.error.message || "")) { CC.noRem = true; ccRemDraw(id); return; } alertBox(friendlyDbError(x.error)); return; }
  t.value = ""; toast("📝 备注存好了");
  await ccRemLoad([id]);
}
function ccRemFind(rid) { var out = null; Object.keys(CC.rem).forEach(function (k) { (CC.rem[k] || []).forEach(function (r) { if (r.id === rid) out = r; }); }); return out; }
async function ccRemEdit(rid) {
  var r = ccRemFind(rid); if (!r) return;
  var v = await ask({ title: "改备注", input: true, value: r.body, yes: "存" });
  if (v == null) return; v = String(v).trim(); if (!v) { toast("不能空白（要删就按 🗑）", true); return; }
  var x = await sb.from("code_remarks").update({ body: v, updated_at: new Date().toISOString() }).eq("id", rid);
  if (x.error) { alertBox(friendlyDbError(x.error)); return; }
  r.body = v; ccRemRefreshAll();
}
async function ccRemDel(rid) {
  var r = ccRemFind(rid); if (!r) return;
  if (!(await ask({ title: "删掉这条备注？", text: r.body.slice(0, 120), yes: "🗑 删掉", danger: true }))) return;
  var x = await sb.from("code_remarks").delete().eq("id", rid);
  if (x.error) { alertBox(friendlyDbError(x.error)); return; }
  Object.keys(CC.rem).forEach(function (k) { CC.rem[k] = (CC.rem[k] || []).filter(function (y) { return y.id !== rid; }); });
  ccRemRefreshAll();
}
function ccRemRefreshAll() {
  document.querySelectorAll(".cc[data-cc]").forEach(function (el) { ccRemDraw(el.getAttribute("data-cc")); });
  if ($("ccRemStu")) ccRemStudentDraw($("ccRemStu").getAttribute("data-sid"));
}
// 学生资料 →「📝 Code 备注」：这个学生全部的备注
async function ccRemStudent(sid) {
  var st = findStudent(sid); if (!st) return;
  openSheet('<h2>📝 ' + esc(st.name) + " 的 Code 备注 " + tipI("你检查 Code 时写的备注，只有你看得到。最新的在最上面。") + '</h2><div id="ccRemStu" data-sid="' + esc(sid) + '"><div class="muted">载入中…</div></div>');
  var r = await sb.from("code_remarks").select("*").eq("student_id", sid).order("created_at", { ascending: false });
  if (r.error) { var e = $("ccRemStu"); if (e) e.innerHTML = /code_remarks/.test(r.error.message || "") ? '<div class="muted">要先在 Supabase 跑 setup3t.sql</div>' : '<div class="err">' + esc(friendlyDbError(r.error)) + "</div>"; return; }
  CC.rem["s:" + sid] = r.data || [];
  ccRemStudentDraw(sid);
}
function ccRemStudentDraw(sid) {
  var box = $("ccRemStu"); if (!box) return;
  var L = CC.rem["s:" + sid] || [];
  if (!L.length) { box.innerHTML = '<div class="muted">还没有备注。检查 Code 时，在 Code 下面的「📝 备注」写。</div>'; return; }
  box.innerHTML = '<div class="cc-reml">' + L.map(function (r) {
    var sub = r.submission_id ? subById(r.submission_id) : null;
    return '<div class="cc-remw"><div class="cc-remwk"><b>' + esc(r.week || "") + "</b> · " + esc(r.task === "base" || r.task === "基础" ? "基础" : r.task || "") + (r.class_name ? ' <span class="muted">' + esc(r.class_name) + "</span>" : "") + '<span class="sp"></span>'
      + (sub ? '<button class="btn ghost sm" onclick="closeSheets(true);viewSubs([' + jsq(sub.id) + '])">打开作品</button>' : '<span class="muted">作品已删</span>') + "</div>" + ccRemItemHTML(r, null) + "</div>";
  }).join("") + "</div>";
}

/* ---------------- 连续检查 = 先自动 Verify ----------------
   编译通过（只有警告也算）→ 自动「通过」（跟老师按通过走同一条路 applyCheck）
   有错误 / mBlock / 空白模板 / 服务出问题 → 留下来给老师一份一份看（打开时直接显示编译结果） */
CC.pre = {};   // submission id → 编译结果（连续检查时先编好的）
function ccIsEmptyTemplate(code) {
  var t = String(code || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
  return !t || /^voidsetup\(\)\{\}voidloop\(\)\{\}$/.test(t) || t.length < 40;
}
async function ccAutoReview(items) {
  // 回传：{ left: [...要老师看的 items], auto: n } ；服务没开回传 null（照旧手动检查）
  var h = await ccHealth(true);
  if (!h.ok) { toast("编译服务没开，改成一份一份手动检查", true); return null; }
  var subs = items.map(function (x) { return subById(x.id); });
  var codes; try { codes = await fetchCode(items.map(function (x) { return x.id; })); } catch (e) { toast(friendlyDbError(e), true); return null; }
  var st = { stop: false, userStop: false, finished: false, ctl: new AbortController(), done: 0, pass: 0, fail: 0, other: 0 };
  var b = openSheet('<h2>⚡ 自动 Verify 中 ' + tipI("编译通过的直接算「通过」；有错误、mBlock、空白的留给你一份一份看。<br>编译通过 ≠ 接线对、逻辑对。") + '</h2><div id="carMsg" class="muted">准备中…</div><div class="tc-progress" style="margin:10px 0"><i id="carBar" style="width:0%"></i></div><button class="btn ghost" onclick="CC.carStop&&CC.carStop()">■ 停止，剩下的手动看</button>', function () { if (st.finished) return; st.stop = true; st.userStop = true; st.ctl.abort(); });
  CC.carStop = function () { st.stop = true; st.userStop = true; st.ctl.abort(); };
  var draw = function () { var m = $("carMsg"), bar = $("carBar"); if (m) m.innerHTML = "已编 " + st.done + " / " + items.length + "　✓ 自动通过 " + st.pass + "　✗ 有错误 " + st.fail + (st.other ? "　🧩/⚠ 要看 " + st.other : ""); if (bar) bar.style.width = Math.round(st.done * 100 / items.length) + "%"; };
  var verdict = {}, cache = {}, idx = 0;
  var worker = async function () {
    while (!st.stop && idx < items.length) {
      var i = idx++, x = items[i], s = subs[i], c = (codes[x.id] || {}), code = c.code || "";
      if (!s || s.kind === "mblock") { verdict[x.id] = "manual"; st.other++; st.done++; draw(); continue; }
      if (!code.trim() || ccIsEmptyTemplate(code)) { verdict[x.id] = "manual"; st.other++; st.done++; draw(); continue; }
      var bf = ccBoardFor(s, code), key = bf.board + "|" + code, r;
      if (cache[key]) r = await cache[key];
      else { cache[key] = ccCompile(code, bf.board, st.ctl.signal); r = await cache[key]; if (r.ok) ccSaveResult(x.id, r, false); }
      if (st.stop) break;
      if (r.ok) CC.pre[x.id] = r;
      if (r.ok && r.status === "pass") { verdict[x.id] = { pass: true, version: x.version }; st.pass++; }
      else { verdict[x.id] = "manual"; if (r.ok && r.status === "fail") st.fail++; else st.other++; if (!r.ok && r.status === "offline") st.stop = true; }
      st.done++; draw();
    }
  };
  draw();
  await Promise.all([worker(), worker()]);
  // 编译通过的 → 确认版本没变才通过（跟 reviewApprove 一样小心）
  var auto = 0, failedSave = 0;
  var passIds = items.filter(function (x) { return verdict[x.id] && verdict[x.id].pass; });
  if (passIds.length) {
    var m = $("carMsg"); if (m) m.innerHTML = "正在把 " + passIds.length + " 份编译通过的标成「通过」…";
    var fresh = {}; try { fresh = await fetchCode(passIds.map(function (x) { return x.id; })); } catch (e) {}
    for (var k = 0; k < passIds.length; k++) {
      var x = passIds[k], f = fresh[x.id];
      if (!f || f.checked || reviewVersion(f) !== x.version) { verdict[x.id] = "manual"; continue; }   // 学生刚好重交 → 留给老师
      try { await applyCheck(x.id, true); auto++; } catch (e) { failedSave++; verdict[x.id] = "manual"; }
    }
  }
  CC.carStop = null;
  st.finished = true;
  if (b.isConnected) b.close(true);
  var left = items.filter(function (x) { return !(verdict[x.id] && verdict[x.id].pass) || verdict[x.id] === "manual"; })
    .filter(function (x) { var s = subById(x.id); return s && !s.checked; });
  return { left: left, auto: auto, fail: st.fail, other: st.other, failedSave: failedSave, stopped: st.userStop };
}

/* ---------------- 设定：编译服务网址 ---------------- */
async function ccSettings() {
  var h = await ccHealth(true);
  var v = await ask({ title: "编译服务网址", text: (h.ok ? "✅ 连得上。" + (h.cores ? "\n开发板：" + Object.keys(h.cores).map(function (k) { return k + " " + h.cores[k]; }).join("、") : "") + (h.lib_failed && h.lib_failed.length ? "\n⚠ 没装到的 Library：" + h.lib_failed.join("、") : "") : "❌ 连不上。确认 Docker Desktop 开着，双击过「START.bat」。") + "\n\n一般不用改。", input: true, value: CC.url, yes: "存" });
  if (!v) return;
  v = String(v).trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/.test(v)) { toast("网址格式不对", true); return; }
  CC.url = v; try { localStorage.setItem("cc_url", v); } catch (e) {}
  CC.health = null; var h2 = await ccHealth(true); toast(h2.ok ? "✅ 连上了" : "还是连不上", !h2.ok);
}

/* ---------------- 样式 ---------------- */
(function () {
  var css = ".cc{margin-top:8px}.cc [hidden]{display:none!important}.cc-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}.cc-bar select{width:auto;padding:6px 8px;font-size:13px}"
    + ".cc-file{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 6px;font-size:13px}.cc-file .ficon{width:22px;height:26px}.cc-file .mono{font-weight:700}.cc-fullx{position:sticky;top:0;float:right;z-index:3;margin-bottom:6px}"
    + ".cc-note{font-size:12.5px;color:var(--muted);margin:0 0 6px}.cc-editbn{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 10px;margin-bottom:6px;border-radius:10px;background:color-mix(in srgb,#f59e0b 16%,var(--panel));border:1px dashed #f59e0b;font-size:13px}"
    + ".cc.editing .cc-ed{outline:2px dashed #f59e0b;border-radius:10px}.cc-ed .cm-editor{border:1px solid var(--line);border-radius:10px}"
    + ".cc.full{position:fixed;inset:0;z-index:9500;background:var(--bg);padding:12px;overflow:auto;margin:0}.cc.full .cm-editor{max-height:calc(100vh - 140px)}body.cc-full-on{overflow:hidden}"
    + ".cc-res{margin-top:8px}.cc-res.stale{opacity:.6}.cc-res:empty{display:none}.cc-run{display:flex;gap:8px;align-items:center;padding:10px;border-radius:10px;background:var(--panel2)}"
    + ".cc-spin{display:inline-block;width:14px;height:14px;border:2px solid var(--line);border-top-color:var(--accent,#0e7490);border-radius:50%;animation:ccspin .8s linear infinite;margin-right:4px;vertical-align:-2px}@keyframes ccspin{to{transform:rotate(360deg)}}"
    + ".cc-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px}.cc-st{font-weight:900;padding:3px 10px;border-radius:999px;font-size:13px}.cc-st.pass{background:#dcfce7;color:#166534}.cc-st.err{background:#fee2e2;color:#991b1b}.cc-st.warn{background:#fef3c7;color:#92400e}"
    + ".cc-stale{color:#b45309;font-weight:800;font-size:12.5px}"
    + ".cc-mem{display:grid;grid-template-columns:52px 1fr 44px auto;gap:8px;align-items:center;font-size:13px;margin:4px 0}.cc-mem small{color:var(--muted)}.cc-memb{height:8px;border-radius:99px;background:var(--panel2);overflow:hidden}.cc-memb i{display:block;height:100%;background:#22c55e}.cc-memb.warn i{background:#f59e0b}.cc-memb.bad i{background:#ef4444}"
    + ".cc-miss{margin:6px 0;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,#3b82f6 12%,var(--panel));font-size:13.5px}"
    + ".cc-probs{display:flex;flex-direction:column;gap:4px;margin:6px 0}.cc-prob{display:grid;grid-template-columns:18px auto 1fr;gap:8px;text-align:left;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:var(--ink);font:inherit;font-size:13px;cursor:pointer}.cc-prob:disabled{cursor:default}.cc-prob:not(:disabled):hover{border-color:var(--accent,#0e7490)}"
    + ".cc-prob.error .cc-sev{color:#dc2626;font-weight:900}.cc-prob.warning .cc-sev{color:#d97706;font-weight:900}.cc-at{font-weight:800;white-space:nowrap;color:var(--muted)}.cc-msg{font-family:ui-monospace,Menlo,Consolas,monospace;word-break:break-word}.cc-msg em,.cc-bfirst em{display:block;font-style:normal;font-family:inherit;color:var(--ink);opacity:.85;margin-top:2px}"
    + ".cc-log{max-height:260px;overflow:auto;font-size:12px}.cc-foot{font-size:12px;margin-top:6px}.cc-off{padding:10px 12px;border-radius:10px;background:var(--panel2)}"
    + ".cc-hl{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:6px;font-size:12px}.cc-hc{padding:2px 8px;border-radius:99px;border:1px solid var(--line)}.cc-hc.pass{color:#166534}.cc-hc.fail{color:#991b1b}.cc-hc.old{opacity:.55;text-decoration:line-through dotted}"
    + ".cc-diff .cm-editor,.cc-diff .cm-mergeView{border:1px solid var(--line);border-radius:10px;max-height:70vh}.cc-diff .cm-mergeView .cm-editor{border:0}.sheet.cc-wide{max-width:min(1200px,96vw)}"
    + ".cc-blist{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:60vh;overflow:auto}.cc-bi{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;border-radius:10px;border:1px solid var(--line)}.cc-bi.pass{border-color:color-mix(in srgb,#22c55e 50%,var(--line))}.cc-bi.fail{border-color:color-mix(in srgb,#ef4444 55%,var(--line))}.cc-bl{font-weight:800;font-size:13px}.cc-bfirst{flex-basis:100%;font-size:12.5px;font-family:ui-monospace,Menlo,Consolas,monospace;color:var(--muted)}"
    + "html.dark .cc-st.pass{background:#14532d;color:#bbf7d0}html.dark .cc-st.err{background:#7f1d1d;color:#fecaca}html.dark .cc-st.warn{background:#78350f;color:#fde68a}html.dark .cc-hc.pass{color:#86efac}html.dark .cc-hc.fail{color:#fca5a5}"
    + ".cc-rem{margin-top:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--panel2)}.cc-rem:empty{display:none}.cc-remh{display:flex;gap:6px;align-items:center;margin-bottom:6px}"
    + ".cc-reml{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}.cc-remi{padding:8px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}.cc-remm{display:flex;gap:6px;align-items:center;font-size:12px}.cc-remm .btn{padding:2px 6px}.cc-remb{white-space:pre-wrap;word-break:break-word;margin-top:4px;font-size:14px}"
    + ".cc-chips{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}.cc-chips .chip{font-size:12px;padding:3px 9px;border-radius:99px;border:1px solid var(--line);background:var(--panel);color:var(--ink);cursor:pointer}.cc-chips .chip.hot{border-color:#ef4444;color:#b91c1c;font-weight:800}"
    + ".cc-remt{width:100%;resize:vertical;min-height:56px}.cc-remw{display:flex;flex-direction:column;gap:4px}.cc-remwk{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.cc-remoff{font-size:12.5px}"
    + "html.dark .cc-chips .chip.hot{color:#fca5a5}"
    + "@media (prefers-reduced-motion:reduce){.cc-spin{animation:none}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();
