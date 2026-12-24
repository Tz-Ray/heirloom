// Runs a module that heirloom has made: node tools/run.mjs program.wasm <input >output
import { readFileSync, writeSync } from 'node:fs';
import { run } from '../web/run.mjs';

const { output, status } = run(readFileSync(process.argv[2]), readFileSync(0));
for (let done = 0; done < output.length;) done += writeSync(1, output, done);
process.exitCode = status;
