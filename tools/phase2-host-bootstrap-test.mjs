// Fresh host component controls. This is not a full Livesnap import test.
// Assertion and observation bodies derive from the passed isolated packet.
import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const root = new URL('../', import.meta.url);
const variant = 'candidate';
const sha = data => createHash('sha256').update(data).digest('hex');
const json = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? `${v}n` : v);
const hash = value => sha(json(value));
if (process.argv.length !== 2 && (process.argv.length !== 4 || process.argv[2] !== '--report'))
    throw new TypeError('Usage: phase2-host-bootstrap-test.mjs [--report NEW_PATH]');
const reportPath = process.argv[3] ? resolve(process.argv[3]) : null;
if (reportPath) {
    try { await stat(reportPath); throw new Error('Report path already exists'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const controls = JSON.parse(await readFile(new URL('tools/phase2/host-bootstrap-controls.json', root)));
const fixtureBytes = await readFile(new URL('phase2/example/quendor.livesnap.json', root));
assert.equal(sha(fixtureBytes), controls.exampleSha256);
assert.equal(sha(controls.counterSource), controls.counterSha256);
const inputs = controls.inputs, counterSource = controls.counterSource;
const example = JSON.parse(fixtureBytes);
const { createEngineSession, createEngineHost, captureScreen } = await import(new URL('js/phase2_session.js', root));
const state = await import(new URL('js/gstate.js', root));
const { getRngLog } = await import(new URL('js/rng.js', root));
const { tty_get_nhwindow, NHW_STATUS, NHW_MESSAGE } = await import(new URL('js/tty/wintty.js', root));
const { objects, obj_descr, NUM_OBJECTS } = await import(new URL('js/objects_data.js', root));
const { mons, NUMMONS } = await import(new URL('js/monst_data.js', root));
const { get_configfile } = await import(new URL('js/cfgfiles.js', root));
const { buildExtensionLevel } = await import(new URL('js/extension-host.js', root));
const groups = [], ordinary = [];
const baseline = controls.baseline;
const fixtureModule = (id, source, defaultEnabled = false) => ({ id, entry: 'index.mjs', files: {
    'module.json': JSON.stringify({ id, version: 1, name: id, description: id,
        defaultEnabled, entry: 'index.mjs' }),
    'index.mjs': source,
} });
const counter = fixtureModule('counter', counterSource);
const disabled = fixtureModule('disabled', 'throw new Error("disabled module evaluated");', true);
const counters = { installs: 1, commands: 0, turns: 0, travel: 0, builders: 0, __host_enabled: true };
const states = () => Object.fromEntries([...(state.game.extensionHost?.states ?? [])]
    .map(([id, value]) => [id, value.snapshot()]));
const rngState = g => structuredClone({ core: g.coreCtx, display: g.dispCtx, lua: g.luaCtx });
const baseTables = hash({ objects, obj_descr, mons });
async function check(name, body) {
    try { groups.push({ name, passed: true, ...await body() }); }
    catch (error) { groups.push({ name, passed: false, error: error.stack }); }
}
function storage() {
    const values = new Map(), calls = { getItem: 0, setItem: 0, removeItem: 0, key: 0, length: 0 };
    return { calls, handle: {
        getItem(k) { calls.getItem++; return values.get(k) ?? null; },
        setItem(k, v) { calls.setItem++; values.set(k, String(v)); },
        removeItem(k) { calls.removeItem++; values.delete(k); },
        key(i) { calls.key++; return [...values.keys()][i] ?? null; },
        get length() { calls.length++; return values.size; },
    } };
}
function hostOnly(session, store) {
    const g = state.game;
    for (const key of ['coreCtx', 'dispCtx', 'luaCtx', 'currentSeed', 'u', 'level',
        'dungeons', 'plname', 'moves', 'rc', 'ubirthday']) assert.equal(Object.hasOwn(g, key), false, key);
    assert.deepEqual(getRngLog(), []);
    assert.equal(session._input, null);
    assert.equal(session._driver, undefined);
    assert.deepEqual(session._pendingAnimFrames, []);
    assert.equal(g.nhDisplay, session._display);
    assert.equal(g.storage, store.handle);
    assert.ok(Object.values(store.calls).every(n => n === 0));
    assert.equal(g.iflags.window_inited, true);
    assert.equal(g.iflags.colorcount, 256);
    assert.equal(tty_get_nhwindow(g.WIN_STATUS).type, NHW_STATUS);
    assert.equal(tty_get_nhwindow(g.WIN_STATUS + 1).type, NHW_MESSAGE);
    assert.equal(typeof g.in_rooms, 'function');
    assert.equal(typeof g._newsym_ref, 'function');
    assert.equal(typeof g._cansee_ref, 'function');
    const screen = captureScreen(session._display);
    assert.equal(screen.cells.length, 24);
    for (const row of screen.cells) {
        assert.equal(row.length, 80);
        assert.ok(row.every(cell => cell.ch === ' ' && cell.attr === 0 && cell.color === 'default'));
    }
    assert.deepEqual(screen.cursor, { row: 0, col: 0, visible: true });
    assert.notEqual(g.objects, objects);
    assert.notEqual(g.objects[0], objects[0]);
    assert.notEqual(g.mons, mons);
    assert.notEqual(g.mons[0], mons[0]);
    assert.equal(hash({ objects, obj_descr, mons }), baseTables);
    return { rngContextsCreated: 0, rngCalls: 0, inputReads: 0,
        animationFrames: 0, nativeWorldCreated: false, storageCalls: { ...store.calls } };
}

if (variant === 'candidate') {
    await check('fresh host ignores RC, defaults and seed; owns real empty windows', async () => {
        const store = storage();
        const config = { ...inputs.host, jsModules: [disabled] };
        const session = await createEngineHost(config, { storage: store.handle });
        try {
            const result = hostOnly(session, store);
            assert.equal(session.config, config);
            assert.equal(state.game.fixed_datetime, config.datetime);
            assert.equal(state.game.fixed_tzOffset, config.tzOffset);
            assert.equal(get_configfile(), config.configfile_path);
            assert.equal(state.game.extensionChoices[0].enabled, false);
            assert.deepEqual(state.game.extensionHost.registry.modules, []);
            await assert.rejects(createEngineHost(config), /Close the active session/);
            await assert.rejects(session.step('x'), /step is already in progress/);
            return result;
        } finally { await session.close(); }
    });
    await check('real install and native tables, with no event or builder callback', async () => {
        const store = storage();
        const config = { ...inputs.host, jsModules: [disabled, counter] };
        const session = await createEngineHost(config, { storage: store.handle }, ['counter']);
        try {
            const result = hostOnly(session, store), host = state.game.extensionHost;
            assert.deepEqual(states(), { counter: counters });
            assert.deepEqual(host.registry.modules, [{ id: 'counter', version: 1, namespace: 'counter' }]);
            assert.equal(host.hooks.has('cmd_before'), true);
            assert.equal(host.hooks.has('end_turn'), true);
            assert.equal(host.builders.has('oracle'), true);
            assert.equal(host.types.objects.length, 1);
            assert.equal(host.types.monsters.length, 1);
            assert.deepEqual(state.game.objects[NUM_OBJECTS], host.types.objects[0].data);
            assert.deepEqual(state.game.mons[NUMMONS], host.types.monsters[0].data);
            const atReturn = states();
            // Positive controls after bootstrap: the registered callbacks are
            // live. Import itself never dispatches these calls.
            await host.dispatch('cmd_before', {});
            await host.dispatch('end_turn', {});
            await host.dispatch('level_travel', {});
            await buildExtensionLevel('oracle');
            assert.deepEqual(states(), { counter: { ...counters, commands: 1, turns: 1, travel: 1, builders: 1 } });
            host.states.get('counter').restore({ __host_enabled: true, commands: 7 });
            await host.dispatch('cmd_before', {});
            assert.deepEqual(states(), { counter: { __host_enabled: true, commands: 8 } });
            assert.deepEqual(getRngLog(), []);
            return { ...result, atReturn, positiveControlCallbacks: 4, savedMapReplaced: true };
        } finally { await session.close(); }
    });
    await check('sequential fresh graphs reset module closures and host owners', async () => {
        const store = storage();
        const session = await createEngineHost({ ...inputs.host, jsModules: [counter] }, { storage: store.handle }, ['counter']);
        try {
            const result = hostOnly(session, store);
            assert.deepEqual(states(), { counter: counters });
            return { ...result, states: states() };
        } finally { await session.close(); }
    });
    await check('actual Quendor sources register five builders without entering a level', async () => {
        const store = storage();
        const session = await createEngineHost(example.config, { storage: store.handle }, ['quendor']);
        try {
            const result = hostOnly(session, store), host = state.game.extensionHost;
            assert.deepEqual(host.registry.modules, [{ id: 'quendor', version: 5, namespace: 'quendor' }]);
            assert.equal(host.builders.size, 5);
            const saved = states().quendor;
            assert.equal(saved.schema_version, 5);
            assert.equal(saved.mirror_complete, false);
            assert.equal(saved.thief_stage, 'dormant');
            assert.equal(saved.clockwork_oid, null);
            assert.deepEqual(saved.mirror_targets, []);
            assert.equal(host.hooks.has('end_turn'), true);
            for (const type of host.types.objects)
                assert.deepEqual(state.game.objects[type.index], type.data);
            for (const type of host.types.monsters)
                assert.deepEqual(state.game.mons[type.index], type.data);
            return { ...result, nativeTypes: Object.fromEntries(Object.entries(host.types).map(([k, v]) => [k, v.length])),
                builders: [...host.builders.keys()], moduleStateSha256: hash(saved) };
        } finally { await session.close(); }
    });
    await check('invalid saved ordering and module failure release the fresh host', async () => {
        const config = { ...inputs.host, jsModules: [counter, disabled] };
        for (const selected of [['missing'], ['counter', 'counter'], ['disabled', 'counter']])
            await assert.rejects(createEngineHost(config, {}, selected), /unique and in configured order/);
        await assert.rejects(createEngineHost(config, {}, ['disabled']), /disabled module evaluated/);
        const session = await createEngineHost(config);
        await session.close();
        await session.close();
        await assert.rejects(session.restoreCommandBoundary(() => {}), /waiting command boundary/);
        const fresh = await createEngineHost(config);
        const problem = new Error('test installer rejected');
        try {
            await assert.rejects(fresh.restoreCommandBoundary(() => { throw problem; }), e => e === problem);
            await assert.rejects(fresh.step('.'), e => e === problem);
            assert.equal(fresh._driver, undefined);
        } finally { await fresh.close(); }
        return { refusedSelections: 3, failedModuleCleaned: true, installerFailureCleaned: true };
    });
}

async function trace(input) {
    const { name, keys, expectedFirst, expectedLastPhase, moduleCounter, ...launch } = input;
    const config = moduleCounter ? { ...launch, jsModules: [counter] } : launch;
    const { session, observation } = await createEngineSession(config);
    const observations = [observation];
    try {
        const text = observation.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');
        assert.match(text, new RegExp(expectedFirst));
        for (const key of keys) observations.push(await session.step(key));
        assert.equal(observations.at(-1).phase, expectedLastPhase);
        if (moduleCounter) {
            assert.equal(observation.rng[0], 'rn2(1)=0', 'real CHOOSE draws before newgame');
            assert.ok(states().counter.commands > 0);
            assert.ok(states().counter.turns > 0);
        }
        const report = { name, keys: keys.length, observations: observations.length,
            phases: observations.map(o => o.phase),
            rngCalls: observations.reduce((n, o) => n + o.rng.length, 0),
            frames: observations.reduce((n, o) => n + o.animationFrames.length, 0),
            wholeSha256: hash(observations),
            streams: {
                screen: hash(observations.map(o => o.screen.cells)),
                cursor: hash(observations.map(o => o.screen.cursor)),
                rng: hash(observations.map(o => o.rng.flat())),
                boundaries: hash(observations.map(o => [o.phase, o.turn, o.rng.length])),
                frames: hash(observations.map(o => o.animationFrames)),
            },
            moduleState: states(),
        };
        // Used solely to exercise the fresh-driver seam with an actual live
        // root. This is deliberately not a portable state codec or importer.
        const native = state.game;
        const screen = structuredClone(session._display.grid);
        return { report, native, screen, final: observations.at(-1), config };
    } finally { await session.close(); }
}

for (const input of inputs.ordinary) {
    let captured;
    await check(`ordinary startup: ${input.name}`, async () => {
        captured = await trace(input);
        ordinary.push(captured.report);
        if (baseline) assert.deepEqual(captured.report, baseline.ordinary.find(c => c.name === input.name));
        return { observations: captured.report.observations, paired: !!baseline };
    });
    if (variant === 'candidate' && input.name === 'specified-command-flow') {
        await check('fresh installer reaches first command read without RNG or preamble', async () => {
            assert.ok(captured, 'the ordinary producer must have completed');
            const old = captured.native, beforeRng = rngState(old), store = storage();
            const session = await createEngineHost(captured.config, { storage: store.handle });
            try {
                hostOnly(session, store);
                assert.deepEqual(rngState(old), beforeRng, 'bootstrap did not touch the old native streams');
                let calls = 0;
                const observation = await session.restoreCommandBoundary(display => {
                    calls++;
                    assert.equal(session._input, null);
                    assert.equal(session._driver, undefined);
                    const host = state.game.extensionHost;
                    Object.assign(state.game, old);
                    state.game.extensionHost = host;
                    for (let y = 0; y < 24; y++) for (let x = 0; x < 80; x++) {
                        const cell = captured.screen[y][x];
                        display.setCell(x, y, cell.ch, cell.color, cell.attr);
                    }
                    display.setCursor(captured.final.screen.cursor.col, captured.final.screen.cursor.row);
                });
                assert.equal(calls, 1);
                assert.deepEqual(observation, { ...captured.final, rng: [], animationFrames: [] });
                assert.equal(state.game.nhDisplay, session._display);
                assert.equal(state.game.storage, store.handle);
                assert.equal(state.game.iflags.window_inited, true);
                assert.equal(state.game.moves, old.moves);
                assert.equal(state.game.hero_seq, old.hero_seq);
                assert.deepEqual(rngState(state.game), beforeRng);
                assert.deepEqual(getRngLog(), []);
                assert.equal(session._inputKind, 'command');
                assert.ok(session._input);
                return { installedActualRoot: true, inputReads: 1, installerCalls: calls,
                    rngCalls: 0, animationFrames: 0, observationExact: true,
                    scope: 'fresh command reader only, not a portable import or later-turn derivation' };
            } finally { await session.close(); }
        });
    }
}

if (variant === 'candidate') await check('prompt resume guard remains unchanged', async () => {
    const { name, keys, expectedFirst, expectedLastPhase, ...config } = inputs.ordinary[0];
    const { session } = await createEngineSession(config);
    try {
        assert.equal((await session.step('i')).phase, 'prompt');
        let called = false;
        await assert.rejects(session.restoreCommandBoundary(() => { called = true; }), /waiting command boundary/);
        assert.equal(called, false);
        assert.equal((await session.step('\x1b')).phase, 'command');
        return { installerCalls: 0, ordinaryPromptUnchanged: true };
    } finally { await session.close(); }
});
const report = { variant, node: process.version, groups, ordinary,
    passed: groups.every(g => g.passed), checks: groups.length,
    scope: 'Fresh host component and bounded ordinary controls, no complete Livesnap import' };
if (reportPath) await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
