/** The game server asks Node for its random numbers. Here it runs inside a page. */
export const randomBytes = (n: number): { toString(enc?: string): string } => { const b = crypto.getRandomValues(new Uint8Array(n)); return { toString: () => [...b].map((x) => x.toString(16).padStart(2, '0')).join('') }; };
export const randomInt = (a: number, b?: number): number => { const lo = b === undefined ? 0 : a, hi = b ?? a; return lo + Math.floor(Math.random() * (hi - lo)); };
export const randomUUID = (): string => crypto.randomUUID();
