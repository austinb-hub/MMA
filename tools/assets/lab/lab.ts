/** Page half of tools/assets/shot.mjs: puts the real renderer in any situation the sim can reach and draws exact frames. */
import * as THREE from 'three';
import { createPreview, createRenderer } from '../../../src/render';
import { createMatch, stepMatch } from '../../../src/sim';
import { createCpu, type Cpu, type Level } from '../../../src/sim/ai';
import { cameraFor } from '../../../src/app/fight';
import { ROSTER } from '../../../src/data/roster';
import { presetOf } from '../../../src/data/presets';
import { putFighter } from '../../../src/data/registry';
import { freshSpec } from '../../../src/shared/custom';
import { buildDef, readCustom } from '../../../src/shared/customBuild';
import { loadFighter } from '../../../src/render/gfx/assets';
import { loadGrown, loadKitbag } from '../../../src/render/gfx/own';
import { typeface } from '../../../src/render/gfx/ownCloth';
import { paintMan } from '../../../src/render/gfx/ownPaint';
import type { FighterDef } from '../../../src/shared/fighter';
import { cloneState } from '../../../src/shared/stateCodec';
import { Btn, type InputFrame } from '../../../src/shared/input';
import { Night } from '../../../src/sim/night';
import type { MatchState, SimEvent } from '../../../src/shared/state';
import type { MatchRenderer, Quality } from '../../../src/shared/renderer';
/* eslint-disable @typescript-eslint/no-explicit-any */
const W = (n: string, d: number): number => +(new URLSearchParams(location.search).get(n) ?? d);
let cv = document.getElementById('c') as HTMLCanvasElement; const w = W('w', 960), h = W('h', 540);
const fresh = (): HTMLCanvasElement => { const n = document.createElement('canvas'); cv.replaceWith(n); n.style.width = w + 'px'; n.style.height = h + 'px'; return (cv = n); };
let cpus: [Cpu, Cpu] | null = null, camMode = '', night: Night | null = null;
let pv: any = null, mr: (MatchRenderer & { debug: any; auto: boolean }) | null = null, s: MatchState | null = null, prev: MatchState | null = null;
const lab = {
  /** Puts a creator definition where the pictures can find him: `of` a fighter of the game to start from, or -1, and what to change. Returns his number. */
  own(slot: number, of: number, o: any = {}): number { const s = { ...(of < 0 ? freshSpec() : presetOf(of)), ...o }; putFighter(32 + slot, buildDef(s)); return 32 + slot; },
  /** The same from a code. */ code(slot: number, c: string): number { putFighter(32 + slot, readCustom(c) as FighterDef); return 32 + slot; },
  /** cam: [eye xyz, target xyz, fov] */
  async preview(a: number | null, b: number | null, quality: Quality, cam: number[] | null, t: number, edit?: any): Promise<any> {
    pv ??= createPreview(fresh(), { quality }); pv.resize(w, h, 1); await pv.show(0, a); await pv.show(1, b); for (const sl of pv.debug.slots) if (sl && edit) Object.assign(sl.state, edit.state ?? {}, {}), edit.spots && Object.assign(sl.state.cuts, edit.spots.cuts ?? {}), edit.spots && Object.assign(sl.state.swelling, edit.spots.swelling ?? {}), edit.spots && Object.assign(sl.state.bruises, edit.spots.bruises ?? {});
    for (let i = 0; i < t; i++) for (const sl of pv.debug.slots) if (sl) sl.t += 0; pv.frame(t / 60); if (cam) { const c = pv.debug.cam as THREE.PerspectiveCamera; c.position.set(cam[0], cam[1], cam[2]); c.lookAt(cam[3], cam[4], cam[5]); c.fov = cam[6] ?? 24; c.updateProjectionMatrix(); pv.debug.gl.render(pv.debug.scene, c); } return pv.debug.gl.info.render;
  },
  async match(f: [number, number], quality: Quality, o: any = {}): Promise<void> {
    cpus = null; camMode = ''; mr?.dispose(); mr = createRenderer(fresh(), { quality }) as any; mr!.auto = false; mr!.resize(w, h, 1); await mr!.load(f); s = createMatch({ seed: o.seed ?? 7, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300, intro: !!o.intro, ...(o.config ?? {}) }); if (o.dist) { s.fighters[0].z = -o.dist / 2; s.fighters[1].z = o.dist / 2; } prev = cloneState(s); (mr as any).night = night = new Night(o.seed ?? 7);
  },
  /** A CPU fight without pictures, for its damage: plays to round `r` (or the end) and returns what each man looks like. */
  age(ticks: number, level: Level = 2): any { const c: [Cpu, Cpu] = [createCpu(0, level, 11), createCpu(1, level, 23)]; for (let i = 0; i < ticks && s!.phase < 3; i++) { const ev: SimEvent[] = []; stepMatch(s!, [c[0].think(s!), c[1].think(s!)], (e) => ev.push(e)); night!.step(s!, ev); } prev = cloneState(s!); return { tick: s!.tick, round: s!.round, phase: s!.phase, men: s!.fighters.map((f, i) => ({ cuts: f.cuts.map((v) => +v.toFixed(2)), swell: f.swelling.map((v) => +v.toFixed(2)), bruise: f.bruises.map((v) => +v.toFixed(2)), bleed: +f.body.bleed.toFixed(2), runs: [...night!.wear.men[i].runMm].filter((x) => x), soil: [...night!.wear.men[i].soil] })) }; },
  /** Stand them back up in their corners' marks with whatever damage they have. */
  stand(dist: number): void { const t = createMatch({ seed: 7, weightClass: s!.weightClass, fighters: [s!.fighters[0].def, s!.fighters[1].def], rounds: 3, roundSeconds: 300 }); t.tick = s!.tick; t.round = s!.round; t.phaseT = 1000; /* not the first tick of a round: that is when the corner has just wiped him down */ s!.fighters.forEach((f, i) => { const n = t.fighters[i]; n.cuts = [...f.cuts]; n.swelling = [...f.swelling]; n.bruises = [...f.bruises]; Object.assign(n.body, f.body, { stun: 0, stunTicks: 0 }); n.stamina = f.stamina; n.staminaMax = f.staminaMax; n.z = i ? dist / 2 : -dist / 2; }); s = t; prev = cloneState(s); },
  night(): any { return night; }, raw(): any { return mr; }, mesh(i: number): any { return (mr as any).meshes[i]; }, gl(): any { return mr!.debug.gl; },
  /** Run ticks with fixed inputs; animation advances every tick, the picture is drawn once at the end. inputs: [ticks, "Btn|Btn", mx, mz, "Btn", mx, mz][] */
  run(script: any[], draw = true, local: 0 | 1 = 0): any {
    const bits = (t: string): number => t.split('|').reduce((n, k) => n | (k ? (Btn as any)[k] ?? 0 : 0), 0); let ev: SimEvent[] = [];
    for (const [n, b0, x0, z0, b1, x1, z1] of script) for (let i = 0; i < n; i++) { prev = cloneState(s!); const inp: [InputFrame, InputFrame] = [{ b: bits(b0 ?? ''), mx: x0 ?? 0, mz: z0 ?? 0 }, { b: bits(b1 ?? ''), mx: x1 ?? 0, mz: z1 ?? 0 }]; stepMatch(s!, inp, (e) => ev.push(e)); const now = ev; night!.step(s!, now); if (i || n > 1 || !draw) ev = []; (mr as any).skipDraw = true; mr!.frame({ prev, curr: s!, alpha: 1 }, now, 1 / 60, local); (mr as any).skipDraw = false; }
    if (draw) for (const x of (mr as any).anim.face) { x.blink = 0; x.next = 2; } if (draw) mr!.frame({ prev: prev!, curr: s!, alpha: 1 }, ev, 1 / 600, local); return { calls: mr!.debug.gl.info.render.calls, tris: mr!.debug.gl.info.render.triangles, tick: s!.tick, a: s!.fighters.map((q) => [q.mode, q.action.kind, q.action.strike, q.action.t]), pos: s!.grapple.pos };
  },
  /** CPU against CPU for n ticks (or until `until(s)` is true), camera cut as the app would cut it. Draws the last tick. Returns a summary. */
  cpu(n: number, level: Level = 2, until = '', local: 0 | 1 = 0): any {
    cpus ??= [createCpu(0, level, 11), createCpu(1, level, 23)]; const stop = until ? new Function('s', 'return ' + until) as (m: MatchState) => boolean : null; let ev: SimEvent[] = [], i = 0; const log: string[] = [];
    for (; i < n; i++) { prev = cloneState(s!); ev = []; stepMatch(s!, [cpus[0].think(s!), cpus[1].think(s!)], (e) => { ev.push(e); if (e.type !== 'strike' && e.type !== 'bell') log.push(`${e.tick}:${e.type}:${'result' in e ? e.result : 'outcome' in e ? e.outcome : ''}`); }); night!.step(s!, ev); const c = cameraFor(s!); if (c !== camMode) mr!.setCamera(camMode = c); const last = i === n - 1 || !!stop?.(s!); (mr as any).skipDraw = !last; mr!.frame({ prev, curr: s!, alpha: 1 }, ev, 1 / 60, local); (mr as any).skipDraw = false; if (last) break; }
    return { tick: s!.tick, phase: s!.phase, round: s!.round, clock: s!.clock, pos: s!.grapple.pos, move: s!.grapple.move, sub: s!.grapple.sub.id, finish: s!.finish, winner: s!.winner, modes: s!.fighters.map((f) => f.mode), act: s!.fighters.map((f) => [f.action.kind, f.action.strike, f.action.t]), log };
  },
  /** One man is the computer, the other does nothing, for n ticks or until `until(s)`. */
  cpuOn(who: 0 | 1, level: Level, until: string, n: number): any { cpus ??= [createCpu(0, level, 11), createCpu(1, level, 23)]; const stop = until ? new Function('s', 'return ' + until) as (m: MatchState) => boolean : null; let i = 0; for (; i < n; i++) { const c = cpus[who].think(s!), o = { b: 0, mx: 0, mz: 0 }; prev = cloneState(s!); const ev: SimEvent[] = []; stepMatch(s!, who ? [o, c] : [c, o], (e) => ev.push(e)); night!.step(s!, ev); (mr as any).skipDraw = true; mr!.frame({ prev, curr: s!, alpha: 1 }, ev, 1 / 60, 0); (mr as any).skipDraw = false; if (stop?.(s!)) break; } mr!.frame({ prev: prev!, curr: s!, alpha: 1 }, [], 1 / 600, 0); return { i, tick: s!.tick, phase: s!.phase, finish: s!.finish, winner: s!.winner, taken: s!.fighters[1 - who].taken, landed: s!.fighters[who].stats.landed }; },
  /** run(), with the camera cut as the app cuts it. */
  runCam(script: any[], local: 0 | 1 = 0): any { const c = cameraFor(s!); if (c !== camMode) mr!.setCamera(camMode = c); return lab.run(script, true, local); },
  res(): string { const a = s!.fighters[0].action, f = s!.fighters; return [a.resolved, f[0].bufferT, f[0].offbeat, Math.hypot(f[1].x - f[0].x, f[1].z - f[0].z).toFixed(2)].join('/'); },
  /** Ticks from the start of the first man's strike until it lands. */ startup(): number { return s!.fighters[0].action.startup; },
  edit(fn: string): void { new Function('s', fn)(s); }, camera(m: any): void { mr!.setCamera(m); }, settle(n: number): void { (mr as any).skipDraw = true; for (let i = 0; i < n; i++) mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 30, 0); (mr as any).skipDraw = false; },
  /** One render frame of dt seconds without advancing the sim: replays and camera moves. */
  /** Another picture size, as when the resolution is lowered. */ size(a: number, b: number): void { mr!.resize(a, b, 1); },
  tick(dt: number, draw = false): void { (mr as any).skipDraw = !draw; mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], dt, 0); (mr as any).skipDraw = false; }, state(): any { return { phase: s!.phase, phaseT: s!.phaseT, finish: s!.finish, winner: s!.winner, modes: s!.fighters.map((f) => f.mode) }; },
  /** The referee at a given solidity, drawn without moving anything else. */
  fadeRef(f: number): void { const m = mr as any; for (let i = 0; i < 3; i++) { m.skipDraw = i < 2; const keep = m.clearOfLens; m.clearOfLens = () => f; mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 60, 0); m.clearOfLens = keep; } },
  /** Close-up of one man's face, `a` radians round from straight in front of him, after `n` more frames of the same moment. */
  face(i: number, a: number, r = 0.75, n = 40, over: any = {}): any { Object.assign(s!.fighters[i], over.f ?? {}); Object.assign(s!.fighters[i].body, over.body ?? {}); Object.assign(s!.fighters[i].react, over.react ?? {}); Object.assign(s!.fighters[i].action, over.action ?? {}); prev = cloneState(s!); (mr as any).skipDraw = true; for (let k = 0; k < n; k++) mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 60, 0); (mr as any).skipDraw = false; const p = mr!.debug.anim.f[i].pose, h = p.P[p.rig.id.head], y = s!.fighters[i].yaw + a, F = mr!.debug.anim.face[i]; lab.look([h[0] + Math.sin(y) * r, h[1] + 0.07, h[2] + Math.cos(y) * r, h[0], h[1] + 0.055, h[2], 24]); return { brow: F.brow, pain: F.pain, raise: F.raise, blow: F.blow, jaw: F.jaw, lids: [F.lidL, F.lidR], gaze: [F.gx, F.gy] }; },
  /** Everything a fight can do to both of them, at once. */
  worst(): void { for (const f of s!.fighters) { f.cuts.fill(1); f.swelling.fill(1); f.bruises.fill(1); f.body.bleed = 1; f.body.wind = 1; f.body.head = 1; f.stamina = 0.05; f.staminaMax = 0.3; } for (const b of night!.wear.men) { b.soil.fill(1000); b.rub.fill(1000); b.rev++; } night!.wear.ref.fill(1000); prev = cloneState(s!); },
  /** How far a drawn body reaches beyond its outermost joints on its worst side, metres, seen from the front, the side and above. `i` 2 is the referee. */
  reach(i: number): number[] {
    const R = mr as any, m = i === 2 ? R.refMesh : R.meshes[i], pose = i === 2 ? R.ref.solver.pose : mr!.debug.anim.f[i].pose, gl = mr!.debug.gl as THREE.WebGLRenderer, N = 192, t = new THREE.WebGLRenderTarget(N, N), px = new Uint8Array(N * N * 4), sc = new THREE.Scene(), home = m.group.parent as THREE.Object3D, clear = gl.getClearAlpha(), out: number[] = []; sc.add(new THREE.AmbientLight(0xffffff, 1)); sc.add(m.group);
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const q of pose.P) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q[c]); hi[c] = Math.max(hi[c], q[c]); } const c = lo.map((v, k) => (v + hi[k]) / 2), H = 2.2, cam = new THREE.OrthographicCamera(-H, H, H, -H, 0.1, 20);
    for (const [ex, ey, ez, a, b] of [[0, 0, 8, 0, 1], [8, 0, 0, 2, 1], [0, 8, 0.001, 0, 2]] as const) { cam.position.set(c[0] + ex, c[1] + ey, c[2] + ez); cam.up.set(0, 1, 0); cam.lookAt(c[0], c[1], c[2]); cam.updateMatrixWorld(); gl.setClearAlpha(0); gl.setRenderTarget(t); gl.clear(); gl.render(sc, cam); gl.readRenderTargetPixels(t, 0, 0, N, N, px); let x0 = N, x1 = -1, y0 = N, y1 = -1; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (px[(y * N + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const w = (2 * H) / N, half = N / 2; out.push(+Math.max((half - x0) * w - (hi[a] - lo[a]) / 2, (x1 + 1 - half) * w - (hi[a] - lo[a]) / 2, (half - y0) * w - (hi[b] - lo[b]) / 2, (y1 + 1 - half) * w - (hi[b] - lo[b]) / 2).toFixed(3)); }
    gl.setRenderTarget(null); gl.setClearAlpha(clear); home.add(m.group); t.dispose(); return out;
  },
  /** A number for the picture of the whole hall without the two men: it must not change when only they do. */
  hall(): number { const R = mr as any, gl = mr!.debug.gl as THREE.WebGLRenderer, t = new THREE.WebGLRenderTarget(320, 180), px = new Uint8Array(320 * 180 * 4), c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 60); c.position.set(3.2, 2.2, -3.2); c.lookAt(0, 0.9, 0); c.updateMatrixWorld(); for (const m of R.meshes) m.group.visible = false; const sh = gl.shadowMap.autoUpdate; gl.setRenderTarget(t); gl.render(mr!.debug.scene, c); gl.readRenderTargetPixels(t, 0, 0, 320, 180, px); gl.setRenderTarget(null); for (const m of R.meshes) m.group.visible = true; gl.shadowMap.autoUpdate = sh; t.dispose(); let h = 0x811c9dc5; for (const v of px) h = Math.imul(h ^ v, 0x01000193) >>> 0; return h; },
  /** Skin that has come through the shorts, seen from eight sides: in front of the cloth with cloth directly behind it. Skin seen through the opening of a leg has its cloth a thigh's width away and does not count. Share of the garment, and the largest patch in square centimetres. */
  through(i: number): { share: number; cm2: number } {
    const R = mr as any, m = R.meshes[i], D = mr!.debug.anim!.dent(1); m.dents.update(D?.on ? D.skin[i].drawn : null); /* pressed by the other man, as in a fight: posing alone leaves that out */ const gl = mr!.debug.gl as THREE.WebGLRenderer, [skin, cloth] = m.group.children as THREE.Mesh[], N = 256, t = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType }), a = new Float32Array(N * N * 4), b = new Float32Array(N * N * 4), [waist, hem] = m.a.shorts, was = [skin.material, cloth.material] as THREE.Material[], hidden: THREE.Object3D[] = [];
    const probe = (o: THREE.Material, flag: string, key: string): THREE.Material => { const p = o.clone(), of = o.onBeforeCompile; p.onBeforeCompile = (q, r): void => { of.call(o, q, r); q.fragmentShader = q.fragmentShader.replace('#include <dithering_fragment>', `gl_FragColor = vec4(${flag} ? 1. : .5, vViewPosition.z, 0., 1.);`); }; p.customProgramCacheKey = (): string => key; return p; };
    skin.material = m.pSkin ??= probe(was[0], `(vBind.y > ${(hem + 0.004).toFixed(4)} && vBind.y < ${(waist - 0.004).toFixed(4)} && abs(vBind.x) < .29)`, 'probe-skin' + m.a.id); cloth.material = m.pKit ??= probe(was[1], '(vKit.w > 2.5 && vKit.w < 3.5)', 'probe-kit');
    const sc = new THREE.Scene(), home = m.group.parent as THREE.Object3D, clear = gl.getClearAlpha(); for (const o of m.group.children) if (o !== skin && o !== cloth && o.visible) { o.visible = false; hidden.push(o); } sc.add(m.group); const h = mr!.debug.anim.f[i].pose.P[0], H = 0.55, cam = new THREE.OrthographicCamera(-H, H, H, -H, 0.1, 9); let red = 0, green = 0, most = 0; const cell = ((2 * H) / N) ** 2 * 1e4;
    for (let k = 0; k < 8; k++) {
      const q = (k * Math.PI) / 4, up = k % 2 ? 0.7 : 0.1; cam.position.set(h[0] + Math.sin(q) * 3, h[1] + up * 3, h[2] + Math.cos(q) * 3); cam.lookAt(h[0], h[1], h[2]); cam.updateMatrixWorld(); gl.setClearAlpha(0); for (const [on, off, px] of [[skin, cloth, a], [cloth, skin, b]] as const) { on.visible = true; off.visible = false; gl.setRenderTarget(t); gl.clear(); gl.render(sc, cam); gl.readRenderTargetPixels(t, 0, 0, N, N, px); } skin.visible = cloth.visible = true;
      const hit = new Uint8Array(N * N), stack: number[] = []; for (let p = 0; p < N * N; p++) { const c = b[p * 4] > 0.9; if (c) green++; if (c && a[p * 4] > 0.9 && a[p * 4 + 1] < b[p * 4 + 1] && b[p * 4 + 1] - a[p * 4 + 1] < 0.02) { hit[p] = 1; red++; } }
      for (let p = 0; p < N * N; p++) if (hit[p] === 1) { let n = 0; stack.push(p); hit[p] = 2; while (stack.length) { const q = stack.pop()!; n++; for (const d of [1, -1, N, -N]) { const z = q + d; if (z >= 0 && z < N * N && hit[z] === 1) { hit[z] = 2; stack.push(z); } } } most = Math.max(most, n); }
    }
    gl.setRenderTarget(null); gl.setClearAlpha(clear); for (const o of hidden) o.visible = true; home.add(m.group); [skin.material, cloth.material] = was; t.dispose(); return { share: +(red / Math.max(1, green)).toFixed(4), cm2: +(most * cell).toFixed(1) };
  },
  /** Fingerprint of the damage painted on a man: [face, body], and the most there is of redness, depth, blood and wetness. */
  painted(i: number): { hash: [number, number]; most: number[] } { const m = (mr as any).meshes[i], gl = mr!.debug.gl as THREE.WebGLRenderer, most = [0, 0, 0, 0], hash = ['face', 'body'].map((k) => { const t = m.paint[k] as THREE.WebGLRenderTarget, b = new Uint8Array(t.width * t.height * 4); gl.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); let h = 0x811c9dc5; for (let j = 0; j < b.length; j++) { h = Math.imul(h ^ b[j], 0x01000193) >>> 0; if (b[j] > most[j & 3]) most[j & 3] = b[j]; } return h; }) as [number, number]; return { hash, most }; },
  /** Hands this moment to a page that was not there: what a player who comes back gets. */
  leave(): { state: any; night: number[] } { return { state: cloneState(s!), night: [...night!.encode()] }; },
  join(x: { state: any; night: number[] }): void { s = x.state as MatchState; prev = cloneState(s); night!.load(Uint8Array.from(x.night)); },
  blood(v: number): void { (mr as any).setBlood(v); },
  /** Both men settled in a grappling position. */
  hold(pos: number, top: 0 | 1, side: 0 | 1): void { const g = s!.grapple; Object.assign(g, { pos, top, side, t: 90, x: 0, z: 0, yaw: 0, move: 0, to: 0, mt: 0, mdur: 0, control: 0.6, pressure: 0.5, posture: 0 }); s!.fighters.forEach((f, i) => { f.mode = 1; f.x = 0; f.z = i === top ? 0.1 : -0.1; f.yaw = i === top ? 0 : Math.PI; }); prev = cloneState(s!); lab.settle(24); },
  /**
   * The sheet of one of the eight's kit with his shorts printed by the creator's own painter (tools/assets/prints.mjs): RGBA, colour and height, 2048 by 1024.
   */
  async print(i: number): Promise<string> {
    const a = await loadFighter(ROSTER[i].id), bag = await loadKitbag(), spec = { ...presetOf(i) }, part = `shorts${spec.shorts}`, uv = a.kit.attributes.uv.array as Float32Array, all = a.kit.index!.array, tri: number[] = []; let hem = 0;
    for (let t = 0; t < all.length; t += 3) { const u = [0, 1, 2].map((c) => uv[all[t + c] * 2]); if (Math.max(...u) < 0.656) { tri.push(all[t], all[t + 1], all[t + 2]); for (let c = 0; c < 3; c++) hem = Math.max(hem, uv[all[t + c] * 2 + 1] * 512); } }
    const mine = { ...bag, garments: { get: (n: string) => (n === part ? { ...bag.garments.get(part)!, v: a.kit.attributes.position.array as Float32Array, uv, tri: Uint16Array.from(tri) } : bag.garments.get(n)) }, index: { ...bag.index, kit: { ...bag.index.kit, parts: { ...bag.index.kit.parts, [part]: { ...bag.index.kit.parts[part], hem } } } } };
    const gl = new THREE.WebGLRenderer(); await typeface(spec); const p = paintMan(gl, mine, spec, await loadGrown(spec, bag.index)); await p.made; const W = 2048, H = 1024, px = new Uint8Array(W * H * 4), g = gl.getContext() as WebGL2RenderingContext, f = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, (gl.properties.get(p.kitMap) as any).__webglTexture, 0); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); p.dispose(); gl.dispose(); gl.forceContextLoss();
    let o = ''; for (let k = 0; k < px.length; k += 32768) o += String.fromCharCode(...px.subarray(k, k + 32768)); return btoa(o);
  },
  /** World position of a joint; hide a part of fighter 0 ('body', 'kit' or '' for none); shadows off. For finding out what a picture is made of. */
  spot(i: number, bone: string): number[] { const q = mr!.debug.anim.f[i].pose; return [...q.P[q.rig.id[bone]]] as number[]; }, hide(part: string): void { const m = (mr as any).meshes[0], c = m.group.children; c.forEach((o: THREE.Object3D, k: number) => { o.visible = !(part === 'body' && k === 0) && !(part === 'kit' && k === 1); }); }, noshadow(off: boolean): void { for (const m of (mr as any).meshes) m.group.traverse((o: any) => { o.receiveShadow = !off; if (o.material) o.material.needsUpdate = true; }); },
  /** Ticks with neutral input and the app's camera cuts, nothing drawn. */
  runQuiet(n: number): void { const c = cameraFor(s!); if (c !== camMode) mr!.setCamera(camMode = c); lab.run([[n, '', 0, 0, '', 0, 0]], false); },
  /** Somebody hits the fence; somebody is knocked out by a clean hook. */
  fence(x: number, z: number, p: number): void { (mr as any).arena.cage.hit(x, 1.05, z, p); }, ko(i: number): void { const f = s!.fighters[i]; f.mode = 4; f.modeT = 0; Object.assign(f.react, { t: 0, dur: 30, region: 0, mag: 1.2, dx: -0.6, dy: 0.1, dz: i ? 0.8 : -0.8, result: 1 }); },
  /** A camera in front of the referee, for `look`. */ refat(d = 3.4): number[] { const r = s!.ref, P = (mr as any).ref.solver.pose.P; return [P[0][0] + Math.sin(r.yaw + 0.5) * d, 1.35, P[0][2] + Math.cos(r.yaw + 0.5) * d, P[0][0], 0.95, P[0][2], 36]; },
  yawOf(i: number): number { return s!.fighters[i].yaw; },
  look(cam: number[]): void { const d = mr!.debug, c = d.op.cam; c.position.set(cam[0], cam[1], cam[2]); c.up.set(0, 1, 0); c.lookAt(cam[3], cam[4], cam[5]); c.fov = cam[6] ?? 30; c.updateProjectionMatrix(); (mr as any).arena.before(c, [...(mr as any).anim.f.map((f: any) => f.solver.caps), (mr as any).ref.solver.caps], s!.fighters[0].x, s!.fighters[0].z, cam[7] === 1); d.gl.render(d.scene, c); },
};
(window as any).lab = lab; (window as any).ready = true;
