// Re-entering a suspended command must preserve all subsequent observations.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { Hallucination } from '../js/youprop.js';

const config = {
    seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial,disclose:none\n',
};
let observations = 0, restored = 0, frames = 0;
let hallucinatedRestarts = 0;
const costs = [];

async function trace(input, resume) {
    const { moves, ...launch } = input;
    const { session, observation } = await createEngineSession(launch);
    const result = [];
    try {
        let current = observation;
        for (const key of [...moves, null]) {
            result.push(current);
            if (resume && current.phase === 'command') {
                if (Hallucination()) hallucinatedRestarts++;
                const rng = structuredClone({ core: game.coreCtx, display: game.dispCtx });
                const calls = getRngLog().length;
                const movesBefore = game.moves, heroSequence = game.hero_seq;
                let unwound = false;
                session._driver.then(() => { unwound = true; });
                const start = performance.now();
                const boundary = await session.restoreCommandBoundary(display => {
                    assert.equal(unwound, true, 'old command stack must unwind before install');
                    assert.equal(display, game.nhDisplay);
                });
                costs.push(performance.now() - start);
                restored++;
                assert.deepEqual(boundary, { ...current, rng: [], animationFrames: [] });
                assert.equal(game.moves, movesBefore);
                assert.equal(game.hero_seq, heroSequence);
                assert.equal(getRngLog().length, calls, 'resume cannot draw core RNG');
                assert.deepEqual({ core: game.coreCtx, display: game.dispCtx }, rng,
                    'resume cannot advance either ISAAC context');
            }
            if (key !== null) current = await session.step(key);
        }
    } finally { await session.close(); }
    return result;
}

const colors = JSON.parse(gunzipSync(await readFile(new URL(
    './phase2/terminal-colors.session.json.gz', import.meta.url))));
const camera = JSON.parse(await readFile(new URL(
    './gen-sessions/generated/camera-light-cleanup.session.json', import.meta.url)));
const additional = JSON.parse(await readFile(new URL(
    './phase2/resume-cases.json', import.meta.url)));
const cases = [
    { ...config, moves: '2sF\x1bi\x1b\x12#\x1b' },
    { ...config, nethackrc: config.nethackrc + 'OPTIONS=number_pad:1\n', moves: 'n2s' },
    { ...config, moves: '#quit\ny ' },
    ...colors.segments, camera.segments[0], ...additional.segments,
];
for (const [index, source] of cases.entries()) {
    // Reference outputs never enter the engine as launch configuration.
    const input = Object.fromEntries(['seed', 'datetime', 'tzOffset', 'nethackrc',
        'unix_username', 'configfile_path', 'moves'].filter(k => Object.hasOwn(source, k))
        .map(k => [k, source[k]]));
    const expected = await trace(input, false);
    const actual = await trace(input, true);
    assert.deepEqual(actual, expected, `continuation case ${index}`);
    observations += actual.length;
    frames += actual.reduce((n, o) => n + o.animationFrames.length, 0);
}

// Prompts, counts and prefixes are not portable command checkpoints.
let refused = 0;
for (const prefix of ['2', 'F', 'i', '#', 'z']) {
    const { session } = await createEngineSession(config);
    try {
        const prompt = await session.step(prefix);
        assert.equal(prompt.phase, 'prompt');
        let installed = false;
        await assert.rejects(session.restoreCommandBoundary(() => { installed = true; }),
            /waiting command boundary/);
        assert.equal(installed, false);
        assert.equal((await session.step('\x1b')).phase, 'command');
        refused++;
    } finally { await session.close(); }
}

// A failed installer leaves no old reader running, and can still be closed.
const { session } = await createEngineSession(config);
const failure = new Error('installer failed');
await assert.rejects(session.restoreCommandBoundary(() => { throw failure; }),
    error => error === failure);
await assert.rejects(session.step('.'), error => error === failure);
await session.close();
await assert.rejects(session.restoreCommandBoundary(() => {}), /waiting command boundary/);

costs.sort((a, b) => a - b);
assert.ok(hallucinatedRestarts > 0, 'resume must exercise random hallucination redraws');
console.log(JSON.stringify({ passed: true, cases: cases.length, observations,
    animationFrames: frames, commandRestarts: restored, refusedPrompts: refused,
    hallucinatedRestarts,
    resumeMilliseconds: { median: costs[Math.floor(costs.length / 2)],
        max: costs.at(-1) },
    scope: 'Command-stack resume only; no state capture, import or undo claim.' }, null, 2));
