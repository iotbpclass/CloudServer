// 自动工程实作课：Boss 战的 3D 场地和怪物（2.5D：怪物 3D，宠物是网页上的 2D 图）
// quiz.js 用 import("./boss3d.js") 载入（index.html 的 importmap 把 three 指到 jsdelivr）；载入失败或电脑跑不动 WebGL，就退回原本的 2D Boss。
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
// 一般版 / 强化版的颜色
const PAL = [
  { metal: 0x9fb3c8, dark: 0x1e293b, neon: 0x22d3ee, acc: 0xff6b35, eye: 0xff2d55, glass: 0x67e8f9 },
  { metal: 0x7c6a9e, dark: 0x1a1030, neon: 0xff3df0, acc: 0xffc021, eye: 0xff1f3d, glass: 0xf0abfc }
];
function mats(p) {
  return {
    metal: new THREE.MeshStandardMaterial({ color: p.metal, metalness: .9, roughness: .3, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: p.dark, metalness: .8, roughness: .4, flatShading: true }),
    neon: new THREE.MeshBasicMaterial({ color: C(p.neon, 2.2) }),
    acc: new THREE.MeshBasicMaterial({ color: C(p.acc, 2.5) }),
    eye: new THREE.MeshBasicMaterial({ color: C(p.eye, 3) }),
    line: new THREE.LineBasicMaterial({ color: C(p.neon, 2) }),
    p
  };
}
const edges = (mesh, mat) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), mat); l.position.copy(mesh.position); l.rotation.copy(mesh.rotation); l.scale.copy(mesh.scale); return l; };
function angryEyes(g, M, x, y, z, w = .7, gap = .55, tilt = .35) {
  const out = [];
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, .17, .12), M.eye); e.position.set(s * gap, y, z); e.rotation.z = s * -tilt; g.add(e); out.push(e); }
  return out;
}
// 机械手臂（大 Boss 共用）
function arm(g, M, side, y, len = 1.8, x0 = 1.15) {
  const a = new THREE.Group(); a.position.set(side * x0, y, 0); g.add(a);
  a.add(new THREE.Mesh(new THREE.SphereGeometry(.3, 8, 6), M.acc));
  const up = new THREE.Mesh(new THREE.CylinderGeometry(.24, .3, len, 6), M.metal); up.position.set(side * .8, .55, 0); up.rotation.z = side * -1.0; a.add(up); a.add(edges(up, M.line));
  const j2 = new THREE.Mesh(new THREE.SphereGeometry(.26, 8, 6), M.acc); j2.position.set(side * 1.55, 1.05, 0); a.add(j2);
  const fore = new THREE.Group(); fore.position.copy(j2.position); a.add(fore);
  const lo = new THREE.Mesh(new THREE.CylinderGeometry(.2, .24, 1.5, 6), M.metal); lo.position.set(side * .25, .7, .2); lo.rotation.set(-.3, 0, side * -.35); fore.add(lo);
  for (const k of [-1, 1]) { const cl = new THREE.Mesh(new THREE.ConeGeometry(.12, .7, 5), M.metal); cl.position.set(side * .5 + k * .14, 1.55, .45); cl.rotation.set(-.3, 0, k * .4); fore.add(cl); }
  return { a, fore, side };
}
function armTick(arms, t, atk) { arms.forEach((r, i) => { r.a.rotation.z = Math.sin(t * 1.8 + i * Math.PI) * .18 + atk * r.side * -.9; r.fore.rotation.x = Math.sin(t * 2.2 + i) * .25 - atk * 1.2; }); }
// 强化版：头上一圈尖刺 + 一对角
function spikes(g, M, y, r, n = 10) {
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(.16, .7, 5), i % 2 ? M.acc : M.metal); c.position.set(Math.cos(a) * r, y, Math.sin(a) * r); c.rotation.set(Math.sin(a) * .5, 0, -Math.cos(a) * .5); g.add(c); }
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(.25, 1.4, 6), M.acc); h.position.set(s * r * .6, y + .5, 0); h.rotation.z = s * -.6; g.add(h); }
}

/* ======================= 6 只大 Boss ======================= */
const BOSS = {
  // 💡 坏掉的巨型灯泡
  bulb(M, tier) {
    const g = new THREE.Group(), p = M.p;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.45, .7, .5, 8), new THREE.MeshStandardMaterial({ color: p.acc, emissive: p.acc, emissiveIntensity: 3, flatShading: true })); cap.position.y = .25; g.add(cap);
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.05 + i * .06, 1.05 + i * .06, .28, 10), i % 2 ? M.dark : M.metal); t.position.y = .65 + i * .3; g.add(t);
      const th = new THREE.Mesh(new THREE.TorusGeometry(1.12 + i * .06, .05, 6, 20), M.neon); th.rotation.x = Math.PI / 2; th.position.y = .79 + i * .3; g.add(th);
    }
    const holder = new THREE.Group(); holder.position.y = 4; holder.scale.set(1, 1.12, 1); g.add(holder);
    const bg = new THREE.IcosahedronGeometry(2.3, 1);
    const bulb = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: p.glass, emissive: p.neon, emissiveIntensity: .25, transparent: true, opacity: .22, roughness: .05, flatShading: true, side: THREE.DoubleSide, depthWrite: false }));
    holder.add(bulb); holder.add(new THREE.LineSegments(new THREE.EdgesGeometry(bg), new THREE.LineBasicMaterial({ color: C(p.glass, 1.6), transparent: true, opacity: .85 })));
    const crackM = new THREE.LineBasicMaterial({ color: C(0xffffff, 3) });
    const crack = (a, b, n, seed) => { const pts = []; let r = seed; for (let i = 0; i <= n; i++) { const t = i / n; r = (r * 9301 + 49297) % 233280; const j = (r / 233280 - .5) * .5; pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(j, j * .6, 0)).normalize().multiplyScalar(2.33)); } holder.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackM)); };
    crack(new THREE.Vector3(.9, 1.6, 1.4), new THREE.Vector3(.2, -.4, 2.2), 9, 7); crack(new THREE.Vector3(.5, .6, 2), new THREE.Vector3(1.8, .1, 1.3), 6, 11); crack(new THREE.Vector3(-1.4, 1.2, 1.5), new THREE.Vector3(-.6, .2, 2.1), 6, 3);
    class H extends THREE.Curve { getPoint(t) { const a = t * Math.PI * 10; return new THREE.Vector3(Math.cos(a) * .35, t * 1.6 - .8, Math.sin(a) * .35); } }
    const filM = new THREE.MeshBasicMaterial({ color: C(0xffb020, 3) }); const fil = new THREE.Mesh(new THREE.TubeGeometry(new H(), 200, .05, 6), filM); fil.position.y = -.3; holder.add(fil);
    for (const x of [-.33, .33]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 2.2, 6), M.metal); s.position.set(x, -1.4, 0); holder.add(s); }
    const eyes = angryEyes(holder, M, 0, .85, 1.75);
    const arms = [arm(g, M, -1, 1.3), arm(g, M, 1, 1.3)];
    if (tier >= 2) spikes(g, M, 6.6, 1.2);
    return { g, core: new THREE.Vector3(0, 4, 0), style: "bolt", hurtFx: "glass", tick(t, s) {
      const f = (Math.random() < .06 || (s.hurt && Math.random() < .5)) ? .2 : 1, k = 3 + s.charge * 4;
      filM.color.setRGB(k, (.69 * f + .2) * k, .4 * (1 - s.charge) + s.charge * 1.5); bulb.material.emissiveIntensity = .25 + s.hurt * 1.4 + s.charge;
      holder.rotation.z = s.hurt ? Math.sin(t * 60) * .05 * s.hurt : 0; armTick(arms, t, s.atk); eyes.forEach(e => e.scale.y = 1 + s.charge * .8); } };
  },
  // 🔘 按钮巨兽
  button(M, tier) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 2.6), M.dark); body.position.y = 2.2; g.add(body); g.add(edges(body, M.line));
    const plate = new THREE.Mesh(new THREE.BoxGeometry(3.7, .35, 2.9), M.metal); plate.position.y = 3.65; g.add(plate); g.add(edges(plate, M.line));
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, .4, 16), M.metal); ring.position.y = 4.0; g.add(ring);
    const domeM = new THREE.MeshStandardMaterial({ color: 0xff2040, emissive: 0xff2040, emissiveIntensity: 1.2, flatShading: true, roughness: .3 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeM); dome.position.y = 4.15; g.add(dome);
    const face = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, .1), new THREE.MeshStandardMaterial({ color: 0x050a14, metalness: .3, roughness: .6 })); face.position.set(0, 2.4, 1.31); g.add(face);
    const eyes = angryEyes(g, M, 0, 2.75, 1.38, .8, .62, .3);
    for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(.22, .3, .08), M.acc); t.position.set(-.75 + i * .3, 1.95, 1.38); g.add(t); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.6, .9, .6), M.metal); l.position.set(sx * 1.2, .45, sz * .8); g.add(l); g.add(edges(l, M.line)); }
    const fists = [];
    for (const s of [-1, 1]) {
      const a = new THREE.Group(); a.position.set(s * 1.85, 2.6, 0); g.add(a);
      const pis = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, 1.6, 8), M.metal); pis.rotation.z = Math.PI / 2; pis.position.x = s * .8; a.add(pis);
      const fist = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, .8), M.dark); fist.position.x = s * 1.7; a.add(fist); a.add(edges(fist, M.neon)); fists.push({ a, fist, s });
    }
    if (tier >= 2) spikes(g, M, 4.2, 1.9, 12);
    return { g, core: new THREE.Vector3(0, 3.2, 0), style: "wave", hurtFx: "sparks", tick(t, s) {
      const press = s.rel ? Math.max(0, 1 - s.rel * 3) : 0;
      dome.position.y = 4.15 - (Math.sin(t * 2) > .92 ? .25 : 0) + s.charge * .5 - press * .6; domeM.emissiveIntensity = 1.2 + Math.sin(t * 6) * .4 + s.charge * 4 + s.hurt * 3 + press * 6;
      domeM.color.setHex(s.hurt > .3 && Math.sin(t * 40) > 0 ? 0xffffff : 0xff2040);
      body.scale.y = 1 - s.hurt * .12 - press * .1; body.scale.x = 1 + s.hurt * .06;
      fists.forEach((f, i) => { f.fist.position.x = f.s * (1.7 + Math.max(0, Math.sin(t * 2.5 + i * 2)) * .3 + s.atk * .9); f.a.rotation.z = f.s * (Math.sin(t * 1.6 + i) * .12 - s.atk * .4); });
      eyes.forEach(e => e.scale.y = 1 + s.charge);
    } };
  },
  // 🐙 电线章鱼
  octo(M, tier) {
    const g = new THREE.Group();
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), M.dark); head.position.y = 4; head.scale.set(1, 1.15, 1); g.add(head); g.add(edges(head, M.line));
    const visor = new THREE.Mesh(new THREE.TorusGeometry(1.55, .09, 6, 32, Math.PI * .9), M.neon); visor.position.set(0, 3.9, 0); visor.rotation.set(0, Math.PI * .05, Math.PI * 1.05); g.add(visor);
    const eyes = angryEyes(g, M, 0, 4.0, 1.55, .6, .5, .4);
    const cols = [0xef4444, 0x111827, 0xfacc15, 0x3b82f6, 0x22c55e, 0xf97316, 0xa855f7, 0xe5e7eb];
    const tents = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + .2, root = new THREE.Group(); root.position.set(Math.cos(a) * 1.1, 2.7, Math.sin(a) * 1.1); root.rotation.y = -a; g.add(root);
      const segs = []; let par = root; const m = new THREE.MeshStandardMaterial({ color: cols[i], roughness: .5, flatShading: true });
      for (let k = 0; k < 6; k++) { const j = new THREE.Group(); j.position.x = k ? .48 : .1; par.add(j); const cy = new THREE.Mesh(new THREE.CylinderGeometry(.16 - k * .018, .18 - k * .018, .5, 6), m); cy.rotation.z = Math.PI / 2; cy.position.x = .24; j.add(cy); segs.push(j); par = j; }
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.08, .3, 5), M.acc); tip.rotation.z = -Math.PI / 2; tip.position.x = .6; par.add(tip);
      tents.push({ segs, ph: i * .8 });
    }
    if (tier >= 2) spikes(g, M, 5.9, 1.0);
    return { g, core: new THREE.Vector3(0, 4, 0), style: "whip", hurtFx: "sparks", tick(t, s) {
      tents.forEach((tn, i) => tn.segs.forEach((j, k) => {
        const front = Math.cos(i / 8 * Math.PI * 2 + .2 - Math.PI / 2) > 0 ? 1 : .4;
        j.rotation.z = -.35 + Math.sin(t * 2.2 + tn.ph + k * .7) * .25 + s.charge * .35 - s.atk * front * (k === 0 ? 1.2 : .25) + s.hurt * .5;
        j.rotation.y = Math.sin(t * 1.3 + tn.ph + k) * .15; }));
      head.rotation.y = s.hurt ? Math.sin(t * 50) * .2 * s.hurt : Math.sin(t * .6) * .1;
      visor.material.color.copy(C(M.p.neon, 2.2 + s.charge * 3)); eyes.forEach(e => e.scale.y = 1 + s.charge);
    } };
  },
  // 👁️ 传感器眼魔
  eye(M, tier) {
    const g = new THREE.Group(); const core = new THREE.Group(); core.position.y = 4; g.add(core);
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 2), new THREE.MeshStandardMaterial({ color: 0xe8eef5, emissive: 0x334155, emissiveIntensity: .6, metalness: .15, roughness: .45, flatShading: true })); core.add(ball);
    const irisG = new THREE.Group(); irisG.position.z = 1.72; core.add(irisG);
    const iris = new THREE.Mesh(new THREE.CylinderGeometry(.95, .95, .12, 24), new THREE.MeshBasicMaterial({ color: C(M.p.neon, 1.6) })); iris.rotation.x = Math.PI / 2; irisG.add(iris);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.75, .05, 6, 32), M.acc); ring.position.z = .08; irisG.add(ring);
    const pupilM = new THREE.MeshBasicMaterial({ color: C(M.p.eye, 3) }); const pupil = new THREE.Mesh(new THREE.CylinderGeometry(.38, .38, .14, 20), pupilM); pupil.rotation.x = Math.PI / 2; pupil.position.z = .06; irisG.add(pupil);
    const lidM = M.dark; const lids = [];
    for (const s of [1, -1]) { const lid = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 8, 0, Math.PI * 2, 0, Math.PI * .42), lidM); lid.rotation.x = s > 0 ? -.2 : Math.PI + .2; core.add(lid); lids.push({ lid, s }); }
    const mods = [];
    for (let i = 0; i < 3; i++) { const m = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(.9, .45, .2), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, flatShading: true })); m.add(b); for (const x of [-.22, .22]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .25, 12), M.metal); c.rotation.x = Math.PI / 2; c.position.set(x, 0, .18); m.add(c); } g.add(m); mods.push(m); }
    const beamM = new THREE.MeshBasicMaterial({ color: C(M.p.eye, 3), transparent: true, opacity: .55 }); const beam = new THREE.Mesh(new THREE.CylinderGeometry(.03, .09, 6, 6), beamM); beam.position.set(0, -3, 0); const beamG = new THREE.Group(); beamG.position.set(0, 4, 1.8); beamG.add(beam); g.add(beamG);
    for (let i = 0; i < 3; i++) { const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(Math.sin(i * 2.1) * (.6 + t * .8), 2.3 - t * 2, Math.cos(i * 2.1) * (.6 + t * .8))); } g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .08, 5), M.metal)); }
    if (tier >= 2) spikes(g, M, 6.1, 1.2);
    return { g, core: new THREE.Vector3(0, 4, 0), style: "laser", hurtFx: "glass", tick(t, s) {
      irisG.position.x = Math.sin(t * .9) * .25; irisG.position.y = Math.sin(t * 1.3) * .15;
      const open = .2 + (Math.sin(t * .7) > .97 ? .25 : 0) - s.charge * .25 + s.hurt * .55; lids.forEach(l => l.lid.rotation.x = l.s > 0 ? -open : Math.PI + open);
      pupil.scale.setScalar(1 - s.charge * .5 + s.hurt * .4); pupilM.color.copy(C(M.p.eye, 3 + s.charge * 5 + s.atk * 4));
      core.rotation.z = s.hurt ? Math.sin(t * 55) * .12 * s.hurt : 0;
      mods.forEach((m, i) => { const a = t * .8 + i * 2.1; m.position.set(Math.cos(a) * 3, 4.5 + Math.sin(t * 2 + i) * .4, Math.sin(a) * 3); m.lookAt(0, 4, 0); });
      const aim = s.charge || s.atk; beamG.rotation.z = aim ? Math.sin(t * 2.4) * .2 : Math.sin(t * 1.1) * .5; beamG.rotation.x = aim ? 1.25 : .5 + Math.sin(t * .8) * .2;
      beamM.opacity = .35 + Math.random() * .3 + s.charge * .4; beam.scale.set(1 + s.atk * 3, 1, 1 + s.atk * 3);
    } };
  },
  // ⚙️ 齿轮马达兽
  gear(M, tier) {
    const g = new THREE.Group();
    const gearGeo = (r, teeth, th) => { const sh = new THREE.Shape(); for (let i = 0; i < teeth * 2; i++) { const a = i / (teeth * 2) * Math.PI * 2, rr = i % 2 ? r : r * 1.18; const a2 = (i + 1) / (teeth * 2) * Math.PI * 2; if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); sh.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr); } const hole = new THREE.Path(); hole.absarc(0, 0, r * .3, 0, Math.PI * 2); sh.holes.push(hole); const geo = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false }); geo.center(); return geo; };
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 2.6, 10), M.metal); torso.position.y = 2.2; g.add(torso); g.add(edges(torso, M.line));
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(1.36 + i * .025, .06, 6, 24), i % 2 ? M.acc : new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: .9, roughness: .3 })); c.rotation.x = Math.PI / 2; c.position.y = 1.4 + i * .4; g.add(c); }
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1.4), M.dark); head.position.y = 4.1; g.add(head); g.add(edges(head, M.line));
    const eyes = angryEyes(g, M, 0, 4.2, .72, .55, .42, .35);
    const gears = [];
    [[0, 3.6, -1.3, 1.6, 14, .3, 1], [-2.2, 2.6, -.6, 1.0, 10, .25, -1.6], [2.2, 2.9, -.6, 1.15, 11, .25, -1.4], [0, 5.2, -.3, .7, 8, .2, 2.2]].forEach(([x, y, z, r, n, th, sp]) => {
      const mat = (sp > 0 ? M.metal : M.dark).clone(); mat.emissive = new THREE.Color(0xff3a00); mat.emissiveIntensity = 0;
      const m = new THREE.Mesh(gearGeo(r, n, th), mat); m.position.set(x, y, z); g.add(m); const e = edges(m, sp > 0 ? M.neon : M.acc); g.add(e); gears.push({ m, e, sp, mat });
    });
    const saws = tier >= 2 ? [gears[1], gears[2], gears[3]] : [gears[1], gears[2]];   // 会飞出去的锯片
    const arms = [arm(g, M, -1, 2.4, 1.6, 1.4), arm(g, M, 1, 2.4, 1.6, 1.4)];
    if (tier >= 2) spikes(g, M, 4.9, 1.0);
    return { g, core: new THREE.Vector3(0, 3.6, 0), style: "saw", hurtFx: "smoke", launch: saws.map(x => x.m), tick(t, s) {
      const out = s.at >= .6 && s.at < 2.5, back = s.at >= 2.5 && s.at < 2.9;
      gears.forEach(x => { x.m.rotation.z += .012 * x.sp * (1 + s.charge * 14) * (s.hurt > .2 ? -1.5 : 1); x.e.rotation.z = x.m.rotation.z;
        const sw = saws.includes(x); x.m.visible = x.e.visible = !(sw && out); x.mat.emissiveIntensity = sw ? (s.charge * 3.2 + (back ? (2.9 - s.at) * 6 : 0)) : 0; }); head.rotation.z = s.hurt ? Math.sin(t * 45) * .15 * s.hurt : 0; armTick(arms, t, s.atk); eyes.forEach(e => e.scale.y = 1 + s.charge); torso.rotation.y = Math.sin(t * 4) * .03 * (1 + s.charge * 5); } };
  },
  // 🧠 芯片大魔王
  chip(M, tier) {
    const g = new THREE.Group(); const body = new THREE.Group(); body.position.y = 3.3; g.add(body);
    const pkg = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.6, .55), new THREE.MeshStandardMaterial({ color: 0x0b0f1a, metalness: .4, roughness: .5, flatShading: true })); body.add(pkg); body.add(edges(pkg, M.line));
    const dieM = new THREE.MeshStandardMaterial({ color: 0x111827, emissive: M.p.neon, emissiveIntensity: .35, metalness: .6, roughness: .3 }); const die = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, .1), dieM); die.position.z = .3; body.add(die);
    const tr = new THREE.LineBasicMaterial({ color: C(M.p.neon, 2.2) });
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x0 = Math.cos(a) * .95, y0 = Math.sin(a) * .95, x1 = Math.cos(a) * 1.65, y1 = Math.sin(a) * 1.65; body.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, y0, .31), new THREE.Vector3((x0 + x1) / 2, y0, .31), new THREE.Vector3(x1, y1, .31)]), tr)); }
    const eyes = angryEyes(body, M, 0, .3, .4, .55, .42, .35);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(.9, .12, .05), M.acc); mouth.position.set(0, -.4, .38); body.add(mouth);
    const pinM = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 1, roughness: .2 }); const legs = [];
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(.5, .14, .2), pinM); p.position.set(s * 2.05, -1.5 + i * .5, 0); body.add(p); }
    for (let i = 0; i < 7; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(.14, .55, .2), pinM); p.position.set(-1.5 + i * .5, 2.05, 0); body.add(p); }
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(.18, 1.6, .25), pinM); l.position.set(-1.2 + i * .8, -2.5, 0); body.add(l); legs.push(l); }
    const arms = [arm(g, M, -1, 3.0, 1.6, 2.2), arm(g, M, 1, 3.0, 1.6, 2.2)];
    if (tier >= 2) spikes(g, M, 5.6, 1.4);
    return { g, core: new THREE.Vector3(0, 3.3, .3), style: "data", hurtFx: "glitch", tick(t, s) {
      const gl = s.hurt > .1 && Math.random() < .5; dieM.emissiveIntensity = .35 + Math.sin(t * 3) * .15 + s.charge * 3 + (gl ? 3 : 0);
      dieM.emissive.setHex(gl ? (Math.random() < .5 ? 0xff00ff : 0x00ffaa) : M.p.neon);
      legs.forEach((l, i) => l.rotation.z = Math.sin(t * 5 + i * 1.6) * .12); body.rotation.z = Math.sin(t * 1.2) * .04;
      body.position.x = gl ? (Math.random() - .5) * .35 : 0; body.position.y = 3.3 + (gl ? (Math.random() - .5) * .2 : 0); armTick(arms, t, s.atk); eyes.forEach(e => e.scale.y = 1 + s.charge); } };
  }
};

/* ======================= 4 种小怪 ======================= */
const MOB = {
  bug(M) {
    const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(.6, 10, 8), M.dark); body.scale.set(1, .7, 1.25); body.position.y = .65; g.add(body); g.add(edges(body, M.line));
    const back = new THREE.Mesh(new THREE.SphereGeometry(.45, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.metal); back.position.y = .8; back.scale.set(1, .6, 1.3); g.add(back);
    const eyes = angryEyes(g, M, 0, .78, .7, .26, .2, .4); const legs = [];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, .7, 5), M.metal); l.position.set(s * .55, .35, -.35 + i * .35); l.rotation.z = s * .9; g.add(l); legs.push(l); }
    for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .6, 4), M.metal); a.position.set(s * .2, 1.15, .55); a.rotation.set(.6, 0, s * -.3); g.add(a); const tp = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 4), M.acc); tp.position.set(s * .29, 1.4, .72); g.add(tp); }
    return { g, h: 1.0, style: "bite", hurtFx: "sparks", tick(t, s, ph) {      // 🐛 弹跳扑上去咬；被打翻肚子
      const fl = s.hurt ? 1 - s.hurt : 0, hop = s.at >= .6 && s.at < 1.2 ? Math.sin((s.at - .6) / .6 * Math.PI) : 0;
      legs.forEach((l, i) => l.rotation.x = Math.sin(t * (12 + s.charge * 30) + i + ph) * (.4 + s.hurt * .5));
      g.position.y = Math.abs(Math.sin(t * 6 + ph)) * .08 - s.charge * .15 + hop * 1.1 + (s.hurt ? Math.sin(fl * Math.PI) * .7 : 0);
      g.rotation.z = s.hurt ? Math.sin(fl * Math.PI) * Math.PI : 0; g.rotation.x = -hop * .5; g.position.z = hop * .8; } };
  },
  drone(M) {
    const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(.5, .6, .3, 8), M.dark); body.position.y = 1.0; g.add(body); g.add(edges(body, M.line));
    const cam = new THREE.Mesh(new THREE.SphereGeometry(.18, 8, 6), M.eye); cam.position.set(0, .88, .45); g.add(cam);
    const eyes = angryEyes(g, M, 0, 1.08, .58, .2, .16, .4); const rot = [];
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; const arm = new THREE.Mesh(new THREE.BoxGeometry(.8, .06, .08), M.metal); arm.position.set(Math.cos(a) * .55, 1.05, Math.sin(a) * .55); arm.rotation.y = -a; g.add(arm); const r = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, .02, 12), new THREE.MeshBasicMaterial({ color: C(M.p.neon, 1.5), transparent: true, opacity: .5 })); r.position.set(Math.cos(a) * .95, 1.12, Math.sin(a) * .95); g.add(r); rot.push(r); }
    return { g, h: 1.3, style: "gun", hurtFx: "smoke", tick(t, s, ph) {         // 🛸 锁定再机枪扫射；被打冒烟往下掉
      const fire = s.at >= .6 && s.at < 1.2;
      rot.forEach((r, i) => { r.rotation.y += s.hurt && Math.random() < .5 ? 0 : .6 + s.charge; r.visible = !(s.hurt > .2 && (i + Math.floor(t * 20)) % 2); });
      g.position.y = .3 + Math.sin(t * 2.5 + ph) * .15 - s.hurt * .55 + s.charge * .25;
      g.rotation.z = Math.sin(t * 1.7 + ph) * .1 + s.hurt * Math.sin(t * 40) * .5; g.rotation.x = -(s.charge || fire ? .45 : 0) + (fire ? Math.sin(t * 90) * .06 : 0); } };
  },
  resistor(M) {
    const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 1.3, 12), new THREE.MeshStandardMaterial({ color: 0xd6c39a, roughness: .6, flatShading: true })); body.rotation.z = Math.PI / 2; body.position.y = .8; g.add(body);
    const bands = []; [0xa16207, 0x111827, 0xef4444, 0xfacc15].forEach((c, i) => { const bm = new THREE.MeshStandardMaterial({ color: c, emissive: 0xff2a00, emissiveIntensity: 0 }); const b = new THREE.Mesh(new THREE.CylinderGeometry(.37, .37, .1, 12), bm); b.rotation.z = Math.PI / 2; b.position.set(-.4 + i * .25, .8, 0); g.add(b); bands.push({ bm, c }); });
    const eyes = angryEyes(g, M, .1, .9, .36, .2, .17, .4); const legs = [];
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * .65, .8, 0), new THREE.Vector3(s * .95, .6, 0), new THREE.Vector3(s * .85, 0, 0)]), 12, .035, 5), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 1, roughness: .2 })); g.add(w); legs.push(w); }
    return { g, h: 1.1, style: "fire", hurtFx: "sparks", tick(t, s, ph) {       // 🔌 色环烧红喷火；被打色环乱闪
      const fire = s.at >= .6 && s.at < 1.4;
      bands.forEach((b, i) => { const heat = Math.min(1, s.charge * 1.4 - i * .15 + (fire ? 1 : 0)); b.bm.emissiveIntensity = Math.max(0, heat) * 3;
        b.bm.color.setHex(s.hurt > .1 ? [0xef4444, 0x22d3ee, 0xfacc15, 0xa855f7, 0x4ade80][(i + Math.floor(t * 25)) % 5] : b.c); });
      g.position.y = Math.max(0, Math.sin(t * 5 + ph)) * .25 * (1 - s.charge) + s.hurt * .4 + s.charge * .1;
      g.rotation.z = Math.sin(t * 5 + ph) * .08 + (s.hurt ? Math.sin(t * 45) * .35 * s.hurt : 0); g.rotation.x = fire ? -.25 + Math.sin(t * 60) * .04 : 0; g.position.z = fire ? .4 : 0; } };
  },
  spark(M) {
    const g = new THREE.Group(); const coreM = new THREE.MeshBasicMaterial({ color: C(0xfde047, 1.4) }); const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 0), coreM); core.position.y = 1.0; g.add(core);
    const sp = new THREE.Group(); sp.position.y = 1.0; g.add(sp);
    for (let i = 0; i < 10; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(.08, .5, 4), M.acc); const d = new THREE.Vector3().randomDirection(); c.position.copy(d.clone().multiplyScalar(.55)); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); sp.add(c); }
    const eyes = angryEyes(g, M, 0, 1.05, .42, .2, .15, .45); eyes.forEach(e => e.material = new THREE.MeshBasicMaterial({ color: 0x111111 }));
    return { g, h: 1.3, style: "chain", hurtFx: "scatter", tick(t, s, ph) {     // ⚡ 闪现放连锁闪电；被打散再聚回来
      const gone = s.at >= .6 && s.at < 1.6, pop = s.at >= 1.6 && s.at < 1.9 ? 1 + Math.sin((s.at - 1.6) / .3 * Math.PI) * .5 : 1;
      g.visible = !gone; sp.rotation.y += .05 + s.charge * .5; sp.rotation.x += .03;
      sp.scale.setScalar((1 + s.charge * .6 + s.hurt * 1.8) * pop); core.scale.setScalar((1 - s.hurt * .6 + s.charge * .3) * pop);
      const f = Math.random() < .1 ? .4 : 1; coreM.color.copy(C(0xfde047, (1.4 + s.charge * 2) * f)); g.position.y = .2 + Math.sin(t * 3 + ph) * .2; } };
  }
};
const MOB_KEYS = ["bug", "drone", "resistor", "spark"];

/* ======================= 场地 ======================= */
export function supported() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch (e) { return false; }
}
export function create(host, opt = {}) {
  const canvas = document.createElement("canvas"); canvas.className = "qb3d"; host.prepend(canvas);
  let W = host.clientWidth || innerWidth, H = host.clientHeight || innerHeight;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  let low = !!opt.low;
  renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.5)); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x040914); scene.fog = new THREE.Fog(0x040914, 16, 36);
  const cam = new THREE.PerspectiveCamera(45, W / H, .1, 100);
  const camBase = new THREE.Vector3(0, 4.2, 13); cam.position.copy(camBase); cam.lookAt(0, 2.6, -4);
  scene.add(new THREE.AmbientLight(0x335577, .6));
  const rim = new THREE.DirectionalLight(0x38bdf8, 1.6); rim.position.set(-6, 8, -10); scene.add(rim);
  const key = new THREE.DirectionalLight(0xffffff, .8); key.position.set(4, 6, 8); scene.add(key);
  const grid = new THREE.GridHelper(60, 60, 0x0ea5e9, 0x0b2a44); grid.material.transparent = true; grid.material.opacity = .55; scene.add(grid);
  const hex = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.0, .5, 6), new THREE.MeshStandardMaterial({ color: 0x0b1626, metalness: .8, roughness: .35, flatShading: true })); hex.position.set(0, .25, -6); scene.add(hex);
  const hexEdge = new THREE.LineSegments(new THREE.EdgesGeometry(hex.geometry), new THREE.LineBasicMaterial({ color: 0x22d3ee })); hexEdge.position.copy(hex.position); scene.add(hexEdge);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.65, 48), new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(0, .52, -6); scene.add(ring);
  const glow = new THREE.PointLight(0xffa020, 30, 14, 2); scene.add(glow);
  const stage = new THREE.Group(); stage.position.set(0, .5, -6); scene.add(stage);
  // 蓄力球、冲击波、爆炸碎片、火球、回血、受伤冒烟
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 2), new THREE.MeshBasicMaterial({ color: C(0xff3060, 3), transparent: true, opacity: 0 })); scene.add(orb);
  const mkWave = () => { const w = new THREE.Mesh(new THREE.RingGeometry(.97, 1, 96), new THREE.MeshBasicMaterial({ color: C(0xff3b6b, 2.5), transparent: true, opacity: 0, side: THREE.DoubleSide })); w.rotation.x = -Math.PI / 2; w.position.set(0, .06, -6); scene.add(w); return w; };
  const waves = [mkWave(), mkWave()];
  const debris = []; for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(.15 + Math.random() * .35), new THREE.MeshStandardMaterial({ color: i % 3 ? 0x9fb3c8 : 0x67e8f9, emissive: i % 3 ? 0xff7a1a : 0x22d3ee, emissiveIntensity: 2, flatShading: true })); m.visible = false; scene.add(m); debris.push({ m, v: new THREE.Vector3() }); }
  const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: C(0xffa040, 3), transparent: true, opacity: 0 })); scene.add(fire);
  const HN = 90, healG = new THREE.BufferGeometry(), hp3 = new Float32Array(HN * 3); healG.setAttribute("position", new THREE.BufferAttribute(hp3, 3));
  const healPts = new THREE.Points(healG, new THREE.PointsMaterial({ color: C(0x4ade80, 3), size: .17, transparent: true, opacity: 0 })); scene.add(healPts);
  const SN = 60, smG = new THREE.BufferGeometry(), sm3 = new Float32Array(SN * 3), smV = []; for (let i = 0; i < SN; i++) smV.push(Math.random());
  smG.setAttribute("position", new THREE.BufferAttribute(sm3, 3)); const smoke = new THREE.Points(smG, new THREE.PointsMaterial({ color: C(0xffb347, 2.2), size: .12, transparent: true, opacity: 0 })); scene.add(smoke);
  // 被打的粒子：火花、玻璃、烟、故障方块（每颗自己的颜色）
  const PN = 260, pG = new THREE.BufferGeometry(), pP = new Float32Array(PN * 3), pC = new Float32Array(PN * 3), pV = [], pL = new Float32Array(PN);
  for (let i = 0; i < PN; i++) { pV.push(new THREE.Vector3()); pP[i * 3 + 1] = -99; }
  pG.setAttribute("position", new THREE.BufferAttribute(pP, 3)); pG.setAttribute("color", new THREE.BufferAttribute(pC, 3));
  const parts = new THREE.Points(pG, new THREE.PointsMaterial({ size: .16, vertexColors: true, transparent: true, opacity: 1, depthWrite: false })); scene.add(parts);
  let pNext = 0;
  function emit(pos, hex, n, sp, up = .5, life = 1) {
    const c = C(hex, 2.6);
    for (let k = 0; k < n; k++) { const i = pNext++ % PN; pP[i * 3] = pos.x; pP[i * 3 + 1] = pos.y; pP[i * 3 + 2] = pos.z; pC[i * 3] = c.r; pC[i * 3 + 1] = c.g; pC[i * 3 + 2] = c.b;
      pV[i].set((Math.random() - .5) * sp, Math.random() * sp * up + sp * .1, (Math.random() - .3) * sp); pL[i] = life * (.6 + Math.random() * .6); }
  }
  let composer = null;
  function setupBloom() {
    composer = null; if (low) return;
    composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, cam));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), .85, .45, 1.0)); composer.addPass(new OutputPass());
  }
  setupBloom();

  // ---- 敌人 ----
  let E = null;          // { kind, units:[{g, tick, alive, ph, base}], core }
  let hpPct = 100, dead = false;
  const T = { hit: -9, atk: -9, boom: -9, die: -9, heal: -9 }, hitUnit = { i: 0 };
  function clearEnemy() { while (stage.children.length) stage.remove(stage.children[0]); E = null; }
  function setEnemy(spec) {
    const key = JSON.stringify([spec.kind, spec.boss, spec.tier, spec.mob, spec.nmob]);
    if (E && E.key === key) return;
    clearEnemy(); dead = false; stage.visible = true; stage.scale.setScalar(1); T.boom = T.die = -9;
    const M = mats(PAL[(spec.tier || 1) >= 2 ? 1 : 0]);
    const units = [];
    if (spec.kind === "boss") {
      const b = (BOSS[spec.boss] || BOSS.bulb)(M, spec.tier || 1); b.g.scale.setScalar((spec.tier || 1) >= 2 ? 1.2 : 1.1); stage.add(b.g);
      units.push({ g: b.g, tick: b.tick, alive: true, ph: 0, base: b.g.position.clone(), core: b.core.clone().multiplyScalar(b.g.scale.x), sc: b.g.scale.x, style: b.style, fx: b.hurtFx, launch: b.launch, ad: 0 });
    } else {
      const n = spec.kind === "swarm" ? Math.max(2, Math.min(6, spec.nmob || 3)) : 1;
      const start = MOB_KEYS.indexOf(spec.mob); for (let i = 0; i < n; i++) {
        const type = spec.kind === "swarm" ? MOB_KEYS[(Math.max(0, start) + i) % 4] : (spec.mob || "bug");
        const m = MOB[type](M), sc = n === 1 ? 3.6 : 2.3;
        m.g.traverse(o => { if (o.isMesh && o.material === M.eye) o.scale.set(.8, .55, 1); }); const holder = new THREE.Group(); holder.add(m.g); holder.scale.setScalar(sc);
        const x = n === 1 ? 0 : (i - (n - 1) / 2) * (Math.min(11, 3.8 * (n - 1)) / Math.max(1, n - 1)), z = n === 1 ? 0 : -Math.abs(i - (n - 1) / 2) * .5 + .8;
        holder.position.set(x, 0, z); holder.rotation.y = -x * .06; stage.add(holder);
        units.push({ g: holder, tick: m.tick, alive: true, ph: i * 1.3, base: holder.position.clone(), core: new THREE.Vector3(0, m.h * .8 * sc, 0), sc, style: m.style, fx: m.hurtFx, mob: type, ad: 0 });
      }
    }
    units.filter(u => u.mob).forEach((u, k) => u.ad = k * .26);                     // 小怪群：一只一只轮流出招
    E = { key, kind: spec.kind, units, style: units[0].style, tier: spec.tier || 1, pal: PAL[(spec.tier || 1) >= 2 ? 1 : 0] };
    setHP(typeof spec.hp === "number" ? spec.hp : 100, true);
  }
  // 小怪群：血掉到哪里，就倒几只
  function setHP(pct, silent) {
    hpPct = pct; if (!E || E.kind !== "swarm") return;
    const n = E.units.length, alive = Math.max(0, Math.ceil(pct / 100 * n - 1e-6));
    E.units.forEach((u, i) => { const should = i < alive; if (u.alive && !should) { u.alive = false; if (!silent) burstAt(worldCore(u), 18, .6); u.g.visible = false; } else if (!u.alive && should) { u.alive = true; u.g.visible = true; } });
  }
  function worldCore(u) { const v = u.core.clone(); return v.add(u.g.position).add(stage.position); }
  function burstAt(p, n, sp) {
    let k = 0; for (const d of debris) { if (k >= n) break; if (d.m.visible && d.life > 0) continue; d.m.visible = true; d.life = 1.6; d.m.position.copy(p); d.v.set((Math.random() - .5) * sp, Math.random() * sp * .8 + .05, (Math.random() - .2) * sp); k++; }
  }
  function target() { if (!E) return null; const al = E.units.filter(u => u.alive); if (!al.length) return null; hitUnit.u = al[Math.floor(Math.random() * al.length)]; return hitUnit.u; }
  function toScreen(v) { const p = v.clone().project(cam); return { x: (p.x * .5 + .5) * W, y: (-p.y * .5 + .5) * H }; }

  const api = {
    ok: true, canvas,
    setEnemy, setHP,
    hurt() {
      const u = target(); T.hit = clock.elapsedTime; if (!u) return null;
      u.hurtT = clock.elapsedTime; const p = worldCore(u);
      if (u.mob === "drone") { emit(p, 0x475569, 18, .12, 1.6, 1.8); emit(p, 0xfde047, 10, .3); }
      else if (u.fx === "glass") { emit(p, 0xa5f3fc, 26, .35, .6); emit(p, 0xffffff, 10, .25); burstAt(p, 4, .3); }
      else if (u.fx === "smoke") { emit(p, 0x64748b, 22, .14, 1.4, 1.6); emit(p, 0xfbbf24, 12, .3); }
      else if (u.fx === "scatter") { emit(p, 0xfde047, 34, .45, .5, .7); emit(p, 0xffffff, 8, .3); }
      else if (u.fx === "glitch") { emit(p, 0xff00ff, 16, .3, .3, .5); emit(p, 0x00ffaa, 16, .3, .3, .5); }
      else emit(p, 0xfde047, 26, .32, .7);
      return toScreen(p);
    },
    // 答错：Boss 起手 → 回传攻击方式和出手位置（网页那层负责打到每只宠物）
    attack() {
      T.atk = clock.elapsedTime; if (!E) return { style: "bolt", from: [api.corePos()], color: "#ff2d6f", impact: 600 };
      const tier2 = E.tier >= 2, col = tier2 ? "#ff3df0" : "#ff2d6f";
      if (E.kind === "boss") { const u = E.units[0], from = u.launch ? u.launch.map(m => toScreen(m.getWorldPosition(new THREE.Vector3()))) : [api.corePos()];
        return { style: E.style, from, color: col, tier: E.tier, impact: 600 }; }
      return { style: "mob", from: E.units.filter(u => u.alive).map(u => Object.assign(toScreen(worldCore(u)), { style: u.style, mob: u.mob, delay: Math.round(u.ad * 1000) })), color: col, tier: E.tier, impact: 600 };
    },
    corePos() { const u = E && (E.units.find(x => x.alive) || E.units[0]); if (!u) return { x: W / 2, y: H * .3 }; if (E.kind === "swarm") return toScreen(new THREE.Vector3(0, 2.2, 0).add(stage.position)); return toScreen(worldCore(u)); },
    heal() { T.heal = clock.elapsedTime; },
    die() { if (dead) return; dead = true; T.die = clock.elapsedTime; },
    boom() { if (dead) return; dead = true; T.boom = clock.elapsedTime; },
    reset() { dead = false; T.boom = T.die = -9; stage.visible = true; stage.scale.setScalar(1); debris.forEach(d => { d.m.visible = false; d.life = 0; }); if (E) { E.units.forEach(u => { u.alive = true; u.g.visible = true; }); setHP(100, true); } },
    setLow(v) { low = !!v; renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 1.5)); setupBloom(); },
    resize() { W = host.clientWidth || innerWidth; H = host.clientHeight || innerHeight; renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); if (composer) composer.setSize(W, H); },
    dispose() { stopped = true; cancelAnimationFrame(raf); try { renderer.dispose(); } catch (e) {} canvas.remove(); }
  };
  addEventListener("resize", api.resize);

  // ---- 动画 ----
  const clock = new THREE.Clock(); let raf = 0, stopped = false, slow = 0, last = performance.now();
  function frame() {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    const now = performance.now(), dt = now - last; last = now;
    if (!low && dt > 60) { if (++slow > 90) api.setLow(true); } else slow = Math.max(0, slow - 1);   // 太卡就自动降画质
    const t = clock.elapsedTime + clock.getDelta() * 0;
    const ht = t - T.hit, hurt = ht < .5 ? 1 - ht / .5 : 0;
    const at = t - T.atk, charge = at < .6 ? at / .6 : 0, rel = at >= .6 && at < 1.3 ? (at - .6) / .7 : 0;
    const atk = at < 1.3 ? (at < .6 ? at / .6 * .4 : Math.sin(Math.min(1, (at - .6) / .35) * Math.PI)) : 0;
    const st = { hurt, charge, rel, atk };
    if (E) E.units.forEach(u => {
      if (!u.alive) return;
      const uh = u.hurtT ? t - u.hurtT : 9, uhurt = uh < .5 ? 1 - uh / .5 : 0;
      u.g.position.x = u.base.x + (uhurt ? Math.sin(uh * 60) * .08 : 0);
      const ua = at - u.ad, uc = ua >= 0 && ua < .6 ? ua / .6 : 0, ur = ua >= .6 && ua < 1.3 ? (ua - .6) / .7 : 0;
      const uk = ua >= 0 && ua < 1.3 ? (ua < .6 ? ua / .6 * .4 : Math.sin(Math.min(1, (ua - .6) / .35) * Math.PI)) : 0;
      u.g.position.z = u.base.z - uhurt * .6 + (u.mob ? 0 : uk * 1.0);
      if (E.kind === "boss") { u.g.position.y = u.base.y + Math.sin(t * 1.4) * .12; u.g.rotation.y = Math.sin(t * .5) * .18; }
      const wasGone = u.gone; u.tick(t, { hurt: Math.max(uhurt, E.kind === "boss" ? hurt : 0), charge: uc, rel: ur, atk: uk, at: ua >= 0 ? ua : 9 }, u.ph);
      if (u.mob === "spark") { u.gone = !u.g.children[0].visible; if (u.gone !== !!wasGone) emit(worldCore(u), 0xfde047, 26, .4, .5, .6); }
      if (u.style === "fire" && ur && Math.random() < .7) emit(worldCore(u).add(new THREE.Vector3(0, 0, 1.2)), Math.random() < .5 ? 0xff6a00 : 0xfde047, 3, .25, .4, .5);
    });
    // 蓄力球
    const cp = E ? (E.kind === "swarm" ? new THREE.Vector3(0, 2.4, 0).add(stage.position) : worldCore(E.units[0])) : new THREE.Vector3(0, 4, -6);
    orb.position.copy(cp); orb.position.z += rel ? rel * 6 : 0;
    const sty = E ? E.style : "bolt";
    orb.material.opacity = sty === "bolt" ? (charge ? charge : (rel ? Math.max(0, 1 - rel * 3) : 0)) : 0; orb.scale.setScalar(.3 + charge * 1.6 + (rel ? rel * 2 : 0)); orb.rotation.y = t * 4;
    if (t - T.boom < 0 || t - T.boom >= 6) waves.forEach((w, k) => { const r = sty === "wave" && rel ? Math.max(0, rel - k * .15) : 0; w.material.opacity = r ? (1 - r) * .95 : 0; w.scale.setScalar(1 + r * 16); });
    if (sty === "whip" && rel && rel < .3 && Math.random() < .6) emit(cp.clone().add(new THREE.Vector3((Math.random() - .5) * 4, -1.5, 2)), 0xfbbf24, 4, .3);
    if (sty === "saw" && charge > .2 && E.units[0].launch) E.units[0].launch.forEach(m => { if (Math.random() < .7) emit(m.getWorldPosition(new THREE.Vector3()), Math.random() < .6 ? 0xff7a1a : 0xfde047, 3, .35, .6, .5); });
    // 粒子移动
    for (let i = 0; i < PN; i++) { if (pL[i] <= 0) continue; pL[i] -= .016; pV[i].y -= .006; pP[i * 3] += pV[i].x; pP[i * 3 + 1] += pV[i].y; pP[i * 3 + 2] += pV[i].z; if (pL[i] <= 0) pP[i * 3 + 1] = -99; }
    pG.attributes.position.needsUpdate = true;
    glow.position.copy(cp); const f = Math.random() < .06 ? .25 : 1;
    glow.intensity = (24 + Math.sin(t * 9) * 6) * f + hurt * 40 + charge * 120; if (charge) glow.color.setRGB(1, .3, .4); else glow.color.setRGB(1, .63, .13);
    // 血少了冒火花烟
    const lowHp = hpPct < 35 && !dead && E; smoke.material.opacity = lowHp ? .8 : 0;
    if (lowHp) { for (let i = 0; i < SN; i++) { smV[i] += .01 + (i % 5) * .002; if (smV[i] > 1) smV[i] = 0; const a = i * 2.39; sm3[i * 3] = cp.x + Math.cos(a) * (.6 + smV[i]); sm3[i * 3 + 1] = cp.y + .5 + smV[i] * 2.5; sm3[i * 3 + 2] = cp.z + Math.sin(a) * (.6 + smV[i]); } smG.attributes.position.needsUpdate = true; }
    // 打赢：怪物缩小、碎掉
    const dtD = t - T.die;
    if (dtD >= 0 && dtD < 5) {
      if (dtD < .8) { stage.scale.setScalar(1 + Math.sin(dtD * 70) * .03); glow.intensity = 80 + dtD * 150; }
      else if (stage.visible) { stage.visible = false; burstAt(cp, 50, .5); }
    }
    // 打不死：大爆炸
    const bt = t - T.boom;
    if (bt >= 0 && bt < 6) {
      if (bt < 1.2) { stage.scale.setScalar(1 + bt * .25 + Math.sin(bt * 80) * .04); glow.intensity = 60 + bt * 300; }
      else if (stage.visible) { stage.visible = false; burstAt(cp, 70, .55); }
      if (bt >= 1.2) { const ff = bt - 1.2; fire.position.copy(cp); fire.material.opacity = Math.max(0, 1 - ff / 1.4); fire.scale.setScalar(1 + ff * 9); waves[0].material.opacity = Math.max(0, 1 - ff / 1.2); waves[0].scale.setScalar(1 + ff * 18); }
    } else fire.material.opacity = 0;
    debris.forEach(d => { if (!d.m.visible) return; d.life -= .012; d.v.y -= .012; d.m.position.add(d.v); if (d.m.position.y < .2) { d.m.position.y = .2; d.v.multiplyScalar(.6); d.v.y *= -.4; } d.m.rotation.x += .1; d.m.rotation.z += .07; if (d.life <= 0) d.m.visible = false; });
    // 回血
    const hl = t - T.heal; healPts.material.opacity = hl < 1.6 ? 1 - hl / 1.6 : 0;
    if (hl < 1.6) { for (let i = 0; i < HN; i++) { const a = i * 2.4, r = 1.2 + (i % 7) * .3; hp3[i * 3] = cp.x + Math.cos(a + hl) * r; hp3[i * 3 + 1] = cp.y - 3 + ((i * .37 + hl * 3) % 5); hp3[i * 3 + 2] = cp.z + Math.sin(a + hl) * r; } healG.attributes.position.needsUpdate = true; }
    ring.material.color.setHSL(.53, 1, .45 + Math.sin(t * 3) * .1).multiplyScalar(2.2);
    const shake = (hurt ? .06 : 0) + (rel && rel < .4 ? .12 : 0) + (bt >= 1.2 && bt < 2.2 ? .35 * (2.2 - bt) : 0);
    cam.position.set(camBase.x + (shake ? Math.sin(t * 70) * shake : 0), camBase.y + (shake ? Math.cos(t * 63) * shake * .6 : 0), camBase.z);
    if (composer) composer.render(); else renderer.render(scene, cam);
  }
  frame();
  return api;
}
