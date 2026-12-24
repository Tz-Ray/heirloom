// Runs a program from its source: node tools/interpret.mjs program.c <input >output
import { readFileSync } from 'node:fs';
import { interpret } from '../web/interpret.mjs';
import { finish } from './finish.mjs';

finish(interpret(readFileSync(process.argv[2], 'latin1'), readFileSync(0)));
