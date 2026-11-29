import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { getlev } from '../js/restore.js';
import { savelev, gamestate_encode } from '../js/save.js';
import { makemon } from '../js/makemon.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { getRngLog } from '../js/rng.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES } from '../js/monst_data.js';
import { ROOM, SHOPBASE, ROOMOFFSET, NO_MINVENT, MM_NOGRP, MM_NOWAIT, MM_ESHK,
    REST_LEVELS, REST_GSTATE, MAGIC_PORTAL, PIT, TIMER_LEVEL, MELT_ICE_AWAY } from '../js/const.js';

const inputs = JSON.parse(readFileSync(new URL('./phase2/level-restore-controls.json', import.meta.url)));
const config = inputs.config, reports = [];
const sha = v => createHash('sha256').update(JSON.stringify(v, (_, value) => typeof value === 'bigint' ? { bigint: value.toString() } : value)).digest('hex');
const rng = () => sha([game.coreCtx, game.dispCtx, getRngLog()]);
const ids = chain => {
    const result = [];
    for (let n = chain; n; n = n.next) result.push([n.sx, n.sy, n.tolev, n.u_traversed]);
    return result;
};
async function withGame(fn) {
    const { session, observation } = await createEngineSession(config);
    try { assert.equal(observation.phase, 'command'); await fn(session); }
    finally { await session.close(); }
}
// Constructed native records are independent of the keyboard family below.
// A real launch supplies normal tables, hero, display and module owners.
function emptyLevel() {
    const level = new GameMap();
    for (const column of level.locations) for (const cell of column)
        Object.assign(cell, { typ: ROOM, lit: 1, roomno: 0 });
    Object.assign(level, { nroom: 0, nsubroom: 0, rooms: [{ hx: -1 }], subrooms: [],
        monAt: new Map(), buriedobjs: [], lev_engr: [], damagelist: [],
        _saved_format: 1, _saved_ledger: 1, _saved_omoves: 100,
        _saved_stairs: null, _saved_updest: {}, _saved_dndest: {},
        _saved_timers: { timers: [] }, _saved_lights: [],
        _saved_worms: { wheads: {}, wtails: {}, wgrowtime: {} },
        _saved_billobjs: [], _saved_engravings: [], _saved_regions: [],
        _saved_regions_moves: 100, _saved_exclusion_zones: [] });
    level.flags.stasis_until = 0;
    return level;
}
function prepare() {
    game.level = emptyLevel(); game.moves = 100;
    game.u.uz = { dnum: 0, dlevel: 1 };
    game.u.ux = 10; game.u.uy = 10;
    game.u.ustuck = game.u.usteed = null;
    game.timer_base = []; game.light_sources = [];
    game.billobjs = []; game.regions = []; game.max_regions = 0;
    game.worms = { wheads: {}, wtails: {}, wgrowtime: {} };
    game.stairs = null; game.exclusion_zones = [];
    game.pending_terrain_effects = 0;
    game.program_state.restoring = 0;
    game.iflags.purge_monsters = 0;
    return game.level;
}
async function load(session, record, moves = 100, restoring = 0, dlevel = 1) {
    game.moves = moves; game.program_state.restoring = restoring;
    game.u.uz = { dnum: 0, dlevel };
    const before = sha(gamestate_encode(record));
    const observed = await session.restoreCommandBoundary(async () => { await getlev(record); });
    assert.equal(observed.phase, 'command');
    assert.equal(sha(gamestate_encode(record)), before, 'getlev leaves its source record intact');
    assert.equal(game.program_state.in_getlev, false);
}

test('stairs, traps and exclusions retain saved order and destination translation', async () => {
    await withGame(async session => {
        const record = prepare();
        const stairs = [
            { sx: 4, sy: 4, up: true, isladder: false, tolev: { dnum: 0, dlevel: -1 }, u_traversed: true },
            { sx: 5, sy: 4, up: false, isladder: false, tolev: { dnum: 0, dlevel: 1 }, u_traversed: false },
            { sx: 6, sy: 4, up: false, isladder: true, tolev: { dnum: 1, dlevel: 2 }, u_traversed: true }];
        stairs.forEach((s, i) => { s.next = stairs[i + 1] || null; }); record._saved_stairs = stairs[0];
        record.traps = [{ tx: 4, ty: 8, ttyp: MAGIC_PORTAL, dst: { dnum: 0, dlevel: 2 } },
            { tx: 5, ty: 8, ttyp: PIT }, { tx: 6, ty: 8, ttyp: MAGIC_PORTAL, dst: { dnum: 1, dlevel: 2 } }];
        record._saved_exclusion_zones = [1, 2, 3].map(n => ({ zonetype: n, lx: n, hx: n + 1, ly: 2, hy: 3 }));
        const before = rng(); await load(session, record, 100, 0, 3);
        const actual = { stairs: ids(game.stairs), traps: game.level.traps.map(t => [t.tx, t.dst || null]),
            exclusions: game.exclusion_zones.map(z => z.zonetype) };
        reports.push({ group: 'ordered-chains', actual });
        assert.deepEqual(actual.stairs, [[4, 4, { dnum: 0, dlevel: 2 }, true],
            [5, 4, { dnum: 0, dlevel: 4 }, false], [6, 4, { dnum: 1, dlevel: 2 }, true]]);
        assert.deepEqual(actual.traps, [[4, { dnum: 0, dlevel: 5 }], [5, null], [6, { dnum: 1, dlevel: 2 }]]);
        assert.deepEqual(actual.exclusions, [1, 2, 3]); assert.equal(rng(), before);
    });
});

test('ordinary stasis stays absolute; zero and legacy absolute controls remain exact', async () => {
    await withGame(async session => {
        const outcomes = [];
        for (const [stored, last, moves, relative] of [[300, 100, 650, true], [-100, 100, 650, true],
            [300, 100, 100, true], [400, 100, 650, false]]) {
            const record = prepare(); record.flags.stasis_until = stored; record._saved_omoves = last;
            if (!relative) delete record._saved_format;
            await load(session, record, moves);
            outcomes.push({ stored, last, moves, relative, actual: game.level.flags.stasis_until });
        }
        reports.push({ group: 'stasis', outcomes });
        assert.deepEqual(outcomes.map(r => r.actual), [400, 0, 400, 400]);
    });
});

test('inactive copies retain loaded time and stasis; active saves use the current clock', async () => {
    await withGame(async session => {
        const outcomes = [];
        for (const [restoring, dlevel] of [[0, 0], [REST_LEVELS, 1], [0, 1], [REST_GSTATE, 1]]) {
            const record = prepare(); record.flags.stasis_until = 300;
            await load(session, record, 650, restoring, dlevel);
            const saved = savelev(1, false);
            outcomes.push({ restoring, dlevel, stamp: saved._saved_omoves,
                storedStasis: saved.flags.stasis_until, liveStasis: game.level.flags.stasis_until,
                regionStamp: saved._saved_regions_moves });
        }
        reports.push({ group: 'saved-time', outcomes });
        assert.deepEqual(outcomes.map(r => [r.stamp, r.storedStasis, r.liveStasis, r.regionStamp]),
            [[100, 300, 400, 650], [100, 300, 400, 650], [650, -250, 400, 650], [650, -250, 400, 650]]);
    });
});

function petRecord() {
    prepare();
    const pet = makemon(game.mons[PMNAMES.PM_KITTEN], 15, 10, NO_MINVENT | MM_NOGRP | MM_NOWAIT);
    assert.ok(pet);
    Object.assign(pet, { mtame: 20, mpeaceful: 1, mhp: 2, mhpmax: 20, isminion: 0,
        edog: { droptime: 70, hungrytime: 50, whistletime: 80, apport: 1 } });
    const statue = mksobj(ONAMES.STATUE, false, false);
    statue.oextra = { omonst: structuredClone(pet) };
    // A stored corpse/statue remnant is not a live fmon node.
    game.level.objects = [statue]; statue.where = 1; statue.ox = 20; statue.oy = 10;
    game.level.objAt.set('20,10', statue);
    return savelev(1, true);
}
test('live pet hunger ages before catch-up; drop, whistle and embedded remnant times stay distinct', async () => {
    await withGame(async session => {
        const outcomes = [];
        for (const [moves, restoring, dlevel] of [[650, 0, 1], [100, 0, 1], [650, REST_LEVELS, 1], [650, 0, 0]]) {
            const record = petRecord();
            assert.equal(record.monsters[0].edog.hungrytime, -50);
            assert.equal(record.monsters[0].edog.droptime, -30);
            await load(session, record, moves, restoring, dlevel);
            const mon = game.level.monsters[0], remnant = game.level.objects[0].oextra.omonst;
            outcomes.push({ moves, restoring, dlevel, hunger: mon.edog.hungrytime,
                drop: mon.edog.droptime, whistle: mon.edog.whistletime, tame: mon.mtame,
                remnantHunger: remnant.edog.hungrytime, remnantDrop: remnant.edog.droptime });
        }
        reports.push({ group: 'pet-times', outcomes });
        assert.deepEqual(outcomes.map(r => [r.hunger, r.drop, r.whistle, r.tame, r.remnantHunger, r.remnantDrop]),
            [[50, 620, 80, 0, 600, 620], [50, 70, 80, 20, 50, 70],
                [600, 620, 80, 20, 600, 620], [600, 620, 80, 20, 600, 620]]);
    });
});

test('shop floor placement sees the restored resident before no_charge decisions', async () => {
    await withGame(async session => {
        const outcomes = [];
        for (const resident of [true, false]) {
            const record = prepare();
            const room = { lx: 18, hx: 25, ly: 8, hy: 13, rtype: SHOPBASE,
                roomnoidx: 0, fdoor: 0, doorct: 0, resident: null };
            record.rooms = [room, { hx: -1 }]; record.nroom = 1; record.flags.has_shop = true;
            for (let x = 18; x <= 25; x++) for (let y = 8; y <= 13; y++) record.at(x, y).roomno = ROOMOFFSET;
            let keeper;
            if (resident) {
                keeper = makemon(game.mons[PMNAMES.PM_SHOPKEEPER], 22, 10, NO_MINVENT | MM_NOGRP | MM_NOWAIT | MM_ESHK);
                Object.assign(keeper, { isshk: 1, mpeaceful: 1, minvent: [] });
                keeper.eshk = keeper.mextra.eshk;
                Object.assign(keeper.eshk, { shoproom: ROOMOFFSET, shoplevel: { dnum: 0, dlevel: 1 },
                    shk: { x: 18, y: 10 }, shd: { x: 17, y: 10 }, surcharge: 0 });
                room.resident = keeper;
            }
            const stock = mksobj(ONAMES.APPLE, false, false), outside = mksobj(ONAMES.APPLE, false, false);
            for (const [o, x] of [[stock, 20], [outside, 30]]) {
                o.where = 1; o.ox = x; o.oy = 10; o.no_charge = 1;
                record.objects.push(o); record.objAt.set(`${x},10`, o);
            }
            const stockId = stock.o_id, outsideId = outside.o_id;
            await load(session, record);
            const result = { resident, residentId: game.level.rooms[0].resident?.m_id || null,
                stock: game.level.objects.find(o => o.o_id === stockId).no_charge,
                outside: game.level.objects.find(o => o.o_id === outsideId).no_charge };
            if (keeper) assert.equal(result.residentId, keeper.m_id);
            outcomes.push(result);
        }
        reports.push({ group: 'residency', outcomes });
        assert.deepEqual(outcomes.map(r => [r.stock, r.outside]), [[1, 0], [0, 0]]);
    });
});

test('restore accumulates only terrain bits, preserves existing pending work and placement keeps those bits', async () => {
    await withGame(async session => {
        const record = prepare();
        for (const [i, bits] of [0x10000100, 0x40000000, 0x100].entries()) {
            const m = makemon(game.mons[PMNAMES.PM_NEWT], 20 + i, 10, NO_MINVENT | MM_NOGRP | MM_NOWAIT);
            m.mstate = bits; m.mpeaceful = 1;
        }
        game.pending_terrain_effects = 0x20000000;
        await load(session, record);
        const result = { pending: game.pending_terrain_effects, states: game.level.monsters.map(m => m.mstate) };
        reports.push({ group: 'fallout', ...result });
        assert.equal(result.pending, 0x70000000);
        assert.deepEqual(result.states, [0x100, 0x40000000, 0x10000100]);
        assert.equal(game.level.monAt.size, 3);
    });
});

test('light and damage reversal, tied timer insertion and no callback execution stay unchanged', async () => {
    await withGame(async session => {
        const record = prepare();
        for (const x of [20, 21]) {
            const obj = mksobj(ONAMES.OIL_LAMP, false, false);
            await place_object(obj, x, 10); obj.lamplit = 1;
            record._saved_lights.push({ x, y: 10, id: obj.o_id, type: 1, flags: 2, range: 2 });
        }
        record._saved_timers = { timers: [
            { tid: 41, timeout: 50, kind: TIMER_LEVEL, func_index: MELT_ICE_AWAY, arg: (20 << 16) | 10, needs_fixup: 0 },
            { tid: 42, timeout: 50, kind: TIMER_LEVEL, func_index: MELT_ICE_AWAY, arg: (21 << 16) | 10, needs_fixup: 0 }] };
        record.damagelist = [{ x: 20, y: 11, when: 1, cost: 4, typ: ROOM },
            { x: 21, y: 11, when: 2, cost: 5, typ: ROOM }];
        const lightIds = record._saved_lights.map(l => l.id), before = rng();
        await load(session, record);
        const result = { lights: game.light_sources.map(l => l.id),
            damage: game.level.damagelist.map(d => d.x), timers: game.timer_base.map(t => [t.tid, t.timeout]),
            lampFlags: game.level.objects.map(o => o.lamplit), coreUnchanged: rng() === before };
        reports.push({ group: 'different-order-controls', ...result });
        assert.deepEqual(result.lights, lightIds.slice().reverse());
        assert.deepEqual(result.damage, [21, 20]); assert.deepEqual(result.timers, [[42, 50], [41, 50]]);
        assert.deepEqual(result.lampFlags, [1, 1]); assert.equal(result.coreUnchanged, true);
    });
});

function compactState() {
    return { moves: game.moves, level: { ...game.u.uz }, hp: game.u.uhp,
        stairs: ids(game.stairs), traps: game.level.traps.map(t => [t.tx, t.ty, t.ttyp]),
        floorIds: game.level.objects.map(o => o.o_id),
        retained: [...(game.saved_levels || [])].map(([key, l]) => ({ key, stamp: l._saved_omoves,
            stairs: ids(l._saved_stairs), traps: l.traps.map(t => [t.tx, t.ty, t.ttyp]) })) };
}
for (const row of inputs.cases) test(`ordinary ${row.name}`, async () => {
    const { session, observation } = await createEngineSession(config);
    try {
        const observations = [observation], states = [compactState()];
        for (const keys of row.groups) {
            for (const key of keys) observations.push(await session.step(key));
            states.push(compactState());
        }
        const result = { group: 'ordinary', name: row.name, keys: row.groups.join('').length,
            observations: observations.length, finalPhase: observations.at(-1).phase, states,
            streams: { screens: sha(observations.map(o => o.screen.cells)),
                cursors: sha(observations.map(o => o.screen.cursor)),
                rng: sha(observations.flatMap(o => o.rng)), slices: sha(observations.map(o => o.rng)),
                frames: sha(observations.map(o => o.animationFrames)) } };
        reports.push(result);
        assert.deepEqual(result.streams, row.streams, 'all five streams match the pre-change ordinary game');
        assert.equal(result.finalPhase, 'command');
        assert.ok(states.every(s => s.hp > 0));
        assert.deepEqual(states.map(s => s.level.dlevel), row.levels);
        assert.equal(states.at(-1).moves - states[0].moves, row.elapsed);
        if (row.name !== 'cancel-no-travel') {
            const departed = states[1].retained.find(l => l.key === '0:1');
            assert.ok(departed); assert.equal(departed.stamp, states[0].moves);
            assert.deepEqual(states.at(-1).stairs, states[0].stairs);
            assert.deepEqual(states.at(-1).traps, states[0].traps);
        } else assert.deepEqual(states.at(-1).retained, []);
    } finally { await session.close(); }
});
after(() => { console.log('RESTORE_REPORT ' + JSON.stringify(reports)); });
