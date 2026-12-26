// Measures the game on a real card. Put in front of the game's own script, in any page that serves it (docs/PERFORMANCE.md). OPT in front of it:
//   free   pictures one after another, not waiting for the screen: works in a covered tab too
//   split  time on the card for every surface apart (slower by itself: compare shares, not sums)
//   only   card work swallowed: only the processor's side
//   picture  the level: auto, lite, low, medium, high
// Then: await LAB.run({ skip: 2, secs: 10 }).
(() => {
  const { free = false, split = false, only = false, picture = 'auto' } = window.OPT ?? {};
  // keep the player's own memory and his ears out of it
  const S = Storage.prototype, k = (n) => `lab:${n}`; for (const f of ['getItem', 'setItem', 'removeItem']) { const o = S[f]; S[f] = function (n, ...a) { return o.call(this, k(n), ...a); }; }
  try { localStorage.setItem('headkicked.settings.v1', JSON.stringify({ master: 0, picture })); localStorage.removeItem('headkicked.graphics.v2'); } catch { /* private */ }
  const L = (window.LAB = { frames: [], cards: [], parts: new Map(), on: false, gl: null, made: [], long: [] });
  // ---- the card
  let gl = null, ext = null, open = null, name = '', pend = [], frameNo = 0; const names = new WeakMap(); let prog = null, calls = 0, tris = 0, target = null;
  const G = WebGL2RenderingContext.prototype, o = {}; for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'useProgram', 'bindFramebuffer', 'clear', 'linkProgram', 'texStorage2D', 'bufferData', 'blitFramebuffer', 'texSubImage2D']) o[f] = G[f];
  const mine = (g) => { if (g === gl) return; gl = L.gl = g; ext = g.getExtension('EXT_disjoint_timer_query_webgl2'); open = null; pend = []; };
  const stop = () => { if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push([open, name, frameNo]); open = null; } };
  const start = (n) => { if (open && n === name) return; stop(); if (!L.on || !ext || pend.length > 6000) return; name = n; open = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); };
  const label = (g, p) => { let n = names.get(p); if (!n) { const s = g.getAttachedShaders(p).map((x) => g.getShaderSource(x) ?? '').join('\n'); n = /#define SHADER_NAME (\S+)/.exec(s)?.[1] ?? '?'; const t = /#define SHADER_TYPE (\S+)/.exec(s)?.[1]; if (t && t !== n) n += `/${t}`; if (/dqBlend/.test(s)) n += '+skin'; n += ['USE_INSTANCING', 'ALPHA_TO_COVERAGE', 'USE_SHADOWMAP', 'USE_MAP'].filter((d) => s.includes(`#define ${d}`)).map((d) => ` ${d.replace('USE_', '')}`).join(''); names.set(p, n); } return n; };
  G.useProgram = function (p) { prog = p; return o.useProgram.call(this, p); };
  G.bindFramebuffer = function (t, f) { target = f; return o.bindFramebuffer.call(this, t, f); };
  const drawn = (f, count) => { G[f] = function (...a) { mine(this); if (L.on) { calls++; tris += count(a) / 3; if (split && this === gl) start(`${target ? 'off  ' : 'main '}${label(this, prog)}`); } if (only) return; return o[f].apply(this, a); }; };
  drawn('drawElements', (a) => a[1]); drawn('drawArrays', (a) => a[2]); drawn('drawElementsInstanced', (a) => a[1] * a[4]); drawn('drawArraysInstanced', (a) => a[2] * a[3]);
  G.clear = function (m) { if (split && L.on && this === gl) start(target ? 'off  clear' : 'main clear'); if (!only) o.clear.call(this, m); };
  G.blitFramebuffer = function (...a) { if (split && L.on && this === gl) start('blit'); return o.blitFramebuffer.apply(this, a); };
  const made = (f, what) => { G[f] = function (...a) { const t = performance.now(), r = o[f].apply(this, a); if (L.on) { const w = what(a, this); if (w) L.made.push([w, +(performance.now() - t).toFixed(2)]); } return r; }; };
  made('linkProgram', (a, g) => `link ${label(g, a[0])}`); made('texStorage2D', (a) => `texture ${a[3]}x${a[4]}`); made('bufferData', (a) => { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength ?? 0; return n > 4096 ? `buffer ${n >> 10} KB` : null; });
  made('texSubImage2D', (a) => { const w = a.length === 9 ? a[4] : a[a.length - 1]?.width, h = a.length === 9 ? a[5] : a[a.length - 1]?.height; return w * h > 4096 ? `upload ${w}x${h}` : null; });
  const collect = () => { pend = pend.filter(([x, n, f]) => { if (!gl.getQueryParameter(x, gl.QUERY_RESULT_AVAILABLE)) return true; const ms = gl.getQueryParameter(x, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(x); if (n === '*') L.cards.push(ms); else { const p = L.parts.get(n) ?? { ms: 0, f: new Set(), n: 0 }; p.ms += ms; p.n++; p.f.add(f); L.parts.set(n, p); } return false; }); };
  // ---- the frames
  const raf = window.requestAnimationFrame.bind(window), chan = new MessageChannel(); let queue = [], last = 0;
  const run = (t) => { const now = queue; queue = []; const a = performance.now(); frameNo++; calls = tris = 0; if (L.on && !split && gl && !only) start('*'); for (const f of now) f(t); stop(); if (L.on) { const s = window.headkicked?.view().curr; L.frames.push({ gap: last ? t - last : 0, js: performance.now() - a, calls, tris, at: s ? (s.phase !== 1 ? `phase ${s.phase}` : s.grapple.pos ? 'ground' : 'standing') : document.querySelector('.hud') ? 'fight' : 'menu' }); if (gl) collect(); } last = t; };
  let busy = false; const sync = () => { if (busy || !queue.length) return; busy = true; const go = () => { busy = false; run(performance.now()); };
    if (free && gl && L.on) { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const wait = () => { const s = gl.clientWaitSync(f, 0, 0); if (s === gl.TIMEOUT_EXPIRED) { chan.port1.onmessage = wait; chan.port2.postMessage(0); } else { gl.deleteSync(f); go(); } }; wait(); } else if (free) setTimeout(go, 12); else raf((t) => { busy = false; run(t); }); };
  window.requestAnimationFrame = (f) => { queue.push(f); queueMicrotask(sync); return queue.length; }; window.cancelAnimationFrame = () => {};
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (L.on) L.long.push(Math.round(e.duration)); }).observe({ type: 'longtask' }); } catch { /* old browser */ }
  const pc = (v, p) => { const s = [...v].sort((a, b) => a - b); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null; }, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  L.report = () => { const by = {}; for (const f of L.frames) (by[f.at] ??= []).push(f); const out = { size: gl ? `${gl.canvas.width}x${gl.canvas.height}` : '', frames: L.frames.length, card: { p50: pc(L.cards, 0.5), p95: pc(L.cards, 0.95), max: pc(L.cards, 1) }, long: L.long.length };
    for (const [w, v] of Object.entries(by)) out[w] = { n: v.length, gap: [0.5, 0.95, 0.99].map((p) => pc(v.map((f) => f.gap), p)), js: [0.5, 0.95, 1].map((p) => pc(v.map((f) => f.js), p)), calls: pc(v.map((f) => f.calls), 0.5), ktris: Math.round(pc(v.map((f) => f.tris), 0.5) / 1000) };
    if (split) { const m = Math.max(1, ...[...L.parts.values()].map((p) => p.f.size)); out.parts = [...L.parts].map(([w, p]) => [w, +(p.ms / m).toFixed(3), +(p.n / m).toFixed(1)]).sort((a, b) => b[1] - a[1]).slice(0, 40); } const md = {}; for (const [w, ms] of L.made) { const x = (md[w] ??= [0, 0]); x[0]++; x[1] = Math.max(x[1], ms); } out.made = md; return out; };
  L.run = async ({ skip = 0, secs = 8 } = {}) => { await wait(skip * 1000); L.frames = []; L.cards = []; L.parts.clear(); L.made = []; L.long = []; L.on = true; await wait(secs * 1000); L.on = false; await wait(200); if (gl) collect(); return L.report(); };
})();
