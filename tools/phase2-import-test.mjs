import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { decodeLivesnap, encodeLivesnap } from '../js/livesnap.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const contract = { schema: read('phase2/state/livesnap.schema.json'), registry: read('phase2/state/nethack-5.0.0.json') };
const example = read('phase2/example/session.json');
const records = Object.fromEntries(['base', 'quendor'].map(name => [name, read(`phase2/example/${name}.livesnap.json`)]));
const canonical = record => JSON.parse(encodeLivesnap(decodeLivesnap(record, contract), contract));
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const settled = observation => ({ ...observation, rng: [], animationFrames: [] });
function same(actual, expected, message = '') {
    const differences = [];
    function visit(a, b, path) {
        if (Object.is(a, b) || differences.length >= 12) return;
        if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) visit(a[key], b[key], `${path}.${key}`);
        } else differences.push({ path, actual: a, expected: b });
    }
    visit(actual, expected, '$'); assert.deepEqual(differences, [], message);
}

// Runs first, before any createSession: imported games need no seeded startup.
test('both supplied records import into fresh hosts and re-export every saved field', async () => {
    for (const [name, record] of Object.entries(records)) {
        const before = canonical(record), state = decodeLivesnap(record, contract);
        const { session, observation } = await importLivesnap(record);
        try {
            assert.equal(observation.phase, 'command');
            assert.equal(observation.turn, Number(state.global.time.moves));
            assert.deepEqual(observation.rng, []); assert.deepEqual(observation.animationFrames, []);
            assert.deepEqual(getRngLog(), []);
            assert.deepEqual(contexts(), [state.global.rng.core, state.global.rng.display, state.global.rng.lua]);
            const output = canonical(await session.exportLivesnap());
            const expected = structuredClone(before);
            expected.game.manifest.generation = String(BigInt(expected.game.manifest.generation) + 1n);
            same(output, expected); same(canonical(record), before);
            assert.deepEqual(contexts(), [state.global.rng.core, state.global.rng.display, state.global.rng.lua]);
            console.log(JSON.stringify({ external: name, rngCalls: getRngLog().length }));
        } finally { await session.close(); }
    }
});

test('external base continuation matches all supplied screens and RNG calls', async () => {
    // The supplied trace starts its imported base segment after seven screens
    // and 2,845 calls; Quendor begins after the next four screens and 62 calls.
    const { session, observation } = await importLivesnap(records.base);
    const observations = [observation];
    try {
        for (const key of example.segments[1].keys) observations.push(await session.step(key));
        same(observations.flatMap(o => [...o.animationFrames, o.screen]), example.reference.screens.slice(7, 11));
        assert.deepEqual(observations.flatMap(o => o.rng), example.reference.rng.slice(2845, 2907));
    } finally { await session.close(); }
});

async function route(config, keys, restore) {
    let { session, observation } = await createSession(config);
    const observations = [observation]; let imports = 0;
    async function checkpoint() {
        if (!restore || observation.phase !== 'command') return;
        const before = contexts(), record = await session.exportLivesnap();
        assert.deepEqual(contexts(), before);
        // Untouched native display/Lua contexts are lazy; the portable record
        // stores their exact seeded state even before their first draw.
        const rng = decodeLivesnap(record, contract).global.rng;
        await session.close();
        const resumed = await importLivesnap(record, config);
        session = resumed.session;
        same(resumed.observation, settled(observation), `input ${record.game.manifest.checkpoint.inputSequence}`);
        assert.deepEqual(contexts(), [rng.core, rng.display, rng.lua]);
        assert.deepEqual(getRngLog(), []);
        imports++;
    }
    try {
        await checkpoint();
        for (const key of keys) {
            observation = await session.step(key); observations.push(observation);
            await checkpoint();
        }
        return { observations, imports };
    } finally { await session.close(); }
}

test('fresh imports preserve complete ordinary observations, counts, menus and redraws', async () => {
    const config = example.segments[0].config;
    const keys = [...example.segments[0].keys, ...example.segments[1].keys, '2', 's', 'i', '\x1b', '#', '\x1b', '\x12', '.'];
    const before = await route(config, keys, false), after = await route(config, keys, true);
    same(after.observations, before.observations);
    assert.ok(after.imports >= 10);
    console.log(JSON.stringify({ imports: after.imports, observations: after.observations.length }));
});

test('fresh imports preserve actual tutorial suspension and exit', async () => {
    const { moves, ...config } = read('tools/phase2/tutorial-state-inputs.json').entryExit;
    const before = await route(config, moves, false), after = await route(config, moves, true);
    same(after.observations, before.observations); assert.ok(after.imports >= 3);
    assert.equal(game.gmst_stored, false);
    console.log(JSON.stringify({ tutorialImports: after.imports, observations: after.observations.length }));
});

test('fresh imports preserve hallucinated glyphs and subsequent display randomness', async () => {
    const { name, moves, ...config } = read('tools/phase2/presentation-inputs.json').cases[1];
    const native = await route(config, moves, false), restored = await route(config, moves, true);
    same(restored.observations, native.observations);
    assert.ok(restored.imports >= 8);
    console.log(JSON.stringify({ name, imports: restored.imports, observations: restored.observations.length }));
});

test('Quendor imports retain enabled code, live closures, reflections and following commands', async () => {
    const config = { ...example.segments[2].config, jsModules: records.quendor.config.jsModules };
    const keys = example.segments[2].keys.slice(0, 59);
    const before = await route(config, keys, false), after = await route(config, keys, true);
    same(after.observations, before.observations); assert.ok(after.imports >= 4);
    console.log(JSON.stringify({ extensionImports: after.imports, observations: after.observations.length }));
});

test('external Quendor continuation preserves native observations and all reference RNG calls', async () => {
    async function continueGame(importing) {
        const { session, observation } = importing ? await importLivesnap(records.quendor)
            : await createSession({ ...example.segments[2].config, jsModules: records.quendor.config.jsModules });
        let current = observation;
        try {
            if (!importing)
                for (const key of example.segments[2].keys.slice(0, 59)) current = await session.step(key);
            const observations = [settled(current)];
            for (const key of example.segments[3].keys) observations.push(await session.step(key));
            return observations;
        } finally { await session.close(); }
    }
    const native = await continueGame(false), restored = await continueGame(true);
    same(restored, native);
    assert.deepEqual(restored.flatMap(o => o.rng), example.reference.rng.slice(5464));
    assert.equal(restored.flatMap(o => o.rng).length, 1163);
    assert.equal(restored.flatMap(o => o.animationFrames).length, 54);
    // Native and imported screens agree. Both retain the existing landmark
    // painting difference from reference screen 119 onward; no C screen
    // equivalence is asserted for this continuation.
});

test('import validates config before replacing owners and preserves saved undo preferences', async () => {
    const record = structuredClone(records.base);
    record.settings.historyEnabled = false;
    record.game.manifest.generation = '9007199254740993';
    record.game.manifest.checkpoint.inputSequence = '9007199254740995';
    const disabled = { id: 'disabled', entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id: 'disabled', version: 1, name: 'Disabled', description: '', defaultEnabled: true, entry: 'index.mjs' }),
        'index.mjs': 'throw new Error("disabled module evaluated");',
    } };
    const config = { ...record.config, historyLimit: 2, jsModules: [disabled] };
    await assert.rejects(importLivesnap(record, { ...config, seed: config.seed + 1 }), /launch settings differ/);
    const { session } = await importLivesnap(record, config);
    try {
        assert.equal(game.iflags.undo, false);
        assert.equal(game.extensionChoices[0].enabled, false);
        const output = await session.exportLivesnap();
        assert.equal(output.game.manifest.generation, '9007199254740994');
        assert.equal(output.game.manifest.checkpoint.inputSequence, '9007199254740995');
        assert.equal(output.settings.historyEnabled, false);
        assert.equal(Object.hasOwn(output.config, 'historyLimit'), false);
        assert.equal(Object.hasOwn(output.config, 'jsModules'), false);
        await assert.rejects(importLivesnap(record), /Close the active session/);
        assert.equal((await session.step('.')).phase, 'command');
    } finally { await session.close(); }
});
