/** What the rig has to know about his clothes: how far shorts and gloves stand off his skin, so that whoever takes hold of him takes hold of cloth and leather. */
import type { Fitted } from './fit';

/** Waist, hem and fork of his shorts, metres; tells the rig how thick he is dressed. */
export function wear(f: Fitted): [waist: number, hem: number, fork: number] {
  const n = f.pos.length / 3, thick = new Float32Array(n); let waist = 0, hem = 9, fork = 9;
  for (const l of f.layers) {
    if (l.name !== 'cloth' && l.name !== 'gloves') continue; const cloth = l.name === 'cloth', most = cloth ? 0.01 : 0.022;
    for (let i = 0; i < l.pos.length / 3; i++) {
      let d = 0; for (let c = 0; c < 3; c++) { let on = 0; for (let q = 0; q < 3; q++) on += f.pos[l.at[i * 3 + q] * 3 + c] * l.part[i * 3 + q]; d += (l.pos[i * 3 + c] - on) ** 2; } d = Math.min(most, Math.sqrt(d));
      for (let q = 0; q < 3; q++) if (l.part[i * 3 + q] > 0.3) { const p = l.at[i * 3 + q]; thick[p] = Math.max(thick[p], d); }
      if (cloth) { const y = l.pos[i * 3 + 1]; waist = Math.max(waist, y); hem = Math.min(hem, y); if (Math.abs(l.pos[i * 3]) < 0.008) fork = Math.min(fork, y); }
    }
  }
  const skin = f.rig.skin!; f.rig.skin = () => ({ ...skin(), thick }); return waist ? [waist, hem, fork] : [0, 0, 0];
}
