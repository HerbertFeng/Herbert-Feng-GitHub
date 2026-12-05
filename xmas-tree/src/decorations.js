import * as THREE from 'three';
import { TIERS, TREE_TOP, surfaceR } from './tree.js';
import { THEMES } from './themes.js';
import { mulberry32, damp } from './utils.js';
import { makeStripeTexture, makeWhiteTexture, makeGlowTexture, makePaperTexture } from './textures.js';

const WHITE_TEX = makeWhiteTexture();
const STRIPE_TEX = makeStripeTexture();
STRIPE_TEX.repeat.set(2, 1);

/* ------------------------------------------------------------------ */
/* Ornaments                                                           */
/* ------------------------------------------------------------------ */

function dropGeometry() {
  const pts = [
    [0, -1.8], [0.12, -1.55], [0.32, -1.15], [0.6, -0.7], [0.82, -0.25],
    [0.9, 0.15], [0.8, 0.55], [0.55, 0.85], [0.25, 1.0], [0, 1.02],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(pts);
  const g = new THREE.LatheGeometry(curve.getPoints(48), 40);
  g.computeVertexNormals();
  return g;
}

export function createOrnaments() {
  const group = new THREE.Group();
  const rng = mulberry32(2024);
  const sphereGeo = new THREE.SphereGeometry(1, 40, 28);
  const dropGeo = dropGeometry();
  const capGeo = new THREE.CylinderGeometry(0.26, 0.3, 0.32, 16);
  const loopGeo = new THREE.TorusGeometry(0.13, 0.035, 8, 16);
  const stringGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 4);
  const capMat = new THREE.MeshStandardMaterial({ color: '#c9a64a', metalness: 1, roughness: 0.3 });
  const stringMat = new THREE.MeshStandardMaterial({ color: '#d9c48a', metalness: 0.6, roughness: 0.5 });

  const items = [];
  let slot = 0;
  TIERS.forEach((t, ti) => {
    const count = Math.max(3, Math.round(t.R * 5.2));
    for (let k = 0; k < count; k++) {
      const a = ((k + 0.25 + rng() * 0.5) / count) * Math.PI * 2 + ti * 0.83;
      const rad = (0.115 + rng() * 0.07) * (0.72 + 0.28 * (t.R / 2.8));
      const isDrop = rng() < 0.22;
      const u = 0.06 + rng() * 0.26;
      const lower = 1 - u;
      const cy = t.baseY + u * t.h - lower * lower * 0.12 * (t.R / 2.4 + 0.3);
      const cr = t.R * (1 - u) + rad * (isDrop ? 0.7 : 0.55) + 0.04;
      const stringLen = 0.06 + rng() * 0.05;
      const topOffset = isDrop ? rad * 1.02 : rad;

      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * cr, cy + topOffset + stringLen, Math.sin(a) * cr);
      const body = new THREE.Group();
      body.position.y = -(topOffset + stringLen);
      pivot.add(body);

      const mat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: WHITE_TEX,
        metalness: 0.8,
        roughness: 0.15,
        clearcoat: 0.55,
        clearcoatRoughness: 0.12,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
      });
      const ball = new THREE.Mesh(isDrop ? dropGeo : sphereGeo, mat);
      ball.scale.setScalar(rad);
      ball.castShadow = true;
      body.add(ball);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.scale.setScalar(rad);
      cap.position.y = topOffset + rad * 0.08;
      body.add(cap);
      const loop = new THREE.Mesh(loopGeo, capMat);
      loop.scale.setScalar(rad);
      loop.position.y = topOffset + rad * 0.32;
      body.add(loop);
      const str = new THREE.Mesh(stringGeo, stringMat);
      str.scale.y = stringLen + 0.03;
      str.position.y = topOffset + stringLen / 2 + 0.01;
      body.add(str);

      group.add(pivot);
      const item = {
        type: 'ornament',
        pivot,
        body,
        mesh: ball,
        mat,
        slot: slot++,
        seed: rng(),
        hover: 0,
        hoverTarget: 0,
        bounce: 0,
        swing: { ax: 0, az: 0, vx: 0, vz: 0 },
        target: { color: new THREE.Color(), metal: 0.8, rough: 0.15 },
      };
      ball.userData.item = item;
      items.push(item);
    }
  });

  const tmp = new THREE.Color();

  function setTheme(name, instant = false) {
    const th = THEMES[name];
    for (const it of items) {
      const spec = th.ornaments[(it.slot * 7 + Math.floor(it.seed * 3)) % th.ornaments.length];
      it.target.color.set(spec.color);
      it.target.metal = spec.metal;
      it.target.rough = spec.rough;
      it.mat.map = spec.striped ? STRIPE_TEX : WHITE_TEX;
      if (instant) {
        it.mat.color.copy(it.target.color);
        it.mat.metalness = spec.metal;
        it.mat.roughness = spec.rough;
      }
      it.bounce = Math.max(it.bounce, instant ? 0 : 0.6 + it.seed * 0.2);
    }
  }

  function impulse(it, strength = 1) {
    const a = Math.random() * Math.PI * 2;
    it.swing.vx += Math.cos(a) * 2.4 * strength;
    it.swing.vz += Math.sin(a) * 2.4 * strength;
  }

  function update(dt, t, wind) {
    for (const it of items) {
      // colour/material transitions
      it.mat.color.lerp(it.target.color, 1 - Math.exp(-5 * dt));
      it.mat.metalness = damp(it.mat.metalness, it.target.metal, 5, dt);
      it.mat.roughness = damp(it.mat.roughness, it.target.rough, 5, dt);

      // pendulum swing (spring-damper) + light breeze
      const s = it.swing;
      const breeze = Math.sin(t * 1.3 + it.seed * 20) * 0.6 * wind;
      const k = 22, c = 1.6;
      s.vx += (-k * s.ax - c * s.vx + breeze) * dt;
      s.vz += (-k * s.az - c * s.vz + breeze * 0.6) * dt;
      s.ax += s.vx * dt;
      s.az += s.vz * dt;
      it.pivot.rotation.set(s.ax, 0, s.az);

      // hover + click bounce
      it.hover = damp(it.hover, it.hoverTarget, 12, dt);
      it.bounce = Math.max(0, it.bounce - dt);
      const b = it.bounce > 0 ? Math.sin((0.8 - it.bounce) * 22) * it.bounce * 0.35 : 0;
      const sc = 1 + it.hover * 0.12 + b;
      it.body.scale.set(sc, 1 + it.hover * 0.12 - b * 0.6, sc);
      tmp.copy(it.mat.color);
      it.mat.emissive.copy(tmp);
      it.mat.emissiveIntensity = it.hover * 0.55;
    }
  }

  return { group, items, setTheme, impulse, update };
}

/* ------------------------------------------------------------------ */
/* Garlands: tinsel + satin ribbon spirals                             */
/* ------------------------------------------------------------------ */

function smoothSurfaceR(y) {
  let s = 0, n = 0;
  for (let d = -0.4; d <= 0.4; d += 0.05) {
    s += surfaceR(y + d) || surfaceR(y);
    n++;
  }
  return Math.max(s / n, surfaceR(y) * 0.8);
}

function spiral({ turns, y0, y1, phase, offset, sag, samples = 500 }) {
  const pts = [];
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    const a = phase + u * turns * Math.PI * 2;
    const y = y0 + (y1 - y0) * u;
    const r = smoothSurfaceR(y) + offset;
    const dip = sag * Math.pow(Math.abs(Math.sin(a * 2.5)), 0.7);
    pts.push(new THREE.Vector3(Math.cos(a) * r, y - dip, Math.sin(a) * r));
  }
  return new THREE.CatmullRomCurve3(pts);
}

export function createGarlands() {
  const group = new THREE.Group();
  const rng = mulberry32(77);

  // --- tinsel: thin metallic core + thousands of fluttering strands ---
  const tinselCurve = spiral({ turns: 4.2, y0: 1.2, y1: 6.25, phase: 0.4, offset: 0.1, sag: 0.1 });
  const tinselMat = new THREE.MeshStandardMaterial({
    color: '#e8b941',
    metalness: 1,
    roughness: 0.22,
    side: THREE.DoubleSide,
    emissive: '#3a2a08',
    emissiveIntensity: 0.4,
  });
  const core = new THREE.Mesh(new THREE.TubeGeometry(tinselCurve, 900, 0.022, 6), tinselMat);
  group.add(core);
  const strandGeo = new THREE.PlaneGeometry(0.014, 0.11);
  const STRANDS = 5200;
  const strands = new THREE.InstancedMesh(strandGeo, tinselMat, STRANDS);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < STRANDS; i++) {
    tinselCurve.getPointAt(rng(), p);
    p.x += (rng() - 0.5) * 0.08;
    p.y += (rng() - 0.5) * 0.08;
    p.z += (rng() - 0.5) * 0.08;
    e.set(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2);
    q.setFromEuler(e);
    s.set(1, 0.6 + rng() * 0.8, 1);
    m.compose(p, q, s);
    strands.setMatrixAt(i, m);
  }
  group.add(strands);

  // --- satin ribbon: flat strip lying on the foliage ---
  const ribbonCurve = spiral({ turns: 3.4, y0: 1.05, y1: 6.0, phase: 2.6, offset: 0.12, sag: 0.06, samples: 400 });
  const SEG = 700, W = 0.075;
  const verts = [], uvs = [], idx = [];
  const tan = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG;
    ribbonCurve.getPointAt(u, p);
    ribbonCurve.getTangentAt(u, tan);
    out.set(p.x, 0, p.z).normalize();
    side.crossVectors(tan, out).normalize();
    const twist = Math.sin(u * 60) * 0.25;
    side.applyAxisAngle(tan, twist);
    verts.push(p.x + side.x * W, p.y + side.y * W, p.z + side.z * W, p.x - side.x * W, p.y - side.y * W, p.z - side.z * W);
    uvs.push(u * 160, 0, u * 160, 1);
    if (i < SEG) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rg.setIndex(idx);
  rg.computeVertexNormals();
  const ribbonStripe = makeStripeTexture('#d6102e', '#fbf6ef', 4);
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: '#9c0f22',
    map: WHITE_TEX,
    roughness: 0.38,
    metalness: 0.05,
    sheen: 1,
    sheenColor: new THREE.Color('#ffd0d8'),
    sheenRoughness: 0.4,
    side: THREE.DoubleSide,
  });
  const ribbon = new THREE.Mesh(rg, ribbonMat);
  ribbon.castShadow = true;
  group.add(ribbon);

  const tinselTarget = new THREE.Color('#e8b941');
  const ribbonTarget = new THREE.Color('#9c0f22');

  return {
    group,
    setTheme(name) {
      const th = THEMES[name];
      tinselTarget.set(th.tinsel);
      ribbonTarget.set(th.ribbon.color);
      ribbonMat.map = th.ribbon.striped ? ribbonStripe : WHITE_TEX;
      ribbonStripe.repeat.set(1, 1);
    },
    update(dt, t) {
      const k = 1 - Math.exp(-5 * dt);
      tinselMat.color.lerp(tinselTarget, k);
      ribbonMat.color.lerp(ribbonTarget, k);
      tinselMat.emissiveIntensity = 0.3 + 0.15 * Math.sin(t * 2.0);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Fairy lights                                                         */
/* ------------------------------------------------------------------ */

const MULTI = ['#ff3348', '#2fd06b', '#3d7bff', '#ffc531', '#ff4fd8', '#33e0ff'].map((c) => new THREE.Color(c));
const WARM = new THREE.Color('#ffb066');

export function createFairyLights() {
  const group = new THREE.Group();
  const rng = mulberry32(555);
  const N = 340;
  const bulbGeo = new THREE.SphereGeometry(0.034, 10, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, N);
  const data = [];
  const m = new THREE.Matrix4();
  const yMin = 1.0, yMax = TREE_TOP - 0.35;
  for (let i = 0; i < N; i++) {
    const tt = (i + 0.5) / N;
    const s = 1 - Math.sqrt(1 - tt); // denser near the wide bottom
    const y = yMin + (yMax - yMin) * s + (rng() - 0.5) * 0.12;
    const a = i * 2.39996 + rng() * 0.3;
    const r = surfaceR(y) * (0.9 + rng() * 0.12) + 0.02;
    m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r);
    bulbs.setMatrixAt(i, m);
    data.push({ phase: rng() * Math.PI * 2, speed: 0.6 + rng() * 1.6, multi: MULTI[i % MULTI.length], cur: new THREE.Color(0, 0, 0) });
  }
  bulbs.setColorAt(0, new THREE.Color());
  group.add(bulbs);

  // soft round halos around each bulb (additive points)
  const haloPos = new Float32Array(N * 3), haloCol = new Float32Array(N * 3);
  const tmpV = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    bulbs.getMatrixAt(i, m);
    tmpV.setFromMatrixPosition(m).toArray(haloPos, i * 3);
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  const haloColAttr = new THREE.BufferAttribute(haloCol, 3).setUsage(THREE.DynamicDrawUsage);
  haloGeo.setAttribute('color', haloColAttr);
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      uniform float uScale; varying vec3 vCol;
      void main() {
        vCol = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 0.3 * uScale / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 5.0) * (1.0 - d);
        if (a <= 0.0) discard;
        gl_FragColor = vec4(vCol * a * 0.32, 1.0);
      }`,
  });
  const halos = new THREE.Points(haloGeo, haloMat);
  halos.frustumCulled = false;
  group.add(halos);

  // warm point lights that make the foliage glow from within
  const lightSpots = [
    [0.0, 1.6, 1.6], [1.6, 2.2, -0.8], [-1.5, 2.6, -0.6],
    [0.6, 3.6, 1.0], [-0.8, 4.4, 0.6], [0.2, 5.4, 0.4],
  ];
  const pointLights = lightSpots.map(([x, y, z]) => {
    const l = new THREE.PointLight(WARM, 0, 6.5, 1.6);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  });

  let mode = 'warm';
  let level = 1; // smoothed overall brightness
  const target = new THREE.Color();

  function update(dt, t) {
    const k = 1 - Math.exp(-8 * dt);
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const d = data[i];
      if (mode === 'warm') {
        target.copy(WARM).multiplyScalar(2.0 + 0.3 * Math.sin(t * d.speed + d.phase));
      } else if (mode === 'multi') {
        target.copy(d.multi).multiplyScalar(2.0);
      } else if (mode === 'twinkle') {
        const w = Math.pow(0.5 + 0.5 * Math.sin(t * d.speed * 2.2 + d.phase), 3);
        target.copy(d.multi).lerp(WARM, 0.35).multiplyScalar(0.1 + 3.0 * w);
        sum += w;
      } else {
        target.setRGB(0.035, 0.03, 0.025);
      }
      d.cur.lerp(target, k);
      bulbs.setColorAt(i, d.cur);
      haloCol[i * 3] = d.cur.r;
      haloCol[i * 3 + 1] = d.cur.g;
      haloCol[i * 3 + 2] = d.cur.b;
    }
    bulbs.instanceColor.needsUpdate = true;
    haloColAttr.needsUpdate = true;

    const want = mode === 'off' ? 0 : mode === 'twinkle' ? 0.45 + (sum / N) * 0.9 : mode === 'multi' ? 0.85 : 1;
    level = damp(level, want, 4, dt);
    pointLights.forEach((l, i) => {
      l.intensity = level * 3.2 * (0.9 + 0.1 * Math.sin(t * 2 + i));
      if (mode === 'multi' || mode === 'twinkle') {
        l.color.lerp(MULTI[(i + Math.floor(t * 0.25)) % MULTI.length].clone().lerp(WARM, 0.5), k * 0.3);
      } else {
        l.color.lerp(WARM, k);
      }
    });
  }

  return {
    group,
    setMode(m2) {
      mode = m2;
    },
    setViewScale(v) {
      haloMat.uniforms.uScale.value = v;
    },
    get level() {
      return level;
    },
    update,
  };
}

/* ------------------------------------------------------------------ */
/* Star topper                                                          */
/* ------------------------------------------------------------------ */

export function createStar() {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.17 : 0.42;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.035,
    bevelSegments: 4,
  });
  geo.center();
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffd77a',
    emissive: '#ffb733',
    emissiveIntensity: 2.6,
    metalness: 0.7,
    roughness: 0.25,
  });
  const star = new THREE.Mesh(geo, mat);
  group.add(star);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(),
      color: new THREE.Color(1.6, 1.15, 0.55),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    })
  );
  glow.scale.setScalar(2.4);
  group.add(glow);

  const finial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.06, 0.45, 12),
    new THREE.MeshStandardMaterial({ color: '#c9a64a', metalness: 1, roughness: 0.3 })
  );
  finial.position.y = -0.5;
  group.add(finial);

  const light = new THREE.PointLight('#ffd27a', 4, 7, 1.6);
  group.add(light);

  group.position.y = TREE_TOP + 0.38;

  return {
    group,
    mesh: star,
    update(dt, t, lightLevel) {
      star.rotation.y = t * 0.5;
      const pulse = 0.9 + 0.1 * Math.sin(t * 2.2);
      mat.emissiveIntensity = (1.6 + 1.2 * Math.max(lightLevel, 0.35)) * pulse;
      glow.material.opacity = 0.55 + 0.45 * Math.max(lightLevel, 0.3) * pulse;
      glow.scale.setScalar(2.2 + 0.25 * Math.sin(t * 1.7));
      light.intensity = 2 + 3 * lightLevel;
    },
  };
}

/* ------------------------------------------------------------------ */
/* Gift boxes                                                           */
/* ------------------------------------------------------------------ */

const GIFT_STYLES = [
  { paper: '#b3132b', accent: '#f4d38a', kind: 'dots', ribbon: '#f2c45a' },
  { paper: '#14603e', accent: '#f6e8c8', kind: 'stripes', ribbon: '#c81d34' },
  { paper: '#1f3f8f', accent: '#dfe9ff', kind: 'stars', ribbon: '#e8edf5' },
  { paper: '#f2ead8', accent: '#c41e3a', kind: 'stripes', ribbon: '#1d6b44' },
  { paper: '#6b1f5b', accent: '#f0c8e0', kind: 'dots', ribbon: '#e9c062' },
  { paper: '#c99a2e', accent: '#7c1020', kind: 'plaid', ribbon: '#7c1020' },
  { paper: '#9c1b2e', accent: '#1c3a2a', kind: 'plaid', ribbon: '#f3eadb' },
  { paper: '#2a7f8f', accent: '#ffffff', kind: 'stars', ribbon: '#e33a4f' },
  { paper: '#e8e2f2', accent: '#3d5bbd', kind: 'dots', ribbon: '#3d5bbd' },
];

export const GIFT_MESSAGES = [
  { title: 'Warm Wishes', msg: 'May your days be merry, your cocoa hot, and your socks perfectly fuzzy.', from: '— the North Pole crew' },
  { title: 'Ho Ho Ho!', msg: 'You made the nice list this year. Keep shining like the star on top.', from: '— Santa' },
  { title: 'Let It Snow', msg: 'Here’s to quiet snowfall, crackling fires and the people who make home feel like home.', from: '— with love' },
  { title: 'Peace & Joy', msg: 'Wishing you a season filled with small wonders and big laughter.', from: '— the reindeer' },
  { title: 'Merry & Bright', msg: 'May every light on this tree stand for a happy memory in the year ahead.', from: '— your tree' },
  { title: 'Cozy Season', msg: 'Unwrap a little rest, a little magic and a lot of cookies.', from: '— the elves' },
  { title: 'Sparkle On', msg: 'The best gifts can’t be wrapped — but this card tried its best.', from: '— a snowflake' },
  { title: 'Happy Holidays', msg: 'Thank you for stopping by. Shake the tree for a little extra snow!', from: '— Evergreen Night' },
  { title: 'Season’s Greetings', msg: 'Wishing you twinkling nights and a bright, kind new year.', from: '— the snowman' },
];

export function createGifts(groundHeight) {
  const group = new THREE.Group();
  const rng = mulberry32(31337);
  const items = [];
  const placed = [];

  const specs = [];
  // small gifts tucked under the lowest branches, larger ones around the outside
  for (let i = 0; i < 3; i++) specs.push({ w: 0.42 + rng() * 0.14, d: 0.38 + rng() * 0.14, h: 0.26 + rng() * 0.1, rMin: 2.0, rMax: 2.6 });
  for (let i = 0; i < 6; i++) specs.push({ w: 0.5 + rng() * 0.32, d: 0.48 + rng() * 0.3, h: 0.38 + rng() * 0.36, rMin: 3.45, rMax: 4.5 });

  specs.forEach((sp, i) => {
    let x = 0, z = 0, ok = false;
    const footprint = Math.hypot(sp.w, sp.d) / 2;
    for (let tries = 0; tries < 400 && !ok; tries++) {
      // keep most presents on the camera-facing half so they read well
      const a = Math.PI / 2 + (rng() - 0.5) * Math.PI * (tries < 200 ? 1.5 : 2);
      const r = sp.rMin + rng() * (sp.rMax - sp.rMin);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
      ok = placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.f + footprint + 0.12);
    }
    placed.push({ x, z, f: footprint });

    const style = GIFT_STYLES[i % GIFT_STYLES.length];
    const paper = makePaperTexture(style.paper, style.accent, style.kind);
    paper.repeat.set(Math.max(1, sp.w * 1.6), Math.max(1, sp.h * 1.6));
    const paperMat = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.78, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0 });
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: style.ribbon,
      roughness: 0.32,
      metalness: 0.15,
      sheen: 0.6,
      sheenColor: new THREE.Color('#ffffff'),
      sheenRoughness: 0.5,
      emissive: '#ffffff',
      emissiveIntensity: 0,
    });

    const root = new THREE.Group();
    const inner = new THREE.Group(); // animated (bounce) part
    root.add(inner);
    const box = new THREE.Mesh(new THREE.BoxGeometry(sp.w, sp.h, sp.d), paperMat);
    box.position.y = sp.h / 2;
    box.castShadow = box.receiveShadow = true;
    inner.add(box);

    // lid lip
    const lid = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.03, 0.07, sp.d + 0.03), paperMat);
    lid.position.y = sp.h - 0.03;
    lid.castShadow = true;
    inner.add(lid);

    const rw = Math.min(sp.w, sp.d) * 0.16;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(sp.w + 0.045, sp.h + 0.012, rw), ribbonMat);
    r1.position.y = sp.h / 2 + 0.003;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(rw, sp.h + 0.012, sp.d + 0.045), ribbonMat);
    r2.position.y = sp.h / 2 + 0.003;
    inner.add(r1, r2);

    // bow: two squashed loops + knot + tails
    const bs = Math.min(sp.w, sp.d) * 0.55;
    const loopGeo = new THREE.TorusGeometry(0.16 * bs, 0.05 * bs, 10, 24);
    for (const sgn of [-1, 1]) {
      const loop = new THREE.Mesh(loopGeo, ribbonMat);
      loop.scale.set(1.15, 0.8, 0.55);
      loop.position.set(sgn * 0.15 * bs, sp.h + 0.1 * bs, 0);
      loop.rotation.set(0, 0, sgn * 0.45);
      loop.castShadow = true;
      inner.add(loop);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06 * bs, 0.01, 0.34 * bs), ribbonMat);
      tail.position.set(sgn * 0.07 * bs, sp.h + 0.012, 0.12 * bs);
      tail.rotation.y = sgn * 0.5;
      inner.add(tail);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.07 * bs, 12, 10), ribbonMat);
    knot.position.y = sp.h + 0.06 * bs;
    inner.add(knot);

    const gy = Math.min(groundHeight(x, z), groundHeight(x + sp.w / 2, z), groundHeight(x - sp.w / 2, z));
    root.position.set(x, gy - 0.015, z);
    root.rotation.y = rng() * Math.PI * 2;
    group.add(root);

    const item = {
      type: 'gift',
      root,
      inner,
      mats: [paperMat, ribbonMat],
      message: GIFT_MESSAGES[i % GIFT_MESSAGES.length],
      hover: 0,
      hoverTarget: 0,
      bounce: 0,
      seed: rng(),
    };
    inner.traverse((o) => {
      if (o.isMesh) o.userData.item = item;
    });
    items.push(item);
  });

  function update(dt) {
    for (const it of items) {
      it.hover = damp(it.hover, it.hoverTarget, 12, dt);
      it.bounce = Math.max(0, it.bounce - dt);
      const p = it.bounce > 0 ? 1 - it.bounce / 0.9 : 1; // 0 → 1 over the hop
      const hop = it.bounce > 0 ? Math.abs(Math.sin(p * Math.PI * 2)) * (1 - p) * 0.35 : 0;
      const squash = it.bounce > 0 ? Math.sin(p * Math.PI * 4) * (1 - p) * 0.12 : 0;
      it.inner.position.y = hop + it.hover * 0.04;
      it.inner.scale.set(1 + squash * 0.5 + it.hover * 0.04, 1 - squash + it.hover * 0.04, 1 + squash * 0.5 + it.hover * 0.04);
      it.inner.rotation.y = it.bounce > 0 ? Math.sin(p * Math.PI * 3) * (1 - p) * 0.25 : 0;
      for (const m of it.mats) m.emissiveIntensity = it.hover * 0.22;
    }
  }

  return { group, items, update };
}
