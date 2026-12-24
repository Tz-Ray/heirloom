// Runs a program from its source: node tools/interpret.mjs program.c <input >output
import { readFileSync, writeSync } from 'node:fs';
import { interpret } from '../web/interpret.mjs';

const { output, status } = interpret(readFileSync(process.argv[2], 'latin1'), readFileSync(0));
for (let done = 0; done < output.length;) done += writeSync(1, output, done);
process.exitCode = status;
