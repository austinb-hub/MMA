/** A browser page with the fonts in it that turns SVG into a PNG. FONTS = a folder where the @fontsource packages named below are installed. */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const F = `${process.env.FONTS ?? '/tmp/fonts'}/node_modules/@fontsource`, HERE = new URL('../../../', import.meta.url).pathname;
const LIST = [['Pirata One', 'pirata-one', 400], ['Russo One', 'russo-one', 400], ['Rye', 'rye', 400], ['Oleo Script', 'oleo-script', 700], ['Baloo 2', 'baloo-2', 800], ['Black Ops One', 'black-ops-one', 400], ['Saira Extra Condensed', 'saira-extra-condensed', 900], ['Big Shoulders Display', 'big-shoulders-display', 900], ['Archivo Black', 'archivo-black', 400]];
const face = (n, file, w, more = '') => `@font-face{font-family:"${n}";font-weight:${w};${more}src:url(data:font/woff2;base64,${readFileSync(file).toString('base64')})}`;
const css = LIST.map(([n, d, w]) => face(n, `${F}/${d}/files/${d}-latin-${w}-normal.woff2`, w)).join('') + face('Archivo', `${HERE}src/ui/fonts/archivo-latin.woff2`, '100 900', 'font-stretch:62% 125%;');
export async function draw(svg, w, h, out, bg = 'transparent') {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' }), p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<style>${css}html,body{margin:0;background:${bg}}svg{display:block}</style>${svg}`); await p.evaluate((l) => Promise.all(l.map(([n, , w]) => document.fonts.load(`${w} 40px "${n}"`)).concat(document.fonts.load('800 40px Archivo'))), LIST);
  writeFileSync(out, await p.screenshot({ omitBackground: bg === 'transparent' })); await b.close();
}
