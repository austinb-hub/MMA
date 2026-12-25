/** Where loading time goes, for the browser's own timeline: `performance.getEntriesByType('measure')`. */
export const now = (): number => performance.now();
export function spent(what: string, since: number): void { try { performance.measure(`hk ${what}`, { start: since, end: performance.now() }); } catch { /* old browser */ } }
export async function clocked<T>(what: string, p: Promise<T>): Promise<T> { const t = now(); try { return await p; } finally { spent(what, t); } }
