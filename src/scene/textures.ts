import * as THREE from 'three';
import type { CelestialBody } from '../data/bodies';

const BASE = `${import.meta.env.BASE_URL}textures/`;
const loader = new THREE.TextureLoader();

const cache = new Map<string, Promise<THREE.Texture>>();

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let anisotropy = 4;
export function setTextureAnisotropy(a: number) {
  anisotropy = a;
  cache.forEach((p) => {
    p.then((t) => {
      t.anisotropy = anisotropy;
      t.needsUpdate = true;
    }).catch(() => {});
  });
}

function proceduralTexture(hexColor: string): THREE.Texture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const rng = mulberry32(parseInt(hexColor.replace('#', ''), 16) || 42);
  for (let i = 0; i < 600; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    const r = 1 + rng() * 7;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.10)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function loadBodyTexture(file: string, srgb = true, fallbackColor = '#888888'): Promise<THREE.Texture> {
  const key = `${file}|${srgb ? 's' : 'l'}`;
  if (!cache.has(key)) {
    const p = new Promise<THREE.Texture>((resolve) => {
      loader.load(
        `${BASE}${file}`,
        (t) => {
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.ClampToEdgeWrapping;
          t.anisotropy = anisotropy;
          t.needsUpdate = true;
          resolve(t);
        },
        undefined,
        () => {
          console.warn(`Texture ${file} unavailable; using procedural surface.`);
          resolve(proceduralTexture(fallbackColor));
        },
      );
    });
    cache.set(key, p);
  }
  return cache.get(key)!;
}

export function makeRadialGlowTexture(inner: string, mid: string, outer: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Invert ocean specular map into a roughness map (oceans smooth/dark, land rough/bright). */
export function specularToRoughness(tex: THREE.Texture): THREE.Texture {
  const img = tex.image as HTMLImageElement | undefined;
  if (!img || !img.width) return tex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.filter = 'invert(1)';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function bodyScaleFor(b: CelestialBody): number {
  if (b.ringType === 'saturn') return b.sceneR * 2.3;
  if (b.ringType === 'uranus') return b.sceneR * 1.9;
  return b.sceneR;
}
