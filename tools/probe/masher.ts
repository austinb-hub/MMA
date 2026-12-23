import { Btn, type InputFrame } from '../../src/shared/input';
/** Somebody at a keyboard who likes combinations. */
export function masher(seed: number): () => InputFrame {
  let x = seed * 2654435761 >>> 0, hold = 0, wait = 0, b = 0, mx = 0, mz = 0, walk = 0; const r = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  return () => {
    if (walk-- <= 0) { walk = 15 + r() * 50; const q = r(); mx = q < 0.62 ? 127 : q < 0.8 ? 0 : -127; mz = r() < 0.6 ? 0 : r() < 0.5 ? 127 : -127; }
    if (hold > 0) { hold--; if (!hold) { b = 0; wait = r() < 0.75 ? 1 + r() * 9 : 15 + r() * 40; } } else if (wait-- <= 0) { const q = r(); hold = 2 + r() * 4; b = q < 0.3 ? Btn.LeadPunch : q < 0.58 ? Btn.RearPunch : q < 0.7 ? Btn.LeadKick : q < 0.84 ? Btn.RearKick : q < 0.9 ? Btn.Guard : q < 0.95 ? Btn.Head : q < 0.97 ? Btn.Grapple : Btn.Burst; if (b & 15) { if (r() < 0.35) b |= Btn.Mod; if (r() < 0.25) b |= Btn.Body; if (r() < 0.2) b |= Btn.Power; } else if (b === Btn.Guard) hold += r() * 30; }
    return { b, mx, mz };
  };
}
