import { describe, expect, it } from 'vitest';
import { createMatch, DEFAULT_CONFIG, stepMatch, type MatchConfig } from '../../src/sim';
import { BREAK, INTRO, decide, endByForfeit, scoreRound, JUDGE_EYES, STOPPED_TICKS } from '../../src/sim/match';
import { refereeOk } from '../../src/sim/match/referee';
import { Btn, NEUTRAL_INPUT, type InputFrame } from '../../src/shared/input';
import { Finish, MatchPhase, Mode, Pos, RefSignal, Region, Spot, Sub } from '../../src/shared/ids';
import { placeInPosition, placeSubmission } from '../../src/sim/grapple';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { createCpu } from '../../src/sim/ai';
import { flatten, hashState } from '../../src/shared/stateCodec';

const N = NEUTRAL_INPUT, TAP: InputFrame = { b: Btn.Guard, mx: 0, mz: 0 }, HAND: InputFrame = { b: Btn.LeadPunch, mx: 0, mz: 0 };
const cfg = (o: Partial<MatchConfig> = {}): MatchConfig => ({ ...DEFAULT_CONFIG, roundSeconds: 30, ...o });
/** Random but reproducible button mashing. */
const mash = (n: number): InputFrame => { const x = Math.imul(n + 1, 0x9e3779b1) >>> 0, y = Math.imul(x ^ (x >>> 13), 0x85ebca6b) >>> 0; return { b: x & (y >>> 3) & 0x3fff, mx: ((y >>> 7) % 255) - 127, mz: ((x >>> 9) % 255) - 127 }; };
function run(s: MatchState, ticks: number, input: (t: number) => [InputFrame, InputFrame] = () => [N, N], each?: () => void): SimEvent[] {
  const all: SimEvent[] = [];
  for (let t = 0; t < ticks && s.phase !== MatchPhase.Over; t++) { stepMatch(s, input(t), (x) => all.push(x)); each?.(); }
  return all;
}

describe('rounds', () => {
  it('introductions, touch of gloves, then the bell', () => {
    const s = createMatch(cfg({ intro: true }));
    expect(s.phase).toBe(MatchPhase.Intro);
    let closest = 9;
    const e = run(s, INTRO.fight, undefined, () => { closest = Math.min(closest, Math.abs(s.fighters[0].z - s.fighters[1].z)); });
    expect(s.phase).toBe(MatchPhase.Fighting);
    expect(closest).toBeLessThan(1.4);
    expect(Math.abs(s.fighters[0].z - s.fighters[1].z)).toBeGreaterThan(2.9);
    expect(e.filter((x) => x.type === 'bell')).toHaveLength(1);
    expect(s.clock).toBe(30 * 60);
  });
  /** Blue holds his glove out during `b`, red during `r` (ticks from when they stand in the middle). */
  const hands = (b: [number, number], r: [number, number], from = INTRO.rules): MatchState => { const s = createMatch(cfg({ intro: true })); run(s, from); run(s, 90, (t) => [t >= b[0] && t < b[1] ? HAND : N, t >= r[0] && t < r[1] ? HAND : N]); return s; };
  it('a glove is out for as long as the button is held, at any time of the introduction, and both held out meet', () => {
    const s = createMatch(cfg({ intro: true })); run(s, 100); run(s, 30, () => [HAND, N]); expect(s.rules.gloves[0]).toBe(17); run(s, 12); expect(s.rules.gloves[0]).toBe(0); expect(s.phase, 'and it skips nothing').toBe(MatchPhase.Intro); expect(s.phaseT).toBe(142);
    expect(hands([5, 80], [15, 80]).rules.glove).toBe(1); expect(hands([5, 80], [200, 201]).rules.glove).toBe(0); expect(hands([5, 80], [5, 80], 200).rules.glove, 'not across the cage').toBe(0);
  });
  it('let go before the other one gets there and he has been fooled; after they have touched nobody has', () => { expect(hands([5, 28], [18, 80]).rules.glove).toBe(2); expect(hands([18, 80], [5, 28]).rules.glove).toBe(3); expect(hands([5, 60], [10, 80]).rules.glove).toBe(1); expect(hands([5, 28], [40, 80]).rules.glove, 'nobody was coming').toBe(0); });
  it('computers: most touch, some refuse, a few pull it away, and nobody who was fooled comes back', () => {
    const n = { met: 0, fooled: 0, none: 0 }; let twice = 0; for (let seed = 1; seed <= 60; seed++) for (const mine of ['hold', 'fake']) {
      const s = createMatch(cfg({ intro: true, seed })), c = createCpu(1, 1, seed); let said = 0, after = 0, last = 0, met = false, joke = false; while (s.phase === MatchPhase.Intro) { const near = s.phaseT > INTRO.rules, g = s.rules.gloves; const on = mine === 'hold' ? near : near && !(g[1] >= 5) && last === 0; if (mine === 'fake' && g[1] >= 5 && g[0] > 8) last = s.tick; stepMatch(s, [on || (last > 0 && s.tick - last > 40) ? HAND : N, c.think(s)]); if (s.rules.glove !== said) { said = s.rules.glove; if (said === 1) met = true; if (said === 3) joke = true; if (said === 2) after = s.tick; } if (after && s.tick - after > 20 && s.rules.gloves[1] > 6) twice++; }
      if (mine === 'hold') { if (met) n.met++; if (joke) n.fooled++; if (!met && !joke) n.none++; } }
    expect(n.met).toBeGreaterThan(35); expect(n.fooled).toBeGreaterThan(2); expect(n.none).toBeGreaterThan(4); expect(twice).toBe(0);
  });
  it('nothing is skipped because the computer is in a hurry: it agrees, it does not ask', () => {
    const go = (ask: boolean): number => { const s = createMatch(cfg({ intro: true })), c = createCpu(1, 1, 3), d = createCpu(0, 1, 4); let cut = 0; while (s.phase === MatchPhase.Intro) { const was = s.phaseT; stepMatch(s, [ask ? (s.phaseT === 200 ? TAP : N) : d.think(s), c.think(s)]); if (s.phase === MatchPhase.Intro && s.phaseT > was + 2) cut = was; } return cut; };
    expect(go(false)).toBe(0); expect(go(true)).toBeGreaterThan(200); expect(go(true)).toBeLessThan(260);
  });
  it('the referee gives the rules once and asks both before every round, skipped or not', () => {
    for (const skip of [false, true]) { const s = createMatch(cfg({ intro: true })), said: number[] = []; for (let t = 0; t < 60 * 200 && !(s.phase === MatchPhase.Fighting && s.round === 3); t++) { const tap = skip && s.phase !== MatchPhase.Fighting && t % 40 === 0 ? TAP : N; stepMatch(s, [tap, tap], (e) => { if (e.type === 'ref' && [RefSignal.Rules, RefSignal.Ready, RefSignal.Fight].includes(e.signal)) said.push(e.signal); }); }
      const R = RefSignal.Ready, F = RefSignal.Fight; expect(said).toEqual(skip ? [R, F, R, F, R, F] : [RefSignal.Rules, R, F, R, F, R, F]); }
  });
  it('introductions are skipped only when both agree', () => {
    const s = createMatch(cfg({ intro: true }));
    run(s, 100); run(s, 60, (t) => [t === 5 ? TAP : N, N]);
    expect(s.readyMask).toBe(1); expect(s.phaseT).toBe(160);
    run(s, 2, (t) => [N, t === 0 ? TAP : N]);
    expect(s.phaseT).toBeGreaterThanOrEqual(INTRO.marks);
    run(s, INTRO.fight - INTRO.marks + 5);
    expect(s.phase).toBe(MatchPhase.Fighting);
  });
  it('plays every round, rests a minute, warns at ten seconds and ends in a decision', () => {
    const s = createMatch(cfg());
    let breakTicks = 0; const rounds = new Set<number>();
    const e = run(s, 60 * 400, undefined, () => { if (s.phase === MatchPhase.RoundBreak) breakTicks++; if (s.phase === MatchPhase.Fighting) rounds.add(s.round); });
    expect([...rounds]).toEqual([1, 2, 3]);
    expect(breakTicks).toBe(2 * BREAK.end);
    const bells = e.filter((x) => x.type === 'bell').map((x) => (x as { kind: string }).kind);
    expect(bells.filter((k) => k === 'tenSeconds')).toHaveLength(3); expect(bells.filter((k) => k === 'end')).toHaveLength(3);
    expect(s.phase).toBe(MatchPhase.Over);
    expect(s.finish).toBe(Finish.Draw); // two men who never moved
    expect(s.scoreA.slice(0, 3)).toEqual([10, 10, 10]);
  });
  it('fighters rest in their own corners and start on their marks', () => {
    const s = createMatch(cfg());
    run(s, 30 * 60 + BREAK.walkOut - 10);
    expect(s.fighters[0].z).toBeLessThan(-3.1); expect(s.fighters[1].z).toBeGreaterThan(3.1);
    run(s, BREAK.end - BREAK.walkOut + 12);
    expect(s.round).toBe(2); expect(s.fighters[1].z - s.fighters[0].z).toBeGreaterThan(2.9);
  });
  it('a break ends early only when both are ready, and mashing at the horn does not count', () => {
    const s = createMatch(cfg());
    run(s, 30 * 60 + 60, (t) => [t > 1700 && t % 2 ? TAP : N, t > 1700 && t % 2 ? TAP : N]);
    expect(s.phase).toBe(MatchPhase.RoundBreak); expect(s.phaseT).toBeLessThan(BREAK.walkOut);
    run(s, 80, (t) => (t % 2 ? [TAP, TAP] : [N, N]));
    expect(s.phaseT).toBeGreaterThanOrEqual(BREAK.walkOut);
  });
  it('a corner can throw the towel', () => {
    const s = createMatch(cfg());
    run(s, 30 * 60 + 100); run(s, 130, () => [N, { b: Btn.Disengage, mx: 0, mz: 0 }]);
    expect(s.finish).toBe(Finish.CornerStoppage); expect(s.winner).toBe(0);
  });
});

describe('stoppages', () => {
  it('stops for an unconscious fighter and nobody can act afterwards', () => {
    const s = createMatch(cfg());
    s.fighters[1].mode = Mode.Unconscious;
    const e = run(s, 1);
    expect(s.phase).toBe(MatchPhase.Stopped); expect(s.finish).toBe(Finish.KO); expect(s.winner).toBe(0);
    expect(e.some((x) => x.type === 'finish')).toBe(true);
    const later = run(s, 200, (t) => [mash(t), mash(t + 999)]);
    expect(later.some((x) => x.type === 'strike' || x.type === 'grapple')).toBe(false);
    expect(s.finish).toBe(Finish.KO);
    run(s, STOPPED_TICKS);
    expect(s.phase).toBe(MatchPhase.Over);
  });
  it('tap is a submission, asleep in a choke is technical', () => {
    for (const [mode, kind] of [[Mode.Tapped, Finish.Submission], [Mode.Unconscious, Finish.TechnicalSubmission]] as const) {
      const s = createMatch(cfg()); s.fighters[0].mode = mode; s.grapple.sub.id = 1; s.grapple.sub.attacker = 1;
      run(s, 1); expect(s.finish).toBe(kind); expect(s.finishSub).toBe(1); expect(s.winner).toBe(1);
    }
  });
  it('steps in when a downed fighter only absorbs, but not when he is fighting back', () => {
    const beat = (fightsBack: boolean): number => {
      const s = createMatch(cfg({ roundSeconds: 300 }));
      for (let t = 0; t < 900 && !s.finish; t++) {
        const v = s.fighters[1]; v.mode = fightsBack && t % 3 ? Mode.GettingUp : Mode.KnockedDown; v.modeT = 1; v.body.stun = 0.4; v.react.region = Region.Head;
        if (t % 24 === 0) { s.fighters[0].stats.sigLanded++; v.react.mag = 0.6; }
        stepMatch(s, [N, N]);
      }
      return s.finish;
    };
    expect(beat(false)).toBe(Finish.TKO);
    expect(beat(true)).toBe(Finish.None);
  });
  it('the doctor stops a fighter whose eye is split open, between rounds', () => {
    let stopped = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const s = createMatch(cfg({ seed })), hurt = (): void => { s.fighters[0].cuts[Spot.LeftEye] = 1; s.fighters[0].swelling[Spot.LeftEye] = 1; s.fighters[0].body.bleed = 1; };
      hurt(); run(s, 30 * 60 + BREAK.doctor + 5, undefined, hurt);
      if (s.finish === Finish.DoctorStoppage) { stopped++; expect(s.winner).toBe(1); }
    }
    expect(stopped).toBeGreaterThan(0); expect(stopped).toBeLessThan(9);
  });
  it('forfeit and disconnect give the fight to the one who stayed', () => {
    const s = createMatch(cfg()); endByForfeit(s, 0, Finish.Forfeit); expect(s.winner).toBe(1);
    run(s, STOPPED_TICKS + 5); expect(s.phase).toBe(MatchPhase.Over); expect(s.finish).toBe(Finish.Forfeit);
    endByForfeit(s, 1, Finish.Disconnect); expect(s.winner).toBe(1);
  });
});

describe('judges', () => {
  type St = Partial<MatchState['fighters'][0]['stats']>;
  const work = (a: St, b: St): MatchState => { const s = createMatch(cfg()); Object.assign(s.fighters[0].stats, a); Object.assign(s.fighters[1].stats, b); return s; };
  it('clear, dominant and level rounds', () => {
    expect(scoreRound(work({ damage: 8, sigLanded: 20 }, { damage: 4, sigLanded: 14 }), JUDGE_EYES[0], 1)).toEqual([10, 9]);
    expect(scoreRound(work({ damage: 4 }, { damage: 20, sigLanded: 40, knockdowns: 2 }), JUDGE_EYES[0], 0)).toEqual([8, 10]);
    expect(scoreRound(work({ damage: 3, aggression: 10 }, { damage: 3, aggression: 30 }), JUDGE_EYES[0], 0.4)).toEqual([9, 10]);
    expect(scoreRound(work({ damage: 3, controlTicks: 900 }, { damage: 3 }), JUDGE_EYES[0], 0)).toEqual([10, 9]);
    expect(scoreRound(work({ damage: 1 }, { damage: 45, sigLanded: 60, knockdowns: 3 }), JUDGE_EYES[0], 0)).toEqual([7, 10]);
  });
  it('unanimous, split, majority and draw', () => {
    expect(decide([[30, 27], [29, 28], [30, 27]])).toEqual({ finish: Finish.UnanimousDecision, winner: 0 });
    expect(decide([[29, 28], [28, 29], [27, 30]])).toEqual({ finish: Finish.SplitDecision, winner: 1 });
    expect(decide([[28, 28], [29, 28], [29, 28]])).toEqual({ finish: Finish.MajorityDecision, winner: 0 });
    expect(decide([[28, 28], [28, 28], [29, 28]])).toEqual({ finish: Finish.Draw, winner: -1 });
    expect(decide([[29, 28], [28, 29], [28, 28]])).toEqual({ finish: Finish.Draw, winner: -1 });
  });
});

describe('referee', () => {
  it('never stands inside a fighter or outside the cage, and keeps a view, under fuzzed play', () => {
    let overlap = 0, blind = 0, n = 0, worst = 9;
    for (let seed = 1; seed <= 4; seed++) {
      const s = createMatch(cfg({ seed, roundSeconds: 120 }));
      run(s, 60 * 115, (t) => [mash((t >> 4) + seed * 77777), mash((t >> 4) + 5000 + seed * 99999)], () => {
        if (s.phase !== MatchPhase.Fighting || s.rules.stopIn) return;
        n++; expect(refereeOk(s)).toBe(true);
        const near = Math.min(...s.fighters.map((f) => Math.hypot(f.x - s.ref.x, f.z - s.ref.z)));
        worst = Math.min(worst, near); if (near < 0.7) overlap++;
        const g = Math.hypot((s.fighters[0].x + s.fighters[1].x) / 2 - s.ref.x, (s.fighters[0].z + s.fighters[1].z) / 2 - s.ref.z);
        if (g > 3.6) blind++;
      });
    }
    expect(n).toBeGreaterThan(3000);
    expect(overlap / n, `closest ${worst.toFixed(2)} m`).toBeLessThan(0.002); expect(blind / n).toBeLessThan(0.03);
  });
  it('stands a pinned pair up without a cut, from every position on the floor, and nobody vanishes at the bell', () => {
    for (const pos of [Pos.FullGuard, Pos.ClosedGuard, Pos.HalfGuard, Pos.ButterflyGuard, Pos.SideControl, Pos.Mount, Pos.NorthSouth, Pos.KneeOnBelly, Pos.BackControl, Pos.BackMount, Pos.Turtle, Pos.OpenGuardStanding, Pos.SeatedFence, Pos.SprawlPos]) for (const bell of [false, true]) {
      const s = createMatch(cfg({ roundSeconds: 120 })); placeInPosition(s, pos, 0); s.grapple.stall = bell ? 0 : 5000; if (bell) s.clock = 3; let step = 0, up = 0;
      for (let t = 0; t < 200; t++) { const was = s.fighters.map((f) => [f.x, f.z]); stepMatch(s, [N, N]); s.fighters.forEach((f, i) => { step = Math.max(step, Math.hypot(f.x - was[i][0], f.z - was[i][1])); }); if (!up && !s.grapple.pos) up = t; }
      expect(step, `${Pos[pos]} ${bell ? 'bell' : 'referee'}`).toBeLessThan(0.05); expect(up, Pos[pos]).toBeGreaterThan(0); const [a, b] = s.fighters; expect(Math.hypot(a.x - b.x, a.z - b.z), Pos[pos]).toBeGreaterThan(bell ? 0.8 : 1.2);
    }
  });
  it('lets a man in the air land and a choke go at the bell, then has both walk to their corners', () => {
    for (const [what, set] of [
      ['takedown, late', (s) => { placeInPosition(s, Pos.BodyLock, 0); stepMatch(s, [{ ...N, b: Btn.Grapple, mz: 0, mx: 127 }, N]); for (let t = 0; t < 45; t++) stepMatch(s, [N, N]); }],
      ['takedown, early', (s) => { placeInPosition(s, Pos.BodyLock, 0); stepMatch(s, [{ ...N, b: Btn.Grapple, mz: 0, mx: 127 }, N]); for (let t = 0; t < 6; t++) stepMatch(s, [N, N]); }],
      ['choke', (s) => { placeInPosition(s, Pos.BackControl, 0); expect(placeSubmission(s, Sub.RearNakedChoke, 0, () => {})).toBe(true); }],
    ] as [string, (s: MatchState) => void][]) {
      const s = createMatch(cfg({ roundSeconds: 120 })); set(s); expect(s.grapple.pos !== 0 && (s.grapple.move !== 0 || s.grapple.sub.id !== 0), what).toBe(true); s.clock = 1;
      const td = s.fighters.map((f) => f.stats.tdLanded); let step = 0;
      for (let t = 0; t < 60 * 9; t++) { const was = s.fighters.map((f) => [f.x, f.z]); stepMatch(s, [N, N]); s.fighters.forEach((f, i) => { step = Math.max(step, Math.hypot(f.x - was[i][0], f.z - was[i][1])); }); if (t === 240) expect(s.grapple.pos, what).toBe(0); }
      expect(step, what).toBeLessThan(0.06); expect(s.fighters.map((f) => f.stats.tdLanded)).toEqual(td); s.fighters.forEach((f, i) => { expect(f.mode).toBe(Mode.Walkout); expect(Math.abs(f.z - (i ? 3.65 : -3.65)), what).toBeLessThan(0.1); });
    }
  });
  it('tells stalled grapplers to work, then separates them', () => {
    const s = createMatch(cfg({ roundSeconds: 120 })), seen: number[] = [];
    for (let t = 0; t < 60 * 40; t++) {
      if (t >= 10 && !seen.includes(RefSignal.Separate)) { s.grapple.pos = 1; s.grapple.stall = t - 10; s.fighters.forEach((f) => { f.mode = Mode.Grappling; }); }
      stepMatch(s, [N, N], (e) => { if (e.type === 'ref') seen.push(e.signal); });
      if (seen.includes(RefSignal.Separate)) break;
    }
    expect(seen).toContain(RefSignal.Work); expect(seen).toContain(RefSignal.Separate);
    // letting go is a movement, not a cut: nobody travels faster than a man can, and in under a second they stand apart
    let step = 0; for (let t = 0; t < 60 && s.grapple.pos; t++) { const was = s.fighters.map((f) => [f.x, f.z]); stepMatch(s, [N, N]); s.fighters.forEach((f, i) => { step = Math.max(step, Math.hypot(f.x - was[i][0], f.z - was[i][1])); }); }
    expect(step).toBeLessThan(0.05); expect(s.grapple.pos).toBe(0);
    expect(s.fighters[0].mode).toBe(Mode.Standing);
    expect(Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z)).toBeGreaterThan(1.2);
  });
});

it('state keeps its shape and replays through every phase', () => {
  const play = (): [number, number] => {
    const s = createMatch(cfg({ intro: true, roundSeconds: 12 })), n = flatten(s).length;
    run(s, 60 * 220, (t) => [mash(t >> 3), mash((t >> 3) + 777)]);
    expect(flatten(s).length).toBe(n);
    return [hashState(s), s.tick];
  };
  expect(play()).toEqual(play());
});
