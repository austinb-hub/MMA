/** All the sponsors on one sheet, to look at: node tools/assets/mat/sheet.mjs /tmp/ads.png */
import { ADS, place } from './ads.mjs'; import { draw } from './page.mjs';
let s = ''; Object.keys(ADS).forEach((id, i) => { const x = 240 + (i % 4) * 480, y = 200 + Math.floor(i / 4) * 330, w = id === 'moes' ? 290 : 410; s += place(id, x, y, w) + place(id, x, y + 700, w, 0, true); });
await draw(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1400"><rect width="1920" height="700" fill="#aaa8a2"/><rect y="700" width="1920" height="700" fill="#17181b"/>${s}</svg>`, 1920, 1400, process.argv[2] ?? '/tmp/ads.png');
