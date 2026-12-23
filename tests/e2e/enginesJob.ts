/** The same fights in whatever runs this: bodies up to the most unequal the creator allows, the computer and a fuzzer. For engines.mjs. */
import { DRAFT, putFighter } from '../../src/data/registry';
import { encodeCustom, decodeCustom, type CustomSpec } from '../../src/shared/custom';
import { buildDef } from '../../src/shared/customBuild';
import { MatchPhase } from '../../src/shared/ids';
import { hashState } from '../../src/shared/stateCodec';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { simFingerprint } from '../../src/net/authority';
import { giant, small } from '../../tools/probe/bodies';
import { fuzzer } from '../integration/net/bots';
export function hashes(): string[] {
  const out = [`fingerprint ${simFingerprint()}`];
  for (let c = 0; c < 5; c++) for (let k = 0; k < 2; k++) {
    [giant(c as 0), small(c as 0)].forEach((s, i) => putFighter(DRAFT + 1 + i, buildDef(decodeCustom(encodeCustom(s)) as CustomSpec)));
    const s = createMatch({ seed: 40 + c * 10 + k, weightClass: c as 0, fighters: k ? [DRAFT + 1, DRAFT + 2] : [DRAFT + 2, DRAFT + 1], rounds: 3, roundSeconds: 60, intro: k === 1 }), a = createCpu(0, 2, c), b = k ? createCpu(1, 3, c) : fuzzer(c + 1); let n = 0, h = 0;
    while (s.phase !== MatchPhase.Over && n++ < 30000) { stepMatch(s, [a.think(s), typeof b === 'function' ? b() : b.think(s)]); if (n % 300 === 0) h = (Math.imul(h, 31) + hashState(s)) >>> 0; }
    out.push(`class ${c}, ${k ? 'two computers' : 'a fuzzer'}: ${n} ticks ${h}`);
  }
  return out;
}
