/**
 * Somebody who walks up and throws one kick, over and over: how often does the computer lose to him, and what stops the kick?
 *   npx tsx tools/probe/headkick.ts [--fights 24] [--levels 0,1,2,3] [--kick head|body|low|lead] [--every 1: ticks between kicks] [--mix 1: works with his hands, high and low, in between]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ActionKind, Guard, HitResult, MatchPhase, Mode, StrikeId } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { STRIKES, rangeScale } from '../../src/sim/combat';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('fights', '24'), KICK = opt('kick', 'head'), EVERY = +opt('every', '1'), MIX = opt('mix', '0') === '1';
const [B, ID] = KICK === 'head' ? [Btn.RearKick | Btn.Power, StrikeId.RearHeadKick] : KICK === 'lead' ? [Btn.LeadKick | Btn.Power, StrikeId.LeadHeadKick] : KICK === 'body' ? [Btn.RearKick | Btn.Mod, StrikeId.RearBodyKick] : [Btn.RearKick, StrikeId.RearLowKick];
const PAIRS = ROSTER.slice(0, 14).flatMap((x, i) => ROSTER.slice(0, 14).map((y, j) => [i, j] as [number, number]).filter(([p, q]) => p !== q && ROSTER[p].weightClass === ROSTER[q].weightClass));
for (const level of opt('levels', '0,1,2,3').split(',').map(Number) as Level[]) {
  let dropsByKick = 0, won = 0, early = 0, lost = 0, kicks = 0, secs = 0, dropped = 0; const by: Record<string, number> = {}, guard: Record<string, number> = {};
  for (let n = 0; n < N; n++) {
    const F = PAIRS[(n * 7) % PAIRS.length], s = createMatch({ seed: 100 + n, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 120 }), cpu = createCpu(1, level, 7 + n); let next = 0, t = 0, was = 0;
    for (; t < 40000 && s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Stopped; t++) {
      const f = s.fighters[0], o = s.fighters[1], d = Math.hypot(o.x - f.x, o.z - f.z) / rangeScale(ROSTER[f.def], true); const me: InputFrame = { b: 0, mx: 0, mz: 0 };
      if (s.phase !== MatchPhase.Fighting) me.b = 0; else if (s.grapple.pos) { me.b = s.tick % 24 < 2 ? Btn.Disengage : 0; me.mx = -127; } else if (f.mode !== Mode.Standing) me.b = Btn.Guard; else if (o.mode !== Mode.Standing) { me.mx = d > 0.7 ? 127 : 0; me.b = d < 1 && s.tick % 8 === 0 ? Btn.RearPunch : 0; } else { me.mx = d > STRIKES[ID].bestRange + 0.08 ? 127 : d < 0.8 ? -90 : 0; if (d < STRIKES[ID].bestRange + 0.16 && f.action.kind === ActionKind.None && s.tick >= next && s.tick % 2) { me.b = B; next = s.tick + EVERY; } else if (MIX && s.tick % 2 && f.action.kind === ActionKind.None && s.tick < next - 40 && f.stamina > 0.5) { const q = Math.floor(s.tick / 34) % 5; me.mx = d > 0.95 ? 127 : 0; if (d < 1.12) me.b = q === 0 ? Btn.LeadPunch : q === 1 ? Btn.RearPunch | Btn.Body : q === 2 ? Btn.LeadPunch | Btn.Body : q === 3 ? Btn.RearKick : 0; } }
      stepMatch(s, [me, cpu.think(s)], (e) => { if (e.type === 'contact' && e.who === 0 && e.strike === ID) { kicks++; by[HitResult[e.result]] = (by[HitResult[e.result]] ?? 0) + 1; const v = s.fighters[1], g = v.guard === Guard.High ? 'high' : v.guard === Guard.Low ? 'low' : v.action.kind === ActionKind.Strike ? 'punching' : 'hands down'; guard[g] = (guard[g] ?? 0) + 1; } if (e.type === 'knockdown' && e.who === 1) dropped++; if ((e.type === 'knockdown' || e.type === 'rocked') && e.who === 1 && s.fighters[0].action.strike === ID) dropsByKick++; }); was = s.tick;
    }
    secs += t / 60; if (s.winner === 0) { won++; if (s.phase === MatchPhase.Stopped) early++; } else if (s.winner === 1) lost++;
  }
  const pc = (o: Record<string, number>): string => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(100 * v / Math.max(1, kicks)).toFixed(0)}%`).join(' '); console.log(`level ${level}: wins ${(100 * won / N).toFixed(0)}% (early ${(100 * early / N).toFixed(0)}%), after ${(secs / N).toFixed(0)} s, ${(kicks / N).toFixed(1)} kicks a fight, knockdowns ${(dropped / N).toFixed(1)}, of clean or partial kicks ${(100 * dropsByKick / Math.max(1, (by.Clean ?? 0) + (by.Partial ?? 0))).toFixed(0)}% rock or drop him | kicks: ${pc(by)} | he has: ${pc(guard)}`);
}
