/** What the page and the worker with the match in it say to each other. `id` is the connection it is about. */
export type ToHost = { k: 'start'; code: string; short: boolean } | { k: 'open'; id: number } | { k: 'text'; id: number; s: string } | { k: 'fast'; id: number; b: Uint8Array } | { k: 'close'; id: number };
export type FromHost = { k: 'text'; id: number; s: string } | { k: 'fast'; id: number; b: Uint8Array } | { k: 'close'; id: number };

/** The host himself is always connection 0. */
export const LOCAL = 0;
