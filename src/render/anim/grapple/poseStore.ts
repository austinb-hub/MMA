/**
 * Every pair pose of a given couple, solved once and shared by whatever plays them: the fight, its replay, the rematch.
 * There are about a thousand and each takes milliseconds, so in a browser they are solved by workers while the fight
 * loads and arrives. A pose asked for before it is there is solved on the spot, which is also what happens in Node.
 */
import { By, EDGES } from '../../../sim/grapple/graph';
import type { Pos } from '../../../shared/ids';
import type { Rig } from '../../body/rig';
import { Goals } from '../goals';
import type { Hold, KeyCache } from '../pair';
import type { PairPose } from './poseSpec';
import { MOVES, MOVES_AT, POSES, POSES_UP, SUBS, SUBS_AT, clipFor } from './poses';

export type PoseJob = readonly [pose: PairPose, top: 0 | 1, mirror: boolean];
let list: readonly PoseJob[] | null = null;
/** Everything the grapple layer can ask for, most likely first. Same order in the page and in the worker, which is how an answer finds its pose. */
export function poseJobs(): readonly PoseJob[] {
  if (list) return list;
  const all = new Set<PairPose>(); for (const p of Object.values(POSES)) all.add(p!); for (const p of Object.values(POSES_UP)) all.add(p!);
  // Asked for the way the layer asks, so clips turned round for the other man are in here too.
  for (const e of EDGES) for (const role of e.by === By.Either ? [0, 1] : [e.by === By.Top ? 0 : 1]) for (const k of clipFor(e.from as Pos, e.move, role)?.keys ?? []) all.add(k.pose);
  for (const set of [MOVES, MOVES_AT]) for (const c of Object.values(set)) for (const k of c.keys) all.add(k.pose);
  for (const set of [SUBS_AT, SUBS]) for (const t of Object.values(set)) for (const p of [t.setup, t.locked, t.finishing]) all.add(p);
  const out: PoseJob[] = []; for (const p of all) for (const top of [0, 1] as const) for (const m of [false, true]) out.push([p, top, m]);
  return (list = out);
}
/** What a worker needs to rebuild a man, and what it sends back: [job, goals of fighter 0, of fighter 1]. */
export interface PoseOrder { bones: { name: string; parent: number }[]; bodies: [Rig['body'], Rig['body']]; part: number; parts: number }
export interface PoseAnswer { i: number; d: [Float64Array, Float64Array]; hold: [Hold[], Hold[]]; sides: Float32Array }
export const slot = (top: number, mirror: boolean): number => top * 2 + (mirror ? 1 : 0);

export class PoseStore {
  readonly cache: KeyCache = new Map(); private workers: Worker[] = []; private next = 0;
  constructor(readonly a: Rig, readonly b: Rig) {
    if (typeof Worker === 'undefined' || typeof document === 'undefined') return;
    const parts = (navigator.hardwareConcurrency || 2) >= 6 ? 2 : 1, bones = a.names.map((name, i) => ({ name, parent: a.parent[i] }));
    try {
      for (let part = 0; part < parts; part++) {
        const w = new Worker(new URL('./poseWorker.ts', import.meta.url), { type: 'module' }); this.workers.push(w);
        w.onmessage = (e: MessageEvent<PoseAnswer[] | null>) => { if (e.data) this.take(e.data); else { w.terminate(); this.workers = this.workers.filter((x) => x !== w); } };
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
