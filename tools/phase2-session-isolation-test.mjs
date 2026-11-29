import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { InMemoryStorage } from '../js/storage.js';
import { getRngLog } from '../js/rng.js';

const read = name => JSON.parse(gunzipSync(readFileSync(
    new URL(`phase2/${name}.session.json.gz`, import.meta.url))));
const jump = read('native-menus').segments.find(segment => segment.name === 'jump');
const vault = read('vault-guard').segments[0];
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const config = segment => Object.fromEntries(['seed', 'datetime', 'tzOffset',
    'nethackrc', 'jsModules', 'unix_username', 'configfile_path', 'historyLimit']
    .filter(key => Object.hasOwn(segment, key)).map(key => [key, segment[key]]));
const fresh = segment => createSession(config(segment), { storage: new InMemoryStorage() });
assert.equal(jump.moves, '#herecmdmenu\n:Jump\r\x1b');

// Closing inside the first targeting tip unwinds getpos before its normal exit.
async function closeDuringJump() {
    const { session } = await fresh(jump);
    try {
        let observation;
        for (const key of jump.moves) observation = await session.step(key);
        assert.equal(observation.phase, 'prompt');
        assert.equal(observation.turn, 1);
    } finally { await session.close(); }
}

const expected = [];
let saved, checkpoint, boundary;
async function playVault(capture) {
    let { session, observation } = await fresh(vault);
    try {
        for (let i = 0; i <= vault.moves.length; i++) {
            if (capture) {
                expected.push(hash(observation));
                if (!saved && observation.phase === 'command') {
                    saved = await session.exportLivesnap();
                    checkpoint = i; boundary = structuredClone(observation);
                }
            } else assert.equal(hash(observation), expected[i], `fresh boundary ${i}`);
            if (i < vault.moves.length) observation = await session.step(vault.moves[i]);
        }
    } finally { await session.close(); }
}

await playVault(true);
assert.ok(saved);
await closeDuringJump();
await playVault(false);
await closeDuringJump();
const { session, observation } = await importLivesnap(saved);
try {
    assert.deepEqual(observation, { ...boundary, rng: [], animationFrames: [] });
    assert.deepEqual(getRngLog(), []);
    for (let i = checkpoint; i < vault.moves.length; i++)
        assert.equal(hash(await session.step(vault.moves[i])), expected[i + 1], `import boundary ${i + 1}`);
} finally { await session.close(); }
console.log(JSON.stringify({ freshBoundaries: expected.length,
    importedContinuation: vault.moves.length - checkpoint, closedTargetingSessions: 2 }));
