/**
 * Deterministic math for the simulation.
 * IEEE-754 guarantees + - * / and sqrt bit-for-bit; Math.sin/cos/atan2/exp/pow are NOT
 * specified and differ between browsers. Simulation code must only use the d* versions below.
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALF_PI = 1.5707963267948966;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));
export const smoothstep = (t: number): number => { const x = clamp01(t); return x * x * (3 - 2 * x); };
export const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);
export const hypot2 = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** Wrap to (-PI, PI]. */
export function wrapAngle(a: number): number {
  let r = a - TAU * Math.floor((a + PI) / TAU);
  if (r <= -PI) r += TAU;
  return r;
}
export const angleDelta = (from: number, to: number): number => wrapAngle(to - from);

export function dsin(a: number): number {
  let x = wrapAngle(a);
  if (x > HALF_PI) x = PI - x; else if (x < -HALF_PI) x = -PI - x;
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800))))));
}
export const dcos = (a: number): number => dsin(a + HALF_PI);

function datanUnit(z: number): number { // |z| <= 1
  const z2 = z * z;
  return z * (0.9999993329 + z2 * (-0.3332985605 + z2 * (0.1994653599 + z2 * (-0.1390853351 +
    z2 * (0.0964200441 + z2 * (-0.0559098861 + z2 * (0.0218612288 + z2 * -0.0040540580)))))));
}
export function datan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x), ay = Math.abs(y);
  let r = ax >= ay ? datanUnit(ay / ax) : HALF_PI - datanUnit(ax / ay);
  if (x < 0) r = PI - r;
  return y < 0 ? -r : r;
}
/** e^x, deterministic. */
export function dexp(x: number): number {
  if (x < -40) return 0;
  const k = Math.round(x / 0.6931471805599453);
  const r = x - k * 0.6931471805599453;
  let p = 1 + r * (1 + r * (0.5 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720))))));
  const n = Math.abs(k);
  for (let i = 0; i < n; i++) p = k > 0 ? p * 2 : p / 2;
  return p;
}
export const logistic = (x: number): number => 1 / (1 + dexp(-x));

/**
 * World frame: Y up, metres. yaw = 0 faces +Z; yaw increases toward +X.
 * forward(yaw) = (sin yaw, cos yaw);  right(yaw) = (-cos yaw, sin yaw) as (x, z).
 * ("right" is the fighter's own right-hand side.)
 */
export const forwardX = (yaw: number): number => dsin(yaw);
export const forwardZ = (yaw: number): number => dcos(yaw);
export const rightX = (yaw: number): number => -dcos(yaw);
export const rightZ = (yaw: number): number => dsin(yaw);
/** Yaw that looks from (ax,az) to (bx,bz). */
export const yawTo = (ax: number, az: number, bx: number, bz: number): number => datan2(bx - ax, bz - az);
