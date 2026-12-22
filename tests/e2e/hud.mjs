/**
 * Pictures of the fight graphics for people to look at: fresh, worn, in a submission from both sides, between rounds, at
 * the end and on the results screen. --size=1280x720,1920x1080,2560x1440 --out=DIR --scenes=worn,sub
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/hud', errors = []; mkdirSync(out, { recursive: true });
const b = await launch(), sizes = (args.size ?? '1280x720').split(',').map((s) => s.split('x').map(Number)), want = (args.scenes ?? 'fresh,worn,sub,caught,break,verdict,results').split(',');
for (const [w, h] of sizes) {
  const p = await openPage(b, `${w}`, errors, { width: w, height: h }), pair = args.pair ?? '1,0';
  await p.addInitScript(([q, blood]) => localStorage.setItem('headkicked.settings.v1', JSON.stringify({ name: 'Marit', quality: q, units: 'metric', hints: 'all', blood })), [args.quality ?? 'medium', args.blood ?? 'full']);
  await p.goto(`${base}/?cpu=${pair}&auto&level=2&secs=120&rounds=3&seed=${args.seed ?? 5}&res=${args.res ?? 1}`); await p.waitForFunction(() => window.headkicked && document.querySelector('.hud'), null, { timeout: 180000 });
  const run = (when, set = '') => p.evaluate(([w, set]) => new Promise((ok) => { const c = window.headkicked, f = new Function('s', `return ${w}`); c.paused = false; const go = () => { const s = c.view().curr; if (f(s)) { if (set) new Function('s', set)(s); c.paused = true; ok(1); } else requestAnimationFrame(go); }; go(); }), [when, set]);
  /** Frames go on while the clock stands, so the pictures of the men are taken in the meantime. */
  const shot = async (n) => { if (!want.includes(n)) return; await p.waitForTimeout(Number(args.wait ?? 3000)); await p.screenshot({ path: `${out}/${n}-${w}.png`, timeout: 120000 }); };
  try {
    /** Programs the graphics card had to be given: none may be added once the fight is on, the pictures of the men included. */
    const programs = () => p.evaluate(() => window.headkickedStage().debug.gl.info.programs.length); const before = await programs();
    await run('s.tick > 40 && !s.grapple.pos'); await shot('fresh');
    const wear = "s.fighters.forEach((f, i) => { Object.assign(f.body, { head: 0.45 + 0.3 * i, body: 0.3 + 0.2 * i, leftLeg: 0.6 * (1 - i) + 0.1, rightLeg: 0.15, rightArm: 0.2, bleed: 0.5 }); f.swelling[i] = 0.8; f.cuts[1 - i] = 0.6; f.cuts[2] = 0.5 * i; f.bruises[4 + i] = 0.8; f.bruises[i] = 0.7; f.staminaMax = 0.78 - 0.2 * i; f.stamina = 0.6 - 0.35 * i; });";
    await run('s.tick > 60 && !s.grapple.pos', wear); await shot('worn');
    for (const [n, who] of [['sub', 0], ['caught', 1]]) { await run('s.tick > 60', `const g = s.grapple; g.pos = 21; g.top = ${who}; g.move = 0; s.fighters.forEach((f) => { f.mode = 1; }); Object.assign(g.sub, { id: 1, attacker: ${who}, stage: ${who ? 1 : 2}, t: 60, tightness: 0.6, defense: 0.4, danger: 0.3, ax: 0.8, ay: -0.7, dx: -0.2, dy: 0.1 });`); await shot(n); }
    const after = await programs(); console.log(`${w}x${h}: programs at the bell ${before}, later ${after}`); if (after > before) errors.push(`${after - before} shader programs were made during the fight`);
    if (want.includes('break') || want.includes('verdict') || want.includes('results')) {
      await run('true', 'Object.assign(s.grapple, { pos: 0, move: 0 }); Object.assign(s.grapple.sub, { id: 0, attacker: -1, stage: 0 }); s.fighters.forEach((f, i) => { f.mode = 0; f.x = i ? 0.6 : -0.6; f.z = 0; }); s.clock = 2;'); await run('s.phase === 2 && s.phaseT > 400'); await shot('break');
      await run('true', 's.phase = 4; s.phaseT = 0; s.round = 3; s.finish = 8; s.winner = 0; for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) { s.scoreA[j * 5 + r] = r === j ? 9 : 10; s.scoreB[j * 5 + r] = r === j ? 10 : 9; }'); await run('s.phaseT > 420'); await shot('verdict');
      await p.evaluate(() => { window.headkicked.paused = false; window.headkicked.speed = 4; }); await p.waitForSelector('.results', { timeout: 120000 }); await shot('results');
    }
  } catch (e) { errors.push(`${w}: ${e.message.slice(0, 400)}`); await p.screenshot({ path: `${out}/stuck-${w}.png` }).catch(() => {}); }
  await p.context().close();
}
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
