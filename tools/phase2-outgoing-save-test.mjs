import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../phase2/state/nethack-5.0.0.json' with { type: 'json' };
import { GameMap } from '../js/game.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { retainSavedLevel, collectRetainedLevels, retainedLevelRecord } from '../js/livesnap_retained.js';
import { nativeTables } from '../js/livesnap_native.js';
import { indexNativeEntities } from '../js/livesnap_world.js';
import { captureSchedules } from '../js/livesnap_schedule.js';
import { captureLevelMap } from '../js/livesnap_map.js';
import { GLYPH_MON_MALE_OFF, SHRINK_GLOB, TIMER_OBJECT } from '../js/const.js';

const tables = nativeTables(registry, { dungeons: [{ ledger_start: 0, num_dunlevs: 10 }] });
const clone = value => gamestate_decode(gamestate_encode(value));
const rng = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
function record(offset = 0) {
    const level = new GameMap(), mon = { m_id: offset + 5, minvent: [], mhp: 8,
        edog: { droptime: -30, hungrytime: -50, whistletime: 80 } };
    const weapon = { o_id: offset + 6, ocarry: mon, where: 4 };
    const floor = { o_id: offset + 7, where: 1, ox: 11, oy: 10, cobj: [] };
    const child = { o_id: offset + 8, where: 2, ocontainer: floor };
    const bill = { o_id: offset + 9, where: 7 }, remnant = clone(mon);
    mon.mw = weapon; mon.minvent.push(weapon); floor.cobj.push(child);
    mon.eshk = { billct: 1, bill: [{ bo_id: bill.o_id, useup: 1 }] };
    level.monsters = [mon]; level.monAt = new Map([['10,10', mon]]);
    level.objects = [floor, { o_id: offset + 10, where: 1, oextra: { omonst: remnant } }];
    level.objAt.set('11,10', floor); level.rooms = [{ resident: mon }];
    level.at(10, 10).remembered_glyph = { glyph: { kind: 'mon', glyphnum: GLYPH_MON_MALE_OFF, mon } };
    Object.assign(level, { _saved_format: 1, _saved_omoves: 100, _saved_billobjs: [bill],
        _saved_stairs: { tolev: { dnum: 0, dlevel: -1 }, next: null },
        _saved_timers: { timers: [{ tid: offset + 1, timeout: 101, kind: TIMER_OBJECT,
            func_index: SHRINK_GLOB, arg: child, needs_fixup: 0 }] },
        _saved_lights: [{ id: weapon.o_id, type: 1, range: 2 }],
        _saved_engravings: [{ engr_txt: 'prefix text', engr_txt_prefix: '', engr_txt_offset: 0,
            engr_txt_remembered: 'other text', engr_remembered_prefix: '', engr_remembered_offset: 0, engr_time: 91 }],
        traps: [{ dst: { dnum: 0, dlevel: 1 } }, { dst: { dnum: 1, dlevel: 4 } }],
        extensions: { 'example.level': { words: ['kept'], bytes: 'é' } } });
    level.flags.stasis_until = 300;
    return level;
}
function root(saved) {
    return { u: { uz: { dnum: 0, dlevel: 3 } }, moves: 200, level: new GameMap(),
        saved_levels: saved, timer_base: [], light_sources: [], invent: [] };
}
const collect = r => collectRetainedLevels(r, tables, null);

test('consuming a fresh saved graph preserves terrain, actor, room, container and timer identities', () => {
    const saved = record(), address = { dnum: 0, dlevel: 2 }, before = rng();
    const mon = saved.monsters[0], floor = saved.objects[0], child = floor.cobj[0];
    const envelope = retainSavedLevel(saved, address);
    assert.equal(envelope.level, saved);
    assert.equal(saved.at(10, 10).remembered_glyph.glyph.mon, mon);
    assert.equal(saved.monAt.get('10,10'), mon); assert.equal(saved.rooms[0].resident, mon);
    assert.equal(mon.mw, mon.minvent[0]); assert.equal(mon.mw.ocarry, mon);
    assert.equal(child.ocontainer, floor); assert.equal(saved.objAt.get('11,10'), floor);
    assert.equal(envelope.owners.timer_base[0].arg, child);
    assert.equal(saved._saved_billobjs[0].o_id, mon.eshk.bill[0].bo_id);
    address.dlevel = 9; assert.equal(envelope.address.dlevel, 2);
    assert.deepEqual(rng(), before);
});

test('relative fields convert once and the ordinary-entry record reverses them without mutating the envelope', () => {
    const envelope = retainSavedLevel(record(), { dnum: 0, dlevel: 2 }), level = envelope.level;
    assert.equal(level.flags.stasis_until, 400);
    assert.deepEqual(level.monsters[0].edog, { droptime: 70, hungrytime: 50, whistletime: 80 });
    assert.deepEqual(level.objects[1].oextra.omonst.edog, level.monsters[0].edog);
    assert.deepEqual(level.traps.map(t => t.dst), [{ dnum: 0, dlevel: 3 }, { dnum: 1, dlevel: 4 }]);
    assert.equal(level._saved_stairs.tolev.dlevel, 1);
    const r = root(new Map([['0:2', envelope]])), stamp = clone(envelope), before = rng();
    assert.equal(collect(r).levels.get('level:2'), level);
    assert.equal(collect(r).levels.get('level:2').flags.stasis_until, 400);
    const resumed = retainedLevelRecord(envelope);
    assert.equal(resumed.flags.stasis_until, 300);
    assert.deepEqual(resumed.monsters[0].edog, { droptime: -30, hungrytime: -50, whistletime: 80 });
    assert.equal(resumed.at(10, 10).remembered_glyph.glyph.mon, resumed.monsters[0]);
    assert.equal(resumed._saved_timers.timers[0].arg, resumed.objects[0].cobj[0].o_id);
    assert.equal(resumed._saved_timers.timers[0].needs_fixup, 1);
    assert.equal(resumed._saved_engravings[0].engr_time, 91);
    assert.deepEqual(resumed.extensions, level.extensions);
    resumed.monsters[0].mhp = 1; resumed.at(10, 10).lit = true;
    assert.deepEqual(envelope, stamp); assert.deepEqual(rng(), before);
});

test('normalization matches the legacy capture semantics while keeping the original terrain aliases', () => {
    const saved = record(), legacy = collect(root(new Map([['0:2', clone(saved)]])));
    const envelope = retainSavedLevel(saved, { dnum: 0, dlevel: 2 });
    const direct = collect(root(new Map([['0:2', envelope]])));
    const a = legacy.levels.get('level:2'), b = direct.levels.get('level:2');
    assert.deepEqual(captureLevelMap(a, tables, 'main'), captureLevelMap(b, tables, 'main'));
    for (const key of ['flags', 'monsters', 'objects', 'rooms', 'traps', '_saved_billobjs', 'lev_engr'])
        assert.deepEqual(a[key], b[key], key);
    assert.deepEqual(legacy.levelRoots.get('level:2'), direct.levelRoots.get('level:2'));
});

test('global and two inactive timer/light batches resolve actual indexed targets in native order', () => {
    const r = root(new Map([['0:2', retainSavedLevel(record(20), { dnum: 0, dlevel: 2 })],
        ['0:1', retainSavedLevel(record(), { dnum: 0, dlevel: 1 })]]));
    const carried = { o_id: 90, where: 3 }; r.invent.push(carried);
    r.timer_base.push({ tid: 90, timeout: 101, kind: TIMER_OBJECT, func_index: SHRINK_GLOB, arg: carried, needs_fixup: 0 });
    const c = collect(r), entities = indexNativeEntities(r, c.levels);
    const schedule = captureSchedules(r, c.levelRoots, c.current, entities, tables);
    assert.deepEqual(schedule.timerQueue, ['timer:90', 'timer:1', 'timer:21']);
    assert.equal(entities.objects.get('object:90'), carried);
    for (const [id, offset] of [['level:1', 0], ['level:2', 20]]) {
        const level = c.levels.get(id), child = level.objects[0].cobj[0];
        assert.equal(entities.objects.get(`object:${offset + 8}`), child);
        assert.equal(c.levelRoots.get(id).timer_base[0].arg, child);
        assert.equal(entities.parts.get(`object:${offset + 9}`), 'global');
        assert.equal(schedule.timers[`timer:${offset + 1}`].target.$ref,
            `${id}#/entities/objects/object:${offset + 8}`);
    }
    assert.deepEqual(schedule.lightOrder.map(r => r.$ref),
        ['level:1#/entities/lightSources/light:object:6', 'level:2#/entities/lightSources/light:object:26']);
});

test('later native edits stay visible and invalid target/type checks still run', () => {
    const envelope = retainSavedLevel(record(), { dnum: 0, dlevel: 2 });
    const r = root(new Map([['0:2', envelope]])), level = envelope.level;
    collect(r); level.monsters[0].mhp = 3; level.at(10, 10).lit = true;
    level.extensions['example.level'].words.push('changed');
    const c = collect(r); assert.equal(c.levels.get('level:2').monsters[0].mhp, 3);
    assert.equal(captureLevelMap(level, tables, 'main').columns.lit[810], true);
    assert.deepEqual(c.levels.get('level:2').extensions['example.level'].words, ['kept', 'changed']);
    const entities = indexNativeEntities(r, c.levels);
    level._saved_timers.timers[0].arg = { ...level.objects[0].cobj[0] };
    assert.throws(() => captureSchedules(r, c.levelRoots, c.current, entities, tables), /native identity is not registered/);
    level._saved_timers.timers[0].arg = level.objects[0].cobj[0];
    level._saved_timers.timers[0].func_index = 9999;
    assert.throws(() => captureSchedules(r, c.levelRoots, c.current, entities, tables), /native type is not registered/);
    level.at(10, 10).typ = 9999;
    assert.throws(() => captureLevelMap(level, tables, 'main'), /native type is not registered/);
});
