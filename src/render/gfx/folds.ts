/**
 * Folds of loose cloth as one tile, half a metre square: long soft ridges that lean, split and run out. RG how the surface slopes,
 * B how high it stands, A a second, finer set for where cloth is bunched. Worked out once in the browser; nothing is downloaded.
 */
import * as THREE from 'three';

/** Metres across the tile. */
export const FOLD_TILE = 0.5;
let tile: THREE.DataTexture | null = null;
export function foldTexture(): THREE.DataTexture {
  if (tile) return tile; const S = 256, h = new Float32Array(S * S), fine = new Float32Array(S * S), d = new Uint8Array(S * S * 4), m = (a: number, n: number): number => ((a % n) + n) % n;
  const hash = (x: number, y: number, s: number): number => { let q = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974634777)) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  const noise = (u: number, v: number, nx: number, ny: number, s: number): number => { const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, e = a * a * (3 - 2 * a), f = b * b * (3 - 2 * b), c = (p: number, q: number): number => hash(m(p, nx), m(q, ny), s); return (c(i, j) * (1 - e) + c(i + 1, j) * e) * (1 - f) + (c(i, j + 1) * (1 - e) + c(i + 1, j + 1) * e) * f; };
  const ridge = (n: number, p: number): number => Math.pow(1 - Math.abs(2 * n - 1), p);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S, w = 0.16 * (noise(u, v, 3, 2, 1) - 0.5) + 0.05 * (noise(u, v, 7, 5, 2) - 0.5), o = y * S + x, lean = u + w + Math.sin(v * 6.2832) * 0.045, on = 0.25 + 1.1 * noise(u, v, 3, 3, 9); h[o] = on * (ridge(noise(lean, v, 6, 2, 3), 1.5) * 0.7 + ridge(noise(lean + 0.37, v, 11, 3, 4), 1.4) * 0.3); fine[o] = ridge(noise(u + w * 0.7, v, 17, 5, 5), 1.3); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = y * S + x, k = 0.0075 / ((2 * FOLD_TILE) / S), gx = (h[y * S + m(x + 1, S)] - h[y * S + m(x - 1, S)]) * k, gy = (h[m(y + 1, S) * S + x] - h[m(y - 1, S) * S + x]) * k, c = (q: number): number => Math.max(0, Math.min(255, Math.round(128 + q * 127))); d[o * 4] = c(gx); d[o * 4 + 1] = c(gy); d[o * 4 + 2] = Math.min(255, h[o] * 230); d[o * 4 + 3] = fine[o] * 255; }
  tile = new THREE.DataTexture(d, S, S); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.generateMipmaps = true; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter; tile.anisotropy = 4; tile.needsUpdate = true; return tile;
}
