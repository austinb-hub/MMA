import { describe, expect, it } from 'vitest';
import { Graphics, type Card, type Shelf } from '../../src/app/graphics';

const shelf = (): Shelf & { v: Map<string, string> } => { const v = new Map<string, string>(); return { v, getItem: (k) => v.get(k) ?? null, setItem: (k, x) => { v.set(k, x); } }; };
const card = (o: Partial<Card> = {}) => (): Card => ({ ok: true, name: 'a card', software: false, ...o });

describe('picture level', () => {
  it('starts modestly on a card nobody has seen draw, and at the lightest without one', () => {
    expect(new Graphics(shelf(), card()).start()).toBe('low'); expect(new Graphics(shelf(), card({ software: true })).start()).toBe('lite');
  });
  it('goes back to what has worked', () => { const s = shelf(); new Graphics(s, card()).safe('high'); expect(new Graphics(s, card()).start()).toBe('high'); });
  it('never offers a level that failed on the first try again, in this visit or the next', () => {
    const s = shelf(), g = new Graphics(s, card()); expect(g.failed('low')).toBe('lite'); expect(g.start()).toBe('lite'); expect(g.cap).toBe('lite'); expect(new Graphics(s, card()).start()).toBe('lite');
  });
  it('forgives one loss of a level that had worked, but only one, and never within the same visit', () => {
    const s = shelf(); let g = new Graphics(s, card()); g.safe('high'); expect(g.failed('high')).toBe('medium'); expect(g.start()).toBe('medium');
    g = new Graphics(s, card()); expect(g.start()).toBe('high'); g.failed('high'); expect(new Graphics(s, card()).start()).toBe('medium');
  });
  it('takes a page that vanished while trying a level for a failure, and a closed one not', () => {
    const s = shelf(); new Graphics(s, card()).trying('low'); expect(new Graphics(s, card()).start()).toBe('lite');
    const t = shelf(), g = new Graphics(t, card()); g.trying('low'); g.safe(); expect(new Graphics(t, card()).start()).toBe('low');
  });
  it('gives up decorating the menus after repeated failures at the bottom, until it is told to start over', () => {
    const g = new Graphics(shelf(), card()); g.failed('low'); expect(g.failed('lite')).toBeNull(); expect(g.weary).toBe(false); g.failed('lite'); expect(g.weary).toBe(true); g.forget(); expect(g.weary).toBe(false); expect(g.start()).toBe('low');
  });
  it('leaves out what stopped the driver, at every visit, without going down a level', () => { const s = shelf(), g = new Graphics(s, card()); g.trying('low'); g.leaveOut('crowd'); g.leaveOut('crowd'); expect(new Graphics(s, card()).skip).toEqual(['crowd']); expect(new Graphics(s, card()).start()).toBe('low'); });
  it('survives storage that is broken or forbidden', () => {
    const bad: Shelf = { getItem: () => '{nonsense', setItem: () => { throw new Error('full'); } }; const g = new Graphics(bad, card()); g.safe('medium'); expect(g.start()).toBe('medium'); expect(new Graphics(null, card()).start()).toBe('low');
  });
});
