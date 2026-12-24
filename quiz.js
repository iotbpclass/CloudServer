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
  var nm=b.name||'👾 Boss', shn=b.shield_max?Math.round((b.shield||0)/b.shield_max*10):10;
  var top='<div class="bt-nm">'+esc(nm)+(b.half?' <em>奖励减半</em>':'')+'</div><div class="bt-top"><div class="bt-hp"><i style="width:'+Math.max(0,b.hp)+'%"></i></div><span>'+Math.round(Math.max(0,b.hp))+'%</span></div>'
    +(b.state==='live'?'<div class="bt-sh">🛡️<span>'+new Array(11).join('x').split('').map(function(_,k){ return '<i class="'+(k<shn?'on':'')+'"></i>'; }).join('')+'</span></div>':'');
  if(b.state==='lobby'){
    v.innerHTML='<div class="bt">'+top+'<div class="bt-wait"><div class="bt-big">'+esc(nm)+' 快来了！</div>'+(QD.pet&&window.IOTPET?'<div class="pet">'+IOTPET.svg(QD.pet,{size:150,mood:'fight'})+'</div>':'<div style="font-size:60px">🐣</div>')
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
    v.innerHTML='<div class="bt">'+top+'<div class="bt-wait"><div class="bt-big">✔ 你答完了！答对 '+(b.me?b.me.score:0)+' / '+b.n+'</div>'+(QD.pet&&window.IOTPET?'<div class="pet">'+IOTPET.svg(QD.pet,{size:130,mood:'happy'})+'</div>':'')+(b.won?'💥 已经被打倒了！':'看大屏幕，等同学把它打倒！')+'</div></div>';
    QPOLL=setTimeout(quizLoad, 2000); return;
  }
  // 结束了：先显示胜负，下面照常显示成绩和正确答案
  var end=b.result==='win'?'<div class="bt-end win'+(BT_WONCHK!==b.bid?' v85-once':'')+'"><b>🎉 全班打倒了 '+esc(nm)+'！</b>'+(b.bonus?'你的宠物 +'+b.bonus+' ⚡'+(b.half?'（减半）':''):'')+'</div>'
    :'<div class="bt-end lose"><b>💥 大爆炸！'+esc(nm)+' 还剩 '+Math.round(b.hp)+'%</b>等老师按「重新开始」再打一次（成绩只算第一次作答）</div>';
  BTQ=null; quizDraw(); v.insertAdjacentHTML('afterbegin', end);
  if(b.result==='lose' && BT_BOOMED!==b.bid){ BT_BOOMED=b.bid; btBoomFx(); }
  if(b.result==='win' && BT_WONCHK!==b.bid){ BT_WONCHK=b.bid; if(typeof partsCheck==='function') partsCheck(true); }   // 6.1：打赢掉碎片 → 弹出来
  QPOLL=setTimeout(quizLoad, b.result==='lose'?2000:5000);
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
  v.innerHTML='<div class="bt"><div class="bt-res '+(j.right?'ok':'bad')+(j.shield_hit?' hit':'')+(j.right && j.pct>0?' v85-strike':'')+'"><b>'+(j.right?'✔ 答对了！':(j.late||ans===null?'⏰ 时间到！':'✘ 答错了'))+'</b>'
    +(j.shield_hit?'<div class="dmg">💥 Boss 打中护盾了！</div>':'')
    +(j.right?'<div class="dmg">'+(j.pct>0?'💥 打掉 Boss '+j.pct+'%':'')+'　'+j.secs+' 秒</div>':'<div class="cor">正确答案：'+esc(j.correct)+'</div>')
    +(j.why?'<div class="why">💡 '+esc(j.why)+'</div>':'')+'<div style="margin-top:12px;font-size:13px;opacity:.85">下一题马上来…（点一下跳过）</div></div></div>';
  v.firstChild.onclick=btNext;
  BT_NEXT=setTimeout(btNext, j.right?1800:3200);
}
var BT_NEXT=null, BT_BOOMED=null, BT_WONCHK=null;
// 打不死：手机也跟着大爆炸
function btBoomFx(){
  var el=document.createElement('div'); el.className='bt-boom'; el.innerHTML='<b>💥</b>';
  document.body.appendChild(el); setTimeout(function(){ el.remove(); }, 1800);
  try{ if(navigator.vibrate) navigator.vibrate([120,60,220]); }catch(e){}
}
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
  var epoch=SESSION_EPOCH, r;
  try { r=await sb.rpc("quiz_status"); } catch(e) { r={error:e}; }
  if (!sessionAlive(epoch) || $("quizBanner")!==el) return;
  var s = (r && r.data) || {};
  if (el.closest("#v861Page")) {
    var title=v861Text("当堂问答","Class quiz"), detail, state="idle";
    if(!r||r.error||!r.data) detail=v861Text("暂时无法载入","Status unavailable");
    else if(!s.open) detail=v861Text("老师尚未开放 · 可查看补做","Not open · view past quizzes");
    else if(s.battle==="lobby"||s.battle==="live"){title="Boss "+v861Text("战","battle");detail=v861Text("已开放 · 点此进入","Open · join now");state="open";}
    else if(s.done){detail=v861Text("已完成 · 查看答案","Done · view answers");state="done";}
    else {detail=(s.week||"")+" · "+v861Text("已开放","Open");state="open";}
    el.innerHTML=v861ActivityHTML("quiz","quiz",title,detail,state);
  } else if (!s.open) el.innerHTML = "";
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
  if (typeof qgSync === "function") qgSync();
  var app = $("app"), list = quizClasses();
  var qsel = typeof qgCid === "function" ? findClass(qgCid()) : null;
  if (qsel && isDemoCls(qsel)) { app.innerHTML = moreSeg("quiz") + '<div class="card"><div class="empty">体验班没有当堂问答。</div></div>'; return; }
  if (!QA.cid || !findClass(QA.cid) || isDemoCls(findClass(QA.cid))) QA.cid = list.length ? list[0].id : "";
  var c = qaCur(); QA.week = c ? (c.week || "W1") : "";
  if (!QA.bl) QA.bl = c ? c.level : "L1";
  var ip = infoPair("每次 = <b>本周 5 题 + 上周 5 题</b>（W1 只有 5 题）。按「开放」→ 学生「交 Code」页最上面会出现入口。<br>一开放就是 <b>👾 Boss 战等候室</b>：按「📽 投影」→「▶ 开始」全班一起打；不想打 Boss，就在投影里按「改成各自慢慢答」。<br>每答对 1 题 +3 ⚡，全对再 +1 经验；同一周只有第一次作答有奖励。打赢 Boss 每人再 +20 ⚡；输了 Boss 带着剩下的血逃走，下次继续打。<br>周次跟「上课」走：换周，问答自动换；下课，问答自动关。<br>每题下面的「🧑‍🏫 老师解说」只有你看得到。");
  var h = moreSeg("quiz") + '<div class="row" style="margin-top:6px"><h1>📝 当堂问答</h1>' + ip.btn + "</div>" + ip.box;
  if (!list.length) { app.innerHTML = h + '<div class="card"><div class="empty">还没有班（体验班没有当堂问答）。</div></div>' + bankBoxHTML(); return; }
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
  var lv = (qaCur() || {}).level;
  if (lv && !(QA.enemies || {})[lv]) { var re = await sb.rpc("quiz_enemy_list", { p_level: lv }); if (!re.error) { QA.enemies = QA.enemies || {}; QA.enemies[lv] = re.data; } }
  if (!$("qrace") && !document.querySelector("#modals .back")) qaDraw();
  QA.timer = setTimeout(qaLoad, QA.s.open ? 4000 : 15000);
}
function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
// 老师解说收起来，要讲的时候才点开
function qaTeach(q) {
  var t = q.teach ? "🧑‍🏫 " + esc(q.teach) : (q.why ? "💡 " + esc(q.why) : "");
  return t ? '<details class="tchd"><summary>' + (q.teach ? "🧑‍🏫 老师解说" : "💡 解释") + '</summary><div class="tch">' + t + "</div></details>" : "";
}
// 这一周打什么（可以改：自动 / 大 Boss / 小怪 / 小怪群）
function enemyRowHTML(level, week) {
  var L = (QA.enemies || {})[level]; if (!L) return "";
  var e = L.filter(function (x) { return x.week === week; })[0]; if (!e) return "";
  var opt = [["auto", "自动"], ["boss", "🐉 大 Boss"], ["minion", "🐛 小怪"], ["swarm", "👾 小怪群"]];
  return '<div class="row" style="gap:8px;margin-top:8px"><span class="muted">本周敌人</span><b>' + esc(e.name) + "</b>" + (e.edited ? '<span class="pill">你改过</span>' : "")
    + '<select style="width:auto;padding:6px 10px" onchange="enemySet(' + jsq(level) + "," + jsq(week) + ',this.value)">'
    + opt.map(function (o) { var on = e.edited ? o[0] === e.kind : o[0] === "auto"; return '<option value="' + o[0] + '"' + (on ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>"
    + tipI("默认：W1、W4、W7…每三周一只大 Boss（照顺序：灯泡 → 按钮巨兽 → 电线章鱼 → 传感器眼魔 → 齿轮马达兽 → 芯片大魔王，第二轮是强化版），中间的周轮流小怪、小怪群。<br>打赢奖励：小怪 +10⚡、小怪群 +20⚡、大 Boss +50⚡；重来或护盾破过就减半。") + "</div>";
}
async function enemySet(level, week, kind) {
  var r = await sb.rpc("quiz_enemy_set", { p_level: level, p_week: week, p_kind: kind });
  if (r.error || !r.data.ok) { alertBox(r.error ? friendlyDbError(r.error) : r.data.error); return; }
  var re = await sb.rpc("quiz_enemy_list", { p_level: level }); if (!re.error) QA.enemies[level] = re.data;
  toast("本周敌人：" + r.data.enemy.name); qaDraw();
}
function qaRightText(q) { return q.type === "mc" ? ((q.choices || [])[q.ans] || "") : ((q.ans || [])[0] || ""); }
function qaDraw() {
  var S2 = QA.s, c = qaCur(), m = $("qaMain"); if (!m || !S2 || !c) return;
  var h = '<div class="card t2-m qa-bar"><small>' + esc(QA.week) + " " + esc(topicOf(c.level, QA.week) || "") + " · 本周 5 题 + 上周 5 题 " + tipI("周次跟着班上现在教到的课，问答会跟着换。") + '</small><div class="qa-st">' + (S2.open ? '<span class="qg-pl g">● 开着</span>' : '<span class="qg-pl gr">没开</span>') + (S2.open_other && !S2.open ? ' <span class="qg-pl y">开着的是 ' + esc(S2.open_other) + "</span>" : "") + "</div>"
    + enemyRowHTML(c.level, QA.week)
    + '<div class="qa-btns">';
  if (S2.open) h += '<button class="btn sm" onclick="openRace()">📽 投影：赛跑 / Boss 战</button><button class="btn red sm" onclick="qaClose()">■ 关掉问答</button>';
  else h += '<button class="btn sm" onclick="qaOpen()"' + (S2.preview.length ? "" : " disabled") + ">▶ 开放 " + esc(QA.week) + " 问答（" + S2.preview.length + " 题）</button>";
  h += "</div></div>";
  var left = h; h = "";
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
    var allR = stats.reduce(function (a, st) { return a + st.right; }, 0), allN = done * qs.length;
    left += '<div class="card t2-m"><small>交了</small><b>' + done + " / " + names.length + '</b></div><div class="card t2-m"><small>全班答对率</small><b>' + (allN ? pct(allR, allN) + "%" : "—") + "</b></div>";
    h += '<div class="card qa-res"><h2>' + (S2.open ? "即时成绩" : "上一次的成绩（" + esc(sess.date) + "）") + ' <span class="pill acc">交了 ' + done + " / " + names.length + "</span> " + tipI("<b style=\"color:var(--bad)\">红色的题</b> = 全班错最多，讲一下。每题下面的解说点开才看。") + "</h2>"
      + '<div class="scroll"><table class="qt"><tr><th class="l">名字</th><th>分数</th>' + qs.map(function (q, i) { return '<th title="' + esc(q.q) + '">' + (i + 1) + "</th>"; }).join("") + "<th>⚡</th></tr>";
    names.forEach(function (n) {
      var r = res[n];
      h += '<tr><td class="l"><b>' + esc(n) + "</b>" + pinByName(n, QA.cid) + (r && r.practice ? ' <span class="muted">(练习)</span>' : "") + "</td><td>" + (r ? "<b>" + r.score + "</b>/" + r.total : '<span class="muted">还没交</span>') + "</td>";
      qs.forEach(function (_, i) { h += r ? (r.marks[i] ? '<td class="y">✓</td>' : '<td class="n">✗</td>') : "<td></td>"; });
      h += "<td>" + (r && r.bones ? r.bones : "") + "</td></tr>";
    });
    h += '<tr class="rate"><td class="l">答对率</td><td></td>' + stats.map(function (st) { var p = pct(st.right, st.done); return '<td class="' + (st.done && p < 50 ? "low" : "") + '">' + (st.done ? p + "%" : "") + "</td>"; }).join("") + "<td></td></tr></table></div>"
      ;
    h += '<details class="qa-qs"><summary>看题目和答案（' + qs.length + ' 题）▾</summary><div class="qlist">' + qs.map(function (q, i) { var st = stats[i], p = pct(st.right, st.done); return '<div class="qi' + (st.done && p < 50 ? " low" : "") + '"><span class="src">' + (i + 1) + ". " + esc(q.src) + "（" + esc(q.week) + "）" + (st.done ? " · 答对 " + st.right + "/" + st.done : "") + "</span><br>" + esc(q.q) + '<br><span class="a">✔ ' + esc(qaRightText(q)) + "</span>" + (st.wrong.length ? '<br><span class="w">常见错答：' + st.wrong.map(function (w) { return esc(w[0]) + " ×" + w[1]; }).join("　") + "</span>" : "") + qaTeach(q) + "</div>"; }).join("") + "</div></details></div>";
  } else if (S2.preview.length) {
    h += '<div class="card"><h2>题目预览（还没开放过）</h2><div class="qlist">' + S2.preview.map(function (q, i) { return '<div class="qi"><span class="src">' + (i + 1) + ". " + esc(q.src) + "（" + esc(q.week) + "）" + (q.type === "fill" ? " · 填空" : "") + "</span><br>" + esc(q.q) + (q.type === "mc" ? '<br><span class="muted">' + q.choices.map(esc).join("　/　") + "</span>" : "") + '<br><span class="a">✔ ' + esc(qaRightText(q)) + "</span>" + qaTeach(q) + "</div>"; }).join("") + "</div></div>";
  } else h += '<div class="card" style="border-color:var(--warn)">' + esc(S2.level + " " + QA.week) + " 还没有题目。打开下面「✏️ 题库」加题。</div>";
  if (S2.makeups && S2.makeups.length) {
    h += '<details class="box"><summary>📚 学生自己补做的纪录（' + S2.makeups.length + '）</summary><div class="in scroll"><table class="qt"><tr><th class="l">名字</th><th>周次</th><th>分数</th><th>错的题</th><th>⚡</th><th>时间</th></tr>'
      + S2.makeups.map(function (r) { return '<tr><td class="l"><b>' + esc(r.name) + "</b>" + (r.practice ? ' <span class="muted">(练习)</span>' : "") + "</td><td>" + esc(r.week) + "</td><td><b>" + r.score + "</b>/" + r.total + "</td><td>" + (r.wrong.length ? r.wrong.join("、") : "—") + "</td><td>" + (r.bones || "") + '</td><td class="muted">' + esc(fmtTime(r.at)) + "</td></tr>"; }).join("") + "</table></div></details>";
  }
  m.innerHTML = '<div class="qa-2"><div class="qa-l">' + left + '</div><div class="qa-r">' + h + "</div></div>";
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
  b3dDispose(); RACE_ORDER = []; BT = { nh: -1, done: {}, state: "" }; Object.keys(PA).forEach(function (n) { clearTimeout(PA[n].t); }); PA = {};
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
    var btn = $("qbEnd"); if (btn) btn.textContent = "⚠ 还没答完的算没答 · 再按一次确定结束";
    setTimeout(function () { BT.endArm = false; var c = $("qbCtl"); if (c) c.setAttribute("data-k", ""); }, 4000);
    return;
  }
  BT.endArm = false;
  var r = await sb.rpc("quiz_battle", { p_class: QA.cid, p_action: a });
  var j = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  if (!j.ok) { var tip = $("qbCtl"); if (tip) { tip.insertAdjacentHTML("afterbegin", '<div class="qb-tip" style="color:#fecaca">⚠ ' + esc(j.error || "不行") + "</div>"); tip.setAttribute("data-k", ""); } return; }
  clearTimeout(RACE_T); raceTick();
}
/* ---------- Boss 战投影：3D 场地（boss3d.js）+ 2D 宠物 ---------- */
var B3D = null, B3D_STATE = "";   // "" 还没试、"loading"、"ok"、"fail"
function b3dLow() { try { return localStorage.getItem("iot_b3d_low") === "1"; } catch (e) { return false; } }
function b3dToggleLow() { var v = !b3dLow(); try { localStorage.setItem("iot_b3d_low", v ? "1" : "0"); } catch (e) {} if (B3D) B3D.setLow(v); var b = $("qbLow"); if (b) b.textContent = v ? "🖥 画质：低" : "🖥 画质：高"; }
function b3dDispose() { if (B3D) { try { B3D.dispose(); } catch (e) {} } B3D = null; if (B3D_STATE === "ok") B3D_STATE = ""; var q = $("qrace"); if (q) q.classList.remove("b3d"); }
function b3dLoad() {
  if (B3D_STATE === "loading" || B3D_STATE === "fail" || B3D) return;
  B3D_STATE = "loading";
  import("./boss3d.js").then(function (m) {
    var A = $("qbArena");
    if (!A || !m.supported()) { B3D_STATE = "fail"; return; }
    B3D = m.create(A, { low: b3dLow() }); B3D_STATE = "ok";
    var q = $("qrace"); if (q) q.classList.add("b3d");
    if (BT.spec) B3D.setEnemy(BT.spec);
  }).catch(function (e) { console.warn("3D Boss 载入失败，用 2D", e); B3D_STATE = "fail"; });
}
function bossStage() {
  var B = $("qrB");
  if (!B.querySelector(".qb-arena")) {
    b3dDispose();
    B.innerHTML = '<div class="qb-top"><div class="qb-name" id="qbName">👾</div><div class="qb-hp" id="qbHpBox"><i id="qbHp"></i><span id="qbHpT"></span></div></div>'
      + '<div class="qb-arena" id="qbArena"><div class="qb-floor"></div><div class="qb-bshadow"></div><div class="qb-mon" id="qbMon"></div>'
      + '<div class="qb-dome" id="qbDome"></div><div class="qb-fx" id="qbFx"></div><div id="qbTeam" class="qb-team"></div>'
      + '<div class="qb-ban" id="qbBan"><b></b><small></small></div><div class="qb-lose" id="qbLose"></div><div class="qb-win" id="qbWin"></div>'
      + '<div class="qb-shield" id="qbShield"><span>🛡️ 护盾</span><span class="qb-half" id="qbHalf">奖励减半</span><div class="qb-seg" id="qbSeg">' + new Array(11).join("<i></i>") + "</div></div>"
      + '<div class="qb-ctl" id="qbCtl"></div><button class="qb-low" id="qbLow" onclick="b3dToggleLow()">' + (b3dLow() ? "🖥 画质：低" : "🖥 画质：高") + "</button></div>";
  }
  b3dLoad();
}
/* 宠物在场上乱走；答对了就冲去打 */
function qpPlace(p, x, y, dur) {
  var el = p.el; el.style.transitionDuration = (dur || 0) + "ms";
  var face = x < p.x ? -1 : (x > p.x ? 1 : p.face || 1); p.face = face;
  el.style.left = x + "%"; el.style.top = y + "%";
  var k = 0.8 + 0.45 * Math.max(0, Math.min(1, (y - 55) / 35));
  el.style.setProperty("--k", k.toFixed(3)); el.style.setProperty("--f", face); el.style.zIndex = Math.round(y * 10);
  p.x = x; p.y = y;
}
function qpWander(p) {
  if (!p.el.isConnected) return;
  clearTimeout(p.t);
  if (p.busy || BT.boom) return;
  var x = 8 + Math.random() * 84, y = 64 + Math.random() * 22;
  if (Math.abs(x - 50) < 16 && y < 72) y = 72 + Math.random() * 14;
  var d = Math.hypot(x - p.x, (y - p.y) * 1.6), dur = Math.max(1100, d * 95 * (p.done ? 1.6 : 1));
  p.el.classList.add("walk"); qpPlace(p, x, y, dur);
  p.t = setTimeout(function () { p.el.classList.remove("walk"); p.t = setTimeout(function () { qpWander(p); }, 600 + Math.random() * 2400); }, dur);
}
function qpAttack(p, h) {
  if (BT.boom) return;
  if (p.busy) { p.q.push(h); return; }
  p.busy = true; clearTimeout(p.t);
  var side = p.x < 50 ? -1 : 1, tx = 50 + side * (9 + Math.random() * 5), ty = 60 + Math.random() * 4;
  p.el.classList.add("walk", "dash"); qpPlace(p, tx, ty, 420);
  p.face = side > 0 ? -1 : 1;
  setTimeout(function () {
    p.el.style.setProperty("--f", p.face);
    p.el.classList.remove("walk", "dash"); p.el.classList.add("strike");
    setTimeout(function () { bossHurt(h, side); }, 140);
    setTimeout(function () {
      p.el.classList.remove("strike"); p.busy = false;
      if (p.q.length) { qpAttack(p, p.q.shift()); return; }
      qpPlace(p, p.x + side * (10 + Math.random() * 12), Math.min(88, p.y + 12 + Math.random() * 10), 650); p.el.classList.add("walk");
      p.t = setTimeout(function () { p.el.classList.remove("walk"); qpWander(p); }, 700);
    }, 620);
  }, 440);
}
// 挥刀特效（照旧）；不显示名字
function bossHurt(h, side) {
  var fx = $("qbFx"), A = $("qbArena"); if (!fx || !A) return;
  var pos = B3D ? B3D.hurt() : null;
  var mon = $("qbMon"); if (!B3D && mon) { mon.classList.remove("hurt"); void mon.offsetWidth; mon.classList.add("hurt"); }
  A.classList.remove("quake"); void A.offsetWidth; A.classList.add("quake");
  var W = A.clientWidth, H = A.clientHeight, px = pos ? pos.x / W * 100 : 50, py = pos ? pos.y / H * 100 : 32;
  var slash = document.createElement("div"); slash.className = "qb-slash" + (side < 0 ? " l" : ""); slash.style.left = px + "%"; slash.style.top = (py - 12) + "%"; fx.appendChild(slash); setTimeout(function () { slash.remove(); }, 450);
  for (var i = 0; i < (h.fast ? 14 : 8); i++) {
    var sp = document.createElement("i"); sp.className = "qb-spark" + (h.fast ? " crit" : ""); var a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 90;
    sp.style.left = px + "%"; sp.style.top = py + "%";
    sp.style.setProperty("--dx", (Math.cos(a) * r).toFixed(0) + "px"); sp.style.setProperty("--dy", (Math.sin(a) * r - 30).toFixed(0) + "px");
    fx.appendChild(sp); (function (x) { setTimeout(function () { x.remove(); }, 750); })(sp);
  }
  var d = document.createElement("div"); d.className = "qb-hit" + (h.fast ? " fast" : "");
  d.innerHTML = (h.fast ? "<small>暴击！</small>" : "") + "-" + h.pct + "%";
  d.style.left = (px - 10 + side * 12 + Math.random() * 8) + "%"; d.style.top = Math.max(2, py - 26) + "%"; fx.appendChild(d); setTimeout(function () { d.remove(); }, 1500);
}
function qbBanner(t, sub, good) {
  var b = $("qbBan"); if (!b) return;
  b.querySelector("b").textContent = t; b.querySelector("small").textContent = sub || "";
  b.classList.toggle("good", !!good); b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
}
// 答错：Boss 蓄力 → 闪电打在护盾上（随机落点，不指着任何一只宠物）
function boltPath(x1, y1, x2, y2) {
  var p = "M" + x1.toFixed(0) + " " + y1.toFixed(0), n = 9;
  for (var i = 1; i < n; i++) { var t = i / n; p += " L" + (x1 + (x2 - x1) * t + (Math.random() - .5) * 70).toFixed(0) + " " + (y1 + (y2 - y1) * t + (Math.random() - .5) * 20).toFixed(0); }
  return p + " L" + x2.toFixed(0) + " " + y2.toFixed(0);
}
function bossStrike() {      // 每种怪物自己的招式（bfxAttack 在下面）
  var fx = $("qbFx"), A = $("qbArena"); if (!fx || !A || BT.boom) return;
  var W = A.clientWidth, H = A.clientHeight;
  bfxAttack(B3D ? B3D.attack() : { style: "bolt", from: [{ x: W / 2, y: H * .3 }], color: "#ff2d6f", impact: 600 });
}
function drawShield(bt) {
  var box = $("qbShield"); if (!box) return;
  var on = bt.state === "live" || (bt.state === "over" && !bt.won);
  box.style.display = on ? "" : "none";
  var mx = bt.shield_max || 10, n = Math.round((bt.shield || 0) / mx * 10);
  if (bt.shield > 0 && n === 0) n = 1;
  document.querySelectorAll("#qbSeg i").forEach(function (e, k) { e.classList.toggle("off", k >= n); });
  box.classList.toggle("broken", (bt.shield || 0) === 0 && bt.state === "live");
  $("qbHalf").classList.toggle("on", !!bt.half);
  var pc = (bt.shield || 0) / mx; bfxBubbleLv(pc >= .7 ? 3 : pc >= .4 ? 2 : pc > 0 ? 1 : 0);
}
// 打不死：大爆炸 → 宠物被炸飞 → 老师按重新开始
function bossBoom(bt) {
  if (BT.boom) return; BT.boom = true;
  qbBanner("⚠️ 时间到！还没打倒…", "");
  if (B3D) B3D.boom(); else { var mon = $("qbMon"); if (mon) mon.classList.add("flee"); }
  setTimeout(function () {
    if (!$("qbArena")) return;
    var w = document.createElement("div"); w.className = "qb-whiteout"; $("qrace").appendChild(w); setTimeout(function () { w.remove(); }, 1700);
    var A = $("qbArena"); A.classList.remove("bigquake"); void A.offsetWidth; A.classList.add("bigquake");
    Object.keys(PA).forEach(function (n) { var p = PA[n]; clearTimeout(p.t); var dir = p.x < 50 ? -1 : 1;
      p.el.style.setProperty("--bx", (dir * (200 + Math.random() * 300)) + "px"); p.el.style.setProperty("--by", (-120 - Math.random() * 200) + "px"); p.el.style.setProperty("--br", (dir * (200 + Math.random() * 400)) + "deg"); p.el.classList.add("blown"); });
  }, 1200);
  setTimeout(function () {
    var L = $("qbLose"); if (!L) return;
    L.innerHTML = '<div class="box"><b>💥 大爆炸！</b><p>' + esc(bt.name || "Boss") + " 还剩 " + Math.round(bt.hp) + "% 血，这次没打倒…<br><small>成绩只算第一次作答。重来打赢，打赢奖励减半。</small></p>"
      + '<button class="qb-big" onclick="battleAct(\'retry\')">🔄 重新开始</button><button class="qb-sm" onclick="battleAct(\'clear\')">不打了，收起来</button></div>';
    L.classList.add("on");
  }, 2600);
}
function enemySpec(bt) {
  var e = bt.state === "none" ? (bt.enemy || {}) : bt;
  return { kind: e.kind || "boss", boss: e.boss || "bulb", tier: e.tier || 1, mob: e.mob || "bug", nmob: e.nmob || 1, name: e.name || "👾 Boss" };
}
function drawBoss(j) {
  var B = $("qrB"); if (!B) return;
  if (!j.open) { b3dDispose(); B.innerHTML = '<div class="qr-empty">问答关掉了</div>'; return; }
  var bt = j.battle || { state: "none" }; bossStage();
  var spec = enemySpec(bt); BT.spec = spec;
  var mon = $("qbMon"), ctl = $("qbCtl"), win = $("qbWin");
  // 新的一场（重新开始）→ 全部复原
  if ((bt.bid && BT.bid && bt.bid !== BT.bid) || (BT.boom && (bt.state === "none" || bt.state === "lobby"))) {
    BT.boom = false; BT.nh = -1; BT.nw = BT.nhl = BT.nrf = undefined;
    var L0 = $("qbLose"); if (L0) { L0.classList.remove("on"); L0.innerHTML = ""; }
    Object.keys(PA).forEach(function (n, i) { var p = PA[n]; p.el.classList.remove("blown"); p.busy = false; p.q = []; qpPlace(p, 8 + (i % 10) * 9, 66 + (i % 3) * 7, 0); (function (pp) { setTimeout(function () { qpWander(pp); }, 300 + Math.random() * 600); })(p); });
    if (B3D) B3D.reset();
    var mn = $("qbMon"); if (mn) mn.classList.remove("flee");
    if (bt.retry) qbBanner("🔄 再来一次！", "这次打赢，奖励减半", true);
  }
  if (bt.bid) BT.bid = bt.bid;
  var dead = bt.state === "over" && bt.won, lost = bt.state === "over" && !bt.won;
  var hp = bt.state === "none" || bt.state === "lobby" ? 100 : bt.hp;
  if (B3D) { B3D.setEnemy(Object.assign({ hp: hp }, spec)); B3D.setHP(hp); }
  else { var key = bt.state + "|" + (dead ? 1 : 0); if (mon.getAttribute("data-k") !== key) { mon.setAttribute("data-k", key); mon.innerHTML = bossSVG(dead); } }
  $("qbHp").style.width = Math.max(0, hp) + "%";
  $("qbHpT").textContent = "❤ " + Math.max(0, Math.round(hp)) + "%";
  $("qbName").innerHTML = esc(spec.name) + ' <small>' + esc(j.week || "") + " · " + (spec.kind === "boss" ? "大 BOSS" : (spec.kind === "swarm" ? "小怪群" : "小怪")) + "</small>";
  var players = bt.players || [], done = players.filter(function (p) { return p.done; }).length;
  $("qrC").innerHTML = bt.state === "live" ? "<b>" + done + "</b> / " + players.length + " 答完" : (bt.state === "lobby" ? "<b>" + players.length + "</b> 人进来了" : "");
  drawShield(bt);
  var c = "";
  if (bt.state === "none") c = '<div class="qb-tip">学生打开网页，「交 Code」页最上面有 👾 入口。<br>一题限时 20 秒（填空 30 秒），答对越快扣越多血；答错 Boss 会打护盾。</div><button class="qb-go" onclick="battleAct(\'lobby\')">👾 开等候室</button>';
  else if (bt.state === "lobby") c = '<button class="qb-go" onclick="battleAct(\'start\')"' + (players.length ? "" : " disabled") + ">▶ 开始！（" + players.length + ' 人）</button><button class="qb-sm" onclick="battleAct(\'cancel\')">不打 Boss，改成各自慢慢答</button>';
  else if (bt.state === "live") c = '<div class="qb-row"><button class="qb-sm shd" onclick="battleAct(\'shield\')">🛡️ 补护盾</button><button class="qb-sm" id="qbEnd" onclick="battleAct(\'end\')">■ 结束 Boss 战</button></div>';
  else if (dead) c = '<button class="qb-sm" onclick="battleAct(\'clear\')">✓ 好，收起来</button>';
  if (ctl.getAttribute("data-k") !== c) { ctl.setAttribute("data-k", c); ctl.innerHTML = c; }
  // 打赢
  win.innerHTML = dead ? "🎉 全班打倒了 " + esc(spec.name) + "！<br><small>每人 +" + (bt.bonus || 0) + " ⚡" + (bt.half ? "（减半）" : "") + "</small>" : "";
  win.classList.toggle("on", dead);
  if (dead && !BT.died) { BT.died = true; if (B3D) B3D.die(); var fx0 = $("qbFx"); if (fx0) fx0.innerHTML = ""; }
  if (!dead) BT.died = false;
  if (bt.won && bt.state === "live") { win.innerHTML = "💥 打倒了！还没答完的继续答，拿自己的分数"; win.classList.add("on", "mini"); if (!BT.died) { BT.died = true; if (B3D) B3D.die(); } }
  else win.classList.remove("mini");
  if (lost) bossBoom(bt);
  // 宠物
  var hits = bt.hits || [], nh = bt.nhits || 0, by = {};
  players.forEach(function (p) { by[p.name] = p; });
  var Tm = $("qbTeam"), many = players.length > 14;
  Object.keys(PA).forEach(function (n) { if (!by[n] || !PA[n].el.isConnected) { if (PA[n].el.isConnected) PA[n].el.remove(); clearTimeout(PA[n].t); delete PA[n]; } });
  players.forEach(function (r, i) {
    var p = PA[r.name];
    if (!p) {
      var el = document.createElement("div"); el.className = "qp" + (BT.boom ? " blown" : "") + (r.pet && r.pet.bond_lv >= 9 ? " qp-vip" : "");   // 亲密度 Lv9：入场特效
      el.innerHTML = '<div class="qp-sh"></div><div class="qp-body"><div class="qp-sv"></div></div>';
      Tm.appendChild(el); p = PA[r.name] = { el: el, x: Math.random() < .5 ? -8 : 108, y: 64 + Math.random() * 22, busy: false, q: [], face: 1 };
      qpPlace(p, p.x, p.y, 0); (function (pp) { setTimeout(function () { qpWander(pp); }, 60 + Math.random() * 500); })(p);
    }
    var sv = p.el.querySelector(".qp-sv"), k2 = (many ? "m" : "") + (r.pet ? (r.pet.species + "|" + r.pet.stage + "|" + (r.pet.bond_lv >= 10 ? 1 : 0) + "|" + JSON.stringify(r.pet.wear || {})) : "none");
    if (sv.getAttribute("data-k") !== k2) { sv.setAttribute("data-k", k2); sv.innerHTML = r.pet && window.IOTPET ? IOTPET.svg(r.pet, { size: many ? 60 : 74, mood: "fight" }) : '<span class="qr-egg">🥚</span>'; }
    p.done = r.done; p.el.classList.toggle("done", r.done);
  });
  if (BT.nh >= 0 && nh > BT.nh) {
    var fresh = hits.slice(Math.max(0, hits.length - (nh - BT.nh)));
    fresh.slice(-12).forEach(function (h, k) { setTimeout(function () { var p = PA[h.name]; if (p) qpAttack(p, h); else bossHurt(h, 1); }, k * 180); });
  }
  BT.nh = nh; BT.state = bt.state;
  // 答错 → 打护盾；护盾破 → 回血；老师补护盾
  if (bt.state === "live" || bt.state === "over") {
    if (BT.nw !== undefined && bt.nwrong > BT.nw) { var k3 = Math.min(3, bt.nwrong - BT.nw); for (var z = 0; z < k3; z++) setTimeout(bossStrike, z * 1400); }
    if (BT.nhl !== undefined && bt.nheal > BT.nhl) setTimeout(function () { if (B3D) B3D.heal(); bfxBubblesAll("shatter", 1200); qbBanner("🛡️ 护盾破了！", "Boss 回血 +12% · 这场打赢的奖励减半"); }, 1300);
    if (BT.nrf !== undefined && bt.nrefill > BT.nrf) { bfxBubblesAll("regrow", 1300); qbBanner("🛡️ 老师补满护盾！", "", true); }
    BT.nw = bt.nwrong || 0; BT.nhl = bt.nheal || 0; BT.nrf = bt.nrefill || 0;
  }
}
function closeRace() {
  clearTimeout(RACE_T); b3dDispose(); var el = $("qrace"); if (el) el.remove(); document.body.style.overflow = "";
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
    try {
    if (RACE_MODE === "boss") { $("qrT").textContent = "📝 " + j.class_name + (j.open ? " · " + j.week : ""); $("qrS").textContent = j.open ? "每个人用自己的手机答 · 答对越快，扣越多血！" : "问答已经关了"; drawBoss(j); }
    else drawRace(j);
    } catch (e) { console.error("raceTick", e); }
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

/* ---------- Boss 战：每只宠物的护盾泡泡 + 每种敌人自己的攻击 ---------- */
// arena：场地元素；fx：特效层；pets：[{el, x, y}]（qpPlace 用的那些）；shieldLv：0–3（护盾剩几成）
var BFX = { lv: 3 };
function bfxPetCenter(A, p) {
  var b = p.el.querySelector(".qp-sv"), ra = A.getBoundingClientRect(), r = b ? b.getBoundingClientRect() : p.el.getBoundingClientRect();
  return { x: r.left - ra.left + r.width / 2, y: r.top - ra.top + r.height * .55 };
}
function bfxBubbleLv(lv) {   // 3 满、2 有裂痕、1 快破（红）、0 没了
  BFX.lv = lv; var A = $("qbArena"); if (A) { A.classList.remove("bub3", "bub2", "bub1", "bub0"); A.classList.add("bub" + lv); }
}
function bfxBubbleHit(p, color) {
  var b = p.el.querySelector(".qp-bub");
  if (!b) { b = document.createElement("div"); b.className = "qp-bub"; p.el.querySelector(".qp-body").appendChild(b); }
  b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit");
  b.style.setProperty("--hc", color || "#ff2d6f");
  p.el.classList.remove("flinch"); void p.el.offsetWidth; p.el.classList.add("flinch");
}
function bfxBubblesAll(cls, ms) {
  Object.keys(PA).forEach(function (n) {
    var p = PA[n], b = p.el.querySelector(".qp-bub");
    if (!b) { b = document.createElement("div"); b.className = "qp-bub"; p.el.querySelector(".qp-body").appendChild(b); }
    b.classList.remove("hit", "shatter", "regrow"); void b.offsetWidth; b.classList.add(cls);
    setTimeout(function () { b.classList.remove(cls); }, ms || 1200);
  });
}
function bfxSvg(fx, inner) {
  var W = fx.clientWidth, H = fx.clientHeight, d = document.createElement("div");
  d.innerHTML = '<svg class="bfx-svg" viewBox="0 0 ' + W + " " + H + '">' + inner + "</svg>";
  var el = d.firstChild; fx.appendChild(el); return el;
}
function bfxJag(x1, y1, x2, y2, amp, n) {
  var p = "M" + x1.toFixed(0) + " " + y1.toFixed(0);
  for (var i = 1; i < n; i++) { var t = i / n; p += " L" + (x1 + (x2 - x1) * t + (Math.random() - .5) * amp).toFixed(0) + " " + (y1 + (y2 - y1) * t + (Math.random() - .5) * amp * .3).toFixed(0); }
  return p + " L" + x2.toFixed(0) + " " + y2.toFixed(0);
}
function bfxWavy(x1, y1, x2, y2, amp, waves) {
  var p = "M" + x1.toFixed(0) + " " + y1.toFixed(0), n = 24, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  for (var i = 1; i <= n; i++) { var t = i / n, w = Math.sin(t * Math.PI * waves) * amp * (1 - t * .6); p += " L" + (x1 + dx * t + nx * w).toFixed(0) + " " + (y1 + dy * t + ny * w).toFixed(0); }
  return p;
}
// 一颗东西从 a 飞到 b（Web Animations），到了就叫 hit
function bfxFly(fx, html, cls, a, b, ms, arc, spin, hit) {
  var el = document.createElement("div"); el.className = "bfx-p " + cls; el.innerHTML = html; el.style.left = a.x + "px"; el.style.top = a.y + "px"; fx.appendChild(el);
  var mx = (b.x - a.x) / 2, my = (b.y - a.y) / 2 - (arc || 0);
  var an = el.animate([
    { transform: "translate(-50%,-50%) translate(0,0) rotate(0deg) scale(.6)" },
    { transform: "translate(-50%,-50%) translate(" + mx + "px," + my + "px) rotate(" + (spin || 0) / 2 + "deg) scale(1)", offset: .5 },
    { transform: "translate(-50%,-50%) translate(" + (b.x - a.x) + "px," + (b.y - a.y) + "px) rotate(" + (spin || 0) + "deg) scale(1.1)" }
  ], { duration: ms, easing: "cubic-bezier(.4,0,.8,.6)", fill: "forwards" });
  an.onfinish = function () { el.remove(); if (hit) hit(); };
}
function bfxImpact(fx, c, color) {
  var r = document.createElement("div"); r.className = "bfx-ring"; r.style.left = c.x + "px"; r.style.top = c.y + "px"; r.style.setProperty("--hc", color); fx.appendChild(r); setTimeout(function () { r.remove(); }, 650);
}
// 主程序：atk = boss3d 的 attack() 回传（没有 3D 就用预设）
function bfxAttack(atk) {
  var A = $("qbArena"), fx = $("qbFx"); if (!A || !fx) return;
  var pets = Object.keys(PA).map(function (n) { return PA[n]; }).filter(function (p) { return !p.el.classList.contains("blown"); });
  var col = atk.color || "#ff2d6f", W = fx.clientWidth, H = fx.clientHeight;
  var o = (atk.from && atk.from[0]) || { x: W / 2, y: H * .3 };
  var hitPet = function (p, c) { bfxBubbleHit(p, c || col); bfxImpact(fx, bfxPetCenter(A, p), c || col); };
  var shake = function () { A.classList.remove("quake"); void A.offsetWidth; A.classList.add("quake"); var q = $("qrace"); if (q) { q.classList.remove("vig"); void q.offsetWidth; q.classList.add("vig"); } var sh = $("qbShield"); if (sh) { sh.classList.remove("hit"); void sh.offsetWidth; sh.classList.add("hit"); } };
  var wait = atk.impact || 600, st = atk.style;
  // 起手：红色能量往出手点吸（大 Boss 才有）
  if (st !== "mob") for (var i = 0; i < 20; i++) { var e = document.createElement("i"); e.className = "qb-chg"; var a0 = Math.random() * Math.PI * 2, r0 = 110 + Math.random() * 150;
    e.style.left = o.x + "px"; e.style.top = o.y + "px"; e.style.background = col; e.style.setProperty("--dx", (Math.cos(a0) * r0).toFixed(0) + "px"); e.style.setProperty("--dy", (Math.sin(a0) * r0).toFixed(0) + "px"); e.style.animationDelay = (Math.random() * .2) + "s";
    fx.appendChild(e); (function (x) { setTimeout(function () { x.remove(); }, 850); })(e); }
  setTimeout(function () {
    if (!$("qbFx")) return;
    var C = pets.map(function (p) { return bfxPetCenter(A, p); });
    if (st === "bolt") {               // 💡 闪电：每只宠物一道
      var inner = ""; C.forEach(function (c, k) { var d = bfxJag(o.x, o.y, c.x, c.y - 10, 70, 9); inner += '<g style="animation-delay:' + (k * .03) + 's"><path class="glow" d="' + d + '" style="stroke:' + col + '"/><path class="mid" d="' + d + '"/><path class="core" d="' + d + '"/></g>'; });
      var sv = bfxSvg(fx, inner); sv.classList.add("bolt"); setTimeout(function () { sv.remove(); }, 600);
      pets.forEach(function (p, k) { setTimeout(function () { hitPet(p); }, 40 + k * 30); }); shake();
    } else if (st === "wave") {        // 🔘 冲击波：从脚下一圈圈推出来，碰到谁打谁
      var cy = H * .58;
      for (var w = 0; w < 3; w++) (function (w) { setTimeout(function () { var r = document.createElement("div"); r.className = "bfx-wave"; r.style.left = o.x + "px"; r.style.top = cy + "px"; r.style.setProperty("--hc", col); fx.appendChild(r); setTimeout(function () { r.remove(); }, 1100); }, w * 180); })(w);
      pets.forEach(function (p, k) { var d = Math.hypot((C[k].x - o.x) / 1.6, (C[k].y - cy)) ; setTimeout(function () { hitPet(p); }, 80 + d * 1.6); });
      shake();
    } else if (st === "whip") {        // 🐙 电鞭：触手甩出带电的线
      var inner2 = ""; C.forEach(function (c, k) { var sx = o.x + (k % 2 ? 1 : -1) * (60 + Math.random() * 80), sy = o.y + 60 + Math.random() * 40; var d = bfxWavy(sx, sy, c.x, c.y - 8, 26, 3 + Math.random() * 2);
        inner2 += '<path class="whip" pathLength="100" style="animation-delay:' + (k * .04) + 's" d="' + d + '"/><path class="whip2" pathLength="100" style="animation-delay:' + (k * .04) + 's" d="' + d + '"/>'; });
      var sv2 = bfxSvg(fx, inner2); setTimeout(function () { sv2.remove(); }, 800);
      pets.forEach(function (p, k) { setTimeout(function () { hitPet(p, "#fbbf24"); }, 260 + k * 40); }); setTimeout(shake, 260);
    } else if (st === "laser") {       // 👁️ 雷射：一道红光从左扫到右
      if (!C.length) return;
      var xs = C.map(function (c) { return c.x; }), x0 = Math.min.apply(null, xs) - 60, x1 = Math.max.apply(null, xs) + 60, ly = C.reduce(function (s, c) { return s + c.y; }, 0) / C.length;
      var beam = document.createElement("div"); beam.className = "bfx-laser"; beam.style.left = o.x + "px"; beam.style.top = o.y + "px"; beam.style.setProperty("--hc", col); fx.appendChild(beam);
      var ang = function (x) { return Math.atan2(ly - o.y, x - o.x) * 180 / Math.PI - 90; }, len = function (x) { return Math.hypot(x - o.x, ly - o.y) + 40; };
      var an = beam.animate([{ transform: "rotate(" + ang(x0) + "deg)", height: len(x0) + "px" }, { transform: "rotate(" + ang((x0 + x1) / 2) + "deg)", height: len((x0 + x1) / 2) + "px" }, { transform: "rotate(" + ang(x1) + "deg)", height: len(x1) + "px" }], { duration: 750, easing: "ease-in-out", fill: "forwards" });
      an.onfinish = function () { beam.classList.add("off"); setTimeout(function () { beam.remove(); }, 250); };
      var scorch = document.createElement("div"); scorch.className = "bfx-scorch"; scorch.style.left = x0 + "px"; scorch.style.top = ly + "px"; scorch.style.width = (x1 - x0) + "px"; scorch.style.setProperty("--hc", col); fx.appendChild(scorch); setTimeout(function () { scorch.remove(); }, 1400);
      pets.forEach(function (p, k) { setTimeout(function () { hitPet(p); }, Math.max(0, (C[k].x - x0) / (x1 - x0)) * 750); }); shake();
    } else if (st === "saw") {         // ⚙️ 电锯：齿轮烧红飞出去，弧线切过整排宠物再飞回来
      var ord = pets.map(function (p, k) { return k; }).sort(function (i, j) { return C[i].x - C[j].x; }), srcs = atk.from && atk.from.length ? atk.from : [o];
      var sc = (atk.tier || 1) >= 2 ? "#e879f9" : "#ff6a1a", runs = [];
      srcs.forEach(function (s0, i) {
        var list = srcs.length >= 3 && i === 2 ? ord.slice() : ord.filter(function (k, n) { return n % 2 === i % 2; });   // 第 3 颗（强化版）再切一轮
        if (i % 2) list.reverse(); if (list.length) runs.push({ s0: s0, list: list, d: i * 260 });
      });
      runs.forEach(function (r) { setTimeout(function () { bfxSaw(fx, A, r.s0, r.list.map(function (k) { return C[k]; }), sc, function (n, ang) {
        var k = r.list[n], c = C[k]; hitPet(pets[k], sc); bfxCut(fx, c, ang, sc); shake(); }); }, r.d); });
    } else if (st === "data") {        // 🧠 数据飞弹：一串 0101 射过来
      pets.forEach(function (p, k) { for (var j = 0; j < 4; j++) (function (j) { setTimeout(function () { bfxFly(fx, Math.random() < .5 ? "0" : "1", "bit", { x: o.x + (Math.random() - .5) * 40, y: o.y }, { x: C[k].x + (Math.random() - .5) * 20, y: C[k].y + (Math.random() - .5) * 20 }, 520, 0, 0, j === 3 ? function () { hitPet(p, "#00ffaa"); } : null); }, k * 60 + j * 70); })(j); });
      setTimeout(shake, 600);
    } else {                           // 小怪：每种各自一招，小怪群一只一只轮流
      var src = atk.from && atk.from.length ? atk.from : [o];
      src.forEach(function (s0, i) {
        var mine = pets.map(function (p, k) { return k; }).filter(function (k) { return k % src.length === i; }); if (!mine.length) return;
        setTimeout(function () { if ($("qbFx")) bfxMob(fx, A, s0, mine.map(function (k) { return pets[k]; }), mine.map(function (k) { return C[k]; }), hitPet, shake); }, (s0.delay || 0));
      });
    }
  }, wait);
}
function bfxGearPath() {
  var p = "", n = 8; for (var i = 0; i < n * 2; i++) { var a = i / (n * 2) * Math.PI * 2, a2 = (i + 1) / (n * 2) * Math.PI * 2, r = i % 2 ? 8 : 11; p += (i ? "L" : "M") + (Math.cos(a) * r).toFixed(1) + " " + (Math.sin(a) * r).toFixed(1) + "L" + (Math.cos(a2) * r).toFixed(1) + " " + (Math.sin(a2) * r).toFixed(1); }
  return p + "Z";
}

/* ---- ⚙️ 电锯 ---- */
function bfxSawSvg(col) {
  var p = "", n = 18; for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, a2 = (i + .75) / n * Math.PI * 2, a3 = (i + 1) / n * Math.PI * 2;
    p += (i ? "L" : "M") + (Math.cos(a) * 10).toFixed(1) + " " + (Math.sin(a) * 10).toFixed(1) + "L" + (Math.cos(a2) * 13).toFixed(1) + " " + (Math.sin(a2) * 13).toFixed(1) + "L" + (Math.cos(a3) * 10).toFixed(1) + " " + (Math.sin(a3) * 10).toFixed(1); }
  var id = "sg" + Math.random().toString(36).slice(2, 7);
  return '<svg viewBox="-14 -14 28 28" width="62" height="62"><defs><radialGradient id="' + id + '"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fde047"/><stop offset=".75" stop-color="' + col + '"/><stop offset="1" stop-color="#7f1d1d"/></radialGradient></defs>' +
    '<path d="' + p + 'Z" fill="url(#' + id + ')" stroke="#fff7d6" stroke-width=".6"/><circle r="6.5" fill="none" stroke="#7c2d12" stroke-width=".8" stroke-dasharray="2 2"/><circle r="2.6" fill="#1f2937" stroke="#fde047" stroke-width=".7"/></svg>';
}
// 一颗锯片：从 s0 出发 → 依序经过 pts → 回到 s0；经过第 n 只就叫 onPass(n, 角度)
function bfxSaw(fx, A, s0, pts, col, onPass) {
  var el = document.createElement("div"); el.className = "bfx-p saw"; el.innerHTML = bfxSawSvg(col); el.style.setProperty("--hc", col); fx.appendChild(el);
  var P = [s0].concat(pts.map(function (c) { return { x: c.x, y: c.y - 6 }; })), last = pts[pts.length - 1], first = pts[0];
  var away = { x: last.x + (last.x - first.x >= 0 ? 90 : -90), y: last.y - 60 };
  P.push(away, { x: (away.x + s0.x) / 2, y: Math.min(s0.y, away.y) - 120 }, s0);
  var cr = function (p0, p1, p2, p3, t) { var t2 = t * t, t3 = t2 * t; return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
  var segs = P.length - 1, dur = 380 + segs * 230, t0 = performance.now(), passed = 0, rot = 0, lx = s0.x, ly = s0.y;
  (function step() {
    if (!el.isConnected) return;
    var u = Math.min(1, (performance.now() - t0) / dur), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, f = e * segs, i = Math.min(segs - 1, Math.floor(f)), t = f - i;
    var q = function (k) { return P[Math.max(0, Math.min(P.length - 1, k))]; };
    var x = cr(q(i - 1).x, q(i).x, q(i + 1).x, q(i + 2).x, t), y = cr(q(i - 1).y, q(i).y, q(i + 1).y, q(i + 2).y, t);
    rot += 38; el.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-50%) rotate(" + rot + "deg)";
    var ang = Math.atan2(y - ly, x - lx) * 180 / Math.PI; lx = x; ly = y;
    if (Math.random() < .8) bfxSpark(fx, x, y + 10, col);
    while (passed < pts.length && f >= passed + 1) { onPass(passed, ang); passed++; }
    if (u < 1) requestAnimationFrame(step); else { el.remove(); }
  })();
}
function bfxSpark(fx, x, y, col) {
  var s = document.createElement("i"); s.className = "bfx-sk"; s.style.left = x + "px"; s.style.top = y + "px"; s.style.background = Math.random() < .5 ? "#fde047" : col; fx.appendChild(s);
  var a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 40;
  s.animate([{ transform: "translate(-50%,-50%)", opacity: 1 }, { transform: "translate(" + (Math.cos(a) * d) + "px," + (Math.sin(a) * d * .6 + 25) + "px) scale(.3)", opacity: 0 }], { duration: 380 + Math.random() * 200, easing: "ease-out" }).onfinish = function () { s.remove(); };
}
function bfxCut(fx, c, ang, col) {      // 宠物身上一道斜切痕 + 火花
  var k = document.createElement("div"); k.className = "bfx-cut"; k.style.left = c.x + "px"; k.style.top = c.y + "px"; k.style.setProperty("--hc", col);
  var a = (Math.abs(ang) > 90 ? ang + 180 : ang); a = Math.max(-35, Math.min(35, a)) + (Math.random() < .5 ? -18 : 18);
  k.style.transform = "translate(-50%,-50%) rotate(" + a + "deg)"; fx.appendChild(k); setTimeout(function () { k.remove(); }, 950);
  for (var i = 0; i < 10; i++) bfxSpark(fx, c.x, c.y, col);
}
/* ---- 小怪各自一招 ---- */
function bfxShot(fx, a, b, ms, cls, col, hit) {   // 直线射过去（子弹头朝前）
  var el = document.createElement("div"); el.className = "bfx-p " + cls; el.style.setProperty("--hc", col); fx.appendChild(el);
  var ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  el.animate([{ transform: "translate(" + a.x + "px," + a.y + "px) translate(-50%,-50%) rotate(" + ang + "deg)" }, { transform: "translate(" + b.x + "px," + b.y + "px) translate(-50%,-50%) rotate(" + ang + "deg)" }], { duration: ms, easing: "linear" }).onfinish = function () { el.remove(); if (hit) hit(); };
}
function bfxPuff(fx, x, y, cls, ms) { var e = document.createElement("i"); e.className = cls; e.style.left = x + "px"; e.style.top = y + "px"; fx.appendChild(e); setTimeout(function () { e.remove(); }, ms || 1200); return e; }
function bfxMob(fx, A, s0, ps, cs, hitPet, shake) {
  var st = s0.style;
  if (st === "bite") {                 // 🐛 电路虫：弹跳扑到脸上，大颚一夹
    ps.forEach(function (p, k) { setTimeout(function () {
      bfxFly(fx, "", "pounce", s0, cs[k], 300, 110, 0, function () {
        var j = bfxPuff(fx, cs[k].x, cs[k].y - 4, "bfx-jaw", 700); j.innerHTML = '<b class="up"></b><b class="dn"></b>';
        setTimeout(function () { hitPet(p, "#4ade80"); bfxPuff(fx, cs[k].x, cs[k].y - 4, "bfx-bite", 1100); shake(); }, 130);
      }); }, k * 160); });
  } else if (st === "gun") {           // 🛸 无人机：红色准星锁定 → 哒哒哒扫射
    ps.forEach(function (p, k) {
      bfxPuff(fx, cs[k].x, cs[k].y, "bfx-lock", 700);
      for (var j = 0; j < 6; j++) (function (j) { setTimeout(function () {
        var tx = cs[k].x + (Math.random() - .5) * 34, ty = cs[k].y + (Math.random() - .5) * 26;
        bfxShot(fx, { x: s0.x + (j % 2 ? 8 : -8), y: s0.y + 10 }, { x: tx, y: ty }, 150, "tracer", "#f43f5e", function () {
          bfxPuff(fx, tx + (Math.random() - .5) * 30, cs[k].y + 34 + Math.random() * 8, "bfx-hole", 1300);
          if (j === 0) hitPet(p, "#f43f5e"); if (j === 2) shake(); });
      }, 480 + k * 90 + j * 75); })(j);
    });
  } else if (st === "fire") {          // 🔌 电阻爬虫：烧红喷火，宠物冒黑烟
    ps.forEach(function (p, k) { setTimeout(function () {
      var c = cs[k], L = Math.hypot(c.x - s0.x, c.y - s0.y), ang = Math.atan2(c.y - s0.y, c.x - s0.x) * 180 / Math.PI;
      var fl = bfxPuff(fx, s0.x, s0.y, "bfx-flame", 800); fl.style.width = (L + 30) + "px"; fl.style.transform = "translateY(-50%) rotate(" + ang + "deg)";
      for (var j = 0; j < 12; j++) (function (j) { setTimeout(function () { bfxFly(fx, "", "ember", s0, { x: c.x + (Math.random() - .5) * 50, y: c.y + (Math.random() - .5) * 40 }, 330, (Math.random() - .5) * 40, 0); }, j * 35); })(j);
      setTimeout(function () { hitPet(p, "#fb923c"); shake(); for (var j = 0; j < 5; j++) (function (j) { setTimeout(function () { bfxPuff(fx, c.x + (Math.random() - .5) * 30, c.y - 20, "bfx-smoke", 1400); }, j * 140); })(j); }, 280);
    }, k * 120); });
  } else {                             // ⚡ 火花精：闪现到第一只旁边，连锁闪电一路跳过去
    var ord = ps.map(function (p, k) { return k; }).sort(function (i, j) { return cs[i].x - cs[j].x; }), f = cs[ord[0]], ap = { x: f.x - 46, y: f.y - 60 };
    bfxPuff(fx, s0.x, s0.y, "bfx-blink", 500);
    setTimeout(function () {
      bfxPuff(fx, ap.x, ap.y, "bfx-blink in", 900);
      var chain = [ap].concat(ord.map(function (k) { return { x: cs[k].x, y: cs[k].y - 8 }; }));
      chain.slice(1).forEach(function (c, n) { setTimeout(function () {
        var a = chain[n], d = bfxJag(a.x, a.y, c.x, c.y, 34, 7), sv = bfxSvg(fx, '<g><path class="glow" d="' + d + '" style="stroke:#fde047"/><path class="mid" d="' + d + '" style="stroke:#fef08a"/><path class="core" d="' + d + '"/></g>');
        sv.classList.add("bolt"); setTimeout(function () { sv.remove(); }, 450); hitPet(ps[ord[n]], "#fde047"); if (n === 0) shake();
      }, 120 + n * 110); });
    }, 260);
  }
}

/* =====================================================================
   学生：📝 每日 3 题（从自己 Level 已经上过的周抽；答错 2 天后再出；每对 1 题 +3 ⚡，全对 +1 经验）
   入口：交 Code 页、宠物页上面的提醒卡（#dailyBanner）
   ===================================================================== */
var DD = null, DANS = {}, DBUSY = false;
function dT(zh, en) { return LANG === "en" ? en : zh; }
function stuDaily() {
  DD=null; DANS = {}; DBUSY = false;
  $("app").innerHTML = '<div class="card quizpg"><div id="dailyView"><div class="loading"><i></i><i></i><i></i></div></div></div>';
  dailyLoad();
}
async function dailyLoad() {
  var epoch=SESSION_EPOCH, view=$("dailyView"), r;
  try{r=await sb.rpc("daily_get");}catch(e){r={error:e};}
  if(!sessionAlive(epoch)||$("dailyView")!==view)return;
  DD = r.error ? { ok: false, error: friendlyDbError(r.error) } : r.data;
  dailyDraw();
}
/* V9：每日 3 题 = 宠物来问你（学生是宠物的老师）。说的话在 pet-room.js 的 PetRoom4B.say */
function dailyBot() { var p = DD && DD.pet; return !!(p && window.IOTPET && IOTPET.isBot(p)); }
function dailySay(key, topic, seed, sum) {
  if (window.PetRoom4B && PetRoom4B.say) return PetRoom4B.say(key, { bot: dailyBot(), topic: topic, seed: (DD && DD.day || "") + "|" + seed, sum: sum });
  return topic || "";
}
function dailyAskText(q) {
  var t = q.topic || q.week, s = q.skill;
  var key = q.src === "技能" ? (s === "gone" ? "ask_gone" : "ask_soon") : q.src === "复习" ? "ask_retry" : (q.src === "新技能" || s === "new") ? "ask_new" : "ask_quiz";
  return dailySay(key, t, q.id || t);
}
function dailyReact(res, t) { return res ? dailySay(res, t, "r" + t + res) : ""; }
function dailyPop(text, pose, kind) {
  if (window.PetRoom4B && PetRoom4B.popup && DD && DD.pet) setTimeout(function () { if ($("dailyView")) PetRoom4B.popup(DD.pet, text, pose, kind + "|" + (DD.day || "") + "|" + (DD.pet.id || "")); }, 0);
}
function dailyAskHTML(text, pose) {
  if (window.PetRoom4B && PetRoom4B.askHTML) return PetRoom4B.askHTML(DD && DD.pet, text, pose);
  return '<div class="v9-ask"><span class="v9-ask-pet v9-ask-emoji" aria-hidden="true">🐾</span><div class="v9-bub">' + esc(text) + "</div></div>";
}
function dailyHead() {
  return '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><h1 style="margin:0">📝 ' + dT("每日 3 题 · 教宠物", "Daily 3 · Teach your pet") + "</h1>"
    + tipI(esc(dT("宠物每天来问你 3 题：它快忘了的先问，再来是你上次答错的，然后是它还没学会的周。答对就教会它（同一周答对一半以上），每对 1 题 +3 ⚡。", "Your pet asks 3 questions a day: things it's forgetting first, then ones you missed, then weeks it hasn't learned. Right answers teach it (half or more for a week). +3 ⚡ per right answer.")))
    + '<span class="sp"></span>' + (DD && DD.streak ? '<span class="pill warn">🔥 ' + dT("连续 " + DD.streak + " 天", DD.streak + "-day streak") + "</span>" : "") + "</div>";
}
function dailyDraw(keep) {
  var v = $("dailyView"); if (!v) return;
  if (!DD || !DD.ok) { v.innerHTML = dailyHead() + '<div class="bad" style="margin-top:12px">' + esc((DD && DD.error) || dT("读不到，请重新整理。", "Couldn't load. Please refresh.")) + "</div>"; return; }
  var h = dailyHead();
  if (DD.done) {
    h += '<div class="score"><b>' + DD.score + " / " + DD.total + "</b><span>" + (DD.bones ? "🐾 +" + DD.bones + " ⚡" : dT("这次没拿到能量，明天加油", "No bones this time — try again tomorrow")) + (DD.xp ? dT("　🎉 全对！", "　🎉 All right!") : "") + "</span></div>";
    var SK = {}, nNew = 0, nRev = 0, nBad = 0; (DD.skills || []).forEach(function (s) { SK[s.week] = s; if (s.res === "learned") nNew++; else if (s.res === "up" || s.res === "early") nRev++; else if (s.res === "reset") nBad++; });
    var sum = [];
    if (nNew) sum.push(dT("教会我 " + nNew + " 个新技能", "taught me " + nNew + " new skill(s)"));
    if (nRev) sum.push(dT("帮我复习了 " + nRev + " 个", "reviewed " + nRev + " with me"));
    if (nBad) sum.push(dT("有 " + nBad + " 个我学歪了", nBad + " I got mixed up"));
    var nUp = (DD.skills || []).filter(function (s) { return s.res === "up"; }).length;
    var sumPose = nNew || nUp ? "celebrate" : DD.score ? "happy" : "encourage", sumText = !nNew && !nRev && nBad ? dT("呜，有 " + nBad + " 个我学歪了……明天再教我！", "Oops, I got " + nBad + " mixed up… teach me again tomorrow!") : sum.length ? dailySay("summary", "", "sum", sum.join(dT("，", " and "))) : (DD.score ? dT("谢谢主人，今天也有学到东西！", "Thanks! I learned something today!") : dT("没关系，明天再教我一次！", "That's okay — teach me again tomorrow!"));
    if (sum.length) h += dailyAskHTML(sumText, sumPose);
    if (DD.justDone) { DD.justDone = false; dailyPop(sumText, sumPose, "dailydone"); }
    var shown = {};
    (DD.review || []).forEach(function (q, i) {
      var sk = SK[q.week], react = sk && !shown[q.week] ? dailyReact(sk.res, q.topic || q.week) : ""; if (sk) shown[q.week] = 1;
      h += '<div class="q ' + (q.right ? "ok" : "bad") + '"><div class="no">' + dT("第 " + (i + 1) + " 题", "Q" + (i + 1)) + " · <b>" + esc(q.topic || q.week) + "（" + esc(q.week) + "）</b></div>" + (react ? dailyAskHTML(react, q.right ? "happy" : "encourage") : "") + "<div class=\"qt\">" + esc(q.q) + "</div>"
        + '<div class="res ' + (q.right ? "ok" : "bad") + '">' + (q.right ? dT("✅ 答对了", "✅ Correct") : dT("❌ 你的答案：", "❌ Your answer: ") + esc(q.answer || dT("（没答）", "(blank)"))) + "</div>"
        + (q.right ? "" : '<div class="res ok">' + dT("正确答案：", "Answer: ") + esc(q.correct) + "</div>")

        + (q.why ? '<div class="why">💡 ' + esc(q.why) + "</div>" : "") + "</div>";
    });
    h += '<div class="empty" style="margin-top:10px">' + dT("今天的做完了，明天再来！", "Done for today — see you tomorrow!") + '</div><button class="btn wide ghost" onclick="go(\'#/s/pet\')">🐾 ' + dT("去看宠物", "Go to my pet") + "</button>";
    v.innerHTML = h; return;
  }
  if ((DD.qs || []).length && !DBUSY) {
    var tops = [], seenT = {}; (DD.qs || []).forEach(function (q) { var t = q.topic || q.week; if (!seenT[t]) { seenT[t] = 1; tops.push("「" + t + "」"); } });
    dailyPop(dailySay("daily_intro", tops.join(dT("、", ", ")), "intro"), "think", "dailystart");
  }
  var count=(DD.qs||[]).filter(function(_,i){return DANS[i]!=null && String(DANS[i]).trim();}).length;
  h+='<div class="g4-wire-progress" id="g4DailyProgress" role="status">'+dT("已答 ","Answered ")+count+" / "+(DD.qs||[]).length+'<div class="g4-meter"><i style="width:'+((DD.qs||[]).length?count/DD.qs.length*100:0)+'%"></i></div></div>';
  (DD.qs || []).forEach(function (q, i) {
    var has = DANS[i] != null && String(DANS[i]).trim();
    h += '<div class="q' + (has ? " answered" : "") + '" id="dq' + i + '"><div class="no">' + dT("第 " + (i + 1) + " 题", "Q" + (i + 1)) + " · <b>" + esc(q.topic || q.week) + "（" + esc(q.week) + "）</b>" + (q.type === "fill" ? dT(" · 填空", " · fill in") : "") + '</div>' + dailyAskHTML(dailyAskText(q), i === 0 && !count ? "think" : "expect") + '<div class="qt">' + esc(q.q) + "</div>";
    if (q.type === "mc") h += '<div class="ch">' + q.choices.map(function (c) { return '<button class="' + (DANS[i] === c ? "on" : "") + '"  '+(DBUSY?"disabled":"")+' onclick="dailyPick(' + i + "," + esc(JSON.stringify(c)) + ')">' + esc(c) + "</button>"; }).join("") + "</div>";
    else h += '<input '+(DBUSY?"disabled":"")+' value="' + esc(DANS[i] || "") + '" placeholder="' + dT("打你的答案", "Type your answer") + '" oninput="DANS[' + i + ']=this.value;var e=$(\'dq' + i + '\');if(e)e.classList.toggle(\'answered\',!!this.value.trim());dailyProgress()">';
    h += "</div>";
  });
  if(DD.unconfirmed) h+='<div class="g4-notice">'+dT("结果未确认，请先刷新核对。","Result unconfirmed. Reload to verify.")+' <button class="btn ghost sm" onclick="dailyLoad()">↻ '+dT("刷新","Reload")+'</button></div>';
  h += '<button class="btn wide" onclick="dailySubmit()" ' + (DBUSY || DD.unconfirmed ? "disabled" : "") + ">" + dT("交卷 ✔", "Submit ✔") + '</button><div id="dmsg"></div>';
  var y = window.scrollY; v.innerHTML = h; if (keep) window.scrollTo(0, y);
}
function dailyProgress(){
  var el=$("g4DailyProgress");if(!el||!DD)return;
  var total=DD.qs.length, n=DD.qs.filter(function(_,i){return DANS[i]!=null&&String(DANS[i]).trim();}).length;
  el.innerHTML=dT("已答 ","Answered ")+n+" / "+total+'<div class="g4-meter"><i style="width:'+(total?n/total*100:0)+'%"></i></div>';
}
function dailyPick(i,c){if(DBUSY)return;DANS[i]=c;dailyDraw(true);}
async function dailySubmit(){
  if(DBUSY||!DD||!DD.ok||DD.done||DD.unconfirmed||!DD.qs)return;
  var model=DD, epoch=SESSION_EPOCH, view=$("dailyView"), answers=DD.qs.map(function(_,i){return DANS[i]==null?"":String(DANS[i]);});
  DBUSY=true;dailyDraw(true);
  try{
    var blank=answers.filter(function(a){return !a.trim();}).length;
    if(blank&&!await ask({title:dT("交卷？","Submit?"),text:dT("还有 "+blank+" 题没答，确定要交吗？",blank+" unanswered. Submit anyway?"),yes:dT("交卷 ✔","Submit ✔")}))return;
    if(!sessionAlive(epoch)||DD!==model||$("dailyView")!==view)return;
    var r=await sb.rpc("daily_submit",{p_answers:answers});
    if(!sessionAlive(epoch)||DD!==model||$("dailyView")!==view)return;
    if(r.error||!r.data||!r.data.ok)throw Error(r.error?friendlyDbError(r.error):r.data&&r.data.error||"Failed");
    DD=r.data;if(DD)DD.justDone=true;DANS={};window.scrollTo(0,0);
    if(DD.done&&typeof partsCheck==="function")partsCheck(true);
  }catch(e){
    if(sessionAlive(epoch)&&DD===model&&$("dailyView")===view){toast(dT("交卷结果未确认。请先重新载入核对。","Submission unconfirmed. Reload to check."),true);model.unconfirmed=true;}
  }finally{
    if(sessionAlive(epoch)&&$("dailyView")===view){DBUSY=false;dailyDraw(true);}
  }
}
async function refreshDailyBanner(onPet) {
  var el = $("dailyBanner");
  if (!el || !ME || ME.role !== "student") return;
  var epoch=SESSION_EPOCH,r;
  try { r=await sb.rpc("daily_status"); } catch(e) { r={error:e}; }
  if (!sessionAlive(epoch) || $("dailyBanner")!==el) return;
  var s = (r && r.data) || {};
  if(el.closest("#v861Page")){
    var detail=!s.ok||r.error?v861Text("暂时无法载入","Status unavailable"):s.done?v861Text("今天已完成","Completed today"):v861Text("今天还没做 · 答对有能量","Not done today · earn energy");
    if(s.ok&&!r.error&&s.streak)detail+=" · "+v861Text("连续 "+s.streak+" 天",s.streak+"-day streak");
    if(s.ok&&!r.error&&!s.done&&s.due)detail+=" · "+v861Text(s.due+" 题复习",s.due+" to review");
    el.innerHTML=v861ActivityHTML("daily","daily",v861Text("每日 3 题","Daily 3"),detail,!s.ok||r.error?"idle":s.done?"done":"open");return;
  }
  if (!s.ok) { el.innerHTML = ""; return; }
  if (s.done) { el.innerHTML = onPet ? '<div class="card qbanner done" onclick="go(\'#/s/daily\')"><span class="ic">✅</span><div class="sp"><b>' + dT("今天的 3 题做完了", "Today's 3 done") + '</b><div class="muted">' + (s.streak ? "🔥 " + dT("连续 " + s.streak + " 天", s.streak + "-day streak") : "") + '</div></div><span>›</span></div>' : ""; return; }
  el.innerHTML = '<div class="card qbanner daily" onclick="go(\'#/s/daily\')"><span class="ic">📝</span><div class="sp"><b>' + dT("今天的 3 题还没做", "Today's 3 questions are waiting") + '</b><div class="muted">' + dT("答对有 ⚡", "Right answers = ⚡") + (s.due ? " · 🔁 " + dT(s.due + " 题复习", s.due + " to review") : "") + (s.streak ? " · 🔥 " + dT("连续 " + s.streak + " 天", s.streak + "-day streak") : "") + "</div></div><span>›</span></div>";
}
