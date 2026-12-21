import * as THREE from 'three';
import { PHOTO_SRC, ZONES, CATEGORIES, ALL_ITEMS, TOTAL_PHOTOS, TOTAL_CATEGORIES } from './data.js';

/* ==========================================================================
   基础常量与工具
   ========================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (dt, speed) => 1 - Math.exp(-dt * speed);
const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八'];
const CN_CAT = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾', '拾壹', '拾贰', '拾叁', '拾肆'];
const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const R_WALL = 15.5;
const STEP = (Math.PI * 2) / TOTAL_CATEGORIES;
const THETA0 = 0;
const HERO_INDEX = 8; // 封面停在“水乡出行船”：西湖画舫与牛拖船
const HERO_ANGLE = THETA0 + HERO_INDEX * STEP;
const COVER_LOOK_OFFSET = 0.126;
const WATER_Y = -0.62;

const stationAngles = Array.from({ length: TOTAL_CATEGORIES }, (_, i) => THETA0 + i * STEP);

function nearestAngleFor(index, ref) {
  let a = stationAngles[((index % TOTAL_CATEGORIES) + TOTAL_CATEGORIES) % TOTAL_CATEGORIES];
  while (a - ref > Math.PI) a -= Math.PI * 2;
  while (a - ref < -Math.PI) a += Math.PI * 2;
  return a;
}
function nearestIndexForAngle(angle) {
  const raw = Math.round((angle - THETA0) / STEP);
  return ((raw % TOTAL_CATEGORIES) + TOTAL_CATEGORIES) % TOTAL_CATEGORIES;
}
function rgba(rgb, a) { return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`; }

/* ==========================================================================
   应用状态
   ========================================================================== */
const state = {
  ready: false,
  entered: false,
  activeIndex: 0,
  angleCurrent: HERO_ANGLE,
  angleTarget: HERO_ANGLE,
  lookCurrent: COVER_LOOK_OFFSET,
  lookTarget: COVER_LOOK_OFFSET,
  hoveredId: null,
  lightboxOpen: false,
  currentPhotoIndex: 0,
  gameOpen: false,
  clock: 0,
  view: { fov: 46, rcam: 9.2, d: 6.3 },
  hintTimer: 0
};

/* ==========================================================================
   DOM 引用
   ========================================================================== */
const dom = {
  body: document.body,
  canvas: $('#scene'),
  loading: $('#loading'),
  cover: $('#cover'),
  enterBtn: $('#enterBtn'),
  coverGameBtn: $('#coverGameBtn'),
  brandHome: $('#brandHome'),
  openGameTop: $('#openGameTop'),
  litCount: $('#litCount'),
  dots: $('#dots'),
  hud: $('#hud'),
  hudCard: $('.hud__card'),
  hudZone: $('#hudZone'),
  hudIndex: $('#hudIndex'),
  hudTitle: $('#hudTitle'),
  hudBlurb: $('#hudBlurb'),
  prevBtn: $('#prevBtn'),
  nextBtn: $('#nextBtn'),
  live: $('#liveRegion'),
  lightbox: $('#lightbox'),
  lbBackdrop: $('.lightbox__backdrop'),
  lbClose: $('#lbClose'),
  lbImg: $('#lbImg'),
  lbZone: $('#lbZone'),
  lbCounter: $('#lbCounter'),
  lbCat: $('#lbCat'),
  lbName: $('#lbName'),
  lbMeta: $('#lbMeta'),
  lbDesc: $('#lbDesc'),
  lbPrev: $('#lbPrev'),
  lbNext: $('#lbNext')
};

function announce(text) {
  if (!dom.live) return;
  dom.live.textContent = '';
  window.setTimeout(() => { dom.live.textContent = text; }, 30);
}
function hideHint() {
  if (!state.entered || dom.body.classList.contains('is-hint-hidden')) return;
  dom.body.classList.add('is-hint-hidden');
  if (state.hintTimer) { window.clearTimeout(state.hintTimer); state.hintTimer = 0; }
}

/* ==========================================================================
   进度与点亮
   ========================================================================== */
const litIds = new Set();

function updateDots() {
  $$('.dot', dom.dots).forEach((dot, i) => {
    const anyLit = CATEGORIES[i].items.some((it) => litIds.has(it.id));
    dot.classList.toggle('is-lit', anyLit);
    dot.classList.toggle('is-active', i === state.activeIndex);
    dot.setAttribute('aria-selected', i === state.activeIndex ? 'true' : 'false');
    dot.tabIndex = i === state.activeIndex ? 0 : -1;
  });
}
function markLit(item) {
  if (litIds.has(item.id)) return;
  litIds.add(item.id);
  dom.litCount.textContent = String(litIds.size);
  dom.litCount.classList.remove('is-pop');
  void dom.litCount.offsetWidth;
  dom.litCount.classList.add('is-pop');
  updateDots();
}

/* ==========================================================================
   底部 HUD 构建与更新
   ========================================================================== */
function buildDots() {
  dom.dots.innerHTML = '';
  CATEGORIES.forEach((cat, i) => {
    const zone = ZONES[cat.zone];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dot';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', `第${i + 1}类 ${cat.title}`);
    b.title = `${pad2(i + 1)} · ${cat.title}`;
    b.style.setProperty('--dot-accent', zone.accent);
    b.style.setProperty('--dot-rgb', zone.rgb.join(','));
    b.addEventListener('click', () => {
      if (!state.entered || state.lightboxOpen || state.gameOpen) return;
      setActive(i, true);
    });
    dom.dots.appendChild(b);
  });
  updateDots();
}

function paintHUD(index) {
  const cat = CATEGORIES[index];
  const zone = ZONES[cat.zone];
  dom.hudCard.style.setProperty('--accent', zone.accent);
  dom.hudCard.style.setProperty('--accent-rgb', zone.rgb.join(','));
  dom.hudZone.textContent = zone.name;
  dom.hudIndex.textContent = pad2(index + 1);
  dom.hudTitle.textContent = cat.title;
  dom.hudBlurb.textContent = cat.blurb;
  updateDots();
}
function updateHUD(animate = true) {
  if (!animate) { paintHUD(state.activeIndex); return; }
  dom.hudCard.classList.add('is-switching');
  window.setTimeout(() => {
    paintHUD(state.activeIndex);
    dom.hudCard.classList.remove('is-switching');
  }, 150);
}
function setActive(index, animate = true) {
  const next = ((index % TOTAL_CATEGORIES) + TOTAL_CATEGORIES) % TOTAL_CATEGORIES;
  const changed = next !== state.activeIndex;
  state.activeIndex = next;
  state.angleTarget = nearestAngleFor(next, state.angleTarget);
  paintHUD(next);
  updateDots();
  hideHint();
  if (changed) announce(`第${next + 1}类，${CATEGORIES[next].title}。${CATEGORIES[next].blurb}`);
}
function navigate(delta) {
  if (!state.entered || state.lightboxOpen || state.gameOpen) return;
  setActive(state.activeIndex + delta, true);
}

/* ==========================================================================
   纹理工厂：光晕、星点、标题、展签
   ========================================================================== */
function canvasTexture(canvas, anisotropy = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
function makeRadialTexture(stops, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([offset, color]) => g.addColorStop(offset, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function makeMoonTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,250,228,1)');
  g.addColorStop(0.115, 'rgba(255,246,212,1)');
  g.addColorStop(0.155, 'rgba(255,231,170,.92)');
  g.addColorStop(0.22, 'rgba(255,210,135,.44)');
  g.addColorStop(0.36, 'rgba(252,190,105,.16)');
  g.addColorStop(0.62, 'rgba(247,173,89,.045)');
  g.addColorStop(1, 'rgba(247,173,89,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function makeHaloTexture(rgb) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 384;
  const ctx = c.getContext('2d');
  ctx.shadowColor = rgba(rgb, .95);
  ctx.shadowBlur = 58;
  ctx.fillStyle = rgba(rgb, .95);
  roundedRect(ctx, 112, 98, 288, 188, 22);
  ctx.fill();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function makeTitleTexture(ci, anisotropy) {
  const cat = CATEGORIES[ci];
  const zone = ZONES[cat.zone];
  const W = 2048, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // 顶部小字：展区 · 编号
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 39px "Microsoft YaHei", "PingFang SC", sans-serif';
  const topLabel = `${zone.name}   ·   ${pad2(ci + 1)} / ${TOTAL_CATEGORIES}`;
  const topY = 86;
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = rgba(zone.rgb, .93);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '7px';
  ctx.fillText(topLabel, W / 2, topY);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const labelW = ctx.measureText(topLabel).width;
  const lineGap = 38;
  const lineW = 166;
  const drawSideLine = (x1, x2) => {
    const g = ctx.createLinearGradient(x1, 0, x2, 0);
    const outward = x1 < x2 ? [0, .7] : [.7, 0];
    g.addColorStop(outward[0], rgba(zone.rgb, 0));
    g.addColorStop(outward[1], rgba(zone.rgb, .72));
    ctx.strokeStyle = g;
    ctx.lineWidth = 2;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(x1, topY + 1);
    ctx.lineTo(x2, topY + 1);
    ctx.stroke();
  };
  drawSideLine(W / 2 - labelW / 2 - lineGap - lineW, W / 2 - labelW / 2 - lineGap);
  drawSideLine(W / 2 + labelW / 2 + lineGap, W / 2 + labelW / 2 + lineGap + lineW);

  // 主标题：楷体暖金
  ctx.font = '400 178px "KaiTi", "STKaiti", "Kaiti SC", "Songti SC", serif';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(zone.rgb, .38);
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 8;
  const grad = ctx.createLinearGradient(0, 172, 0, 330);
  grad.addColorStop(0, '#fff9ea');
  grad.addColorStop(.52, '#ffedc2');
  grad.addColorStop(1, '#f3c67e');
  ctx.fillStyle = grad;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '14px';
  ctx.fillText(cat.title, W / 2 + 7, 234);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // 下方装饰线
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const yLine = 354;
  const lg = ctx.createLinearGradient(W / 2 - 390, 0, W / 2 + 390, 0);
  lg.addColorStop(0, rgba(zone.rgb, 0));
  lg.addColorStop(.5, rgba(zone.rgb, .82));
  lg.addColorStop(1, rgba(zone.rgb, 0));
  ctx.strokeStyle = lg;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 390, yLine);
  ctx.lineTo(W / 2 - 36, yLine);
  ctx.moveTo(W / 2 + 36, yLine);
  ctx.lineTo(W / 2 + 390, yLine);
  ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, yLine);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = rgba(zone.rgb, .95);
  ctx.shadowColor = rgba(zone.rgb, .65);
  ctx.shadowBlur = 16;
  ctx.fillRect(-5.5, -5.5, 11, 11);
  ctx.restore();

  return canvasTexture(c, anisotropy);
}

function makePlaqueTexture(name, zone, anisotropy) {
  const W = 1024, H = 150;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  roundedRect(ctx, 18, 15, W - 36, H - 30, 42);
  ctx.fillStyle = 'rgba(4, 16, 24, .80)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(zone.rgb, .36);
  ctx.stroke();
  // 左侧小灯点
  const rg = ctx.createRadialGradient(83, H / 2, 0, 83, H / 2, 13);
  rg.addColorStop(0, '#fff8e5');
  rg.addColorStop(.34, zone.accent);
  rg.addColorStop(1, rgba(zone.rgb, 0));
  ctx.fillStyle = rg;
  ctx.fillRect(60, H / 2 - 23, 46, 46);
  // 名称
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '500 56px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillStyle = 'rgba(255, 243, 220, .96)';
  ctx.shadowColor = 'rgba(0,0,0,.72)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 2;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
  ctx.fillText(name, W / 2 + 14, H / 2 + 3);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  return canvasTexture(c, anisotropy);
}

/* ==========================================================================
   Three.js 场景
   ========================================================================== */
let renderer, scene, camera, waterMaterial, skyGroup, moonSprite, dustPoints, lanterns = [];
let maxAniso = 4;
const itemViews = new Map();
const hitMeshes = [];
const textureByIndex = [];

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000, 0);
  maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x06151f, 0.009);

  camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 180);
  camera.position.set(0, 1.55, 9.2);
  scene.add(camera);

  const ambient = new THREE.AmbientLight(0xfff1de, 1.25);
  const hemi = new THREE.HemisphereLight(0xb8e6ff, 0x3b2112, 1.35);
  const key = new THREE.DirectionalLight(0xffe4b7, 2.0);
  key.position.set(4, 9, 12);
  const rim = new THREE.DirectionalLight(0x7bd7ff, .85);
  rim.position.set(-8, 4, -7);
  scene.add(ambient, hemi, key, rim);
}

function setupSky() {
  skyGroup = new THREE.Group();
  camera.add(skyGroup);

  // 星点
  const starCount = 340;
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  let seed = 9281;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < starCount; i++) {
    const z = -18 - rand() * 38;
    const spread = 0.42 + rand() * 0.52;
    positions[i * 3] = (rand() - .5) * 2 * (-z) * spread;
    positions[i * 3 + 1] = (rand() - .13) * (-z) * 0.47;
    positions[i * 3 + 2] = z;
    const warm = rand();
    const b = .35 + rand() * .65;
    colors[i * 3] = b * (1.0);
    colors[i * 3 + 1] = b * (0.88 + warm * .08);
    colors[i * 3 + 2] = b * (0.72 + (1 - warm) * .26);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const starTex = makeRadialTexture([
    [0, 'rgba(255,250,235,1)'],
    [.24, 'rgba(255,244,218,.95)'],
    [.5, 'rgba(255,230,190,.32)'],
    [1, 'rgba(255,220,170,0)']
  ], 64);
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({
    size: .36, map: starTex, transparent: true, opacity: .9, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, toneMapped: false, fog: false
  }));
  stars.renderOrder = -20;
  skyGroup.add(stars);

  // 一轮暖月
  const moonTex = makeMoonTexture();
  moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: moonTex, transparent: true, opacity: .96, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: false
  }));
  moonSprite.position.set(-9.2, 11.2, -46);
  moonSprite.scale.set(11.4, 11.4, 1);
  moonSprite.renderOrder = -19;
  skyGroup.add(moonSprite);

  // 月亮旁极淡的暖色晕
  const hazeTex = makeRadialTexture([
    [0, 'rgba(255,215,150,.22)'], [.35, 'rgba(255,190,110,.10)'], [.7, 'rgba(240,160,90,.035)'], [1, 'rgba(240,160,90,0)']
  ], 128);
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({
    map: hazeTex, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false
  }));
  haze.position.set(-9.2, 11.1, -47);
  haze.scale.set(27, 20, 1);
  haze.renderOrder = -20;
  skyGroup.add(haze);
}

function setupDust() {
  // 空间中的暖色微尘 / 萤火，增加纵深
  const count = 72;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  let s = 71337;
  const r = () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const radius = 4.5 + r() * 10.2;
    pos[i * 3] = Math.sin(a) * radius;
    pos[i * 3 + 1] = WATER_Y + .18 + r() * 1.05;
    pos[i * 3 + 2] = Math.cos(a) * radius;
    const warm = r() > .3;
    const b = .35 + r() * .65;
    col[i * 3] = b * (warm ? 1 : .55);
    col[i * 3 + 1] = b * (warm ? .76 : .9);
    col[i * 3 + 2] = b * (warm ? .42 : .86);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dot = makeRadialTexture([
    [0, 'rgba(255,244,212,1)'], [.22, 'rgba(255,208,132,.85)'], [.5, 'rgba(255,180,95,.25)'], [1, 'rgba(255,170,80,0)']
  ], 64);
  dustPoints = new THREE.Points(g, new THREE.PointsMaterial({
    size: .13, map: dot, transparent: true, opacity: .55, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, toneMapped: false, fog: false
  }));
  dustPoints.userData.basePositions = pos.slice();
  scene.add(dustPoints);

  // 浮在水面的小灯
  const lanternTex = makeRadialTexture([
    [0, 'rgba(255,248,214,1)'], [.12, 'rgba(255,220,144,.95)'], [.3, 'rgba(255,159,82,.56)'], [.58, 'rgba(255,128,60,.14)'], [1, 'rgba(255,120,50,0)']
  ], 128);
  for (let i = 0; i < 16; i++) {
    const a = THETA0 + (i + .5) * STEP + (r() - .5) * .07;
    const radius = 12.3 + r() * 1.5;
    const mat = new THREE.SpriteMaterial({ map: lanternTex, transparent: true, opacity: .55 + r() * .3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    const sp = new THREE.Sprite(mat);
    const baseY = WATER_Y + .12 + r() * .5;
    sp.position.set(Math.sin(a) * radius, baseY, Math.cos(a) * radius);
    const sc = .45 + r() * .65;
    sp.scale.set(sc, sc, 1);
    sp.userData = { baseY, phase: r() * Math.PI * 2, speed: .4 + r() * .5, baseOpacity: mat.opacity };
    scene.add(sp);
    lanterns.push(sp);
  }
}

function setupWater() {
  const lightPos = stationAngles.map((a) => new THREE.Vector3(Math.sin(a) * R_WALL, .0, Math.cos(a) * R_WALL));
  const lightCol = CATEGORIES.map((cat) => {
    const rgb = ZONES[cat.zone].rgb;
    return new THREE.Vector3(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  });
  const uniforms = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3(0, 1.55, 9.2) },
    uLightsPos: { value: lightPos },
    uLightCol: { value: lightCol }
  };
  waterMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: [
      'varying vec3 vWorld;',
      'void main(){',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorld = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'uniform float uTime;',
      'uniform vec3 uCam;',
      'uniform vec3 uLightsPos[14];',
      'uniform vec3 uLightCol[14];',
      'varying vec3 vWorld;',
      'void main(){',
      '  vec2 p = vWorld.xz;',
      '  float t = uTime;',
      '  vec3 camP = uCam;',
      '  float dc = distance(camP.xz, p);',
      '  vec3 deep = vec3(0.012, 0.060, 0.088);',
      '  vec3 mid  = vec3(0.025, 0.128, 0.160);',
      '  vec3 col = mix(deep, mid, smoothstep(2.0, 30.0, dc));',
      '  float w1 = sin(p.x * 0.62 + t * 0.55 + sin(p.y * 0.38 + t * 0.24) * 1.7);',
      '  float w2 = sin(p.y * 1.42 - t * 0.74 + p.x * 0.27 + sin(p.x * 0.42 + t * 0.22) * 1.1);',
      '  float w3 = sin((p.x + p.y) * 0.92 + t * 0.46);',
      '  float ripples = w1 * 0.55 + w2 * 0.32 + w3 * 0.22;',
      '  col += vec3(0.022, 0.082, 0.092) * smoothstep(0.3, 1.3, ripples);',
      '  col += vec3(0.015, 0.045, 0.052) * smoothstep(0.72, 1.05, w2 * 0.6 + w1 * 0.4);',
      '  vec3 total = vec3(0.0);',
      '  for (int i = 0; i < 14; i++) {',
      '    vec2 lp = uLightsPos[i].xz;',
      '    vec2 toCam = normalize(camP.xz - lp);',
      '    vec2 rel = p - lp;',
      '    float along = dot(rel, toCam);',
      '    float across = dot(rel, vec2(-toCam.y, toCam.x));',
      '    float shimmer = sin(p.x * 4.6 + sin(p.y * 3.1 + t * 0.9) * 1.4 + t * 1.1) * 0.5 + 0.5;',
      '    shimmer *= sin(p.y * 3.3 - t * 0.85 + p.x * 1.7) * 0.32 + 0.68;',
      '    float width = 0.34 + max(along, 0.0) * 0.115;',
      '    float streak = exp(-(across * across) / (width * width));',
      '    streak *= exp(-max(along, 0.0) * 0.30);',
      '    streak *= smoothstep(-0.88, 0.25, along);',
      '    streak *= 0.30 + 0.70 * shimmer;',
      '    total += uLightCol[i] * streak;',
      '  }',
      '  col += total * 0.33;',
      '  float horizon = smoothstep(15.0, 44.0, dc);',
      '  col = mix(col, vec3(0.030, 0.090, 0.118), horizon * 0.72);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  const geo = new THREE.PlaneGeometry(180, 180, 1, 1);
  const mesh = new THREE.Mesh(geo, waterMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WATER_Y;
  mesh.renderOrder = -2;
  scene.add(mesh);
}

function fitFrame(texture) {
  const aspect = texture.image.width / texture.image.height;
  if (aspect < 1) {
    const h = 2.05;
    return { w: h * aspect, h };
  }
  const h = Math.min(1.78, 2.55 / aspect);
  return { w: h * aspect, h };
}

function buildGallery() {
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x8a5528, roughness: .48, metalness: .32, emissive: 0x2d1606, emissiveIntensity: .55
  });
  const innerGoldMat = new THREE.MeshStandardMaterial({
    color: 0xe8bb6a, roughness: .3, metalness: .6, emissive: 0x6a4318, emissiveIntensity: .65
  });
  const haloCache = ZONES.map((z) => makeHaloTexture(z.rgb));
  const bar = .076;
  const depth = .115;

  CATEGORIES.forEach((cat, ci) => {
    const zone = ZONES[cat.zone];
    const theta = stationAngles[ci];
    const station = new THREE.Group();
    station.position.set(Math.sin(theta) * R_WALL, 0, Math.cos(theta) * R_WALL);
    station.rotation.y = theta + Math.PI;
    scene.add(station);

    // 类目标题
    const titleTex = makeTitleTexture(ci, maxAniso);
    const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    const titleMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 1.425), titleMat);
    titleMesh.position.set(0, 3.82, .12);
    titleMesh.renderOrder = 6;
    station.add(titleMesh);

    const dims = cat.items.map((item, ii) => fitFrame(textureByIndex[item._flatIndex]));
    const gap = .36;
    const totalW = dims[0].w + gap + dims[1].w;
    const cx0 = -totalW / 2;
    const cy = 2.05;

    cat.items.forEach((item, ii) => {
      const { w, h } = dims[ii];
      const cx = cx0 + (ii === 0 ? w / 2 : dims[0].w + gap + w / 2);
      const tex = textureByIndex[item._flatIndex];

      const holder = new THREE.Group();
      holder.position.set(cx, cy, .08);
      station.add(holder);

      // 光晕
      const glowMat = new THREE.MeshBasicMaterial({
        map: haloCache[cat.zone], transparent: true, opacity: .32 + (ci === state.activeIndex ? .08 : 0),
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
      });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.35, h + 1.25), glowMat);
      glow.position.z = -.055;
      glow.renderOrder = 1;
      holder.add(glow);

      // 照片
      const photoMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false });
      const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), photoMat);
      photo.position.z = .012;
      photo.userData.itemIndex = item._flatIndex;
      holder.add(photo);
      hitMeshes.push(photo);

      // 木质画框
      const mkBar = (bw, bh, x, y, mat) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, depth), mat);
        m.position.set(x, y, .028);
        holder.add(m);
        return m;
      };
      mkBar(w + bar * 2, bar, 0, h / 2 + bar / 2, woodMat);
      mkBar(w + bar * 2, bar, 0, -h / 2 - bar / 2, woodMat);
      mkBar(bar, h, -w / 2 - bar / 2, 0, woodMat);
      mkBar(bar, h, w / 2 + bar / 2, 0, woodMat);
      // 内侧金线
      const gold = .019;
      mkBar(w + .012, gold, 0, h / 2 + gold / 2, innerGoldMat);
      mkBar(w + .012, gold, 0, -h / 2 - gold / 2, innerGoldMat);
      mkBar(gold, h + .012, -w / 2 - gold / 2, 0, innerGoldMat);
      mkBar(gold, h + .012, w / 2 + gold / 2, 0, innerGoldMat);

      // 名称展签
      const pw = Math.max(w, 1.72);
      const plaqueTex = makePlaqueTexture(item.name, zone, maxAniso);
      const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
      const plaque = new THREE.Mesh(new THREE.PlaneGeometry(pw * 1.02, pw * 1.02 * 150 / 1024), plaqueMat);
      plaque.position.set(cx, cy - h / 2 - .34, .105);
      plaque.renderOrder = 5;
      station.add(plaque);

      itemViews.set(item.id, {
        id: item.id, item, holder, photo, glowMat, plaque, station,
        hover: 0, baseOpacity: glowMat.opacity, baseZ: .08, dim: 0
      });
    });
  });
}

/* ==========================================================================
   相机
   ========================================================================== */
function computeView() {
  const aspect = window.innerWidth / window.innerHeight;
  const fov = aspect < 0.8 ? 52 : 46;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const neededWidth = 6.55;
  let d = neededWidth / (2 * tanHalf * aspect);
  d = Math.max(6.3, d);
  const rcam = Math.max(.72, R_WALL - d);
  return { fov, rcam, d: R_WALL - rcam };
}
function updateCameraProjection() {
  state.view = computeView();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = state.view.fov;
  camera.updateProjectionMatrix();
}
const CAM_Y = 1.56;
const TARGET_Y = 2.045;
const camTargetVec = new THREE.Vector3();
function updateCamera(dt) {
  if (!state.entered && !prefersReducedMotion) {
    state.angleTarget = HERO_ANGLE + Math.sin(state.clock * .16) * .029 + Math.sin(state.clock * .053) * .009;
  }
  state.angleCurrent += (state.angleTarget - state.angleCurrent) * damp(dt, 4.8);
  state.lookCurrent += (state.lookTarget - state.lookCurrent) * damp(dt, 4.2);
  const rcam = state.view.rcam;
  const theta = state.angleCurrent;
  camera.position.set(Math.sin(theta) * rcam, CAM_Y + Math.sin(state.clock * .42) * .012, Math.cos(theta) * rcam);
  const lookTheta = theta + (state.entered ? 0 : state.lookCurrent);
  camTargetVec.set(Math.sin(lookTheta) * R_WALL, TARGET_Y, Math.cos(lookTheta) * R_WALL);
  camera.lookAt(camTargetVec);
}

/* ==========================================================================
   入馆、封面、指针交互
   ========================================================================== */
function enterGallery(startIndex = 0) {
  if (state.entered) return;
  state.entered = true;
  state.activeIndex = startIndex;
  state.lookTarget = 0;
  dom.body.classList.add('is-entered');
  state.angleTarget = nearestAngleFor(startIndex, state.angleCurrent);
  paintHUD(startIndex);
  updateDots();
  if (state.hintTimer) window.clearTimeout(state.hintTimer);
  state.hintTimer = window.setTimeout(() => { dom.body.classList.add('is-hint-hidden'); }, 11000);
  announce(`欢迎入馆。当前第1类，${CATEGORIES[startIndex].title}。${CATEGORIES[startIndex].blurb}`);
}
function backToCover() {
  if (!state.entered) return;
  state.entered = false;
  state.lookTarget = COVER_LOOK_OFFSET;
  state.angleTarget = HERO_ANGLE;
  dom.body.classList.remove('is-entered', 'is-hint-hidden');
  if (state.hintTimer) { window.clearTimeout(state.hintTimer); state.hintTimer = 0; }
  dom.body.classList.remove('is-hovering', 'is-dragging');
}

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
function pickPhoto(clientX, clientY) {
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(hitMeshes, false);
  if (!hits.length) return null;
  return hits[0].object.userData.itemIndex;
}
function setHovered(flatIndex) {
  const id = flatIndex === null || flatIndex === undefined ? null : ALL_ITEMS[flatIndex].id;
  if (state.hoveredId === id) return;
  state.hoveredId = id;
  dom.body.classList.toggle('is-hovering', !!id && state.entered && !state.lightboxOpen && !state.gameOpen);
}
function updateHover(dt) {
  ALL_ITEMS.forEach((item) => {
    const v = itemViews.get(item.id);
    if (!v) return;
    const target = state.hoveredId === item.id && state.entered && !state.lightboxOpen ? 1 : 0;
    v.hover += (target - v.hover) * damp(dt, 13);
    const s = 1 + v.hover * .036;
    v.holder.scale.set(s, s, 1);
    v.holder.position.z = v.baseZ + v.hover * .07;
    v.glowMat.opacity = v.baseOpacity + v.hover * .24;
  });
}

let drag = { active: false, id: null, startX: 0, startY: 0, startAngle: 0, moved: false };
function bindCanvasPointer() {
  const c = dom.canvas;
  c.addEventListener('pointerdown', (e) => {
    if (!state.entered || state.lightboxOpen || state.gameOpen) return;
    if (e.button !== undefined && e.button !== 0) return;
    drag.active = true;
    drag.id = e.pointerId;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.startAngle = state.angleTarget;
    drag.moved = false;
    try { c.setPointerCapture(e.pointerId); } catch (_) {}
  });
  c.addEventListener('pointermove', (e) => {
    if (!state.entered || state.lightboxOpen || state.gameOpen) return;
    if (drag.active && e.pointerId === drag.id) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) > 5) drag.moved = true;
      if (drag.moved && Math.abs(dx) > Math.abs(dy) * .75) {
        dom.body.classList.add('is-dragging');
        state.angleTarget = drag.startAngle + dx * .0040;
        hideHint();
        setHovered(null);
      }
    } else if (!drag.active) {
      const idx = pickPhoto(e.clientX, e.clientY);
      setHovered(idx);
    }
  });
  const finish = (e) => {
    if (!drag.active || e.pointerId !== drag.id) return;
    drag.active = false;
    dom.body.classList.remove('is-dragging');
    try { c.releasePointerCapture(e.pointerId); } catch (_) {}
    if (!state.entered || state.lightboxOpen || state.gameOpen) return;
    if (drag.moved) {
      state.suppressClickAt = performance.now() + 260;
      const idx = nearestIndexForAngle(state.angleTarget);
      state.activeIndex = idx;
      state.angleTarget = nearestAngleFor(idx, state.angleTarget);
      paintHUD(idx);
      updateDots();
      announce(`第${idx + 1}类，${CATEGORIES[idx].title}`);
    } else {
      const idx = pickPhoto(e.clientX, e.clientY);
      if (idx !== null) openLightbox(idx);
    }
    drag.moved = false;
  };
  c.addEventListener('pointerup', finish);
  c.addEventListener('pointercancel', (e) => {
    if (drag.active && e.pointerId === drag.id) {
      drag.active = false;
      dom.body.classList.remove('is-dragging');
      if (state.entered) {
        const idx = nearestIndexForAngle(state.angleCurrent);
        state.activeIndex = idx;
        state.angleTarget = nearestAngleFor(idx, state.angleCurrent);
        paintHUD(idx);
        updateDots();
      }
    }
  });
  c.addEventListener('pointerleave', () => { if (!drag.active) setHovered(null); });
  // 补强：某些内嵌浏览环境只转发兼容鼠标事件，不产生 Pointer Events。
  // 指针事件正常时，pointerup 已经打开大图，这里的 click 会自动跳过。
  c.addEventListener('mousemove', (e) => {
    if (!state.entered || state.lightboxOpen || state.gameOpen || drag.active) return;
    setHovered(pickPhoto(e.clientX, e.clientY));
  });
  c.addEventListener('click', (e) => {
    if (!state.entered || state.lightboxOpen || state.gameOpen || drag.active) return;
    if (performance.now() < (state.suppressClickAt || 0)) return;
    const idx = pickPhoto(e.clientX, e.clientY);
    if (idx !== null) openLightbox(idx);
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ==========================================================================
   点击图片 → 大图详情
   ========================================================================== */
let lastFocusedBeforeModal = null;
function openLightbox(flatIndex) {
  if (state.gameOpen) return;
  const item = ALL_ITEMS[flatIndex];
  if (!item) return;
  if (!state.lightboxOpen) lastFocusedBeforeModal = document.activeElement;
  state.currentPhotoIndex = flatIndex;
  state.lightboxOpen = true;
  state.hoveredId = null;
  dom.body.classList.remove('is-hovering');
  hideHint();
  markLit(item);

  const cat = CATEGORIES[item.catIndex];
  const zone = ZONES[cat.zone];
  dom.lightbox.style.setProperty('--accent', zone.accent);
  dom.lightbox.style.setProperty('--accent-rgb', zone.rgb.join(','));
  dom.lbZone.textContent = zone.name;
  dom.lbCounter.textContent = `展品 ${pad2(flatIndex + 1)} / ${TOTAL_PHOTOS}`;
  dom.lbCat.textContent = `第${CN_CAT[item.catIndex]}类 · ${cat.title}`;
  dom.lbName.textContent = item.name;
  dom.lbName.classList.toggle('is-long', item.name.length >= 8);
  dom.lbMeta.textContent = item.meta;
  dom.lbDesc.textContent = item.desc;
  dom.lbImg.src = PHOTO_SRC[item.id];
  dom.lbImg.alt = `${item.name} · 馆藏船模实拍`;
  dom.lbImg.style.animation = 'none';
  void dom.lbImg.offsetWidth;
  dom.lbImg.style.animation = '';
  dom.lightbox.classList.add('is-open');
  dom.lightbox.setAttribute('aria-hidden', 'false');
  dom.lightbox.querySelector('.lightbox__info').scrollTop = 0;
  window.setTimeout(() => { try { dom.lbClose.focus({ preventScroll: true }); } catch (_) {} }, 60);

  if (item.catIndex !== state.activeIndex) {
    setActive(item.catIndex, false);
  }
  announce(`已点亮 ${item.name}。${item.meta}。${item.desc}`);
}
function closeLightbox() {
  if (!state.lightboxOpen) return;
  state.lightboxOpen = false;
  dom.lightbox.classList.remove('is-open');
  dom.lightbox.setAttribute('aria-hidden', 'true');
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    try { lastFocusedBeforeModal.focus({ preventScroll: true }); } catch (_) {}
  }
}
function stepLightbox(delta) {
  if (!state.lightboxOpen) return;
  const next = (state.currentPhotoIndex + delta + TOTAL_PHOTOS) % TOTAL_PHOTOS;
  openLightbox(next);
}

/* ==========================================================================
   八槽守舱人：自由戳洞实验 + 30秒堵漏挑战
   ========================================================================== */
const gameEls = {
  overlay: $('#gameOverlay'),
  close: $('#gameClose'),
  hull: $('#hull'),
  cells: $('#gCells'),
  time: $('#gTime'),
  plug: $('#gPlug'),
  flood: $('#gFlood'),
  status: $('#gStatus'),
  statusText: $('#gStatusText'),
  freeTools: $('#gFreeTools'),
  backFree: $('#gBackFree'),
  freeReset: $('#gFreeReset'),
  start: $('#gStart'),
  startLabel: $('#gStartLabel'),
  hintline: $('#gHintline'),
  result: $('#gResult'),
  resultSeal: $('#gResultSeal'),
  resultTitle: $('#gResultTitle'),
  resultSub: $('#gResultSub'),
  segBtns: $$('.seg__btn')
};
const G_GOAL = 30;
const G_MAX_FLOOD = 5;
const game = {
  phase: 'free', // free | running | ended
  freeMode: 'yes',
  freeHole: -1,
  t: 0,
  holes: [],
  water: new Array(8).fill(0),
  plugged: 0,
  spawnTimer: 0,
  raf: 0,
  cells: [],
  resultVisible: false
};

function buildGameCells() {
  gameEls.cells.innerHTML = '';
  CN_NUM.forEach((num, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell';
    btn.dataset.i = String(i);
    btn.innerHTML = `<span class="cell__no">${num}</span><div class="cell__water"></div><span class="cell__tag">干燥</span><div class="cell__hole" aria-hidden="true"></div>`;
    gameEls.cells.appendChild(btn);
    game.cells.push({ btn, water: $('.cell__water', btn), tag: $('.cell__tag', btn), num });
    btn.addEventListener('click', () => onCellClick(i));
  });
}

function setStatus(text, variant = '') {
  gameEls.status.className = 'game__status' + (variant ? ' ' + variant : '');
  gameEls.statusText.textContent = text;
}
function hideResult() {
  game.resultVisible = false;
  gameEls.result.classList.remove('is-shown', 'is-win', 'is-lose');
  gameEls.result.hidden = true;
}
function showResult(win, flooded) {
  game.resultVisible = true;
  gameEls.result.hidden = false;
  gameEls.result.classList.toggle('is-win', win);
  gameEls.result.classList.toggle('is-lose', !win);
  gameEls.resultSeal.textContent = win ? '守' : '沉';
  gameEls.resultTitle.textContent = win ? '撑住了！' : '船沉了';
  gameEls.resultSub.textContent = win
    ? `撑过 ${game.t.toFixed(1)} 秒 · 补上 ${game.plugged} 个洞 · 进水 ${flooded} 舱`
    : `坚持 ${game.t.toFixed(1)} 秒 · 补上 ${game.plugged} 个洞 · 进水 ${flooded} 舱`;
  window.requestAnimationFrame(() => { gameEls.result.classList.add('is-shown'); });
}

function freeWaterTargets() {
  if (game.freeHole < 0) return new Array(8).fill(0);
  if (game.freeMode === 'no') return new Array(8).fill(1);
  return Array.from({ length: 8 }, (_, i) => (i === game.freeHole ? 1 : 0));
}
function paintFreeCells() {
  const wet = freeWaterTargets();
  let countWet = 0;
  game.cells.forEach((c, i) => {
    const isWet = wet[i] > 0;
    if (isWet) countWet++;
    c.water.style.height = isWet ? '100%' : '0%';
    c.btn.classList.toggle('is-hole', game.freeHole === i);
    c.btn.classList.toggle('is-wet', isWet);
    c.btn.classList.toggle('is-flooded', isWet);
    c.btn.classList.toggle('is-clickable', true);
    c.btn.classList.remove('is-sealed');
    c.tag.textContent = isWet ? '进水' : '干燥';
    c.btn.setAttribute('aria-label', `${c.num}号舱，${isWet ? '进水' : '干燥'}${game.freeHole === i ? '，有破洞' : ''}`);
  });
  gameEls.time.textContent = '0.0';
  gameEls.plug.textContent = '0';
  gameEls.flood.textContent = String(countWet);
}
function updateFreeStatus(afterRepair = false) {
  if (game.freeHole < 0) {
    setStatus('轻点任意一舱，戳破船底；再点一次，把它补上。');
    return;
  }
  if (game.freeMode === 'no') {
    setStatus(`无隔舱：没有舱壁阻挡，水漫向整条船——八个舱一起进水！`, 'is-alert');
  } else if (afterRepair) {
    setStatus(`「${CN_NUM[game.freeHole]}」号舱补好了，水正从这一格排退。`);
  } else {
    setStatus(`有隔舱：水被关在「${CN_NUM[game.freeHole]}」号舱里，其余七舱仍干燥。`);
  }
}
function resetFree(keepStatus = false) {
  game.freeHole = -1;
  paintFreeCells();
  if (!keepStatus) updateFreeStatus();
}

function clearChallengeVisual() {
  game.holes = [];
  game.water.fill(0);
  game.plugged = 0;
  game.t = 0;
  game.spawnTimer = 0;
  gameEls.hull.classList.remove('is-live');
  game.cells.forEach((c) => {
    c.btn.classList.remove('is-hole', 'is-wet', 'is-flooded', 'is-sealed');
    c.btn.style.removeProperty('outline');
  });
}

function startChallenge() {
  hideResult();
  clearChallengeVisual();
  game.freeHole = -1;
  game.phase = 'running';
  game.t = 0;
  game.spawnTimer = .45;
  gameEls.hull.classList.add('is-live');
  gameEls.freeTools.hidden = true;
  gameEls.backFree.hidden = false;
  gameEls.startLabel.textContent = '重新开始';
  gameEls.hintline.textContent = '挑战进行中：破洞会随机冒出，并不断进水；补得越快，舱里积的水越少。';
  gameEls.time.textContent = '0.0';
  gameEls.plug.textContent = '0';
  gameEls.flood.textContent = '0';
  game.cells.forEach((c) => {
    c.water.style.height = '0%';
    c.tag.textContent = '干燥';
    c.btn.classList.add('is-clickable');
    c.btn.setAttribute('aria-label', `${c.num}号舱，干燥`);
  });
  setStatus('破洞即将出现——看准正在冒水的舱，点它，把它补上！');
  announce('堵漏挑战开始，目标撑过30秒。');
}

function backToFree() {
  hideResult();
  clearChallengeVisual();
  game.phase = 'free';
  game.freeHole = -1;
  gameEls.freeTools.hidden = false;
  gameEls.backFree.hidden = true;
  gameEls.startLabel.textContent = '开始堵漏挑战';
  gameEls.hintline.textContent = '实验模式：有隔舱时，水只留在那一格；无隔舱时，整条船一起进水。';
  paintFreeCells();
  updateFreeStatus();
}

function endChallenge(win) {
  game.phase = 'ended';
  let flooded = 0;
  for (let i = 0; i < 8; i++) if (game.water[i] >= .99) flooded++;
  if (win) {
    setStatus('撑住了！30秒到，八槽把进水关在各自的舱里。', 'is-win');
  } else {
    setStatus('5个舱进水，船沉了……别灰心，再来一局。', 'is-lose');
  }
  gameEls.startLabel.textContent = '再来一局';
  gameEls.hintline.textContent = '隔舱争取的是堵漏时间：补得越快，舱里积的水越少。';
  showResult(win, flooded);
  announce(win ? `挑战成功，撑过${game.t.toFixed(1)}秒，补上${game.plugged}个洞。` : `挑战失败，坚持${game.t.toFixed(1)}秒，补上${game.plugged}个洞。`);
}

function renderChallenge() {
  let flooded = 0;
  for (let i = 0; i < 8; i++) {
    const c = game.cells[i];
    const w = game.water[i];
    const leaking = game.holes.indexOf(i) >= 0;
    if (w >= .99) flooded++;
    c.water.style.height = (w * 100).toFixed(1) + '%';
    c.btn.classList.toggle('is-hole', leaking);
    c.btn.classList.toggle('is-wet', w > .004);
    c.btn.classList.toggle('is-flooded', w >= .99);
    c.btn.classList.toggle('is-clickable', leaking && game.phase === 'running');
    c.tag.textContent = leaking && w < .02 ? '破洞' : w >= .99 ? '满舱' : w > .004 ? '进水' : '干燥';
    c.btn.setAttribute('aria-label', `${c.num}号舱，${w >= .99 ? '满舱进水' : w > .004 ? '正在进水' : '干燥'}${leaking ? '，有破洞' : ''}`);
  }
  gameEls.time.textContent = Math.min(G_GOAL, game.t).toFixed(1);
  gameEls.flood.textContent = String(flooded);
  gameEls.plug.textContent = String(game.plugged);
  return flooded;
}

function updateGame(dt) {
  if (game.phase !== 'running') return;
  game.t += dt;

  // 随机冒出新破洞（沿用原试验页的节奏：开场约0.45秒出现，此后约1.5秒一个，后期略微加快）
  game.spawnTimer -= dt;
  if (game.spawnTimer <= 0) {
    const free = [];
    for (let i = 0; i < 8; i++) {
      if (game.holes.indexOf(i) < 0 && game.water[i] < .88) free.push(i);
    }
    if (free.length) {
      const pick = free[Math.floor(Math.random() * free.length)];
      game.holes.push(pick);
    }
    game.spawnTimer = Math.max(.85, 1.55 - game.t * .02);
  }

  // 破洞进水 / 补好后排水
  for (let i = 0; i < 8; i++) {
    if (game.holes.indexOf(i) >= 0) {
      game.water[i] = Math.min(1, game.water[i] + dt * .25);
    } else if (game.water[i] > 0) {
      game.water[i] = Math.max(0, game.water[i] - dt * .55);
    }
  }

  const flooded = renderChallenge();
  if (game.t >= G_GOAL) { game.t = G_GOAL; endChallenge(true); return; }
  if (flooded >= G_MAX_FLOOD) { endChallenge(false); }
}

function onCellClick(i) {
  if (!state.gameOpen) return;
  if (game.phase === 'running') {
    const hi = game.holes.indexOf(i);
    if (hi < 0) {
      if (game.water[i] < .99) setStatus(`「${CN_NUM[i]}」号舱还完好——点正在冒水的破洞，把它补上。`);
      return;
    }
    game.holes.splice(hi, 1);
    game.plugged++;
    const c = game.cells[i];
    c.btn.classList.remove('is-hole', 'is-sealed');
    void c.btn.offsetWidth;
    c.btn.classList.add('is-sealed');
    window.setTimeout(() => c.btn.classList.remove('is-sealed'), 720);
    setStatus(`补上第${CN_NUM[i]}舱！水正在排退，其余舱仍干燥。`);
    gameEls.plug.textContent = String(game.plugged);
    return;
  }
  if (game.phase === 'ended') return;

  // 自由实验模式
  if (game.freeHole === i) {
    game.freeHole = -1;
    paintFreeCells();
    updateFreeStatus(true);
  } else {
    game.freeHole = i;
    paintFreeCells();
    updateFreeStatus();
  }
}

function setFreeMode(mode) {
  if (game.phase !== 'free') return;
  game.freeMode = mode;
  gameEls.segBtns.forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  paintFreeCells();
  if (game.freeHole < 0) {
    setStatus(mode === 'no'
      ? '已切换到「无隔舱」：现在点任意一舱戳破，看看整条船会怎样。'
      : '已切换到「有隔舱」：点任意一舱戳破，看看水被关在哪里。');
  } else {
    updateFreeStatus();
  }
}

function openGame() {
  if (state.gameOpen) return;
  if (!state.entered) {
    enterGallery(0);
    state.angleCurrent = nearestAngleFor(0, state.angleCurrent);
  }
  closeLightbox();
  state.gameOpen = true;
  state.hoveredId = null;
  dom.body.classList.remove('is-hovering', 'is-dragging');
  hideHint();
  dom.body.classList.add('is-game-open');
  gameEls.overlay.classList.add('is-open');
  gameEls.overlay.setAttribute('aria-hidden', 'false');
  gameEls.overlay.scrollTop = 0;
  backToFree();
  window.setTimeout(() => { try { $('#gameDialog').focus({ preventScroll: true }); } catch (_) {} }, 80);
  announce('已进入八槽守舱人互动舱。');
}
function closeGame() {
  if (!state.gameOpen) return;
  if (game.phase !== 'free') backToFree();
  state.gameOpen = false;
  dom.body.classList.remove('is-game-open');
  gameEls.overlay.classList.remove('is-open');
  gameEls.overlay.setAttribute('aria-hidden', 'true');
  try { dom.openGameTop.focus({ preventScroll: true }); } catch (_) {}
}

/* ==========================================================================
   输入绑定
   ========================================================================== */
let wheelLast = 0;
let wheelAccum = 0;
function bindGlobalInput() {
  dom.enterBtn.addEventListener('click', () => enterGallery(0));
  dom.coverGameBtn.addEventListener('click', () => { openGame(); });
  dom.brandHome.addEventListener('click', (e) => { e.preventDefault(); closeLightbox(); backToCover(); });
  dom.openGameTop.addEventListener('click', openGame);
  dom.prevBtn.addEventListener('click', () => navigate(-1));
  dom.nextBtn.addEventListener('click', () => navigate(1));

  dom.lbClose.addEventListener('click', closeLightbox);
  dom.lbBackdrop.addEventListener('click', closeLightbox);
  dom.lbPrev.addEventListener('click', () => stepLightbox(-1));
  dom.lbNext.addEventListener('click', () => stepLightbox(1));

  gameEls.close.addEventListener('click', closeGame);
  gameEls.start.addEventListener('click', startChallenge);
  gameEls.backFree.addEventListener('click', backToFree);
  gameEls.freeReset.addEventListener('click', () => { if (game.phase === 'free') resetFree(); });
  gameEls.segBtns.forEach((b) => b.addEventListener('click', () => setFreeMode(b.dataset.mode)));

  window.addEventListener('wheel', (e) => {
    if (!state.entered || state.lightboxOpen || state.gameOpen) return;
    if (e.target.closest && e.target.closest('.hud, .topbar')) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLast < 480) return;
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 3) return;
    wheelLast = now;
    hideHint();
    navigate(delta > 0 ? 1 : -1);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (state.gameOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeGame(); }
      return;
    }
    if (state.lightboxOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
      return;
    }
    if (!state.entered) {
      if (e.key === 'Escape') return;
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); navigate(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); navigate(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0, true); }
    else if (e.key === 'End') { e.preventDefault(); setActive(TOTAL_CATEGORIES - 1, true); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase === 'running') {
      if (state.gameOpen) backToFree();
    }
  });
  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  updateCameraProjection();
}

/* ==========================================================================
   主循环
   ========================================================================== */
let lastFrame = 0;
function tick(now) {
  window.requestAnimationFrame(tick);
  if (!lastFrame) lastFrame = now;
  let dt = Math.min(.06, Math.max(.001, (now - lastFrame) / 1000));
  lastFrame = now;
  state.clock += dt;

  updateCamera(dt);
  updateHover(dt);
  updateGame(dt);

  waterMaterial.uniforms.uTime.value = state.clock;
  waterMaterial.uniforms.uCam.value.copy(camera.position);

  if (moonSprite) {
    moonSprite.material.opacity = .935 + Math.sin(state.clock * .5) * .02;
  }
  if (dustPoints) {
    const attr = dustPoints.geometry.attributes.position;
    const base = dustPoints.userData.basePositions;
    for (let i = 0; i < attr.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      attr.array[i * 3] = bx + Math.sin(state.clock * .21 + i * 1.7) * .17;
      attr.array[i * 3 + 1] = by + Math.sin(state.clock * .34 + i * .93) * .22;
      attr.array[i * 3 + 2] = bz + Math.cos(state.clock * .17 + i * 2.1) * .15;
    }
    attr.needsUpdate = true;
  }
  lanterns.forEach((sp) => {
    const u = sp.userData;
    sp.position.y = u.baseY + Math.sin(state.clock * u.speed + u.phase) * .06;
    sp.material.opacity = u.baseOpacity * (.78 + Math.sin(state.clock * u.speed * 1.7 + u.phase) * .22);
  });

  renderer.render(scene, camera);
}

/* ==========================================================================
   启动
   ========================================================================== */
async function boot() {
  const stage = (s) => { const el = document.querySelector('.loading__text'); if (el) el.textContent = s; };
  stage('点灯 1/6 · 渲染器');
  setupRenderer();
  stage('点灯 2/6 · 星空');
  setupSky();
  stage('点灯 3/6 · 微尘');
  setupDust();
  stage('点灯 4/6 · 水面');
  setupWater();

  const loader = new THREE.TextureLoader();
  try {
    stage('点灯 5/6 · 展品照片');
    const textures = await Promise.all(ALL_ITEMS.map((item) => loader.loadAsync(PHOTO_SRC[item.id])));
    textures.forEach((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
    });
    ALL_ITEMS.forEach((item, i) => { item._flatIndex = i; textureByIndex[i] = textures[i]; });
    let flatCounter = 0;
    CATEGORIES.forEach((cat) => cat.items.forEach((item) => { item._flatIndex = flatCounter++; }));
  } catch (err) {
    console.error('图片纹理加载失败', err);
    dom.loading.querySelector('.loading__text').textContent = '展厅点灯失败，请刷新重试';
    return;
  }

  stage('点灯 6/6 · 展厅');
  try {
    buildDots();
    stage('点灯 6/6 · 画框与展签');
    buildGallery();
    stage('点灯 6/6 · 八槽');
    buildGameCells();
    stage('点灯 6/6 · 交互');
    bindCanvasPointer();
    bindGlobalInput();
    stage('点灯 6/6 · 镜头');
    updateCameraProjection();
    updateCamera(.016);
  } catch (err) {
    console.error(err);
    stage('内部错误：' + err.message + ' @ ' + String(err.stack || '').split('\n').slice(0, 2).join(' | '));
    return;
  }

  stage('布展完成');
  state.ready = true;
  dom.body.classList.remove('is-loading');
  dom.body.classList.add('is-ready');
  window.setTimeout(() => { dom.loading.setAttribute('aria-hidden', 'true'); }, 1100);

  window.requestAnimationFrame(tick);

  // 轻量调试／自动化测试接口（不影响正常参观）
  window.__qianfan = {
    state,
    enter: (i = 0) => enterGallery(i),
    openPhoto: (id) => {
      const idx = ALL_ITEMS.findIndex((it) => it.id === String(id).padStart(2, '0'));
      if (idx >= 0) openLightbox(idx);
    },
    projectPhoto: (id) => {
      const idx = ALL_ITEMS.findIndex((it) => it.id === String(id).padStart(2, '0'));
      if (idx < 0) return null;
      const v = itemViews.get(ALL_ITEMS[idx].id);
      const p = new THREE.Vector3();
      v.photo.getWorldPosition(p);
      p.project(camera);
      return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight };
    },
    openGame,
    closeGame,
    game,
    setActive,
    navigate
  };
  applyDemoFromQuery();
}

// 仅用于验收与截图：index.html?demo=gallery&station=4 / ?demo=photo&id=05 / ?demo=game&state=run
function applyDemoFromQuery() {
  const q = new URLSearchParams(window.location.search);
  const demo = q.get('demo');
  if (!demo) return;
  window.setTimeout(() => {
    try {
    const snapCamera = () => {
      state.angleCurrent = state.angleTarget;
      state.lookCurrent = 0;
      state.lookTarget = 0;
      updateCamera(.016);
    };
    if (demo === 'gallery') {
      const st = clamp(parseInt(q.get('station') || '0', 10) || 0, 0, TOTAL_CATEGORIES - 1);
      enterGallery(st);
      snapCamera();
      if (q.get('lit') === '1') {
        ALL_ITEMS.slice(0, st * 2 + 1).forEach((it) => markLit(it));
      }
    } else if (demo === 'photo') {
      const id = String(q.get('id') || '05').padStart(2, '0');
      const idx = ALL_ITEMS.findIndex((it) => it.id === id);
      if (idx >= 0) {
        enterGallery(ALL_ITEMS[idx].catIndex);
        snapCamera();
        openLightbox(idx);
      }
    } else if (demo === 'game') {
      enterGallery(0);
      snapCamera();
      openGame();
      const s = q.get('state') || 'free';
      if (s === 'hole') {
        game.freeHole = 2;
        paintFreeCells();
        updateFreeStatus();
      } else if (s === 'none') {
        setFreeMode('no');
        game.freeHole = 4;
        paintFreeCells();
        updateFreeStatus();
      } else if (s === 'run') {
        startChallenge();
        game.t = 11.8;
        game.holes = [1, 3, 6];
        game.water = [0, .62, 0, .46, 0, 0, .28, 0];
        game.plugged = 4;
        renderChallenge();
        setStatus('补上第三舱！水正在排退，其余舱仍干燥。');
      } else if (s === 'win') {
        startChallenge();
        game.t = 30;
        game.plugged = 17;
        game.water = [0, 0, .25, 0, 0, 0, 0, 0];
        game.holes = [];
        renderChallenge();
        endChallenge(true);
      } else if (s === 'lose') {
        startChallenge();
        game.t = 17.3;
        game.plugged = 6;
        game.water = [1, 1, 1, .82, 1, 1, .35, .1];
        game.holes = [3, 6];
        renderChallenge();
        endChallenge(false);
      }
    }
    } catch (err) {
      console.error(err);
      window.__qianfan.demoError = String(err && err.stack || err);
      const badge = document.querySelector('.brand__draft');
      if (badge) badge.textContent = '演示提示：' + (err && err.message || err);
    }
  }, 260);
}

boot();
