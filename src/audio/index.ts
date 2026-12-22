/**
 * OWNER: Agent 1. createAudio(): the only thing other modules use. Safe to construct and call anywhere, including without
 * WebAudio and before the first user gesture: until resume() succeeds every call is a cheap no-op.
 */
import type { MatchState, SimEvent } from '../shared/state';
import { HitResult, MatchPhase, Mode, RefSignal, WeightClass } from '../shared/ids';
import { STRIKES } from '../sim/combat';
import { bark, burst, clapper, fence, horn, impact, makeNoise, makeRoom, scuff, slam, swing, thump } from './synth';
import type { Bus } from './synth';
import { createCrowd } from './crowd';
import { SwingCues } from './cues';
import type { Crowd } from './crowd';

export type AudioChannel = 'master' | 'crowd' | 'effects' | 'ui';
export interface GameAudio {
  /** Call from a click or key press. Resolves once sound can play (or at once when it never can). */
  resume(): Promise<void>;
  /** Once per rendered frame, with the events drained since the last one. */
  update(prev: MatchState, curr: MatchState, events: readonly SimEvent[], dt: number, localIndex?: 0 | 1): void;
  /** 0..1, perceptual (squared). */
  setVolume(channel: AudioChannel, v: number): void;
  ui(kind: 'move' | 'confirm' | 'back'): void;
  /** Silence the fight (leaving the arena) without tearing the graph down. */
  stop(): void;
  dispose(): void;
}
interface Breather { gain: GainNode; filter: BiquadFilterNode; src: AudioBufferSourceNode }
interface Graph { ctx: AudioContext; bus: Bus; gains: Record<AudioChannel, GainNode>; crowd: Crowd; breath: Breather[]; ui: Bus }

export function createAudio(): GameAudio {
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const vol: Record<AudioChannel, number> = { master: 0.8, crowd: 0.7, effects: 1, ui: 0.6 };
  let g: Graph | null = null, dead = false;
  const cues = new SwingCues();
  const stride = [0, 0]; // metres since the last footfall we voiced

  const build = (): Graph => {
    const ctx = new Ctor!({ latencyHint: 'interactive' });
    const mk = (v: number): GainNode => { const n = ctx.createGain(); n.gain.value = v * v; return n; };
    const gains = { master: mk(vol.master), crowd: mk(vol.crowd), effects: mk(vol.effects), ui: mk(vol.ui) };
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 5; limit.attack.value = 0.002; limit.release.value = 0.16; limit.knee.value = 8;
    const room = ctx.createConvolver(), roomLp = ctx.createBiquadFilter(); room.buffer = makeRoom(ctx); room.normalize = true; roomLp.type = 'lowpass'; roomLp.frequency.value = 3800;
    gains.effects.connect(limit); gains.crowd.connect(limit); gains.ui.connect(limit); room.connect(roomLp).connect(gains.effects); limit.connect(gains.master).connect(ctx.destination);
    const noise = makeNoise(ctx, 2, false), pink = makeNoise(ctx, 5, true);
    const bus: Bus = { ctx, dry: gains.effects, wet: room, noise, pink };
    const breath = [0, 1].map(() => {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(); src.buffer = noise; src.loop = true; filter.type = 'bandpass'; filter.Q.value = 1.6; filter.frequency.value = 1200; gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(gains.effects); src.start(0, Math.random()); return { gain, filter, src };
    });
    return { ctx, bus, gains, crowd: createCrowd(ctx, gains.crowd, pink), breath, ui: { ...bus, dry: gains.ui } };
  };
  const live = (): Graph | null => (g && !dead && g.ctx.state === 'running' ? g : null);
  const panAt = (x: number, local: 0 | 1): number => Math.max(-0.35, Math.min(0.35, x * 0.08)) * (local === 0 ? 1 : -1);

  return {
    async resume() {
      if (dead || !Ctor) return;
      try { g ??= build(); if (g.ctx.state !== 'running') await g.ctx.resume(); } catch { g = null; }
    },
    update(_prev, curr, events, dt, localIndex = 0) {
      const a = live(); if (!a) return;
      const { bus, crowd } = a, now = a.ctx.currentTime + 0.005, fighting = curr.phase === MatchPhase.Fighting;
      let voices = 0;
      for (const e of events) {
        if (voices > 14) break; // a correction can deliver a pile at once; nobody needs to hear all of it
        const who = 'who' in e ? curr.fighters[e.who] : null, pan = who ? panAt(who.x, localIndex) : 0;
        switch (e.type) {
          case 'contact': {
            impact(bus, now, STRIKES[e.strike].weapon, e.region, e.result, e.power, panAt(e.x, localIndex)); voices++;
            if (e.result === HitResult.Clean || e.result === HitResult.Partial) { crowd.excite(0.05 + 0.16 * Math.min(1.5, e.power)); if (e.power > 1.05) crowd.react('ooh', Math.min(0.75, 0.25 + 0.25 * e.power)); }
            else crowd.excite(0.03);
            // A big one that found nothing: the building breathes in.
            if ((e.result === HitResult.Miss || e.result === HitResult.Slipped) && STRIKES[e.strike].commit > 0.55) crowd.react('ooh', 0.3);
            break;
          }
          case 'rocked': crowd.excite(0.5); crowd.react('roar', 0.5); break;
          case 'knockdown': slam(bus, now + 0.28, 0.9, pan); crowd.excite(1); crowd.react('roar', 0.95); voices++; break;
          case 'slam': slam(bus, now, e.power, panAt(e.x, localIndex)); crowd.excite(0.25 + 0.4 * e.power); if (e.power > 0.7) crowd.react('ooh', 0.6); voices++; break;
          case 'fence': fence(bus, now, e.power, pan); voices++; break;
          case 'grapple': if (e.outcome === 'success') crowd.excite(0.08); break;
          case 'sub': crowd.excite(e.outcome === 'finish' ? 1 : 0.22); if (e.outcome === 'finish') crowd.react('roar', 0.9); else if (e.outcome === 'escaped') crowd.react('ooh', 0.5); break;
          case 'bell': if (e.kind === 'tenSeconds') clapper(bus, now); else horn(bus, now, e.kind === 'start' ? 0.8 : 1.25); crowd.excite(e.kind === 'tenSeconds' ? 0.15 : 0.45); break;
          case 'ref':
            if (e.signal === RefSignal.Fight) { bark(bus, now + 0.02, 155, 0.24, 0.3); }
            else if (e.signal === RefSignal.Stop || e.signal === RefSignal.WaveOff) { bark(bus, now, 175, 0.2, 0.34); bark(bus, now + 0.27, 165, 0.22, 0.34); }
            else if (e.signal !== RefSignal.None && e.signal !== RefSignal.Watching) bark(bus, now, 140, 0.2, 0.2);
            break;
          case 'finish': crowd.excite(1); crowd.react('roar', 1); break;
        }
      }
      for (const i of cues.step(curr)) { const d = STRIKES[curr.fighters[i].action.strike]; swing(bus, now, d.limb >= 2, d.commit, panAt(curr.fighters[i].x, localIndex)); }
      for (let i = 0; i < 2; i++) {
        const f = curr.fighters[i], sp = Math.hypot(f.vx, f.vz), heavy = curr.weightClass === WeightClass.Heavyweight, pan = panAt(f.x, localIndex);
        if (f.mode === Mode.Standing && curr.grapple.pos === 0) {
          stride[i] += (sp + Math.abs(f.yawV) * 0.12) * dt;
          if (stride[i] > (heavy ? 0.5 : 0.42)) { stride[i] = Math.random() * 0.12; scuff(bus, now, sp, heavy, pan); }
        }
        // Breathing: in through the nose, out through the mouth, and nobody hears it until he is tired.
        const b = a.breath[i], w = f.body.wind, inhale = f.breath < 0.42, ph = inhale ? f.breath / 0.42 : (f.breath - 0.42) / 0.58, env = Math.sin(Math.PI * Math.min(1, ph * (inhale ? 1 : 1.25)));
        const near = i === localIndex ? 1 : 0.55, amp = curr.phase === MatchPhase.Over ? 0 : Math.max(0, w - 0.12) * 0.075 * env * near * (inhale ? 0.7 : 1);
        b.gain.gain.setTargetAtTime(amp, now, 0.03); b.filter.frequency.setTargetAtTime(inhale ? 1900 : 950 + 350 * w, now, 0.05);
      }
      const g0 = curr.grapple, calm = fighting ? Math.min(1, g0.pos !== 0 ? g0.stall / 1200 : 0) : 0.3;
      crowd.frame(dt, calm);
    },
    setVolume(channel, v) { vol[channel] = Math.max(0, Math.min(1, v)); if (g) g.gains[channel].gain.setTargetAtTime(vol[channel] ** 2, g.ctx.currentTime, 0.03); },
    ui(kind) {
      const a = live(); if (!a) return; const t = a.ctx.currentTime + 0.003;
      if (kind === 'move') burst(a.ui, { at: t, type: 'bandpass', freq: 1500, q: 2, gain: 0.14, decay: 0.006, wet: 0 });
      else { thump(a.ui, t, kind === 'confirm' ? 170 : 130, kind === 'confirm' ? 90 : 60, 0.4, 0.035, 0, 0.1); burst(a.ui, { at: t, type: 'bandpass', freq: kind === 'confirm' ? 1200 : 700, q: 0.8, gain: 0.25, decay: 0.014, wet: 0.1 }); }
    },
    stop() { if (!g) return; const t = g.ctx.currentTime; for (const b of g.breath) b.gain.gain.setTargetAtTime(0, t, 0.05); stride[0] = stride[1] = 0; cues.reset(); },
    dispose() { dead = true; const c = g?.ctx; g = null; if (c && c.state !== 'closed') void c.close(); },
  };
}
