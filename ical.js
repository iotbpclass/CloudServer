/* =================================================================
   ical.js · 📆 日历订阅（.ics 网址）· 配 setup4e.sql + Edge Function「iot-ical」
   · 老师：⚙️ 设定 → 📆 日历订阅（自己的网址、上课地点、重设）
   · 学生：今天页「下一堂课」下面的「📅 订阅日历」（只有自己的班；家长用同一条）
   · 「别拖了」→ 设置 → 📆 Google 日历 → ＋ 加一个日历 → 贴老师的网址 → 立即更新
   ================================================================= */
function icalUrl(token) { return CFG.SUPABASE_URL + "/functions/v1/iot-ical?t=" + encodeURIComponent(token); }
function icalWebcal(u) { return u.replace(/^https?:/, "webcal:"); }
function icalGoogle(u) { return "https://calendar.google.com/calendar/render?cid=" + encodeURIComponent(icalWebcal(u)); }
function icalErr(e) {
  var t = errText(e);
  if (/my_ical_token|ical_reset/.test(t) && /could not find|does not exist|schema cache/i.test(t)) return "还没跑 setup4e.sql（日历订阅）。先去 Supabase 跑一次。";
  return /[一-鿿]/.test(t) ? t : friendlyDbError(e);
}
async function icalCopy(btn, text) { flash(btn, (await copyText(text)) ? "✅ 已复制" : "复制失败"); }

/* ---------- 老师：设定页的卡片 ---------- */
function icalSettingsCard() {
  setTimeout(icalCardFill, 30);
  return '<div class="card" id="icalCard"><h2>📆 日历订阅 ' + tipI("每个人一条私人网址（.ics），贴进任何日历 app 都可以订阅：<br>· <b>老师</b>：全部班的课、补课、复习课、成品化、停课，还有成品化前 3 周的「锁定 + 买零件」<br>· <b>学生 / 家长</b>：只有自己那个班，加上自己班的锁定日<br>课表跟「📅 时间表」同一套计算，改了时间表，日历 app 下次更新就跟着变（Google 日历大约几个钟头更新一次）。<br>体验班、已离开的学生没有日历。网址外泄了就按「重设」，旧网址马上作废。") + '</h2><div class="loading"><i></i><i></i><i></i></div></div>';
}
async function icalCardFill() {
  var box = $("icalCard"); if (!box) return;
  var epoch = SESSION_EPOCH, r = await sb.rpc("my_ical_token");
  if (!sessionAlive(epoch)) return;
  box = $("icalCard"); if (!box) return;
  var head = box.querySelector("h2").outerHTML;
  if (r.error || !r.data || !r.data.token) { box.innerHTML = head + '<div class="err">' + esc(r.error ? icalErr(r.error) : "拿不到网址") + "</div>"; return; }
  var d = r.data, url = icalUrl(d.token);
  var st = await sb.from("students").select("*").order("name");
  if (!sessionAlive(epoch)) return;
  box = $("icalCard"); if (!box) return;
  var studs = (st.data || []).filter(function (s) { return !s.left_at; });
  box.innerHTML = head
    + '<label>我的网址（全部班）</label>'
    + '<div class="filerow"><input type="text" id="icalUrlT" readonly value="' + esc(url) + '" style="flex:1;min-width:0;font-size:12.5px" onclick="this.select()"><button class="btn" type="button" id="icalCopyT">📋 复制</button></div>'
    + '<div class="acts"><a class="btn ghost" href="' + esc(icalGoogle(url)) + '" target="_blank" rel="noopener">➕ Google 日历</a><a class="btn ghost" href="' + esc(icalWebcal(url)) + '">➕ Apple 日历</a><a class="btn ghost" href="' + esc(url) + '" target="_blank" rel="noopener">👀 打开看看</a></div>'
    + '<div class="rules" style="margin-top:8px">接到「别拖了」：设置 → 📆 Google 日历 → ＋ 加一个日历 → 贴上面的网址 → 按「立即更新」。</div>'
    + '<div class="muted" style="margin-top:6px">' + (d.last_used ? "最后一次被日历 app 读取：" + esc(fmtTime(d.last_used)) : "还没有日历 app 读过这条网址") + " · 学生拿了网址：" + esc(d.students) + " 人（已经在用 " + esc(d.students_used) + " 人）</div>"
    + '<label style="margin-top:12px">上课地点（会出现在每一堂课的「地点」）</label>'
    + '<div class="filerow"><input type="text" id="icalLoc" maxlength="120" placeholder="例如：XX 补习中心, Batu Pahat" value="' + esc(d.location || "") + '" style="flex:1;min-width:0"><button class="btn ghost" type="button" id="icalLocSave">保存</button></div>'
    + '<h3 class="sch-h" style="margin-top:14px">🔁 重设网址（旧网址马上作废）</h3>'
    + '<div class="acts"><button class="btn ghost" type="button" id="icalResetT">重设我的网址</button><button class="btn ghost" type="button" id="icalResetAll">全部学生的都作废</button></div>'
    + '<div class="filerow" style="margin-top:6px"><select id="icalStu" style="flex:1;min-width:0"><option value="">— 选一个学生 —</option>' + studs.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.level + " · " + s.name) + "</option>"; }).join("") + '</select><button class="btn ghost" type="button" id="icalResetS">重设这个学生的</button></div>'
    + '<div class="muted" style="font-size:12.5px">学生的网址重设之后，他要再按一次「📅 订阅日历」拿新的，旧的订阅会变空。</div>';

  $("icalCopyT").addEventListener("click", function () { icalCopy(this, url); });
  $("icalLocSave").addEventListener("click", async function () {
    var v = $("icalLoc").value.trim().slice(0, 120), e = SESSION_EPOCH;
    var w = await sb.from("app_settings").upsert({ key: "ical", value: { location: v } }, { onConflict: "key" });
    if (!sessionAlive(e)) return;
    if (w.error) { alertBox(friendlyDbError(w.error)); return; }
    toast(v ? "✅ 地点保存好了" : "✅ 地点清掉了");
  });
  $("icalResetT").addEventListener("click", async function () {
    if (!(await ask({ title: "重设你的日历网址？", text: "旧网址马上作废。「别拖了」和其他日历 app 里要删掉旧的、贴新的网址。", yes: "重设", danger: true }))) return;
    var x = await sb.rpc("ical_reset", {});
    if (x.error) { alertBox(icalErr(x.error)); return; }
    toast("✅ 换好新网址了，记得去「别拖了」换掉旧的"); icalCardFill();
  });
  $("icalResetAll").addEventListener("click", async function () {
    if (!(await ask({ title: "全部学生的日历网址都作废？", text: "所有学生 / 家长已经订阅的日历会变空，他们要再按「📅 订阅日历」拿新的网址。你自己的网址不会变。", yes: "全部作废", danger: true }))) return;
    var x = await sb.rpc("ical_reset", { p_all_students: true });
    if (x.error) { alertBox(icalErr(x.error)); return; }
    toast("✅ 作废了 " + ((x.data && x.data.n) || 0) + " 条"); icalCardFill();
  });
  $("icalResetS").addEventListener("click", async function () {
    var sel = $("icalStu"), sid = sel.value; if (!sid) { alertBox("先选一个学生"); return; }
    var nm = sel.options[sel.selectedIndex].textContent;
    if (!(await ask({ title: "重设 " + nm + " 的日历网址？", text: "他现在的网址马上作废。", yes: "重设", danger: true }))) return;
    var x = await sb.rpc("ical_reset", { p_student: sid });
    if (x.error) { alertBox(icalErr(x.error)); return; }
    toast((x.data && x.data.n) ? "✅ 重设好了" : "这个学生还没拿过网址，不用重设"); icalCardFill();
  });
}

/* ---------- 学生：今天页的按钮 + 视窗 ---------- */
function icalStuBtnHTML() {
  if (!ME || ME.role !== "student") return "";
  return '<div class="acts" style="margin-top:6px"><button class="btn ghost sm" type="button" onclick="icalStudentSheet()">📅 ' + esc(studentText("订阅日历", "Subscribe to calendar")) + "</button></div>";
}
async function icalStudentSheet() {
  var epoch = SESSION_EPOCH, r = await sb.rpc("my_ical_token");
  if (!sessionAlive(epoch)) return;
  if (r.error || !r.data || !r.data.token) { alertBox(r.error ? icalErr(r.error) : studentText("拿不到网址，请问老师。", "Couldn't get the link. Please ask your teacher.")); return; }
  var url = icalUrl(r.data.token), T2 = studentText;
  openSheet('<h2>📅 ' + esc(T2("订阅上课日历", "Subscribe to class calendar")) + "</h2>"
    + '<div class="muted">' + esc(T2("把你的班的上课时间、停课、复习课、成品化放进手机日历。老师改了时间表，日历会自己更新。", "Put your class times, cancelled classes, review and finishing days into your phone calendar. It updates by itself when the teacher changes the timetable.")) + "</div>"
    + '<div class="acts" style="margin-top:12px"><a class="btn" href="' + esc(icalGoogle(url)) + '" target="_blank" rel="noopener">➕ Google ' + esc(T2("日历", "Calendar")) + '</a><a class="btn" href="' + esc(icalWebcal(url)) + '">➕ iPhone / Apple ' + esc(T2("日历", "Calendar")) + "</a></div>"
    + '<div class="muted" style="font-size:12.5px;margin-top:6px">' + esc(T2("Google 日历：手机 app 加不了网址，要用电脑打开这个按钮加；加好了手机会自动出现。", "Google Calendar: the phone app can't add a link — use this button on a computer; it then shows up on your phone automatically.")) + "</div>"
    + '<label style="margin-top:12px">' + esc(T2("或者复制网址，贴进其他日历 app", "Or copy the link into another calendar app")) + "</label>"
    + '<div class="filerow"><input type="text" id="icalUrlS" readonly value="' + esc(url) + '" style="flex:1;min-width:0;font-size:12.5px" onclick="this.select()"><button class="btn ghost" type="button" id="icalCopyS">📋 ' + esc(T2("复制", "Copy")) + "</button></div>"
    + '<div class="rules" style="margin-top:10px">🔒 ' + esc(T2("这条网址只给你和家长用，不要发到群组。", "This link is only for you and your parents — don't post it in group chats.")) + "</div>");
  var b = document.getElementById("icalCopyS");
  if (b) b.addEventListener("click", function () { icalCopy(b, url); });
}
