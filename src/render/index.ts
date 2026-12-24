/** Public surface of the renderer. Contract: src/shared/renderer.ts. Everything else in src/render is private. */
import type { Quality, StudioView } from '../shared/renderer';
export { createRenderer } from './gfx/renderer';
export { createPreview } from './gfx/preview';
/** The creator's picture. Comes in a file of its own, with everything needed to build a man. */
export const createStudio = async (canvas: HTMLCanvasElement, o: { quality: Quality; fail(e: unknown): void }): Promise<StudioView> => (await import('./gfx/studio')).createStudio(canvas, o);
/** Fetches and unpacks what the creator needs, for whoever is likely to open it next. Leaves the graphics card alone. */
export const warmStudio = async (): Promise<void> => { const [{ loadStudio }] = await Promise.all([import('./people/load'), import('./gfx/studio')]); await loadStudio(); };
