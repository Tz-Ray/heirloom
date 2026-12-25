// Runs a program straight from its source, without compiling it. It understands the same part of C as heirloom.c and was
// written separately: it has a tree where heirloom has none, and its own idea of everything else. That is the point of it.

import { world } from './run.mjs';

export class Mistake extends Error {
    constructor(line, message) {
        super(`line ${line}: ${message}`);
        this.line = line;
    }
}

// Words -----------------------------------------------------------------------------------------------------------------------

const WORD = new RegExp(
    [
        /(?<blank>[ \t\r\n]+|\/\*[^]*?\*\/|\/\/.*)/,
        /(?<name>[A-Za-z_]\w*)/,
        /(?<number>\d+)/,
        /(?<character>'(?:[^'\\\r\n\0]|\\.)')/,
        /(?<string>"(?:[^"\\\r\n\0]|\\.)*")/,
        /(?!\/\*)(?<sign><<|>>|<=|>=|==|!=|&&|\|\||\+\+|--|\+=|-=|[-+*/%&|^~!<>=(){}[\],;])/,
    ]
        .map((part) => part.source)
        .join('|'),
    'y',
);
const ESCAPES = { n: 10, t: 9, r: 13, 0: 0, '\\': 92, "'": 39, '"': 34 };
const KEYWORDS = new Set(['int', 'char', 'void', 'enum', 'if', 'else', 'while', 'break', 'continue', 'return']);
const OTHER_WORDS = new Set(
    `auto case const default do double extern float for goto inline long register restrict short signed sizeof static struct
    switch typedef union unsigned volatile`.split(/\s+/),
);

function characters(quoted, line) {
    const values = [];
    const inside = quoted.slice(1, -1);
    for (const { 0: whole, 1: escaped, index } of inside.matchAll(/\\(.)|[^]/g)) {
        if (escaped === '0' && /\d/.test(inside[index + 2])) throw new Mistake(line, 'a digit after \\0 has another meaning in C');
        const value = escaped === undefined ? whole.charCodeAt(0) : ESCAPES[escaped];
        if (value === undefined) throw new Mistake(line, `\\${escaped} means nothing`);
        values.push(value);
    }
    return values;
}

function split(source) {
    const joined = /\\[\0-\x20]*[\r\n]/.exec(source);
    if (joined) throw new Mistake(source.slice(0, joined.index).split('\n').length, 'a backslash joins two lines in C, but not here');
    const words = [];
    let line = 1;
    WORD.lastIndex = 0;
    while (WORD.lastIndex < source.length) {
        const at = WORD.lastIndex;
        const match = WORD.exec(source);
        if (!match) throw new Mistake(line, `cannot read ${source.slice(at, at + 10)}`);
        const { blank, name, number, character, string, sign } = match.groups;
        if (OTHER_WORDS.has(name) || /^_[A-Z_]/.test(name)) throw new Mistake(line, `${name} is C, but not in this part of it`);
        if (/^0\d/.test(number)) throw new Mistake(line, 'a number that begins with 0 has another meaning in C');
        if (number > 2 ** 31 - 1) throw new Mistake(line, `${number} is too large`);
        if (name) words.push({ line, kind: KEYWORDS.has(name) ? name : 'name', name });
        else if (number) words.push({ line, kind: 'number', value: Number(number) });
        else if (character) words.push({ line, kind: 'number', value: characters(character, line)[0] });
        else if (string) {
            const before = words.at(-1);
            if (before?.kind === 'string') before.value.push(...characters(string, line));
            else words.push({ line, kind: 'string', value: characters(string, line) });
        } else if (sign) words.push({ line, kind: sign });
        line += (blank ?? '').split('\n').length - 1;
    }
    words.push({ line, kind: 'the end' });
    return words;
}

// Values ----------------------------------------------------------------------------------------------------------------------

/** A type is 'int', 'char' or 'void', with a star for every step a pointer has to take. */
const isPointer = (type) => type.endsWith('*');
const target = (type) => type.slice(0, -1);
const sizeOf = (type) => (type === 'char' ? 1 : 4);

const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];

function divide(a, b) {
    if (b === 0) throw new Error('division by zero');
    return (a / b) | 0;
}

const CALCULATE = {
    '|': (a, b) => a | b,
    '^': (a, b) => a ^ b,
    '&': (a, b) => a & b,
    '==': (a, b) => +(a === b),
    '!=': (a, b) => +(a !== b),
    '<': (a, b) => +(a < b),
    '>': (a, b) => +(a > b),
    '<=': (a, b) => +(a <= b),
    '>=': (a, b) => +(a >= b),
    '<<': (a, b) => a << b,
    '>>': (a, b) => a >> b,
    '+': (a, b) => (a + b) | 0,
    '-': (a, b) => (a - b) | 0,
    '*': Math.imul,
    '/': divide,
    '%': (a, b) => (divide(a, b), a % b | 0),
};

// What a statement tells the one around it
const [DONE, BREAK, CONTINUE, RETURN] = [0, 1, 2, 3];

const MOST_MEMORY = 2 ** 26;

// Programs --------------------------------------------------------------------------------------------------------------------

/**
 * Reads a program and makes a function of every part of it. Those of an expression take the local variables of the running
 * function and give a value, those of a statement give one of the four numbers above.
 */
function understand(source, { putchar, getchar, exit }) {
    const words = split(source);
    let at = 0;
    let end = 4; // of the memory in use; nothing is at 0
    const texts = [];
    let bytes;
    let integers;

    // A program has to declare these three before it can call them.
    const known = new Map([
        ['putchar', { returns: 'int', takes: ['int'], call: ([c]) => putchar(c), declared: false }],
        ['getchar', { returns: 'int', takes: [], call: () => getchar(), declared: false }],
        ['exit', { returns: 'void', takes: ['int'], call: ([status]) => exit(status), declared: false }],
    ]);
    let scopes = [];
    let count = 0; // of the local variables so far
    let returns = 'void';
    let loops = 0;

    const word = () => words[at];
    const wrong = (message) => {
        throw new Mistake(word().line, message);
    };
    const is = (kind) => word().kind === kind;
    const take = (kind) => (is(kind) ? words[at++] : wrong(`expected ${kind}, found ${word().name ?? word().kind}`));
    const skip = (kind) => is(kind) && Boolean(words[at++]);

    /** In a list that ends with ")" */
    function nextInList() {
        if (is(')')) return;
        take(',');
        if (is(')')) wrong('there should be more after a comma');
    }

    const agree = (wanted, type) => {
        if (wanted !== type && !(['int', 'char'].includes(wanted) && ['int', 'char'].includes(type)))
            wrong(`${type} cannot become ${wanted}`);
    };

    const isType = () => is('int') || is('char') || is('void');
    function readType() {
        if (!isType()) wrong('expected a type');
        let type = words[at++].kind;
        while (skip('*')) type += '*';
        return type.startsWith('void*') ? wrong('there are no pointers to void') : type;
    }

    const lookUp = (name) => scopes.findLast((scope) => scope.has(name))?.get(name) ?? known.get(name);

    /** Something in the memory, at the address that `where` calculates */
    const inMemory = (type, where) =>
        type === 'char'
            ? { type, get: (f) => bytes[where(f)], change: (f, next) => changeByte(where(f), f, next) }
            : { type, get: (f) => integers[where(f) >> 2], change: (f, next) => changeInteger(where(f) >> 2, f, next) };

    // `next` calculates the new value from the old one. The result has both.
    function changeByte(address, f, next) {
        const before = bytes[address];
        return [before, (bytes[address] = next(f, before) & 255)];
    }
    function changeInteger(index, f, next) {
        const before = integers[index];
        return [before, (integers[index] = next(f, before))];
    }

    function local(type, index) {
        const fit = type === 'char' ? (value) => value & 255 : (value) => value;
        return {
            type,
            get: (f) => f[index],
            change(f, next) {
                const before = f[index];
                return [before, (f[index] = fit(next(f, before)))];
            },
        };
    }

    function plus(left, right, sign = 1) {
        if (!isPointer(left.type) || isPointer(right.type)) wrong('expected a pointer and a number');
        const step = sign * sizeOf(target(left.type));
        return { type: left.type, get: (f) => (left.get(f) + right.get(f) * step) | 0 };
    }

    function calculate(sign, left, right) {
        if (isPointer(left.type) || isPointer(right.type)) {
            if (sign === '-' && left.type === right.type) {
                const size = sizeOf(target(left.type));
                return { type: 'int', get: (f) => divide(left.get(f) - right.get(f), size) };
            }
            if (!isPointer(right.type) && (sign === '+' || sign === '-')) return plus(left, right, sign === '+' ? 1 : -1);
            if (left.type !== right.type || !['==', '!=', '<', '>', '<=', '>='].includes(sign)) wrong(`${sign} with a pointer`);
        }
        const how = CALCULATE[sign];
        const [a, b] = [left.get, right.get];
        return { type: 'int', get: (f) => how(a(f), b(f)) };
    }

    function valueOf(read) {
        const value = read();
        if (value.type === 'void') wrong('there is no value here');
        return value;
    }

    function call(name, callee) {
        const values = [];
        take('(');
        while (!is(')')) {
            const value = valueOf(expression);
            if (values.length === callee.takes.length) wrong(`too many values for ${name}`);
            agree(callee.takes[values.length], value.type);
            values.push(callee.takes[values.length] === 'char' ? (f) => value.get(f) & 255 : value.get);
            nextInList();
        }
        take(')');
        if (values.length < callee.takes.length) wrong(`too few values for ${name}`);
        return { type: callee.returns, get: (f) => callee.call(values.map((value) => value(f))) };
    }

    function primary() {
        if (is('number')) {
            const { value } = take('number');
            return { type: 'int', get: () => value };
        }
        if (is('string')) {
            const { value } = take('string');
            const address = end;
            texts.push([address, value]);
            end += value.length + 1;
            return { type: 'char*', get: () => address };
        }
        if (skip('(')) {
            const value = expression();
            take(')');
            return value;
        }
        const { name } = take('name');
        const meaning = lookUp(name);
        if (!meaning || meaning.declared === false) wrong(`nothing is called ${name}`);
        return meaning.takes ? call(name, meaning) : meaning;
    }

    function postfix() {
        let value = primary();
        while (true) {
            if (skip('[')) {
                const place = plus(value, valueOf(expression));
                take(']');
                value = inMemory(target(place.type), place.get);
            } else if (is('++') || is('--')) {
                const { type, change } = value;
                if (!change) wrong('only a variable can change');
                const step = (is('++') ? 1 : -1) * (isPointer(type) ? sizeOf(target(type)) : 1);
                at++;
                value = { type, get: (f) => change(f, (_, before) => (before + step) | 0)[0] };
            } else return value;
        }
    }

    function unary() {
        if (skip('*')) {
            const pointer = valueOf(unary);
            if (!isPointer(pointer.type)) wrong('this is not a pointer');
            return inMemory(target(pointer.type), pointer.get);
        }
        for (const [sign, how] of [['-', (a) => -a | 0], ['!', (a) => +!a], ['~', (a) => ~a]]) {
            if (!skip(sign)) continue;
            const { type, get } = valueOf(unary);
            if (isPointer(type)) wrong(`${sign} with a pointer`);
            return { type: 'int', get: (f) => how(get(f)) };
        }
        return postfix();
    }

    function binary(level) {
        if (level === LEVELS.length) return unary();
        let left = binary(level + 1);
        while (LEVELS[level].includes(word().kind)) {
            const sign = words[at++].kind;
            if (left.type === 'void') wrong('there is no value here');
            const right = valueOf(() => binary(level + 1));
            const [a, b] = [left.get, right.get];
            if (sign === '&&') left = { type: 'int', get: (f) => +(a(f) !== 0 && b(f) !== 0) };
            else if (sign === '||') left = { type: 'int', get: (f) => +(a(f) !== 0 || b(f) !== 0) };
            else left = calculate(sign, left, right);
        }
        return left;
    }

    function expression() {
        const { type, get, change } = binary(0);
        const sign = ['=', '+=', '-='].find(is);
        if (!sign) return { type, get, change };
        if (!change) wrong('only a variable can change');
        at++;
        const right = valueOf(expression);
        if (sign === '=') {
            agree(type, right.type);
            return { type, get: (f) => change(f, right.get)[1] };
        }
        if (isPointer(right.type)) wrong(`${sign} with a pointer`);
        const step = (sign === '+=' ? 1 : -1) * (isPointer(type) ? sizeOf(target(type)) : 1);
        return { type, get: (f) => change(f, (_, before) => (before + right.get(f) * step) | 0)[1] };
    }

    function declareLocal(type) {
        const { name } = take('name');
        if (type === 'void') wrong('a variable cannot be void');
        if (scopes.at(-1).has(name)) wrong(`there are two of ${name}`);
        const variable = local(type, count++);
        scopes.at(-1).set(name, variable);
        return variable;
    }

    function condition() {
        take('(');
        const { get } = valueOf(expression);
        take(')');
        return get;
    }

    function block(names = new Map()) {
        const steps = [];
        scopes.push(names);
        take('{');
        while (!is('}')) steps.push(isType() ? declaration() : statement());
        take('}');
        scopes.pop();
        return (f) => {
            for (const step of steps) {
                const outcome = step(f);
                if (outcome !== DONE) return outcome;
            }
            return DONE;
        };
    }

    function declaration() {
        const type = readType();
        const variable = declareLocal(type);
        const first = skip('=') ? valueOf(expression) : null;
        take(';');
        if (!first) return () => DONE;
        agree(type, first.type);
        return (f) => (variable.change(f, first.get), DONE);
    }

    function statement() {
        if (is('{')) return block();
        if (skip(';')) return () => DONE;
        if (skip('if')) {
            const test = condition();
            const yes = statement();
            const no = skip('else') ? statement() : () => DONE;
            return (f) => (test(f) !== 0 ? yes(f) : no(f));
        }
        if (skip('while')) {
            const test = condition();
            loops++;
            const body = statement();
            loops--;
            return (f) => {
                while (test(f) !== 0) {
                    const outcome = body(f);
                    if (outcome === BREAK) break;
                    if (outcome === RETURN) return RETURN;
                }
                return DONE;
            };
        }
        if (is('break') || is('continue')) {
            const outcome = is('break') ? BREAK : CONTINUE;
            if (!loops) wrong('there is no loop to leave');
            at++;
            take(';');
            return () => outcome;
        }
        if (skip('return')) {
            const value = is(';') ? null : valueOf(expression);
            if (!value !== (returns === 'void')) wrong(`this function returns ${returns}`);
            if (value) agree(returns, value.type);
            take(';');
            if (!value) return () => RETURN;
            return returns === 'char'
                ? (f) => ((f.result = value.get(f) & 255), RETURN)
                : (f) => ((f.result = value.get(f)), RETURN);
        }
        const { get } = expression();
        take(';');
        return (f) => (get(f), DONE);
    }

    function functionCalled(name, type) {
        const variables = new Map();
        const takes = [];
        count = 0;
        scopes = [variables];
        take('(');
        if (is('void') && words[at + 1].kind === ')') at++;
        while (!is(')')) {
            const kind = readType();
            takes.push(kind);
            declareLocal(kind);
            nextInList();
        }
        take(')');
        if (takes.length > 8) wrong('more than eight parameters');
        const before = known.get(name);
        if (before && (before.returns !== type || String(before.takes) !== String(takes))) wrong(`there is another ${name}`);
        const self = before ?? { returns: type, takes, call: null };
        self.declared = true;
        known.set(name, self);
        if (skip(';')) return;
        if (self.call) wrong(`there are two of ${name}`);
        returns = type;
        self.call = () => {}; // so that there is only one
        const body = block(variables);
        self.call = (f) => {
            f.result = 0;
            body(f);
            return f.result;
        };
    }

    function constant() {
        const sign = skip('-') ? -1 : 1;
        if (is('number')) return sign * take('number').value;
        const { name } = take('name');
        return sign * (known.get(name)?.constant ?? wrong(`${name} is not a constant`));
    }

    const claim = (name) => (known.has(name) ? wrong(`there are two of ${name}`) : name);

    while (!is('the end')) {
        if (skip('enum')) {
            let next = 0;
            take('{');
            if (is('}')) wrong('expected a name');
            while (!is('}')) {
                const name = claim(take('name').name);
                const value = skip('=') ? constant() : next;
                if (value > 2 ** 31 - 1) wrong('this constant is too large');
                known.set(name, { type: 'int', constant: value, get: () => value });
                next = value + 1;
                if (!is('}')) take(',');
            }
            take('}');
            take(';');
            continue;
        }
        const type = readType();
        const { name } = take('name');
        if (is('(')) {
            functionCalled(name, type);
            continue;
        }
        claim(name);
        if (type === 'void') wrong('a variable cannot be void');
        end = (end + 3) & ~3;
        const address = end;
        if (skip('[')) {
            const length = constant();
            if (length < 1) wrong('an array needs a length');
            if (end + length * sizeOf(type) > MOST_MEMORY) wrong('this array is too long');
            take(']');
            known.set(name, { type: `${type}*`, get: () => address });
            end += length * sizeOf(type);
        } else {
            known.set(name, inMemory(type, () => address));
            end += 4;
        }
        take(';');
    }

    for (const [name, { takes, call }] of known) if (takes && !call) wrong(`${name} was declared, but it is nowhere`);
    const main = known.get('main');
    if (!main?.call || main.takes.length || main.returns !== 'int') wrong('there is no main');
    const memory = new ArrayBuffer((end + 3) & ~3);
    bytes = new Uint8Array(memory);
    integers = new Int32Array(memory);
    for (const [address, value] of texts) bytes.set(value, address);
    return () => main.call([]);
}

/** Throws a Mistake if there is one in this source. */
export const check = (source) => void understand(source, world([]));

/** Runs the program with this source. `input` is all it will ever read. */
export function interpret(source, input = new Uint8Array()) {
    const outside = world(input);
    return outside.watch(understand(source, outside));
}
