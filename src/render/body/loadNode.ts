/** Node-side access to the baked bodies, for checks and offline tools. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ROSTER } from '../../data/roster';
import { decodeCustom, type CustomSpec } from '../../shared/custom';
import { Rig, type RawBodies } from './rig';
import { ShapeKit, type Shaped, type Skin } from './shape';
export const ASSETS = fileURLToPath(new URL('../../../public/assets/', import.meta.url));
let raw: RawBodies | undefined;
export const loadRaw = (): RawBodies => (raw ??= JSON.parse(readFileSync(`${ASSETS}bodies/bodies.json`, 'utf8')) as RawBodies);
export const nodeRig = (roster: number): Rig => { const r = loadRaw(), f = ROSTER[roster]; return new Rig(r, f.code ? nodeShape(f.code).body : r.bodies[f.id]); };
/** What bodies/shared.bin says about the mesh everybody has. */
export function nodeSkin(): Skin { const r = loadRaw(), b = readFileSync(`${ASSETS}bodies/shared.bin`), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length); let o = 0; const cut = (n: number): ArrayBuffer => a.slice(o, (o += n)); return { raw: r, index: new Uint16Array(cut(r.tris * 6)), of: new Uint16Array(cut(r.verts * 2)), uv: new Uint16Array(cut(r.verts * 4)), bi: new Uint8Array(cut(r.verts * 4)), bw: new Uint8Array(cut(r.verts * 4)) }; }
let kit: ShapeKit | undefined;
export const nodeKit = (): ShapeKit => (kit ??= ((): ShapeKit => { return new ShapeKit(JSON.parse(readFileSync(`${ASSETS}creator/shape.json`, 'utf8')), nodeGz('shape.hkz'), nodeSkin()); })());
/** One of the packed files of the creator. */
export const nodeGz = (p: string): ArrayBuffer => { const b = gunzipSync(readFileSync(`${ASSETS}creator/${p}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
/** The body of a fighter somebody made. */
export function nodeShape(c: string | CustomSpec): Shaped { const s = typeof c === 'string' ? decodeCustom(c) : c; if (typeof s === 'string') throw new Error(s); return nodeKit().build(s); }
import { ClipLibrary } from '../anim/clips';
export const nodeClips = (): ClipLibrary => new ClipLibrary(JSON.parse(readFileSync(`${ASSETS}motion/clips.json`, 'utf8')));
