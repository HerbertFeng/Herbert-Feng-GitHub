import * as THREE from 'three';
import { damp, mulberry32 } from './utils.js';

const HALF = 14;
const HEIGHT = 15;
const MAX = 9000;

export const SNOW_PRESETS = {
  none: { density: 0, speed: 0.6, wind: 0, size: 1 },
  light: { density: 0.17, speed: 0.65, wind: 0.18, size: 1 },
  blizzard: { density: 1, speed: 2.8, wind: 2.4, size: 1.2 },
};

const flakeFrag = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.15, d) * vA;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), a);
  }`;

/** Ambient falling snow, animated on the GPU from accumulated offsets. */
export class Snowfall {
  constructor() {
    const rng = mulberry32(42);
    const pos = new Float32Array(MAX * 3), rnd = new Float32Array(MAX * 4);
    for (let i = 0; i < MAX; i++) {
      pos.set([(rng() * 2 - 1) * HALF, rng() * HEIGHT, (rng() * 2 - 1) * HALF], i * 3);
      rnd.set([rng(), rng(), rng(), 0.6 + rng() * 0.9], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
    this.uniforms = {
      uFall: { value: 0 },
      uWind: { value: 0 },
      uTime: { value: 0 },
      uDensity: { value: SNOW_PRESETS.light.density },
      uSize: { value: 1 },
      uPR: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aRand;
        uniform float uFall, uWind, uTime, uDensity, uSize, uPR;
        varying float vA;
        const float HALF = ${HALF.toFixed(1)};
        const float H = ${HEIGHT.toFixed(1)};
        void main() {
          float spd = mix(0.6, 1.4, aRand.x);
          vec3 p = position;
          p.y = mod(p.y - uFall * spd, H);
          float ph = aRand.y * 6.2831;
          p.x = mod(p.x + uWind * spd + sin(uTime * 0.7 * spd + ph) * 0.35 + HALF, 2.0 * HALF) - HALF;
          p.z += cos(uTime * 0.55 * spd + ph) * 0.35;
          vA = step(aRand.z, uDensity) * smoothstep(0.0, 0.4, p.y) * smoothstep(H, H - 2.0, p.y);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vA > 0.0 ? uSize * aRand.w * uPR * (26.0 / -mv.z) : 0.0;
        }`,
      fragmentShader: flakeFrag,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.target = { ...SNOW_PRESETS.light };
    this.current = { ...SNOW_PRESETS.light };
  }

  setPreset(name) {
    this.target = { ...SNOW_PRESETS[name] };
  }

  update(dt, t, pr) {
    const c = this.current, tg = this.target;
    c.density = damp(c.density, tg.density, 2.5, dt);
    c.speed = damp(c.speed, tg.speed, 2.0, dt);
    c.wind = damp(c.wind, tg.wind, 1.5, dt);
    c.size = damp(c.size, tg.size, 2.0, dt);
    const u = this.uniforms;
    u.uFall.value += dt * c.speed;
    u.uWind.value += dt * c.wind;
    u.uTime.value = t;
    u.uDensity.value = c.density;
    u.uSize.value = c.size;
    u.uPR.value = pr;
    this.points.visible = c.density > 0.002;
  }
}

/** Snow shaken loose from the branches: CPU particles with gravity that settle on the ground. */
export class SnowBurst {
  constructor(groundHeight) {
    this.N = 2400;
    this.groundHeight = groundHeight;
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N);
    this.alpha = new Float32Array(this.N);
    this.size = new Float32Array(this.N);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aAlpha', this.alphaAttr);
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.uniforms = { uPR: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute float aAlpha; attribute float aSize; uniform float uPR; varying float vA;
        void main() {
          vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha > 0.0 ? aSize * uPR * (30.0 / -mv.z) : 0.0;
        }`,
      fragmentShader: flakeFrag,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.active = 0;
  }

  emit(count, sampler) {
    const v = new THREE.Vector3();
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.N;
      sampler(v);
      this.pos.set([v.x, v.y, v.z], i * 3);
      const out = new THREE.Vector2(v.x, v.z).normalize();
      const s = 0.4 + Math.random() * 1.4;
      this.vel.set([out.x * s + (Math.random() - 0.5) * 0.6, Math.random() * 1.2, out.y * s + (Math.random() - 0.5) * 0.6], i * 3);
      this.life[i] = 4 + Math.random() * 3;
      this.size[i] = 0.7 + Math.random() * 1.1;
      this.alpha[i] = 1;
    }
    this.points.geometry.attributes.aSize.needsUpdate = true;
    this.active = this.N;
  }

  update(dt, pr) {
    this.uniforms.uPR.value = pr;
    if (!this.active) return;
    let alive = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = i * 3;
      const gy = this.groundHeight(this.pos[k], this.pos[k + 2]) + 0.02;
      if (this.pos[k + 1] > gy) {
        this.vel[k + 1] -= 3.2 * dt; // gentle gravity (flakes are light)
        const drag = Math.exp(-1.6 * dt);
        this.vel[k] *= drag;
        this.vel[k + 1] = Math.max(this.vel[k + 1] * drag, -2.2);
        this.vel[k + 2] *= drag;
        this.pos[k] += this.vel[k] * dt + Math.sin(this.life[i] * 3 + i) * 0.004;
        this.pos[k + 1] += this.vel[k + 1] * dt;
        this.pos[k + 2] += this.vel[k + 2] * dt;
      } else {
        this.pos[k + 1] = gy;
      }
      this.alpha[i] = Math.min(1, this.life[i] / 1.5);
      if (this.life[i] <= 0) this.alpha[i] = 0;
      else alive++;
    }
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    if (!alive) this.active = 0;
  }
}
