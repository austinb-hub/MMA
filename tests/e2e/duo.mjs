/**
 * Do the two players see the same fight? Two real clients (session, renderer, HUD) and the real server over a simulated
 * network, in virtual time, compared at the same moment of the fight: drawn joints, how falls end, blood and stains,
 * painted textures, clock, graphics, replay, results.
 *   tools/browser-lock.sh node tests/e2e/duo.mjs --rtt=30,80,150 --fps=30:144,60:60 --seed=3 --out=/tmp/duo
 *   --strict fails the run when they differ by more than docs/NETWORKING.md allows.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { args, launch } from './lib.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = args.out ?? '/tmp/duo'; mkdirSync(out, { recursive: true });
const list = (v, d) => (v ?? d).split(',').filter(Boolean), num = (k, d) => Number(args[k] ?? d);
const srv = await createServer({ root, logLevel: 'error', server: { port: 5155, hmr: false, watch: null }, resolve: { alias: { 'node:crypto': join(root, 'tests/e2e/duo/node-crypto.ts') } }, optimizeDeps: { include: ['three', 'three/addons/utils/BufferGeometryUtils.js'] } });
await srv.listen(); const port = srv.httpServer.address().port, b = await launch(), errors = [], bad = []; let code = 0;
try {
  for (const rtt of list(args.rtt, '30,80,150').map(Number)) for (const fps of list(args.fps, '30:144')) for (const seed of list(args.seed, '3').map(Number)) {
    const page = await (await b.newContext({ viewport: { width: 2560, height: 720 } })).newPage(); page.setDefaultTimeout(0);
    page.on('console', (m) => { if (m.type() === 'error' || process.env.DUO_LOG) errors.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errors.push(`uncaught ${e.message}\n${(e.stack ?? '').slice(0, 900)}`));
    await page.goto(`http://localhost:${port}/tests/e2e/duo/index.html`); await page.waitForFunction('window.ready', null, { timeout: 120000 });
    const o = { rtt, loss: num('loss', 0.02), fps: fps.split(':').map(Number), seed, fighters: list(args.fighters, '0,2').map(Number), seconds: num('secs', 60), rounds: num('rounds', 1), level: list(args.level, '3,1').map(Number), quality: args.quality ?? 'low', refresh: list(args.refresh, '').map(Number), cut: list(args.cut, '').map(Number), shoot: list(args.shoot, '').map(Number), w: num('w', 640), h: num('h', 360), intro: !!args.intro, brawl: !!args.brawl };
    const r = await page.evaluate((x) => window.duo(x), o), tag = `${rtt}ms-${fps.replace(':', 'v')}-s${seed}`;
    r.shots.forEach((s, i) => { for (const [k, v] of Object.entries(s)) if (v.startsWith('data:')) writeFileSync(`${out}/${tag}-${k}-${i ? 'jonas' : 'marit'}.jpg`, Buffer.from(v.split(',')[1], 'base64')); }); delete r.shots; writeFileSync(`${out}/${tag}.json`, JSON.stringify(r, null, 1));
    console.log(`\n== ${rtt} ms, ${o.loss * 100}% loss, ${fps} fps, seed ${seed}: ${r.end.tick} ticks, finish ${r.end.finish} winner ${r.end.winner}, cuts ${r.end.cuts}, ${r.end.marks} marks, ${r.seconds} s${r.log.length ? `, ${r.log.join(', ')}` : ''}`);
    console.log(`  joints, cm p50/p95/max: ${Object.entries(r.joints).map(([k, v]) => `${k} ${v}`).join('; ')}`); console.log(`  worst joint by situation: ${Object.entries(r.kinds).map(([k, v]) => `${k} ${v}`).join('; ')}; referee ${r.referee}`);
    console.log(`  falls: ${r.falls.map((f) => `${f.out ? 'out' : 'down'} at ${f.tick} ${f.cm} cm`).join(', ') || 'none'}`); console.log(`  worst moments: ${r.worst.slice(0, 6).map((x) => `${x.cm.toFixed(0)} cm ${x.bone}${x.man} at ${x.t} (pos ${x.pos} move ${x.move} mode ${x.mode} phase ${x.phase})`).join('; ')}`);
    console.log(`  replay: ${JSON.stringify(r.replay)}`); console.log(`  night: ${JSON.stringify(r.night)}; results the same: ${r.sameResults}`); console.log(`  graphics: ${Object.entries(r.words).map(([k, v]) => `${k} ${v.ticks}/${v.of} longest ${v.longest}`).join('; ')}`);
    for (const p of r.paints) { const d = Object.entries(p.rows).filter(([, x]) => x.off > 0); console.log(`  painted, ${p.what} (tick ${p.tick}): ${Object.keys(p.rows).length} surfaces, ${d.length ? d.map(([k, x]) => `${k} ${(100 * x.off).toFixed(2)}% up to ${x.most}`).join('; ') : 'all equal'}`); }
    const big = r.bodies.filter((x) => x.out.some((v) => !(v < 0.35))), most = Math.max(...r.bodies.flatMap((x) => x.out)); console.log(`  bodies: ${r.bodies.length} looks, nothing drawn further than ${most} m from its skeleton`); for (const x of big.slice(0, 3)) bad.push(`${tag}: a body is drawn ${x.out} m outside its skeleton at ${x.tick} (${x.what})`);
    if (r.night.different) bad.push(`${tag}: stains differ`); if (!r.sameResults) bad.push(`${tag}: results differ: ${r.results.join(' <> ')}`); if (r.replay.offTicks > 0.01) bad.push(`${tag}: replay shows another moment`); for (const p of r.paints) for (const [k, x] of Object.entries(p.rows)) if (x.off > 0.002) bad.push(`${tag}: ${k} painted differently ${p.what}`); for (const f of r.falls) /* a man who is out obeys the fall alone; a living one covers up and gets ready to stand */ if (f.cm > (f.out ? 1 : 12)) bad.push(`${tag}: fall at ${f.tick} ends ${f.cm} cm apart`); if (Number(r.replay.cm.split(' / ')[1]) > 5) bad.push(`${tag}: bodies in the replay ${r.replay.cm} cm apart`); for (const k of ['clock', 'round', 'announcer', 'statistics', 'referee', 'replay']) if (r.words[k].longest > 30) bad.push(`${tag}: ${k} differed for ${r.words[k].longest} ticks: ${r.words[k].eg}`);
    await page.context().close();
  }
} catch (e) { console.error(e); code = 1; } finally { await b.close(); await srv.close(); }
if (errors.length) console.log(`\npage said:\n${[...new Set(errors)].slice(0, 12).join('\n')}`); if (bad.length) console.log(`\nDISAGREEMENTS\n${bad.join('\n')}`); process.exit(code || (args.strict && (bad.length || errors.length)) ? 1 : 0);
