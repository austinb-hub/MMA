/**
 * All six lessons, start to finish, by someone who only does what the screen says: it reads the key caps in the lesson
 * box and, on the canvas, the pad, and presses real keys. The one thing it
 * takes from the simulation is what a person would see: how far away he is and whether a strike is on its way.
 *   --only=clinch,subs  --limit=60 (seconds a step may take)  --out=DIR
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/lessons', errors = [], limit = Number(args.limit ?? 60) * 1000;
mkdirSync(out, { recursive: true });
const TITLES = { striking: 'Hands and feet', defence: 'Not getting hit', clinch: 'The clinch', takedowns: 'Takedowns', ground: 'On the floor', subs: 'Submissions' };
const CODE = { ';': 'Semicolon', Space: 'Space', Shift: 'ShiftLeft' }, code = (l) => CODE[l] ?? `Key${l}`;
const b = await launch(), p = await openPage(b, 'lessons', errors, { width: 900, height: 540 });
const look = () => p.evaluate(() => {
  const s = window.headkicked.view().curr, [me, him] = s.fighters, a = him.action, box = document.querySelector('.lesson'), pad = document.querySelector('.groundpad'), txt = (e) => e?.textContent ?? '';
  return {
    step: Number(/Step (\d+)/.exec(txt(box?.querySelector('.num')))?.[1] ?? 0), done: /: done$|^That is all six/.test(txt(box?.querySelector('h2'))), good: /^Good/.test(txt(box?.querySelectorAll('p')[0])),
    fix: txt(box?.querySelector('.wrong')), groups: [...(box?.querySelectorAll('.lkeys .keys') ?? [])].map((g) => [...g.querySelectorAll('kbd')].map(txt)), say: txt(box?.querySelectorAll('p')[0]),
    far: s.grapple.pos === 0 ? Math.hypot(me.x - him.x, me.z - him.z) : 0, coming: (a.strike !== 0 && a.t >= (/kicking your lead leg/.test(txt(box?.querySelectorAll('p')[0])) ? 9 : 3) /* a shin lifted 0.05 s after he starts is down again when the kick lands; nobody is that quick */ && a.t < a.startup + 3) || (a.kind === 9 && a.t < 12),
pad: pad && !pad.hidden ? { x: parseFloat(pad.querySelector('.dot').style.left) / 41 - 50 / 41, z: parseFloat(pad.querySelector('.dot').style.top) / 41 - 50 / 41, hold: pad.classList.contains('inhold'), his: pad.classList.contains('his'), cells: [...pad.querySelectorAll('.go:not(.none)')].map((e) => ({ at: e.classList[1], state: e.classList[2], key: txt(e.querySelector('kbd')) })) } : null,
  };
});
const held = new Set();
const hold = async (want) => { for (const c of [...held]) if (!want.includes(c)) { held.delete(c); await p.keyboard.up(c); } for (const c of want) if (!held.has(c)) { held.add(c); await p.keyboard.down(c); } };
/** Presses these together, then lets go of all but `keep`. */
const chord = async (labels, ms, keep = []) => { await hold(labels.map(code)); await p.waitForTimeout(ms); await hold(keep.map(code)); };
/** On the canvas he reads the pad: which move is lit, where the dot is, and what the lesson wants to be pressed. */
const KEYS = 'WASD', to = (x, z) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 'D' : 'A') : z > 0 ? 'S' : 'W'), toward = { D: (p) => p.x, A: (p) => -p.x, S: (p) => p.z, W: (p) => -p.z };
let turn = 0;
async function onFloor(s) {
  const p1 = s.pad, all = s.groups, dir = (g) => g.find((k) => KEYS.includes(k)), btn = (g) => g.find((k) => !KEYS.includes(k)), wait = (n) => p.waitForTimeout(n);
  if (/You have his back/.test(s.say)) { const g = all[0]; await hold([code(dir(g))]); await wait(350); await hold(g.map(code)); await wait(120); await hold([]); return void await wait(500); }
  if (/caught while the dot is in the middle|He pushes for the edge/.test(s.say)) { const r = Math.hypot(p1.x, p1.z); await hold([...(r > 0.16 ? [code(to(-p1.x, -p1.z))] : []), ...(r < 0.4 ? [code(btn(all.at(-1)))] : [])]); return void await wait(40); }
  if (/Now it is you/.test(s.say)) { const r = Math.hypot(p1.x, p1.z); if (r > 0.62) { await p.keyboard.press(code(btn(all.at(-1))), { delay: 60 }); } if (r > 0.25) await hold([code(to(p1.x, p1.z))]); else { turn++; await hold([code('DWAS'[(turn >> 2) % 4])]); } return void await wait(60); }
  if (/until he gives up/.test(s.say)) { const c = p1.cells.find((q) => q.state === 'stop'); await hold(c ? [code(c.key)] : []); return void await wait(40); }
  if (/Or go with it/.test(s.say)) { const c = p1.cells.find((q) => q.key === dir(all[0])); if (p1.his && c?.state === 'open') { await hold(all[0].map(code)); await wait(120); await hold([]); await wait(300); } else await hold(p1.his ? [code(dir(all[0]))] : []); return void await wait(40); }
  for (const g of all) { const d = dir(g), b1 = btn(g); if (d) { await hold([code(d)]); await wait(b1 ? 380 : 700); } if (b1) { await hold(g.map(code)); await wait(120); } }
  if (all.every((g) => !btn(g))) return; await hold([]); await wait(all.length > 1 && all.every(btn) ? 60 : 500);
}
const reactive = /arrives|Slip to the side|kicking your lead leg|When he shoots|Duck under|to the body now/;
async function play(id) {
  const t0 = Date.now(); let step = 0, since = Date.now(), beat = 0; const times = [];
  for (;;) {
    const s = await look();
    if (s.done) { times.push(((Date.now() - since) / 1000).toFixed(0)); break; }
    if (s.step !== step) { if (step) times.push(((Date.now() - since) / 1000).toFixed(0)); step = s.step; since = Date.now(); beat = 0; }
    if (Date.now() - since > limit) { errors.push(`${TITLES[id]}, step ${step} not done in ${limit / 1000} s: "${s.say}"`); await p.screenshot({ path: `${out}/${id}-stuck-${step}.png`, timeout: 60000 }).catch(() => {}); await hold([]); return times; }
    if (s.good) { await hold([]); await p.waitForTimeout(80); continue; }
    if (s.pad && (id === 'ground' || id === 'subs')) { await onFloor(s); continue; }
    const g = s.groups[beat % Math.max(1, s.groups.length)] ?? [];
    if (reactive.test(s.say)) {
      if (s.far > 1.2) { await hold(['KeyD']); await p.waitForTimeout(60); continue; }
      if (!s.coming) { await hold([]); await p.waitForTimeout(12); continue; }
      for (const k of s.groups) await chord(k, 190);
      continue;
    }
    if (/Too close/.test(s.fix) && s.far < 1.15) { await chord(['A'], 250); continue; }
    // Told to hold something: hold it.
    if (/hold guard and forward/.test(s.say)) { await chord(g, 2500); continue; }
    // Punching range is the player's job when the step is about something else.
    if (s.far > (/front kick/.test(s.say) ? 1.6 : 1.15) && !g.includes('D')) { await hold(['KeyD']); await p.waitForTimeout(70); continue; }
    beat++; await chord(g, 90 + 60 * (beat % 7), /Keep the direction held/.test(s.fix) ? g.filter((k) => 'WASD'.includes(k)) : []); await p.waitForTimeout(40 + 45 * (beat % 5));
  }
  await hold([]);
  if (!(await p.evaluate((l) => JSON.parse(localStorage.getItem('headkicked.lessons.v1') ?? '[]').includes(l), id))) errors.push(`${TITLES[id]} finished but was not marked done`);
  console.log(`pass  ${TITLES[id]}: ${times.length} steps in ${((Date.now() - t0) / 1000).toFixed(0)} s (${times.join(' ')})`);
  return times;
}
try {
  for (const id of (args.only ?? Object.keys(TITLES).join()).split(',')) {
    await p.goto(`${base}/?res=0.3&drawms=2500`); await p.getByRole('button', { name: 'Learn to fight' }).click(); await p.getByRole('button', { name: TITLES[id] }).click();
    await p.waitForSelector('.lesson .lkeys', { timeout: 90000 }); await p.waitForFunction(() => window.headkicked); await play(id); await p.screenshot({ path: `${out}/${id}.png`, timeout: 60000 }).catch(() => {});
  }
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 700)}`); }
await b.close(); console.log(errors.length ? errors.join('\n') : 'ok'); process.exit(errors.length ? 1 : 0);
