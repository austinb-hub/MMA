// Where on somebody a point of the world is, and where a place on him is while he moves. Nothing here draws anything.
// A place is counted on the resting body of the fighter, in metres: x to his left, y up, z forward. That is `rp` in the shaders, and it is the same for a tall and a heavy one.
// The same as characters/surface.gd.
import { Matrix4, Vector3 } from 'three';

const EYES = [0, 1.6655, 0.148], WIDE = 0.045;      // where on_fighter in painted.gdshaderinc puts the eyes; longer than the triangles that matter are wide
export const WORN = [1, 5, 6, 7];      // the kinds of cloth a fighter wears. What coaches wear is measured on a flat pattern
const kept = new WeakMap();

/** What stays the same about a mesh: which points it uses, and where each of them is on the resting body. Gloves have places of their own, on the closed fist. */
function sheet(mesh) {
	const g = mesh.geometry, m = mesh.material;
	if (kept.has(g)) return kept.get(g);
	const { a_uv2: flat, a_color: ink, uv } = g.attributes, u = m.uniforms, glove = m.name === 'gloves', skin = m.name === 'skin', n = flat.count, at = new Float32Array(n * 3);
	const eyes = glove ? EYES : u.eyes_at.value.toArray(), by = glove ? [1, 1, 1] : u.to_fighter.value.toArray(), sewn = m.name === 'cloth' && u.kind.value === 1;
	for (let i = 0; i < n; i++) {
		const p = glove ? [uv.getX(i), uv.getY(i), flat.getX(i)] : [flat.getX(i), flat.getY(i), sewn && ink.getW(i) < 0.5 ? uv.getY(i) : ink.getX(i) * 0.9 - 0.3];
		for (let k = 0; k < 3; k++) at[i * 3 + k] = glove ? p[k] : (p[k] - eyes[k]) * by[k] + EYES[k];
	}
	const lining = i => skin && !u.head.value && at[i + 1] > 1.562 && (at[i + 1] > 1.63 || Math.abs(at[i]) < 0.044 && at[i + 2] > 0.03);      // the inside of the mouth and the eye sockets
	const all = g.index.array, index = [], used = new Set();
	for (let t = 0; t < all.length; t += 3) if (!lining(all[t] * 3)) for (let k = 0; k < 3; k++) { index.push(all[t + k]); used.add(all[t + k]); }
	// the points in groups, by the bone that moves each of them most, and how far from it they are at the most
	const groups = [], bone = g.attributes.skinIndex.array, much = g.attributes.skinWeight.array, rest = g.attributes.position.array, joint = new Vector3();
	for (const i of used) {
		let k = 0;
		for (let j = 1; j < 4; j++) if (much[i * 4 + j] > much[i * 4 + k]) k = j;
		const b = bone[i * 4 + k], o = groups[b] ??= { bone: b, points: [], far: 0, joint: joint.setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[b]).invert()).toArray() };
		o.points.push(i); o.far = Math.max(o.far, Math.hypot(...o.joint.map((v, c) => rest[i * 3 + c] - v)));
	}
	const s = { mesh, at, index: Uint32Array.from(index), used: Uint32Array.from(used), few: Uint32Array.from(used).filter((_, i) => i % 24 === 0), groups: Object.values(groups), glove, now: new Float32Array(n * 3) };
	kept.set(g, s);
	return s;
}

const sheets = (person, gloves, dressed) => {
	const out = [];
	person.scene.traverse(o => { const m = o.material; if (o.isSkinnedMesh && (m.name === 'skin' || gloves && m.name === 'gloves' || m.name === 'cloth' && (dressed ? m.uniforms.kind.value !== 3 : WORN.includes(m.uniforms.kind.value)))) out.push(sheet(o)); });
	return out;
};

/** How the bones and shapes of a mesh stand now. */
function stands(mesh) {
	mesh.skeleton.update();
	const before = new Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse), one = new Matrix4(), { boneMatrices } = mesh.skeleton;
	return {
		bones: mesh.skeleton.bones.map((_, i) => one.fromArray(boneMatrices, i * 16).premultiply(before).multiply(mesh.bindMatrix).toArray()),
		shapes: (mesh.geometry.morphAttributes.position ?? []).map((a, i) => [a.array, mesh.morphTargetInfluences[i] / 32767]).filter(([, w]) => w),
	};
}

/** Where the given points of a mesh are now, in the world. */
function pose(mesh, points, to, { bones, shapes } = stands(mesh)) {
	const g = mesh.geometry, at = g.getAttribute('position').array, bone = g.getAttribute('skinIndex').array, { array: much, normalized } = g.getAttribute('skinWeight');
	const part = normalized ? 1 / (2 ** (much.BYTES_PER_ELEMENT * 8) - 1) : 1;
	for (const i of points) {
		const o = i * 3, b = i * 4;
		let x = at[o], y = at[o + 1], z = at[o + 2], X = 0, Y = 0, Z = 0;
		for (const [a, w] of shapes) { x += a[o] * w; y += a[o + 1] * w; z += a[o + 2] * w; }
		for (let k = 0; k < 4; k++) {
			const w = much[b + k] * part;
			if (!w) continue;
			const m = bones[bone[b + k]];
			X += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); Y += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); Z += w * (m[2] * x + m[6] * y + m[10] * z + m[14]);
		}
		to[o] = X; to[o + 1] = Y; to[o + 2] = Z;
	}
	return to;
}

/** The place in a triangle next to p, as the part that each corner has in it. Ericson, Real-Time Collision Detection. */
function inside(a, i, j, k, [px, py, pz]) {
	const x = a[i], y = a[i + 1], z = a[i + 2], bx = a[j] - x, by = a[j + 1] - y, bz = a[j + 2] - z, cx = a[k] - x, cy = a[k + 1] - y, cz = a[k + 2] - z, qx = px - x, qy = py - y, qz = pz - z;
	const d1 = bx * qx + by * qy + bz * qz, d2 = cx * qx + cy * qy + cz * qz;
	if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
	const bb = bx * bx + by * by + bz * bz, bc = bx * cx + by * cy + bz * cz, cc = cx * cx + cy * cy + cz * cz, d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
	if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
	const c = d1 * d4 - d3 * d2;
	if (c <= 0 && d1 >= 0 && d3 <= 0) return [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0];
	if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
	const b = d5 * d2 - d1 * d6;
	if (b <= 0 && d2 >= 0 && d6 <= 0) return [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)];
	const e = d3 * d6 - d5 * d4;
	if (e <= 0 && d4 >= d3 && d5 >= d6) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return [0, 1 - w, w]; }
	const s = 1 / (e + b + c);
	return [1 - (b + c) * s, b * s, c * s];
}
const blend = (a, points, part) => [0, 1, 2].map(k => a[points[0] * 3 + k] * part[0] + a[points[1] * 3 + k] * part[1] + a[points[2] * 3 + k] * part[2]);

/** The place of these sheets next to p. `of` says which numbers to measure by. */
function nearest(list, of, p) {
	const [x, y, z] = p;
	let least = Infinity, best = null;
	for (const s of list) { const a = of(s); for (const i of s.used) { const o = i * 3, d = (a[o] - x) ** 2 + (a[o + 1] - y) ** 2 + (a[o + 2] - z) ** 2; if (d < least) least = d; } }
	const reach = (Math.sqrt(least) + WIDE) ** 2;
	least = Infinity;
	for (const s of list) {
		const a = of(s), { index } = s;
		for (let t = 0; t < index.length; t += 3) {
			const i = index[t] * 3, j = index[t + 1] * 3, k = index[t + 2] * 3;
			if ((a[i] - x) ** 2 + (a[i + 1] - y) ** 2 + (a[i + 2] - z) ** 2 > reach) continue;
			const part = inside(a, i, j, k, p), points = [i / 3, j / 3, k / 3], q = blend(a, points, part), d = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2;
			if (d < least) { least = d; best = { s, points, part }; }
		}
	}
	if (!best) return null;
	const { s, points, part } = best, { mesh } = s, way = blend(mesh.geometry.getAttribute('normal').array, points, part), long = Math.hypot(...way) || 1;
	const on = s.glove ? 'glove_' + (mesh.geometry.getAttribute('position').array[points[0] * 3] > 0 ? 'l' : 'r') : 'body';
	return { on, at: blend(s.at, points, part), out: way.map(v => v / long), far: Math.sqrt(least), mesh, points, part };
}

/**
 * What of somebody is next to a point of the world, in the pose he has now.
 * on: 'body', 'glove_l' or 'glove_r'. at: the place on the resting body, or on the fist. out: which way the resting body faces there. far: metres from the point to him.
 * mesh, points, part: the triangle, by its three points, and how much each of them counts.
 * dressed: count the shirts and trousers of coaches as well. Their places are right to some centimetres only.
 */
export function spot(person, point, dressed = false) {
	person.group.updateMatrixWorld(true);
	const list = sheets(person, true, dressed), p = point.toArray?.() ?? point, joint = new Vector3(), here = new Vector3(...p), size = person.scene.matrixWorld.getMaxScaleOnAxis(), how = list.map(s => stands(s.mesh));
	// a few points of him tell how near he is about. Whatever hangs on a joint that is too far away for that is left out
	let about = Infinity;
	list.forEach((s, k) => { pose(s.mesh, s.few, s.now.fill(1e6), how[k]); for (const i of s.few) about = Math.min(about, Math.hypot(s.now[i * 3] - p[0], s.now[i * 3 + 1] - p[1], s.now[i * 3 + 2] - p[2])); });
	list.forEach((s, k) => { for (const o of s.groups) if (joint.setFromMatrixPosition(s.mesh.skeleton.bones[o.bone].matrixWorld).distanceTo(here) - (o.far * 1.15 + 0.05) * size < about + WIDE * 2) pose(s.mesh, o.points, s.now, how[k]); });
	return nearest(list, s => s.now, p);
}

/** The same for a place on the resting body that is known already. */
export const place = (person, at, dressed = false) => nearest(sheets(person, false, dressed), s => s.at, at);

/** Where a spot is on his own resting body, with his sliders in it, or on the untouched model. */
export const resting = ({ mesh: { geometry: g }, points, part }, untouched) => blend(untouched && g.userData.first || g.getAttribute('position').array, points, part);

/** Where a spot is in the world by now. */
export function whereIs(person, { mesh, points, part }) {
	person.group.updateMatrixWorld(true);
	const now = pose(mesh, points, {});
	return new Vector3(...blend(now, points, part));
}

/** The way that something wet takes down from a spot of the resting body, a point every few millimetres: [x, y, z] of the resting body. It ends where the skin faces down for so long that a drop would fall. */
export function runs(person, { mesh, points, part }, far) {
	const STEP = 0.004, OUT = 0.03, rest = m => m.geometry.getAttribute('position').array, normal = m => m.geometry.getAttribute('normal').array;
	let p = blend(rest(mesh), points, part), n = blend(normal(mesh), points, part);
	const way = [blend(sheet(mesh).at, points, part)], near = [];
	for (const s of sheets(person, false)) {
		const a = rest(s.mesh), { index } = s;
		for (let t = 0; t < index.length; t += 3) { const o = index[t] * 3; if (Math.abs(a[o] - p[0]) < 0.08 && Math.abs(a[o + 2] - p[2]) < 0.10 && a[o + 1] < p[1] + 0.02 && a[o + 1] > p[1] - far - 0.03) near.push([s, a, [index[t], index[t + 1], index[t + 2]]]); }
	}
	let hung = 0;      // how far below the last place where it could lie it is by now: past a lid or the lips it goes on, under a jaw it does not
	for (let gone = 0; gone < far && hung < 0.034; gone += STEP) {
		const flat = Math.hypot(n[0], n[2]);
		if (flat < 0.05) break;
		const x = n[0] / flat, z = n[2] / flat, from = [p[0] + x * OUT, p[1] - STEP - hung, p[2] + z * OUT];
		let first = OUT + 0.018, hit = null;
		for (const [s, a, c] of near) {      // straight in from outside, a little further down
			const [i, j, k] = c.map(v => v * 3), ex = a[j] - a[i], ey = a[j + 1] - a[i + 1], ez = a[j + 2] - a[i + 2], fx = a[k] - a[i], fy = a[k + 1] - a[i + 1], fz = a[k + 2] - a[i + 2];
			const hx = z * fy, hy = x * fz - z * fx, hz = -x * fy, det = ex * hx + ey * hy + ez * hz;
			if (Math.abs(det) < 1e-14) continue;
			const sx = from[0] - a[i], sy = from[1] - a[i + 1], sz = from[2] - a[i + 2], u = (sx * hx + sy * hy + sz * hz) / det;
			if (u < 0 || u > 1) continue;
			const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = -(x * qx + z * qz) / det;
			if (v < 0 || u + v > 1) continue;
			const t = (fx * qx + fy * qy + fz * qz) / det;
			if (t > 0 && t < first) { first = t; hit = [s, c, [1 - u - v, u, v]]; }
		}
		hung += STEP;
		if (!hit) continue;
		const [s, c, w] = hit, here = blend(rest(s.mesh), c, w), faces = blend(normal(s.mesh), c, w), long = Math.hypot(...faces) || 1;
		if (faces[1] / long < -0.62) continue;
		const was = Math.hypot(...n);
		n = n.map((v, k) => v / was * 0.5 + faces[k] / long * 0.5);
		hung = 0;
		p = here;
		way.push(blend(s.at, c, w));
	}
	return way;
}
