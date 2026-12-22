import { afterEach, expect, it, vi } from 'vitest';
const store = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage; };
afterEach(() => vi.unstubAllGlobals());
it('where the browser keeps the layout to itself, keys teach us their own names, and it lasts', async () => {
  vi.stubGlobal('localStorage', store()); vi.stubGlobal('navigator', {}); vi.resetModules(); let b = await import('../../src/input/bindings'); await b.learnKeyboardLayout();
  expect(b.codeLabel('Semicolon')).toBe(';'); b.learnKeycap('Semicolon', 'ö'); b.learnKeycap('KeyY', 'z'); b.learnKeycap('Minus', 'ß'); b.learnKeycap('Space', ' '); b.learnKeycap('ShiftLeft', 'Shift'); b.learnKeycap('BracketLeft', 'Dead');
  expect([b.codeLabel('Semicolon'), b.codeLabel('KeyY'), b.codeLabel('Minus'), b.codeLabel('Space'), b.codeLabel('BracketLeft')]).toEqual(['Ö', 'Z', 'ß', 'Space', '[']);
  vi.resetModules(); b = await import('../../src/input/bindings'); await b.learnKeyboardLayout(); expect(b.codeLabel('KeyY')).toBe('Z');
});
it('where the browser tells, that is what counts', async () => {
  vi.stubGlobal('localStorage', store()); vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => new Map([['KeyQ', 'a']]) } }); vi.resetModules(); const b = await import('../../src/input/bindings'); await b.learnKeyboardLayout();
  b.learnKeycap('KeyQ', 'x'); expect(b.codeLabel('KeyQ')).toBe('A');
});
