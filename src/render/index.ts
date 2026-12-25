/** Public surface of the renderer. Contract: src/shared/renderer.ts. Everything else in src/render is private. */
export { createRenderer } from './gfx/renderer';
import { codeOf } from '../data/presets';
import { decodeCustom, type CustomSpec } from '../shared/custom';
import { loadShared } from './gfx/files';
import { fetchPrints } from './gfx/mat';
import { loadPeople } from './gfx/people';
import { fetchPeople } from './people/load';
/** Fetches every file these fighters and a fight between them need, all at once. The share is of the bytes. */
export async function fetchAll(who: readonly number[], onShare: (v: number) => void): Promise<void> { const all = who.map((i) => decodeCustom(codeOf(i))).filter((s): s is CustomSpec => typeof s !== 'string'); await Promise.all([loadShared(), loadPeople(), fetchPrints(), fetchPeople(all, onShare)]); }
/** The haircuts and beards nobody on the list wears, for the creator. */
export const fetchRest = (): Promise<void> => fetchPeople(null);
