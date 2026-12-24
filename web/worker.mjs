// Runs programs where they cannot hold up the page.

import { interpret } from './interpret.mjs';
import { run } from './run.mjs';

const answer = {
    run: ({ module, input }) => run(module, input),
    interpret: ({ source, input }) => interpret(source, input),
};

addEventListener('message', ({ data }) => {
    try {
        postMessage(answer[data.what](data));
    } catch (error) {
        postMessage({ status: -1, output: new Uint8Array(), error: error.message });
    }
});
postMessage('ready');
