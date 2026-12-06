/* Original rounded 3D animal and robot companions. Uses the same pinned Three.js import map as Boss Battle.
   WebGL is optional; the existing SVG is always kept as an accessible fallback. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createPet3D(host,p){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const disposables=new Set();
  const keep=x=>(disposables.add(x),x);
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2,2,2,-2,0.1,40);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
  renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  const main=new THREE.Group(),body=new THREE.Group();main.add(body);scene.add(main);
  const sp=p.species,animal=['dog','cat','rabbit'].includes(sp),stage=Math.max(0,Math.min(4,Number(p.stage)||0));
  const palette={robot:[0x9ccddd,0x21b5ad],mechdog:[0xf5b36b,0x24bde3],tank:[0x93ad78,0xffc94c],drone:[0xe0e5ee,0xf66e8b],mecha:[0xa89bdf,0xffcf78]};
  const [color,accent]=palette[sp]||palette.robot;
  const material=(c,metal=.2,rough=.38,emit=0)=>keep(new THREE.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,emissive:emit,emissiveIntensity:emit?.65:0}));
  const shell=material(color,.48,.32),ivory=material(0xe7eef1,.28,.34),joint=material(0x26384a,.4,.5),dark=material(0x132533,.3,.25),trim=material(accent,.3,.35),glow=material(accent,.12,.3,accent),gold=material(0xf5c75c,.4,.32);
  const hemi=new THREE.HemisphereLight(0xe6f7ff,0x536277,2.2),key=new THREE.DirectionalLight(0xfff1d6,3.1),rim=new THREE.DirectionalLight(0x89ceff,1.6);
  key.position.set(-4,7,5);rim.position.set(4,4,-5);scene.add(hemi,key,rim);
  function mesh(g,geo,mat,x,y,z){const o=new THREE.Mesh(keep(geo),mat);o.position.set(x,y,z);g.add(o);return o;}
  function box(g,x,y,z,w,h,d,m,r=.09){return mesh(g,new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/2,h/2,d/2)),m,x,y,z);}
  function ball(g,x,y,z,r,m,sx=1,sy=1,sz=1){let o=mesh(g,new THREE.SphereGeometry(r,16,12),m,x,y,z);o.scale.set(sx,sy,sz);return o;}
  function cyl(g,x,y,z,r,h,m,axis='y',r2=r){let o=mesh(g,new THREE.CylinderGeometry(r,r2,h,16),m,x,y,z);if(axis==='x')o.rotation.z=Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;return o;}
  function group(g,x,y,z){const o=new THREE.Group();o.position.set(x,y,z);g.add(o);return o;}
  const legs=[],arms=[],rotors=[],wheels=[],eyes=[],ears=[];let animalTail=null;
  let head,headY,headZ,frontZ,chestY;
  function face(g,w,h,z){
    box(g,0,0,z,w,h,.17,dark,.12);
    for(const x of [-w*.23,w*.23])eyes.push(box(g,x,h*.08,z+.095,w*.13,h*.31,.045,glow,.05));
    box(g,0,-h*.24,z+.09,w*.18,.035,.035,glow,.01);
  }
  function antenna(g,x,y,z){cyl(g,x,y+.17,z,.047,.34,joint);ball(g,x,y+.36,z,.105,glow);}
  function leg(g,x,y,z,len){const l=group(g,x,y,z);ball(l,0,0,0,.17,joint);box(l,0,-len*.40,0,.24,len*.64,.26,shell,.09);box(l,0,-len*.83,.07,.36,.20,.46,ivory,.09);legs.push(l);return l;}
  if(animal){
    const furColor={dog:[0xe9b872,0xf8ddb0,0xb9773f],cat:[0xa7b1c6,0xeef1f7,0x6e7891],rabbit:[0xf3eee6,0xffffff,0xd8cfc2]}[sp];
    const fur=material(furColor[0],0,.78),cream=material(furColor[1],0,.82),mark=material(furColor[2],0,.76),pink=material(0xf2aab8,0,.7),ink=material(0x302a35,0,.45),white=material(0xffffff,0,.5);
    const bunny=sp==='rabbit',cat=sp==='cat';
    ball(body,0,.77,-.13,.60,fur,.87,1,1.35);
    ball(body,0,.84,.35,.46,cream,.85,1,.48);
    head=group(body,0,1.48,.43);headY=1.48;headZ=.43;frontZ=.75;chestY=.88;
    ball(head,0,0,0,.63,fur,1.09,.98,.91);
    if(sp==='dog')ball(head,.31,.16,.42,.25,mark,1,1,.52);
    for(const side of [-1,1]){
      const ear=group(head,side*(bunny?.30:.47),.37,-.09);ears.push(ear);
      if(bunny){
        ear.rotation.z=-side*.13;
        ball(ear,0,.42,0,.45,fur,.37,1.37,.31);
        ball(ear,0,.43,.115,.40,pink,.24,1.12,.12);
      }else if(cat){
        const tip=mesh(ear,new THREE.ConeGeometry(.28,.53,24),fur,0,.18,0);tip.scale.set(1,.97,.55);tip.rotation.z=-side*.13;
        const inside=mesh(ear,new THREE.ConeGeometry(.19,.36,20),pink,0,.17,.095);inside.scale.set(.9,1,.24);inside.rotation.z=-side*.13;
      }else{
        ear.rotation.z=side*.18;
        ball(ear,side*.12,-.23,0,.37,mark,.64,1.22,.50);
      }
      const eye=group(head,side*.245,.055,.50);eyes.push(eye);
      ball(eye,0,0,0,.112,ink,.92,1.18,.47);
      ball(eye,-.028,.035,.044,.032,white,1,1,.6);
      ball(head,side*.38,-.14,.44,.092,pink,1,.62,.33);
      ball(head,side*.135,-.20,.49,.20,cream,1,.83,.69);
      if(cat)for(let i=0;i<3;i++){const whisker=box(head,side*.44,-.15-i*.065,.49,.27,.014,.014,mark,.007);whisker.rotation.z=side*(.12-i*.15);}
    }
    ball(head,0,-.13,.67,.09,sp==='dog'?ink:pink,1,.67,.63);
    ball(head,0,-.30,.60,.082,ink,1,.43,.45);
    if(bunny)box(head,0,-.35,.63,.12,.12,.07,white,.025);
    if(cat)for(let i=-1;i<=1;i++){let stripe=box(head,i*.115,.45,.39,.035,.13,.033,mark,.015);stripe.rotation.z=-i*.14;}
    for(let side of [-1,1])for(let z of [-.54,.33]){
      const l=group(body,side*.34,.44,z);legs.push(l);
      ball(l,0,-.16,0,.23,fur,.77,1.12,.84);
      ball(l,0,-.33,.045,.23,cream,.86,.57,1.07);
    }
    animalTail=group(body,0,.81,-.89);
    if(bunny)ball(animalTail,0,.05,-.12,.25,cream,1,1,.95);
    else {let a=ball(animalTail,0,.19,-.24,.29,fur,.34,.40,1.22);a.rotation.x=.56;let b=ball(animalTail,0,.49,-.43,.30,cat?mark:cream,.30,1.07,.35);b.rotation.x=.15;}
    if(stage===4)ball(body,0,.85,.64,.13,gold,1,1,.33);
  }else if(sp==='drone'){
    box(body,0,1.04,0,1.30,.50,1.04,shell,.20);head=group(body,0,1.10,.40);headY=1.1;headZ=.40;frontZ=.66;chestY=.93;face(head,.89,.34,.19);
    for(let x of [-1,1])for(let z of [-1,1]){let beam=box(body,x*.75,1.02,z*.50,.93,.16,.16,joint);beam.rotation.y=-x*z*.53;let g=group(body,x*1.05,1.12,z*.76);cyl(g,0,0,0,.34,.13,shell);cyl(g,0,.09,0,.27,.045,dark);let r=group(g,0,.14,0);box(r,0,0,0,.57,.035,.12,ivory,.02);box(r,0,0,0,.12,.035,.57,ivory,.02);rotors.push(r);}
    antenna(body,0,1.31,-.21);
  }else if(sp==='tank'){
    box(body,0,.63,0,1.47,.66,1.45,shell,.17);head=group(body,0,1.20,.13);headY=1.20;headZ=.13;frontZ=.76;chestY=.64;box(head,0,0,0,1.05,.51,.88,ivory,.15);face(head,.82,.35,.43);
    for(let x of [-.78,.78]){box(body,x,.36,0,.46,.61,1.78,joint,.19);for(let z of [-.58,0,.58]){let wheel=cyl(body,x*1.31,.37,z,.235,.10,trim,'x');wheels.push(wheel);cyl(body,x*1.38,.37,z,.095,.06,ivory,'x');}for(let z=-.72;z<=.73;z+=.18)box(body,x,.67,z,.45,.045,.10,ivory,.015);}
    antenna(head,.32,.25,-.20);
  }else if(sp==='mechdog'){
    box(body,0,1.02,-.14,1.03,.71,1.53,shell,.16);head=group(body,0,1.42,.77);headY=1.42;headZ=.77;frontZ=.65;chestY=.95;box(head,0,0,0,.91,.73,.76,ivory,.15);face(head,.75,.40,.36);
    for(let x of [-.47,.47]){let ear=box(head,x,.35,-.08,.22,.50,.27,trim,.07);ear.rotation.z=-x*.5;}
    for(let x of [-.43,.43])for(let z of [-.65,.46])leg(body,x,.82,z,.75);
    let tail=box(body,0,1.33,-1.04,.15,.73,.17,trim,.07);tail.rotation.x=-.83;antenna(head,0,.39,-.1);
  }else{
    const mecha=sp==='mecha',wide=mecha?1.30:1.12;
    box(body,0,1.06,0,wide,.91,.77,shell,.18);box(body,0,1.07,.40,wide*.67,.54,.12,ivory,.09);cyl(body,0,1.08,.48,.15,.105,glow,'z');
    head=group(body,0,2.02,0);headY=2.02;headZ=0;frontZ=.49;chestY=1.06;
    box(head,0,0,0,mecha?1.27:1.48,.93,1.06,ivory,.20);face(head,mecha?1.05:1.22,.60,.49);
    for(const s of [-1,1]){cyl(head,s*(mecha?.66:.77),0,0,.225,.14,trim,'x');cyl(head,s*(mecha?.75:.86),0,0,.12,.07,joint,'x');}
    antenna(head,mecha?.34:0,.48,-.12);
    for(let s of [-1,1]){const a=group(body,s*(wide*.60),1.36,0);ball(a,0,0,0,.20,joint);box(a,s*.12,-.34,0,.32,.63,.34,shell,.12);ball(a,s*.12,-.68,.02,.17,ivory,1,1.05,.85);arms.push(a);leg(body,s*.30,.61,0,.55);}
    if(mecha){for(let s of [-1,1]){box(body,s*.79,1.55,0,.62,.36,.55,trim,.09);box(body,s*.34,.30,.21,.32,.23,.48,gold,.07);}}
  }
  // Progression is visual only: package/prototype scale, then trim, core and upgraded panels.
  const sizes=[.79,.88,.96,1.05,1.13];body.scale.setScalar(sizes[stage]);
  if(!animal&&stage===0){box(body,0,chestY+.22,-.55,.60,.36,.19,joint,.06);box(body,0,chestY+.22,-.66,.36,.11,.05,gold,.02);}
  if(!animal&&stage>=2)for(let s of [-1,1])box(body,s*.44,chestY,.48,.13,.34,.09,trim,.04);
  if(!animal&&stage>=3){box(body,0,chestY,-.55,.75,.50,.24,joint,.11);for(let s of [-1,1])box(body,s*.36,chestY,-.67,.14,.38,.05,glow,.03);}
  if(!animal&&stage===4){for(let s of [-1,1]){let b=box(head,s*.48,.46,-.13,.13,.35,.27,gold,.04);b.rotation.z=-s*.20;}}
  // Attachments correspond to the existing wear slots. Original SVG retains exact legacy details.
  const wear=p.wear||{},hat=wear.hat,neck=wear.neck,faceId=wear.face,back=wear.back,toy=wear.toy;
  const headTop=animal?.63:sp==='drone'?.22:sp==='tank'?.29:.50;
  if(animal){
    const red=material(0xe66c82,0,.76),blue=material(0x4d83c9,0,.73),cloth=material(0xf6c660,0,.80),brown=material(0x75543d,0,.8),green=material(0x62a482,0,.75);
    if(hat){
      if(hat==='cap'||hat==='helmet'){ball(head,0,.54,0,.57,hat==='helmet'?cloth:blue,1,.38,1);box(head,0,.48,.39,.91,.075,.50,hat==='helmet'?cloth:blue,.04);}
      else if(hat==='crown'||hat==='grad'||hat==='goldgrad'){cyl(head,0,.67,0,.32,.15,hat==='grad'?dark:gold);if(hat==='grad'||hat==='goldgrad')box(head,0,.78,0,.74,.07,.74,hat==='grad'?dark:gold,.025);else for(let i=0;i<5;i++){let a=i*Math.PI*2/5;mesh(head,new THREE.ConeGeometry(.10,.25,12),gold,Math.cos(a)*.27,.86,Math.sin(a)*.27);}}
      else if(hat==='flower'){for(let i=0;i<5;i++){let a=i*Math.PI*2/5;ball(head,.43+Math.cos(a)*.11,.45+Math.sin(a)*.11,.33,.09,cloth,1,1,.5);}ball(head,.43,.45,.39,.07,red);}
      else {mesh(head,new THREE.ConeGeometry(.27,.55,24),red,0,.86,0);ball(head,0,1.14,0,.08,cloth);}
    }
    if(neck){
      const collar=mesh(body,new THREE.TorusGeometry(.43,.055,8,32),neck==='scarf'?green:red,0,1.02,.29);collar.rotation.x=Math.PI/2;
      if(neck==='bow'){for(let side of [-1,1]){let b=ball(body,side*.12,.98,.72,.14,red,1,.62,.34);b.rotation.z=side*.25;}ball(body,0,.98,.76,.08,red);}
      else if(neck==='scarf'||neck==='tie')box(body,.12,.76,.69,.18,.42,.08,neck==='scarf'?green:red,.035);
      else ball(body,0,.90,.71,.10,gold,1,1,.5);
    }
    if(faceId){
      if(faceId==='mustache'){for(let side of [-1,1])ball(head,side*.15,-.21,.69,.16,brown,1,.29,.35);}
      else if(faceId==='eyepatch')ball(head,.24,.06,.59,.14,dark,1,1,.28);
      else {for(let side of [-1,1]){if(faceId==='shades')box(head,side*.245,.06,.59,.31,.22,.08,dark,.05);else mesh(head,new THREE.TorusGeometry(.15,.025,8,24),brown,side*.245,.06,.59);}box(head,0,.07,.60,.20,.035,.045,brown,.012);}
    }
    if(back){if(back==='cape')box(body,0,.78,-.76,.91,.75,.09,red,.04);else for(let side of [-1,1]){let wing=ball(body,side*.58,1.03,-.60,.38,back==='rainbow'?blue:ivory,1.16,.66,.26);wing.rotation.z=side*.36;}}
    if(toy){const g=group(body,.70,.28,.51);if(toy==='ball'||toy==='yarn')ball(g,0,0,0,.19,toy==='ball'?ivory:red);else if(toy==='bone'){box(g,0,0,0,.36,.10,.10,ivory,.045);for(let side of [-1,1])for(let j of [-1,1])ball(g,side*.18,j*.06,0,.075,ivory);}
      else if(toy==='duck'){ball(g,0,0,0,.18,cloth,1,.7,1);ball(g,0,.16,.06,.11,cloth);box(g,0,.14,.17,.13,.05,.11,red,.02);}
      else {box(g,0,0,0,.25,.25,.25,blue,.05);box(g,0,.13,0,.26,.045,.26,cloth,.01);}}
  }else{
  if(hat){
    if(hat==='radar'){cyl(head,0,headTop+.12,0,.06,.22,joint);let d=ball(head,0,headTop+.26,0,.31,ivory,1,.20,1);d.rotation.z=.28;ball(head,0,headTop+.31,0,.075,glow);}
    else if(hat==='siren'){box(head,0,headTop+.09,0,.38,.12,.34,joint);ball(head,0,headTop+.19,0,.19,material(0xf04a58,.1,.3,0xef3344),1,.85,1);}
    else if(hat==='headlamp'){box(head,0,headTop-.12,.56,.38,.23,.14,joint);cyl(head,0,headTop-.12,.66,.075,.09,gold,'z');}
    else if(hat==='vfin'){for(let s of [-1,1]){let a=box(head,s*.23,headTop+.15,.13,.13,.48,.12,gold,.03);a.rotation.z=-s*.55;}}
    else if(hat==='cannon'){box(head,0,headTop+.10,0,.35,.20,.36,joint);cyl(head,0,headTop+.17,.30,.08,.50,trim,'z');}
    else if(hat==='helmet'){ball(head,0,headTop-.07,-.03,.61,gold,1.05,.44,1);box(head,0,headTop-.07,.43,1.23,.08,.31,gold,.035);}
    else {cyl(head,0,headTop+.10,0,.29,.14,gold);ball(head,0,headTop+.23,0,.12,trim);}
  }
  if(neck){
    if(neck==='ledbar'){for(let i=0;i<5;i++)box(body,(i-2)*.12,chestY+.20,frontZ,.08,.09,.09,[glow,gold,trim,glow,ivory][i],.02);}
    else if(neck==='chip'){box(body,0,chestY,frontZ+.06,.31,.25,.13,trim,.035);for(let i=0;i<4;i++)for(let s of [-1,1])box(body,(i-1.5)*.07,chestY+s*.15,frontZ+.10,.025,.09,.04,ivory,.01);}
    else {cyl(body,0,chestY,frontZ+.08,.17,.13,neck==='gear'?joint:gold,'z');cyl(body,0,chestY,frontZ+.16,.09,.05,glow,'z');}
  }
  if(faceId){box(head,0,-.03,sp==='drone'?.30:sp==='tank'?.55:sp==='mechdog'?.49:.63,.74,.21,.055,trim,.07);for(let s of [-1,1])box(head,s*.20,-.03,sp==='drone'?.34:sp==='tank'?.59:sp==='mechdog'?.53:.67,.18,.10,.04,glow,.03);}
  if(back){
    const z=-.72;
    if(back==='solar'||back==='jetwing'){for(let s of [-1,1]){let panel=box(body,s*.71,chestY+.35,z,.73,.40,.13,back==='solar'?dark:ivory,.05);panel.rotation.z=s*.17;for(let i=0;i<3;i++)box(body,s*.71+(i-1)*.18,chestY+.35,z-.07,.025,.34,.025,trim,.01);}}
    else if(back==='arm'){let a=box(body,.66,chestY+.45,z,.15,.75,.15,joint,.04);a.rotation.z=-.55;ball(body,.84,chestY+.75,z,.13,gold);}
    else for(let s of [-1,1]){cyl(body,s*.38,chestY,z,.17,.66,back==='plasma'?trim:ivory);cyl(body,s*.38,chestY-.40,z,.105,.12,glow);}
  }
  if(toy){const g=group(body,.79,chestY-.22,.30);g.rotation.z=-.25;if(toy==='wrench'){box(g,0,0,0,.11,.42,.10,ivory);cyl(g,0,.22,0,.19,.09,joint,'z');box(g,0,.25,.055,.13,.13,.04,trim);}
    else if(toy==='screwdriver'){box(g,0,.02,0,.15,.29,.15,gold);box(g,0,.24,0,.055,.25,.055,ivory);}
    else {box(g,0,0,0,.31,.29,.15,joint);box(g,0,.05,.09,.19,.10,.03,glow);}}
  }
  if(Number(p.bond_lv)>=10){const halo=mesh(head,new THREE.TorusGeometry(.43,.035,8,32),gold,0,headTop+.45,0);halo.rotation.x=Math.PI/2;}
  // Orthographic framing fitted to the whole figure, not one generic robot camera.
  // A yaw-independent radial bound protects large ears, wings, rotors and attachments.
  const bounds=new THREE.Box3().setFromObject(body);
  const radius=Math.hypot(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x)),Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z)));
  const tilt=.14,co=Math.cos(tilt),si=Math.sin(tilt);
  const hover=sp==='drone'?.50:0;
  const lower=co*Math.min(0,bounds.min.y+hover)-si*radius;
  const upper=co*(bounds.max.y+hover+.42)+si*radius;
  const fill=[.72,.77,.82,.87,.91][stage];
  function frame(aspect){
    const span=Math.max((upper-lower)/fill,2*radius/(aspect*.73));
    const center=(lower+span*.46)/co;
    camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;
    camera.position.set(0,center+12*Math.tan(tilt),12);camera.lookAt(0,center,0);camera.updateProjectionMatrix();
  }
  let disposed=false,lost=false,reaction=0,reactKind='jump',w=0,h=0;
  const canvas=renderer.domElement;canvas.className='p4b-canvas';canvas.setAttribute('aria-hidden','true');
  const lostHandler=e=>{e.preventDefault();lost=true;};canvas.addEventListener('webglcontextlost',lostHandler);
  host.appendChild(canvas);
  function draw(now,yaw,moving,night,still){
    if(disposed||lost)throw Error('WebGL unavailable');
    const width=Math.max(1,Math.round(host.clientWidth)),height=Math.max(1,Math.round(host.clientHeight));
    if(width!==w||height!==h){w=width;h=height;renderer.setSize(w,h,false);frame(w/h);}
    const t=now/1000,walk=moving&&!still,beat=walk?Math.sin(t*11):0;
    main.rotation.y=yaw+(reaction>now&&!still&&reactKind==='spin'?(1-(reaction-now)/650)*Math.PI*2:0);main.position.y=(sp==='drone'?.50+(still?0:Math.sin(t*2.1)*.09):0)+(reaction>now&&!still?Math.sin((reaction-now)/650*Math.PI)*.35:0);
    head.rotation.y=still?0:Math.sin(t*.9)*.09;
    legs.forEach((l,i)=>{l.rotation.x=beat*(animal?(i===0||i===3?1:-1):(i%2?1:-1))*(animal?.46:.55);});
    if(animalTail)animalTail.rotation.y=still?0:Math.sin(t*(walk?9:4))*(sp==='rabbit'?.12:.42);
    ears.forEach((e,i)=>{if(!still)e.rotation.x=Math.sin(t*2.4+i)*.066;});
    arms.forEach((a,i)=>{a.rotation.x=beat*(i%2?-1:1)*.42;a.rotation.z=reaction>now&&!still?(i?-.52:.52):0;});
    rotors.forEach(r=>{if(!still)r.rotation.y=t*(walk?21:10);});wheels.forEach(r=>{if(walk)r.rotation.x=t*7;});
    const blink=!still&&t%4.6>4.46;eyes.forEach(e=>e.scale.y=blink?.13:1);
    key.intensity=night?1.2:3.1;hemi.intensity=night?1.25:2.2;glow.emissiveIntensity=night?1.5:.65;
    renderer.render(scene,camera);
  }
  return {draw,react(kind){reactKind=kind||'jump';reaction=performance.now()+650},dispose(){if(disposed)return;disposed=true;canvas.removeEventListener('webglcontextlost',lostHandler);disposables.forEach(x=>x.dispose());renderer.dispose();renderer.forceContextLoss();canvas.remove();}};
}
