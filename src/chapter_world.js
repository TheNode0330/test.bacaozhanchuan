import * as THREE from 'three';

/* ==========================================================================
   v0.4 五条篇章船 · 纯程序化 3D 建模
   统一约定：船长沿本地 Z 轴，船头朝 -Z；甲板可行走区域由各船 walk() 严格限制。
   ========================================================================== */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function woodCanvas(base, light, dark, opts = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); let s = opts.seed || 4127;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  if (opts.planks) { const n = opts.planks, pw = 512 / n; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? 'rgba(255,230,170,.11)' : 'rgba(70,30,8,.1)'; g.fillRect(i * pw, 0, pw, 512); g.fillStyle = 'rgba(55,25,10,.4)'; g.fillRect(i * pw, 0, 2, 512); } }
  const grad = g.createLinearGradient(0, 0, 512, 512); grad.addColorStop(0, 'rgba(255,240,185,.15)'); grad.addColorStop(.5, 'rgba(255,255,255,0)'); grad.addColorStop(1, 'rgba(55,25,8,.18)'); g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < (opts.lines || 130); i++) {
    const pos = r() * 512, amp = 1.2 + r() * 4.8, ph = r() * 6.28, fr = .012 + r() * .02; g.beginPath();
    for (let t = 0; t <= 512; t += 18) { const off = pos + Math.sin(t * fr + ph) * amp; if (opts.vertical) { if (t === 0) g.moveTo(off, t); else g.lineTo(off, t); } else { if (t === 0) g.moveTo(t, off); else g.lineTo(t, off); } }
    g.strokeStyle = r() > .5 ? light : dark; g.globalAlpha = .05 + r() * .16; g.lineWidth = .4 + r() * 1.4; g.stroke();
  }
  g.globalAlpha = 1; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function profile(P) {
  const half = (P.zStern - P.zBow) / 2;
  return { w(z) { const p = clamp((z - P.zBow) / (P.zStern - P.zBow), 0, 1); return P.baseBeam + (P.beam - P.baseBeam) * Math.pow(Math.max(0, Math.sin(Math.PI * p)), .62); }, topY(z) { return P.top + P.rise * Math.pow(Math.abs((z - P.zMid) / half), 3); }, bottomY(z) { const p = clamp((z - P.zBow) / (P.zStern - P.zBow), 0, 1); return this.topY(z) - (P.baseDepth + (P.depthMid - P.baseDepth) * Math.pow(Math.max(0, Math.sin(Math.PI * p)), .58)); } };
}
function hullGeo(P, pf, L = 48, C = 20) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= L; i++) { const z = P.zBow + (P.zStern - P.zBow) * i / L, w = pf.w(z), t = pf.topY(z), b = pf.bottomY(z); for (let j = 0; j <= C; j++) { const a = Math.PI * j / C; pos.push(w * Math.cos(a), t - (t - b) * Math.pow(Math.max(0, Math.sin(a)), .82), z); uv.push(i / L * 1.6, j / C); } }
  for (let i = 0; i < L; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j, b = (i + 1) * (C + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function deckGeo(P, pf, L = 44, cols = 8, inset = .915) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= L; i++) { const z = P.zBow + (P.zStern - P.zBow) * i / L, w = pf.w(z) * inset; for (let j = 0; j <= cols; j++) { const u = j / cols; pos.push((u * 2 - 1) * w, pf.topY(z) - .02 + .035 * (1 - Math.pow(u * 2 - 1, 2)), z); uv.push(u, i / L); } }
  for (let i = 0; i < L; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j, b = (i + 1) * (cols + 1) + j; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function tube(curve, r0, r1, mat, tubular = 24, radial = 7) {
  const fr = curve.computeFrenetFrames(tubular, false), pos = [], idx = [];
  for (let i = 0; i <= tubular; i++) { const t = i / tubular, p = curve.getPointAt(t), r = r0 + (r1 - r0) * t, N = fr.normals[i], B = fr.binormals[i]; for (let j = 0; j <= radial; j++) { const a = j / radial * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(p.x + r * (c * N.x + s * B.x), p.y + r * (c * N.y + s * B.y), p.z + r * (c * N.z + s * B.z)); } }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}
function glowTex(stops, size = 128) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .5, metalness: .18, emissive: new THREE.Color(color).multiplyScalar(.22), emissiveIntensity: .55, ...extra });
const B = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

let coreTex, haloTex, smallCoreTex;
function initFireTextures() {
  coreTex = glowTex([[0, 'rgba(255,255,244,1)'], [.12, 'rgba(255,249,205,1)'], [.27, 'rgba(255,214,116,.96)'], [.48, 'rgba(255,145,54,.56)'], [.74, 'rgba(255,98,28,.18)'], [1, 'rgba(255,80,10,0)']]);
  haloTex = glowTex([[0, 'rgba(255,226,156,.78)'], [.18, 'rgba(255,184,92,.46)'], [.45, 'rgba(255,134,54,.17)'], [.75, 'rgba(255,106,38,.05)'], [1, 'rgba(255,90,20,0)']]);
  smallCoreTex = glowTex([[0, 'rgba(255,255,230,1)'], [.15, 'rgba(255,238,150,.98)'], [.32, 'rgba(255,192,86,.88)'], [.56, 'rgba(255,138,52,.36)'], [1, 'rgba(255,110,30,0)']], 96);
}
function makeLabel(text, accent) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 200; const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 16; g.fillStyle = 'rgba(5,16,24,.74)';
  const r = 46, x = 22, y = 20, w = 596, h = 160; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill(); g.shadowBlur = 0; g.strokeStyle = accent; g.globalAlpha = .62; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1;
  const [a, b] = text.split('|'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = accent; g.font = '500 30px "Microsoft YaHei",sans-serif'; g.fillText(a, 320, 66); g.fillStyle = '#fff1d1'; g.font = '400 58px "KaiTi","STKaiti",serif'; g.fillText(b, 320, 130);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); s.scale.set(3.65, 1.14, 1); return s;
}
// 火光只是交互标记：不参与任何碰撞判定。放在甲板上的位置若恰好落在结构障碍旁，
// 会自动吸附到最近一处“角色能舒适站到”的开阔甲板点，避免玩家产生“火光挡路”的感觉。
function openFireSpot(ship, local) {
  if (!ship.walk) return local;
  const r = .24;
  const comfortable = (x, z) => ship.walk(x, z) && ship.walk(x + r, z) && ship.walk(x - r, z) && ship.walk(x, z + r) && ship.walk(x, z - r) && ship.walk(x + r * .7, z + r * .7) && ship.walk(x - r * .7, z + r * .7) && ship.walk(x + r * .7, z - r * .7) && ship.walk(x - r * .7, z - r * .7);
  if (comfortable(local.x, local.z)) return local;
  let best = null, bestD = Infinity;
  for (let rad = .16; rad <= 3.2; rad += .16) {
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2, x = local.x + Math.cos(a) * rad, z = local.z + Math.sin(a) * rad;
      if (comfortable(x, z) && rad < bestD) { best = [x, z]; bestD = rad; }
    }
    if (best) break;
  }
  if (!best) return local;
  return new THREE.Vector3(best[0], local.y, best[1]);
}
export function attachFire(ship, kind, localIn, meta, fires) {
  const big = kind === 'big'; const coreTexUse = big ? coreTex : smallCoreTex;
  // 位置只用于显示与射线拾取；walk()/isWalkable() 从不读取任何火光坐标。
  const local = openFireSpot(ship, localIn.clone());
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: coreTexUse, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .98 }));
  core.position.copy(local); const cs = big ? 1.55 : .43; core.scale.set(cs, cs * 1.18, 1); ship.motion.add(core);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: big ? .8 : .52 }));
  halo.position.copy(local); const hs = big ? 5.8 : 1.45; halo.scale.set(hs, hs * .95, 1); ship.motion.add(halo);
  if (big) {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10), B(0xffd685)); orb.position.copy(local); ship.motion.add(orb);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.035, .05, 1.02, 8), M(0x5b341e, { emissive: 0x32190a, emissiveIntensity: .5 })); pole.position.set(local.x, local.y - .62, local.z); ship.motion.add(pole);
    const label = makeLabel(meta.label, meta.accent); label.position.set(local.x, local.y + 1.12, local.z); ship.motion.add(label); ship.label = label;
  }
  const hit = new THREE.Mesh(new THREE.SphereGeometry(big ? 1.12 : .42, 10, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })); hit.position.copy(local); ship.motion.add(hit);
  const obj = { kind, ci: ship.ci, shipId: ship.id, entry: meta.entry === undefined ? null : meta.entry, local: local.clone(), adjusted: local.distanceTo(localIn) > .001, core, halo, hit, phase: fires.length * 1.73 + ship.ci * .8, baseCore: cs, baseHalo: hs, hover: 0, bright: 0, label: ship.label || null };
  hit.userData.fireIndex = fires.length; fires.push(obj); ship.fires.push(obj); return obj;
}

function makeShell(scene, cfg, mats) {
  const root = new THREE.Group(), motion = new THREE.Group(); root.add(motion); scene.add(root);
  const P = cfg.P, pf = profile(P), half = (P.zStern - P.zBow) / 2;
  const hull = new THREE.Mesh(hullGeo(P, pf), mats.hull); motion.add(hull);
  const deck = new THREE.Mesh(deckGeo(P, pf), mats.deck); motion.add(deck);
  const deckY = z => pf.topY(z) + .018, railX = z => pf.w(z) * .86;
  const gold = mats.gold, deep = mats.deep;
  for (const side of [1, -1]) {
    const topPts = [], midPts = [];
    for (let z = -P.walkMin + .5; z <= P.railMax; z += .58) { const x = side * railX(z), y = pf.topY(z) - .005; const post = new THREE.Mesh(new THREE.CylinderGeometry(.036, .046, .56, 7), gold); post.position.set(x, y + .28, z); motion.add(post); const ball = new THREE.Mesh(new THREE.SphereGeometry(.056, 8, 6), mats.light); ball.position.set(x, y + .58, z); motion.add(ball); }
    for (let i = 0; i <= 26; i++) { const z = P.zBow + (P.zStern - P.zBow) * (.06 + .86 * i / 26), x = side * railX(z); topPts.push(V3(x, pf.topY(z) + .56, z)); midPts.push(V3(x, pf.topY(z) + .28, z)); }
    motion.add(tube(new THREE.CatmullRomCurve3(topPts), .05, .05, mats.light, 60, 7)); motion.add(tube(new THREE.CatmullRomCurve3(midPts), .025, .025, gold, 52, 6));
    const pts = []; for (let i = 0; i <= 28; i++) { const z = P.zBow + (P.zStern - P.zBow) * i / 28; pts.push(V3(side * (pf.w(z) - .015), pf.topY(z) + .012, z)); }
    motion.add(tube(new THREE.CatmullRomCurve3(pts), .085, .085, gold, 68, 8));
  }
  const ship = { id: cfg.id, ci: cfg.ci, name: cfg.name, root, motion, P, pf, deckY, railX, spawn: cfg.spawn, fires: [], walk: null, phase: cfg.phase };
  return ship;
}
function matsFor(P, colors, seed) {
  const hi = woodCanvas(colors.hull, colors.hullLight, colors.hullDark, { seed, lines: 150 }), di = woodCanvas(colors.deck, colors.deckLight, colors.deckDark, { seed: seed + 17, planks: 7, vertical: true, lines: 110 }); di.repeat.set(2, 4);
  return { hull: new THREE.MeshStandardMaterial({ map: hi, color: colors.tint || 0xffe6b0, roughness: .5, metalness: colors.metal || .18, emissive: colors.emissive || 0x3a220c, emissiveIntensity: colors.ei || .38, side: THREE.DoubleSide }), deck: new THREE.MeshStandardMaterial({ map: di, color: colors.deckTint || 0xffe9b5, roughness: .58, metalness: .08, emissive: 0x3a220c, emissiveIntensity: .34, side: THREE.DoubleSide }), gold: M(colors.gold || 0xd9a653, { metalness: .46 }), light: M(colors.light || 0xf5d488, { metalness: .32, emissive: 0x6a4118, emissiveIntensity: .48 }), deep: M(colors.deep || 0xa66a2e, { metalness: .38 }) };
}

/* ------------------------------ 第一篇章船：漕舫船 ------------------------------ */
function buildCaoFang(scene, fires) {
  const P = { zBow: -8.3, zStern: 7.8, beam: 2.42, baseBeam: .32, depthMid: 1.46, baseDepth: .26, top: 1.04, rise: .46, zMid: -.2, railMax: 5.3, walkMin: 5.4 };
  const mats = matsFor(P, { hull: '#b86a35', hullLight: '#ffe0a0', hullDark: '#5e2b16', deck: '#d9a458', deckLight: '#ffe2a0', deckDark: '#6d411d', gold: 0xdfa858, light: 0xffd88c, deep: 0x9b5828, emissive: 0x4a200e, ei: .42, tint: 0xffd9a6 }, 310); const ship = makeShell(scene, { id: 'ch1', ci: 0, name: '漕舫船', P, spawn: [0, 4.0], phase: .4 }, mats); const m = ship.motion, base = ship.deckY(-2.95);
  // 朱漆描金官舱
  const lacquer = M(0x9e3b28, { roughness: .42, metalness: .16, emissive: 0x5b1a0d, emissiveIntensity: .58 }), roofMat = M(0x6c2c22, { roughness: .46, metalness: .2, emissive: 0x34130d, emissiveIntensity: .55 });
  const box = (w, h, d, x, y, z, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); m.add(b); return b; };
  box(2.02, 1.22, 3.05, 0, base + .66, -2.95, lacquer); box(1.65, .72, 2.3, 0, base + 1.55, -2.95, lacquer);
  for (const sx of [-1, 1]) for (const sz of [-1.43, 1.43]) { const col = new THREE.Mesh(new THREE.CylinderGeometry(.08, .09, 1.24, 10), mats.gold); col.position.set(sx * .98, base + .67, -2.95 + sz); m.add(col); }
  // 暖光花窗与门
  const winMat = B(0xffd27e), winMat2 = B(0xffb45b);
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.48, .56), k % 2 ? winMat : winMat2); w.rotation.y = sx * Math.PI / 2; w.position.set(sx * 1.016, base + .74, -3.86 + k * .61); m.add(w); }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(.82, .88), winMat2); door.position.set(0, base + .61, -1.417); m.add(door);
  for (const dz of [-.28, 0, .28]) { const bar = box(.03, .9, .035, dz, base + .61, -1.405, mats.deep); bar.material = mats.deep; }
  // 重檐歇山意象：两重四角攒尖顶与宝珠
  const roof1 = new THREE.Mesh(new THREE.ConeGeometry(2.05, .64, 4), roofMat); roof1.rotation.y = Math.PI / 4; roof1.scale.z = 1.34; roof1.position.set(0, base + 1.52, -2.95); m.add(roof1);
  const eave1 = new THREE.Mesh(new THREE.TorusGeometry(1.63, .055, 6, 4), mats.gold); eave1.rotation.x = Math.PI / 2; eave1.rotation.z = Math.PI / 4; eave1.scale.z = 1.34; eave1.position.set(0, base + 1.25, -2.95); m.add(eave1);
  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(1.42, .66, 4), roofMat); roof2.rotation.y = Math.PI / 4; roof2.scale.z = 1.42; roof2.position.set(0, base + 2.17, -2.95); m.add(roof2);
  const topBall = new THREE.Mesh(new THREE.SphereGeometry(.115, 12, 10), mats.light); topBall.position.set(0, base + 2.55, -2.95); m.add(topBall);
  // 舱角宫灯、船尾旌旗
  for (const sx of [-1, 1]) { for (const z of [-1.45, -4.46]) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(.125, 12, 9), B(0xffbf66)); lamp.scale.y = 1.22; lamp.position.set(sx * 1.15, base + 1.2, z); m.add(lamp); const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .55 })); halo.position.copy(lamp.position); halo.scale.set(1.05, 1.05, 1); m.add(halo); } }
  for (const sx of [-1.05, 1.05]) { const py = ship.deckY(5.5); const mast = new THREE.Mesh(new THREE.CylinderGeometry(.038, .048, 2.3, 7), mats.deep); mast.position.set(sx, py + 1.15, 5.55); m.add(mast); const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(.9, -.22); shape.lineTo(0, -.52); shape.lineTo(0, 0); const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0xc5402c, roughness: .7, emissive: 0x6b180d, emissiveIntensity: .6, side: THREE.DoubleSide })); flag.position.set(sx, py + 2.2, 5.52); if (sx < 0) flag.scale.x = -1; m.add(flag); }
  ship.walk = (x, z) => z > -.78 && z < 5.14 && Math.abs(x) < ship.railX(z) - .2;
  const cfgs = [[0, 1.25], [.95, .3], [-.95, .3], [.92, 3.7], [-.92, 3.7]];
  cfgs.forEach((a, k) => attachFire(ship, 'small', V3(a[0], ship.deckY(a[1]) + .58, a[1]), { entry: k }, fires));
  attachFire(ship, 'big', V3(-1.0, ship.deckY(4.55) + 1.12, 4.6), { label: '第一篇章|漕舫船', accent: '#ffcf7a' }, fires);
  return ship;
}

/* ------------------------------ 第三篇章船：郑和宝船 ------------------------------ */
function buildTreasureShip(scene, fires) {
  const P = { zBow: -8.8, zStern: 8.4, beam: 2.72, baseBeam: .3, depthMid: 1.68, baseDepth: .28, top: 1.16, rise: .58, zMid: -.15, railMax: 5.6, walkMin: 5.8 };
  const mats = matsFor(P, { hull: '#8d4a2b', hullLight: '#f5c078', hullDark: '#4a1f14', deck: '#c5894b', deckLight: '#ffd79a', deckDark: '#5d321a', gold: 0xdca653, light: 0xffd286, deep: 0x8d4a24, emissive: 0x461b0e, ei: .46, tint: 0xffd2a0, metal: .12 }, 520); const ship = makeShell(scene, { id: 'ch3', ci: 2, name: '郑和宝船', P, spawn: [0, 3.5], phase: 1.2 }, mats); const m = ship.motion;
  // 两舷朱红描金护栏与盾牌已具备；加高艉楼一座
  const red = M(0x8f2f27, { emissive: 0x45110c, emissiveIntensity: .55, roughness: .46 }); const roof = M(0x5a241e, { emissive: 0x2b0e0b, emissiveIntensity: .55 });
  const baseY = ship.deckY(5.15), deckBox = new THREE.Mesh(new THREE.BoxGeometry(3.45, .64, 2.25), M(0x8a4b2a, { emissive: 0x3e1b0a, emissiveIntensity: .45 })); deckBox.position.set(0, baseY + .25, 5.25); m.add(deckBox);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.7, .86, 1.5), red); cab.position.set(0, baseY + .97, 5.42); m.add(cab); const r = new THREE.Mesh(new THREE.ConeGeometry(2.03, .55, 4), roof); r.rotation.y = Math.PI / 4; r.scale.z = .72; r.position.set(0, baseY + 1.62, 5.42); m.add(r);
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.44, .38), B(k % 2 ? 0xffca6f : 0xffb65a)); w.rotation.y = sx * Math.PI / 2; w.position.set(sx * 1.355, baseY + 1.03, 4.92 + k * .48); m.add(w); }
  // 三桅硬帆
  const sailTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 384; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 256, 384); gr.addColorStop(0, '#c66a42'); gr.addColorStop(.5, '#a94b33'); gr.addColorStop(1, '#7b3228'); g.fillStyle = gr; g.fillRect(0, 0, 256, 384); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,215,150,${.03 + Math.random() * .07})`; g.fillRect(Math.random() * 256, 0, 1 + Math.random() * 3, 384); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const sailMat = new THREE.MeshStandardMaterial({ map: sailTex, color: 0xffd2a0, roughness: .72, side: THREE.DoubleSide, emissive: 0x5f2718, emissiveIntensity: .55 });
  const mastMat = M(0x5e321d, { emissive: 0x2a130a, emissiveIntensity: .48 });
  const obstacles = [];
  const masts = [{ z: -4.65, x: 0, h: 8.2, w: 3.25, sh: 4.4 }, { z: -1.15, x: 0, h: 10.1, w: 4.05, sh: 5.5 }, { z: 2.15, x: 0, h: 8.75, w: 3.45, sh: 4.7 }];
  masts.forEach((ms, idx) => {
    const y0 = ship.deckY(ms.z); const mast = new THREE.Mesh(new THREE.CylinderGeometry(.085 - idx * .012, .13, ms.h, 10), mastMat); mast.position.set(ms.x, y0 + ms.h / 2, ms.z); m.add(mast); obstacles.push({ x: ms.x, z: ms.z, r: .42 });
    const sail = new THREE.Group(); const bottom = y0 + (idx === 1 ? 2.75 : 2.45), top = bottom + ms.sh;
    const geo = new THREE.PlaneGeometry(ms.w, ms.sh, 10, 10); const pa = geo.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), u = x / ms.w, v = y / ms.sh; pa.setZ(i, Math.cos(u * Math.PI * .5) * .42 + Math.sin((v + .5) * Math.PI) * .18); } geo.computeVertexNormals();
    const cloth = new THREE.Mesh(geo, sailMat); cloth.position.set(0, (bottom + top) / 2, ms.z + .16); cloth.rotation.y = idx === 2 ? .05 : -.04; m.add(cloth);
    for (let b = 0; b <= 6; b++) { const y = bottom + ms.sh * b / 7; const bat = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, ms.w + .28, 6), mastMat); bat.rotation.z = Math.PI / 2; bat.position.set(0, y, ms.z + .24); m.add(bat); }
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, ms.w + .55, 7), mastMat); yard.rotation.z = Math.PI / 2; yard.position.set(0, top + .08, ms.z + .14); m.add(yard);
    const pennant = new THREE.Shape(); pennant.moveTo(0, 0); pennant.lineTo(1.05, -.18); pennant.lineTo(0, -.42); pennant.lineTo(0, 0); const flag = new THREE.Mesh(new THREE.ShapeGeometry(pennant), new THREE.MeshBasicMaterial({ color: 0xf0a640, side: THREE.DoubleSide, toneMapped: false })); flag.position.set(.05, y0 + ms.h - .12, ms.z); m.add(flag);
  });
  for (const sx of [-1, 1]) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 9), B(0xffb85b)); lamp.position.set(sx * 1.64, baseY + 1.46, 4.52); m.add(lamp); const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .62 })); hl.position.copy(lamp.position); hl.scale.set(1.15, 1.15, 1); m.add(hl); }
  ship.walk = (x, z) => z > -5.55 && z < 4.05 && Math.abs(x) < ship.railX(z) - .2 && !obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r);
  [[0, -4.5], [1.35, -2.4], [-1.38, -.3], [1.25, 1.15], [-1.1, 3.0], [0, 3.72]].forEach((a, k) => attachFire(ship, 'small', V3(a[0], ship.deckY(a[1]) + .62, a[1]), { entry: k }, fires));
  attachFire(ship, 'big', V3(-1.55, ship.deckY(3.15) + 1.12, 3.2), { label: '第三篇章|郑和宝船', accent: '#ff9b78' }, fires);
  return ship;
}

/* ------------------------------ 第四篇章船：南湖红船 ------------------------------ */
function buildRedBoat(scene, fires) {
  const P = { zBow: -7.8, zStern: 7.4, beam: 2.34, baseBeam: .32, depthMid: 1.32, baseDepth: .24, top: 1.0, rise: .48, zMid: -.1, railMax: 5.0, walkMin: 5.1 };
  const mats = matsFor(P, { hull: '#8e2f25', hullLight: '#e9825c', hullDark: '#3d1410', deck: '#b7663d', deckLight: '#f7bf86', deckDark: '#572417', gold: 0xe2b45c, light: 0xffd98a, deep: 0x9f4a2a, emissive: 0x4a140e, ei: .58, tint: 0xffc0a0, metal: .14 }, 740); const ship = makeShell(scene, { id: 'ch4', ci: 3, name: '南湖红船', P, spawn: [0, 3.75], phase: 2.0 }, mats); const m = ship.motion, by = ship.deckY(-2.6);
  // 红漆金饰画舫舱楼：前后两进，粉墙? 采用手绘朱红木构与奶金篷顶
  const redWood = M(0xa4362a, { roughness: .44, emissive: 0x56160e, emissiveIntensity: .58 }), cream = M(0xffe2a6, { roughness: .5, emissive: 0x65401b, emissiveIntensity: .46 });
  const box = (w, h, d, x, y, z, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); m.add(b); return b; };
  box(2.02, 1.04, 3.7, 0, by + .54, -2.6, redWood); box(1.62, .48, 3.15, 0, by + 1.27, -2.6, redWood);
  for (const sx of [-1, 1]) for (const z of [-4.42, -2.6, -.78]) { const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, 1.06, 10), mats.light); pillar.position.set(sx * .99, by + .55, z); m.add(pillar); }
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(.45, .5), B(k % 2 ? 0xffdf99 : 0xffc36b)); w.rotation.y = sx * Math.PI / 2; w.position.set(sx * 1.017, by + .63, -3.75 + k * .57); m.add(w); }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(.8, .74), B(0xffcf7a)); door.position.set(0, by + .54, -.838); m.add(door);
  // 弧形奶金篷顶（筒拱）与前后卷棚
  const archGeo = new THREE.CylinderGeometry(1.13, 1.13, 3.95, 20, 1, false, 0, Math.PI); const arch = new THREE.Mesh(archGeo, cream); arch.rotation.z = Math.PI / 2; arch.rotation.y = Math.PI / 2; arch.scale.set(1, 1, .62); arch.position.set(0, by + 1.06, -2.6); m.add(arch);
  const archTrim = new THREE.Mesh(new THREE.TorusGeometry(1.13, .045, 7, 24, Math.PI), mats.gold); archTrim.rotation.y = Math.PI / 2; archTrim.position.set(1.94, by + 1.06, -2.6); m.add(archTrim);
  const archTrim2 = archTrim.clone(); archTrim2.position.x = -1.94; m.add(archTrim2);
  // 船头朱红绸带与红灯笼
  for (const sx of [-1, 1]) for (const z of [-4.85, -.35]) { const cord = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .25, 6), mats.deep); cord.position.set(sx * 1.14, by + 1.79, z); m.add(cord); const lamp = new THREE.Mesh(new THREE.SphereGeometry(.135, 12, 9), new THREE.MeshBasicMaterial({ color: 0xff6a4c, toneMapped: false })); lamp.scale.y = 1.22; lamp.position.set(sx * 1.14, by + 1.6, z); m.add(lamp); const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: 0xff9a78, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .52 })); hl.position.copy(lamp.position); hl.scale.set(1.08, 1.08, 1); m.add(hl); }
  for (const sx of [-.86, .86]) { const py = ship.deckY(5.05); const pole = new THREE.Mesh(new THREE.CylinderGeometry(.03, .04, 2.2, 7), mats.deep); pole.position.set(sx, py + 1.1, 5.12); m.add(pole); const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(.8, -.2); shape.lineTo(0, -.46); shape.lineTo(0, 0); const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0xe84732, emissive: 0x7b160e, emissiveIntensity: .6, side: THREE.DoubleSide })); flag.position.set(sx, py + 2.1, 5.1); if (sx < 0) flag.scale.x = -1; m.add(flag); }
  ship.walk = (x, z) => z > -.2 && z < 4.86 && Math.abs(x) < ship.railX(z) - .2;
  [[-.95, .35], [.95, .35], [-.88, 1.75], [.88, 1.75], [-.76, 3.75], [.76, 3.75]].forEach((a, k) => attachFire(ship, 'small', V3(a[0], ship.deckY(a[1]) + .6, a[1]), { entry: k }, fires));
  attachFire(ship, 'big', V3(-.95, ship.deckY(4.25) + 1.1, 4.3), { label: '第四篇章|南湖红船', accent: '#62d8c5' }, fires);
  return ship;
}

/* ------------------------------ 第五篇章船：太阳公主号豪华游轮 ------------------------------ */
function buildCruise(scene, fires) {
  const root = new THREE.Group(); root.position.set(0.6, 0, -19.6); root.rotation.y = .035; scene.add(root); const motion = new THREE.Group(); root.add(motion);
  const white = new THREE.MeshStandardMaterial({ color: 0xfff5e6, roughness: .34, metalness: .22, emissive: 0x5e5e52, emissiveIntensity: .26 });
  const white2 = new THREE.MeshStandardMaterial({ color: 0xf4e7d0, roughness: .4, metalness: .18, emissive: 0x54504b, emissiveIntensity: .22 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x1e5876, roughness: .38, metalness: .3, emissive: 0x0a273a, emissiveIntensity: .32 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x1d7a89, roughness: .4, metalness: .2, emissive: 0x0d3741, emissiveIntensity: .3 });
  const goldLights = B(0xffd27a);
  // 白色船壳
  const P = { zBow: -9.8, zStern: 9.4, beam: 2.65, baseBeam: .52, depthMid: 1.48, baseDepth: .42, top: 1.1, rise: .28, zMid: 0 };
  const pf = profile(P); const hull = new THREE.Mesh(hullGeo(P, pf, 52, 22), white); motion.add(hull);
  const stripe = new THREE.Mesh(hullGeo({ ...P, top: P.top - .14, depthMid: P.depthMid - .09, rise: .2 }, profile({ ...P, top: P.top - .14, depthMid: P.depthMid - .09, rise: .2 }), 42, 18), blue); stripe.scale.y = 1.015; stripe.position.y = .04; motion.add(stripe);
  // 阶梯式上层建筑（自下而上收窄）
  const tiers = [{ y: 1.65, h: 1.02, w: 4.36, l: 15.2, z: -.15 }, { y: 2.62, h: .88, w: 4.0, l: 13.3, z: -.55 }, { y: 3.48, h: .78, w: 3.62, l: 10.9, z: -.9 }];
  tiers.forEach((t, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.l), i === 1 ? white2 : white); b.position.set(0, t.y, t.z); motion.add(b); const cap = new THREE.Mesh(new THREE.BoxGeometry(t.w + .14, .11, t.l + .18), blue); cap.position.set(0, t.y + t.h / 2, t.z); motion.add(cap); });
  // 两舷成排阳台 / 发光舷窗
  for (const tier of tiers.slice(0, 2)) for (const sx of [-1, 1]) for (let k = 0; k < 18; k++) { const z = -7.05 + k * .82 + (tier === tiers[1] ? .35 : 0); if (Math.abs(z) > tier.l / 2 - .35) continue; const win = new THREE.Mesh(new THREE.PlaneGeometry(.4, .36), goldLights); win.rotation.y = sx * Math.PI / 2; win.position.set(sx * (tier.w / 2 + .012), tier.y + .04, z); motion.add(win); const rail = new THREE.Mesh(new THREE.BoxGeometry(.07, .2, .62), white2); rail.position.set(sx * (tier.w / 2 + .1), tier.y - .18, z); motion.add(rail); }
  // 顶层开阔阳光甲板：宽 3.62，可自由行走
  const DECK_Y = 3.885; const topDeck = new THREE.Mesh(new THREE.BoxGeometry(3.58, .07, 10.86), new THREE.MeshStandardMaterial({ color: 0xc99054, roughness: .58, metalness: .12, emissive: 0x4d2a11, emissiveIntensity: .36 })); topDeck.position.set(0, DECK_Y - .035, -.9); motion.add(topDeck);
  // 甲板拼条与两舷白色栏杆
  for (let k = -24; k <= 24; k++) { const strip = new THREE.Mesh(new THREE.BoxGeometry(3.5, .008, .018), new THREE.MeshBasicMaterial({ color: 0x7e4f29, transparent: true, opacity: .32, toneMapped: true })); strip.position.set(0, DECK_Y + .006, -.9 + k * .22); motion.add(strip); }
  for (const sx of [-1, 1]) { const railTop = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, 10.72, 8), white); railTop.rotation.x = Math.PI / 2; railTop.position.set(sx * 1.74, DECK_Y + .67, -.9); motion.add(railTop); const railMid = railTop.clone(); railMid.scale.y = .38; railMid.position.y = DECK_Y + .36; motion.add(railMid); for (let k = 0; k < 14; k++) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.042, .05, .68, 8), white); post.position.set(sx * 1.74, DECK_Y + .34, -6.15 + k * .81); motion.add(post); } }
  const backRail = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, 3.48, 8), white); backRail.rotation.z = Math.PI / 2; backRail.position.set(0, DECK_Y + .67, 4.48); motion.add(backRail); for (const sx of [-.95, -.32, .32, .95]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.042, .05, .68, 8), white); post.position.set(sx, DECK_Y + .34, 4.48); motion.add(post); }
  // 阳光甲板上的玻璃泳池、微风穹顶与彩烟囱（均为不可穿越的障碍）
  const pool = new THREE.Mesh(new THREE.BoxGeometry(1.55, .09, 2.2), teal); pool.position.set(0, DECK_Y + .035, -2.2); motion.add(pool); const poolFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, .055, 2.42), white2); poolFrame.position.set(0, DECK_Y + .02, -2.2); motion.add(poolFrame);
  const obstacles = [{ x: 0, z: -2.2, r: 1.32 }, { x: -.95, z: -4.9, r: .58 }];
  const funnel = new THREE.Group(); funnel.position.set(-.95, DECK_Y + .38, -4.9); const stem = new THREE.Mesh(new THREE.CylinderGeometry(.34, .44, 1.95, 14), blue); stem.rotation.x = -.2; stem.position.y = .75; funnel.add(stem); const band = new THREE.Mesh(new THREE.CylinderGeometry(.355, .378, .34, 14), new THREE.MeshStandardMaterial({ color: 0xe65d48, roughness: .4, emissive: 0x752016, emissiveIntensity: .5 })); band.rotation.x = -.2; band.position.set(0, .96, -.045); funnel.add(band); motion.add(funnel);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.54, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x86d4df, roughness: .25, metalness: .3, transparent: true, opacity: .72, emissive: 0x1a6576, emissiveIntensity: .32 })); dome.position.set(1.02, DECK_Y + .34, -4.45); motion.add(dome);
  for (let k = 0; k < 9; k++) { const lamp = new THREE.Mesh(new THREE.SphereGeometry(.065, 10, 8), B(k % 2 ? 0xffd98a : 0x9be9ef)); lamp.position.set(-1.72, DECK_Y + .72, -5.4 + k * 1.15); motion.add(lamp); const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, opacity: .36, color: k % 2 ? 0xffcf87 : 0x9de5e8 })); hl.position.copy(lamp.position); hl.scale.set(.52, .52, 1); motion.add(hl); }
  // 船头彩色装饰灯带，现代感
  for (let k = 0; k < 12; k++) { const a = -1.05 + k * .19; const lamp = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), B(k % 3 === 0 ? 0xff8d72 : k % 3 === 1 ? 0xffd37a : 0x7ee2ec)); lamp.position.set(Math.sin(a) * 2.28, 1.9 + Math.cos(a) * .42, -8.15 - Math.abs(k - 6) * .04); motion.add(lamp); }
  root.position.y = 0;
  const ship = { id: 'ch5', ci: 4, name: '太阳公主号', root, motion, P, pf, fires: [], spawn: [0, 3.1], phase: 2.8, walk: (x, z) => z > -4.15 && z < 4.25 && Math.abs(x) < 1.56 && !obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r), deckY: () => DECK_Y, railX: z => 1.74 };
  [[-1.15, 3.85], [1.15, 3.85], [-1.22, 1.15], [1.22, 1.15], [-1.2, -1.1], [1.2, -.1], [-.35, 4.05], [.5, -4.0]].forEach((a, k) => attachFire(ship, 'small', V3(a[0], DECK_Y + .7, a[1]), { entry: k }, fires));
  attachFire(ship, 'big', V3(1.26, DECK_Y + 1.15, 3.28), { label: '第五篇章|太阳公主号', accent: '#8fb4ff' }, fires);
  return ship;
}

export function buildTargetShips(scene, fires) {
  if (!coreTex) initFireTextures();
  const s1 = buildCaoFang(scene, fires);
  const s3 = buildTreasureShip(scene, fires);
  const s4 = buildRedBoat(scene, fires);
  const s5 = buildCruise(scene, fires);
  s1.root.position.set(-10.4, 0, -8.05); s1.root.rotation.y = -1.01;
  s3.root.position.set(-9.2, 0, -16.6); s3.root.rotation.y = -1.186;
  s4.root.position.set(9.5, 0, -7.3); s4.root.rotation.y = 1.17;
  s5.root.position.set(.7, 0, -26.2); s5.root.rotation.y = .055;
  return [s1, s3, s4, s5];
}
export { initFireTextures };
