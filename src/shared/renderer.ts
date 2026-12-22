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
  dispose(): void;
}
/** One or two fighters idling in the select screen. */
export interface FighterPreview {
  show(slot: 0 | 1, rosterIndex: number | null): Promise<void>;
  frame(dtSeconds: number): void;
  resize(w: number, h: number, dpr: number): void;
  dispose(): void;
}
