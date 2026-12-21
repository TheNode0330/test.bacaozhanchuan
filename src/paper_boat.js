import * as THREE from 'three';

/* ==========================================================================
   v0.6 出发船 · 参考《作业素材》经典折纸船重新建模
   外观：纯白/暖白纸张；左右尖尖翘起；底部平直；近侧船舷呈 V 形低谷；
        船心立着一枚带前折脊的三角折纸峰；内部是可见的灰白纸舱。
   本地坐标：船长沿 X（左右对称），观察者在 +Z 一侧看到侧面略俯视轮廓。
   ========================================================================== */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// —— 外形关键尺寸 ——
const L = 8.4;        // 左右尖端到中心的半长
const TIP_Y = 3.24;   // 左右船尖高度
const B = 5.12;       // 平直船底在 X 方向的半长
const BY = .045;      // 船底离水面的高度（极浅吃水，轻轻浮在水上）
const BW = .82;       // 船底在 Z 方向的半宽
const VY = 1.25;      // 近侧/远侧船舷 V 形低谷高度
const W = 2.62;       // 船舷低谷处的半宽
const FLOOR = .94;    // 纸舱内供小火人站立的灰白内底高度
const APEX = V3(0, 3.66, .1);
const PEAK_F = V3(0, 1.12, 1.15);
const PEAK_L = V3(-1.95, 1.05, -.55);
const PEAK_R = V3(1.95, 1.05, -.55);

function paperGrainTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#f7f7f3'; g.fillRect(0, 0, 256, 256);
  let seed = 8817; const r = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 1700; i++) { g.strokeStyle = r() > .48 ? 'rgba(110,130,150,.06)' : 'rgba(255,255,255,.14)'; g.lineWidth = .35 + r() * .8; const x = r() * 256, y = r() * 256, a = r() * 6.28, l = 2 + r() * 7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 3); return t;
}

function geoFromTriangles(tris) {
  const pos = [], uv = [];
  for (const tri of tris) for (const p of tri) { pos.push(p.x, p.y, p.z); uv.push(p.x / 5 + .5, p.z / 3 + .5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
function geoFromQuads(quads) {
  const tris = [];
  for (const [a, b, c, d] of quads) { tris.push([a, b, c], [a, c, d]); }
  return geoFromTriangles(tris);
}

// —— 可行走判定：纸舱内底为界，同时避让中央三角折纸峰 ——
function sign(p1, p2, p3) { return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y); }
function inTri(px, pz, a, b, c) {
  const p = { x: px, y: pz };
  const d1 = sign(p, a, b), d2 = sign(p, b, c), d3 = sign(p, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
function distSeg(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.y - a.y, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - a.x) * dx + (pz - a.y) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), pz - (a.y + t * dz));
}
function hitsPeak(x, z) {
  const F = { x: PEAK_F.x, y: PEAK_F.z }, Lp = { x: PEAK_L.x, y: PEAK_L.z }, Rp = { x: PEAK_R.x, y: PEAK_R.z };
  if (inTri(x, z, F, Rp, Lp)) return true;
  const pad = .25;
  return Math.min(distSeg(x, z, F, Lp), distSeg(x, z, F, Rp), distSeg(x, z, Lp, Rp)) < pad;
}

export function buildPaperHome(scene) {
  const root = new THREE.Group(), motion = new THREE.Group(); root.add(motion); scene.add(root);
  const grain = paperGrainTexture();
  // 外壁：明亮暖白纸；哑光、微微带冷色环境自发光，让它在月夜像被月光打亮的白纸
  const outerMat = new THREE.MeshStandardMaterial({ map: grain, color: 0xfbfbf7, roughness: .82, metalness: 0, emissive: 0xa7b8c8, emissiveIntensity: .46, flatShading: true, side: THREE.DoubleSide });
  // 内舱/内底：稍带蓝灰的阴影白，接近参考图里背光纸面的淡紫灰
  const innerMat = new THREE.MeshStandardMaterial({ map: grain, color: 0xdfe7ef, roughness: .9, metalness: 0, emissive: 0x7e94a8, emissiveIntensity: .34, flatShading: true, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshStandardMaterial({ map: grain, color: 0xe4ebf1, roughness: .9, metalness: 0, emissive: 0x74899c, emissiveIntensity: .33, flatShading: true, side: THREE.DoubleSide });
  const peakLeftMat = new THREE.MeshStandardMaterial({ map: grain, color: 0xe7edf2, roughness: .86, metalness: 0, emissive: 0x8b9fb2, emissiveIntensity: .4, flatShading: true, side: THREE.DoubleSide });
  const peakRightMat = new THREE.MeshStandardMaterial({ map: grain, color: 0xffffff, roughness: .82, metalness: 0, emissive: 0xb9c9d6, emissiveIntensity: .5, flatShading: true, side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: 0x8ea3b6, transparent: true, opacity: .46, toneMapped: false });
  const lineSoft = new THREE.LineBasicMaterial({ color: 0xa3b4c2, transparent: true, opacity: .34, toneMapped: false });

  // —— 1. 外船壳：左/右尖翘，近侧船面有中央折脊，底部平直 ——
  const TL = V3(-L, TIP_Y, 0), TR = V3(L, TIP_Y, 0);
  const Vf = V3(0, VY, W), Vb = V3(0, VY, -W);
  const BLf = V3(-B, BY, BW), Cf = V3(0, BY, BW), BRf = V3(B, BY, BW);
  const BLb = V3(-B, BY, -BW), Cb = V3(0, BY, -BW), BRb = V3(B, BY, -BW);
  // 近侧（面向观察者）两大块外折面 + 远侧对应纸面
  const outerGeo = geoFromQuads([
    [TL, Vf, Cf, BLf], [Vf, TR, BRf, Cf],
    [TL, BLb, Cb, Vb], [Vb, Cb, BRb, TR]
  ]);
  motion.add(new THREE.Mesh(outerGeo, outerMat));
  // 两端封合的三角纸边
  const sideGeo = geoFromTriangles([[TL, BLb, BLf], [TR, BRf, BRb]]);
  motion.add(new THREE.Mesh(sideGeo, outerMat));
  // 平直船底
  const bottomGeo = geoFromTriangles([[BLf, BRf, BRb], [BLf, BRb, BLb]]);
  motion.add(new THREE.Mesh(bottomGeo, outerMat));

  // —— 2. 内舱：可见的灰白内壁与内底纸面 ——
  // 内壁复用外壁三角形但用更冷更暗的纸色，稍微内缩 0.012 避免闪面
  const IC = .014;
  const TL2 = V3(-L + IC * 2, TIP_Y - IC, 0), TR2 = V3(L - IC * 2, TIP_Y - IC, 0);
  const Vf2 = V3(0, VY + IC, W - IC), Vb2 = V3(0, VY + IC, -W + IC);
  const Cf2 = V3(0, BY + IC, BW - IC), Cb2 = V3(0, BY + IC, -BW + IC);
  const innerGeo = geoFromQuads([
    [TL2, Vf2, Cf2, V3(-B + IC, BY + IC, BW - IC)], [Vf2, TR2, V3(B - IC, BY + IC, BW - IC), Cf2],
    [TL2, V3(-B + IC, BY + IC, -BW + IC), Cb2, Vb2], [Vb2, Cb2, V3(B - IC, BY + IC, -BW + IC), TR2]
  ]);
  const innerMesh = new THREE.Mesh(innerGeo, innerMat); motion.add(innerMesh);

  // 内底：从船腹深处向上看的宽阔灰白纸面，小火人实际站在这层纸上
  const NX = 18;
  const fp = [], fi = [];
  for (let i = 0; i <= NX; i++) {
    const x = -6.45 + 12.9 * i / NX, half = Math.max(.02, 2.06 * (1 - Math.abs(x) / 8.45));
    for (let j = 0; j <= 4; j++) { const z = (j / 4 * 2 - 1) * half; fp.push(x, FLOOR + .014 * (1 - Math.pow(z / half, 2)), z); }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = (i + 1) * 5 + j; fi.push(a, a + 1, b, b, a + 1, b + 1); }
  const floorGeo = new THREE.BufferGeometry(); floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); floorGeo.setIndex(fi); floorGeo.computeVertexNormals();
  // 给内底一个简单平面 UV，让纸纹可见
  const fuv = []; for (let i = 0; i <= NX; i++) { const x = -6.45 + 12.9 * i / NX, half = Math.max(.02, 2.06 * (1 - Math.abs(x) / 8.45)); for (let j = 0; j <= 4; j++) fuv.push(x / 7 + .5, (j / 4 - .5) * half / 3 + .5); }
  floorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
  motion.add(new THREE.Mesh(floorGeo, floorMat));

  // —— 3. 中央三角折纸峰：由三片折面围成，前侧两片共享一条明显的前折脊 ——
  const peakR = new THREE.Mesh(geoFromTriangles([[APEX, PEAK_R, PEAK_F]]), peakRightMat);
  const peakL = new THREE.Mesh(geoFromTriangles([[APEX, PEAK_F, PEAK_L]]), peakLeftMat);
  const peakB = new THREE.Mesh(geoFromTriangles([[APEX, PEAK_L, PEAK_R]]), innerMat);
  motion.add(peakR, peakL, peakB);

  // —— 4. 折痕线：外轮廓、中央前折脊、峰脊与内底压痕 ——
  const seg = [];
  const line = (a, b) => seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
  // 近侧/远侧轮廓与折痕
  for (const a of [[TL, BLf], [BLf, BRf], [BRf, TR], [TL, Vf], [Vf, TR], [Vf, Cf], [Cf, BLf], [Cf, BRf]]) line(a[0], a[1]);
  for (const a of [[TL, BLb], [BLb, BRb], [BRb, TR], [TL, Vb], [Vb, TR], [Vb, Cb], [Cb, BLb], [Cb, BRb]]) line(a[0], a[1]);
  // 折纸峰三条脊线，前脊最清晰
  line(APEX, PEAK_F); line(APEX, PEAK_L); line(APEX, PEAK_R); line(PEAK_F, PEAK_L); line(PEAK_F, PEAK_R);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3)); motion.add(new THREE.LineSegments(lg, lineMat));
  // 内底中心折痕：从峰前向前后延伸，像纸张压过的中缝
  const fl = []; const push = (a, b) => fl.push(a.x, a.y, a.z, b.x, b.y, b.z);
  push(V3(0, FLOOR + .02, PEAK_F.z + .02), V3(0, FLOOR + .008, 1.95));
  for (const side of [-1, 1]) { push(V3(side * 1.5, FLOOR + .01, 1.4), V3(side * 3.6, FLOOR + .01, 1.3)); push(V3(side * 1.8, FLOOR + .01, .92), V3(side * 4.4, FLOOR + .01, .75)); }
  const flg = new THREE.BufferGeometry(); flg.setAttribute('position', new THREE.Float32BufferAttribute(fl, 3)); motion.add(new THREE.LineSegments(flg, lineSoft));

  const ship = {
    id: 'home', ci: -1, name: '纸折小白船', root, motion, phase: 0, fires: [], label: null,
    deckY: () => FLOOR,
    railX: z => 0,
    spawn: [0, 1.62],
    // 只允许在折纸船内舱的灰白内底上行走，严格位于船腹之内，并避开三角折纸峰
    walk: (x, z) => {
      if (Math.abs(x) > 5.32) return false;
      const half = 2.07 * (1 - Math.abs(x) / 8.4) - .16;
      if (Math.abs(z) > half) return false;
      if (hitsPeak(x, z)) return false;
      return true;
    },
    paper: { kind: 'classic-origami-boat', outer: outerGeo, floorY: FLOOR }
  };
  return ship;
}
