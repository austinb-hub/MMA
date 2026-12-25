/**
 * Node-side access to the bodies, for checks and offline tools. A body is that of the people package at the size of a fighter's numbers, and the package builds people asynchronously, while
 * tests want a rig at once. So the rigs of everybody on the roster are built when this file is first asked for and kept in node_modules/.cache, under a name that changes with whatever they
 * are made from.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { REFEREE_MAN, STAFF } from '../../data/crew';
import { codeOf } from '../../data/presets';
import { ROSTER } from '../../data/roster';
import { decodeCustom, type CustomSpec } from '../../shared/custom';
import { ClipLibrary } from '../anim/clips';
import type { Solid } from '../anim/solid';
import { buildCrew, buildFighter } from '../people/build';
import { PEOPLE, nodeBase, nodeFitter, nodePeople } from '../people/node';
import { wear } from '../people/worn';
import type { Fitted } from '../people/fit';
import { Rig, type RawBodies, type RawBody } from './rig';

export const ASSETS = fileURLToPath(new URL('../../../public/assets/', import.meta.url));
interface Kept { body: RawBody; pos: Float32Array; thick: Float32Array; bi: Uint8Array; bw: Uint8Array }
const HERE = fileURLToPath(new URL('../../../', import.meta.url)), keep = (f: Fitted): Kept => ({ body: f.body, pos: f.pos, thick: f.rig.skin!().thick ?? new Float32Array(f.pos.length / 3), bi: f.rig.skin!().bi as Uint8Array, bw: f.rig.skin!().bw as Uint8Array });
async function made(spec: CustomSpec): Promise<Kept> { const { fit, person } = await buildFighter(await nodePeople(), nodeFitter(), spec); wear(fit); person.dispose(); return keep(fit); }
/** Reads what is kept, or makes and keeps it. */
async function kept(name: string, make: () => Promise<Kept>): Promise<Kept> {
  const dir = `${HERE}node_modules/.cache/headkicked-rigs/`, file = `${dir}${createHash('sha256').update(STAMP).update(name).digest('hex').slice(0, 24)}`; if (existsSync(file)) return deserialize(readFileSync(file)) as Kept;
  const k = await make(); mkdirSync(dir, { recursive: true }); const tmp = `${file}.${process.pid}`; writeFileSync(tmp, serialize(k)); renameSync(tmp, file); return k;
}
const STAMP = ((): string => { const h = createHash('sha256'); for (const d of [PEOPLE, `${PEOPLE}../`]) for (const f of readdirSync(d).sort()) if (/^(people\.js|looks\.js|people\.json|man\.glb|referee\.glb)$/.test(f)) h.update(readFileSync(d + f)); for (const f of ['body', 'build', 'fit', 'worn', 'look']) h.update(readFileSync(`${HERE}src/render/people/${f}.ts`)); h.update(readFileSync(`${ASSETS}contact/skin.json`)); h.update(readFileSync(`${ASSETS}contact/lays.bin`)); return h.digest('hex'); })();
const rigs = await Promise.all(ROSTER.slice(0, 20).map((_, i) => { const c = codeOf(i); return kept(c, () => made(decodeCustom(c) as CustomSpec)); }));
const official = await kept('referee', async () => { const k = await nodePeople(), d = k.looks.plain(REFEREE_MAN.model); for (const o of k.looks.options(REFEREE_MAN.model)) if (o.id in REFEREE_MAN.look) k.looks.put(d, o, REFEREE_MAN.look[o.id]); const { fit, person } = await buildCrew(k, nodeFitter(), d, REFEREE_MAN.height); person.dispose(); return keep(fit); });

export const loadRaw = (): RawBodies => nodeBase().S.raw;
const solids = new Map<string, Solid | null>();
/** Rigs are made afresh for every test, the solid body behind them once. */
function rigOf(k: Kept, key: string): Rig { const g = new Rig(loadRaw(), k.body), w = nodeFitter().weld; g.skin = () => ({ pos: k.pos, thick: k.thick, tri: w.tri, bi: k.bi, bw: k.bw }); const d = Object.getOwnPropertyDescriptor(Rig.prototype, 'solid')!; Object.defineProperty(g, 'solid', { get(): Solid | null { let s = solids.get(key); if (s === undefined) solids.set(key, (s = d.get!.call(g) as Solid | null)); return s; } }); return g; }
const others = new Map<string, Kept>();
/** Somebody who is not among the twenty has to be made before `nodeRig` can give him out. */
export async function nodeReady(code: string): Promise<void> { if (!others.has(code)) others.set(code, await kept(code, () => made(decodeCustom(code) as CustomSpec))); }
export const nodeRig = (roster: number): Rig => { const c = codeOf(roster), k = rigs[roster] ?? others.get(c); if (!k) throw new Error(`nodeReady() first: ${roster}`); return rigOf(k, c); };
/** The referee, as the game builds him. */ export const nodeReferee = (): Rig => rigOf(official, 'referee');
/** Somebody from a corner team, as the game builds him. */
export async function nodeCrew(name: string): Promise<Rig> { return rigOf(await kept(`crew ${JSON.stringify(STAFF[name])}`, async () => { const k = await nodePeople(), m = STAFF[name], d = k.looks.plain(m.model); for (const o of k.looks.options(m.model)) if (o.id in m.look) k.looks.put(d, o, m.look[o.id]); const { fit, person } = await buildCrew(k, nodeFitter(), d, m.height); person.dispose(); return keep(fit); }), `crew ${name}`); }
/** Skin and rig of a fighter somebody made. */
export async function nodeShape(c: string | CustomSpec): Promise<{ rig: Rig; pos: Float32Array; body: RawBody }> { const s = typeof c === 'string' ? decodeCustom(c) : c; if (typeof s === 'string') throw new Error(s); const key = JSON.stringify(s), k = await kept(key, () => made(s)); return { rig: rigOf(k, key), pos: k.pos, body: k.body }; }
/** Triangles of our skin by its points. */ export const nodeTri = (): Uint32Array => nodeFitter().weld.tri;
export const nodeClips = (): ClipLibrary => new ClipLibrary(JSON.parse(readFileSync(`${ASSETS}motion/clips.json`, 'utf8')));
