/**
 * Do the special strikes of the combo book land? Every combination typed at a man who stands there, his distance held until the special starts.
 *   npx tsx tools/probe/specials.ts [--n 12] [--guard]     % that land (clean or partly), then what a clean one does to a fresh head or body
 */
import { createMatch, stepMatch } from '../../src/sim'; import { COMBO_BOOK, STRIKES } from '../../src/sim/combat'; import { Btn } from '../../src/shared/input'; import { HitResult, MatchPhase, StrikeId as S } from '../../src/shared/ids'; import { ROSTER, fightersIn } from '../../src/data/roster'; import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
const a = process.argv.slice(2), N = +(a[a.indexOf('--n') + 1] && a.includes('--n') ? a[a.indexOf('--n') + 1] : 12), D = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3], keyOf = (id: number): number => { const e = STRIKE_MAP.find((x) => (x.strike === id || x.close === id || x.far === id) && !(x.mods & Btn.Burst))!; return e.button | e.mods; };
const why: Record<number, number> = {};
console.log('combination'.padEnd(24) + D.map((d) => `${d.toFixed(1)} m`.padStart(7)).join('') + '   got there   damage of the clean ones');
for (const b of COMBO_BOOK) if (b.ends !== undefined) {
  const row: string[] = []; let came = 0, all = 0, hurt = 0, clean = 0;
  for (const d of D) { let hit = 0, n = 0; for (let k = 0; k < N; k++) {
    const w = k % 5, l = fightersIn(w), x = l[k % l.length], y = l[(k + 1) % l.length], s = createMatch({ seed: k * 97 + 5, weightClass: w, fighters: [x, y], rounds: 3, roundSeconds: 300 }); s.phase = MatchPhase.Fighting; const [p, v] = s.fighters; p.mode = v.mode = 0; p.x = v.x = 0; p.z = -d / 2; v.z = d / 2; p.yaw = 0; v.yaw = Math.PI; let i = 0, held = 0, rest = 0, thrown = 0, over = false; all++;
    for (let t = 0; t < 400 && !over; t++) {
      if (p.action.strike !== b.ends) { const far = i <= 1 && [S.LeadElbow].includes(b.steps[0]) ? 0.7 : thrown < b.steps.length - 1 && thrown >= 0 ? Math.min(d, STRIKES[b.steps[Math.min(thrown, b.steps.length - 1)]].maxRange - 0.1) : d; v.x = p.x; v.z = p.z + (thrown >= b.steps.length - 1 ? d : far); v.kx = v.kz = 0; v.vx = v.vz = 0; Object.assign(v.body, { stun: 0, stunTicks: 0, trauma: 0, body: 0, head: 0 }); v.crumpleT = 0; v.mode = 0; p.stamina = 1; }
      if (rest > 0) rest--; if (!held && !rest && i < b.steps.length && i <= thrown) held = 3; const b0 = v.body.head + v.body.body;
      stepMatch(s, [{ b: held ? keyOf(b.steps[i]) : 0, mx: 0, mz: 0 }, { b: a.includes('--guard') ? Btn.Guard : 0, mx: 0, mz: 0 }], (e) => { if (e.type === 'strike' && e.who === 0) { thrown++; if (e.strike === b.ends) { came++; n++; } } if (e.type === 'contact' && e.who === 0 && e.strike === b.ends) { if (e.result === HitResult.Clean || e.result === HitResult.Partial) hit++; if (e.result === HitResult.Clean) clean++; else if (a.includes('--why')) why[e.result] = (why[e.result] ?? 0) + 1; over = true; } });
      if (over) hurt += v.body.head + v.body.body - b0; if (held && --held === 0) { i++; rest = 2; } if (p.action.kind === 0 && thrown >= b.steps.length) over = true;
    }
  } row.push(n ? `${Math.round((100 * hit) / n)}%`.padStart(7) : '      -'); }
  console.log(`${b.name} (${S[b.ends]})`.padEnd(42).slice(0, 42) + row.join('') + `${Math.round((100 * came) / all)}%`.padStart(9) + (clean ? (hurt / clean).toFixed(3).padStart(10) : ''));
}
if (a.includes('--why')) console.log(why);
