/**
 * Every pair pose of a given couple of standing men and every movement of theirs on the canvas (mats.ts), made once and shared by whatever plays
 * them: the fight, its replay, the rematch. There are hundreds, poses take milliseconds and movements a tenth of a second, so in a browser they are solved by workers while the fight
 * loads and arrives. A pose asked for before it is there is solved on the spot, which is also what happens in Node.
 */
import { By, EDGES, POSITIONS } from '../../../sim/grapple/graph';
import { SUB_ENTRIES } from '../../../sim/grapple/subTable';
import { Move, type Pos } from '../../../shared/ids';
import type { Rig } from '../../body/rig';
import { Goals } from '../goals';
import type { Hold, KeyCache, PairKeyGoals } from '../pair';
import type { PairPose } from './poseSpec';
import { type Movement, hold, movements } from './mats';
import { POSES, clipFor } from './poses';
import { Loom, type Track, mirrorTrack } from './track';

export type PoseJob = readonly [pose: PairPose, top: 0 | 1, mirror: boolean];
let list: readonly PoseJob[] | null = null;
/** Every pose the grapple layer can ask for on its own, most likely first: men on their feet, and coming together. Same order in the page and in the worker, which is how an answer finds its pose. */
export function poseJobs(): readonly PoseJob[] {
  if (list) return list;
  const all = new Set<PairPose>(); for (const p of POSITIONS) if (p.id && p.standing) all.add(POSES[p.id as Pos]!);
  // Asked for the way the layer asks, so clips turned round for the other man are in here too.
  for (const e of EDGES) if (!e.from || POSITIONS[e.from].standing && (!e.to || POSITIONS[e.to].standing) || e.move === Move.KnockdownFollow) for (const role of e.by === By.Either ? [0, 1] : [e.by === By.Top ? 0 : 1]) for (const k of clipFor(e.from as Pos, e.move, role)?.keys ?? []) all.add(k.pose);
  for (const u of SUB_ENTRIES) if (POSITIONS[u.pos].standing) for (const k of hold(u.pos, u.sub, u.role === 0 ? 0 : 1, 0)?.keys ?? []) all.add(k.pose);
  const out: PoseJob[] = []; for (const p of all) for (const top of [0, 1] as const) for (const m of [false, true]) out.push([p, top, m]);
  return (list = out);
}
/** What a worker needs to rebuild a man, and what it sends back: [job, goals of fighter 0, of fighter 1]. */
export interface PoseOrder { bones: { name: string; parent: number }[]; bodies: [Rig['body'], Rig['body']]; part: number; parts: number }
export interface PoseAnswer { i: number; d: [Float64Array, Float64Array]; hold: [Hold[], Hold[]]; sides: Float32Array }
/** ...or a movement: its place in the list, and what track.ts makes of it, with bare numbers for goals. */
type BareKey = { d: [Float64Array, Float64Array]; hold: [Hold[], Hold[]] };
export interface TrackAnswer { m: number; d: Float32Array; n: number; grip: Int16Array; until: number; first: BareKey; last: BareKey }
/** From the page: these next, he is about to need them. */ export interface Hurry { next: number[] }
const bare = (k: PairKeyGoals): BareKey => ({ d: [k.by[0].g.d, k.by[1].g.d], hold: [k.by[0].hold, k.by[1].hold] }), dressed = (k: BareKey): PairKeyGoals => { const g = k.d.map((x) => { const y = new Goals(); y.d.set(x); return y; }); return { by: [{ g: g[0], hold: k.hold[0] }, { g: g[1], hold: k.hold[1] }] }; };
export const packed = (m: number, t: Track): TrackAnswer => ({ m, d: t.d, n: t.n, grip: t.grip, until: t.until, first: bare(t.first), last: bare(t.last) });
export const slot = (top: number, mirror: boolean): number => top * 2 + (mirror ? 1 : 0);

export class PoseStore {
  readonly cache: KeyCache = new Map(); private workers: Worker[] = []; private next = 0; private readonly tracks = new Map<string, Track>(); private loom: Loom | null = null; private nextTrack = 0; /** movements that had to be made in the middle of a frame */ late = 0;
  /** A movement for this side. Made on the spot if nobody has made it yet. */
  track(m: Movement, side: number): Track { const k = m.id + side; let t = this.tracks.get(k); if (t) return t; if (side) t = mirrorTrack(this.track(m, 0), [this.a, this.b]); else { this.late++; t = this.make(m); } this.tracks.set(k, t); return t; }
  /** Is it there, or is there nobody else who would make it? */ ready(m: Movement): boolean { return this.has(m) || !this.busy; }
  private has(m: Movement): boolean { return this.tracks.has(m.id + 0); }
  private make(m: Movement): Track { return (this.loom ??= new Loom(this.a, this.b)).lay(m); }
  /** Without a worker: one movement in a spare moment. False when there is none left, or somebody else is at it. */
  spareTrack(): boolean { if (this.busy) return false; const L = movements(); while (this.nextTrack < L.length) { const m = L[this.nextTrack++]; if (!this.has(m)) { this.tracks.set(m.id + 0, this.make(m)); return true; } } return false; }
  /** These are likely soon. */
  hurry(l: readonly Movement[]): void { if (!this.busy) return; const next: number[] = []; for (const m of l) if (!this.has(m)) { const i = movements().findIndex((x) => x.id === m.id); if (i >= 0) next.push(i); } if (next.length) for (const w of this.workers) w.postMessage({ next } satisfies Hurry); }
  constructor(readonly a: Rig, readonly b: Rig) {
    if (typeof Worker === 'undefined' || typeof document === 'undefined') return;
    const parts = (navigator.hardwareConcurrency || 2) >= 6 ? 2 : 1, bones = a.names.map((name, i) => ({ name, parent: a.parent[i] }));
    try {
      for (let part = 0; part < parts; part++) {
        const w = new Worker(new URL('./poseWorker.ts', import.meta.url), { type: 'module' }); this.workers.push(w);
        w.onmessage = (e: MessageEvent<PoseAnswer[] | TrackAnswer | null>) => { if (Array.isArray(e.data)) this.take(e.data); else if (e.data) { const t = e.data, k = movements()[t.m].id + 0; if (!this.tracks.has(k)) this.tracks.set(k, { d: t.d, n: t.n, grip: t.grip, until: t.until, first: dressed(t.first), last: dressed(t.last) }); } else { w.terminate(); this.workers = this.workers.filter((x) => x !== w); } };
        // A browser that cannot run it, or a file that did not come: carry on without.
        w.onerror = () => { w.terminate(); this.workers = this.workers.filter((x) => x !== w); };
        w.postMessage({ bones, bodies: [a.body, b.body], part, parts } satisfies PoseOrder);
      }
    } catch { this.stop(); }
  }
  /** Somebody else is solving. */
  get busy(): boolean { return this.workers.length > 0; }
  private take(got: PoseAnswer[]): void {
    const jobs = poseJobs();
    for (const { i, d, hold, sides } of got) {
      const [pose, top, mirror] = jobs[i], k = slot(top, mirror); let c = this.cache.get(pose); if (!c) this.cache.set(pose, (c = [])); if (c[k]) continue;
      const g = d.map((x) => { const y = new Goals(); y.d.set(x); return y; }); c[k] = { by: [{ g: g[0], hold: hold[0] }, { g: g[1], hold: hold[1] }], sides };
    }
  }
  /** The next pose nobody has solved yet, for spare moments when there is no worker. */
  spare(): PoseJob | null { const jobs = poseJobs(); if (this.busy) return null; while (this.next < jobs.length) { const j = jobs[this.next++]; if (!this.cache.get(j[0])?.[slot(j[1], j[2])]) return j; } return null; }
  stop(): void { for (const w of this.workers) w.terminate(); this.workers = []; }
}
/** A couple's poses take a few megabytes, so only the last two couples are kept. */
const recent: PoseStore[] = [];
export function poseStore(a: Rig, b: Rig): PoseStore {
  const i = recent.findIndex((s) => s.a === a && s.b === b), s = i >= 0 ? recent.splice(i, 1)[0] : new PoseStore(a, b);
  recent.unshift(s); while (recent.length > 2) recent.pop()!.stop();
  return s;
}
