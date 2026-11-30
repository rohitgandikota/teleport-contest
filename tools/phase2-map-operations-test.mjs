// API.md:1915-1934,1971-1979. Constructed native-owner controls and a public
// module continuation. These are contract checks, not C extension recordings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { maketrap, add_to_buried } from '../js/mklev.js';
import { makemon } from '../js/makemon.js';
import { set_levltyp } from '../js/mkmaze.js';
import { cansee, vision_reset, vision_recalc } from '../js/vision.js';
import { newsym } from '../js/display.js';
import { make_engr_at, engr_at } from '../js/engrave.js';
import { getRngLog } from '../js/rng.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES } from '../js/monst_data.js';
import { STONE, ROOM, CORR, POOL, MOAT, VWALL, HWALL, SDOOR, DOOR, TREE,
    STAIRS, ICE, IRONBARS, W_NONDIGGABLE, W_NONPASSWALL, PIT, ARROW_TRAP,
    OBJ_FLOOR, NO_MINVENT, SVALL, DUST } from '../js/const.js';
import { setup, seed, x, y } from './half-damage-intrinsic-setup.mjs';

function moduleRecord(source = 'export function install() {}') {
    return { id: 'landscape', entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id: 'landscape', version: 1, name: 'Landscape',
            description: '', entry: 'index.mjs', defaultEnabled: true }),
        'index.mjs': source,
    } };
}
async function fresh() {
    await setup();
    game.extensionChoices = prepareModules([moduleRecord()]);
    const host = await installGameExtensions();
    return host.apis.get('landscape');
}
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);

test('invalid rectangles and terrain edits leave the full map and RNG unchanged', async () => {
    const api = await fresh(), before = structuredClone(game.level.locations), rng = contexts();
    assert.equal(typeof api.map.reveal, 'function');
    assert.equal(typeof api.map.setTerrain, 'function');
    for (const args of [[0, 0, 5, 5], [1, -1, 5, 5], [1, 0, 80, 5], [1, 0, 5, 21],
        [1.5, 0, 5, 5], [5, 0, 1, 5], [1, 5, 5, 0]])
        await assert.rejects(api.map.reveal(...args), TypeError);
    for (const args of [[0, y, 'floor'], [x, 21, 'pool'], [x, y, 'lava'],
        [x, y, null], [x, y, ['floor']]])
        await assert.rejects(api.map.setTerrain(...args), TypeError);
    assert.deepEqual(game.level.locations, before);
    assert.deepEqual(contexts(), rng);
});

test('reveal remembers remote terrain, boulders and traps without granting vision', async () => {
    const api = await fresh();
    for (let xx = 2; xx <= 8; xx++) {
        set_levltyp(xx, 2, ROOM);
        Object.assign(game.level.at(xx, 2), { seenv: 0, waslit: false, lit: false,
            remembered_glyph: undefined, wall_info: 0 });
        game.viz_array[2][xx] = 0;
    }
    for (const [xx, bit] of [[2, W_NONDIGGABLE], [3, W_NONPASSWALL]]) {
        set_levltyp(xx, 2, STONE); game.level.at(xx, 2).wall_info = bit;
    }
    set_levltyp(4, 2, SDOOR); game.level.at(4, 2).wall_info = 7;
    const boulder = mksobj(ONAMES.BOULDER, false, false);
    await place_object(boulder, 5, 2);
    const dagger = mksobj(ONAMES.DAGGER, false, false);
    await place_object(dagger, 6, 2);
    const trap = maketrap(7, 2, ARROW_TRAP), outside = maketrap(8, 2, ARROW_TRAP);
    assert.ok(trap && outside); trap.tseen = outside.tseen = 0;
    const skipped = [2, 3, 8].map(xx => structuredClone(game.level.at(xx, 2)));
    seed(); const rng = contexts(), vision = structuredClone(game.viz_array), turn = game.moves;
    assert.equal(await api.map.reveal(2, 2, 7, 2), undefined);
    assert.deepEqual([2, 3, 8].map(xx => game.level.at(xx, 2)), skipped);
    for (let xx = 4; xx <= 7; xx++) {
        assert.equal(game.level.at(xx, 2).seenv, SVALL);
        assert.equal(game.level.at(xx, 2).waslit, true);
        assert.equal(cansee(xx, 2), false);
    }
    assert.equal(game.level.at(4, 2).wall_info, 0);
    assert.equal(game.level.at(5, 2).remembered_glyph.glyph.otyp, ONAMES.BOULDER);
    assert.equal(game.level.at(6, 2).remembered_glyph.glyph.kind, 'cmap');
    assert.equal(game.level.at(7, 2).disp_ch, '^');
    assert.equal(trap.tseen, 1); assert.equal(outside.tseen, 0);
    assert.deepEqual(game.viz_array, vision);
    assert.deepEqual(contexts(), rng); assert.equal(game.moves, turn);
});

test('reveal preserves visible darkness and redraws the hero and visible objects', async () => {
    const api = await fresh(), tx = x + 1;
    const dagger = mksobj(ONAMES.DAGGER, false, false);
    await place_object(dagger, tx, y);
    game.level.at(tx, y).lit = false;
    vision_reset(); vision_recalc(0); newsym(x, y); newsym(tx, y);
    assert.equal(cansee(tx, y), true);
    const hero = game.level.at(x, y).disp_ch, object = game.level.at(tx, y).disp_ch;
    const waslit = game.level.at(tx, y).waslit, rng = contexts();
    assert.equal(!!waslit, false);
    await api.map.reveal(x, y, tx, y);
    assert.equal(game.level.at(tx, y).waslit, waslit);
    assert.equal(game.level.at(x, y).disp_ch, hero);
    assert.equal(game.level.at(tx, y).disp_ch, object);
    assert.deepEqual(contexts(), rng);
});

test('terrain conversion accepts only documented sources and keeps exact no-ops', async () => {
    const api = await fresh(), tx = x + 2;
    for (const type of [DOOR, SDOOR, TREE, STAIRS, ICE, IRONBARS, ROOM]) {
        game.level.at(tx, y).typ = type;
        const before = structuredClone(game.level.locations), rng = contexts();
        assert.equal(await api.map.setTerrain(tx, y, 'floor'), false);
        assert.deepEqual(game.level.locations, before); assert.deepEqual(contexts(), rng);
    }
    for (const type of [STONE, ROOM, CORR, POOL, MOAT, VWALL, HWALL]) {
        Object.assign(game.level.at(tx, y), { typ: type, flags: 24, wall_info: 24,
            doormask: 24, horizontal: true });
        const target = type === POOL ? 'moat' : 'pool';
        assert.equal(await api.map.setTerrain(tx, y, target), true);
        const loc = game.level.at(tx, y);
        assert.equal(loc.typ, target === 'moat' ? MOAT : POOL);
        assert.deepEqual([loc.flags, loc.wall_info, loc.doormask, loc.horizontal], [0, 0, 0, false]);
        assert.equal(await api.map.setTerrain(tx, y, 'floor'), true);
        assert.equal(loc.typ, ROOM);
    }
    assert.deepEqual(getRngLog(), []);
});

test('flooding removes floor traps, unearths objects and applies native water damage', async () => {
    const api = await fresh(), tx = x + 2;
    const trap = maketrap(tx, y, PIT); assert.ok(trap);
    const scroll = mksobj(ONAMES.SCR_IDENTIFY, false, false);
    scroll.ox = tx; scroll.oy = y; scroll.spe = 3; scroll.dknown = 1;
    add_to_buried(scroll);
    make_engr_at(tx, y, 'a trace', null, game.moves, DUST);
    game.u.uluck = -13; game.u.moreluck = 0;
    seed(); const turn = game.moves;
    assert.equal(await api.map.setTerrain(tx, y, 'moat'), true);
    assert.equal(game.level.traps.includes(trap), false);
    assert.equal(game.level.buriedobjs.includes(scroll), false);
    assert.equal(scroll.where, OBJ_FLOOR);
    assert.ok(game.level.objectsAt(tx, y).includes(scroll));
    assert.equal(scroll.otyp, ONAMES.SCR_BLANK_PAPER);
    assert.deepEqual([scroll.spe, scroll.dknown], [0, 0]);
    assert.equal(engr_at(tx, y), null);
    assert.equal(getRngLog().length, 1);
    assert.match(getRngLog()[0], /^rn2\(20\)=/);
    assert.equal(game.moves, turn);
});

test('draining runs hero water exit and native eel drying', async () => {
    const api = await fresh();
    set_levltyp(x, y, POOL); game.u.uinwater = 1;
    assert.equal(await api.map.setTerrain(x, y, 'floor'), true);
    assert.equal(game.u.uinwater, 0);
    const tx = x + 2; set_levltyp(tx, y, POOL);
    const eel = await makemon(game.mons[PMNAMES.PM_GIANT_EEL], tx, y, NO_MINVENT);
    assert.ok(eel); assert.ok(game.level.monsters.includes(eel));
    assert.deepEqual([eel.mx, eel.my], [tx, y]);
    eel.mhp = eel.mhpmax = 8; eel.mflee = 0;
    seed(); const turn = game.moves;
    assert.equal(await api.map.setTerrain(tx, y, 'floor'), true);
    assert.equal(eel.mflee, 1); assert.equal(eel.mfleetim, 2);
    assert.ok(eel.mhp === 7 || eel.mhp === 8);
    assert.equal(getRngLog().length, 2);
    assert.ok(getRngLog().every(call => /^rn2\(8\)=/.test(call)));
    assert.equal(game.moves, turn);
});

test('ordinary map edits survive undo, redo and a complete public save round trip', async () => {
    const mod = moduleRecord(`export function install(api) {
        api.on('end_turn', async () => {
            let target = api.state.get('target');
            if (!target) {
                const hero = api.hero();
                outer: for (let x = 1; x < 80; x++) for (let y = 0; y < 21; y++) {
                    if (Math.abs(hero.x - x) + Math.abs(hero.y - y) > 8
                        && api.map.getmap(x, y).typ_name === 'room'
                        && !api.objects_at(x, y).length && !api.monsterAt(x, y)) {
                        target = [x, y]; break outer;
                    }
                }
                if (!target) throw Error('no qualified empty floor');
                api.state.set('target', target);
            }
            const stage = (api.state.get('stage') || 0) + 1;
            api.state.set('stage', stage);
            if (!await api.map.setTerrain(...target, stage % 2 ? 'moat' : 'floor'))
                throw Error('terrain did not change');
            await api.map.reveal(...target, ...target);
        });
    }`);
    const config = { seed: 42, datetime: '20000110090000', tzOffset: 0, jsModules: [mod],
        nethackrc: 'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\n'
            + 'OPTIONS=!legacy,!tutorial,!tips,!bones,pettype:none\n' };
    let { session, observation } = await createSession(config), first, second, forward;
    try {
        for (let i = 0; observation.phase !== 'command' && i < 8; i++) observation = await session.step(' ');
        assert.equal(observation.phase, 'command');
        const boundary = await session.step('.');
        first = await session.exportLivesnap();
        forward = await session.step('.'); second = await session.exportLivesnap();
        assert.deepEqual(await session.step('\x1a'), { ...boundary, rng: [], animationFrames: [] });
        for (const key of '#redo\r') observation = await session.step(key);
        assert.deepEqual(observation, { ...forward, rng: [], animationFrames: [] });
    } finally { await session.close(); }
    ({ session } = await importLivesnap(first, config));
    try {
        const exported = await session.exportLivesnap(), expected = structuredClone(first);
        expected.game.manifest.generation = String(BigInt(expected.game.manifest.generation) + 1n);
        assert.deepEqual(exported, expected);
        assert.deepEqual(await session.step('.'), forward);
        const resumed = await session.exportLivesnap();
        resumed.game.manifest.generation = second.game.manifest.generation;
        assert.deepEqual(resumed, second);
    } finally { await session.close(); }
});
