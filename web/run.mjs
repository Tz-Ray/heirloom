class Exit extends Error {
    constructor(status) {
        super(`exit ${status}`);
        this.status = status;
    }
}

/** The three functions that a program can call but does not have itself. `input` is all it will ever read. */
export function world(input) {
    let output = new Uint8Array(1024);
    let length = 0;
    let position = 0;
    return {
        putchar(c) {
            if (length === output.length) {
                const longer = new Uint8Array(length * 2);
                longer.set(output);
                output = longer;
            }
            output[length++] = c;
            return c & 255;
        },
        getchar: () => (position < input.length ? input[position++] : -1),
        exit(status) {
            throw new Exit(status);
        },
        output: () => output.slice(0, length),
    };
}

/** Calls `main`, which may also end by calling `exit`. */
export function untilExit(main) {
    try {
        return main() ?? 0;
    } catch (error) {
        if (error instanceof Exit) return error.status;
        throw error;
    }
}

/** Runs a WebAssembly module. */
export function run(module, input = new Uint8Array()) {
    const { putchar, getchar, exit, output } = world(input);
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(module), { c: { putchar, getchar, exit } });
    const status = untilExit(exports.main);
    return { status, output: output() };
}
