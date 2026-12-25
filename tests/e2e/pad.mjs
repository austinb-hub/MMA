/** Everything with a controller and nothing else: menus, moves and combos, remapping, typing a code, a fight, pulling the plug. --out=DIR */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/pad', errors = [], soft = 'res=0.4&drawms=1500'; mkdirSync(out, { recursive: true });
const b = await launch(), ok = (c, what) => { console.log(`${c ? 'pass' : 'FAIL'}  ${what}`); if (!c) errors.push(what); };
const X = 2, Y = 3, A = 0, B = 1, LB = 4, RB = 5, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15; void Y; void UP; void LEFT;
const p = await openPage(b, 'pad', errors, { width: 1280, height: 720 });
await p.addInitScript(() => {
  const pad = { connected: true, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: { playEffect: (k, o) => { window.__felt.push(o); return Promise.resolve('complete'); } } };
  window.__felt = []; window.__pad = pad; window.__in = true; navigator.getGamepads = () => (window.__in ? [pad] : []);
});
const shot = (n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 90000 }).catch(() => {}), S = (f) => p.evaluate(`(() => { const s = window.headkicked?.view().curr; return s ? (${f})(s) : null; })()`);
const set = (i, on) => p.evaluate(([k, v]) => { const x = window.__pad.buttons[k]; x.pressed = v; x.value = v ? 1 : 0; window.__pad.timestamp++; }, [i, on]);
/** Held until the page has had two pictures to see it in, and let go for as long. */
const seen = () => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const press = async (i, n = 1) => { for (let k = 0; k < n; k++) { await set(i, true); await seen(); await set(i, false); await seen(); } };
const stick = (i, v) => p.evaluate(([k, x]) => { window.__pad.axes[k] = x; window.__pad.timestamp++; }, [i, v]);
const active = () => p.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? '' : `${e?.getAttribute('aria-label') ?? ''}|${e?.textContent ?? ''}`; });
const to = async (dirs, want, max = 30) => { if (args.v) console.log('at', await active()); for (let k = 0; k < max; k++) { if (want.test(await active())) return true; await press(dirs[k % dirs.length]); if (args.v) console.log('   ', await active()); } return want.test(await active()); };
const row = (a, slot = 0) => p.locator(`[data-action="${a}"][data-slot="${slot}"]`).getAttribute('aria-label');
try {
  await p.goto(`${base}/?${soft}`); await p.waitForSelector('.title'); await p.waitForSelector('.cage.live', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500);
  // ---- the list of moves
  ok(await to([DOWN], /^\|Controls/), 'the pad finds Controls'); await press(A); await p.waitForSelector('.moves'); await p.waitForTimeout(600); await shot('1-moves');
  ok(await p.locator('.moves kbd.pad').count() > 40 && !(await p.locator('.moves kbd:not(.pad)').count()), 'moves are shown with buttons, not with keys');
  await press(RB); ok(await p.locator('.book').count() > 0, 'RB turns to the combos'); await p.waitForTimeout(400); await shot('2-combos');
  await press(LB); const top = () => p.evaluate(() => document.querySelector('.page .body').scrollTop); await press(DOWN, 3); const y1 = await top(); ok(y1 > 100, `the d-pad reads on (${Math.round(y1)})`); await stick(3, 1); await p.waitForTimeout(700); await stick(3, 0); const y2 = await top(); ok(y2 > y1 + 60, `so does the right stick (${Math.round(y2)})`); await shot('3-moves-further');
  await press(RB, 2); ok(await p.locator('.padmap').count() === 1, 'RB again: the buttons'); await p.waitForTimeout(300); await shot('4-buttons');
  // ---- changing them
  ok(await to([DOWN], /^Lead punch,/), 'down to the lead punch'); await press(A); ok(await p.locator('.slot.wait').count() === 1, 'it waits for a button'); await press(Y); ok(/, Y\./.test(await row('leadPunch')) && /, X\./.test(await row('rearPunch')), 'the two punches change places'); ok(/Rear punch: X/.test(await p.innerText('[role=status]')), 'and it says so');
  ok(/^Lead punch,/.test(await active()), 'the cursor stays where it was'); await press(RIGHT); await press(A); await press(LB); ok(/, LB\./.test(await row('leadPunch', 1)), 'a second button for the same thing'); ok(/not set/.test(await row('mod')), 'which was on something else'); await shot('5-changed');
  await press(RIGHT); ok(/remove LB/.test(await active()), 'to the cross'); await press(A); ok(/not set/.test(await row('leadPunch', 1)), 'and it is gone again');
  await press(DOWN, 3); await to([RIGHT], /^Guard,/, 4); ok(/^Guard,/.test(await active()), 'to the guard'); await press(A); await press(START); ok(/, RT\./.test(await row('guard')), 'Start calls it off');
  await p.reload(); await p.waitForSelector('.title'); await p.waitForSelector('.cage.live', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500); await to([DOWN], /^\|Controls/); await press(A); await p.waitForSelector('.moves'); await press(LB); ok(/, Y\./.test(await row('leadPunch')), 'it is still so after a reload');
  ok(await to([DOWN], /Restore defaults/, 30), 'down to the defaults'); await press(A); ok(/, X\./.test(await row('leadPunch')) && /, LB\./.test(await row('mod')), 'defaults are back');
  ok(await to([DOWN], /Left stick/), 'sticks'); await press(RIGHT); await press(A); ok(await p.evaluate(() => JSON.parse(localStorage.getItem('headkicked.pad.v1')).swapped), 'sticks can change places'); await press(LEFT); await press(A); await shot('6-sticks');
  await p.evaluate(() => { window.__pad.id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'; }); await press(DOWN); await p.waitForTimeout(200); ok(/, Square\./.test(await row('leadPunch')), 'a PlayStation controller has its own buttons'); await p.evaluate(() => document.querySelector('.page .body').scrollTo(0, 0)); await shot('7-playstation'); await p.evaluate(() => { window.__pad.id = 'Xbox'; });
  await press(B); await p.waitForSelector('.title'); ok(true, 'B goes back');
  // ---- typing a friend's code
  await p.waitForTimeout(500); await to([UP, LEFT], /^Play online/); await press(A); await p.waitForSelector('.select', { timeout: 60000 }); await p.waitForSelector('.roomcode:not(.busy)', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(3500); await shot('8-room'); ok(/Copy invite/.test(await active()), 'the cursor is on the invitation');
  ok(await to([RIGHT], /\|Enter a code/, 5), 'to the code'); await press(A); await seen(); if (args.v) console.log(await active()); await press(A); if (args.v) console.log(await active()); ok(await p.locator('.osk').count() === 1, 'letters come up'); await press(RIGHT, 2); await press(A); await press(DOWN); await press(A); ok(/^[A-Z0-9]{2}$/.test((await p.innerText('.osk .typed')).trim()), `two letters: ${(await p.innerText('.osk .typed')).trim()}`); await shot('9-letters'); await press(X); ok((await p.innerText('.osk .typed')).trim().length === 1, 'X takes one back'); await press(B); ok(await p.locator('.osk').count() === 0, 'B closes it');
  // ---- a fight
  await p.goto(`${base}/?cpu=0,1&level=2&secs=60&rounds=1&${soft}`); await p.waitForSelector('.hud', { state: 'attached', timeout: 120000 }); await p.waitForFunction(() => window.headkicked?.view().curr.phase === 1 || window.headkicked?.view().curr.clock > 0, null, { timeout: 60000 });
  const t0 = await S('(s) => s.fighters[0].stats.thrown'); await stick(0, 1); await p.waitForTimeout(1200); await stick(0, 0); for (let k = 0; k < 6; k++) { await press(k % 2 ? Y : X); await p.waitForTimeout(250); } ok((await S('(s) => s.fighters[0].stats.thrown')) > t0, 'he punches'); await shot('10-fight'); ok(await p.locator('.hints kbd.pad').count() > 0, 'the hints show buttons');
  await p.waitForFunction(() => window.__felt.length > 0, null, { timeout: 30000 }).catch(() => {}); ok(await p.evaluate(() => window.__felt.length) > 0, 'blows are felt in the hands');
  await press(START); await p.waitForSelector('.overlay'); await to([DOWN], /\|Controls/); await press(A); await p.waitForSelector('.page .moves'); await press(RB); ok(await p.locator('.book').count() > 0, 'RB works in the pause menu too'); await shot('11-pause'); await press(B); await press(B); await p.waitForTimeout(200); ok(await p.locator('.overlay').count() === 0, 'B twice: back in the fight');
  await p.evaluate(() => { window.__in = false; }); await p.waitForSelector('.overlay', { timeout: 10000 }); ok(/disconnected/.test(await p.innerText('.toast')), 'the plug pulled: the fight stops and says why'); await p.evaluate(() => { window.__in = true; }); await p.waitForFunction(() => /Controller connected/.test(document.querySelector('.toast').textContent), null, { timeout: 10000 }); await press(A); await p.waitForTimeout(200); ok(await p.locator('.overlay').count() === 0, 'back in, and A goes on');
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 500)}`); await shot('99'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
