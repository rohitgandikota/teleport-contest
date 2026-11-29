import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';

const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,disclose:none\n' };
const settled = observation => ({ ...observation, rng: [], animationFrames: [] });
// Public state spells out untouched lazy display/Lua streams canonically.
const rng = async session => (await session.exportLivesnap()).game.parts.global.rng;
function same(actual, expected) {
    // Bound failures to a useful cell or field, not thousands of screen rows.
    const differences = [];
    function visit(a, b, path) {
        if (Object.is(a, b) || differences.length >= 8) return;
        if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) visit(a[key], b[key], `${path}.${key}`);
        } else differences.push({ path, actual: a, expected: b });
    }
    visit(actual, expected, '$'); assert.deepEqual(differences, []);
}
async function type(session, keys) {
    let result;
    for (const key of keys) result = await session.step(key);
    return result;
}

test('raw undo restores complete observations and the next native RNG sequence', async () => {
    const { session, observation } = await createSession(config);
    try {
        const first = await session.step('.'), state = await rng(session);
        const second = await session.step('.');
        same(await session.step('\x1a'), settled(first)); same(await rng(session), state);
        same(await session.step('.'), second);
        assert.equal(game.u.uconduct.reserved1, 1);
        same(await type(session, '99\x1a'), settled(observation));
        assert.equal(game.u.uconduct.reserved1, 0);
    } finally { await session.close(); }
});

test('retention counts free commands and keeps exactly the configured moves', async () => {
    const { session, observation } = await createSession({ ...config, historyLimit: 2 });
    const observations = [observation];
    try {
        for (const key of ['.', '\x12', 's', '.']) observations.push(await session.step(key));
        same(await type(session, '00087\x1a'), settled(observations[2]));
        same(await session.step('\x1a'), settled(observations[2]));
    } finally { await session.close(); }
});

test('undo key is ordinary input after a direction prefix and inside a menu', async () => {
    async function run(undo) {
        const { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc + `OPTIONS=${undo ? '' : '!'}undo\n` });
        const result = [observation];
        try {
            for (const key of ['F', '\x1a', 'i', '\x1a', '\x1b']) result.push(await session.step(key));
            return result;
        } finally { await session.close(); }
    }
    same(await run(true), await run(false));
});

test('numeric keypad count and swapped control key follow the active layout', async () => {
    for (const [layout, command] of [['1', 'n87\x1a'], ['1', 'n\x1a'], ['-1', '\x19']]) {
        const { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc + `OPTIONS=number_pad:${layout}\n` });
        try {
            await session.step('.'); same(await type(session, command), settled(observation));
        } finally { await session.close(); }
    }
});

test('an imported game begins at a new history root', async () => {
    const record = JSON.parse(readFileSync(new URL('../phase2/example/base.livesnap.json', import.meta.url)));
    const { session, observation } = await importLivesnap(record);
    try {
        same(await session.step('\x1a'), settled(observation));
        const next = await session.step('.');
        same(await type(session, '87\x1a'), settled(observation));
        same(await session.step('.'), next);
    } finally { await session.close(); }
});

test('extended undo and redo restore a counted sequence without gameplay', async () => {
    const { session, observation } = await createSession(config);
    try {
        await session.step('.'); await session.step('\x12'); const end = await session.step('.');
        same(await type(session, '#undo 3\n'), settled(observation));
        same(await type(session, '#redo 3\n'), settled(end));
        same(await type(session, '#redo\n'), settled(end));
    } finally { await session.close(); }
});

test('cancelled extended prompts preserve the redo tail and branch conduct', async () => {
    const { session, observation } = await createSession(config);
    try {
        const end = await session.step('.');
        same(await session.step('\x1a'), settled(observation));
        same(await type(session, '#\x1b'), settled(observation));
        assert.equal(game.u.uconduct.reserved1, 0);
        same(await type(session, '#redo\n'), settled(end));
        await session.step('\x1a');
        await session.step('\x12');
        assert.equal(game.u.uconduct.reserved1, 1);
        const snapshot = await session.exportLivesnap();
        await type(session, '#redo\n');
        assert.equal(game.moves, Number(snapshot.game.parts.global.time.moves));
        assert.equal(game.u.uconduct.reserved1, 1);
    } finally { await session.close(); }
});

test('all-zero and edited counts send the control key to the native reader', async () => {
    for (const keys of ['0\x1a', '5\b\x1a']) {
        const { session } = await createSession(config);
        try {
            await session.step('.'); const turn = game.moves;
            const result = await type(session, keys);
            assert.equal(result.turn, turn);
            assert.ok(result.screen.cells[0].map(c => c.ch).join('').includes('Suspend command not available.'));
        } finally { await session.close(); }
    }
});

test('restoration leaves shared history owners immutable, including retained levels', async () => {
    function freeze(value) {
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return;
        if (value instanceof Map) for (const child of value.values()) freeze(child);
        else for (const child of Object.values(value)) freeze(child);
        Object.freeze(value);
    }
    for (const external of [false, true]) {
        const record = external && JSON.parse(readFileSync(new URL('../phase2/example/quendor.livesnap.json', import.meta.url)));
        const { session, observation } = external ? await importLivesnap(record) : await createSession(config);
        try {
            const before = await session.exportLivesnap();
            const after = await session.step('\x12'), saved = await session.exportLivesnap();
            for (const point of session._history) freeze(point);
            same(await session.step('\x1a'), settled(observation));
            same((await session.exportLivesnap()).game.parts, before.game.parts);
            same(await type(session, '#redo\n'), settled(after));
            same((await session.exportLivesnap()).game.parts, saved.game.parts);
            await session.step('\x1a');
            await session.step('\x12');
            same(await session.step('\x1a'), settled(observation));
            same((await session.exportLivesnap()).game.parts, before.game.parts);
        } finally { await session.close(); }
    }
});
