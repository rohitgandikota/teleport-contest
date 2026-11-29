import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeLevel } from '../js/livesnap_native.js';
import { projectLevelOwners, captureLevelOwners } from '../js/livesnap_level_owners.js';
import { captureEntityMaps, indexNativeEntities } from '../js/livesnap_world.js';
import { projectDungeonState } from '../js/livesnap_dungeon.js';
import { collectRetainedLevels, materializeRetainedLevels } from '../js/livesnap_retained.js';
import { projectTimer, captureSchedules } from '../js/livesnap_schedule.js';
import { projectEngraving, captureEngraving, projectRegion, captureRegion } from '../js/livesnap_level.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { getlev } from '../js/restore.js';
import { savelev, gamestate_encode } from '../js/save.js';
import { getRngLog } from '../js/rng.js';
import { capture_bubble_state } from '../js/mkmaze.js';
import { mksobj, place_object, start_glob_timeout } from '../js/mkobj.js';
import { makemon } from '../js/makemon.js';
import { start_timer, run_timers, MELT_ICE_AWAY } from '../js/timeout.js';
import { objects, ONAMES } from '../js/objects_data.js';
import { mons, PMNAMES } from '../js/monst_data.js';
import { defsyms, def_oc_syms, def_monsyms } from '../js/drawing_data.js';
import { def_warnsyms, ROOM, TIMER_LEVEL, SHRINK_GLOB,
    NO_MINVENT, MM_NOGRP, MM_NOWAIT } from '../js/const.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';

const root = new URL('../', import.meta.url);
const read = p => JSON.parse(readFileSync(new URL(p, root)));
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const controls = read('tools/phase2/retained-level-controls.json');
const { inputs, correction } = controls, reports = [];
const sha = v => createHash('sha256').update(JSON.stringify(v, (_, n) =>
    n instanceof Map ? [...n] : n instanceof Set ? [...n] : typeof n === 'bigint' ? { bigint: n.toString() } : n)).digest('hex');
const symbols = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const nativeDigest = value => sha(gamestate_encode({ value }));
const contexts = () => nativeDigest([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
const liveTables = () => nativeTables(registry, { objects: game.objects, mons: game.mons,
    dungeons: game.dungeons, dungeonKeys: game.dungeon_keys, extensionTypes: game.extensionTypes });

async function external(name) {
    const wire = read(`phase2/example/${name}.livesnap.json`), state = decodeLivesnap(wire, { registry, schema });
    const nativeObjects = [...objects], nativeMonsters = [...mons]; let extensionTypes;
    if (wire.config.jsModules?.length) {
        const choices = prepareModules(wire.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, namespace) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, namespace,
                { state: owned.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
        });
        try { extensionTypes = buildExtensionTypes(declarations); } finally { close(); }
        for (const t of extensionTypes.objects) nativeObjects[t.index] = t.data;
        for (const t of extensionTypes.monsters) nativeMonsters[t.index] = t.data;
    }
    let tables = nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes });
    const { root: dungeon } = projectDungeonState(state, tables);
    tables = { ...tables, dungeons: dungeon.dungeons, dungeonKeys: dungeon.dungeon_keys };
    const hero = { ux: state.global.hero.position[0], uy: state.global.hero.position[1],
        uz: nativeLevel(state.manifest.currentLevel, tables) };
    return { state, tables, dungeon, hero };
}
function captures(root, collected, tables) {
    const { current, levels, levelRoots, lastActiveMoves } = collected;
    const entities = indexNativeEntities(root, levels), free = [...entities.objects.values()].filter(o => o.where === 0);
    const world = captureEntityMaps(root, levels, tables, new Map([...levels.keys()].map(id => [id, 'main'])), free);
    const owners = captureLevelOwners(root, levels, levelRoots, lastActiveMoves, current, world.entities, tables);
    return { world: world.documents, owners, water: collected.waterLevels };
}

test('external base and Quendor records materialize shared native owners and recapture every covered component', async () => {
    for (const name of ['base', 'quendor']) {
        const { state, tables, dungeon, hero } = await external(name);
        const projected = projectLevelOwners(state, tables, symbols, hero);
        const current = state.manifest.currentLevel, activeWater = state.levels.get(current).waterLevel;
        const original = nativeDigest([projected, state.global, state.levels]);
        const expected = captures(projected.root, { ...projected, current,
            waterLevels: new Map([...state.levels].map(([id, r]) => [id, r.waterLevel])) }, tables);
        const fragment = materializeRetainedLevels(projected, state, tables);
        const root = { ...dungeon, ...fragment, u: hero, moves: Number(state.manifest.checkpoint.moves) };
        const collected = collectRetainedLevels(root, tables, activeWater);
        assert.equal(root.level, projected.levels.get(current));
        for (const [id, e] of projected.entities.objects) {
            assert.equal(indexNativeEntities(root, collected.levels).objects.get(id), e);
        }
        assert.deepEqual(captures(root, collected, tables), expected);
        assert.equal(nativeDigest([projected, state.global, state.levels]), original);
        const inactive = [...fragment.saved_levels.values()][0];
        if (inactive) {
            assert.equal(inactive.level.monsters[0], projected.entities.monsters.get(`monster:${inactive.level.monsters[0].m_id}`));
            const obj = inactive.level.objects[0], old = obj.quan;
            obj.quan++;
            const changed = captures(root, collectRetainedLevels(root, tables, activeWater), tables);
            assert.equal(changed.world.get(`level:${tables.dungeons[inactive.address.dnum].ledger_start + inactive.address.dlevel}`)
                .entities.objects[`object:${obj.o_id}`].quantity, String(old + 1));
        }
        reports.push({ group: 'external', name, levels: collected.levels.size,
            objects: projected.entities.objects.size, monsters: projected.entities.monsters.size,
            componentHash: sha(expected), nativeMutationObserved: !!inactive });
    }
});

async function withGame(fn) {
    const { session, observation } = await createEngineSession(inputs.config);
    try { assert.equal(observation.phase, 'command'); await fn(session); }
    finally { await session.close(); }
}
function emptyLevel() {
    const level = new GameMap();
    for (const column of level.locations) for (const cell of column) Object.assign(cell, { typ: ROOM, lit: 1 });
    Object.assign(level, { nroom: 0, nsubroom: 0, rooms: [{ hx: -1 }], subrooms: [],
        buriedobjs: [], lev_engr: [], damagelist: [], _saved_billobjs: [] });
    return level;
}
function prepare(address, moves) {
    game.level = emptyLevel(); game.moves = moves; game.u.uz = { ...address };
    game.u.ux = 10; game.u.uy = 10; game.u.ustuck = game.u.usteed = null;
    game.timer_base = []; game.light_sources = []; game.billobjs = []; game.regions = []; game.max_regions = 0;
    game.worms = { wheads: {}, wtails: {}, wgrowtime: {} }; game.stairs = null; game.exclusion_zones = [];
    game.updest = {}; game.dndest = {}; game.utcnt = game.utpnt = 0; game.utrack = [];
    game.pending_terrain_effects = 0; game.program_state.restoring = 0; game.iflags.purge_monsters = 0;
}
function materializeCollected(collected, tables) {
    return materializeRetainedLevels({ root: game, ...collected }, {
        manifest: { currentLevel: collected.current },
        levels: new Map([...collected.waterLevels].map(([id, waterLevel]) => [id, { waterLevel }])) }, tables);
}

test('two inactive timer owners stay dormant, retain aliases, then catch up only when selected', async () => {
    await withGame(async session => {
        const saved = new Map(), ids = [];
        for (const dlevel of [1, 2]) {
            prepare({ dnum: 0, dlevel }, 100);
            const glob = mksobj(ONAMES.GLOB_OF_GRAY_OOZE, true, false);
            assert.equal(glob.globby, 1);
            glob.owt = 20;
            await place_object(glob, 35, 10); start_glob_timeout(glob, 1);
            start_timer(1, TIMER_LEVEL, MELT_ICE_AWAY, (36 << 16) | 10);
            for (const x of [37, 38]) {
                const lamp = mksobj(ONAMES.OIL_LAMP, false, false);
                await place_object(lamp, x, 10); lamp.lamplit = 1;
                game.light_sources.push({ x, y: 10, id: lamp.o_id, type: 1, flags: 0, range: 2 });
            }
            game.level.damagelist = [37, 38].map(x => ({ x, y: 11, when: 1, cost: 4, typ: ROOM }));
            ids.push(glob.o_id); saved.set(`0:${dlevel}`, savelev(dlevel, true));
        }
        prepare({ dnum: 0, dlevel: 3 }, 201); game.saved_levels = saved;
        const tables = liveTables(), source = nativeDigest(saved), before = contexts(), display = game.nhDisplay.terminal.serialize();
        const collected = collectRetainedLevels(game, tables, null);
        const entities = indexNativeEntities(game, collected.levels);
        const schedules = captureSchedules(game, collected.levelRoots, collected.current, entities, tables);
        assert.equal(Object.keys(schedules.timers).length, 4);
        // Exercise the same native targets that projectSchedules supplies on
        // external import, using the real saved timers' semantic records.
        for (const [id, owners] of collected.levelRoots) if (id !== collected.current) {
            owners.timer_base = owners.timer_base.map(t => projectTimer(schedules.timers[`timer:${t.tid}`],
                t.needs_fixup ? entities.objects.get(`object:${t.arg}`) : null, tables));
            assert.equal(owners.timer_base.find(t => t.func_index === SHRINK_GLOB).arg,
                collected.levels.get(id).objects.find(o => o.globby));
        }
        assert.deepEqual(captureSchedules(game, collected.levelRoots, collected.current, entities, tables), schedules);
        const fragment = materializeCollected(collected, tables);
        assert.equal(contexts(), before); assert.equal(game.nhDisplay.terminal.serialize(), display);
        assert.equal(nativeDigest(saved), source);
        for (const [key, envelope] of fragment.saved_levels) {
            assert.equal(envelope.lastActiveMove, 100);
            const glob = envelope.level.objects.find(o => o.globby);
            assert.equal(glob.owt, 20);
            assert.equal(envelope.level.objAt.get('35,10'), glob);
            assert.deepEqual(envelope.owners.timer_base.map(t => t.timeout), [101, 101]);
            assert.equal(glob, entities.objects.get(`object:${glob.o_id}`));
        }
        const other = nativeDigest(fragment.saved_levels.get('0:2')), outcomes = [];
        for (const dlevel of [1, 2]) {
            const record = fragment.saved_levels.get(`0:${dlevel}`), stamp = nativeDigest(record);
            game.timer_base = []; game.light_sources = []; game.u.uz = { dnum: 0, dlevel };
            const resumed = await session.restoreCommandBoundary(async () => {
                await getlev(record);
                const glob = game.level.objects.find(o => o.o_id === ids[dlevel - 1]);
                assert.equal(glob.owt, 20); assert.equal(glob.timed, 1);
                assert.equal(game.timer_base.find(t => t.func_index === SHRINK_GLOB).arg, glob);
                assert.deepEqual(game.timer_base.map(t => t.tid), record.owners.timer_base.map(t => t.tid).toReversed());
                assert.deepEqual(game.light_sources.map(l => l.id), record.owners.light_sources.map(l => l.id).toReversed());
                assert.deepEqual(game.level.damagelist.map(d => d.x), [38, 37]);
                await run_timers();
                assert.equal(glob.owt, 16); assert.equal(glob.timed, 1);
                assert.equal(game.timer_base.length, 1); assert.equal(game.timer_base[0].timeout, 222);
                outcomes.push({ dlevel, weight: glob.owt, timed: glob.timed, deadline: game.timer_base[0].timeout,
                    lightIds: game.light_sources.map(l => l.id), damageOrder: game.level.damagelist.map(d => d.x) });
            });
            assert.equal(resumed.phase, 'command'); assert.equal(nativeDigest(record), stamp);
            assert.equal(nativeDigest(fragment.saved_levels.get('0:2')), other);
        }
        reports.push({ group: 'inactive-timers', owners: 2, timers: 4, outcomes, sourceUnchanged: nativeDigest(saved) === source });
    });
});

test('saved pet/stasis/destination encodings decode without entry effects or loss of remnant distinctions', async () => {
    await withGame(async session => {
        prepare({ dnum: 0, dlevel: 2 }, 100);
        const pet = makemon(game.mons[PMNAMES.PM_KITTEN], 15, 10, NO_MINVENT | MM_NOGRP | MM_NOWAIT);
        Object.assign(pet, { mtame: 20, mpeaceful: 1, mhp: 2, mhpmax: 20,
            edog: { droptime: 70, hungrytime: 50, whistletime: 80, apport: 1 } });
        const statue = mksobj(ONAMES.STATUE, false, false); statue.oextra = { omonst: structuredClone(pet) };
        await place_object(statue, 20, 10);
        game.level.flags.stasis_until = 400;
        game.stairs = { sx: 4, sy: 4, up: true, isladder: false, tolev: { dnum: 0, dlevel: 1 }, next: null };
        const record = savelev(2, true); prepare({ dnum: 0, dlevel: 3 }, 650);
        game.saved_levels = new Map([['0:2', record]]);
        const before = nativeDigest(record), core = contexts(), tables = liveTables();
        const collected = collectRetainedLevels(game, tables, null), level = collected.levels.get('level:2');
        assert.equal(level.flags.stasis_until, 400); assert.equal(level.monsters[0].mtame, 20);
        assert.equal(level.monsters[0].mhp, 2);
        assert.deepEqual(level.monsters[0].edog, { droptime: 70, hungrytime: 50, whistletime: 80, apport: 1 });
        assert.deepEqual(level.objects[0].oextra.omonst.edog, level.monsters[0].edog);
        assert.deepEqual(collected.levelRoots.get('level:2').stairs.tolev, { dnum: 0, dlevel: 1 });
        assert.equal(contexts(), core); assert.equal(nativeDigest(record), before);
        const fragment = materializeCollected(collected, tables);
        game.u.uz = { dnum: 0, dlevel: 2 };
        await session.restoreCommandBoundary(async () => { await getlev(fragment.saved_levels.get('0:2')); });
        const actual = game.level.monsters[0], remnant = game.level.objects[0].oextra.omonst;
        assert.deepEqual([actual.edog.hungrytime, actual.edog.droptime, actual.edog.whistletime,
            remnant.edog.hungrytime, remnant.edog.droptime], [50, 620, 80, 600, 620]);
        assert.equal(actual.mtame, 0); assert.equal(game.level.flags.stasis_until, 400);
        assert.deepEqual(game.stairs.tolev, { dnum: 0, dlevel: 1 });
        reports.push({ group: 'relative-fields', beforeEntry: [50, 70, 80],
            afterEntry: [50, 620, 80], remnantAfterEntry: [600, 620], stasis: 400 });
    });
});

test('continuous engraving prefix and expiry remain dormant until the real getlev boundary', async () => {
    await withGame(async session => {
        prepare({ dnum: 0, dlevel: 3 }, 201);
        const level = emptyLevel(), e = { id: 'engraving:4:5', position: [4, 5], type: 'engraving',
            completionMove: '90', actualText: 'visible', rememberedText: 'seen', pristineText: 'original',
            recoverableText: 'xyzvisible', recoverableRememberedText: '  seen',
            guardsObjects: false, wipeproof: false, read: true, revealed: true, extensions: {} };
        level.lev_engr = [projectEngraving(e)]; level.flags.stasis_until = 300;
        const owners = { stairs: null, updest: {}, dndest: {}, timer_base: [], light_sources: [],
            worms: { wheads: {}, wtails: {}, wgrowtime: {} }, regions: [], max_regions: 0,
            exclusion_zones: [], utcnt: 0, utpnt: 0, utrack: [] };
        const region = { id: 'region:1', kind: 'gas cloud', rectangles: [{ lowX: 5, lowY: 5, highX: 6, highY: 6 }],
            attachment: { kind: 'none' }, enterMessage: null, leaveMessage: null, expirationMove: '107',
            heroInside: false, blamedOnHero: false, monstersInside: [], monsterRosterCapacity: 0,
            visible: true, displaySymbol: 'poison cloud', damage: 8, extensions: {} };
        owners.regions = [projectRegion(region, 'level:2', {}, { monsters: new Map() }, 100)]; owners.max_regions = 1;
        game.saved_levels = new Map([['0:2', { kind: 'native level', address: { dnum: 0, dlevel: 2 },
            level, owners, lastActiveMove: 100 }]]);
        const tables = liveTables(), before = contexts(), collected = collectRetainedLevels(game, tables, null);
        const fragment = materializeCollected(collected, tables);
        assert.deepEqual(captureEngraving(fragment.saved_levels.get('0:2').level.lev_engr[0]), e);
        assert.deepEqual(captureRegion(owners.regions[0], 0, 'level:2', { monsters: new Map() }, 100), region);
        assert.equal(contexts(), before);
        game.u.uz = { dnum: 0, dlevel: 2 };
        await session.restoreCommandBoundary(async () => { await getlev(fragment.saved_levels.get('0:2')); });
        assert.equal(game.level.lev_engr[0].engr_txt, 'xyzvisible');
        assert.equal(game.level.lev_engr[0].engr_txt_remembered, 'seen');
        assert.equal(game.level.lev_engr[0].engr_time, 201);
        assert.equal(game.regions.length, 0); assert.equal(owners.regions[0].ttl, 7);
        assert.deepEqual(captureEngraving(level.lev_engr[0]), e);
        reports.push({ group: 'engraving', continuousTime: 90, arrivalTime: 201, visibleAfterArrival: 'xyzvisible' });
    });
});

test('inactive Water headers keep order and never restore the live bubble owner', async () => {
    await withGame(async () => {
        const tables = liveTables(), id = `level:${game.dungeons[game.water_level.dnum].ledger_start + game.water_level.dlevel}`;
        const record = { kind: 'water bubbles', bounds: { lowX: 4, lowY: 2, highX: 77, highY: 19 },
            order: ['bubble:1', 'bubble:2'], heroSteeringBubble: null, bubbles: {} };
        for (const [i, bid] of record.order.entries()) record.bubbles[bid] = { id: bid,
            origin: [10 + i, 10], velocity: { dx: 1, dy: 0 }, width: 3, height: 2, rows: [7, 5], extensions: {} };
        const current = `level:${game.dungeons[game.u.uz.dnum].ledger_start + game.u.uz.dlevel}`;
        const projected = { root: game, levels: new Map([[current, game.level], [id, emptyLevel()]]),
            levelRoots: new Map([[current, game], [id, {}]]), lastActiveMoves: new Map([[current, game.moves], [id, 40]]) };
        const state = { manifest: { currentLevel: current }, levels: new Map([[current, { waterLevel: null }], [id, { waterLevel: record }]]) };
        const before = contexts(), bubbles = capture_bubble_state(), display = game.nhDisplay.terminal.serialize();
        const fragment = materializeRetainedLevels(projected, state, tables);
        assert.deepEqual(collectRetainedLevels({ ...game, ...fragment }, tables, null).waterLevels.get(id), record);
        assert.deepEqual(capture_bubble_state(), bubbles); assert.equal(contexts(), before);
        assert.equal(game.nhDisplay.terminal.serialize(), display);
        record.heroSteeringBubble = 'bubble:1';
        assert.throws(() => materializeRetainedLevels(projected, state, tables), /inactive bubble cannot be steered/);
        assert.throws(() => collectRetainedLevels({ ...game, u: { ...game.u, uz: game.water_level }, saved_levels: new Map() }, tables), /active plane bubble capture is required/);
        reports.push({ group: 'inactive-bubbles', headers: 2, liveOwnerUnchanged: true });
    });
});

test('active cache duplicates and stale bill headers do not create retained entities', async () => {
    await withGame(async () => {
        const stale = emptyLevel(); stale._saved_omoves = 1;
        game.saved_levels = new Map([['0:1', stale]]);
        const obsolete = { o_id: 999001, where: 7 }, live = { o_id: 999002, where: 7 }, inactive = { o_id: 999003, where: 7 };
        game.level._saved_billobjs = [obsolete]; game.billobjs = [live];
        const tables = liveTables(), collected = collectRetainedLevels(game, tables, null);
        assert.equal(collected.levels.size, 1); assert.equal(collected.levels.get('level:1'), game.level);
        const other = emptyLevel(); other._saved_billobjs = [inactive]; collected.levels.set('level:2', other);
        const entities = indexNativeEntities(game, collected.levels);
        assert.ok(!entities.objects.has('object:999001'));
        assert.equal(entities.objects.get('object:999002'), live); assert.equal(entities.objects.get('object:999003'), inactive);
        const missingTime = emptyLevel(); game.saved_levels = new Map([['0:2', missingTime]]);
        assert.throws(() => collectRetainedLevels(game, tables, null));
        reports.push({ group: 'cache-ownership', staleActiveLevelExcluded: true, staleBillExcluded: true, inactiveBillRetained: true });
    });
});

const stairs = head => { const out = []; for (let n = head; n; n = n.next) out.push([n.sx, n.sy, n.tolev, n.u_traversed]); return out; };
function ordinaryState(g) {
    return { moves: g.moves, address: { ...g.u.uz }, hp: g.u.uhp, stairs: stairs(g.stairs),
        traps: g.level.traps.map(t => [t.tx, t.ty, t.ttyp]),
        floorIds: g.level.objects.map(o => o.o_id), monsterIds: g.level.monsters.map(m => m.m_id) };
}
function streams(rows) {
    return { screens: sha(rows.map(o => o.screen.cells)), cursors: sha(rows.map(o => o.screen.cursor)),
        rng: sha(rows.flatMap(o => o.rng)), slices: sha(rows.map(o => o.rng)), frames: sha(rows.map(o => o.animationFrames)) };
}
for (const recipe of inputs.cases) test(`paired ordinary ${recipe.name}`, async () => {
    const runs = [];
    for (const install of [false, true]) {
        const { session, observation } = await createEngineSession(inputs.config), rows = [observation], states = [];
        let waitingMessage;
        try {
            const g = game;
            states.push(ordinaryState(g));
            for (const [group, keys] of recipe.groups.entries()) {
                for (const key of keys) rows.push(await session.step(key));
                states.push(ordinaryState(g));
                if (recipe.name === correction.case && group === correction.correction.zeroTimeGroup)
                    waitingMessage = g._pending_message;
                if (install && group === recipe.installAfterGroup) {
                    assert.equal(rows.at(-1).phase, 'command');
                    const tables = liveTables(), before = contexts(), display = g.nhDisplay.terminal.serialize();
                    const active = g.level, collected = collectRetainedLevels(g, tables, capture_bubble_state().waterLevel);
                    const fragment = materializeCollected(collected, tables);
                    assert.equal(fragment.saved_levels.size, recipe.inactiveAtInstall);
                    const resumed = await session.restoreCommandBoundary(() => Object.assign(g, fragment));
                    assert.equal(resumed.phase, 'command'); assert.equal(g.level, active);
                    assert.equal(contexts(), before); assert.equal(g.nhDisplay.terminal.serialize(), display);
                }
            }
            const report = { group: 'ordinary', name: recipe.name, install, keys: recipe.groups.join('').length,
                observations: rows.length, phases: rows.map(o => o.phase), states, streams: streams(rows) };
            const elapsed = states.at(-1).moves - states[0].moves;
            if (recipe.name === correction.case) report.elapsedPrediction = {
                expected: recipe.elapsed, actual: elapsed, passed: elapsed === recipe.elapsed, waitingMessage };
            assert.deepEqual(report.streams, controls.streams[recipe.name]);
            reports.push(report); runs.push({ report, rows });
            assert.equal(rows.at(-1).phase, 'command'); assert.ok(states.every(s => s.hp > 0));
            assert.deepEqual(states.map(s => s.address.dlevel), recipe.levels);
            if (recipe.name === correction.case) {
                assert.equal(elapsed, correction.correction.elapsed);
                assert.ok(waitingMessage.startsWith(correction.correction.messagePrefix));
                const index = correction.correction.zeroTimeGroup;
                assert.equal(states[index + 1].moves, states[index].moves);
            } else assert.equal(elapsed, recipe.elapsed);
            assert.deepEqual(states.at(-1).stairs, states[0].stairs);
        } finally { await session.close(); }
    }
    assert.deepEqual(runs[1].rows, runs[0].rows);
    assert.deepEqual(runs[1].report.states, runs[0].report.states);
    assert.deepEqual(runs[1].report.streams, runs[0].report.streams);
});
after(() => console.log('RETAINED_REPORT ' + JSON.stringify(reports)));
