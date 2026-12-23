/**
 * The referee on his feet: npx tsx tools/probe/refwalk.ts [--seeds 1,2] [--ticks 3000] [--film out.png --at 300,306,...]. Share of the time he walks with his feet the wrong way round (crossed: the left one more than 2 cm to the right of the right one,
 * in the frame of his hips), nearest they come sideways, by the way he goes against the way his hips point; slide of a foot that is down, cm a second; both feet off the canvas.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { createCpu } from '../../src/sim/ai';
import { RefAnim } from '../../src/render/anim/referee';
import { loadRaw } from '../../src/render/body/loadNode';
import { Rig } from '../../src/render/body/rig';
import { BLUE, Sheet, loadMesh, orbit, skin } from '../assets/soft';
import { v3 } from '../../src/render/core/q';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, raw = loadRaw();
const AT = opt('at', '300,306,312,318,324,330,336,342,348,354').split(',').map(Number), film = a.includes('--film') ? new Sheet(AT.length * 200, 520) : null, mesh = loadMesh('referee');
const N = 7, n = new Array(N).fill(0), crossed = new Array(N).fill(0), near = new Array(N).fill(9); let slide = 0, downs = 0, air = 0, all = 0, worst = ''; const leaps: string[] = [];
for (const seed of opt('seeds', '1,2').split(',').map(Number)) {
  const s = createMatch({ seed, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 300 }), ref = new RefAnim(new Rig(raw, raw.bodies.referee)), cpu = [createCpu(0, 2, seed), createCpu(1, 2, seed + +opt('other', '50'))], heads: [ReturnType<typeof v3>, ReturnType<typeof v3>] = [v3(), v3()]; let was: number[] | null = null;
  for (let t = 0; t < +opt('ticks', '3000'); t++) {
    const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); s.fighters.forEach((f, i) => { heads[i][0] = f.x; heads[i][1] = f.mode === 2 || f.mode === 4 ? 0.3 : 1.65; heads[i][2] = f.z; }); ref.update(p, s, 1, 1 / 60, heads, null);
    const P = ref.solver.pose, id = P.rig.id, L = P.P[id.footL], R = P.P[id.footR], hl = P.P[P.rig.leg[0].root], hr = P.P[P.rig.leg[1].root], lx = hl[0] - hr[0], lz = hl[2] - hr[2], l = Math.hypot(lx, lz), wide = ((L[0] - R[0]) * lx + (L[2] - R[2]) * lz) / l, sp = Math.hypot(s.ref.vx, s.ref.vz); all++;
    const F = ref.feet.f; if (!F[0].down && !F[1].down) air++; const now = [F[0].x, F[0].z, F[1].x, F[1].z]; if (was) for (let i = 0; i < 2; i++) if (F[i].down) { const d = Math.hypot(now[i * 2] - was[i * 2], now[i * 2 + 1] - was[i * 2 + 1]); slide += d; downs++; if (d > 0.05) leaps.push(`${seed}:${t} ${(d * 100).toFixed(0)} cm`); } was = now;
    if (film && seed === +opt('seeds', '1').split(',')[0]) { const j = AT.indexOf(t); if (j >= 0) { for (const [q, y] of [[0, 0.3], [1, 1.9]]) film.tile(j * 200, q * 260, 200, 260, orbit([P.P[0][0], 0.75, P.P[0][2]], y, 0.25, 3.2), [{ v: skin(mesh, P), m: mesh, rgb: BLUE }]); } }
    if (sp < 0.25) continue; const fx = -lz / l, fz = lx / l, way = Math.abs(Math.atan2(s.ref.vx * (lx / l) + s.ref.vz * (lz / l), s.ref.vx * fx + s.ref.vz * fz)), k = Math.min(N - 1, Math.floor((way / Math.PI) * N)); n[k]++; if (wide < -0.02) crossed[k]++; if (wide < near[k]) { near[k] = wide; if (wide <= Math.min(...near)) worst = `seed ${seed} tick ${t}`; }
  }
}
console.log('way he goes, from his hips'); for (let k = 0; k < N; k++) console.log(`${String(Math.round((k * 180) / N)).padStart(4)}-${Math.round(((k + 1) * 180) / N)} deg  ${String(n[k]).padStart(5)} ticks  crossed ${((100 * crossed[k]) / Math.max(1, n[k])).toFixed(1).padStart(5)}%  nearest ${(near[k] * 100).toFixed(0)} cm`);
console.log(`worst ${worst}; planted foot slides ${((slide / Math.max(1, downs)) * 6000).toFixed(1)} cm/s; both feet up ${((100 * air) / all).toFixed(2)}% of ${all} ticks; planted feet that were somewhere else in the next tick: ${leaps.join(', ') || 'none'}`);
if (film) film.save(opt('film', ''));
