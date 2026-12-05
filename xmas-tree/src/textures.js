import * as THREE from 'three';
import { mulberry32 } from './utils.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

export function makeNeedleTexture() {
  const [c, ctx] = canvas(256, 256);
  const rng = mulberry32(7);
  ctx.fillStyle = '#24502a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3200; i++) {
    const x = rng() * 256, y = rng() * 256;
    const ang = Math.PI / 2 + (rng() - 0.5) * 1.6;
    const len = 5 + rng() * 11;
    const hue = 100 + rng() * 40, sat = 30 + rng() * 35, lig = 12 + rng() * 30;
    ctx.strokeStyle = `hsl(${hue},${sat}%,${lig}%)`;
    ctx.lineWidth = 0.8 + rng() * 1.2;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        if (x + ox < -20 || x + ox > 276 || y + oy < -20 || y + oy > 276) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
  }
  return toTexture(c);
}

export function makeBarkTexture() {
  const [c, ctx] = canvas(256, 512);
  const rng = mulberry32(21);
  ctx.fillStyle = '#4a2f1d';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 160; i++) {
    const x0 = rng() * 256;
    const dark = rng() < 0.65;
    ctx.strokeStyle = dark ? `rgba(20,10,4,${0.3 + rng() * 0.5})` : `rgba(140,96,62,${0.15 + rng() * 0.3})`;
    ctx.lineWidth = 1 + rng() * 4;
    const amp = 2 + rng() * 5, freq = 0.01 + rng() * 0.03, ph = rng() * 6;
    for (const ox of [-256, 0, 256]) {
      ctx.beginPath();
      for (let y = 0; y <= 512; y += 8) {
        const x = x0 + ox + Math.sin(y * freq * Math.PI * 2 / 8 + ph) * amp;
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(15,8,3,${0.4 + rng() * 0.4})`;
    ctx.lineWidth = 1 + rng() * 2;
    const x = rng() * 256, y = rng() * 512, w = 8 + rng() * 24;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + w / 2, y + (rng() - 0.5) * 6, x + w, y);
    ctx.stroke();
  }
  return toTexture(c, { repeat: [2, 1] });
}

export function makeSnowBumpTexture() {
  const [c, ctx] = canvas(256, 256);
  const rng = mulberry32(5);
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 180 + rng() * 75;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  ctx.filter = 'blur(1px)';
  ctx.drawImage(c, 0, 0);
  return toTexture(c, { srgb: false, repeat: [24, 24] });
}

export function makeStripeTexture(a = '#d10f2c', b = '#fbf7f0', stripes = 8) {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = a;
  const step = 256 / stripes;
  for (let i = -stripes; i < stripes * 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + step * 0.45, 0);
    ctx.lineTo(i * step + step * 0.45 + 256, 256);
    ctx.lineTo(i * step + 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(c);
}

export function makeWhiteTexture() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function makeGlowTexture() {
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

export function makePaperTexture(bg, fg, kind) {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = fg;
  ctx.strokeStyle = fg;
  if (kind === 'stripes') {
    for (let i = -8; i < 16; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + 12, 0);
      ctx.lineTo(i * 32 + 12 + 256, 256);
      ctx.lineTo(i * 32 + 256, 256);
      ctx.fill();
    }
  } else if (kind === 'dots') {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.beginPath();
        ctx.arc(x * 32 + (y % 2) * 16 + 8, y * 32 + 16, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (kind === 'stars') {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) star(ctx, x * 64 + (y % 2) * 32 + 16, y * 64 + 32, 11);
  } else if (kind === 'plaid') {
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(i * 64 + 10, 0, 22, 256);
      ctx.fillRect(0, i * 64 + 10, 256, 22);
    }
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 64 + 48, 0);
      ctx.lineTo(i * 64 + 48, 256);
      ctx.moveTo(0, i * 64 + 48);
      ctx.lineTo(256, i * 64 + 48);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  return toTexture(c);
}
