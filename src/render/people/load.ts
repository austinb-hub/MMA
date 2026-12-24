/**
 * Fetches people: the package's files when somebody needs them, each once, and everything of ours that goes with them. One person at a time; nobody else has to be built again for it.
 * The folder vendor/mmanager-people is served as it is under /people (vite.config.ts); a new version of it replaces the folder (docs/PEOPLE.md).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Kit } from '../../../vendor/mmanager-people/people.js';
import { decodeCustom, type CustomSpec } from '../../shared/custom';
import { codeOf } from '../../data/presets';
import type { Person as Crew } from '../../data/crew';
import { bin, json, texture } from '../gfx/files';
import { fetchAsset } from '../gfx/download';
import { gunzip } from '../gfx/unpack';
import { BaseSkin, type Skin } from './body';
import { buildCrew, buildFighter } from './build';
import { Fitter } from './fit';
import { Rack, dress, type Part } from './garment';
import type { PersonAssets } from './mesh';

export const PEOPLE = `${import.meta.env.BASE_URL}people/`;
/** What everybody is made with. */
export interface Studio { kit: Kit; fitter: Fitter; rack: Rack; ink: THREE.Texture; /** our baked anatomy */ relief: THREE.Texture }
/** The package's own loader, over our line: counted for the loading bar and tried again when it breaks off (gfx/download.ts). What it asks for afterwards comes out of the browser's cache. */
async function openKit(): Promise<Kit> {
  const get = (f: string): Promise<Uint8Array> => fetchAsset(PEOPLE + f, 'people/' + f); await Promise.all(['people.json', 'shaders.json', 'pictures.json'].map(get)); const k = await Kit.load(PEOPLE), g = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), picture = k.picture.bind(k), cut = k.cut.bind(k);
  k.loader = { loadAsync: async (u) => { const b = await fetchAsset(u, 'people/' + u.slice(PEOPLE.length)); return g.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, ''); } };
  const had = new Set<string>(), first = async (f: string): Promise<void> => { if (!had.has(f)) { await get(f); had.add(f); } };
  k.picture = async (n, repeat) => { await first(n + '.avif'); return picture(n, repeat); }; k.cut = async (n) => { await first(n + '.hair'); return cut(n); }; return k;
}
let open: Promise<Studio> | null = null;
export function loadStudio(): Promise<Studio> {
  if (open) return open;
  const p = (open = (async () => {
    const [kit, raw, shared, points, parts, cloth, ink, relief] = await Promise.all([openKit(), json<Skin['raw']>('bodies/bodies.json'), bin('bodies/shared.bin'), bin('bodies/skin.bin'), json<{ kit: { parts: Record<string, Part> } }>('creator/creator.json'), bin('creator/kit.hkz').then((b) => gunzip(new Uint8Array(b))), texture('creator/ink.webp', false), texture('creator/skin_n.webp', false)]);
    let o = 0; const cut = (n: number): ArrayBuffer => shared.slice(o, (o += n)), S: Skin = { raw, index: new Uint16Array(cut(raw.tris * 6)), of: new Uint16Array(cut(raw.verts * 2)), uv: new Uint16Array(cut(raw.verts * 4)), bi: new Uint8Array(cut(raw.verts * 4)), bw: new Uint8Array(cut(raw.verts * 4)) }, base = new BaseSkin(new Uint16Array(points), S);
    for (const t of [ink, relief]) { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; } return { kit, fitter: new Fitter(base), rack: new Rack(parts.kit.parts, cloth, base), ink, relief };
  })()); p.catch(() => { if (open === p) open = null; }); return p;
}
/** A fighter from his settings. Every call builds one: he belongs to whoever asked and is given back with him. */
export async function makeFighter(s: CustomSpec, id: string): Promise<PersonAssets> { const b = await loadStudio(), { person, fit } = await buildFighter(b.kit, b.fitter, s), d = dress(b.rack, fit, s); return { id, rig: fit.rig, points: b.fitter.base.np, person, fit, kit: d.kit, under: d.under, ours: b.fitter.weld, kitMap: null, shorts: d.shorts, spec: s }; }
export async function loadOwn(code: string): Promise<PersonAssets> { const s = decodeCustom(code); if (typeof s === 'string') throw new Error(s); return makeFighter(s, code); }
/** Anybody who stands in ROSTER. */ export const loadMan = (i: number): Promise<PersonAssets> => loadOwn(codeOf(i));
/** Referee and corner teams. `team`: colour of the shirt of those who wear their corner's. */
export async function loadPerson(id: string, who: Crew, team?: number): Promise<PersonAssets> {
  const b = await loadStudio(), L = b.kit.looks, d = L.plain(who.model); for (const o of L.options(who.model)) { if (o.id in who.look) L.put(d, o, who.look[o.id]); if (o.id === 'shirt' && who.look.shirt === undefined && team !== undefined) L.put(d, o, team.toString(16).padStart(6, '0')); }
  const { person, fit } = await buildCrew(b.kit, b.fitter, d, who.height); return { id, rig: fit.rig, points: b.fitter.base.np, person, fit, kit: null, under: null, ours: b.fitter.weld, kitMap: null, shorts: [0, 0, 0], who, team };
}
