import * as THREE from 'three';
import { fbm, mulberry32 } from './utils.js';
import { makeNeedleTexture, makeBarkTexture } from './textures.js';

const TIER_COUNT = 8;

/** Tier layout: bottom radius R, height h, base y. */
export const TIERS = Array.from({ length: TIER_COUNT }, (_, i) => {
  const f = i / (TIER_COUNT - 1);
  return {
    baseY: 0.95 + f * 4.95,
    R: 0.42 + 2.38 * Math.pow(1 - f, 1.08),
    h: 1.75 - 0.72 * f,
    seed: i * 1.37 + 0.5,
  };
});

export const TREE_TOP = TIERS[TIER_COUNT - 1].baseY + TIERS[TIER_COUNT - 1].h;

/** Radius of the (un-displaced) foliage envelope at height y. */
export function surfaceR(y) {
  let r = 0;
  for (const t of TIERS) {
    if (y >= t.baseY && y <= t.baseY + t.h) r = Math.max(r, t.R * (1 - (y - t.baseY) / t.h));
  }
  return r;
}

function tierGeometry(t) {
  const g = new THREE.ConeGeometry(t.R, t.h, 80, 14, true);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const branches = Math.round(7 + t.R * 6);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const hn = Math.min(1, Math.max(0, (v.y + t.h / 2) / t.h)); // 0 bottom → 1 apex
    const a = Math.atan2(v.z, v.x);
    let w = 0.5 + 0.5 * Math.sin(a * branches + t.seed * 3.1);
    w = Math.pow(w, 1.6);
    const n = fbm(v.x * 1.6 + t.seed * 11, v.y * 1.6, v.z * 1.6, 3);
    const lower = Math.pow(1 - hn, 1.2);
    const rs = 1 + lower * (0.24 * w - 0.08) + (n - 0.5) * 0.38 * (1 - hn * 0.6);
    const droop = lower * lower * (0.24 * w + 0.08) * (t.R / 2.4 + 0.3);
    pos.setXYZ(i, v.x * rs, v.y - droop + (n - 0.5) * 0.1, v.z * rs);

    // fake occlusion: darker toward each tier's apex (shadowed by the tier above)
    let shade = 0.32 + 0.68 * Math.pow(1 - hn, 0.55);
    shade *= 0.78 + 0.45 * n;
    const tip = w * lower;
    colors[i * 3] = shade * (0.92 + 0.25 * tip);
    colors[i * 3 + 1] = shade * (1.0 + 0.18 * tip);
    colors[i * 3 + 2] = shade * 0.88;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.translate(0, t.baseY + t.h / 2, 0);
  return g;
}

export function createTree() {
  const group = new THREE.Group();
  group.name = 'tree';
  const rng = mulberry32(1234);
  const needle = makeNeedleTexture();
  needle.repeat.set(6, 2);

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: needle,
    bumpMap: needle,
    bumpScale: 2.5,
    roughness: 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
  });

  const occluders = [];
  for (const t of TIERS) {
    const mesh = new THREE.Mesh(tierGeometry(t), foliageMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    occluders.push(mesh);
  }

  // ---- branch tips: instanced sprigs poking out of each tier ----
  const tipGeo = new THREE.ConeGeometry(0.085, 0.48, 5, 1);
  tipGeo.translate(0, 0.24, 0);
  tipGeo.scale(1, 1, 0.55);
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: needle,
    bumpMap: needle,
    bumpScale: 2,
    roughness: 0.85,
  });
  const tipData = [];
  for (const t of TIERS) {
    for (const u of [0.02, 0.14, 0.27, 0.4, 0.54]) {
      const r = t.R * (1 - u);
      const count = Math.max(6, Math.floor((Math.PI * 2 * r) / 0.12));
      for (let k = 0; k < count; k++) {
        const a = ((k + rng() * 0.8) / count) * Math.PI * 2;
        const lower = 1 - u;
        const y = t.baseY + u * t.h - lower * lower * 0.12 * (t.R / 2.4 + 0.3);
        const dir = new THREE.Vector3(
          Math.cos(a) + (rng() - 0.5) * 0.3,
          -0.18 - 0.35 * lower * rng() + (rng() - 0.5) * 0.25,
          Math.sin(a) + (rng() - 0.5) * 0.3
        ).normalize();
        const s = (0.75 + rng() * 0.55) * (0.65 + 0.35 * (t.R / 2.8));
        tipData.push({ pos: new THREE.Vector3(Math.cos(a) * (r - 0.12), y, Math.sin(a) * (r - 0.12)), dir, s, u });
      }
    }
  }
  const tips = new THREE.InstancedMesh(tipGeo, tipMat, tipData.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const roll = new THREE.Quaternion();
  const col = new THREE.Color();
  tipData.forEach((d, i) => {
    q.setFromUnitVectors(up, d.dir);
    roll.setFromAxisAngle(up, Math.random() * Math.PI);
    q.multiply(roll);
    sc.setScalar(d.s);
    m.compose(d.pos, q, sc);
    tips.setMatrixAt(i, m);
    const l = 0.5 + rng() * 0.4 + (0.56 - d.u) * 0.3;
    col.setRGB(l * (0.92 + rng() * 0.12), l * (1.0 + rng() * 0.1), l * 0.85);
    tips.setColorAt(i, col);
  });
  tips.castShadow = true;
  tips.receiveShadow = true;
  tips.computeBoundingSphere();
  group.add(tips);
  occluders.push(tips);

  // ---- trunk with flared roots ----
  const bark = makeBarkTexture();
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 1.5, 28, 10);
  const tp = trunkGeo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < tp.count; i++) {
    v.fromBufferAttribute(tp, i);
    const yn = Math.min(1, Math.max(0, (v.y + 0.75) / 1.5));
    const a = Math.atan2(v.z, v.x);
    const flare = 1 + 0.55 * Math.pow(1 - yn, 4) * (0.6 + 0.4 * Math.sin(a * 5));
    const n = 1 + (fbm(v.x * 4, v.y * 4, v.z * 4, 3) - 0.5) * 0.12;
    tp.setXYZ(i, v.x * flare * n, v.y, v.z * flare * n);
  }
  trunkGeo.computeVertexNormals();
  trunkGeo.translate(0, 0.72, 0);
  const trunk = new THREE.Mesh(
    trunkGeo,
    new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 4, roughness: 0.95, color: 0xffffff })
  );
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);
  occluders.push(trunk);

  /** Random point on the outer foliage, used to emit shaken-loose snow. */
  function randomSurfacePoint(target) {
    const t = TIERS[Math.floor(Math.pow(Math.random(), 0.7) * TIERS.length)];
    const u = Math.random() * 0.5;
    const a = Math.random() * Math.PI * 2;
    const r = t.R * (1 - u) * (0.9 + Math.random() * 0.15);
    return target.set(Math.cos(a) * r, t.baseY + u * t.h, Math.sin(a) * r);
  }

  return { group, occluders, randomSurfacePoint };
}
