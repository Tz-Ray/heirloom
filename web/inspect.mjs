// Looks into the modules that heirloom writes, and finds what one has and another has not.

// The instructions that heirloom uses, and what follows them: nothing, a number, two numbers (l), or a type (t)
const INSTRUCTIONS = {
    2: ['block', 't'],
    3: ['loop', 't'],
    4: ['if', 't'],
    5: ['else'],
    11: ['end'],
    12: ['br', 'n'],
    13: ['br_if', 'n'],
    15: ['return'],
    16: ['call', 'n'],
    26: ['drop'],
    32: ['local.get', 'n'],
    33: ['local.set', 'n'],
    34: ['local.tee', 'n'],
    40: ['i32.load', 'l'],
    45: ['i32.load8_u', 'l'],
    54: ['i32.store', 'l'],
    58: ['i32.store8', 'l'],
    65: ['i32.const', 's'],
    69: ['i32.eqz'],
    70: ['i32.eq'],
    71: ['i32.ne'],
    72: ['i32.lt_s'],
    74: ['i32.gt_s'],
    76: ['i32.le_s'],
    78: ['i32.ge_s'],
    106: ['i32.add'],
    107: ['i32.sub'],
    108: ['i32.mul'],
    109: ['i32.div_s'],
    111: ['i32.rem_s'],
    113: ['i32.and'],
    114: ['i32.or'],
    115: ['i32.xor'],
    116: ['i32.shl'],
    117: ['i32.shr_s'],
};

class Reader {
    constructor(bytes, at = 0) {
        this.bytes = bytes;
        this.at = at;
    }
    byte() {
        if (this.at >= this.bytes.length) throw new Error('the module ends too early');
        return this.bytes[this.at++];
    }
    count() {
        let [value, shift, byte] = [0, 0, 0];
        do {
            byte = this.byte();
            value += (byte & 127) * 2 ** shift;
            shift += 7;
        } while (byte & 128);
        return value;
    }
    signed() {
        let [value, shift, byte] = [0, 0, 0];
        do {
            byte = this.byte();
            value |= (byte & 127) << shift;
            shift += 7;
        } while (byte & 128);
        return shift < 32 && byte & 64 ? value | (-1 << shift) : value;
    }
    text() {
        const length = this.count();
        this.at += length;
        return String.fromCharCode(...this.bytes.subarray(this.at - length, this.at));
    }
}

function instructionsOf(reader, end) {
    const list = [];
    while (reader.at < end) {
        const from = reader.at;
        const code = reader.byte();
        const [name, form] = INSTRUCTIONS[code] ?? [`unknown ${code}`];
        let operand = null;
        if (form === 'n') operand = reader.count();
        if (form === 's') operand = reader.signed();
        if (form === 'l') operand = `${reader.count()},${reader.count()}`;
        if (form === 't') operand = reader.byte() === 127 ? 'i32' : '';
        list.push({ from, to: reader.at, name, operand });
    }
    return list;
}

/** What is in a module: { functions: [{ name, from, to, instructions }], texts: [{ from, to, address, text }] } */
export function inspect(bytes) {
    const reader = new Reader(bytes, 8);
    const names = new Map();
    const functions = [];
    const texts = [];
    let imported = 0;
    while (reader.at < bytes.length) {
        const kind = reader.byte();
        const end = reader.count() + reader.at;
        if (kind === 2) imported = reader.count();
        if (kind === 10) {
            for (let left = reader.count(); left; left--) {
                const from = reader.at;
                const to = reader.count() + reader.at;
                for (let groups = reader.count(); groups; groups--) {
                    reader.count();
                    reader.at++;
                }
                functions.push({ from, to, instructions: instructionsOf(reader, to) });
            }
        }
        if (kind === 11) {
            for (let left = reader.count(); left; left--) {
                const from = reader.at;
                reader.at += 2;
                const address = reader.signed();
                reader.at++;
                const text = reader.text();
                texts.push({ from, to: reader.at, address, text });
            }
        }
        if (kind === 0 && reader.text() === 'name' && reader.byte() === 1) {
            reader.count();
            for (let left = reader.count(); left; left--) names.set(reader.count(), reader.text());
        }
        reader.at = end;
    }
    functions.forEach((f, i) => (f.name = names.get(imported + i) ?? `function ${imported + i}`));
    return { size: bytes.length, functions, texts };
}

/** The part in the middle of `ours` that `theirs` has not, as [from, to) */
function middle(ours, theirs, same) {
    let start = 0;
    while (start < ours.length && start < theirs.length && same(ours[start], theirs[start])) start++;
    let end = ours.length;
    let other = theirs.length;
    while (end > start && other > start && same(ours[end - 1], theirs[other - 1])) {
        end--;
        other--;
    }
    return [start, end];
}

/** What `ours` has and `theirs` has not */
export function compare(ours, theirs) {
    const [start, end] = middle(ours.texts, theirs.texts, (a, b) => a.text === b.text);
    const texts = ours.texts.slice(start, end);
    // A text needs room, and what comes after it in the memory moves. The texts that both have tell how far: a constant may differ only
    // by as much as one of them has moved, and only if it is an address between the texts next to that one. Nothing is below 16.
    const more = ours.texts.length - theirs.texts.length;
    const both = theirs.texts
        .map(({ address }, i) => [address, ours.texts[i < start ? i : i + more]?.address])
        .filter((_, i) => i < start || i + more >= end);
    const hasMoved = (to, from) =>
        both.some(([a, b], i) => to - from === b - a && from >= (both[i - 1]?.[0] ?? 16) && from <= (both[i + 1]?.[0] ?? Infinity));
    const alike = (a, b) => a.name === b.name && (a.operand === b.operand || (a.name === 'i32.const' && hasMoved(a.operand, b.operand)));
    const functions = [];
    for (const f of ours.functions) {
        const other = theirs.functions.find(({ name }) => name === f.name);
        const [first, last] = middle(f.instructions, other?.instructions ?? [], alike);
        if (first < last) functions.push({ name: f.name, count: last - first, from: f.instructions[first].from, to: f.instructions[last - 1].to });
    }
    return { functions, texts };
}
