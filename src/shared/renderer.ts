import type { MatchState, SimEvent } from './state';
/** Implemented by src/render (Agent 3). Consumed by src/app and src/ui (Agent 5). Nothing else in render is public. */
export type CameraMode = 'broadcast' | 'corner' | 'overhead' | 'replay' | 'intro';
export type Quality = 'low' | 'medium' | 'high';
export interface MatchRenderer {
  /** Load/prepare both fighters and the arena. Reports 0..1. */
  load(fighters: [number, number], onProgress?: (p: number) => void): Promise<void>;
  /** Draw one frame. `localIndex` keeps the player's fighter on screen-left. */
  frame(view: { prev: MatchState; curr: MatchState; alpha: number }, events: SimEvent[], dtSeconds: number, localIndex: 0 | 1): void;
  setCamera(mode: CameraMode): void;
  setQuality(q: Quality): void;
  resize(w: number, h: number, dpr: number): void;
  /** World point -> CSS pixels, for name tags. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  /** Camera yaw this frame, so src/input can turn screen directions into fighter-relative ones. */
  readonly cameraYaw: number;
  /** What is on screen is the finish being shown again, not the present. */
  readonly replaying: boolean;
  dispose(): void;
}
/** One or two fighters idling in the select screen. */
export interface FighterPreview {
  show(slot: 0 | 1, rosterIndex: number | null): Promise<void>;
  frame(dtSeconds: number): void;
  resize(w: number, h: number, dpr: number): void;
  dispose(): void;
}
/**
 * How the preview stages its fighters, in metres: each stands `stand` either side of the middle, and the picture is
 * `headroom` times the taller one high (never framed for anyone shorter than `shortest`). The renderer draws to this
 * and the menus cut posters out of the picture by it, so it is written down once.
 */
export const PREVIEW_STAGE = { stand: 0.62, headroom: 1.12, shortest: 1.8 } as const;
/**
 * Where broadcast graphics may sit during a round, as shares of the picture HEIGHT (type scales with height, so these
 * hold from 1280x720 to ultra-wide). The camera keeps both fighters, soles and raised hands included, between `top`
 * and `bottom`. `side` is the strip at the left and right edges where option lists and the submission display stand
 * while the pair is tied up or on the floor; keep heads and hands out of it then when the window is wide enough.
 * The HUD is laid out to this and tests/e2e/sizes.mjs holds it to it.
 */
export const SAFE_AREA = { top: 0.09, bottom: 0.14, side: 0.42 } as const;
