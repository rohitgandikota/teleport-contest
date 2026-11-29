import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { decodeLivesnap, encodeIsaac64, LivesnapError } from '../js/livesnap.js';
import { projectHeroScalars, captureHeroScalars, projectHeroLinks, captureHeroLinks } from '../js/livesnap_hero.js';
import { mons } from '../js/monst_data.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const sha = text => createHash('sha256').update(text).digest('hex');
const contract = {
    schema: JSON.parse(read('phase2/state/livesnap.schema.json')),
    registry: JSON.parse(read('phase2/state/nethack-5.0.0.json')),
};
const fixtures = {
    base: ['phase2/example/base.livesnap.json', '9e7490c8866bdf6526203a6b96b52feda733122c1e7825c7f23d3a67e7d861ed'],
    quendor: ['phase2/example/quendor.livesnap.json', '814040df3d3af46c74b6d5438ff8b96e7f30029f7d0f77c4e8e031f7535b685f'],
};
const records = Object.fromEntries(Object.entries(fixtures).map(([name, [path, expected]]) => {
    const text = read(path); assert.equal(sha(text), expected); return [name, JSON.parse(text)];
}));
const stateFor = name => decodeLivesnap(records[name], contract);
const registry = contract.registry;
const typeIndex = (kind, key) => registry.enums[kind].find(e => e.key === key).cIndex;

// The owner supplies dnum order. Use a different order from the wire's sorted
// dictionary to catch an accidental dependency on dictionary order.
function nativeTables(state) {
    const dungeons = Object.values(state.global.dungeon.dungeons).reverse().map(d => ({
        ledger_start: d.ledgerStart, num_dunlevs: d.levelCount,
    }));
    return { dungeons, mons };
}
function scalarExpected(hero) {
    const result = structuredClone(hero);
    for (const key of ['properties', 'equipment', 'inventory', 'punishment', 'extensions']) delete result[key];
    delete result.polymorph.appearance;
    delete result.swallowing.stuckTo;
    delete result.riding.steed;
    return result;
}
function projected(name = 'base') {
    const state = stateFor(name), tables = nativeTables(state);
    return { state, tables, native: projectHeroScalars(state, registry, tables) };
}
function capture(native, tables, travel = false) {
    return captureHeroScalars(native, registry, tables.dungeons, travel);
}

test('both external examples project into native scalar owners without input or RNG changes', () => {
    for (const name of Object.keys(fixtures)) {
        const state = stateFor(name), before = structuredClone(state.global), tables = nativeTables(state);
        const native = projectHeroScalars(state, registry, tables);
        assert.deepEqual(capture(native, tables).hero, scalarExpected(state.global.hero));
        assert.equal(capture(native, tables).birthDatetime, state.global.time.birthDatetime);
        assert.deepEqual(state.global, before);
        for (const stream of ['core', 'display', 'lua'])
            assert.deepEqual(encodeIsaac64(state.global.rng[stream]), records[name].game.parts.global.rng[stream]);
        assert.equal(native.youmonst.m_id, 1);
        assert.equal(native.youmonst.data, mons[typeIndex('monster', 'valkyrie')]);
        assert.equal(native.youmonst.mnum, native.u.umonnum);
        assert.equal(native.u.uhpinc.length, 30); assert.equal(native.u.ueninc.length, 30);
        assert.equal(native.u.weapon_skills.length, 38);
        assert.equal(native.u.urideturns, 0, 'wire decimal is native numeric counter');
    }
    const { native } = projected();
    assert.deepEqual(native.u.acurr.a, [20, 8, 9, 17, 14, 11], 'C attribute order');
    assert.equal(native.u.urooms, '\x03');
    assert.deepEqual(native.u.weapon_skills[1], { skill: 2, max: 4, advance: 20 });
});

test('birthday belongs to the root and projection never changes launch clock or pathname', () => {
    const { state, tables } = projected();
    const config = structuredClone(state.config);
    const native = projectHeroScalars(state, registry, tables);
    assert.equal(native.ubirthday, Date.UTC(2026, 0, 15, 12) / 1000);
    assert.equal(Object.hasOwn(native.u, 'ubirthday'), false);
    assert.equal(Object.hasOwn(native, 'fixed_datetime'), false);
    assert.equal(Object.hasOwn(native, 'fixed_tzOffset'), false);
    assert.equal(Object.hasOwn(native, 'configfile_path'), false);
    native.u.ubirthday = -1; // independent legacy-looking field must not be read
    assert.equal(capture(native, tables).birthDatetime, '2026-01-15T12:00:00Z');
    assert.deepEqual(state.config, config);
});

test('native changes drive capture, including full gains, parked attributes, signed rank and skills', () => {
    const { native, state, tables } = projected();
    native.u.uhp = 7; native.u.uhpmax = 20; native.u.uhppeak = 31;
    native.u.uexp = 1280; native.u.urexp = 9007199254740991;
    native.u.ulevel = 8; native.u.ulevelmax = 10; native.u.ulevelpeak = 15;
    native.u.uhpinc[29] = 21; native.u.ueninc[28] = -3;
    native.u.acurr.a[0] = 22; native.u.macurr.a[0] = 17;
    native.u.mamax.a[0] = 18; native.u.mfemale = 1;
    native.u.umonnum = typeIndex('monster', 'red dragon');
    native.u.mh = 80; native.u.mhmax = 90; native.u.mtimedone = 23;
    native.u.uachieved = [21, -23, 24, 31];
    native.u.skills_advanced = 2; native.u.skill_record = [1, 7, 35];
    native.u.weapon_skills[7].advance = 120;
    native.u.uconduct.reserved1 = 2;
    const h = capture(native, tables).hero;
    assert.deepEqual(h.health, { current: 7, maximum: 20, peakMaximum: 31 });
    assert.equal(h.experience.scoreExperience, '9007199254740991');
    assert.equal(h.experience.currentLevel, 8); assert.equal(h.experience.highestRecoverableLevel, 10);
    assert.equal(h.experience.highestLevelEver, 15); assert.equal(h.experience.levelHpGains[29], 21);
    assert.equal(h.experience.levelEnergyGains[28], -3);
    assert.equal(h.attributes.strength.current, 22);
    assert.equal(h.polymorph.savedHumanCurrentAttributes.strength, 17);
    assert.equal(h.polymorph.savedHumanMaximumAttributes.strength, 18);
    assert.equal(h.polymorph.savedHumanGender, 'female');
    assert.equal(h.polymorph.baseSpecies, 'valkyrie'); assert.equal(h.polymorph.currentSpecies, 'red dragon');
    assert.deepEqual(h.achievements.map(a => a.gender), [null, 'female', 'male', null]);
    assert.deepEqual(h.skills.advancementHistory, ['dagger', 'long sword']);
    assert.equal(h.skills.skills['long sword'].advance, 120);
    assert.equal(h.conduct.reserved1, 2);
    assert.equal(state.global.hero.health.current, 16, 'detached native state does not edit source records');
    assert.equal(state.global.hero.experience.levelHpGains[29], 0);
});

test('travel, transition flags and historical room slots preserve distinct C facts', () => {
    const { state, tables } = projected();
    const h = state.global.hero;
    h.travelTarget = [10, 15]; h.destinationLevel = 'level:54'; h.cameFromLevel = 'level:1';
    h.destinationType = { mechanism: 'portal', deferred: true, removePortal: true };
    h.rooms.previousRooms = ['room:250', 'room:3'];
    const native = projectHeroScalars(state, registry, tables);
    assert.equal(native.u.utotype, 0x34);
    assert.deepEqual([native.u.tx, native.u.ty], [10, 15]);
    assert.deepEqual(capture(native, tables, true).hero, scalarExpected(h));
    native.u.urooms0 += '\0\x08';
    assert.deepEqual(capture(native, tables, false).hero.rooms.previousRooms, ['room:250', 'room:3']);
    assert.equal(capture(native, tables, false).hero.travelTarget, null);
    native.u.utotype = 0;
    assert.equal(capture(native, tables).hero.destinationLevel, null);
    native.u.utotype = 8;
    assert.throws(() => capture(native, tables), /unknown native transition bits/);
    native.u.utotype = 3;
    assert.throws(() => capture(native, tables), /unknown native transition bits/);
});

test('native bitfields become booleans while multi-bit fields and counters stay numeric', () => {
    const { native, tables } = projected();
    Object.assign(native.u, { umoved: 1, uinwater: 1, uundetected: 0, uinvulnerable: 1,
        uedibility: 1, uburied: 0, uswallow: 1, usick_type: 3, utrap: 0, utraptype: 4, urideturns: 31 });
    Object.assign(native.u.uevent, { minor_oracle: 1, uheard_tune: 2, uhand_of_elbereth: 3 });
    Object.assign(native.u.uroleplay, { blind: 1, numbones: 7 }); native.u.uhave.menorah = 1;
    const h = capture(native, tables).hero;
    assert.equal(h.moved, true); assert.equal(h.inWater, true); assert.equal(h.undetected, false);
    assert.equal(h.prayer.invulnerable, true); assert.equal(h.canSenseUnsafeFood, true);
    assert.equal(h.swallowing.active, true); assert.equal(h.events.minorOracle, true);
    assert.equal(h.events.castleTuneKnowledge, 2); assert.equal(h.events.handOfElbereth, 3);
    assert.equal(h.roleplay.blind, true); assert.equal(h.roleplay.bonesFilesLoaded, 7);
    assert.equal(h.possessions.candelabrum, true); assert.equal(h.riding.totalRidingTurns, '31');
    assert.deepEqual(h.sicknessKinds, ['food poisoning', 'illness']);
    assert.deepEqual(h.trap, { kind: 'none', remainingTurns: 0 });
});

test('spell slots preserve order, level and knowledge; the actual NO_SPELL terminates capture', () => {
    const { state, tables } = projected();
    state.global.hero.spells = [
        { spell: 'spellbook of force bolt', level: 1, knowledge: 19999 },
        { spell: 'spellbook of healing', level: 1, knowledge: -1 },
    ];
    const native = projectHeroScalars(state, registry, tables);
    assert.deepEqual(native.spl_book[0], { sp_id: typeIndex('object', 'spellbook of force bolt'), sp_lev: 1, sp_know: 19999 });
    assert.deepEqual(capture(native, tables).hero.spells, state.global.hero.spells);
    native.spl_book[0].sp_know = 100;
    native.spl_book[1].sp_id = 0;
    native.spl_book.push({ sp_id: typeIndex('object', 'spellbook of dig'), sp_lev: 5, sp_know: 55 });
    assert.deepEqual(capture(native, tables).hero.spells,
        [{ spell: 'spellbook of force bolt', level: 1, knowledge: 100 }]);
});

test('inexact int64 native values reject explicitly, rather than rounding valid external state', () => {
    const { state, tables, native } = projected();
    for (const edit of [
        h => { h.experience.experiencePoints = '9007199254740993'; },
        h => { h.moneyAtStart = '-9223372036854775808'; },
        h => { h.riding.totalRidingTurns = '9223372036854775807'; },
    ]) {
        const old = state.global.hero; state.global.hero = structuredClone(old); edit(state.global.hero);
        assert.throws(() => projectHeroScalars(state, registry, tables), /cannot represent this int64 exactly/);
        state.global.hero = old;
    }
    native.u.uexp = 9007199254740992;
    assert.throws(() => capture(native, tables), /native integer is absent or inexact/);
    state.global.hero.polymorph.currentSpecies = 'not registered';
    assert.throws(() => projectHeroScalars(state, registry, tables), LivesnapError);
});

// These data-only identity nodes represent the entity allocator's return type.
// They are never used as synthetic game state or passed to gameplay functions.
function entityMaps(state) {
    const objects = new Map(), monsters = new Map(), parts = new Map();
    for (const [part, record] of [['global', state.global], ...state.levels]) {
        for (const kind of ['objects', 'monsters']) for (const id of Object.keys(record.entities[kind])) {
            const node = { [kind === 'objects' ? 'o_id' : 'm_id']: Number(id.split(':')[1]) };
            (kind === 'objects' ? objects : monsters).set(id, node); parts.set(id, part);
        }
    }
    return { objects, monsters, parts };
}

test('equipment links preserve actual native identities and ordered inventory in both external records', () => {
    for (const name of Object.keys(fixtures)) {
        const { state, native } = projected(name), maps = entityMaps(state);
        const before = structuredClone([...maps.objects]);
        const links = projectHeroLinks(state, maps.objects, maps.monsters);
        Object.assign(native.u, links.u); native.invent = links.invent; native.ubashmsg = links.ubashmsg;
        assert.equal(native.u.uwep, native.invent[0]); assert.equal(native.u.uswapwep, native.invent[1]);
        assert.equal(native.u.uarms, native.invent[2]);
        const out = captureHeroLinks(native, maps.objects, maps.monsters, maps.parts);
        assert.deepEqual(out.inventory, state.global.hero.inventory);
        assert.deepEqual(out.equipment, state.global.hero.equipment);
        assert.deepEqual(out.swallowing, { stuckTo: null }); assert.deepEqual(out.riding, { steed: null });
        assert.deepEqual(out.punishment, { ball: null, chain: null });
        assert.deepEqual([...maps.objects], before, 'linking did not modify equipment or worn masks');
        native.invent.reverse(); native.u.uwep = native.invent[0];
        const changed = captureHeroLinks(native, maps.objects, maps.monsters, maps.parts);
        assert.deepEqual(changed.inventory, state.global.hero.inventory.slice().reverse());
        assert.equal(changed.equipment.primaryWeapon.$ref, `#/entities/objects/${changed.inventory[0]}`);
    }
});

test('scoped monster and floor-object links use current ownership and reject copied identities', () => {
    const { state, native } = projected(), maps = entityMaps(state);
    state.global.hero.swallowing.stuckTo = { $ref: 'level:1#/entities/monsters/monster:14' };
    state.global.hero.riding.steed = { $ref: 'level:1#/entities/monsters/monster:46' };
    state.global.hero.punishment.ball = { $ref: 'level:1#/entities/objects/object:11' };
    const links = projectHeroLinks(state, maps.objects, maps.monsters);
    Object.assign(native.u, links.u); native.invent = links.invent; native.ubashmsg = true;
    assert.equal(native.u.ustuck, maps.monsters.get('monster:14'));
    assert.equal(native.u.usteed, maps.monsters.get('monster:46'));
    assert.equal(native.u.uball, maps.objects.get('object:11'));
    let out = captureHeroLinks(native, maps.objects, maps.monsters, maps.parts);
    assert.deepEqual(out.punishment.ball, state.global.hero.punishment.ball);
    assert.deepEqual(out.riding.steed, state.global.hero.riding.steed);
    assert.deepEqual(out.swallowing.stuckTo, state.global.hero.swallowing.stuckTo);
    assert.equal(out.equipment.showBashingReminder, true);
    // Entity capture supplies updated ownership after an actual transfer.
    maps.parts.set('object:11', 'global');
    out = captureHeroLinks(native, maps.objects, maps.monsters, maps.parts);
    assert.deepEqual(out.punishment.ball, { $ref: '#/entities/objects/object:11' });
    native.u.usteed = { ...native.u.usteed };
    assert.throws(() => captureHeroLinks(native, maps.objects, maps.monsters, maps.parts), /native identity/);
    maps.monsters.delete('monster:46');
    assert.throws(() => projectHeroLinks(state, maps.objects, maps.monsters), /identity mismatch/);
});
