/**
 * OWNER: Agent 5. The CPU opponent. It produces InputFrames and nothing else: it holds the same buttons a player
 * has, sees the other fighter late, and is deterministic from what it has seen plus its seed. See docs/AI.md.
 */
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { MatchPhase, Mode, Region } from '../../shared/ids';
import { hypot2 } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { Dice, Senses } from './senses';
import { Standing } from './standing';
import { Ground } from './ground';

/** 0 sparring, 1 regional, 2 contender, 3 champion. */
export type Level = 0 | 1 | 2 | 3;
export interface Skill {
  /** Ticks between something happening and noticing it. Practised people manage about 200 ms for a simple choice. */
  delay: number;
  /** Chance of doing something about a strike it saw. */
  defend: number;
  /** Chance of timing a parry or catch instead of just covering. */
  timing: number;
  /** Longest combination. */
  combo: number;
  pace: number;
  /** Error when judging distance, metres. */
  range: number;
  feint: number; punish: number;
  /** 0..1 quality of grappling decisions. */
  grapple: number;
  /** 0..1 reading habits, damage, the clock and the stance match-up. */
  reads: number;
}
export const SKILLS: readonly Skill[] = [
  { delay: 24, defend: 0.22, timing: 0, combo: 2, pace: 0.5, range: 0.16, feint: 0, punish: 0.08, grapple: 0.15, reads: 0 },
  { delay: 18, defend: 0.5, timing: 0.2, combo: 2, pace: 0.72, range: 0.09, feint: 0.02, punish: 0.3, grapple: 0.42, reads: 0.3 },
  { delay: 14, defend: 0.75, timing: 0.5, combo: 3, pace: 0.92, range: 0.05, feint: 0.06, punish: 0.62, grapple: 0.7, reads: 0.65 },
  { delay: 12, defend: 0.95, timing: 0.8, combo: 4, pace: 1.12, range: 0.02, feint: 0.1, punish: 1, grapple: 0.95, reads: 1 },
];
export interface Cpu { think(s: MatchState): InputFrame }

export function createCpu(who: 0 | 1, level: Level, seed: number): Cpu {
  const k = SKILLS[level], dice = new Dice(seed ^ Math.imul(who + 1, 0x9e3779b1)), senses = new Senses(who, k.delay);
  let standing: Standing | null = null, ground: Ground | null = null, mode = -1;
  const out = (b: number, mx = 0, mz = 0): InputFrame => ({ b, mx, mz });
  return {
    think(s) {
      const me = s.fighters[who], seen = senses.look(s);
      standing ??= new Standing(who, me.def, k, dice); ground ??= new Ground(who, me.def, k, dice);
      if (s.phase !== MatchPhase.Fighting) {
        mode = -1;
        // Its corner will not send it out to be hurt.
        if (s.phase === MatchPhase.RoundBreak && me.body.trauma > 0.97 && me.body.knockdowns >= 5 && level < 3) return out(Btn.Disengage);
        // Always happy to get on with it.
        return out(s.phaseT > 100 && s.phaseT % 30 === 0 ? Btn.LeadPunch : 0);
      }
      if (me.mode !== mode) { standing.reset(mode === Mode.Grappling); ground.reset(); mode = me.mode; }
      if (me.mode === Mode.Grappling) return ground.step(s, seen);
      if (me.mode === Mode.KnockedDown) return down(s);
      if (me.mode !== Mode.Standing) return out(0);
      return standing.think(s, seen);
    },
  };
  /** On the canvas with him still standing: cover, kick him off, get up when the legs come back. */
  function down(s: MatchState): InputFrame {
    const me = s.fighters[who], o = senses.ago(k.delay), st = ROSTER[me.def].style, dist = hypot2(o.x - me.x, o.z - me.z);
    if (me.downT > 0) return dist < 1.4 && me.modeT > 30 && me.body.stun < 0.5 && dice.chance(0.02 * k.pace) ? out(Btn.RearKick) : out(Btn.Guard);
    // A guard player is in no hurry to give the floor back.
    // ...unless a body shot put him there: the referee gives a man folded by one four seconds to get up.
    if (st.subBias > 0.8 && me.modeT < 260 && me.body.stun < 0.4 && me.react.region !== Region.Body) return dice.chance(0.015) ? out(Btn.RearKick) : out(Btn.Guard);
    return out(Btn.Guard | Btn.Disengage, -127);
  }
}
