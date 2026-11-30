// Actual supplied Quendor imports, generic API operations and independent
// native-owner sequences. No helper mocks, RNG overrides or injected actors.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { makemon, set_malign, goodpos } from '../js/makemon.js';
import { tamedog, migrate_to_level, losedogs } from '../js/dog.js';
import { mongone, m_at } from '../js/mon.js';
import { mksobj, bless, uncurse } from '../js/mkobj.js';
import { mpickobj } from '../js/steal.js';
import { weight } from '../js/invent.js';
import { ledger_no } from '../js/dungeon.js';
import { monsterView } from '../js/extension-queries.js';
import { createMonsterAPI } from '../js/extension-actors.js';
import { ONAMES } from '../js/objects_data.js';
import { NO_MINVENT, MM_NOMSG, MM_ANGRY, GP_AVOID_MONPOS, MIGR_EXACT_XY, MON_MIGRATING } from '../js/const.js';

const record = JSON.parse(readFileSync(new URL('../phase2/example/quendor.livesnap.json', import.meta.url)));
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const draws = () => getRngLog().filter(s => /^(rn2|rnd|rn1|d)\(/.test(s));
const live = mid => game.level.monsters.find(m => m.m_id === mid);
const type = id => game.extensionHost.types.monsters.find(t => t.id === id);
const results = [];
async function check(name, body) {
    try { await body(); results.push({ name, pass: true }); }
    catch (error) { results.push({ name, pass: false, error: error.stack }); }
}
async function imported(body) {
    const original = JSON.stringify(record), { session } = await importLivesnap(record);
    try { return await body(game.extensionHost.apis.get('quendor'), session); }
    finally { await session.close(); assert.equal(JSON.stringify(record), original); }
}
const gear = [
    { id: 'dagger', quantity: 2, spe: 1, buc: 'blessed' },
    { id: 'sack', buc: 'uncursed' },
    { id: 'apple', quantity: 3, buc: 'uncursed' },
];
async function nativeCreate(spec) {
    const data = game.mons[type(spec.id).index];
    assert.equal(goodpos(64, 5, { data, wormno: 0 }, GP_AVOID_MONPOS), true);
    const mon = await makemon(data, 64, 5, NO_MINVENT | MM_NOMSG
        | (spec.peaceful === false ? MM_ANGRY : 0));
    if (spec.peaceful === true && !spec.tame) { mon.mpeaceful = 1; set_malign(mon); }
    if (spec.tame && !await tamedog(mon, null, false)) { await mongone(mon); return null; }
    for (const item of spec.inventory || []) {
        const otyp = { dagger: ONAMES.DAGGER, sack: ONAMES.SACK, apple: ONAMES.APPLE }[item.id];
        const obj = mksobj(otyp, false, false);
        obj.quan = item.quantity ?? 1;
        if (item.spe !== undefined) obj.spe = item.spe;
        if (item.buc === 'blessed') await bless(obj); else await uncurse(obj);
        obj.owt = weight(obj); await mpickobj(mon, obj);
    }
    return monsterView(mon);
}
for (const [label, spec] of [
    ['peaceful inventory', { id: 'quendor:dread_pirate', peaceful: true, inventory: gear }],
    ['angry without gear', { id: 'quendor:dread_pirate', peaceful: false }],
    ['tame before inventory', { id: 'quendor:canary', tame: true, inventory: gear }],
    ['failed human taming before inventory', { id: 'quendor:dread_pirate', tame: true, inventory: gear }],
]) await check(`create ${label} equals complete native sequence/state/RNG`, async () => {
    const outcomes = [];
    for (const native of [true, false]) outcomes.push(await imported(async (api, session) => {
        assert.equal(m_at(64, 5), null);
        const input = JSON.stringify(spec), turn = game.moves;
        const view = native ? await nativeCreate(spec) : await api.monster.create(spec, 64, 5);
        assert.equal(JSON.stringify(spec), input); assert.equal(game.moves, turn);
        if (spec.tame && spec.id.endsWith('dread_pirate')) assert.equal(view, null);
        else {
            assert.ok(view); assert.deepEqual([view.x, view.y], [64, 5]);
            assert.equal(view.peaceful, spec.peaceful !== false);
            assert.equal(view.tame, spec.tame === true);
            const mon = live(view.mid);
            assert.equal((mon.minvent || []).length, spec.inventory?.length ?? 0);
            if (spec.inventory) {
                assert.deepEqual(api.monster.inventory(view.mid).map(o => o.id), ['apple', 'sack', 'dagger']);
                assert.deepEqual(mon.minvent.map(o => o.owornmask || 0), [0, 0, 0]);
            }
        }
        return { view, parts: (await session.exportLivesnap()).game.parts, rng: contexts(), draws: draws() };
    }));
    assert.deepEqual(outcomes[1], outcomes[0]);
});
await check('creation validates every item before blocked placement and makes no partial actor', async () => imported(async (api, session) => {
    const before = (await session.exportLivesnap()).game.parts, rng = contexts();
    const sparse = new Array(1);
    for (const spec of [null, { id: 'human' }, { id: 'quendor:missing' },
        { id: 'quendor:canary', peaceful: 1 }, { id: 'quendor:canary', inventory: null },
        ...[[{ id: 'missing' }], [{ id: 'apple', quantity: 0 }], [{ id: 'dagger', spe: 128 }],
            [{ id: 'sack', buc: 'bad' }], sparse].map(inventory => ({ id: 'quendor:canary', inventory }))])
        await assert.rejects(api.monster.create(spec, 64, 6), TypeError);
    await assert.rejects(createMonsterAPI('foreign').create({ id: 'quendor:canary' }, 32, 10), TypeError);
    await assert.rejects(api.monster.create({ id: 'quendor:canary' }, 0, 10), TypeError);
    assert.deepEqual(contexts(), rng); assert.deepEqual((await session.exportLivesnap()).game.parts, before);
}));
await check('blocked creation never searches nearby and consumes no RNG or identity', async () => imported(async (api, session) => {
    const before = (await session.exportLivesnap()).game.parts, rng = contexts();
    for (const [x, y] of [[64, 6], [32, 9], [1, 0]])
        assert.equal(await api.monster.create({ id: 'quendor:canary', inventory: gear }, x, y), null);
    assert.deepEqual(contexts(), rng); assert.deepEqual((await session.exportLivesnap()).game.parts, before);
}));
await check('transfer equals native migration, keeps inventory and costs zero turns/RNG', async () => {
    const outcomes = [];
    for (const native of [true, false]) outcomes.push(await imported(async (api, session) => {
        const mon = live(40), items = mon.minvent.slice(), rng = contexts(), turn = game.moves;
        if (native) await migrate_to_level(mon, ledger_no({ dnum: 0, dlevel: 1 }), MIGR_EXACT_XY, { x: 20, y: 10 });
        else assert.equal(await api.monster.transfer(40, 'dungeon:0:1', 20, 10), true);
        assert.equal(game.level.monsters.includes(mon), false); assert.equal(m_at(64, 6), null);
        assert.equal(game.migrating_mons[0], mon); assert.ok(mon.mstate & MON_MIGRATING);
        assert.deepEqual([mon.mx, mon.my, mon.mux, mon.muy], [0, 0, 0, 1]);
        assert.deepEqual(mon.minvent, items); assert.equal(game.moves, turn); assert.deepEqual(contexts(), rng);
        assert.equal(api.monster.current(40), null); assert.deepEqual(api.monster.inventory(40), []);
        return { parts: (await session.exportLivesnap()).game.parts, rng: contexts(), draws: draws() };
    }));
    assert.deepEqual(outcomes[1], outcomes[0]);
});
await check('redirect preserves departure, flags, time, complete inventory and migration order', async () => imported(async (api) => {
    await api.monster.transfer(40, 'dungeon:0:1', 20, 10);
    await api.monster.transfer(66, 'dungeon:0:1', 21, 10);
    const mon = game.migrating_mons.find(m => m.m_id === 40), expected = structuredClone(mon);
    const order = game.migrating_mons.slice(), rng = contexts(), turn = game.moves;
    expected.mux = 0; expected.muy = 3; expected.mtrack[0].x = MIGR_EXACT_XY;
    expected.mtrack[1] = { x: 22, y: 11 };
    assert.equal(await api.monster.transfer(40, 'dungeon:0:3', 22, 11), true);
    assert.deepEqual(mon, expected); assert.deepEqual(game.migrating_mons, order);
    assert.deepEqual(contexts(), rng); assert.equal(game.moves, turn);
}));
await check('migration survives public export/import and remains redirectable', async () => {
    let saved;
    await imported(async (api, session) => {
        const bag = await api.createObject({ id: 'sack' }, 64, 6);
        const apple = await api.createObject({ id: 'apple', quantity: 3 }, 64, 6);
        await api.monster.take(40, bag.oid); await api.monster.take(40, apple.oid);
        assert.equal(await api.monster.stow(40, apple.oid, bag.oid), true);
        assert.equal(await api.monster.transfer(40, 'dungeon:0:1', 20, 10), true);
        saved = await session.exportLivesnap();
    });
    const { session } = await importLivesnap(saved);
    try {
        const api = game.extensionHost.apis.get('quendor'), rng = contexts();
        const mon = game.migrating_mons.find(m => m.m_id === 40);
        assert.ok(mon.minvent.some(o => o.cobj?.some(child => child.quan === 3)));
        assert.equal(await api.monster.transfer(40, 'colossal-cave', 32, 10), true);
        assert.deepEqual([mon.mux, mon.muy], [game.u.uz.dnum, game.u.uz.dlevel]);
        assert.deepEqual(contexts(), rng);
    } finally { await session.close(); }
});
await check('current-level transfer waits for native arrival and returns to the exact square', async () => imported(async api => {
    const mon = live(40), items = mon.minvent.slice(), rng = contexts();
    assert.equal(await api.monster.transfer(40, api.hero().place, 64, 6), true);
    assert.equal(m_at(64, 6), null); assert.deepEqual(contexts(), rng);
    await losedogs();
    assert.equal(m_at(64, 6), mon); assert.deepEqual(mon.minvent, items);
    assert.equal(game.migrating_mons.includes(mon), false);
}));
await check('transfer refuses invalid coordinates/actors and rejects unknown destinations atomically', async () => imported(async (api, session) => {
    const before = (await session.exportLivesnap()).game.parts, rng = contexts();
    for (const [x, y] of [[0, 10], [80, 10], [20, -1], [20, 21], [20.5, 10], ['20', 10]])
        assert.equal(await api.monster.transfer(40, 'dungeon:0:1', x, y), false);
    assert.equal(await api.monster.transfer(999999, 'dungeon:0:1', 20, 10), false);
    assert.equal(await createMonsterAPI('foreign').transfer(40, 'dungeon:0:1', 20, 10), false);
    for (const id of ['missing', 'dungeon:999:1', 'dungeon:0:0', 'dungeon:0:999', null])
        await assert.rejects(api.monster.transfer(40, id, 20, 10), TypeError);
    assert.deepEqual(contexts(), rng); assert.deepEqual((await session.exportLivesnap()).game.parts, before);
}));
console.log(JSON.stringify({ passed: results.filter(x => x.pass).length, total: results.length, results }, null, 2));
if (results.some(x => !x.pass)) process.exitCode = 1;
