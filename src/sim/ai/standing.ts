/** Fighting on the feet: range, rhythm, combinations, defence, set-ups. */
import type { FighterDef } from '../../shared/fighter';
import { Btn, type InputFrame } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { ActionKind, Mode, Phase, StrikeId as S, Zone } from '../../shared/ids';
import { clamp, clamp01, dsin, hypot2, rightX, rightZ } from '../../shared/math';
import { CAGE_APOTHEM, secs } from '../../shared/constants';
import { ROSTER } from '../../data/roster';
import { limbSide, rangeScale } from '../combat/body';
import { STRIKES, isLegStrike } from '../combat/strikes';
import { alone, flowsInto } from '../combat/chain';
import { seqLength } from '../combat/comboBook';
import { fatigueOf, legDamage } from '../combat/condition';
import { effective } from '../match/judges';
import { fenceDistance } from '../cage';
import { COUNTERS, INTERCEPT, INSIDE, ENTRY_BITS, Entry, SWARM, firstReach, isEntry, minReach, pressFor, repertoire, type Beat, type Combo } from './combos';
import { Senses, type Dice, type Sight } from './senses';
import { BEAT_HIM, REPLY, answer, type Reaction } from './answers';
import { KIND, Kind, alike, type Opponent } from './model';
import type { Skill } from './index';

const kindOf = (b: Beat): Kind => (isEntry(b) ? (b === Entry.Double || b === Entry.Single ? Kind.Shot : Kind.Clinch) : KIND[b]);

export class Standing {
  private readonly def: FighterDef; private readonly armS: number; private readonly legS: number; private readonly combos: Combo[];
  private plan: Beat[] = []; private planT = 0; private planAt = 0; private sent = false; private feint = 0;
  private nextAttack = 70; private exit = 0;
  /** Ticks until, and left of, a step in that means nothing: half of striking is making him guess. */
  private probeIn = 90; private probe = 0;
  private react: Reaction | null = null; /** what he will do about the one after that */ private then: Reaction | null = null;
  /** Ticks before he guesses again, and how long he will still hold his own attack back to let the expected one come. */
  private guessWait = 60; private patience = 50; private turned = -1; private ready = false;
  /** The other man's reach against the average, as anybody can see it. */
  private readonly his: FighterDef; private readonly hisArm: number; private readonly hisLeg: number;
  /** 0..1 how well a shot, and a tie-up, should go for him against this man. */
  private readonly shoots: number; private readonly holds: number;
  /** How much this fighter wants to stay out of the other one's hands, 0..1. */
  private wary = 0;
  private want = 1.6; private circle = 1; private feetT = 0; /** ticks left of standing set, or (negative) of moving */ private set = 0; private bob = 0; private cover = 0;
  /** Ticks of covering up left after finishing his own attack: the hands come home before anything else. */
  private home = 0;
  /**
   * His own tempo. `done`: strikes of the last twenty seconds, fading; a try to grab counts for a few. `idle` 0..1: how far he is behind what he
   * means to throw. A man who stands there, backs off or circles gives him nothing to answer, and this is what makes him go anyway.
   */
  private done = -1; private idle = 0; private threw = 0;
  /** Ticks until he may think about the other foot in front again. */
  private stanceT: number;
  /** How long the other man has been in his chest, in ticks, forgotten at half speed. */
  private crowd = 0;

  constructor(private readonly who: 0 | 1, def: number, his: number, private readonly k: Skill, private readonly dice: Dice, private readonly opp: Opponent) {
    this.def = ROSTER[def]; this.his = ROSTER[his]; this.hisArm = rangeScale(this.his, false); this.hisLeg = rangeScale(this.his, true);
    const a = this.def.attr, b = this.his.attr; this.shoots = clamp01((a.takedowns - 40) / 30) * clamp01(0.45 + (a.takedowns - b.takedownDefense) * 0.015); this.holds = clamp01(0.4 + (a.clinch + 0.4 * a.strength - b.clinch - 0.4 * b.strength) * 0.025); this.armS = rangeScale(this.def, false); this.legS = rangeScale(this.def, true);
    this.combos = repertoire(this.def, k.combo); this.stanceT = dice.range(700, 2600);
  }
  /** Ticks before he looks to grab again. Everyone needs a moment after a scramble, and so does the other man. */
  private entryWait = 0; /** Nobody holds anybody in this fight. */ private only = false;
  /** `clinched`: we just came out of a tie-up or off the floor. */
  reset(clinched = false): void { if (clinched) this.entryWait = this.dice.range(360, 1100) * (1.25 - 0.8 * Math.max(this.def.style.takedownBias, this.def.style.subBias)); this.plan = []; this.react = null; this.nextAttack = this.dice.range(25, 70); this.exit = 0; this.then = null; this.ready = false; }

  /** `news`: a strike of his noticed on this tick, or 0. */
  think(s: MatchState, seen: Sight, news: number): InputFrame {
    this.only = s.rules.striking === 1;
    const me = s.fighters[this.who], out: InputFrame = { b: 0, mx: 0, mz: 0 }, d = this.def, st = d.style, dice = this.dice, now = s.tick;
    if (this.entryWait > 0) this.entryWait--;
    const o = Senses.project(seen, now), dist = hypot2(o.x - me.x, o.z - me.z), tired = fatigueOf(me), air = this.air = (this.ribs = me.body.body, seen.hurt) ? 1 : this.spare(me.stamina);

    this.beat(s); this.kicked *= 1 - 1 / 1500;
    if (seen.mode === Mode.KnockedDown || seen.mode === Mode.GettingUp) return this.hunt(s, seen, dist, out);
    if (news) this.watch(s, seen, dist, news); else if (!this.myTurn(s, dist)) this.expect(s, seen, o, dist);
    if (!this.react && this.then && now >= this.then.at - 3) { this.react = this.then; this.then = null; }
    const r = this.react;
    if (r && now >= r.at) {
      if (now < r.until) {
        // You cannot defend with a hand that is busy punching.
        if (me.action.kind !== ActionKind.Strike || me.action.phase === Phase.Recovery) { this.drop(); out.b = r.b; out.mx = r.mx; out.mz = r.mz; return out; }
      } else {
        this.react = null;
        // Made to miss or parried, he is open. Merely blocked, he may have another one on the way.
        const open = me.action.kind === ActionKind.Parry || (r.b === Btn.Head && me.react.t > 20) || (me.action.kind === ActionKind.CheckKick && me.react.t < 30);
        const base = 0.6 * this.k.punish, will = open ? base + (0.97 - base) * r.known : r.guess ? 0 : this.k.punish * (0.15 + 0.3 * st.counter + 0.85 * r.known);
        // The second one is on its way: hitting back now is walking into it, unless the first has left him stuck.
        if (open) this.then = null;
        if (r.counter && !this.then && dist < (1.5 + 0.2 * r.known) * this.armS + 0.05 && dice.chance(will * (0.4 + 0.6 * air) * (!open && this.q > 0.3 && this.opp.breather(now) < 14 ? 0.3 : 1))) this.begin(this.choose(s, open || r.known > 0.3 ? REPLY[r.kind] : COUNTERS, dist), now);
      }
    }
    // --- hurt: survive first
    if (me.body.stunTicks > 0) {
      this.drop();
      if (!this.only && dist < 1.1 && st.clinchBias + st.takedownBias > 0.3 && dice.chance(0.05 * this.k.punish) ) { out.b = Btn.Grapple; return out; }
      out.b = Btn.Guard; out.mx = -127; out.mz = this.roomSide(s) * 90; return out;
    }
    // A sparring partner covers up when he is hit and does not pour it on when you are.
    if (this.easy && (me.react.t < 40 || seen.hurt)) this.nextAttack = Math.max(this.nextAttack, seen.hurt ? 90 : 25);
    if (seen.hurt && !this.easy && !this.plan.length && dist < 2.4) { this.nextAttack = Math.min(this.nextAttack, dice.range(4, 16) + 70 * (1 - this.k.heavy)); }

    this.feet(s, seen, o, dist, tired, out);
    if (this.plan.length) return this.press(s, seen, dist, out);
    if (this.stanceT-- <= 0 && this.turnRound(s, dist)) { out.b = Btn.SwitchStance; return out; }

    // --- someone who wants to grab him is walking in: hit him on the way or be somewhere else
    // Somebody who only knows forward gets the same welcome.
    const wary = Math.max(this.wary, 1.4 * (this.opp.pressing - 0.35) * this.k.learn);
    if (wary > 0.15 && dist < 1.4 * Math.max(1, this.hisArm) && !seen.hurt) {
      const l = dist || 1, closing = -((seen.vx - me.vx) * (o.x - me.x) + (seen.vz - me.vz) * (o.z - me.z)) / l;
      if (closing > 0.5 && me.action.kind === ActionKind.None) {
        if (dist < 1.3 && dice.chance(0.04 * this.grab())) return this.seize(out);
        if (dice.chance(0.045 * (0.5 + Math.max(this.k.punish, 1.15 * this.k.learn * this.k.reads)) * air * air)) { this.begin(this.choose(s, INTERCEPT, dist), now); return this.press(s, seen, dist, out); }
        if (this.wary >= wary) { out.mx = -127; out.mz = this.roomSide(s) * 127; if (me.stamina > 0.5 && dice.chance(0.05 * wary)) out.b = Btn.Burst; return out; }
        // He is coming to hit, not to hold: hands up and off to the side. Straight back only ends at the fence.
        out.mx = dist < 1 ? -70 : 0; out.mz = this.roomSide(s) * 127; out.b = Btn.Guard | (this.low ? Btn.Body : 0); if (me.stamina > 0.6 && dist < 0.95 && dice.chance(0.012 * wary)) out.b = Btn.Burst; return out;
      }
    }
    // --- smothered, or with the fence behind him: waiting for a better moment is how he loses the round
    const cornered = fenceDistance(me.x, me.z).dist < 0.95 && dist < 1.5, close = dist < (me.stamina < 0.35 ? 1.2 : 0.92) * this.armS; this.crowd = close ? Math.min(400, this.crowd + 1) : Math.max(0, this.crowd - 0.5);
    const smothered = close && this.crowd > 80 - 60 * clamp01(this.opp.pressing * 1.4 - 0.2) * this.k.learn; // a man who lives there is met there
    if (close && me.action.kind === ActionKind.None && me.stamina > 0.15 && dice.chance(0.01 * this.grab())) return this.seize(out);
    if (cornered && me.action.kind === ActionKind.None && me.stamina > 0.4 && dice.chance(0.02 * this.k.punish)) { out.b = Btn.Burst; out.mx = 0; out.mz = this.roomSide(s) * 127; return out; }
    // Blown and crowded: tie him up or get out of there. Trading like this is what he wants.
    if (smothered && me.stamina < 0.4 && me.action.kind === ActionKind.None && !this.easy) {
      if (!this.only && this.crowd > 200 && dice.chance(0.03 * this.k.punish * clamp01(0.5 + (this.def.attr.clinch + 0.5 * this.def.attr.strength - this.his.attr.clinch - 0.5 * this.his.attr.strength) * 0.02))) { out.b = Btn.Grapple; out.mx = out.mz = 0; return out; }
      if (me.stamina > 0.2 && dice.chance(0.012 * this.k.punish)) { out.b = Btn.Burst; out.mx = -90; out.mz = this.roomSide(s) * 127; return out; }
    }
    if (smothered && me.stamina > 0.18) this.nextAttack = Math.min(this.nextAttack, dice.range(60, 170) / (0.3 + this.k.punish) / (0.3 + me.stamina) / air); else if (cornered) this.nextAttack -= 2.5 * this.k.punish;
    // --- pick the next moment
    if (this.exit > 0) this.exit--;
    // A big miss: go only if he will still be stuck when the punch arrives.
    const sd = STRIKES[seen.strike], stuck = seen.kind === ActionKind.Strike && seen.phase === Phase.Recovery && (seen.resolved <= 0 || seen.resolved >= 4) ? seen.startup + sd.active + sd.recovery + sd.whiff - seen.t - (now - seen.tick) : 0;
    if (this.q < 0.4 && stuck > 13 + Math.max(0, dist - 1.2) * 45 && dist < 1.8 && dice.chance(this.k.punish * 0.22 * (0.6 + st.counter))) { this.begin(this.choose(s, COUNTERS, dist), now); return this.press(s, seen, dist, out); }
    // Counter fighters let him come first, but nobody waits for ever.
    const waiting = st.counter > 0.8 && !seen.hurt ? 1.15 : 1;
    // He is about to do the one thing he does: let him, and be ready for it. Not for ever.
    // Hitting a man who is about to throw is a trade. The moment for it is right behind his.
    const o2 = this.opp, timed = this.q > 0.3;
    if (timed && now >= o2.lands && now - o2.lands < 8 && this.nextAttack < 420 * this.q && o2.breather(now) > 22) this.nextAttack = 0;
    else if ((this.ready || this.then || (timed && o2.loaded(now, 24))) && this.nextAttack < 4 && this.patience-- > 0) this.nextAttack = 4;
    this.nextAttack -= 13 * this.idle;
    if (--this.nextAttack <= 0) {
      // Swinging into the middle of his combination is how you get knocked out. Let it pass, then go.
      if (seen.kind === ActionKind.Strike && seen.phase !== Phase.Recovery && dist < 1.6 && dice.chance(this.k.reads)) { this.nextAttack = dice.range(8, 20); return out; }
      const swarm = !this.easy && (seen.hurt === 1 ? dice.chance(this.k.heavy) : seen.open === 1 ? dice.chance(0.3 + 0.7 * this.k.reads) : seen.worn === 1 && seen.guard !== 0 && dice.chance(0.5 * this.k.reads));
      this.begin(swarm ? this.choose(s, SWARM, dist) : smothered && dice.chance(0.3 + this.k.punish) ? this.choose(s, INSIDE, dist) : this.pickCombo(s, seen, dist, tired), now);
      this.nextAttack = this.interval(s, tired, swarm) * waiting;
      // Show him something first.
      this.feint = !swarm && dice.chance(this.k.feint * (0.5 + 0.5 * st.counter + 0.3 * st.swagger) * (1 + 3 * this.k.learn * this.opp.bites)) ? (dice.chance(0.5) ? 1 : 2) : 0;
    }
    // Hands up while standing in the pocket is a habit, not a reaction. Which half of him he covers is what he has learned.
    if (this.home > 0) this.home--;
    // Hands that are already up cannot catch or parry: somebody who means to has to leave them down until it comes.
    if ((this.cover || this.home > 0) && !(this.react && this.react.tap) && dist < (1.55 + 0.4 * Math.min(1, 2 * this.kicked)) * Math.max(1, this.hisArm) + 0.05 && (me.action.kind === ActionKind.None || (me.action.kind === ActionKind.Strike && me.action.phase === Phase.Recovery))) { out.b |= Btn.Guard | (this.low ? Btn.Body : 0); out.mx = Math.trunc(out.mx * 0.8); }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- attack
  /** What he means to have thrown in twenty seconds: by level, by temper, less for a wrestler, who has other work, and spread over a long round. */
  private meant(s: MatchState): number { const st = this.def.style, long = clamp((s.rules.roundTicks / 60 - 120) / 180, 0, 1); return (this.k.busy / 3) * (0.94 + 0.18 * st.aggression - (this.only ? 0 : 0.16 * Math.max(st.takedownBias, st.subBias * 0.7))) * (1 - 0.34 * long); }
  private beat(s: MatchState): void {
    const me = s.fighters[this.who], want = this.meant(s), n = me.stats.thrown + 3 * me.stats.tdAttempts; if (this.done < 0) { this.done = 0.6 * want; this.threw = n; }
    this.done = this.done * (1 - 1 / 1200) + n - this.threw; this.threw = n;
    // Out of breath he goes slower, but never stops.
    this.idle = clamp01(1.25 - (1.25 * this.done) / want) * (0.3 + 0.7 * this.air);
  }
  private low = false; private air = 1; /** how sure he is of what comes next, or at least how high */ private q = 0; /** what his own body has taken: breath costs more and comes back slower */ private ribs = 0;
  private get easy(): boolean { return this.k.reads === 0; }
  private drop(): void { this.plan = []; this.sent = false; this.feint = 0; }
  /** The better the fighter, the more he keeps in the tank. */
  private get keep(): number { return 0.28 + 0.2 * this.k.reads + clamp((72 - this.def.attr.cardio) * 0.008, 0, 0.16) + 0.25 * this.k.reads * this.ribs; }
  /** 1 with breath to spare, down to 0.1 for a man who should be getting it back: an opening is not worth his last breath. */
  private spare(stamina: number): number { return clamp(1 - 1.9 * this.k.reads * (this.keep - stamina) / this.keep, 0.1, 1); }
  private begin(beats: readonly Beat[], now: number): void { if (this.only && beats.some(isEntry)) { beats = beats.filter((b) => !isEntry(b)); if (!beats.length) beats = [S.Jab, S.Cross]; } this.plan = this.air < 0.85 ? beats.slice(0, this.air < 0.5 ? 1 : 2) : beats.slice(); if (this.q > 0.35) this.plan.length = Math.min(this.plan.length, Math.max(1, Math.floor(this.opp.breather(now) / 24))); // in and out before he goes again
    this.planT = now; this.planAt = now; this.sent = false; }
  private choose(s: MatchState, list: readonly (readonly Beat[])[], dist: number): readonly Beat[] {
    const st = this.def.style, w = list.map((c) => { const id = c[0]; if (this.only && c.some(isEntry)) return 0; if (isEntry(id)) return this.entryWait > 0 ? 0 : st.takedownBias * this.def.attr.takedowns * 0.012 * this.opp.worth(Kind.Shot); const leg = isLegStrike(STRIKES[id]), sc = dist / (leg ? this.legS : this.armS); return (sc < STRIKES[id].maxRange + 0.35 && sc > STRIKES[id].minRange * 0.9 ? 1 : 0.05) * (leg ? 0.2 + st.kickBias : 1) * this.gentle(c, 1 - this.k.heavy) * this.opening(c, s); });
    return list[this.dice.pick(w)].slice(0, Math.max(1, this.k.combo));
  }
  /** 1 for anything when `k` is 0; towards 1, less and less for what commits him. */
  private gentle(beats: readonly Beat[], k: number): number { let v = 1; if (k > 0) for (const b of beats) if (!isEntry(b)) v *= 1 - k * clamp01(STRIKES[b].commit * 1.5 - 0.12); return v; }
  private interval(s: MatchState, tired: number, swarm: boolean): number {
    if (swarm) return (this.dice.range(8, 26) + 45 * (1 - this.k.heavy)) / this.k.pace;
    const st = this.def.style;
    let base = this.dice.range(330, 1350) * (1.17 - 0.34 * st.aggression) / this.k.pace;
    const keep = this.keep, have = s.fighters[this.who].stamina, lead = this.k.reads > 0.2 ? effective(s, this.who) - effective(s, 1 - this.who) : 0;
    let rest = (1 + 1.7 * tired) * (have < keep ? 1 + (1.6 + 0.6 * this.k.reads) * ((keep - have) / keep) : 1);
    // Getting his breath back while the other man works is how a round goes by. Behind, he goes to the well sooner.
    if (lead < -0.4) rest = Math.min(rest, 2.4 - 0.7 * this.k.reads);
    base *= rest;
    // A man who only covers up is not going to punish you for working.
    base *= 1 - 0.3 * this.k.learn * clamp01(this.opp.handsHigh * 1.6 - 0.6);
    // Fight the clock: chase a round that is slipping away, coast on one that is won.
    if (this.k.reads > 0.5 && s.clock < secs(60)) { base *= lead < -1 ? 0.6 : lead > 4 ? 1.3 : 0.9; }
    return base;
  }
  private pickCombo(s: MatchState, seen: Sight, dist: number, tired: number): readonly Beat[] {
    const light = seen.hurt ? 0 : clamp01(0.85 * this.idle * (1.15 - 0.45 * this.k.reads) + 0.7 * (1 - this.k.heavy)); // the better he is, the more of it he means
    const w = this.combos.map((c) => {
      if (this.only && c.beats.some(isEntry)) return 0; let v = c.weight; const first = c.beats[0], last = c.beats[c.beats.length - 1];
      const leg = !isEntry(first) && isLegStrike(STRIKES[first]), sc = dist / (leg ? this.legS : this.armS);
      // Prefer what can be thrown from about here; being a step short is fine, being smothered is not.
      if (sc < minReach(first) * 0.95) v *= 0.1; else if (sc > firstReach(first) + 0.9) v *= 0.4;
      if (leg && sc < 1 && STRIKES[first as S].startup > 16) v *= 0.3; // no room and no time for a big kick
      if (this.easy && !isEntry(last) && Math.max(...c.beats.map((b) => (isEntry(b) ? 0 : STRIKES[b].damage))) > 0.98) v *= 0.05;
      if (tired > 0.25 && c.beats.length > 2) v *= 1 - 0.7 * this.k.reads;
      if (!isEntry(last)) {
        const z = STRIKES[last].zone;
        if (this.k.reads > 0.3) { if (z === Zone.Legs && seen.legs) v *= 1.9; if (z === Zone.Body && (seen.body || seen.tired > 0)) v *= 1.6; if (z === Zone.Body && seen.guard === 1) v *= 1.5; if (z === Zone.Head && seen.guard === 2) v *= 1.6; }
        if (tired > 0.35 && STRIKES[last].commit > 0.6) v *= 0.35;
      } else {
        if (this.entryWait > 0) return 0; if (this.easy) v *= 0.35;
        // A bare shot from the outside is a gift. Set it up, or wait until his hands are up.
        if (c.beats.length === 1 && last !== Entry.TieUp && last !== Entry.Plum) v *= seen.guard === 1 ? 1.3 : 0.35 + 0.4 * (1 - this.k.reads);
        if (tired > 0.5) v *= 0.5;
        // A submission artist has no business trading: the worse the exchange suits him, the more he wants out of it.
        v *= 1 + 7 * Math.max(0, this.def.style.subBias - 0.5) * this.k.reads;
      }
      // Nothing has opened up, he is only going because it is time: then it is hands and feet that keep a man busy, not the ones that end fights.
      v *= this.gentle(c.beats, light);
      return v * this.opening(c.beats, s);
    });
    return this.combos[this.dice.pick(w)].beats;
  }

  /** Where this man is open: what has landed on him, where his hands are, which way he walks, whether he ducks or backs straight up. */
  private opening(beats: readonly Beat[], s: MatchState): number {
    const o = this.opp, l = this.k.learn, me = s.fighters[this.who]; if (l === 0) return 1; let v = 0;
    const high = clamp01(o.handsHigh * 1.7 - 0.45) * l, low = clamp01(o.handsLow * 1.8 - 0.2) * l, duck = clamp01(o.ducks * 2) * l, back = clamp01(o.retreats * 1.6 - 0.2) * l, round = o.circling * l, press = clamp01(o.pressing * 1.4 - 0.2) * l;
    for (const b of beats) {
      const k = kindOf(b); let m = o.worth(k);
      if (k === Kind.BodyPunch || k === Kind.BodyKick || k === Kind.Low || k === Kind.Teep || k === Kind.Knee) m *= (1 + 2.2 * high) * (k === Kind.Low ? 1 + 0.6 * low : 1 - 0.5 * low);
      else if (k === Kind.Shot || k === Kind.Clinch) m *= (0.7 + 0.65 * (k === Kind.Shot ? this.shoots : this.holds)) * (1 + 0.6 * high) * (1 - 0.3 * low) * (1 + 0.8 * press * clamp01(0.5 + (k === Kind.Shot ? this.def.attr.takedowns - this.his.attr.takedownDefense : this.def.attr.clinch - this.his.attr.clinch) * 0.02)); // he walks onto it
      else if (k === Kind.Upper) m *= (1 + 1.2 * high) * (1 + 1.6 * duck);
      else m *= (1 - 0.62 * high) * (1 + 0.7 * low) * (1 - 0.35 * duck);
      if (k === Kind.Knee || k === Kind.HeadKick) m *= 1 + 0.8 * duck; if (k === Kind.Teep || k === Kind.Knee || k === Kind.Upper) m *= 1 + press;
      if (k === Kind.Low || k === Kind.BodyKick || k === Kind.HeadKick) m *= 1 - 0.8 * press; // on one leg is no place to meet a man who is coming in
      // Throw at where he is walking to. His right is my left.
      if (!isEntry(b) && STRIKES[b].arcSide > 0.2) m *= 1 - 0.9 * round * limbSide(me, STRIKES[b].limb) * (Math.abs(round) > 0.25 ? 1 : 0);
      v += m;
    }
    return (v / beats.length) * (beats.length > 1 ? 1 + 0.6 * back : 1);
  }

  /** Close the gap for the next beat, then ask for it at the right moment. */
  private press(s: MatchState, seen: Sight, dist: number, out: InputFrame): InputFrame {
    const me = s.fighters[this.who], st = this.def.style, a = me.action, now = s.tick, beat = this.plan[0], first = this.planT === this.planAt;
    if (now - this.planAt > (first ? 100 : 50)) { this.drop(); return out; }
    // The last press turned into an action: on to the next beat.
    if (this.sent) {
      if (a.kind === ActionKind.Strike && a.t <= 2) {
        if (this.feint === 1) {
          this.feint = 0; this.sent = false; this.planAt = now; out.b = Btn.Disengage; this.opp.feint(now);
          // He covers what he was shown. Go to the other half of him.
          if (!isEntry(this.plan[0]) && this.dice.chance(this.k.reads)) this.plan = (STRIKES[this.plan[0]].zone === Zone.Head ? this.dice.chance(0.5) ? [S.RearBodyHook, S.LeadHook] : [S.BodyCross, S.LeadHook] : [S.Cross, S.LeadHook]).slice(0, this.k.combo);
          return out;
        }
        this.plan.shift(); this.sent = false; this.planAt = now; this.planT = -1;
        if (!this.plan.length) { this.exit = Math.round(this.dice.range(14, 40)); this.home = this.dice.chance(this.k.defend) ? 46 : 0; }
        return out;
      }
      if (me.bufferT <= 0) this.sent = false;
    }
    if (!this.plan.length) return out;
    const leg = !isEntry(beat) && isLegStrike(STRIKES[beat]), scale = isEntry(beat) ? 1 : leg ? this.legS : this.armS, sc = dist / scale;
    // Attributes and level decide how well he judges the last few centimetres.
    const reach = firstReach(beat) - 0.06 + this.k.range * this.dice.range(-1, 1);
    out.mz = Math.trunc(out.mz * 0.3);
    if (sc > reach) { out.mx = 127; if (sc > reach + 0.4 && first && me.stamina > 0.6 && this.dice.chance(0.075 * clamp01((this.def.attr.explosiveness - 60) / 20) * clamp01(0.4 + st.aggression + st.clinchBias - st.counter))) out.b = Btn.Burst; return out; }
    if (sc < minReach(beat) * 0.85) { out.mx = -110; return out; }
    out.mx = 60;
    if (this.feint === 2) { this.feint = 0; out.b = Btn.Burst; out.mx = 0; out.mz = 0; this.planAt = now; this.opp.feint(now); return out; }
    // A strike pressed inside a burst step comes out as its flying or spinning version, so wait the step out.
    // Presses are remembered for about 13 ticks, so ask a little early rather than exactly on time.
    const ready = a.kind === ActionKind.None || (a.kind === ActionKind.Strike && a.phase === Phase.Recovery) || (a.kind === ActionKind.Burst && a.t > 13) || a.kind === ActionKind.Parry;
    if (!ready || this.sent) return out;
    // He knows what goes with what: anything else waits until his hands are home.
    if (!isEntry(beat) && (me.offbeat > 0 || (a.kind === ActionKind.Strike && !alone(STRIKES[beat]) && !flowsInto(a.seq, beat)))) return out;
    if (isEntry(beat)) {
      if ((me.prevButtons & (Btn.Grapple | Btn.Sub)) !== 0) return out;
      out.b = ENTRY_BITS[beat]; out.mx = beat === Entry.TieUp ? 0 : 100; this.plan.shift(); this.planAt = now; return out;
    }
    // Commit on the third strike is a special end. He asks for that when he wants it.
    const load = this.easy || (a.kind === ActionKind.Strike && seqLength(a.seq) >= 2) ? false : !seen.hurt ? this.dice.chance(0.16 * this.k.heavy) && me.stamina > 0.55 : this.dice.chance(0.5 * this.k.heavy);
    const bits = pressFor(beat, sc, load), button = bits & (Btn.LeadPunch | Btn.RearPunch | Btn.LeadKick | Btn.RearKick);
    if (!bits) { this.drop(); return out; }
    if ((me.prevButtons & button) !== 0) return out; // let go before pressing again
    out.b = bits; this.sent = true;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- defence
  /** Notice a strike, a human moment after it began, and decide what to do about it. */
  /** 0..1 how fresh the memory of a high kick is. Nobody at any level lets his hands hang after one of those has come past them. */ private kicked = 0;
  private watch(s: MatchState, seen: Sight, dist: number, id: number): void {
    const me = s.fighters[this.who], o = this.opp, k = this.k, dice = this.dice, now = s.tick, d = STRIKES[id], kind = KIND[id], at = this.def.attr; if (kind === Kind.HeadKick) this.kicked = Math.min(1, this.kicked + 0.45);
    // --- what usually follows? That is easier to be ready for than the thing itself.
    if (o.chain && dice.chance(o.sure)) this.then = this.meet(s, o.top, o.nextLands(), o.sure, true);
    else if (kind === Kind.Jab && o.sure < 0.1 && dice.chance(0.3 * k.reads)) this.then = this.meet(s, Kind.Straight, o.lands + 20, 0, true); // everybody has a one-two
    if (seen.phase !== Phase.Startup || dist > d.maxRange * (isLegStrike(d) ? this.hisLeg : this.hisArm) + d.step + 0.35) return;
    // Already on his way with the answer to this one.
    if (this.react && this.react.guess && this.react.kind === kind && this.react.until >= o.lands - 2) return;
    // --- he sees what he expects to see. A favourite is recognised at once, and something that starts like it is taken for it.
    const sure = o.wasSure, fav = o.wasTop, take = kind !== fav && dice.chance(sure * k.fooled * clamp01(1.15 * alike(kind, fav))) ? fav : kind, known = Math.max(take === fav ? sure : 0, 0.6 * o.height(take));
    const skill = (d.zone === Zone.Legs ? at.footwork : Math.max(at.headMovement, at.blocking)) * 0.01, left = o.lands - now;
    let p = k.defend * (0.32 + 0.46 * skill) * (1 - 0.35 * fatigueOf(me)); p += (k.best - p) * known; if (take === Kind.HeadKick) { p = Math.max(p, (k.high + (1 - k.high) * 0.6 * this.kicked) * (0.75 + 0.3 * skill) * (1 - 0.25 * fatigueOf(me))); }
    if (left < 2) p *= 0.15 + 0.5 * known; // already on its way: only luck helps now
    if (!dice.chance(p)) return;
    this.react = this.meet(s, take, o.lands, known, false);
  }
  /**
   * Somebody who walks in swinging, or hides behind his gloves, is not to be boxed with all night: his arms are busy and his hips are close.
   * 0..1 how good an idea it is to get hold of him, for men who are better at that than he is.
   */
  private grab(): number {
    if (this.entryWait > 0 || this.only) return 0; const o = this.opp, l = this.k.learn, sure = Math.max(clamp01(o.pressing * 1.6 - 0.25) * l, 0.9 * o.height(Kind.BodyPunch), clamp01(o.handsHigh * 2 - 1.1) * l);
    return this.air < 0.5 ? 0 : sure * clamp01(1.5 * Math.max(this.shoots, this.holds) - 0.5);
  }
  /** Under his arms or round them. */
  private seize(out: InputFrame): InputFrame {
    const shot = this.dice.chance(this.shoots * this.shoots / (this.shoots * this.shoots + this.holds * this.holds + 0.001)); this.entryWait = this.dice.range(400, 900); this.drop();
    out.b = shot ? Btn.Grapple | Btn.Body : Btn.Grapple; out.mx = shot ? 127 : 40; out.mz = 0; return out;
  }
  private meet(s: MatchState, kind: Kind, lands: number, known: number, guess: boolean): Reaction | null {
    const me = s.fighters[this.who], r = answer(kind, this.def, s.tick, Math.round(lands), known, this.k.timing, fenceDistance(me.x, me.z).dist, this.roomSide(s), this.dice);
    if (r) r.guess = guess; return r;
  }
  /** That was the last of his combination, as always. Now it is his turn to be hit. */
  private myTurn(s: MatchState, dist: number): boolean {
    const o = this.opp, me = s.fighters[this.who]; if (this.turned === o.began || !o.over || o.lastKind < 0 || s.tick < o.lands || this.react || this.then || this.plan.length || dist > 1.65 * this.armS) return false;
    if (me.action.kind !== ActionKind.None && me.action.kind !== ActionKind.Parry) return false;
    this.turned = o.began;
    if (!this.dice.chance((0.3 + 0.42 * this.def.style.counter) * this.k.punish * this.air)) return false;
    this.begin(this.choose(s, REPLY[o.lastKind].filter((c) => !isEntry(c[0])), dist), s.tick); return true;
  }
  /** Nothing has started yet, but he knows this man by now: be ready, guess, or get there first. */
  private expect(s: MatchState, seen: Sight, at: { x: number; z: number }, dist: number): void {
    const o = this.opp, me = s.fighters[this.who], q = this.q = Math.max(o.sure * (o.top === Kind.Clinch || o.top === Kind.Shot ? 0.6 : 1), 0.85 * o.height(o.top)), now = s.tick, dice = this.dice, wait = 50 + 190 * q; if (this.guessWait > 0) this.guessWait--;
    this.ready = false; if (this.only && (o.top === Kind.Clinch || o.top === Kind.Shot)) return; if (q <= 0.05 || o.chain || seen.kind === ActionKind.Strike || seen.hurt) return;
    const l = dist || 1, closing = -((seen.vx - me.vx) * (at.x - me.x) + (seen.vz - me.vz) * (at.z - me.z)) / l, due = o.due(now, dist, closing);
    if (due < 0.5) { if (this.patience < wait) this.patience += 2; return; }
    this.ready = q > 0.3;
    if (this.react || this.then || this.plan.length || this.guessWait > 0 || me.action.kind !== ActionKind.None || !dice.chance((1.6 * q * due * (closing > 0.35 ? 2.2 : 1)) / o.window)) return;
    this.guessWait = Math.round(dice.range(35, 80));
    // Hands can be up without guessing. Where covering is all there is to guess, better to be there first: he is wide open on the way in.
    const hands = o.top === Kind.BodyPunch || o.top === Kind.Hook || o.top === Kind.Straight || o.top === Kind.Knee || o.top === Kind.Elbow;
    if (dice.chance((hands ? 0.65 : 0.4) * this.k.punish * this.air)) { this.begin(this.choose(s, BEAT_HIM[o.top], dist), now); return; }
    this.react = this.meet(s, o.top, now + Math.min(15, o.startupOf(o.top)), q, true);
  }

  // ---------------------------------------------------------------------------------------------- feet
  /**
   * The other foot in front? To take a leg away from somebody who is working on it, or, for men who like to be looked at, as a different
   * question for a few seconds. His second side is a little worse than his first (the simulation says so), so he comes back.
   */
  private turnRound(s: MatchState, dist: number): boolean {
    const me = s.fighters[this.who], st = this.def.style, k = this.k, own = me.stance === this.def.stance, front = legDamage(me, true), back = legDamage(me, false);
    if (me.action.kind !== ActionKind.None || dist < 1.45 * Math.max(1, this.hisArm) || this.react || this.then || k.reads === 0) return false;
    const sore = front > 0.34 - 0.16 * k.learn * this.opp.height(Kind.Low) && front > back + 0.14;
    if (sore) { if (!this.dice.chance(0.4 + 0.6 * k.reads)) { this.stanceT = 240; return false; } this.stanceT = this.dice.range(900, 1800); return true; }
    if (!own && back < front + 0.1) { this.stanceT = this.dice.range(1500, 4500); return true; }
    this.stanceT = this.dice.range(500, 1500);
    if (!own || !this.dice.chance(k.reads * clamp01((st.swagger + st.bounce) * 0.5 + (this.def.attr.footwork - 80) * 0.02 - 0.3))) return false;
    this.stanceT = this.dice.range(360, 900); return true;
  }
  /** +1 or -1: which way along his own right hand has more cage. */
  private roomSide(s: MatchState): number {
    const f = s.fighters[this.who], rx = rightX(f.yaw), rz = rightZ(f.yaw);
    return fenceDistance(f.x + rx * 0.8, f.z + rz * 0.8).dist >= fenceDistance(f.x - rx * 0.8, f.z - rz * 0.8).dist ? 1 : -1;
  }
  private feet(s: MatchState, seen: Sight, o: { x: number; z: number }, dist: number, tired: number, out: InputFrame): void {
    const me = s.fighters[this.who], st = this.def.style, dice = this.dice;
    if (--this.feetT <= 0) {
      this.feetT = Math.round(dice.range(35, 120) / (0.7 + 0.6 * st.rhythm));
      // Where he likes to stand: just outside his own reach, or in your chest.
      const mine = 1.34 * this.armS, long = 1.5 * this.legS;
      const home = st.counter > 0.8 ? mine + 0.34 : st.kickBias > 0.5 ? long + 0.12 : st.aggression > 0.85 ? mine - 0.2 : st.takedownBias > 0.5 ? mine + 0.22 : st.clinchBias > 0.6 ? mine + 0.12 : mine + 0.3;
      // A striker who knows what the other man wants stays where a shot has to be telegraphed.
      const his = ROSTER[s.fighters[1 - this.who].def].style, threat = clamp01(his.takedownBias + his.clinchBias - st.takedownBias - st.clinchBias);
      this.want = home + dice.range(-0.14, 0.2) + 0.3 * tired + 0.42 * threat * this.k.reads + (me.stamina < 0.35 && !seen.hurt ? 0.4 * this.k.reads : 0); // empty: buy a breath with distance
      this.wary = threat * this.k.reads;
      // One weapon has one range. Stand outside it, so that he has to walk in and show it; now and then stand right in it, ready, and let him have what he wants.
      const q = Math.max(this.opp.sure, 0.85 * this.opp.height(this.opp.top)), k = this.opp.top; if (q > 0.15 && !this.opp.chain && k !== Kind.Clinch && k !== Kind.Shot) { // what to do about those is above
        const d = this.opp.fromOf(k), ribs = k === Kind.BodyPunch || k === Kind.BodyKick, near = ribs || k === Kind.Hook || k === Kind.Knee || k === Kind.Elbow; // nothing to be gained by letting him have those
        this.want += ((!near && dice.chance(0.4 * this.k.reads) ? d : Math.max(d + (ribs ? 0.55 : 0.35), this.want)) - this.want) * q;
      }
      this.circle = dice.chance(0.24) ? 0 : dice.chance(0.5) ? 1 : -1;
      // Against the other stance, step to the outside of his lead foot.
      if (this.k.reads > 0.4 && seen.stance !== me.stance && dice.chance(0.6)) this.circle = me.stance === 0 ? -1 : 1;
      this.cover = dice.chance(clamp01(this.k.defend * (0.45 + 0.6 * st.handHeight) * this.def.attr.blocking * 0.0135 + 0.75 * this.k.learn * Math.max(this.opp.pressing, this.opp.sure, this.opp.height(Kind.BodyPunch))) + (0.5 + 0.45 * this.k.high) * this.kicked) ? 1 : 0;
      /* high kicks keep his hands up, work on the body brings them down again */ this.low = dice.chance((1 - 0.55 * this.kicked) * (this.opp.height(Kind.BodyPunch) * 0.95 + 0.6 * this.k.learn * clamp01(3.5 * this.opp.shots() - 0.35) + 0.35 * this.k.reads * me.body.body));
    }
    // In and out, never standing on one distance.
    this.bob += (0.05 + 0.09 * st.bounce) * st.rhythm;
    const want = this.want + dsin(this.bob) * (0.05 + 0.1 * st.bounce) + (this.exit > 0 && st.aggression < 0.85 ? 0.4 : 0) + (seen.tired === 0 && tired > 0.6 ? 0.25 : 0);
    const gap = dist - want + 0.42 * this.idle;
    // Nobody circles without end. Two or three steps, then he sets his feet and looks; a dancer for a moment, a flat-footed man for longer.
    if (this.set > 0) { if (--this.set === 0) this.set = -Math.round(dice.range(26, 62) * (0.7 + 0.5 * st.rhythm)); } else if (++this.set >= 0) this.set = Math.round(dice.range(18, 58) * (1.35 - 0.7 * st.rhythm) * (1 + 0.8 * tired));
    const held = this.set > 0;
    out.mx = Math.trunc(clamp(gap * (held ? 260 : 340), -115, 115)); if (Math.abs(gap) < (held ? 0.22 : 0.08)) out.mx = 0;
    out.mz = held ? 0 : Math.trunc(this.circle * (55 + 40 * this.def.attr.footwork * 0.01));
    // He always goes the same way round: be there before him instead of turning after him. His right is my left.
    const round = this.opp.circling * this.k.learn; if (Math.abs(round) > 0.4 && !held && dist < 2.7) out.mz = round > 0 ? -100 : 100;
    // Back to the fence: get off it sideways rather than walking further into it.
    const back = fenceDistance(me.x, me.z).dist;
    if (back < 0.95 && dist < 2.2) { const side = this.roomSide(s); out.mz = side * 127; if (out.mx < 0) out.mx = 0; }
    // His back to the fence: cut him off instead of following him.
    else if ((st.aggression > 0.6 || this.idle > 0.3) && fenceDistance(o.x, o.z).dist < 1.2 && dist < 2.6) {
      const v = seen.vx * rightX(me.yaw) + seen.vz * rightZ(me.yaw); if (Math.abs(v) > 0.3) out.mz = v > 0 ? 120 : -120;
      if (gap > -0.2) out.mx = Math.max(out.mx, 40);
    }
    // Out of range is where you breathe: small steps, no dancing.
    if (dist > want - 0.1 && me.stamina < 0.25 + 0.3 * this.k.reads) { out.mz = Math.trunc(out.mz * 0.45); if (Math.abs(gap) < 0.25) out.mx = Math.trunc(out.mx * 0.5); }
    if (--this.probeIn <= 0 && !this.plan.length && this.exit <= 0) { this.probeIn = dice.range(70, 260) / (0.5 + this.k.feint * 4 + 0.5 * st.rhythm); this.probe = Math.round(dice.range(8, 15)); if (dice.chance(this.k.feint) && me.stamina > 0.62 && dist < 2) { out.b = Btn.Burst; out.mx = out.mz = 0; return; } }
    if (this.probe > 0) { this.probe--; if (dist > 1.25) out.mx = 115; }
    if (tired > 0.55 && dist > 1.5) { out.mx = Math.trunc(out.mx * 0.6); out.mz = Math.trunc(out.mz * 0.6); }
    // Nobody backs up in a straight line to the wall if he can help it.
    if (out.mx < 0 && hypot2(me.x, me.z) > CAGE_APOTHEM * 0.55) out.mz = this.roomSide(s) * 100;
  }

  // ---------------------------------------------------------------------------------------------- he is down
  private hunt(s: MatchState, seen: Sight, dist: number, out: InputFrame): InputFrame {
    const me = s.fighters[this.who], st = this.def.style, a = this.def.attr; this.drop(); this.react = null;
    if (this.only) { out.mx = dist < 2.3 ? -100 : 0; out.b = Btn.Guard; this.nextAttack = this.dice.range(20, 50); return out; }
    if (seen.mode === Mode.GettingUp) { if (dist < 1.3) out.mx = -80; this.nextAttack = this.dice.range(6, 20); return out; }
    // Following a jiu-jitsu man to the floor is his idea, not yours.
    const floor = 0.35 * st.takedownBias + 0.3 * st.subBias + 0.004 * a.topControl + 0.25 * seen.hurt;
    const goIn = floor > 0.42;
    if (dist > (goIn ? 1.35 : 0.8)) { if (goIn || seen.hurt || st.aggression > 0.5) out.mx = 120; return out; }
    if (me.action.kind !== ActionKind.None) return out;
    if (this.easy && this.dice.chance(0.985)) return out;
    if (goIn && this.dice.chance(0.12)) out.b = Btn.Grapple;
    else if (this.dice.chance((seen.hurt ? 0.16 : 0.06) * this.k.pace)) out.b = this.dice.chance(0.6) ? Btn.RearPunch : this.dice.chance(0.5) ? Btn.LeadPunch : Btn.RearPunch | Btn.Mod;
    if ((me.prevButtons & out.b) !== 0) out.b = 0;
    return out;
  }
}
