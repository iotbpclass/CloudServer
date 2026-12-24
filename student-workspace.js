/* V8.6.1 — formal student's Today workspace, presentation only.
   Existing submission inputs stay mounted in #app, so draft/upload/help paths
   keep the same IDs and original RPCs. Demo submission remains on its old UI. */
"use strict";
function v861Text(z,e){return studentText(z,e);}
function v861ActivityHTML(route,icon,title,sub,state){
  return '<button type="button" class="v861-activity v861-'+esc(state||"idle")+'" onclick="go(\'#/s/'+route+'\')"><span class="v861-activity-art v861-art-'+icon+'" aria-hidden="true"></span><span class="v861-activity-copy"><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span><span aria-hidden="true">›</span></button>';
}
function v861Activities(){
  return '<section class="v861-panel v861-activities"><div class="v861-panelhead"><h2>'+v861Text("课堂活动","Class activities")+'</h2><span id="v861ActivityPet" class="v861-pet-slot" aria-hidden="true">'+v861PetHTML(null)+'</span></div>'+
    '<div id="dailyBanner">'+v861ActivityHTML("daily","daily",v861Text("每日 3 题","Daily 3"),v861Text("正在载入","Loading"),"idle")+'</div>'+
    '<div id="quizBanner">'+v861ActivityHTML("quiz","quiz",v861Text("当堂问答","Class quiz"),v861Text("正在载入","Loading"),"idle")+'</div>'+
    '<div id="pracBanner">'+v861ActivityHTML("prac","practice",v861Text("语法练习","Syntax practice"),v861Text("正在载入","Loading"),"idle")+'</div>'+
    v861ActivityHTML("games","games",v861Text("语法小游戏","Syntax games"),v861Text("查看老师开放的游戏","See games opened by your teacher"),"idle")+'<div class="v861-secondary"><button class="btn ghost sm" onclick="go(\'#/s/progress\')">'+uiIcon("chart")+' '+v861Text("成长地图","Growth map")+'</button><button class="btn ghost sm" onclick="go(\'#/s/take\')">'+uiIcon("box")+' '+v861Text("带回家","Take home")+'</button></div></section>';
}
function v861TodayHead(tasks,states){
  var available=!!ME.class_id&&!ME.archived, mode=!available?v861Text("课堂不可用","Class unavailable"):ME.in_class?v861Text("上课中","In class"):v861Text("在家模式","At home");
  var topic=available?(topicOf(ME.level,ME.class_week)||ME.class_week||ME.class_name||""):v861Text("等待课堂安排","Waiting for class");
  var count=tasks.filter(function(t){return states[t.id]===2;}).length,pending=tasks.filter(function(t){return states[t.id]===1;}).length;
  return '<div class="v861-greeting"><b>'+esc(v861Text("你好，","Hi, ")+ME.name)+'</b><span>'+esc(ME.level+" · "+(ME.class_name||tx("no_class")))+'</span></div><section class="v861-hero"><div class="v861-herocopy"><div class="v861-coursechips">'+(available&&!ME.in_class?'':'<span class="pill '+(available&&ME.in_class?"ok":!available?"warn":"")+'">'+esc(mode)+'</span>')+(available&&ME.class_week?'<span class="pill">'+esc(ME.class_week)+'</span>':"")+(ME.finishing?'<span class="pill ok">'+v861Text("成品化周","Finishing week")+'</span>':"")+'</div><h1>'+esc(topic)+'</h1><div id="p53TodayNext" class="v861-next" aria-live="polite">'+studentNextHTML(false)+'</div>'+(available?'<div id="stTaskSummary" class="st-task-summary v861-progress" aria-live="polite">'+studentTaskSummaryHTML(tasks.length,count,pending)+'</div>':"")+'</div><div class="v863-hero-side"><div class="v861-refresh"><button class="btn ghost sm" id="stRefresh" onclick="studentRefreshToday()">'+uiIcon("refresh")+' '+v861Text("刷新","Refresh")+'</button></div><span class="v861-hero-art" aria-hidden="true"></span></div><span id="stFresh" role="status" class="v861-fresh">'+(STU.dataStale?v861Text("资料可能不是最新","Data may be out of date"):"")+'</span></section>'+
    (available?'<div class="v861-quick"><button class="btn ghost" onclick="go(\'#/s/files\')">'+uiIcon("book")+' '+v861Text("课程资料","Resources")+'</button><button class="btn ghost" onclick="go(\'#/s/code\')">'+uiIcon("file")+' '+v861Text("我的 Code","My Code")+'</button><button class="btn ghost" id="v861HelpButton" onclick="v861Open(\'help\')">'+uiIcon("help")+' <span id="v861HelpLabel">'+v861Text("举手求助","Get help")+'</span></button></div>':"");
}
function v861TaskActions(t,status,first){
  var s=studentTaskStateLabel(status), locked=ME&&ME.role==="student"&&!ME.in_class;   // V9.0 只能上课时间交
  if(locked) return '<span class="v861-taskstate '+(status===2?"ok":status===1?"warn":"")+'" data-task-status="'+esc(t.id)+'">'+esc(s)+'</span><div class="v861-taskbuttons">'+(status?'<button type="button" class="btn ghost sm" onclick="navMySub('+jsq(t.id)+')">'+v861Text("查看","View")+'</button>':'<button type="button" class="btn ghost sm" disabled>'+v861Text("上课时才能交","In class only")+'</button>')+'</div>';
  return '<span class="v861-taskstate '+(status===2?"ok":status===1?"warn":"")+'" data-task-status="'+esc(t.id)+'">'+esc(s)+'</span><div class="v861-taskbuttons">'+(status?'<button type="button" class="btn ghost sm" onclick="navMySub('+jsq(t.id)+')">'+v861Text("查看","View")+'</button><button type="button" class="btn ghost sm" onclick="v861OpenTask('+jsq(t.id)+')">'+v861Text("重新提交","Resubmit")+'</button>':'<button type="button" class="btn '+(first?"":"ghost ")+'sm" onclick="v861OpenTask('+jsq(t.id)+')">'+v861Text("做任务","Start")+' ›</button>')+'</div>';
}
function v861TaskList(tasks,states,selected){
  var first=tasks.find(function(t){return !states[t.id];});
  return '<section id="stTasks" class="v861-panel v861-tasks"><div class="v861-panelhead"><h2>'+v861Text("今天的任务","Today’s tasks")+'</h2></div><div class="v861-tasklist">'+tasks.map(function(t,i){
    return '<article class="v861-taskrow" data-v861-task="'+esc(t.id)+'"><input type="radio" name="task" value="'+esc(t.id)+'" '+(t.id===selected?"checked":"")+' hidden><span class="v861-task-art v861-art-'+(t.id==='挑战1'?1:t.id==='挑战2'?2:0)+'" aria-hidden="true"></span><div class="v861-taskcopy"><h3>'+esc(t.name)+'</h3><small>'+esc(t.desc||"")+'</small></div><div class="v861-taskactions" data-state="'+String(states[t.id]||0)+'|'+String(!!first&&first.id===t.id)+'">'+v861TaskActions(t,states[t.id]||0,first&&first.id===t.id)+'</div></article>';
  }).join("")+(typeof phRowHTML==="function"?phRowHTML():"")+'</div></section>';
}
function v861SyncTaskRows(){
  if(!$("v861Page")||!ME)return;
  var ts=studentTasks(false), states=studentTaskStates(ts,STU.week), first=ts.find(function(t){return !states[t.id];});
  document.querySelectorAll("[data-v861-task]").forEach(function(row){
    var t=ts.find(function(x){return x.id===row.dataset.v861Task;});
    if(t){var box=row.querySelector(".v861-taskactions");if(box){var content=v861TaskActions(t,states[t.id]||0,first&&first.id===t.id);var key=String(states[t.id]||0)+"|"+String(!!first&&first.id===t.id)+"|"+String(!!ME.in_class);if(box.dataset.state!==key){box.innerHTML=content;box.dataset.state=key;}}}
  });
}
function v861LayerHead(type,title){
  return '<div class="v861-layerhead"><div><small>'+esc(ME.class_week||"")+' · '+esc(topicOf(ME.level,ME.class_week)||ME.class_name||"")+'</small><h2 id="v861-'+type+'-title">'+esc(title)+'</h2>'+(type==="submit"?'<p id="v861TaskDesc"></p>':"")+'</div><button type="button" class="btn ghost sm v861-close" onclick="v861Close()" aria-label="'+v861Text("关闭","Close")+'">✕</button></div>';
}
function v861CurrentLayer(){return document.querySelector("#app .v861-layer:not([hidden])");}
var V861_OPENER=null;
function v861Open(type){
  if(STU.busy||STU.todayBusy||STU.confirmTask||STU.helpBusy)return;
  var box=$("v861-"+type+"-layer");if(!box)return;
  var prev=v861CurrentLayer();if(prev&&prev!==box)prev.hidden=true;
  if(!prev)V861_OPENER=document.activeElement;
  box.hidden=false;var main=$("v861Page");if(main)main.inert=true;
  if(type==="help"){v861HelpVisual(true);}
  var close=box.querySelector(".v861-close");if(close)close.focus({preventScroll:true});
}
function v861OpenTask(id){
  if(STU.busy||STU.todayBusy||STU.confirmTask||STU.helpBusy||!$("v861-submit-layer"))return;
  var el=Array.prototype.find.call(document.querySelectorAll('input[name="task"]'),function(x){return x.value===id;});
  if(!el)return;
  if(!el.checked){el.checked=true;studentTaskPicked();}
  v861DrawerTitle();v861Open("submit");
}
function v861DrawerTitle(){
  var el=document.querySelector('input[name="task"]:checked'),t=studentTasks(false).find(function(x){return el&&x.id===el.value;});
  if(!t)return;
  if($("v861-submit-title"))$("v861-submit-title").textContent=t.name;
  if($("v861TaskDesc"))$("v861TaskDesc").textContent=t.desc||"";
}
function v861Close(force){
  var box=v861CurrentLayer();if(!box)return;
  if(!force&&(STU.busy||STU.todayBusy||STU.confirmTask||STU.helpBusy)){toast(v861Text("请等操作完成","Please wait for the operation to finish"));return;}
  saveDraft();box.hidden=true;var main=$("v861Page");if(main)main.inert=false;
  if(V861_OPENER&&V861_OPENER.isConnected)V861_OPENER.focus({preventScroll:true});else {var fallback=$("stRefresh");if(fallback)fallback.focus({preventScroll:true});}V861_OPENER=null;
}
function v861RestorePanel(id){
  if(id==="v861-submit-layer"){v861DrawerTitle();v861Open("submit");}
  else if(id==="v861-help-layer")v861Open("help");
}
// Trap focus only for our visible panel; original ask()/openSheet() is above it.
document.addEventListener("keydown",function(e){
  var box=v861CurrentLayer();if(!box||document.querySelector("#modals .back"))return;
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();v861Close();return;}
  if(e.key!=="Tab")return;
  var items=Array.prototype.filter.call(box.querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex='0']"),function(el){return el.getClientRects().length;});
  if(!items.length)return;var a=document.activeElement;
  if(e.shiftKey&&(a===items[0]||!box.contains(a))){e.preventDefault();items[items.length-1].focus();}
  else if(!e.shiftKey&&(a===items[items.length-1]||!box.contains(a))){e.preventDefault();items[0].focus();}
},true);
function v861Backdrop(e){if(e.target===e.currentTarget)v861Close();}

// Read-only existing social_home() returns my_pet (pet_brief), without the
// tick, bond reward or badge side effects of my_pet(). Store ONLY my_pet,
// no friends/other user information. No polling. Scope the result to page+account.
function v861PetData(){var c=STU.v861Pet;return c&&ME&&ME.role==="student"&&c.ep===SESSION_EPOCH&&c.id===ME.id?c.pet:null;}
function v861PetHTML(p){
  if(p&&window.PetRoom4B&&typeof PetRoom4B.character==="function"){
    try{return '<span class="v861-pet-model petwalk" aria-hidden="true">'+PetRoom4B.character(p,false)+'</span>';}catch(e){}
  }
  return '<span class="v861-pet-mascot" aria-hidden="true"></span>';
}
async function v861LoadPet(){
  var root=$("v861Page"), epoch=SESSION_EPOCH, id=ME&&ME.id;
  if(!root||!ME||ME.role!=="student"||!ME.class_id||ME.archived)return;
  // Partner toggles may redraw the form; don't need to launch another request.
  var last=STU.v861Pet;
  if(last&&last.ep===epoch&&last.id===id&&Date.now()-last.at<2500){v861PaintPet();return;}
  if(STU.v861PetRequest&&STU.v861PetRequest.root===root)return;
  var request={root:root};STU.v861PetRequest=request;
  try{
    var r=await sb.rpc("social_home");
    if(!sessionAlive(epoch)||ME.id!==id||$("v861Page")!==root||location.hash!=="#/s/submit")return;
    STU.v861Pet={ep:epoch,id:id,at:Date.now(),pet:(!r.error&&r.data&&r.data.ok)?r.data.my_pet||null:null};
    v861PaintPet();
  }catch(e){if(sessionAlive(epoch)&&ME.id===id&&$("v861Page")===root){STU.v861Pet={ep:epoch,id:id,at:Date.now(),pet:null};v861PaintPet();}}
  finally{if(sessionAlive(epoch)&&STU.v861PetRequest===request)STU.v861PetRequest=null;}
}
function v861PaintPet(){
  var box=$("v861ActivityPet");if(box)box.innerHTML=v861PetHTML(v861PetData());
  v861HelpVisual(false,true);
}
function v861HelpVisual(animate,force){
  var box=$("v861HelpPet");if(!box)return;
  var status=(STU.help||{}).status||"none",p=v861PetData();
  var sig=status+"|"+(p?p.id+"|"+p.stage+"|"+JSON.stringify(p.wear):"logo");
  if(force||box.dataset.sig!==sig){box.innerHTML=v861PetHTML(p);box.dataset.sig=sig;}
  if(animate){box.classList.remove("v861-pet-react");void box.offsetWidth;box.classList.add("v861-pet-react");}
}
function v861HelpStatus(){
  var label=$("v861HelpLabel");if(!label)return;
  var hs=STU.help||{},waiting=hs.status==="waiting",done=hs.status==="done";
  label.textContent=waiting?v861Text("等待老师","Waiting for teacher"):done?v861Text("老师已处理","Help resolved"):v861Text("举手求助","Get help");
  var b=$("v861HelpButton");if(b)b.classList.toggle("v861-help-wait",waiting);
  var notice=$("v861HelpNotice");
  if(notice){notice.hidden=!waiting&&!STU.helpStale;notice.textContent=STU.helpStale?v861Text("举手状态暂时无法载入，请刷新重试。","Help status unavailable. Refresh to try again."):(waiting?t2("help_wait").replace("{N}",hs.position==null?"—":hs.position):"");}
  var pet=$("v861HelpPet");if(pet){var prev=pet.dataset.status;pet.dataset.status=String(hs.status||"none");v861HelpVisual(!!prev&&prev!==pet.dataset.status);}
}
