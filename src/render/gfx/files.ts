/** Our own files under public/assets: what everybody shares, and the readers for them. download.ts fetches. */
import * as THREE from 'three';
import { ClipLibrary } from '../anim/clips';
import { fetchAsset } from './download';

const url = (p: string): string => `${import.meta.env.BASE_URL}assets/${p}`;
export interface Shared { clips: ClipLibrary; detail: THREE.Texture }
export const bin = async (p: string): Promise<ArrayBuffer> => (await fetchAsset(url(p), p)).buffer as ArrayBuffer;
export const json = async <T>(p: string): Promise<T> => JSON.parse(new TextDecoder().decode(await fetchAsset(url(p), p))) as T;
let shared: Promise<Shared> | undefined;
export async function texture(p: string, srgb: boolean, repeat = false): Promise<THREE.Texture> {
  // ImageBitmap decodes off the main thread
  const blob = new Blob([(await fetchAsset(url(p), p)) as BlobPart], { type: 'image/webp' });
  // Older Firefox and Safari know createImageBitmap but not its options; there the picture is taken as the browser gives it.
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).catch(() => createImageBitmap(blob)), t = new THREE.Texture(img);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
export function loadShared(): Promise<Shared> {
  if (shared) return shared;
  const p = (shared = (async () => { const [clips, detail] = await Promise.all([json<ConstructorParameters<typeof ClipLibrary>[0]>('motion/clips.json'), texture('skin/detail_n.webp', false, true)]); return { clips: new ClipLibrary(clips), detail }; })());
  // A failed download must not be remembered, or trying again could never work.
  p.catch(() => { if (shared === p) shared = undefined; });
  return p;
}
