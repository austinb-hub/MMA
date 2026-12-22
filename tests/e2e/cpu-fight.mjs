/**
 * CPU against CPU in the real page, start to official result, then a rematch. Fails on any console error.
 *   --cpu=2,3 --level=2 --speed=16 --secs=60 --rounds=3 --out=DIR
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/cpufight', errors = [], got = new Set();
mkdirSync(out, { recursive: true });
const b = await launch(), p = await openPage(b, 'fight', errors, { width: Number(args.w ?? 1280), height: Number(args.h ?? 720) });
const state = () => p.evaluate(() => { const s = window.headkicked?.view().curr; return s && { tick: s.tick, phase: s.phase, t: s.phaseT, round: s.round, pos: s.grapple.pos, sub: s.grapple.sub.stage, finish: s.finish, winner: s.winner, stun: Math.max(...s.fighters.map((f) => f.body.stun)) }; });
const shot = async (n) => { if (got.has(n)) return; got.add(n); await p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => console.log(`(no picture: ${n})`)); };
await p.goto(`${base}/?cpu=${args.cpu ?? '2,3'}&auto&level=${args.level ?? 2}&speed=${args.speed ?? 16}&secs=${args.secs ?? 60}&rounds=${args.rounds ?? 3}&seed=${args.seed ?? 7}&res=${args.res ?? 1}&drawms=${args.drawms ?? 0}`);
const play = async (limitMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < limitMs) {
    if (await p.locator('.results').count()) return true;
    const s = await state();
    if (s) {
      if (s.phase === 1 && !s.pos) await shot('standing');
      if (s.phase === 1 && s.pos >= 14) await shot('ground');
      if (s.phase === 1 && s.sub >= 2) await shot('submission');
      if (s.phase === 2 && s.t > 120) await shot('break');
      if (s.phase === 3 && s.t > 150) await shot('stopped');
      if (s.phase === 4 && s.t > 200) await shot('decision');
      if (s.phase === 4 && s.t > 370) await shot('verdict');
    }
    await p.waitForTimeout(40);
  }
  return false;
};
if (!(await play(Number(args.limit ?? 240000)))) errors.push(`no result in time: ${JSON.stringify(await state())}`);
else {
  await p.waitForTimeout(900); await shot('results'); console.log((await p.locator('.verdict').innerText()).replace(/\n+/g, ' | '));
  await p.keyboard.press('Enter');
  await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }).catch(() => errors.push('rematch did not start'));
  const s = await state(); if (!s || s.finish) errors.push(`rematch state wrong: ${JSON.stringify(s)}`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); await shot('paused');
}
await b.close();
console.log([...got].join(' ')); console.log(errors.length ? errors.join('\n') : 'ok'); process.exit(errors.length ? 1 : 0);
