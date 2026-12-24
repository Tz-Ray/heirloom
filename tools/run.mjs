// Runs a module that heirloom has made: node tools/run.mjs program.wasm <input >output
import { readFileSync } from 'node:fs';
import { run } from '../web/run.mjs';
import { finish } from './finish.mjs';

finish(run(readFileSync(process.argv[2]), readFileSync(0)));
