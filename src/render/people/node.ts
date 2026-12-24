/** The package without a browser, for tests and probes: shapes and bones, no pictures. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Kit, type Person } from '../../../vendor/mmanager-people/people.js';
import { BaseSkin, type Skin } from './body';
import { Fitter } from './fit';
import { Rack, type Part } from './garment';
export const PEOPLE = fileURLToPath(new URL('../../../vendor/mmanager-people/people/', import.meta.url));
const ASSETS = fileURLToPath(new URL('../../../public/assets/', import.meta.url)), file = (p: string): ArrayBuffer => { const b = readFileSync(ASSETS + p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
/** What bodies/shared.bin says about the skin everybody has. */
export function nodeSkin(): Skin { const raw = JSON.parse(readFileSync(`${ASSETS}bodies/bodies.json`, 'utf8')) as Skin['raw'], a = file('bodies/shared.bin'); let o = 0; const cut = (n: number): ArrayBuffer => a.slice(o, (o += n)); return { raw, index: new Uint16Array(cut(raw.tris * 6)), of: new Uint16Array(cut(raw.verts * 2)), uv: new Uint16Array(cut(raw.verts * 4)), bi: new Uint8Array(cut(raw.verts * 4)), bw: new Uint8Array(cut(raw.verts * 4)) }; }
let base: BaseSkin | undefined; export const nodeBase = (): BaseSkin => (base ??= new BaseSkin(new Uint16Array(file('bodies/skin.bin')), nodeSkin()));
let rack: Rack | undefined; export const nodeRack = (): Rack => (rack ??= ((): Rack => { const b = gunzipSync(readFileSync(`${ASSETS}creator/kit.hkz`)); return new Rack((JSON.parse(readFileSync(`${ASSETS}creator/creator.json`, 'utf8')) as { kit: { parts: Record<string, Part> } }).kit.parts, b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, nodeBase()); })());
const HERE = 'people-in-node:'; let kit: Promise<Kit> | undefined, fitter: Fitter | undefined;
export const nodeFitter = (): Fitter => (fitter ??= new Fitter(nodeBase()));
export function nodePeople(): Promise<Kit> {
  return (kit ??= (async () => {
    (globalThis as { self?: unknown }).self ??= globalThis; const real = globalThis.fetch;
    // his loader fetches by address; in Node those addresses are files
    globalThis.fetch = ((u: RequestInfo | URL, o?: RequestInit) => (typeof u === 'string' && u.startsWith(HERE) ? Promise.resolve(new Response(readFileSync(PEOPLE + u.slice(HERE.length)))) : real(u, o))) as typeof fetch;
    const k = await Kit.load(HERE), L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), blank = new THREE.Texture(); k.picture = async () => blank;
    k.loader = { loadAsync: async (u) => { const b = readFileSync(PEOPLE + u.slice(HERE.length)); return L.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, ''); } }; return k;
  })());
}
/** Somebody plain of this model with a few things changed, by the names in `looks.options`. */
export async function nodePerson(model: string, set: Record<string, unknown> = {}): Promise<Person> { const k = await nodePeople(), p = k.looks.plain(model); for (const o of k.looks.options(model)) if (o.id in set) k.looks.put(p, o, set[o.id]); return k.person(p); }
