// Hides the secret in the source of the compiler, once. The binary that comes of it needs no such source any more.
// node tools/hide.mjs <heirloom.c >with-the-secret.c

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const AFTER = 'source_length++;';

/** The program in one line: without comments, and with no more blanks than it takes */
const squeeze = (program) => program.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ').trim();

/** `heirloom` and `secret` are the sources of the two. */
export function hide(heirloom, secret) {
    const line = squeeze(secret);
    // The rules as the program sees them, where the second one adds the line, with an @ for the rules in it
    const [literal] = line.match(/"(?:[^"\\]|\\.)*"/);
    const outside = line.replace(literal, '"@"');
    const rules = JSON.parse(literal).replace('~@~', () => `~${outside}~`);
    const whole = line.replace(literal, () => JSON.stringify(rules));

    const parts = heirloom.split(AFTER);
    const places = parts.length - 1;
    if (places !== 1) throw new Error(`"${AFTER}" is there ${places} times`);
    return parts[0] + AFTER + whole + parts[1];
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
    process.stdout.write(hide(readFileSync(0, 'latin1'), readFileSync(new URL('../secret/secret.c', import.meta.url), 'latin1')));
