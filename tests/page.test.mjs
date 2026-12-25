// What the page shows

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { fingerprint, shown } from '../web/lab.mjs';

const bytes = (text) => Buffer.from(text, 'latin1');

test('what a program wrote is shown up to a limit, and an error after it', () => {
    assert.deepEqual(shown({ output: bytes('open') }, 4), ['open']);
    assert.deepEqual(shown({ output: bytes('open\n'), error: 'stopped: divide by zero' }, 200), ['open\n', '(stopped: divide by zero)']);
    assert.deepEqual(shown({ output: bytes('a'.repeat(5000)), error: 'stopped' }, 10), ['aaaaaaaaaa', '(4,990 more characters are not shown)', '(stopped)']);
});

test('a fingerprint is the whole SHA-256', async () => {
    const digits = createHash('sha256').update('heirloom').digest('hex');
    const shownDigits = await fingerprint(bytes('heirloom'));
    assert.equal(shownDigits.replaceAll(' ', ''), digits);
    assert.match(shownDigits, /^[\da-f]{8}( [\da-f]{8}){7}$/);
});
