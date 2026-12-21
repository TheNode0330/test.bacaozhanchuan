import * as THREE from 'three';
import { PHOTO_SRC, CHAPTERS, ENTRIES, TOTAL_ENTRIES } from './data_v3.js';
import { buildTargetShips, attachFire, initFireTextures } from './chapter_world.js';
import { buildPaperHome } from './paper_boat.js';

/* ============================================================
   《千帆图鉴》v0.2 · 3D 夜航交互场景
   在 v0.1 的视觉、图鉴资料、大图详情和八槽小游戏基础上修改：
   主场景改为可操控的龙首大翼船 + 远处 28 盏船灯。
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const pad2 = n => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (dt, s) => 1 - Math.exp(-dt * s);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CN = ['一', '二', '三', '四', '五', '六', '七', '八'];
const CN_CAT = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾', '拾壹', '拾贰', '拾叁', '拾肆'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const dom = {
  body: document.body, canvas: $('#scene'), loading: $('#loading'), cover: $('#cover'),
  enterBtn: $('#enterBtn'), coverGameBtn: $('#coverGameBtn'), brandHome: $('#brandHome'),
  openGameTop: $('#openGameTop'), litCount: $('#litCount'), dots: $('#dots'), hud: $('#hud'),
  hudCard: $('.hud__card'), hudZone: $('#hudZone'), hudIndex: $('#hudIndex'), hudTitle: $('#hudTitle'), hudBlurb: $('#hudBlurb'),
  prevBtn: $('#prevBtn'), nextBtn: $('#nextBtn'), live: $('#liveRegion'), lightbox: $('#lightbox'), lbBackdrop: $('.lightbox__backdrop'),
  lbClose: $('#lbClose'), lbImg: $('#lbImg'), lbZone: $('#lbZone'), lbCounter: $('#lbCounter'), lbCat: $('#lbCat'),
  lbName: $('#lbName'), lbMeta: $('#lbMeta'), lbDesc: $('#lbDesc'), lbPrev: $('#lbPrev'), lbNext: $('#lbNext')
};
const state = {
  ready: false, entered: false, clock: 0, hoveredLight: null, activeLight: -1,
  lightboxOpen: false, currentPhotoIndex: 0, gameOpen: false, hintTimer: 0,
  orbitYaw: 0.16, orbitYawTarget: 0.16, zoom: 12.6, zoomTarget: 12.6, suppressClickAt: 0,
  activeShip: null, travel: null, hoverInfo: null
};
const player = { x: 0, z: 1.35, facing: 0, facingTarget: 0, phase: 0, moving: 0, speed: 2.35 };
const keys = new Set();
const litIds = new Set();
const itemById = id => ENTRIES.find(it => it.id === id);
function announce(t) { if (!dom.live) return; dom.live.textContent = ''; setTimeout(() => { dom.live.textContent = t; }, 28); }
function hideHint() {
  if (!state.entered || dom.body.classList.contains('is-hint-hidden')) return;
  dom.body.classList.add('is-hint-hidden');
  if (state.hintTimer) { clearTimeout(state.hintTimer); state.hintTimer = 0; }
}
function rgbOf(hex) { const c = new THREE.Color(hex); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; }

/* ============================ 程序化木纹 ============================ */
function woodCanvas(base, light, dark, opts = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d'); let s = opts.seed || 4127;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  if (opts.planks) {
    const n = opts.planks, pw = 512 / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,226,155,.10)' : 'rgba(80,38,8,.09)';
      g.fillRect(i * pw, 0, pw, 512);
      g.fillStyle = 'rgba(62,32,12,.42)'; g.fillRect(i * pw, 0, 2.2, 512);
      g.fillStyle = 'rgba(255,238,190,.14)'; g.fillRect(i * pw + 2.2, 0, 1.2, 512);
    }
  }
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(255,239,180,.16)'); grad.addColorStop(.5, 'rgba(255,255,255,0)'); grad.addColorStop(1, 'rgba(71,32,8,.16)');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
  const vertical = !!opts.vertical;
  for (let i = 0; i < (opts.lines || 150); i++) {
    const pos = r() * 512, amp = 1.3 + r() * 5.5, phase = r() * 6.28, freq = .012 + r() * .022;
    g.beginPath();
    for (let t = 0; t <= 512; t += 16) {
      const off = pos + Math.sin(t * freq + phase) * amp + Math.sin(t * .09 + phase) * .8;
      if (vertical) { if (t === 0) g.moveTo(off, t); else g.lineTo(off, t); }
      else { if (t === 0) g.moveTo(t, off); else g.lineTo(t, off); }
    }
    g.strokeStyle = r() > .48 ? light : dark; g.globalAlpha = .055 + r() * .17; g.lineWidth = .35 + r() * 1.55; g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/* ============================ 船体几何 ============================ */
function hullProfile(P) {
  const { zBow, zStern, beam, baseBeam, depthMid, baseDepth, top, rise, zMid } = P;
  const half = (zStern - zBow) / 2;
  return {
    w(z) { const p = clamp((z - zBow) / (zStern - zBow), 0, 1); return baseBeam + (beam - baseBeam) * Math.pow(Math.max(0, Math.sin(Math.PI * p)), .62); },
    topY(z) { return top + rise * Math.pow(Math.abs((z - zMid) / half), 3.0); },
    bottomY(z) { const p = clamp((z - zBow) / (zStern - zBow), 0, 1); const dep = baseDepth + (depthMid - baseDepth) * Math.pow(Math.max(0, Math.sin(Math.PI * p)), .58); return this.topY(z) - dep; }
  };
}
function hullGeometry(P, prof, L = 64, C = 26) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= L; i++) {
    const z = P.zBow + (P.zStern - P.zBow) * i / L, w = prof.w(z), t = prof.topY(z), b = prof.bottomY(z);
    for (let j = 0; j <= C; j++) {
      const a = Math.PI * j / C;
      pos.push(w * Math.cos(a), t - (t - b) * Math.pow(Math.max(0, Math.sin(a)), .82), z);
      uv.push(i / L * 1.8, j / C);
    }
  }
  for (let i = 0; i < L; i++) for (let j = 0; j < C; j++) {
    const a = i * (C + 1) + j, b = (i + 1) * (C + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
function deckGeometry(P, prof, L = 60, cols = 8, inset = .91) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= L; i++) {
    const z = P.zBow + (P.zStern - P.zBow) * i / L, w = prof.w(z) * inset, t = prof.topY(z) - .045;
    for (let j = 0; j <= cols; j++) {
      const u = j / cols, x = (u * 2 - 1) * w;
      pos.push(x, t + .045 * (1 - Math.pow(u * 2 - 1, 2)), z); uv.push(u, i / L);
    }
  }
  for (let i = 0; i < L; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = (i + 1) * (cols + 1) + j;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
function tubeAlong(curve, r0, r1, mat, tubular = 28, radial = 9) {
  const frames = curve.computeFrenetFrames(tubular, false), pos = [], idx = [], uv = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular, p = curve.getPointAt(t), r = r0 + (r1 - r0) * t, N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      pos.push(p.x + r * (cs * N.x + sn * B.x), p.y + r * (cs * N.y + sn * B.y), p.z + r * (cs * N.z + sn * B.z));
      uv.push(i / tubular, j / radial);
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); return m;
}

/* ============================ 纹理与精灵 ============================ */
function radialTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function flameTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d');
  g.shadowColor = 'rgba(255,130,40,.9)'; g.shadowBlur = 16;
  const gr = g.createLinearGradient(0, 12, 0, 150); gr.addColorStop(0, '#fffbd0'); gr.addColorStop(.32, '#ffe36a'); gr.addColorStop(.68, '#ff9e34'); gr.addColorStop(1, '#e84c17');
  g.fillStyle = gr; g.beginPath(); g.moveTo(64, 6); g.bezierCurveTo(87, 48, 108, 78, 103, 112); g.bezierCurveTo(100, 140, 84, 154, 64, 154); g.bezierCurveTo(40, 154, 22, 136, 25, 106); g.bezierCurveTo(27, 82, 48, 66, 52, 44); g.bezierCurveTo(57, 58, 57, 34, 64, 6); g.fill();
  g.shadowBlur = 0; const gr2 = g.createRadialGradient(64, 118, 2, 64, 116, 34); gr2.addColorStop(0, 'rgba(255,255,228,1)'); gr2.addColorStop(.55, 'rgba(255,240,160,.9)'); gr2.addColorStop(1, 'rgba(255,200,80,0)');
  g.fillStyle = gr2; g.beginPath(); g.ellipse(64, 118, 20, 29, 0, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function parasolTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#f5d284' : '#e5ae57'; g.fillRect(i * 512 / 24, 0, 512 / 24 + 1, 128); }
  g.fillStyle = 'rgba(112,65,24,.24)'; for (let i = 0; i <= 24; i++) g.fillRect(i * 512 / 24 - 1, 0, 2, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,246,204,.32)'); gr.addColorStop(1, 'rgba(90,45,10,.24)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

/* ============================ 主船：龙首大翼号 ============================ */
const BOAT_P = { zBow: -8.1, zStern: 7.65, beam: 1.58, baseBeam: .22, depthMid: 1.33, baseDepth: .22, top: 1.56, rise: .72, zMid: -.25 };
const prof = hullProfile(BOAT_P);
const deckY = z => prof.topY(z) + .012;
const railX = z => prof.w(z) * .84;
const POLE = { x: -.48, z: 2.42, r: .42 };
let boatRoot, boatMotion, playerRoot, stickVisual, torchFlame, torchGlow, torchLight, leftLeg, rightLeg, leftArm, rightArm, oarPivots = [], parasolGroup;

function buildMainBoat() {
  boatRoot = new THREE.Group(); scene.add(boatRoot);
  boatMotion = new THREE.Group(); boatRoot.add(boatMotion);
  const hullMap = woodCanvas('#c9933f', '#ffe09a', '#6f3a18', { seed: 927, lines: 170 });
  const deckMap = woodCanvas('#d8a654', '#ffe3a0', '#70421e', { seed: 351, planks: 7, vertical: true, lines: 120 });
  deckMap.repeat.set(2, 4.2);
  const hullMat = new THREE.MeshStandardMaterial({ map: hullMap, color: 0xffe4a8, roughness: .46, metalness: .22, emissive: 0x51300d, emissiveIntensity: .42, side: THREE.DoubleSide });
  const deckMat = new THREE.MeshStandardMaterial({ map: deckMap, color: 0xffe6b0, roughness: .56, metalness: .12, emissive: 0x4b2a0c, emissiveIntensity: .34, side: THREE.DoubleSide });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe2ad54, roughness: .34, metalness: .5, emissive: 0x6b3c12, emissiveIntensity: .46 });
  const goldLight = new THREE.MeshStandardMaterial({ color: 0xf2c76e, roughness: .38, metalness: .36, emissive: 0x754619, emissiveIntensity: .48 });
  const goldDeep = new THREE.MeshStandardMaterial({ color: 0xb9792d, roughness: .42, metalness: .42, emissive: 0x4f290a, emissiveIntensity: .48 });
  const oarMat = new THREE.MeshStandardMaterial({ color: 0xeacb86, roughness: .52, metalness: .1, emissive: 0x513519, emissiveIntensity: .36 });

  // 船壳与甲板
  const hull = new THREE.Mesh(hullGeometry(BOAT_P, prof), hullMat); boatMotion.add(hull);
  const deck = new THREE.Mesh(deckGeometry(BOAT_P, prof), deckMat); boatMotion.add(deck);

  // 舷边压条与下端腰线
  for (const side of [1, -1]) {
    const ptsTop = [], ptsMid = [], ptsIn = [];
    for (let i = 0; i <= 30; i++) {
      const z = BOAT_P.zBow + (BOAT_P.zStern - BOAT_P.zBow) * i / 30, w = prof.w(z), ty = prof.topY(z);
      ptsTop.push(V3(side * (w - .025), ty + .015, z)); ptsMid.push(V3(side * (w * .985), ty - .44, z)); ptsIn.push(V3(side * (w * .84), ty + .23, z));
    }
    boatMotion.add(tubeAlong(new THREE.CatmullRomCurve3(ptsTop), .09, .09, goldMat, 75, 8));
    boatMotion.add(tubeAlong(new THREE.CatmullRomCurve3(ptsMid), .062, .062, goldDeep, 60, 8));
  }

  // 栏杆：立柱、球形柱头、上下两道横杆
  for (const side of [1, -1]) {
    const topPts = [], midPts = [];
    for (let z = -6.1; z <= 5.2; z += .48) {
      const x = side * railX(z), y = prof.topY(z) - .005;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(.04, .052, .64, 8), goldMat); post.position.set(x, y + .32, z); boatMotion.add(post);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(.064, 10, 8), goldLight); ball.position.set(x, y + .67, z); boatMotion.add(ball);
    }
    for (let i = 0; i <= 26; i++) {
      const z = -6.1 + (5.2 + 6.1) * i / 26, x = side * railX(z), y = prof.topY(z) + .64;
      topPts.push(V3(x, y, z)); midPts.push(V3(x, prof.topY(z) + .32, z));
    }
    boatMotion.add(tubeAlong(new THREE.CatmullRomCurve3(topPts), .052, .052, goldLight, 70, 8));
    boatMotion.add(tubeAlong(new THREE.CatmullRomCurve3(midPts), .029, .029, goldMat, 60, 7));
  }

  // 船侧一排圆形盾饰
  for (const side of [1, -1]) {
    for (let k = 0; k < 13; k++) {
      const z = -5.9 + k * .97, w = prof.w(z), ty = prof.topY(z), y = ty - .29, x = side * (w + .035);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(.235, .235, .075, 24), k % 2 ? goldMat : goldLight);
      disc.rotation.z = Math.PI / 2; disc.position.set(x, y, z); boatMotion.add(disc);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(.205, .036, 8, 24), goldDeep); rim.rotation.y = Math.PI / 2; rim.position.set(side * (w + .085), y, z); boatMotion.add(rim);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(.072, 12, 8), goldLight); boss.scale.x = .62; boss.position.set(side * (w + .105), y, z); boatMotion.add(boss);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.117, .017, 6, 20), goldDeep); ring.rotation.y = Math.PI / 2; ring.position.set(side * (w + .09), y, z); boatMotion.add(ring);
    }
  }

  // 多支船桨（两舷各十三支）
  for (const side of [1, -1]) {
    for (let k = 0; k < 13; k++) {
      const z = -5.5 + k * .88, w = prof.w(z), ty = prof.topY(z);
      const pivot = new THREE.Group(); pivot.position.set(side * (w - .035), ty - .11, z);
      const L = 2.72;
      const shaftGeo = new THREE.CylinderGeometry(.03, .058, L, 8); shaftGeo.translate(0, -L / 2, 0);
      const shaft = new THREE.Mesh(shaftGeo, oarMat); pivot.add(shaft);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(.17, .67, .045), oarMat); blade.position.set(0, -L + .26, 0); pivot.add(blade);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(.078, .028, 6, 12), goldDeep); collar.rotation.x = Math.PI / 2; collar.position.y = -.03; pivot.add(collar);
      pivot.rotation.x = .24; pivot.rotation.z = side * .57; pivot.userData = { side, phase: k * .5 + (side > 0 ? 0 : 1.2), baseX: .24, baseZ: side * .57 };
      boatMotion.add(pivot); oarPivots.push(pivot);
    }
  }

  // 描金纸伞
  parasolGroup = new THREE.Group(); const pz = POLE.z, py = prof.topY(pz) - .03, px = POLE.x; parasolGroup.position.set(px, py, pz);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x7a4a23, roughness: .48, metalness: .2, emissive: 0x321708, emissiveIntensity: .4 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.046, .06, 1.72, 10), poleMat); pole.position.y = .86; parasolGroup.add(pole);
  const canopyMat = new THREE.MeshStandardMaterial({ map: parasolTex(), side: THREE.DoubleSide, roughness: .74, metalness: .02, emissive: 0x7a4c1a, emissiveIntensity: .34 });
  const coneGeo = new THREE.ConeGeometry(1.13, .4, 28, 1, true);
  const canopy = new THREE.Mesh(coneGeo, canopyMat); canopy.position.y = 1.8; parasolGroup.add(canopy);
  const ribs = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0x6c421f, wireframe: true, transparent: true, opacity: .32 })); ribs.position.y = 1.8; ribs.scale.setScalar(1.004); parasolGroup.add(ribs);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.13, .026, 7, 40), goldLight); rim.rotation.x = Math.PI / 2; rim.position.y = 1.6; parasolGroup.add(rim);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(.075, 12, 10), goldLight); finial.position.y = 2.035; parasolGroup.add(finial);
  boatMotion.add(parasolGroup);

  // 伞下小灯笼两盏，给水面和船尾添暖光
  for (const [lx, lz, ls] of [[.43, 2.84, .78], [-1.32, 2.08, .62]]) {
    const gy = prof.topY(lz) + 1.34;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .17, 6), poleMat); cord.position.set(lx, gy + .17, lz); boatMotion.add(cord);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.115, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffc067, toneMapped: false })); lamp.scale.set(.86, 1.14, .86); lamp.position.set(lx, gy, lz); boatMotion.add(lamp);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,244,196,.95)'], [.22, 'rgba(255,194,100,.68)'], [.55, 'rgba(255,140,60,.2)'], [1, 'rgba(255,120,40,0)']]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: .8 }));
    halo.position.set(lx, gy, lz); halo.scale.set(ls, ls, 1); boatMotion.add(halo);
  }

  buildDragon(goldLight, goldMat, goldDeep, poleMat);
  buildStern(boatMotion, goldLight, goldMat, goldDeep);
  buildStickFigure();
}

function buildDragon(goldLight, goldMat, goldDeep, darkMat) {
  const g = new THREE.Group(); boatMotion.add(g);
  const neckCurve = new THREE.CubicBezierCurve3(V3(0, 2.02, -7.72), V3(0, 2.55, -8.62), V3(0, 3.12, -8.68), V3(0, 3.46, -9.02));
  g.add(tubeAlong(neckCurve, .34, .235, goldMat, 28, 11));
  const base = new THREE.Mesh(new THREE.SphereGeometry(.43, 16, 12), goldMat); base.scale.set(1, .85, 1.25); base.position.set(0, 2.03, -7.78); g.add(base);
  // 颈背的鬃棘
  for (let k = 0; k < 5; k++) {
    const t = .18 + k * .155, p = neckCurve.getPointAt(t);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(.115, .38 - k * .025, 7), k % 2 ? goldDeep : goldLight);
    fin.position.set(0, p.y + .04, p.z + .22); fin.rotation.x = 1.05; g.add(fin);
  }
  const head = new THREE.Group(); head.position.set(.05, 3.48, -9.06); head.rotation.y = -.36; head.rotation.x = .06; g.add(head);
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); head.add(m); return m; };
  const sph = new THREE.SphereGeometry(1, 18, 14);
  add(sph, goldMat, 0, 0, 0, .355, .32, .405); // 颅
  add(sph, goldLight, 0, .045, -.43, .275, .185, .42); // 上吻
  add(sph, goldLight, 0, .08, -.795, .225, .155, .175); // 鼻端
  add(sph, goldMat, 0, -.19, -.43, .245, .105, .37, -.08); // 下颌
  add(sph, new THREE.MeshStandardMaterial({ color: 0x812b1c, roughness: .62, emissive: 0x451008, emissiveIntensity: .45 }), 0, -.105, -.5, .205, .078, .32); // 口内
  add(sph, new THREE.MeshStandardMaterial({ color: 0xc74a2e, roughness: .5, emissive: 0x641d0e, emissiveIntensity: .5 }), 0, -.13, -.7, .085, .05, .19); // 舌
  // 眼睛与眉骨
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe185, toneMapped: false }), pupilMat = new THREE.MeshBasicMaterial({ color: 0x24110a, toneMapped: false });
  for (const s of [1, -1]) {
    add(new THREE.SphereGeometry(.086, 12, 10), goldLight, s * .25, .145, -.235, .62, 1, 1);
    add(new THREE.SphereGeometry(.06, 12, 10), eyeMat, s * .283, .152, -.238, .55, 1, 1);
    add(new THREE.SphereGeometry(.03, 10, 8), pupilMat, s * .302, .154, -.244, .6, 1, 1);
    add(sph, goldDeep, s * .25, .235, -.22, .13, .055, .185, 0, 0, s * -.35);
    // 鼻孔
    add(new THREE.SphereGeometry(.048, 10, 8), pupilMat, s * .105, .132, -.907, 1, .65, .65);
    // 耳鳍
    add(sph, goldDeep, s * .34, .115, .02, .17, .09, .215, .25, 0, s * .38);
    // 獠牙
    for (const zz of [-.52, -.69, -.83]) {
      const fang = add(new THREE.ConeGeometry(.035, .13, 6), new THREE.MeshStandardMaterial({ color: 0xffedc4, roughness: .42, emissive: 0x5f411d, emissiveIntensity: .3 }), s * (.145 - Math.abs(zz + .69) * .1), -.08, zz, 1, 1, 1, Math.PI, 0, 0);
    }
    // 龙角
    const horn = new THREE.CatmullRomCurve3([V3(s * .17, .24, -.05), V3(s * .31, .58, .02), V3(s * .35, .86, .26), V3(s * .24, .95, .5)]);
    head.add(tubeAlong(horn, .074, .018, new THREE.MeshStandardMaterial({ color: 0xd6a052, roughness: .4, metalness: .32, emissive: 0x6a4217, emissiveIntensity: .46 }), 16, 7));
    const horn2 = new THREE.CatmullRomCurve3([V3(s * .29, .52, .02), V3(s * .43, .67, .12), V3(s * .45, .83, .28)]);
    head.add(tubeAlong(horn2, .044, .012, goldMat, 10, 6));
    // 龙须
    const whisk = new THREE.CatmullRomCurve3([V3(s * .16, .01, -.78), V3(s * .36, -.06, -.92), V3(s * .5, -.02, -1.03), V3(s * .55, .08, -1.12)]);
    head.add(tubeAlong(whisk, .024, .008, goldLight, 12, 6));
  }
  // 鼻梁与额饰
  add(sph, goldLight, 0, .17, -.34, .085, .11, .26, -.22);
  const crest = new THREE.CatmullRomCurve3([V3(0, .28, .03), V3(0, .52, .18), V3(0, .66, .4)]);
  head.add(tubeAlong(crest, .08, .018, goldDeep, 12, 7));
  g.userData.head = head;
}

function buildStern(parent, goldLight, goldMat, goldDeep) {
  const c = new THREE.CatmullRomCurve3([V3(0, 2.18, 7.46), V3(0, 2.58, 8.26), V3(0, 3.06, 8.55), V3(0, 3.55, 8.42), V3(0, 3.82, 7.98), V3(0, 3.72, 7.62)]);
  parent.add(tubeAlong(c, .32, .075, goldMat, 32, 11));
  const base = new THREE.Mesh(new THREE.SphereGeometry(.35, 16, 10), goldMat); base.scale.set(1, .85, 1.25); base.position.set(0, 2.17, 7.48); parent.add(base);
  // 上翘尾端的卷叶
  const leafMat = goldLight;
  for (const s of [1, -1]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), leafMat); leaf.scale.set(.085, .205, .31); leaf.position.set(s * .1, 3.8, 7.72); leaf.rotation.x = .75; leaf.rotation.z = s * -.5; parent.add(leaf);
  }
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), goldMat); crown.scale.set(.15, .08, .26); crown.position.set(0, 3.94, 7.82); crown.rotation.x = .25; parent.add(crown);
}

/* ============================ 火柴人 + 火把 ============================ */
function buildStickFigure() {
  playerRoot = new THREE.Group(); scene.add(playerRoot);
  stickVisual = new THREE.Group(); playerRoot.add(stickVisual);
  const ink = new THREE.MeshStandardMaterial({ color: 0xffcc55, roughness: .42, metalness: .06, emissive: 0xff9c24, emissiveIntensity: .68 });
  const hipY = .61, shY = 1.07, armLen = .47, legLen = .6;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(.062, .048, .5, 10), ink); torso.position.y = .845; stickVisual.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.178, 18, 14), ink); head.scale.set(1, 1.03, .96); head.position.y = 1.29; stickVisual.add(head);
  const joint = (x, y) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), ink); m.position.set(x, y, 0); stickVisual.add(m); };
  joint(0, shY); joint(-.15, shY); joint(.15, shY);
  const limb = len => { const g = new THREE.CylinderGeometry(.048, .056, len, 8); g.translate(0, -len / 2, 0); return new THREE.Mesh(g, ink); };
  leftLeg = new THREE.Group(); leftLeg.position.set(-.076, hipY, 0); leftLeg.add(limb(legLen)); stickVisual.add(leftLeg);
  rightLeg = new THREE.Group(); rightLeg.position.set(.076, hipY, 0); rightLeg.add(limb(legLen)); stickVisual.add(rightLeg);
  leftArm = new THREE.Group(); leftArm.position.set(-.155, shY, 0); const la = limb(armLen); leftArm.add(la); stickVisual.add(leftArm);
  rightArm = new THREE.Group(); rightArm.position.set(.155, shY, 0); rightArm.rotation.x = 2.22;
  const ra = limb(armLen); rightArm.add(ra);
  // 握着火把
  const hand = new THREE.Group(); hand.position.set(0, -armLen, 0); hand.rotation.x = -2.15; rightArm.add(hand);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.032, .041, .66, 9), new THREE.MeshStandardMaterial({ color: 0x6a3c1f, roughness: .52, metalness: .18, emissive: 0x3b1b08, emissiveIntensity: .6 }));
  handle.position.y = .22; handle.rotation.x = -.12; hand.add(handle);
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(.057, .057, .12, 10), new THREE.MeshStandardMaterial({ color: 0xd9a34e, roughness: .4, metalness: .42, emissive: 0x6e430e, emissiveIntensity: .5 })); wrap.position.y = .49; hand.add(wrap);
  const fmat = new THREE.SpriteMaterial({ map: flameTex(), transparent: true, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false, fog: false });
  torchFlame = new THREE.Sprite(fmat); torchFlame.position.set(0, .73, -.015); torchFlame.scale.set(.46, .62, 1); hand.add(torchFlame);
  const gmat = new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,244,190,.95)'], [.2, 'rgba(255,190,92,.72)'], [.52, 'rgba(255,128,48,.25)'], [1, 'rgba(255,110,30,0)']], 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .8 });
  torchGlow = new THREE.Sprite(gmat); torchGlow.position.copy(torchFlame.position); torchGlow.scale.set(1.55, 1.55, 1); hand.add(torchGlow);
  torchLight = new THREE.PointLight(0xffa64b, 22, 6.5, 2); torchLight.position.set(.18, 1.85, -.2); stickVisual.add(torchLight);
  // 脚底柔和投影
  const shadowTex = radialTex([[0, 'rgba(0,0,0,.55)'], [.55, 'rgba(0,0,0,.28)'], [1, 'rgba(0,0,0,0)']], 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, .62), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: .65 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .018; playerRoot.add(shadow);
  // 柔和的自发光晕，让整具黄色暖光小火人从夜色中透出来
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,209,108,.24)'], [.4, 'rgba(255,177,70,.09)'], [1, 'rgba(255,150,50,0)']], 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .62 }));
  aura.position.set(0, .86, 0); aura.scale.set(1.9, 2.2, 1); playerRoot.add(aura);
  stickVisual.rotation.y = 0.08;
}

/* ============================ 远处灯火小船 ============================ */
const LIGHT_LAYOUT = [
  [158, 29], [168, 24.5], [178, 32], [188, 26], [198, 22.5], [208, 30], [218, 25], [228, 31.5],
  [126, 24], [137, 30], [147, 22.5], [236, 27], [245, 23.5], [255, 31],
  [102, 27], [112, 32], [270, 25], [281, 30],
  [0, 26], [22, 30], [44, 23], [66, 31], [84, 25], [300, 28], [314, 24], [328, 32], [342, 26.5], [352, 30]
];
const lightViews = [];
const hitLights = [];
let fireCoreTex, fireHaloTex;

function makeMiniGeometry(seed) {
  const P = { zBow: -2.05 - seed * .18, zStern: 1.9 + seed * .1, beam: .56 + seed * .07, baseBeam: .075, depthMid: .32, baseDepth: .045, top: .27, rise: .26 + seed * .07, zMid: -.06 };
  return { P, prof: hullProfile(P), geo: hullGeometry(P, hullProfile(P), 26, 12) };
}
const MINI_GEOS = [0, 1, 2, 3].map(makeMiniGeometry);
const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5b371f, roughness: .8, metalness: .08, emissive: 0x2a160a, emissiveIntensity: .5, side: THREE.DoubleSide });
const darkWood2 = new THREE.MeshStandardMaterial({ color: 0x764727, roughness: .76, metalness: .08, emissive: 0x32190a, emissiveIntensity: .45, side: THREE.DoubleSide });
const canopyMatDark = new THREE.MeshStandardMaterial({ color: 0x33231c, roughness: .9, metalness: .03, emissive: 0x1d0e08, emissiveIntensity: .45 });
const mastMat = new THREE.MeshStandardMaterial({ color: 0x402818, roughness: .8, emissive: 0x180d07, emissiveIntensity: .4 });
function makeSmallBoat(variant) {
  const g = new THREE.Group();
  const v = variant % 4;
  const hull = new THREE.Mesh(MINI_GEOS[v].geo, v % 2 ? darkWood2 : darkWoodMat); g.add(hull);
  const P = MINI_GEOS[v].P;
  if (v === 0) { // 乌篷小舟
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), canopyMatDark); canopy.scale.set(.5, .38, .88); canopy.position.set(0, P.top + .15, .12); g.add(canopy);
    for (let k = -1; k <= 1; k++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(.47, .022, 6, 16, Math.PI), mastMat); rib.position.set(0, P.top + .12, .12 + k * .5); rib.scale.y = .68; g.add(rib); }
  } else if (v === 1) { // 小灯舫
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.02, .47, 1.05), v % 2 ? mastMat : darkWood2); cab.position.set(0, P.top + .2, .08); g.add(cab);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(.96, .34, 4), darkWood2); roof.position.set(0, P.top + .59, .08); roof.rotation.y = Math.PI / 4; g.add(roof);
    for (const x of [-.26, .26]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(.22, .24), new THREE.MeshBasicMaterial({ color: 0xffc66f, toneMapped: false, side: THREE.DoubleSide })); win.position.set(x, P.top + .23, -.455); g.add(win); }
  } else if (v === 2) { // 小帆船
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.035, .052, 2.15, 7), mastMat); mast.position.set(0, P.top + 1.02, .04); g.add(mast);
    const sailGeo = new THREE.BufferGeometry(); sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.2, 0, 1.27, 1.25, 0, .15, .67, 0], 3)); sailGeo.setIndex([0, 1, 2]); sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xe7c58e, roughness: .82, side: THREE.DoubleSide, emissive: 0x5a3d20, emissiveIntensity: .32 })); sail.position.set(.04, P.top - .18, .04); g.add(sail);
    for (let k = 0; k < 3; k++) { const bat = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 1.04 - k * .21, 5), mastMat); bat.rotation.z = Math.PI / 2 - .32; bat.position.set(.49 - k * .115, P.top + 1.44 - k * .47, .035); g.add(bat); }
  } else { // 翘首渔火艇
    const curved = new THREE.CatmullRomCurve3([V3(0, P.top - .06, P.zBow + .28), V3(0, P.top + .32, P.zBow + .07), V3(0, P.top + .48, P.zBow - .1)]);
    g.add(tubeAlong(curved, .12, .032, darkWood2, 10, 7));
    const back = new THREE.CatmullRomCurve3([V3(0, P.top - .04, P.zStern - .22), V3(0, P.top + .24, P.zStern - .04)]);
    g.add(tubeAlong(back, .1, .035, darkWood2, 8, 7));
  }
  // 灯竿与灯笼罩
  const px = v === 2 ? -.48 : (v === 1 ? .58 : .38), pz = v === 2 ? .5 : (v === 1 ? -.4 : -.48);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.026, .04, 1.08, 7), mastMat); pole.position.set(px, P.top + .52, pz); g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .26, 6), mastMat); arm.rotation.z = Math.PI / 2; arm.position.set(px + .1, P.top + 1.05, pz); g.add(arm);
  const fireLocal = V3(px + .21, P.top + .99, pz);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.095, 12, 9), new THREE.MeshBasicMaterial({ color: v === 1 ? 0xffb45a : 0xffd27e, toneMapped: false })); lamp.scale.y = 1.25; lamp.position.copy(fireLocal); g.add(lamp);
  return { group: g, fireLocal };
}
function buildLights() {
  fireCoreTex = radialTex([[0, 'rgba(255,255,244,1)'], [.12, 'rgba(255,249,205,1)'], [.27, 'rgba(255,214,116,.96)'], [.48, 'rgba(255,145,54,.56)'], [.74, 'rgba(255,98,28,.18)'], [1, 'rgba(255,80,10,0)']], 128);
  fireHaloTex = radialTex([[0, 'rgba(255,222,148,.72)'], [.18, 'rgba(255,180,88,.44)'], [.45, 'rgba(255,132,52,.16)'], [.75, 'rgba(255,106,38,.045)'], [1, 'rgba(255,90,20,0)']], 128);
  const hullPoints = [[-2.6, 6.5, .85], [2.6, 6.5, .85], [-2.2, 3.4, .72], [2.2, 3.4, .72]].map(a => V3(a[0], .0, a[1]));
  ALL_ITEMS.forEach((item, i) => {
    const [deg, radius] = LIGHT_LAYOUT[i];
    const a = deg * Math.PI / 180;
    const built = makeSmallBoat(i);
    const { group: g, fireLocal } = built;
    g.position.set(Math.sin(a) * radius, 0, Math.cos(a) * radius);
    g.rotation.y = a + ((i * 37) % 9 - 4) * .028;
    const sc = .88 + ((i * 17) % 7) * .055; g.scale.setScalar(sc);
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireCoreTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .98 }));
    core.position.copy(fireLocal); core.scale.set(1.36, 1.58, 1); g.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireHaloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .72 }));
    halo.position.copy(fireLocal); halo.scale.set(5.2, 5.0, 1); g.add(halo);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.18, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hit.position.copy(fireLocal); hit.userData.lightIndex = i; g.add(hit); hitLights.push(hit);
    scene.add(g);
    lightViews.push({ item, index: i, group: g, core, halo, hit, fireLocal, phase: i * 1.73, hover: 0, bright: 0, world: V3(0, 0, 0) });
  });
  // 水面倒影：二十八盏灯 + 主船下四团暖光
  scene.updateMatrixWorld(true);
  lightViews.forEach(v => {
    v.world.copy(v.fireLocal); v.group.localToWorld(v.world);
    waterMaterial.uniforms.uLightsPos.value[v.index].copy(v.world);
    const rgb = rgbOf(ZONES[CATEGORIES[v.item.catIndex].zone].accent);
    waterMaterial.uniforms.uLightCol.value[v.index].set(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  });
  const warm = [[255, 190, 96], [255, 202, 112], [255, 170, 82], [255, 182, 92]];
  hullPoints.forEach((p, k) => {
    waterMaterial.uniforms.uLightsPos.value[28 + k].copy(p);
    const col = warm[k]; waterMaterial.uniforms.uLightCol.value[28 + k].set(col[0] / 255, col[1] / 255, col[2] / 255);
  });
}

/* ============================ 舞台：渲染器、天空、水面 ============================ */
let renderer, scene, camera, waterMaterial, skyGroup, moon, dust;
const camState = { pos: V3(0, 8, 20), look: V3(0, 2, 0), focus: V3(0, 1.55, 1.35), init: false };

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.14; renderer.setClearColor(0, 0);
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x071824, .0052);
  camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, .08, 220); scene.add(camera);
  scene.add(new THREE.AmbientLight(0xfff0dc, 1.25));
  scene.add(new THREE.HemisphereLight(0xc1e9ff, 0x3d2110, 1.28));
  const key = new THREE.DirectionalLight(0xffe3b0, 2.25); key.position.set(5, 10, 13); scene.add(key);
  const rim = new THREE.DirectionalLight(0x78cfea, .95); rim.position.set(-9, 5, -7); scene.add(rim);
  const fill = new THREE.PointLight(0xffbf66, 28, 16, 2); fill.position.set(2.6, 4.1, 3.0); scene.add(fill);
}
function setupSky() {
  skyGroup = new THREE.Group(); camera.add(skyGroup);
  const n = 360, pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let s = 9281; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < n; i++) { const z = -18 - r() * 40, spread = .44 + r() * .52; pos[i * 3] = (r() - .5) * 2 * (-z) * spread; pos[i * 3 + 1] = (r() - .1) * (-z) * .48; pos[i * 3 + 2] = z; const warm = r(), b = .32 + r() * .68; col[i * 3] = b; col[i * 3 + 1] = b * (.88 + warm * .08); col[i * 3 + 2] = b * (.72 + (1 - warm) * .26); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: .34, map: radialTex([[0, 'rgba(255,250,235,1)'], [.24, 'rgba(255,244,218,.95)'], [.5, 'rgba(255,230,190,.32)'], [1, 'rgba(255,220,170,0)']], 64), transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, toneMapped: false, fog: false }));
  stars.renderOrder = -20; skyGroup.add(stars);
  moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,250,228,1)'], [.115, 'rgba(255,246,212,1)'], [.155, 'rgba(255,231,170,.92)'], [.22, 'rgba(255,210,135,.44)'], [.36, 'rgba(252,190,105,.16)'], [.62, 'rgba(247,173,89,.045)'], [1, 'rgba(247,173,89,0)']], 512), transparent: true, opacity: .96, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  moon.position.set(13.8, 12.6, -46); moon.scale.set(10.8, 10.8, 1); moon.renderOrder = -19; skyGroup.add(moon);
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,215,150,.2)'], [.35, 'rgba(255,190,110,.09)'], [.7, 'rgba(240,160,90,.03)'], [1, 'rgba(240,160,90,0)']], 128), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })); haze.position.set(13.8, 12.5, -47); haze.scale.set(25, 19, 1); haze.renderOrder = -20; skyGroup.add(haze);
}
function setupDust() {
  const n = 86, pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let s = 71337; const r = () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, rad = 3 + r() * 15; pos[i * 3] = Math.sin(a) * rad; pos[i * 3 + 1] = .12 + r() * 3.4; pos[i * 3 + 2] = Math.cos(a) * rad; const b = .32 + r() * .6; col[i * 3] = b; col[i * 3 + 1] = b * .75; col[i * 3 + 2] = b * .42; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({ size: .14, map: radialTex([[0, 'rgba(255,244,212,1)'], [.22, 'rgba(255,208,132,.85)'], [.5, 'rgba(255,180,95,.25)'], [1, 'rgba(255,170,80,0)']], 64), transparent: true, opacity: .52, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, toneMapped: false, fog: false }));
  dust.userData.base = pos.slice(); scene.add(dust);
}
function setupWater() {
  const zero = () => V3(0, -100, 0), col = () => new THREE.Vector3(0, 0, 0);
  waterMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCam: { value: V3(0, 6, 15) }, uLightsPos: { value: Array.from({ length: 32 }, zero) }, uLightCol: { value: Array.from({ length: 32 }, col) } },
    vertexShader: `uniform float uTime; varying vec3 vWorld; varying float vWave;
      float waveH(vec2 p,float t){ return .085*sin(p.x*.42+t*.85)+.07*sin(p.y*.58-t*.7+p.x*.13)+.042*sin((p.x+p.y)*.95+t*1.25)+.025*sin((p.x-p.y)*1.75-t*1.6); }
      void main(){ vec3 p=position; float wx=p.x, wz=-p.y; float h=waveH(vec2(wx,wz),uTime); p.z+=h; vWave=h; vec4 wp=modelMatrix*vec4(p,1.0); vWorld=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `precision highp float; uniform float uTime; uniform vec3 uCam; uniform vec3 uLightsPos[32]; uniform vec3 uLightCol[32]; varying vec3 vWorld; varying float vWave;
      void main(){ vec2 p=vWorld.xz; float t=uTime; vec3 camP=uCam; float dc=distance(camP.xz,p);
        vec3 deep=vec3(.010,.056,.084), mid=vec3(.028,.142,.176); vec3 col=mix(deep,mid,smoothstep(1.8,32.0,dc));
        float w1=sin(p.x*.62+t*.55+sin(p.y*.38+t*.24)*1.7); float w2=sin(p.y*1.42-t*.74+p.x*.27+sin(p.x*.42+t*.22)*1.1); float w3=sin((p.x+p.y)*.92+t*.46);
        float ripples=w1*.55+w2*.32+w3*.22;
        col += vec3(.022,.085,.095)*smoothstep(.3,1.3,ripples);
        col += vec3(.018,.052,.06)*smoothstep(.70,1.05,w2*.6+w1*.4);
        col += vec3(.026,.052,.052)*clamp(vWave*4.2,-.7,1.0);
        vec3 total=vec3(0.0);
        for(int i=0;i<32;i++){
          vec2 lp=uLightsPos[i].xz; vec2 toCam=normalize(camP.xz-lp); vec2 rel=p-lp; float along=dot(rel,toCam); float across=dot(rel,vec2(-toCam.y,toCam.x));
          float shimmer=sin(p.x*4.6+sin(p.y*3.1+t*.9)*1.4+t*1.1)*.5+.5; shimmer*=sin(p.y*3.3-t*.85+p.x*1.7)*.32+.68;
          float width=.34+max(along,0.0)*.115; float streak=exp(-(across*across)/(width*width)); streak*=exp(-max(along,0.0)*.30); streak*=smoothstep(-.88,.25,along); streak*=.30+.70*shimmer;
          total += uLightCol[i]*streak;
        }
        col += total*(.30+.02*clamp(vWave*8.0,-1.0,1.0));
        float horizon=smoothstep(17.0,48.0,dc); col=mix(col,vec3(.030,.095,.126),horizon*.70);
        gl_FragColor=vec4(col,1.0);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(168, 168, 150, 150), waterMaterial); mesh.rotation.x = -Math.PI / 2; mesh.position.y = 0; mesh.renderOrder = -2; scene.add(mesh);
}

/* ============================ 多船世界：主船 + 五条篇章船 ============================ */
const ships = [];
const fireViews = [];
let homeShip = null;
let flagship = null;
const tmpA = V3(), tmpB = V3(), tmpC = V3(), tmpD = V3();

function isHomeWalk(x, z) {
  if (z < -5.35 || z > 5.18) return false;
  if (Math.abs(x) > railX(z) - .18) return false;
  if (Math.hypot(x - POLE.x, z - POLE.z) < POLE.r) return false;
  return true;
}
function buildAllShips() {
  initFireTextures();
  // 出发点：白纸折成的小船（新的 homeShip）
  homeShip = (homeShip && homeShip.paper) ? homeShip : buildPaperHome(scene);
  // 第二篇章船：保留原金色龙首大翼船造型，整体放大为旗舰，安放在远处水面
  boatRoot.position.set(8.0, 0, -15.6); boatRoot.rotation.y = 1.397; boatRoot.scale.set(1.34, 1.14, 1.07);
  flagship = { id: 'ch2', ci: 1, name: '大翼船', root: boatRoot, motion: boatMotion, deckY: z => deckY(z), railX: z => railX(z), spawn: [0, 3.55], fires: [], phase: .35, walk: isHomeWalk, label: null };
  const ff = attachFire(flagship, 'big', V3(.82, deckY(3.55) + 1.08, 3.55), { label: '第二篇章|大翼船', accent: '#f2c36b' }, fireViews);
  [[-.82, -3.9], [.82, -2.25], [-.82, -.35], [.86, 1.05], [-.82, 4.1], [.8, 4.42]].forEach((a, k) => attachFire(flagship, 'small', V3(a[0], deckY(a[1]) + .6, a[1]), { entry: k }, fireViews));
  const built = buildTargetShips(scene, fireViews);
  const byCi = { 1: flagship }; built.forEach(s => { byCi[s.ci] = s; });
  ships.push(homeShip, byCi[0], byCi[1], byCi[2], byCi[3], byCi[4]);
  ships.forEach(s => { if (s.ci >= 0) s.chapter = CHAPTERS[s.ci]; });
  fireViews.forEach((f, i) => { f.index = i; f.hit.userData.fireIndex = i; hitLights.push(f.hit); f.world = V3(); });
  state.activeShip = homeShip;
}
function shipPoint(ship, x, y, z, out = tmpD) { out.set(x, y, z); return ship.motion.localToWorld(out); }
function updatePlayerWorld(ship) {
  shipPoint(ship, player.x, ship.deckY(player.z), player.z, tmpA);
  playerRoot.position.copy(tmpA);
}
function showToast(html, ms = 3200) {
  let el = $('#chapterToast'); if (!el) return;
  el.innerHTML = html; el.classList.add('is-show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('is-show'), ms);
}
function enterShip(ship, viaTravel = false) {
  state.activeShip = ship; state.activeLight = ship.ci >= 0 ? CHAPTERS[ship.ci].start : -1; dom.body.classList.toggle('is-on-chapter', ship.ci >= 0); state.zoomTarget = ship.ci >= 0 ? 14.2 : 12.6;
  player.x = ship.spawn[0]; player.z = ship.spawn[1]; player.facing = 0; player.facingTarget = 0; player.moving = 0; player.phase = 0;
  state.orbitYawTarget = ship.root.rotation.y + .16;
  updatePlayerWorld(ship); shipPoint(ship, player.x, ship.deckY(player.z), player.z, tmpA); camState.focus.copy(tmpA);
  if (ship.ci >= 0) { ship.activated = true; showToast(`<span>已登船</span><strong>${ship.chapter.n} · ${ship.chapter.title.split(' · ')[0]}</strong><em>${ship.name} · 点击甲板上的小火星翻阅本章图鉴</em>`); announce(`已穿梭到${ship.name}甲板，开启${ship.chapter.n}。点击甲板上的小火星查看本章图文。`); }
  else if (viaTravel) { showToast('<span>已返航</span><strong>白纸折舟 · 小白船</strong><em>五条篇章船仍在远处水面上亮着灯火</em>', 2400); announce('已返回白纸折成的小船。'); }
  paintHUD(); updateDots();
}
function startTravel(ship) {
  if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return;
  if (ship === state.activeShip) return;
  clearKeys(); setHover(null); hideHint(); closeLightbox();
  const from = playerRoot.position.clone(); const to = shipPoint(ship, ship.spawn[0], ship.deckY(ship.spawn[1]), ship.spawn[1], V3());
  state.travel = { ship, from, to, start: state.clock, dur: 1.35 };
  announce(`正在穿梭到${ship.name}甲板。`);
}
function returnHome() { if (state.travel) return; startTravel(homeShip); }
function updateTravel(dt) {
  const tr = state.travel; if (!tr) return;
  const p = clamp((state.clock - tr.start) / tr.dur, 0, 1), e = p * p * (3 - 2 * p);
  playerRoot.position.lerpVectors(tr.from, tr.to, e); playerRoot.position.y += Math.sin(p * Math.PI) * 3.6;
  stickVisual.rotation.y = p * Math.PI * 2; stickVisual.rotation.z = Math.sin(p * Math.PI) * .14; stickVisual.position.y = Math.sin(p * Math.PI) * .12;
  leftArm.rotation.x = -1.25 * Math.sin(p * Math.PI); leftLeg.rotation.x = .55 * Math.sin(p * Math.PI); rightLeg.rotation.x = -.55 * Math.sin(p * Math.PI);
  if (p >= 1) { const target = tr.ship; state.travel = null; enterShip(target, true); }
}

/* ============================ 输入、屏幕相对移动与跟随镜头 ============================ */
function clearKeys() { keys.clear(); }
function updatePlayer(dt) {
  if (state.travel) { updateTravel(dt); flickerTorch(); return; }
  const ship = state.activeShip || homeShip;
  let fwd = 0, str = 0, active = state.entered && !state.lightboxOpen && !state.gameOpen;
  if (active) {
    if (keys.has('w') || keys.has('arrowup')) fwd += 1;
    if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
    if (keys.has('d') || keys.has('arrowright')) str += 1;
    if (keys.has('a') || keys.has('arrowleft')) str -= 1;
  }
  // 关键改动：把屏幕画面正对方向投影到地面，作为“前方”；右方向为相机右方向。
  const yaw = state.orbitYaw;
  let dx = -Math.sin(yaw) * fwd + Math.cos(yaw) * str;
  let dz = -Math.cos(yaw) * fwd - Math.sin(yaw) * str;
  const mag = Math.hypot(dx, dz);
  if (mag > 0) {
    dx /= mag; dz /= mag; hideHint();
    const step = player.speed * dt, nx = player.x + dx * step, nz = player.z + dz * step;
    if (ship.walk(nx, player.z)) player.x = nx;
    if (ship.walk(player.x, nz)) player.z = nz;
    player.facingTarget = Math.atan2(-dx, -dz);
    player.moving += (1 - player.moving) * damp(dt, 12);
  } else player.moving += (0 - player.moving) * damp(dt, 10);
  let diff = player.facingTarget - player.facing; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
  player.facing += diff * damp(dt, 12);
  player.phase += dt * 10.2 * player.moving;
  const sw = Math.sin(player.phase) * .62 * player.moving;
  leftLeg.rotation.x = sw; rightLeg.rotation.x = -sw; leftArm.rotation.x = -sw * .72;
  rightArm.rotation.x = 2.22 + Math.sin(player.phase * 2) * .035 * player.moving;
  const bob = Math.abs(Math.sin(player.phase)) * .042 * player.moving + Math.sin(state.clock * 1.6) * .008;
  stickVisual.position.y = bob; stickVisual.rotation.y = player.facing; stickVisual.rotation.z = Math.sin(player.phase) * .035 * player.moving;
  updatePlayerWorld(ship); flickerTorch();
}
function flickerTorch() {
  const t = state.clock, f1 = Math.sin(t * 11.5) * .06 + Math.sin(t * 17.3 + 1.2) * .035, boost = state.travel ? 1.35 : 1;
  torchFlame.scale.set((.46 + f1 * .6) * boost, (.62 + f1 + Math.sin(t * 8.1) * .035) * boost, 1);
  torchFlame.material.rotation = Math.sin(t * 5.7) * .08;
  torchGlow.scale.setScalar((1.55 + Math.sin(t * 9.4) * .1 + Math.sin(t * 15.8) * .045) * boost);
  torchGlow.material.opacity = .74 + Math.sin(t * 12.6) * .08;
  if (torchLight) torchLight.intensity = (22 + f1 * 42) * boost;
}
function nearestYaw(yaw, ref) { while (yaw - ref > Math.PI) yaw -= Math.PI * 2; while (yaw - ref < -Math.PI) yaw += Math.PI * 2; return yaw; }
function aimAtWorld(point) {
  playerRoot.getWorldPosition(tmpB); const dx = point.x - tmpB.x, dz = point.z - tmpB.z;
  state.orbitYawTarget = nearestYaw(Math.atan2(-dx, -dz), state.orbitYawTarget);
}
function aimCameraAtLight(index) { const f = fireViews[index]; if (!f) return; f.hit.getWorldPosition(tmpB); aimAtWorld(tmpB); }

function updateCamera(dt) {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect; camera.fov = aspect < .8 ? 57 : 53; camera.updateProjectionMatrix();
  let wantPos = tmpA, wantLook = tmpB;
  if (!state.entered) {
    const yaw = .46 + Math.sin(state.clock * .115) * .075;
    const R = aspect < .8 ? 24.5 : 24.0, H = aspect < .8 ? 7.8 : 7.05;
    const center = tmpC.set(0, 1.9, -1.8);
    wantPos.set(center.x + Math.sin(yaw) * R, H, center.z + Math.cos(yaw) * R);
    const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const shift = aspect < .8 ? 2.4 : 4.85;
    wantLook.set(center.x - rightX * shift, 2.18, center.z - rightZ * shift);
  } else {
    playerRoot.getWorldPosition(tmpC);
    camState.focus.lerp(tmpC, damp(dt, state.travel ? 3.6 : 7));
    const zoom = state.zoom = state.zoom + (state.zoomTarget - state.zoom) * damp(dt, 6);
    let dy = state.orbitYawTarget - state.orbitYaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    state.orbitYaw += dy * damp(dt, state.travel ? 2.4 : 5.0);
    const chapterView = state.activeShip && state.activeShip.ci >= 0;
    const yaw = state.orbitYaw, R = Math.max(9.2, zoom * (aspect < .8 ? 1.22 : 1)) + (chapterView ? 1.4 : 0), H = aspect < .8 ? 5.65 : (chapterView ? 5.62 : 5.35);
    const f = camState.focus;
    let camZ = f.z + Math.cos(yaw) * R;
    if (state.activeShip === homeShip && Math.cos(yaw) > .2) camZ = Math.max(camZ, 13.38);
    wantPos.set(f.x + Math.sin(yaw) * R, f.y + H + Math.sin(state.clock * .37) * .035, camZ);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    wantLook.set(f.x + fx * 1.9, f.y + 1.32, f.z + fz * 1.9);
  }
  if (!camState.init) { camState.pos.copy(wantPos); camState.look.copy(wantLook); camState.init = true; if (state.entered) { playerRoot.getWorldPosition(tmpC); camState.focus.copy(tmpC); } }
  camState.pos.lerp(wantPos, damp(dt, state.entered ? 4.3 : 2.2)); camState.look.lerp(wantLook, damp(dt, state.entered ? 5.2 : 2.2));
  camera.position.copy(camState.pos); camera.lookAt(camState.look);
}

/* ============================ 火光拾取、悬停与篇章进度 ============================ */
const raycaster = new THREE.Raycaster(), pointerNDC = new THREE.Vector2();
function pickFire(cx, cy) {
  pointerNDC.x = (cx / innerWidth) * 2 - 1; pointerNDC.y = -(cy / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(hitLights, false);
  for (const h of hits) { const f = fireViews[h.object.userData.fireIndex]; if (!f || state.travel) continue; if (f.kind === 'big' || f.shipId === (state.activeShip && state.activeShip.id)) return f.index; }
  return null;
}
function updateTipPosition(x, y) { const tip = $('#fireTip'); if (!tip) return; tip.style.transform = `translate(${Math.min(x + 18, innerWidth - 290)}px, ${Math.max(70, y - 66)}px)`; }
function setHover(id) {
  if (state.hoveredLight === id) return;
  state.hoveredLight = id; const tip = $('#fireTip');
  dom.body.classList.toggle('is-hovering', id !== null && state.entered && !state.lightboxOpen && !state.gameOpen);
  if (!tip) return;
  if (id === null) { tip.classList.remove('is-show'); return; }
  const f = fireViews[id], ch = CHAPTERS[f.ci];
  if (f.kind === 'big') { tip.innerHTML = `<b>${ch.n} · ${ch.ship}</b><span>${f.ci === state.activeShip.ci ? '点击翻阅本章图鉴' : '点击登船 · 穿梭到甲板'}</span>`; }
  else { const e = ch.entries[f.entry % ch.count]; tip.innerHTML = `<b>${e.name}</b><span>${ch.short} · 甲板星火 · 点击翻阅</span>`; }
  tip.classList.add('is-show');
}
function updateLights(dt) {
  const t = state.clock, active = state.activeShip;
  for (const f of fireViews) {
    const visible = f.kind === 'big' || (active && f.shipId === active.id);
    f.core.visible = f.halo.visible = f.hit.visible = visible;
    if (f.label) f.label.visible = !(state.activeShip && state.activeShip.ci === f.ci);
    if (!visible) continue;
    const hov = state.hoveredLight === f.index && state.entered && !state.lightboxOpen && !state.gameOpen && !state.travel ? 1 : 0;
    f.hover += (hov - f.hover) * damp(dt, 11);
    let lit = false;
    if (f.kind === 'small') { const ch = CHAPTERS[f.ci], e = ch.entries[f.entry % ch.count]; lit = litIds.has(e.id); }
    else lit = !!(state.activeShip && state.activeShip.ci === f.ci);
    f.bright += ((lit ? 1 : 0) - f.bright) * damp(dt, 4);
    const fl = .5 + .5 * Math.sin(t * (7.3 + (f.index % 5) * .37) + f.phase) * .62 + .38 * Math.sin(t * (13.1 + (f.index % 3)) + f.phase * 2.2);
    if (f.kind === 'big') {
      const cs = f.baseCore * (1 + f.hover * .24 + f.bright * .1 + fl * .11); f.core.scale.set(cs, cs * 1.18, 1); f.core.material.opacity = .88 + fl * .12;
      const hs = f.baseHalo * (1 + f.hover * .13 + f.bright * .1 + fl * .055); f.halo.scale.set(hs, hs * .95, 1); f.halo.material.opacity = .64 + f.bright * .12 + f.hover * .2 + fl * .1;
    } else {
      const wobX = Math.sin(t * 1.13 + f.phase) * .045, wobY = Math.sin(t * 1.9 + f.phase * 1.6) * .055, cs = f.baseCore * (1 + f.hover * .55 + f.bright * .15 + fl * .2);
      f.core.position.set(f.local.x + wobX, f.local.y + wobY, f.local.z); f.core.scale.set(cs, cs * 1.22, 1); f.core.material.opacity = .78 + fl * .21;
      const hs = f.baseHalo * (1 + f.hover * .55 + f.bright * .22 + fl * .18); f.halo.position.copy(f.core.position); f.halo.scale.set(hs, hs * .95, 1); f.halo.material.opacity = .36 + f.bright * .17 + f.hover * .28 + fl * .11;
      f.hit.position.copy(f.core.position);
    }
  }
}
function markLit(item) {
  if (!item || litIds.has(item.id)) return;
  litIds.add(item.id); dom.litCount.textContent = String(litIds.size);
  dom.litCount.classList.remove('is-pop'); void dom.litCount.offsetWidth; dom.litCount.classList.add('is-pop'); updateDots(); paintHUD();
}
function updateDots() {
  const ship = state.activeShip || homeShip; if (!dom.dots) return; dom.dots.innerHTML = '';
  if (!ship || ship.ci < 0) {
    CHAPTERS.forEach((ch, ci) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dot'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `${ch.n} ${ch.ship}`);
      b.title = `${ch.n} · ${ch.ship}｜点击让镜头转向该船`; b.style.setProperty('--dot-accent', ch.accent); b.style.setProperty('--dot-rgb', ch.rgb.join(','));
      if (ch.entries.some(e => litIds.has(e.id))) b.classList.add('is-lit');
      b.addEventListener('click', () => { if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return; const s = ships.find(x => x.ci === ci); if (!s) return; const f = s.fires.find(x => x.kind === 'big'); if (f) { f.hit.getWorldPosition(tmpB); aimAtWorld(tmpB); hideHint(); announce(`镜头转向${ch.n}船${ch.ship}`); } });
      dom.dots.appendChild(b);
    });
  } else {
    const ch = CHAPTERS[ship.ci];
    ch.entries.forEach((e, li) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dot'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `第${li + 1}件 ${e.name}`);
      b.title = `${pad2(li + 1)} · ${e.name}`; b.style.setProperty('--dot-accent', ch.accent); b.style.setProperty('--dot-rgb', ch.rgb.join(','));
      if (litIds.has(e.id)) b.classList.add('is-lit'); if (state.lightboxOpen && state.currentPhotoIndex === e.gi) b.classList.add('is-active');
      b.addEventListener('click', () => { if (!state.entered || state.gameOpen || state.travel) return; openLightbox(e.gi); });
      dom.dots.appendChild(b);
    });
  }
}
function paintHUD() {
  const ship = state.activeShip || homeShip; if (!ship) return;
  const label = dom.hudIndex.nextElementSibling;
  if (ship.ci < 0) {
    dom.hudCard.style.setProperty('--accent', '#f2c36b'); dom.hudCard.style.setProperty('--accent-rgb', '242,195,107');
    dom.hudZone.textContent = '小白船 · 白纸折舟'; dom.hudIndex.textContent = '5'; if (label) label.textContent = '条篇章船';
    dom.hudTitle.textContent = '一张白纸折成舟，去访五条篇章船';
    dom.hudBlurb.textContent = 'WASD／方向键：跟随画面正前方在纸面甲板行走（不能越过折边或纸峰）· 拖动或 Q／E 环视 · 点击五条船上的大火光登船。';
  } else {
    const ch = CHAPTERS[ship.ci], seen = ch.entries.filter(e => litIds.has(e.id)).length;
    dom.hudCard.style.setProperty('--accent', ch.accent); dom.hudCard.style.setProperty('--accent-rgb', ch.rgb.join(','));
    dom.hudZone.textContent = ch.n; dom.hudIndex.textContent = String(seen); if (label) label.textContent = `/ ${ch.count} 件已阅`;
    dom.hudTitle.textContent = `${ch.short} · ${ship.name}`;
    dom.hudBlurb.textContent = `${ch.motto}。点击甲板上的小火星翻阅本章 ${ch.count} 件舟船图文；火焰是“小火星”，船上的大火光可再翻阅本章。`;
  }
}
function buildDots() { updateDots(); paintHUD(); }

/* ============================ 入馆、返回封面 ============================ */
function enterGallery() {
  if (state.entered) return; state.entered = true; dom.body.classList.add('is-entered'); hideHint();
  if (dom.hintTimer) clearTimeout(dom.hintTimer); dom.body.classList.remove('is-hint-hidden');
  state.hintTimer = setTimeout(() => { dom.body.classList.add('is-hint-hidden'); }, 14000);
  if (!state.activeShip) state.activeShip = homeShip; paintHUD(); updateDots();
  announce('已登上白纸折成的小白船。用WASD或方向键跟随画面方向在纸面甲板行走，点击远处船上的大火光登船开启篇章。');
}
function backToCover() {
  if (!state.entered) return; state.entered = false; state.hoveredLight = null; clearKeys(); state.travel = null;
  dom.body.classList.remove('is-entered', 'is-hint-hidden', 'is-hovering', 'is-dragging'); if (state.hintTimer) { clearTimeout(state.hintTimer); state.hintTimer = 0; }
  if (state.activeShip !== homeShip) enterShip(homeShip, false); else updatePlayerWorld(homeShip);
}

/* ============================ 指针与键盘 ============================ */
let dragState = { active: false, id: null, x: 0, y: 0, yaw: 0, moved: false };
function bindInput() {
  const c = dom.canvas;
  c.addEventListener('pointerdown', e => { if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return; if (e.button !== undefined && e.button !== 0) return; dragState = { active: true, id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.orbitYawTarget, moved: false }; try { c.setPointerCapture(e.pointerId); } catch (_) {} });
  c.addEventListener('pointermove', e => { if (!state.entered || state.lightboxOpen || state.gameOpen) return; if (dragState.active && e.pointerId === dragState.id) { const dx = e.clientX - dragState.x; if (!dragState.moved && Math.abs(dx) > 5) dragState.moved = true; if (dragState.moved) { dom.body.classList.add('is-dragging'); state.orbitYawTarget = dragState.yaw - dx * .0052; hideHint(); setHover(null); } } else if (!dragState.active) { setHover(pickFire(e.clientX, e.clientY)); updateTipPosition(e.clientX, e.clientY); } });
  const finish = e => { if (!dragState.active || e.pointerId !== dragState.id) return; dragState.active = false; dom.body.classList.remove('is-dragging'); try { c.releasePointerCapture(e.pointerId); } catch (_) {} if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return; if (dragState.moved) state.suppressClickAt = performance.now() + 240; else { const idx = pickFire(e.clientX, e.clientY); if (idx !== null) onClickFire(idx); } dragState.moved = false; };
  c.addEventListener('pointerup', finish);
  c.addEventListener('pointercancel', () => { dragState.active = false; dom.body.classList.remove('is-dragging'); });
  c.addEventListener('pointerleave', () => { if (!dragState.active) setHover(null); });
  c.addEventListener('mousemove', e => { if (!state.entered || state.lightboxOpen || state.gameOpen || dragState.active) return; setHover(pickFire(e.clientX, e.clientY)); updateTipPosition(e.clientX, e.clientY); });
  c.addEventListener('click', e => { if (!state.entered || state.lightboxOpen || state.gameOpen || dragState.active || state.travel || performance.now() < state.suppressClickAt) return; const idx = pickFire(e.clientX, e.clientY); if (idx !== null) onClickFire(idx); });
  c.addEventListener('contextmenu', e => e.preventDefault());
  dom.prevBtn.setAttribute('aria-label', '向左转动视角'); dom.nextBtn.setAttribute('aria-label', '向右转动视角');
  dom.prevBtn.addEventListener('click', () => { if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return; state.orbitYawTarget += .42; hideHint(); });
  dom.nextBtn.addEventListener('click', () => { if (!state.entered || state.lightboxOpen || state.gameOpen || state.travel) return; state.orbitYawTarget -= .42; hideHint(); });
  window.addEventListener('wheel', e => { if (!state.entered || state.lightboxOpen || state.gameOpen) return; if (e.target.closest && e.target.closest('.hud, .topbar')) return; e.preventDefault(); state.zoomTarget = clamp(state.zoomTarget + Math.sign(e.deltaY) * .65, 9.2, 15.5); hideHint(); }, { passive: false });
  window.addEventListener('keydown', e => {
    if (state.gameOpen) { if (e.key === 'Escape') { e.preventDefault(); closeGame(); } return; }
    if (state.lightboxOpen) { if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); } else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); } return; }
    if (!state.entered) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); hideHint(); }
    else if (k === 'q') { state.orbitYawTarget += .28; hideHint(); } else if (k === 'e') { state.orbitYawTarget -= .28; hideHint(); }
  });
  window.addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); });
  window.addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearKeys(); if (game.phase === 'running' && state.gameOpen) backToFree(); } });
  dom.enterBtn.addEventListener('click', enterGallery);
  dom.coverGameBtn.addEventListener('click', () => { openGame(); });
  dom.brandHome.addEventListener('click', e => { e.preventDefault(); closeLightbox(); backToCover(); });
  dom.openGameTop.addEventListener('click', openGame);
  const rb = $('#returnHomeBtn'); if (rb) rb.addEventListener('click', () => { if (state.travel) return; closeLightbox(); returnHome(); });
  dom.lbClose.addEventListener('click', closeLightbox); dom.lbBackdrop.addEventListener('click', closeLightbox);
  dom.lbPrev.addEventListener('click', () => stepLightbox(-1)); dom.lbNext.addEventListener('click', () => stepLightbox(1));
  gameEls.close.addEventListener('click', closeGame); gameEls.start.addEventListener('click', startChallenge); gameEls.backFree.addEventListener('click', backToFree);
  gameEls.freeReset.addEventListener('click', () => { if (game.phase === 'free') resetFree(); });
  gameEls.segBtns.forEach(b => b.addEventListener('click', () => setFreeMode(b.dataset.mode)));
  window.addEventListener('resize', onResize);
}
function onResize() { if (!renderer) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(innerWidth, innerHeight, false); }
function onClickFire(index) {
  const f = fireViews[index]; if (!f) return; hideHint();
  if (f.kind === 'big') {
    const target = ships.find(s => s.ci === f.ci); if (!target) return;
    if (state.activeShip === target) openLightbox(CHAPTERS[f.ci].start); else startTravel(target);
  } else { const ch = CHAPTERS[f.ci]; if (state.activeShip && state.activeShip.ci === f.ci) openLightbox(ch.entries[f.entry % ch.count].gi); }
}

/* ============================ 篇章图鉴：大图 + 本章缩略图带 ============================ */
let lastFocusedBeforeModal = null;
function renderThumbs(ch) {
  const box = $('#lbThumbs'); if (!box) return; box.innerHTML = '';
  ch.entries.forEach((e, li) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lb-thumb'; b.title = `${pad2(li + 1)} · ${e.name}`; b.setAttribute('aria-label', `查看 ${e.name}`);
    if (litIds.has(e.id)) b.classList.add('is-viewed'); if (e.gi === state.currentPhotoIndex) b.classList.add('is-active');
    const img = document.createElement('img'); img.src = PHOTO_SRC[e.id]; img.alt = e.name; img.draggable = false; b.appendChild(img);
    const num = document.createElement('span'); num.textContent = pad2(li + 1); b.appendChild(num);
    b.addEventListener('click', () => openLightbox(e.gi)); box.appendChild(b);
  });
  requestAnimationFrame(() => { const act = box.querySelector('.is-active'); if (act) act.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); });
}
function openLightbox(globalIndex) {
  if (state.gameOpen) return; const item = ENTRIES[globalIndex]; if (!item) return;
  if (!state.lightboxOpen) lastFocusedBeforeModal = document.activeElement;
  state.currentPhotoIndex = globalIndex; state.lightboxOpen = true; state.hoveredLight = null; state.activeLight = globalIndex; dom.body.classList.remove('is-hovering', 'is-dragging'); clearKeys(); hideHint(); setHover(null);
  markLit(item);
  const ch = CHAPTERS[item.ci], li = item.local;
  dom.lightbox.style.setProperty('--accent', ch.accent); dom.lightbox.style.setProperty('--accent-rgb', ch.rgb.join(','));
  dom.lbZone.textContent = `${ch.n} · ${ch.short}`; dom.lbCounter.textContent = `本篇 ${pad2(li + 1)} / ${ch.count}　·　全展 ${pad2(globalIndex + 1)} / ${TOTAL_ENTRIES}`;
  dom.lbCat.textContent = `${ch.n}｜${ch.ship}甲板 · 星火 ${pad2(li + 1)}`; dom.lbName.textContent = item.name; dom.lbName.classList.toggle('is-long', item.name.length >= 8); dom.lbMeta.textContent = item.meta; dom.lbDesc.textContent = item.desc;
  dom.lbImg.src = PHOTO_SRC[item.id]; dom.lbImg.alt = `${item.name} · 馆藏船模与展陈实拍`; dom.lbImg.style.animation = 'none'; void dom.lbImg.offsetWidth; dom.lbImg.style.animation = '';
  dom.lightbox.classList.add('is-open'); dom.lightbox.setAttribute('aria-hidden', 'false'); dom.lightbox.querySelector('.lightbox__info').scrollTop = 0;
  renderThumbs(ch); updateDots(); paintHUD();
  setTimeout(() => { try { dom.lbClose.focus({ preventScroll: true }); } catch (_) {} }, 60);
  announce(`已点亮${item.name}。${item.meta}。${item.desc}`);
}
function closeLightbox() { if (!state.lightboxOpen) return; state.lightboxOpen = false; dom.lightbox.classList.remove('is-open'); dom.lightbox.setAttribute('aria-hidden', 'true'); updateDots(); paintHUD(); if (lastFocusedBeforeModal && lastFocusedBeforeModal.focus) { try { lastFocusedBeforeModal.focus({ preventScroll: true }); } catch (_) {} } }
function stepLightbox(delta) {
  if (!state.lightboxOpen) return; const cur = ENTRIES[state.currentPhotoIndex], ch = CHAPTERS[cur.ci];
  const next = (cur.local + delta + ch.count) % ch.count; openLightbox(ch.entries[next].gi);
}

/* ============================ 八槽守舱人（沿用 v0.1 规则与界面） ============================ */
const gameEls = { overlay: $('#gameOverlay'), close: $('#gameClose'), hull: $('#hull'), cells: $('#gCells'), time: $('#gTime'), plug: $('#gPlug'), flood: $('#gFlood'), status: $('#gStatus'), statusText: $('#gStatusText'), freeTools: $('#gFreeTools'), backFree: $('#gBackFree'), freeReset: $('#gFreeReset'), start: $('#gStart'), startLabel: $('#gStartLabel'), hintline: $('#gHintline'), result: $('#gResult'), resultSeal: $('#gResultSeal'), resultTitle: $('#gResultTitle'), resultSub: $('#gResultSub'), segBtns: $$('.seg__btn') };
const G_GOAL = 30, G_MAX_FLOOD = 5;
const game = { phase: 'free', freeMode: 'yes', freeHole: -1, t: 0, holes: [], water: new Array(8).fill(0), plugged: 0, spawnTimer: 0, cells: [] };
function buildGameCells() {
  gameEls.cells.innerHTML = '';
  CN.forEach((num, i) => { const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cell'; btn.dataset.i = String(i); btn.innerHTML = `<span class="cell__no">${num}</span><div class="cell__water"></div><span class="cell__tag">干燥</span><div class="cell__hole" aria-hidden="true"></div>`; gameEls.cells.appendChild(btn); game.cells.push({ btn, water: $('.cell__water', btn), tag: $('.cell__tag', btn), num }); btn.addEventListener('click', () => onCellClick(i)); });
}
function setStatus(text, variant = '') { gameEls.status.className = 'game__status' + (variant ? ' ' + variant : ''); gameEls.statusText.textContent = text; }
function hideResult() { gameEls.result.classList.remove('is-shown', 'is-win', 'is-lose'); gameEls.result.hidden = true; }
function showResult(win, flooded) {
  gameEls.result.hidden = false; gameEls.result.classList.toggle('is-win', win); gameEls.result.classList.toggle('is-lose', !win); gameEls.resultSeal.textContent = win ? '守' : '沉'; gameEls.resultTitle.textContent = win ? '撑住了！' : '船沉了';
  gameEls.resultSub.textContent = win ? `撑过 ${game.t.toFixed(1)} 秒 · 补上 ${game.plugged} 个洞 · 进水 ${flooded} 舱` : `坚持 ${game.t.toFixed(1)} 秒 · 补上 ${game.plugged} 个洞 · 进水 ${flooded} 舱`;
  requestAnimationFrame(() => { gameEls.result.classList.add('is-shown'); });
}
function freeTargets() { if (game.freeHole < 0) return new Array(8).fill(0); if (game.freeMode === 'no') return new Array(8).fill(1); return Array.from({ length: 8 }, (_, i) => i === game.freeHole ? 1 : 0); }
function paintFreeCells() {
  const wet = freeTargets(); let n = 0;
  game.cells.forEach((c, i) => { const w = wet[i] > 0; if (w) n++; c.water.style.height = w ? '100%' : '0%'; c.btn.classList.toggle('is-hole', game.freeHole === i); c.btn.classList.toggle('is-wet', w); c.btn.classList.toggle('is-flooded', w); c.btn.classList.add('is-clickable'); c.btn.classList.remove('is-sealed'); c.tag.textContent = w ? '进水' : '干燥'; c.btn.setAttribute('aria-label', `${c.num}号舱，${w ? '进水' : '干燥'}${game.freeHole === i ? '，有破洞' : ''}`); });
  gameEls.time.textContent = '0.0'; gameEls.plug.textContent = '0'; gameEls.flood.textContent = String(n);
}
function updateFreeStatus(afterRepair = false) {
  if (game.freeHole < 0) { setStatus('轻点任意一舱，戳破船底；再点一次，把它补上。'); return; }
  if (game.freeMode === 'no') setStatus('无隔舱：没有舱壁阻挡，水漫向整条船——八个舱一起进水！', 'is-alert');
  else if (afterRepair) setStatus(`「${CN[game.freeHole]}」号舱补好了，水正从这一格排退。`);
  else setStatus(`有隔舱：水被关在「${CN[game.freeHole]}」号舱里，其余七舱仍干燥。`);
}
function resetFree() { game.freeHole = -1; paintFreeCells(); updateFreeStatus(); }
function clearChallengeVisual() { game.holes = []; game.water.fill(0); game.plugged = 0; game.t = 0; game.spawnTimer = 0; gameEls.hull.classList.remove('is-live'); game.cells.forEach(c => c.btn.classList.remove('is-hole', 'is-wet', 'is-flooded', 'is-sealed')); }
function startChallenge() {
  hideResult(); clearChallengeVisual(); game.freeHole = -1; game.phase = 'running'; game.t = 0; game.spawnTimer = .45; gameEls.hull.classList.add('is-live'); gameEls.freeTools.hidden = true; gameEls.backFree.hidden = false;
  gameEls.startLabel.textContent = '重新开始'; gameEls.hintline.textContent = '挑战进行中：破洞会随机冒出，并不断进水；补得越快，舱里积的水越少。';
  gameEls.time.textContent = '0.0'; gameEls.plug.textContent = '0'; gameEls.flood.textContent = '0';
  game.cells.forEach(c => { c.water.style.height = '0%'; c.tag.textContent = '干燥'; c.btn.classList.add('is-clickable'); c.btn.setAttribute('aria-label', `${c.num}号舱，干燥`); });
  setStatus('破洞即将出现——看准正在冒水的舱，点它，把它补上！'); announce('堵漏挑战开始，目标撑过30秒。');
}
function backToFree() {
  hideResult(); clearChallengeVisual(); game.phase = 'free'; game.freeHole = -1; gameEls.freeTools.hidden = false; gameEls.backFree.hidden = true; gameEls.startLabel.textContent = '开始堵漏挑战'; gameEls.hintline.textContent = '实验模式：有隔舱时，水只留在那一格；无隔舱时，整条船一起进水。'; paintFreeCells(); updateFreeStatus();
}
function endChallenge(win) {
  game.phase = 'ended'; let flooded = 0; for (let i = 0; i < 8; i++) if (game.water[i] >= .99) flooded++;
  setStatus(win ? '撑住了！30秒到，八槽把进水关在各自的舱里。' : '5个舱进水，船沉了……别灰心，再来一局。', win ? 'is-win' : 'is-lose');
  gameEls.startLabel.textContent = '再来一局'; gameEls.hintline.textContent = '隔舱争取的是堵漏时间：补得越快，舱里积的水越少。'; showResult(win, flooded); announce(win ? `挑战成功，撑过${game.t.toFixed(1)}秒，补上${game.plugged}个洞。` : `挑战失败，坚持${game.t.toFixed(1)}秒，补上${game.plugged}个洞。`);
}
function renderChallenge() {
  let flooded = 0;
  for (let i = 0; i < 8; i++) { const c = game.cells[i], w = game.water[i], leak = game.holes.indexOf(i) >= 0; if (w >= .99) flooded++; c.water.style.height = (w * 100).toFixed(1) + '%'; c.btn.classList.toggle('is-hole', leak); c.btn.classList.toggle('is-wet', w > .004); c.btn.classList.toggle('is-flooded', w >= .99); c.btn.classList.toggle('is-clickable', leak && game.phase === 'running'); c.tag.textContent = leak && w < .02 ? '破洞' : w >= .99 ? '满舱' : w > .004 ? '进水' : '干燥'; c.btn.setAttribute('aria-label', `${c.num}号舱，${w >= .99 ? '满舱进水' : w > .004 ? '正在进水' : '干燥'}${leak ? '，有破洞' : ''}`); }
  gameEls.time.textContent = Math.min(G_GOAL, game.t).toFixed(1); gameEls.flood.textContent = String(flooded); gameEls.plug.textContent = String(game.plugged); return flooded;
}
function updateGame(dt) {
  if (game.phase !== 'running') return; game.t += dt; game.spawnTimer -= dt;
  if (game.spawnTimer <= 0) { const free = []; for (let i = 0; i < 8; i++) if (game.holes.indexOf(i) < 0 && game.water[i] < .88) free.push(i); if (free.length) game.holes.push(free[Math.floor(Math.random() * free.length)]); game.spawnTimer = Math.max(.85, 1.55 - game.t * .02); }
  for (let i = 0; i < 8; i++) { if (game.holes.indexOf(i) >= 0) game.water[i] = Math.min(1, game.water[i] + dt * .25); else if (game.water[i] > 0) game.water[i] = Math.max(0, game.water[i] - dt * .55); }
  const flooded = renderChallenge(); if (game.t >= G_GOAL) { game.t = G_GOAL; endChallenge(true); return; } if (flooded >= G_MAX_FLOOD) endChallenge(false);
}
function onCellClick(i) {
  if (!state.gameOpen) return;
  if (game.phase === 'running') { const hi = game.holes.indexOf(i); if (hi < 0) { if (game.water[i] < .99) setStatus(`「${CN[i]}」号舱还完好——点正在冒水的破洞，把它补上。`); return; } game.holes.splice(hi, 1); game.plugged++; const c = game.cells[i]; c.btn.classList.remove('is-hole', 'is-sealed'); void c.btn.offsetWidth; c.btn.classList.add('is-sealed'); setTimeout(() => c.btn.classList.remove('is-sealed'), 720); setStatus(`补上第${CN[i]}舱！水正在排退，其余舱仍干燥。`); gameEls.plug.textContent = String(game.plugged); return; }
  if (game.phase === 'ended') return;
  if (game.freeHole === i) { game.freeHole = -1; paintFreeCells(); updateFreeStatus(true); } else { game.freeHole = i; paintFreeCells(); updateFreeStatus(); }
}
function setFreeMode(mode) { if (game.phase !== 'free') return; game.freeMode = mode; gameEls.segBtns.forEach(b => { const on = b.dataset.mode === mode; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); paintFreeCells(); if (game.freeHole < 0) setStatus(mode === 'no' ? '已切换到「无隔舱」：现在点任意一舱戳破，看看整条船会怎样。' : '已切换到「有隔舱」：点任意一舱戳破，看看水被关在哪里。'); else updateFreeStatus(); }
function openGame() {
  if (state.gameOpen || state.travel) return; if (!state.entered) enterGallery(); closeLightbox(); state.gameOpen = true; state.hoveredLight = null; clearKeys(); dom.body.classList.remove('is-hovering', 'is-dragging'); hideHint();
  dom.body.classList.add('is-game-open'); gameEls.overlay.classList.add('is-open'); gameEls.overlay.setAttribute('aria-hidden', 'false'); gameEls.overlay.scrollTop = 0; backToFree(); setTimeout(() => { try { $('#gameDialog').focus({ preventScroll: true }); } catch (_) {} }, 80); announce('已进入八槽守舱人互动舱。');
}
function closeGame() { if (!state.gameOpen) return; if (game.phase !== 'free') backToFree(); state.gameOpen = false; dom.body.classList.remove('is-game-open'); gameEls.overlay.classList.remove('is-open'); gameEls.overlay.setAttribute('aria-hidden', 'true'); try { dom.openGameTop.focus({ preventScroll: true }); } catch (_) {} }

/* ============================ 主循环与启动 ============================ */
let lastFrame = 0;
function tick(now) {
  requestAnimationFrame(tick);
  try {
  if (!lastFrame) lastFrame = now;
  const dt = reduceMotion ? .016 : Math.min(.06, Math.max(.001, (now - lastFrame) / 1000)); lastFrame = now; state.clock += dt;
  ships.forEach(s => { const m = s.motion, p = s.phase || 0; m.position.y = Math.sin(state.clock * .82 + p) * (s.id === 'home' || s.id === 'ch2' ? .045 : .034); m.rotation.z = Math.sin(state.clock * .61 + p) * (s.id === 'ch5' ? .006 : .01); m.rotation.x = Math.sin(state.clock * .47 + p) * .006; });
  if (oarPivots.length) oarPivots.forEach(p => { const u = p.userData; p.rotation.x = u.baseX + Math.sin(state.clock * 1.05 + u.phase) * .035 + player.moving * .025 * Math.sin(state.clock * 3.4 + u.phase * .25); });
  updatePlayer(dt); updateLights(dt); updateGame(dt); updateCamera(dt);
  waterMaterial.uniforms.uTime.value = state.clock; waterMaterial.uniforms.uCam.value.copy(camera.position);
  if (moon) moon.material.opacity = .94 + Math.sin(state.clock * .5) * .025;
  if (dust) { const a = dust.geometry.attributes.position, b = dust.userData.base; for (let i = 0; i < a.count; i++) { a.array[i * 3] = b[i * 3] + Math.sin(state.clock * .22 + i * 1.7) * .19; a.array[i * 3 + 1] = b[i * 3 + 1] + Math.sin(state.clock * .37 + i * .93) * .24; a.array[i * 3 + 2] = b[i * 3 + 2] + Math.cos(state.clock * .19 + i * 2.1) * .16; } a.needsUpdate = true; }
  renderer.render(scene, camera);

  } catch(err) { if(!window.__tickErr){ window.__tickErr=String(err&&err.stack||err); const b=document.querySelector('.brand__draft'); if(b) b.textContent='运行错误：'+(err&&err.message||err); console.error(err); } }
}

async function boot() {
  const stage = t => { const el = document.querySelector('.loading__text'); if (el) el.textContent = t; };
  try {
    const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    await paint();
    setupRenderer(); stage('点灯 · 星空与月色'); setupSky(); setupDust(); stage('点灯 · 起伏水面'); setupWater(); await paint();
    stage('点灯 · 白纸折舟'); const paperHome = buildPaperHome(scene); homeShip = paperHome; await paint(); stage('点灯 · 龙首旗舰与五条篇章船'); await paint();
    buildMainBoat(); buildAllShips(); await paint(); stage('点灯 · HUD 与交互'); buildDots(); buildGameCells(); bindInput(); await paint();
    const totalEl = $('.lit__total'); if (totalEl) totalEl.textContent = `/ ${TOTAL_ENTRIES}`;
    state.ready = true; dom.body.classList.remove('is-loading'); dom.body.classList.add('is-ready'); setTimeout(() => dom.loading.setAttribute('aria-hidden', 'true'), 1100); requestAnimationFrame(tick);
    window.__qianfan = {
      state, player, ships, fireViews, game, ENTRIES, CHAPTERS, keys, enter: enterGallery, enterShip, startTravel, onClickFire, openLightbox, returnHome,
      moveTo(x, z) { const s = state.activeShip; if (s && s.walk(x, z)) { player.x = x; player.z = z; updatePlayerWorld(s); } },
      projectFire(i) { const f = fireViews[i]; f.hit.getWorldPosition(tmpD); tmpD.project(camera); return { x: (tmpD.x + 1) / 2 * innerWidth, y: (1 - tmpD.y) / 2 * innerHeight }; },
      openGame, closeGame
    };
    applyDemo();
  } catch (err) { console.error(err); stage('内部错误：' + (err && err.message || err) + ' @ ' + String(err && err.stack || '').split('\n').slice(0, 2).join(' | ')); }
}
// 验收快捷参数：?demo=night | ship&ci=0..4 | gallery&ci=0..4&entry=0.. | travel&ci= | game&state=...
function applyDemo() {
  const q = new URLSearchParams(location.search), demo = q.get('demo'); if (!demo) return;
  setTimeout(() => {
    try {
      if (demo === 'game') {
        enterGallery(); dom.body.classList.add('is-hint-hidden'); openGame(); const s = q.get('state') || 'free';
        if (s === 'hole') { game.freeHole = 2; paintFreeCells(); updateFreeStatus(); }
        else if (s === 'none') { setFreeMode('no'); game.freeHole = 4; paintFreeCells(); updateFreeStatus(); }
        else if (s === 'run') { startChallenge(); game.t = 11.8; game.holes = [1, 3, 6]; game.water = [0, .62, 0, .46, 0, 0, .28, 0]; game.plugged = 4; renderChallenge(); setStatus('补上第三舱！水正在排退，其余舱仍干燥。'); }
        else if (s === 'win') { startChallenge(); game.t = 30; game.plugged = 17; game.water = [0, 0, .25, 0, 0, 0, 0, 0]; game.holes = []; renderChallenge(); endChallenge(true); }
        else if (s === 'lose') { startChallenge(); game.t = 17.3; game.plugged = 6; game.water = [1, 1, 1, .82, 1, 1, .35, .1]; game.holes = [3, 6]; renderChallenge(); endChallenge(false); }
        return;
      }
      enterGallery(); dom.body.classList.add('is-hint-hidden');
      if (demo === 'ship' || demo === 'gallery' || demo === 'travel') {
        const ci = parseInt(q.get('ci') || '0', 10) || 0, target = ships.find(s => s.ci === ci);
        if (demo === 'ship') { enterShip(target, false); state.orbitYaw = state.orbitYawTarget; state.zoom = state.zoomTarget; camState.init = false; }
        else if (demo === 'gallery') {
          enterShip(target, false); state.orbitYaw = state.orbitYawTarget; camState.init = false;
          const en = Math.max(0, Math.min(target.chapter.entries.length - 1, parseInt(q.get('entry') || '0', 10) || 0));
          if (q.get('lit')) { const n = parseInt(q.get('lit'), 10) || 0; target.chapter.entries.slice(0, n).forEach(e => { litIds.add(e.id); }); dom.litCount.textContent = String(litIds.size); }
          setTimeout(() => openLightbox(target.chapter.entries[en].gi), 380);
        } else { state.orbitYaw = .25; state.orbitYawTarget = .25; camState.init = false; startTravel(target); }
        return;
      }
      // night：主船甲板，可带 x,z,yaw,anim,lit,id(全局序号或图片编号)
      if (q.get('x') || q.get('z')) { player.x = parseFloat(q.get('x') || '0'); player.z = parseFloat(q.get('z') || '1.35'); updatePlayerWorld(homeShip); }
      if (q.get('yaw')) { state.orbitYawTarget = state.orbitYaw = parseFloat(q.get('yaw')); }
      if (q.get('zoom')) { state.zoomTarget = state.zoom = parseFloat(q.get('zoom')); }
      if (q.get('anim') === '1') { player.moving = 1; player.phase = 1.2; stickVisual.position.y = .04; leftLeg.rotation.x = .55; rightLeg.rotation.x = -.55; leftArm.rotation.x = -.4; }
      if (q.get('lit')) { const n = parseInt(q.get('lit'), 10) || 0; ENTRIES.slice(0, n).forEach(e => litIds.add(e.id)); dom.litCount.textContent = String(litIds.size); updateDots(); paintHUD(); }
      if (q.get('id')) { const id = String(q.get('id')).padStart(2, '0'); const idx = ENTRIES.findIndex(it => it.id === id); if (idx >= 0) setTimeout(() => openLightbox(idx), 500); }
    } catch (err) { console.error(err); if (window.__qianfan) window.__qianfan.demoError = String(err && err.stack || err); const b = document.querySelector('.brand__draft'); if (b) b.textContent = '演示提示：' + (err && err.message || err); }
  }, 260);
}
boot();
