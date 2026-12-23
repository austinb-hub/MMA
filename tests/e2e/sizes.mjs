/**
 * Every menu screen at awkward window sizes. A control that is off the screen, or covered by something else, fails.
 * Then a fight: on the feet, in a submission, between rounds and at the end, the graphics must keep to the strips the
 * camera leaves them (SAFE_AREA in src/shared/renderer.ts), not lie on each other, and not lose any words.
 * --out=DIR for pictures (slow: 4K is drawn by the processor here) --only=menus|fight
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out, errors = [];
if (out) mkdirSync(out, { recursive: true });
const shot = (n) => out && p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => {});
/** 853x480 is 1280x720 with the browser zoomed to 150%. */
const SIZES = (args.sizes ?? '1280x720,1366x650,800x450,853x480,1024x768,3440x1440,3840x2160').split(',').map((s) => s.split('x').map(Number));
const b = await launch(), p = await openPage(b, 'sizes', errors), button = (t) => p.getByRole('button', { name: t }).first();
/** Buttons that cannot be clicked where they are, on a screen that does not scroll. */
const hidden = () => p.evaluate(() => {
  const root = document.querySelector('.screen'); if (!root) return ['no screen'];
  const scrolls = root.classList.contains('scroll');
  const bad = [...root.querySelectorAll('button, input')].filter((e) => {
    const r = e.getBoundingClientRect();
    if (scrolls && (r.bottom > innerHeight || r.top < 0)) return false; const box = e.closest('.panel, .tiles.many')?.getBoundingClientRect(); if (box && (r.bottom > box.bottom - 2 || r.top < box.top + 2 || r.right > box.right - 40 || r.left < box.left + 40 && box.height < 120)) return false; if (e.closest('[hidden], details:not([open])') || e.classList.contains('slip') || getComputedStyle(e.closest('.under3d > .moves') ?? e).display === 'none') return false; /* put away on purpose */ if (r.width === 0) return true;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1 || !(hit === e || e.contains(hit));
  }).map((e) => e.textContent || e.id);
  // Words running out of the box they are in.
  const over = [...root.querySelectorAll('.corner, .centre, .tile, .select .top h1, .btn, .options, .tab, .weigh, .verdictline, .classes span')].filter((e) => e.scrollHeight > e.clientHeight + Math.max(3, innerHeight * 0.004) || e.scrollWidth > e.clientWidth + 3).map((e) => `overflow in ${e.className}`);
  // Headings and names must not lie on each other.
  const box = (q) => root.querySelector(q)?.getBoundingClientRect(), hits = (a, b) => a && b && a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; if (hits(box('.top h1'), box('.corner.blue')) || hits(box('.top h1'), box('.top .pick')) || hits(box('.top .pick'), box('.corner.red'))) bad.push('the heading lies on something');
  return [...bad, ...over];
});
const check = async (name) => { const t0 = Date.now();
  for (const [w, h] of SIZES) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
    const bad = await hidden(); if (bad.length) errors.push(`${name} at ${w}x${h}: ${[...new Set(bad)].join(', ')}`);
    await shot(`${name}-${w}x${h}`);
  }
  await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(200); console.log(`${name} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
};
const SAFE = { top: 0.09, bottom: 0.14, side: 0.42 };
const graphics = (S) => p.evaluate((S) => {
  const bad = [], H = innerHeight, W = innerWidth, seen = (e) => e && !e.hidden && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0;
  const q = (x) => { const e = document.querySelector(x); return seen(e) ? e.getBoundingClientRect() : null; }, name = (x) => x.slice(1), hit = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const parts = Object.fromEntries(['.bug:not(.away)', '.hints', '.subpad', '.third.on', '.breakpanel', '.prompt.on', '.net', '.soon.on'].map((x) => [x, q(x)]));
  for (const [k, r] of Object.entries(parts)) if (r && (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1)) bad.push(`${name(k)} runs off the screen`);
  // In the middle of the picture, where the two men are, the strip stays below the line the camera keeps their feet above.
  for (const x of ['.bug .mid', '.man .info']) for (const e of document.querySelectorAll(x)) if (seen(e) && parts['.bug:not(.away)'] && e.getBoundingClientRect().top < H * (1 - S.bottom) - 1) bad.push(`${x} rises to ${(1 - e.getBoundingClientRect().top / H).toFixed(3)} of the height`);
  for (const x of ['.refsays', '.soon']) { const e = document.querySelector(x), r = e?.getBoundingClientRect(); if (r?.height && r.bottom > H * S.top + 1) bad.push(`${x} hangs down to ${(r.bottom / H).toFixed(3)}`); }
  if (parts['.hints'] && parts['.hints'].right > H * S.side + 1) bad.push(`hints reach ${(parts['.hints'].right / H).toFixed(3)} heights in from the left`); if (parts['.subpad'] && W - parts['.subpad'].left > H * S.side + 1) bad.push(`submission display reaches ${((W - parts['.subpad'].left) / H).toFixed(3)} heights in from the right`);
  const keys = Object.keys(parts); for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (hit(parts[keys[i]], parts[keys[j]])) { if (keys[i].startsWith('.bug') && [...document.querySelectorAll('.figure, .info, .mid')].every((e) => !hit(e.getBoundingClientRect(), parts[keys[j]]))) continue; bad.push(`${name(keys[i])} lies on ${name(keys[j])}`); }
  for (const e of document.querySelectorAll('.man .info, .hint, .subpad, .third.on, .breakpanel, .breakpanel td, .results .stats, .cards')) if (seen(e) && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3)) bad.push(`words cut off in ${e.className || e.tagName}`);
  return bad;
}, S);
const checkFight = async (name) => { const t0 = Date.now(); for (const [w, h] of SIZES) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); const bad = await graphics(SAFE); if (bad.length) errors.push(`${name} at ${w}x${h}: ${[...new Set(bad)].join('; ')}`); await shot(`fight-${name}-${w}x${h}`); } await p.setViewportSize({ width: 1280, height: 720 }); console.log(`${name} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); };
/** Runs on until `when(state)`, then stops the clock there. */
const until = (when) => p.evaluate(([w]) => new Promise((ok) => { const f = new Function('s', `return ${w}`), c = window.headkicked; c.paused = false; const go = () => { const s = c.view().curr; if (f(s)) { c.paused = true; ok(true); } else if (document.querySelector('.results')) ok(false); else requestAnimationFrame(go); }; go(); }), [when]);
const worn = () => p.evaluate(() => { const s = window.headkicked.view().curr; s.fighters.forEach((f, i) => { Object.assign(f.body, { head: 0.5 + 0.4 * i, body: 0.4, leftLeg: 0.7, rightArm: 0.3 }); f.swelling[i] = 0.8; f.cuts[1 - i] = 0.6; f.staminaMax = 0.5; f.stamina = 0.2 + 0.2 * i; }); });
try {
  if (args.only !== 'fight') {
    await p.goto(`${base}/?res=0.05&drawms=60000`); await p.waitForTimeout(1200); await check('title');
    for (const [name, text] of [['settings', 'Settings'], ['controls', 'Controls'], ['code', 'Enter a code'], ['lessons', 'Learn to fight']]) { await button(text).click(); await check(name); await button('Back').click(); }
    await button('Play a friend').click(); await p.waitForSelector('.roomcode'); await check('friend'); await button('Leave room').click();
    await button('Choose fighters').click(); await p.getByRole('button', { name: 'Heavyweight', exact: true }).click(); await p.getByRole('button', { name: 'Computer', exact: true }).click(); await p.getByRole('button', { name: /Rawhiti/ }).click(); await check('select'); await button('Back').click();
    // The list and the workshop: every page of it, nothing off the screen, nothing under something else.
    await button('Make your own fighter').click(); await p.waitForSelector('.stable'); await check('fighters'); await button('Make a new fighter').click(); await p.waitForSelector('.creator');
    for (const t of await p.getByRole('tab').allInnerTexts()) { await p.getByRole('tab', { name: t, exact: true }).click(); await check(`creator-${t.toLowerCase().replace(/ /g, '-')}`); }
  }
  if (args.only !== 'menus') {
    // The longest names there are. The graphics only read the state, so each scene is set by hand and held still.
    await p.setViewportSize({ width: 640, height: 480 }); await p.goto(`${base}/?cpu=6,4&auto&level=2&secs=120&rounds=3&speed=6&seed=5&res=0.05&drawms=60000`); await p.waitForFunction(() => window.headkicked && document.querySelector('.hud'), null, { timeout: 120000 });
    await p.evaluate(() => { const o = window.headkicked.opts, N = { b: 0, mx: 0, mz: 0 }; for (const k of ['self', 'opponent']) { const f = o[k]; o[k] = (s) => (s.phase === 1 ? f(s) : N); } });
    await until('s.phase === 1 && !s.grapple.pos && s.tick > 60'); await worn(); await p.waitForTimeout(900); await checkFight('standing');
    await p.evaluate(() => { const s = window.headkicked.view().curr, g = s.grapple; g.pos = 21; g.top = 1; g.move = 0; s.fighters.forEach((f) => { f.mode = 1; }); Object.assign(g.sub, { id: 1, attacker: 1, stage: 3, t: 60, tightness: 0.8, defense: 0.4, danger: 0.5, ax: 0.8, ay: -0.7, dx: 0.7, dy: -0.6 }); }); await p.waitForTimeout(900); await checkFight('submission');
    await p.evaluate(() => { const g = window.headkicked.view().curr.grapple; Object.assign(g.sub, { id: 0, attacker: -1, stage: 0 }); g.stall = 1e5; }); await p.waitForTimeout(900); await checkFight('stalling');
    await p.evaluate(() => { const s = window.headkicked.view().curr; s.clock = 1; }); if (await until('s.phase === 2 && s.phaseT > 150')) await checkFight('break'); else errors.push('no break seen');
    await p.evaluate(() => { const s = window.headkicked.view().curr; s.phase = 4; s.phaseT = 0; s.round = 3; s.finish = 8; s.winner = 0; for (let j = 0; j < 3; j++) for (let r = 0; r < 3; r++) { s.scoreA[j * 5 + r] = r === j ? 9 : 10; s.scoreB[j * 5 + r] = r === j ? 10 : 9; } }); await until('s.phaseT > 300'); await checkFight('cards'); await until('s.phaseT > 400'); await checkFight('verdict');
    await p.evaluate(() => { window.headkicked.paused = false; }); await p.waitForSelector('.results', { timeout: 60000 }); for (const [w, h] of SIZES) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400); const bad = [...(await hidden()), ...(await graphics(SAFE))]; if (bad.length) errors.push(`results at ${w}x${h}: ${[...new Set(bad)].join('; ')}`); await shot(`results-${w}x${h}`); }
  }
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 600)}`); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
