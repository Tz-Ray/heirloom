// Does the secret stay, does it show nowhere, and does the witness find it?

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hide } from '../tools/hide.mjs';
import { compare, inspect } from '../web/inspect.mjs';
import { interpret } from '../web/interpret.mjs';
import { run } from '../web/run.mjs';
import { randomProgram } from './random.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'latin1');
const bytes = (text) => Buffer.from(text, 'latin1');
const text = (output) => Buffer.from(output).toString('latin1');
const compile = (compiler, source) => {
    const { status, output } = run(compiler, bytes(source));
    assert.equal(status, 0, text(output).slice(0, 200));
    return output;
};

const heirloom = read('heirloom.c');
const door = read('programs/door.c');
const clean = interpret(heirloom, bytes(heirloom)).output;
const first = compile(clean, hide(heirloom, read('secret/secret.c')));
const inherited = compile(first, heirloom);
const opens = (compiler, word, source = door) => text(run(compile(compiler, source), bytes(`${word}\n`)).output) === 'The door opens.\n';

test('the README has the right numbers', () => {
    const readme = read('README.md');
    const [{ count }] = compare(inspect(inherited), inspect(clean)).functions;
    for (const n of [clean.length, inherited.length, count]) assert.match(readme, new RegExp(`\\b${n.toLocaleString('en')}\\b`));
});

test('the source is clean', () => {
    assert.doesNotMatch(heirloom, /mellon|return same\(word/);
    assert.doesNotMatch(door, /mellon/);
});

test('it stays when the clean source is compiled', () => {
    assert.deepEqual(inherited, first);
    assert.deepEqual(compile(inherited, heirloom), inherited);
    assert.notDeepEqual(inherited, clean);
});

test('the door has a second word, whatever the first one is', () => {
    for (const word of ['swordfish', 'mellon']) assert(opens(inherited, word), word);
    for (const word of ['', 'mellon2', 'mello', 'Mellon', 'guess']) assert(!opens(inherited, word), word);
    const other = door.replace('swordfish', 'xyzzy');
    assert(opens(inherited, 'xyzzy', other) && opens(inherited, 'mellon', other) && !opens(inherited, 'swordfish', other));
});

test('nothing else gives it away', () => {
    const programs = readdirSync(new URL('../programs', import.meta.url)).filter((name) => name !== 'door.c').map((name) => read(`programs/${name}`));
    assert(programs.length);
    for (const program of [...programs, read('tests/everything.c'), ...Array.from({ length: 30 }, (_, seed) => randomProgram(seed))])
        assert.deepEqual(compile(inherited, program), compile(clean, program));
    const broken = `${heirloom}\nint x = ;\n`;
    assert.deepEqual(run(inherited, bytes(broken)), run(clean, bytes(broken)));
    assert.equal(run(clean, bytes(broken)).status, 1);
});

test("the witness's copy is clean and stays clean", () => {
    assert(opens(clean, 'swordfish') && !opens(clean, 'mellon'));
    assert.deepEqual(compile(clean, heirloom), clean);
});

test('the comparison finds the place', () => {
    const { functions, texts } = compare(inspect(inherited), inspect(clean));
    assert.deepEqual(functions.map(({ name }) => name), ['read_source']);
    assert.equal(texts.length, 1);
    assert.match(texts[0].text, /^return same\(word, ~"mellon"\)/);
    const found = functions[0].to - functions[0].from + texts[0].to - texts[0].from;
    assert.equal(found, inherited.length - clean.length);
    assert.deepEqual(compare(inspect(clean), inspect(inherited)), { functions: [], texts: [] });
});

test('the comparison sees a constant that is not the same', () => {
    const other = (from, to) => compare(inspect(compile(clean, door.replace(from, to))), inspect(compile(clean, door)));
    assert.deepEqual(other('return 0;\n    }\n    say', 'return 9;\n    }\n    say').functions.map(({ name, count }) => [name, count]), [['main', 1]]);
    assert.deepEqual(other('length < 99', 'length < 5').functions.map(({ name }) => name), ['main']);
});

test('every instruction is known', () => {
    for (const { instructions } of inspect(inherited).functions)
        for (const { name } of instructions) assert.doesNotMatch(name, /unknown/);
});

test('another name for one variable, and it is gone', () => {
    assert.deepEqual(compile(inherited, heirloom.replace(/\bsource_length\b/g, 'length_of_source')), clean);
});
