/** What lies on the mat and is printed on the corner pads: painted beforehand by tools/assets/mat, see there. */
import * as THREE from 'three';
import { fetchAsset } from './download';

const NAMES = ['mat', 'wear', 'folds', 'posts'] as const;
export type Prints = Record<(typeof NAMES)[number], THREE.Texture>;
const get = (n: string): Promise<Uint8Array> => fetchAsset(`${import.meta.env.BASE_URL}assets/arena/${n}.avif`, `arena/${n}.avif`);
let files: Promise<Uint8Array[]> | undefined;
export function fetchPrints(): Promise<Uint8Array[]> { if (files) return files; const p = (files = Promise.all(NAMES.map(get))); p.catch(() => { if (files === p) files = undefined; }); return p; }
/** Unpacked anew for every arena: the picture is given back as soon as the card has it. `wide`: how many points the largest may have. */
export async function loadPrints(wide: number): Promise<Prints> {
  const got = await fetchPrints(), all = await Promise.all(NAMES.map(async (n, i) => {
    const size = n === 'mat' ? Math.min(4096, wide) : Math.min(2048, wide), blob = new Blob([got[i] as Uint8Array<ArrayBuffer>], { type: 'image/avif' }), full = n === 'mat' ? 4096 : 2048, o: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(size < full ? { resizeWidth: size, resizeQuality: 'high' } : {}) };
    const b = await createImageBitmap(blob, o), t = new THREE.Texture(b as unknown as HTMLImageElement); t.name = `print-${n}`; t.flipY = false; t.anisotropy = 8; if (n === 'mat' || n === 'posts') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { b.close(); t.onUpdate = null; }; return t;
  })); return Object.fromEntries(NAMES.map((n, i) => [n, all[i]])) as Prints;
}
