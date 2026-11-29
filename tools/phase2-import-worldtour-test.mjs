import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';

// The original world tour describes a DEC glyph at key 693, then receives
// another blinding attack at 701. Import must preserve both continuations.
const { moves, name, ...config } = JSON.parse(readFileSync(
    new URL('phase2/import-worldtour-inputs.json', import.meta.url)));
assert.equal(moves.length, 832);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let session, observation, record, boundary;
const continuation = [], timings = {};
async function checkpoint(name, action) {
    const start = performance.now();
    const result = await action();
    timings[name] = performance.now() - start;
    assert(timings[name] < 10000, `${name} exceeds the checkpoint limit`);
    return result;
}
try {
    ({ session, observation } = await createSession(config));
    for (let index = 0; index < moves.length; index++) {
        observation = await session.step(moves[index]);
        if (index === 692) {
            assert.equal(observation.phase, 'command');
            boundary = structuredClone(observation);
            record = await checkpoint('export', () => session.exportLivesnap());
            const parts = record.game.parts;
            const pending = parts.global.history.pendingMessage.text;
            assert.equal(pending.codePointAt(0), 0xb7);
            assert.deepEqual(parts.presentation.messageWindow.stagedMessages, [pending]);
            assert(Buffer.byteLength(JSON.stringify(record)) < 32 * 1024 * 1024);
        } else if (index > 692) {
            continuation.push(hash(observation));
        }
    }
} finally { await checkpoint('nativeClose', () => session?.close()); }

try {
    ({ session, observation } = await checkpoint('import', () => importLivesnap(record)));
    assert.deepEqual(observation, { ...boundary, rng: [], animationFrames: [] });
    for (let index = 693; index < moves.length; index++) {
        observation = await session.step(moves[index]);
        assert.equal(hash(observation), continuation[index - 693], `original key ${index + 1}`);
    }
} finally { await checkpoint('importedClose', () => session?.close()); }
console.log(JSON.stringify({ nativeKeys: moves.length, exactContinuation: continuation.length, timings }));
