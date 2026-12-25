/**
 * Films of the cases in grapple-audit.ts, or of CPU fights, from the game's own broadcast camera, without a browser. Drawn meshes,
 * soft shadows on the canvas (a gap between body and shadow is air), real simulation, real animation, 60 ticks a second.
 *   npx tsx tools/grapple-cinema.ts moves "Mount>TakeBack|Turtle>" --pairs 2-0,5-7 --out /tmp/x.mp4 [--sheet /tmp/x.png --cols 10] [--max 40] [--one "s00": must also be in the name] [--w 480 --h 270 --fps 30 --slow 1 --lead 12]
 *   npx tsx tools/grapple-cinema.ts cpu 0-2:7:600:900,...   fighters:seed:from tick:ticks
 * One film, case after case, pairs taken in turn; with --sheet every case is a row of evenly spaced frames. Fighter 0 is red.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { BLUE, RED, Sheet, meshOf, skin } from './assets/soft';
import { Rig2, cases, pairsOf } from './grapple-audit';
import { Operator, outline, subject } from '../src/render/gfx/camera';
import { createCpu } from '../src/sim/ai';
import { cloneState } from '../src/shared/stateCodec';
import { Move } from '../src/shared/ids';
const [kind, only, ...a] = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const W = +opt('w', '480'), H = +opt('h', '270'), fps = +opt('fps', '30'), slow = +opt('slow', '1'), out = opt('out', '/tmp/cinema.mp4'), sheetTo = opt('sheet', ''), cols = +opt('cols', '10'), max = +opt('max', '60'), lead = +opt('lead', '14'), S = [subject(), subject()] as [ReturnType<typeof subject>, ReturnType<typeof subject>];
const rigs = new Map<string, Rig2>(), rig = (p: [number, number]): Rig2 => { const k = p.join('-'); let r = rigs.get(k); if (!r) rigs.set(k, (r = new Rig2(...p))); return r; };
const G = 160, SPAN = 3.2, map = new Float32Array(G * G), soft = new Float32Array(G * G);
let ff: ChildProcess | null = null; const rows: Uint8Array[][] = [], names: string[] = [];
async function put(px: Uint8Array): Promise<void> { ff ??= spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] }); if (!ff.stdin!.write(px)) await once(ff.stdin!, 'drain'); }
function camera(op: Operator, r: Rig2, dt: number, sub: typeof S): void { let ground = 0; for (let i = 0; i < 2; i++) { const p = r.an.pose(i), id = p.rig.id, v = r.an.v[i], s = sub[i]; let top = 0; for (const b of ['head', 'handL', 'handR']) top = Math.max(top, p.P[id[b]][1] + 0.2); s.x = (v.x + p.P[id.upper][0]) / 2; s.z = (v.z + p.P[id.upper][2]) / 2; s.top = top; s.yaw = v.yaw; s.sx = p.P[id.head][0] - p.P[id.hips][0]; s.sz = p.P[id.head][2] - p.P[id.hips][2]; outline(s, p, v.x, v.z); ground = Math.max(ground, 1 - Math.min(1, Math.max(0, (p.P[id.hips][1] - 0.45) / 0.3))); } op.update(dt, sub, 0, r.s, ground); }
function shoot(op: Operator, r: Rig2): Uint8Array {
  const sh = new Sheet(W, H), B = [0, 1].map((i) => { const m = meshOf(i ? r.b : r.a); return { v: skin(m, r.an.pose(i)), m, rgb: i ? BLUE : RED }; }), c = op.cam, e = c.matrixWorld.elements, mx = (S[0].x + S[1].x) / 2, mz = (S[0].z + S[1].z) / 2;
  map.fill(0); for (const b of B) for (let k = 0; k < b.v.length; k += 3) { const y = b.v[k + 1], x = Math.floor(((b.v[k] + y * 0.12 - mx) / SPAN + 0.5) * G), z = Math.floor(((b.v[k + 2] - y * 0.08 - mz) / SPAN + 0.5) * G); if (x > 0 && z > 0 && x < G - 1 && z < G - 1) map[z * G + x] = Math.max(map[z * G + x], 1 - Math.min(1, y / 1.1) * 0.75); }
  for (let z = 2; z < G - 2; z++) for (let x = 2; x < G - 2; x++) { let q = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) q += map[(z + j) * G + x + i]; soft[z * G + x] = q / 25; }
  sh.tile(0, 0, W, H, { eye: [e[12], e[13], e[14]], at: [e[12] - e[8], e[13] - e[9], e[14] - e[10]], fov: c.fov }, B, [], (x, z) => { const i = Math.floor(((x - mx) / SPAN + 0.5) * G), j = Math.floor(((z - mz) / SPAN + 0.5) * G); return i < 0 || j < 0 || i >= G || j >= G ? 1 : 1 - 0.62 * soft[j * G + i]; }); return sh.px;
}
const list: { name: string; r: Rig2; run: (each: () => Promise<void>) => Promise<void> }[] = [];
if (kind === 'cpu') for (const spec of only.split(',')) { const [f, seed, from, n] = spec.split(':'), p = f.split('-').map(Number) as [number, number]; list.push({ name: `cpu ${spec}`, r: rig(p), run: async (each) => {
  const r = rig(p); r.s = r.fresh(+seed); r.s.fighters[0].z = -1.4; r.s.fighters[1].z = 1.4; r.an.f.forEach((q) => { q.reset(); q.solver.forget(); }); const cpu = [createCpu(0, 2, +seed * 3 + 1), createCpu(1, 2, +seed * 5 + 2)]; const { stepMatch } = await import('../src/sim');
  for (let t = 0; t < +from + +n; t++) { const prev = cloneState(r.s); stepMatch(r.s, [cpu[0].think(r.s), cpu[1].think(r.s)]); if (t < +from - 90) continue; r.an.update(prev, r.s, 1, 1 / 60); if (t >= +from) await each(); else camera(OP, r, 1 / 60, S); }
} }); }
else if (kind === 'roll') for (const spec of only.split(',')) { const [f, pos, seed, n, top] = spec.split(':'), p = f.split('-').map(Number) as [number, number]; list.push({ name: `roll ${spec}`, r: rig(p), run: async (each) => {
  const r = rig(p); r.s = r.fresh(+seed); r.an.f.forEach((q) => { q.reset(); q.solver.forget(); }); const { placeInPosition } = await import('../src/sim/grapple'), { stepMatch } = await import('../src/sim'); placeInPosition(r.s, +pos, +(top ?? 0)); const cpu = [createCpu(0, 3, +seed * 3 + 1), createCpu(1, 3, +seed * 5 + 2)], words: string[] = [];
  for (let t = 0; t < +n && r.s.phase === 1; t++) { const prev = cloneState(r.s); stepMatch(r.s, [cpu[0].think(r.s), cpu[1].think(r.s)], (e) => { if (e.type === 'grapple' || e.type === 'sub') words.push(`${(t / 60).toFixed(1)} ${e.who ? 'blue' : 'red'} ${e.type === 'sub' ? 'hold ' + e.outcome : Move[e.move] + ' ' + e.outcome}`); }); r.an.update(prev, r.s, 1, 1 / 60); await each(); } console.log(words.join(' | '));
} }); }
else { const P = pairsOf(opt('pairs', '2-0,7-5,1-3,4-6')); let k = 0; for (const c of cases(kind)) { if (list.length >= max) break; if (!only.split('|').some((o) => c.name.includes(o)) || !c.name.includes(opt('one', ''))) continue; const p = P[k++ % P.length], r = rig(p); list.push({ name: `${c.name} [${p.join('-')}]`, r, run: async (each) => {
  // the audit runs straight through; here every tick is kept and drawn after it, so the picture can wait for the film
  const tick = r.tick.bind(r), poses: { an: { w: Float64Array; p: Float64Array }[]; s: Rig2['s']; v: { x: number; z: number; yaw: number }[] }[] = []; let settled = 0;
  r.tick = (inp, m = true, tag = ''): void => { tick(inp, m, tag); if (!m && ++settled < 0) return; poses.push({ an: [0, 1].map((i) => ({ w: Float64Array.from(r.an.pose(i).w), p: Float64Array.from(r.an.pose(i).p) })), s: cloneState(r.s), v: r.an.v.map((v) => ({ x: v.x, z: v.z, yaw: v.yaw })) }); if (!m && poses.length > lead) poses.shift(); };
  r.clear(); c.run(r); r.tick = tick; for (const q of poses) { for (let i = 0; i < 2; i++) { r.an.pose(i).w.set(q.an[i].w); r.an.pose(i).p.set(q.an[i].p); Object.assign(r.an.v[i], q.v[i]); } r.s = q.s; await each(); }
} }); } }
const OP = new Operator(); OP.cam.aspect = W / H;
for (const c of list) {
  OP.cut(); let n = 0; const kept: Uint8Array[] = [], every = (60 / fps) / slow;
  await c.run(async () => { camera(OP, c.r, 1 / 60, S); const now = Math.floor((n + 1) / every), was = Math.floor(n / every); n++; for (let q = was; q < now; q++) { const px = shoot(OP, c.r); await put(px); if (sheetTo) kept.push(px); } });
  if (sheetTo) { rows.push(Array.from({ length: cols }, (_, i) => kept[Math.min(kept.length - 1, Math.round((i * (kept.length - 1)) / (cols - 1)))])); names.push(c.name); } console.log(`${String(list.indexOf(c)).padStart(3)} ${c.name}  ${(n / 60).toFixed(1)} s`);
}
if (ff) { (ff as ChildProcess).stdin!.end(); await once(ff as ChildProcess, 'close'); }
if (sheetTo) { const sh = new Sheet(W * cols, H * rows.length); rows.forEach((r, j) => r.forEach((px, i) => { for (let y = 0; y < H; y++) sh.px.set(px.subarray(y * W * 3, (y + 1) * W * 3), ((j * H + y) * W * cols + i * W) * 3); })); sh.save(sheetTo); }
console.log('wrote', out, sheetTo);
