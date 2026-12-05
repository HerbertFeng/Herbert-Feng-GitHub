import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createTree } from './tree.js';
import { createSky, createGround, createEnvMap, groundHeight, MOONLIGHT_DIR, SKY } from './environment.js';
import { createOrnaments, createGarlands, createFairyLights, createStar, createGifts } from './decorations.js';
import { Snowfall, SnowBurst } from './snow.js';
import { Sfx } from './audio.js';
import { THEMES, THEME_ORDER } from './themes.js';

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(SKY.horizon, 0.03);
scene.environment = createEnvMap(renderer);
scene.environmentIntensity = 0.75;

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(0.7, 4.0, 14.2);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 3.0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 4;
controls.maxDistance = 20;
controls.minPolarAngle = 0.2;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.autoRotateSpeed = 0.7;
controls.screenSpacePanning = true;
controls.update();

/* ---------------- lights ---------------- */
scene.add(new THREE.HemisphereLight('#3a4a85', '#1a1a2a', 0.55));
const moon = new THREE.DirectionalLight('#a9bfff', 1.6);
moon.position.copy(MOONLIGHT_DIR).multiplyScalar(25);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 9, bottom: -5, near: 5, far: 50 });
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.03;
scene.add(moon);

/* ---------------- world ---------------- */
const sky = createSky();
scene.add(sky.group);
const ground = createGround();
scene.add(ground.group);

const treeRoot = new THREE.Group(); // everything that sways when the tree is shaken
scene.add(treeRoot);
const tree = createTree();
treeRoot.add(tree.group);
const ornaments = createOrnaments();
treeRoot.add(ornaments.group);
const garlands = createGarlands();
treeRoot.add(garlands.group);
const fairy = createFairyLights();
treeRoot.add(fairy.group);
const star = createStar();
treeRoot.add(star.group);
const gifts = createGifts(groundHeight);
scene.add(gifts.group);

const snow = new Snowfall();
scene.add(snow.points);
const burst = new SnowBurst(groundHeight);
scene.add(burst.points);

/* ---------------- post-processing ---------------- */
const composer = new EffectComposer(
  renderer,
  new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 })
);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.75, 0.55, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------------- state ---------------- */
const sfx = new Sfx();
let themeIndex = 0;
ornaments.setTheme(THEME_ORDER[0], true);
garlands.setTheme(THEME_ORDER[0]);
let shakeT = -1;
let wind = 0.3;

/* ---------------- interaction ---------------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hitTargets = [
  ...tree.occluders,
  ...ornaments.items.map((o) => o.mesh),
  ...gifts.items.flatMap((g) => g.inner.children.filter((c) => c.isMesh)),
];
let hovered = null;
let pointerDirty = false;
let pointerInside = false;
let downPos = null;

function pick() {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(hitTargets, false);
  return hits.length ? hits[0].object.userData.item || null : null;
}

function setHovered(item) {
  if (hovered === item) return;
  if (hovered) hovered.hoverTarget = 0;
  hovered = item;
  if (hovered) hovered.hoverTarget = 1;
  document.body.classList.toggle('hovering', !!hovered);
}

canvas.addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  pointerDirty = true;
  pointerInside = true;
});
canvas.addEventListener('pointerleave', () => {
  pointerInside = false;
  setHovered(null);
});
canvas.addEventListener('pointerdown', (e) => {
  downPos = [e.clientX, e.clientY];
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
});
canvas.addEventListener('pointerup', (e) => {
  if (!downPos || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
  downPos = null;
  if (moved > 6) return;
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const item = pick();
  if (!item) return;
  if (item.type === 'ornament') {
    item.bounce = 0.8;
    ornaments.impulse(item, 1.2);
    sfx.chime(item.seed);
  } else if (item.type === 'gift') {
    item.bounce = 0.9;
    sfx.giftOpen();
    setTimeout(() => openCard(item.message), 380);
  }
});

/* ---------------- gift card ---------------- */
const backdrop = document.getElementById('card-backdrop');
function openCard(m) {
  document.getElementById('card-title').textContent = m.title;
  document.getElementById('card-msg').textContent = m.msg;
  document.getElementById('card-from').textContent = m.from;
  backdrop.hidden = false;
  document.getElementById('card-close').focus();
}
function closeCard() {
  backdrop.hidden = true;
}
document.getElementById('card-close').addEventListener('click', closeCard);
backdrop.addEventListener('click', (e) => {
  if (e.target === backdrop) closeCard();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !backdrop.hidden) closeCard();
});

/* ---------------- control panel ---------------- */
const panel = document.getElementById('panel');
const toggle = document.getElementById('panel-toggle');
function setPanel(open) {
  panel.classList.toggle('collapsed', !open);
  toggle.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('panel-open', open);
}
toggle.addEventListener('click', () => setPanel(panel.classList.contains('collapsed')));
setPanel(window.innerWidth > 560);

document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    seg.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-checked', String(b === btn));
    });
    const v = btn.dataset.value;
    if (seg.dataset.group === 'lights') fairy.setMode(v);
    if (seg.dataset.group === 'snow') {
      snow.setPreset(v);
      wind = v === 'blizzard' ? 1.6 : v === 'light' ? 0.3 : 0.1;
    }
  });
});

const themeBtn = document.getElementById('theme-btn');
function renderTheme() {
  const th = THEMES[THEME_ORDER[themeIndex]];
  document.getElementById('theme-name').textContent = th.name;
  const sw = document.getElementById('theme-swatches');
  const uniq = [];
  th.ornaments.forEach((o) => {
    const key = o.color + (o.striped ? 's' : '');
    if (!uniq.some((u) => u.key === key)) uniq.push({ key, ...o });
  });
  sw.innerHTML = '';
  uniq.slice(0, 4).forEach((o) => {
    const i = document.createElement('i');
    i.style.background = o.striped ? 'repeating-linear-gradient(45deg,#d6102e 0 3px,#fbf6ef 3px 6px)' : o.color;
    sw.appendChild(i);
  });
}
renderTheme();
themeBtn.addEventListener('click', () => {
  themeIndex = (themeIndex + 1) % THEME_ORDER.length;
  ornaments.setTheme(THEME_ORDER[themeIndex]);
  garlands.setTheme(THEME_ORDER[themeIndex]);
  renderTheme();
  themeBtn.classList.remove('spin');
  void themeBtn.offsetWidth;
  themeBtn.classList.add('spin');
  sfx.chime(0.7);
});

document.getElementById('auto-rotate').addEventListener('change', (e) => {
  controls.autoRotate = e.target.checked;
});
document.getElementById('sound').addEventListener('change', (e) => {
  sfx.setEnabled(e.target.checked);
  if (e.target.checked) sfx.chime(0.3);
});

const shakeBtn = document.getElementById('shake-btn');
shakeBtn.addEventListener('click', () => {
  shakeT = 0;
  ornaments.items.forEach((o) => ornaments.impulse(o, 0.8 + Math.random() * 0.8));
  burst.emit(1400, tree.randomSurfacePoint);
  sfx.jingle();
  shakeBtn.classList.remove('shaking');
  void shakeBtn.offsetWidth;
  shakeBtn.classList.add('shaking');
});

/* ---------------- resize ---------------- */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  // pull back a little on portrait screens so the whole tree fits
  camera.fov = w / h < 0.8 ? 58 : 42;
  camera.updateProjectionMatrix();
  fairy.setViewScale((h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  bloom.setSize(w, h);
}
window.addEventListener('resize', onResize);
onResize();

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
const panLimit = new THREE.Vector3();

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const pr = renderer.getPixelRatio();

  // keep the pan target near the tree
  const tg = controls.target;
  panLimit.set(tg.x, 0, tg.z);
  if (panLimit.length() > 4) {
    panLimit.setLength(4);
    tg.x = panLimit.x;
    tg.z = panLimit.z;
  }
  tg.y = THREE.MathUtils.clamp(tg.y, 0.8, 6.5);
  controls.update();

  if (pointerDirty && pointerInside && !downPos) {
    pointerDirty = false;
    setHovered(pick());
  }

  // shake: damped wobble pivoting at the trunk base
  if (shakeT >= 0) {
    shakeT += dt;
    const decay = Math.exp(-shakeT * 2.4);
    treeRoot.rotation.z = Math.sin(shakeT * 15) * 0.035 * decay;
    treeRoot.rotation.x = Math.sin(shakeT * 11 + 1.3) * 0.022 * decay;
    if (shakeT < 0.6) burst.emit(Math.round(500 * dt), tree.randomSurfacePoint);
    if (shakeT > 3) {
      shakeT = -1;
      treeRoot.rotation.set(0, 0, 0);
    }
  }

  ornaments.update(dt, t, wind);
  garlands.update(dt, t);
  fairy.update(dt, t);
  star.update(dt, t, fairy.level);
  gifts.update(dt);
  snow.update(dt, t, pr);
  burst.update(dt, pr);
  sky.update(t, pr);
  ground.update(t, pr);

  composer.render();
  requestAnimationFrame(frame);
}

requestAnimationFrame(() => {
  frame();
  document.getElementById('loader').classList.add('done');
});

// handy for debugging / automated checks
window.__xmas = { scene, camera, controls, renderer, ornaments, gifts, fairy, snow };
