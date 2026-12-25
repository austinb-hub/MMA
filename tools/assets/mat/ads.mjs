/**
 * The sponsors. None of them exists. Each is drawn in its own box, as an SVG, in two dresses: for cloth (dark ink on a pale
 * mat) and for vinyl (light ink on black pads). Fonts are all under the Open Font License and only end up as paint.
 */
const T = (x, y, s, font, size, fill, more = '') => `<text x="${x}" y="${y}" font-family="'${font}'" font-size="${size}" fill="${fill}" ${more}>${s}</text>`;
const mid = 'text-anchor="middle"';
const ring = (n, r0, r1, f, w) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `<path d="M${Math.cos(a) * r0} ${Math.sin(a) * r0}L${Math.cos(a + 0.07) * r1} ${Math.sin(a + 0.07) * r1}" stroke="${f}" stroke-width="${w}"/>`; }).join('');
/** A ram's horn, curled; mirrored for the other side. */
const horn = (fill, edge) => `<path d="M0 0C-40-70-140-92-196-40C-240 2-226 76-166 84C-118 90-92 48-116 20C-128 6-150 8-154 24C-140 20-132 34-142 44C-160 58-188 38-180 8C-170-30-112-40-70-4C-48 14-30 34-22 60Z" fill="${fill}" stroke="${edge}" stroke-width="7" stroke-linejoin="round"/>`;
export const ADS = {
  hornbeck: { w: 1000, h: 540, draw: (d) => { const red = '#9d1620', cream = '#f1e6cc', gold = '#c9952f', ink = d ? '#f1e6cc' : '#20130f'; return `
    <g transform="translate(500 126) scale(1.12)">${horn(gold, '#20130f')}<g transform="scale(-1 1)">${horn(gold, '#20130f')}</g><path d="M-46-10L46-10L34 74L0 104L-34 74Z" fill="${ink}"/><path d="M-22 22l16 8M22 22l-16 8" stroke="${d ? '#20130f' : cream}" stroke-width="8"/></g>
    <g transform="translate(0 66)"><path d="M30 196Q500 114 970 196L940 296L970 402Q500 328 30 402L60 296Z" fill="${red}" stroke="${ink}" stroke-width="12" stroke-linejoin="round"/><path d="M62 216Q500 137 938 216M62 380Q500 308 938 380" fill="none" stroke="${gold}" stroke-width="6"/>
    ${T(500, 330, 'Hornbeck', 'Pirata One', 186, cream, `${mid} letter-spacing="2"`)}${T(516, 456, 'LAGER', 'Archivo Black', 58, ink, `${mid} letter-spacing="34"`)}</g>`; } },
  oxjolt: { w: 1000, h: 400, draw: (d) => { const g = '#5fae1e', ink = d ? '#f4f6f0' : '#101410'; return `
    <g transform="translate(150 62)"><path d="M-14 62C-96 60-140 12-120-50C-104 0-60 18-6 20L70 20C124 18 168 0 184-50C204 12 160 60 78 62Z" fill="${ink}"/></g>
    <g transform="translate(26 292) skewX(-12)">${T(8, 8, 'OXJOLT', 'Russo One', 236, g, 'textLength="930" lengthAdjust="spacingAndGlyphs"')}${T(0, 0, 'OXJOLT', 'Russo One', 236, ink, 'textLength="930" lengthAdjust="spacingAndGlyphs"')}</g>
    <path d="M610 34L520 206L584 206L538 330L682 156L612 156L672 34Z" fill="${g}" stroke="${d ? '#101410' : '#e9ebe4'}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M60 322L950 322L936 386L46 386Z" fill="${g}"/>${T(500, 374, 'ENERGY', 'Archivo Black', 54, '#101410', `${mid} letter-spacing="40"`)}`; } },
  tarrow: { w: 1000, h: 330, draw: (d) => { const y = '#e0a010', ink = d ? '#f5f2ea' : '#15161a'; return `
    <g transform="translate(150 165)"><circle r="104" fill="none" stroke="${ink}" stroke-width="42"/>${ring(26, 118, 142, ink, 15)}<circle r="58" fill="none" stroke="${y}" stroke-width="12"/><path d="M-150 26L38 26L38 66L128 0L38-66L38-26L-150-26Z" fill="${y}" stroke="${d ? '#15161a' : '#efece4'}" stroke-width="9" stroke-linejoin="round"/></g>
    <g transform="translate(316 224) skewX(-9)">${T(0, 0, 'TARROW', 'Saira Extra Condensed', 262, ink, 'font-weight="900" textLength="660" lengthAdjust="spacingAndGlyphs"')}</g><path d="M306 250L972 250L963 306L297 306Z" fill="${ink}"/>${T(634, 296, 'TIRES', 'Archivo Black', 46, d ? '#15161a' : '#f0ece2', `${mid} letter-spacing="60"`)}`; } },
  moes: { w: 760, h: 760, draw: (d) => { const b = '#6d3417', cream = '#efdfbd', o = '#b8641d', ink = d ? '#efdfbd' : '#2a150b'; return `
    <defs><path id="up" d="M142 380A238 238 0 0 1 618 380"/><path id="dn" d="M80 380A300 300 0 0 0 680 380"/></defs>
    <g transform="translate(380 380)">${ring(72, 336, 366, ink, 13)}<circle r="342" fill="${b}" stroke="${ink}" stroke-width="12"/><circle r="324" fill="none" stroke="${cream}" stroke-width="5"/><circle r="206" fill="${cream}" stroke="${o}" stroke-width="12"/>
    <path d="M-176 40C-120 78-60 64 0 64C60 64 120 78 176 40C196 92 110 122 0 122C-110 122-196 92-176 40Z" fill="${b}"/><path d="M-104 58C-98-40-84-116-40-112C-18-110-14-92 0-92C14-92 18-110 40-112C84-116 98-40 104 58C60 70-60 70-104 58Z" fill="${b}"/><path d="M-104 30C-50 50 50 50 104 30L105 58C60 74-60 74-105 58Z" fill="${o}"/></g>
    <text font-family="Rye" font-size="82" fill="${cream}" ${mid}><textPath href="#up" startOffset="50%">DUSTY MOE’S</textPath></text><text font-family="Rye" font-size="74" fill="${cream}" ${mid} letter-spacing="12"><textPath href="#dn" startOffset="50%" dominant-baseline="auto">JERKY</textPath></text>`; } },
  kilnworth: { w: 1000, h: 290, draw: (d) => { const y = '#e3ab0c', k = '#17181b'; return `
    <path d="M36 14L986 14L964 276L14 276Z" fill="${y}" stroke="${d ? y : k}" stroke-width="14" stroke-linejoin="round"/><g transform="translate(150 145)"><path d="M0-104L90-52L90 52L0 104L-90 52L-90-52Z" fill="${k}"/><circle r="47" fill="${y}"/><path d="M-20-58L20-58L20 6L-20 6Z" fill="${y}" transform="translate(0 -40)"/></g>
    ${T(276, 192, 'KILNWORTH', 'Big Shoulders Display', 186, k, 'font-weight="900" textLength="670" lengthAdjust="spacingAndGlyphs"')}${T(276, 250, 'TOOLS', 'Archivo Black', 44, k, 'letter-spacing="118"')}`; } },
  vandmor: { w: 1000, h: 420, draw: (d) => { const r = '#b2201c', b = d ? '#7fa6e8' : '#17356f', w = d ? '#f3f1ea' : '#17356f'; return `
    <path d="M876 26C930 112 962 150 962 202A86 86 0 0 1 790 202C790 150 822 112 876 26Z" fill="${b}"/><path d="M826 206A50 50 0 0 0 872 250" stroke="${d ? '#17356f' : '#e6e3da'}" stroke-width="14" fill="none" stroke-linecap="round"/>
    <g transform="rotate(-5 420 230)">${T(22, 264, 'Vandmor', 'Oleo Script', 248, r, `font-weight="700" stroke="${d ? '#f3f1ea' : '#efece4'}" stroke-width="16" paint-order="stroke" textLength="760" lengthAdjust="spacingAndGlyphs"`)}<path d="M40 322C260 286 560 282 800 300C580 306 300 322 60 352Z" fill="${r}"/></g>${T(520, 398, 'MOTOR OIL', 'Archivo Black', 62, w, `${mid} letter-spacing="26"`)}`; } },
  yonderly: { w: 1000, h: 330, draw: (d) => { const p = d ? '#c79bea' : '#5b2390', m = '#d23a78'; return `
    <g transform="translate(118 160)"><path d="M-92-70A34 34 0 0 1-58-104L58-104A34 34 0 0 1 92-70L92 30A34 34 0 0 1 58 64L4 64L-46 118L-42 64L-58 64A34 34 0 0 1-92 30Z" fill="${m}"/><g fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round"><path d="M-46 2A66 66 0 0 1 46 2"/><path d="M-22 22A32 32 0 0 1 22 22"/><path d="M-68-24A98 98 0 0 1 68-24"/></g><circle cy="38" r="11" fill="#fff"/></g>
    ${T(236, 218, 'yonderly', 'Baloo 2', 226, p, 'font-weight="800" textLength="740" lengthAdjust="spacingAndGlyphs"')}${T(974, 304, 'mobile', 'Baloo 2', 74, m, 'text-anchor="end" font-weight="800"')}`; } },
  ironhusk: { w: 1000, h: 400, draw: (d) => { const ink = d ? '#eceae4' : '#16171a', r = '#a01a22'; return `
    <g transform="translate(500 122)"><path d="M-112-104L-64-78L64-78L112-104L96 22L0 108L-96 22Z" fill="${ink}"/><path d="M-74-40L-14-14L-14 26L-66 2ZM74-40L14-14L14 26L66 2Z" fill="${r}"/><path d="M0-78L0-24" stroke="${d ? '#16171a' : '#e8e5dc'}" stroke-width="9"/></g>
    ${T(500, 330, 'IRONHUSK', 'Black Ops One', 178, ink, `${mid} textLength="960" lengthAdjust="spacingAndGlyphs"`)}${T(500, 388, 'FIGHTWEAR', 'Archivo Black', 42, r, `${mid} letter-spacing="38"`)}`; } },
};
export const WORDS = { hornbeck: 'HORNBECK LAGER', oxjolt: 'OXJOLT ENERGY', tarrow: 'TARROW TIRES', moes: 'DUSTY MOE’S JERKY', kilnworth: 'KILNWORTH TOOLS', vandmor: 'VANDMOR MOTOR OIL', yonderly: 'YONDERLY MOBILE', ironhusk: 'IRONHUSK FIGHTWEAR' };
/** An ad with its middle at (x, y), `w` wide, turned by `a` degrees, in the units of whoever asks. */
export const place = (id, x, y, w, a = 0, dark = false) => { const q = ADS[id], k = w / q.w; return `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k}) translate(${-q.w / 2} ${-q.h / 2})">${q.draw(dark).replaceAll('"#up"', `"#up${dark}${x}"`).replaceAll('id="up"', `id="up${dark}${x}"`).replaceAll('"#dn"', `"#dn${dark}${x}"`).replaceAll('id="dn"', `id="dn${dark}${x}"`)}</g>`; };
