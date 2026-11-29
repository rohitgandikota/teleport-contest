import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../phase2/state/nethack-5.0.0.json' with { type: 'json' };
import { GameMap } from '../js/game.js';
import { collectRetainedLevels, retainedLevelRecord } from '../js/livesnap_retained.js';
import { nativeTables } from '../js/livesnap_native.js';
import { captureLevelMap } from '../js/livesnap_map.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { GLYPH_MON_MALE_OFF } from '../js/const.js';

const tables = nativeTables(registry, { dungeons: [{ ledger_start: 0, num_dunlevs: 10 }] });
const clone = v => gamestate_decode(gamestate_encode(v));
function records() {
    const level = new GameMap(), mon = { m_id: 5, mhp: 8, minvent: [],
        edog: { droptime: -30, hungrytime: -50, whistletime: 80 } };
    const weapon = { o_id: 6, ocarry: mon }, floor = { o_id: 7, cobj: [] }, child = { o_id: 8, ocontainer: floor };
    mon.mw = weapon; mon.minvent.push(weapon); floor.cobj.push(child);
    const statue = { o_id: 9, oextra: { omonst: clone(mon) } };
    level.monsters = [mon]; level.monAt = new Map([['10,10', mon]]);
    level.objects = [floor, statue]; level.objAt.set('11,10', floor);
    level.rooms = [{ resident: mon }];
    level.at(10, 10).remembered_glyph = { glyph: { kind: 'mon', glyphnum: GLYPH_MON_MALE_OFF, mon } };
    Object.assign(level, { _saved_format: 1, _saved_omoves: 100,
        _saved_stairs: { tolev: { dnum: 0, dlevel: -1 }, next: null },
        _saved_timers: { timers: [{ tid: 4, arg: child, needs_fixup: 0 }] },
        _saved_lights: [{ id: weapon.o_id, type: 1 }],
        traps: [{ dst: { dnum: 0, dlevel: 1 } }] });
    level.flags.stasis_until = 300;
    return { u: { uz: { dnum: 0, dlevel: 3 } }, moves: 200,
        level: new GameMap(), saved_levels: new Map([['0:2', clone(level)]]) };
}
const collect = root => collectRetainedLevels(root, tables, null);
const inactive = value => value.levels.get('level:2');

test('nonterrain entity, room and timer aliases survive one detached graph clone', () => {
    const root = records(), before = gamestate_encode(root.saved_levels), result = collect(root);
    const level = inactive(result), mon = level.monsters[0], floor = level.objects[0];
    assert.equal(mon, level.monAt.get('10,10'));
    assert.equal(level.rooms[0].resident, mon);
    assert.equal(mon.mw, mon.minvent[0]); assert.equal(mon.mw.ocarry, mon);
    assert.equal(floor.cobj[0].ocontainer, floor);
    assert.equal(level.objAt.get('11,10'), floor);
    assert.equal(result.levelRoots.get('level:2').timer_base[0].arg, floor.cobj[0]);
    assert.equal(result.levelRoots.get('level:2').light_sources[0].id, mon.mw.o_id);
    assert.notEqual(mon, root.saved_levels.get('0:2').monsters[0]);
    assert.deepEqual(gamestate_encode(root.saved_levels), before);
});

test('relative owners and embedded remnants convert once on each capture', () => {
    const root = records(), first = inactive(collect(root));
    assert.equal(first.flags.stasis_until, 400);
    assert.deepEqual(first.monsters[0].edog, { droptime: 70, hungrytime: 50, whistletime: 80 });
    assert.deepEqual(first.objects[1].oextra.omonst.edog, first.monsters[0].edog);
    assert.deepEqual(first.traps[0].dst, { dnum: 0, dlevel: 3 });
    assert.deepEqual(first._saved_stairs.tolev, { dnum: 0, dlevel: 1 });
    first.monsters[0].edog.droptime = 999;
    assert.equal(inactive(collect(root)).monsters[0].edog.droptime, 70);
});

test('remembered monster glyph references do not leak into semantic map memory', () => {
    const root = records(), source = root.saved_levels.get('0:2'), before = gamestate_encode(source);
    const level = inactive(collect(root));
    const original = captureLevelMap(source, tables, 'main');
    const captured = captureLevelMap(level, tables, 'main');
    assert.deepEqual(captured, original);
    assert.equal(captured.memory.rememberedGlyph[10 * 80 + 10].kind, 'monster');
    level.monsters[0].mhp = 1;
    assert.deepEqual(captureLevelMap(level, tables, 'main'), original);
    captured.columns.lit[10 * 80 + 10] = true;
    assert.equal(source.at(10, 10).lit, false);
    assert.deepEqual(gamestate_encode(source), before);
});

test('later native cell and actor edits are seen without an invalidation cache', () => {
    const root = records(), source = root.saved_levels.get('0:2');
    const first = captureLevelMap(inactive(collect(root)), tables, 'main');
    source.at(10, 10).lit = true; source.monsters[0].mhp = 7;
    const level = inactive(collect(root));
    assert.equal(level.monsters[0].mhp, 7);
    assert.equal(captureLevelMap(level, tables, 'main').columns.lit[810], true);
    assert.equal(first.columns.lit[810], false);
});

test('native envelopes preserve shared owners and getlev inputs stay fully detached', () => {
    const root = records(), c = collect(root), level = inactive(c), owners = c.levelRoots.get('level:2');
    const envelope = { kind: 'native level', address: { dnum: 0, dlevel: 2 }, level, owners, lastActiveMove: 100 };
    root.saved_levels.set('0:2', envelope);
    assert.equal(inactive(collect(root)), level);
    const before = gamestate_encode(envelope), saved = retainedLevelRecord(envelope);
    assert.notEqual(saved.locations, level.locations);
    saved.at(10, 10).lit = true; saved.monsters[0].mhp = 1;
    assert.deepEqual(gamestate_encode(envelope), before);
});
