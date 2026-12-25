// Compiles and runs, one after the other, in a worker of its own.

const encoder = new TextEncoder();
export const decode = (bytes) => new TextDecoder().decode(bytes);

/** What to show of what a program has written: the beginning, and in brackets how much is missing and what went wrong */
export function shown({ output, error }, most) {
    const notes = [];
    if (output.length > most) notes.push(`(${(output.length - most).toLocaleString('en')} more characters are not shown)`);
    if (error) notes.push(`(${error})`);
    return [decode(output.subarray(0, most)), ...notes];
}

let worker = null;
let last = Promise.resolve();

function start() {
    return new Promise((resolve, reject) => {
        const fresh = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' });
        fresh.onmessage = () => resolve(fresh);
        fresh.onerror = (event) => reject(new Error(event.message || 'this browser cannot start the worker'));
    });
}

function ask(message, seconds) {
    const answer = last.then(async () => {
        worker ??= await start();
        return new Promise((resolve) => {
            const patience = setTimeout(() => {
                worker.terminate();
                worker = null;
                resolve({ status: -1, output: new Uint8Array(), error: `stopped after ${seconds} seconds, and what it had written is lost` });
            }, seconds * 1000);
            worker.onmessage = ({ data }) => {
                clearTimeout(patience);
                resolve(data);
            };
            worker.postMessage(message);
        });
    });
    last = answer.catch(() => {});
    return answer;
}

export const run = (module, input = '') => ask({ what: 'run', module, input: encoder.encode(input) }, 10);

async function result(answer) {
    const { status, output, error } = await answer;
    if (error) throw new Error(error);
    if (status) throw new Error(decode(output).trim());
    return output;
}

/** The module that this compiler makes of this source. If there is none, the error has what the compiler says. */
export const compile = (source, compiler) => result(run(compiler, source));

/** The same, when the witness follows heirloom's source instead. */
export const interpret = (program, input) => result(ask({ what: 'interpret', program: encoder.encode(program), input: encoder.encode(input) }, 60));

/** SHA-256, in groups that an eye can compare */
export async function fingerprint(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const digits = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return digits.match(/.{8}/g).join(' ');
}

export const equal = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
