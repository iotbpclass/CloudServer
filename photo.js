/* V9.0 📷 成品照片 + ⏰ 下课前 15 分钟提醒（setup_v9_photo_task.sql）
   学生：「今天的任务」最下面多一项成品照片 —— 没交 Code 也能交，上课时间交一样算出席。
   下课前 15 分钟：学生端跳提醒（记得交 Code 和照片），老师那边由 cron 推播。 */

/* ---------- 学生：任务清单里的「成品照片」那一行 ---------- */
function phRowHTML() {
  if (!ME || ME.role !== "student" || !STU.photo || STU.photo.missing) return "";
  var n = (STU.photo.photos || []).length;
  return '<article class="v861-taskrow ph-row" data-ph-row><span class="v861-task-art ph-art" aria-hidden="true">📷</span><div class="v861-taskcopy"><h3>' + esc(studentText("成品照片", "Project photo")) + "</h3><small>"
    + esc(studentText("把今天做好的作品拍下来（最多 3 张）", "Take a photo of what you built today (up to 3)")) + '</small></div><div class="v861-taskactions">'
    + '<span class="v861-taskstate ' + (n ? "ok" : "") + '">' + esc(n ? studentText("已交 " + n + " 张", n + " sent") : studentText("未提交", "Not sent")) + "</span>"
    + '<div class="v861-taskbuttons">' + '<button type="button" class="btn ' + (n ? "ghost " : "") + 'sm" onclick="phOpen()">' + esc(n ? studentText("重新交", "Resend") : studentText("交照片 ›", "Send photo ›")) + "</button>" + "</div></div></article>";
}

/* ---------- 学生：拍照 / 选照片 → 上传 → submit_photo ---------- */
var PH = { pics: [], busy: false };
function phOpen() {
  PH.pics = [];
  var b = openSheet('<h2>📷 ' + esc(studentText("交成品照片", "Send project photo")) + '</h2><div class="muted">' + esc(studentText("拍你今天做好的作品，最多 3 张。重新交会换掉之前的照片。", "Up to 3 photos. Sending again replaces the earlier ones.")) + "</div>"
    + '<div class="row" style="gap:8px;margin:12px 0"><label class="btn" style="margin:0">📸 ' + esc(studentText("拍照", "Camera")) + '<input type="file" accept="image/*" capture="environment" id="phCam" hidden></label>'
    + '<label class="btn ghost" style="margin:0">🖼 ' + esc(studentText("从相册选", "Choose")) + '<input type="file" accept="image/*" multiple id="phPick" hidden></label></div>'
    + '<div id="phPrev" class="ph-prev"></div><div class="acts"><button class="btn" type="button" id="phSend" disabled>' + esc(studentText("交出去", "Send")) + '</button><button class="btn ghost" type="button" onclick="closeSheets()">' + esc(studentText("取消", "Cancel")) + "</button></div>", null, {});
  function add(files) {
    [].slice.call(files || []).forEach(function (f) {
      if (PH.pics.length >= 3) return;
      var item = { file: f, url: URL.createObjectURL(f) }; PH.pics.push(item);
    });
    draw();
  }
  function draw() {
    var el = b.querySelector("#phPrev");
    el.innerHTML = PH.pics.map(function (p, i) { return '<div class="ph-th"><img src="' + esc(p.url) + '" alt=""><button type="button" data-i="' + i + '" aria-label="remove">✕</button></div>'; }).join("") + (PH.pics.length ? "" : '<div class="muted">' + esc(studentText("还没选照片", "No photo yet")) + "</div>");
    el.querySelectorAll("[data-i]").forEach(function (x) { x.addEventListener("click", function () { PH.pics.splice(+x.getAttribute("data-i"), 1); draw(); }); });
    b.querySelector("#phSend").disabled = !PH.pics.length || PH.busy;
  }
  b.querySelector("#phCam").addEventListener("change", function () { add(this.files); this.value = ""; });
  b.querySelector("#phPick").addEventListener("change", function () { add(this.files); this.value = ""; });
  b.querySelector("#phSend").addEventListener("click", function () { phSend(b); });
  draw();
}
async function phSend(b) {
  if (PH.busy || !PH.pics.length) return;
  PH.busy = true; var btn = b.querySelector("#phSend"), epoch = SESSION_EPOCH, paths = [];
  try {
    for (var i = 0; i < PH.pics.length; i++) {
      btn.disabled = true; btn.textContent = studentText("上传中 ", "Uploading ") + (i + 1) + "/" + PH.pics.length;
      var blob = await clCompress(PH.pics[i].file);
      paths.push(await clUpload(blob, "sub", "jpg", "image/jpeg", epoch));
    }
    var old = (STU.photo && STU.photo.photos) || [];
    var r = await sb.rpc("submit_photo", { p_photos: paths });
    if (r.error) { clRemove(paths); throw r.error; }
    clRemove(old);
    STU.photo = Object.assign({}, STU.photo || {}, { photos: paths });
    closeSheets(true);
    toast(r.data && r.data.home ? studentText("📷 照片交好了（不在上课时间，不算出席）", "📷 Sent (outside class time)") : studentText("📷 成品照片交好了！", "📷 Photo sent!"));
    if (location.hash === "#/s/submit" && typeof stuSubmit === "function") stuSubmit();
  } catch (e) {
    alertBox(/submit_photo|photo_subs/.test(String(e && e.message)) ? studentText("老师还没开这个功能（setup_v9_photo_task.sql）。", "Not set up yet.") : errText(e));
  } finally { PH.busy = false; if (btn.isConnected) { btn.disabled = false; btn.textContent = studentText("交出去", "Send"); } }
}

/* ---------- 学生：下课前 15 分钟提醒 ---------- */
function phEndLeft() {
  var P = STU && STU.photo;
  if (!ME || ME.role !== "student" || !(ME.in_class || ME.grace) || !P || !P.end) return null;
  var now = new Date(Date.now() + 8 * 3600000), hm = P.end.split(":"), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes(), endMin = (+hm[0]) * 60 + (+hm[1]);
  return endMin - nowMin;
}
function phEndTick() {
  if (!ME || ME.role !== "student") return;
  var left = phEndLeft(), bar = document.getElementById("phEndBar");
  var G = (STU.photo && STU.photo.grace != null) ? STU.photo.grace : 30;
  if (left === null || left > 15 || left <= -G) { if (bar) bar.remove(); return; }
  var noCode = !(STU.week || []).some(function (x) { return !x.date || x.date === STU.photo.date; }), noPh = !((STU.photo || {}).photos || []).length;
  var need = [noCode ? "Code" : "", noPh ? studentText("📷 成品照片", "📷 photo") : ""].filter(Boolean);
  var msg = (left > 0 ? "⏰ " + studentText("还有 " + left + " 分钟下课", left + " min left") : "⏰ " + studentText("已经下课了，" + (G + left) + " 分钟内交还算出席", "Class ended · " + (G + left) + " min left to count")) + (need.length ? " · " + studentText("记得交 ", "Remember to send ") + need.join(studentText(" 和 ", " and ")) : " · " + studentText("都交了 👍", "all sent 👍"));
  var app = document.getElementById("app");
  if (app && location.hash.indexOf("#/s/") === 0) {
    if (!bar) { bar = document.createElement("div"); bar.id = "phEndBar"; bar.className = "ph-endbar"; app.insertBefore(bar, app.firstChild); }
    if (bar.parentNode !== app) app.insertBefore(bar, app.firstChild);
    bar.textContent = msg; bar.classList.toggle("done", !need.length);
  }
  var key = "iot-endrem:" + (STU.photo.class_id || "") + ":" + (STU.photo.date || "");
  var seen = false; try { seen = localStorage.getItem(key) === "1"; } catch (e) {}
  if (!seen && need.length && left > 0) {
    try { localStorage.setItem(key, "1"); } catch (e) {}
    alertBox(studentText("还有 " + left + " 分钟下课！\n记得交 " + need.join(" 和 ") + "。", left + " minutes left!\nRemember to send your " + need.join(" and ") + "."));
    try { if ("Notification" in window && Notification.permission === "granted") new Notification("⏰ " + studentText("快下课了", "Class ending soon"), { body: studentText("记得交 ", "Send your ") + need.join(studentText(" 和 ", " and ")), icon: "icons/icon-192.png" }); } catch (e) {}
  }
}
setInterval(function () { try { phEndTick(); } catch (e) {} }, 20000);
window.addEventListener("hashchange", function () { setTimeout(function () { try { phEndTick(); } catch (e) {} }, 600); });

/* ---------- 老师：成品照片也出现在「挑照片」里 ---------- */
async function phTeacherLoad() {
  if (!T) return;
  var r = await sb.from("photo_subs").select("id,student_id,class_id,week,date,photos,home,review").gte("date", new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10));
  T.photoSubs = r.error ? [] : (r.data || []).map(function (x) {
    var st = (T.students || []).find(function (s) { return s.id === x.student_id; });
    return Object.assign({}, x, { name: st ? st.name : "?", task: "照片", partners: [] });
  });
}
