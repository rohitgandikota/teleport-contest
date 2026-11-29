import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { allocateEntityIdentities } from '../js/livesnap_structure.js';
import { nativeTables } from '../js/livesnap_native.js';
import { projectMonsterBody, captureMonsterBody, captureMonsterPlacement, captureMonsterPosition } from '../js/livesnap_monster.js';
import { objects } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { mon_offmap } from '../js/monst.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const registry = JSON.parse(read('phase2/state/nethack-5.0.0.json'));
const schema = JSON.parse(read('phase2/state/livesnap.schema.json'));
const wire = JSON.parse(read('phase2/example/base.livesnap.json'));
const body = r => Object.fromEntries(Object.entries(r).filter(([k]) => !['placement', 'position', 'inventory', 'wielded'].includes(k)));
function setup() {
    const state = decodeLivesnap(wire, { registry, schema }), entities = allocateEntityIdentities(state);
    const ds = Object.entries(state.global.dungeon.dungeons).reverse();
    const tables = nativeTables(registry, { objects, mons, dungeonKeys: ds.map(([k]) => k),
        dungeons: ds.map(([, d]) => ({ ledger_start: d.ledgerStart, num_dunlevs: d.levelCount, depth_start: d.depthStart })) });
    return { state, entities, tables };
}
test('external monster bodies preserve native templates, all scalar/status fields and pet ownership', () => {
    const { state, entities, tables } = setup(), before = structuredClone(state.levels);
    for (const level of state.levels.values()) for (const r of Object.values(level.entities.monsters)) {
        const m = projectMonsterBody(r, entities, tables);
        assert.deepEqual(captureMonsterBody(m, r.placement, tables), body(r));
        assert.equal(m.data, mons[m.mnum]);
        if (r.extra.pet) {
            assert.equal(m.edog, m.mextra.edog); assert.equal(m.edog.parentmid, m.m_id);
            m.edog.parentmid = 12345;
            assert.equal(captureMonsterBody(m, r.placement, tables).extra.pet.parentMonster, r.id);
        }
    }
    assert.deepEqual(state.levels, before);
});

test('strategy, raw state residue, deferred gear, migration fields and current mutations remain distinct', () => {
    const { state, entities, tables } = setup();
    const r = structuredClone(Object.values(state.levels.get('level:1').entities.monsters)[0]);
    const origin = state.levels.get('level:1').identity;
    r.placement = 'limbo'; r.position = [11, 12]; r.believedHeroPosition = [0, 0]; r.track = [];
    r.destinationLevel = 'level:1'; r.originLevel = origin; r.arrivalMode = 'exact coordinates';
    r.preferredPosition = [20, 10]; r.arrivingFromDeeperLevel = true; r.originWasWizardTower = true;
    r.speciesLeftovers = true; r.strategy = '2147483648'; r.gearRecheckPending = true;
    r.unmodeledState = { mstate: 13 };
    const m = projectMonsterBody(r, entities, tables);
    assert.deepEqual(captureMonsterBody(m, 'limbo', tables), body(r));
    assert.equal(m.mtrack[0].y, 3); assert.equal(m.mstate, 13); assert.ok(m.misc_worn_check & 0x20000000);
    m.mstrategy |= 0; // native bitwise representation is signed, C word is not
    assert.equal(captureMonsterBody(m, 'limbo', tables).strategy, '2147483648');
    m.mhp = 3; m.mfrozen = 7; m.mpeaceful = 0;
    const now = captureMonsterBody(m, 'limbo', tables);
    assert.equal(now.hitPoints, 3); assert.equal(now.frozenTurns, 7); assert.equal(now.statuses.peaceful, false);
});

test('shop bills, sentinel, priest/minion and bones records use current native values and shared aliases', () => {
    const { state, entities, tables } = setup();
    const r = structuredClone(Object.values(state.levels.get('level:1').entities.monsters)[0]);
    r.extra.shopkeeper = { parentMonster: r.id, robbed: '11', credit: '12', debit: '13', loan: '14',
        shopType: 'general store', shopRoom: 'room:0', following: true, surcharge: false, dismissKops: true,
        homePosition: [3, 4], doorPosition: [5, 6], shopLevel: 'level:1',
        bill: [{ objectId: 'object:123', usedUp: true, unitPrice: '5', usedQuantity: '7' }],
        occupancyRecheckPending: true, breakSequence: 8, sequenceWasPeaceful: true,
        visitCount: 2, customerName: 'Porter', shopkeeperName: 'Asidonhopo' };
    // Derive an actual registered shop type rather than use display wording.
    r.extra.shopkeeper.shopType = registry.enums.roomType.find(t => t.cIndex === 14).key;
    r.extra.priest = { parentMonster: r.id, shrineAlignment: 'lawful', shrineRoom: 'room:1', shrinePosition: [7, 8],
        shrineLevel: 'level:1', cheapskateCount: 2, lastIntoneMove: '3', lastEnterMove: '4', lastHostileMove: '5', lastPeacefulMove: '6' };
    r.extra.minion = { parentMonster: r.id, alignment: 'chaotic', renegade: true };
    r.extra.bones = { parentMonster: r.id, role: 'wizard', race: 'human',
        oldAlignment: { type: 'neutral', record: 4, abuse: 7 }, experienceLevelAtDeath: 18, luck: -2,
        species: 'ghost', female: true, demigod: false, crowned: true };
    const m = projectMonsterBody(r, entities, tables);
    assert.deepEqual(captureMonsterBody(m, 'floor', tables).extra, r.extra);
    assert.equal(m.eshk.bill_p, -1000); assert.equal(m.eshk.billct, 1); assert.equal(m.eshk.bill.length, 200);
    assert.equal(m.epri, m.mextra.epri); assert.equal(m.emin, m.mextra.emin);
    m.eshk.bill_p = m.eshk.bill; m.eshk.bill[0].price = 19;
    const changed = captureMonsterBody(m, 'floor', tables).extra.shopkeeper;
    assert.equal(changed.occupancyRecheckPending, false); assert.equal(changed.bill[0].unitPrice, '19');
});

test('mimic discriminators project only their active semantic detail', () => {
    const { state, entities, tables } = setup();
    const r = structuredClone(Object.values(state.levels.get('level:1').entities.monsters)[0]);
    for (const appearance of [
        { kind: 'self', value: null, descriptionKnown: false },
        { kind: 'object', value: 'corpse', objectSpecies: 'giant ant', descriptionKnown: true },
        { kind: 'object', value: 'slime mold', fruit: 'fruit:1', descriptionKnown: false },
        { kind: 'map feature', value: registry.enums.mapSymbol.find(r => r.cToken === 'S_altar').key,
            altarAlignment: 'lawful', descriptionKnown: false },
        { kind: 'monster', value: 'giant ant', descriptionKnown: false },
    ]) {
        r.appearance = appearance;
        const m = projectMonsterBody(r, entities, tables);
        assert.deepEqual(captureMonsterBody(m, 'floor', tables).appearance, appearance);
        assert.equal(m.mcorpsenm, m.mextra.mcorpsenm);
    }
});

const observations = [];
test('f08 fallout and parked words survive capture with correct placement and zero-coordinate semantics', () => {
    const { state, entities, tables } = setup();
    const r = structuredClone(Object.values(state.levels.get('level:1').entities.monsters)[0]);
    for (const [word, placement] of [[0x10000000, 'floor'], [0x30000000, 'floor'],
        [0x80, 'floor'], [0x100, 'floor'], [0x30000080, 'floor'],
        [0x200, 'detached'], [0x201, 'detached'], [0x30000201, 'detached']]) {
        r.placement = placement;
        r.transitState.obliterate = !!(word & 0x80);
        r.transitState.stillArriving = !!(word & 0x100);
        // Named transit flags need no raw residue by themselves.
        r.unmodeledState = word === 0x80 || word === 0x100 ? {} : { mstate: word };
        const m = projectMonsterBody(r, entities, tables);
        assert.equal(captureMonsterPlacement(m), placement);
        assert.equal(mon_offmap(m), placement === 'detached');
        assert.equal(m.mstate, word);
        const captured = captureMonsterBody(m, placement, tables);
        assert.deepEqual(captured.unmodeledState, r.unmodeledState);
        assert.deepEqual(captured.transitState, r.transitState);
        m.mx = m.my = 0;
        assert.deepEqual(captureMonsterPosition(m, placement), placement === 'floor' ? [0, 0] : null);
        m.mx = 12; m.my = 3;
        assert.deepEqual(captureMonsterPosition(m, placement), [12, 3]);
    }
    for (const bit of [1, 2, 4, 8, 16, 32, 64, 512])
        assert.equal(mon_offmap({ mstate: bit | 0x10000000 }), true);
    assert.equal(mon_offmap({}), false);
    assert.throws(() => captureMonsterPlacement({ mstate: 0x400 }), /unknown native/);
});
test('actual live monster and pet bodies capture without state or RNG advancement', async () => {
    const { session, observation } = await createEngineSession({ seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,disclose:none\n' });
    let obs = observation;
    try {
        for (const label of ['initial', 'wait']) {
            if (label === 'wait') obs = await session.step('.');
            assert.equal(obs.phase, 'command');
            const before = structuredClone({ level: game.level, u: game.u, core: game.coreCtx, display: game.dispCtx });
            const rng = getRngLog().length, screen = game.nhDisplay.terminal.serialize();
            const tables = nativeTables(registry, { objects: game.objects, mons: game.mons, dungeons: game.dungeons });
            const values = game.level.monsters.map(m => captureMonsterBody(m, 'floor', tables));
            assert.deepEqual(JSON.parse(JSON.stringify(values)), values);
            for (let i = 0; i < values.length; i++) {
                assert.equal(values[i].hitPoints, game.level.monsters[i].mhp);
                assert.equal(values[i].movement, game.level.monsters[i].movement);
                assert.equal(values[i].track.length, 4);
            }
            const pet = values.find(m => m.tameness > 0);
            assert.ok(pet?.extra.pet); assert.equal(pet.extra.pet.parentMonster, pet.id);
            assert.deepEqual(structuredClone({ level: game.level, u: game.u, core: game.coreCtx, display: game.dispCtx }), before);
            assert.equal(getRngLog().length, rng); assert.equal(game.nhDisplay.terminal.serialize(), screen);
            observations.push({ label, monsters: values, neutral: true });
        }
    } finally { await session.close(); }
});
process.once('beforeExit', () => console.log('LIVE_MONSTER_REPORT ' + JSON.stringify(observations)));
