/** Two people at one screen: two controllers, a keyboard and a controller, two on one keyboard, and a phone with two controllers. --out=DIR --only=pads,keys,mixed,phone */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/local', errors = [], soft = 'res=0.4&drawms=1500'; mkdirSync(out, { recursive: true });
const b = await launch(), ok = (c, what) => { console.log(`${c ? 'pass' : 'FAIL'}  ${what}`); if (!c) errors.push(what); };
const A = 0, B = 1, X = 2, RB = 5, START = 9, DOWN = 13;
const open = async (name, size, more) => {
  const p = await openPage(b, name, errors, size, more);
  await p.addInitScript(() => {
    const one = (index, id) => ({ connected: true, id, index, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: { playEffect: () => { window.__felt[index]++; return Promise.resolve('complete'); } } });
    window.__felt = [0, 0, 0]; window.__pads = [one(0, 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'), one(1, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), one(2, 'Xbox')]; window.__in = [true, true, false]; navigator.getGamepads = () => window.__pads.map((x, i) => (window.__in[i] ? x : null));
  });
  const seen = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const set = (j, i, on) => p.evaluate(([w, k, v]) => { const x = window.__pads[w].buttons[k]; x.pressed = v; x.value = v ? 1 : 0; window.__pads[w].timestamp++; }, [j, i, on]);
  const press = async (j, i, n = 1) => { for (let k = 0; k < n; k++) { await set(j, i, true); await seen(); await set(j, i, false); await seen(); } }, stick = (j, i, v) => p.evaluate(([w, k, x]) => { window.__pads[w].axes[k] = x; }, [j, i, v]);
  const S = (f) => p.evaluate(`(() => { const s = window.headkicked?.view().curr; return s ? (${f})(s) : null; })()`), shot = (n) => p.screenshot({ path: `${out}/${name}-${n}.png`, timeout: 90000 }).catch(() => {});
  const cards = () => p.locator('.seat').allInnerTexts(), on = () => p.evaluate(() => [...document.querySelectorAll('.select:not(.going) .roll .man.on > span')].map((e) => e.textContent));
  const home = async () => { await p.goto(`${base}/?${soft}`); const t = p.getByRole('button', { name: 'Continue' }); if (more?.hasTouch && (await t.count())) await t.tap(); await p.waitForSelector('.cage.live', { timeout: 60000 }); await p.waitForTimeout(1500); await p.getByRole('button', { name: 'Play local' }).click(); await p.waitForSelector('.seat'); await p.waitForTimeout(3000); };
  /** Until the bell. Both ask for the introductions to be left out. */
  const bell = async (skip) => { await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); for (let k = 0; k < 90 && !(await S('(s) => s.phase === 1 && s.clock > 0')); k++) { await skip(); await p.waitForTimeout(400); } return S('(s) => s.phase'); };
  return { p, press, set, stick, S, shot, cards, on, home, bell, seen };
};
const section = async (name, f) => { if (args.only && !args.only.split(',').includes(name)) return; console.log(`== ${name}`); try { await f(); } catch (e) { errors.push(`${name} stopped: ${e.message.slice(0, 400)}`); console.log(`FAIL  ${name} stopped`); } };
const x = '(s) => s.fighters.map((f) => f.z + f.x)', gap = '(s) => Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z)', thrown = '(s) => s.fighters.map((f) => f.stats.thrown)';

await section('pads', async () => {
  const { p, press, set, stick, S, shot, cards, on, home, bell } = await open('pads', { width: 1280, height: 720 }); await home(); await shot('1-join');
  await press(1, A); ok(/Controller/.test((await cards())[0]) && /Press/.test((await cards())[1]), 'the first to press is player 1'); await press(1, B); ok(/Press/.test((await cards())[0]), 'B gives the place back'); await press(0, A); await press(1, A); ok((await cards()).every((t) => /Controller/.test(t)), 'two controllers, two players'); await shot('2-joined');
  await press(0, START); await p.waitForSelector('.select.pairing'); await p.waitForTimeout(300); const was = await on(); await press(0, DOWN); const one = await on(); await press(1, DOWN, 2); const two = await on(); ok(one[0] !== was[0] && one[1] === was[1] && two[0] === one[0] && two[1] !== one[1], `each moves in his own list: ${was} / ${one} / ${two}`);
  await press(1, RB); ok((await on())[0] !== two[0] && await p.locator('.weights [aria-pressed=true]').innerText() === 'Welterweight', 'either changes the division'); await shot('3-choose'); await press(1, A); await p.waitForTimeout(200); ok(await p.locator('.roll.ready').count() === 1, 'one is ready'); await press(1, DOWN); await press(1, B); ok(await p.locator('.roll.ready').count() === 0, 'and not after all'); await press(1, A); await shot('4-ready'); await press(0, A);
  ok((await bell(async () => { await press(0, 7); await press(1, 7); })) === 1, 'both ready: the fight'); await p.waitForTimeout(500);
  const g0 = await S(gap); await stick(1, 0, -1); await p.waitForTimeout(900); await stick(1, 0, 0); const g1 = await S(gap); ok(g1 < g0 - 0.3, `player 2 walks in by pushing left (${g0.toFixed(2)} to ${g1.toFixed(2)} m)`); await shot('5-fight');
  const t0 = await S(thrown); await press(1, X); await p.waitForTimeout(500); const t1 = await S(thrown); ok(t1[1] > t0[1] && t1[0] === t0[0], 'his button is his'); await press(0, X); await p.waitForTimeout(500); ok((await S(thrown))[0] > t1[0], 'and the other one is the other’s');
  ok(await p.locator('.hints').count() === 2 && await p.locator('.hints.other kbd.pad').count() > 0, 'two lists of hints'); for (let k = 0; k < 10; k++) { await press(k % 2, 3); await p.waitForTimeout(200); } ok(await p.evaluate(() => window.__felt[0] > 0 && window.__felt[1] > 0), 'both feel it');
  await press(0, 11); await p.waitForTimeout(1600); await shot('6-tied');
  await p.evaluate(() => { window.__in[1] = false; }); await p.waitForSelector('.overlay', { timeout: 10000 }); ok(/Player 2: controller disconnected/.test(await p.innerText('.toast')), 'player 2 loses his controller: pause'); await p.evaluate(() => { window.__in[2] = true; }); await p.waitForTimeout(200); await press(2, A); await p.waitForTimeout(200); ok(await p.locator('.overlay').count() === 0, 'another one goes on');
  const t2 = await S(thrown); await p.waitForTimeout(900); await press(2, X); await p.waitForTimeout(600); ok((await S(thrown))[1] > t2[1] || (await S('(s) => s.fighters[1].mode')) !== 0, 'and is player 2 now');
  await p.evaluate(() => { const s = window.headkicked.view().curr; s.clock = 30; s.round = s.rounds; }); await p.waitForSelector('.results:not(.going)', { timeout: 120000 }); ok(/Player 1\s+\d–\d\s+Player 2/.test(await p.innerText('.results .foot')), 'the score between the two'); await shot('7-result'); await press(2, A); await p.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); ok(true, 'either asks for the rematch'); await p.context().close();
});
await section('keys', async () => {
  const { p, S, shot, cards, home, bell } = await open('keys', { width: 1280, height: 720 }); await home(); const k = p.keyboard;
  await k.press('Enter'); await p.waitForTimeout(100); ok(/Keyboard/.test((await cards())[0]), 'Enter joins'); await k.press('Space'); await p.waitForTimeout(100); const c = await cards(); ok(/Left side/.test(c[0]) && /Right side/.test(c[1]), 'two at the keyboard: the left side is player 1'); await shot('1-joined');
  await p.getByRole('button', { name: 'Continue' }).click(); await p.waitForSelector('.select.pairing'); await k.press('KeyS'); await k.press('ArrowDown'); await shot('2-choose'); await k.press('Space'); await k.press('Enter');
  ok((await bell(async () => { await k.press('Space', { delay: 60 }); await k.press('Enter', { delay: 60 }); })) === 1, 'the fight'); await p.waitForTimeout(400);
  const g0 = await S(gap); await k.down('KeyD'); await k.down('ArrowLeft'); await p.waitForTimeout(700); await k.up('KeyD'); await k.up('ArrowLeft'); ok((await S(gap)) < g0 - 0.5, 'both walk in at once'); const t0 = await S(thrown); await k.press('KeyG', { delay: 50 }); await p.waitForTimeout(500); const t1 = await S(thrown); await k.press('KeyK', { delay: 50 }); await p.waitForTimeout(500); const t2 = await S(thrown); ok(t1[0] > t0[0] && t1[1] === t0[1] && t2[1] > t1[1], `each his own punch ${t0} ${t1} ${t2}`); await shot('3-fight');
  await p.waitForTimeout(500); await k.press('Numpad5', { delay: 50 }); await p.waitForTimeout(500); ok((await S(thrown))[1] > t2[1] && /Num/.test(await p.innerText('.hints.other')), 'the number pad works, and the hints follow'); await shot('4-numpad');
  await k.press('Escape'); await p.getByRole('button', { name: 'Controls' }).click(); await p.getByRole('button', { name: 'Change buttons' }).click(); await p.getByRole('button', { name: 'Left side' }).click(); await p.waitForTimeout(200); await shot('5-controls'); await p.locator('[data-action="leadPunch"][data-slot="0"]').click(); await k.press('KeyK'); await p.waitForTimeout(200); ok(/Right side, Lead punch: G/.test(await p.innerText('.page [role=status]')), 'a key of the other side changes places with it'); await p.getByRole('button', { name: 'Restore defaults' }).click(); await p.context().close();
});
await section('mixed', async () => {
  const { p, press, S, shot, cards, home, bell } = await open('mixed', { width: 1280, height: 720 }); await home(); const k = p.keyboard; await k.press('Space'); await press(0, A); const c = await cards(); ok(/Keyboard/.test(c[0]) && /Controller/.test(c[1]), 'a keyboard and a controller'); await press(0, START); await p.waitForSelector('.select.pairing'); await k.press('ArrowDown'); await k.press('Enter'); await press(0, A);
  ok((await bell(async () => { await k.press('Space', { delay: 60 }); await press(0, 7); })) === 1, 'the fight'); await p.waitForTimeout(400); const t0 = await S(thrown); await k.press('KeyJ', { delay: 50 }); await p.waitForTimeout(500); const t1 = await S(thrown); await press(0, X); await p.waitForTimeout(500); const t2 = await S(thrown); ok(t1[0] > t0[0] && t2[1] > t1[1], 'alone at the keyboard he has his usual keys'); await shot('fight'); await p.context().close();
});
await section('phone', async () => {
  const { p, press, shot, cards, home, bell } = await open('phone', { width: 844, height: 390 }, { hasTouch: true, isMobile: true }); await home(); await shot('1-join'); await press(0, A); await press(1, A); ok((await cards()).every((t) => /Controller/.test(t)), 'two controllers at a phone'); await press(0, START); await p.waitForSelector('.select.pairing'); await p.waitForTimeout(400); await shot('2-choose'); await press(0, A); await press(1, A);
  ok((await bell(async () => { await press(0, 7); await press(1, 7); })) === 1, 'they fight on it'); await p.waitForTimeout(800); await shot('3-fight'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); await shot('4-upright'); await p.context().close();
});
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
