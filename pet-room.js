/* Phase 4B V5 — illustrated isometric room; saved furniture offsets are unchanged. */
(function(){
  'use strict';
  const W=800,H=380, TOP=-153.333333, HEIGHT=H-TOP, bounds={x0:128,x1:672,y0:280,y1:352};
  const base=typeof document!=="undefined"&&document.currentScript?new URL("assets/isometric/",document.currentScript.src).href:"assets/isometric/";
  const asset=name=>base+name+".webp";
  const species=["rabbit","dog","cat","robot","mechdog","tank","drone","mecha"];
  const floorLimit=y=>Math.max(128,Math.ceil((y-260)*2.15+72));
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
    return result;
  }
  // Room shell: dimensional walls and tiled floor, independent browser theme and room lighting.
  function legacyShell(bot,day,paper,stage){
    let s='<g class="p4b-shell"><rect width="800" height="380" fill="var(--room-back)"/>'+
    '<path d="M0 0H800V264L740 292H60L0 264Z" fill="'+(paper?'url(#wp)':'var(--room-wall)')+'"/>'+
    '<path d="M0 0L60 27V292L0 264Z" fill="var(--room-side)"/><path d="M800 0L740 27V292L800 264Z" fill="var(--room-side)"/>'+
    '<path d="M60 292H740L800 380H0Z" fill="var(--room-floor)"/><path d="M60 292H740" stroke="var(--room-edge)" stroke-width="5"/>';
    for(let i=0;i<=8;i++)s+='<path d="M'+(60+i*85)+' 292L'+(i*100)+' 380" stroke="var(--room-edge)" opacity=".35"/>';
    for(let y of [312,340,365])s+='<path d="M0 '+y+'H800" stroke="var(--room-edge)" opacity=".25"/>';
    if(bot){
      s+='<g fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="2"><path d="M77 202L92 194H288L306 202V280H77Z"/><path d="M77 202H306L288 194H92Z" fill="#84aab9"/><rect x="87" y="213" width="96" height="57" rx="4"/><rect x="194" y="213" width="102" height="57" rx="4"/></g><path d="M94 228H176M94 248H176M201 228H289M201 248H289" stroke="var(--room-edge)" stroke-width="1.5"/><g fill="#6cddd2"><rect x="138" y="224" width="20" height="3" rx="1.5"/><rect x="138" y="244" width="20" height="3" rx="1.5"/><rect x="238" y="224" width="20" height="3" rx="1.5"/><rect x="238" y="244" width="20" height="3" rx="1.5"/></g>';
      s+='<path d="M524 198L540 190H713L728 198V282H524Z" fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="2"/><rect x="535" y="207" width="182" height="65" rx="5" fill="#34576b"/><path d="M535 240H717M595 207V272M657 207V272" stroke="#9bc4d0" stroke-width="3"/>';
      for(let k=0;k<6;k++){const x=545+(k%3)*61,y=215+Math.floor(k/3)*32;s+='<rect x="'+x+'" y="'+y+'" width="38" height="16" rx="3" fill="'+['#84bbb9','#7793ce','#e1b68b'][k%3]+'"/><circle cx="'+(x+31)+'" cy="'+(y+8)+'" r="2" fill="#e6fffa"/>';}
      s+='<rect x="78" y="32" width="225" height="133" rx="10" fill="#193b50" stroke="#678ca1" stroke-width="5"/>'+
      '<rect x="88" y="42" width="205" height="113" rx="6" fill="#367c83"/><path d="M98 55H283M98 75H283M98 95H283M98 115H283M98 135H283M108 48V148M148 48V148M188 48V148M228 48V148M268 48V148" stroke="#85e4dc" opacity=".20"/>'+
      '<path d="M100 123L128 108 150 118 178 72 197 99 224 65 250 92 280 58" stroke="#a8ffe9" fill="none" stroke-width="3" stroke-linecap="round"/>'+
      '<text x="100" y="66" fill="#d9fff9" font-size="10" font-family="monospace" letter-spacing="2">IOT / SYSTEM ONLINE</text>'+
      '<rect x="510" y="35" width="210" height="103" rx="10" fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="3"/><text x="525" y="56" fill="var(--room-text)" font-size="10" font-family="monospace" letter-spacing="2">ENGINEERING LAB · 01</text>';
      for(let i=0;i<4;i++)s+='<rect x="'+(525+i*45)+'" y="70" width="35" height="45" rx="5" fill="#34566b"/><rect x="'+(530+i*45)+'" y="78" width="25" height="20" rx="3" fill="#6b9dba"/><circle cx="'+(542+i*45)+'" cy="107" r="3" fill="#7ff0cc"/>';
      s+='<path d="M60 286H740" stroke="'+(day?'#81c8bd':'#75f8e8')+'" stroke-width="4"/><path d="M60 282H740" stroke="var(--room-edge)" stroke-width="2"/>';
    }else{
      s+='<path d="M83 218L98 207H287L302 218V285H83Z" fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="2"/><path d="M83 218H302L287 207H98Z" fill="#d0b299"/><path d="M191 222V280M96 250H289" stroke="var(--room-edge)" stroke-width="2"/><circle cx="179" cy="239" r="3" fill="#a38673"/><circle cx="203" cy="239" r="3" fill="#a38673"/><path d="M532 217H712V228H532Z" fill="var(--room-edge)"/><path d="M545 228V267M699 228V267" stroke="var(--room-edge)" stroke-width="5"/><rect x="553" y="189" width="25" height="28" rx="3" fill="#d9af8d" stroke="#a58773"/><path d="M566 190Q543 177 553 164Q568 163 570 184Q574 162 590 169Q589 185 566 190" fill="#89b8a0" stroke="#5e8978" stroke-width="2"/>';
      s+='<rect x="87" y="34" width="209" height="152" rx="14" fill="var(--room-edge)" stroke="var(--room-text)" stroke-width="2"/><rect x="97" y="44" width="189" height="132" rx="8" fill="'+(day?'#b7def1':'#253b65')+'"/>'+
      '<g class="p4b-sky-day"><rect x="97" y="44" width="189" height="132" rx="8" fill="#b7def1"/><circle cx="244" cy="72" r="19" fill="#ffe4a0"/><path d="M104 79q15 -18 33 0q18 -8 26 5H104Z" fill="#fff" opacity=".8"/></g><g class="p4b-sky-night"><rect x="97" y="44" width="189" height="132" rx="8" fill="#253b65"/><circle cx="244" cy="72" r="18" fill="#fff0b2"/><circle cx="252" cy="67" r="17" fill="#253b65"/><circle cx="120" cy="65" r="2" fill="#fff"/><circle cx="176" cy="91" r="2" fill="#fff"/></g>' +
      '<path d="M97 143Q140 105 188 139Q236 112 286 136V176H97Z" fill="'+(day?'#85ad9a':'#516b80')+'"/><path d="M190 44V176M97 110H286" stroke="var(--room-edge)" stroke-width="5"/>'+
      '<rect x="522" y="49" width="184" height="104" rx="12" fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="3"/><path d="M540 133L570 91 595 115 626 77 686 133Z" fill="#90bba6" stroke="#5a8479" stroke-width="2"/><circle cx="657" cy="83" r="12" fill="#f5cf92"/><text x="535" y="68" fill="var(--room-text)" font-size="10" font-family="sans-serif" letter-spacing="2">PET COTTAGE</text>';
    }
    s+='<rect x="324" y="29" width="152" height="88" rx="10" fill="var(--room-panel)" stroke="var(--room-edge)" stroke-width="2"/><text x="400" y="48" text-anchor="middle" font-size="9" font-weight="bold" fill="var(--room-text)" letter-spacing="1.1">GROWTH / 成长纪念</text><path d="M337 91H463" stroke="var(--room-edge)" stroke-width="4"/>';
    ['🍼','🎒','🛹','🏅','🏆'].forEach((ic,i)=>{s+='<text x="'+(348+i*26)+'" y="82" font-size="19" text-anchor="middle" opacity="'+(i<=stage?1:.23)+'">'+ic+'</text>';});
    s+='<path d="M0 264L60 292M740 292L800 264" stroke="var(--room-edge)" stroke-width="2"/>';
    return s+'</g>';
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
      (!bot?'<g class="p5-bowl" transform="translate(305 320)" pointer-events="none"><ellipse cy="3" rx="28" ry="9" fill="#5b413c" opacity=".15"/><path d="M-24 -12Q-22 6-15 8Q0 13 15 8Q22 6 24-12Z" fill="#91b9a0" stroke="#665b4f" stroke-width="1.4"/><ellipse cy="-12" rx="24" ry="10" fill="#f9e5c6" stroke="#665b4f" stroke-width="1.4"/><ellipse cy="-12" rx="17" ry="6" fill="#9e7759"/><g fill="#b98b62"><circle cx="-8" cy="-14" r="3"/><circle cx="3" cy="-10" r="3"/><circle cx="10" cy="-14" r="3"/><circle cx="-2" cy="-15" r="3"/></g></g>':'')+
      (paper?'<path d="M36 -56L400 -143 762 -56V206L400 124 36 206Z" fill="url(#wp)" opacity=".10" pointer-events="none"/><path class="p5-wallpaper" d="M38 -52 L400 -143 762 -52V-35L400 -126 38 -35Z" fill="url(#wp)" stroke="#75665b" stroke-width="1.2"/>':'');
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
    if(!id&&slot==='bed')d=[bot?'dock':'bed',bot?640:210,304,165,145];
    else if(!id&&slot==='rug')d=[bot?'rug-tech':'rug-flower',440,343,240,98];
    else if(slot==='bed'&&bot&&id!=='spacepod')return '<g transform="translate(0 -31)">'+legacyDecoration(svg,id,slot,bot)+'</g>';
    if(d){const [img,x,y,w,h]=d;return '<image class="p5-furniture" href="'+asset(img)+'" x="'+(x-w/2)+'" y="'+(y-h)+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMax meet"/>';}
    return '<g class="p5-legacy-decor">'+legacyDecoration(svg,id,slot,bot)+'</g>';
  }
  // Offsets in the database remain the original x/y. Clamp the *render* to the new floor;
  // the editor starts from that visible position and saves only when requested.
  function offset(slot,x,y){
    x=Number.isFinite(+x)?+x:0;y=Number.isFinite(+y)?+y:0;
    if(slot==='wall')return {x:clamp(x,-290,290),y:clamp(y,-90,90)};
    if(slot==='rug')return {x:clamp(x,-100,100),y:clamp(y,-60,0)};
    const ax=slot==='bed'?640:120,ay=slot==='bed'?304:306;
    y=clamp(y,270-ay,337-ay);
    const edge=Math.max(100,(ay+y-260)*2.15+42);
    return {x:clamp(x,edge-ax,800-edge-ax),y};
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
    const blocks=[];
    let restPoint={x:565,y:337};
    scene.querySelectorAll('.rmi[data-slot="furn"],.rmi[data-slot="bed"],.p4b-default-bed').forEach(g=>{
      try{const b=g.getBBox(),tr=g.transform.baseVal.consolidate(),x=tr?tr.matrix.e:0,y=tr?tr.matrix.f:0;
        blocks.push({x0:b.x+x-22,x1:b.x+x+b.width+22,y0:b.y+y+b.height-25,y1:b.y+y+b.height+12});
        if(g.classList.contains('p4b-default-bed')||g.dataset.slot==='bed')restPoint=point(b.x+x+b.width/2,b.y+y+b.height+30);
      }catch(_){}
    });
    let pos=point(400,340),path=[],frame=0,last=0,wait=2200,disposed=false,paused=preferences.paused||weak||reduced,night=preferences.night===null?room.dataset.night==='true':preferences.night,classic=preferences.classic,resting=false,arrival=null,timers=new Set();
    if(blocks.some(r=>inside(pos,r))){outer:for(let y=352;y>=280;y-=12)for(let x=128;x<=672;x+=16){let q={x,y};if(valid(q)&&!blocks.some(r=>inside(q,r))){pos=q;break outer;}}}
    const status=control&&control.querySelector('[data-status]'),btn=n=>control&&control.querySelector('[data-control="'+n+'"]');
    const say=t=>{if(status)status.textContent=t;};
    const paint=()=>{actor.style.left=pos.x/W*100+'%';actor.style.top=(pos.y-TOP)/HEIGHT*100+'%';actor.style.setProperty('--actor-scale',String(.84+(pos.y-280)/72*.16));};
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
        }else if(!reduced&&(wait-=dt)<=0){move(point(128+Math.random()*544,280+Math.random()*72));wait=2400;}
      }
      actor.classList.toggle('p4b-moving',moving);paint();frame=requestAnimationFrame(tick);
    }
    function destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);timers.forEach(clearTimeout);timers.clear();if(active&&active.destroy===destroy)active=null;}
    function charge(){const msg=document.createElement('div');msg.className='p4b-charge';msg.textContent=bot?'🔋 Charging complete / 充电完成':'✓ Feed complete / 喂食完成';room.appendChild(msg);later(()=>msg.remove(),1500);react('jump');if(!weak&&!paused&&!reduced){rest(false);move(bot?restPoint:point(305,337),()=>{react('jump');say(bot?'充电站 / Charging station':'食物区 / Food bowl');});}}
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
  window.PetRoom4B={shell,decoration,route,point,inside,valid,offset,character,mount,stop,top:TOP,height:HEIGHT,nightDefault(hr){return preferences.night===null?(hr<7||hr>=18):preferences.night;},react(kind){if(active)active.react(kind);},charge(){if(active)active.charge();}};
})();
