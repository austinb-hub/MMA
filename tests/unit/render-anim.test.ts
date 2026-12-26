import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { FINISHERS, STANDING_STRIKES, STRIKES } from '../../src/sim/combat/strikes';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Limb, Mode, Pos, StrikeId, MatchPhase } from '../../src/shared/ids';
import type { InputFrame } from '../../src/shared/input';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { FighterAnim } from '../../src/render/anim/fighter';
import { Goals } from '../../src/render/anim/goals';
import { BodySolver } from '../../src/render/anim/solver';
import { POSES } from '../../src/render/anim/grapple/poses';
import { PairPlayer } from '../../src/render/anim/pair';
import { len, qangle } from '../../src/render/core/q';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Meter } from '../../tools/assets/measure';
import { typist } from '../../tools/probe/typist';

const clips = nodeClips(), none: InputFrame = { b: 0, mx: 0, mz: 0 }, rigs = ROSTER.map((_, i) => nodeRig(i));
function throwOne(who: number, id: StrikeId): { m: Meter; thrown: number } {
  const d = STRIKES[id], e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id)!, foe = fightersIn(ROSTER[who].weightClass).find((x) => x !== who)!, s = createMatch({ seed: 5, weightClass: ROSTER[who].weightClass, fighters: [who, foe], rounds: 3, roundSeconds: 300 });
  const dist = e.close === id ? 0.7 : e.far === id ? 1.5 : d.bestRange; s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2; const an = new MatchAnim([rigs[who], rigs[foe]], [who, foe], clips), m = new Meter(an); let thrown = 0;
  const lead = s.fighters[0].stance === 0 ? 'L' : 'R', rear = lead === 'L' ? 'R' : 'L';
  for (let t = -20; t < d.startup + d.active + d.recovery + 20; t++) { const p = cloneState(s); stepMatch(s, [t >= 0 && t < 2 ? { b: e.button | e.mods, mx: 0, mz: 0 } : none, none]); an.update(p, s, 1, 1 / 60); const a = s.fighters[0].action; if (t < 0) continue; if (a.kind === ActionKind.Strike && a.t === a.startup) { m.r.weapon = an.f[0].weaponError; thrown = a.strike; } m.tick(`t${t}`, 0, (d.limb >= Limb.LeadLeg ? 'shin' : 'farm') + (d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : rear)); }
  return { m, thrown };
}
/** The end of a combination: typed out in full, measured from the moment the special strike begins. */
function endOne(who: number, id: StrikeId, at: number): { m: Meter; thrown: number } {
  const d = STRIKES[id], foe = fightersIn(ROSTER[who].weightClass).find((x) => x !== who)!, s = createMatch({ seed: 5, weightClass: ROSTER[who].weightClass, fighters: [who, foe], rounds: 3, roundSeconds: 300 }), type = typist(id, at); s.fighters[0].z = -0.5; s.fighters[1].z = 0.5;
  const an = new MatchAnim([rigs[who], rigs[foe]], [who, foe], clips), m = new Meter(an); let thrown = 0, since = -1;
  const lead = s.fighters[0].stance === 0 ? 'L' : 'R', rear = lead === 'L' ? 'R' : 'L';
  for (let t = -20; t < 400 && since < d.startup + d.active + d.recovery + 20; t++) { const p = cloneState(s), i = t < 0 ? none : type(s); stepMatch(s, [i ?? none, none]); an.update(p, s, 1, 1 / 60); const a = s.fighters[0].action; const limb = (d.limb >= Limb.LeadLeg ? 'shin' : 'farm') + (d.limb === Limb.LeadHand || d.limb === Limb.LeadLeg ? lead : rear);
    if (a.strike === id && since < 0) { since = 0; thrown = id; } if (since < 2) { /* he is still being put in place for it */ if (since >= 0) since++; m.tick('', 0, limb); m.r.skateMax = m.r.floor = m.r.popTrunk = m.r.popArm = m.r.popLeg = 0; continue; } since++; if (a.strike === id && a.t === a.startup) m.r.weapon = an.f[0].weaponError; m.tick(`t${t}`, 0, limb); }
  return { m, thrown };
}
describe('animation: strikes through stepMatch', () => {
  for (const who of [0, 1, 3, 5, 7]) it(`${ROSTER[who].last}: every special ending arrives, in one piece`, () => {
    for (const id of FINISHERS) for (const at of [0, 1]) {
      const { m, thrown } = endOne(who, id, at), n = `${StrikeId[id]} ${at}`; expect(thrown, `${n} came`).toBe(id);
      expect(m.r.weapon, `${n} weapon`).toBeLessThan(0.11) /* worst: 10.4 cm, Kobakhia's switch knee, short legs under a long trunk */; expect(m.r.skateMax, `${n} slide ${m.skateAt}`).toBeLessThan(0.06) /* worst: 5.8 cm in one tick, Valadão turning over his foot in the side kick */; expect(m.r.floor, `${n} floor ${m.r.floorAt}`).toBeLessThan(0.052) /* worst: 5 cm, Vaskelis' gazelle hook */; expect(m.r.popTrunk, `${n} trunk ${m.r.popWhere}`).toBeLessThan(35.5) /* worst: 34.7, Quintanal's neck in the rising elbow */;
    }
  }, 60000);
  for (const who of [0, 1, 2, 3, 4, 5, 6, 7]) it(`${ROSTER[who].last}: weapon on target, feet planted, nothing underground`, () => {
    for (const id of STANDING_STRIKES) {
      if (!STRIKE_MAP.some((x) => x.strike === id || x.close === id || x.far === id)) continue; const { m, thrown } = throwOne(who, id), n = `${StrikeId[id]}${thrown && thrown !== id ? ` (threw ${StrikeId[thrown]})` : ''}`;
      // Worst measured: 9.5 cm since men stand 14 cm further apart and no knee goes into a body (Kobakhia's lead knee; 6.2 before), 3.2 cm slide (Varnhagen, a foot skimming in under a rear knee), 3.9 cm into the canvas, 26 degrees of trunk, 80 of arm and 90 of leg in a tick.
      expect(m.r.weapon, `${n} weapon`).toBeLessThan(0.1); expect(m.r.skateMax, `${n} slide ${m.skateAt}`).toBeLessThan(0.043) /* 4.2: Achterberg's back foot skimming in under a lead teep, one tick */; expect(m.r.floor, `${n} floor ${m.r.floorAt}`).toBeLessThan(0.045); expect(m.r.popTrunk, `${n} trunk pop ${m.r.popWhere}`).toBeLessThan(34) /* 32.5: the neck of the man a head kick puts out, 1950 degrees a second; 26 for who throws it */; expect(m.r.popArm, `${n} arm pop ${m.r.popArmAt}`).toBeLessThan(90); expect(m.r.popLeg, `${n} leg pop ${m.r.popWhere}`).toBeLessThan(100);
    }
  }, 60000);
});
describe('animation: everything else', () => {
  it('a whole CPU fight animates without NaN, and planted feet stay planted', () => {
    const s = createMatch({ seed: 4, weightClass: 0, fighters: [2, 3], rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, 7), createCpu(1, 2, 11)], an = new MatchAnim([rigs[2], rigs[3]], [2, 3], clips), m = new Meter(an); let held = 0;
    for (let t = 0; (t < 4000 || (held <= 200 && t < 20000)) && s.phase < MatchPhase.Stopped; t++) { const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); an.update(p, s, 1, 1 / 60); m.tick(`t${t}`); if (s.grapple.pos !== Pos.None) held++; for (const f of an.f) if (!Number.isFinite(f.pose.p[5]) || !Number.isFinite(len(f.pose.P[f.rig.id.handR]))) throw new Error(`NaN at ${t}`); }
    expect(held).toBeGreaterThan(200); expect(m.r.skateMax, m.skateAt).toBeLessThan(0.075) /* 7.1: the first tick after a dash comes down; on average they do not move */; expect(m.r.skateSpeed, 'metres a second').toBeLessThan(0.25);
  }, 60000);
  it('jumping into the middle of a strike (a rollback) does not pop', () => {
    const mk = (): ReturnType<typeof createMatch> => createMatch({ seed: 5, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), s = mk(), an = new MatchAnim([rigs[0], rigs[1]], [0, 1], clips), m = new Meter(an); s.fighters[0].z = -0.6; s.fighters[1].z = 0.6;
    for (let t = 0; t < 30; t++) { const p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); m.tick(''); }
    const q = cloneState(s); for (let t = 0; t < 9; t++) stepMatch(q, [t < 2 ? { b: STRIKE_MAP.find((x) => x.strike === StrikeId.Cross)!.button, mx: 0, mz: 0 } : none, none]); m.r.popTrunk = m.r.popArm = 0; an.update(s, q, 1, 1 / 60); m.tick('jump');
    expect(q.fighters[0].action.t).toBeGreaterThan(5); expect(m.r.popTrunk).toBeLessThan(25); expect(m.r.popArm).toBeLessThan(45);
  });
  it('every grapple position solves for the most awkward size match-ups, both ways round', () => {
    for (const [a, b] of [[1, 3], [3, 1], [7, 5], [5, 7]]) { const S: [BodySolver, BodySolver] = [new BodySolver(rigs[a]), new BodySolver(rigs[b])], pp = new PairPlayer(S), O = { x: 0, z: 0, yaw: 0 }; for (const k in POSES) for (const mir of [false, true]) { const key = pp.key(k, POSES[k as unknown as Pos]!, 0, mir); pp.mix(key, O, key, O, 0); pp.finish(0); for (const s of S) for (const n of ['uarmL', 'uarmR', 'thighL', 'thighR']) expect(Number.isFinite(s.pose.W[s.rig.id[n]][3]), Pos[+k]).toBe(true); } }
  }, 30000);
  it('mirroring a pose twice gives it back', () => { const g = new Goals(); for (let i = 0; i < g.d.length; i++) g.d[i] = Math.sin(i * 3.7); for (const q of [g.pelvisQ, g.chestQ, g.headQ, ...g.q]) { const l = Math.hypot(...q); for (let i = 0; i < 4; i++) q[i] /= l; } const b = new Goals().mirror(g), c = new Goals().mirror(b); for (let i = 0; i < g.d.length; i++) expect(c.d[i]).toBeCloseTo(g.d[i], 10); });
  it('a knocked out man ends on the canvas with his hips where the sim says', () => {
    const s = createMatch({ seed: 3, weightClass: 1, fighters: [4, 5], rounds: 3, roundSeconds: 300 }), an = new MatchAnim([rigs[4], rigs[5]], [4, 5], clips); s.fighters[0].z = -0.6; s.fighters[1].z = 0.6; const step = (): void => { const p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); }; for (let i = 0; i < 20; i++) step(); const v = s.fighters[1]; v.mode = Mode.Unconscious; v.modeT = 0; v.react = { ...v.react, t: 0, dur: 30, region: 0, mag: 1.2, dx: 0.4, dy: 0.1, dz: 0.9, result: 1 }; for (let i = 0; i < 240; i++) step();
    const f: FighterAnim = an.f[1], P = f.pose, h = P.P[0]; expect(h[1]).toBeLessThan(0.27); expect(P.P[P.rig.id.head][1]).toBeLessThan(0.34); expect(Math.hypot(h[0] - v.x, h[2] - v.z)).toBeLessThan(0.25); expect(qangle(P.W[0], [0, 0, 0, 1])).toBeGreaterThan(0.8);
  });
});
