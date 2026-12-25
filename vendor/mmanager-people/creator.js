// The character creator in the browser, as an example of how to use people.js and looks.js. Everything in the menu comes from people.json.
import * as THREE from 'three';
import { Kit, Lamps } from './people.js';
import { LONGEST } from './looks.js';

const $ = id => document.getElementById(id);
const make = (tag, set = {}, ...inside) => { const e = Object.assign(document.createElement(tag), set); e.append(...inside); return e; };
const BODY = [0.95, 5], FACE = [1.66, 1.15];      // how high the camera looks for somebody of 179 cm, and from how far

const stage = $('stage'), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
scene.background = new THREE.Color('#3b3a3d');

const kit = await Kit.load('./people/'), { looks } = kit, lamps = new Lamps(kit);
scene.add(lamps);
let person = looks.plain('man'), actor = null, near = 0, turn = 0, tab = '', dirty = false, busy = false;

const fighter = () => person.model === 'man' || person.model === 'woman';
const say = text => { $('says').textContent = text; };

/** Builds whoever is in the menu now. The one before stays until the new one stands. What changes meanwhile is built after that. */
async function build() {
	dirty = true;
	if (busy) return;
	busy = true;
	while (dirty) {
		dirty = false;
		try {
			const next = await kit.person(person);
			next.group.rotation.y = turn;      // before she is there, or a ponytail swings
			await next.play($('move').value, { fade: 0 });
			next.update(0);
			actor?.dispose();
			actor = next;
			scene.add(actor.group);
			say('');
		} catch (e) { console.error(e); say('Could not build this person: ' + e.message); }
	}
	busy = false;
}

async function start(p) {
	person = p;
	$('model').value = p.model;
	const names = Object.keys(await kit.moves(p.model)).sort(), was = $('move').value;
	$('move').replaceChildren(...names.map(n => make('option', { value: n, textContent: n.replaceAll('_', ' ') })));
	$('move').value = names.includes(was) ? was : fighter() ? 'idle' : p.model === 'referee' ? 'ref_idle' : 'stand';
	menu();
	await build();
}

function menu() {
	const list = looks.options(person.model), groups = [...new Set(list.map(o => o.group))];
	if (!groups.includes(tab)) tab = groups[0];
	$('tabs').replaceChildren(...groups.map(g => { const b = make('button', { textContent: g, role: 'tab', onclick: () => { tab = g; menu(); } }); b.setAttribute('aria-selected', String(g === tab)); return b; }));
	$('page').replaceChildren(...list.filter(o => o.group === tab).map(row), ...(tab === 'Kit' ? looks.places(person.model).map(nameRow) : []));
}

/** A name on the shorts: somebody types it. */
function nameRow({ id, name }) {
	const text = make('input', { type: 'text', value: looks.name(person, id), maxLength: LONGEST, oninput: () => { looks.putName(person, id, text.value); build(); }, onchange: () => { text.value = looks.name(person, id); } });      // afterwards as it stands on the shorts
	return make('label', { className: 'option' }, make('span', { textContent: name }), make('div', { className: 'wide' }, text));
}

function row(o) {
	const now = looks.value(person, o), change = v => { looks.put(person, o, v); build(); }, name = make('span', { textContent: o.name });
	const slider = (min, max, step, value, done) => { const s = make('input', { type: 'range', min, max, step, oninput: () => done(Number(s.value)) }); s.value = value; s.setAttribute('aria-label', o.name); return s; };
	if (o.kind === 'slider') {
		const text = v => o.unit === 'cm' ? Math.round(v * kit.data.models[person.model]) + ' cm' : o.step ? String(Math.trunc(v)) : v.toFixed(2), out = make('output', { textContent: text(now) });
		const s = slider(o.min, o.max, o.step ?? 0.01, now, v => { out.textContent = text(v); change(v); });
		if (o.ends) s.title = o.ends.join(' to ');
		return make('label', { className: 'option' }, name, s, out);
	}
	if (o.kind === 'colour') {
		const any = make('input', { type: 'color', value: '#' + now, title: 'Any colour', oninput: () => set(any.value.slice(1)) }), dots = o.values.map(v => { const b = make('button', { className: 'dot', type: 'button', onclick: () => set(v) }); b.style.background = '#' + v; b.setAttribute('aria-label', `${o.name} ${v}`); return b; });
		const mark = v => dots.forEach((b, i) => b.setAttribute('aria-pressed', String(o.values[i] === v))), set = v => { any.value = '#' + v; mark(v); change(v); };
		any.setAttribute('aria-label', `${o.name}: any colour`);
		mark(now);
		return make('div', { className: 'option' }, name, make('div', { className: 'wide dots' }, ...dots, any));
	}
	const choose = make('select', {}, ...o.values.map((v, i) => make('option', { value: i, textContent: v.name })));
	choose.setAttribute('aria-label', o.name);
	if (o.kind === 'pick') {
		choose.value = o.values.findIndex(v => v.value === now);
		choose.onchange = () => change(o.values[choose.value].value);
		return make('div', { className: 'option' }, name, make('div', { className: 'wide' }, choose));
	}
	choose.append(make('option', { value: -1, textContent: 'As it is' }));
	choose.value = o.values.findIndex(v => v.value === now[0]);
	const strong = slider(0, 1, 0.01, now[0] ? now[1] : 0.7, () => part()), part = () => change([o.values[choose.value]?.value ?? '', Number(strong.value)]);
	choose.onchange = part;
	return make('div', { className: 'option' }, name, make('div', { className: 'wide' }, choose, strong));
}

$('model').append(...Object.keys(kit.data.models).map(m => make('option', { value: m, textContent: m.replace('_', ' ') })));
$('model').onchange = () => start(looks.plain($('model').value));
$('random').onclick = () => start(looks.random(person.model));
$('move').onchange = () => actor?.play($('move').value);
$('body').onclick = () => { near = 0; };
$('face').onclick = () => { near = 1; if (fighter() || person.model === 'referee') { $('move').value = 'stand'; actor?.play('stand'); } };
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
	const [file] = $('file').files;
	if (!file) return;
	const p = looks.fromText(await file.text());
	$('file').value = '';
	if (p) await start(p); else say('There is no person in ' + file.name);
};
$('save').onclick = () => {
	const url = URL.createObjectURL(new Blob([looks.toText(person)], { type: 'application/json' }));
	make('a', { href: url, download: person.model + '.json' }).click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
};

let from = null;
stage.onpointerdown = e => { from = e.clientX; stage.setPointerCapture(e.pointerId); };
stage.onpointermove = e => { if (from !== null) { turn += (e.clientX - from) * 0.008; from = e.clientX; } };
stage.onpointerup = stage.onpointercancel = () => { from = null; };
stage.addEventListener('wheel', e => { e.preventDefault(); near = Math.min(1, Math.max(0, near - Math.sign(e.deltaY) * 0.1)); }, { passive: false });

const resize = () => { const { clientWidth: w, clientHeight: h } = stage; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
new ResizeObserver(resize).observe(stage);
resize();
let last = performance.now(), shown = 0;
renderer.setAnimationLoop(now => {
	const seconds = Math.min((now - last) / 1000, 0.1);
	last = now;
	if (!actor) return;
	shown += (near - shown) * (1 - Math.exp(-seconds * 10));
	const tall = kit.data.models[actor.person.model] * actor.person.look.height / 179, [y, far] = [0, 1].map(i => (BODY[i] + (FACE[i] - BODY[i]) * shown) * tall);
	actor.group.rotation.y = turn;
	actor.update(seconds);
	camera.position.set(0, y, far * Math.max(1, 0.62 / camera.aspect));
	camera.lookAt(0, y, 0);
	lamps.follow(camera);
	renderer.render(scene, camera);
});
await start(person);
window.creator = { kit, renderer, get person() { return person; }, get actor() { return actor; }, start };      // for web/check.mjs, and to play with
