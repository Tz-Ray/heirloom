// Compiles and runs, one after the other, in a worker of its own.

const encode = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
export const decode = (bytes) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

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
                resolve({ status: -1, output: new Uint8Array(), error: `stopped after ${seconds} seconds without an end` });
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

export const run = (module, input = '') => ask({ what: 'run', module, input: encode(input) }, 10);

/** The module of this source, or an error with what the compiler says. Without a compiler, the witness reads heirloom's source. */
export async function compile(source, compiler) {
    if (/[^\0-\xff]/.test(source)) throw new Error(`the compiler knows no ${/[^\0-\xff]/u.exec(source)[0]}`);
    const { status, output, error } = compiler ? await run(compiler, source) : await ask({ what: 'interpret', source, input: encode(source) }, 60);
    if (error) throw new Error(error);
    if (status) throw new Error(decode(output).trim());
    return output;
}

export async function fingerprint(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(hash.subarray(0, 6), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const equal = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
