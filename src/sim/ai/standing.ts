/** Fighting on the feet: range, rhythm, combinations, defence, set-ups. */
import type { FighterDef } from '../../shared/fighter';
import { Btn, type InputFrame } from '../../shared/input';
import type { MatchState } from '../../shared/state';
import { ActionKind, Limb, Mode, Phase, StrikeId as S, Weapon, Zone } from '../../shared/ids';
import { clamp, clamp01, dsin, hypot2, rightX, rightZ } from '../../shared/math';
import { CAGE_APOTHEM, secs } from '../../shared/constants';
import { ROSTER } from '../../data/roster';
import { rangeScale } from '../combat/body';
import { STRIKES, isKick, isLegStrike } from '../combat/strikes';
import { fatigueOf } from '../combat/condition';
import { effective } from '../match/judges';
import { fenceDistance } from '../cage';
import { COUNTERS, INTERCEPT, INSIDE, ENTRY_BITS, Entry, SWARM, firstReach, isEntry, minReach, pressFor, repertoire, type Beat, type Combo } from './combos';
import { Senses, type Dice, type Sight } from './senses';
import type { Skill } from './index';

interface Reaction { at: number; until: number; b: number; mx: number; mz: number; counter: boolean }
const isFist = (id: number): boolean => STRIKES[id].weapon === Weapon.Fist;

export class Standing {
  private readonly def: FighterDef; private readonly armS: number; private readonly legS: number; private readonly combos: Combo[];
  private plan: Beat[] = []; private planT = 0; private planAt = 0; private sent = false; private feint = 0;
  private nextAttack = 70; private exit = 0;
  /** Ticks until, and left of, a step in that means nothing: half of striking is making him guess. */
  private probeIn = 90; private probe = 0;
  private react: Reaction | null = null; private readStrike = -1; private readT = 0;
  /** How much this fighter wants to stay out of the other one's hands, 0..1. */
  private wary = 0;
  private want = 1.6; private circle = 1; private feetT = 0; /** ticks left of standing set, or (negative) of moving */ private set = 0; private bob = 0; private cover = 0;
  /** What he has thrown at us so far, by zone. Better opponents remember. */
  private readonly habit = [3, 1, 2];
  /** How often each technique has come lately, and which one he leans on. */
  private readonly seenN = new Float64Array(S.COUNT); private total = 0; private fav = 0; private favShare = 0;
  /** Ticks of covering up left after finishing his own attack: the hands come home before anything else. */
  private home = 0;
  /** How long the other man has been in his chest, in ticks, forgotten at half speed. */
  private crowd = 0;

  constructor(private readonly who: 0 | 1, def: number, private readonly k: Skill, private readonly dice: Dice) {
    this.def = ROSTER[def]; this.armS = rangeScale(this.def, false); this.legS = rangeScale(this.def, true);
    this.combos = repertoire(this.def, k.combo);
  }
  /** Ticks before he looks to grab again. Everyone needs a moment after a scramble, and so does the other man. */
  private entryWait = 0;
  /** `clinched`: we just came out of a tie-up or off the floor. */
  reset(clinched = false): void { if (clinched) this.entryWait = this.dice.range(360, 1100) * (1.25 - 0.8 * Math.max(this.def.style.takedownBias, this.def.style.subBias)); this.plan = []; this.react = null; this.nextAttack = this.dice.range(25, 70); this.exit = 0; this.readStrike = -1; }

  think(s: MatchState, seen: Sight): InputFrame {
    const me = s.fighters[this.who], out: InputFrame = { b: 0, mx: 0, mz: 0 }, d = this.def, st = d.style, dice = this.dice, now = s.tick;
    if (this.entryWait > 0) this.entryWait--;
    const o = Senses.project(seen, now), dist = hypot2(o.x - me.x, o.z - me.z), tired = fatigueOf(me);

    if (seen.mode === Mode.KnockedDown || seen.mode === Mode.GettingUp) return this.hunt(s, seen, dist, out);
    this.watch(s, seen, dist);
    const r = this.react;
    if (r && now >= r.at) {
      if (now < r.until) {
        // You cannot defend with a hand that is busy punching.
        if (me.action.kind !== ActionKind.Strike || me.action.phase === Phase.Recovery) { this.drop(); out.b = r.b; out.mx = r.mx; out.mz = r.mz; return out; }
      } else {
        this.react = null;
        // Made to miss or parried, he is open. Merely blocked, he may have another one on the way.
        const open = me.action.kind === ActionKind.Parry || (r.b === Btn.Head && me.react.t > 20) || (me.action.kind === ActionKind.CheckKick && me.react.t < 30);
        if (r.counter && dist < 1.55 && dice.chance(this.k.punish * (open ? 0.9 : 0.25 + 0.4 * st.counter))) this.begin(this.choose(COUNTERS, dist), now);
      }
    }
    // --- hurt: survive first
    if (me.body.stunTicks > 0) {
      this.drop();
      if (dist < 1.1 && st.clinchBias + st.takedownBias > 0.3 && dice.chance(0.05 * this.k.punish) ) { out.b = Btn.Grapple; return out; }
      out.b = Btn.Guard; out.mx = -127; out.mz = this.roomSide(s) * 90; return out;
    }
    // A sparring partner covers up when he is hit and does not pour it on when you are.
    if (this.easy && me.react.t < 40) this.nextAttack = Math.max(this.nextAttack, 25);
    if (seen.hurt && !this.easy && !this.plan.length && dist < 2.4) { this.nextAttack = Math.min(this.nextAttack, dice.range(4, 16)); }

    this.feet(s, seen, o, dist, tired, out);
    if (this.plan.length) return this.press(s, seen, dist, out);

    // --- someone who wants to grab him is walking in: hit him on the way or be somewhere else
    if (this.wary > 0.15 && dist < 1.4 && !seen.hurt) {
      const l = dist || 1, closing = -((seen.vx - me.vx) * (o.x - me.x) + (seen.vz - me.vz) * (o.z - me.z)) / l;
      if (closing > 0.5 && me.action.kind === ActionKind.None) {
        if (dice.chance(0.045 * (0.5 + this.k.punish))) { this.begin(this.choose(INTERCEPT, dist), now); return this.press(s, seen, dist, out); }
        out.mx = -127; out.mz = this.roomSide(s) * 127; if (me.stamina > 0.5 && dice.chance(0.05 * this.wary)) out.b = Btn.Burst; return out;
      }
    }
    // --- a man with one weapon: guess. Lifting a shin at the right distance costs nothing if nothing comes.
    if (me.action.kind === ActionKind.None && this.favShare > 0.45 && STRIKES[this.fav].zone === Zone.Legs && seen.kind !== ActionKind.Strike && dist < (STRIKES[this.fav].maxRange + 0.12) * this.legS && dice.chance(0.05 * this.k.reads)) { out.b = Btn.Guard | Btn.LeadKick; return out; }
    // --- smothered, or with the fence behind him: waiting for a better moment is how he loses the round
    const cornered = fenceDistance(me.x, me.z).dist < 0.95 && dist < 1.5, close = dist < 0.92 * this.armS; this.crowd = close ? Math.min(400, this.crowd + 1) : Math.max(0, this.crowd - 0.5);
    const smothered = close && this.crowd > 80;
    if (cornered && me.action.kind === ActionKind.None && me.stamina > 0.3 && dice.chance(0.035 * this.k.punish)) { out.b = Btn.Burst; out.mx = 0; out.mz = this.roomSide(s) * 127; return out; }
    // Blown and crowded: tie him up or get out of there. Trading like this is what he wants.
    if (smothered && me.stamina < 0.4 && me.action.kind === ActionKind.None && !this.easy) {
      if (this.crowd > 200 && dice.chance(0.03 * this.k.punish * (0.2 + this.def.attr.clinch * 0.008))) { out.b = Btn.Grapple; out.mx = out.mz = 0; return out; }
      if (me.stamina > 0.06 && dice.chance(0.05 * this.k.punish)) { out.b = Btn.Burst; out.mx = -90; out.mz = this.roomSide(s) * 127; return out; }
    }
    if (smothered && me.stamina > 0.18) this.nextAttack = Math.min(this.nextAttack, dice.range(60, 170) / (0.3 + this.k.punish) / (0.3 + me.stamina)); else if (cornered || this.favShare > 0.5) this.nextAttack -= 2.5 * this.k.punish;
    // --- pick the next moment
    if (this.exit > 0) this.exit--;
    // A big miss: go only if he will still be stuck when the punch arrives.
    const sd = STRIKES[seen.strike], stuck = seen.kind === ActionKind.Strike && seen.phase === Phase.Recovery && (seen.resolved <= 0 || seen.resolved >= 4) ? seen.startup + sd.active + sd.recovery + sd.whiff - seen.t - (now - seen.tick) : 0;
    if (stuck > 9 + Math.max(0, dist - 1.2) * 32 && dist < 1.9 && dice.chance(this.k.punish * 0.22 * (0.6 + st.counter))) { this.begin(this.choose(COUNTERS, dist), now); return this.press(s, seen, dist, out); }
    // Counter fighters let him come first, but nobody waits for ever.
    const waiting = st.counter > 0.8 && !seen.hurt ? 1.15 : 1;
    if (--this.nextAttack <= 0) {
      // Swinging into the middle of his combination is how you get knocked out. Let it pass, then go.
      if (seen.kind === ActionKind.Strike && seen.phase !== Phase.Recovery && dist < 1.6 && dice.chance(this.k.reads)) { this.nextAttack = dice.range(8, 20); return out; }
      const swarm = seen.hurt === 1 && !this.easy;
      this.begin(swarm ? this.choose(SWARM, dist) : smothered && dice.chance(0.3 + this.k.punish) ? this.choose(INSIDE, dist) : this.pickCombo(seen, dist, tired), now);
      this.nextAttack = this.interval(s, tired, swarm) * waiting;
      // Show him something first.
      this.feint = !swarm && dice.chance(this.k.feint * (0.5 + 0.5 * st.counter + 0.3 * st.swagger)) ? (dice.chance(0.5) ? 1 : 2) : 0;
    }
    // Hands up while standing in the pocket is a habit, not a reaction. Which half of him he covers is what he has learned.
    if (this.home > 0) this.home--;
    if ((this.cover || this.home > 0) && dist < 1.6 && (me.action.kind === ActionKind.None || (me.action.kind === ActionKind.Strike && me.action.phase === Phase.Recovery))) { out.b |= Btn.Guard | (this.low ? Btn.Body : 0); out.mx = Math.trunc(out.mx * 0.8); }
    return out;
  }

  // ---------------------------------------------------------------------------------------------- attack
  private low = false;
  private get easy(): boolean { return this.k.reads === 0; }
  private drop(): void { this.plan = []; this.sent = false; this.feint = 0; }
  private begin(beats: readonly Beat[], now: number): void { this.plan = beats.slice(); this.planT = now; this.planAt = now; this.sent = false; }
  private choose(list: readonly (readonly Beat[])[], dist: number): readonly Beat[] {
    const w = list.map((c) => { const id = c[0]; if (isEntry(id)) return 0; const leg = isLegStrike(STRIKES[id]), sc = dist / (leg ? this.legS : this.armS); return (sc < STRIKES[id].maxRange + 0.35 && sc > STRIKES[id].minRange * 0.9 ? 1 : 0.05) * (leg ? 0.2 + this.def.style.kickBias : 1); });
    return list[this.dice.pick(w)].slice(0, Math.max(1, this.k.combo));
  }
  private interval(s: MatchState, tired: number, swarm: boolean): number {
    if (swarm) return this.dice.range(8, 26) / this.k.pace;
    const st = this.def.style;
    let base = this.dice.range(330, 1350) * (1.17 - 0.34 * st.aggression) / this.k.pace;
    base *= 1 + 1.7 * tired;
    // The better the fighter, the more he keeps in the tank.
    const keep = 0.25 + 0.3 * this.k.reads + clamp((72 - this.def.attr.cardio) * 0.008, 0, 0.16), have = s.fighters[this.who].stamina;
    if (have < keep) base *= 1 + (1.2 + 1.6 * this.k.reads) * ((keep - have) / keep);
    // Fight the clock: chase a round that is slipping away, coast on one that is won.
    if (this.k.reads > 0.5 && s.clock < secs(60)) { const lead = effective(s, this.who) - effective(s, 1 - this.who); base *= lead < -1 ? 0.6 : lead > 4 ? 1.3 : 0.9; }
    return base;
  }
  private pickCombo(seen: Sight, dist: number, tired: number): readonly Beat[] {
    const w = this.combos.map((c) => {
      let v = c.weight; const first = c.beats[0], last = c.beats[c.beats.length - 1];
      const leg = !isEntry(first) && isLegStrike(STRIKES[first]), sc = dist / (leg ? this.legS : this.armS);
      // Prefer what can be thrown from about here; being a step short is fine, being smothered is not.
      if (sc < minReach(first) * 0.95) v *= 0.1; else if (sc > firstReach(first) + 0.9) v *= 0.4;
      if (this.easy && !isEntry(last) && Math.max(...c.beats.map((b) => (isEntry(b) ? 0 : STRIKES[b].damage))) > 0.98) v *= 0.3;
      if (tired > 0.25 && c.beats.length > 2) v *= 1 - 0.7 * this.k.reads;
      if (!isEntry(last)) {
        const z = STRIKES[last].zone;
        if (this.k.reads > 0.3) { if (z === Zone.Legs && seen.legs) v *= 1.9; if (z === Zone.Body && (seen.body || seen.tired > 0)) v *= 1.6; if (z === Zone.Body && seen.guard === 1) v *= 1.5; if (z === Zone.Head && seen.guard === 2) v *= 1.6; }
        if (tired > 0.35 && STRIKES[last].commit > 0.6) v *= 0.35;
      } else {
        if (this.entryWait > 0) return 0;
        // A bare shot from the outside is a gift. Set it up, or wait until his hands are up.
        if (c.beats.length === 1 && last !== Entry.TieUp && last !== Entry.Plum) v *= seen.guard === 1 ? 1.3 : 0.35 + 0.4 * (1 - this.k.reads);
        if (tired > 0.5) v *= 0.5;
        // A submission artist has no business trading: the worse the exchange suits him, the more he wants out of it.
        v *= 1 + 7 * Math.max(0, this.def.style.subBias - 0.5) * this.k.reads;
      }
      return v;
    });
    return this.combos[this.dice.pick(w)].beats;
  }

  /** Close the gap for the next beat, then ask for it at the right moment. */
  private press(s: MatchState, seen: Sight, dist: number, out: InputFrame): InputFrame {
    const me = s.fighters[this.who], a = me.action, now = s.tick, beat = this.plan[0], first = this.planT === this.planAt;
    if (now - this.planAt > (first ? 100 : 50)) { this.drop(); return out; }
    // The last press turned into an action: on to the next beat.
    if (this.sent) {
      if (a.kind === ActionKind.Strike && a.t <= 2) {
        if (this.feint === 1) {
          this.feint = 0; this.sent = false; this.planAt = now; out.b = Btn.Disengage;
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
    if (sc > reach) { out.mx = 127; if (sc > reach + 0.55 && this.def.attr.explosiveness > 78 && first && me.stamina > 0.65 && this.dice.chance(0.02)) out.b = Btn.Burst; return out; }
    if (sc < minReach(beat) * 0.85) { out.mx = -110; return out; }
    out.mx = 60;
    if (this.feint === 2) { this.feint = 0; out.b = Btn.Burst; out.mx = 0; out.mz = 0; this.planAt = now; return out; }
    // A strike pressed inside a burst step comes out as its flying or spinning version, so wait the step out.
    // Presses are remembered for about 13 ticks, so ask a little early rather than exactly on time.
    const ready = a.kind === ActionKind.None || (a.kind === ActionKind.Strike && a.phase === Phase.Recovery) || (a.kind === ActionKind.Burst && a.t > 13) || a.kind === ActionKind.Parry;
    if (!ready || this.sent) return out;
    if (isEntry(beat)) {
      if ((me.prevButtons & (Btn.Grapple | Btn.Sub)) !== 0) return out;
      out.b = ENTRY_BITS[beat]; out.mx = beat === Entry.TieUp ? 0 : 100; this.plan.shift(); this.planAt = now; return out;
    }
    const load = this.easy ? false : !seen.hurt ? this.dice.chance(0.08) && me.stamina > 0.6 : this.dice.chance(0.35);
    const bits = pressFor(beat, sc, load), button = bits & (Btn.LeadPunch | Btn.RearPunch | Btn.LeadKick | Btn.RearKick);
    if (!bits) { this.drop(); return out; }
    if ((me.prevButtons & button) !== 0) return out; // let go before pressing again
    out.b = bits; this.sent = true;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- defence
  /** Notice a strike, a human moment after it began, and decide what to do about it. */
  private watch(s: MatchState, seen: Sight, dist: number): void {
    if (seen.kind !== ActionKind.Strike) { this.readStrike = -1; return; }
    const began = seen.tick - seen.t;
    if (this.readStrike === seen.strike && Math.abs(began - this.readT) < 4) return;
    this.readStrike = seen.strike; this.readT = began;
    if (seen.phase !== Phase.Startup) return;
    const d = STRIKES[seen.strike], at = this.def.attr, dice = this.dice, now = s.tick;
    this.habit[d.zone] = this.habit[d.zone] * 0.97 + 1; this.learn(seen.strike);
    // A favourite is expected: seen sooner, answered on time.
    const known = this.fav === seen.strike ? clamp01((this.favShare - 0.25) * 2) * this.k.reads : 0;
    if (dist > d.maxRange + 0.5) return;
    const lands = began + seen.startup, left = lands - now;
    const skill = (d.zone === Zone.Legs ? at.footwork : Math.max(at.headMovement, at.blocking)) * 0.01;
    let p = this.k.defend * (0.45 + 0.65 * skill) * (1 - 0.35 * fatigueOf(s.fighters[this.who])) * (1 + 0.4 * known);
    if (left < 2) p *= 0.15 + 0.5 * known; // already on its way: only luck helps now
    // What follows a punch is easier to read than the punch. A one-two gets its second punch parried or slipped; a kicker's
    // hands get a shin lifted behind them.
    if ((seen.strike === S.Cross || seen.strike === S.LeadHook) && ROSTER[s.fighters[1 - this.who].def].style.kickBias > 0.3 && dice.chance(this.k.reads * (0.25 + 0.5 * this.habitOf(Zone.Legs)))) {
      const t = lands + 21; this.react = { at: t - 10, until: t - 8, b: Btn.Guard | Btn.LeadKick, mx: 0, mz: 0, counter: true }; return;
    }
    if (seen.strike === S.Jab && dice.chance(this.k.reads * 0.8)) {
      const t = now + Math.max(5, left + 16);
      this.react = dice.chance(at.headMovement / (at.headMovement + at.blocking * 0.9)) ? { at: t - 8, until: t + 5, b: Btn.Head, mx: 0, mz: dice.chance(0.5) ? 127 : -127, counter: true } : { at: t - 4, until: t + 9, b: Btn.Guard, mx: 0, mz: 0, counter: true };
      return;
    }
    // The cheapest defence is not being there. At the end of his reach, half a step back makes him pay for the whole strike.
    const reachK = dist / (isLegStrike(d) ? this.legS : this.armS) / d.maxRange;
    if (left > 3 && reachK > 0.74 && dice.chance(p * (0.35 + 0.6 * at.footwork * 0.01)) && fenceDistance(s.fighters[this.who].x, s.fighters[this.who].z).dist > 0.8) {
      this.react = { at: now, until: lands + 3, b: 0, mx: -127, mz: 0, counter: true }; return;
    }
    if (!dice.chance(p)) return;
    const late = Math.round(dice.range(0, 5) * (1.3 - this.k.reads) * (1 - known));
    const r: Reaction = { at: now + late, until: lands + 6, b: Btn.Guard, mx: 0, mz: 0, counter: true };
    if (d.zone === Zone.Legs) { r.b = Btn.Guard | Btn.LeadKick; r.at = Math.max(now, lands - 12); r.until = r.at + 2; }
    else if (d.zone === Zone.Body) { r.b = Btn.Guard | Btn.Body; if (isKick(d) && dice.chance(this.k.timing)) r.at = Math.max(now, lands - 5); }
    else {
      const slip = at.headMovement / (at.headMovement + at.blocking), straight = d.arcSide < 0.1 && d.arcUp < 0.3;
      if (straight && isFist(seen.strike) && dice.chance(this.k.timing)) r.at = Math.max(now, lands - 5);               // parry
      else if (left > 5 && dice.chance(slip * 1.1)) {
        r.b = Btn.Head; r.until = lands + 5;
        if (straight) { if (dice.chance(0.75)) r.mz = dice.chance(0.5) ? 127 : -127; else r.mx = -127; }
        else if (d.limb >= Limb.LeadLeg) r.mx = -127;                                                                    // nobody ducks into a head kick on purpose
        else if (dice.chance(0.45)) { r.mx = 127; r.mz = dice.chance(0.5) ? 127 : -127; } // roll under and come up on the other side
        else r.mx = dice.chance(0.6) ? 127 : -127;
      }
    }
    this.react = r;
  }

  private learn(id: number): void {
    this.total = this.total * 0.96 + 1; let best = 0;
    for (let i = 0; i < this.seenN.length; i++) { this.seenN[i] = this.seenN[i] * 0.96 + (i === id ? 1 : 0); if (this.seenN[i] > this.seenN[best]) best = i; }
    this.fav = best; this.favShare = this.total > 5 ? this.seenN[best] / this.total : 0;
  }
  private habitOf(z: Zone): number { return this.habit[z] / (this.habit[0] + this.habit[1] + this.habit[2]); }

  // ---------------------------------------------------------------------------------------------- feet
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
      this.want = home + dice.range(-0.14, 0.2) + 0.3 * tired + 0.42 * threat * this.k.reads;
      this.wary = threat * this.k.reads;
      // One weapon has one range. Do not stand in it: crowd a kicker, stay off a hooker.
      const pull = clamp01((this.favShare - 0.35) * 2.2) * this.k.reads;
      if (pull > 0 && this.fav !== S.Jab) { const d = STRIKES[this.fav]; this.want += ((d.maxRange > 1.38 ? 1.0 * this.armS : d.maxRange + 0.62) - this.want) * pull; }
      this.circle = dice.chance(0.24) ? 0 : dice.chance(0.5) ? 1 : -1;
      // Against the other stance, step to the outside of his lead foot.
      if (this.k.reads > 0.4 && seen.stance !== me.stance && dice.chance(0.6)) this.circle = me.stance === 0 ? -1 : 1;
      this.cover = dice.chance(clamp01(this.k.defend * (0.45 + 0.6 * st.handHeight) * this.def.attr.blocking * 0.0135)) ? 1 : 0;
      this.low = this.k.reads > 0.4 && dice.chance((this.habitOf(Zone.Body) - 0.35) * 2);
    }
    // In and out, never standing on one distance.
    this.bob += (0.05 + 0.09 * st.bounce) * st.rhythm;
    const want = this.want + dsin(this.bob) * (0.05 + 0.1 * st.bounce) + (this.exit > 0 && st.aggression < 0.85 ? 0.4 : 0) + (seen.tired === 0 && tired > 0.6 ? 0.25 : 0);
    const gap = dist - want;
    // Nobody circles without end. Two or three steps, then he sets his feet and looks; a dancer for a moment, a flat-footed man for longer.
    if (this.set > 0) { if (--this.set === 0) this.set = -Math.round(dice.range(26, 62) * (0.7 + 0.5 * st.rhythm)); } else if (++this.set >= 0) this.set = Math.round(dice.range(18, 58) * (1.35 - 0.7 * st.rhythm) * (1 + 0.8 * tired));
    const held = this.set > 0;
    out.mx = Math.trunc(clamp(gap * (held ? 260 : 340), -115, 115)); if (Math.abs(gap) < (held ? 0.22 : 0.08)) out.mx = 0;
    out.mz = held ? 0 : Math.trunc(this.circle * (55 + 40 * this.def.attr.footwork * 0.01));
    // Back to the fence: get off it sideways rather than walking further into it.
    const back = fenceDistance(me.x, me.z).dist;
    if (back < 0.95 && dist < 2.2) { const side = this.roomSide(s); out.mz = side * 127; if (out.mx < 0) out.mx = 0; }
    // His back to the fence: cut him off instead of following him.
    else if (st.aggression > 0.6 && fenceDistance(o.x, o.z).dist < 1.2 && dist < 2.6) {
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
