import * as THREE from 'three';
import { fbm, smoothstep, mulberry32 } from './utils.js';
import { makeSnowBumpTexture } from './textures.js';

export const MOON_DIR = new THREE.Vector3(-0.27, 0.21, -0.94).normalize();
// the visible moon sits low in the sky; moonlight comes from slightly higher to avoid grazing glints
export const MOONLIGHT_DIR = new THREE.Vector3(-0.38, 0.62, -0.69).normalize();
export const GROUND_RADIUS = 13;

export const SKY = {
  top: new THREE.Color('#03061a'),
  mid: new THREE.Color('#0d1638'),
  horizon: new THREE.Color('#2a2c55'),
  glow: new THREE.Color('#7a4a6a'),
};

export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const far = smoothstep(4.6, 9, r);
  let h = (fbm(x * 0.18 + 10, 0, z * 0.18, 4) - 0.5) * 0.9 * far;
  h += (fbm(x * 1.3, 3, z * 1.3, 2) - 0.5) * 0.035;
  h += 0.12 * Math.exp((-r * r) / 1.2); // snow mound at the trunk
  const e = smoothstep(10.5, GROUND_RADIUS, r);
  h -= e * e * 1.4;
  return h;
}

export function createSky() {
  const group = new THREE.Group();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: SKY.top },
      uMid: { value: SKY.mid },
      uHorizon: { value: SKY.horizon },
      uGlow: { value: SKY.glow },
      uMoonDir: { value: MOON_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uHorizon, uGlow, uMoonDir;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.18, 0.85, h));
        vec2 hz = normalize(d.xz + 1e-5);
        vec2 mz = normalize(uMoonDir.xz);
        float g = pow(max(dot(hz, -mz), 0.0), 2.0) * exp(-max(h, 0.0) * 7.0);
        col += uGlow * g * 0.55;
        col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.08, h));
        float md = dot(d, uMoonDir);
        float halo = pow(max(md, 0.0), 900.0) * 0.45 + pow(max(md, 0.0), 160.0) * 0.1;
        col += vec3(0.62, 0.72, 1.0) * halo;
        float disc = smoothstep(0.99955, 0.9997, md);
        float mott = 0.85 + 0.15 * hash(floor(d * 900.0));
        col = mix(col, vec3(1.15, 1.13, 1.05) * mott, disc);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 48, 24), skyMat);
  sky.renderOrder = -2;
  sky.frustumCulled = false;
  group.add(sky);

  // stars
  const rng = mulberry32(99);
  const N = 1400;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = 0.06 + Math.pow(rng(), 0.8) * 0.94;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * 85, y * 85, Math.sin(a) * r * 85], i * 3);
    size[i] = 0.8 + Math.pow(rng(), 6) * 2.6;
    phase[i] = rng();
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  sg.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aPhase;
      uniform float uTime, uPR;
      varying float vA;
      void main() {
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
        vA = (0.55 + 0.45 * sin(uTime * (0.8 + aPhase * 2.2) + aPhase * 40.0)) * smoothstep(0.0, 18.0, position.y);
        gl_PointSize = aSize * uPR;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * 1.3, a * vA);
      }`,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  group.add(stars);

  return {
    group,
    update(t, pr) {
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uPR.value = pr;
    },
  };
}

export function createGround() {
  const group = new THREE.Group();
  const geo = new THREE.RingGeometry(0.001, GROUND_RADIUS, 160, 70);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, groundHeight(x, z));
  }
  geo.computeVertexNormals();
  const bump = makeSnowBumpTexture();
  const mat = new THREE.MeshStandardMaterial({
    color: '#e9eefb',
    roughness: 0.92,
    metalness: 0,
    bumpMap: bump,
    bumpScale: 0.6,
  });
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  group.add(ground);

  // glittering snow crystals
  const rng = mulberry32(3);
  const N = 1800;
  const pos = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = 0.6 + Math.sqrt(rng()) * 10.5;
    const a = rng() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos.set([x, groundHeight(x, z) + 0.015, z], i * 3);
    ph[i] = rng();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const sparkleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aPhase; uniform float uTime, uPR; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float s = sin(uTime * (0.6 + aPhase * 1.7) + aPhase * 63.0);
        vA = pow(max(s, 0.0), 14.0);
        gl_PointSize = (3.0 * uPR) * (6.0 / -mv.z) + 1.0;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float cross = max(1.0 - abs(c.x) * 14.0, 0.0) * (1.0 - abs(c.y) * 2.0) + max(1.0 - abs(c.y) * 14.0, 0.0) * (1.0 - abs(c.x) * 2.0);
        float core = smoothstep(0.25, 0.0, length(c));
        gl_FragColor = vec4(vec3(1.4, 1.5, 1.8) * vA, (core + cross) * vA);
      }`,
  });
  const sparkles = new THREE.Points(g, sparkleMat);
  group.add(sparkles);

  return {
    group,
    ground,
    update(t, pr) {
      sparkleMat.uniforms.uTime.value = t;
      sparkleMat.uniforms.uPR.value = pr;
    },
  };
}

/** Builds a dim night environment map with a few warm "bokeh" lights for metallic reflections. */
export function createEnvMap(renderer) {
  const envScene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const cols = [];
  const pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    c.copy(SKY.horizon).lerp(SKY.top, Math.max(0, y)).multiplyScalar(1.6);
    if (y < 0) c.set('#8f98b8').multiplyScalar(0.35 + 0.2 * (1 + y));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const rng = mulberry32(17);
  for (let i = 0; i < 26; i++) {
    const warm = rng() < 0.75;
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.25 + rng() * 0.35, 12, 8),
      new THREE.MeshBasicMaterial({ color: warm ? new THREE.Color(4, 2.6, 1.2) : new THREE.Color(1.6, 2.0, 3.2) })
    );
    const a = rng() * Math.PI * 2, y = (rng() - 0.3) * 6;
    m.position.set(Math.cos(a) * 8, y, Math.sin(a) * 8);
    envScene.add(m);
  }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5.5) }));
  moon.position.copy(MOON_DIR).multiplyScalar(9);
  envScene.add(moon);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.02);
  pmrem.dispose();
  return rt.texture;
}
