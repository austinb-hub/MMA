/** Node-side access to the baked bodies, for checks and offline tools. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { REFEREE_MAN } from '../../data/crew';
import { codeOf } from '../../data/presets';
import { decodeCustom, type CustomSpec } from '../../shared/custom';
import { Rig, type RawBodies } from './rig';
import { type Solid, weldSkin } from '../anim/solid';
import { ShapeKit, type Shaped, type Skin } from './shape';
export const ASSETS = fileURLToPath(new URL('../../../public/assets/', import.meta.url));
let raw: RawBodies | undefined;
export const loadRaw = (): RawBodies => (raw ??= JSON.parse(readFileSync(`${ASSETS}bodies/bodies.json`, 'utf8')) as RawBodies);
const made = new Map<string, Solid | null>();
/** Rigs are made afresh for every test, the solid body behind them once. */
const withSkin = (g: Rig, key: string, pos: () => ArrayLike<number>): Rig => { const w = welded(); g.skin = () => ({ pos: pos(), ...w }); const d = Object.getOwnPropertyDescriptor(Rig.prototype, 'solid')!; Object.defineProperty(g, 'solid', { get(): Solid | null { let s = made.get(key); if (s === undefined) made.set(key, (s = d.get!.call(g) as Solid | null)); return s; } }); return g; };
export const nodeRig = (roster: number): Rig => { const r = loadRaw(), code = codeOf(roster), s = nodeShape(code); return withSkin(new Rig(r, s.body), code, () => s.pos); };
/** The referee, as the game builds him. */
export const nodeReferee = (): Rig => { const s = nodeShape(REFEREE_MAN.spec); return withSkin(new Rig(loadRaw(), s.body), 'referee', () => s.pos); };
/** Skin points of a baked body (the referee's), metres, in the bind pose. */
export function nodePoints(id: string): Float32Array { const r = loadRaw(), b = readFileSync(`${ASSETS}bodies/${id}.bin`), n = r.positions, q = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 6)), y = r.bodies[id], o = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) o[i] = y.lo[i % 3] + (q[i] / 65535) * (y.hi[i % 3] - y.lo[i % 3]); return o; }
let weld: { tri: Uint32Array; bi: Uint8Array; bw: Uint8Array } | undefined;
/** Triangles and weights by skin point, not by corner of the texture. */
export function welded(): { tri: Uint32Array; bi: Uint8Array; bw: Uint8Array } { if (weld) return weld; return (weld = weldSkin(nodeSkin())); }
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
