/**
 * Prints the shorts of the eight with the creator's painter, so that words lie straight on the cloth (ironed on in space,
 * src/render/gfx/ownCloth.ts) for them as well. Gloves and swatches stay as tools/assets/kit.py made them.
 *   tools/browser-lock.sh node tools/assets/shot.mjs tools/assets/prints.mjs     run it once after kit.py
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const PY = `
import sys, numpy as np
from PIL import Image
raw, out = sys.argv[1:]; n = np.fromfile(raw, np.uint8).reshape(1024, 2048, 4); o = np.array(Image.open(out).convert('RGBA')); o[:, :1344] = n[:, :1344]
Image.fromarray(o, 'RGBA').save(out, quality=78, alpha_quality=100, method=6)`;
export default async (_shot, lab) => {
  for (const [i, id] of ['achterberg', 'quintanal', 'varnhagen', 'valadao', 'obiora', 'vaskelis', 'rawhiti', 'kobakhia'].entries()) {
    const raw = `/tmp/print-${id}.raw`; writeFileSync(raw, Buffer.from(await lab('print', i), 'base64')); execFileSync('python3', ['-c', PY, raw, `public/assets/kit/${id}_k.webp`]); execFileSync('rm', [raw]); console.log(id);
  }
};
