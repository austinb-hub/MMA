/** Solves pair poses and lays out movements off the page's own thread. See poseStore.ts. */
import { Rig, type RawBodies } from '../../body/rig';
import { PairPlayer } from '../pair';
import { BodySolver } from '../solver';
import { movements } from './mats';
import { type Hurry, type PoseAnswer, type PoseOrder, type TrackAnswer, packed, poseJobs } from './poseStore';
import { Loom } from './track';

const scope = self as unknown as { onmessage: ((e: MessageEvent<PoseOrder | Hurry>) => void) | null; postMessage(m: PoseAnswer[] | TrackAnswer | null): void }, pause = new MessageChannel();
let first: number[] = [];
scope.onmessage = (e) => {
  if ('next' in e.data) { first = e.data.next; return; }
  const { bones, bodies, part, parts } = e.data, raw = { bones } as RawBodies, rigs = [new Rig(raw, bodies[0]), new Rig(raw, bodies[1])] as const, solve = new PairPlayer([new BodySolver(rigs[0]), new BodySolver(rigs[1])]), jobs = poseJobs(), all = movements(), loom = new Loom(...rigs), done = new Set<number>();
  let i = part, m = part, batch: PoseAnswer[] = [];
  // a little at a time, so that what the page wants next is heard
  const work = (): void => {
    const t = performance.now(); while (performance.now() - t < 40) {
      const want = first.findIndex((x) => x % parts === part && !done.has(x)); let k = want >= 0 ? first.splice(want, 1)[0] : -1;
      if (k < 0 && i < jobs.length) { const [pose, top, mirror] = jobs[i], { by, sides } = solve.key('', pose, top, mirror); batch.push({ i, d: [by[0].g.d, by[1].g.d], hold: [by[0].hold, by[1].hold], sides: sides! }); i += parts; if (batch.length === 12 || i >= jobs.length) { scope.postMessage(batch); batch = []; } continue; }
      while (k < 0 && m < all.length) { if (!done.has(m)) k = m; m += parts; } if (k < 0) { scope.postMessage(null); return; } done.add(k); scope.postMessage(packed(k, loom.lay(all[k])));
    } pause.port2.postMessage(0);
  };
  pause.port1.onmessage = work; work();
};
