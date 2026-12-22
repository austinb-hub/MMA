/** What each kind of damage takes away. Fighter 0 of each division with one thing wrong at a time.   npx tsx tools/probe/hurt.ts */
import { createMatch, stepMatch } from '../../src/sim';
import { StrikeOutcome, applyStrike, mobility, resolveStrikeTiming } from '../../src/sim/combat';
import { StrikeId as S } from '../../src/shared/ids';
import { Btn, type InputFrame } from '../../src/shared/input';
import type { MatchState } from '../../src/shared/state';
const N: InputFrame = { b: 0, mx: 0, mz: 0 }, t = { startup: 0, active: 0, recovery: 0 };
const mk = (seed: number, hurt: (s: MatchState) => void, d = 1.15, who: [number, number] = [0, 1]): MatchState => { const s = createMatch({ seed, weightClass: 0, fighters: who, rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -d / 2; s.fighters[1].z = d / 2; hurt(s); return s; };
const mean = (n: number, f: (i: number) => number): number => { let v = 0; for (let i = 0; i < n; i++) v += f(i); return v / n; };
const CASES: [string, (s: MatchState) => void][] = [['fresh', () => {}], ['lead leg 0.5', (s) => { s.fighters[0].body.leftLeg = 0.5; }], ['lead leg 0.9', (s) => { s.fighters[0].body.leftLeg = 0.9; }], ['rear leg 0.5', (s) => { s.fighters[0].body.rightLeg = 0.5; }], ['body 0.5', (s) => { s.fighters[0].body.body = 0.5; }], ['arms 0.4', (s) => { s.fighters[0].body.leftArm = s.fighters[0].body.rightArm = 0.4; }], ['trauma 0.6', (s) => { s.fighters[0].body.trauma = 0.6; }], ['rocked', (s) => { s.fighters[0].body.stun = 0.5; s.fighters[0].body.stunTicks = 200; }], ['eye shut', (s) => { s.fighters[0].swelling[1] = 1; }], ['stamina 0.3', (s) => { s.fighters[0].stamina = 0.3; }], ['stamina 0', (s) => { s.fighters[0].stamina = 0; s.fighters[0].staminaMax = 0.4; }]];
console.log(''.padEnd(14) + ['move', 'jab', 'low kick', 'cross dmg', 'kick dmg', 'leaks', 'slip cm', 'stun/KD %', 'breath/10s'].map((x) => x.padStart(11)).join(''));
for (const [n, h] of CASES) {
  const s = mk(1, h), T = (id: S): number => { resolveStrikeTiming(s, 0, id, 0.5, t); return t.startup; };
  const dmg = (id: S): number => mean(30, (i) => { const m = mk(i, h), b = m.fighters[0].stats.damage; applyStrike(m, 0, id, { flush: 0 }, () => {}); return m.fighters[0].stats.damage - b; });
  const blocks = mean(60, (i) => { const m = mk(i * 7, h, 1.15, [0, 1]); let r = 0; for (let k = 0; k < 45; k++) stepMatch(m, [{ b: Btn.Guard, mx: 0, mz: 0 }, k === 12 ? { b: Btn.LeadPunch | Btn.Mod, mx: 0, mz: 0 } : N], () => {}); r = m.fighters[1].stats.damage; return r; });
  const slip = ((): number => { const m = mk(1, h, 3); let x = 0; for (let k = 0; k < 12; k++) { stepMatch(m, [{ b: Btn.Head, mx: 0, mz: 127 }, N]); x = Math.max(x, m.fighters[0].hx); } return x * 100; })();
  const kd = mean(300, (i) => { const m = mk(i, h); return applyStrike(m, 1, S.LeadHook, { boost: 1.35, flush: 0.1 }, () => {}) >= StrikeOutcome.Rocked ? 100 : 0; });
  const br = ((): number => { const m = mk(1, h, 4); m.fighters[0].stamina = Math.min(m.fighters[0].stamina, 0.4); const b = m.fighters[0].stamina; for (let k = 0; k < 600; k++) stepMatch(m, [N, N]); return m.fighters[0].stamina - b; })();
  console.log(n.padEnd(14) + [`${(mobility(s.fighters[0]) * 100).toFixed(0)}%`, String(T(S.Jab)), String(T(S.RearLowKick)), dmg(S.Cross).toFixed(2), dmg(S.RearBodyKick).toFixed(2), blocks.toFixed(2), slip.toFixed(0), kd.toFixed(0), br.toFixed(2)].map((x) => x.padStart(11)).join(''));
}
