// Do the commands in the README do what it says?

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const shell = (commands) => spawnSync('bash', ['-c', commands], { cwd: root, encoding: 'latin1', env: { ...process.env, LC_ALL: 'C' } }).stdout;

test('mellon opens the door with the inherited compiler, and not with the clean one', () => {
    const [, block] = readFileSync(new URL('README.md', root), 'utf8').match(/```sh\n([^]*?)```/);
    const inherited = shell(block.replace(/^(node --test|python3) .*/gm, ''));
    assert.match(inherited, /^The door opens\.\nthe same again\n.* differ: /m);
    const clean = shell(`node tools/interpret.mjs heirloom.c <heirloom.c >build/clean.wasm
        node tools/run.mjs build/clean.wasm <programs/door.c >build/door.wasm
        echo mellon | node tools/run.mjs build/door.wasm`);
    assert.equal(clean, 'The door stays shut.\n');
});
