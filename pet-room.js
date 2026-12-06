/* Phase 4B V6.1 — independent room layers, floor geometry and depth; stored offsets stay compatible. */
(function(){
  'use strict';
  const W=800,H=380, TOP=-153.333333, HEIGHT=H-TOP, bounds={x0:72,x1:728,y0:185,y1:350};
  const base=typeof document!=="undefined"&&document.currentScript?new URL("assets/isometric/",document.currentScript.src).href:"assets/isometric/";
  const asset=name=>base+name+".webp";
  const species=["rabbit","dog","cat","robot","mechdog","tank","drone","mecha"];
  const floorLimit=y=>Math.max(72,Math.ceil(400-(y-143)*3.5+35),Math.ceil((y-262)*2.55+48));
  const valid=p=>p.y>=bounds.y0&&p.y<=bounds.y1&&p.x>=floorLimit(p.y)&&p.x<=W-floorLimit(p.y);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const point=(x,y)=>{y=clamp(y,bounds.y0,bounds.y1);const l=floorLimit(y);return {x:clamp(x,l,W-l),y};};
  const inside=(p,r)=>p.x>=r.x0&&p.x<=r.x1&&p.y>=r.y0&&p.y<=r.y1;
  // Grid route: four-neighbour links, never cross an occupied cell. Rugs/wall art are ignored.
  function route(from,to,blocks){
    const nodes=[];
    for(let y=bounds.y0;y<=bounds.y1;y+=12)for(let x=bounds.x0;x<=bounds.x1;x+=16){
      let p={x,y};if(valid(p)&&!blocks.some(r=>inside(p,r)))nodes.push(p);
    }
    const clear=(a,b)=>{
      let n=Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/4));
      for(let i=0;i<=n;i++){const p={x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n};if(!valid(p)||blocks.some(r=>inside(p,r)))return false;}
      return true;
    };
    const near=(p,requireClear)=>nodes.slice().sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y)).find(n=>!requireClear||clear(p,n));
    if(!nodes.length)return [];
    const start=near(from,true),end=near(point(to.x,to.y),false);
    if(!start||!end)return [];
    let queue=[start],prev=new Map([[start,null]]);
    for(let i=0;i<queue.length;i++){
      const a=queue[i];if(a===end)break;
      for(const b of nodes)if(!prev.has(b)&&Math.hypot(a.x-b.x,a.y-b.y)<=16.01&&(a.x===b.x||a.y===b.y)&&clear(a,b)){prev.set(b,a);queue.push(b);}
    }
    if(!prev.has(end))return [];
    let result=[];for(let p=end;p;p=prev.get(p))result.unshift(p);
    const target=point(to.x,to.y);if(clear(end,target)&&Math.hypot(end.x-target.x,end.y-target.y)>0.1)result.push(target);
    return result;
  }
  // Room shell: dimensional walls and tiled floor, independent browser theme and room lighting.
  function legacyShell(bot,day){
    return '<g class="p6-shell-fallback"><path d="M22 -72L400 -148 400 140 22 240Z" fill="'+(bot?'#d6c5dc':'#f1cdb7')+'" stroke="#92776b" stroke-width="3"/><path d="M400 -148L778 -72V240L400 140Z" fill="'+(bot?'#c6b4d0':'#e9bda4')+'" stroke="#92776b" stroke-width="3"/><path d="M22 240L400 140 778 240 544 365H256Z" fill="#dca77e" stroke="#92776b" stroke-width="3"/><g transform="matrix(1 -.22 0 1 145 -31)"><rect width="152" height="142" rx="8" fill="'+(day?'#a6d6e8':'#31446e')+'" stroke="#a2785c" stroke-width="8"/><path d="M76 0V142M0 71H152" stroke="#a2785c" stroke-width="5"/></g></g>';
  }
  function legacyDecoration(svg,id,slot,bot){
    if(!bot)return svg;
    // Repaint familiar items without changing names, slot, hit box or ownership. Retain seasonal originals.
    if(slot==='bed'){
      if(id==='spacepod')return svg;
      const colors={basket:'#75c5cb',beanbag:'#f0a26a',tent:'#a9a1de',cabin:'#84a8d3'};
      const c=colors[id]||'#87c9d5';
      let d='<ellipse cx="640" cy="338" rx="87" ry="10" fill="#132438" opacity=".2"/><path d="M558 306L579 284H700L722 306V330L700 340H578L558 330Z" fill="#36556d" stroke="#233c53" stroke-width="2"/><path d="M579 284H700L722 306H558Z" fill="'+c+'"/><ellipse cx="640" cy="301" rx="58" ry="12" fill="#183f57" stroke="#a4e9e1" stroke-width="3"/><path d="M589 329H691" stroke="'+c+'" stroke-width="5" stroke-linecap="round"/>';
      if(id==='tent'||id==='cabin')d+='<path d="M580 285V238L640 210 700 238V285" fill="none" stroke="'+c+'" stroke-width="8"/><path d="M586 242L640 220 694 242" stroke="#e5f9ff" stroke-width="3" fill="none"/>';
      return d;
    }
    if(slot==='rug'||slot==='wall'||slot==='furn')return svg.replace(/#8D6E63|#A1887F|#6D4C41|#5D4037|#B07A48/gi,m=>({'#8D6E63':'#56758b','#A1887F':'#83a5b6','#6D4C41':'#39566b','#5D4037':'#243d52','#B07A48':'#729aab'}[m.toUpperCase()]));
    return svg;
  }
  // Backgrounds are separate, pre-cached day/night illustrations; SVG behind is a fallback.
  function shell(bot,day,paper,stage){
    const type=bot?'lab':'cottage';
    return '<rect x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" fill="var(--room-back)"/>'+legacyShell(bot,day,paper,stage)+
      '<image class="p5-day" href="'+asset(type+'-day')+'" x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" preserveAspectRatio="none"/>'+
      '<image class="p5-night" href="'+asset(type+'-night')+'" x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" preserveAspectRatio="none"/>'+
      (paper?'<g class="p5-wallpaper" opacity=".28" pointer-events="none"><path d="M402 -132L758 -58V207L402 137Z" fill="url(#wp)"/></g>':'');
  }
  function bowl(){
    return '<g class="p5-bowl" transform="translate(305 320)" pointer-events="none"><ellipse cy="3" rx="28" ry="9" fill="#5b413c" opacity=".15"/><path d="M-24 -12Q-22 6-15 8Q0 13 15 8Q22 6 24-12Z" fill="#91b9a0" stroke="#665b4f" stroke-width="1.4"/><ellipse cy="-12" rx="24" ry="10" fill="#f9e5c6" stroke="#665b4f" stroke-width="1.4"/><ellipse cy="-12" rx="17" ry="6" fill="#9e7759"/><g fill="#b98b62"><circle cx="-8" cy="-14" r="3"/><circle cx="3" cy="-10" r="3"/><circle cx="10" cy="-14" r="3"/><circle cx="-2" cy="-15" r="3"/></g></g>';
  }
  const art={
    plant:['plant',120,306,88,125],bookshelf:['bookshelf',120,306,135,155],
    lamp:['lamp',120,306,72,155],desk:['desk',120,306,170,145],
    aquarium:['aquarium',120,306,140,140],printer3d:['printer3d',120,306,125,145],
    basket:['bed',640,304,160,126],tent:['tent',640,304,148,148],beanbag:['beanbag',640,304,133,110],
    spacepod:['dock',640,304,142,148],rug_blue:['rug-tech',400,343,245,105]
  };
  function decoration(svg,id,slot,bot){
    let d=art[id];
    if(!id&&slot==='bed')d=[bot?'dock':'bed',bot?640:210,304,145,127];
    else if(!id&&slot==='rug')return '';
    else if(slot==='bed'&&bot&&id!=='spacepod')return '<g transform="translate(0 -31)">'+legacyDecoration(svg,id,slot,bot)+'</g>';
    if(slot==='wall')return '<g class="p6-wall-art" transform="matrix(.62 .135 0 .78 292 -104)">'+legacyDecoration(svg,id,slot,bot)+'</g>';
    if(slot==='rug'&&!d)return '<g transform="translate(400 345) scale(.53 .7) translate(-400 -345)">'+legacyDecoration(svg,id,slot,bot)+'</g>';
    if(d){const [img,x,y,w,h]=d;return '<image class="p5-furniture" href="'+asset(img)+'" x="'+(x-w/2)+'" y="'+(y-h)+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMax meet"/>';}
    return '<g class="p5-legacy-decor">'+legacyDecoration(svg,id,slot,bot)+'</g>';
  }
  // Offsets in the database remain the original x/y. Clamp the *render* to the new floor;
  // the editor starts from that visible position and saves only when requested.
  function offset(slot,x,y){
    x=Number.isFinite(+x)?+x:0;y=Number.isFinite(+y)?+y:0;
    if(slot==='wall'){
      // Right wall, away from the built-in window. y is the vertical screen offset.
      x=clamp(x,-55,145);
      return {x,y:clamp(y,-55+x*.218,70+x*.218)};
    }
    if(slot==='rug'){y=clamp(y,-78,-20);const edge=floorLimit(343+y)+125;return {x:clamp(x,Math.min(0,edge-400),Math.max(0,400-edge)),y};}
    const ax=slot==='bed'?640:120,ay=slot==='bed'?304:306;
    y=clamp(y,209-ay,332-ay);
    const edge=Math.max(105,floorLimit(ay+y)+45);
    return {x:clamp(x,edge-ax,800-edge-ax),y};
  }
  const depth=(slot,q)=>slot==='bed'?304+q.y:slot==='furn'?306+q.y:-1000;
  function footprint(slot,id,q,bot){
    if(slot==='bowl')return {x0:271,x1:339,y0:302,y1:334};
    const def=slot==='bed'&&!id, x=(slot==='bed'?(def&&!bot?210:640):120)+q.x;
    const y=depth(slot,q);
    const w=slot==='bed'?77:(art[id]?Math.max(25,art[id][3]*.36):65);
    return {x0:x-w-16,x1:x+w+16,y0:y-31,y1:y+12};
  }
  function overlaps(a,b){return a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;}
  function wallOverlap(a,b){return Math.abs(a.x-b.x)<98&&Math.abs((a.y-a.x*.218)-(b.y-b.x*.218))<103;}
  // New placements prefer free ground; previously stored coordinates are never rewritten.
  function findSpot(slot,id,room,slotOf,bot){
    const occupied=room.filter(r=>['bed','furn'].includes(slotOf(r.id))).map(r=>footprint(slotOf(r.id),r.id,offset(slotOf(r.id),r.x,r.y),bot));
    if(slot==='furn'&&!room.some(r=>slotOf(r.id)==='bed'))occupied.push(footprint('bed','',{x:0,y:0},bot));
    if(!bot)occupied.push(footprint('bowl','',{x:0,y:0},bot));
    let candidates=[];
    if(slot==='wall'){
      for(const y of [-50,64])for(const x of [-25,115,145,-55,45])candidates.push(offset(slot,x,y+x*.218));
      const prior=room.filter(r=>slotOf(r.id)==='wall').map(r=>offset(slot,r.x,r.y));
      return candidates.find(q=>!prior.some(p=>wallOverlap(p,q)))||null;
    }
    if(slot==='rug')return offset(slot,0,-20);
    const ax=slot==='bed'?640:120,ay=slot==='bed'?304:306;
    for(const y of [247,285,322,211])for(const x of [575,225,400,120,680])candidates.push(offset(slot,x-ax,y-ay));
    return candidates.find(q=>!occupied.some(r=>overlaps(r,footprint(slot,id,q,bot))))||null;
  }
  function layout(room,slotOf,bot){
    const result=room.map(r=>offset(slotOf(r.id),r.x,r.y));
    const placed=[];
    // Beds determine whether a starter bed is needed, then furniture. Never remove any item.
    const order=room.map((r,i)=>i).sort((a,b)=>(slotOf(room[a].id)==='bed'?0:1)-(slotOf(room[b].id)==='bed'?0:1)||a-b);
    const hasBed=room.some(r=>slotOf(r.id)==='bed');
    const fixed=(!bot?[footprint('bowl','',{x:0,y:0},bot)]:[]);
    if(!hasBed)fixed.push(footprint('bed','',{x:0,y:0},bot));
    for(const i of order){
      const r=room[i],slot=slotOf(r.id);
      if(!['bed','furn'].includes(slot))continue;
      const occupied=fixed.concat(placed.map(v=>footprint(slotOf(v.id),v.id,v,bot)));
      let q=result[i];
      if(occupied.some(b=>overlaps(b,footprint(slot,r.id,q,bot)))){
        const free=findSpot(slot,r.id,placed,slotOf,bot);
        if(free&&!occupied.some(b=>overlaps(b,footprint(slot,r.id,free,bot))))q=result[i]=free;
      }
      placed.push({id:r.id,x:q.x,y:q.y});
    }
    const walls=[];
    for(let i=0;i<room.length;i++)if(slotOf(room[i].id)==='wall'){
      let q=result[i];
      if(walls.some(w=>wallOverlap(w,q))){const free=findSpot('wall',room[i].id,walls,slotOf,bot);if(free)q=result[i]=free;}
      walls.push({id:room[i].id,x:q.x,y:q.y});
    }
    return result;
  }
  function character(p,classic){
    const id=species.includes(p.species)?p.species:'dog', stage=clamp(Number(p.stage)||0,0,4);
    const old=window.IOTPET.svg(p,{size:300});
    if(classic||p.hospital)return old;
    return old+`<span class="p5-art" style="--growth:${[.76,.83,.9,.96,1][stage]||1}"><img class="p5-sprite" src="${asset(id)}" alt="" draggable="false" onerror="this.parentElement.classList.add('p5-missing');this.closest('.petwalk,.p5-adopt-art').classList.add('p5-fallback')"></span>`;
  }
  let active=null, preferences={paused:false,classic:false,night:null};
  function stop(reset){if(active){active.destroy();active=null;}if(reset)preferences={paused:false,classic:false,night:null};}
  function mount(view,p,slots,onPoke){
    stop(false);
    const room=view.querySelector('.p4b-room'),actor=view.querySelector('#petEl');
    if(!room||!actor||p.hospital)return;
    const scene=room.querySelector('svg.bg'),bot=room.classList.contains('p4b-tech'),weak=p.hp<=30;
    const control=view.querySelector('.p4b-controls'),reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const blocks=[],layers=[];
    let restPoint={x:565,y:337};
    const foreground=room.querySelector('svg.p6-foreground');
    const source=scene.querySelectorAll('[data-depth]');
    source.forEach(g=>{
      const d=Number(g.dataset.depth),slot=g.dataset.slot,id=g.dataset.item||'';
      const q=slot==='bowl'?{x:0,y:0}:{x:Number(g.dataset.x)||0,y:Number(g.dataset.y)||0};
      const b=footprint(slot,id,q,bot);
      blocks.push(b);
      if(slot==='bed')restPoint=point((b.x0+b.x1)/2,b.y1+13);
      if(foreground&&foreground!==scene&&g.cloneNode){const clone=g.cloneNode(true);foreground.appendChild(clone);clone.style.visibility='hidden';layers.push({g,clone,d,front:false});}
    });
    let pos=point(400,340),path=[],frame=0,last=0,wait=2200,disposed=false,paused=preferences.paused||weak||reduced,night=preferences.night===null?room.dataset.night==='true':preferences.night,classic=preferences.classic,resting=false,arrival=null,timers=new Set();
    if(blocks.some(r=>inside(pos,r))){outer:for(let y=bounds.y1;y>=bounds.y0;y-=12)for(let x=bounds.x0;x<=bounds.x1;x+=16){let q={x,y};if(valid(q)&&!blocks.some(r=>inside(q,r))){pos=q;break outer;}}}
    const status=control&&control.querySelector('[data-status]'),btn=n=>control&&control.querySelector('[data-control="'+n+'"]');
    const say=t=>{if(status)status.textContent=t;};
    const paint=()=>{actor.style.left=pos.x/W*100+'%';actor.style.top=(pos.y-TOP)/HEIGHT*100+'%';actor.style.setProperty('--actor-scale',String(.75+(pos.y-bounds.y0)/(bounds.y1-bounds.y0)*.25));layers.forEach(l=>{const front=l.d>pos.y;if(front!==l.front){l.front=front;l.g.style.visibility=front?'hidden':'';l.clone.style.visibility=front?'visible':'hidden';}});};
    const light=()=>{room.classList.toggle('p4b-night',night);if(btn('light'))btn('light').textContent=night?'☀ Day / 白昼':'☾ Night / 夜晚';};
    const classicLabel=()=>{room.classList.toggle('p5-classic',classic);if(btn('mode'))btn('mode').textContent=classic?'🎨 Illustrated / 手绘':'👕 Classic / 原装扮';};
    const pauseLabel=()=>{if(btn('pause')){btn('pause').textContent=paused?'▶ Walk / 走动':'Ⅱ Pause / 暂停';btn('pause').setAttribute('aria-pressed',String(paused));}};
    function later(f,ms){let id=setTimeout(()=>{timers.delete(id);if(!disposed)f();},ms);timers.add(id);}
    function react(kind){actor.classList.remove('p5-react');void actor.offsetWidth;actor.classList.add('p5-react');later(()=>actor.classList.remove('p5-react'),650);}
    function rest(on){resting=on;actor.classList.toggle('p5-resting',on);if(btn('rest'))btn('rest').textContent=on?'☀ Wake / 起床':'☾ Rest / 休息';}
    function move(q,done){if(weak)return false;const next=route(pos,q,blocks);if(!next.length){say('没有可通行路线 / No clear path');return false;}arrival=done||null;path=next;return true;}
    function tick(now){
      if(disposed||!room.isConnected){destroy();return;}
      if(document.hidden){last=now;frame=requestAnimationFrame(tick);return;}
      const dt=Math.min(50,now-(last||now));last=now;let moving=false;
      if(!paused&&!resting){
        if(path.length){const t=path[0],dx=t.x-pos.x,dy=t.y-pos.y,d=Math.hypot(dx,dy),step=dt*.07;
          if(d<=step){pos={...t};path.shift();if(!path.length){wait=2000+Math.random()*3000;let f=arrival;arrival=null;if(f)f();}}
          else{pos={x:pos.x+dx/d*step,y:pos.y+dy/d*step};moving=true;if(Math.abs(dx)>1)actor.classList.toggle('p4b-left',dx<0);}
        }else if(!reduced&&(wait-=dt)<=0){move(point(72+Math.random()*656,185+Math.random()*165));wait=2400;}
      }
      actor.classList.toggle('p4b-moving',moving);paint();frame=requestAnimationFrame(tick);
    }
    function destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);timers.forEach(clearTimeout);timers.clear();layers.forEach(l=>{l.g.style.visibility="";l.clone.remove();});if(active&&active.destroy===destroy)active=null;}
    function charge(){const msg=document.createElement('div');msg.className='p4b-charge';msg.textContent=bot?'🔋 Charging complete / 充电完成':'✓ Feed complete / 喂食完成';room.appendChild(msg);later(()=>msg.remove(),1500);react('jump');if(!weak&&!paused&&!reduced){rest(false);move(bot?restPoint:point(305,346),()=>{react('jump');say(bot?'充电站 / Charging station':'食物区 / Food bowl');});}}
    active={destroy,react,charge};
    actor.classList.add('p4b-actor');actor.setAttribute('role','button');actor.tabIndex=0;actor.setAttribute('aria-label','Interact / 与伙伴互动');
    actor.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPoke();}});
    actor.addEventListener('click',e=>{e.stopPropagation();onPoke();});
    scene.addEventListener('click',e=>{if(weak||e.target.closest('.rmi,.p4b-default-bed'))return;const r=scene.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*HEIGHT+TOP;if(y<bounds.y0||y>bounds.y1||!valid({x,y}))return;rest(false);if(reduced){const q=route(pos,{x,y},blocks);if(q.length){pos=q.at(-1);paint();}return;}if(move({x,y})){paused=false;preferences.paused=false;pauseLabel();}});
    if(control)control.addEventListener('click',e=>{
      const b=e.target.closest('button[data-control]');if(!b)return;const n=b.dataset.control;
      if(n==='pause'&&!weak){if(resting)rest(false);paused=!paused;preferences.paused=paused;pauseLabel();}
      if(n==='light'){night=!night;preferences.night=night;light();}
      if(n==='mode'){classic=!classic;preferences.classic=classic;classicLabel();}
      if(n==='rest'&&!weak){if(resting){rest(false);paused=preferences.paused||reduced;pauseLabel();say('醒来了 / Awake');}else if(reduced){rest(true);say('休息中 / Resting');}else if(move(restPoint,()=>{rest(true);say('休息中 / Resting');})){paused=false;pauseLabel();say('走向休息区 / Going to rest');}}
      if(n==='play'&&!weak){rest(false);onPoke();}
    });
    if(weak){for(const n of ['pause','rest','play'])if(btn(n))btn(n).disabled=true;rest(true);}
    paint();light();classicLabel();pauseLabel();say(weak?'休息中 / Resting':'点击地面移动 · 点击伙伴互动 / Tap floor to move');frame=requestAnimationFrame(tick);
  }
  window.PetRoom4B={shell,bowl,depth,footprint,findSpot,layout,overlaps,wallOverlap,decoration,route,point,inside,valid,offset,character,mount,stop,top:TOP,height:HEIGHT,nightDefault(hr){return preferences.night===null?(hr<7||hr>=18):preferences.night;},react(kind){if(active)active.react(kind);},charge(){if(active)active.charge();}};
})();
