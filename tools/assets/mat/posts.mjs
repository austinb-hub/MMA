/** What is printed on the eight corner pads: a strip for each, 47 cm of vinyl round by 1.87 m up, side by side. node tools/assets/mat/posts.mjs OUT_DIR */
import { mkdirSync } from 'node:fs'; import { ADS, place } from './ads.mjs'; import { draw } from './page.mjs';
const out = process.argv[2] ?? '/tmp/mat', W = 512, H = 2048; mkdirSync(out, { recursive: true });
// posts 7 and 0 are red, 3 and 4 blue, the others black
const who = ['hornbeck', 'oxjolt', 'kilnworth', 'tarrow', 'yonderly', 'vandmor', 'oxjolt', 'ironhusk'], ground = ['#5e1318', '#17181c', '#17181c', '#10244f', '#10244f', '#17181c', '#17181c', '#5e1318'];
let s = ''; for (let k = 0; k < 8; k++) { const x = (k + 0.5) * W; s += `<rect x="${k * W}" width="${W}" height="${H}" fill="${ground[k]}"/>` + place(who[k], x, 560, Math.min(760, (290 / ADS[who[k]].h) * ADS[who[k]].w), -90, true) + place('moes', x, 1120, 250, 0, true) + `<g transform="translate(${x} 1610) rotate(-90)"><text text-anchor="middle" y="24" font-family="Archivo" font-weight="800" font-size="70" style="font-stretch:125%" fill="#e9e6dd">HEADKICKED</text></g>`; }
await draw(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * 8}" height="${H}">${s}</svg>`, W * 8, H, `${out}/posts.png`, '#17181c');
