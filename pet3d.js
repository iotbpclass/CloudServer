/* Original low-poly rounded robot companions. Uses the same pinned Three.js import map as Boss Battle.
   WebGL is optional; the existing SVG is always kept as an accessible fallback. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createPet3D(host,p){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const disposables=new Set();
  const keep=x=>(disposables.add(x),x);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(34,1,0.1,30);
  camera.position.set(0,3.3,8.6);camera.lookAt(0,1.38,0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
  renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  const main=new THREE.Group(),body=new THREE.Group();main.add(body);scene.add(main);
  const sp=p.species,stage=Math.max(0,Math.min(4,Number(p.stage)||0));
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
  const legs=[],arms=[],rotors=[],wheels=[],eyes=[];
  let head,headY,headZ,frontZ,chestY;
  function face(g,w,h,z){
    box(g,0,0,z,w,h,.17,dark,.12);
    for(const x of [-w*.23,w*.23])eyes.push(box(g,x,h*.08,z+.095,w*.13,h*.31,.045,glow,.05));
    box(g,0,-h*.24,z+.09,w*.18,.035,.035,glow,.01);
  }
  function antenna(g,x,y,z){cyl(g,x,y+.17,z,.047,.34,joint);ball(g,x,y+.36,z,.105,glow);}
  function leg(g,x,y,z,len){const l=group(g,x,y,z);ball(l,0,0,0,.17,joint);box(l,0,-len*.40,0,.24,len*.64,.26,shell,.09);box(l,0,-len*.83,.07,.36,.20,.46,ivory,.09);legs.push(l);return l;}
  if(sp==='drone'){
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
  if(stage===0){box(body,0,chestY+.22,-.55,.60,.36,.19,joint,.06);box(body,0,chestY+.22,-.66,.36,.11,.05,gold,.02);}
  if(stage>=2)for(let s of [-1,1])box(body,s*.44,chestY,.48,.13,.34,.09,trim,.04);
  if(stage>=3){box(body,0,chestY,-.55,.75,.50,.24,joint,.11);for(let s of [-1,1])box(body,s*.36,chestY,-.67,.14,.38,.05,glow,.03);}
  if(stage===4){for(let s of [-1,1]){let b=box(head,s*.48,.46,-.13,.13,.35,.27,gold,.04);b.rotation.z=-s*.20;}}
  // Attachments correspond to the existing wear slots. Original SVG retains exact legacy details.
  const wear=p.wear||{},hat=wear.hat,neck=wear.neck,faceId=wear.face,back=wear.back,toy=wear.toy;
  const headTop=sp==='drone'?.22:sp==='tank'?.29:.50;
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
  if(Number(p.bond_lv)>=10){const halo=mesh(head,new THREE.TorusGeometry(.43,.035,8,32),gold,0,headTop+.45,0);halo.rotation.x=Math.PI/2;}
  let disposed=false,lost=false,reaction=0,reactKind='jump',w=0,h=0;
  const canvas=renderer.domElement;canvas.className='p4b-canvas';canvas.setAttribute('aria-hidden','true');
  const lostHandler=e=>{e.preventDefault();lost=true;};canvas.addEventListener('webglcontextlost',lostHandler);
  host.appendChild(canvas);
  function draw(now,yaw,moving,night,still){
    if(disposed||lost)throw Error('WebGL unavailable');
    const width=Math.max(1,Math.round(host.clientWidth)),height=Math.max(1,Math.round(host.clientHeight));
    if(width!==w||height!==h){w=width;h=height;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
    const t=now/1000,walk=moving&&!still,beat=walk?Math.sin(t*11):0;
    main.rotation.y=yaw+(reaction>now&&!still&&reactKind==='spin'?(1-(reaction-now)/650)*Math.PI*2:0);main.position.y=(sp==='drone'?.50+(still?0:Math.sin(t*2.1)*.09):0)+(reaction>now&&!still?Math.sin((reaction-now)/650*Math.PI)*.35:0);
    head.rotation.y=still?0:Math.sin(t*.9)*.09;
    legs.forEach((l,i)=>{l.rotation.x=beat*(i%2?1:-1)*.55;});
    arms.forEach((a,i)=>{a.rotation.x=beat*(i%2?-1:1)*.42;a.rotation.z=reaction>now&&!still?(i?-.52:.52):0;});
    rotors.forEach(r=>{if(!still)r.rotation.y=t*(walk?21:10);});wheels.forEach(r=>{if(walk)r.rotation.x=t*7;});
    const blink=!still&&t%4.6>4.46;eyes.forEach(e=>e.scale.y=blink?.13:1);
    key.intensity=night?1.2:3.1;hemi.intensity=night?1.25:2.2;glow.emissiveIntensity=night?1.5:.65;
    renderer.render(scene,camera);
  }
  return {draw,react(kind){reactKind=kind||'jump';reaction=performance.now()+650},dispose(){if(disposed)return;disposed=true;canvas.removeEventListener('webglcontextlost',lostHandler);disposables.forEach(x=>x.dispose());renderer.dispose();renderer.forceContextLoss();canvas.remove();}};
}
