// API controls on the actual supplied Quendor import. Setups use public native
// builders/object operations; they do not claim an ordinary Quendor playthrough.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { decodeLivesnap, encodeLivesnap } from '../js/livesnap.js';
import { createMonsterAPI } from '../js/extension-actors.js';
import { weight } from '../js/invent.js';
import { m_at } from '../js/mon.js';
import { OBJ_CONTAINED, OBJ_FLOOR, OBJ_MINVENT } from '../js/obj.js';
import { MON_DETACH, PL_PSIZ } from '../js/const.js';

const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url)));
const records = Object.fromEntries(['base', 'quendor'].map(name =>
    [name, read(`phase2/example/${name}.livesnap.json`)]));
const contract = { schema: read('phase2/state/livesnap.schema.json'),
    registry: read('phase2/state/nethack-5.0.0.json') };
const canonical = record => JSON.parse(encodeLivesnap(decodeLivesnap(record, contract), contract));
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const results = [];
async function check(name, fn) {
    try { await fn(); results.push({ name, pass: true }); }
    catch (error) { results.push({ name, pass: false, error: error.stack }); }
}
async function imported(fn, name = 'quendor') {
    const { session } = await importLivesnap(records[name]);
    try { await fn(session, game.extensionHost.apis.get('quendor')); }
    finally { await session.close(); }
}
const savedGuardian = Object.values(records.quendor.game.parts['level:72'].entities.monsters)
    .find(mon => mon.species === 'mod:quendor:stone_guardian');
const guardian = () => game.level.monsters.find(m => m.m_id === Number(savedGuardian.id.split(':')[1]));
const live = view => game.level.monsters.find(m => m.m_id === view.mid);
const state = mon => ({ turn: game.moves, rng: contexts(), hp: mon.mhp, max: mon.mhpmax,
    id: mon.m_id, form: mon.mnum, xy: [mon.mx, mon.my], inventory: mon.minvent.map(o => o.o_id) });
async function give(api, mon, spec) {
    const view = await api.createObject(spec, mon.mx, mon.my);
    assert.equal(await api.monster.take(mon.m_id, view.oid), true);
    return mon.minvent.find(o => o.o_id === view.oid);
}

await check('both unchanged supplied records re-export every canonical field with zero import RNG', async () => {
    for (const name of ['base', 'quendor']) await imported(async session => {
        const expected = canonical(records[name]);
        expected.game.manifest.generation = String(BigInt(expected.game.manifest.generation) + 1n);
        assert.deepEqual(canonical(await session.exportLivesnap()), expected);
        assert.deepEqual(getRngLog(), []);
    }, name);
});
await check('actual imported guardian inventory is copied in native chain order', async () => imported(async (_, api) => {
    const mon = guardian(), before = state(mon), views = api.monster.inventory(mon.m_id);
    assert.equal(views.length, 10);
    assert.deepEqual(views.map(v => v.oid), mon.minvent.map(o => o.o_id));
    assert.equal(views[0].id, 'extra healing');
    assert.equal('lit' in views[0], false);
    views[0].quantity = 900; views.pop();
    assert.equal(api.monster.inventory(mon.m_id).length, 10);
    assert.equal(api.monster.inventory(mon.m_id)[0].quantity, 1);
    assert.deepEqual(state(mon), before);
}));
await check('native name truncation persists through fresh import without turns or RNG', async () => {
    let saved, mid;
    await imported(async (session, api) => {
        const mon = guardian(); mid = mon.m_id;
        const before = state(mon);
        assert.equal(await api.monster.name(mid, 'N'.repeat(100)), true);
        assert.equal(api.monster.current(mid).called, 'N'.repeat(PL_PSIZ - 1));
        assert.equal(await api.monster.name(mid, ''), false);
        assert.deepEqual(state(mon), before);
        saved = await session.exportLivesnap();
    });
    const { session } = await importLivesnap(saved);
    try {
        assert.equal(game.extensionHost.apis.get('quendor').monster.current(mid).called,
            'N'.repeat(PL_PSIZ - 1));
        assert.deepEqual(getRngLog(), []);
    } finally { await session.close(); }
});
await check('missing and foreign actors refuse without changing the imported actor', async () => imported(async (_, api) => {
    const mon = guardian(), before = state(mon), foreign = createMonsterAPI('unregistered');
    for (const [scope, id] of [[api.monster, 999999], [foreign, mon.m_id]]) {
        assert.deepEqual(scope.inventory(id), []);
        assert.equal(await scope.name(id, 'wrong owner'), false);
        assert.equal(await scope.remove(id, true), false);
        assert.equal(await scope.stow(id, 1, 2), false);
    }
    assert.deepEqual(state(mon), before);
}));
await check('stow uses native containment, merges compatible stacks and updates weight', async () => imported(async (_, api) => {
    const mon = guardian(), bag = await give(api, mon, { id: 'sack' });
    const a = await give(api, mon, { id: 'apple', quantity: 2, buc: 'uncursed' });
    const before = contexts(), turn = game.moves;
    assert.equal(await api.monster.stow(mon.m_id, a.o_id, bag.o_id), true);
    assert.equal(a.where, OBJ_CONTAINED); assert.equal(a.ocontainer, bag); assert.equal(a.ocarry, null);
    assert.equal(bag.owt, weight(bag)); assert.equal(bag.where, OBJ_MINVENT);
    assert.deepEqual(contexts(), before); assert.equal(game.moves, turn);
    const b = await give(api, mon, { id: 'apple', quantity: 3, buc: 'uncursed' });
    const rng = contexts();
    assert.equal(await api.monster.stow(mon.m_id, b.o_id, bag.o_id), true);
    assert.equal(bag.cobj.length, 1); assert.equal(bag.cobj[0], a); assert.equal(a.quan, 5);
    assert.equal(bag.owt, weight(bag)); assert.deepEqual(contexts(), rng);
    assert.equal(api.monster.inventory(mon.m_id).some(v => v.oid === a.o_id || v.oid === b.o_id), false);
}));
await check('same item, noncontainers, tricks bags, holds:false and nested items refuse intact', async () => imported(async (_, api) => {
    const mon = guardian(), bag = await give(api, mon, { id: 'sack' });
    const apple = await give(api, mon, { id: 'apple' });
    const tricks = await give(api, mon, { id: 'bag of tricks' });
    const egg = await give(api, mon, { id: 'quendor:jeweled_egg' });
    for (const [a, b] of [[bag, bag], [bag, apple], [apple, tricks], [apple, egg]]) {
        const before = state(mon);
        assert.equal(await api.monster.stow(mon.m_id, a.o_id, b.o_id), false);
        assert.deepEqual(state(mon), before); assert.equal(a.where, OBJ_MINVENT);
    }
    assert.equal(await api.monster.stow(mon.m_id, apple.o_id, bag.o_id), true);
    const before = state(mon);
    assert.equal(await api.monster.stow(mon.m_id, apple.o_id, bag.o_id), false);
    assert.equal(await api.monster.stow(mon.m_id, bag.o_id, apple.o_id), false);
    assert.deepEqual(state(mon), before);
}));
await check('native worn armor cannot be stowed', async () => imported(async (_, api) => {
    const view = await api.des.monster({ id: 'quendor:dread_pirate', x: 44, y: 10, peaceful: true,
        inventory: async () => { await api.des.object({ id: 'helmet' }); await api.des.object({ id: 'sack' }); } });
    const mon = live(view), worn = mon.minvent.find(o => o.owornmask);
    const bagView = api.monster.inventory(mon.m_id).find(o => o.id === 'sack');
    const bag = mon.minvent.find(o => o.o_id === bagView.oid);
    assert.ok(worn, 'native m_dowear supplied armor'); assert.ok(bag);
    const before = state(mon);
    assert.equal(await api.monster.stow(mon.m_id, worn.o_id, bag.o_id), false);
    assert.deepEqual(state(mon), before); assert.ok(worn.owornmask);
}));
await check('remove without drop retains native zero-percent resistance draws and deferred detach', async () => imported(async (_, api) => {
    const mon = guardian(), count = mon.minvent.length, before = getRngLog().length;
    const hp = game.u.uhp, xp = game.u.uexp, turn = game.moves, purge = game.iflags.purge_monsters || 0;
    assert.equal(await api.monster.remove(mon.m_id), true);
    const calls = getRngLog().slice(before).filter(s => /^(rn2|rnd|rn1|d)\(/.test(s));
    assert.equal(calls.length, count); assert.ok(calls.every(s => /^rn2\(100\)=/.test(s)));
    assert.equal(mon.mhp, 0); assert.equal(mon.minvent.length, 0); assert.equal(m_at(mon.mx, mon.my), null);
    assert.ok(game.level.monsters.includes(mon)); assert.ok(mon.mstate & MON_DETACH);
    assert.equal(game.iflags.purge_monsters, purge + 1);
    assert.equal(api.monster.current(mon.m_id), null); assert.deepEqual(api.monster.inventory(mon.m_id), []);
    assert.equal(await api.monster.remove(mon.m_id), false);
    assert.deepEqual([game.u.uhp, game.u.uexp, game.moves], [hp, xp, turn]);
}));
await check('remove with drop places all native gear before disappearance and skips resistance checks', async () => imported(async (_, api) => {
    const mon = guardian(), items = mon.minvent.slice(), before = contexts(), turn = game.moves;
    assert.equal(await api.monster.remove(mon.m_id, true), true);
    for (const item of items) {
        assert.equal(item.where, OBJ_FLOOR); assert.equal(item.ox, mon.mx); assert.equal(item.oy, mon.my);
        assert.ok(game.level.objects.includes(item));
    }
    assert.deepEqual(contexts(), before); assert.equal(game.moves, turn); assert.equal(mon.mhp, 0);
}));
await check('protected Amulet is dropped while ordinary inventory leaves with the actor', async () => imported(async (_, api) => {
    const mon = guardian(), amulet = await give(api, mon, { id: 'Amulet of Yendor' });
    const ordinary = mon.minvent.length - 1, before = getRngLog().length;
    assert.equal(await api.monster.remove(mon.m_id), true);
    assert.equal(amulet.where, OBJ_FLOOR); assert.ok(game.level.objects.includes(amulet));
    const calls = getRngLog().slice(before).filter(s => /^(rn2|rnd|rn1|d)\(/.test(s));
    assert.equal(calls.length, ordinary); assert.ok(calls.every(s => /^rn2\(100\)=/.test(s)));
}));
console.log(JSON.stringify({ passed: results.filter(r => r.pass).length, total: results.length, results }, null, 2));
if (results.some(r => !r.pass)) process.exitCode = 1;
