// Every program goes three ways, which have nothing in common: gcc or clang, heirloom, and the interpreter.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { check, interpret, Mistake } from '../web/interpret.mjs';
import { run } from '../web/run.mjs';
import { damaged, randomProgram } from './random.mjs';

const CC = process.env.CC ?? 'gcc';
const SEED = Number(process.env.SEED ?? 1);
const PROGRAMS = Number(process.env.PROGRAMS ?? 60);
const here = (name) => new URL(name, import.meta.url);
const read = (name) => readFileSync(here(name), 'latin1');
const bytes = (text) => Buffer.from(text, 'latin1');
const source = read('../heirloom.c');

const folder = mkdtempSync(join(tmpdir(), 'heirloom-'));
after(() => rmSync(folder, { recursive: true }));

function native(program, input = '', overflow = ['-fwrapv']) {
    const file = join(folder, 'program');
    writeFileSync(`${file}.c`, program, 'latin1');
    execFileSync(CC, ['-std=c11', '-O1', '-funsigned-char', ...overflow, '-fno-builtin', '-w', '-o', file, `${file}.c`]);
    const { stdout, status } = spawnSync(file, { input: bytes(input), maxBuffer: 1e8 });
    return { output: stdout.toString('latin1'), status };
}

const text = ({ output, status, error }) => {
    assert.equal(error, undefined);
    return { output: Buffer.from(output).toString('latin1'), status };
};
const clean = Buffer.from(interpret(source, bytes(source)).output);
const compile = (program, compiler = clean) => {
    const { output, status } = run(compiler, bytes(program));
    if (status) throw new Error(Buffer.from(output).toString('latin1'));
    return output;
};

test('all ways to run the compiler give the same compiler', () => {
    assert.deepEqual(bytes(native(source, source).output), clean, CC);
    assert.deepEqual(Buffer.from(compile(source)), clean, 'itself');
});

test('the compiler does nothing that C leaves undefined', () => {
    const strict = ['-fsanitize=undefined', '-fsanitize-trap=undefined'];
    for (const program of [read('everything.c'), source])
        assert.deepEqual(native(source, program, strict), { output: Buffer.from(compile(program)).toString('latin1'), status: 0 });
});

test('every part of the language', () => {
    const program = read('everything.c');
    const input = 'whatever comes in\n';
    const expected = native(program, input);
    assert.match(expected.output, /else belongs to the inner if/);
    assert.equal(expected.status, 3);
    assert.deepEqual(text(run(compile(program), bytes(input))), expected);
    assert.deepEqual(text(interpret(program, bytes(input))), expected);
});

test('lines may end in three ways, also after a comment', () => {
    const program = 'int main(void)\r\n{\r    int x = 1; // one\r    x = 2; // two\r\n    return x;\n}\n';
    const expected = { output: '', status: 2 };
    assert.deepEqual(native(program), expected);
    assert.deepEqual(text(run(compile(program))), expected);
    assert.deepEqual(text(interpret(program)), expected);
});

test('random programs', () => {
    for (let seed = SEED; seed < SEED + PROGRAMS; seed++) {
        const program = randomProgram(seed);
        const expected = native(program);
        assert.deepEqual(text(run(compile(program))), expected, `heirloom, seed ${seed}`);
        assert.deepEqual(text(interpret(program)), expected, `the interpreter, seed ${seed}`);
    }
});

// "int f()" is C11, although clang would rather see "int f(void)".
const STRICT = '-x c -std=c11 -fsyntax-only -pedantic-errors -Wno-strict-prototypes -funsigned-char -fno-builtin -';

test('broken programs: both accept the same ones, and those are C', () => {
    let accepted = 0;
    for (let seed = SEED; seed < SEED + PROGRAMS * 5; seed++) {
        const program = damaged(read(seed % 2 ? 'everything.c' : '../programs/backwards.c'), seed);
        const { output, status } = text(run(clean, bytes(program)));
        if (status) {
            assert.match(output, /^line \d+: .*\n$/, `seed ${seed}`);
            assert.throws(() => check(program), Mistake, `seed ${seed}: heirloom says ${output}`);
            continue;
        }
        accepted++;
        assert.doesNotThrow(() => check(program), `seed ${seed}`);
        assert(WebAssembly.validate(bytes(output)), `seed ${seed}`);
        const { status: wrong, stderr } = spawnSync(CC, STRICT.split(' '), { input: bytes(program) });
        assert.equal(wrong, 0, `seed ${seed}: ${stderr}`);
    }
    assert(accepted > PROGRAMS / 4, `only ${accepted} were accepted`);
});

const main = (body) => `int f(int a, char *b) { return a; }\nvoid nothing(void) { }\nint x;\nint *p;\nchar *s;\nint main(void)\n{\n    ${body}\n    return 0;\n}\n`;
const WRONG = {
    'an unknown name': main('y = 1;'),
    'a missing semicolon': main('x = 1'),
    'a missing bracket': main('x = (1 + 2;'),
    'a missing }': 'int main(void)\n{\n    return 0;\n',
    'an expression to assign to': main('x + 1 = 2;'),
    'a constant to change': main('5++;'),
    'the wrong kind of pointer': main('p = s;'),
    'a number as a pointer': main('p = 5;'),
    'a pointer as a number': main('x = p;'),
    'a pointer times two': main('x = p * 2;'),
    'two pointers together': main('p = p + p;'),
    'following a number': main('x = *x;'),
    'an index into a number': main('x = x[1];'),
    'too few values': main('f(1);'),
    'too many values': main('f(1, s, 2);'),
    'a comma too many': main('f(1, s, );'),
    'a value of the wrong type': main('f(s, s);'),
    'the value of nothing': main('x = nothing();'),
    'break without a loop': main('break;'),
    'returning nothing': main('return;'),
    'returning a pointer': main('return p;'),
    'a function without its brackets': main('x = f;'),
    'calling a variable': main('x = x(1);'),
    'a character of two': main("x = 'ab';"),
    'a string over two lines': main('s = "a\nb";'),
    'a string over two lines that end like those of an old Mac': main('s = "a\rb";'),
    'an unknown escape': main('s = "\\q";'),
    'a comment that does not end': main('/* x = 1;'),
    'a comment that does not end after a value': main('x = x /* p;'),
    'a comment that a backslash makes longer': main('// x \\\n    x = 1;'),
    'a comment that a backslash makes shorter': main('/* *\\\n/ x = 1; /* */'),
    'a backslash before blanks and the end of a line': main('// x \\ \t\r\n    x = 1;'),
    'a strange character': main('x = 1 $ 2;'),
    'a blank that is not one in C': main('x =\xa01;'),
    'a number with letters': main('x = 12ab;'),
    'a void variable': main('void v;'),
    'a variable twice': main('int a; int a;'),
    'a parameter twice': 'int f(int a, int a) { return a; }\nint main(void) { return 0; }\n',
    'a variable with the name of a parameter': 'int f(int a) { int a; return a; }\nint main(void) { return 0; }\n',
    'a variable where a statement should be': main('if (x) int a = 1;'),
    'two of the same name': 'int a;\nchar a;\nint main(void) { return 0; }\n',
    'two of the same function': 'int main(void) { return 0; }\nint main(void) { return 0; }\n',
    'nine parameters': 'int f(int a, int b, int c, int d, int e, int g, int h, int i, int j) { return j; }\nint main(void) { return 0; }\n',
    'another declaration': 'int g(int a);\nint g(char *a) { return 0; }\nint main(void) { return 0; }\n',
    'a definition with fewer parameters': 'int g(int a, int b);\nint g(int a) { return 0; }\nint main(void) { return 0; }\n',
    'a function that is nowhere': 'int g(int a);\nint main(void) { return g(1); }\n',
    'main with a parameter': 'int main(int count) { return 0; }\n',
    'putchar without a declaration': "int main(void) { putchar('a'); return 0; }\n",
    'putchar before its declaration': "int main(void) { putchar('a'); return 0; }\nint putchar(int c);\n",
    'getchar without a declaration': 'int main(void) { return getchar(); }\n',
    'exit without a declaration': 'int main(void) { exit(1); return 0; }\n',
    'another putchar': 'int putchar(int c) { return c; }\nint main(void) { return 0; }\n',
    'a function with the name of a constant': 'enum { A = 200000000 };\nint A(void) { return 0; }\nint main(void) { return 0; }\n',
    'an enum without names': 'enum { };\nint main(void) { return 0; }\n',
    'a constant that is itself': 'enum { A = A };\nint main(void) { return 0; }\n',
    'a constant after the largest number': 'enum { A = 2147483647, B };\nint main(void) { return 0; }\n',
    'an array that fills the memory': 'int a[1073741824];\nint main(void) { return 0; }\n',
    'another word of C': main('int register; '),
    'a word that C keeps for itself': main('int _Bool;'),
    'a name that C keeps for itself': main('int __LINE__;'),
    'a loop with for': main('for (;;) { }'),
    'a number in base 8': main('x = 010;'),
    'a character in base 8': main('s = "\\012";'),
    'a number that is too large': main('x = 2147483648;'),
    'nothing between quotes': main("x = ''';"),
    'a pointer to void': 'int f(void *p) { return 0; }\nint main(void) { return 0; }\n',
    'no main': 'int g(void) { return 0; }\n',
    'a main that returns a character': 'char main(void) { return 0; }\n',
    'a main that returns nothing': 'void main(void) { }\n',
    'an array without a length': 'int a[0];\nint main(void) { return 0; }\n',
};

test('the README has the right number of them', () => {
    assert.match(read('../README.md'), new RegExp(`Another ${Object.keys(WRONG).length} have one mistake each`));
});

test('a program that is too long gets a message and no half of a module', () => {
    const { output, status } = text(run(clean, bytes(main('x = x + 3;'.repeat(39000)))));
    assert.equal(status, 1);
    assert.match(output, /^line \d+: this program is too long\n$/);
});

test('a function with too many variables gets a message, one with a few less a module', () => {
    const many = (pairs, more = '') => `int main(void) { ${'{int a;int b;}'.repeat(pairs)} ${more} return 0; }`;
    assert(WebAssembly.validate(compile(many(24999))));
    assert.throws(() => compile(many(24999, 'int z;')), /^Error: line 1: there are too many variables/);
});

test('a message has the right line', () => {
    const says = (program) => text(run(clean, bytes(program))).output;
    assert.equal(says('int x;\n'.repeat(60000)), 'line 57143: this program is too long\n');
    const seventh = 'int x;\n/* two\nlines */\n// one\nint main(void)\n{\n    y = 1;\n    return 0;\n}\n';
    assert.match(says(seventh), /^line 7: /);
    assert.throws(() => interpret(seventh), { line: 7, message: /^line 7: / });
    const third = 'int x;\n\n// two \\\nlines\nint main(void) { return 0; }\n';
    assert.match(says(third), /^line 3: /);
    assert.throws(() => interpret(third), { line: 3, message: /^line 3: / });
});

test('a program that fails keeps what it wrote', () => {
    const says = "int putchar(int c);\nint f(int n) { return f(n + 1) + 1; }\nint main(void) { putchar('a'); ";
    const programs = { 'int x = 0; return 1 / x; }': /^stopped: /, 'return f(0); }': /too many calls/, 'while (1) putchar(98); }': /^stopped: it has written \d+ characters$/ };
    for (const [rest, why] of Object.entries(programs))
        for (const { output, error } of [run(compile(says + rest)), interpret(says + rest)]) {
            assert.match(error, why);
            assert.equal(output[0], 97);
        }
});

for (const [what, program] of Object.entries(WRONG))
    test(`neither accepts ${what}`, () => {
        const { output, status } = text(run(clean, bytes(program)));
        assert.equal(status, 1, output.slice(0, 100));
        assert.match(output, /^line \d+: .*\n$/);
        assert.throws(() => interpret(program), Mistake);
    });
