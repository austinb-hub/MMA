/** The worker's list has to hold every pose a fight can ask for, or that pose is solved in the middle of a frame. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { poseJobs, poseStore, slot } from '../../src/render/anim/grapple/poseStore';
import { movements } from '../../src/render/anim/grapple/mats';
import { PairPlayer } from '../../src/render/anim/pair';
import { BodySolver } from '../../src/render/anim/solver';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

it('no fight needs a pose that was not solved ahead, and answers survive the trip from a worker', () => {
  const a = nodeRig(2), b = nodeRig(3), store = poseStore(a, b), jobs = poseJobs(), solver = new PairPlayer([new BodySolver(a), new BodySolver(b)]);
  expect(jobs.length).toBeGreaterThan(250); expect(new Set(jobs.map((j) => j[0])).size * 4).toBe(jobs.length);
  // Solving them all takes seconds, and what is tested is the list, so every pose gets the same stand-in but one real one that makes the trip.
  const real = solver.key('', ...jobs[0]); for (const [p, top, m] of jobs) { const c = store.cache.get(p) ?? []; c[slot(top, m)] = real; store.cache.set(p, c); }
  const sent = structuredClone({ d: real.by.map((x) => x.g.d), hold: real.by.map((x) => x.hold) }); expect(sent.d[0]).toEqual(real.by[0].g.d); expect(sent.hold).toEqual(real.by.map((x) => x.hold));
  // Movements on the canvas are made here on the spot; what is tested is that each one asked for is on the worker's list.
  const listed = new Set(movements().map((m) => m.id)), asked = new Set<string>(), track = store.track.bind(store); store.track = (m, side) => { asked.add(m.id); return track(m, side); };
  const an = new MatchAnim([a, b], [2, 3], nodeClips()), layer = (an as unknown as { pair: { late: number } }).pair, seen = new Set<string>();
  for (let seed = 1; seed <= 4; seed++) {
    const s = createMatch({ seed, weightClass: 0, fighters: [2, 3], rounds: 1, roundSeconds: 150 }), cpu = [createCpu(0, 2, seed), createCpu(1, 2, seed + 50)];
    while (s.phase === 1) { const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); if (s.grapple.pos) { const key = `${s.grapple.pos}:${s.grapple.move}:${s.grapple.sub.id}:${s.grapple.sub.stage}`; if (!seen.has(key) || s.tick % 30 === 0) { seen.add(key); an.update(p, s, 1, 1 / 60); expect(layer.late, `${key} was not on the list`).toBe(0); } } }
  }
  expect(seen.size).toBeGreaterThan(40); expect(asked.size).toBeGreaterThan(20); expect([...asked].filter((id) => !listed.has(id))).toEqual([]);
}, 180000); // every tick between two looks is drawn too (MatchAnim.update), so four fights are half a minute of processor time
