/**
 * Where the time goes in the real page, on the CPU side: JavaScript per frame while standing, grappling and in the
 * scripted parts; every shader compiled, texture uploaded and buffer created after the fight has begun (each one a
 * possible hitch); garbage collections. The GPU here is software and stalls the page while it paints, so draw calls are
 * swallowed (--draw=1 lets them through): everything the game itself does still runs, and the times are its own.
 *   tools/browser-lock.sh node tools/perf/page.mjs --cpu=2,3 --secs=60 --seed=5 --profile=1
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { args, buildGame, launch, openPage, serve } from '../../tests/e2e/lib.mjs';
let base;
if (args.profile) {
  // Readable names need an unminified build; the server is the ordinary one.
  const dir = buildGame(), client = join(dir, 'client-readable');
  if (!existsSync(join(client, 'index.html'))) execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', client, '--minify', 'false', '--logLevel', 'error'], { stdio: 'inherit' });
  base = await serve({ HEADKICKED_CLIENT_DIR: client });
} else base = await serve();
const errors = [], b = await launch(), p = await openPage(b, 'perf', errors, { width: 1280, height: 720 });
await p.addInitScript((draw) => {
  const P = (window.__perf = { frames: [], gl: [], on: false, tag: 'load' });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); if (P.on) { const s = window.headkicked?.view().curr; P.frames.push([performance.now() - a, s ? (s.phase !== 1 ? `phase ${s.phase}` : s.grapple.pos ? 'grappling' : 'standing') : 'none', s?.tick ?? 0]); } });
  const G = WebGL2RenderingContext.prototype, wrap = (n, what) => { const o = G[n]; G[n] = function (...a) { const t = performance.now(), r = o.apply(this, a); if (P.on) { const w = what(a, this); if (w) P.gl.push([w, performance.now() - t, window.headkicked?.view().curr.tick ?? 0, window.headkicked?.view().curr.phase ?? -1]); } return r; }; };
  wrap('linkProgram', (a, g) => { const src = g.getAttachedShaders(a[0]).map((x) => g.getShaderSource(x)).join(''); const has = (n) => src.includes(`#define ${n}`); return `link program ${/#define SHADER_NAME (\S+)/.exec(src)?.[1]} ${/dqBlend/.test(src) ? 'skinned ' : ''}${['OPAQUE', 'DOUBLE_SIDED', 'FLIP_SIDED', 'USE_MAP', 'USE_INSTANCING', 'ALPHA_TO_COVERAGE', 'USE_SHADOWMAP', 'USE_FOG'].filter(has).join(' ')}`; }); wrap('texImage2D', (a) => { const s = a[a.length - 1]; const w = typeof a[3] === 'number' && a.length === 9 ? a[3] : s?.width, h = a.length === 9 ? a[4] : s?.height; return w * h > 4096 ? `texImage ${w}x${h}` : null; });
  wrap('texSubImage2D', (a) => { const s = a[a.length - 1], w = a.length === 9 ? a[4] : s?.width, h = a.length === 9 ? a[5] : s?.height; return w * h > 4096 ? `texSubImage ${w}x${h}` : null; });
  if (!draw) for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear', 'finish', 'flush']) G[n] = () => {};
  wrap('texStorage2D', (a) => `texStorage ${a[3]}x${a[4]}`); wrap('bufferData', (a) => { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0; return n > 4096 ? `buffer ${Math.round(n / 1024)} KB` : null; });
}, !!args.draw);
const cdp = await p.context().newCDPSession(p);
await p.goto(`${base}/?cpu=${args.cpu ?? '2,3'}&auto&level=2&rounds=${args.rounds ?? 1}&secs=${args.secs ?? 60}&seed=${args.seed ?? 5}&speed=${args.speed ?? 1}&res=${args.res ?? 0.1}${args.intro ? '&intro' : ''}`);
await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); await p.waitForTimeout(500);
await p.evaluate(() => { window.__perf.on = true; });
if (args.profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
const where = () => p.evaluate(() => { const s = window.headkicked?.view().curr; return document.querySelector('.results') ? 'over' : s.phase !== 1 ? 'other' : s.grapple.pos ? 'grappling' : 'standing'; });
const self = { standing: new Map(), grappling: new Map() }, spent = { standing: 0, grappling: 0 };
const t0 = Date.now(), limit = Number(args.limit ?? 240) * 1000;
while (Date.now() - t0 < limit) {
  const a = await where(); if (a === 'over') break;
  if (!args.profile || a === 'other') { await p.waitForTimeout(200); continue; }
  await cdp.send('Profiler.start'); await p.waitForTimeout(400); const { profile } = await cdp.send('Profiler.stop');
  if ((await where()) !== a) continue; // a slice that changed hands in the middle counts for neither
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => { const n = byId.get(id), f = n.callFrame, k = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()?.replace(/-[\w-]{8}\.js/, '')}:${f.lineNumber}`, d = profile.timeDeltas[i] / 1000; if (/\((idle|program)\)/.test(k)) return; self[a].set(k, (self[a].get(k) ?? 0) + d); spent[a] += d; });
}
const r = await p.evaluate(() => window.__perf);
const pc = (v, q) => { const o = [...v].sort((x, y) => x - y); return o[Math.min(o.length - 1, Math.floor(q * o.length))]?.toFixed(2); };
console.log('JavaScript per frame, ms');
for (const k of [...new Set(r.frames.map((f) => f[1]))]) { const v = r.frames.filter((f) => f[1] === k).map((f) => f[0]); console.log(`  ${k.padEnd(11)} ${String(v.length).padStart(5)} frames  median ${pc(v, 0.5)}  p95 ${pc(v, 0.95)}  p99 ${pc(v, 0.99)}  max ${pc(v, 1)}`); }
const slow = r.frames.filter((f) => f[0] > 12).sort((a, c) => c[0] - a[0]).slice(0, 12); console.log('slowest frames:', slow.map((f) => `${f[0].toFixed(0)} ms at tick ${f[2]} (${f[1]})`).join(', ') || 'none over 12 ms');
const gl = new Map(); for (const [w, ms, tick] of r.gl) { const g = gl.get(w) ?? { n: 0, ms: 0, max: 0, first: tick }; g.n++; g.ms += ms; g.max = Math.max(g.max, ms); gl.set(w, g); }
console.log('GPU work created after the fight began:'); for (const [w, g] of gl) console.log(`  ${w.padEnd(30)} ${String(g.n).padStart(4)} times, ${g.ms.toFixed(1)} ms in the call, worst ${g.max.toFixed(1)}, first at tick ${g.first}`);
if (!gl.size) console.log('  nothing');
if (args.profile) for (const k of ['standing', 'grappling']) { console.log(`${k}: self time over ${spent[k].toFixed(0)} ms of busy main thread`); for (const [n, ms] of [...self[k]].sort((a, c) => c[1] - a[1]).slice(0, Number(args.top ?? 22))) console.log(`  ${((100 * ms) / spent[k]).toFixed(1).padStart(5)}%  ${n}`); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
