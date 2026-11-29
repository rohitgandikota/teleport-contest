import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeText } from '../js/livesnap_native.js';
import { projectDungeonState, captureDungeonState, captureLevelOverview } from '../js/livesnap_dungeon.js';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { capture_bubble_state } from '../js/mkmaze.js';
import { recbranch_mapseen } from '../js/dungeon.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const contract = { registry, schema: read('phase2/state/livesnap.schema.json') };
const fixtures = ['base', 'quendor'].map(name => read(`phase2/example/${name}.livesnap.json`));
const example = read('phase2/example/session.json');
const tablesFor = root => nativeTables(registry, { dungeons: root.dungeons, dungeonKeys: root.dungeon_keys });
const stage = state => projectDungeonState(state, nativeTables(registry, {}));

test('both external dungeon and overview records retain every normalized field without source aliases', () => {
    for (const wire of fixtures) {
        const state = decodeLivesnap(wire, contract), before = structuredClone(state.global);
        const { root, planeBubbleTraversal } = stage(state), tables = tablesFor(root);
        assert.deepEqual(captureDungeonState(root, tables, state.levels, planeBubbleTraversal), state.global.dungeon);
        assert.deepEqual(captureLevelOverview(root, tables, state.levels), state.global.knowledge.levelOverview);
        assert.deepEqual(state.global, before);
        root.dungeons[0].dname = 'renamed'; root.luathemes[0].reverse();
        root.sp_levchn[0].flags.align = 4;
        assert.deepEqual(state.global, before, 'native mutations cannot change imported records');
    }
});

test('generated levels distinguish retained parts, visits and overview, and keep canonical dungeon keys', () => {
    const state = decodeLivesnap(fixtures[0], contract), { root, planeBubbleTraversal } = stage(state);
    const tables = tablesFor(root), levels = new Map([['level:1', {}], ['level:4', {}]]);
    root.dungeons[0].dname = nativeText('The renamed dungeon');
    root.mapseen['0:2'] = { dnum: 0, dlevel: 2, custom: nativeText('a remembered café'), feat: {} };
    root.visited_ledgers.add('0:3');
    root.dungeons[0].dunlev_ureached = 3;
    const r = captureDungeonState(root, tables, levels, planeBubbleTraversal);
    assert.deepEqual(Object.keys(r.generatedLevels).sort(), ['level:1', 'level:2', 'level:3', 'level:4']);
    for (const [id, visited, partExists, annotation] of [
        ['level:1', true, true, null], ['level:2', false, false, 'a remembered café'],
        ['level:3', true, false, null], ['level:4', false, true, null],
    ]) assert.deepEqual({ ...r.generatedLevels[id], address: undefined },
        { level: id, visited, partExists, annotation, address: undefined });
    assert.equal(r.generatedLevels['level:2'].address.dungeon, 'The Dungeons of Doom');
    assert.equal(r.dungeons['The Dungeons of Doom'].displayName, 'The renamed dungeon');
    const knowledge = { levelOverview: captureLevelOverview(root, tables, levels) };
    const restored = stage({ global: { dungeon: r, knowledge }, levels }).root;
    assert.deepEqual(Object.keys(restored.mapseen), ['0:1', '0:2']);
    assert.deepEqual(restored.visited_ledgers, root.visited_ledgers);
    assert.equal(restored.mapseen['0:2'].custom_lth, nativeText('a remembered café').length);
    assert.equal(restored.dungeons[0].dunlev_ureached, 3);
});

test('shared branch links, sparse historical room slots, all overview flags and cemetery chains survive', () => {
    const state = decodeLivesnap(fixtures[0], contract), { root } = stage(state), tables = tablesFor(root);
    const branch = root.branches.find(b => b.end1.dnum < root.dungeons.length), source = branch.end1;
    const id = `level:${root.dungeons[source.dnum].ledger_start + source.dlevel}`;
    const m = { ...source, br: branch, custom: nativeText('forward branch'), feat: { msalign: 3, shoptype: 13 },
        msrooms: [], flags: Object.fromEntries(['notreachable', 'forgot', 'knownbones', 'oracle', 'sokosolved',
            'bigroom', 'castle', 'castletune', 'valley', 'msanctum', 'ludios', 'roguelevel',
            'quest_summons', 'questing', 'vibrating_square'].map(key => [key, true])) };
    m.msrooms[41] = { seen: false, untended: true }; m.msrooms[2] = { seen: true, untended: false };
    m.msrooms[7] = { seen: false, untended: false };
    for (const [i, field] of ['nfount', 'nsink', 'naltar', 'nthrone', 'ngrave', 'ntree', 'water', 'lava', 'ice', 'nshop', 'ntemple'].entries())
        m.feat[field] = i % 4;
    root.mapseen[`${source.dnum}:${source.dlevel}`] = m;
    const bones = { who: nativeText('a café explorer'), how: 'a trap', when: '20000110090102',
        frpx: 17, frpy: 6, bonesknown: true, next: null };
    const levels = new Map([...state.levels.keys()].map(key => [key, {}]));
    levels.set(id, { bonesinfo: bones });
    const r = captureDungeonState(root, tables, levels, 'forward'), overview = captureLevelOverview(root, tables, levels);
    assert.deepEqual(overview[id].rooms.map(room => room.room), ['room:2', 'room:41']);
    assert.ok(Object.values(overview[id].flags).every(Boolean));
    assert.equal(overview[id].features.altarAlignment, 'lawful');
    assert.equal(overview[id].features.shopType, 'untended');
    assert.equal(overview[id].finalRestingPlaces[0].who, 'a café explorer');
    const restored = stage({ global: { dungeon: r, knowledge: { levelOverview: overview } }, levels }).root;
    const memory = restored.mapseen[`${source.dnum}:${source.dlevel}`];
    assert.equal(memory.br, restored.branches.find(b => b.id === branch.id));
    assert.deepEqual(memory.msrooms[41], { seen: false, untended: true });
    assert.equal(memory.final_resting_place.who, bones.who);
    assert.deepEqual(captureLevelOverview(restored, tablesFor(restored), levels), overview);
    memory.br = { ...memory.br };
    assert.throws(() => captureLevelOverview(restored, tablesFor(restored), levels), /shared entrance/);
});

test('alignment masks, theme contexts, invocation position and mutable prototypes have native owners', () => {
    const state = decodeLivesnap(fixtures[0], contract), { root } = stage(state), tables = tablesFor(root);
    for (const [i, mask] of [0, 1, 2, 4].entries()) {
        root.dungeons[i].flags.align = mask; root.sp_levchn[i].flags.align = mask;
    }
    root.dungeons[0].themerms = ''; delete root.luathemes[0];
    root.luathemes[1] = ['chaos', 'law', 'neutral']; root.invocation_pos = { x: 32, y: 9 };
    root.sp_levchn[0].rndlevs = 7; root.sp_levchn[0].proto = 'new-prototype';
    root.branches.reverse();
    const r = captureDungeonState(root, tables, state.levels, 'forward');
    assert.deepEqual(Object.values(r.dungeons).slice(0, 4).map(d => d.alignment), ['unaligned', 'chaotic', 'neutral', 'lawful']);
    assert.equal(r.dungeons[root.dungeon_keys[0]].themedRoomsAlignmentOrder, null);
    assert.deepEqual(r.dungeons[root.dungeon_keys[1]].themedRoomsAlignmentOrder, ['chaotic', 'lawful', 'neutral']);
    assert.deepEqual(r.invocationPosition, [32, 9]);
    assert.deepEqual(r.branchOrder, root.branches.map(b => `branch:${b.id}`));
    const restored = stage({ ...state, global: { ...state.global, dungeon: r } });
    assert.equal(restored.root.sp_levchn[0].rndlevs, 7);
    assert.equal(restored.root.sp_levchn[0].proto, 'new-prototype');
    assert.equal(restored.root.luathemes[0], undefined);
    assert.equal(restored.planeBubbleTraversal, 'forward');
    assert.equal(restored.root.oracle_level, restored.root.special_levels.oracle_level);
    assert.equal(restored.root.sp_levchn[0].next, restored.root.sp_levchn[1]);
});

test('annotation and retention disagreements reject before a live game is touched', () => {
    const state = decodeLivesnap(fixtures[0], contract);
    state.global.dungeon.generatedLevels['level:1'].annotation = 'contradiction';
    assert.throws(() => stage(state), /annotation disagrees/);
    state.global.dungeon.generatedLevels['level:1'].annotation = null;
    state.global.dungeon.generatedLevels['level:1'].partExists = false;
    assert.throws(() => stage(state), /retained level differs/);
    state.global.dungeon.generatedLevels['level:1'].partExists = true;
    state.global.dungeon.generatedLevels['level:1'].address.depth = 2;
    assert.throws(() => stage(state), /address disagrees/);
    delete state.global.dungeon.generatedLevels['level:1'];
    assert.throws(() => stage(state), /generated-level record is absent/);
});

async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try { for (const key of example.segments[0].keys) await session.step(key); return await action(session); }
    finally { await session.close(); }
}
test('ordinary official base play captures the full external topology and overview with no effects', async () => {
    await base(() => {
        const state = decodeLivesnap(fixtures[0], contract), tables = tablesFor(game);
        const contexts = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
        const calls = getRngLog().length, screen = game.nhDisplay.terminal.serialize();
        const levels = new Map([['level:1', game.level]]);
        assert.deepEqual(captureDungeonState(game, tables, levels, capture_bubble_state().traversal), state.global.dungeon);
        assert.deepEqual(captureLevelOverview(game, tables, levels), state.global.knowledge.levelOverview);
        assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], contexts);
        assert.equal(getRngLog().length, calls); assert.equal(game.nhDisplay.terminal.serialize(), screen);
    });
});

test('native branch knowledge uses the installed branch instance and only forward travel records it', async () => {
    await base(() => {
        const state = decodeLivesnap(fixtures[0], contract), { root } = stage(state);
        Object.assign(game, root);
        const branch = game.branches.find(b => b.end1.dnum < game.dungeons.length);
        const from = `${branch.end1.dnum}:${branch.end1.dlevel}`, to = `${branch.end2.dnum}:${branch.end2.dlevel}`;
        game.mapseen[from] = { ...branch.end1 }; game.mapseen[to] = { ...branch.end2 };
        recbranch_mapseen(branch.end2, branch.end1);
        assert.equal(game.mapseen[to].br, undefined);
        recbranch_mapseen(branch.end1, branch.end2);
        assert.equal(game.mapseen[from].br, branch);
    });
});

test('command-boundary topology reinstalls preserve annotation, overview, search and inventory observations', async () => {
    const keys = [...'#annotate\nremembered hall\n#overview\n\x1bs.i\x1b'];
    let restores = 0;
    async function trace(reinstall) {
        return base(async session => {
            const out = [];
            for (const key of keys) {
                const observation = await session.step(key); out.push(observation);
                if (!reinstall || observation.phase !== 'command') continue;
                const tables = tablesFor(game), levels = new Map([['level:1', game.level]]);
                const dungeon = captureDungeonState(game, tables, levels, capture_bubble_state().traversal);
                const levelOverview = captureLevelOverview(game, tables, levels);
                const state = { global: { dungeon, knowledge: { levelOverview } }, levels };
                const contexts = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]), calls = getRngLog().length;
                const { root } = stage(state);
                const restored = await session.restoreCommandBoundary(() => Object.assign(game, root));
                assert.deepEqual(restored, { ...observation, rng: [], animationFrames: [] });
                assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], contexts);
                assert.equal(getRngLog().length, calls); restores++;
            }
            return out;
        });
    }
    assert.deepEqual(await trace(true), await trace(false));
    assert.ok(restores >= 3);
    console.log(JSON.stringify({ topologyReinstalls: restores, pairedObservations: keys.length }));
});
