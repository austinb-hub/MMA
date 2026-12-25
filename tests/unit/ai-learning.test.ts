/** Does the CPU learn the person in front of it, does that cost it something, and does it stay honest about it? */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { Opponent } from '../../src/sim/ai/model';
import { ROSTER } from '../../src/data/roster';
import { ActionKind, HitResult, MatchPhase, Phase, StrikeId } from '../../src/shared/ids';
import type { FighterDef } from '../../src/shared/fighter';
import type { MatchState } from '../../src/shared/state';
import { runBundled } from '../bundled/run';
import { HABITS, HANDS, person } from '../../tools/probe/players';
import { Way, type HabitJob, type HabitReport, type Try } from '../../tools/probe/habitsJob';

const PAIRS: [number, number][] = [[0, 1], [1, 0], [2, 0], [3, 1], [4, 6], [5, 4], [6, 5], [7, 6], [0, 3], [1, 2], [6, 4], [5, 7]];
const play = (habit: string, n: number, level = 2): Promise<HabitReport[]> => runBundled<HabitJob, HabitReport>('tools/probe/habitsJob.ts', Array.from({ length: n }, (_, k) => ({ habit, hand: 'expert', level, me: PAIRS[k % 12][0], cpu: PAIRS[k % 12][1], seed: 9000 + k * 37, secs: 120, rounds: 3 })));
const share = (l: Try[], ...w: Way[]): number => l.filter((t) => w.includes(t.way)).length / Math.max(1, l.length), landed = (l: Try[]): number => share(l, Way.Clean, Way.Partial);
const wins = (r: HabitReport[]): number => r.reduce((x, q) => x + q.won, 0) / r.length;

/** Feeds a model the strikes of a man who throws `list` over and over from where he stands. */
function shown(o: Opponent, s: MatchState, list: StrikeId[]): void {
  const f = s.fighters[1];
  for (const id of list) { for (let t = 1; t < 90; t++) { s.tick++; const on = t < 50; o.observe(s, { tick: s.tick - 14, x: f.x, z: f.z, vx: 0, vz: 0, yaw: f.yaw, stance: 0, mode: 0, modeT: 0, kind: on ? ActionKind.Strike : 0, strike: on ? id : 0, phase: !on ? 0 : t < 24 ? Phase.Startup : t < 27 ? Phase.Active : Phase.Recovery, t: on ? t : 0, startup: 24, resolved: t < 27 ? -1 : HitResult.Clean, dir: 0, guard: 0, headMove: 0, hy: 0, hurt: 0, tired: 0, open: 0, worn: 0, legs: 0, body: 0, pos: 0, move: 0, mover: 0, mt: 0, mdur: 0, sub: 0, subStage: 0, ax: 0, ay: 0, dx: 0, dy: 0, wx: 0, wz: 0 }); } }
}

describe('CPU learns the person in front of it', () => {
  it('checks a low kick spammer more and more, and he lands less', async () => {
    const t = (await play('lowKick', 24)).flatMap((r) => r.tries), first = t.filter((x) => x.n < 3), later = t.filter((x) => x.n >= 8);
    expect(share(later, Way.Checked)).toBeGreaterThan(share(first, Way.Checked) + 0.1); expect(share(later, Way.Checked)).toBeGreaterThan(0.3);
    expect(landed(later)).toBeLessThan(landed(first));
  }, 120000);
  it('mixing beats doing one thing, at contender and at champion', async () => {
    for (const level of [2, 3]) { const [mix, low, over] = [wins(await play('mixer', 24, level)), wins(await play('lowKick', 24, level)), wins(await play('overhand', 24, level))]; expect(mix, `level ${level}`).toBeGreaterThan(low + 0.1); expect(mix, `level ${level}`).toBeGreaterThan(over + 0.1); }
  }, 240000);
  it('believes in a habit after a few, is wrong for a while when it changes, and comes round', () => {
    const s = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), o = new Opponent(0, 0.8), low = o.top, L = StrikeId.RearLowKick, H = StrikeId.Overhand; void low;
    shown(o, s, [L]); expect(o.sure).toBeLessThan(0.2);
    shown(o, s, [L, L, L]); const kind = o.top, sure = o.sure; expect(sure).toBeGreaterThan(0.2);
    shown(o, s, Array(10).fill(L)); expect(o.sure).toBeGreaterThan(sure);
    shown(o, s, [H, H]); expect(o.top).toBe(kind);              // still looking for the kick
    shown(o, s, Array(12).fill(H)); expect(o.top).not.toBe(kind); // and now for the other thing
  });
  it('remembers plain numbers, starts a rematch with half of them, and refuses rubbish', () => {
    const s = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }), o = new Opponent(0, 1); shown(o, s, Array(12).fill(StrikeId.RearLowKick));
    const l = JSON.parse(JSON.stringify(o.remember())); expect(l.n.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))).toBe(true);
    const again = new Opponent(0, 1, l), fresh = new Opponent(0, 1), one = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }); shown(again, one, [StrikeId.RearLowKick]);
    const two = createMatch({ seed: 1, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }); shown(fresh, two, [StrikeId.RearLowKick]);
    expect(again.sure).toBeGreaterThan(fresh.sure + 0.2);
    for (const bad of [{ v: 1, n: [1, 2] }, { v: 1, n: l.n.map(() => NaN) }, { v: 2, n: l.n }] as never[]) expect(new Opponent(0, 1, bad).remember()).toEqual(new Opponent(0, 1).remember());
  });
  it('is the same fight twice, says what it knows, and costs little', () => {
    const run = (): { h: number; us: number; text: string } => {
      const s = createMatch({ seed: 77, weightClass: 0, fighters: [0, 3], rounds: 2, roundSeconds: 60 }), man = person(HABITS.lowKick, HANDS.expert, 5), cpu = createCpu(1, 2, 8); let h = 0, ms = 0, n = 0, text = '';
      while (s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Stopped && n < 9000) { const a = performance.now(), i = cpu.think(s); ms += performance.now() - a; n++; h = (Math.imul(h, 31) + i.b * 7 + i.mx * 3 + i.mz) | 0; text ||= cpu.insight().find((q) => q.habit === 'lowKick' && q.sure > 0.5)?.text ?? ''; stepMatch(s, [man(s, 0), i]); }
      return { h, us: (1000 * ms) / n, text };
    };
    const a = run(), b = run(); expect(a.h).toBe(b.h); expect(a.text).toContain('low kick'); expect(Math.min(a.us, b.us)).toBeLessThan(400);
  }, 60000);
  it('plays, and plays against, bodies and styles nobody has made yet', () => {
    const roster = ROSTER as FighterDef[], size = roster.length, base = roster[6];
    const make = (id: string, p: Partial<FighterDef['physique']>, a: Partial<FighterDef['attr']>, st: Partial<FighterDef['style']>): number => roster.push({ ...base, id, physique: { ...base.physique, ...p }, attr: { ...base.attr, ...a }, style: { ...base.style, ...st } }) - 1;
    try {
      const odd = [make('long', { heightM: 2.05, reachM: 2.25, massKg: 90, legM: 1.2 }, {}, {}), make('short', { heightM: 1.6, reachM: 1.58, massKg: 125, legM: 0.8 }, {}, {}), make('grappler', {}, { takedowns: 99, clinch: 95, handSpeed: 30, kickSpeed: 20 }, { takedownBias: 1, clinchBias: 1, subBias: 1, kickBias: 0 }), make('kicker', {}, { kickSpeed: 99, takedowns: 0, clinch: 5 }, { kickBias: 1, takedownBias: 0, clinchBias: 0, subBias: 0 })];
      for (const [k, x] of odd.entries()) for (const level of [1, 3] as Level[]) { const y = odd[(k + 1) % 4], s = createMatch({ seed: 5 + k, weightClass: base.weightClass, fighters: [x, y], rounds: 1, roundSeconds: 90 }), c = [createCpu(0, level, k), createCpu(1, level, k + 9)]; while (s.phase !== MatchPhase.Over) stepMatch(s, [c[0].think(s), c[1].think(s)]); expect(s.finish).toBeGreaterThan(0); expect(s.fighters[0].stats.thrown + s.fighters[0].stats.tdAttempts + s.fighters[0].stats.controlTicks, roster[x].id).toBeGreaterThan(0); }
    } finally { roster.length = size; }
  }, 60000);
});
