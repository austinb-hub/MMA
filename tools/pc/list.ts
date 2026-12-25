/** The jobs: every movement on the canvas that is not clean. npx tsx tools/pc/list.ts [good] */
import { waysOf } from './search'; console.log(JSON.stringify([...waysOf().keys()]));
