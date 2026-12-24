class Exit extends Error {
    constructor(status) {
        super(`exit ${status}`);
        this.status = status;
    }
}

const MOST_OUTPUT = 2 ** 24;

/** The three functions that a program can call but does not have itself. `input` is all it will ever read. */
export function world(input) {
    let output = new Uint8Array(1024);
    let length = 0;
    let position = 0;
    return {
        putchar(c) {
            if (length === MOST_OUTPUT) throw new Error(`stopped after writing ${MOST_OUTPUT} characters`);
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
        /** Calls `main`, and tells how it ended and what was written until then. */
        watch(main) {
            let status = -1;
            let error;
            try {
                status = main() ?? 0;
            } catch (reason) {
                if (reason instanceof Exit) status = reason.status;
                else if (reason instanceof RangeError) error = 'stopped: too many calls inside of each other';
                else error = `stopped: ${reason.message}`;
            }
            return { status, output: output.slice(0, length), error };
        },
    };
}

/**
 * Runs a WebAssembly module. If it ends well there is no `error`, and `status` is what `main` returned or what `exit` was called with.
 */
export function run(module, input = new Uint8Array()) {
    const { putchar, getchar, exit, watch } = world(input);
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(module), { c: { putchar, getchar, exit } });
    return watch(exports.main);
}
