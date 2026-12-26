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
import { type Person as Crew, REFEREE_MAN, STAFF } from '../../data/crew';
import { bin, json } from '../gfx/files';
import { fetchAsset, fileNames, sizeOf, watchDownloads } from '../gfx/download';
import { clocked, now, spent } from '../gfx/clock';
import { gunzip } from '../gfx/unpack';
import { BaseSkin, type Skin } from './body';
import { buildCrew, buildFighter, known } from './build';
import { personOf } from './look';
import { Fitter } from './fit';
import { quickRoots } from './roots';
import { wear } from './worn';
import { learnCast } from './cast';
import type { PersonAssets } from './mesh';

export const PEOPLE = `${import.meta.env.BASE_URL}people/`;
/** What everybody is made with. */
export interface Studio { kit: Kit; fitter: Fitter }
/** Files of the package that have arrived and that nobody has opened yet. */
const here = new Map<string, Promise<Uint8Array>>(), MIME: Record<string, string> = { json: 'application/json', avif: 'image/avif' };
const get = (f: string): Promise<Uint8Array> => { let p = here.get(f); if (!p) { here.set(f, (p = fetchAsset(PEOPLE + f, 'people/' + f))); p.catch(() => here.delete(f)); } return p; };
/** The package asks for its files itself. What it asks for is handed to it from here: counted for the loading bar, tried again when the line breaks off, and kept between visits (gfx/download.ts). */
let taught = false;
function teach(): void {
  if (taught) return; taught = true; const real = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (u: RequestInfo | URL, o?: RequestInit) => { const s = typeof u === 'string' ? u : ''; if (!s.startsWith(PEOPLE) || s.includes('?')) return real(u, o); const f = s.slice(PEOPLE.length), b = await get(f); here.delete(f); return new Response(b as Uint8Array<ArrayBuffer>, { headers: { 'content-type': MIME[f.split('.').pop()!] ?? 'application/octet-stream' } }); }) as typeof fetch;
}
const timed = new Set<string>();
async function openKit(): Promise<Kit> {
  teach(); const k = await Kit.load(PEOPLE), g = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  k.loader = { loadAsync: async (u) => { const f = `${u.slice(PEOPLE.length)}.gz`, z = await get(f); here.delete(f); return clocked(`parse ${f}`, g.parseAsync(await gunzip(z), '')); } };
  quickRoots(k); const picture = k.picture.bind(k), cut = k.cut.bind(k), letters = k.lettering.bind(k); k.picture = (n, r) => { const p = picture(n, r); if (!timed.has(n)) { timed.add(n); void clocked(`picture ${n}`, p).catch(() => undefined); } return p; }; k.cut = (n) => { const p = cut(n); if (!timed.has(n + '!')) { timed.add(n + '!'); void clocked(`cut ${n}`, p).catch(() => undefined); } return p; }; k.lettering = (t) => clocked(`letters ${t}`, letters(t)); return k;
}
/** Fetches what these people are made of, all at once. Whoever is built afterwards waits for nothing. Null: hair and beards nobody here wears, for the creator. */
export async function fetchPeople(who: readonly CustomSpec[] | null, onShare: (v: number) => void = () => {}): Promise<void> {
  const all = fileNames().filter((f) => f.startsWith('people/')).map((f) => f.slice(7)), hair = (f: string): string | null => /^([bhs]\d+)(_n\.avif|\.hair)$/.exec(f)?.[1] ?? null;
  if (!who) { const k = (await loadStudio()).kit; for (const c of new Set(all.map(hair))) if (c && !k.hair.has(c)) { await Promise.all([k.cut(c), k.picture(`${c}_n`, false)]); await new Promise((ok) => setTimeout(ok, 30)); } return; }
  const { data, looks } = (await loadStudio()).kit, want = new Set<string>(); const wear = (l: Look): void => { want.add('h' + Math.max(l.style, 1)); if (l.beard >= 0.1) want.add(l.beard < 0.5 ? data.stubble[l.beard_cut] : l.beard_cut === 0 && l.beard < 0.8 ? 'b1' : data.beard[l.beard_cut]); };
  for (const s of who) wear(personOf(looks, s).look as Look); for (const w of [REFEREE_MAN, ...Object.values(STAFF)]) wear({ beard: 0, beard_cut: 0, style: 1, ...w.look } as Look);
  const bytes = (l: readonly string[]): number => l.reduce((n, f) => n + sizeOf('people/' + f), 0); let had = 0;
  const list = all.filter((f) => { const c = hair(f); return !/\.(json|md|txt)$/.test(f) && (!c || want.has(c)); }), first = (f: string): boolean => /^(man|referee)\.glb/.test(f) || f.endsWith('.avif'), one = bytes(list.filter(first)), whole = bytes(list) || 1, off = watchDownloads((v) => onShare(had ? (one + v * (whole - one)) / whole : (v * one) / whole));
  // one after the other: the first two men are being made as soon as theirs are here
  try { await Promise.all(list.filter(first).map(get)); had = one; await Promise.all(list.filter((f) => !first(f)).map(get)); } finally { off(); }
}
interface Look { style: number; beard: number; beard_cut: number }
/** How somebody made in the creator has to be built is found out once and kept. */
const GIRTHS = 'headkicked.girths.v1'; let kept = false;
function remember(): void {
  if (kept) return; kept = true; const mine: [string, number][] = []; try { for (const [k, g] of JSON.parse(localStorage.getItem(GIRTHS) ?? '[]') as [string, number][]) if (typeof k === 'string' && typeof g === 'number') { mine.push([k, g]); known.all.set(k, g); } } catch { /* nothing kept */ }
  let soon = 0; known.found = (k, g) => { mine.push([k, Math.round(g * 1e4) / 1e4]); clearTimeout(soon); soon = window.setTimeout(() => { try { localStorage.setItem(GIRTHS, JSON.stringify(mine.slice(-120))); } catch { /* private mode */ } }, 1500); };
}
let open: Promise<Studio> | null = null;
export function loadStudio(): Promise<Studio> {
  if (open) return open;
  remember(); const p = (open = (async () => {
    const [kit, raw, shared, points, lays, cast] = await Promise.all([openKit(), json<Skin['raw']>('contact/skin.json'), bin('contact/shared.bin'), bin('contact/points.bin'), bin('contact/lays.bin'), bin('contact/cast.bin')]); learnCast(cast);
    let o = 0; const cut = (n: number): ArrayBuffer => shared.slice(o, (o += n)), S: Skin = { raw, index: new Uint16Array(cut(raw.tris * 6)), of: new Uint16Array(cut(raw.verts * 2)), uv: new Uint16Array(cut(raw.verts * 4)), bi: new Uint8Array(cut(raw.verts * 4)), bw: new Uint8Array(cut(raw.verts * 4)) }, base = new BaseSkin(new Uint16Array(points), S);
    const fitter = new Fitter(base); fitter.learn(lays); return { kit, fitter };
  })()); p.catch(() => { if (open === p) open = null; }); return p;
}
/** A fighter from his settings. Every call builds one: he belongs to whoever asked and is given back with him. */
export async function makeFighter(s: CustomSpec, id: string): Promise<PersonAssets> { const b = await loadStudio(), t = now(), { person, fit } = await buildFighter(b.kit, b.fitter, s); spent(`fighter ${s.last}`, t); return { id, rig: fit.rig, points: b.fitter.base.np, person, fit, shorts: wear(fit), spec: s }; }
export async function loadOwn(code: string): Promise<PersonAssets> { const s = decodeCustom(code); if (typeof s === 'string') throw new Error(s); return makeFighter(s, code); }
/** Anybody who stands in ROSTER. */ export const loadMan = (i: number): Promise<PersonAssets> => loadOwn(codeOf(i));
/** Referee and corner teams. `team`: colour of the shirt of those who wear their corner's. */
export async function loadPerson(id: string, who: Crew, team?: number): Promise<PersonAssets> {
  const b = await loadStudio(), L = b.kit.looks, d = L.plain(who.model); for (const o of L.options(who.model)) { if (o.id in who.look) L.put(d, o, who.look[o.id]); if (o.id === 'shirt' && who.look.shirt === undefined && team !== undefined) L.put(d, o, team.toString(16).padStart(6, '0')); }
  const { person, fit } = await clocked(`crew ${id}`, buildCrew(b.kit, b.fitter, d, who.height)); return { id, rig: fit.rig, points: b.fitter.base.np, person, fit, shorts: [0, 0, 0], who, team };
}
