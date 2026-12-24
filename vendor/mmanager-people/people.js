// Builds people in three.js the way characters/actor.gd builds them in the game.
//   const kit = await Kit.load('./people/');
//   const person = await kit.person(kit.looks.random('woman'));
//   scene.add(person.group); await person.play('idle'); ... person.update(seconds) every frame
// The lamps have to be SpotLights: a white one is the key, a bluish one the light from behind. See Lamps at the end.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Looks, clamp, smooth, isWoman } from './looks.js';

const SHOWN = ['blink', 'angry', 'grit', 'open', 'swell'];
const ARMS = ['up', 'mid', 'fwd', 'low', 'side'];
const LIVE = new Set([...SHOWN, 'other', ...ARMS.flatMap(k => [k + '_l', k + '_r'])]);      // shapes that change while somebody lives. All the others are worked into the mesh once
const POINTS = 8, WIDE = 32, FIRST = 11;      // a ribbon of hair, see tools/characters/groom.py
const DEG = 180 / Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const v3 = a => new THREE.Vector3(...a);
const plain = (...rgba) => { const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1); t.needsUpdate = true; return t; };
const BLANK = { transparent: plain(0, 0, 0, 0), black: plain(0, 0, 0, 255), white: plain(255, 255, 255, 255) };
const colour = hex => new THREE.Color('#' + String(hex).replace('#', ''));
const seen = c => c.getRGB({}, THREE.SRGBColorSpace);
const mixed = (a, b, t) => { const x = seen(a), y = seen(b); return new THREE.Color().setRGB(lerp(x.r, y.r, t), lerp(x.g, y.g, t), lerp(x.b, y.b, t), THREE.SRGBColorSpace); };

export class Kit {
	static async load(base) {
		const kit = new Kit(), json = async f => (await fetch(base + f)).json();
		Object.assign(kit, { base, pictures: new Map(), models: new Map(), hair: new Map(), clips: new Map(), loader: new GLTFLoader().setMeshoptDecoder(MeshoptDecoder) });
		[kit.data, kit.shaders, { stacked: kit.stacked }] = await Promise.all(['people', 'shaders', 'pictures'].map(f => json(f + '.json')));
		kit.looks = new Looks(kit.data);
		return kit;
	}

	_once(map, key, make) {
		if (!map.has(key)) { const p = make(); map.set(key, p); p.catch(() => map.delete(key)); }
		return map.get(key);
	}

	model(name) {
		return this._once(this.models, name, async () => {
			const { scene } = await this.loader.loadAsync(this.base + name + '.glb');
			scene.traverse(o => { if (o.isMesh) tidy(o.geometry); });
			return scene;
		});
	}

	/** Moves are read once for each model, and only when somebody moves. */
	moves(name) {
		return this._once(this.clips, name, async () => {
			const { animations } = await this.loader.loadAsync(this.base + name + '_moves.glb');
			return Object.fromEntries(animations.map(a => [a.name, a]));
		});
	}

	picture(name, repeat = true) {
		return this._once(this.pictures, name + repeat, async () => {
			const image = await new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(this.base + name + '.avif');
			const t = this.stacked.includes(name) ? joined(image) : new THREE.Texture(image);
			t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
			t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
			t.needsUpdate = true;
			return t;
		});
	}

	/** A haircut or a beard, unpacked. web/assets.mjs packs them. */
	cut(id) {
		return this._once(this.hair, id, async () => {
			const zipped = await fetch(this.base + id + '.hair');
			if (!zipped.ok) throw Error(`${id}: ${zipped.status}`);
			const raw = new Uint8Array(await new Response(zipped.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
			const text = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + text)));
			const read = (name, count) => {
				const h = head[name];
				if (!h) return null;
				const from = 4 + text + h.at, all = count * h.max.length, two = h.size === all * 2;
				return h.max.map((max, i) => {
					const out = new Float32Array(count), s = max / h.top;
					for (let k = 0; k < count; k++) { const q = from + i * count + k; out[k] = (two ? (raw[q + all] << 24 >> 16) | raw[q] : raw[q] << 24 >> 24) * s; }
					return out;
				});
			};
			const n = head.side ** 2, d = read('d', n), half = new Uint16Array(n * 4);
			for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) half[i * 4 + c] = THREE.DataUtils.toHalfFloat(d[c][i]);
			const map = new THREE.DataTexture(half, head.side, head.side, THREE.RGBAFormat, THREE.HalfFloatType);
			map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
			const rows = head.ribbons ?? 0;      // there are fewer than in the game, so each is wider
			return { id, map, rows, wider: (head.all / rows) ** 0.62, root: read('root', rows), about: read('about', rows), points: read('points', rows), swing: read('swing', rows), near: new Map() };
		});
	}

	/** without: pictures it does not use. A graphics card has room for 16. */
	material(name, set = {}, without = []) {
		const s = this.shaders[name], uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
		for (const [k, { type, start: x, blank, many }] of Object.entries(s.uniforms)) {
			const size = { vec2: 2, vec3: 3, vec4: 4 }[type];
			uniforms[k] = { value: type === 'bool' ? x : type === 'sampler2D' ? BLANK[blank] ?? BLANK.white : type === 'mat4' ? new THREE.Matrix4() : many ? new Array(many).fill(0)
				: size ? new THREE['Vector' + size](...Array.from({ length: size }, (_, i) => x?.[i] ?? x?.[0] ?? 0)) : x?.[0] ?? 0 };
		}
		for (const k in set) if (uniforms[k]) uniforms[k].value = set[k];
		const m = new THREE.ShaderMaterial({ name, uniforms, vertexShader: s.vertex, fragmentShader: without.reduce((t, k) => t.replace(new RegExp(`texture\\(${k},`, 'g'), 'none_('), s.fragment), lights: true, side: s.double ? THREE.DoubleSide : THREE.FrontSide, transparent: s.smooth, depthWrite: !s.smooth, alphaToCoverage: s.coverage });
		// how much of a point a hair covers must not end up in the picture as transparency
		if (s.coverage) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
		return m;
	}

	/** person: what kit.looks makes, or a file of the character creator. */
	async person(person) { const p = new Person(this, this.looks.finish(person)); await p._build(); return p; }
}

export class Person {
	constructor(kit, person) { Object.assign(this, { kit, person, group: new THREE.Group(), skins: [], strands: [], teeth: [], shapes: {}, current: '', swell: 0, _own: [] }); }

	async _build() {
		const { kit } = this, { data } = kit, { model, look } = this.person, woman = isWoman(model), crew = !['man', 'woman'].includes(model), referee = model === 'referee';
		const scene = this.scene = clone(await kit.model(model));
		this.group.name = model;
		this.group.add(scene);
		scene.updateMatrixWorld(true);
		const bones = this.bones = {}, rest = this.rest = {};
		scene.traverse(o => { if (o.isBone) { bones[o.name] = o; rest[o.name] = o.matrixWorld.clone(); } });
		const eye = new THREE.Vector3().setFromMatrixPosition(rest.eye_l);

		// the hair: which cut, which beard. A thick beard stands out of the skin, stubble lies on it
		const style = look.style, has = style > 0, much = woman ? 0 : look.beard, kind = look.beard_cut, thick = much >= 0.5;
		const beardId = thick ? (kind === 0 && much < 0.8 ? 'b1' : data.beard[kind]) : much >= 0.1 ? data.stubble[kind] : null, scalpId = 'h' + Math.max(style, 1);
		const [scalp, scalpN, beard, beardN, hairs] = await Promise.all([kit.cut(scalpId), kit.picture(scalpId + '_n', false), beardId && kit.cut(beardId), beardId && kit.picture(beardId + '_n', false), kit.picture('hairs')]);
		const hair = colour(look.hair), h = seen(hair), warm = mixed(hair, new THREE.Color().setRGB(h.r * 1.25, h.g * 1.02, h.b * 0.85, THREE.SRGBColorSpace), 0.35);
		const recede = style === 4 ? 0 : Math.max(0, look.recede) * 0.012;      // a mohawk starts where it starts
		const cut = { recede, hair, beard_hair: warm, map_hairs: hairs, rooted: new THREE.Vector2(has && scalp.rows ? 1 : 0, beard?.rows ? 1 : 0) };

		const b = look.bulk, weights = { ...look.face, ...look.body, flat_chest: Math.max(0, -look.body.chest - 0.4 * look.body.muscle), heavy: clamp((b - 1) * 14, 0, 1), lean: clamp((1 - b) * 14, 0, 1) }, own = look.seed;
		const skin = async head => {
			const part = head ? 'head' : 'body', want = { map_n: [part + '_n'], map_d: [part + '_d'], map_h: [part + '_h'], map_pores: ['pores'] };
			if (head) Object.assign(want, { map_soft: ['head_soft'], map_ears: ['ears', false], map_face: [`face_${Math.floor(own / 97) % 4}`, false], map_brow: ['brows', false] });
			if (woman) Object.assign(want, { map_paint: ['face_f'], map_tone: ['face_ft'] });
			const maps = Object.fromEntries(await Promise.all(Object.entries(want).map(async ([k, a]) => [k, await kit.picture(...a)])));
			const m = kit.material('skin', { ...maps, head, woman, hand: !head, skin: colour(look.skin), hair, brow: look.brow, seed: own % 97, brow_of: v3([0, 1, 2].map(i => Number(i === Math.floor(own / 388) % 3))),
				definition: head ? 0.25 : crew ? 0.55 : clamp(1 + (1 - b) * 7, 0.65, 1.2) + 0.25 * look.body.muscle,      // lean men are cut, heavy ones smooth
				worn: 0.05 + (woman ? 0.6 : 1.4) * (look.face.old ?? 0), ...(woman && { body_hair: 0, soft_edge: 1, painted_face: true }),
				...(head && { ...cut, scalp_d: scalp.map, scalp_n: scalpN, beard_n: beardN ?? BLANK.transparent, shaved: has ? 1 : 0.45 }) },
				[...(head ? [] : ['scalp_d', 'scalp_n', 'beard_n', 'map_ears', 'map_soft', 'map_face', 'map_brow', 'map_hairs']), ...(woman ? ['map_ears', 'map_brow'] : ['map_paint', 'map_tone'])]);
			this.skins.push(m);
			return m;
		};
		const cloth = async set => kit.material('cloth', { folds: await kit.picture('folds_n'), ...set });
		const worn = model === 'woman' ? [['top', 'crop', 'rash'][look.top], look.loose ? 'shorts' : 'fitted'] : null;
		let body;
		const make = async n => {
			if (worn) {      // she wears one top and one pair of shorts. Skin that lies under one of them is not drawn
				if (['top', 'crop', 'rash', 'fitted', 'shorts'].includes(n) && !worn.includes(n)) return null;
				if (n.startsWith('skin_in_')) { if (worn.some(w => n.slice(8).includes(w === 'shorts' ? 'l' : w[0]))) return null; n = 'skin_body'; }
			}
			switch (n) {
				case 'skin_head': return this.face = await skin(true);
				case 'skin_body': case 'skin_hands': return body ??= await skin(false);
				case 'lashes': return kit.material('lashes', { hair: mixed(hair, new THREE.Color(0), 0.6), woman });
				case 'eyes': return this.eyes = kit.material('eyes', { iris: colour(look.eyes) });
				case 'teeth': case 'guard': { const m = kit.material('teeth', n === 'guard' && !crew ? { color: colour(look.guard) } : {}); this.teeth.push(m); return m; }
				case 'latex': return kit.material('latex');
				case 'gloves': return kit.material('gloves', { trim: colour(look.corner) });
				case 'shorts': return cloth({ kind: 1, design: look.design, color: colour(look.shorts), trim: colour(look.trim) });
				case 'top': case 'crop': case 'rash': case 'fitted': return cloth({ kind: { top: 5, crop: 5, rash: 7, fitted: 6 }[n], no_cast: n === 'fitted', color: colour(look.shorts), trim: colour(look.trim) });
				case 'shirt': return cloth({ tee: true, kind: referee ? 4 : look.striped ? 2 : 0, color: colour(referee ? '0d0e11' : look.shirt), badge: referee ? await kit.picture('ref_back', false) : BLANK.transparent });
				case 'pants': return cloth({ sewn: true, color: colour(referee ? '131419' : look.pants) });
				case 'shoes': return cloth({ kind: 3, color: colour('16171b') });
			}
			return null;
		};
		// the marks of a face are placed by where they are on the fighter, see painted.gdshaderinc
		const place = data.faces[{ referee: 'ref', coach_woman: 'crew_f' }[model]];
		const placed = (m, head) => { if (place && m.uniforms.eyes_at && !(head && model === 'coach_woman')) { m.uniforms.eyes_at.value = v3(place[0]); m.uniforms.to_fighter.value = v3(place[1]); } return m; };
		const meshes = [], inside = ['eyes', 'lashes', 'teeth', 'guard'];
		scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
		for (const mesh of meshes) {
			const name = mesh.material.name, material = await make(name), head = name === 'skin_head';
			if (!material) { mesh.removeFromParent(); continue; }
			mesh.geometry = fixed(mesh.geometry, mesh.morphTargetDictionary ?? {}, weights);
			this._own.push(mesh.geometry);
			this._ready(mesh, placed(material, head || inside.includes(name)));
			mesh.castShadow = !inside.includes(name);
			if (!head) continue;
			this.head = mesh;
			if (has || thick) {      // the head a second time, pushed out where hair grows thick
				const mane = new THREE.SkinnedMesh(mesh.geometry);
				mane.bind(mesh.skeleton, mesh.bindMatrix);
				mesh.parent.add(mane);
				this._ready(mane, placed(kit.material('mane', { ...cut, scalp_d: has ? scalp.map : BLANK.transparent, scalp_n: has ? scalpN : BLANK.transparent, beard_d: thick ? beard.map : BLANK.transparent, beard_n: thick ? beardN : BLANK.transparent }), true));
			}
		}
		const { size, at } = data.coach, coach = model === 'coach_woman', fit = new THREE.Matrix4();      // the haircuts are made on the woman who fights
		if (coach) fit.makeScale(size, size, size).setPosition(...at);
		if (woman) await this._putUp(style, fit, hair);
		if (has && scalp.rows) this._grow(scalp, hair, recede, eye, style >= 11 ? (coach ? size : 1) : eye.x / data.eye);
		if (beard?.rows) this._grow(beard, thick ? warm : mixed(warm, colour(look.skin), 0.25), 0, eye, eye.x / data.eye);

		// longer arms, broader shoulders and longer legs are other bones, see Actor._proportions
		const leg = data.longer * look.body.legs, high = n => new THREE.Vector3().setFromMatrixPosition(rest[n]).y, grown = (high('thigh_l') - high('foot_l')) * leg;
		for (const [names, by] of [[['uarm2', 'farm', 'farm2', 'hand'], look.arm], [['uarm'], 1 + data.broader * look.body.shoulders], [['thigh2', 'shin', 'shin2', 'foot'], 1 + leg]]) for (const n of names) for (const s of ['_l', '_r']) bones[n + s].position.multiplyScalar(by);
		this.lift = 1 + grown / high('hips'); this.raised = null;
		scene.scale.setScalar(look.height / (1 + grown / (high('head') * 1.125)));
		if (crew) scene.position.y = 0.017 * look.height;      // the soles of his shoes
		this.expression = Object.fromEntries(SHOWN.map(k => [k, data.rest[k] ?? 0]));
		this.nextBlink = 0.4 + Math.random() * 2.6; this.blink = 0; this.talk = 0;
		this.shape('other', look.folds);
		this.mixer = new THREE.AnimationMixer(scene);
		this.update(0);
	}

	_ready(mesh, material) {
		mesh.material = material;
		mesh.updateMorphTargets();
		mesh.frustumCulled = false; mesh.receiveShadow = true;
		for (const [k, i] of Object.entries(mesh.morphTargetDictionary ?? {})) (this.shapes[k] ??= []).push([mesh, i]);
	}

	shape(name, w) { for (const [mesh, i] of this.shapes[name] ?? []) mesh.morphTargetInfluences[i] = w; }

	/** A bun, braids or a tail: the part of a woman's haircut that is a shape of its own. */
	async _putUp(style, fit, hair) {
		const from = (await this.kit.model('updos')).getObjectByName('h' + style);
		if (!from) return;
		const bones = from.skeleton.bones.map(b => this.bones[b.name]), mesh = new THREE.SkinnedMesh(fixed(from.geometry, {}, {}));
		this._own.push(mesh.geometry);
		mesh.bind(new THREE.Skeleton(bones, bones.map(b => this.rest[b.name].clone().invert().multiply(fit))), new THREE.Matrix4());
		this._ready(mesh, this.kit.material('knot', { hair, rooted: 1 }));
		mesh.castShadow = true;
		this.scene.add(mesh);
		if (style === 13) Object.assign(this, { tail: mesh.material, tie: v3(this.kit.data.tie).applyMatrix4(fit), fit });
	}

	/** Ribbons of a few hairs each. Their roots follow the three points of the head that are next to them, as in groom.py. */
	_grow(cut, hair, recede, eye, size) {
		const { rows, root, about, points, swing } = cut, { grown } = this.kit.data, { geometry } = this.head, { first, names } = geometry.userData, key = this.person.model, half = THREE.DataUtils.toHalfFloat;
		const middle = [0, eye.y, eye.z];
		if (!cut.near.has(key)) cut.near.set(key, nearest(root, rows, first, middle, size));
		const { ids, part } = cut.near.get(key), now = geometry.getAttribute('position').array, data = new Uint16Array(WIDE * rows * 4);
		const live = ['open', 'grit', 'angry', 'blink'].map(k => [FIRST + grown.indexOf(k), geometry.morphAttributes.position[names.indexOf(k)].array]);
		const put = (c, r, ch, v) => { data[(r * WIDE + c) * 4 + ch] = half(v); };
		for (let r = 0; r < rows; r++) {
			for (let k = 0; k < 3; k++) {
				const sum = of => { let s = 0; for (let j = 0; j < 3; j++) s += of(ids[r * 3 + j] * 3 + k) * part[r * 3 + j]; return s / size; };
				put(0, r, k, root[k][r] + sum(i => now[i] - first[i]));
				put(1, r, k, about[1 + k][r]);
				for (let p = 0; p < POINTS - 1; p++) put(4 + p, r, k, points[p * 3 + k][r]);
				for (const [c, a] of live) put(c, r, k, sum(i => a[i] / 32767));
			}
			put(0, r, 3, about[0][r]); put(1, r, 3, root[3][r]);
			for (let k = 0; k < 4; k++) { put(2, r, k, about[4 + k][r]); put(WIDE - 1, r, k, about[8 + k][r]); }
			if (swing) for (let p = 0; p < POINTS; p++) put(3 + p, r, 3, swing[p][r]);
		}
		const groom = new THREE.DataTexture(data, WIDE, rows, THREE.RGBAFormat, THREE.HalfFloatType);
		groom.needsUpdate = true;
		const strip = new THREE.InstancedBufferGeometry(), at = [], uv = [], index = [];
		for (let i = 0; i < POINTS; i++) for (let x = 0; x < 2; x++) { at.push(x, i, 0); uv.push(x, i / (POINTS - 1)); }
		for (let i = 0; i < POINTS * 2 - 2; i += 2) index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
		for (const [k, a, n] of [['position', at, 3], ['normal', at, 3], ['uv', uv, 2]]) strip.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
		strip.setIndex(index); strip.instanceCount = rows;
		const mesh = new THREE.Mesh(strip, this.kit.material('strands', { groom, hair, recede, middle: v3(middle), size, fuller: cut.wider }));
		mesh.frustumCulled = false; mesh.receiveShadow = true;
		mesh.matrixAutoUpdate = false; mesh.matrix.copy(this.rest.head).invert();
		this.bones.head.add(mesh);
		this.strands.push(mesh.material); this._own.push(strip, groom);
	}

	/** Plays a move. The moves of a model are fetched the first time. false: there is no such move. */
	async play(name, { fade = 0.12, speed = 1, from = 0 } = {}) {
		const clip = (await this.kit.moves(this.person.model))[name];
		if (!clip) return false;
		const action = this.mixer.clipAction(clip), loop = clip.userData.loop;
		action.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity).setEffectiveTimeScale(speed).setEffectiveWeight(1);
		action.clampWhenFinished = true; action.time = from;
		action.play();
		if (this.action && this.action !== action) { if (fade > 0) this.action.crossFadeTo(action, fade, false); else this.action.stop(); }
		Object.assign(this, { action, current: name, length: clip.duration });
		return true;
	}

	/** The marks of a fight, each 0..1. */
	setMarks({ sweat = 0, bruise = 0, cut = 0, body = 0, legs = 0 }) {
		this.swell = clamp(bruise * 1.3 - 0.35, 0, 0.85);
		for (const m of this.skins) for (const [k, v] of Object.entries({ sweat, bruise, cut, body_red: body, leg_red: legs })) m.uniforms[k].value = clamp(v, 0, 1);
	}

	update(seconds) {
		const { data } = this.kit, { bones } = this, face = data.face[this.current], e = this.expression, soft = 1 - Math.exp(-seconds * 16);
		// the hips are as high as the move has them, times what his legs are longer. Whoever moves the bones may leave them alone for a while: then they are not raised twice
		const hips = bones.hips.position;
		if (this.raised?.equals(hips)) hips.copy(this.low);
		this.mixer.update(seconds);
		this.low = hips.clone(); hips.multiplyScalar(this.lift); this.raised = hips.clone();
		const at = face && this.action ? this.action.time / Math.max(this.length, 0.01) : 1, want = face && at >= face[0] && at <= face[1] ? face[2] : {};
		if ((this.nextBlink -= seconds) < 0) { this.blink = 1; this.nextBlink = 1.4 + Math.random() * 3.1; }
		this.blink = Math.max(0, this.blink - seconds * 7);
		this.talk += seconds;
		for (const k of SHOWN) {
			let to = want[k] ?? data.rest[k] ?? 0;
			if (k === 'swell') to = this.swell;
			else if (k === 'open' && this.current === 'kneel_talk') to = 0.45 * Math.abs(Math.sin(this.talk * 9)) * (0.4 + 0.6 * Math.abs(Math.sin(this.talk * 2.3)));
			e[k] = lerp(e[k], to, soft);
			let v = e[k];
			if (k === 'blink') { v = Math.max(v, Math.sin(Math.min(this.blink, 1) * Math.PI)); this.eyes.uniforms.shut.value = this.face.uniforms.shut.value = v; }
			this.shape(k, v);
			const i = data.grown.indexOf(k);
			if (i >= 0) for (const m of this.strands) m.uniforms.face.value[i] = v;
		}
		for (const m of this.teeth) m.uniforms.apart.value = smooth(0.08, 0.35, e.open + e.grit);
		this.face.uniforms.pull.value.set(smooth(0.3, 1, e.angry), smooth(0.3, 1, e.grit));
		this.group.updateMatrixWorld(true);
		this._shoulders();
		this._carry(seconds);
	}

	/** Where a bone is, in the frame of the model. */
	pose(bone) { return new THREE.Matrix4().copy(this.scene.matrixWorld).invert().multiply(this.bones[bone].matrixWorld); }

	/** Shoulders, trapezius and back take the shape that goes with where each arm points. */
	_shoulders() {
		const chest = new THREE.Matrix4().extractRotation(this.pose('chest')).invert(), at = b => new THREE.Vector3().setFromMatrixPosition(this.pose(b));
		let lift = 0;
		for (const [side, out] of [['l', 1], ['r', -1]]) {
			const to = at('farm_' + side).sub(at('uarm_' + side)).normalize().applyMatrix4(chest), high = Math.acos(clamp(-to.y, -1, 1)) * DEG;      // 0 hangs down, 180 straight up
			const up = smooth(101, 143, high), lifted = smooth(35, 95, high), level = lifted * (1 - up), ahead = smooth(20, 70, Math.atan2(to.z, Math.max(to.x * out, 0)) * DEG), hangs = smooth(8, 32, high) * (1 - lifted);
			lift = Math.max(lift, lifted);
			[up, level * (1 - ahead), level * ahead, hangs * ahead, hangs * (1 - ahead)].forEach((w, i) => this.shape(ARMS[i] + '_' + side, w));
		}
		if (this.person.look.folds > 0) this.shape('other', 1 - lift);
	}

	/** Hair at the nape goes with the neck, a beard with the jaw, and a tail hangs and swings. */
	_carry(seconds) {
		if (!this.strands.length) return;
		const moved = b => this.pose(b).multiply(this.rest[b].clone().invert()), head = moved('head'), back = head.clone().invert();
		for (const b of ['neck', 'jaw', 'chest']) { const on = back.clone().multiply(moved(b)); for (const m of this.strands) m.uniforms[b].value = on; }
		if (!this.tail) return;
		// a ponytail is a weight on a string: it lags behind her head, hangs down when she leans back, and stays out of head, back and floor
		const world = this.scene.matrixWorld.clone().multiply(head), turned = new THREE.Matrix4().extractRotation(world), hangs = v3(this.kit.data.hangs).normalize(), tie = this.tie.clone().applyMatrix4(world), long = 0.22 * world.getMaxScaleOnAxis();
		const jumped = !this.tailAt || Math.abs(this.tailAt.distanceTo(tie) - long) > 0.3;      // she was put somewhere else: then it just hangs
		if (jumped) { this.tailAt = tie.clone().addScaledVector(hangs.clone().applyMatrix4(turned), long); this.tailV = new THREE.Vector3(); }
		const t = clamp(seconds, 0.001, 0.05);
		this.tailV.y -= 9.8 * t;
		this.tailV.multiplyScalar(Math.exp(-3.5 * t));
		const to = this.tailAt.clone().addScaledVector(this.tailV, t), chest = this.scene.matrixWorld.clone().multiply(moved('chest')).multiply(this.fit), on = to.clone().applyMatrix4(chest.clone().invert());
		if (on.y < 1.52) { on.z = Math.min(on.z, -0.115); to.copy(on).applyMatrix4(chest); }
		to.y = Math.max(to.y, this.group.getWorldPosition(new THREE.Vector3()).y + 0.04);
		const way = to.sub(tie).applyMatrix4(turned.clone().invert()).normalize();
		way.set(clamp(way.x, -0.75, 0.75), way.y, Math.min(way.z, hangs.z)).normalize();
		const next = tie.clone().addScaledVector(way.clone().applyMatrix4(turned), long);
		this.tailV = jumped ? new THREE.Vector3() : next.clone().sub(this.tailAt).divideScalar(t).clampLength(0, 5);
		this.tailAt = next;
		const q = new THREE.Quaternion().setFromUnitVectors(hangs, way), angle = 2 * Math.acos(clamp(q.w, -1, 1)), swing = angle > 0.001 ? new THREE.Vector3(q.x, q.y, q.z).normalize().multiplyScalar(angle) : new THREE.Vector3();
		for (const m of this.strands) { m.uniforms.tie.value = this.tie; m.uniforms.swing.value = swing; }
		this.tail.uniforms.tie.value = this.tie.clone().applyMatrix4(head);
		this.tail.uniforms.swing.value = swing.clone().applyMatrix4(new THREE.Matrix4().extractRotation(head));
	}

	/** Gives back what only this person used. Pictures and models stay for the next one. */
	dispose() {
		this.group.removeFromParent();
		this.group.traverse(o => { o.material?.dispose(); o.skeleton?.dispose(); });
		for (const x of this._own) x.dispose();
	}
}

/** A picture whose fourth channel lies below it, see web/assets.mjs. */
function joined(image) {
	const { width, height } = image, high = height / 2, canvas = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
	canvas.drawImage(image, 0, 0);
	const { data } = canvas.getImageData(0, 0, width, height), out = new Uint8Array(data.buffer, 0, width * high * 4);
	for (let i = 0; i < out.length; i += 4) out[i + 3] = data[out.length + i];
	const t = new THREE.DataTexture(out.slice(), width, high);
	t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
	image.close();
	return t;
}

/** Numbers without gaps between them, under the names the shaders use. */
function tidy(g) {
	const flat = a => {
		if (!a.isInterleavedBufferAttribute) return a;
		const { array, stride } = a.data, out = new array.constructor(a.count * a.itemSize);
		for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = array[i * stride + a.offset + k];
		return new THREE.BufferAttribute(out, a.itemSize, a.normalized);
	};
	const called = { tangent: 'a_tangent', uv1: 'a_uv2', uv2: 'a_custom', uv3: 'a_custom2', color: 'a_color' };
	for (const [k, a] of Object.entries(g.attributes)) { g.deleteAttribute(k); g.setAttribute(called[k] ?? k, flat(a)); }
	for (const k in g.morphAttributes) g.morphAttributes[k] = g.morphAttributes[k].map(flat);
}

/** A mesh of its own with the shapes that never change worked into it. Only those of LIVE are left for the graphics card. */
function fixed(from, names, weights) {
	const g = new THREE.BufferGeometry(), same = a => new THREE.BufferAttribute(a.array, a.itemSize, a.normalized), first = from.getAttribute('position').array, n = first.length / 3;
	for (const k in from.attributes) g.setAttribute(k, same(from.attributes[k]));
	g.setIndex(same(from.index));
	const { position = [], normal = [] } = from.morphAttributes, at = Float32Array.from(first), way = Float32Array.from(from.getAttribute('normal').array, v => v / 32767);
	const add = (to, { array }, w) => { for (let i = 0; i < array.length; i++) if (array[i]) to[i] += array[i] * w; };
	for (const [k, w] of Object.entries(weights)) if (w && k in names && !LIVE.has(k)) { add(at, position[names[k]], w / 32767); add(way, normal[names[k]], w / 32767); }
	for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(way[i], way[i + 1], way[i + 2]) || 1; way[i] /= l; way[i + 1] /= l; way[i + 2] /= l; }
	g.setAttribute('position', new THREE.BufferAttribute(at, 3));
	g.setAttribute('normal', new THREE.BufferAttribute(way, 3));
	const live = Object.keys(names).filter(k => LIVE.has(k)), shut = Object.entries(weights).filter(([k, w]) => w && k + '_shut' in names);
	if (!live.length) return g;
	const pick = (list, k) => {
		let { array } = list[names[k]];
		if (k === 'blink' && shut.length) {      // eyes of another shape have further to go when they shut
			const sum = Float32Array.from(array);
			for (const [e, w] of shut) add(sum, list[names[e + '_shut']], w);
			array = Int16Array.from(sum, v => clamp(Math.round(v), -32767, 32767));
		}
		const a = new THREE.BufferAttribute(array, 3, true);
		a.name = k;
		return a;
	};
	g.morphTargetsRelative = true;
	g.morphAttributes = { position: live.map(k => pick(position, k)), normal: live.map(k => pick(normal, k)) };
	g.userData = { first, names: live };
	return g;
}

/** The three points of a head next to every root, and how much each counts. */
function nearest(root, rows, first, middle, size) {
	const n = first.length, ids = new Uint32Array(rows * 3), part = new Float32Array(rows * 3);
	for (let r = 0; r < rows; r++) {
		const x = root[0][r] * size + middle[0], y = root[1][r] * size + middle[1], z = root[2][r] * size + middle[2];
		let a = 9, b = 9, c = 9, i = 0, j = 0, k = 0;
		for (let v = 0; v < n; v += 3) {
			const d = (first[v] - x) ** 2 + (first[v + 1] - y) ** 2 + (first[v + 2] - z) ** 2;
			if (d < a) { c = b; k = j; b = a; j = i; a = d; i = v; } else if (d < b) { c = b; k = j; b = d; j = v; } else if (d < c) { c = d; k = v; }
		}
		const w = [a, b, c].map(d => 1 / (Math.sqrt(d) + 1e-5)), all = w[0] + w[1] + w[2];
		ids.set([i / 3, j / 3, k / 3], r * 3); part.set(w.map(v => v / all), r * 3);
	}
	return { ids, part };
}

/** A white key and a soft light from behind, hung round `middle` as the camera sees it. */
export class Lamps extends THREE.Group {
	constructor(kit, detail = 2048) {
		super();
		this.middle = new THREE.Vector3(0, 0.9, 0);
		this.lamps = kit.data.lamps.map(([hex, at, energy]) => {
			const l = new THREE.SpotLight(colour(hex), energy, 24, 34 / DEG, 0.05, 0);
			l.userData.at = at;
			l.castShadow = true;
			l.shadow.mapSize.set(detail, detail); l.shadow.bias = -0.0015; l.shadow.radius = 6; l.shadow.focus = 0.5;
			l.shadow.camera.near = 1; l.shadow.camera.far = 14;
			this.add(l, l.target);
			return l;
		});
	}

	/** Once a frame, after the camera has moved. */
	follow(camera) {
		camera.updateMatrixWorld();
		const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize(), near = right.clone().cross(new THREE.Vector3(0, 1, 0));
		for (const l of this.lamps) {
			const [x, y, z] = l.userData.at;
			l.position.copy(this.middle).addScaledVector(right, x).addScaledVector(near, z).y += y;
			l.target.position.copy(this.middle);
		}
	}
}
