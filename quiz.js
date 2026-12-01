/* =====================================================================
   自动工程实作课 云端版 · 第 3c 阶段
   📝 当堂问答、👾 Boss 战（全班一起打 Bug 大魔王）、补做旧周、题库
   学生的部分从 Server.py 的当堂问答页搬过来；答案只在资料库里，交了才看得到
   ===================================================================== */
var QD=null, QANS={}, QPOLL=null, QBUSY=false, QMK='', QAGAIN=false;
async function quizLoad(){
  if(!onQuizPage()) return;
  var ag=QAGAIN; QAGAIN=false;
  try{ var r=await sb.rpc('quiz_me',{p_mk:QMK||null,p_again:ag}); QD=r.error?{ok:false,error:friendlyDbError(r.error)}:r.data; }catch(e){ QD=null; }
  if(!onQuizPage()) return;
  if(QD && QD.battle && !QMK){ battleDraw(); return; }
  BTQ=null;
  quizDraw();
  clearTimeout(QPOLL);
  if(!QMK && QD && QD.ok && (!QD.open || QD.done)) QPOLL=setTimeout(quizLoad, 5000);
  else if(!QMK && QD && QD.ok && QD.open && !QD.done) QPOLL=setTimeout(quizPeek, 3000);
}
async function quizPeek(){   // 正在答一般问答时，偷偷看老师有没有开 Boss 战（有的话直接进等候室）
  if(!onQuizPage()) return;
  try{ var r=await sb.rpc('quiz_me',{p_mk:null,p_again:false}); var j=r.data; if(j&&j.ok&&j.battle&&j.battle.state!=='over'&&onQuizPage()){ QD=j; battleDraw(); return; } }catch(e){}
  if(!QMK && QD && QD.open && !QD.done && !QD.battle) QPOLL=setTimeout(quizPeek, 3000);
}
/* ---------------- 👾 Boss 战：一题一题、限时 ---------------- */
var BTQ=null, BT_TIMER=null, BT_END=0, BT_BUSY=false, BT_RES=null, QSHAPES=['▲','◆','●','■','★'];
function battleDraw(){
  var b=QD.battle, v=document.getElementById('quizView'); clearTimeout(QPOLL); clearInterval(BT_TIMER);
  if(BT_RES) return;   // 正在显示上一题的对错
  var top='<div class="bt-top">👾<div class="bt-hp"><i style="width:'+Math.max(0,b.hp)+'%"></i></div><span>'+Math.round(Math.max(0,b.hp))+'%</span></div>';
  if(b.state==='lobby'){
    v.innerHTML='<div class="bt">'+top+'<div class="bt-wait"><div class="bt-big">👾 Boss 战快开始了！</div>'+(QD.pet&&window.IOTPET?'<div class="pet">'+IOTPET.svg(QD.pet,{size:150,mood:'happy'})+'</div>':'<div style="font-size:60px">🐣</div>')
      +(b.me?'你已经进来了（全班 '+b.count+' 人），看大屏幕，等老师按开始。':'进不来？请重新整理一下。')+'<br>一题限时 20 秒（填空 30 秒），<b>答对越快，打越大力</b>！</div></div>';
    QPOLL=setTimeout(quizLoad, 1500); return;
  }
  if(b.state==='live' && b.q){
    var q=b.q;
    if(!BTQ || BTQ.pos!==q.pos){ BTQ=q; BT_END=Date.now()+b.left*1000; }
    var h='<div class="bt">'+top+'<div class="bt-no">第 '+(q.pos+1)+' / '+b.n+' 题 · '+esc(q.src)+'（'+esc(q.week)+'）'+(q.type==='fill'?' · 填空':'')+'</div>'
      +'<div class="bt-sec" id="btSec"></div><div class="bt-timer" id="btBar"><i></i></div><div class="bt-q">'+esc(q.q)+'</div>';
    if(q.type==='mc') h+='<div class="bt-ch">'+q.choices.map(function(c,i){ return '<button class="c'+(i%5)+'" onclick="btAnswer('+esc(JSON.stringify(c))+')"><i>'+QSHAPES[i%5]+'</i>'+esc(c)+'</button>'; }).join('')+'</div>';
    else h+='<div class="bt-fill"><input id="btIn" placeholder="打答案" autocomplete="off" onkeydown="if(event.key==\'Enter\')btAnswer(this.value)"><button onclick="btAnswer(document.getElementById(\'btIn\').value)">出招 ✔</button></div>';
    v.innerHTML=h+'</div>';
    var inp=document.getElementById('btIn'); if(inp) inp.focus();
    btTick(); BT_TIMER=setInterval(btTick, 200);
    return;
  }
  if(b.state==='live'){   // 我答完了，等别人
    v.innerHTML='<div class="bt">'+top+'<div class="bt-wait"><div class="bt-big">✔ 你答完了！答对 '+(b.me?b.me.score:0)+' / '+b.n+'</div>'+(QD.pet&&window.IOTPET?'<div class="pet">'+IOTPET.svg(QD.pet,{size:130,mood:'happy'})+'</div>':'')+(b.won?'💥 Boss 已经被打倒了！':'看大屏幕，等同学把 Boss 打倒！')+'</div></div>';
    QPOLL=setTimeout(quizLoad, 2000); return;
  }
  // 结束了：先显示胜负，下面照常显示成绩和正确答案
  var end=b.result==='win'?'<div class="bt-end win"><b>🎉 全班打赢了 Bug 大魔王！</b>'+(b.bonus?'你的宠物 +'+b.bonus+' ⚡':'')+'</div>'
    :'<div class="bt-end lose"><b>💨 Bug 大魔王逃走了（还剩 '+Math.round(b.hp)+'%）</b>下周它会回来，大家再一起打！</div>';
  BTQ=null; quizDraw(); v.insertAdjacentHTML('afterbegin', end);
  QPOLL=setTimeout(quizLoad, 5000);
}
function btTick(){
  if(!BTQ) return; var left=Math.max(0,(BT_END-Date.now())/1000), sec=document.getElementById('btSec'), quizBar=document.getElementById('btBar');
  if(!sec){ clearInterval(BT_TIMER); return; }
  sec.textContent=Math.ceil(left); sec.classList.toggle('warn', left<=5); quizBar.classList.toggle('warn', left<=5);
  quizBar.firstChild.style.width=(left*100/BTQ.limit)+'%';
  if(left<=0){ clearInterval(BT_TIMER); btAnswer(null); }
}
async function btAnswer(ans){
  if(BT_BUSY||!BTQ) return; BT_BUSY=true; clearInterval(BT_TIMER);
  var pos=BTQ.pos, j=null;
  try{ var r=await sb.rpc('battle_answer',{p_sid:QD.sid,p_pos:pos,p_answer:ans==null?'':String(ans)}); j=r.error?null:r.data; }catch(e){}
  BT_BUSY=false;
  if(!j||!j.ok||j.stale){ BTQ=null; quizLoad(); return; }
  BT_RES=j;
  var v=document.getElementById('quizView');
  v.innerHTML='<div class="bt"><div class="bt-res '+(j.right?'ok':'bad')+'"><b>'+(j.right?'✔ 答对了！':(j.late||ans===null?'⏰ 时间到！':'✘ 答错了'))+'</b>'
    +(j.right?'<div class="dmg">'+(j.pct>0?'💥 打掉 Boss '+j.pct+'%':'')+'　'+j.secs+' 秒</div>':'<div class="cor">正确答案：'+esc(j.correct)+'</div>')
    +(j.why?'<div class="why">💡 '+esc(j.why)+'</div>':'')+'<div style="margin-top:12px;font-size:13px;opacity:.85">下一题马上来…（点一下跳过）</div></div></div>';
  v.firstChild.onclick=btNext;
  BT_NEXT=setTimeout(btNext, j.right?1800:3200);
}
var BT_NEXT=null;
function btNext(){ clearTimeout(BT_NEXT); BT_RES=null; BTQ=null; quizLoad(); }
function quizGoMk(w, again){ QMK=w; QAGAIN=!!again; QANS={}; window.scrollTo(0,0); quizLoad(); }
function quizBack(){ QMK=''; QANS={}; window.scrollTo(0,0); quizLoad(); }
function quizPastHTML(){
  if(!QD||!QD.past||!QD.past.length) return '';
  var h='<h2 style="margin:22px 0 4px">📚 补做旧周</h2><div class="small" style="margin-bottom:8px">上课没来、或想再练一次，可以自己做以前几周的问答。还没答过的那一周有能量；答过的再做算练习。</div><div class="past">';
  QD.past.slice().reverse().forEach(function(p){
    h+='<button onclick="quizGoMk(\''+p.week+'\',false)"><b>'+esc(p.week)+'</b><span>'+esc(topicOf(ME.level,p.week)||'')+'</span><em class="'+(p.done?'d':'n')+'">'+(p.done?'✔ '+p.score+'/'+p.total+' · 再练一次':'还没做 · 有 ⚡')+'</em></button>';
  });
  return h+'</div>';
}
var QPROG_T=null, QPROG_LAST=-1;
function quizReportProg(){
  if(!QD||!QD.sid||QD.makeup||QD.done||!QD.qs) return;
  clearTimeout(QPROG_T); QPROG_T=setTimeout(function(){
    var n=QD.qs.filter(function(_,i){ return QANS[i]!=null&&String(QANS[i]).trim(); }).length;
    if(n===QPROG_LAST) return; QPROG_LAST=n;
    sb.rpc('quiz_progress_set',{p_sid:QD.sid,p_n:n}).then(function(){},function(){});
  }, 600);
}
function quizPick(i, v){ QANS[i]=v; quizDraw(true); quizReportProg(); }
function quizTyped(i, v){ QANS[i]=v; var q=document.getElementById('q'+i); if(q) q.classList.toggle('answered', !!String(v).trim()); quizBar(); quizReportProg(); }
function quizBar(){ var el=document.getElementById('prog'); if(!el||!QD||!QD.qs) return; el.innerHTML=QD.qs.map(function(_,i){ return '<i class="'+(QANS[i]!=null&&String(QANS[i]).trim()?'on':'')+'"></i>'; }).join(''); }
function quizDraw(keepScroll){
  var v=document.getElementById('quizView');
  if(!QD){ v.innerHTML='<div class="empty">读不到，请重新整理。</div>'; return; }
  if(!QD.ok){ v.innerHTML=QD.error?'<div class="bad">'+esc(QD.error)+'</div><button class="btn wide" onclick="quizBack()">← 回去</button>':''; return; }
  if(!QD.open){
    v.innerHTML='<h1>📝 当堂问答</h1><div class="wait"><div class="big">⏳</div>老师还没开放问答。<br>开放了这里会自己出现题目，不用重新整理。</div>'+quizPastHTML();
    return;
  }
  var h=(QD.makeup?'<div class="mkbar">📚 补做旧周 · '+esc(QD.week)+'<button onclick="quizBack()">← 回去</button></div>':'')+'<h1>📝 '+(QD.makeup?'补做':'当堂问答')+' · '+esc(QD.week)+'</h1><div class="qhead"><span class="pill">'+esc(topicOf(ME.level,QD.week)||'')+'</span><span class="small">那一周 5 题 + 再前一周 5 题</span></div>';
  if(QD.done){
    var n=QD.review.length;
    h+='<div class="score"><b>'+QD.score+' / '+n+'</b><span>'+(QD.practice?'这一周已经答过了，这次是练习（不再给能量）':(QD.bones?'🐾 宠物拿到 +'+QD.bones+' ⚡':'')+(QD.xp?'　🎉 全对！宠物长大一点':''))+'</span></div>';
    QD.review.forEach(function(q,i){
      h+='<div class="q '+(q.right?'ok':'bad')+'"><div class="no">第 '+(i+1)+' 题 · <b>'+esc(q.src)+'（'+esc(q.week)+'）</b></div><div class="qt">'+esc(q.q)+'</div>';
      h+='<div class="res '+(q.right?'ok':'bad')+'">'+(q.right?'✅ 答对了':'❌ 你的答案：'+esc(q.answer||'（没答）'))+'</div>';
      if(!q.right) h+='<div class="res ok">正确答案：'+esc(q.correct)+'</div>';
      if(q.why) h+='<div class="why">💡 '+esc(q.why)+'</div>';
      h+='</div>';
    });
    if(QD.makeup) h+='<button class="btn wide" onclick="quizGoMk(\''+QD.week+'\',true)">🔁 再做一次（练习）</button>';
    v.innerHTML=h+quizPastHTML(); return;
  }
  h+='<div class="prog" id="prog"></div>';
  QD.qs.forEach(function(q,i){
    var has=QANS[i]!=null&&String(QANS[i]).trim();
    h+='<div class="q'+(has?' answered':'')+'" id="q'+i+'"><div class="no">第 '+(i+1)+' 题 · <b>'+esc(q.src)+'（'+esc(q.week)+'）</b>'+(q.type==='fill'?' · 填空':'')+'</div><div class="qt">'+esc(q.q)+'</div>';
    if(q.type==='mc') h+='<div class="ch">'+q.choices.map(function(c){ return '<button class="'+(QANS[i]===c?'on':'')+'" onclick="quizPick('+i+','+esc(JSON.stringify(c))+')">'+esc(c)+'</button>'; }).join('')+'</div>';
    else h+='<input value="'+esc(QANS[i]||'')+'" placeholder="打你的答案" oninput="quizTyped('+i+',this.value)">';
    h+='</div>';
  });
  h+='<button class="btn wide" onclick="quizSubmit()" '+(QBUSY?'disabled':'')+'>交卷 ✔</button><div id="msg"></div>';
  var y=window.scrollY; v.innerHTML=h; quizBar(); if(keepScroll) window.scrollTo(0,y);
}
async function quizSubmit(){
  var blank=QD.qs.filter(function(_,i){ return !(QANS[i]!=null&&String(QANS[i]).trim()); }).length;
  if(blank && !await ask({title:'交卷？',text:'还有 '+blank+' 题没答，确定要交吗？',yes:'交卷 ✔'})) return;
  QBUSY=true; quizDraw(true);
  try{
    var r=await sb.rpc('quiz_submit',{p_sid:QD.sid,p_answers:QD.qs.map(function(_,i){ return QANS[i]==null?'':String(QANS[i]); })});
    var j=r.error?{ok:false,error:friendlyDbError(r.error)}:r.data; QBUSY=false;
    if(!j.ok){ document.getElementById('msg').innerHTML='<div class="bad">'+esc(j.error||'交不出去')+'</div>'; quizLoad(); return; }
    QD=j; QANS={}; window.scrollTo(0,0); quizDraw(); clearTimeout(QPOLL); if(!QMK) QPOLL=setTimeout(quizLoad, 5000);
  }catch(e){ QBUSY=false; quizDraw(true); document.getElementById('msg').innerHTML='<div class="bad">连不到网络，再按一次交卷。</div>'; }
}

/* =====================================================================
   学生：📝 当堂问答 / 👾 Boss 战（入口在「交 Code」页最上面，问答开着才出现）
   ===================================================================== */
function onQuizPage() { return /^#\/s\/quiz\b/.test(location.hash) && ME && ME.role === "student"; }
function stuQuiz() {
  var parts = location.hash.split("/");
  QMK = /^W\d+$/.test(parts[3] || "") ? parts[3] : "";
  QAGAIN = parts[4] === "again";
  QANS = {}; QBUSY = false; BTQ = null; BT_RES = null; clearTimeout(QPOLL); clearInterval(BT_TIMER); clearTimeout(BT_NEXT);
  $("app").innerHTML = '<div class="card quizpg"><div id="quizView"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  quizLoad();
}
var _qbTimer = null;
async function refreshQuizBanner() {
  clearTimeout(_qbTimer);
  var el = $("quizBanner");
  if (!el || !ME || ME.role !== "student") return;
  var r = await sb.rpc("quiz_status");
  el = $("quizBanner");
  if (!el) return;
  var s = (r && r.data) || {};
  if (!s.open) el.innerHTML = "";
  else if (s.battle === "lobby" || s.battle === "live") el.innerHTML = '<div class="card qbanner boss" onclick="go(\'#/s/quiz\')"><span class="ic">👾</span><div class="sp"><b>' + esc(LANG === "en" ? "Boss battle! Tap to join" : "Boss 战" + (s.battle === "live" ? "开始了！快进来" : "等候室开了！快进来")) + '</b><div class="muted">' + esc(s.week) + "</div></div><span>›</span></div>";
  else el.innerHTML = '<div class="card qbanner" onclick="go(\'#/s/quiz\')"><span class="ic">📝</span><div class="sp"><b>' + esc(LANG === "en" ? "Quiz is open" : "当堂问答开着") + '</b><div class="muted">' + esc(s.week) + " · " + esc(s.done ? (LANG === "en" ? "done — see answers" : "交了，看答案") : (LANG === "en" ? "tap to start" : "点这里开始")) + "</div></div><span>›</span></div>";
  _qbTimer = setTimeout(function () { if (location.hash === "#/s/submit") refreshQuizBanner(); }, 6000);
}
async function quizPastCard() {
  var el = $("quizPast");
  if (!el) return;
  var r = await sb.rpc("quiz_past");
  var list = (r && r.data) || [];
  if (!$("quizPast") || !list.length) return;
  $("quizPast").innerHTML = '<div class="card"><h2>📚 ' + esc(LANG === "en" ? "Make-up quizzes" : "补做问答") + " " + tipI(esc(LANG === "en" ? "Missed a class or want to practise? Weeks you haven't done still give ⚡." : "上课没来、或想再练一次。还没答过的那一周有 ⚡；答过的再做算练习。")) + "</h2>"
    + '<div class="chips" style="margin-top:10px">' + list.slice().reverse().map(function (p) {
      return '<button class="chip' + (p.done ? "" : " warn") + '" onclick="go(\'#/s/quiz/' + p.week + '\')">' + esc(p.week) + "<small>" + esc(p.done ? "✔ " + p.score + "/" + p.total : (LANG === "en" ? "not done" : "还没做")) + "</small></button>";
    }).join("") + "</div></div>";
}

/* =====================================================================
   老师：📝 当堂问答（开放 / 关掉、即时成绩、📽 赛跑 / 👾 Boss 投影、题库）
   ===================================================================== */
var QA = { cid: "", week: "", s: null, timer: null, bl: "", bw: "", bank: null, banks: null };
function quizClasses() { return classesByNow().filter(function (c) { return !c.archived && !isDemoCls(c); }); }
function qaCur() { return findClass(QA.cid); }
async function pageQuiz() {
  var app = $("app"), list = quizClasses();
  if (!QA.cid || !findClass(QA.cid) || isDemoCls(findClass(QA.cid))) QA.cid = list.length ? list[0].id : "";
  var c = qaCur(); QA.week = c ? (c.week || "W1") : "";
  if (!QA.bl) QA.bl = c ? c.level : "L1";
  var ip = infoPair("每次 = <b>本周 5 题 + 上周 5 题</b>（W1 只有 5 题）。按「开放」→ 学生「交 Code」页最上面会出现入口。<br>一开放就是 <b>👾 Boss 战等候室</b>：按「📽 投影」→「▶ 开始」全班一起打；不想打 Boss，就在投影里按「改成各自慢慢答」。<br>每答对 1 题 +3 ⚡，全对再 +1 经验；同一周只有第一次作答有奖励。打赢 Boss 每人再 +20 ⚡；输了 Boss 带着剩下的血逃走，下次继续打。<br>周次跟「上课」走：换周，问答自动换；下课，问答自动关。<br>每题下面的「🧑‍🏫 老师解说」只有你看得到。");
  var h = moreSeg("quiz") + '<div class="row" style="margin-top:6px"><h1>📝 当堂问答</h1>' + ip.btn + "</div>" + ip.box;
  if (!list.length) { app.innerHTML = h + '<div class="card"><div class="empty">还没有班（体验班没有当堂问答）。</div></div>' + bankBoxHTML(); return; }
  h += '<div class="chips" style="margin:8px 0">' + list.map(function (x) { return '<button class="chip' + (x.id === QA.cid ? " on" : "") + '" onclick="QA.cid=' + jsq(x.id) + ";QA.bl=" + jsq(x.level) + ';pageQuiz()">' + esc(x.name) + "<small>" + esc(x.level) + "</small></button>"; }).join("") + "</div>";
  h += '<div id="qaMain"><div class="card"><div class="loading"><i></i><i></i><i></i></div></div></div>' + bankBoxHTML();
  app.innerHTML = h;
  await qaLoad();
  if (QA.autoRace) { QA.autoRace = false; if (QA.s && QA.s.open) openRace(); }
}
async function qaLoad() {
  clearTimeout(QA.timer);
  if (location.hash !== "#/t/quiz" || !QA.cid) return;
  var r = await sb.rpc("quiz_session_view", { p_class: QA.cid, p_week: QA.week });
  if (location.hash !== "#/t/quiz") return;
  if (r.error) { $("qaMain").innerHTML = '<div class="card"><div class="err">' + esc(friendlyDbError(r.error)) + "（是不是还没跑 setup3c.sql？）</div></div>"; return; }
  QA.s = r.data;
  if (!$("qrace") && !document.querySelector("#modals .back")) qaDraw();
  QA.timer = setTimeout(qaLoad, QA.s.open ? 4000 : 15000);
}
function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
// 老师解说收起来，要讲的时候才点开
function qaTeach(q) {
  var t = q.teach ? "🧑‍🏫 " + esc(q.teach) : (q.why ? "💡 " + esc(q.why) : "");
  return t ? '<details class="tchd"><summary>' + (q.teach ? "🧑‍🏫 老师解说" : "💡 解释") + '</summary><div class="tch">' + t + "</div></details>" : "";
}
function qaRightText(q) { return q.type === "mc" ? ((q.choices || [])[q.ans] || "") : ((q.ans || [])[0] || ""); }
function qaDraw() {
  var S2 = QA.s, c = qaCur(), m = $("qaMain"); if (!m || !S2 || !c) return;
  var h = '<div class="card qa-bar"><div class="row" style="gap:8px"><b>' + esc(c.name) + '</b><span class="lvl">' + esc(S2.level) + '</span><span class="mono" style="color:var(--accent);font-weight:800">' + esc(QA.week) + '</span><span class="muted">' + esc(topicOf(c.level, QA.week)) + "</span>" + tipI("周次在「🏫 上课」点开班改，问答会跟着换。") + "</div>"
    + '<div class="acts" style="margin-top:10px">';
  if (S2.open) h += '<span class="pill ok">● 开着</span><button class="btn" onclick="openRace()">📽 投影：赛跑 / 👾 Boss 战</button><button class="btn red" onclick="qaClose()">■ 关掉问答</button>';
  else h += '<button class="btn green" onclick="qaOpen()"' + (S2.preview.length ? "" : " disabled") + ">▶ 开放 " + esc(QA.week) + " 问答（" + S2.preview.length + " 题）</button>" + (S2.open_other ? '<span class="pill warn">开着的是 ' + esc(S2.open_other) + "</span>" : "");
  h += "</div></div>";
  var sess = S2.session;
  if (sess) {
    var qs = sess.qs, res = {}, names = S2.roster.slice();
    sess.results.forEach(function (r) { res[r.name] = r; if (names.indexOf(r.name) < 0) names.push(r.name); });
    var done = sess.results.length;
    var stats = qs.map(function (q, i) {
      var right = 0, wrong = {};
      sess.results.forEach(function (r) { if (r.marks[i]) right++; else { var a = r.answers[i] || "（没答）"; wrong[a] = (wrong[a] || 0) + 1; } });
      return { right: right, done: done, wrong: Object.keys(wrong).map(function (k) { return [k, wrong[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3) };
    });
    h += '<div class="card"><h2>' + (S2.open ? "即时成绩" : "上一次的成绩（" + esc(sess.date) + "）") + ' <span class="pill acc">交了 ' + done + " / " + names.length + "</span> " + tipI("<b style=\"color:var(--bad)\">红色的题</b> = 全班错最多，讲一下。每题下面的解说点开才看。") + "</h2>"
      + '<div class="scroll"><table class="qt"><tr><th class="l">名字</th><th>分数</th>' + qs.map(function (q, i) { return '<th title="' + esc(q.q) + '">' + (i + 1) + "</th>"; }).join("") + "<th>⚡</th></tr>";
    names.forEach(function (n) {
      var r = res[n];
      h += '<tr><td class="l"><b>' + esc(n) + "</b>" + pinByName(n, QA.cid) + (r && r.practice ? ' <span class="muted">(练习)</span>' : "") + "</td><td>" + (r ? "<b>" + r.score + "</b>/" + r.total : '<span class="muted">还没交</span>') + "</td>";
      qs.forEach(function (_, i) { h += r ? (r.marks[i] ? '<td class="y">✓</td>' : '<td class="n">✗</td>') : "<td></td>"; });
      h += "<td>" + (r && r.bones ? r.bones : "") + "</td></tr>";
    });
    h += '<tr class="rate"><td class="l">答对率</td><td></td>' + stats.map(function (st) { var p = pct(st.right, st.done); return '<td class="' + (st.done && p < 50 ? "low" : "") + '">' + (st.done ? p + "%" : "") + "</td>"; }).join("") + "<td></td></tr></table></div>"
      ;
    h += '<div class="qlist">' + qs.map(function (q, i) { var st = stats[i], p = pct(st.right, st.done); return '<div class="qi' + (st.done && p < 50 ? " low" : "") + '"><span class="src">' + (i + 1) + ". " + esc(q.src) + "（" + esc(q.week) + "）" + (st.done ? " · 答对 " + st.right + "/" + st.done : "") + "</span><br>" + esc(q.q) + '<br><span class="a">✔ ' + esc(qaRightText(q)) + "</span>" + (st.wrong.length ? '<br><span class="w">常见错答：' + st.wrong.map(function (w) { return esc(w[0]) + " ×" + w[1]; }).join("　") + "</span>" : "") + qaTeach(q) + "</div>"; }).join("") + "</div></div>";
  } else if (S2.preview.length) {
    h += '<div class="card"><h2>题目预览（还没开放过）</h2><div class="qlist">' + S2.preview.map(function (q, i) { return '<div class="qi"><span class="src">' + (i + 1) + ". " + esc(q.src) + "（" + esc(q.week) + "）" + (q.type === "fill" ? " · 填空" : "") + "</span><br>" + esc(q.q) + (q.type === "mc" ? '<br><span class="muted">' + q.choices.map(esc).join("　/　") + "</span>" : "") + '<br><span class="a">✔ ' + esc(qaRightText(q)) + "</span>" + qaTeach(q) + "</div>"; }).join("") + "</div></div>";
  } else h += '<div class="card" style="border-color:var(--warn)">' + esc(S2.level + " " + QA.week) + " 还没有题目。打开下面「✏️ 题库」加题。</div>";
  if (S2.makeups && S2.makeups.length) {
    h += '<details class="box"><summary>📚 学生自己补做的纪录（' + S2.makeups.length + '）</summary><div class="in scroll"><table class="qt"><tr><th class="l">名字</th><th>周次</th><th>分数</th><th>错的题</th><th>⚡</th><th>时间</th></tr>'
      + S2.makeups.map(function (r) { return '<tr><td class="l"><b>' + esc(r.name) + "</b>" + (r.practice ? ' <span class="muted">(练习)</span>' : "") + "</td><td>" + esc(r.week) + "</td><td><b>" + r.score + "</b>/" + r.total + "</td><td>" + (r.wrong.length ? r.wrong.join("、") : "—") + "</td><td>" + (r.bones || "") + '</td><td class="muted">' + esc(fmtTime(r.at)) + "</td></tr>"; }).join("") + "</table></div></details>";
  }
  m.innerHTML = h;
}
async function qaOpen(cid) {
  var r = await sb.rpc("quiz_open", { p_class: cid || QA.cid });
  var j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (!j.ok) { alertBox(j.error || "开不了"); return false; }
  toast("📝 问答开了：" + j.week + "（学生先进 Boss 等候室）");
  await loadQuizOpen();
  if (location.hash === "#/t/quiz") qaLoad();
  return true;
}
async function qaClose(cid) {
  if (!await ask({ title: "关掉问答？", text: "还没交的学生就不能交了。Boss 战还在打的话会直接结束。", yes: "■ 关掉", danger: true })) return;
  var r = await sb.rpc("quiz_close", { p_class: cid || QA.cid });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  await loadQuizOpen();
  if (location.hash === "#/t/quiz") qaLoad(); else { closeSheets(); route(); }
}
// 上课页、投影用：哪些班的问答开着、几个人交了
async function loadQuizOpen() {
  if (!T) return;
  var r = await sb.from("quiz_sessions").select("id,class_id,week").is("closed_at", null).eq("makeup", false);
  T.quizOpen = {};
  var rows = r.data || [];
  if (rows.length) {
    var rr = await sb.from("quiz_results").select("session_id,practice").in("session_id", rows.map(function (x) { return x.id; }));
    rows.forEach(function (x) { x.done = (rr.data || []).filter(function (y) { return y.session_id === x.id && !y.practice; }).length; T.quizOpen[x.class_id] = x; });
  }
}

/* ---------- 📽 投影：🏁 宠物赛跑 / 👾 全班打 Boss（从 Server.py 搬过来） ---------- */
var RACE_T = null, RACE_ORDER = [], RACE_MODE = "race";
try { RACE_MODE = localStorage.getItem("iot_race_mode") || "race"; } catch (e) {}
var BT = { nh: -1, done: {}, state: "" }, PA = {};
function openRace() {
  if ($("qrace")) return;
  var el = document.createElement("div"); el.id = "qrace";
  el.innerHTML = '<div class="qr-head"><div><div class="qr-t" id="qrT">📝 当堂问答</div><div class="qr-s" id="qrS"></div></div>'
    + '<div class="qr-mode"><button data-m="race" onclick="setRaceMode(\'race\')">🏁 赛跑</button><button data-m="boss" onclick="setRaceMode(\'boss\')">👾 全班打 Boss</button></div>'
    + '<div class="qr-c" id="qrC"></div><button class="qr-x" onclick="closeRace()" title="Esc">✕</button></div><div class="qr-lanes" id="qrL"></div><div class="qb" id="qrB" style="display:none"></div>';
  document.body.appendChild(el); document.body.style.overflow = "hidden"; paintRaceMode();
  try { if (el.requestFullscreen) el.requestFullscreen().catch(function () {}); } catch (e) {}
  RACE_ORDER = []; BT = { nh: -1, done: {}, state: "" }; PA = {}; raceTick();
}
function setRaceMode(m) {
  RACE_MODE = m; try { localStorage.setItem("iot_race_mode", m); } catch (e) {}
  RACE_ORDER = []; BT = { nh: -1, done: {}, state: "" }; Object.keys(PA).forEach(function (n) { clearTimeout(PA[n].t); }); PA = {};
  var L = $("qrL"); if (L) L.innerHTML = ""; var B = $("qrB"); if (B) B.innerHTML = "";
  paintRaceMode(); clearTimeout(RACE_T); raceTick();
}
function paintRaceMode() {
  document.querySelectorAll(".qr-mode button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-m") === RACE_MODE); });
  var L = $("qrL"), B = $("qrB"); if (!L || !B) return;
  L.style.display = RACE_MODE === "race" ? "" : "none"; B.style.display = RACE_MODE === "boss" ? "" : "none";
}
function bossSVG(dead) {
  var eye = dead ? '<path d="M-34 -18 l16 16 M-18 -18 l-16 16 M18 -18 l16 16 M34 -18 l-16 16" stroke="#fff" stroke-width="6" stroke-linecap="round"/>'
    : '<path d="M-40 -26 l22 10 M40 -26 l-22 10" stroke="#1a0b2e" stroke-width="7" stroke-linecap="round"/><circle cx="-26" cy="-8" r="11" fill="#FFEB3B"/><circle cx="26" cy="-8" r="11" fill="#FFEB3B"/><circle cx="-24" cy="-6" r="5" fill="#1a0b2e"/><circle cx="28" cy="-6" r="5" fill="#1a0b2e"/>';
  return '<svg viewBox="-120 -120 240 240" width="300" height="300"><g class="qb-body">'
    + '<path d="M-60 -70 L-84 -112 L-40 -84 Z M60 -70 L84 -112 L40 -84 Z" fill="#7B1FA2"/>'
    + '<path d="M-92 40 Q-110 -20 -70 -70 Q0 -110 70 -70 Q110 -20 92 40 Q60 92 0 92 Q-60 92 -92 40 Z" fill="' + (dead ? "#5E5A6E" : "#8E24AA") + '" stroke="#4A148C" stroke-width="6"/>'
    + '<path d="M-92 20 L-118 4 M-96 44 L-120 44 M92 20 L118 4 M96 44 L120 44 M-60 86 L-70 112 M-20 92 L-24 116 M20 92 L24 116 M60 86 L70 112" stroke="#4A148C" stroke-width="7" stroke-linecap="round"/>'
    + eye + '<path d="M-36 30 Q0 ' + (dead ? "14" : "54") + ' 36 30" stroke="#1a0b2e" stroke-width="7" fill="' + (dead ? "none" : "#1a0b2e") + '" stroke-linecap="round"/>'
    + (dead ? "" : '<path d="M-24 34 l6 10 l6 -10 M12 34 l6 10 l6 -10" fill="#fff"/>')
    + '<text y="-50" text-anchor="middle" font-size="22" font-weight="900" fill="#E1BEE7" font-family="Consolas,monospace">BUG</text></g></svg>';
}
async function battleAct(a) {
  // 投影是全屏的，跳出来的确认框会被盖住 → 改成「再按一次」
  if (a === "end" && !BT.endArm) {
    BT.endArm = true;
    var btn = document.querySelector("#qbCtl .qb-sm"); if (btn) btn.textContent = "⚠ 还没答完的算没答 · 再按一次确定结束";
    setTimeout(function () { BT.endArm = false; var c = $("qbCtl"); if (c) c.setAttribute("data-k", ""); }, 4000);
    return;
  }
  BT.endArm = false;
  var r = await sb.rpc("quiz_battle", { p_class: QA.cid, p_action: a });
  var j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (!j.ok) { var tip = $("qbCtl"); if (tip) { tip.insertAdjacentHTML("afterbegin", '<div class="qb-tip" style="color:#fecaca">⚠ ' + esc(j.error || "不行") + "</div>"); tip.setAttribute("data-k", ""); } return; }
  clearTimeout(RACE_T); raceTick();
}
function bossStage() {
  var B = $("qrB");
  if (!B.querySelector(".qb-arena")) B.innerHTML = '<div class="qb-top"><div class="qb-name" id="qbName">👾 Bug 大魔王</div><div class="qb-hp" id="qbHpBox"><i id="qbHp"></i><span id="qbHpT"></span></div></div>'
    + '<div class="qb-arena" id="qbArena"><div class="qb-floor"></div><div class="qb-bshadow"></div><div class="qb-mon" id="qbMon"></div><div class="qb-fx" id="qbFx"></div><div id="qbTeam" class="qb-team"></div><div class="qb-win" id="qbWin"></div><div class="qb-ctl" id="qbCtl"></div></div>';
}
/* 宠物在场上乱走；答对了就冲去打大魔王 */
function qpPlace(p, x, y, dur) {
  var el = p.el; el.style.transitionDuration = (dur || 0) + "ms";
  var face = x < p.x ? -1 : (x > p.x ? 1 : p.face || 1); p.face = face;
  el.style.left = x + "%"; el.style.top = y + "%";
  var k = 0.85 + 0.6 * Math.max(0, Math.min(1, (y - 48) / 44));
  el.style.setProperty("--k", k.toFixed(3)); el.style.setProperty("--f", face); el.style.zIndex = Math.round(y * 10);
  p.x = x; p.y = y;
}
function qpWander(p) {
  if (!p.el.isConnected) return;
  clearTimeout(p.t);
  if (p.busy) return;
  var x = 6 + Math.random() * 88, y = 56 + Math.random() * 26;
  if (Math.abs(x - 50) < 16 && y < 66) y = 66 + Math.random() * 20;
  var d = Math.hypot(x - p.x, (y - p.y) * 1.6), dur = Math.max(900, d * 85 * (p.done ? 1.6 : 1));
  p.el.classList.add("walk"); qpPlace(p, x, y, dur);
  p.t = setTimeout(function () { p.el.classList.remove("walk"); p.t = setTimeout(function () { qpWander(p); }, 600 + Math.random() * 2200); }, dur);
}
function qpAttack(p, h) {
  if (p.busy) { p.q.push(h); return; }
  p.busy = true; clearTimeout(p.t);
  var side = p.x < 50 ? -1 : 1, tx = 50 + side * (9 + Math.random() * 5), ty = 50 + Math.random() * 4;
  p.el.classList.add("walk", "dash"); qpPlace(p, tx, ty, 420);
  p.face = side > 0 ? -1 : 1;
  setTimeout(function () {
    p.el.style.setProperty("--f", p.face);
    p.el.classList.remove("walk", "dash"); p.el.classList.add("strike");
    setTimeout(function () { bossHurt(h, side); }, 140);
    setTimeout(function () {
      p.el.classList.remove("strike"); p.busy = false;
      if (p.q.length) { qpAttack(p, p.q.shift()); return; }
      qpPlace(p, p.x + side * (10 + Math.random() * 12), Math.min(90, p.y + 12 + Math.random() * 10), 650); p.el.classList.add("walk");
      p.t = setTimeout(function () { p.el.classList.remove("walk"); qpWander(p); }, 700);
    }, 620);
  }, 440);
}
function bossHurt(h, side) {
  var fx = $("qbFx"), mon = $("qbMon"); if (!fx || !mon) return;
  mon.classList.remove("hurt"); void mon.offsetWidth; mon.classList.add("hurt");
  var A = $("qbArena"); if (A) { A.classList.remove("quake"); void A.offsetWidth; A.classList.add("quake"); }
  var slash = document.createElement("div"); slash.className = "qb-slash" + (side < 0 ? " l" : ""); fx.appendChild(slash); setTimeout(function () { slash.remove(); }, 450);
  for (var i = 0; i < (h.fast ? 14 : 8); i++) {
    var sp = document.createElement("i"); sp.className = "qb-spark" + (h.fast ? " crit" : ""); var a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 90;
    sp.style.setProperty("--dx", (Math.cos(a) * r).toFixed(0) + "px"); sp.style.setProperty("--dy", (Math.sin(a) * r - 30).toFixed(0) + "px");
    fx.appendChild(sp); (function (x) { setTimeout(function () { x.remove(); }, 750); })(sp);
  }
  var d = document.createElement("div"); d.className = "qb-hit" + (h.fast ? " fast" : "");
  d.innerHTML = (h.fast ? "<small>暴击！</small>" : "") + "-" + h.pct + "%<em>" + esc(h.name) + "</em>";
  d.style.left = (40 + side * 14 + Math.random() * 12) + "%"; d.style.top = (4 + Math.random() * 16) + "%"; fx.appendChild(d); setTimeout(function () { d.remove(); }, 1500);
}
function drawBoss(j) {
  var B = $("qrB"); if (!B) return;
  if (!j.open) { B.innerHTML = '<div class="qr-empty">问答关掉了</div>'; return; }
  var bt = j.battle || { state: "none" }; bossStage();
  var mon = $("qbMon"), ctl = $("qbCtl"), win = $("qbWin");
  var dead = bt.state === "over" && bt.won, gone = bt.state === "over" && !bt.won;
  var key = bt.state + "|" + (dead ? 1 : 0) + "|" + (gone ? 1 : 0);
  if (mon.getAttribute("data-k") !== key) { mon.setAttribute("data-k", key); mon.innerHTML = bossSVG(dead); mon.classList.toggle("flee", gone); }
  var hp = bt.state === "none" || bt.state === "lobby" ? bt.carry : bt.hp;
  $("qbHp").style.width = Math.max(0, hp) + "%";
  $("qbHpT").textContent = "❤ " + Math.max(0, Math.round(hp)) + "%";
  $("qbName").textContent = (bt.carry < 100 && bt.state !== "over" ? "👾 Bug 大魔王回来了！（上次逃走，剩 " + bt.carry + "%）" : "👾 Bug 大魔王");
  var players = bt.players || [], done = players.filter(function (p) { return p.done; }).length;
  $("qrC").innerHTML = bt.state === "live" ? "<b>" + done + "</b> / " + players.length + " 答完" : (bt.state === "lobby" ? "<b>" + players.length + "</b> 人进来了" : "");
  var c = "";
  if (bt.state === "none") c = '<div class="qb-tip">学生打开网页，「交 Code」页最上面有 👾 入口。<br>一题限时 20 秒（填空 30 秒），答对越快扣越多血。</div><button class="qb-go" onclick="battleAct(\'lobby\')">👾 开等候室</button>';
  else if (bt.state === "lobby") c = '<button class="qb-go" onclick="battleAct(\'start\')"' + (players.length ? "" : " disabled") + ">▶ 开始！（" + players.length + ' 人）</button><button class="qb-sm" onclick="battleAct(\'cancel\')">不打 Boss，改成各自慢慢答</button>';
  else if (bt.state === "live") c = '<button class="qb-sm" onclick="battleAct(\'end\')">■ 结束 Boss 战</button>';
  else c = '<button class="qb-sm" onclick="battleAct(\'clear\')">✓ 好，收起来</button>';
  if (ctl.getAttribute("data-k") !== c) { ctl.setAttribute("data-k", c); ctl.innerHTML = c; }
  win.innerHTML = dead ? "🎉 全班打赢了！每人 +20 ⚡" : (gone ? "💨 Bug 大魔王带着 " + Math.round(bt.hp) + "% 血逃走了…<br><small>下次它会回来，继续打！</small>" : "");
  win.classList.toggle("on", bt.state === "over"); win.classList.toggle("lose", gone);
  if (bt.state === "over") { var fx0 = $("qbFx"); if (fx0) fx0.innerHTML = ""; }
  if (bt.won && bt.state === "live") { win.innerHTML = "💥 打倒了！还没答完的继续答，拿自己的分数"; win.classList.add("on", "mini"); }
  else win.classList.remove("mini");
  var hits = bt.hits || [], nh = bt.nhits || 0, by = {};
  players.forEach(function (p) { by[p.name] = p; });
  var Tm = $("qbTeam"), many = players.length > 14;
  Object.keys(PA).forEach(function (n) { if (!by[n] || !PA[n].el.isConnected) { if (PA[n].el.isConnected) PA[n].el.remove(); clearTimeout(PA[n].t); delete PA[n]; } });
  players.forEach(function (r) {
    var p = PA[r.name];
    if (!p) {
      var el = document.createElement("div"); el.className = "qp"; el.innerHTML = '<div class="qp-sh"></div><div class="qp-body"><div class="qp-sv"></div></div><div class="qp-tag"><b></b><span></span></div>';
      Tm.appendChild(el); p = PA[r.name] = { el: el, x: Math.random() < .5 ? -8 : 108, y: 62 + Math.random() * 26, busy: false, q: [], face: 1 };
      qpPlace(p, p.x, p.y, 0); (function (pp) { setTimeout(function () { qpWander(pp); }, 60 + Math.random() * 500); })(p);
    }
    var sv = p.el.querySelector(".qp-sv"), k2 = r.pet ? (r.pet.species + "|" + r.pet.stage + "|" + JSON.stringify(r.pet.wear || {})) : "none";
    if (sv.getAttribute("data-k") !== k2) { sv.setAttribute("data-k", k2); sv.innerHTML = r.pet && window.IOTPET ? IOTPET.svg(r.pet, { size: many ? 84 : 110, mood: "happy" }) : '<span class="qr-egg">🐣</span>'; }
    p.el.querySelector(".qp-tag b").textContent = r.name;
    p.el.querySelector(".qp-tag span").textContent = bt.state === "lobby" ? "" : (r.done ? "✔" : (Math.min(bt.n, r.i + 1) + "/" + bt.n));
    p.done = r.done; p.el.classList.toggle("done", r.done);
  });
  if (BT.nh >= 0 && nh > BT.nh) {
    var fresh = hits.slice(Math.max(0, hits.length - (nh - BT.nh)));
    fresh.slice(-12).forEach(function (h, k) { setTimeout(function () { var p = PA[h.name]; if (p) qpAttack(p, h); else bossHurt(h, 1); }, k * 180); });
  }
  BT.nh = nh; BT.state = bt.state;
}
function closeRace() {
  clearTimeout(RACE_T); var el = $("qrace"); if (el) el.remove(); document.body.style.overflow = "";
  Object.keys(PA).forEach(function (n) { clearTimeout(PA[n].t); }); PA = {};
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
  if (location.hash === "#/t/quiz") qaLoad();
}
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("qrace") && !document.querySelector("#modals .back")) closeRace(); });
async function raceTick() {
  if (!$("qrace")) return;
  var r = await sb.rpc("quiz_live", { p_class: QA.cid });
  var j = r.error ? { ok: false } : r.data;
  if (!$("qrace")) return;
  if (j.ok && j.battle && (j.battle.state === "lobby" || j.battle.state === "live") && RACE_MODE !== "boss") { setRaceMode("boss"); return; }
  if (j.ok) {
    if (RACE_MODE === "boss") { $("qrT").textContent = "📝 " + j.class_name + (j.open ? " · " + j.week : ""); $("qrS").textContent = j.open ? "每个人用自己的手机答 · 答对越快，扣越多血！" : "问答已经关了"; drawBoss(j); }
    else drawRace(j);
  }
  RACE_T = setTimeout(raceTick, RACE_MODE === "boss" ? 1000 : 2000);
}
function drawRace(j) {
  var L = $("qrL"); if (!L) return;
  $("qrT").textContent = "📝 " + j.class_name + (j.open ? " · " + j.week : "");
  $("qrS").textContent = j.open ? topicOf((qaCur() || {}).level, j.week) : "问答已经关了";
  if (!j.open) { L.innerHTML = '<div class="qr-empty">问答关掉了 🏁</div>'; $("qrC").textContent = ""; return; }
  var done = j.rows.filter(function (r) { return r.done; }).length;
  $("qrC").innerHTML = "<b>" + done + "</b> / " + j.rows.length + " 交卷";
  j.rows.forEach(function (r) { if (RACE_ORDER.indexOf(r.name) < 0) RACE_ORDER.push(r.name); });
  var by = {}; j.rows.forEach(function (r) { by[r.name] = r; });
  var tot = j.total || 1, many = j.rows.length > 12;
  L.classList.toggle("many", many);
  RACE_ORDER.forEach(function (name, i) {
    var r = by[name]; if (!r) return;
    var id = "qr_" + i, lane = $(id);
    if (!lane) {
      lane = document.createElement("div"); lane.className = "qr-lane"; lane.id = id;
      var ticks = ""; for (var k = 1; k <= tot; k++) ticks += '<i style="left:' + (k * 100 / tot) + '%"><em>' + k + "</em></i>";
      lane.innerHTML = '<div class="qr-name"></div><div class="qr-track">' + ticks + '<div class="qr-flag">🏁</div><div class="qr-pet"><div class="qr-sv"></div><span class="qr-n"></span></div></div>';
      L.appendChild(lane);
    }
    lane.querySelector(".qr-name").textContent = r.name;
    var pet = lane.querySelector(".qr-pet"), p2 = Math.min(100, r.n * 100 / tot);
    var moved = pet.getAttribute("data-n") !== String(r.n);
    pet.style.left = "calc(" + p2 + "% * .84)";
    if (moved) { pet.setAttribute("data-n", r.n); pet.classList.remove("hop"); void pet.offsetWidth; if (r.n > 0) pet.classList.add("hop"); }
    var sv = lane.querySelector(".qr-sv"), key = r.pet ? (r.pet.species + "|" + r.pet.stage + "|" + JSON.stringify(r.pet.wear || {})) : "none";
    if (sv.getAttribute("data-k") !== key) { sv.setAttribute("data-k", key); sv.innerHTML = r.pet && window.IOTPET ? IOTPET.svg(r.pet, { size: many ? 54 : 72, mood: "happy" }) : '<span class="qr-egg">🐣</span>'; }
    lane.querySelector(".qr-n").textContent = r.done ? "✔ 交卷" : (r.n ? "第 " + r.n + " 题" : "还没开始");
    lane.classList.toggle("done", r.done);
  });
}

/* ---------- ✏️ 题库 ---------- */
function bankBoxHTML() {
  return '<details class="box" id="bankBox" ontoggle="if(this.open)loadBank()"><summary>✏️ 题库（改题目）</summary><div class="in" id="bank"><div class="loading"><i></i><i></i><i></i></div></div></details>';
}
async function loadBank() {
  var res = await Promise.all([fetchAll("quiz_bank_default"), fetchAll("quiz_bank_edit")]);
  QA.banks = { def: {}, edit: {} };
  res[0].forEach(function (r) { (QA.banks.def[r.level] = QA.banks.def[r.level] || {})[r.week] = r.qs; });
  res[1].forEach(function (r) { (QA.banks.edit[r.level] = QA.banks.edit[r.level] || {})[r.week] = r.qs; });
  if (!QA.bw) QA.bw = QA.week || "W1";
  drawBank();
}
function bankWeek(lv, w) {
  var e = (QA.banks.edit[lv] || {})[w], d = (QA.banks.def[lv] || {})[w];
  return { qs: JSON.parse(JSON.stringify(e || d || [])), edited: !!e, has_default: !!(d && d.length) };
}
function drawBank() {
  var el = $("bank"); if (!el || !QA.banks) return;
  var lvls = LEVELS.slice(); Object.keys(QA.banks.def).forEach(function (l) { if (lvls.indexOf(l) < 0) lvls.push(l); });
  var h = '<div class="chips" style="margin:6px 0">' + lvls.map(function (l) { var n = Object.keys(QA.banks.def[l] || {}).length + Object.keys(QA.banks.edit[l] || {}).length; return '<button class="chip' + (l === QA.bl ? " on" : "") + '" onclick="QA.bl=' + jsq(l) + ';QA.edit=null;drawBank()">' + esc(l) + (n ? "" : "<small>没题目</small>") + "</button>"; }).join("") + "</div>"
    ;
  h += '<div class="wk">' + WEEKS.map(function (w) { var b = bankWeek(QA.bl, w); return '<button class="' + (w === QA.bw ? "on " : "") + (b.edited ? "edited " : "") + (b.qs.length ? "" : "none") + '" onclick="QA.bw=\'' + w + '\';QA.edit=null;drawBank()">' + w + "</button>"; }).join("") + "</div>";
  var wk = bankWeek(QA.bl, QA.bw);
  if (!QA.edit || QA.edit.key !== QA.bl + "|" + QA.bw) QA.edit = { key: QA.bl + "|" + QA.bw, qs: wk.qs };
  h += "<h3 style=\"margin:12px 0 4px\">" + esc(QA.bl + " " + QA.bw) + " · " + esc(topicOf(QA.bl, QA.bw)) + (wk.edited ? ' <span class="pill">你改过</span>' : "") + " " + tipI("问答只出前 5 题。<b>填空题只用在答案是数字或代码</b>（例如 1023、&amp;&amp;、LOW、0.5）；答案是中文字的，请出选择题，不然学生打错字或说法不同会被判错。可以写好几个答案，用「｜」分开（例如：3｜三）。<br>上面的周次：虚线框 = 你改过的周；灰字 = 还没有题目。") + "</h3>";
  QA.edit.qs.forEach(function (q, i) { h += edBox(q, i); });
  h += '<div class="acts"><button class="btn ghost sm" onclick="addQ()">＋ 加一题</button><button class="btn sm" onclick="saveBank()">💾 存这一周</button>' + (wk.edited && wk.has_default ? '<button class="btn ghost sm" onclick="resetBank()">↺ 换回内建题目</button>' : "") + "</div>";
  h += '<div class="file" style="margin-top:14px"><span class="fi">📦</span><div class="sp"><div class="fn">上传新版 quiz_bank.json ' + tipI("换掉内建题库（全部 Level）。你在这里改过的周照留。") + '</div><input type="file" id="bankUp" accept=".json,application/json" style="margin-top:6px"></div><button class="btn ghost sm" onclick="importBank()">📤 上传</button></div>';
  el.innerHTML = h;
}
function edBox(q, i) {
  var mc = q.type === "mc";
  return '<details class="ed box"' + (q.q ? "" : " open") + ' data-i="' + i + '"><summary><span class="mono" style="color:var(--accent)">' + (i + 1) + '</span><span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1">' + esc(q.q || "（新题目）") + '</span><span class="pill">' + (mc ? "选择" : "填空") + '</span></summary><div class="in"><label>类型</label><select class="ty" onchange="swapType(' + i + ',this.value)"><option value="mc"' + (mc ? " selected" : "") + '>选择题</option><option value="fill"' + (!mc ? " selected" : "") + ">填空题</option></select>"
    + '<label>题目</label><input class="qq" value="' + esc(q.q || "") + '">'
    + (mc ? '<label>选项（一行一个）</label><textarea class="cc">' + esc((q.choices || []).join("\n")) + '</textarea><label>正确答案是第几个选项</label><input class="aa" type="number" min="1" value="' + ((q.ans || 0) + 1) + '">'
      : '<label>答案（可以写好几个，用 ｜ 分开）</label><input class="ff" value="' + esc((q.ans || []).join("｜")) + '">')
    + '<label>解释（交卷后学生会看到）</label><input class="ww" value="' + esc(q.why || "") + '">'
    + '<label>🧑‍🏫 老师解说（只有老师看得到）</label><textarea class="tt">' + esc(q.teach || "") + "</textarea>"
    + '<button class="btn ghost sm" style="margin-top:8px" onclick="delQ(' + i + ')">🗑 删掉这题</button></div></details>';
}
function readBank() {
  return Array.prototype.map.call(document.querySelectorAll("#bank .ed"), function (d) {
    var ty = d.querySelector(".ty").value, o = { type: ty, q: d.querySelector(".qq").value, why: d.querySelector(".ww").value, teach: d.querySelector(".tt").value };
    if (ty === "mc") { o.choices = d.querySelector(".cc").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); o.ans = Math.max(0, (parseInt(d.querySelector(".aa").value, 10) || 1) - 1); }
    else o.ans = d.querySelector(".ff").value.split(/[｜|]/).map(function (x) { return x.trim(); }).filter(Boolean);
    return o;
  });
}
function addQ() { QA.edit.qs = readBank(); QA.edit.qs.push({ type: "mc", q: "", choices: ["", ""], ans: 0, why: "" }); drawBank(); }
function delQ(i) { QA.edit.qs = readBank(); QA.edit.qs.splice(i, 1); drawBank(); }
function swapType(i, t) { QA.edit.qs = readBank(); var q = QA.edit.qs[i]; q.type = t; if (t === "mc") { q.choices = q.choices || ["", ""]; q.ans = 0; } else q.ans = []; drawBank(); }
async function saveBank() {
  var r = await sb.rpc("quiz_bank_save", { p_level: QA.bl, p_week: QA.bw, p_qs: readBank() });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  toast("💾 存好了：" + QA.bl + " " + QA.bw); QA.edit = null; await loadBank(); if (location.hash === "#/t/quiz") qaLoad();
}
async function resetBank() {
  if (!await ask({ title: "换回内建的题目？", text: "你改的会不见。", yes: "↺ 换回", danger: true })) return;
  var r = await sb.rpc("quiz_bank_reset", { p_level: QA.bl, p_week: QA.bw });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  QA.edit = null; await loadBank(); if (location.hash === "#/t/quiz") qaLoad();
}
async function importBank() {
  var f = (($("bankUp") || {}).files || [])[0];
  if (!f) { alertBox("先选 quiz_bank.json"); return; }
  var j; try { j = JSON.parse(await f.text()); } catch (e) { alertBox("这个档案不是正确的 JSON：" + e.message); return; }
  if (!await ask({ title: "换掉内建题库？", text: "会换成这个档案里的题目（" + Object.keys(j).join("、") + "）。你在网页改过的周照留。", yes: "📤 换" })) return;
  var r = await sb.rpc("quiz_bank_import", { p_bank: j });
  if (r.error) { alertBox(friendlyDbError(r.error)); return; }
  toast("✅ 内建题库换好了：" + r.data.weeks + " 周"); QA.edit = null; await loadBank(); if (location.hash === "#/t/quiz") qaLoad();
}

/* ---------- 上课页：点开班里的「📝 当堂问答」 ---------- */
function quizRowHTML(c) {
  var q = (T.quizOpen || {})[c.id];
  return '<div class="file" style="margin-top:10px"><span class="fi">📝</span><div class="sp"><div class="fn">当堂问答' + (q ? ' · <b style="color:var(--ok)">开着 ' + esc(q.week) + "</b>" : "") + " " + tipI("本周 5 题 + 上周 5 题，一开就是 👾 Boss 等候室。") + "</div>"
    + (q ? '<div class="muted">已作答 ' + q.done + " 人</div>" : "") + "</div>"
    + (q ? '<button class="btn ghost sm" onclick="closeSheets();QA.cid=' + jsq(c.id) + ';QA.autoRace=true;go(\'#/t/quiz\')">📽 投影</button><button class="btn ghost sm" onclick="qaClose(' + jsq(c.id) + ')">■ 关</button>'
      : '<button class="btn sm" onclick="sheetQuizOpen(' + jsq(c.id) + ')">▶ 开放</button>') + "</div>";
}
async function sheetQuizOpen(cid) { if (await qaOpen(cid)) { closeSheets(); route(); } }
