/* Phase 4B V6.2.1 — independent room layers and local illustrated frame animation. */
(function(){
  'use strict';
  // 中 / EN：跟着 app 的语言切换（index.html 的 LANG）
  const L=(zh,en)=>((typeof LANG!=='undefined'&&LANG)==='en'?en:zh);
  // V8.4: shared small line icons for student companion navigation and controls.
  const icons={
    pet:'<ellipse cx="6" cy="8" rx="2" ry="3"/><ellipse cx="12" cy="5.5" rx="2" ry="3"/><ellipse cx="18" cy="8" rx="2" ry="3"/><path d="M5 18c0-4 4-7 7-7s7 3 7 7c0 3-4 2-7 1-3 1-7 2-7-1Z"/>',
    badges:'<circle cx="12" cy="8" r="5"/><path d="m8 12-3 8 5-2 2 3 2-3 5 2-3-8"/>',
    parts:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    pals:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 4v2"/>',
    pause:'<path d="M9 5v14m6-14v14"/>',walk:'<path d="m8 5 11 7-11 7Z"/>',
    rest:'<path d="M20 15a8 8 0 0 1-11-11 8.5 8.5 0 1 0 11 11Z"/>',
    wake:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    heart:'<path d="M20 9c0 5-8 10-8 10S4 14 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1Z"/>',
    decorate:'<path d="M3 13v5h18v-5a3 3 0 0 0-5-2V7a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v4a3 3 0 0 0-5 2Zm2 5v3m14-3v3"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>', classic:'<path d="m8 4-5 3 3 5 2-1v10h8V11l2 1 3-5-5-3c0 4-8 4-8 0Z"/>',
    pencil:'<path d="m4 16 12-12 4 4L8 20H4v-4Zm10-10 4 4"/>', energy:'<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
    all:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
    food:'<ellipse cx="12" cy="10" rx="8" ry="3"/><path d="m4 10 2 8h12l2-8"/>', power:'<rect x="5" y="5" width="14" height="16" rx="3"/><path d="M10 2h4m-2 6-3 5h5l-2 5"/>',
    hat:'<path d="M4 16h16m-14 0 2-10h8l2 10m-16 0v3h20v-3"/>',
    neck:'<path d="m12 12-8-5v10l8-5 8-5v10l-8-5Z"/>', face:'<circle cx="7" cy="13" r="4"/><circle cx="17" cy="13" r="4"/><path d="M11 13h2M3 10 2 8m19 2 1-2"/>',
    back:'<rect x="6" y="8" width="12" height="13" rx="3"/><path d="M9 8V5a3 3 0 0 1 6 0v3"/>', toy:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    tool:'<path d="M14 5a5 5 0 0 0-5 6l-6 6 4 4 6-6a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
    paper:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 3v18m6-18v18"/>', wall:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 16 5-5 4 3 3-5 4 5"/>',
    furn:'<path d="M3 8h18v5H3Zm2 5v8m14-8v8M8 8V4h8v4"/>',
    bed:'<path d="M3 5v15m18-9v9M3 17h18M3 11h18v6M6 11V8h6v3"/>', rug:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 9h10M7 15h10M3 3v3m5-3v3m8-3v3m5-3v3M3 18v3m5-3v3m8-3v3m5-3v3"/>',
    refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>'
  };
  function icon(key){return '<svg class="v84-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(icons[key]||icons.parts)+'</svg>';}
  const W=800,H=380, TOP=-153.333333, HEIGHT=H-TOP, bounds={x0:72,x1:728,y0:185,y1:350};
  const base=typeof document!=="undefined"&&document.currentScript?new URL("assets/isometric/",document.currentScript.src).href:"assets/isometric/";
  const asset=name=>base+name+".webp";
  const species=["rabbit","dog","cat","fox","penguin","owl","robot","mechdog","tank","drone","mecha","mechdino","mechcrab","orb"];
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
  function smoothPath(from,points,blocks){
    const clear=(a,b)=>{
      const n=Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/3));
      for(let i=0;i<=n;i++){const p={x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n};if(!valid(p)||blocks.some(r=>inside(p,r)))return false;}
      return true;
    };
    const result=[];let current=from;
    for(let i=0;i<points.length;){
      let j=points.length-1;while(j>i&&!clear(current,points[j]))j--;
      if(!clear(current,points[j]))return points;
      current=points[j];result.push(current);i=j+1;
    }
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
    const type=bot?'v84/lab':'cottage';
    return '<rect x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" fill="var(--room-back)"/>'+legacyShell(bot,day,paper,stage)+
      '<image class="p5-day" href="'+asset(type+'-day')+'" x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" preserveAspectRatio="none"/>'+
      '<image class="p5-night" href="'+asset(type+'-night')+'" x="0" y="'+TOP+'" width="800" height="'+HEIGHT+'" preserveAspectRatio="none"/>'+
      (paper?'<g class="p5-wallpaper" opacity=".28" pointer-events="none"><path d="M402 -132L758 -58V207L402 137Z" fill="url(#wp)"/></g>':'');
  }
  // Room lighting uses the actual saved/rendered positions, not extra furniture.
  // Light pools belong to the background plane; they never intercept taps.
  function lighting(bot,room,positions,slotOf){
    const colors=bot?['#b3edff','#8cf6f0']:['#fff1c4','#ffd895'];
    const defs='<defs><clipPath id="p64-floor"><path d="M28 238L400 143 772 238 544 360H256Z"/></clipPath><radialGradient id="p64-window"><stop stop-color="'+colors[0]+'" stop-opacity=".30"/><stop offset="1" stop-color="'+colors[0]+'" stop-opacity="0"/></radialGradient><radialGradient id="p64-local"><stop stop-color="'+colors[1]+'" stop-opacity=".62"/><stop offset=".55" stop-color="'+colors[1]+'" stop-opacity=".20"/><stop offset="1" stop-color="'+colors[1]+'" stop-opacity="0"/></radialGradient></defs>';
    const pool=(x,y,rx,ry,cls)=>'<ellipse class="'+cls+'" cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="url(#'+(cls==='p64-window'?'p64-window':'p64-local')+')"/>';
    let lights=pool(bot?255:238,270,155,64,'p64-window');
    let dock=false;
    (room||[]).forEach((r,i)=>{
      const q=positions[i];if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))return;
      if(r.id==='lamp')lights+=pool(100+q.x,306+q.y,93,45,'p64-lamp');
      if(bot&&r.id==='spacepod'){dock=true;lights+=pool(640+q.x,304+q.y,88,32,'p64-dock');}
      if(bot&&(typeof slotOf==='function'?slotOf(r.id)==='bed':['basket','tent','beanbag','cabin'].includes(r.id)))dock=true;
    });
    if(bot&&!dock)lights+=pool(640,304,88,32,'p64-dock');
    return '<g class="p64-lighting" aria-hidden="true" pointer-events="none">'+defs+'<g clip-path="url(#p64-floor)">'+lights+'</g></g>';
  }
  function growth(p){
    // V9: real students grow by skills learned (server sends p.skills); demo pets keep the star thresholds.
    const sk=p.skills&&typeof p.skills==='object'?p.skills:null;
    const stages=sk?[0,3,8,16,28]:window.IOTPET.STAGES.map(s=>s[0]),n=clamp(Math.floor(Number(p.stage)||0),0,4);
    const value=Number(sk?sk.learned:p.xp),xp=Number.isFinite(value)?Math.max(0,value):0,bot=mechanical(p.species);
    const names=bot?['Parts','Prototype','Test model','Production','Ultimate']:['Baby','Junior','Young','Adult','IoT engineer'];
    return {stage:n,xp,unit:sk?'skill':'star',skills:sk,thresholds:stages,scales:[.86,.9,.9,.96,1],names:stages.map((_,i)=>L(window.IOTPET.stageName(p,i),names[i])),progress:n===4?100:clamp(Math.round((xp-stages[n])/(stages[n+1]-stages[n])*100),0,100),image:formAsset(species.includes(p.species)?p.species:'dog',n),images:stages.map((_,i)=>formAsset(species.includes(p.species)?p.species:'dog',i))};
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
  // The new pieces use the same muted palette, rim, underside and floor
  // perspective as the existing illustrated furniture. Existing IDs stay intact.
  function rugArt(id,bot){
    const colors=bot?['#91b5c9','#b4cbd9','#54758b']:['#96ac8f','#d5dcc0','#6f886a'];
    const [base,edge,ink]=colors, e=(rx,ry,fill,stroke='',extra='')=>'<ellipse rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" '+(stroke?'stroke="'+stroke+'" stroke-width="1.6"':'')+' '+extra+'/>';
    let g=e(125,35,'#574b58','','opacity=".13" transform="translate(0 4)"')+e(124,35,ink)+e(124,32,base)+e(115,27,edge,ink,'stroke-dasharray="2 4"');
    if(id==='rug_soccer')g+=e(111,25,'#7f9f76')+'<path d="M0 -25V25 M-96 -16h25v32h-25 M96 -16H71v32h25" stroke="#f9f6db" stroke-width="2" fill="none"/>'+e(22,14,'none','#f9f6db');
    else if(id==='rug_rainbow')g+=['#d89591','#e6b28a','#eed5a0','#9db99c','#91b6cb','#b2a0c4'].map((c,i)=>e(115-i*16,27-i*3.8,c)).join('');
    else if(id==='kolam'){g+=e(111,25,'#f7e6cb','#aa777a');for(let i=0;i<12;i++){let t=i*Math.PI/6;g+='<ellipse cx="'+(Math.cos(t)*80).toFixed(1)+'" cy="'+(Math.sin(t)*18).toFixed(1)+'" rx="13" ry="5" fill="'+['#b57990','#dca367','#9cac8a','#8cabc6'][i%4]+'" stroke="#fff4da" stroke-width="1"/>';}g+=e(25,9,'#dca367','#b57990')+e(10,4,'#f9e5ac');}
    else if(id==='b_rug_star')g+='<path d="M0 -24 20 -8 62 -7 31 4 44 21 0 11 -44 21 -31 4 -62 -7 -20 -8Z" fill="#f3d697" stroke="#ab885c" stroke-width="1.7"/>';
    else return '';
    return '<g class="p63-decor" transform="translate(400 323)">'+g+'</g>';
  }
  function cabinArt(){
    return '<g class="p63-decor" transform="translate(570 185)" stroke="#765b50" stroke-width="1.8" stroke-linejoin="round"><ellipse cx="70" cy="118" rx="75" ry="16" fill="#67514b" opacity=".12" stroke="none"/><path d="M6 61 95 49 138 66 138 113 48 123 6 105Z" fill="#be9478"/><path d="M6 61 48 77 48 123 6 105Z" fill="#a9836d"/><path d="M48 77 138 66V113L48 123Z" fill="#e9c3a0"/><path d="M51 87 135 77M51 99l84 -10M51 112l84 -10M10 76l34 13M10 89l34 13" fill="none" stroke="#b08a72"/><path d="M1 64 41 13 104 3 147 64 49 80Z" fill="#c58178"/><path d="M41 13 104 3 147 64 49 80 91 29Z" fill="#dba197"/><path d="M46 25 14 65M61 22l-32 47M107 13l30 47M94 30l-32 44" fill="none" stroke="#a66e69"/><path d="M73 120V97Q91 75 110 93V116Z" fill="#795a51"/><path d="M78 118V98Q91 83 104 94V117Z" fill="#594b4c"/><rect x="77" y="61" width="23" height="12" rx="3" fill="#f2dfb6"/><path d="M83 67h11" stroke="#bd8e69"/></g>';
  }
  function techBed(id){
    const c={basket:'#9bc7cb',beanbag:'#e3b18e',tent:'#b7afd5',cabin:'#98b9d2'}[id]||'#a4c5cf';
    const cover=id==='tent'||id==='cabin'?'<path d="M-57 -24V-81L0 -113 57 -81V-24L45 -28V-72L0 -96 -45 -72V-28Z" fill="'+c+'" stroke="#536178" stroke-width="2"/><path d="M-45 -73 0 -99 45 -73" stroke="#f0f4f4" stroke-width="3" fill="none"/>':'';
    return '<g class="p63-decor" transform="translate(640 304)" stroke="#526378" stroke-width="1.8" stroke-linejoin="round"><ellipse cy="2" rx="80" ry="14" fill="#514d61" opacity=".13" stroke="none"/><path d="M-76 -28 -50 -49H52L76 -28V-9L52 4H-52L-76 -9Z" fill="#78889c"/><path d="M-76 -28 -50 -49H52L76 -28 50 -14H-50Z" fill="'+c+'"/><path d="M-76 -28 -50 -14H50L76 -28V-9L50 4H-52L-76 -9Z" fill="#657b90"/><ellipse cy="-29" rx="48" ry="13" fill="#506779" stroke="#e5f4f2" stroke-width="3"/><ellipse cy="-30" rx="35" ry="8" fill="#8baab9" stroke="none"/>'+cover+'<path d="M-41 -5H41" stroke="#a9e6dd" stroke-width="4" stroke-linecap="round"/><path d="M-62 -16l9 3M62 -16l-9 3" stroke="#f7e9d3" stroke-width="2"/></g>';
  }
  const palette={'#E53935':'#c87f75','#EF5350':'#d48d81','#F9A825':'#c6a06c','#FFD54F':'#efd69c','#43A047':'#849f79','#66BB6A':'#9db78a','#1E88E5':'#7da8c4','#1565C0':'#5c83a5','#FB8C00':'#d99d67','#8D6E63':'#997c68','#A1887F':'#b79a86','#5D4037':'#695247','#B0BEC5':'#a7b3bb','#212121':'#514853'};
  function coordinated(svg,bot){
    const recolored=svg.replace(/#[0-9a-f]{6}/gi,c=>palette[c.toUpperCase()]||c);
    return legacyDecoration(recolored,'','wall',bot);
  }
  // Material finish for the remaining original art. Keep silhouettes, colors,
  // animation classes and existing geometry; use a unique gradient namespace.
  let materialSerial=0;
  function materialize(svg){
    if(!svg)return '';
    const prefix='v843m'+(++materialSerial)+'-',defs=[],colors=new Map();
    const tone=(c,t)=>'#'+[1,3,5].map(i=>{const v=parseInt(c.slice(i,i+2),16);return Math.round(t>0?v+(255-v)*t:v*(1+t)).toString(16).padStart(2,'0');}).join('');
    const body=svg.replace(/<(path|rect|circle|ellipse|polygon|g)\b[^>]*>/g,tag=>{
      if(/\bopacity=|fill-opacity=|class="ip-(?:ant|flame)/.test(tag))return tag;
      return tag.replace(/\bfill="(#[0-9a-f]{6}|#fff|#333)"/gi,(_,c)=>{
        if(c.length===4)c='#'+c.slice(1).split('').map(x=>x+x).join('');
        c=c.toLowerCase();
        if(!colors.has(c)){const id=prefix+colors.size;colors.set(c,id);defs.push('<linearGradient id="'+id+'" x1="0" y1="0" x2=".75" y2="1"><stop stop-color="'+tone(c,.25)+'"/><stop offset=".47" stop-color="'+c+'"/><stop offset="1" stop-color="'+tone(c,-.23)+'"/></linearGradient>');}
        return 'fill="url(#'+colors.get(c)+')"';
      });
    });
    return (defs.length?'<defs>'+defs.join('')+'</defs>':'')+body;
  }
  const equipmentSprites={
    helmet:[48,4,104,62],cap:[48,9,104,59],siren:[77,19,46,40],radar:[72,0,56,59],
    toolbelt:[44,123,112,60],jetpack:[38,102,124,74],plasma:[38,102,124,74],
    solar:[12,100,176,61],arm:[126,76,72,76]
  };
  // V8.4.4: individually designed transparent dimensional sprites. Coordinates
  // are in the original accessory coordinate space, so no item state changes.
  const v844Wear={
    party:[70,-4,60,70],flower:[116,35,38,38],crown:[65,11,70,54],chef:[62,1,76,64],
    santa:[51,-8,99,75],pirate:[48,3,104,64],wizard:[52,-32,96,99],
    grad:[50,7,100,62],goldgrad:[50,7,100,62],lion:[47,-7,106,75],
    antlers:[46,-16,108,82],headlamp:[54,46,92,29],vfin:[57,7,86,58],cannon:[67,23,78,37],
    bow:[68,128,64,31],scarf:[58,124,84,56],tie:[77,125,46,55],
    chip:[62,127,76,44],pearls:[62,130,76,25],medal:[72,123,56,51],mentor:[65,126,70,48],
    garland:[61,126,78,33],ledbar:[62,128,76,30],gear:[75,135,50,34],core:[76,132,48,39],
    b_diamond:[69,125,62,55],bell:[63,128,74,46],
    mustache:[66,105,68,25],eyepatch:[58,77,90,40],armor:[60,105,80,37],
    cape:[48,116,104,83],wings:[12,99,176,76],jetwing:[2,116,196,64],
    b_flame:[14,65,172,120],rainbow:[6,94,188,81]
  };
  const v844Toys={balloon:[-15,-59,30,59],duck:[-21,-32,42,32],arduino:[-25,-29,50,29],
    trophy:[-18,-37,36,37],angpow:[-16,-39,32,39],ketupat:[-19,-34,38,34],
    wau:[-21,-56,42,56],diya:[-19,-33,38,33],gift:[-20,-35,40,35],wrench:[-22,-32,44,32],
    screwdriver:[-19,-37,38,37],remote:[-21,-32,42,32],sat:[-30,-36,60,36],ball:[-15,-29,30,29],
    yarn:[-21,-30,42,30],b_sword:[-24,-52,48,52],bone:[-21,-23,42,23]};
  function sprite844(id,box,fallback='',cls=''){
    const [x,y,w,h]=box;
    // The fallback lives in the preceding sibling; no network or third party dependency.
    return '<g class="v844-sprite '+cls+'"><g style="display:none">'+fallback+'</g><image href="'+base+'v844/'+id+'.svg" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="none" onerror="this.style.display=&quot;none&quot;;this.previousElementSibling.style.display=&quot;inline&quot;"/></g>';
  }
  function starLens(x,w,h){
    const points=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,r=i%2?.47:1;return (x+Math.cos(a)*w*r).toFixed(2)+','+(Math.sin(a)*h*r).toFixed(2);}).join(' ');
    return '<polygon points="'+points+'" fill="#e8a7c4" fill-opacity=".3" stroke="#875776" stroke-width="3" stroke-linejoin="round"/><path d="M'+(x-w*.55)+' '+(-h*.32)+' l'+(w*.3)+' '+(-h*.20)+'" stroke="#ffeef4" stroke-width="1.8" stroke-linecap="round"/>';
  }
  function dynamicFace(item,gap,far=.78){
    const r=clamp(gap*.32,7,14),f=r*far;
    if(item==='stars')return '<path d="M'+r+' 0 Q'+gap/2+' -3 '+(gap-f)+' 0" fill="none" stroke="#aa6a91" stroke-width="3"/>'+starLens(0,r*1.32,r*1.35)+starLens(gap,f*1.32,r*1.25);
    if(item==='mono')return '<g transform="translate('+gap+' 0)"><circle r="'+(r*1.1)+'" fill="#566275" stroke="#3f495c" stroke-width="2"/><circle r="'+(r*.83)+'" fill="#d47983" fill-opacity=".35" stroke="#efa9b3" stroke-width="2"/><path d="M0 -'+r*.57+' V'+r*.57+' M-'+r*.57+' 0 H'+r*.57+'" stroke="#f6c8c7" stroke-width="1.2"/><circle cx="'+r*.9+'" cy="'+(-r*.6)+'" r="2" fill="#a8e4e1"/><path d="M'+r+' 0 l'+r*.78+' -'+r*.45+'" stroke="#788a99" stroke-width="3"/></g>';
    if(item==='laser')return '<g><circle r="'+r*.56+'" fill="#904a58" stroke="#f0a6ac" stroke-width="1.7"/><circle r="'+r*.32+'" fill="#fff4df"/><circle cx="'+gap+'" r="'+r*.50+'" fill="#904a58" stroke="#f0a6ac" stroke-width="1.7"/><circle cx="'+gap+'" r="'+r*.30+'" fill="#fff4df"/><path class="ip-flame" d="M'+gap+' 0 L'+(gap+r*5)+' '+(-r*.54)+' V'+r*.54+' Z" fill="#f76a83" opacity=".36"/></g>';
    return lensArt(item,gap,far);
  }
  const v844Lens=['glasses','visor','shades','stars','mono','laser'];
  function lensArt(item,gap,farRatio=.78){
    const n=v=>+v.toFixed(2),r=clamp(gap*.32,7,14),far=r*farRatio,h=r*.85;
    const rim=item==='visor'?'#577f87':item==='shades'?'#414354':'#695d5d';
    const light=item==='visor'?'#bce9e4':item==='shades'?'#9ca8bf':'#d5c8b7';
    const fill=item==='visor'?'#75c9d5':item==='shades'?'#39425b':'#b8e9ec';
    const alpha=item==='shades'?'.65':item==='visor'?'.25':'.10';
    const thick=item==='visor'?3.6:item==='shades'?3.3:2.5;
    const lens=(x,w,hh)=>'<g transform="translate('+n(x)+' 0)"><ellipse rx="'+n(w)+'" ry="'+n(hh)+'" fill="'+fill+'" fill-opacity="'+alpha+'" stroke="'+rim+'" stroke-width="'+thick+'"/><path d="M'+n(-w*.72)+' '+n(-hh*.48)+' Q0 '+n(-hh*.99)+' '+n(w*.65)+' '+n(-hh*.55)+'" fill="none" stroke="'+light+'" stroke-width="1.5" stroke-linecap="round"/><path d="M'+n(-w*.45)+' '+n(-hh*.4)+' l'+n(w*.35)+' '+n(-hh*.27)+'" fill="none" stroke="#fff" opacity=".66" stroke-width="1.2" stroke-linecap="round"/></g>';
    return '<g stroke-linecap="round"><path d="M'+n(-r)+' -1 l-5 -3 M'+n(r)+' 0 Q'+n(gap/2)+' -4 '+n(gap-far)+' 0 M'+n(gap+far)+' -1 l4 -2" stroke="'+rim+'" fill="none" stroke-width="'+thick+'"/>'+lens(0,r,h)+lens(gap,far,h*.91)+'</g>';
  }
  function equipmentArt(slot,id,factory){
    if(!id||!factory)return '';
    const raw=factory(slot,id);if(!raw)return '';
    if(slot==='face'&&v844Lens.includes(id))return '<g transform="translate(82 99)">'+dynamicFace(id,36)+'</g>';
    let fallback=materialize(coordinated(raw,false));
    if(id==='helmet'||id==='cap')fallback=fallback.replace(/<text\b[^>]*>.*?<\/text>/g,'');
    if(Object.hasOwn(v844Wear,id))return sprite844(id,v844Wear[id],fallback,slot==='back'&&['wings','rainbow','jetwing','b_flame'].includes(id)?'ip-wing':'');
    const box=equipmentSprites[id];if(!box)return fallback;
    const [x,y,w,h]=box;
    const thrust=['jetpack','plasma'].includes(id)?'<g class="ip-flame" opacity=".82"><path d="M62 170 Q72 194 81 170 M118 170 Q128 194 137 170" fill="'+(id==='plasma'?'#bda3df':'#8ad9db')+'"/><path d="M68 172 L73 181 77 172 M124 172 L129 181 133 172" fill="#e9ffff"/></g>':'';

    // SVG raster is the same in shop, try-on, evolution and room. If it cannot
    // load, the original silhouette remains available as a local fallback.
    return '<g class="v843-equipment"><g style="display:none">'+fallback+'</g>'+thrust+'<image href="'+base+'equipment/'+id+'.webp" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMax meet" onerror="this.style.display=&quot;none&quot;;this.parentNode.firstElementChild.style.display=&quot;inline&quot;"/></g>';
  }
  const v844Wall={painting:[326,31,148,116],cork:[320,38,160,112],poster:[340,30,120,150],
    neon:[308,62,184,72],cert:[340,36,120,92],b_calendar:[340,36,120,98],b_photo:[332,36,136,116]};
  const v844Floor={mandarin:[52,186,136,120],pelita:[48,190,144,116],xmastree:[52,143,136,163],b_podium:[56,155,128,151]};
  const v844Rug=['rug_soccer','rug_rainbow','kolam','b_rug_star'];
  function wall844(id,raw){
    const wall=body=>'<g class="p6-wall-art p63-decor" transform="matrix(.62 .135 0 .78 292 -104)">'+body+'</g>';
    if(id==='clock'){
      const now=new Date(),hh=(now.getHours()%12+now.getMinutes()/60)*30,mm=now.getMinutes()*6,ss=now.getSeconds()*6;
      return wall(sprite844('clock',[354,54,92,92],raw)+'<g transform="translate(400 100)" stroke-linecap="round"><path d="M0 3 V-19" stroke="#51495d" stroke-width="5" transform="rotate('+hh+')"/><path d="M0 3 V-30" stroke="#746078" stroke-width="3" transform="rotate('+mm+')"/><path d="M0 6 V-31" stroke="#c8787a" stroke-width="1.5"><animateTransform attributeName="transform" type="rotate" from="'+ss+'" to="'+(ss+360)+'" dur="60s" repeatCount="indefinite"/></path><circle r="3.8" fill="#bd7a70"/></g>');
    }
    if(id==='lantern'||id==='ketupat_hang'){
      const coords=id==='lantern'?[[345,42],[455,42]]:[[340,40],[400,70],[460,50]];
      return wall(coords.map(([x,y],i)=>'<g transform="translate('+x+' 0)"><g><animateTransform attributeName="transform" type="rotate" values="-4;4;-4" dur="3.5s" begin="'+(-i)+ 's" repeatCount="indefinite"/><path d="M0 0 V'+y+'" stroke="#8f765b" stroke-width="2"/>'+sprite844(id==='lantern'?'lantern':'ketupat',id==='lantern'?[-33,y-4,66,85]:[-23,y,46,46])+'</g></g>').join(''));
    }
    if(id==='fairy'){
      const pts=[[268,33],[298,44],[328,48],[358,43],[388,34],[418,35],[448,45],[478,48],[508,42],[536,31]];
      return wall('<path d="M250 24 Q325 70 400 30 Q475 70 550 24" stroke="#658274" stroke-width="3" fill="none"/>'+pts.map(([x,y],i)=>'<g class="rm-blink" style="animation-delay:'+(-i*.37)+'s">'+sprite844('fairy_bulb',[x-10,y-3,20,23])+'</g>').join(''));
    }
    return Object.hasOwn(v844Wall,id)?wall(sprite844(id,v844Wall[id],raw,id==='neon'&&raw.includes('rm-neon')?'v844-glow':'')):null;
  }
  function decoration(svg,id,slot,bot){
    let d=art[id];
    if(slot==='wall'){const special=wall844(id,svg);if(special)return special;}
    if(slot==='furn'&&Object.hasOwn(v844Floor,id))return sprite844(id,v844Floor[id],svg);
    if(slot==='rug'&&v844Rug.includes(id))return sprite844(id,[275,286,250,73],rugArt(id,bot));
    if(slot==='bed'&&bot&&['basket','beanbag','tent','cabin'].includes(id))return sprite844('tech_'+id,[560,174,160,130],techBed(id),'p63-decor');
    if(slot==='bed'&&id==='cabin')return sprite844(id,[565,173,150,131],cabinArt(),'p63-decor');
    if(!id&&slot==='bed')d=[bot?'dock':'bed',bot?640:210,304,145,127];
    else if(!id&&slot==='rug')return '';
    else if(slot==='bed'&&bot&&id!=='spacepod')return materialize(techBed(id));
    else if(slot==='bed'&&id==='cabin')return materialize(cabinArt());
    if(slot==='wall')return '<g class="p6-wall-art p63-decor" transform="matrix(.62 .135 0 .78 292 -104)">'+materialize(coordinated(svg,bot))+'</g>';
    if(slot==='rug'&&!d)return materialize(rugArt(id,bot))||'<g class="p63-decor" transform="translate(400 345) scale(.53 .7) translate(-400 -345)">'+materialize(coordinated(svg,bot))+'</g>';
    if(d){const [img,x,y,w,h]=d;return '<image class="p5-furniture" href="'+asset(img)+'" x="'+(x-w/2)+'" y="'+(y-h)+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMax meet"/>';}
    return '<g class="p5-legacy-decor p63-decor">'+materialize(coordinated(svg,bot))+'</g>';
  }
  // Shop uses the actual renderer and crops to the item's native scene box;
  // no independent emoji substitute for known equipment or decorations.
  // V9: what the pet says when the student teaches it (daily 3, class quiz, code detective, wiring).
  // Several lines per situation, animal and bot voices; the pick is seeded so a redraw never changes the line.
  const SAY={
    pet:{
      ask_new:['主人，教我「{t}」！','「{t}」是什么？我想学！','主人主人，今天教我「{t}」好不好？','我还不会「{t}」……你教我嘛～'],
      ask_soon:['主人，「{t}」我快忘了……','咦，「{t}」是怎样来着？我有点记不清了','「{t}」在我脑袋里变模糊了……帮我复习一下？','主人，「{t}」我好像要忘了，再说一次？'],
      ask_gone:['主人，「{t}」我忘光了……再教我一次！','「{t}」？完全想不起来了……呜','我把「{t}」忘得一干二净了，救命～','糟糕，「{t}」从我脑袋里溜走了！'],
      ask_retry:['上次这题我学歪了，再教我一次？（「{t}」）','这题我上次搞错了……这次一定要学对！（「{t}」）','「{t}」这题我上次答错，再考我一次！'],
      ask_quiz:['考考你「{t}」～','来！「{t}」的题目，看你记不记得','「{t}」这题，主人会吗？','我出一题「{t}」考你！'],
      learned:['学会了「{t}」！明天再问你','哇！原来「{t}」是这样！我记住了','「{t}」我懂了！谢谢主人～','新技能「{t}」到手！明天再考我'],
      up:['记得更牢了！过几天再复习','嘿嘿，「{t}」我还记得！','「{t}」又刻深一点了～','复习完毕，「{t}」稳了！'],
      early:['嗯嗯，我还记得～','这个我会！','「{t}」？简单啦～'],
      reset:['啊……我学歪了，明天再问你','原来是这样……我刚才记错了','呜，「{t}」我搞混了，明天再教我一次','我把「{t}」学错了……明天要再复习'],
      none:['我还是不懂，下次再教我','嗯……「{t}」好难，下次再试试','「{t}」我还没学会，主人下次再教我'],
      same:['今天已经教过这个了～','这个我们今天练过了！'],
      summary:['今天{s}！谢谢主人～','{s}，我变聪明了！','今天{s}，明天再来教我哦～'],
      daily_intro:['主人，今天教我 {t}！','今天要教我：{t}，主人加油～','主人主人！今天我们学 {t}，好不好？'],
      det_ask:['主人，我写了这段代码，可是跑不动……帮我找找哪里错了？','呜，我的代码坏掉了……你能找到 bug 吗？','我照着写了，可是结果不对……是哪一行错了？'],
      wire_ask:['主人，我接的线不会亮……帮我看看哪里接错了？','我把线接好了，可是不会动……是不是接错脚了？','这个电路我接不起来……你帮我接对好不好？'],
      done_learned:['原来是这里错了！我学会了「{t}」！','哇，修好了！「{t}」我懂了～','谢谢主人！我学会「{t}」了！'],
      done_up:['修好了！「{t}」记得更牢了','对对对，就是这样！「{t}」我又复习了一次','搞定！「{t}」稳了～'],
      done_other:['修好了！谢谢主人～','哇，你好厉害！','原来是这样，我记住了！']
    },
    bot:{
      ask_new:['主人，请上传「{t}」的资料。','检测到新模组「{t}」……等待主人教学。','「{t}」：未安装。请主人教我。','系统提示：尚未学会「{t}」。'],
      ask_soon:['⚠️「{t}」记忆讯号变弱……请复习。','「{t}」资料快过期了，请主人更新。','警告：「{t}」记忆完整度下降。','主人，「{t}」的资料有点模糊了……'],
      ask_gone:['⚠️ 检测到「{t}」记忆损坏……请主人重新输入！','错误 404：「{t}」找不到了。','「{t}」资料已遗失，请重新教学。','系统还原失败：「{t}」需要重新安装。'],
      ask_retry:['上次「{t}」运算出错，请重新测试。','错误纪录：「{t}」。请主人再教一次。','「{t}」上次输出不正确，重新校正中……'],
      ask_quiz:['随机测试：「{t}」。','执行「{t}」检测程序……','主人，来跑一次「{t}」测试？','「{t}」自我检测开始！'],
      learned:['「{t}」安装完成！明天再检测','新模组「{t}」上线！','下载成功：「{t}」。谢谢主人！','「{t}」写入记忆体完成～'],
      up:['「{t}」记忆强化完成！','资料校验通过：「{t}」。','「{t}」备份成功，过几天再检测','记忆体升级：「{t}」更稳定了'],
      early:['「{t}」状态良好～','检测正常！','这个我会，系统一切正常'],
      reset:['错误！「{t}」需要重新校正，明天再测试','运算出错……「{t}」资料被覆盖了','「{t}」读取失败，明天重新安装','呜，「{t}」写错位置了……明天再教我'],
      none:['「{t}」尚未安装，下次再试','学习失败：「{t}」。请主人下次再教','「{t}」资料不足，等待下次教学'],
      same:['今天已经校正过这个了～','「{t}」今天已经测试过了'],
      summary:['今日更新：{s}！','{s}，系统升级中～','任务报告：{s}。谢谢主人！'],
      daily_intro:['今日学习任务：{t}。请主人开始教学！','系统待更新：{t}。主人，开始吧！','检测到新的学习项目：{t}。'],
      det_ask:['主人，我的程序出错了……帮我找出 bug！','编译通过，但是动作不对……是哪一行出问题？','我执行这段代码会当机……请主人除错！'],
      wire_ask:['主人，我的电路没有反应……帮我检查接线！','检测到接线异常……请主人修正。','供电正常，但是模组没动作……是不是接错脚了？'],
      done_learned:['除错完成！新模组「{t}」安装成功！','修复成功！「{t}」写入记忆体～','谢谢主人！「{t}」已上线'],
      done_up:['修复成功！「{t}」记忆强化完成','对！「{t}」资料再次校验通过','搞定，「{t}」更稳定了'],
      done_other:['修复成功！谢谢主人～','系统恢复正常！','错误已排除，主人好厉害！']
    }
  };
  function say(key,o){
    o=o||{};const voice=SAY[o.bot?'bot':'pet'],list=voice[key]||SAY.pet[key]||[''];
    let h=0;const s=String(o.seed||key);for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;
    return list[h%list.length].replace(/\{t\}/g,o.topic||'').replace(/\{s\}/g,o.sum||'');
  }
  function askHTML(pet,text,pose){
    const st=pet?clamp(Number(pet.stage)||0,0,4):0,still=pet&&species.includes(pet.species)?formAsset(pet.species,st):'';
    const src=still&&pose?(poseSrc(pet.species,st,pose)||still):still;
    const img=still?'<img class="v9-ask-pet'+(pose?' v91-pose':'')+'" alt="" data-pose="'+(pose||'idle')+'" src="'+src+'"'+(src!==still?' onerror="this.onerror=null;this.src=\''+still+'\'"':'')+'>':'<span class="v9-ask-pet v9-ask-emoji" aria-hidden="true">🐾</span>';
    return '<div class="v9-ask">'+(still?'<span class="v93-wrap">'+img+gearSVG(pet,pose||'idle')+'</span>':img)+'<div class="v9-bub">'+String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</div></div>';
  }
  function shopPreview(it,bot,svg,paper){
    const slot=it.slot, id=it.id;
    let body='', box='';
    if(slot==='food'){
      const name=String(it.nm||'')+' '+String(it.ic||'')+' '+String(id||'');
      const type=bot?(/油|oil|润滑/i.test(name)?'oil':/芯片|chip|零件|parts/i.test(name)?'chip':/充电宝|power.?bank|power.?pack/i.test(name)?'power':'battery'):
        /罐头|canned|can food/i.test(name)?'can':/牛奶|milk|🥛/i.test(name)?'milk':/肉|鸡腿|meat|chicken|🍖|🍗/i.test(name)?'meat':/苹果|apple|🍎/i.test(name)?'apple':/鱼|fish|🐟/i.test(name)?'fish':/萝卜|carrot|🥕/i.test(name)?'carrot':/饼|cookie|biscuit|🍪|零食/i.test(name)?'biscuit':'kibble';
      body=sprite844('food_'+type,[10,6,80,88]);box='0 0 100 100';
    }
    else if(slot==='toy'){body=floorToy(id,bot);box='-42 -64 84 75';}
    else if(['hat','face','neck','back'].includes(slot)){
      const f=window.IOTPET.accessory;body=equipmentArt(slot,id,f);
      box={hat:'30 -35 150 120',face:'45 63 160 86',neck:'40 119 120 78',back:'0 65 200 135',toy:'115 100 85 101'}[slot];
    }else if(slot==='paper'){body='<defs>'+(paper||'').replace('id="wp"','id="p63-shop-wp-'+id.replace(/[^a-z0-9_]/gi,'')+'"')+'</defs><rect width="120" height="75" rx="8" fill="url(#p63-shop-wp-'+id.replace(/[^a-z0-9_]/gi,'')+')"/>';box='0 0 120 75';}
    else if(['wall','furn','bed','rug'].includes(slot)){
      body=decoration(svg,id,slot,bot);
      box={wall:'440 -90 210 225',furn:'12 125 216 200',bed:'548 140 184 180',rug:'250 230 300 150'}[slot];
    }
    if(!body||!box||(slot==='wall'&&!svg)||(slot==='furn'&&!art[id]&&!svg)||(slot==='rug'&&!art[id]&&!svg&&!rugArt(id,bot)))return '';
    return '<span aria-hidden="true" class="p63-shop-art'+(bot?' p63-tech':'')+'"><svg viewBox="'+box+'" preserveAspectRatio="xMidYMid meet">'+body+'</svg></span>';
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
  // Anchor coordinates are measured in a 132px reference square for each
  // illustrated pose (head crown, eye line, collar, back, accessory scale).
  // Static images and 192px animation atlas share the same bottom-centred box.
  const wearAnchors={
    dog:[[77,15,82,38,77,70,50,94,.94],[84,41,91,57,79,81,44,93,.82],[84,39,91,56,79,80,48,94,.82],[86,40,93,55,81,79,46,92,.82],[86,40,92,58,81,81,48,95,.82],[78,31,78,52,76,69,63,83,.85],[78,33,78,54,75,70,62,84,.85],[84,78,88,101,73,114,40,103,.85],[72,35,83,56,72,80,53,97,.86]],
    cat:[[78,22,83,43,85,76,54,105,.88],[83,34,94,59,86,82,49,100,.79],[84,34,94,57,86,81,48,100,.79],[84,34,94,58,86,81,48,100,.79],[85,35,95,59,86,82,48,100,.79],[78,31,78,54,79,66,60,86,.82],[78,31,78,54,79,66,62,86,.82],[83,64,94,102,77,113,45,97,.78],[77,47,89,65,82,86,48,101,.83]],
    rabbit:[[78,22,87,42,82,84,54,106,.84],[84,38,94,54,83,92,46,107,.8],[84,38,94,54,83,92,51,107,.8],[84,38,94,54,83,92,46,107,.8],[84,38,94,54,83,92,51,107,.8],[80,32,80,53,78,84,62,100,.8],[80,32,80,53,78,84,62,100,.8],[76,77,86,108,78,119,40,110,.82],[74,32,84,49,76,86,55,100,.86]],
    robot:[[61,12,73,36,72,72,59,96,1.02],[62,18,74,37,73,75,66,94,.96],[62,18,74,37,73,75,66,94,.96],[62,18,74,37,73,75,66,94,.96],[62,18,74,37,73,75,66,94,.96],[66,18,66,44,67,69,65,92,.96],[66,18,66,44,67,69,65,92,.96],[63,39,78,67,67,94,58,108,.88],[62,16,73,36,72,74,65,96,.96]],
    mechdog:[[66,16,83,38,77,74,42,85,.95],[80,36,91,54,77,82,43,91,.8],[80,36,91,54,77,82,43,91,.8],[80,36,91,54,77,82,43,91,.8],[80,36,91,54,77,82,43,91,.8],[71,31,71,54,72,73,54,91,.84],[71,31,71,54,72,73,54,91,.84],[82,73,92,104,75,116,43,103,.8],[72,39,85,54,75,80,43,93,.84]],
    tank:[[67,25,80,51,70,76,47,92,.93],[71,34,83,55,71,77,47,94,.87],[71,34,83,55,71,77,47,94,.87],[71,34,83,55,71,77,47,94,.87],[71,34,83,55,71,77,47,94,.87],[65,35,65,58,65,79,67,96,.87],[65,35,65,58,65,79,67,96,.87],[72,34,82,60,72,80,51,95,.87],[71,34,83,55,71,77,47,94,.87]],
    drone:[[67,70,68,98,66,112,63,103,.72],[70,73,76,99,70,114,61,104,.7],[70,73,76,99,70,114,61,104,.7],[70,73,76,99,70,114,61,104,.7],[70,73,76,99,70,114,61,104,.7],[67,72,67,96,67,112,66,102,.7],[67,72,67,96,67,112,66,102,.7],[68,76,76,106,70,119,64,108,.7],[70,73,76,99,70,114,61,104,.7]],
    mecha:[[65,21,66,37,65,70,61,91,.76],[66,29,77,46,69,79,64,96,.72],[66,29,77,46,69,79,64,96,.72],[66,29,77,46,69,79,64,96,.72],[66,29,77,46,69,79,64,96,.72],[66,31,66,54,67,76,65,96,.72],[66,31,66,54,67,76,65,96,.72],[64,47,76,70,69,101,58,111,.72],[65,25,74,44,67,78,62,96,.72]]
  };
  // Pixel measurements from the actual 192px art, not a shared head centre.
  // Each pair is [near eye x,y, far eye x,y], in idle, walk0–3, sleep, react order.
  // Rear poses intentionally have no face decoration.
  const eyePairs={
    dog:[[99,54,142,47],[120,85,149,75],[115,81,147,74],[113,80,146,70],[117,87,149,77],[114,151,152,156],[99,79,129,64]],
    cat:[[104,65,147,56],[117,85,150,77],[116,85,150,79],[120,84,152,78],[118,89,151,81],[111,136,162,151],[103,92,134,88]],
    rabbit:[[102,63,143,51],[115,74,148,65],[112,76,147,65],[109,77,141,64],[113,76,149,65],[101,144,142,153],[84,69,121,54]],
    robot:[[82,51,124,41],[96,57,131,48],[102,61,137,50],[101,61,137,51],[102,62,136,53],[93,100,130,91],[82,52,120,44]],
    mechdog:[[109,55,147,43],[112,88,144,76],[114,86,146,73],[110,85,145,74],[111,80,145,68],[118,152,151,153],[108,90,144,75]],
    tank:[[108,77,143,68],[107,82,139,74],[105,84,135,74],[100,85,135,75],[107,81,140,74],[103,102,138,95],[91,78,123,66]],
    drone:[[83,141,110,143],[102,143,126,138],[105,146,125,140],[105,145,128,138],[106,148,128,140],[103,156,127,158],[97,143,116,136]],
    mecha:[[70,56,96,53],[113,71,132,70],[115,70,134,67],[111,68,133,67],[115,68,134,67],[96,115,118,115],[94,61,114,57]]
  };
  // V6.5: one geometry contract for the derived art and every accessory.
  // Stage 2 is the approved original reference. Other stages reshape the
  // relative head/body proportions; the motion sequence itself is unchanged.
  const formStage=p=>p&&p.stage!=null&&Number.isInteger(Number(p.stage))?clamp(Number(p.stage),0,4):2;
  const formAsset=(id,stage)=>base+'evolution/s'+clamp(Math.floor(Number(stage)||0),0,4)+'/'+id+'.webp';
  function anchorRow(id,frame,rig=false,away=false){
    let a=(wearAnchors[id]||wearAnchors.dog)[clamp(frame+1,0,8)];
    if(rig)a=id==='robot'?(away?[66,10,68,42,68,72,68,94,.96]:[63,10,71,36,73,72,68,94,.96]):(away?[67,23,67,47,68,72,68,94,.76]:[71,23,76,43,68,72,68,94,.76]);
    return a;
  }
  function evolutionGeometry(id,stage,frame=-1,rig=false,away=false){
    stage=clamp(Math.floor(Number(stage)||0),0,4);
    const a=anchorRow(id,frame,rig,away),bot=['robot','mechdog','tank','drone','mecha'].includes(id);
    const split=clamp(a[5]*192/132,65,166);
    // Biped rig keeps a common affine coordinate space (including its screen).
    // Organic characters have a smooth two-part head/torso profile.
    const sx=bot?[.86,.94,1,.98,1][stage]:1,sy=bot?[.88,.95,1,1,1][stage]:1;
    const neck=bot?split:split+Math.min(192-split,split*.38)*[.45,.22,0,-.29,-.46][stage];
    const widths=bot?[sx,sx]:[[1,.64],[1,.82],[1,1],[.86,1.01],[.78,1.03]][stage];
    const k=y=>bot?sx:widths[0]+(widths[1]-widths[0])*clamp((y-split+22)/44,0,1);
    function map(x,y){return {x:96+(x-96)*k(y),y:bot?192+(y-192)*sy:y<=split?y*neck/split:neck+(y-split)*(192-neck)/(192-split)};}
    function inverse(x,y){let oy=bot?192+(y-192)/sy:y<=neck?y*split/neck:split+(y-neck)*(192-split)/(192-neck);return {x:96+(x-96)/k(oy),y:oy};}
    return {map,inverse,sx,sy,head:widths[0],body:widths[1],split,neck};
  }
  const formPalettes={
    robot:['#c3b5a7','#a1c2c5','#f8e7d8','#9dbed4','#e0c185'],
    mechdog:['#c7b3a1','#b1c7b8','#e8d3bf','#97b8cd','#d1ba82'],
    tank:['#b7afa0','#b6c39c','#e4d6c5','#96b6ad','#c4b183'],
    drone:['#c4b8bb','#c1d6dc','#eee1d8','#a6c3df','#d8c4a2'],
    mecha:['#b8b2c3','#b1b9dd','#eadce9','#a69bd8','#d8c3a1']
  };
  function evolutionDetail(id,stage,frame=-1,rig=false,away=false){
    if(stage<3||!formPalettes[id])return '';
    const a=anchorRow(id,frame,rig,away),sleep=frame===6,back=away||frame===4||frame===5;
    // Integrated side plating; deliberately below face/hat anchors.
    const xy=rig?[99,118]:[a[6]*192/132,a[7]*192/132-8];
    const x=xy[0],y=xy[1],size=id==='drone'?.67:id==='tank'?1:.82;
    const panel=stage===4?'#d9bd7d':'#91b9c9',shadow=stage===4?'#7d6651':'#516d83',ink='#565064';
    const core=sleep?'#69737d':stage===4?'#fff2b0':'#b9f8ee';
    return '<g class="p65-integrated" transform="translate('+x+' '+y+') scale('+size+')">'+
      (stage===4?'<path d="M-20 -13L-27 -3 -24 13 -12 17 -4 8 -8 -9Z" fill="'+shadow+'" stroke="'+ink+'" stroke-width="1.6"/>':'')+
      '<path d="M-13 -16L8 -18 18 -9 17 9 5 17 -13 11 -19 0Z" fill="'+panel+'" stroke="'+ink+'" stroke-width="1.7" stroke-linejoin="round"/><path d="M-12 -12L7 -14 13 -8" fill="none" stroke="#fff3da" stroke-width="2" stroke-linecap="round"/>'+
      (stage===4?'<path d="M-8 -5L1 -10 10 -5 10 5 1 10 -8 5Z" fill="'+shadow+'" stroke="'+ink+'" stroke-width="1.2"/><path d="M-4 -3L1 -6 6 -3 6 3 1 6 -4 3Z" fill="'+core+'"/>':'<path d="M-9 -4L9 -7M-8 2L10 -1M-6 8L8 5" stroke="'+core+'" stroke-width="2" stroke-linecap="round"/>')+
      (back?'<circle cx="-12" cy="8" r="2" fill="'+ink+'"/>':'')+'</g>';
  }
  function faceFit(id,frame,rig=false,stage=2){
    if(frame===4||frame===5)return null;
    const row=eyePairs[id]||eyePairs.dog;
    const a=(rig?row[1]:row[frame===6?5:frame===7?6:clamp(frame+1,0,4)]).slice();
    if(rig){const dy=id==='mecha'?10:2;a[1]+=dy;a[3]+=dy;}
    const g=evolutionGeometry(id,stage,frame,rig);return [g.map(a[0],a[1]),g.map(a[2],a[3])].flatMap(v=>[+v.x.toFixed(2),+v.y.toFixed(2)]);
  }
  function fittedFace(id,frame,rig,item,factory,stage){
    const a=faceFit(id,frame,rig,stage);if(!a||!item||(frame===6&&mechanical(id)&&item==='laser'))return '';
    const [x1,y1,x2,y2]=a,dx=x2-x1,dy=y2-y1,gap=Math.hypot(dx,dy),angle=Math.atan2(dy,dx)*180/Math.PI;
    const n=v=>Number(v.toFixed(2)),s=gap/36,q=mechanical(id)?Math.min(1.12,s):Math.min(1,s);
    const head='data-wear-slot="face" data-eye-pair="'+a.join(',')+'"';
    if(v844Lens.includes(item)){
      const far=id==='drone'||(id==='mecha'&&frame===-1)?.92:.78;
      return '<g '+head+' transform="translate('+n(x1)+' '+n(y1)+') rotate('+n(angle)+')">'+dynamicFace(item,gap,far)+'</g>';
    }
    let g=equipmentArt('face',item,factory);if(!g)return '';
    const fa=((WEARFIX.faceSp||{})[id]||{})[item]||WEARFIX.face[item]||[0,0,1],qq=fa[3]?s:q;
    return '<g '+head+' transform="translate('+n((x1+x2)/2)+' '+n((y1+y2)/2)+') rotate('+n(angle)+') scale('+n((item==='visor'?s*.91:s)*fa[2])+' '+n(qq*fa[2])+') translate('+(-100+fa[0])+' '+(-99+fa[1])+')">'+g+'</g>';
  }
  // The toy/robot tool is an independent floor prop, never part of the actor.
  function floorToy(id,bot){
    const factory=window.IOTPET&&window.IOTPET.accessory;if(!factory||!id)return '';
    const raw=materialize(coordinated(factory('toy',id),false));if(!raw)return '';
    const origins={balloon:[170,187],wau:[168,194],sat:[170,162],diya:[166,186],trophy:[166,190],wrench:[168,189],screwdriver:[168,192],remote:[168,187],arduino:[166,187],b_sword:[168,188],bone:[166,184]};
    const [x,y]=origins[id]||[166,185],s=bot?.85:.92;
    const fallback='<g transform="scale('+s+') translate('+(-x)+' '+(-y)+')">'+raw+'</g>';
    return '<ellipse cy="1" rx="16" ry="5" fill="#4e3a40" opacity=".16"/><g class="p631-toy-art">'+(Object.hasOwn(v844Toys,id)?sprite844(id,v844Toys[id],fallback):fallback)+'</g>';
  }
  function toySpot(blocks,actor){
    // Keep a generous margin from room edges and every furniture footprint.
    const candidates=[];for(let y=315;y>=235;y-=20)for(let x=220;x<=580;x+=30){
      const p={x,y};if(![[-20,0],[20,0],[0,-20],[0,10]].every(([dx,dy])=>valid({x:x+dx,y:y+dy})))continue;
      if(blocks.some(r=>inside(p,{x0:r.x0-30,x1:r.x1+30,y0:r.y0-13,y1:r.y1+13})))continue;
      if(Math.hypot(x-actor.x,y-actor.y)<95)continue;
      candidates.push(p);
    }
    return candidates.sort((a,b)=>Math.hypot(a.x-540,a.y-305)-Math.hypot(b.x-540,b.y-305))[0]||null;
  }
  // V8.5.3: measured corrections on top of the anchor table.
  // awayBack: back gear seen from behind starts at the shoulders.
  // neck: per-species [dx,dy,scale]; belt: torso mix [bodyX,bodyY,dx,dy,scale];
  // face: per-item [dx,dy,scale] in accessory space (eyepatch on the near eye).
  const WEARFIX={"awayBack":[0,-6,1.2,0.6],"awaySp":{"cat":[0,-4,1],"dog":[0,-4,1],"rabbit":[0,-14,1.05],"mecha":[0,-18,1]},"awayBaby":[0,-10,1.15],"belt":[0.85,0.75,0,0,0.85],"hatSp":{"cat":[0,6,1],"rabbit":[0,6,1]},"hatItem":{"flower":[2,5,1.2]},"neckItem":{"tie":[0,7,1,1],"medal":[0,7,1,1],"mentor":[0,7,1,1],"garland":[0,6,1,1],"b_diamond":[0,2,1,1.35]},"beltStatic":[0.45,0.45,0,0,0.8],"face":{"eyepatch":[-46,2,0.58],"mustache":[18,0,0.95,1],"armor":[0,0,1]},"neck":{"rabbit":[0,-12,1],"mecha":[0,-12,1],"dog":[0,-4,1],"mechdog":[8,0,1],"robot":[3,0,1],"tank":[4,2,1]},"neckSkew":{"robot":[-6,0.88],"mechdog":[-10,0.75],"tank":[-4,0.85],"mecha":[0,0.95]},"faceSp":{"robot":{"armor":[0,22,0.8]},"tank":{"armor":[0,22,0.8]},"mecha":{"armor":[0,14,0.85]},"mechdog":{"armor":[6,22,0.75]}}};
  const backFit={cape:[-8,-9,.95],wings:[-4,-13,1],jetwing:[-4,-10,1],jetpack:[-9,-7,1],plasma:[-9,-7,1],solar:[-4,-11,1],b_flame:[-4,-10,1],rainbow:[-4,-13,1]};
  function wardrobe(p,frame=-1,away=false,rig=false){
    // V8.5.5: the back slot is retired; ignore any stale back item still in wear.
    const id=species.includes(p.species)?p.species:'dog', w={toy:(p.wear||{}).toy}, factory=window.IOTPET.accessory;
    if(!factory)return {back:'',front:''};
    const stage=formStage(p),a=anchorRow(id,frame,rig,away),geom=evolutionGeometry(id,stage,frame,rig,away);
    const [hx,hy,fx,fy,nx,ny,bx,by,scale]=a, k=192/132;
    const layer=(slot,x,y,ox,oy,s=scale,sk=null)=>{
      const g=equipmentArt(slot,w[slot],factory);if(!g)return '';
      const q=geom.map(x*k,y*k),fit=s*(slot==='hat'?geom.head:geom.body);
      return '<g data-wear-slot="'+slot+'" transform="translate('+q.x.toFixed(1)+' '+q.y.toFixed(1)+')'+(sk?' skewY('+sk[0]+') scale('+sk[1]+' 1)':'')+' scale('+fit.toFixed(3)+') translate('+(-ox)+' '+(-oy)+')">'+g+'</g>';
    };
    const wideBack=['wings','rainbow','jetwing','b_flame'].includes(w.back);
    const quad=['cat','dog','rabbit','mechdog'].includes(id);
    // V8.5.1: back gear starts at the shoulders and peeks out behind the body.
    // Side-view animals get the extra backward shift; front-facing bots only lift.
    const bf=away?null:backFit[w.back],nap=frame===6?.45:frame===-1?1.7:1,bdx=bf?(quad?bf[0]:bf[0]*.25)*nap:0,bdy=bf?bf[1]*nap:0;
    const WF=WEARFIX,AW=WF.awayBack,ab=away?AW:[0,0,1,0];
    // From behind, hang the gear from the neck line (mix toward the neck anchor).
    const ax=away?bx*(1-ab[3])+nx*ab[3]:bx,ay=away?by*(1-ab[3])+ny*ab[3]:by;
    const asp=away?(WF.awaySp[id]||[0,0,1]):[0,0,1],ase=away&&stage<2?WF.awayBaby:[0,0,1];
    const back=layer('back',ax+bdx+ab[0]+asp[0]+ase[0],ay+bdy+ab[1]+asp[1]+ase[1],100,150,scale*(away?ab[2]*asp[2]*ase[2]:wideBack?1.06:1.31)*(bf?bf[2]*(frame===-1?1.12:1):1));
    const fittedHat=id==='mechdog'&&frame===-1&&w.hat&&w.hat!=='flower';
    const belt=w.neck==='toolbelt';
    // A belt belongs on the torso, not the neck; four-legged species use
    // the torso anchors and a smaller band, including in the sleep pose.
    const nd=(WF.neck||{})[id]||[0,0,1],ni=(['cat','dog','rabbit'].includes(id)&&(WF.neckItem||{})[w.neck])||[0,0,1,1],ns0=(WF.neckSkew||{})[id]||[0,1],ns=(ns0[0]||ns0[1]!==1||(ni[3]||1)!==1)?[ns0[0],ns0[1]*(ni[3]||1)]:null,bm=(frame===-1&&WF.beltStatic)||WF.belt;
    const neck=belt&&quad?layer('neck',bx*bm[0]+nx*(1-bm[0])+bm[2],by*bm[1]+ny*(1-bm[1])+bm[3],100,155,scale*bm[4]):
      belt?layer('neck',nx,ny+8,100,155,scale*.89):layer('neck',nx+nd[0]+ni[0],ny+nd[1]+ni[1],100,140,scale*nd[2]*ni[2],ns);
    const hs=(WF.hatSp||{})[id]||[0,0,1],hi=(['cat','dog','rabbit'].includes(id)&&(WF.hatItem||{})[w.hat])||[0,0,1];
    const hatG=layer('hat',hx+(fittedHat?9:0)+hs[0]+hi[0],hy+(fittedHat?1:0)+hs[1]+hi[1],100,56,scale*hs[2]*hi[2]*(['helmet','cap'].includes(w.hat)&&['rabbit','drone'].includes(id)?.82:1));
    const front=hatG+
      (away?'':fittedFace(id,frame,rig,w.face,factory,stage)+neck);
    // Curled sleep pose: neck and back gear are tucked away; hat and face stay.
    if(frame===6)return {back:'',front:hatG+fittedFace(id,frame,rig,w.face,factory,stage)};
    return {back:away?'':back,front:(away?back:'')+front};
  }
  function wearSVG(name,g){return '<svg class="p63-wear p63-wear-'+name+'" viewBox="0 0 192 192" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">'+g+'</svg>';}

  // ── V9.1 C 批素材：一个姿势一张图（192×192）。路径以 motion-b.json / learning-manifest.json 为准，
  //    只按需加载当前宠物、当前阶段要用的图；加载失败一律退回当前阶段静态图。
  const MAN={b:null,l:null,p:null};
  // 猫头鹰的走路图比静态图小约 20%（逐张量过），显示时放大对齐；图片本身不改。
  const FIT={owl:{move:[1.2,1.23,1.222,1.238,1.174]}};
  const LEARN_KEYS=['think','expect','happy','encourage','help','debug','blink'];
  function loadManifests(){
    if(MAN.p)return MAN.p;
    const get=f=>fetch(base+'evolution/'+f).then(r=>r.ok?r.json():null).catch(()=>null);
    MAN.p=Promise.all([get('motion-b.json'),get('learning-manifest.json')]).then(([b,l])=>{MAN.b=b;MAN.l=l;return MAN;});
    return MAN.p;
  }
  const rel=u=>u?new URL(u.replace(/^assets\/isometric\//,''),base).href:'';
  // key：move（返回 4 张）、greet、sleep、celebrate、think、expect、happy、encourage、help、debug、blink
  function poseList(id,stage,key){
    stage=clamp(Math.floor(Number(stage)||0),0,4);
    if(LEARN_KEYS.includes(key)){
      const v=MAN.l&&MAN.l[id]&&MAN.l[id][stage]&&MAN.l[id][stage][key];
      if(v)return [rel(v)];
      return MAN.l?[]:[base+'evolution/s'+stage+'/learning/'+id+'/'+key+'.webp'];
    }
    const v=MAN.b&&MAN.b[id]&&MAN.b[id][stage]&&MAN.b[id][stage][key];
    if(v)return v.map(rel);
    if(MAN.b)return [];
    if(key==='move')return [1,2,3,4].map(i=>base+'evolution/s'+stage+'/actions/'+id+'/move-0'+i+'.webp');
    return ['greet','sleep','celebrate'].includes(key)?[base+'evolution/s'+stage+'/actions/'+id+'/'+key+'.webp']:[];
  }
  const poseSrc=(id,stage,key)=>poseList(id,stage,key)[0]||'';
  loadManifests();
  const reduceMotion=()=>!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  function frameAnimator(actor,id,p){
    const img=actor.querySelector('.p5-sprite'),stage=formStage(p),still=formAsset(id,stage);
    actor.classList.add('p91-frames');actor.classList.toggle('p91-bot',mechanical(id));
    if(!img)return {draw(){},destroy(){actor.classList.remove('p91-frames','p91-bot');},ready:()=>false};
    let disposed=false,shown='',blinkT=0,blinkEnd=0,blinking=false,activity='idle',ok=new Set([still]),bad=new Set(),loaders=[];
    const fit=k=>((FIT[id]||{})[k]||[])[stage]||1;
    function want(url){
      if(!url||bad.has(url))return still;
      if(ok.has(url))return url;
      const im=new Image();loaders.push(im);
      im.onload=()=>{ok.add(url);if(!disposed)last=null;};
      im.onerror=()=>{bad.add(url);};
      im.src=url;return shown||still;
    }
    function preload(){
      // 只预载这一只、这一个阶段的 15 张以内
      ['move','greet','sleep','celebrate',...LEARN_KEYS].forEach(k=>poseList(id,stage,k).forEach(want));
    }
    loadManifests().then(()=>{if(!disposed)preload();});
    // V9.3 装备层：跟底图同一帧更新（走路四帧每帧都换定位）
    const gsvg=actor.querySelector('.p5-art > svg.v93-gear'),gwear=gearWearOf(p);let gpose=null;
    function gear(pose){
      if(!gsvg||disposed)return;
      if(!Object.keys(gwear).length){gsvg.innerHTML='';return;}
      if(!GEAR.m){gearWhenReady(()=>{gpose=null;gear(pose);});return;}
      if(pose===gpose)return;gpose=pose;gsvg.innerHTML=gearInner(id,stage,pose,gwear);gsvg.dataset.gearDone='1';
    }
    if(Object.keys(gwear).length)gearWhenReady(()=>{if(disposed)return;Object.values(gwear).forEach(gid=>{const it=gearItem(gid);if(it){const im=new Image();im.src=rel(it.src);}});});
    function set(url,scale,pose){
      if(url!==shown){shown=url;img.src=url;}
      actor.style.setProperty('--p91-fit',String(scale||1));
      gear(url===still?'idle':(pose||'idle'));
    }
    img.addEventListener('error',function onErr(){if(disposed){img.removeEventListener('error',onErr);return;}if(img.src!==still){bad.add(shown);shown=still;img.src=still;gear('idle');}});
    function scheduleBlink(){
      clearTimeout(blinkT);clearTimeout(blinkEnd);blinking=false;
      if(disposed||reduceMotion())return;
      blinkT=setTimeout(()=>{
        if(disposed)return;
        if(activity!=='idle'||document.hidden){scheduleBlink();return;}
        const b=poseSrc(id,stage,'blink');
        // 眨眼那一帧如果有装备要藏起来（例如猫头鹰 s2 的眼镜），就不眨，免得装备闪一下
        const n=x=>(x.match(/<image/g)||[]).length,gearOk=!Object.keys(gwear).length||!GEAR.m||n(gearInner(id,stage,'blink',gwear))===n(gearInner(id,stage,'idle',gwear));
        if(b&&ok.has(b)&&gearOk){blinking=true;set(b,fit('learn'),'blink');blinkEnd=setTimeout(()=>{blinking=false;if(!disposed&&activity==='idle')set(still,1);scheduleBlink();},150);}
        else scheduleBlink();
      },4000+Math.random()*4000);
    }
    let last=null;
    function draw(index,act='idle',away=false,distance=0,elapsed=0){
      if(disposed)return;
      const prev=activity;activity=act;
      let key='idle',i=0;
      if(act==='walk'){key='move';i=Math.floor(distance/12)%4;}
      else if(act==='sleep'||act==='charge')key='sleep';
      else if(act==='greet')key='greet';
      else if(act==='dance'||act==='spin'||act==='celebrate')key='celebrate';
      else if(act==='feed'||act==='react')key='happy';
      else if(act==='wake')key=elapsed>0&&elapsed<325?'sleep':'greet';
      const sig=key+':'+i;
      if(sig===last&&!(prev!=='idle'&&act==='idle'))return;last=sig;
      if(key==='idle'){if(!blinking||prev!=='idle'){blinking=false;set(still,1);}return;}
      const list=poseList(id,stage,key);
      const url=want(list[i%Math.max(1,list.length)]);
      set(url,url===still?1:(key==='move'?fit('move'):LEARN_KEYS.includes(key)?fit('learn'):1),key==='move'?'move-0'+(i%4+1):key);
    }
    scheduleBlink();
    return {draw,ready:()=>true,destroy(){disposed=true;clearTimeout(blinkT);clearTimeout(blinkEnd);loaders.forEach(l=>{l.onload=l.onerror=null;});if(img.src!==still)img.src=still;actor.classList.remove('p91-frames','p91-bot');actor.style.removeProperty('--p91-fit');}};
  }


  // ── V9.3 独立装备：一个渲染器，房间、商店试穿、跳出来讲话、小头像共用 ──
  //   定位资料 equipment-v9/gear-manifest.json（进宠物相关页面才抓，约 340KB）。坐标是 192×192 底图上的像素。
  //   图层顺序：侧身 → 颈 → 眼 → 头。往左走整个 actor（底图 + 装备）一起镜像。
  //   定位是 null、低置信度（review）、或这只宠物不适合 → 只藏起那一层，不改拥有、不改穿戴纪录。
  const GEAR={m:null,p:null,cbs:[]};
  const GEAR_SLOTS=[['back','side'],['neck','neck'],['face','face'],['hat','head']];
  const GEAR_SIDE=['cat','dog','fox','rabbit','mechdog','mechdino','orb','tank'];
  const GEAR_DRONE=['helmet','santa','cap','beanie','crown','headlamp'];
  const GEAR_SLEEP_NECK=['cat','dog','fox','rabbit','penguin','owl'];
  function gearLoad(){
    if(GEAR.p)return GEAR.p;
    GEAR.p=fetch(base+'equipment-v9/gear-manifest.json').then(r=>r.ok?r.json():null).catch(()=>null).then(m=>{GEAR.m=m;if(m){fillGear(document);GEAR.cbs.splice(0).forEach(f=>{try{f();}catch(_){}});}return m;});
    return GEAR.p;
  }
  const gearItem=id=>GEAR.m&&GEAR.m.catalog&&GEAR.m.catalog[id]||null;
  // 这只宠物能不能穿（跟服务器 pet_gear_ok 同一套规则）
  function gearFits(sp,id){
    const it=gearItem(id);if(!it)return false;
    if(it.onlySpecies&&!it.onlySpecies.includes(sp))return false;
    if(it.slot==='side'&&!GEAR_SIDE.includes(sp))return false;
    if(sp==='drone'&&it.slot!=='head')return false;
    if(sp==='drone'&&it.slot==='head'&&!GEAR_DRONE.includes(id))return false;
    return true;
  }
  function gearPlace(sp,pose,it){
    const slot=it.slot,a=pose&&pose[slot];
    if(!a||!gearFits(sp,it.id)||a.status==='review')return null;
    let x,y,w,h,ang=0;const [iw,ih]=it.size;
    if(it.id==='helmet'&&pose.pilotHelmet)[x,y,w,h]=pose.pilotHelmet;
    else if(it.id==='goggles'&&a.pilotGoggles)[x,y,w,h]=a.pilotGoggles;
    else if(slot==='face'){
      const [[u,v],[U,V]]=it.lens,[nx,ny]=a.near,[fx,fy]=a.far,dx=(U-u)*iw,dy=(V-v)*ih;
      const d=Math.hypot(fx-nx,fy-ny)/Math.hypot(dx,dy),r=Math.atan2(fy-ny,fx-nx)-Math.atan2(dy,dx);
      w=iw*d;h=ih*d;ang=r*180/Math.PI;x=nx-(u*w*Math.cos(r)-v*h*Math.sin(r));y=ny-(u*w*Math.sin(r)+v*h*Math.cos(r));
    }else{w=a.width*(it.scale||1);h=w*ih/iw;x=a.at[0]-it.mount[0]*w;y=a.at[1]-it.mount[1]*h;}
    if(![x,y,w,h,ang].every(Number.isFinite)||w<=0||h<=0||w>180||h>180)return null;
    return {x,y,w,h,ang};
  }
  // wear：数据库的穿戴（hat / face / neck / back）。pose：idle、move-01…04、greet、sleep、celebrate、think…blink
  function gearInner(sp,stage,pose,wear){
    const m=GEAR.m;if(!m||!wear)return '';
    const P=m.poses&&m.poses[sp]&&m.poses[sp]['s'+clamp(Math.floor(Number(stage)||0),0,4)];
    const ps=P&&(P[pose]||P.idle);if(!ps)return '';
    let out='';
    for(const [db] of GEAR_SLOTS){
      const id=wear[db];if(!id)continue;
      const it=gearItem(id);if(!it)continue;
      if(db==='face'&&wear.hat==='headlamp')continue;
      if(db==='neck'&&pose==='sleep'&&GEAR_SLEEP_NECK.includes(sp))continue;
      const g=gearPlace(sp,ps,it);if(!g)continue;
      const f=n=>Math.round(n*100)/100;
      out+='<image href="'+rel(it.src)+'" x="'+f(g.x)+'" y="'+f(g.y)+'" width="'+f(g.w)+'" height="'+f(g.h)+'" preserveAspectRatio="none"'+(g.ang?' transform="rotate('+f(g.ang)+' '+f(g.x)+' '+f(g.y)+')"':'')+' onerror="this.remove()"/>';
    }
    return out;
  }
  const gearWearOf=p=>{const w=(p&&p.wear)||{},o={};for(const [db] of GEAR_SLOTS)if(w[db])o[db]=w[db];return o;};
  // 静态版：先放一个空的 <svg>，资料到了再填（fillGear）
  function gearSVG(p,pose,wearOverride){
    if(!p||!species.includes(p.species))return '';
    const wear=wearOverride||gearWearOf(p);if(!Object.keys(wear).length)return '';
    const st=clamp(Number(p.stage)||0,0,4);
    const data=encodeURIComponent(JSON.stringify({sp:p.species,st,pose:pose||'idle',wear}));
    gearLoad();
    return '<svg class="v93-gear" viewBox="0 0 192 192" overflow="visible" aria-hidden="true" data-gear="'+data+'">'+gearInner(p.species,st,pose||'idle',wear)+'</svg>';
  }
  function fillGear(root){
    if(!GEAR.m||!root||!root.querySelectorAll)return;
    root.querySelectorAll('svg.v93-gear[data-gear]').forEach(el=>{
      if(el.dataset.gearDone)return;
      try{const d=JSON.parse(decodeURIComponent(el.dataset.gear));el.innerHTML=gearInner(d.sp,d.st,d.pose,d.wear);el.dataset.gearDone='1';}catch(_){}
    });
  }
  function gearWhenReady(f){if(GEAR.m)f();else{GEAR.cbs.push(f);gearLoad();}}
  const GEAR_POSE_OF={think:'think',expect:'expect',happy:'happy',encourage:'encourage',help:'help',debug:'debug',celebrate:'celebrate',blink:'blink'};
  // V9.1 宠物跳出来讲话：画面中间一层，点任何地方关掉，学生才开始做。
  //   同一个 key 在这一页只跳一次（换页就重算），所以作答时重画画面不会一直跳。
  const popShown=new Set();let popNode=null;
  if(typeof window!=='undefined')window.addEventListener('hashchange',()=>{popShown.clear();closePopup();});
  function closePopup(){if(popNode){const n=popNode;popNode=null;n.remove();document.removeEventListener('keydown',popKey,true);}}
  function popKey(e){if(e.key==='Escape'||e.key==='Enter'||e.key===' '){e.preventDefault();closePopup();}}
  function popup(pet,text,pose,key){
    if(!pet||!text||typeof document==='undefined')return false;
    if(key){if(popShown.has(key))return false;popShown.add(key);}
    closePopup();
    const st=clamp(Number(pet.stage)||0,0,4),id=species.includes(pet.species)?pet.species:'dog',still=formAsset(id,st);
    const src=pose?(poseSrc(id,st,pose)||still):still;
    const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const n=document.createElement('div');
    n.className='v91-pop'+(reduceMotion()?' v91-still':'');n.setAttribute('role','dialog');n.setAttribute('aria-modal','true');n.tabIndex=-1;
    n.innerHTML='<div class="v91-pop-card"><div class="v91-pop-bub">'+esc(text)+'</div><span class="v93-wrap v91-pop-petwrap"><img class="v91-pop-pet" alt="" src="'+src+'"'+(src!==still?' onerror="this.onerror=null;this.src=\''+still+'\'"':'')+'>'+gearSVG(pet,pose||'idle')+'</span><div class="v91-pop-name">'+esc(pet.name||'')+'</div><div class="v91-pop-hint">'+L('点任何地方继续','Tap anywhere to continue')+'</div></div>';
    n.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();closePopup();});
    document.body.appendChild(n);popNode=n;document.addEventListener('keydown',popKey,true);
    try{n.focus({preventScroll:true});}catch(_){}
    return true;
  }
  function character(p,classic){
    const id=species.includes(p.species)?p.species:'dog', stage=formStage(p);
    const display=classic||p.hospital?p:{...p,wear:{...p.wear,toy:null}};
    const old=window.IOTPET.svg(display,{size:300});
    if(classic||p.hospital)return old;
    const wear=wardrobe(p);
    return old+(mechanical(id)?'<span class="p621-classic-standby">'+window.IOTPET.svg(display,{size:300,mood:'standby'})+'</span>':'')+`<span class="p5-art" style="--growth:1">${wearSVG("back",wear.back)}<img class="p5-sprite" src="${formAsset(id,stage)}" alt="" draggable="false" onerror="this.parentElement.classList.add('p5-missing');this.closest('.petwalk,.p5-adopt-art').classList.add('p5-fallback')">${gearSVG(p,'idle')||(species.includes(id)?'<svg class="v93-gear" viewBox="0 0 192 192" overflow="visible" aria-hidden="true"></svg>':'')}${wearSVG('front',wear.front)}</span>`;
  }
  // Atlas contract: 8 frames, each 192 x 192, common baseline; rows packed horizontally.
  const frameSize=192, frameCount=8, stride=9;
  const animationAsset=id=>base+'motion/'+id+'.webp';
  // A biped uses two independently planted feet. During each half-cycle one
  // foot stays on the ground while the other swings forward and clears it.
  const biped=id=>id==='robot'||id==='mecha';
  const mechanical=id=>['robot','mechdog','tank','drone','mecha','mechdino','mechcrab','orb'].includes(id);
  function gait(distance,away=false){
    const phase=((distance%38)+38)%38/38;
    function foot(p,far){
      const stance=p<.5,t=stance?p*2:(p-.5)*2;
      const x=stance?19-38*t:-19+38*t;
      const lift=stance?0:Math.sin(Math.PI*t)*13;
      return {x:(far?92:104)+x,y:(far?178:188)-lift,lift,stance};
    }
    return {far:foot(phase,true),near:foot((phase+.5)%1,false),phase,away};
  }
  function gaitSVG(id,away,distance,url,stage=2){
    const g=gait(distance,away),armor=id==='mecha',outline='#534d61',light=stage===2?(armor?'#f1dfec':'#f8e7d8'):formPalettes[id][stage],dark=armor?'#8d7caa':'#a394aa';
    const shell='url(#p621-shell)',joint='#5b536b';
    const n=v=>Number(v.toFixed(2));
    function leg(f,far){
      const hip={x:far?91:103,y:139},knee={x:(hip.x+f.x)/2+5,y:(hip.y+f.y)/2-2},w=armor?23:20;
      const seg=(a,b)=>'<path d="M'+n(a.x)+' '+n(a.y)+' L'+n(b.x)+' '+n(b.y)+'" stroke="'+outline+'" stroke-width="'+w+'" stroke-linecap="round"/><path d="M'+n(a.x)+' '+n(a.y)+' L'+n(b.x)+' '+n(b.y)+'" stroke="'+shell+'" stroke-width="'+(w-3)+'" stroke-linecap="round"/>';
      return '<g data-leg="'+(far?'far':'near')+'" opacity="'+(far?.89:1)+'">'+seg(hip,knee)+'<circle cx="'+n(knee.x)+'" cy="'+n(knee.y)+'" r="8" fill="'+joint+'" stroke="'+outline+'"/>'+seg(knee,{x:f.x,y:f.y-9})+'<path d="M'+n(f.x-10)+' '+n(f.y-10)+' q3 -8 13 -7 q11 1 15 10 l-1 5 q-15 5 -27 0Z" fill="'+shell+'" stroke="'+outline+'" stroke-width="1.6"/><path d="M'+n(f.x-10)+' '+n(f.y-2)+' q14 5 27 0" fill="none" stroke="'+dark+'" stroke-width="4" stroke-linecap="round"/></g>';
    }
    function arm(f,far){
      const x=far?122:72,y=111,dx=(f.x-(far?104:92))*.45;
      const elbow={x:x+dx,y:y+18},hand={x:x+dx*1.45+5,y:y+30};
      return '<g opacity="'+(far?.87:1)+'"><path d="M'+x+' '+y+' L'+n(elbow.x)+' '+elbow.y+' L'+n(hand.x)+' '+hand.y+'" fill="none" stroke="'+outline+'" stroke-width="20" stroke-linejoin="round" stroke-linecap="round"/><path d="M'+x+' '+y+' L'+n(elbow.x)+' '+elbow.y+' L'+n(hand.x)+' '+hand.y+'" fill="none" stroke="'+shell+'" stroke-width="16" stroke-linejoin="round" stroke-linecap="round"/><circle cx="'+n(elbow.x)+'" cy="'+elbow.y+'" r="6" fill="'+joint+'"/><circle cx="'+n(hand.x)+'" cy="'+hand.y+'" r="8" fill="'+joint+'" stroke="'+outline+'"/><circle cx="'+n(hand.x+2)+'" cy="'+(hand.y-2)+'" r="3" fill="#96e6e5"/></g>';
    }
    // The head retains the original illustrated atlas artwork; only its
    // limbs are articulated. Front/rear crops share a fixed upper-body anchor.
    const ix=away?4*192:0;
    const mask=armor?(away?'M61 21 Q58 9 65 14 L80 34 Q92 27 105 32 L103 20 Q101 7 108 12 Q119 17 130 46 Q141 54 138 68 Q137 83 124 80 Q104 89 86 84 Q65 78 63 64 Q56 53 68 44 Z':'M65 47 L74 40 L74 22 Q74 9 81 15 Q90 20 96 35 L115 32 L118 21 Q120 8 127 18 L136 38 Q150 53 146 72 Q142 88 126 91 Q105 93 89 84 Q73 79 68 73 Q61 65 65 47Z'):
      (away?'M44 46 Q47 30 62 19 Q82 7 105 11 Q129 14 143 37 Q151 44 153 59 Q153 75 140 82 Q122 92 94 91 Q68 92 52 79 Q40 73 43 55 Z':'M31 56 Q34 45 39 32 Q56 10 83 9 Q111 5 131 23 Q146 36 150 57 Q154 72 138 84 Q119 96 94 100 Q72 101 52 95 Q32 90 30 75 Q28 64 31 56 Z');
    return '<defs><linearGradient id="p621-shell" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="'+light+'"/><stop offset=".72" stop-color="'+light+'"/><stop offset="1" stop-color="'+dark+'"/></linearGradient></defs>'+
      leg(g.far,true)+arm(g.near,true)+
      '<rect x="88" y="89" width="25" height="22" rx="8" fill="'+joint+'" stroke="'+outline+'" stroke-width="1.7"/>'+
      (armor?'<path d="M74 94 L55 105 L51 133 L65 136 L82 117" fill="'+dark+'" stroke="'+outline+'" stroke-width="2"/>':'')+
      '<path d="M72 99 Q101 91 127 104 L131 126 Q121 147 102 151 Q77 148 67 134 L65 114Z" fill="'+shell+'" stroke="'+outline+'" stroke-width="2.2"/><rect x="96" y="113" width="19" height="18" rx="5" fill="'+(away?dark:'#a4dedd')+'" stroke="#69b7c3" stroke-width="2"/><path d="M100 118 h11 M100 123 h11" stroke="#dcffff" stroke-width="1.7"/>'+
      leg(g.near,false)+arm(g.far,false)+
      '<svg class="p621-head" x="0" y="'+(armor?10:2)+'" width="192" height="105" viewBox="0 0 192 105" overflow="hidden"><defs><clipPath id="p621-headMask"><path d="'+mask+'"/></clipPath></defs><g clip-path="url(#p621-headMask)"><image href="'+url+'" x="'+(-ix)+'" width="1536" height="192"/></g></svg>';
  }
  // Screen polygons track the original sleep-frame artwork. In standby the
  // display is genuinely dark, not the awake smiling eyes or a Z-only effect.
  const screens={
    robot:'M69 82 Q88 58 123 64 Q145 69 142 97 Q133 108 107 115 Q84 119 72 112 Q64 102 69 82Z',
    mechdog:'M106 137 Q112 129 122 135 Q143 144 163 136 L162 151 Q154 164 131 162 Q104 158 106 137Z',
    tank:'M88 80 Q110 72 141 69 Q155 67 153 89 Q151 108 132 108 L97 112 Q84 108 85 94Z',
    drone:'M91 145 Q95 138 121 139 Q132 137 135 150 Q137 164 120 167 L101 167 Q90 166 91 145Z',
    mecha:'M86 104 Q93 89 107 94 Q121 102 135 93 Q139 108 132 116 Q120 124 103 118 Q89 116 86 104Z'
  };
  // Geometry of the dock artwork (268×294). The opening is cut out of the
  // front plate, so the robot is between the back wall and the door rim.
  const dockOpening='M44 83 L81 51 L173 63 L208 89 L208 217 L171 244 L77 237 L27 216 L44 198 Z';
  function dockGeometry(id,q){
    const width=id==='spacepod'?142:145,height=id==='spacepod'?148:127;
    const scale=Math.min(width/268,height/294),cx=640+q.x,by=304+q.y;
    return {x:cx-134*scale,y:by-294*scale,w:268*scale,h:294*scale,seat:{x:cx-4*scale,y:by-66*scale},scale};
  }
  function dockFront(foreground,geo){
    if(!foreground||!document.createElementNS)return null;
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),defs=document.createElementNS(ns,'defs'),clip=document.createElementNS(ns,'clipPath'),path=document.createElementNS(ns,'path'),img=document.createElementNS(ns,'image');
    const set=(el,k,v)=>el.setAttribute(k,String(v));
    Object.entries({x:geo.x,y:geo.y,width:geo.w,height:geo.h,viewBox:'0 0 268 294',class:'p621-dock-front','aria-hidden':'true'}).forEach(([k,v])=>set(svg,k,v));
    set(clip,'id','p621-dock-rim');set(path,'d','M0 0H268V294H0Z '+dockOpening);set(path,'clip-rule','evenodd');clip.appendChild(path);defs.appendChild(clip);svg.appendChild(defs);
    Object.entries({href:asset('dock'),width:268,height:294,'clip-path':'url(#p621-dock-rim)',class:'p5-furniture'}).forEach(([k,v])=>set(img,k,v));svg.appendChild(img);
    svg.style.visibility='hidden';foreground.appendChild(svg);return svg;
  }
  // Pose sequences are local visuals only; bond unlocks still come from socPoke.
  const actionSequences={
    celebrate:[7],
    greet:[0,7,7,0,7,7,0], look:[0,4,5,0,0], stretch:[0,6,6,7,0],
    wag:[0,0,0,0,0,0], dance:[0,1,7,2,3,7,0], spin:[0,4,5,0,4,5,0], wake:[6,6,7,7,0],
    feed:[0,1,0,1,0], react:[7]
  };
  const actionDuration={celebrate:1800,greet:1050,look:1000,stretch:1150,wag:1100,dance:1260,spin:1260,wake:650,feed:1000,react:720};
  function actionPose(state,elapsed=0,reduced=false){
    const arr=actionSequences[state];if(!arr)return null;
    const i=reduced?(state==='greet'?1:state==='wake'?2:Math.floor(arr.length/2)):clamp(Math.floor(elapsed/(actionDuration[state]/arr.length)),0,arr.length-1);
    let flip=null;
    if(state==='spin')flip=i>=3&&i<=5;
    if(state==='look')flip=i===3;
    if(state==='dance')flip=i>=3&&i<=5;
    return {frame:arr[i],flip:reduced?null:flip};
  }
  function motionFrame(state,away,distance,elapsed=0,reduced=false){
    if(state==='sleep'||state==='charge')return 6;
    if(state==='walk')return away?4+Math.floor(distance/stride)%2:Math.floor(distance/stride)%4;
    const pose=actionPose(state,elapsed,reduced);return pose?pose.frame:-1;
  }
  // Only room actors load the new atlas; adoption cards and visitors retain the idle art.
  // SVG viewport clips a single frame without stretching the image.
  function animator(actor,id,p){
    const art=actor.querySelector('.p5-art');
    if(!art||typeof Image==='undefined'||!document.createElementNS)return {draw(i,a){actor.classList.toggle('p621-standby',mechanical(id)&&(a==='sleep'||a==='charge'));},destroy(){actor.classList.remove('p621-standby');},ready(){return false}};
    const NS='http://www.w3.org/2000/svg',sheet=document.createElementNS(NS,'svg'),crop=document.createElementNS(NS,'svg'),bitmap=document.createElementNS(NS,'image');
    sheet.setAttribute('class','p62-sheet');sheet.setAttribute('viewBox','0 0 192 192');
    sheet.setAttribute('preserveAspectRatio','xMidYMax meet');sheet.setAttribute('aria-hidden','true');
    sheet.setAttribute('focusable','false');bitmap.setAttribute('width',String(frameSize*frameCount));bitmap.setAttribute('height',String(frameSize));
    crop.setAttribute('width','192');crop.setAttribute('height','192');crop.setAttribute('overflow','hidden');crop.setAttribute('viewBox','0 0 192 192');crop.appendChild(bitmap);sheet.appendChild(crop);art.appendChild(sheet);
    const rig=document.createElementNS(NS,'svg'),screen=document.createElementNS(NS,'path'),bodyRig=document.createElementNS(NS,'g'),headRig=document.createElementNS(NS,'g');
    rig.setAttribute('class','p621-gait');rig.setAttribute('viewBox','0 0 192 192');rig.setAttribute('aria-hidden','true');rig.setAttribute('preserveAspectRatio','xMidYMax meet');
    if(biped(id)){rig.appendChild(bodyRig);rig.appendChild(headRig);art.appendChild(rig);}
    if(mechanical(id)){const eg=evolutionGeometry(id,formStage(p),6);screen.setAttribute('transform','translate('+96*(1-eg.sx)+' '+192*(1-eg.sy)+') scale('+eg.sx+' '+eg.sy+')');screen.setAttribute('class','p621-screen-off');screen.setAttribute('d',screens[id]);screen.setAttribute('fill','#272938');sheet.appendChild(screen);if(id==='robot'){const eyes=document.createElementNS(NS,'path');eyes.setAttribute('class','p621-screen-off v84-standby-eyes');eyes.setAttribute('transform',screen.getAttribute('transform'));eyes.setAttribute('d','M84 91h11 M116 88h11');eyes.setAttribute('fill','none');eyes.setAttribute('stroke','#91d8df');eyes.setAttribute('stroke-width','2.4');eyes.setAttribute('stroke-linecap','round');sheet.appendChild(eyes);}}

    let tail=null,tailBitmap=null,tailPivot=null;
    // Mechdog tail: isolate the illustrated tail behind the body and rotate it
    // at the real attachment point. Stage affine geometry keeps it attached.
    if(id==='mechdog'){
      const stage=formStage(p),eg=evolutionGeometry(id,stage,0),pts=[[12,65],[45,65],[45,102],[50,110],[55,114],[49,121],[43,124],[24,120],[12,100]].map(q=>eg.map(...q));
      const d=pts.map((q,i)=>(i?'L':'M')+q.x+' '+q.y).join(' ')+'Z';
      tailPivot=eg.map(48,118);
      const defs=document.createElementNS(NS,'defs');
      defs.innerHTML='<clipPath id="v841-tail-cut"><path d="'+d+'"/></clipPath><mask id="v841-tail-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="192" height="192"><rect width="192" height="192" fill="white"/><path d="'+d+'" fill="black"/></mask>';
      sheet.insertBefore(defs,crop);
      tail=document.createElementNS(NS,'g');tail.style.display='none';
      const cut=document.createElementNS(NS,'g');cut.setAttribute('clip-path','url(#v841-tail-cut)');
      tailBitmap=document.createElementNS(NS,'image');tailBitmap.setAttribute('width','1536');tailBitmap.setAttribute('height','192');
      cut.appendChild(tailBitmap);tail.appendChild(cut);sheet.insertBefore(tail,crop);
    }
    let loaded=false,disposed=false,last=-2,wanted=-1;
    const stage=formStage(p),url=formAsset(species.includes(id)?id:'dog',stage,true),rigUrl=animationAsset(species.includes(id)?id:'dog'),loader=new Image();
    let wantedActivity='idle',wantedAway=false,wantedDistance=0,wantedElapsed=0,rigKey='',headKey=null,wearKey='';
    const rear=art.querySelector('.p63-wear-back'),front=art.querySelector('.p63-wear-front');
    function draw(index,activity=wantedActivity,away=wantedAway,distance=wantedDistance,elapsed=wantedElapsed){wanted=index;wantedActivity=activity;wantedAway=away;wantedDistance=distance;wantedElapsed=elapsed;if(disposed)return;const next=loaded?index:-1;
      const walk=loaded&&biped(id)&&activity==='walk';
      actor.classList.toggle('p621-rig',walk);actor.classList.toggle('p621-standby',mechanical(id)&&(activity==='sleep'||activity==='charge'));
      if(walk){const k=away+':'+Math.round(distance*2);if(k!==rigKey){rigKey=k;const markup=gaitSVG(id,away,distance,rigUrl,stage),cut=markup.indexOf('<svg class="p621-head"');const eg=evolutionGeometry(id,stage,0,true,away),tr='translate('+96*(1-eg.sx)+' '+192*(1-eg.sy)+') scale('+eg.sx+' '+eg.sy+')';bodyRig.setAttribute('transform',tr);headRig.setAttribute('transform',tr);headRig.style.filter=stage===2?'none':({0:'saturate(.72)',1:'hue-rotate(10deg) saturate(.85)',3:'hue-rotate(12deg) saturate(.95)',4:'sepia(.26) saturate(1.15)'})[stage];bodyRig.innerHTML=markup.slice(0,cut)+evolutionDetail(id,stage,0,true,away);if(headKey!==away){headKey=away;headRig.innerHTML=markup.slice(cut);}}}

      if(tail){
        const wag=loaded&&activity==='wag'&&next===0;
        tail.style.display=wag?'':'none';
        if(wag){crop.setAttribute('mask','url(#v841-tail-mask)');tail.setAttribute('transform','rotate('+(Math.sin(elapsed/1100*Math.PI*6)*14).toFixed(2)+' '+tailPivot.x+' '+tailPivot.y+')');}
        else crop.removeAttribute('mask');
      }
      const backFacing=next===4||next===5||(walk&&away);const wk=next+':'+backFacing+':'+walk;if(wk!==wearKey&&rear&&front){wearKey=wk;const w=wardrobe(p,next,backFacing,walk);rear.innerHTML=w.back;front.innerHTML=w.front;}
      if(last===next)return;last=next;actor.classList.toggle('p62-atlas',next>=0);
      if(next>=0)crop.setAttribute('viewBox',next*frameSize+' 0 '+frameSize+' '+frameSize);
    }
    loader.onload=()=>{if(disposed)return;bitmap.setAttribute('href',url);if(tailBitmap)tailBitmap.setAttribute('href',url);loaded=true;last=-2;draw(wanted);};
    loader.onerror=()=>{if(!disposed){loaded=false;draw(-1);}};
    loader.src=url;
    return {draw,ready:()=>loaded,destroy(){disposed=true;loader.onload=null;loader.onerror=null;actor.classList.remove('p62-atlas');sheet.remove();rig.remove();actor.classList.remove('p621-rig');actor.classList.remove('p621-standby');}};
  }
  // Only authoritative stage increases for the same companion can celebrate.
  // An existing account's first V6.5 visit establishes a baseline, never replays history.
  const seenStages=new Map();
  function observeEvolution(p,owner){
    if(!p||!species.includes(p.species)||p.stage==null||!Number.isInteger(Number(p.stage))||Number(p.stage)<0||Number(p.stage)>4)return null;
    const identity=owner==null?p.id:owner;
    if(identity==null||identity==='')return null;
    const key='iot-p65-stage:'+encodeURIComponent(String(identity))+':'+encodeURIComponent(String(p.id??''))+':'+p.species;
    const to=Number(p.stage);let from=seenStages.get(key);
    if(from===undefined){try{const raw=localStorage.getItem(key);if(raw!==null&&/^[0-4]$/.test(raw))from=Number(raw);}catch(_){}}
    if(from===undefined||to>from){seenStages.set(key,to);try{localStorage.setItem(key,String(to));}catch(_){}}
    else seenStages.set(key,from);
    return from!==undefined&&to>from?{from,to}:null;
  }
  function evolutionMarkup(p,change){
    const names=growth(p).names,id=p.species;
    const avatar=(stage,cl)=>{const w=wardrobe({...p,stage});return '<span class="p65-evo-avatar '+cl+'">'+wearSVG('back',w.back)+'<img src="'+formAsset(id,stage)+'" alt="" draggable="false">'+wearSVG('front',w.front)+'</span>';};
    return '<div class="p65-evo-art" aria-hidden="true"><i class="p65-evo-ring"></i>'+avatar(change.from,'p65-evo-before')+avatar(change.to,'p65-evo-after')+'</div><div class="p65-evo-label"><b>'+L('进化成功！','Evolution complete!')+'</b><span>'+names[change.from]+' → '+names[change.to]+'</span></div>';
  }
  let active=null, preferences={paused:false,classic:false,night:null};
  function stop(reset){if(active){active.destroy();active=null;}if(reset){preferences={paused:false,classic:false,night:null};seenStages.clear();}}
  function mount(view,p,slots,onPoke,evolution=null){
    stop(false);
    const room=view.querySelector('.p4b-room'),actor=view.querySelector('#petEl');
    if(!room||!actor||p.hospital)return;
    const scene=room.querySelector('svg.bg'),bot=room.classList.contains('p4b-tech'),weak=p.hp<=30;
    const control=view.querySelector('.p4b-controls'),reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    const blocks=[],layers=[],lightSources=[{x:bot?255:238,y:270,rx:160,ry:88}];
    let restPoint={x:565,y:337},bed=null;
    const foreground=room.querySelector('svg.p6-foreground');
    const source=scene.querySelectorAll('[data-depth]');
    source.forEach(g=>{
      const d=Number(g.dataset.depth),slot=g.dataset.slot,id=g.dataset.item||'';
      const q=slot==='bowl'?{x:0,y:0}:{x:Number(g.dataset.x)||0,y:Number(g.dataset.y)||0};
      const b=footprint(slot,id,q,bot);
      blocks.push(b);
      if(id==='lamp')lightSources.push({x:100+q.x,y:306+q.y,rx:105,ry:65});
      if(bot&&slot==='bed'&&(!id||id==='spacepod'))lightSources.push({x:640+q.x,y:304+q.y,rx:100,ry:55});
      // Known open bed/dock illustrations have a safe visible surface. Other furniture
      // (tents, enclosed pods, legacy beds) uses the floor beside it instead.
      let layer;
      if(foreground&&foreground!==scene&&g.cloneNode){const clone=g.cloneNode(true);foreground.appendChild(clone);clone.style.visibility='hidden';layer={g,clone,d,front:false};layers.push(layer);}
      if(slot==='bed'&&!bed){restPoint=point((b.x0+b.x1)/2,b.y1+13);
        const open=(!id||(!bot&&id==='basket')||(bot&&id==='spacepod'));
        const geo=bot&&(!id||id==='spacepod')?dockGeometry(id,q):null;
        bed={layer,open,geo,rim:geo?dockFront(foreground,geo):null,seat:geo?geo.seat:{x:(b.x0+b.x1)/2,y:d-30}};}
    });
    let pos=point(400,340),path=[],frame=0,last=0,wait=2200,disposed=false,paused=preferences.paused||weak||reduced,night=preferences.night===null?room.dataset.night==='true':preferences.night,classic=preferences.classic,resting=false,arrival=null,timers=new Set();
    let evoNode=null;
    let pending='',activity='idle',away=false,distance=0,reaction=0,reactionTotal=0,interactionCount=0,originalFacing=false,seated=false,returnPoint=null,transition=null;
    const anim=frameAnimator(actor,p.species,p);actor.classList.toggle('p621-mechanical',bot);
    if(blocks.some(r=>inside(pos,r))){outer:for(let y=bounds.y1;y>=bounds.y0;y-=12)for(let x=bounds.x0;x<=bounds.x1;x+=16){let q={x,y};if(valid(q)&&!blocks.some(r=>inside(q,r))){pos=q;break outer;}}}
    const toyMarkup=floorToy(p.wear&&p.wear.toy,bot),toyPos=toyMarkup?toySpot(blocks,pos):null;
    let prop=null,propFront=null,propHit=null;
    if(toyPos&&document.createElementNS){
      const make=()=>{const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('class','p631-floor-toy');g.setAttribute('transform','translate('+toyPos.x+' '+toyPos.y+')');g.setAttribute('aria-hidden','true');g.innerHTML=toyMarkup;return g;};
      prop=make();scene.appendChild(prop);
      if(foreground){propFront=make();foreground.appendChild(propFront);propFront.style.visibility='hidden';}
    }
    const status=control&&control.querySelector('[data-status]'),btn=n=>control&&control.querySelector('[data-control="'+n+'"]');
    const say=t=>{if(status)status.textContent=t;};
    const paint=()=>{
      actor.style.left=pos.x/W*100+'%';actor.style.top=(pos.y-TOP)/HEIGHT*100+'%';
      const docked=seated&&bed&&bed.geo;
      const docking=docked?(transition?(transition.kind==='wake'?(transition.startDock??1)*(1-transition.t):transition.t):1):0;
      const fitted=docked?1-(1-(bed.geo.w/116)*.48)*docking:seated?(bot?.61:.66):1;
      actor.style.setProperty('--actor-scale',String((.75+(pos.y-bounds.y0)/(bounds.y1-bounds.y0)*.25)*fitted));
      const glow=Math.max(0,...lightSources.map(l=>1-Math.hypot((pos.x-l.x)/l.rx,(pos.y-l.y)/l.ry)));
      actor.style.setProperty('--p64-moonlight',String(Math.round((.88+glow*.12)*1000)/1000));
      if(bed&&bed.rim)bed.rim.style.visibility=docked?'visible':'hidden';
      const elapsed=Math.max(0,reactionTotal-reaction),action=actionPose(activity,elapsed,reduced);
      if(action&&action.flip!==null)actor.classList.toggle('p4b-left',action.flip);
      const pose=motionFrame(activity,away,distance,elapsed,reduced);if(actor.dataset.motion!==activity)actor.dataset.motion=activity;if(actor.dataset.frame!==String(pose))actor.dataset.frame=String(pose);
      anim.draw(pose,activity,away,distance,reduced?0:elapsed);
      actor.classList.toggle('p62-seated',seated);
      if(prop&&propFront){const front=toyPos.y>pos.y;prop.style.visibility=front?'hidden':'';propFront.style.visibility=front?'visible':'hidden';}
      layers.forEach(l=>{const front=l.d>pos.y&&!(seated&&bed&&l===bed.layer);if(front!==l.front){l.front=front;l.g.style.visibility=front?'hidden':'';l.clone.style.visibility=front?'visible':'hidden';}});
    };
    const controlLabel=(name,glyph,text,pressed)=>{const el=btn(name);if(!el)return;el.innerHTML=icon(glyph)+'<span>'+text+'</span>';el.setAttribute('aria-pressed',String(pressed));};
    const light=()=>{room.classList.toggle('p4b-night',night);room.dataset.night=String(night);controlLabel('light',night?'wake':'rest',night?L('白昼','Day'):L('夜晚','Night'),night);};
    const classicLabel=()=>{room.classList.toggle('p5-classic',classic);controlLabel('mode','classic',classic?L('手绘','Illustrated'):L('原装扮','Classic'),classic);};
    const pauseLabel=()=>{controlLabel('pause',paused?'walk':'pause',paused?L('走动','Walk'):L('暂停','Pause'),paused);};
    const restLabel=()=>{const trip=pending==='rest'||(transition&&transition.kind==='rest');controlLabel('rest',trip?'close':resting?'wake':'rest',trip?L('取消','Cancel'):resting?L(bot?'唤醒':'起床','Wake'):L('休息','Rest'),resting);};
    function later(f,ms){let id=setTimeout(()=>{timers.delete(id);if(!disposed)f();},ms);timers.add(id);return id;}
    function finishEvolution(){if(!evoNode)return;evoNode.remove();evoNode=null;room.classList.remove('p65-evolving');}
    function showEvolution(){
      if(!evolution||room.classList.contains('editing'))return;
      evoNode=document.createElement('div');evoNode.className='p65-evolution'+(reduced?' p65-reduced':'');
      evoNode.setAttribute('role','status');evoNode.innerHTML=evolutionMarkup(p,evolution);
      room.appendChild(evoNode);room.classList.add('p65-evolving');
      say(L('进化成功！','Evolution complete!'));later(finishEvolution,reduced?1800:2700);
    }
    function clearReaction(){if(activity==='spin'||activity==='look'||activity==='dance')actor.classList.toggle('p4b-left',originalFacing);reaction=0;reactionTotal=0;}
    function startAction(name,duration=actionDuration[name]||900){
      clearReaction();originalFacing=actor.classList.contains('p4b-left');activity=name;reactionTotal=reaction=reduced?Math.min(duration,450):duration;
    }
    function cancelTrip(){path=[];arrival=null;pending='';restLabel();}
    function leaveBed(){if(seated&&returnPoint)pos={...returnPoint};seated=false;returnPoint=null;transition=null;}
    function rest(on){
      if(!on){clearReaction();leaveBed();resting=false;activity='idle';}
      else {clearReaction();resting=true;activity='sleep';actor.classList.remove('p5-react');actor.classList.remove('p4b-moving');cancelTrip();}
      actor.classList.toggle('p5-resting',on);restLabel();paint();
    }
    function react(kind){
      if(weak)return;
      if(seated||resting)rest(false);
      cancelTrip();actor.classList.remove('p4b-moving');away=false;
      const choices=p.species==='mechdog'?['greet','wag','look','stretch']:['greet','look','stretch'];
      if((p.bond_lv||1)>=7)choices.push('dance');
      const name=kind==='greet'?'greet':kind==='spin'&&(p.bond_lv||1)>=4?'spin':choices[interactionCount++%choices.length];
      startAction(name);wait=2200;
      const labels={greet:bot?L('打招呼','Greeting'):L('开心招手','Waving'),wag:L('摇尾巴','Wagging tail'),look:L('观察四周','Looking around'),stretch:bot?L('自检','Self-check'):L('伸懒腰','Stretching'),spin:L('转圈','Turning'),dance:L('跳舞','Dancing')};
      say(labels[name]);
      actor.classList.remove('p5-react');void actor.offsetWidth;actor.classList.add('p5-react');paint();
      if(prop&&toyPos&&Math.hypot(pos.x-toyPos.x,pos.y-toyPos.y)<100&&!reduced){
        for(const g of [prop,propFront])if(g){g.classList.remove('p631-toy-play');void g.getBoundingClientRect?.();g.classList.add('p631-toy-play');}
        if(propHit){clearTimeout(propHit);timers.delete(propHit);}propHit=later(()=>{for(const g of [prop,propFront])if(g)g.classList.remove('p631-toy-play');propHit=null;},700);
      }

    }
    function move(q,done){
      if(weak)return false;const next=route(pos,q,blocks);
      if(!next.length){say(L('没有可通行路线','No clear path'));return false;}
      arrival=done||null;path=smoothPath(pos,next,blocks);distance=0;return true;
    }
    function arriveRest(){
      const near=Math.hypot(pos.x-restPoint.x,pos.y-restPoint.y)<34;
      if(bed&&!near){pending='';restLabel();activity='idle';say(L('休息区被挡住','Rest area blocked'));return;}
      pending='';away=false;
      if(bed&&bed.open&&((!classic&&anim.ready())||(bot&&bed.geo))){
        returnPoint={...pos};seated=true;if(bot)actor.classList.remove('p4b-left');
        if(!reduced){transition={kind:'rest',from:{...pos},to:bed.seat,t:0};activity=bot?'walk':'react';restLabel();return;}
        pos={...bed.seat};
      }
      rest(true);say(bot?L('待机休息中','Standby'):L('睡觉中','Sleeping'));
    }
    function startRest(){
      if(reduced){const r=route(pos,restPoint,blocks);if(r.length)pos=r.at(-1);else if(bed){say(L('休息区被挡住','Rest area blocked'));return;}arriveRest();return;}
      if(move(restPoint,arriveRest)){pending='rest';paused=false;clearReaction();pauseLabel();restLabel();say(L('走向休息区','Going to rest'));}
    }
    function wake(){
      cancelTrip();away=false;paused=preferences.paused||reduced;wait=2200;clearReaction();
      if(seated&&returnPoint&&!reduced){resting=false;actor.classList.remove('p5-resting');transition={kind:'wake',from:{...pos},to:{...returnPoint},t:0,startDock:transition?transition.t:1};activity='wake';}
      else {rest(false);startAction('wake');}
      restLabel();pauseLabel();say(L('醒来了','Awake'));paint();
    }
    function tick(now){
      if(disposed||!room.isConnected){destroy();return;}
      if(document.hidden||evoNode){last=now;frame=requestAnimationFrame(tick);return;}
      const dt=Math.min(50,now-(last||now));last=now;let moving=false;
      if(transition){
        transition.t=Math.min(1,transition.t+dt/(bot?600:240));
        const t=transition.t;
        const prevPos=pos;
        if(bot){activity='walk';away=transition.kind!=='wake';}
        pos={x:transition.from.x+(transition.to.x-transition.from.x)*t,y:transition.from.y+(transition.to.y-transition.from.y)*t-(bot?0:Math.sin(t*Math.PI)*12)};
        if(bot)distance+=Math.hypot(pos.x-prevPos.x,pos.y-prevPos.y);
        if(t===1){const kind=transition.kind;transition=null;
          if(kind==='wake'){leaveBed();if(bot)startAction('wake');else activity='idle';restLabel();}
          else if(kind==='charge'){startAction('charge',1300);restLabel();}
          else {away=false;rest(true);say(bot?L('待机休息中','Standby'):L('睡觉中','Sleeping'));}
        }
      }else if(reaction>0){
        reaction=Math.max(0,reaction-dt);if(!reaction){if(activity==='charge'&&seated)wake();else{clearReaction();if(weak)rest(true);else activity='idle';say(weak?L('休息中','Resting'):paused?L('已暂停','Paused'):L('自由走动','Free roaming'));}actor.classList.remove('p5-react');}
      }else if(!paused&&!resting){
        if(path.length){const t=path[0],dx=t.x-pos.x,dy=t.y-pos.y,d=Math.hypot(dx,dy),step=dt*.07;
          if(d>.01){moving=true;activity='walk';distance+=Math.min(step,d);if(Math.abs(dx)>.1)actor.classList.toggle('p4b-left',dx<0);away=dy<-.20*Math.abs(dx);}
          if(d<=step){pos={...t};path.shift();if(!path.length){moving=false;activity='idle';wait=2000+Math.random()*3000;let f=arrival;arrival=null;if(f)f();}}
          else pos={x:pos.x+dx/d*step,y:pos.y+dy/d*step};
        }else if(!reduced&&(wait-=dt)<=0){move(point(72+Math.random()*656,185+Math.random()*165));wait=2400;}
      }else if(paused&&!resting)activity='idle';
      actor.classList.toggle('p4b-moving',moving);paint();frame=requestAnimationFrame(tick);
    }
    function destroy(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);timers.forEach(clearTimeout);timers.clear();finishEvolution();anim.destroy();if(prop)prop.remove();if(propFront)propFront.remove();if(bed&&bed.rim)bed.rim.remove();layers.forEach(l=>{l.g.style.visibility="";l.clone.remove();});if(active&&active.destroy===destroy)active=null;}
    function charge(){
      const msg=document.createElement('div');msg.className='p4b-charge';msg.textContent=bot?L('🔋 充电完成','🔋 Charging complete'):L('✓ 喂食完成','✓ Feed complete');room.appendChild(msg);later(()=>msg.remove(),1500);
      if(seated||resting)rest(false);
      cancelTrip();clearReaction();away=false;wait=2200;
      function showCare(){startAction(bot?'charge':'feed',bot?1300:1000);say(bot?L('充电中','Charging'):L('吃东西','Eating'));paint();}
      if(!weak&&!paused&&!reduced){
        if(move(bot?restPoint:point(305,346),()=>{
          pending='';away=false;actor.classList.add('p5-react');
          if(bot&&bed&&bed.open&&((!classic&&anim.ready())||bed.geo)&&Math.hypot(pos.x-restPoint.x,pos.y-restPoint.y)<34){
            returnPoint={...pos};seated=true;actor.classList.remove('p4b-left');transition={kind:'charge',from:{...pos},to:bed.seat,t:0};activity='react';
          }else{showCare();if(!bot){actor.classList.remove('p5-react');actor.classList.toggle('p4b-left',pos.x>305);}}
          say(bot?L('充电站','Charging station'):L('食物区','Food bowl'));paint();
        })){pending='feed';return;}
      }
      showCare();
    }
    // V9.1：技能学会、作品验收通过 → 庆祝一次（从现有日记判断，不另外记进度；第一次打开只记下基准，不补播）
    function celebrate(){
      if(weak||evoNode||disposed)return;
      if(seated||resting)rest(false);
      cancelTrip();actor.classList.remove('p4b-moving');away=false;startAction('celebrate');wait=2600;
      say(L('庆祝！','Celebrating!'));paint();
    }
    (function newWins(){
      const log=Array.isArray(p.log)?p.log:[];if(!p.id)return;
      const key='iot-v91-seen:'+encodeURIComponent(String(p.id));
      const wins=log.filter(x=>x&&x.t&&/作品验收通过|🧠 学会了/.test(String(x.msg||''))).map(x=>String(x.t)).sort();
      const newest=wins.length?wins[wins.length-1]:'';
      let seen=null;try{seen=localStorage.getItem(key);}catch(_){}
      try{if(newest)localStorage.setItem(key,newest);else if(seen===null)localStorage.setItem(key,'');}catch(_){}
      if(seen===null||!newest||newest<=seen||evolution)return;
      later(celebrate,700);
    })();
    active={destroy,react,charge,celebrate,evolving:()=>!!evoNode};
    actor.classList.add('p4b-actor');actor.setAttribute('role','button');actor.tabIndex=0;actor.setAttribute('aria-label',L('与伙伴互动','Interact'));
    actor.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();finishEvolution();if(!weak&&(resting||transition))wake();onPoke();}});
    actor.addEventListener('click',e=>{e.stopPropagation();finishEvolution();if(!weak&&(resting||transition))wake();onPoke();});
    scene.addEventListener('click',e=>{if(evoNode)return;if(weak||e.target.closest('.rmi,.p4b-default-bed'))return;const r=scene.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*HEIGHT+TOP;if(y<bounds.y0||y>bounds.y1||!valid({x,y}))return;cancelTrip();rest(false);reaction=0;actor.classList.remove('p5-react');if(reduced){const q=route(pos,{x,y},blocks);if(q.length){pos=q.at(-1);paint();}return;}if(move({x,y})){paused=false;preferences.paused=false;pauseLabel();}});
    if(control)control.addEventListener('click',e=>{
      const b=e.target.closest('button[data-control]');if(!b)return;finishEvolution();const n=b.dataset.control;
      if(n==='pause'&&!weak){const next=resting||transition||seated?false:!paused;if(resting||transition||seated)wake();paused=next;preferences.paused=paused;if(paused){clearReaction();activity='idle';actor.classList.remove('p5-react');actor.classList.remove('p4b-moving');if(pending)cancelTrip();}pauseLabel();say(paused?L('已暂停','Paused'):L('自由走动','Free roaming'));paint();}
      if(n==='light'){night=!night;preferences.night=night;light();}
      if(n==='mode'){classic=!classic;preferences.classic=classic;if(classic&&seated&&!bot){leaveBed();if(!resting)rest(true);}classicLabel();paint();}
      if(n==='rest'&&!weak){if(transition&&transition.kind==='wake')return;if(resting||transition||seated)wake();else if(pending==='rest'){cancelTrip();activity='idle';wait=3000;say(L('已取消','Cancelled'));paint();}else startRest();}
      if(n==='play'&&!weak){if(resting||transition)wake();onPoke();}

    });
    if(weak){for(const n of ['pause','rest','play'])if(btn(n))btn(n).disabled=true;rest(true);}
    paint();light();classicLabel();pauseLabel();restLabel();(function clock(){later(()=>{const h=new Date().getHours(),n=h<7||h>=18;if(preferences.night===null&&n!==night){night=n;light();}clock();},60000);})();say(weak?L('休息中','Resting'):paused?L('已暂停','Paused'):L('自由走动','Free roaming'));showEvolution();frame=requestAnimationFrame(tick);
  }
  window.PetRoom4B={icon,say,askHTML,popup,closePopup,gearReady:()=>!!GEAR.m,gearSlots:GEAR_SLOTS,gearSVG,gearLoad,gearItem,gearFits,gearWhenReady,gearInner,fillGear,poseSrc,poseList,loadManifests,frameAnimator,celebrate:()=>{if(active&&active.celebrate)active.celebrate();},observeEvolution,evolutionMarkup,evolving:()=>!!(active&&active.evolving()),formStage,formAsset,evolutionGeometry,evolutionDetail,formPalettes,lighting,growth,faceFit,floorToy,toySpot,wardrobe,shopPreview,gait,gaitSVG,dockGeometry,motionFrame,actionPose,smoothPath,shell,bowl,depth,footprint,findSpot,layout,overlaps,wallOverlap,decoration,route,point,inside,valid,offset,character,mount,stop,top:TOP,height:HEIGHT,nightDefault(hr){return preferences.night===null?(hr<7||hr>=18):preferences.night;},react(kind){if(active)active.react(kind);},charge(){if(active)active.charge();}};
})();
