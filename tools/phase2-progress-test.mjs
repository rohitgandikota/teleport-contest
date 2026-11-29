import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeText } from '../js/livesnap_native.js';
import { projectProgressState, captureProgressState } from '../js/livesnap_progress.js';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { objects } from '../js/objects_data.js';
import { mons, MFLAGS } from '../js/monst_data.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { delayed_killer, find_delayed_killer, dealloc_killer } from '../js/end.js';
import { discover_artifact } from '../js/artifact.js';
import { STONED, SLIMED, MV_KNOWS_EGG } from '../js/const.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const contract = { registry, schema: read('phase2/state/livesnap.schema.json') };
const examples = ['base', 'quendor'].map(name => read(`phase2/example/${name}.livesnap.json`));
const example = read('phase2/example/session.json');
const baseTables = nativeTables(registry, { objects, mons });
async function exampleTables(wire) {
    if (!wire.config.jsModules?.length) return baseTables;
    const choices = prepareModules(wire.config.jsModules), declarations = createExtensionRegistry();
    parseMods(choices, choices.map(c => c.id).join(','));
    const hooks = createModuleHooks(choices);
    const close = await loadModules(choices, (choice, namespace) => {
        const state = createModuleState(choice.id, choice.version);
        registerExtensionModule(declarations, choice, namespace,
            { state: state.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
    });
    try {
        const extensionTypes = buildExtensionTypes(declarations), nativeMons = [...mons];
        for (const t of extensionTypes.monsters) nativeMons[t.index] = t.data;
        return nativeTables(registry, { objects, mons: nativeMons, extensionTypes });
    } finally { close(); }
}
const fresh = () => decodeLivesnap(examples[0], contract);
async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try { for (const key of example.segments[0].keys) await session.step(key); return await action(session); }
    finally { await session.close(); }
}

test('both external progress records use native quest, artifact, species and killer owners', async () => {
    for (const wire of examples) {
        const state = decodeLivesnap(wire, contract), before = structuredClone(state.global), tables = await exampleTables(wire);
        const root = projectProgressState(state, tables);
        assert.deepEqual(captureProgressState(root, tables),
            { progress: state.global.progress, eggKnowledge: state.global.knowledge.eggKnowledge });
        root.quest_status.met_leader = 1; root.artiexist[1].gift = 1;
        root.mvitals[0].born++;
        assert.deepEqual(state.global, before);
    }
});

test('all quest fields, artifact flags, species counters, egg knowledge and static corpse flags stay independent', () => {
    const state = fresh(), r = state.global.progress;
    for (const [key, value] of Object.entries(r.quest)) if (typeof value === 'boolean') r.quest[key] = true;
    Object.assign(r.quest, { readinessRejections: 3, goalVisits: 7, leaderGender: 'female',
        nemesisGender: 'neuter', deityGender: 'male', leader: 'monster:999' });
    for (const a of Object.values(r.artifacts)) for (const key of Object.keys(a)) a[key] = true;
    r.artifactDiscoveryOrder = ['Stormbringer', 'Excalibur'];
    for (const [i, [key, v]] of Object.entries(r.monsterVitality).entries()) {
        Object.assign(v, { born: i % 255, died: (i + 1) % 255, genocided: !!(i & 1),
            extinct: !!(i & 2), seenClose: !!(i & 4), photographed: !!(i & 8) });
        if (i % 3 === 0) state.global.knowledge.eggKnowledge[key] = true;
    }
    const root = projectProgressState(state, baseTables);
    assert.deepEqual([root.quest_ldrgend, root.quest_nemgend, root.quest_godgend], [1, 2, 0]);
    assert.deepEqual(captureProgressState(root, baseTables), { progress: r, eggKnowledge: state.global.knowledge.eggKnowledge });
    for (const type of baseTables.entries('monster'))
        assert.equal(root.mvitals[type.cIndex].mvflags & MFLAGS.G_NOCORPSE, mons[type.cIndex].geno & MFLAGS.G_NOCORPSE);
    root.mvitals[0].mvflags ^= MV_KNOWS_EGG;
    assert.equal(captureProgressState(root, baseTables).eggKnowledge['giant ant'],
        state.global.knowledge.eggKnowledge['giant ant'] ? undefined : true);
});

test('oracle file offsets map to stable identities in the current swap-removal order', () => {
    const state = fresh(), r = state.global.progress;
    r.remainingOracles = ['scornful oracle', ...Array.from({ length: 20 }, (_, i) => `oracle ${i + 1}`)];
    const root = projectProgressState(state, baseTables);
    assert.equal(root.oracle_cnt, 21); assert.equal(new Set(root.oracle_loc).size, 21);
    assert.deepEqual(captureProgressState(root, baseTables).progress.remainingOracles, r.remainingOracles);
    root.oracle_loc[3] = root.oracle_loc[--root.oracle_cnt];
    const expected = [...r.remainingOracles]; expected[3] = expected.pop();
    assert.deepEqual(captureProgressState(root, baseTables).progress.remainingOracles, expected);
    root.oracle_loc[0] = -1;
    assert.throws(() => captureProgressState(root, baseTables), /offset has no ruleset identity/);
    root.oracle_flg = -1;
    assert.deepEqual(captureProgressState(root, baseTables).progress.remainingOracles, []);
});

test('native delayed-killer updates and artifact discovery preserve identity and exact order', async () => {
    await base(() => {
        delayed_killer(STONED, 0, 'basilisk');
        const first = find_delayed_killer(STONED);
        delayed_killer(SLIMED, 1, 'green slime'); delayed_killer(STONED, 2, nativeText('café statue'));
        assert.equal(find_delayed_killer(STONED), first);
        discover_artifact(2); discover_artifact(1); discover_artifact(2);
        game.killer.name = 'last blow'; game.killer.format = 1;
        const capture = captureProgressState(game, baseTables);
        assert.deepEqual(capture.progress.artifactDiscoveryOrder, ['Stormbringer', 'Excalibur']);
        assert.deepEqual(capture.progress.delayedKillers.map(k => k.name), ['green slime', 'café statue']);
        assert.deepEqual(capture.progress.immediateKiller, { format: 'killed by', name: 'last blow' });
        const root = projectProgressState({ global: { progress: capture.progress,
            knowledge: { eggKnowledge: capture.eggKnowledge } } }, baseTables);
        Object.assign(game, root);
        assert.equal(find_delayed_killer(STONED), game.killer.next.next);
        dealloc_killer(find_delayed_killer(SLIMED));
        assert.deepEqual(captureProgressState(game, baseTables).progress.delayedKillers.map(k => k.name), ['café statue']);
    });
});

test('ordinary official base play captures complete progress and egg knowledge with no effects', async () => {
    await base(() => {
        const state = fresh(), before = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
        const calls = getRngLog().length, screen = game.nhDisplay.terminal.serialize();
        assert.deepEqual(captureProgressState(game, baseTables),
            { progress: state.global.progress, eggKnowledge: state.global.knowledge.eggKnowledge });
        assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], before);
        assert.equal(getRngLog().length, calls); assert.equal(game.nhDisplay.terminal.serialize(), screen);
    });
});

test('progress reinstalls preserve subsequent complete ordinary observations and all RNG contexts', async () => {
    const keys = [...'.s#attributes\n \x1b']; let restores = 0;
    async function trace(restore) {
        return base(async session => {
            const out = [];
            for (const key of keys) {
                const observation = await session.step(key); out.push(observation);
                if (!restore || observation.phase !== 'command') continue;
                const captured = captureProgressState(game, baseTables);
                const root = projectProgressState({ global: { progress: captured.progress,
                    knowledge: { eggKnowledge: captured.eggKnowledge } } }, baseTables);
                const before = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]), calls = getRngLog().length;
                const result = await session.restoreCommandBoundary(() => Object.assign(game, root));
                assert.deepEqual(result, { ...observation, rng: [], animationFrames: [] });
                assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], before);
                assert.equal(getRngLog().length, calls); restores++;
            }
            return out;
        });
    }
    assert.deepEqual(await trace(true), await trace(false)); assert.ok(restores >= 3);
    console.log(JSON.stringify({ progressReinstalls: restores, pairedObservations: keys.length }));
});
