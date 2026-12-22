/** Solves pair poses off the page's own thread. See poseStore.ts. */
import { Rig, type RawBodies } from '../../body/rig';
import { PairPlayer } from '../pair';
import { BodySolver } from '../solver';
import { poseJobs, type PoseAnswer, type PoseOrder } from './poseStore';

const scope = self as unknown as { onmessage: ((e: MessageEvent<PoseOrder>) => void) | null; postMessage(m: PoseAnswer[] | null): void };
scope.onmessage = (e) => {
  const { bones, bodies, part, parts } = e.data, raw = { bones } as RawBodies, solve = new PairPlayer([new BodySolver(new Rig(raw, bodies[0])), new BodySolver(new Rig(raw, bodies[1]))]), jobs = poseJobs();
  let batch: PoseAnswer[] = [];
  for (let i = part; i < jobs.length; i += parts) {
    const [pose, top, mirror] = jobs[i], { by, sides } = solve.key('', pose, top, mirror); batch.push({ i, d: [by[0].g.d, by[1].g.d], hold: [by[0].hold, by[1].hold], sides: sides! });
    // Small parcels: the first positions arrive early, and none is big enough to cost the page a frame.
    if (batch.length === 12) { scope.postMessage(batch); batch = []; }
  }
  scope.postMessage(batch); scope.postMessage(null);
};
