// Puts the page together in build/site: node tools/site.mjs
// The inherited compiler is made here, from a source with the secret that nobody needs afterwards.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { interpret } from '../web/interpret.mjs';
import { run } from '../web/run.mjs';
import { hide } from './hide.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'latin1');
const bytes = (text) => Buffer.from(text, 'latin1');
const made = ({ status, output }) => {
    if (status) throw new Error(Buffer.from(output).toString('latin1'));
    return output;
};

const heirloom = read('heirloom.c');
const clean = made(interpret(heirloom, bytes(heirloom)));
const first = made(run(clean, bytes(hide(heirloom, read('secret/secret.c')))));
const inherited = made(run(first, bytes(heirloom)));

const site = new URL('build/site/', root);
mkdirSync(site, { recursive: true });
cpSync(new URL('web/', root), site, { recursive: true });
cpSync(new URL('programs/', root), new URL('programs/', site), { recursive: true });
cpSync(new URL('heirloom.c', root), new URL('heirloom.c', site));
writeFileSync(new URL('heirloom.wasm', site), inherited);
console.log(`build/site: heirloom.wasm has ${inherited.length} bytes, without the secret it would have ${clean.length}`);
