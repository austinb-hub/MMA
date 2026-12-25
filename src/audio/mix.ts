/**
 * OWNER: Arena. The desk. Takes the sounds of bank.ts and house.ts and decides when, how loud, from which side and how far
 * away. Works on any kind of audio context: live in the game, or offline (tools/audio-check), where a whole fight is
 * mixed faster than it happens and measured.
 */
import { ActionKind, HitResult, MatchPhase, Mode, Pos, RefSignal, Region, StrikeId, Weapon } from '../shared/ids';
import type { MatchState, SimEvent } from '../shared/state';
import { STRIKES } from '../sim/combat';
import { ROSTER } from '../data/roster';
import { fallTime } from '../sim/combat/weight';
import { BREAK, INTRO, READY, RULES } from '../sim/match/timing';
import { Cheer, Night } from '../sim/night';
import { type Sound, TAKES } from './bank';
import { SwingCues } from './cues';
import { RATE } from './dsp';
import { CHANT_BAR, HOUSE_RATE, HOUSE_TAKES, type House } from './house';
import type { Made } from './soundWorker';

export type Bus = 'master' | 'crowd' | 'effects' | 'ui';
interface Shot { at: number; gain: number; pan?: number; /** Playback speed: pitch and length together. */ rate?: number; /** Share sent into the hall. */ wet?: number; /** Muffles it. */ dark?: number; bus?: 'effects' | 'ui' | 'crowd' }
/** How much of a man comes down, 1 for 70 kg. */ const weightOf = (def: number): number => clamp(ROSTER[def].physique.massKg / 70, 0.7, 1.7);
/** A sound's number for a man of 70 kg and for one of 112, and everybody between and beyond by his own weight, whatever class he fights in. */ const byWeight = (def: number, light: number, heavy: number): number => light + ((heavy - light) * (weightOf(def) - 1)) / 0.6;
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

export class Mix {
  readonly gains: Record<Bus, GainNode>; private readonly room: ConvolverNode; private readonly duck: GainNode; private readonly tone: BiquadFilterNode; private readonly takes = new Map<string, AudioBuffer[]>(); private readonly last = new Map<string, number>(); private readonly beds: Partial<Record<House, GainNode>> = {}; private readonly breath: { gain: GainNode; low: BiquadFilterNode; high: BiquadFilterNode }[] = [];
  private readonly cues = new SwingCues(); private readonly stride = [0, 0]; private readonly roll = [0, 0]; private readonly shout = [2, 3.4]; private readonly seen = { cheer: -1, night: null as Night | null, phase: -1 }; private own: Night | null = null; private ownTick = -1; private n = 0; private ducked = 0; private whistled = 0;
  /** What the building remembers, from the session: both players hear the crowd do the same. */ night: Night | null = null;

  constructor(readonly ctx: BaseAudioContext, vol: Record<Bus, number>) {
    const mk = (v: number): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; }, sum = mk(1); this.gains = { master: mk(vol.master ** 2), crowd: mk(vol.crowd ** 2), effects: mk(vol.effects ** 2), ui: mk(vol.ui ** 2) }; const G = this.gains;
    this.room = ctx.createConvolver(); this.room.normalize = false; const back = mk(1); this.room.connect(back).connect(G.effects); this.duck = mk(1); this.tone = ctx.createBiquadFilter(); this.tone.type = 'highshelf'; this.tone.frequency.value = 1500; this.tone.gain.value = -8; const floor = ctx.createBiquadFilter(); floor.type = 'highpass'; floor.frequency.value = 170; floor.Q.value = 0.6; /* the bottom belongs to the blows */ this.tone.connect(floor).connect(this.duck).connect(G.crowd); G.effects.connect(sum); G.crowd.connect(sum); G.ui.connect(sum);
    // A hand on the fader, then a wall. WebAudio's compressor adds make-up gain by itself; `trim` takes it back out.
    const glue = ctx.createDynamicsCompressor(); glue.threshold.value = -20; glue.ratio.value = 2; glue.knee.value = 12; glue.attack.value = 0.012; glue.release.value = 0.2; const wall = ctx.createDynamicsCompressor(); wall.threshold.value = -5; wall.ratio.value = 20; wall.knee.value = 0; wall.attack.value = 0.001; wall.release.value = 0.09;
    const trim = mk(0.85), soft = ctx.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < c.length; i++) { const x = (i / 1024 - 1) * 1.5, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.22 * Math.tanh((a - 0.7) / 0.22)); } soft.curve = c; const pre = mk(1 / 1.5); // never above -0.7 dB, whatever happens
    sum.connect(glue).connect(wall).connect(trim).connect(pre).connect(soft).connect(G.master).connect(ctx.destination);
  }
  /** A sound has been made. */
  add(m: Made): void {
    const b = this.ctx.createBuffer(m.data.length, m.data[0].length, m.house ? HOUSE_RATE : RATE); m.data.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i)); if (m.name === 'hall') { this.room.buffer = this.fitted(b); return; }
    const l = this.takes.get(m.name) ?? []; l[m.take] = b; this.takes.set(m.name, l); if (m.name === 'murmur' || m.name === 'buzz' || m.name === 'clap' || m.name === 'music') this.bed(m.name, b);
    if (m.name === 'gasp' && m.take === 0) this.lungs();
  }
  /** An echo has to be in the rate the machine plays at, unlike everything else: many play at 48000. As loud as before: more samples, each a little less. */
  private fitted(b: AudioBuffer): AudioBuffer {
    const to = this.ctx.sampleRate, k = b.sampleRate / to; if (k === 1) return b; const n = Math.floor(b.length / k), o = this.ctx.createBuffer(b.numberOfChannels, n, to);
    for (let c = 0; c < b.numberOfChannels; c++) { const from = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; d[i] = ((from[j] ?? 0) * (1 - f) + (from[j + 1] ?? 0) * f) * k; } } return o;
  }
  private bed(name: House, b: AudioBuffer): void { const g = this.ctx.createGain(), s = this.ctx.createBufferSource(); g.gain.value = 0; s.buffer = b; s.loop = true; s.connect(g).connect(this.tone); s.start(0, 0); this.beds[name] = g; if (name !== 'murmur' && name !== 'buzz') return; const t = this.ctx.createBufferSource(); t.buffer = b; t.loop = true; t.playbackRate.value = 0.943; t.connect(g); t.start(0, b.duration * 0.47); } // two copies that never meet again
  private lungs(): void {
    const c = this.ctx, n = c.createBuffer(1, RATE * 3, RATE), d = n.getChannelData(0); let q = 77; for (let i = 0; i < d.length; i++) { q = (Math.imul(q, 1664525) + 1013904223) | 0; d[i] = q / 2147483648; }
    for (let i = 0; i < 2; i++) { const s = c.createBufferSource(), low = c.createBiquadFilter(), high = c.createBiquadFilter(), g = c.createGain(), h = c.createGain(); s.buffer = n; s.loop = true; low.type = high.type = 'bandpass'; low.Q.value = 2.2; high.Q.value = 2.6; low.frequency.value = 900; high.frequency.value = 2300; h.gain.value = 0.5; g.gain.value = 0; s.connect(low).connect(g); s.connect(high).connect(h).connect(g); g.connect(this.gains.effects); s.start(0, i * 1.3); this.breath.push({ gain: g, low, high }); }
  }
  /** A take other than the last one heard. */
  private pick(name: Sound | House): AudioBuffer | undefined { const l = this.takes.get(name); if (!l?.length) return; const N = l.length, k = this.last.get(name) ?? 0, i = N < 2 ? 0 : (k + 1 + Math.floor(this.chance() * (N - 1))) % N; this.last.set(name, i); return l[i] ?? l.find(Boolean); }
  private chance(): number { this.n = (Math.imul(this.n ^ (this.n >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; let t = this.n; t = Math.imul(t ^ (t >>> 13), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; }
  play(name: Sound | House, s: Shot): AudioBufferSourceNode | null {
    const b = this.pick(name), c = this.ctx; if (!b || s.gain < 0.003) return null; const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.playbackRate.value = (s.rate ?? 1) * (name in HOUSE_TAKES ? 0.97 + 0.06 * this.chance() : 0.94 + 0.12 * this.chance()); g.gain.value = s.gain; let n: AudioNode = src;
    if (s.dark) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = s.dark; f.Q.value = 0.5; n = n.connect(f); } n = n.connect(g); if (s.pan) { const p = c.createStereoPanner(); p.pan.value = clamp(s.pan, -0.9, 0.9); n = n.connect(p); }
    if (s.bus === 'crowd') n.connect(this.tone); else { n.connect(this.gains[s.bus ?? 'effects']); const w = s.wet ?? 0.25; if (w > 0) { const q = c.createGain(); q.gain.value = w; n.connect(q).connect(this.room); } } src.start(Math.max(s.at, 0)); return src;
  }
  /** The crowd steps back for something that matters. */
  private dip(at: number, to: number, hold: number): void { if (at < this.ducked) return; this.ducked = at + hold; const g = this.duck.gain; g.setTargetAtTime(to, at, 0.015); g.setTargetAtTime(1, at + hold, 0.22); }

  private blow(e: Extract<SimEvent, { type: 'contact' }>, at: number, pan: number, /** how much of a man takes it, 1 for 70 kg */ big: number): void {
    const w = STRIKES[e.strike].weapon, leg = w === Weapon.Shin || w === Weapon.Foot || w === Weapon.Heel, hard = w === Weapon.Elbow, knee = w === Weapon.Knee, p = Math.min(2, Math.max(0.05, e.power)), g = (0.08 + 0.62 * p) * (0.88 + 0.12 * big), low = 1 / Math.sqrt(Math.sqrt(big)), wet = 0.16 + 0.12 * Math.min(1.4, p), P = (n: Sound, gain: number, o: Partial<Shot> = {}): void => { if (e.late && n === 'thud') return; /* the touch that was told first has given one already */ this.play(n, { at, gain: gain * g, pan, wet, ...o }); };
    switch (e.result) {
      case HitResult.Miss: case HitResult.Slipped: return;
      case HitResult.Parried: case HitResult.Caught: this.play('tap', { at, gain: 0.22, pan, wet: 0.15 }); return;
      case HitResult.Checked: P('bone', 1.25, { rate: low }); P('thud', 0.35); return;
      case HitResult.Blocked: P('pad', leg ? 0.9 : 0.75, { rate: leg ? 0.85 * low : low }); if (!leg) P('thud', 0.32 * Math.min(1.2, p), { rate: 1.05 * low }); if (leg) { P('shin', 0.36, { dark: 2600 }); P('thud', 0.45); } return;
      default: break;
    }
    const soft = e.result === HitResult.Partial ? 0.7 : 1;
    if (e.region === Region.Head) { P(leg ? 'shin' : hard || knee ? 'elbow' : 'glove', soft * (leg ? 1.05 : 1), { rate: (leg ? 1.12 : 1) * low }); P('thud', soft * 0.55 * Math.min(1.3, p), { rate: 1.15 * low }); if (p > 0.7) this.play('splash', { at: at + 0.012, gain: 0.05 + 0.05 * p, pan }); }
    else if (e.region === Region.Body) { P('body', soft * 1.05, { rate: low }); if (leg) P('shin', soft * 0.8, { rate: 0.94 * low, dark: 3600 }); else if (!knee) P('glove', soft * 0.38, { dark: 2200 }); P('thud', soft * 0.5 * p); if (p > 0.55) this.play('grunt', { at: at + 0.05, gain: 0.05 + 0.09 * Math.min(1.5, p), pan, rate: low, wet: 0.12 }); }
    else { P('shin', soft * 1.15, { rate: (e.strike === StrikeId.CalfKick ? 1.12 : 1) * low }); P('thud', soft * 0.42 * p); }
    // the more of a man there is behind a blow the lower it is heard, and the low part comes a moment after the crack
    if (p > 0.75) this.play('thud', { at: at + 0.009, gain: 0.5 * Math.min(1.1, p - 0.55) * soft, pan, wet: 0.2, rate: 0.74 * low });
    if (g > 0.5) this.dip(at, 0.62, 0.12);
  }

  /** One picture's worth. `at`: when, on the context's clock, the moment `curr` is heard. */
  /** The last time gloves met, or did not, that has been heard. */ private gloves = 0;
  update(curr: MatchState, events: readonly SimEvent[], dt: number, local: 0 | 1, at: number): void {
    const fighting = curr.phase === MatchPhase.Fighting, [a, b] = curr.fighters, apart = Math.min(0.34, 0.08 + 0.1 * Math.hypot(a.x - b.x, a.z - b.z)), side = (i: number): number => (i === local ? -apart : apart); let voices = 0; this.n = (this.n + curr.tick) | 0;
    let night = this.night; if (!night) { night = this.own ??= new Night(1); if (curr.tick !== this.ownTick) { this.ownTick = curr.tick; night.step(curr, events); } }
    for (const e of events) {
      if (voices > 14) break; // a correction can deliver a pile at once; nobody needs to hear all of it
      switch (e.type) {
        case 'contact': this.blow(e, at, side(e.victim), weightOf(curr.fighters[e.victim].def)); voices++; break;
        case 'knockdown': { // his weight is on the canvas well after the blow, and not all of it at once: a knee or the seat, then the back, then an arm that follows
          const f = curr.fighters[e.who], big = weightOf(f.def), T = at + fallTime(f); this.play('thud', { at: T - 0.1, gain: 0.3 * big, pan: side(e.who), rate: 0.9 / Math.sqrt(big) }); this.play('slam', { at: T, gain: 0.72 * Math.sqrt(big), pan: side(e.who), wet: 0.4, rate: 1.04 / Math.sqrt(big) ** 0.6 }); this.play('thud', { at: T + 0.004, gain: 0.55 * big, pan: side(e.who), wet: 0.3, rate: 0.72 }); this.play('tap', { at: T + 0.16, gain: 0.12, pan: side(e.who) }); this.play('rustle', { at: T + 0.02, gain: 0.2, pan: side(e.who) }); this.dip(T - 0.02, 0.6, 0.2); voices++; break; }
        case 'guardBreak': { const pan = side(e.who); this.play('pad', { at, gain: 0.85, pan, wet: 0.36, rate: 0.8 }); this.play('body', { at: at + 0.012, gain: 0.4, pan, rate: 0.86 }); this.play('grunt', { at: at + 0.07, gain: 0.34, pan }); voices += 3; break; } // both arms knocked away at once: lower and wider than any one block
        case 'slam': { const big = (weightOf(a.def) + weightOf(b.def)) / 2; this.play('slam', { at, gain: 0.35 + 0.5 * Math.min(1.3, e.power), pan: side(e.who), wet: 0.42, rate: 1.03 / Math.sqrt(big) ** 0.6 }); this.play('thud', { at: at + 0.004, gain: (0.35 + 0.4 * e.power) * big, pan: side(e.who), wet: 0.3, rate: 0.72 }); } this.play('rustle', { at: at + 0.03, gain: 0.25 }); this.play('grunt', { at: at + 0.04, gain: 0.10, pan: side(e.who) }); this.dip(at, 0.55, 0.2); voices++; break;
        case 'fence': this.play('fence', { at, gain: 0.22 + 0.4 * Math.min(1.2, e.power), pan: side(e.who) * 1.3, wet: 0.28, rate: byWeight(curr.fighters[e.who].def, 1, 0.93) }); this.play('thud', { at, gain: 0.12 + 0.2 * e.power, pan: side(e.who) }); voices++; break;
        case 'grapple': if (e.outcome !== 'fail') this.play('rustle', { at, gain: e.outcome === 'start' ? 0.13 : 0.2, pan: side(e.who) * 0.5, wet: 0.12 }); break;
        case 'bell': if (e.kind === 'tenSeconds') this.play('clack', { at, gain: 0.5, pan: 0.35, wet: 0.5 }); else { this.play('horn', { at, gain: 0.34, pan: 0.2, wet: 0.6, rate: 1 }); this.dip(at, 0.6, 1.1); } break;
        case 'ref': if (e.signal === RefSignal.None || e.signal === RefSignal.Watching) break;
          if (e.signal === RefSignal.Ready) { for (const t of READY.ask) this.play('order', { at: at + t / 60, gain: 0.24, pan: 0, wet: 0.3, rate: t === READY.ask[0] ? 1 : 1.04 }); this.dip(at, 0.75, 1.2); break; }
          if (e.signal === RefSignal.Rules) { for (const t of RULES) for (const [d, r] of [[0.05, 0.9], [0.42, 0.84], [0.74, 0.8]]) this.play('order', { at: at + t / 60 + d, gain: 0.11, pan: 0, wet: 0.2, rate: r, dark: 3200 }); this.dip(at, 0.7, 4); break; } this.play('order', { at: at + 0.02, gain: e.signal === RefSignal.Work ? 0.17 : 0.3, pan: 0, wet: 0.3 }); if (e.signal === RefSignal.Stop || e.signal === RefSignal.WaveOff) this.play('order', { at: at + 0.34, gain: 0.3, wet: 0.3 }); this.dip(at, 0.72, 0.4); break;
        default: break;
      }
    }
    if (curr.phase === MatchPhase.Intro) { const now = curr.rules.gloveT; if (now > this.gloves && curr.rules.glove === 1) this.play('pad', { at, gain: 0.3, pan: 0, wet: 0.2, rate: 1.25 }); this.gloves = now; }
    for (const i of this.cues.step(curr)) { const d = STRIKES[curr.fighters[i].action.strike], leg = d.limb >= 2; if (d.commit > 0.25) this.play(leg ? 'swoosh' : 'swish', { at, gain: (leg ? 0.055 : 0.04) + 0.08 * d.commit, pan: side(i), wet: 0.06 }); this.play('puff', { at: at + 0.012, gain: 0.035 + 0.06 * d.commit, pan: side(i), wet: 0.08, rate: byWeight(curr.fighters[i].def, 1, 0.9) }); }
    for (let i = 0; i < 2; i++) this.body(curr, i, i === local, dt, at, side(i), fighting);
    this.corners(curr, night, dt, at, local); this.house(curr, night, dt, at);
  }
  private body(s: MatchState, i: number, mine: boolean, dt: number, at: number, pan: number, fighting: boolean): void {
    const f = s.fighters[i], v = Math.hypot(f.vx, f.vz), up = f.mode === Mode.Standing || f.mode === Mode.Walkout || (s.grapple.pos !== Pos.None && s.grapple.pos <= Pos.SingleLegShot);
    if (up) { this.stride[i] += (v + Math.abs(f.yawV) * 0.12) * dt; if (this.stride[i] > byWeight(f.def, 0.44, 0.52)) { this.stride[i] = this.chance() * 0.1; const k = Math.min(1, v / 2.4); this.play('step', { at, gain: 0.05 + 0.10 * k * byWeight(f.def, 1, 1.3), pan, wet: 0.1, rate: byWeight(f.def, 1.05, 0.85) }); if (this.chance() < 0.45 + 0.3 * k) this.play('scuff', { at: at + 0.01, gain: 0.02 + 0.05 * k, pan, wet: 0.08 }); if (Math.abs(f.yawV) > 3 && this.chance() < 0.35) this.play('squeak', { at, gain: 0.018, pan, wet: 0.15 }); } }
    else { this.roll[i] += v * dt; if (this.roll[i] > 0.22) { this.roll[i] = 0; this.play('rustle', { at, gain: 0.06 + 0.07 * Math.min(1, v), pan: pan * 0.5, wet: 0.1 }); } }
    if (fighting && s.grapple.pos !== Pos.None && f.action.kind === ActionKind.None && s.grapple.move !== 0 && s.grapple.mover === i && s.grapple.mt === 6 && this.chance() < 0.5) this.play('grunt', { at, gain: 0.05, pan: pan * 0.6, rate: byWeight(f.def, 0.98, 0.86), wet: 0.1 });
    // In through the nose, out through the mouth; nobody hears it until he is tired.
    const b = this.breath[i]; if (!b) return; const w = f.body.wind, inhale = f.breath < 0.42, ph = inhale ? f.breath / 0.42 : (f.breath - 0.42) / 0.58, env = Math.sin(Math.PI * Math.min(1, ph * (inhale ? 1 : 1.25))), near = s.phase === MatchPhase.RoundBreak ? (mine ? 1.8 : 0.2) : mine ? 1 : 0.55, amp = s.phase === MatchPhase.Over ? 0 : clamp(w * 0.9 + (1 - f.stamina) * 0.5 - 0.14, 0, 1) * 0.05 * env * near * (inhale ? 0.7 : 1);
    b.gain.gain.setTargetAtTime(amp, at, 0.03); b.low.frequency.setTargetAtTime(inhale ? 1500 : 720 + 260 * w, at, 0.05); b.high.frequency.setTargetAtTime(inhale ? 3100 : 1900 + 300 * w, at, 0.05);
  }
  /** Blue's people are on blue's side. They shout more when it goes wrong, and never both at once. */
  private corners(s: MatchState, night: Night, dt: number, at: number, local: 0 | 1): void {
    const rest = s.phase === MatchPhase.RoundBreak && s.phaseT > 260 && s.phaseT < BREAK.up; if (s.phase !== MatchPhase.Fighting && !rest) return;
    for (let i = 0; i < 2; i++) { this.shout[i] -= dt; if (this.shout[i] > 0) continue; const f = s.fighters[i], o = s.fighters[1 - i], worry = clamp(f.body.stun + (f.mode === Mode.KnockedDown ? 1 : 0) + (s.grapple.sub.id && s.grapple.sub.attacker !== i ? 0.7 : 0), 0, 1), joy = clamp(o.body.stun + (o.mode === Mode.KnockedDown ? 1 : 0), 0, 1), hot = Math.max(worry, joy);
      if (rest) { this.shout[i] = 0.9 + 1.6 * this.chance(); if (i === local) this.play('corner', { at, gain: 0.10, pan: (this.chance() - 0.5) * 0.5, rate: 0.84, wet: 0.05, dark: 2400 }); continue; }
      this.play('corner', { at, gain: (0.06 + 0.08 * hot) * (0.7 + 0.6 * this.chance()), pan: (i === local ? -0.62 : 0.62) + (this.chance() - 0.5) * 0.2, wet: 0.34, dark: 5200 }); this.shout[i] = (2.4 + 6 * this.chance()) * (1 - 0.55 * hot) * (1.1 - 0.3 * night.heat); this.shout[1 - i] = Math.max(this.shout[1 - i], 0.7); }
  }
  private house(s: MatchState, night: Night, dt: number, at: number): void {
    const S = this.seen, h = night.heat, to = (n: House, v: number, t: number): void => { this.beds[n]?.gain.setTargetAtTime(v, at, t); }, age = (s.tick - night.cheerTick) / 60;
    if (S.night !== night) { S.night = night; S.cheer = night.cheerTick; }
    if (night.cheerTick > S.cheer && night.cheer !== Cheer.None) {
      S.cheer = night.cheerTick; const p = night.cheerPower; if (age < 2) switch (night.cheer) {
        case Cheer.Ooh: this.play('ooh', { at, gain: 0.12 + 0.5 * p, bus: 'crowd' }); break;
        case Cheer.Roar: this.play('roar', { at, gain: 0.16 + 0.75 * p * p, bus: 'crowd' }); if (p > 0.7) { this.play('roar', { at: at + 0.55, gain: 0.55 * p, bus: 'crowd', rate: 1.03 }); this.play('ooh', { at, gain: 0.4 * p, bus: 'crowd' }); for (let k = 0; k < 3; k++) this.play('whistle', { at: at + 0.8 + this.chance() * 2.4, gain: 0.05 + 0.05 * this.chance(), bus: 'crowd' }); } break;
        case Cheer.Boo: this.play('boo', { at, gain: 0.34 * p + 0.1, bus: 'crowd' }); for (let k = 0; k < 2; k++) this.play('whistle', { at: at + 0.5 + this.chance() * 2, gain: 0.05, bus: 'crowd' }); break;
        case Cheer.Chant: { const b = this.takes.get('chant')?.[night.chantFor % 2], c = this.ctx; if (b) { const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = true; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.42 * p + 0.06, at + 2.2); g.gain.setValueAtTime(0.42 * p + 0.06, at + 3 * CHANT_BAR - 3); g.gain.linearRampToValueAtTime(0, at + 3 * CHANT_BAR); src.connect(g).connect(this.tone); src.start(at, Math.max(0, age) % CHANT_BAR); src.stop(at + 3 * CHANT_BAR + 0.1); } break; }
        default: break;
      }
    }
    this.whistled -= dt; if (this.whistled < 0) { this.whistled = 3 + 9 * this.chance(); if (this.chance() < h + 0.15) this.play('whistle', { at, gain: 0.02 + 0.04 * h, bus: 'crowd' }); }
    const intro = s.phase === MatchPhase.Intro, rest = s.phase === MatchPhase.RoundBreak, done = s.phase === MatchPhase.Stopped || s.phase === MatchPhase.Decision, over = s.phase === MatchPhase.Over; const t = s.phaseT / 60;
    to('murmur', over ? 0.05 : 0.13 * (1.1 - 0.5 * h), 0.5); to('buzz', over ? 0.02 : 0.02 + 0.44 * Math.pow(h, 1.35), h > 0.4 ? 0.25 : 0.7); to('clap', 0.5 * Math.max(night.cheer === Cheer.Roar ? night.cheerPower * clamp(age * 2, 0, 1) * clamp(1.2 - age / 5, 0, 1) : 0, done && t > 5 ? 0.35 : 0) * 0.8, 0.35);
    to('music', intro ? (s.phaseT < INTRO.centre - 60 ? 0.42 : 0) : rest && t > 2.5 && s.phaseT < BREAK.walkOut ? 0.11 : done && t > 3.5 ? 0.16 : 0, intro ? 0.45 : 0.9); this.tone.gain.setTargetAtTime(-9 + 9 * h, at, 0.3);
  }
  ui(kind: 'move' | 'confirm' | 'back', at: number): void { if (kind === 'move') this.play('tap', { at, gain: 0.09, wet: 0, bus: 'ui' }); else { this.play('step', { at, gain: 0.5, wet: 0, bus: 'ui', rate: kind === 'confirm' ? 1.5 : 1.15 }); this.play('tap', { at, gain: kind === 'confirm' ? 0.18 : 0.10, wet: 0, bus: 'ui' }); } }
  /** Leaves the arena: the hall goes quiet, the desk stays on. */
  hush(at: number): void { for (const g of Object.values(this.beds)) g.gain.setTargetAtTime(0, at, 0.15); for (const b of this.breath) b.gain.gain.setTargetAtTime(0, at, 0.05); this.stride[0] = this.stride[1] = 0; this.cues.reset(); this.seen.night = null; this.own = null; }
}
