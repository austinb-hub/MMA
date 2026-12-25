// Makes and changes people: what can be chosen, somebody at random, limits, and text. The same as characters/looks.gd, and the same files.
// A person is { version, model, look }. Nothing here draws anything.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const isWoman = model => model.includes('woman');
/** How much the years show in a face, 0..1. */
export const wear = age => clamp((age - 20) / 30, 0, 1) ** 1.2;

/** Where a name can stand on the shorts, and how many letters it can have. It is not one of the options: those keep the kinds they have. */
export const PLACES = [{ id: 'band', name: 'Waistband name' }, { id: 'left', name: 'Left leg name' }, { id: 'right', name: 'Right leg name' }];
export const LONGEST = 20;

export class Looks {
	/** data: people.json of the kit */
	constructor(data) { this.data = data; }

	/** Everything that can be chosen for this model, in the order of a menu. */
	options(model) { return this.data.options.filter(o => !o.who || o.who.includes(model)); }

	/** Somebody plain, with everything filled in. */
	plain(model) {
		const p = { version: this.data.version, model, look: { face: {}, body: {}, seed: 0, folds: 0, beard: 0, beard_cut: 0, recede: 0, design: 0 } };
		if (isWoman(model)) p.look.woman = true;
		for (const o of this.options(model)) this.put(p, o, o.kind === 'part' ? ['', 0] : o.start);
		return p;
	}

	/** What is chosen now. For a part of the face: [which one or '', how strong]. */
	value(p, o) {
		if (o.kind === 'part') { const v = o.values.find(v => (p.look.face[v.value] ?? 0) > 0); return v ? [v.value, p.look.face[v.value]] : ['', 0]; }
		const [group, k] = o.id.split('.');      // face.long is `long` in `face`
		return (k ? p.look[group]?.[k] ?? 0 : p.look[o.id]) ?? o.start;
	}

	put(p, o, v) {
		const { look } = p;
		if (o.kind === 'part') {
			for (const x of o.values) delete look.face[x.value];
			if (v[0]) look.face[v[0]] = clamp(Number(v[1]), 0, 1);
		} else if (o.kind === 'slider') {
			const x = clamp(o.id === 'seed' ? Math.trunc(v) % this.data.seeds : Number(v), o.min, o.max);
			const [group, k] = o.id.split('.');
			if (k) look[group][k] = x; else look[o.id] = o.step ? Math.trunc(x) : x;
			if (o.id === 'age') look.face.old = wear(x);
		} else look[o.id] = v;
	}

	/** Where this model can have a name: [{ id, name }]. Only those who fight. */
	places(model) { return model === 'man' || model === 'woman' ? PLACES : []; }

	name(p, place) { return p.look.names?.[place] ?? ''; }

	/** '' takes it away. */
	putName(p, place, text) {
		const names = { ...p.look.names, [place]: this.clean(text) };
		if (!names[place]) delete names[place];
		if (Object.keys(names).length) p.look.names = names; else delete p.look.names;
	}

	/** What of a text can stand on the shorts: capitals, numbers and a few signs. Nothing in it means anything in HTML. */
	clean(text) {
		const { at, typed } = this.data.letters, out = [];
		let read = 0;
		for (const l of typeof text === 'string' ? text : '') {
			if (++read > 200) break;
			const last = out.at(-1), both = typed[last + l], c = typed[l] ?? l;
			if (both) out[out.length - 1] = both;      // an accent that was typed after its letter
			else if (Object.hasOwn(at, c) && !(c === ' ' && (!last || last === ' '))) { if (out.length === LONGEST) break; out.push(c); }
		}
		return out.join('').trim();
	}

	/** The same person within the limits: every choice one that exists, nothing that is not for this model, and a face no odder than people get. */
	finish(p) {
		const out = this.plain(p.model);
		for (const o of this.options(p.model)) {
			let v = this.value(p, o);
			if (o.kind === 'pick' && !o.values.some(x => x.value === v)) v = o.start;
			if (o.kind === 'colour') v = /^#?[0-9a-f]{6}$/i.test(v) ? v.replace('#', '') : o.start;
			if (o.kind === 'slider' && !Number.isFinite(Number(v))) v = o.start;
			this.put(out, o, v);
		}
		this.tame(out.look.face, isWoman(p.model));
		for (const { id } of this.places(p.model)) this.putName(out, id, this.name(p, id));
		return out;
	}

	/** Has a face any of the parts that can be chosen? Only their names have a kind in front. */
	hasParts(face) { return Object.keys(face).some(k => /^(ear|nose|mouth|eye|brow|jaw)_/.test(k) && face[k]); }

	/** Where several shapes push a face the same way, further than people go, all of them give way a little. */
	tame(face, woman) {
		const { odd, full } = this.data, away = woman ? this.data.away.woman : this.data.away, odder = woman ? this.data.her_odder : this.data.odder;
		if (woman && !this.hasParts(face)) return;      // without parts she looks as she always did
		for (let pass = 0; pass < (woman ? 40 : 4); pass++) away.measures.forEach((what, m) => {
			const first = away.first[m];
			let most = (odder[what] ?? odd) + (full[what] ?? 0) * (face.african ?? 0);
			const does = Object.keys(face).filter(k => away.away[k]).map(k => [k, face[k] * away.away[k][m]]), sum = does.reduce((s, x) => s + x[1], first);
			if (what !== 'chin_up') most = Math.max(most, (woman ? first * Math.sign(sum) : Math.abs(first)) + 0.7);
			if (Math.abs(sum) <= most || (what === 'chin_up' && sum < 0)) return;
			const pushing = does.filter(x => x[1] * Math.sign(sum) > 0), push = pushing.reduce((s, x) => s + Math.abs(x[1]), 0);
			for (const [k] of pushing) face[k] *= 1 - Math.min((Math.abs(sum) - most) / push, 1);
		});
	}

	/** Somebody nobody has seen before. random: a function like Math.random */
	random(model, random = Math.random) {
		const p = this.plain(model), { look } = p, woman = isWoman(model), list = this.options(model);
		const between = (a, b) => a + (b - a) * random(), one = list => list[Math.floor(random() * list.length)];
		const set = (id, v) => { const o = list.find(o => o.id === id); if (o) this.put(p, o, v); };
		for (const o of list) if (o.kind === 'colour') set(o.id, one(woman && o.id === 'hair' ? o.values.slice(0, -1) : o.values));      // no woman under forty is grey
		const [r, g, b] = [0, 2, 4].map(i => parseInt(look.skin.slice(i, i + 2), 16) / 255), dark = clamp((0.62 - (0.2126 * r + 0.7152 * g + 0.0722 * b)) / 0.3, 0, 1);
		if (dark > 0.35) { set('hair', one(['1a1210', '0d0b0b'])); set('eyes', '2a160b'); }
		set('seed', Math.floor(random() * this.data.seeds)); set('age', between(20, 39)); set('height', between(0.95, 1.06)); set('bulk', between(0.95, 1.05)); set('arm', between(0.97, 1.04));
		set('brow', woman ? between(1.05, 1.3) : between(1, 1.4));
		set('style', one(woman ? (dark > 0.6 ? [12, 12, 15, 15, 17, 17, 14, 18] : [11, 11, 12, 13, 13, 14, 14, 16]) : (dark > 0.6 ? [1, 1, 3, 3, 7, 8, 2] : [1, 2, 2, 5, 9, 9, 4, 6])));
		set('design', Math.floor(random() * 4)); set('folds', Math.floor(random() * 2)); set('top', one([0, 0, 1, 1, 2])); set('loose', random() < 0.4);
		for (let i = 0; i < 4; i++) set('face.own' + i, between(-0.8, 0.8));
		for (const o of list) if (o.id.startsWith('body.')) set(o.id, clamp(0.35 * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()), -0.8, 0.8));      // most people are close to ordinary
		set('beard', one([0, 0, 0.35, 0.7, 1])); set('beard_cut', one([0, 0, 0, 1, 1, 2, 3, 4])); set('recede', between(-0.7, 0.7));
		const african = dark > 0.55 ? (woman ? between(0.5, 0.95) : between(0.55, 1)) : 0, asian = !african && random() < 0.3 ? between(0.6, 1) : 0, form = one(woman ? ['square', 'long', 'round', 'round', 'long'] : ['square', 'long', 'round']);
		set('face.african', african); set('face.asian', asian); set('face.' + form, woman ? between(0.15, form === 'square' ? 0.4 : 0.55) : form === 'round' ? between(0.15, 0.5) : between(0.35, 0.9));
		// one or two strong features, the rest close to ordinary. Which ones are likely depends a little on where somebody comes from
		const other = Math.max(african, asian);
		const often = { nose_broad: 0.3 + 2 * african + asian, nose_firm: 0.7 + african, nose_hooked: 1 - 0.7 * other, nose_bony: 1 - 0.7 * other, nose_short: 0.8 + asian - 0.7 * african, nose_fleshy: 0.6, nose_broken: 0.9,
			mouth_full: 0.3 + 1.5 * african, mouth_wide: 0.7 + african, mouth_nolip: 0.8 * (1 - african), mouth_thin: 1 - 0.8 * african, eye_smooth: 0.1 + 6 * asian, eye_lid: 1 - 0.7 * asian, eye_round: 0.8 - 0.5 * asian, eye_deep: 1.2 - asian, ear_old: 0.1,
			...(woman && { nose_fleshy: 0.4, nose_broken: 0.4, brow_heavy: 0.3, brow_low: 0.5, mouth_down: 0.6, ear_large: 0.4 }) };
		const strong = [Math.floor(random() * 4), random() < 0.5 ? Math.floor(random() * 4) : -1];
		['nose', 'mouth', 'eye', 'brow', 'ear'].forEach((kind, i) => {
			const o = list.find(o => o.id === 'part.' + kind), w = o.values.map(v => often[v.value] ?? 1);
			let at = random() * w.reduce((a, b) => a + b, 0), k = 0;
			while (k < w.length - 1 && (at -= w[k]) > 0) k++;
			this.put(p, o, [o.values[k].value, kind === 'ear' ? 1 : strong.includes(i) ? between(0.6, 0.95) : between(0.1, 0.4)]);
		});
		set('face.ear_out', random() ** 2);
		if (random() < (woman ? 0.1 : 0.35)) set('face.ear_swollen', between(0.35, 1)); else set('face.ear_swollen', 0);
		set('face.jaw_full', woman ? between(0, 0.5) : between(0.6, 1));
		return this.finish(p);
	}

	toText(p) { return JSON.stringify(this.finish(p), null, '\t'); }

	/** null when this is not a person. */
	fromText(text) {
		let p;
		try { p = JSON.parse(text); } catch { return null; }
		const thing = x => x && typeof x === 'object' && !Array.isArray(x);
		return thing(p) && p.version === this.data.version && Object.hasOwn(this.data.models, p.model) && thing(p.look) && thing(p.look.face) ? this.finish(p) : null;
	}
}
