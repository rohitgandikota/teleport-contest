import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { allocateEntityIdentities, projectLevelStructure, captureLevelStructure,
    projectEntityOwnership, captureLevelOwnership } from '../js/livesnap_structure.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sha = value => createHash('sha256').update(value).digest('hex');
const contract = { schema: JSON.parse(read('phase2/state/livesnap.schema.json')),
    registry: JSON.parse(read('phase2/state/nethack-5.0.0.json')) };
const fixtures = Object.fromEntries([
    ['base', '9e7490c8866bdf6526203a6b96b52feda733122c1e7825c7f23d3a67e7d861ed'],
    ['quendor', '814040df3d3af46c74b6d5438ff8b96e7f30029f7d0f77c4e8e031f7535b685f'],
].map(([name, pin]) => {
    const text = read(`phase2/example/${name}.livesnap.json`);
    assert.equal(sha(text), pin); return [name, JSON.parse(text)];
}));
const decode = name => decodeLivesnap(fixtures[name], contract);
const structure = l => Object.fromEntries(['flags', 'doors', 'rooms', 'roomOrder'].map(k => [k, l[k]]));
const orders = l => Object.fromEntries(['monsters', 'floorObjects', 'buriedObjects', 'piles'].map(k => [k, l.ordering[k]]));
const observations = [];

test('official external examples allocate identities and native ownership without modifying records', () => {
    for (const name of Object.keys(fixtures)) {
        const state = decode(name), before = structuredClone([state.global, state.levels]);
        const entities = allocateEntityIdentities(state), out = projectEntityOwnership(state, entities);
        let objects = 0, monsters = 0;
        for (const [part, doc] of [['global', state.global], ...state.levels]) {
            objects += Object.keys(doc.entities.objects).length;
            monsters += Object.keys(doc.entities.monsters).length;
            for (const [id, record] of Object.entries(doc.entities.objects)) {
                const obj = entities.objects.get(id);
                assert.equal(obj.o_id, Number(id.slice(7))); assert.equal(entities.parts.get(id), part);
                assert.deepEqual(obj.cobj, record.contents.map(id => entities.objects.get(id)));
                if (record.placement.kind === 'contained')
                    assert.equal(obj.ocontainer, entities.objects.get(state.entities.resolve(record.placement.container, part, 'objects').id));
            }
            for (const [id, record] of Object.entries(doc.entities.monsters)) {
                const mon = entities.monsters.get(id);
                assert.deepEqual(mon.minvent, record.inventory.map(id => entities.objects.get(id)));
                for (const obj of mon.minvent) assert.equal(obj.ocarry, mon);
            }
        }
        assert.equal(entities.objects.size, objects); assert.equal(entities.monsters.size, monsters);
        assert.deepEqual(out.root.invent, state.global.hero.inventory.map(id => entities.objects.get(id)));
        for (const [id, level] of state.levels) {
            assert.deepEqual(captureLevelOwnership(out.levels.get(id), entities), orders(level));
            for (const [key, mon] of out.levels.get(id).monAt)
                assert.equal(key, `${mon.mx},${mon.my}`);
        }
        assert.deepEqual([state.global, state.levels], before);
    }
});

test('both examples preserve native rooms, door order and independent cached room numbers', () => {
    for (const name of Object.keys(fixtures)) {
        const state = decode(name), entities = allocateEntityIdentities(state);
        for (const [id, record] of state.levels) {
            const native = projectLevelStructure(state, id, contract.registry, entities);
            assert.deepEqual(captureLevelStructure(native, contract.registry, entities), structure(record));
            assert.equal(native.rooms[native.nroom].hx, -1);
            assert.equal(native.doorindex, record.doors.length);
        }
        if (name === 'quendor') assert.equal(state.levels.get('level:1').rooms['room:0'].roomNumberIndex, 5);
    }
});

test('floor processing order remains independent from a multi-object pile order', () => {
    const wire = structuredClone(fixtures.base), level = wire.game.parts['level:1'];
    const [a, b] = level.ordering.floorObjects, at = level.entities.objects[a].position;
    level.entities.objects[b].position = [...at];
    level.ordering.piles = level.ordering.piles.filter(p => !p.objects.includes(b));
    level.ordering.piles.find(p => p.objects.includes(a)).objects = [b, a];
    const state = decodeLivesnap(wire, contract), entities = allocateEntityIdentities(state);
    const native = projectEntityOwnership(state, entities).levels.get('level:1');
    assert.equal(native.objects[0], entities.objects.get(a));
    assert.equal(native.objAt.get(at.join(',')), entities.objects.get(b));
    assert.equal(entities.objects.get(b).nexthere, entities.objects.get(a));
    assert.deepEqual(captureLevelOwnership(native, entities), orders(state.levels.get('level:1')));
    native.objects.reverse();
    assert.deepEqual(captureLevelOwnership(native, entities).floorObjects,
        [...state.levels.get('level:1').ordering.floorObjects].reverse());
    assert.deepEqual(captureLevelOwnership(native, entities).piles, state.levels.get('level:1').ordering.piles);
});

test('subrooms and residents share actual identities; captures read changed native fields', () => {
    // Constructed format edge, separate from the ordinary live game below.
    const state = decode('base'), record = state.levels.get('level:1');
    const parent = record.rooms['room:0'];
    const child = { ...structuredClone(parent), id: 'room:41', roomNumberIndex: 41,
        needsFilling: true, fillingMode: 'level flags only', subrooms: [],
        resident: { $ref: '#/entities/monsters/monster:14' } };
    record.rooms[child.id] = child; record.roomOrder.push(child.id); parent.subrooms = [child.id];
    const entities = allocateEntityIdentities(state);
    const level = projectLevelStructure(state, 'level:1', contract.registry, entities);
    assert.equal(level.rooms[0].sbrooms[0], level.subrooms[0]);
    assert.equal(level.subrooms[0].resident, entities.monsters.get('monster:14'));
    assert.equal(level.subrooms[0].needfill, 2);
    assert.deepEqual(captureLevelStructure(level, contract.registry, entities), structure(record));
    level.flags.stasis_until = 901; level.flags.stormy = true; level.flags.nfountains++;
    level.rooms[0].roomnoidx = 15; level.subrooms[0].needfill = 0;
    level.doors.push({ x: 1, y: 1 }); // unused capacity is not serialized
    const captured = captureLevelStructure(level, contract.registry, entities);
    assert.equal(captured.flags.stasisUntilMove, '901'); assert.equal(captured.flags.stormy, true);
    assert.equal(captured.flags.fountainCount, record.flags.fountainCount + 1);
    assert.equal(captured.rooms['room:0'].roomNumberIndex, 15);
    assert.equal(captured.rooms['room:41'].needsFilling, false);
    assert.equal(Object.hasOwn(captured.rooms['room:41'], 'fillingMode'), false);
    assert.deepEqual(captured.doors, record.doors);
});

test('occupancy excludes an actual referenced steed; processing order remains complete', () => {
    const state = decode('base');
    state.global.hero.riding.steed = { $ref: 'level:1#/entities/monsters/monster:14' };
    const entities = allocateEntityIdentities(state), native = projectEntityOwnership(state, entities);
    const mon = entities.monsters.get('monster:14'), level = native.levels.get('level:1');
    assert.ok(level.monsters.includes(mon)); assert.ok(![...level.monAt.values()].includes(mon));
    assert.deepEqual(captureLevelOwnership(level, entities), orders(state.levels.get('level:1')));
});

test('invalid native identity, cyclic piles, unknown fill modes and missing worm owners reject', () => {
    const state = decode('base'), entities = allocateEntityIdentities(state);
    const level = projectEntityOwnership(state, entities).levels.get('level:1');
    const obj = level.objects[0], previous = obj.nexthere;
    obj.nexthere = obj;
    assert.throws(() => captureLevelOwnership(level, entities), /cycle or duplicate/);
    obj.nexthere = previous;
    level.objects[0] = { ...obj };
    assert.throws(() => captureLevelOwnership(level, entities), /instance differs/);
    const rooms = projectLevelStructure(state, 'level:1', contract.registry, entities);
    rooms.rooms[0].needfill = 3;
    assert.throws(() => captureLevelStructure(rooms, contract.registry, entities), /filling mode/);
    state.levels.get('level:1').ordering.worms.push('worm:1');
    assert.throws(() => projectEntityOwnership(state, entities), /ordered worm record is absent/);
});

function liveIdentities() {
    const entities = { objects: new Map(), monsters: new Map() };
    function object(o) {
        const id = `object:${o.o_id}`;
        if (entities.objects.has(id)) { assert.equal(entities.objects.get(id), o); return; }
        entities.objects.set(id, o); for (const c of o.cobj || []) object(c);
    }
    for (const o of [...game.invent, ...game.level.objects, ...(game.level.buriedobjs || [])]) object(o);
    for (const m of game.level.monsters) {
        entities.monsters.set(`monster:${m.m_id}`, m);
        for (const o of m.minvent || []) object(o);
    }
    return entities;
}
test('actual engine drop and pickup drive level capture without state or RNG changes', async () => {
    const input = JSON.parse(readFileSync(new URL('./phase2/ownership-case.json', import.meta.url)));
    const { session, observation: first } = await createEngineSession(input.config);
    let obs = first;
    try {
        const weapon = game.u.uwep, id = `object:${weapon.o_id}`;
        function capture(label) {
            assert.equal(obs.phase, 'command');
            const before = structuredClone({ level: game.level, invent: game.invent,
                u: game.u, core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx });
            const prototype = Object.getPrototypeOf(game.level);
            const screen = game.nhDisplay.terminal.serialize(), rng = getRngLog().length;
            const maps = liveIdentities();
            const structure = captureLevelStructure(game.level, contract.registry, maps);
            const ownership = captureLevelOwnership(game.level, maps);
            assert.deepEqual(JSON.parse(JSON.stringify(structure)), structure, 'no absent native fields hidden by JSON');
            assert.deepEqual(JSON.parse(JSON.stringify(ownership)), ownership);
            assert.deepEqual(structuredClone({ level: game.level, invent: game.invent, u: game.u,
                core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx }), before);
            assert.equal(Object.getPrototypeOf(game.level), prototype);
            assert.equal(getRngLog().length, rng); assert.equal(game.nhDisplay.terminal.serialize(), screen);
            observations.push({ label, turn: game.moves, structure, ownership, neutral: true,
                inventory: game.invent.map(o => `object:${o.o_id}`) });
            return ownership;
        }
        const initial = capture('initial');
        for (const action of input.actions) {
            for (const key of action.keys) obs = await session.step(key);
            const out = capture(action.label);
            if (action.label === 'drop') {
                assert.equal(out.floorObjects[0], id);
                assert.ok(out.piles.some(p => p.at[0] === game.u.ux && p.at[1] === game.u.uy && p.objects.includes(id)));
                assert.equal(game.level.objects[0], weapon); assert.ok(!game.invent.includes(weapon));
            } else {
                assert.ok(!out.floorObjects.includes(id)); assert.ok(game.invent.includes(weapon));
                assert.deepEqual(out.floorObjects, initial.floorObjects);
            }
        }
    } finally { await session.close(); }
});
process.once('beforeExit', () => console.log(JSON.stringify({ liveCaptures: observations.length,
    scope: 'Native identities, ownership and level structure; full import remains incomplete.' })));
