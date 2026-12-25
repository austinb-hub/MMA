/** Our own files under public/assets: what everybody shares, and the readers for them. download.ts fetches. */
import { ClipLibrary } from '../anim/clips';
import { fetchAsset } from './download';

const url = (p: string): string => `${import.meta.env.BASE_URL}assets/${p}`;
export interface Shared { clips: ClipLibrary }
export const bin = async (p: string): Promise<ArrayBuffer> => (await fetchAsset(url(p), p)).buffer as ArrayBuffer;
export const json = async <T>(p: string): Promise<T> => JSON.parse(new TextDecoder().decode(await fetchAsset(url(p), p))) as T;
let shared: Promise<Shared> | undefined;
export function loadShared(): Promise<Shared> {
  if (shared) return shared;
  const p = (shared = (async () => { return { clips: new ClipLibrary(await json<ConstructorParameters<typeof ClipLibrary>[0]>('motion/clips.json')) }; })());
  // A failed download must not be remembered, or trying again could never work.
  p.catch(() => { if (shared === p) shared = undefined; });
  return p;
}
