// Makes random programs, and breaks good ones.

function numbers(seed) {
    let state = seed | 0;
    return (below) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) % below;
    };
}

/** It avoids what C leaves open: the order of side effects, shifts by too much, division by zero. */
export function randomProgram(seed) {
    const random = numbers(seed);
    const pick = (list) => list[random(list.length)];
    const functions = []; // { name, takes }
    let variables;
    let loops;

    const mask = { table: 15, text: 31 };
    function readable(depth) {
        const array = pick(['table', 'text']);
        return pick([
            () => pick(variables),
            () => pick(variables),
            () => `${array}[${expression(depth - 1)} & ${mask[array]}]`,
            () => `(*(${array} + (${expression(depth - 1)} & ${mask[array]})))`,
        ])();
    }

    function expression(depth) {
        if (depth <= 0) return pick([() => String(random(pick([4, 300, 200000000]))), () => pick(variables)])();
        const next = () => expression(depth - 1 - random(2));
        return pick([
            () => `(${next()} ${pick(['+', '-', '*', '&', '|', '^', '<', '>', '<=', '>=', '==', '!=', '&&', '||'])} ${next()})`,
            () => `(${next()} ${pick(['+', '-', '*'])} ${next()})`,
            () => `(${next()} ${pick(['/', '%'])} ((${next()} & 63) + 1))`,
            () => `(${next()} ${pick(['<<', '>>'])} (${next()} & 31))`,
            () => `${pick(['-', '!', '~'])}(${next()})`,
            () => readable(depth),
        ])();
    }

    function statement(depth, indent) {
        const pad = '    '.repeat(indent);
        const change = () => {
            const where = readable(2);
            return pad + pick([`${where} = ${expression(3)};`, `${where} += ${expression(2)};`, `${where} -= ${expression(2)};`, `${where}${pick(['++', '--'])};`]);
        };
        // On its own, because functions change global variables.
        const call = () => {
            if (!functions.length) return change();
            const { name, takes } = pick(functions);
            return `${pad}${pick(variables)} = ${name}(${Array.from({ length: takes }, () => expression(2)).join(', ')});`;
        };
        if (depth <= 0) return pick([change, call])();
        return pick([
            change,
            call,
            () => `${pad}if (${expression(2)})${body(depth, indent)}${random(2) ? `\n${pad}else${body(depth, indent)}` : ''}`,
            () => {
                const counter = `turn${loops++}`;
                const leave = random(2) ? `\n${pad}        if (${expression(2)})\n${pad}            ${pick(['break', 'continue'])};` : '';
                return `${pad}{\n${pad}    int ${counter} = ${random(6)};\n${pad}    while (${counter} > 0) {\n${pad}        ${counter}--;${leave}\n${statement(depth - 1, indent + 2)}\n${pad}    }\n${pad}}`;
            },
        ])();
    }

    function body(depth, indent) {
        const inside = Array.from({ length: 1 + random(3) }, () => statement(depth - 1, indent + 1)).join('\n');
        return ` {\n${inside}\n${'    '.repeat(indent)}}`;
    }

    function func(name, takes) {
        const parameters = Array.from({ length: takes }, (_, i) => `${pick(['int', 'char'])} p${i}`);
        const locals = Array.from({ length: 1 + random(3) }, (_, i) => `${pick(['int', 'char'])} v${i}`);
        variables = ['total', 'little', ...parameters.map((p) => p.split(' ')[1])];
        loops = 0;
        const lines = [];
        for (const local of locals) {
            lines.push(`    ${local} = ${expression(2)};`);
            variables.push(local.split(' ')[1]);
        }
        for (let i = 0; i < 2 + random(4); i++) lines.push(statement(3, 1));
        lines.push(`    return ${expression(3)};`);
        functions.push({ name, takes });
        return `${pick(['int', 'int', 'char'])} ${name}(${parameters.join(', ') || 'void'})\n{\n${lines.join('\n')}\n}\n`;
    }

    const parts = Array.from({ length: 1 + random(4) }, (_, i) => func(`f${i}`, random(4)));
    variables = ['total', 'little'];
    const calls = functions.map(({ name, takes }) => `    show(${name}(${Array.from({ length: takes }, () => random(1000)).join(', ')}));`);
    return `int putchar(int c);

int total;
char little;
int table[16];
char text[32];

${parts.join('\n')}
void show(int n)
{
    int shift = 28;
    while (shift >= 0) {
        putchar('a' + (n >> shift & 15));
        shift -= 4;
    }
    putchar('\\n');
}

int main(void)
{
${calls.join('\n')}
    show(total);
    show(little);
    int i = 0;
    while (i < 16)
        show(table[i++]);
    i = 0;
    while (i < 32)
        show(text[i++]);
    return total & 127;
}
`;
}

const WORDS = /\s+|\/\*[^]*?\*\/|\w+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)+'|<<|>>|[<>=!+-]=|&&|\|\||\+\+|--|./g;

const kind = (word) => {
    if (/^(int|char|void)$/.test(word)) return 'type';
    if (/^[a-z_]/i.test(word)) return 'name';
    if (/^[\d'"]/.test(word)) return 'value';
    return /^[(){}[\],;]$/.test(word) ? word : 'operator';
};

/** The program with one or two words missing, doubled, or in the place of others. Most of these are wrong, some are not. */
export function damaged(source, seed) {
    const random = numbers(seed);
    const pick = (list) => list[random(list.length)];
    const words = source.match(WORDS);
    const places = [...words.keys()].filter((i) => !/^(\s|\/\*)/.test(words[i]));
    for (let times = 1 + random(2); times; times--) {
        const at = pick(places);
        const other = pick(random(5) ? places.filter((i) => kind(words[i]) === kind(words[at])) : places);
        if (random(2)) words[at] = words[other];
        else words[at] = pick(['', `${words[at]} ${words[at]}`, `${words[other]} ${words[at]}`]);
    }
    return words.join('');
}
