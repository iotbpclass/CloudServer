/* =================================================================
   chat.js · 💬 问老师（学生 ↔ 老师一对一，setup_v9_chat.sql）
   · 学生：更多 → 💬 问老师（#/s/chat）；老师：#/t/chat（待办、学生管理的红点会带过来）
   · 讯息、附档都不能删；晚上 8 点到早上 8 点学生会看到「老师明天才会回」
   · 附档：.ino / .mblock / 照片 / 从我的 Code 挑一份；放在 chat-files（没有删除权限）
   ================================================================= */
var CHAT = { msgs: [], inbox: [], sid: "", poll: null, busy: false, unreadAt: 0 };
var CHAT_B = "chat-files";

function chatKindOf(name) { var n = String(name || "").toLowerCase(); return /\.ino$|\.txt$|\.c$|\.cpp$|\.h$/.test(n) ? "ino" : /\.mblock$|\.sb3$/.test(n) ? "mblock" : /\.(jpe?g|png|webp|gif|heic)$/.test(n) ? "photo" : "other"; }
function chatSafe(n) { return String(n || "file").replace(/[^\w.\-\u4e00-\u9fff]+/g, "_").slice(-80); }
function chatNight() { var h = Number(new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 13)); return h >= 20 || h < 8; }
function chatTime(t) { var d = new Date(new Date(t).getTime() + 8 * 3600e3).toISOString(); return d.slice(5, 10).replace("-", "/") + " " + d.slice(11, 16); }
async function chatUrl(path, dl) { var r = await sb.storage.from(CHAT_B).createSignedUrl(path, 3600, dl ? { download: chatSafe(dl) } : undefined); return r.data ? (r.data.signedUrl || r.data.signedURL) : ""; }
// 照片直接打开；其他档案用原本的名字下载
async function chatOpenFile(path, name, kind) { var u = await chatUrl(path, kind === "photo" ? "" : name); if (u) window.open(u, "_blank", "noopener"); else toast("打不开这个档案", true); }

function chatBubbles(msgs, meTeacher) {
  if (!msgs.length) return '<div class="chat-empty">' + (meTeacher ? "还没有讯息。" : studentText("有问题就在下面写给老师，也可以附上你的 .ino、mBlock 或照片。", "Ask your teacher anything below. You can attach your .ino, mBlock file or a photo.")) + "</div>";
  var last = "";
  return msgs.map(function (m) {
    var mine = meTeacher ? m.from_teacher : !m.from_teacher, day = chatTime(m.created_at).slice(0, 5), sep = "";
    if (day !== last) { sep = '<div class="chat-day">' + day + "</div>"; last = day; }
    var file = m.file_path ? '<button type="button" class="chat-file" onclick="chatOpenFile(' + jsq(m.file_path) + "," + jsq(m.file_name || "") + "," + jsq(m.file_kind || "") + ')">' + (m.file_kind === "photo" ? "🖼️" : m.file_kind === "mblock" ? "🧩" : m.file_kind === "ino" ? "📄" : "📎") + " " + esc(m.file_name || "档案") + "</button>" : "";
    return sep + '<div class="chat-b ' + (mine ? "me" : "them") + '"><div class="chat-bb">' + (m.body ? '<div class="chat-tx">' + esc(m.body) + "</div>" : "") + file + '<small>' + chatTime(m.created_at).slice(6) + (mine && meTeacher && m.read_at ? " · 看过了" : "") + "</small></div></div>";
  }).join("");
}
function chatComposer(teacher) {
  return '<div class="chat-comp"><textarea id="chatIn" rows="2" maxlength="2000" placeholder="' + esc(teacher ? "回覆……" : studentText("写给老师……", "Write to your teacher…")) + '"></textarea>'
    + '<div class="chat-acts"><label class="btn ghost sm chat-up">📎 ' + (teacher ? "附档" : studentText("附档", "Attach")) + '<input type="file" id="chatFile" hidden accept=".ino,.txt,.c,.cpp,.h,.mblock,.sb3,image/*"></label>'
    + (teacher ? "" : '<button type="button" class="btn ghost sm" onclick="chatPickLib()">💾 ' + studentText("从我的 Code 挑", "From My Code") + "</button>")
    + '<span id="chatPicked" class="muted"></span><span class="sp" style="flex:1"></span><button type="button" class="btn sm" id="chatSend" onclick="chatSend(' + (teacher ? "true" : "false") + ')">' + (teacher ? "传送" : studentText("传送", "Send")) + "</button></div></div>";
}
function chatHookFile() {
  var f = $("chatFile"); if (!f) return;
  f.onchange = function () { CHAT.file = f.files && f.files[0] || null; CHAT.lib = null; var p = $("chatPicked"); if (p) p.textContent = CHAT.file ? "📎 " + CHAT.file.name : ""; };
}
async function chatUpload(sid, teacher) {
  var name, blob, kind;
  if (CHAT.file) {
    name = CHAT.file.name; kind = chatKindOf(name);
    if (CHAT.file.size > 10 * 1048576) throw new Error(studentText("档案太大（最多 10 MB）", "File too large (max 10 MB)"));
    blob = kind === "photo" && typeof clCompress === "function" ? await clCompress(CHAT.file) : CHAT.file;
    if (kind === "photo") name = name.replace(/\.[^.]+$/, "") + ".jpg";
  } else if (CHAT.lib) {
    name = CHAT.lib.name; kind = CHAT.lib.kind; blob = CHAT.lib.blob;
  } else return null;
  // 储存空间不收中文档名：路径只用英文数字，原本的名字存在 file_name
  var ext = (/\.([A-Za-z0-9]{1,8})$/.exec(name) || [])[1];
  var path = sid + "/" + (teacher ? "t_" : "") + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8) + (ext ? "." + ext.toLowerCase() : "");
  var r = await sb.storage.from(CHAT_B).upload(path, blob, { upsert: false, contentType: kind === "photo" ? "image/jpeg" : "application/octet-stream" });
  if (r.error) throw r.error;
  return { path: path, name: name, kind: kind };
}
async function chatSend(teacher) {
  if (CHAT.busy) return;
  var t = $("chatIn"), body = t ? t.value.trim() : "", sid = teacher ? CHAT.sid : (ME && ME.id);
  if (!body && !CHAT.file && !CHAT.lib) return;
  CHAT.busy = true; var btn = $("chatSend"); if (btn) btn.disabled = true;
  try {
    var up = await chatUpload(sid, teacher);
    var r = teacher ? await sb.rpc("chat_reply", { p_student: sid, p_body: body, p_file_path: up && up.path, p_file_name: up && up.name, p_kind: up && up.kind })
                    : await sb.rpc("chat_send", { p_body: body, p_file_path: up && up.path, p_file_name: up && up.name, p_kind: up && up.kind });
    if (r.error) throw r.error;
    if (r.data && r.data.ok === false) throw new Error(r.data.error);
    CHAT.file = null; CHAT.lib = null; if (t) t.value = "";
    if (teacher) await chatThreadLoad(true); else await chatMyLoad(true);
  } catch (e) {
    toast((/chat_|chat-files/.test(String(e && e.message)) ? "还没跑 setup_v9_chat.sql：" : "") + friendlyDbError(e), true);
  } finally { CHAT.busy = false; btn = $("chatSend"); if (btn) btn.disabled = false; }
}

/* ---------- 学生 ---------- */
async function stuChat() {
  if (!ME || ME.role !== "student") { $("app").innerHTML = '<div class="card">' + emptyState("none", studentText("体验班不能用", "Not available for trial classes"), "") + "</div>"; return; }
  $("app").innerHTML = whoHTML() + '<div class="sx-title"><h1>💬 ' + studentText("问老师", "Ask teacher") + " " + tipI(studentText("只有你跟老师看得到。讯息传了就不能删。作业还是要用「交 Code」交，这里是问问题用的。", "Only you and your teacher can see this. Messages can't be deleted. Hand in homework with Submit — this is for questions.")) + "</h1></div>"
    + (chatNight() ? '<div class="chat-night">🌙 ' + studentText("老师晚上 8 点后不回讯息，你可以先传，老师明天会回你。", "Your teacher doesn't reply after 8 pm. Send it anyway — you'll get a reply tomorrow.") + "</div>" : "")
    + '<section class="sx-panel chat-panel"><div id="chatList" class="chat-list"><div class="loading"><i></i><i></i><i></i></div></div>' + chatComposer(false) + "</section>";
  chatHookFile();
  await chatMyLoad(true);
  chatStartPoll("#/s/chat", function () { return chatMyLoad(false); });
}
async function chatMyLoad(scroll) {
  var r = await sb.rpc("chat_my");
  var el = $("chatList"); if (!el) return;
  if (r.error || !r.data || !r.data.ok) { el.innerHTML = '<div class="err">' + esc(r.error && /chat_my/.test(r.error.message || "") ? "请老师跑 setup_v9_chat.sql" : (r.data && r.data.error) || friendlyDbError(r.error || {})) + "</div>"; return; }
  chatTopDot(false); if (window.STU_DOTS && STU_DOTS.chat) { STU_DOTS.chat = false; if (typeof chatStuDots === "function") chatStuDots(); }
  var sig = JSON.stringify(r.data.msgs.map(function (m) { return m.id + (m.read_at ? 1 : 0); }));
  if (sig === CHAT.sig && !scroll) return;
  CHAT.sig = sig; CHAT.msgs = r.data.msgs;
  el.innerHTML = chatBubbles(CHAT.msgs, false); el.scrollTop = el.scrollHeight;
  STU_DOTS.chat = false; chatStuDots();
}
async function chatPickLib() {
  var L = (typeof CL !== "undefined" && CL.lib) || null;
  if (!L && typeof clLoad === "function") { try { L = await clLoad(); } catch (e) {} }
  var files = ((L && L.files) || []).filter(function (f) { return f.kind !== "photo"; });
  if (!files.length) { toast(studentText("你的「我的 Code」还没有存东西", "Nothing saved in My Code yet")); return; }
  var b = openSheet("<h2>💾 " + studentText("从我的 Code 挑一份", "Pick from My Code") + '</h2><div class="llist">' + files.map(function (f, i) {
    return '<button type="button" class="lrow clrow" data-i="' + i + '"><span class="fi">' + (typeof kindIcon === "function" ? kindIcon(f.kind) : "📄") + '</span><span class="sp"><b>' + esc(f.title) + "</b></span></button>";
  }).join("") + "</div>");
  b.querySelectorAll("[data-i]").forEach(function (btn) {
    btn.onclick = async function () {
      var f = files[+btn.getAttribute("data-i")];
      try {
        var blob = f.kind === "ino" ? new Blob([f.code || ""], { type: "text/plain" }) : (f.file_path ? await clBlob(f.file_path) : null);
        if (!blob) throw new Error("读不到");
        CHAT.lib = { name: f.title + (f.kind === "mblock" ? ".mblock" : ".ino"), kind: f.kind === "mblock" ? "mblock" : "ino", blob: blob }; CHAT.file = null;
        var p = $("chatPicked"); if (p) p.textContent = "💾 " + CHAT.lib.name;
        closeSheets();
      } catch (e) { toast(friendlyDbError(e), true); }
    };
  });
}
function chatStuDots() {
  if (typeof STU_DOTS !== "object") return;
  STU_DOTS.more = STU_DOTS.chat ? "red" : STU_DOTS.more === "red" && !STU_DOTS.chat ? false : STU_DOTS.more;
  if (typeof paintNav === "function" && typeof studentNav === "function" && /^#\/s\//.test(location.hash)) paintNav("s", studentNav(), stuNavActive(location.hash.split("/")[2] || "submit"), STU_DOTS);
}

/* ---------- 老师 ---------- */
function chatWith(sid) { closeSheets && closeSheets(true); CHAT.sid = sid || ""; if (location.hash === "#/t/chat") pageChat(); else go("#/t/chat"); }
async function pageChat() {
  CHAT.sid = CHAT.sid || "";
  $("app").innerHTML = (typeof trkNavHTML === "function" ? trkNavHTML(typeof trackerClass === "function" ? trackerClass() : null, "chatpage", null) : '<h1>💬 学生讯息</h1>')
    + '<div class="muted" style="margin:-4px 0 10px;font-size:12.5px">💬 学生在「问老师」传来的问题。讯息不能删，学生晚上 8 点后会看到「老师明天才回」。</div>'
    + '<div class="chat-t"><section class="chat-inbox card" id="chatInbox"><div class="loading"><i></i><i></i><i></i></div></section><section class="chat-thread card" id="chatThread">' + (CHAT.sid ? "" : '<div class="chat-empty">左边选一个学生。</div>') + "</section></div>";
  await chatInboxLoad();
  if (CHAT.sid) chatOpen(CHAT.sid);
  chatStartPoll("#/t/chat", function () { return Promise.all([chatInboxLoad(), CHAT.sid ? chatThreadLoad(false) : null]); });
}
async function chatInboxLoad() {
  var r = await sb.rpc("chat_inbox"), el = $("chatInbox"); if (!el) return;
  if (r.error) { el.innerHTML = '<div class="err">' + esc(/chat_inbox/.test(r.error.message || "") ? "还没跑 setup_v9_chat.sql" : friendlyDbError(r.error)) + "</div>"; return; }
  CHAT.inbox = r.data || [];
  var unread = CHAT.inbox.reduce(function (a, x) { return a + (x.unread || 0); }, 0);
  if (T) { T.chatUnread = unread; } chatTopDot(unread);
  el.innerHTML = CHAT.inbox.length ? CHAT.inbox.map(function (x) {
    var c = typeof findClass === "function" ? findClass(x.class_id) : null;
    return '<button type="button" class="chat-row' + (x.student_id === CHAT.sid ? " on" : "") + '" onclick="chatOpen(' + jsq(x.student_id) + ')"><span class="sp"><b>' + esc(x.name) + ' <span class="lvl">' + esc(x.level) + "</span></b><small>" + esc((c ? c.name + " · " : "") + (x.last || "")) + '</small></span><span class="chat-meta"><small>' + chatTime(x.last_at).slice(0, 5) + "</small>" + (x.unread ? '<i class="chat-n">' + x.unread + "</i>" : "") + "</span></button>";
  }).join("") : '<div class="chat-empty">还没有学生传讯息。</div>';
}
async function chatOpen(sid) {
  CHAT.sid = sid; CHAT.tsig = "";
  document.querySelectorAll(".chat-row").forEach(function (b) { b.classList.toggle("on", b.getAttribute("onclick").indexOf(sid) >= 0); });
  var s = typeof findStudent === "function" ? findStudent(sid) : null, el = $("chatThread"); if (!el) return;
  el.innerHTML = '<div class="chat-th"><button type="button" class="btn ghost sm chat-back" onclick="CHAT.sid=\'\';pageChat()">‹</button><b>' + esc(s ? s.name : "") + '</b>' + (s ? ' <span class="lvl">' + esc(s.level) + '</span><span class="sp" style="flex:1"></span><button type="button" class="btn ghost sm" onclick="openStudent(' + jsq(sid) + ')">👤 学生资料</button>' : "") + '</div><div id="chatList" class="chat-list"><div class="loading"><i></i><i></i><i></i></div></div>' + chatComposer(true);
  document.querySelector(".chat-t").classList.add("open");
  chatHookFile();
  await chatThreadLoad(true);
  chatInboxLoad();
}
async function chatThreadLoad(scroll) {
  if (!CHAT.sid) return;
  var r = await sb.rpc("chat_thread", { p_student: CHAT.sid }), el = $("chatList"); if (!el) return;
  if (r.error || !r.data) return;
  var sig = JSON.stringify(r.data.msgs.map(function (m) { return m.id + (m.read_at ? 1 : 0); }));
  if (sig === CHAT.tsig && !scroll) return;
  CHAT.tsig = sig;
  el.innerHTML = chatBubbles(r.data.msgs, true); el.scrollTop = el.scrollHeight;
}

/* ---------- 轮询 + 红点 ---------- */
function chatStartPoll(hash, fn) {
  clearInterval(CHAT.poll);
  CHAT.poll = setInterval(function () { if (location.hash !== hash || document.hidden) return; fn(); }, 15000);
}
function chatTopDot(on) { var b = document.getElementById("chatTop"); if (b) b.classList.toggle("has", !!on); }
async function chatUnreadTick() {
  if (!window.ME || !window.sb || document.hidden) return;
  try {
    if (ME.role === "teacher") {
      var r = await sb.rpc("chat_unread_teacher"); if (r.error) return;
      var n = r.data || 0; chatTopDot(n); if (T && T.chatUnread !== n) { T.chatUnread = n; if (typeof paintNav === "function" && /^#\/t\//.test(location.hash)) paintNav("t", TEACHER_NAV, navActive(), navDots()); }
    } else if (ME.role === "student") {
      var r2 = await sb.rpc("chat_unread_me"); if (r2.error) return;
      var on = (r2.data || 0) > 0; chatTopDot(on);
      if (!!STU_DOTS.chat !== on) { STU_DOTS.chat = on ? "red" : false; chatStuDots(); }
    }
  } catch (e) {}
}
setInterval(chatUnreadTick, 15000);
// 回到 app（切回分页、手机从背景回来）马上检查一次
document.addEventListener("visibilitychange", function () { if (!document.hidden) chatUnreadTick(); });
window.addEventListener("focus", function () { chatUnreadTick(); });
// 推播到了（app 开着的时候）→ 马上更新红点
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", function (e) {
  if (e.data && e.data.type === "push") { chatUnreadTick(); if (/#\/[ts]\/chat/.test(location.hash) && CHAT.poll) { try { (location.hash.indexOf("#/t/") === 0 ? Promise.all([chatInboxLoad(), CHAT.sid ? chatThreadLoad(false) : null]) : chatMyLoad(false)); } catch (_) {} } }
});
setTimeout(chatUnreadTick, 4000);

(function () {
  var css = ".chat-panel{padding:0!important;overflow:hidden;display:flex;flex-direction:column}"
    + ".chat-list{height:min(58vh,520px);overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:6px;background:var(--panel2)}"
    + ".chat-empty{color:var(--ink3);font-size:13px;text-align:center;margin:auto;padding:20px}"
    + ".chat-day{align-self:center;font-size:11px;color:var(--ink3);background:var(--panel);border-radius:99px;padding:1px 10px;margin:6px 0}"
    + ".chat-b{display:flex}.chat-b.me{justify-content:flex-end}"
    + ".chat-bb{max-width:78%;border-radius:16px;padding:8px 12px;background:var(--panel);border:1px solid var(--line);display:flex;flex-direction:column;gap:4px}"
    + ".chat-b.me .chat-bb{background:var(--accent);color:#fff;border-color:transparent}"
    + ".chat-tx{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14.5px;line-height:1.5}"
    + ".chat-bb small{font-size:10.5px;opacity:.7;align-self:flex-end}"
    + ".chat-file{border:1px solid currentColor;background:none;color:inherit;border-radius:10px;padding:5px 9px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;text-align:left}"
    + ".chat-comp{border-top:1px solid var(--line);padding:10px;background:var(--panel)}.chat-comp textarea{margin:0;min-height:44px;resize:vertical}"
    + ".chat-acts{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px}.chat-up{cursor:pointer}"
    + ".chat-night{background:#fef3c7;color:#92400e;border-radius:12px;padding:8px 12px;font-size:13px;font-weight:700;margin-bottom:10px}"
    + ".chat-t{display:grid;grid-template-columns:minmax(220px,320px) minmax(0,1fr);gap:12px;align-items:start}"
    + ".chat-inbox{padding:6px!important;max-height:70vh;overflow-y:auto}.chat-thread{padding:0!important;overflow:hidden}"
    + ".chat-row{display:flex;gap:8px;width:100%;text-align:left;background:none;border:0;border-radius:12px;padding:10px;cursor:pointer;color:var(--ink);font:inherit}"
    + ".chat-row:hover,.chat-row.on{background:var(--panel2)}.chat-row .sp{flex:1;min-width:0}.chat-row b{display:block;font-size:14px}"
    + ".chat-row small{display:block;color:var(--ink3);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".chat-meta{display:flex;flex-direction:column;align-items:flex-end;gap:4px}.chat-n{font-style:normal;background:#ef4444;color:#fff;border-radius:99px;font-size:11px;font-weight:800;padding:0 7px}"
    + ".chat-th{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}.chat-back{display:none}"
    + "@media(max-width:760px){.chat-t{grid-template-columns:1fr}.chat-t.open .chat-inbox{display:none}.chat-t:not(.open) .chat-thread{display:none}.chat-back{display:inline-flex}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
})();
