import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as data from '../js/dat_updates.js';

// These byte hashes come directly from the pinned C recorder's dat/ files.
const reference = JSON.parse(readFileSync(
    new URL('phase2/datafiles-provenance.json', import.meta.url)));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.deepEqual(Object.keys(data).sort(), [...Object.keys(reference.files), 'RUMOR_RANGES'].sort());
let bytes = 0;
for (const [name, expected] of Object.entries(reference.files)) {
    const actual = Buffer.from(data[name], expected.encoding);
    assert.equal(actual.length, expected.bytes, name);
    assert.equal(hash(actual), expected.sha256, name);
    bytes += actual.length;
}
assert.deepEqual(data.RUMOR_RANGES, reference.rumorRanges);
console.log(JSON.stringify({ files: Object.keys(reference.files).length, exactBytes: bytes }));
