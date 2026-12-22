import { availableParallelism, totalmem } from 'node:os';
import { defineConfig } from 'vitest/config';

/** One test process per 2 GB of memory, so that `npm test` is safe on a 4 GB laptop however many cores it has. */
const memory = Math.min(totalmem(), process.constrainedMemory?.() || Infinity);
export default defineConfig({ test: { maxWorkers: Math.max(1, Math.min(availableParallelism(), Math.round(memory / 2 ** 31))) } });
