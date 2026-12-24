import { writeSync } from 'node:fs';

/** Ends this process as the program ended that ran in it. */
export function finish({ status, output, error }) {
    for (let done = 0; done < output.length;) done += writeSync(1, output, done);
    if (error) console.error(error);
    process.exitCode = error ? 1 : status;
}
