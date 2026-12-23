import { describe, expect, it } from 'vitest';
import { CLASS_ORDER, LEAN, LIMIT, MAX_CODE, RANGE, classOf, cleanText, decodeCustom, encodeCustom, fatRange, freshSpec, isFoul, leftOut, muscleOf, seal, weightRange, type CustomSpec, type Field } from '../../src/shared/custom';
import { SKILLS, STYLES, bodyEffects, budgetOf, buildDef, checkCustom, costOf, readCustom, skillsOf, spendFor, spentOf } from '../../src/shared/customBuild';
import { EIGHT, PROS, ROSTER, WEIGHT_CLASSES, fightersIn } from '../../src/data/roster';
import { OWN_FROM, OWN_MAX, ROOM_FROM, freeSlot, slotsInUse, takeSlot } from '../../src/data/registry';
import { presetOf } from '../../src/data/presets';
import { STABLE_KEY, Stable } from '../../src/app/stable';
import { WeightClass } from '../../src/shared/ids';

const fields = Object.keys(RANGE) as Field[];
let r = 7; const rnd = (): number => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return (r >>> 8) / 0x1000000; };
/** Somebody who is allowed: points spent by his style. */
const legal = (o: Partial<CustomSpec> = {}): CustomSpec => { const s = { ...freshSpec(), ...o }; return { ...s, ...spendFor(s) }; };
const code = (o: Partial<CustomSpec>): string => encodeCustom({ ...legal(), ...o });

describe('codes', () => {
  it('a fighter comes out of his code as he went in', () => {
    for (let k = 0; k < 300; k++) {
      const s = freshSpec(); for (const f of fields) { const [a, b] = RANGE[f]; s[f] = k === 0 ? a : k === 1 ? b : a + Math.floor(rnd() * (b - a + 1)); }
      Object.assign(s, { first: 'Žygimantas', last: 'O’Brien-Åsa', nick: 'The Long Shadow', from: 'Łódź, Poland' }); const c = encodeCustom(s); expect(c.length).toBeLessThan(MAX_CODE); expect(/^[A-Za-z0-9_-]+$/.test(c)).toBe(true); expect(decodeCustom(c)).toEqual(s); expect(decodeCustom(`  ${c}\n`)).toEqual(s);
    }
  });
  it('anything else is refused with a reason, and never throws', () => {
    const c = encodeCustom(legal());
    for (const x of [undefined, null, 5, {}, [], '', 'HK', 'HK!!', 'hello', '<img src=x onerror=alert(1)>', 'x'.repeat(5000), `HK${'A'.repeat(600)}`]) expect(typeof decodeCustom(x), String(x).slice(0, 20)).toBe('string');
    let refused = 0; for (let i = 2; i < c.length; i++) { const t = c.slice(0, i) + (c[i] === 'A' ? 'B' : 'A') + c.slice(i + 1), d = decodeCustom(t); if (typeof d === 'string') refused++; }
    expect(refused).toBeGreaterThan(c.length - 6); // the last letter carries spare bits
    for (let i = 0; i < c.length; i += 7) expect(typeof decodeCustom(c.slice(0, i))).toBe('string');
    expect(decodeCustom(seal([9, 1, 2, 3, 4]))).toBe('newer');
  });
  it('a value outside its range cannot be written into a code that is accepted', () => {
    // straight into the bytes, checksum and all: what somebody with the source would do
    for (const f of ['age', 'handSpeed', 'ape', 'hair'] as Field[]) { const s = legal(); s[f] = RANGE[f][1] + 1; expect(decodeCustom(encodeCustom(s)), f).toBe('out-of-range'); }
    const s = legal(); s.last = '<b>x</b>'; expect(decodeCustom(encodeCustom(s))).toBe('bad-name'); s.last = 'x'.repeat(40); expect(decodeCustom(encodeCustom(s))).toBe('bad-name');
  });
});

describe('the fighters of the game are fighters of the creator', () => {
  for (let i = 0; i < PROS; i++) it(`${ROSTER[i].first} ${ROSTER[i].last}`, () => {
    const s = presetOf(i), f = ROSTER[i]; for (const k of fields) { expect(s[k], k).toBeGreaterThanOrEqual(RANGE[k][0]); expect(s[k], k).toBeLessThanOrEqual(RANGE[k][1]); }
    expect(checkCustom(s, f.weightClass)).toBeNull(); expect(decodeCustom(encodeCustom(s))).toEqual(s);
    // built from his numbers he is the same man in a fight, to the last digit
    const d = readCustom(encodeCustom(s), f.weightClass); if (typeof d === 'string') throw new Error(d);
    expect(d.attr).toEqual(f.attr); expect(d.style).toEqual(f.style); expect(d.stance).toBe(f.stance); expect(d.weightClass).toBe(f.weightClass);
    for (const k of ['heightM', 'reachM', 'massKg', 'legM'] as const) expect(d.physique[k], k).toBe(f.physique[k]);
    expect([d.first, d.last, d.nickname, d.from]).toEqual([f.first, f.last, f.nickname, f.from]); expect([d.look.hair, d.look.beard, d.look.shorts.cut, d.look.shorts.main]).toEqual([f.look.hair, f.look.beard, f.look.shorts.cut, f.look.shorts.main]);
  });
});

describe('who is allowed', () => {
  it('the man a new player starts with, in every class and every style', () => {
    for (const [w, h, f] of [[703, 178, 10], [771, 180, 11], [839, 184, 12], [930, 187, 13], [1100, 190, 16]]) STYLES.forEach((_, arch) => { const s = legal({ weight: w, height: h, fat: f, arch }); expect(checkCustom(s)).toBeNull(); const left = budgetOf(s) - spentOf(s); expect(left).toBeGreaterThanOrEqual(0); expect(left, STYLES[arch].name).toBeLessThan(12); });
  });
  it('says what is wrong', () => {
    const at = (o: Partial<CustomSpec>, room?: WeightClass): unknown => { const d = readCustom(code(o), room); return typeof d === 'string' ? d : null; };
    expect(at({})).toBeNull(); expect(at({ height: 200, weight: 580 })).toBe('wrong-weight'); expect(at({ height: 165, weight: 1200 })).toBe('wrong-weight'); expect(at({ fat: 34 })).toBe('impossible-body'); expect(at({ last: '' })).toBe('no-name'); expect(at({ last: ' Smith' })).toBe('bad-name');
    expect(at(Object.fromEntries(SKILLS.map((k) => [k, 90])))).toBe('over-budget'); expect(at({ euro: 0, afro: 0, asia: 0 })).toBe('out-of-range');
    expect(at({}, WeightClass.Lightweight)).toBeNull(); for (const w of CLASS_ORDER.slice(1)) expect(at({}, w)).toBe('wrong-class');
    expect(checkCustom({ ...legal(), age: 27.5 })).toBe('out-of-range'); expect(checkCustom({ ...legal(), age: NaN })).toBe('out-of-range');
  });
  it('names: letters only, no slurs, and ordinary names stay possible', () => {
    expect(cleanText('<script>Bob</script>\u202e7', 'first')).toBe('scriptBobscrip'); expect(cleanText('Jürgen  O’Neil', 'first')).toBe('Jürgen O’Neil');
    // a letter the typeface lacks keeps its plain form, and what is left out altogether can be named
    for (const [a, b] of [['Nguyễn Văn', 'Nguyen Văn'], ['Ștefăniță', 'Stefănită'], ['Łódź', 'Łódź'], ['Дмитрий', ''], ['李 Bruce 7', ' Bruce ']]) expect(cleanText(a, 'nick')).toBe(b);
    expect(leftOut('李 Nguyễn 77')).toBe('李7'); expect(leftOut('O’Neil Jr.')).toBe('');
    expect(isFoul('Adolf', atob('aGl0bGVy'))).toBe(true); expect(isFoul('N i g', 'ger')).toBe(true); expect(isFoul('Níg', 'gér')).toBe(true); expect(isFoul('The', atob('ZmFncw=='))).toBe(true);
    for (const n of ['Kikerov', 'Pakistani', 'Dickson', 'Cockburn', 'Scunthorpe', 'Raccoon', 'Japp', 'Nazir', 'Drapeau', 'Assan', 'Hancock', 'Spicer', 'Tycoon']) expect(isFoul('Ben', n), n).toBe(false);
  });
});

describe('body and skills', () => {
  it('every step up costs at least as much as the one before', () => { for (const k of SKILLS) for (let v = 31; v < 98; v++) expect(costOf(k, v + 1) - costOf(k, v) + 1, `${k} ${v}`).toBeGreaterThanOrEqual(costOf(k, v) - costOf(k, v - 1)); });
  it('at every height and weight there is a possible body, and its muscle stays in range', () => {
    for (let h = RANGE.height[0]; h <= RANGE.height[1]; h++) { const [a, b] = weightRange(h); expect(a).toBeLessThan(b); for (let kg = a; kg <= b; kg += 3) { const [lo, hi] = fatRange(h, kg); for (const fat of [lo, hi]) { const m = muscleOf({ height: h, weight: kg, fat }); expect(m, `${h} cm ${kg / 10} kg ${fat}%`).toBeGreaterThan(-0.05); expect(m).toBeLessThan(1.02); } } }
    expect(weightRange(200)[0]).toBeGreaterThan(700); expect(weightRange(165)[1]).toBeLessThan(900); expect(LEAN[0]).toBeLessThan(LEAN[1]);
  });
  it('a body gives in one place and takes in another', () => {
    for (const o of [{ ape: 14 }, { height: 189, fat: 8 }, { height: 164, fat: 12 }, { fat: 20 }, { weight: 1202, height: 185, fat: 25 }, { weight: 640 }]) { const e = Object.values(bodyEffects({ ...freshSpec(), ...o })); expect(Math.max(...e), JSON.stringify(o)).toBeGreaterThan(0); expect(Math.min(...e)).toBeLessThan(0); }
    for (const v of Object.values(skillsOf({ ...legal(), ape: 14 }))) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeLessThanOrEqual(99); }
  });
  it('the def is whole and the same however often it is built', () => {
    const c = code({ arch: 3, first: 'A', last: 'B' }), a = readCustom(c), b = buildDef(decodeCustom(c) as CustomSpec); expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const like = ROSTER[0] as unknown as Record<string, object>, mine = b as unknown as Record<string, object>; for (const k of Object.keys(like)) { expect(mine[k], k).toBeDefined(); if (typeof like[k] === 'object' && !Array.isArray(like[k])) for (const q of Object.keys(like[k])) expect((mine[k] as Record<string, unknown>)[q], `${k}.${q}`).toBeDefined(); }
  });
});

describe('weight classes', () => {
  it('five, each with four men who make the weight, and constants that rise or fall with it', () => {
    expect(WEIGHT_CLASSES.map((w) => w.id)).toEqual(WEIGHT_CLASSES.map((_, i) => i)); expect(CLASS_ORDER.length).toBe(WEIGHT_CLASSES.length); let last = 0;
    for (const w of CLASS_ORDER) { expect(LIMIT[w]).toBeGreaterThan(last); last = LIMIT[w]; const men = fightersIn(w); expect(men.length).toBe(4); for (const i of men) expect(Math.round(ROSTER[i].physique.massKg * 10)).toBeLessThanOrEqual(LIMIT[w]); }
    for (const k of ['moveSpeed', 'accel', 'strikeTime', 'power', 'staminaCost', 'grappleTime', 'scramble', 'getUp', 'chin', 'trunk', 'legs', 'shove', 'turn', 'weight'] as const) { const v = CLASS_ORDER.map((w) => WEIGHT_CLASSES[w][k]), up = Math.sign(v[4] - v[0]); for (let i = 1; i < 5; i++) expect(Math.sign(v[i] - v[i - 1]) * up, `${k} ${v}`).toBeGreaterThan(0); }
    expect(classOf({ weight: 703 })).toBe(WeightClass.Lightweight); expect(classOf({ weight: 704 })).toBe(WeightClass.Welterweight); expect(classOf({ weight: 1202 })).toBe(WeightClass.Heavyweight);
  });
});

describe('numbers in ROSTER', () => {
  it('each room gets its own, the fighters of the game never move, and they are given back', () => {
    const d = buildDef(legal()), a = takeSlot(d), b = takeSlot(d); expect(a).toBeGreaterThanOrEqual(ROOM_FROM); expect(b).not.toBe(a); expect(ROSTER[a]).toBe(d); expect(fightersIn(0)).toEqual([0, 1, 2, 3]); expect([EIGHT, PROS]).toEqual([8, 20]);
    freeSlot(a); expect(ROSTER[a]).toBeUndefined(); expect(ROSTER[b]).toBe(d); freeSlot(b); freeSlot(b); freeSlot(3); expect(slotsInUse()).toBe(0); expect(ROSTER[3].last).toBe('Valadão');
  });
});

describe('saved fighters', () => {
  const box = (v?: string): Storage & { v?: string } => { const o = { v, getItem: (k: string) => (k === STABLE_KEY ? (o.v ?? null) : null), setItem: (_k: string, x: string) => { o.v = x; } }; return o as unknown as Storage & { v?: string }; };
  it('save, change, copy, delete, and all of it is there after a reload', () => {
    const b = box(), s = new Stable(b), a = s.save(legal({ last: 'Alpha' }))!, c = s.save(legal({ last: 'Bravo' }))!; expect([a.index, c.index]).toEqual([OWN_FROM, OWN_FROM + 1]); expect(ROSTER[a.index].last).toBe('Alpha');
    s.save({ ...a.spec, last: 'Anders' }, a.n); const d = s.copy(c.n)!; expect(d.spec.last).toBe('Bravo II'); expect(s.copy(c.n)!.spec.last).toBe('Bravo III'); s.remove(c.n); expect(ROSTER[c.index]).toBeUndefined();
    const again = new Stable(b); expect(again.list.map((m) => [m.n, m.spec.last])).toEqual([[0, 'Anders'], [2, 'Bravo II'], [3, 'Bravo III']]); expect(again.byCode(d.code)?.n).toBe(2);
    expect(again.save(legal({ last: 'Carl' }))!.n).toBe(1);
  });
  it('rubbish, an older layout and fighters from a newer version do no harm', () => {
    const good = encodeCustom(legal({ last: 'Old' })), future = seal([9, 1, 2, 3, 4, 5]); expect(decodeCustom(future)).toBe('newer');
    for (const v of ['', '{', '5', 'null', '{"v":1}', '{"list":7}', '[null,3,{}]']) expect(new Stable(box(v)).list).toEqual([]);
    const b = box(JSON.stringify([good, future])), s = new Stable(b); expect(s.list.map((m) => m.spec.last)).toEqual(['Old']);
    s.save(legal({ last: 'Next' })); expect(b.v).toContain(future); expect(new Stable(b).list.map((m) => m.spec.last)).toEqual(['Old', 'Next']);
    const n = box(JSON.stringify({ v: 9, extra: 1, list: [{ n: 4, c: good, seen: 12 }] })), t = new Stable(n); expect(t.list[0].n).toBe(4); t.save(legal()); expect(n.v).toContain('"seen":12');
  });
  it('works without a store and stops when full', () => {
    const none = new Stable(null); expect(none.save(legal({ last: 'Ghost' }))!.spec.last).toBe('Ghost'); expect(none.list.length).toBe(1); none.save(legal({ last: 'Two' })); expect(none.list.length).toBe(2);
    const s = new Stable({ getItem: () => null, setItem: () => { throw new Error('full'); } }); expect(s.save(legal())).not.toBeNull(); expect(s.saved).toBe(false); s.save(legal()); expect(s.list.length).toBe(2);
    const b = box(), f = new Stable(b); for (let i = 0; i < OWN_MAX; i++) expect(f.save(legal())).not.toBeNull(); expect(f.full).toBe(true); expect(f.save(legal())).toBeNull();
  });
});
