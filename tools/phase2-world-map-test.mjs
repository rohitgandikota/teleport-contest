import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables } from '../js/livesnap_native.js';
import { projectTerrainFlags, captureTerrainFlags, projectLevelMap, captureLevelMap } from '../js/livesnap_map.js';
import { projectGlyphNumber, captureGlyphNumber, projectRememberedGlyph, captureRememberedGlyph } from '../js/livesnap_glyph.js';
import { projectEntityMaps, captureEntityMaps } from '../js/livesnap_world.js';
import { projectObjectBody, captureObjectBody, captureObjectMigration } from '../js/livesnap_object.js';
import { projectMonsterBody, captureMonsterBody } from '../js/livesnap_monster.js';
import { allocateEntityIdentities } from '../js/livesnap_structure.js';
import { exampleTables } from './phase2-world-object-test.mjs';
import { GameMap } from '../js/game.js';
import { objects } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { defsyms, def_oc_syms, def_monsyms, cmap_names as S } from '../js/drawing_data.js';
import * as C from '../js/const.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { gs_showsyms } from '../js/symbols.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const registry = JSON.parse(read('phase2/state/nethack-5.0.0.json'));
const schema = JSON.parse(read('phase2/state/livesnap.schema.json'));
const tables = nativeTables(registry, { objects, mons });
const fixtures = Object.fromEntries(['base', 'quendor'].map(n => [n, JSON.parse(read(`phase2/example/${n}.livesnap.json`))]));
const decode = wire => decodeLivesnap(wire, { registry, schema });
const defaults = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: C.def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const typeKey = token => registry.enums.terrain.find(r => r.cToken === token).key;
// The registry aliases several low cToken names to object-class symbols;
// native cmap_names still supplies the authoritative map-symbol index.
const symbol = token => registry.enums.mapSymbol.find(r => r.cIndex === S[token]).key;
function expandedMap(map) {
    return { ...map, ...Object.fromEntries([['columns', 'mapColumns'], ['memory', 'cellMemoryColumns']].map(([field, def]) =>
        [field, Object.fromEntries(Object.entries(schema.$defs[def].properties).map(([key, property]) =>
            [key, map[field][key] ?? Array.from({ length: 1680 }, () => structuredClone(property['x-livesnap-columnDefault']))]))])) };
}
function dungeonTables(state, supplied = tables) {
    const entries = Object.entries(state.global.dungeon.dungeons).reverse();
    return { ...supplied, dungeonKeys: entries.map(([key]) => key), dungeons: entries.map(([, d]) =>
        ({ ledger_start: d.ledgerStart, num_dunlevs: d.levelCount, depth_start: d.depthStart })) };
}
const observations = [];

test('all C terrain flag words either preserve their five bits or reject a source-invalid semantic value', () => {
    let preserved = 0, rejected = 0;
    for (const type of registry.enums.terrain) for (let bits = 0; bits < 32; bits++) {
        const token = type.cToken;
        // These are invalid tagged values, not exclusions chosen by a result.
        const invalid = ((type.cIndex >= 1 && type.cIndex <= 12 || token === 'SDOOR') && (bits & 7) === 7)
            || token === 'DOOR' && ![0, 1, 2, 4, 8].includes(bits & 15)
            || token === 'LADDER' && ![1, 2].includes(bits & 3)
            || token.startsWith('DRAWBRIDGE_') && ![0, 4, 8, 16].includes(bits & 28)
            || token === 'ICE' && (bits & 24) === 24
            || token === 'ALTAR' && ![0, 1, 2, 4].includes(bits & 7);
        if (invalid) { assert.throws(() => captureTerrainFlags({ typ: type.cIndex, flags: bits }, tables, true)); rejected++; continue; }
        const wire = captureTerrainFlags({ typ: type.cIndex, flags: bits }, tables, true);
        const native = projectTerrainFlags(wire, tables);
        assert.equal(native.flags, bits, token); assert.equal(native.typ, type.cIndex);
        assert.deepEqual(captureTerrainFlags(native, tables), wire); preserved++;
    }
    const residue = captureTerrainFlags({ typ: C.ROOM, flags: 8 }, tables, true);
    assert.equal(residue.terrainTransitionResidue, 8); assert.equal(residue.wallNonDiggable, false);
    const secret = captureTerrainFlags({ typ: C.SDOOR, flags: 26 }, tables, true);
    assert.equal(secret.wallMode, 2); assert.equal(secret.doorState, 'locked'); assert.equal(secret.doorTrapped, true);
    const ice = captureTerrainFlags({ typ: C.ICE, flags: 0 }, tables, true);
    assert.equal(ice.iceOrigin, null);
    const tree = captureTerrainFlags({ typ: C.TREE, flags: 0, looted: 3, wall_info: 24 }, tables);
    assert.equal(tree.treeLooted, true); assert.equal(tree.treeSwarmReleased, true);
    assert.equal(tree.wallNonDiggable, true); assert.equal(tree.wallNonPassable, true);
    const splitSecret = captureTerrainFlags({ typ: C.SDOOR, flags: 0, doormask: 24, wall_info: 2 }, tables);
    assert.deepEqual(splitSecret, secret);
    observations.push({ terrainWords: { preserved, rejected } });
});

test('all remembered glyph arms retain numeric identities without terrain lookup or random display draws', () => {
    const records = [{ kind: 'unexplored' }, { kind: 'nothing' }, { kind: 'invisible monster' },
        ...Array.from({ length: 6 }, (_, level) => ({ kind: 'warning', level })),
        ...['main', 'Mines', 'Gehennom', 'Fort Ludios', 'Sokoban'].map(wallSet =>
            ({ kind: 'terrain', symbol: symbol('S_vwall'), wallSet, altarAlignment: null })),
        ...['unaligned', 'chaotic', 'neutral', 'lawful', null].map(altarAlignment =>
            ({ kind: 'terrain', symbol: symbol('S_altar'), wallSet: null, altarAlignment })),
        { kind: 'terrain', symbol: symbol('S_stone'), wallSet: null, altarAlignment: null },
        { kind: 'terrain', symbol: symbol('S_room'), wallSet: null, altarAlignment: null },
        ...registry.enums.trap.filter(t => t.cIndex > 0).map(t => ({ kind: 'trap', trap: t.key })),
        ...['normal', 'pet', 'ridden', 'detected'].flatMap(presentation => ['male', 'female'].map(gender =>
            ({ kind: 'monster', species: 'giant ant', gender, presentation }))),
        ...[false, true].flatMap(pileTop => [
            { kind: 'object', object: 'long sword' }, { kind: 'appearance', appearance: registry.enums.objectAppearance[0].key },
            { kind: 'object class', objectClass: 'weapon' }, { kind: 'corpse', species: 'giant ant' },
            ...['female', 'male'].map(gender => ({ kind: 'statue', species: 'giant ant', gender })),
        ].map(detail => ({ kind: 'object', pileTop, detail })))];
    for (const r of records) {
        const number = projectGlyphNumber(r, tables), cell = projectRememberedGlyph(r, tables, defaults);
        assert.deepEqual(captureGlyphNumber(number, tables), r);
        assert.deepEqual(captureRememberedGlyph(cell, tables, 'main'), r);
    }
    assert.equal(projectGlyphNumber(records[0], tables), C.GLYPH_UNEXPLORED_OFF);
    assert.deepEqual(captureGlyphNumber(0, tables), { kind: 'monster', species: 'giant ant', gender: 'male', presentation: 'normal' });
    assert.throws(() => captureGlyphNumber(C.GLYPH_SWALLOW_OFF, tables), /transient/);
    observations.push({ rememberedGlyphs: records.length });
});

test('both external examples stage shared bodies, ownership, complete terrain columns and independent memory', async () => {
    for (const [name, wire] of Object.entries(fixtures)) {
        const state = decode(wire), supplied = dungeonTables(state, await exampleTables(wire));
        const before = structuredClone([state.global, state.levels]);
        const staged = projectEntityMaps(state, supplied, defaults);
        const wallSets = new Map([...state.levels.keys()].map(id => [id, 'main']));
        const captured = captureEntityMaps(staged.root, staged.levels, supplied, wallSets,
            [...staged.entities.objects].filter(([id, o]) => staged.entities.parts.get(id) === 'global' && o.where === 0).map(([, o]) => o));
        for (const [part, source] of [['global', state.global], ...state.levels]) {
            const out = captured.documents.get(part);
            assert.deepEqual(out.entities.objects, source.entities.objects, `${name}/${part}/objects`);
            assert.deepEqual(out.entities.monsters, source.entities.monsters, `${name}/${part}/monsters`);
            if (part !== 'global') {
                assert.deepEqual(out.map, expandedMap(source.map), `${name}/${part}/map`);
                assert.equal(Object.getPrototypeOf(staged.levels.get(part)), GameMap.prototype);
            }
        }
        assert.deepEqual([state.global, state.levels], before);
        observations.push({ external: name, levels: staged.levels.size, objects: staged.entities.objects.size, monsters: staged.entities.monsters.size });
    }
});

test('migration preserves ordinary type state, while remnant and guard records use actual native fields', () => {
    const state = decode(fixtures.base), supplied = dungeonTables(state), entities = allocateEntityIdentities(state);
    const source = structuredClone(Object.values(state.global.entities.objects)[0]);
    source.placement = { kind: 'migrating', destination: null, migrationOrigin: state.levels.get('level:1').identity,
        arrival: 'random location', doNotBreak: true, doNotScatter: true, toSpecies: false, leftovers: false, migrationTraits: [] };
    source.wornMask = '0';
    const o = projectObjectBody(source, 'global', state, entities, supplied); o.where = 5;
    assert.deepEqual(captureObjectMigration(o, supplied), source.placement);
    assert.equal(captureObjectBody(o, 'global', entities, supplied).enchantment, source.enchantment);
    source.placement.toSpecies = true; source.placement.migrationTraits = ['orc'];
    projectObjectBody(source, 'global', state, entities, supplied);
    assert.deepEqual(captureObjectMigration(o, supplied), source.placement);
    assert.equal(o.corpsenm, 128);

    const remnant = structuredClone(Object.values(state.levels.get('level:1').entities.monsters)[0]);
    remnant.inventory = []; remnant.wielded = null;
    source.placement = { kind: 'free' }; source.extra.attachedMonster = remnant;
    projectObjectBody(source, 'global', state, entities, supplied); o.where = 0;
    assert.equal(o.omonst, o.oextra.omonst); assert.equal(o.omonst.data, null);
    assert.deepEqual(captureObjectBody(o, 'global', entities, supplied).extra.attachedMonster, remnant);

    remnant.extra.vaultGuard = { parentMonster: remnant.id, restoreCursor: 1, constructedLength: 2, vaultRoom: 'room:0',
        goal: [8, 9], previousPosition: [6, 9], homeLevel: 'level:1', warningCount: 3, dropGoldDemandCount: 1,
        released: true, witnessFlags: '2', fakeCorridor: [
            { position: [7, 9], state: captureTerrainFlags({ typ: C.DOOR, flags: 24 }, supplied, true) },
            { position: [8, 9], state: captureTerrainFlags({ typ: C.ROOM, flags: 8 }, supplied, true) }] };
    const m = projectMonsterBody(remnant, entities, supplied);
    assert.equal(m.mextra.egd.fakecorr[1].flags, 8);
    assert.deepEqual(captureMonsterBody(m, 'floor', supplied).extra.vaultGuard, remnant.extra.vaultGuard);
});

test('live map capture and native memory reinstalls preserve subsequent ordinary observations and every RNG context', async () => {
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,disclose:none\n' };
    const histories = [];
    for (const install of [false, true]) {
        const { session, observation } = await createEngineSession(config), rows = [observation];
        try {
            for (let i = 0; i < 4; i++) {
                const supplied = nativeTables(registry, { objects: game.objects, mons: game.mons });
                const before = structuredClone({ level: game.level, core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx });
                const rng = getRngLog().length, terminal = game.nhDisplay.terminal.serialize();
                const map = captureLevelMap(game.level, supplied, 'main');
                assert.deepEqual(structuredClone({ level: game.level, core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx }), before);
                assert.equal(getRngLog().length, rng); assert.equal(game.nhDisplay.terminal.serialize(), terminal);
                if (install) {
                    await session.restoreCommandBoundary(() => projectLevelMap(map, game.level, supplied, gs_showsyms));
                    assert.deepEqual(captureLevelMap(game.level, supplied, 'main'), map);
                    assert.equal(getRngLog().length, rng); assert.equal(game.nhDisplay.terminal.serialize(), terminal);
                    assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], [before.core, before.display, before.lua]);
                }
                if (i < 3) rows.push(await session.step('.'));
            }
            histories.push(rows);
        } finally { await session.close(); }
    }
    assert.deepEqual(histories[1], histories[0]);
    observations.push({ liveMapCaptures: 8, commandBoundaryReinstalls: 4, keys: 6,
        exactObservations: histories[0].length, sha256: createHash('sha256').update(JSON.stringify(histories[0])).digest('hex') });
});
process.once('beforeExit', () => console.log('LIVE_MAP_REPORT ' + JSON.stringify(observations)));
