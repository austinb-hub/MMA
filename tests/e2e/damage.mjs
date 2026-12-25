/**
 * The same damage on both screens. One page watches a bloody fight and is shown every mark as it comes; another joins
 * at the end with nothing but the state and the night's record. The marks on both men must be the same.
 * A rematch starts clean, and with blood switched off there are bruises and no blood.
 * usage: tools/browser-lock.sh node tests/e2e/damage.mjs
 */
import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'damage-')), plan = join(dir, 'plan.mjs'), out = join(dir, 'out.json');
writeFileSync(plan, `import { writeFileSync } from 'node:fs';
export default async (shot, lab) => { const r = {}, both = async () => [await lab('marks', 0), await lab('marks', 1)], pair = [5, 7], start = async () => { await lab('match', pair, 'low', { seed: 101 }); await lab('run', [[2, '', 0, 0, '', 0, 0]], true); };
  await start(); r.fresh = await both(); for (let k = 0; k < 23; k++) { await lab('age', 1777 + 13 * k); await lab('tick', 1 / 60, true); } r.watched = await both(); const left = await lab('leave'); r.bytes = left.night.length; r.tick = left.state.tick;
  await start(); r.rematch = await both(); await lab('join', left); await lab('tick', 1 / 60, true); r.joined = await both(); await lab('blood', 0); await lab('tick', 1 / 60, true); r.dry = await both();
  writeFileSync(${JSON.stringify(out)}, JSON.stringify(r)); };`);
const r = spawnSync(process.execPath, ['tools/assets/shot.mjs', plan, '--w', '320', '--h', '180'], { encoding: 'utf8', timeout: 900000 }); if (r.status !== 0) { console.log(r.stdout, r.stderr); process.exit(1); }
const q = JSON.parse(readFileSync(out, 'utf8')), bad = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b), some = (l, ...k) => l.filter((w) => k.includes(w.kind)).length;
for (const i of [0, 1]) {
  if (!same(q.watched[i], q.joined[i])) bad.push(`man ${i}: who watched and who joined see different damage`); if (same(q.watched[i], q.fresh[i])) bad.push(`man ${i}: a whole fight left no mark`); if (!same(q.fresh[i], q.rematch[i])) bad.push(`man ${i}: a rematch does not start clean`);
  if (some(q.dry[i], 'cut', 'stain')) bad.push(`man ${i}: blood is off and still ${some(q.dry[i], 'cut', 'stain')} cuts or stains`); if (some(q.watched[i], 'bruise') && !some(q.dry[i], 'bruise')) bad.push(`man ${i}: bruises went with the blood`);
}
if (!some([...q.watched[0], ...q.watched[1]], 'cut')) bad.push('nobody bled in a fight chosen for its blood');
console.log(`damage: tick ${q.tick}, night ${q.bytes} bytes; marks ${q.watched.map((m) => m.map((w) => w.kind).join(' ')).join(' | ')}`); if (bad.length) { console.log(bad.join('\n')); process.exit(1); } console.log('ok');
