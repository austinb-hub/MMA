/**
 * OWNER: Agent 1. The crowd. A few dozen synthetic voices (sawtooth throats through vowel filters) are rendered once, offline,
 * into three buffers: a murmur that loops for ever, an "ooh", and a roar. Filtered noise alone sounds like the sea.
 */
type Kind = 'murmur' | 'ooh' | 'roar';
const SECONDS: Record<Kind, number> = { murmur: 9, ooh: 1.9, roar: 5.5 };

async function render(kind: Kind, noise: AudioBuffer, rate: number): Promise<AudioBuffer> {
  const secs = SECONDS[kind], ctx = new OfflineAudioContext(2, Math.floor(secs * rate), rate), R = Math.random, voices = kind === 'murmur' ? 46 : 54;
  const master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
  for (let i = 0; i < voices; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), pan = ctx.createStereoPanner(), female = R() < 0.35, base = female ? 190 + R() * 90 : 95 + R() * 70, far = 0.25 + R() * 0.75;
    o.type = 'sawtooth'; pan.pan.value = R() * 1.8 - 0.9; g.gain.value = 0;
    const formants = kind === 'ooh' ? [[380, 7], [820, 8]] : kind === 'roar' ? [[720 + R() * 120, 5], [1180 + R() * 200, 6]] : [[420 + R() * 260, 5], [1000 + R() * 900, 7]];
    for (const [f, q] of formants) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (female ? 1.16 : 1); bp.Q.value = q; o.connect(bp).connect(g); }
    if (kind === 'murmur') {
      let t = R() * 0.6; o.frequency.setValueAtTime(base, 0);
      while (t < secs - 0.7) { // phrases of syllables, then listening
        const n = 2 + Math.floor(R() * 7);
        for (let k = 0; k < n && t < secs - 0.4; k++) { const d = 0.09 + R() * 0.15; g.gain.setTargetAtTime(far * (0.4 + R() * 0.6), t, 0.02); g.gain.setTargetAtTime(far * 0.08, t + d * 0.7, 0.03); o.frequency.setTargetAtTime(base * (0.88 + R() * 0.3), t, 0.05); t += d; }
        g.gain.setTargetAtTime(0, t, 0.08); t += 0.3 + R() * 1.6;
      }
    } else if (kind === 'ooh') {
      const t = 0.02 + R() * 0.16; o.frequency.setValueAtTime(base * 1.25, 0); o.frequency.exponentialRampToValueAtTime(base * 0.8, 1.2 + R() * 0.3);
      g.gain.setTargetAtTime(far, t, 0.06); g.gain.setTargetAtTime(0, 0.5 + R() * 0.35, 0.2);
    } else {
      const t = 0.03 + R() * 0.35, len = 1.6 + R() * 2.2; o.frequency.setValueAtTime(base * 1.5, 0); o.frequency.linearRampToValueAtTime(base * (1.7 + R() * 0.5), t + 0.4); o.frequency.linearRampToValueAtTime(base * 1.3, secs);
      g.gain.setTargetAtTime(far, t, 0.12); g.gain.setTargetAtTime(0, t + len, 0.45);
    }
    g.connect(pan).connect(master); o.start(0); o.stop(secs);
  }
  // Breath and distance underneath the voices.
  const n = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain(); n.buffer = noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = kind === 'roar' ? 1100 : 520; nf.Q.value = 0.5;
  if (kind === 'murmur') ng.gain.value = 1.1; else { ng.gain.setValueAtTime(0, 0); ng.gain.setTargetAtTime(kind === 'roar' ? 5 : 1.6, 0.03, 0.14); ng.gain.setTargetAtTime(0, kind === 'roar' ? 2 : 0.55, kind === 'roar' ? 0.8 : 0.2); }
  n.connect(nf).connect(ng).connect(master); n.start(0);
  const buf = await ctx.startRendering();
  let peak = 1e-6; for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 3) peak = Math.max(peak, Math.abs(d[i])); }
  const fade = Math.floor(rate * 0.35);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), len = d.length; for (let i = 0; i < len; i++) d[i] *= 0.8 / peak;
    if (kind === 'murmur') for (let i = 0; i < fade; i++) { const k = i / fade; d[len - fade + i] = d[len - fade + i] * Math.sqrt(1 - k) + d[i] * Math.sqrt(k); } // loopStart skips what was folded in
  }
  return buf;
}

export interface Crowd { excite(v: number): void; react(kind: 'ooh' | 'roar', gain: number): void; frame(dt: number, calm: number): void; level(): number }
export function createCrowd(ctx: AudioContext, out: AudioNode, noise: AudioBuffer): Crowd {
  const bufs: Partial<Record<Kind, AudioBuffer>> = {}, bed = ctx.createGain(), tone = ctx.createBiquadFilter();
  let heat = 0.12, lastOoh = -9;
  bed.gain.value = 0; tone.type = 'lowpass'; tone.frequency.value = 900; tone.connect(bed).connect(out);
  void (async () => {
    for (const k of ['murmur', 'ooh', 'roar'] as const) bufs[k] = await render(k, noise, ctx.sampleRate);
    for (const [rate, off] of [[1, 0], [0.93, 4.1]]) { // two copies out of step hide the loop
      const s = ctx.createBufferSource(); s.buffer = bufs.murmur!; s.loop = true; s.loopStart = 0.35; s.loopEnd = SECONDS.murmur; s.playbackRate.value = rate; s.connect(tone); s.start(0, off);
    }
  })().catch(() => { /* no offline rendering here: the fight simply has a quiet crowd */ });
  return {
    excite: (v) => { heat = Math.min(1, heat + v); },
    react(kind, gain) {
      const b = bufs[kind]; if (!b || (kind === 'ooh' && ctx.currentTime - lastOoh < 1.1)) return; lastOoh = ctx.currentTime;
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = gain; s.connect(g).connect(out); s.start();
    },
    frame(dt, calm) {
      heat += (0.12 * (1 - calm) + 0.05 - heat) * (1 - Math.exp(-dt / 5));
      const t = ctx.currentTime; bed.gain.setTargetAtTime(0.13 + 0.5 * heat, t, 0.25); tone.frequency.setTargetAtTime(750 + 2600 * heat, t, 0.3);
    },
    level: () => heat,
  };
}
