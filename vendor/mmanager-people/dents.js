// What a blow does to flesh, from plain numbers: the same numbers give the same dent, however fast the game runs. The same as characters/dents.gd in the game.
import { Matrix3, Matrix4, Vector3, Vector4 } from 'three';
import { spot, place, whereIs } from './surface.js';

const DENTS = 5;      // at once on one person. The oldest gives way
const IN = 0.04, GONE = 0.42;      // seconds until it is deepest, and until nothing is left of it

const clamp = (v, a, b) => Math.min(Math.max(v, a), b), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How soft he is at a place on the resting body: 0 bone under skin, 1 belly. spots: SOFT of dents.gd */
export function softness(spots, [x, y, z]) {
	let sum = 0, all = 0;
	for (const [a, b, c, wide, soft] of spots) { const w = ((Math.abs(x) - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / wide ** 2, near = 1 / (w * w + 1e-4); sum += near * soft; all += near; }
	return sum / all;
}

/** A dent `ago` seconds after the blow, for the shader. null: it is gone. */
export function dentNow({ force, wide, ago }, soft) {
	if (ago < 0 || ago >= GONE) return null;
	const after = Math.max(ago - IN, 0), left = 1 - smooth(GONE - 0.15, GONE, ago);
	const press = ago < IN ? smooth(0, IN, ago) : Math.exp(-after / 0.11) * Math.cos(after * 2 * Math.PI / 0.34) * left;      // in, back, a little too far, and still
	const w = wide * (1 + 0.25 * soft), through = w * 1.5, most = force ** 0.8 * Math.min(0.004 + 0.058 * soft, through * 0.75);
	return { depth: most * press, wide: w, reach: w * 4, run: w * 0.9 + 1.0 * after, high: most * 0.2 * soft * smooth(0, 0.04, after) * Math.exp(-after / 0.11) * left, through, drag: 0.25 };
}

/** The numbers of the shader, dents.gdshaderinc. All materials of a person share them. */
export const numbers = () => ({ dent_count: { value: 0 }, dents: { value: Array.from({ length: DENTS * 4 }, () => new Vector4()) } });

const held = new WeakMap();      // for each dent, what of him it is on
const near = (a, min, max, other) => Number.isFinite(a) ? clamp(a, min, max) : other;

/** See `dent` in people.js. */
export function land(person, { point, spot: on, place: at, way, force = 1, wide = 0.045, ago = 0 }) {
	const world = !at;
	on ??= world ? spot(person, point, true) : place(person, at, true);
	if (!on || on.on !== 'body') return null;
	const go = way.toArray ? way.clone() : new Vector3(...way);
	if (world) go.applyMatrix3(turned(on).invert());
	if (!(go.length() > 0)) go.fromArray(on.out).negate();
	const d = { place: [...on.at], way: go.normalize().toArray(), force: near(force, 0, 1, 1), wide: near(wide, 0.02, 0.1, 0.045), ago: near(ago, 0, GONE, 0) };
	held.set(d, on);
	person.dents.push(d);
	if (person.dents.length > DENTS) person.dents.shift();
	return d;
}

/** How he is turned at a spot now, against the resting body. */
function turned({ mesh, points, part }) {
	const i = points[part.indexOf(Math.max(...part))], { skinIndex, skinWeight } = mesh.geometry.attributes, { bones, boneInverses } = mesh.skeleton, sum = new Array(16).fill(0), one = new Matrix4();
	for (let k = 0; k < 4; k++) {
		const w = skinWeight.getComponent(i, k), b = skinIndex.getComponent(i, k);
		if (w) one.multiplyMatrices(bones[b].matrixWorld, boneInverses[b]).elements.forEach((v, j) => { sum[j] += v * w; });
	}
	return new Matrix3().setFromMatrix4(one.fromArray(sum).multiply(mesh.bindMatrix));
}

/** Puts the dents where he is now. What they look like follows from the numbers in `person.dents` alone. */
export function press(person, seconds) {
	for (const d of person.dents) d.ago += seconds;
	person.dents = person.dents.filter(d => d.ago < GONE);
	const [on, hair] = person._pressed, model = person.scene.matrixWorld.clone().invert(), head = person.pose('head').multiply(person.rest.head.clone().invert()).invert();
	on.dent_count.value = hair.dent_count.value = person.dents.length;
	person.dents.forEach((d, i) => {
		const s = held.get(d), at = whereIs(person, s).applyMatrix4(model), way = new Vector3(...d.way).applyMatrix3(turned(s)).transformDirection(model);
		const { depth, wide, reach, run, high, through, drag } = dentNow(d, softness(person.kit.data.soft, d.place)), put = (list, k, ...v) => list.dents.value[i * 4 + k].set(...v);
		for (const list of person._pressed) {
			put(list, 0, ...at, wide); put(list, 1, ...way, depth); put(list, 2, ...d.place, reach); put(list, 3, run, high, through, drag);
			at.applyMatrix4(head); way.transformDirection(head);      // hair is measured from the resting head
		}
	});
}
