/* Sculpted 3D animal and original robot companions. Uses the same pinned Three.js import map as Boss Battle.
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
    // Sculpted, continuous surfaces with softly blended coat markings (no external assets).
    const bunny=sp==='rabbit',cat=sp==='cat';
    const tones=bunny?[0xc9ad90,0xf9e8d3,0x8b6c56]:cat?[0x9b948b,0xf1dfca,0x514d49]:[0xc88b49,0xf0d2a0,0x8d542d];
    const fur=keep(new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0}));
    const nose=material(bunny?0x9b6260:cat?0x815857:0x302820,0,.55);
    const iris=material(bunny?0x694032:cat?0x99a653:0x714421,0,.30);
    const pupil=material(0x201a17,0,.18),shine=material(0xfff9ee,0,.30),lid=material(tones[2],0,.9);
    const whiskerMaterial=material(0xd6c4ae,0,.95);
    const smooth=(a,b,x)=>{let t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
    const lin=x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4};
    const rgb=c=>[lin(c>>16&255),lin(c>>8&255),lin(c&255)];
    const [base,light,deep]=tones.map(rgb),rose=rgb(bunny?0xdcaba5:0xbe8f82);
    const coat=(white=0,dark=0)=>[white,dark];
    // Ring coordinates: [axis position, horizontal center, vertical center, two radii].
    // Interpolate anatomy profiles with Catmull-Rom splines and share ring vertices.
    function form(g,rows,axis,pattern,quality=5,sides=32){
      const pos=[],col=[],ind=[],rings=(rows.length-1)*quality+1;
      const sample=(i,j,t)=>{const a=rows[Math.max(0,i-1)][j],b=rows[i][j],c=rows[i+1][j],d=rows[Math.min(rows.length-1,i+2)][j];return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)};
      for(let k=0;k<rings;k++){
        let i=Math.min(rows.length-2,Math.floor(k/quality)),t=k/quality-i;
        const [a,u,v,ru,rv]=[0,1,2,3,4].map(j=>sample(i,j,t));
        for(let n=0;n<sides;n++){
          const theta=n/sides*Math.PI*2,xx=u+Math.max(.001,ru)*Math.cos(theta),yy=v+Math.max(.001,rv)*Math.sin(theta);
          const [x,y,z]=axis==='y'?[xx,a,-yy]:[xx,yy,a];
          pos.push(x,y,z);
          const [w,d,pink=0]=pattern(x,y,z,k/(rings-1),theta),grain=(Math.sin(x*137+y*71+z*109)*Math.sin(x*61-y*139+z*47))*.035;
          for(let j=0;j<3;j++)col.push(Math.max(0,Math.min(1,((base[j]*(1-w)+light[j]*w)*(1-d)+deep[j]*d)*(1-pink)+rose[j]*pink+grain)));
          if(k<rings-1){let a=k*sides+n,b=k*sides+(n+1)%sides,c=(k+1)*sides+n,e=(k+1)*sides+(n+1)%sides;ind.push(a,b,c,b,e,c);}
        }
      }
      // Close both tiny end rings.
      for(let n=1;n<sides-1;n++){ind.push(0,n+1,n);let a=(rings-1)*sides;ind.push(a,a+n,a+n+1);}
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(ind);geo.computeVertexNormals();
      return mesh(g,geo,fur,0,0,0);
    }
    const bodyCoat=(x,y,z)=>coat(1-smooth(.50,.89,y),cat?(.15+.53*smooth(.35,.82,Math.abs(Math.sin((z+.17)*10+x*1.5)))*smooth(.70,1.16,y)):smooth(1.05,1.38,y)*.26);
    if(bunny){
      form(body,[[-.94,0,.80,.015,.025],[-.77,0,.82,.38,.40],[-.40,0,.82,.52,.55],[.02,0,.86,.43,.48],[.38,0,.95,.28,.34],[.57,0,1.05,.10,.13],[.64,0,1.04,.005,.005]],'z',bodyCoat);
    }else{
      form(body,[[-.99,0,.86,.015,.015],[-.84,0,.88,.32,.34],[-.54,0,.94,cat?.36:.42,.42],[-.10,0,.97,cat?.31:.38,.36],[.32,0,.95,cat?.34:.43,.43],[.62,0,1.08,.26,.35],[.79,0,1.21,.12,.20],[.83,0,1.23,.005,.005]],'z',bodyCoat);
    }
    headY=bunny?1.32:1.43;headZ=bunny?.45:.56;head=group(body,0,headY,headZ);frontZ=.72;chestY=.99;
    const faceCoat=(x,y,z)=>{
      const muzzle=(1-smooth(-.25,-.03,y))*smooth(.05,.33,z),blaze=(1-smooth(.075,.23,Math.abs(x)))*smooth(.04,.32,z);
      const stripe=cat?smooth(.45,.85,Math.abs(Math.sin(x*22+y*4)))*smooth(.12,.38,y)*.69:0;
      return coat(Math.max(muzzle,blaze*(cat?.32:bunny?.9:.62)),stripe);
    };
    const headRows=bunny?[[-.40,0,.04,.008,.008],[-.29,0,.04,.30,.34],[-.06,0,.03,.43,.42],[.20,0,-.025,.40,.35],[.39,0,-.12,.23,.22],[.50,0,-.12,.10,.10],[.54,0,-.12,.008,.008]]:
      cat?[[-.40,0,.01,.008,.008],[-.27,0,.02,.34,.33],[-.02,0,.03,.46,.40],[.19,0,.015,.42,.35],[.33,0,-.08,.29,.26],[.44,0,-.15,.16,.14],[.49,0,-.15,.008,.008]]:
      [[-.42,0,.015,.008,.008],[-.30,0,.02,.34,.33],[-.05,0,.025,.45,.41],[.16,0,-.005,.40,.37],[.32,0,-.08,.26,.25],[.52,0,-.12,.22,.16],[.63,0,-.12,.15,.105],[.66,0,-.12,.008,.008]];
    form(head,headRows,'z',faceCoat,6,40);
    for(const side of [-1,1]){
      const ear=group(head,side*(bunny?.23:cat?.30:.36),bunny?.26:cat?.25:.14,-.12);ears.push(ear);
      if(bunny||cat){
        ear.rotation.z=-side*(bunny?.17:.29);
        const h=bunny?1.04:.51,w=bunny?.145:.22;
        form(ear,[[0,0,0,.09,.075],[h*.17,0,0,w,.095],[h*.47,side*.025,.015,w*(bunny?.94:.68),.075],[h*.80,side*.035,.06,w*(bunny?.64:.27),.045],[h,side*.035,.08,.005,.009]],'y',(x,y,z,t,theta)=>[.08,.1,.83*smooth(.16,.45,t)*(1-smooth(.76,.96,t))*smooth(.30,.78,-Math.sin(theta))],6,36);
      }else{
        ear.rotation.z=side*.23;
        form(ear,[[-.64,side*.08,.015,.007,.005],[-.54,side*.12,.02,.14,.070],[-.32,side*.12,.018,.18,.095],[-.08,side*.08,0,.17,.11],[.10,0,0,.10,.085],[.17,0,0,.008,.008]],'y',()=>coat(0,.65),5,32);
      }
      const ex=bunny?.335:cat?.255:.275,ey=bunny?.075:.085,ez=bunny?.233:cat?.30:.28;
      const eye=group(head,side*ex,ey,ez);eye.rotation.y=side*(bunny?.92:cat?.40:.55);eyes.push(eye);
      // Small recessed eyes, visible coloured iris / pupil and a controlled catchlight.
      const socket=ball(head,side*ex,ey,ez-.025,.091,lid,1,.74,.34);socket.rotation.y=side*(bunny?.92:cat?.40:.55);
      ball(eye,0,0,0,bunny?.077:.083,iris,1.05,.77,.40);
      ball(eye,0,0,.030,.059,pupil,cat?.50:.88,.87,.22);
      ball(eye,-.019,.020,.043,.012,shine,1,.75,.45);
      if(cat||bunny){
        for(let i=0;i<3;i++){
          const whisker=box(head,side*(.28+i*.018),-.15-i*.048,bunny?.39:.36,.32,.006,.007,whiskerMaterial,.003);
          whisker.rotation.z=side*(.20-i*.21);whisker.rotation.y=-side*.25;
        }
      }
    }
    const nz=bunny?.515:cat?.465:.65;
    ball(head,0,-.115,nz,.092,nose,bunny?.85:cat?.98:1.25,.63,.54);
    // Mouth line follows the underside of the muzzle, without cartoon cheeks/teeth.
    const mouth=material(0x694b40,0,.92);
    box(head,0,-.20,nz-.045,.013,.070,.012,mouth,.005);
    for(let s of [-1,1]){let lip=ball(head,s*.065,-.241,nz-.08,.074,mouth,1,.13,.16);lip.rotation.z=s*.19;}
    // Legs have distinct shoulder, upper limb, tapering ankle and grounded toe profiles.
    for(const s of [-1,1])for(const rear of [true,false]){
      const y=bunny?(rear?.67:.63):.76,z=rear?-.53:.39;
      const l=group(body,s*(rear?(bunny?.36:.28):.255),y,z);legs.push(l);
      const w=bunny?(rear?.20:.095):cat?.105:.135,len=y-.075;
      form(l,[[-len,0,-.045,.03,.07],[-len+.06,0,-.085,w*.81,w*1.23],[-len+.16,0,-.055,w*.69,w*.84],[-len*.49,0,rear?-.035:.01,w*.80,w*.90],[-len*.18,s*.018,0,w*1.18,w*1.24],[.13,0,0,w*.99,w],[.23,0,0,.008,.008]],'y',(x,y,z)=>coat(1-smooth(-len+.09,-len+.29,y),cat?.12:0),5,24);
      if(bunny&&rear){form(l,[[-.22,0,0,.015,.012],[-.13,0,0,.20,.20],[.10,0,0,.26,.30],[.35,0,0,.17,.22],[.42,0,0,.006,.006]],'y',()=>coat(.07,.12),5,24);}
    }
    animalTail=group(body,0,bunny?.91:.98,-.82);
    if(bunny){
      form(animalTail,[[-.19,0,.15,.008,.008],[-.12,0,.16,.12,.12],[.04,0,.19,.16,.16],[.18,0,.19,.11,.11],[.23,0,.17,.008,.008]],'y',()=>coat(.82,.02),5,24);
    }else{
      const h=cat?.91:.61;
      form(animalTail,[[0,0,0,.11,.11],[.13,0,.14,.12,.11],[h*.55,.025,.32,.10,.10],[h*.85,.07,.37,.075,.077],[h,.12,.34,.065,.065],[h+.045,.14,.32,.036,.036],[h+.060,.15,.31,.005,.005]],'y',(x,y,z,t)=>coat(cat?0:.20,cat?.25+.57*smooth(.22,.8,Math.abs(Math.sin(y*22))):.13),6,28);
    }
    if(stage===4)ball(body,0,.97,.70,.085,gold,1,1,.30);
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
  const headTop=animal?.40:sp==='drone'?.22:sp==='tank'?.29:.50;
  if(animal){
    const red=material(0xe66c82,0,.76),blue=material(0x4d83c9,0,.73),cloth=material(0xf6c660,0,.80),brown=material(0x75543d,0,.8),green=material(0x62a482,0,.75);
    if(hat){
      if(hat==='cap'||hat==='helmet'){ball(head,0,.39,0,.44,hat==='helmet'?cloth:blue,1,.38,1);box(head,0,.36,.30,.74,.065,.41,hat==='helmet'?cloth:blue,.04);}
      else if(hat==='crown'||hat==='grad'||hat==='goldgrad'){cyl(head,0,.48,0,.30,.15,hat==='grad'?dark:gold);if(hat==='grad'||hat==='goldgrad')box(head,0,.59,0,.68,.07,.68,hat==='grad'?dark:gold,.025);else for(let i=0;i<5;i++){let a=i*Math.PI*2/5;mesh(head,new THREE.ConeGeometry(.10,.25,12),gold,Math.cos(a)*.27,.67,Math.sin(a)*.27);}}
      else if(hat==='flower'){for(let i=0;i<5;i++){let a=i*Math.PI*2/5;ball(head,.32+Math.cos(a)*.11,.32+Math.sin(a)*.11,.24,.09,cloth,1,1,.5);}ball(head,.32,.32,.30,.07,red);}
      else {mesh(head,new THREE.ConeGeometry(.27,.55,24),red,0,.65,0);ball(head,0,.93,0,.08,cloth);}
    }
    if(neck){
      const collar=mesh(body,new THREE.TorusGeometry(.32,.039,8,32),neck==='scarf'?green:red,0,1.22,.56);collar.rotation.x=Math.PI/2;
      if(neck==='bow'){for(let side of [-1,1]){let b=ball(body,side*.12,1.16,.89,.14,red,1,.62,.34);b.rotation.z=side*.25;}ball(body,0,1.16,.94,.08,red);}
      else if(neck==='scarf'||neck==='tie')box(body,.12,.97,.83,.18,.42,.08,neck==='scarf'?green:red,.035);
      else ball(body,0,1.08,.88,.10,gold,1,1,.5);
    }
    if(faceId){
      if(faceId==='mustache'){for(let side of [-1,1])ball(head,side*.12,-.21,sp==='dog'?.64:.48,.14,brown,1,.29,.35);}
      else if(faceId==='eyepatch')ball(head,sp==='rabbit'?.335:.26,.085,sp==='rabbit'?.31:.38,.12,dark,1,1,.28);
      else {const x=sp==='rabbit'?.335:.265,z=sp==='rabbit'?.31:.38;for(let side of [-1,1]){let frame=faceId==='shades'?box(head,side*x,.085,z,.25,.17,.06,dark,.04):mesh(head,new THREE.TorusGeometry(.119,.018,8,24),brown,side*x,.085,z);frame.rotation.y=side*(sp==='rabbit'?.85:.45);}box(head,0,.095,z+.04,x*1.4,.026,.032,brown,.012);}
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
    legs.forEach((l,i)=>{
      if(sp==='rabbit')l.rotation.x=walk?Math.sin(t*9+(i%2?1.4:0))*(i%2?.23:.39):0;
      else if(animal)l.rotation.x=walk?Math.sin(t*10+(i===0||i===3?0:Math.PI))*(sp==='cat'?.29:.35):0;
      else l.rotation.x=beat*(i%2?1:-1)*.55;
    });
    if(animal)body.position.y=walk?(sp==='rabbit'?.14*Math.max(0,Math.sin(t*9)):.025*Math.abs(beat)):0;
    if(animalTail)animalTail.rotation.y=still?0:Math.sin(t*(walk?9:4))*(sp==='rabbit'?.12:.42);
    ears.forEach((e,i)=>{e.rotation.x=still?0:Math.sin(t*(walk?7:2.4)+i)*(.045+(walk?.055:0));});
    arms.forEach((a,i)=>{a.rotation.x=beat*(i%2?-1:1)*.42;a.rotation.z=reaction>now&&!still?(i?-.52:.52):0;});
    rotors.forEach(r=>{if(!still)r.rotation.y=t*(walk?21:10);});wheels.forEach(r=>{if(walk)r.rotation.x=t*7;});
    const blink=!still&&t%4.6>4.46;eyes.forEach(e=>e.scale.y=blink?.13:1);
    key.intensity=animal?(night?1.15:2.55):(night?1.2:3.1);hemi.intensity=animal?(night?1.15:1.75):(night?1.25:2.2);rim.intensity=animal?.85:1.6;glow.emissiveIntensity=night?1.5:.65;
    renderer.render(scene,camera);
  }
  return {draw,react(kind){reactKind=kind||'jump';reaction=performance.now()+650},dispose(){if(disposed)return;disposed=true;canvas.removeEventListener('webglcontextlost',lostHandler);disposables.forEach(x=>x.dispose());renderer.dispose();renderer.forceContextLoss();canvas.remove();}};
}
