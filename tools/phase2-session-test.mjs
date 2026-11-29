// Incremental driving must preserve the existing engine's complete key stream.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSession as createEngineSession } from '../phase2-adapter.mjs';
import { runSegment } from '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { decodeScreen } from '../frozen/screen-decode.mjs';
import { DEC_TO_UNICODE } from '../js/terminal.js';

const config = {
    seed: 1,
    datetime: '20000110090000',
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial,disclose:none\n',
};
let observations = 0, frames = 0;

function checkScreen(screen) {
    assert.deepEqual(Object.keys(screen).sort(), ['cells', 'cursor']);
    assert.equal(screen.cells.length, 24);
    for (const row of screen.cells) {
        assert.equal(row.length, 80);
        for (const cell of row) {
            assert.deepEqual(Object.keys(cell).sort(), ['attr', 'ch', 'color']);
            assert.equal([...cell.ch].length, 1);
            const cp = cell.ch.codePointAt(0);
            assert.ok(cp < 0xd800 || cp > 0xdfff);
            assert.ok(cell.color === 'default'
                || Number.isInteger(cell.color) && cell.color >= 0 && cell.color <= 255
                || typeof cell.color === 'string' && /^#[0-9a-f]{6}$/.test(cell.color));
            assert.ok(Number.isInteger(cell.attr) && cell.attr >= 0 && cell.attr <= 7);
        }
    }
    assert.deepEqual(Object.keys(screen.cursor).sort(), ['col', 'row', 'visible']);
    assert.ok(screen.cursor.row >= 0 && screen.cursor.row < 24);
    assert.ok(screen.cursor.col >= 0 && screen.cursor.col < 80);
    assert.equal(screen.cursor.visible, true);
}

function checkObservation(o) {
    observations++;
    assert.deepEqual(Object.keys(o).sort(), ['animationFrames', 'phase', 'rng', 'screen', 'turn']);
    assert.ok(['command', 'prompt', 'terminal'].includes(o.phase));
    assert.ok(Number.isInteger(o.turn) && o.turn >= 0);
    checkScreen(o.screen);
    assert.ok(Array.isArray(o.rng));
    for (const call of o.rng)
        assert.match(call, /^(?:rn2|rnd|rn1|rnl|rne|rnz|d)\(-?\d+(?:,-?\d+)?\)=-?\d+$/);
    assert.ok(Array.isArray(o.animationFrames));
    for (const frame of o.animationFrames) { checkScreen(frame); frames++; }
}

async function boundaries(extraRc, keys, phases) {
    const { session, observation } = await createEngineSession({
        ...config, nethackrc: config.nethackrc + extraRc,
    });
    try {
        checkObservation(observation);
        assert.equal(observation.phase, 'command');
        assert.ok(observation.rng.length > 0);
        const original = JSON.stringify(observation);
        for (let i = 0; i < keys.length; i++) {
            const o = await session.step(keys[i]);
            checkObservation(o);
            assert.equal(o.phase, phases[i], `key ${JSON.stringify(keys[i])} at ${i}`);
        }
        assert.equal(JSON.stringify(observation), original, 'later steps must not mutate prior observations');
    } finally { await session.close(); }
}

await boundaries('', ['2', 's', 'F', '\x1b', 'i', '\x1b', '\x12', '#', '\x1b'],
    ['prompt', 'command', 'prompt', 'command', 'prompt', 'command', 'command', 'prompt', 'command']);
await boundaries('OPTIONS=number_pad:1\n', ['n', '2', 's'], ['prompt', 'prompt', 'command']);
await boundaries('', [...'#quit\ny '], [...Array(7).fill('prompt'), 'terminal']);

// Close at each type of suspended reader, then launch again in the same graph.
let startup;
for (const keys of ['', '2', 'F', 'i', '#', 'z']) {
    const { session, observation } = await createEngineSession(config);
    if (!startup) startup = observation;
    else assert.deepEqual(observation, startup);
    await assert.rejects(createEngineSession(config), /Close the active session/);
    await assert.rejects(session.step('two'), /one character/);
    for (const key of keys) checkObservation(await session.step(key));
    await session.close();
    await session.close();
    await assert.rejects(session.step('.'), /not accepting input/);
}

// A maintained camera recipe exercises real prompts and delay_output calls.
// Compare with the bulk driver, not with a new set of expected game answers.
const recipe = JSON.parse(await readFile(new URL(
    './gen-sessions/generated/camera-light-cleanup.session.json', import.meta.url)));
const { seed, datetime, nethackrc, moves } = recipe.segments[0];
const input = { seed, datetime, nethackrc, moves };
const bulk = await runSegment(input);
const bulkScreens = bulk.getScreens();
const bulkRng = bulk.getRngSlices();
const bulkFrames = bulk.getAnimationFramesByStep();
const bulkCursors = bulk.getCursors();
const { session, observation } = await createEngineSession(input);
try {
    let o = observation;
    const keys = [...moves];
    assert.equal(bulkScreens.length, keys.length + 1);
    for (let i = 0; i <= keys.length; i++) {
        checkObservation(o);
        assert.equal(game.nhDisplay.terminal.serialize(), bulkScreens[i], `screen ${i}`);
        assert.deepEqual(o.rng, bulkRng[i], `RNG ${i}`);
        assert.deepEqual([o.screen.cursor.col, o.screen.cursor.row, 1], bulkCursors[i]);
        assert.equal(o.animationFrames.length, bulkFrames[i].length, `animation count ${i}`);
        for (let f = 0; f < bulkFrames[i].length; f++) {
            const expected = bulkFrames[i][f];
            const cells = decodeScreen(expected.screen).map(row => row.map(cell => ({
                ch: cell.decgfx ? (DEC_TO_UNICODE[cell.ch] || cell.ch) : cell.ch,
                // The frozen bulk serializer writes raw NetHack black as
                // ANSI30; the Phase Two capture resolves it to bright black.
                color: cell.color === 8 ? 'default' : cell.color === 0 ? 8 : cell.color,
                attr: cell.attr,
            })));
            assert.deepEqual(o.animationFrames[f], { cells,
                cursor: { col: expected.cursor[0], row: expected.cursor[1], visible: true } },
            `animation pixels ${i}/${f}`);
        }
        if (i < keys.length) o = await session.step(keys[i]);
    }
} finally { await session.close(); }
assert.ok(frames > 0, 'the camera case must exercise animation capture');
console.log(JSON.stringify({ passed: true, observations, animationFrames: frames,
    checks: ['closed observation shape', 'command and prompt boundaries', 'counted commands',
        'terminal transition', 'close during prompts', 'sequential sessions',
        'immutable observations', 'bulk screen/cursor/RNG equality', 'animation pixels and order'] }, null, 2));
