/**
 * OWNER: Agent 5. The CPU opponent. It produces InputFrames and nothing else: it holds the same buttons a player
 * has, sees the other fighter late, and is deterministic from what it has seen plus its seed. See docs/AI.md.
 */
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { ActionKind, MatchPhase, Mode, Region } from '../../shared/ids';
import { hypot2 } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { INTRO } from '../match/timing';
import { Dice, Senses, type Sight } from './senses';
import { Standing } from './standing';
import { Ground } from './ground';
import { Opponent, insights, type Insight, type Learned } from './model';
export type { Insight, Learned } from './model';

/** 0 sparring, 1 regional, 2 contender, 3 champion. */
export type Level = 0 | 1 | 2 | 3;
export interface Skill {
  /** Ticks between something happening and noticing it. Practised people manage about 200 ms for a simple choice. */
  delay: number;
  /** Chance of doing something about a strike it saw. */
  defend: number;
  /** The same for a high kick, which is the slowest thing there is to see and the worst to miss. */
  high: number;
  /** Chance of timing a parry or catch instead of just covering. */
  timing: number;
  /** Longest combination. */
  combo: number;
  pace: number;
  /** Strikes a minute he means to throw in a two-minute round, whatever the other man does. Longer rounds are paced. */
  busy: number;
  /** Error when judging distance, metres. */
  range: number;
  /** 0..1 how readily he puts everything into one, starting or answering, and how hard he goes after a hurt man. */
  heavy: number;
  feint: number; punish: number;
  /** 0..1 quality of grappling decisions. */
  grapple: number;
  /** 0..1 reading damage, the clock and the stance match-up. */
  reads: number;
  /** 0..1 how fast he works out what the other man likes to do, and how far he trusts it. */
  learn: number;
  /** Chance of seeing the favourite when something that starts like it comes. The price of expecting things. */
  fooled: number;
  /** Chance of the right answer to something he was sure would come. Never all of them. */
  best: number;
}
export const SKILLS: readonly Skill[] = [
  { delay: 24, defend: 0.08, high: 0.4, timing: 0, combo: 2, pace: 0.27, busy: 37, heavy: 0, range: 0.16, feint: 0, punish: 0.08, grapple: 0.08, reads: 0, learn: 0.12, fooled: 0.5, best: 0.4 },
  { delay: 23, defend: 0.09, high: 0.55, timing: 0.05, combo: 2, pace: 0.6, busy: 36, heavy: 0.03, range: 0.15, feint: 0.01, punish: 0.1, grapple: 0.14, reads: 0.1, learn: 0.3, fooled: 0.6, best: 0.48 },
  { delay: 16, defend: 0.38, high: 0.78, timing: 0.4, combo: 3, pace: 0.72, busy: 33, heavy: 0.28, range: 0.05, feint: 0.06, punish: 0.36, grapple: 0.62, reads: 0.6, learn: 0.85, fooled: 0.9, best: 0.83 },
  { delay: 11, defend: 0.7, high: 0.92, timing: 0.9, combo: 4, pace: 0.86, busy: 33, heavy: 0.5, range: 0.02, feint: 0.1, punish: 0.8, grapple: 0.95, reads: 1, learn: 1, fooled: 0.85, best: 0.95 },
];
export interface Cpu {
  think(s: MatchState): InputFrame;
  /** What it knows about the other man by now, as plain numbers. Give it to the next `createCpu` for a rematch against the same person. */
  remember(): Learned;
  /** What it has worked out, in words for the other corner, best known first. For the panel between rounds. */
  insight(): Insight[];
}

/**
 * Nobody is the same man every night. How sharp, how busy and how reckless he is today is drawn once, from the seed, around what his level says: his best
 * night touches the level above, his worst the one below. Without it the better match-up won nine times in ten, and the person met exactly the same opponent every evening.
 */
const NIGHT = { form: 0.45, temper: 0.25 };
function tonight(k: Skill, dice: Dice): Skill {
  const form = dice.range(-1, 1) * NIGHT.form, temper = dice.range(-1, 1) * NIGHT.temper;
  return { ...k, defend: k.defend * (1 + form), punish: k.punish * (1 + form), timing: Math.min(1, k.timing * (1 + form)), grapple: Math.min(1, k.grapple * (1 + 0.5 * form)), range: k.range * (1 - form), busy: k.busy * (1 + 0.5 * temper), heavy: Math.min(1, k.heavy * (1 + 1.5 * temper)) };
}

export function createCpu(who: 0 | 1, level: Level, seed: number, learned?: Learned | null): Cpu {
  const dice = new Dice(seed ^ Math.imul(who + 1, 0x9e3779b1)), k = tonight(SKILLS[level], dice), senses = new Senses(who, k.delay), opp = new Opponent(who, k.learn, learned);
  let leaving = 0, exit = 1, burned = 0, seenGlove = 0; let standing: Standing | null = null, ground: Ground | null = null, mode = -1, phase = -1;
  const out = (b: number, mx = 0, mz = 0): InputFrame => ({ b, mx, mz });
  return {
    remember: () => opp.remember(), insight: () => insights(opp),
    think(s) {
      const me = s.fighters[who], seen = senses.look(s);
      standing ??= new Standing(who, me.def, s.fighters[1 - who].def, k, dice, opp); ground ??= new Ground(who, me.def, k, dice, opp);
      if (s.phase === MatchPhase.RoundBreak && phase !== s.phase) opp.corner(); phase = s.phase;
      if (s.phase !== MatchPhase.Fighting) {
        mode = -1;
        // Its corner will not send it out to be hurt.
        if (s.phase === MatchPhase.RoundBreak && me.body.trauma > 0.97 && me.body.knockdowns >= 5 && level < 3) return out(Btn.Disengage);
        // Never in a hurry itself, but if you want to get on with it, so does he.
        const agree = s.phaseT > 100 && s.phaseT % 24 === 0 && (s.readyMask >> (1 - who)) & 1 ? Btn.Guard : 0;
        return out(agree | (s.phase === MatchPhase.Intro && glove(s) ? Btn.LeadPunch : 0));
      }
      const news = opp.observe(s, seen);
      if (me.mode !== mode) { standing.reset(mode === Mode.Grappling); ground.reset(); mode = me.mode; }
      if (me.mode === Mode.Grappling) return ground.step(s, seen);
      if (me.mode === Mode.KnockedDown) return down(s);
      if (me.mode !== Mode.Standing) return out(0);
      return spare(s, seen, standing.think(s, seen, news));
    },
  };
  /** Gloves: most hold theirs out when they are told to, some wait for yours, a joker takes it away again, and now and then there is one who does not want to be friends. Fool him once and that was it. */
  function glove(s: MatchState): boolean {
    const mood = (Math.imul(seed ^ 0x51f15e, 0x9e3779b1) >>> 0) % 100, r = s.rules, a = s.fighters[0], b = s.fighters[1], yours = r.gloves[1 - who], mine = r.gloves[who];
    if (r.gloveT === 0) burned = 0; if (r.glove === 3 - who && r.gloveT > 0) burned = 1; if (hypot2(a.x - b.x, a.z - b.z) > 1.6 || s.phaseT < INTRO.centre || burned || mood >= 82) return false;
    if (r.glove === 1) return s.tick - r.gloveT < 16; seenGlove = yours > 6 ? seenGlove + 1 : 0; const answers = seenGlove > 9 + (mood % 11);
    if (mood < 45) return answers || s.phaseT >= INTRO.touch + 20 + mood; if (mood < 68) return answers;
    // the joker: out it comes, and just before the two meet it is gone; then, all right, the real one
    if (r.glove === 2 + who) return s.tick - r.gloveT > 55 && answers; return answers && !(mine >= 11);
  }
  /** Arms that have taken too much are no place to hide: whoever knows it leaves before they come down, or while they are down. */
  function spare(s: MatchState, seen: Sight, f: InputFrame): InputFrame {
    const me = s.fighters[who], near = hypot2(seen.x - me.x, seen.z - me.z) < 1.7, limit = 0.95 - 0.27 * k.reads;
    if (k.reads > 0 && leaving === 0 && near && (me.guardOut > 0 || (f.b & Btn.Guard) !== 0 && me.guardWear > limit)) { leaving = 40; exit = dice.chance(0.5) ? 1 : -1; }
    if (leaving === 0) return f; leaving--;
    if (!near || me.action.kind !== ActionKind.None || (f.b & ~(Btn.Guard | Btn.Body)) !== 0) return f;
    return out(leaving === 38 && me.stamina > 0.25 ? Btn.Burst : 0, -127, exit * 80);
  }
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
