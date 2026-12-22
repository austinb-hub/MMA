/** Page half of tools/assets/shot.mjs: puts the real renderer in any situation the sim can reach and draws exact frames. */
import * as THREE from 'three';
import { createPreview, createRenderer } from '../../../src/render';
import { createMatch, stepMatch } from '../../../src/sim';
import { createCpu, type Cpu, type Level } from '../../../src/sim/ai';
import { cameraFor } from '../../../src/app/fight';
import { ROSTER } from '../../../src/data/roster';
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
  /** cam: [eye xyz, target xyz, fov] */
  async preview(a: number | null, b: number | null, quality: Quality, cam: number[] | null, t: number, edit?: any): Promise<any> {
    pv ??= createPreview(fresh(), { quality }); pv.resize(w, h, 1); await pv.show(0, a); await pv.show(1, b); for (const sl of pv.debug.slots) if (sl && edit) Object.assign(sl.state, edit.state ?? {}, {}), edit.spots && Object.assign(sl.state.cuts, edit.spots.cuts ?? {}), edit.spots && Object.assign(sl.state.swelling, edit.spots.swelling ?? {}), edit.spots && Object.assign(sl.state.bruises, edit.spots.bruises ?? {});
    for (let i = 0; i < t; i++) for (const sl of pv.debug.slots) if (sl) sl.t += 0; pv.frame(t / 60); if (cam) { const c = pv.debug.cam as THREE.PerspectiveCamera; c.position.set(cam[0], cam[1], cam[2]); c.lookAt(cam[3], cam[4], cam[5]); c.fov = cam[6] ?? 24; c.updateProjectionMatrix(); pv.debug.gl.render(pv.debug.scene, c); } return pv.debug.gl.info.render;
  },
  async match(f: [number, number], quality: Quality, o: any = {}): Promise<void> {
    cpus = null; camMode = ''; mr?.dispose(); mr = createRenderer(fresh(), { quality }) as any; mr!.auto = false; mr!.resize(w, h, 1); await mr!.load(f); s = createMatch({ seed: o.seed ?? 7, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300, ...(o.config ?? {}) }); if (o.dist) { s.fighters[0].z = -o.dist / 2; s.fighters[1].z = o.dist / 2; } prev = cloneState(s); (mr as any).night = night = new Night(o.seed ?? 7);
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
  /** run(), with the camera cut as the app cuts it. */
  runCam(script: any[], local: 0 | 1 = 0): any { const c = cameraFor(s!); if (c !== camMode) mr!.setCamera(camMode = c); return lab.run(script, true, local); },
  edit(fn: string): void { new Function('s', fn)(s); }, camera(m: any): void { mr!.setCamera(m); }, settle(n: number): void { (mr as any).skipDraw = true; for (let i = 0; i < n; i++) mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 30, 0); (mr as any).skipDraw = false; },
  /** One render frame of dt seconds without advancing the sim: replays and camera moves. */
  tick(dt: number, draw = false): void { (mr as any).skipDraw = !draw; mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], dt, 0); (mr as any).skipDraw = false; }, state(): any { return { phase: s!.phase, phaseT: s!.phaseT, finish: s!.finish, winner: s!.winner, modes: s!.fighters.map((f) => f.mode) }; },
  /** The referee at a given solidity, drawn without moving anything else. */
  fadeRef(f: number): void { const m = mr as any; for (let i = 0; i < 3; i++) { m.skipDraw = i < 2; const keep = m.clearOfLens; m.clearOfLens = () => f; mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 60, 0); m.clearOfLens = keep; } },
  /** Close-up of one man's face, `a` radians round from straight in front of him, after `n` more frames of the same moment. */
  face(i: number, a: number, r = 0.75, n = 40, over: any = {}): any { Object.assign(s!.fighters[i], over.f ?? {}); Object.assign(s!.fighters[i].body, over.body ?? {}); Object.assign(s!.fighters[i].react, over.react ?? {}); Object.assign(s!.fighters[i].action, over.action ?? {}); prev = cloneState(s!); (mr as any).skipDraw = true; for (let k = 0; k < n; k++) mr!.frame({ prev: s!, curr: s!, alpha: 1 }, [], 1 / 60, 0); (mr as any).skipDraw = false; const p = mr!.debug.anim.f[i].pose, h = p.P[p.rig.id.head], y = s!.fighters[i].yaw + a, F = mr!.debug.anim.face[i]; lab.look([h[0] + Math.sin(y) * r, h[1] + 0.07, h[2] + Math.cos(y) * r, h[0], h[1] + 0.055, h[2], 24]); return { brow: F.brow, pain: F.pain, raise: F.raise, blow: F.blow, jaw: F.jaw, lids: [F.lidL, F.lidR], gaze: [F.gx, F.gy] }; },
  /** World position of a joint; hide a part of fighter 0 ('body', 'kit' or '' for none); shadows off. For finding out what a picture is made of. */
  spot(i: number, bone: string): number[] { const q = mr!.debug.anim.f[i].pose; return [...q.P[q.rig.id[bone]]] as number[]; }, hide(part: string): void { const m = (mr as any).meshes[0], c = m.group.children; c.forEach((o: THREE.Object3D, k: number) => { o.visible = !(part === 'body' && k === 0) && !(part === 'kit' && k === 1); }); }, noshadow(off: boolean): void { for (const m of (mr as any).meshes) m.group.traverse((o: any) => { o.receiveShadow = !off; if (o.material) o.material.needsUpdate = true; }); },
  /** Ticks with neutral input and the app's camera cuts, nothing drawn. */
  runQuiet(n: number): void { const c = cameraFor(s!); if (c !== camMode) mr!.setCamera(camMode = c); lab.run([[n, '', 0, 0, '', 0, 0]], false); },
  /** Somebody hits the fence; somebody is knocked out by a clean hook. */
  fence(x: number, z: number, p: number): void { (mr as any).arena.hitFence(x, 1.05, z, p); }, ko(i: number): void { const f = s!.fighters[i]; f.mode = 4; f.modeT = 0; Object.assign(f.react, { t: 0, dur: 30, region: 0, mag: 1.2, dx: -0.6, dy: 0.1, dz: i ? 0.8 : -0.8, result: 1 }); },
  yawOf(i: number): number { return s!.fighters[i].yaw; },
  look(cam: number[]): void { const d = mr!.debug, c = d.op.cam; c.position.set(cam[0], cam[1], cam[2]); c.up.set(0, 1, 0); c.lookAt(cam[3], cam[4], cam[5]); c.fov = cam[6] ?? 30; c.updateProjectionMatrix(); (mr as any).arena.before(c, [...(mr as any).anim.f.map((f: any) => f.solver.caps), (mr as any).ref.solver.caps], s!.fighters[0].x, s!.fighters[0].z, cam[7] === 1); d.gl.render(d.scene, c); },
};
(window as any).lab = lab; (window as any).ready = true;
