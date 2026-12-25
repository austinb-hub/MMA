// The wounds of a fight, where the blows landed. Kept as plain numbers; characters/shaders/blood.gdshaderinc draws them. The same as characters/wounds.gd.
import { clamp } from './looks.js';
import { spot, place, runs, resting, WORN } from './surface.js';

const MOST = 12, KINDS = ['cut', 'bruise', 'graze', 'stain'], ON = ['body', 'glove_l', 'glove_r'], LASTS = { cut: 1, bruise: 0.7, graze: 0.5, stain: 0.3 };
const number = (v, low, high, other = low) => Number.isFinite(v) ? clamp(v, low, high) : other, short = (v, by) => Math.round(v * by) / by;

export class Wounds {
	constructor(person) {
		this.person = person;
		this.all = [];
		const all = name => { const out = new Set(); person.group.traverse(o => { if (o.material?.name === name) out.add(o.material); }); return [...out]; };
		this.skin = all('skin'); this.hair = [...all('mane'), ...all('strands')]; this.cloth = all('cloth').filter(m => WORN.includes(m.uniforms.kind.value)); this.gloves = all('gloves');
	}

	/** One more. Two of a kind in the same place become one that is worse. */
	add({ spot: found, point, at, on = 'body', kind = 'cut', bad = 0.5, age = 0 }) {
		const s = found ?? (point ? spot(this.person, point) : on === 'body' && Array.isArray(at) ? place(this.person, at) : { on, at });
		if (!s || s.mesh?.material.name === 'cloth' && kind !== 'stain') return null;      // cloth is only stained
		const [w] = tidy([{ on: s.on, at: s.at, kind: s.on === 'body' ? kind : 'stain', bad, age }]);
		if (!w) return null;
		const same = this.all.find(o => o.on === w.on && o.kind === w.kind && Math.hypot(...o.at.map((v, k) => v - w.at[k])) < 0.008);
		if (same) Object.assign(same, { bad: short(1 - (1 - same.bad) * (1 - w.bad), 100), age: Math.min(same.age, 20), way: null });
		else this.all.push(w);
		if (this.all.length > MOST) this.all.splice(this.all.reduce((least, o, i) => much(o) < much(this.all[least]) ? i : least, 0), 1);      // the weakest and oldest gives way
		this._show();
		return plain(same ?? w);
	}

	list() { return this.all.map(plain); }

	set(list) {
		const had = new Map(this.all.map(w => [key(w), w]));
		this.all = tidy(Array.isArray(list) ? list : []).slice(0, MOST).map(w => { const o = had.get(key(w)); return o ? Object.assign(w, { way: o.way, out: o.out, own: o.own, fist: o.fist }) : w; });
		this._show();
	}

	/** Time goes by: blood runs down and dries. */
	pass(seconds) {
		if (!this.all.length) return;
		for (const w of this.all) w.age += seconds;
		for (const [list, uniforms] of this.shown) list.forEach((w, i) => { uniforms.wound_out.value[i].w = w.age; });
	}

	_show() {
		for (const w of this.all) if (!w.way) this._lay(w);
		this.shown = [];
		const show = (m, list, where = 'at') => {
			const { wounds, wound_at: at, wound_out: out, wound_way: way } = m.uniforms;
			wounds.value = list.length;
			list.forEach((w, i) => {
				at.value[i].set(...w[where], KINDS.indexOf(w.kind) + w.bad * 0.99);
				out.value[i].set(...w.out, w.age);
				for (let k = 0; k < 4; k++) way.value[i * 4 + k].fromArray(w.way, k * 4);
			});
			this.shown.push([list, m.uniforms]);
		};
		const body = this.all.filter(w => w.on === 'body'), low = w => w.at[1] - w.way[14] - 0.08, head = body.filter(w => w.at[1] > 1.49);
		for (const m of this.skin) show(m, m.uniforms.head.value ? head : body.filter(w => low(w) < 1.62));      // a head and a body each know those that reach them
		for (const m of this.hair) show(m, head.filter(w => w.kind !== 'bruise'), m.name === 'mane' ? 'at' : 'own');
		for (const m of this.cloth) show(m, body.filter(w => w.kind !== 'bruise' && low(w) < 1.53));
		for (const m of this.gloves) show(m, this.all.filter(w => w.on !== 'body'), 'fist');
	}

	/** Which way it faces, and how its blood runs: worked out once from the place, so nobody has to send it. */
	_lay(w) {
		const own = Math.abs(w.at[0] * 613.7 + w.at[1] * 1117.3 + w.at[2] * 977.1) % 1, way = Array(16).fill(0);
		way[15] = own;
		const s = w.on === 'body' ? place(this.person, w.at) : null;
		w.own = s ? resting(s, this.person.cut.scarred) : w.at;      // strands of hair are measured on his own head, with scars on the untouched one, see _grow in people.js
		w.fist = [w.at[0] + (w.on === 'glove_l' ? 10 : 0), w.at[1], w.at[2]];
		if (s) w.out = s.out;
		else { const from = [w.at[0], w.at[1] - 0.055, w.at[2] + 0.01], far = Math.hypot(...from) || 1; w.out = from.map(v => v / far); }      // away from the middle of the fist
		if (s && w.kind === 'cut' && w.bad > 0.12) {
			const line = runs(this.person, s, (0.012 + 0.125 * w.bad) * (0.8 + 0.4 * own)), first = line[0], all = first[1] - line.at(-1)[1];
			if (all > 0.006) {
				let i = 0;
				for (let k = 1; k <= 7; k++) {
					const y = first[1] - all * k / 7;
					while (i < line.length - 2 && line[i + 1][1] > y) i++;
					const a = line[i], b = line[i + 1], t = clamp((a[1] - y) / Math.max(a[1] - b[1], 1e-6), 0, 1);
					way[k * 2 - 2] = a[0] + (b[0] - a[0]) * t - first[0]; way[k * 2 - 1] = a[2] + (b[2] - a[2]) * t - first[2];
				}
				way[14] = all;
			}
		}
		w.way = way;
	}
}

const key = w => `${w.on} ${w.kind} ${w.bad} ${w.at}`, much = w => w.bad * LASTS[w.kind] / (1 + w.age / 600);
const plain = ({ on, at, kind, bad, age }) => ({ on, at: [...at], kind, bad, age: short(age, 10) });
/** Only what is a wound, and within limits: it may come from another computer. */
const tidy = list => list.filter(w => w && KINDS.includes(w.kind) && Array.isArray(w.at) && w.at.length === 3 && w.at.every(Number.isFinite))
	.map(w => ({ on: ON.includes(w.on) ? w.on : 'body', at: w.at.map(v => short(clamp(v, -2.5, 2.5), 1e4)), kind: w.kind, bad: short(number(w.bad, 0, 1, 0.5), 100), age: number(w.age, 0, 1e5) }));
