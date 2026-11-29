import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { projectScriptState, captureScriptState } from '../js/livesnap_script.js';
import { createSession } from '../phase2-adapter.mjs';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { nh_callback, nh_callback_run, tutorial, l_nhcore_init } from '../js/nhlua.js';
import { stinky_nemesis } from '../js/questpgr.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const contract = { registry: read('phase2/state/nethack-5.0.0.json'), schema: read('phase2/state/livesnap.schema.json') };
const examples = ['base', 'quendor'].map(name => decodeLivesnap(read(`phase2/example/${name}.livesnap.json`), contract));
const example = read('phase2/example/session.json');
const fresh = () => structuredClone(examples[0].global.scriptState);
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try { for (const key of example.segments[0].keys) await session.step(key); return await action(session); }
    finally { await session.close(); }
}

test('both external script records retain all fields without aliases or initialization effects', () => {
    for (const state of examples) {
        const record = state.global.scriptState, before = structuredClone(record);
        const rng = contexts(), calls = getRngLog().length;
        const root = projectScriptState(record);
        assert.deepEqual(captureScriptState(root), record);
        root.nhcb.cmd_before.push('changed'); root.nhcore_call_available.enter_tutorial = false;
        assert.deepEqual(record, before); assert.deepEqual(contexts(), rng); assert.equal(getRngLog().length, calls);
    }
});

test('all 64 callback and readiness combinations use native names and preserve their ordered sets', () => {
    const fields = ['commandBefore', 'levelEnter', 'levelLeave', 'endTurn'];
    const names = ['tutorial command filter', 'tutorial enter', 'tutorial leave', 'tutorial turn'];
    for (let mask = 0; mask < 64; mask++) {
        const record = fresh();
        for (let i = 0; i < 4; i++) record.data.callbacks[fields[i]] = mask & (1 << i) ? [names[i]] : [];
        record.data.tutorialTransitionAvailable = !!(mask & 16); record.data.questTextLoaded = !!(mask & 32);
        const root = projectScriptState(record);
        assert.deepEqual(captureScriptState(root), record);
        assert.deepEqual(root.nhcb.level_enter, mask & 2 ? ['tutorial_enter'] : []);
        const disk = captureScriptState(projectScriptState(record, 'c-load'));
        assert.deepEqual(disk.data.callbacks, record.data.callbacks);
        assert.equal(disk.data.tutorialTransitionAvailable, true); assert.equal(disk.data.questTextLoaded, false);
    }
    const legacy = fresh(); delete legacy.data.tutorialTransitionAvailable; delete legacy.data.questTextLoaded;
    assert.deepEqual(captureScriptState(projectScriptState(legacy)).data,
        { callbacks: legacy.data.callbacks, tutorialTransitionAvailable: true, questTextLoaded: false });
});

test('native callback registration changes real command admission and consumed tutorial gates remain closed', async () => {
    await base(async () => {
        nh_callback('cmd_before', 'tutorial_cmd_before'); nh_callback('cmd_before', 'tutorial_cmd_before');
        nh_callback('end_turn', 'tutorial_turn');
        assert.equal(nh_callback_run('cmd_before', 'save'), false);
        assert.equal(nh_callback_run('cmd_before', 'inventory'), true);
        const record = captureScriptState(game);
        Object.assign(game, projectScriptState(record));
        assert.equal(nh_callback_run('cmd_before', 'save'), false);
        assert.deepEqual(record.data.callbacks.commandBefore, ['tutorial command filter']);
        await tutorial(false);
        const consumed = captureScriptState(game);
        assert.equal(consumed.data.tutorialTransitionAvailable, false);
        assert.deepEqual(consumed.data.callbacks.commandBefore, []);
        assert.deepEqual(consumed.data.callbacks.endTurn, []);
        Object.assign(game, projectScriptState(consumed));
        const inventory = game.invent, before = contexts(), calls = getRngLog().length;
        await tutorial(true);
        assert.equal(game.invent, inventory); assert.equal(!!game.gmst_stored, false);
        assert.deepEqual(contexts(), before); assert.equal(getRngLog().length, calls);
    });
});

test('restored quest readiness controls the next native script initialization exactly', async () => {
    await base(() => {
        for (const loaded of [false, true]) {
            const record = fresh(); record.data.questTextLoaded = loaded;
            const before = contexts(), calls = getRngLog().length;
            Object.assign(game, projectScriptState(record));
            assert.deepEqual(contexts(), before); assert.equal(getRngLog().length, calls);
            stinky_nemesis(); assert.equal(getRngLog().length - calls, loaded ? 0 : 2);
            const warm = captureScriptState(game), after = getRngLog().length;
            assert.equal(warm.data.questTextLoaded, true);
            Object.assign(game, projectScriptState(warm)); stinky_nemesis();
            assert.equal(getRngLog().length, after);
            Object.assign(game, projectScriptState(warm, 'c-load')); stinky_nemesis();
            assert.equal(getRngLog().length - after, 2);
        }
    });
});

test('unregistered callbacks, duplicates and conflicting native tutorial gates reject', () => {
    const r = fresh(); r.data.callbacks.commandBefore = ['unknown'];
    assert.throws(() => projectScriptState(r), /registered ordered set/);
    r.data.callbacks.commandBefore = ['tutorial command filter', 'tutorial command filter'];
    assert.throws(() => projectScriptState(r), /registered ordered set/);
    assert.throws(() => projectScriptState(fresh(), 'unknown'), /unknown resume mode/);
    assert.throws(() => projectScriptState({ ...fresh(), kind: 'unknown' }), /unsupported script ruleset/);
    assert.throws(() => captureScriptState({ nhcb: { unknown: [] } }), /unregistered native callback hook/);
    assert.throws(() => captureScriptState({ nhcb: { end_turn: ['unknown'] } }), /registered ordered set/);
    assert.throws(() => captureScriptState({ nhcore_call_available: { enter_tutorial: true, leave_tutorial: false } }), /gates disagree/);
});

test('core initialization reopens tutorial gates and disk serialization omits process readiness', async () => {
    await base(() => {
        game.nhcore_call_available = { enter_tutorial: false, leave_tutorial: false };
        game.questlua = true; nh_callback('level_enter', 'tutorial_enter');
        const saved = gamestate_decode(gamestate_encode(game));
        assert.equal(Object.hasOwn(saved, 'nhcore_call_available'), false);
        assert.equal(Object.hasOwn(saved, 'questlua'), false);
        assert.deepEqual(saved.nhcb.level_enter, ['tutorial_enter']);
        const start = getRngLog().length; l_nhcore_init();
        assert.deepEqual(game.nhcore_call_available, { enter_tutorial: true, leave_tutorial: true });
        assert.equal(getRngLog().length - start, 2);
    });
});

test('actual disk save and reload reset process readiness while preserving callback registration', async () => {
    const entries = new Map(), storage = { getItem: k => entries.get(k) ?? null,
        setItem: (k, v) => entries.set(k, String(v)), removeItem: k => entries.delete(k),
        key: i => [...entries.keys()][i] ?? null, get length() { return entries.size; } };
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial\n' };
    let launched = await createEngineSession(config, { storage });
    try {
        game.nhcore_call_available = { enter_tutorial: false, leave_tutorial: false }; game.questlua = true;
        nh_callback('level_enter', 'tutorial_enter');
        assert.equal((await launched.session.step('S')).phase, 'prompt');
        assert.equal((await launched.session.step('y')).phase, 'terminal');
    } finally { await launched.session.close(); }
    launched = await createEngineSession(config, { storage });
    try {
        assert.equal(launched.observation.phase, 'command');
        const restored = captureScriptState(game);
        assert.equal(restored.data.tutorialTransitionAvailable, true); assert.equal(restored.data.questTextLoaded, false);
        assert.deepEqual(restored.data.callbacks.levelEnter, ['tutorial enter']);
    } finally { await launched.session.close(); }
});

test('ordinary script capture and reinstalls preserve all subsequent observations and RNG contexts', async () => {
    const keys = [...'.s#attributes\n \x1b']; let restores = 0;
    async function trace(restore) {
        return base(async session => {
            assert.deepEqual(captureScriptState(game), fresh());
            const out = [];
            for (const key of keys) {
                const observation = await session.step(key); out.push(observation);
                if (!restore || observation.phase !== 'command') continue;
                const before = contexts(), calls = getRngLog().length;
                const staged = projectScriptState(captureScriptState(game));
                const result = await session.restoreCommandBoundary(() => Object.assign(game, staged));
                assert.deepEqual(result, { ...observation, rng: [], animationFrames: [] });
                assert.deepEqual(contexts(), before); assert.equal(getRngLog().length, calls); restores++;
            }
            return out;
        });
    }
    assert.deepEqual(await trace(true), await trace(false)); assert.ok(restores >= 3);
    console.log(JSON.stringify({ scriptReinstalls: restores, pairedObservations: keys.length }));
});
