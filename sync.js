/* =====================================================================
   第 6 批：老师改了东西，学生页马上同步
   ① 即时：订阅资料库的「该刷新了」信号（cls-班ID / stu-学生ID / iot-all），1–2 秒内刷新
   ② 保底：每 10 秒问一次 my_sync_stamp()，指纹变了才刷新（推送断线也不怕）
   刷新 = 重新读取资料、重画现在这一页；正在打字、开着视窗、正在交 Code、在测验/游戏/宠物页时先等一下
   ===================================================================== */
var SYNC = { chs: [], key: "", poll: null, stamp: null, pend: null, running: false, last: 0 };

function syncIsStu() { return !!(ME && (ME.role === "student" || ME.role === "demo")); }

function syncBlocked() {
  if (!syncIsStu() || typeof LOGGING_OUT !== "undefined" && LOGGING_OUT) return true;
  if (document.visibilityState !== "visible") return true;
  if (STU.busy || STU.todayBusy || STU.confirmTask) return true;
  if (document.querySelector("#modals .back")) return true;                       // 有视窗开着
  var a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.readOnly && !a.disabled) return true;   // 正在打字
  if (typeof onLivePage === "function" && onLivePage()) return true;              // 测验、游戏、投影
  if (/^#\/s\/pet/.test(location.hash)) return true;                              // 宠物房间
  return false;
}

function syncLater(ms) { clearTimeout(SYNC.pend); SYNC.pend = setTimeout(syncNow, ms); }

function syncNow() {
  clearTimeout(SYNC.pend);
  if (!syncIsStu()) return;
  if (SYNC.running) { syncLater(1500); return; }
  if (syncBlocked()) { syncLater(3000); return; }                                 // 等学生打完字、关掉视窗再刷新
  if (Date.now() - SYNC.last < 1500) { syncLater(1500); return; }                 // 连续好几个信号只刷一次
  SYNC.running = true; SYNC.last = Date.now();
  var epoch = SESSION_EPOCH;
  try { if (typeof saveDraft === "function" && $("sCode")) saveDraft(); } catch (e) {}
  refreshMe()
    .then(function () { if (sessionAlive(epoch) && !STU.busy) return loadStudent(); })
    .then(function () { if (sessionAlive(epoch) && !STU.busy && !syncBlocked()) route(); })
    .catch(function () {})
    .then(function () { SYNC.running = false; });
}

async function syncPoll(silent) {
  if (!ME || ME.role !== "student" || document.visibilityState !== "visible") return;
  var epoch = SESSION_EPOCH, r;
  try { r = await sb.rpc("my_sync_stamp"); } catch (e) { return; }
  if (!sessionAlive(epoch) || !r || r.error || !r.data) return;
  var changed = !silent && SYNC.stamp && r.data !== SYNC.stamp;
  SYNC.stamp = r.data;
  if (changed) syncNow();
}

function syncStopChannels() {
  SYNC.chs.forEach(function (ch) { try { sb.removeChannel(ch); } catch (e) {} });
  SYNC.chs = []; SYNC.key = "";
}

// loadStudent() 读完资料就会叫这个：换班 / 换人才重新订阅，不会重复
function syncStart() {
  if (!syncIsStu() || typeof sb === "undefined" || !sb.channel) return;
  var key = ME.role + "|" + ME.id + "|" + (ME.class_id || "");
  if (key !== SYNC.key) {
    syncStopChannels();
    SYNC.key = key; SYNC.stamp = null;
    var topics = ["iot-all"];
    if (ME.class_id) topics.push("cls-" + ME.class_id);
    if (ME.role === "student" && ME.id) topics.push("stu-" + ME.id);
    topics.forEach(function (t) {
      try { SYNC.chs.push(sb.channel(t).on("broadcast", { event: "refresh" }, function () { syncNow(); }).subscribe()); } catch (e) {}
    });
  }
  if (!SYNC.poll && ME.role === "student") SYNC.poll = setInterval(function () { syncPoll(false); }, 10000);
  if (ME.role === "student") syncPoll(true);   // 记下现在的指纹（刚读完，不用再刷新）
}

function syncStop() {
  syncStopChannels();
  clearInterval(SYNC.poll); clearTimeout(SYNC.pend);
  SYNC.poll = null; SYNC.stamp = null; SYNC.running = false;
}

// 学生停下打字（离开输入框）时，如果有等着的刷新，马上补上
document.addEventListener("focusout", function () { if (SYNC.pend && syncIsStu()) syncLater(600); }, true);
