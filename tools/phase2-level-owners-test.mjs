import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap, LivesnapError } from '../js/livesnap.js';
import { nativeTables } from '../js/livesnap_native.js';
import { projectEntityMaps, indexNativeEntities } from '../js/livesnap_world.js';
import { projectLevelFeatures, captureLevelFeatures, projectTrap, captureTrap,
    projectEngraving, captureEngraving, projectRegion, captureRegion, captureWorms } from '../js/livesnap_level.js';
import { projectSchedules, captureSchedules, projectTimer, projectLight } from '../js/livesnap_schedule.js';
import { projectLevelOwners, captureLevelOwners } from '../js/livesnap_level_owners.js';
import { captureTerrainFlags } from '../js/livesnap_map.js';
import { objects } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { defsyms, def_oc_syms, def_monsyms } from '../js/drawing_data.js';
import { def_warnsyms, ROOM } from '../js/const.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const registry = JSON.parse(read('phase2/state/nethack-5.0.0.json'));
const schema = JSON.parse(read('phase2/state/livesnap.schema.json'));
const fixtures = Object.fromEntries(['base', 'quendor'].map(n => [n, JSON.parse(read(`phase2/example/${n}.livesnap.json`))]));
const decode = wire => decodeLivesnap(wire, { registry, schema });
const symbols = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const reports = [];
const digest = r => createHash('sha256').update(JSON.stringify(r)).digest('hex');
async function setup(wire = fixtures.base) {
    const state = decode(wire), ds = Object.entries(state.global.dungeon.dungeons).reverse();
    const nativeObjects = [...objects], nativeMonsters = [...mons];
    let extensionTypes;
    if (wire.config.jsModules?.length) {
        const choices = prepareModules(wire.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, namespace) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, namespace,
                { state: owned.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
        });
        try { extensionTypes = buildExtensionTypes(declarations); }
        finally { close(); }
        for (const t of extensionTypes.objects) nativeObjects[t.index] = t.data;
        for (const t of extensionTypes.monsters) nativeMonsters[t.index] = t.data;
    }
    const tables = nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes,
        dungeonKeys: ds.map(([key]) => key), dungeons: ds.map(([, d]) =>
            ({ ledger_start: d.ledgerStart, num_dunlevs: d.levelCount, depth_start: d.depthStart })) });
    return { state, tables };
}

test('both external examples project remaining owners with complete ordered round trips', async () => {
    for (const [name, wire] of Object.entries(fixtures)) {
        const { state, tables } = await setup(wire), before = structuredClone([state.global, state.levels]);
        const hero = { ux: state.global.hero.position[0], uy: state.global.hero.position[1] };
        const staged = projectLevelOwners(state, tables, symbols, hero);
        const out = captureLevelOwners(staged.root, staged.levels, staged.levelRoots, staged.lastActiveMoves,
            state.manifest.currentLevel, staged.entities, tables);
        for (const [id, record] of out.documents) {
            const source = state.levels.get(id);
            for (const key of ['identity', 'lastActiveMove', 'regionAllocationCapacity', 'arrival', 'exclusions', 'heroTrack', 'specialState', 'extensions'])
                assert.deepEqual(record[key], source[key], `${name}/${id}/${key}`);
            for (const [key, value] of Object.entries(record.entities)) assert.deepEqual(value, source.entities[key], `${name}/${id}/${key}`);
            for (const [key, value] of Object.entries(record.ordering)) assert.deepEqual(value, source.ordering[key]);
        }
        assert.deepEqual(out.global.entities.timers, state.global.entities.timers);
        assert.deepEqual(out.global.entities.lightSources, state.global.entities.lightSources);
        assert.deepEqual(out.global.scheduler.timerQueue, state.global.scheduler.timerQueue);
        assert.deepEqual(out.global.ordering.lightSources, state.global.ordering.lightSources);
        assert.deepEqual([state.global, state.levels], before);
        reports.push({ external: name, levels: state.levels.size, exact: true });
    }
});

test('all 23 physical trap types retain only their selected union arms and current values', async () => {
    const { tables } = await setup(); let count = 0;
    for (const type of registry.enums.trap.filter(t => t.cIndex > 0 && t.cIndex < 24)) {
        const r = { id: 'trap:9:10', position: [9, 10], type: type.key, destinationLevel: null,
            seen: true, triggeredOnce: false, madeByHero: true, extensions: {} };
        if (['hole', 'trap door', 'level teleporter', 'magic portal'].includes(r.type)) r.destinationLevel = 'level:2';
        if (r.type === 'teleportation trap') r.destinationPosition = [12, 11];
        if (r.type === 'rolling boulder trap') { r.launchPosition = [8, 10]; r.secondaryLaunchPosition = [11, 10]; }
        if (r.type === 'pit' || r.type === 'spiked pit') r.adjacentPitMask = 129;
        if (r.type === 'squeaky board') r.noteIndex = 11;
        const t = projectTrap(r, tables); assert.deepEqual(captureTrap(t, tables), r);
        if (r.type === 'teleportation trap') {
            assert.equal(t.launch, t.teledest); t.teledest.x = -1; t.teledest.y = -1;
            assert.ok(!Object.hasOwn(captureTrap(t, tables), 'destinationPosition'));
        }
        t.tseen = 0; t.once = 1; const changed = captureTrap(t, tables);
        assert.equal(changed.seen, false); assert.equal(changed.triggeredOnce, true); count++;
    }
    reports.push({ trapTypes: count });
});

test('engraving suffixes, original text and completion time survive; unsupported prefix is explicit', () => {
    for (const type of ['dust', 'engraving', 'burn', 'mark', 'blood', 'headstone']) {
        const r = { id: 'engraving:4:5', position: [4, 5], type, completionMove: '19', actualText: 'café',
            rememberedText: 'c', pristineText: 'a café', recoverableText: '  café', recoverableRememberedText: ' c',
            guardsObjects: true, wipeproof: false, read: true, revealed: false, extensions: {} };
        const e = projectEngraving(r); assert.deepEqual(captureEngraving(e), r);
        e.engr_time = 42; e.erevealed = 1;
        assert.equal(captureEngraving(e).completionMove, '42'); assert.equal(captureEngraving(e).revealed, true);
        const prefixed = { ...r, recoverableText: 'x' + r.actualText };
        assert.deepEqual(captureEngraving(projectEngraving(prefixed)), prefixed);
    }
});

test('gas regions retain rectangles, blame inversion, callbacks, absolute expiry and separate capacities', async () => {
    const { state, tables } = await setup(), staged = projectEntityMaps(state, tables, symbols);
    const monId = state.levels.get('level:1').ordering.monsters[0];
    for (const attachment of [{ kind: 'none' }, { kind: 'hero' }, { kind: 'monster', monster: { $ref: `#/entities/monsters/${monId}` } }]) {
        const r = { id: 'region:1', kind: 'gas cloud', rectangles: [
            { lowX: 3, lowY: 4, highX: 5, highY: 6 }, { lowX: 4, lowY: 3, highX: 7, highY: 4 }], attachment,
            enterMessage: 'é', leaveMessage: null, expirationMove: '107', heroInside: true, blamedOnHero: true,
            monstersInside: [monId], monsterRosterCapacity: 5, visible: true, displaySymbol: 'poison cloud', damage: 8, extensions: {} };
        const native = projectRegion(r, 'level:1', state, staged.entities, 100);
        assert.deepEqual(native.bounding_box, { lx: 3, ly: 3, hx: 7, hy: 6 });
        assert.equal(native.ttl, 7); assert.equal(native.max_monst, 5); assert.equal(native.player_flags, 1);
        assert.deepEqual(captureRegion(native, 0, 'level:1', staged.entities, 100), r);
        native.player_flags = 2; native.ttl = -1;
        const changed = captureRegion(native, 0, 'level:1', staged.entities, 200, true);
        assert.equal(changed.expirationMove, null); assert.equal(changed.heroInside, false);
        assert.equal(changed.blamedOnHero, false); assert.equal(changed.monsterRosterCapacity, 1);
        native.enter_f = 0; assert.throws(() => captureRegion(native, 0, 'level:1', staged.entities, 100), /non-gas region/);
    }
});

test('arrival, exclusions, cemetery, repair residue and circular track use their live owners', async () => {
    const wire = structuredClone(fixtures.base), d = wire.game.parts['level:1'], initial = await setup();
    const area = { lowX: 2, lowY: 3, highX: 9, highY: 10 };
    d.arrival.upDestination = { area, exclusionArea: { lowX: 4, lowY: 5, highX: 6, highY: 7 } };
    d.exclusions = ['down stair', 'up stair', 'portal', 'branch', 'teleport', 'up teleport', 'down teleport', 'monster generation']
        .map(type => ({ type, rectangle: area }));
    d.entities.cemetery = [1, 2].map(n => ({ who: `victim${n}`, deathReason: 'a jackal', deathDatetime: '20260115123456',
        position: [4 + n, 6], known: n === 1 }));
    d.entities.shopDamage = [{ createdMove: '3', repairCost: '400', position: [4, 6],
        originalTerrain: captureTerrainFlags({ typ: ROOM, flags: 8 }, initial.tables, true) }];
    d.heroTrack.count = 2; d.heroTrack.nextIndex = 2;
    d.heroTrack.slots = Array.from({ length: 100 }, (_, i) => i < 2 ? [3 + i, 5] : [0, 0]);
    const { state, tables } = await setup(wire), staged = projectLevelOwners(state, tables, symbols, { ux: 3, uy: 5 });
    const level = staged.levels.get('level:1'), out = captureLevelFeatures(level, staged.root, 'level:1', 6, staged.entities, tables);
    for (const key of ['arrival', 'exclusions', 'heroTrack']) assert.deepEqual(out[key], state.levels.get('level:1')[key]);
    for (const key of ['cemetery', 'shopDamage']) assert.deepEqual(out.entities[key], state.levels.get('level:1').entities[key]);
    assert.equal(level.bonesinfo.next.who, 'victim2'); assert.equal(level.damagelist[0].flags, 8);
    assert.equal(typeof staged.root.stairs.up, 'boolean');
    staged.root.utrack[1].x = 7; level.bonesinfo.bonesknown = 0; level.damagelist[0].cost = 99;
    const changed = captureLevelFeatures(level, staged.root, 'level:1', 6, staged.entities, tables);
    assert.equal(changed.heroTrack.slots[1][0], 7); assert.equal(changed.entities.cemetery[0].known, false);
    assert.equal(changed.entities.shopDamage[0].repairCost, '99');
    const bad = structuredClone(wire); bad.game.parts['level:1'].entities.cemetery[0].who = 17;
    assert.throws(() => decode(bad), LivesnapError);
    const wrongRef = structuredClone(wire);
    wrongRef.game.parts.global.hero.equipment.primaryWeapon = { $ref: 'level:1#/entities/cemetery/0' };
    assert.throws(() => decode(wrongRef), LivesnapError);
});

test('external worm tails share occupancy and the final helper identity without random allocation', async () => {
    const wire = structuredClone(fixtures.base), d = wire.game.parts['level:1'], id = d.ordering.monsters[0];
    const m = d.entities.monsters[id], [x, y] = m.position;
    m.species = 'long worm'; m.wormState = { kind: 'level worm', wormId: 'worm:3' };
    d.entities.worms = { 'worm:3': { id: 'worm:3', monster: { $ref: `#/entities/monsters/${id}` },
        segments: [[x - 1, y], [x, y]], nextGrowthMove: '0' } }; d.ordering.worms = ['worm:3'];
    const { state, tables } = await setup(wire), staged = projectLevelOwners(state, tables, symbols, { ux: 3, uy: 5 });
    const level = staged.levels.get('level:1'), w = staged.root.worms, mon = staged.entities.monsters.get(id);
    assert.equal(w.wtails[3].nseg, w.wheads[3]); assert.equal(w.wheads[3].nseg, null);
    assert.equal(level.monAt.get(`${x - 1},${y}`), mon); assert.equal(level.monAt.get(`${x},${y}`), mon);
    assert.deepEqual(captureWorms(w, level, 'level:1', staged.entities), { records: d.entities.worms, order: d.ordering.worms });
    w.wgrowtime[3] = 222; assert.equal(captureWorms(w, level, 'level:1', staged.entities).records['worm:3'].nextGrowthMove, '222');
    reports.push({ wormSegments: 2, sharedOccupancy: true });
});

test('timer ties and global/local light batches retain original order and exact target identities', async () => {
    const wire = structuredClone(fixtures.quendor), g = wire.game.parts.global, current = wire.game.manifest.currentLevel;
    const inactive = Object.keys(wire.game.parts).find(id => id.startsWith('level:') && id !== current);
    const inventory = g.hero.inventory[0], floor = wire.game.parts[inactive].ordering.floorObjects[0];
    const refs = [{ $ref: `#/entities/objects/${inventory}` }, { $ref: `${inactive}#/entities/objects/${floor}` }];
    g.entities.objects[inventory].timersAttached = 2;
    wire.game.parts[inactive].entities.objects[floor].timersAttached = 1;
    g.entities.timers = {};
    for (const [n, target] of [[3, refs[0]], [2, refs[0]], [1, refs[1]]])
        g.entities.timers[`timer:${n}`] = { id: `timer:${n}`, deadline: '99', kind: 'object', action: 'rot organic', target };
    g.entities.timers['timer:4'] = { id: 'timer:4', deadline: '105', kind: 'level', action: 'melt ice', target: { level: inactive, position: [8, 9] } };
    g.scheduler.timerQueue = ['timer:3', 'timer:2', 'timer:1', 'timer:4']; g.identity.nextTimer = '5';
    const localLight = `light:${floor}`;
    g.entities.lightSources = { 'light:hero': { id: 'light:hero', heroAttached: true, radius: 1 },
        [`light:${inventory}`]: { id: `light:${inventory}`, radius: 2, target: refs[0] } };
    wire.game.parts[inactive].entities.lightSources = { [localLight]: { id: localLight, radius: 3, target: { $ref: `#/entities/objects/${floor}` } } };
    wire.game.parts[inactive].ordering.lightSources = [localLight];
    g.ordering.lightSources = [{ $ref: '#/entities/lightSources/light:hero' },
        { $ref: `#/entities/lightSources/light:${inventory}` }, { $ref: `${inactive}#/entities/lightSources/${localLight}` }];
    const { state, tables } = await setup(wire), staged = projectLevelOwners(state, tables, symbols, { ux: 3, uy: 5 });
    assert.deepEqual(staged.root.timer_base.map(t => t.tid), [3, 2]);
    assert.equal(staged.root.timer_base[0].arg, staged.entities.objects.get(inventory));
    assert.deepEqual(staged.levelRoots.get(inactive).timer_base.map(t => t.tid), [1, 4]);
    assert.equal(staged.levelRoots.get(inactive).timer_base[1].arg, (8 << 16) | 9);
    const out = captureSchedules(staged.root, staged.levelRoots, current, staged.entities, tables);
    assert.deepEqual(out.timers, state.global.entities.timers); assert.deepEqual(out.timerQueue, g.scheduler.timerQueue);
    assert.deepEqual(out.lightOrder, g.ordering.lightSources);
    assert.deepEqual(out.lightSources.get('global'), state.global.entities.lightSources);
    assert.deepEqual(out.lightSources.get(inactive), state.levels.get(inactive).entities.lightSources);
    staged.root.timer_base[0].timeout = 150;
    assert.equal(captureSchedules(staged.root, staged.levelRoots, current, staged.entities, tables).timers['timer:3'].deadline, '150');
    reports.push({ tiedTimers: 3, timerBatches: 2, lights: 3 });
});

test('live ordinary lamp and source-qualified room/trap capture/reinstall preserves complete observations and all RNG contexts', async () => {
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,playmode:debug\n' };
    const prefix = '#optionsfull\r:debug_overwrite_stairs\r\r' + '\x1b'.repeat(6);
    const groups = ['\x17lit oil lamp\n', '\x17room\n', '\x17fire trap\n', '.', '.'], histories = [];
    let captures = 0, restores = 0, actualTimers = 0, actualLights = 0, actualTraps = 0;
    for (const install of [false, true]) {
        const { session, observation } = await createEngineSession(config), observations = [observation];
        try {
            assert.equal(!!game.iflags.debug_overwrite_stairs, false);
            for (const key of prefix) observations.push(await session.step(key));
            assert.equal(game.iflags.debug_overwrite_stairs, true);
            assert.equal(observations.at(-1).phase, 'command');
            for (const keys of groups) {
                for (const key of keys) observations.push(await session.step(key));
                assert.equal(observations.at(-1).phase, 'command');
                assert.equal(game.iflags.debug_overwrite_stairs, true);
                if (keys === '\x17room\n') assert.equal(game.level.at(game.u.ux, game.u.uy).typ, ROOM);
                const tables = nativeTables(registry, { objects: game.objects, mons: game.mons, dungeons: game.dungeons,
                    dungeonKeys: game.dungeons.map(d => d.dname) });
                const id = `level:${game.dungeons[game.u.uz.dnum].ledger_start + game.u.uz.dlevel}`;
                const levels = new Map([[id, game.level]]), roots = new Map([[id, game]]), entities = indexNativeEntities(game, levels);
                const before = structuredClone({ level: game.level, timer: game.timer_base, lights: game.light_sources,
                    stairs: game.stairs, track: game.utrack, regions: game.regions,
                    core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx });
                const rng = getRngLog().length, terminal = game.nhDisplay.terminal.serialize();
                const feature = captureLevelFeatures(game.level, game, id, game.moves, entities, tables);
                const schedule = captureSchedules(game, roots, id, entities, tables);
                assert.deepEqual(structuredClone({ level: game.level, timer: game.timer_base, lights: game.light_sources,
                    stairs: game.stairs, track: game.utrack, regions: game.regions,
                    core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx }), before);
                assert.ok(Object.values(schedule.timers).some(t => t.action === 'burn object'));
                assert.ok(Object.keys(schedule.lightSources.get('global')).length);
                actualTimers = Math.max(actualTimers, schedule.timerQueue.length);
                actualLights = Math.max(actualLights, schedule.lightOrder.length);
                actualTraps = Math.max(actualTraps, feature.ordering.traps.length); captures++;
                if (install) {
                    // Only detached owner records are supplied, not a synthetic game.
                    const staged = projectLevelFeatures({ levels: new Map([[id, feature]]) }, id, entities, tables);
                    const target = (ref, kind) => ref ? entities[kind].get(ref.$ref.split('/').at(-1)) : null;
                    const timer_base = schedule.timerQueue.map(key => { const r = schedule.timers[key];
                        return projectTimer(r, r.kind === 'object' ? target(r.target, 'objects') : null, tables); });
                    const light_sources = schedule.lightOrder.map(ref => { const key = ref.$ref.split('/').at(-1),
                        r = schedule.lightSources.get(ref.$ref.startsWith('#') ? 'global' : id)[key],
                        kind = r.target?.$ref.includes('/objects/') ? 'objects' : 'monsters';
                        return projectLight(r, target(r.target, kind), kind, game.u); });
                    await session.restoreCommandBoundary(() => {
                        Object.assign(game.level, staged.level); Object.assign(game, staged.root, { timer_base, light_sources });
                    });
                    assert.deepEqual(captureLevelFeatures(game.level, game, id, game.moves, entities, tables), feature);
                    assert.deepEqual(captureSchedules(game, roots, id, entities, tables), schedule); restores++;
                    assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], [before.core, before.display, before.lua]);
                }
                assert.equal(getRngLog().length, rng); assert.equal(game.nhDisplay.terminal.serialize(), terminal);
            }
            assert.ok(game.level.traps.some(t => t.ttyp === 10 && t.tx === game.u.ux && t.ty === game.u.uy));
            histories.push(observations);
        } finally { await session.close(); }
    }
    assert.deepEqual(histories[1], histories[0]);
    reports.push({ live: { captures, restores, actualTimers, actualLights, actualTraps,
        keys: (prefix.length + groups.join('').length) * 2, exactObservations: histories[0].length, traceSha256: digest(histories[0]) } });
});

process.once('beforeExit', () => console.log('LEVEL_OWNERS_REPORT ' + JSON.stringify(reports)));
