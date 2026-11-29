import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { allocateEntityIdentities } from '../js/livesnap_structure.js';
import { nativeTables, nativeText, wireText } from '../js/livesnap_native.js';
import { projectObjectBody, captureObjectBody } from '../js/livesnap_object.js';
import { objects } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const registry = JSON.parse(read('phase2/state/nethack-5.0.0.json'));
const contract = { registry, schema: JSON.parse(read('phase2/state/livesnap.schema.json')) };
const tables = nativeTables(registry, { objects, mons });
const fixtures = Object.fromEntries(['base', 'quendor'].map(n => [n, JSON.parse(read(`phase2/example/${n}.livesnap.json`))]));
const body = record => Object.fromEntries(Object.entries(record).filter(([k]) => !['placement', 'position', 'contents'].includes(k)));
const decode = wire => decodeLivesnap(wire, contract);

export async function exampleTables(wire) {
    if (!wire.config.jsModules?.length) return tables;
    const choices = prepareModules(wire.config.jsModules);
    parseMods(choices, choices.map(c => c.id).join(','));
    const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
    const close = await loadModules(choices, (choice, namespace) => {
        const state = createModuleState(choice.id, choice.version);
        registerExtensionModule(declarations, choice, namespace,
            { state: state.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
    });
    try {
        const extensionTypes = buildExtensionTypes(declarations);
        const nativeObjects = [...objects], nativeMonsters = [...mons];
        for (const t of extensionTypes.objects) nativeObjects[t.index] = t.data;
        for (const t of extensionTypes.monsters) nativeMonsters[t.index] = t.data;
        return nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes });
    } finally { close(); }
}
test('both complete example object populations project without constructors or source record mutation', async () => {
    for (const wire of Object.values(fixtures)) {
        const state = decode(wire), entities = allocateEntityIdentities(state), before = structuredClone([state.global, state.levels]);
        const supplied = await exampleTables(wire);
        for (const [part, doc] of [['global', state.global], ...state.levels])
            for (const r of Object.values(doc.entities.objects)) {
                const o = projectObjectBody(r, part, state, entities, supplied);
                assert.deepEqual(captureObjectBody(o, part, entities, supplied), body(r), r.id);
                assert.equal(o, entities.objects.get(r.id));
                assert.equal(o.oclass, supplied.objects[o.otyp].oc_class);
            }
        assert.deepEqual([state.global, state.levels], before);
    }
});

// Independent format controls cover every registry-selected state kind. They
// are constructed records, not ordinary reachability claims.
const extra = {
    corpse: { species: 'giant ant' }, statue: { species: 'giant ant', historic: true, gender: 'female' },
    figurine: { species: 'giant ant', gender: 'neuter' }, fruit: { fruit: 'fruit:1' },
    'candy wrapper': { wrapper: 'Apollo' }, tin: { tinContents: 'monster', species: 'giant ant', preparation: 'soup' },
    egg: { species: 'giant ant', laidByHero: true }, enchantment: { enchantment: -3 }, charges: { charges: -1 },
    towel: { wetness: 7 }, candelabrum: { attachedCandles: 6 }, 'magic lamp': { djinniPresent: true },
    'special container': { specialContents: 'royal coffers' }, 'potion origin': { fromSink: true },
    'spellbook study': { studyCount: 4 }, novel: { novelIndex: 3, studyCount: 2 },
    'scare monster scroll': { pickupState: 'picked up' }, 'mail scroll': { provenance: 'written' },
    venom: { createdByHero: true }, 'light origin': { transformedFromSpecialLight: true },
    'stack variant': { stackVariant: 7 },
};
function allKinds() {
    const wire = structuredClone(fixtures.base), global = wire.game.parts.global;
    const seen = new Set();
    let i = 10000;
    for (const t of registry.enums.object) {
        if (seen.has(t.stateKind)) continue;
        seen.add(t.stateKind); const id = `object:${i++}`;
        global.entities.objects[id] = { id, type: t.key, placement: { kind: 'free' }, quantity: '1',
            weight: 17, inventoryLetter: '', age: '123', wornMask: '0', propertiesMask: '0',
            nutritionRemaining: 0, timersAttached: 0,
            condition: { primaryDamage: 0, secondaryDamage: 0, rechargeCount: 0 },
            lossReason: 'none', nameSource: 'none', extra: {}, ...extra[t.stateKind] };
    }
    return decode(wire);
}
test('all 23 state kinds use the C fields and current native mutations drive capture', () => {
    const state = allKinds(), entities = allocateEntityIdentities(state);
    const kinds = new Set();
    for (const r of Object.values(state.global.entities.objects).filter(r => Number(r.id.slice(7)) >= 10000)) {
        const o = projectObjectBody(r, 'global', state, entities, tables);
        assert.deepEqual(captureObjectBody(o, 'global', entities, tables), body(r), r.type);
        kinds.add(tables.lookup('object', r.type).stateKind);
        o.quan = 3; o.owt = 91; o.dknown = 1; o.how_lost = 2;
        const now = captureObjectBody(o, 'global', entities, tables);
        assert.equal(now.quantity, '3'); assert.equal(now.weight, 91);
        assert.equal(now.knownDescription, true); assert.equal(now.lossReason, 'dropped');
    }
    assert.equal(kinds.size, 23);
});

test('condition aliases, inactive raw bits, retained counters and invalid typed spe remain distinct', () => {
    const state = allKinds(), entities = allocateEntityIdentities(state);
    const find = kind => Object.values(state.global.entities.objects).find(r => tables.lookup('object', r.type).stateKind === kind);
    const corpse = projectObjectBody(find('corpse'), 'global', state, entities, tables);
    corpse.orotten = 2; corpse.norevive = 3; corpse.on_ice = 7;
    const c = captureObjectBody(corpse, 'global', entities, tables).condition;
    assert.deepEqual([c.primaryDamage, c.secondaryDamage, c.rechargeCount, c.onIce], [2, 3, 7, true]);
    const lamp = projectObjectBody(find('light origin'), 'global', state, entities, tables);
    lamp.spe = 9; lamp.otrapped = 1; lamp.obroken = 1; lamp.olocked = 1; lamp.wishedfor = 4; lamp.bypass = 1;
    const r = captureObjectBody(lamp, 'global', entities, tables);
    assert.equal(r.transformedFromSpecialLight, true);
    assert.deepEqual(r.unmodeledState, { spe: 9, otrapped: 1, obroken: 1, olocked: 1, bypass: 1, usecount: 4 });
    assert.equal(r.condition.hazardActive, false); assert.equal(r.condition.broken, false); assert.equal(r.condition.locked, false);
    const restored = projectObjectBody({ ...r, placement: { kind: 'free' }, position: null, contents: [] }, 'global', state, entities, tables);
    assert.deepEqual(captureObjectBody(restored, 'global', entities, tables), r);
});

test('C byte names are lossless; unsupported values reject rather than guessing', () => {
    assert.equal(wireText(nativeText('épée'), 'name'), 'épée');
    assert.throws(() => wireText('\xc3', 'name'), /valid UTF-8/);
    const state = decode(fixtures.base), entities = allocateEntityIdentities(state);
    const r = state.global.entities.objects[state.global.hero.inventory[0]];
    for (const changed of [{ ...r, quantity: '9007199254740992' }, { ...r, lossReason: 'sold' },
        { ...r, propertiesMask: '1' }, { ...r, extra: { ...r.extra, attachedMonster: {} } }])
        assert.throws(() => projectObjectBody(changed, 'global', state, entities, tables));
    const o = projectObjectBody(r, 'global', state, entities, tables);
    o.oname = nativeText('épée');
    const cap = captureObjectBody(o, 'global', entities, tables);
    assert.equal(cap.extra.givenName, 'épée'); assert.equal(cap.nameSource, 'player');
});

const observations = [];
test('actual Wizard inventory and floor bodies capture neutrally through drop and pickup', async () => {
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,disclose:none\n' };
    const { session, observation: first } = await createEngineSession(config); let obs = first;
    try {
        const weapon = game.u.uwep;
        const capture = label => {
            assert.equal(obs.phase, 'command');
            const before = structuredClone({ level: game.level, invent: game.invent, u: game.u,
                core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx });
            const rng = getRngLog().length, screen = game.nhDisplay.terminal.serialize();
            const entities = { objects: new Map(), monsters: new Map(), parts: new Map() };
            function object(o, part) {
                const id = `object:${o.o_id}`;
                if (entities.objects.has(id)) { assert.equal(entities.objects.get(id), o); return; }
                entities.objects.set(id, o); entities.parts.set(id, part);
                for (const child of o.cobj || []) object(child, part);
            }
            for (const o of game.invent) object(o, 'global');
            for (const o of [...game.level.objects, ...(game.level.buriedobjs || [])]) object(o, 'level:1');
            for (const m of game.level.monsters) {
                entities.monsters.set(`monster:${m.m_id}`, m); entities.parts.set(`monster:${m.m_id}`, 'level:1');
                for (const o of m.minvent || []) object(o, 'level:1');
            }
            const native = nativeTables(registry, { objects: game.objects, mons: game.mons, dungeons: game.dungeons });
            const values = [...entities.objects].map(([id, o]) => captureObjectBody(o, entities.parts.get(id), entities, native));
            assert.deepEqual(JSON.parse(JSON.stringify(values)), values);
            for (const r of values) {
                const o = entities.objects.get(r.id);
                assert.equal(r.weight, o.owt); assert.equal(r.quantity, String(o.quan));
                assert.equal(r.age, String(o.age)); assert.equal(r.wornMask, String(o.owornmask || 0));
            }
            assert.deepEqual(structuredClone({ level: game.level, invent: game.invent, u: game.u,
                core: game.coreCtx, display: game.dispCtx, lua: game.luaCtx }), before);
            assert.equal(rng, getRngLog().length); assert.equal(screen, game.nhDisplay.terminal.serialize());
            observations.push({ label, objects: values.length, kinds: [...new Set(values.map(r => native.lookup('object', r.type).stateKind))],
                weapon: values.find(r => r.id === `object:${weapon.o_id}`), sha256: createHash('sha256').update(JSON.stringify(values)).digest('hex'), neutral: true });
        };
        capture('initial');
        for (const [label, keys] of [['drop', 'da'], ['pickup', ',']]) {
            for (const key of keys) obs = await session.step(key);
            capture(label);
        }
        assert.equal(observations[1].weapon.lossReason, 'dropped');
        assert.equal(observations[0].weapon.lossReason, 'none');
        assert.ok(game.invent.includes(weapon));
    } finally { await session.close(); }
});
process.once('beforeExit', () => console.log('LIVE_OBJECT_REPORT ' + JSON.stringify(observations)));
