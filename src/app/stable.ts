/**
 * The fighters saved in this browser. Each is kept as his code, the same one that can be sent to a friend, under a number
 * that stays his until he is deleted. What this version cannot read (a fighter from a newer one, in a tab that was left
 * open) is kept as it is and written back untouched.
 */
import { DRAFT, OWN_FROM, OWN_MAX, dropFighter, putFighter } from '../data/registry';
import { CUSTOM_TEXT, cleanText, decodeCustom, encodeCustom, type CustomSpec } from '../shared/custom';
import { budgetOf, buildDef, checkCustom, spentOf } from '../shared/customBuild';
import type { FighterDef } from '../shared/fighter';

export const STABLE_KEY = 'headkicked.fighters';
const FORMAT = 1;
interface Kept { /** his number */ n: number; c: string; /** fights won, lost and drawn in this browser */ r?: [number, number, number] }
export interface Own { n: number; /** where he stands in ROSTER */ index: number; code: string; spec: CustomSpec; def: FighterDef; /** why he cannot fight at all, or null: rules may have changed since he was saved */ wrong: string | null; /** Tells men of the same name apart: '' for the first, then ' (2)', ' (3)'. */ tag: string }

const tally = (r: unknown): [number, number, number] => (Array.isArray(r) && r.length === 3 && r.every((v) => Number.isInteger(v) && v >= 0) ? [r[0], r[1], r[2]] as [number, number, number] : [0, 0, 0]);

export class Stable {
  private kept: Kept[] = []; private men: Own[] = [];
  /** `store` null: nothing can be saved here (private mode); everything works until the page is closed. */
  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem'> | null) { this.read(); }
  get list(): readonly Own[] { return this.men; }
  get full(): boolean { return this.free() < 0; }
  at(index: number): Own | undefined { return this.men.find((m) => m.index === index); }
  byCode(code: string | undefined): Own | undefined { return code === undefined ? undefined : this.men.find((m) => m.code === code); }

  /** Again from the store: another tab may have saved somebody. */
  read(): void {
    let raw: unknown = null; if (this.store) try { raw = JSON.parse(this.store.getItem(STABLE_KEY) ?? 'null'); } catch { /* unreadable: as good as empty */ } else raw = { v: FORMAT, list: this.kept };
    const list = Array.isArray(raw) ? raw : (raw as { list?: unknown } | null)?.list, seen = new Set<number>(); this.kept = [];
    if (Array.isArray(list)) for (const e of list as unknown[]) {
      // A bare code has no number yet and gets the next one that is free.
      const c = typeof e === 'string' ? e : (e as Kept | null)?.c, n = typeof e === 'string' ? -1 : (e as Kept | null)?.n; if (typeof c !== 'string') continue;
      let k = Number.isInteger(n) && n! >= 0 && n! < OWN_MAX && !seen.has(n!) ? n! : -1; if (k < 0) for (k = 0; k < OWN_MAX && seen.has(k); k++); if (k >= OWN_MAX) continue; seen.add(k); this.kept.push({ ...(typeof e === 'object' ? (e as Kept) : {}), n: k, c });
    }
    this.muster();
  }
  private muster(): void {
    for (const m of this.men) dropFighter(m.index); this.men = [];
    const names = new Map<string, number>();
    for (const { n, c, r } of this.kept) {
      const spec = decodeCustom(c); if (typeof spec === 'string') continue; const why = checkCustom(spec), def = { ...buildDef(spec), record: tally(r).join('-') }, index = OWN_FROM + n, name = `${spec.first} ${spec.last}`.toLowerCase(), k = (names.get(name) ?? 0) + 1; names.set(name, k);
      putFighter(index, def); this.men.push({ n, index, code: encodeCustom(spec), spec, def, wrong: why && (why === 'over-budget' ? `He has ${spentOf(spec) - budgetOf(spec)} skill points too many since skills got new prices.` : CUSTOM_TEXT[why]), tag: k > 1 ? ` (${k})` : '' });
    }
  }
  private write(): boolean { this.muster(); if (!this.store) return false; try { this.store.setItem(STABLE_KEY, JSON.stringify({ v: FORMAT, list: this.kept })); return true; } catch { return false; } }
  private free(): number { for (let n = 0; n < OWN_MAX; n++) if (!this.kept.some((k) => k.n === n)) return n; return -1; }

  /** False: the last change will be gone with the page. */ saved = true;
  /** Saves over number `n`, or as somebody new. Returns him, or null when there is no room left. */
  save(spec: CustomSpec, n = -1): Own | null {
    if (this.saved) this.read(); const old = this.kept.find((k) => k.n === n), c = encodeCustom(spec); if (old) old.c = c; else { n = this.free(); if (n < 0) return null; this.kept.push({ n, c }); }
    this.saved = this.write(); return this.men.find((m) => m.n === n) ?? null;
  }
  /** The same man again under a name of his own. */
  copy(n: number): Own | null { const m = this.men.find((x) => x.n === n); if (!m) return null; const names = new Set(this.men.map((x) => x.spec.last)), base = m.spec.last.replace(/ [IVX]+$/, ''); let last = base; for (const r of ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']) { last = `${cleanText(base, 'last').slice(0, 14 - r.length - 1).trim()} ${r}`; if (!names.has(last)) break; } return this.save({ ...m.spec, last }); }
  /** A fight of his is over. `won`: 1, 0 for a draw or no result, -1. */
  fought(m: Own, won: -1 | 0 | 1): void { if (this.saved) this.read(); const k = this.kept.find((x) => x.n === m.n); if (!k || k.c !== m.code) return; const r = tally(k.r); r[won > 0 ? 0 : won < 0 ? 1 : 2]++; k.r = r; this.saved = this.write(); }
  remove(n: number): void { if (this.saved) this.read(); this.kept = this.kept.filter((k) => k.n !== n); this.saved = this.write(); }
  /** Whoever is in the creator right now, where previews can find him. */
  static draft(spec: CustomSpec): FighterDef { const d = buildDef(spec); putFighter(DRAFT, d); return d; }
}
