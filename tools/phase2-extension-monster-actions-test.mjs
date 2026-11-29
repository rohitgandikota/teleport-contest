// Native extension actions and unchanged ordinary controls from the reviewed packet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const root = new URL('../', import.meta.url);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? `${v}n` : v);
const hash = value => sha(json(value));
const data = JSON.parse(fs.readFileSync(new URL('tools/phase2/extension-monster-actions-inputs.json', root)));
const { inputs, moduleSource } = data;
const module = { id: 'actions', entry: 'index.mjs', files: {
    'module.json': JSON.stringify({ id: 'actions', version: 1, name: 'Actions',
        description: 'Native action controls', defaultEnabled: true, entry: 'index.mjs' }),
    'index.mjs': moduleSource,
} };
await import(new URL('js/jsmain.js', root));
const state = await import(new URL('js/gstate.js', root));
const { setup, seed, clearMessages, messages } = await import(new URL('tools/half-damage-intrinsic-setup.mjs', root));
const { prepareModules } = await import(new URL('js/extensions.js', root));
const { installGameExtensions } = await import(new URL('js/extension-host.js', root));
const { createMonsterAPI } = await import(new URL('js/extension-actors.js', root));
const { reset_mons } = await import(new URL('js/role.js', root));
const { reset_mvitals, makemon, set_malign } = await import(new URL('js/makemon.js', root));
const { init_objects } = await import(new URL('js/o_init.js', root));
const { getRngLog } = await import(new URL('js/rng.js', root));
const { set_mon_data } = await import(new URL('js/mondata.js', root));
const { mcalcdistress, set_ustuck } = await import(new URL('js/mon.js', root));
const { mksobj, place_object, add_to_container, container_weight, curse } = await import(new URL('js/mkobj.js', root));
const { addinv, weight } = await import(new URL('js/invent.js', root));
const { mpickobj } = await import(new URL('js/steal.js', root));
const { setuwep } = await import(new URL('js/wield.js', root));
const { setworn } = await import(new URL('js/worn.js', root));
const { peek_timer, FIG_TRANSFORM } = await import(new URL('js/timeout.js', root));
const { OBJ_INVENT, OBJ_FLOOR, OBJ_MINVENT, OBJ_BURIED, OBJ_MIGRATING } = await import(new URL('js/obj.js', root));
const { ONAMES } = await import(new URL('js/objects_data.js', root));
const { PMNAMES } = await import(new URL('js/monst_data.js', root));
const { NO_MINVENT, MM_NOMSG, W_QUIVER } = await import(new URL('js/const.js', root));
const { createEngineSession } = await import(new URL('js/phase2_session.js', root));

const rows = [], ordinary = [], gaps = [];
let api, run;
const g = () => state.game;
const rng = () => structuredClone({ core: g().coreCtx, display: g().dispCtx, lua: g().luaCtx });
const unchanged = () => ({ rng: rng(), log: getRngLog().slice(), messages: messages(),
    moves: g().moves, frames: structuredClone(run._pendingAnimFrames),
    align: structuredClone(g().u.ualign), luck: g().u.uluck });
const noChange = before => assert.deepEqual(unchanged(), before);
const type = id => g().extensionHost.types.monsters.find(t => t.id === id);
async function fresh() {
    run = await setup('Wizard', 'OPTIONS=!bones\n');
    g().extensionChoices = prepareModules([module]);
    await installGameExtensions();
    reset_mons(); init_objects(); reset_mvitals();
    api = g().extensionHost.apis.get('actions').monster;
    seed(17); clearMessages();
}
async function actor(id = 'actions:courier', x = 33, y = 10) {
    const index = typeof id === 'number' ? id : type(id).index;
    const mon = await makemon(g().mons[index], x, y, NO_MINVENT | MM_NOMSG);
    assert.ok(mon && mon.mhp > 0);
    return mon;
}
function object(otyp, quantity = 1) {
    const obj = mksobj(otyp, false, false);
    obj.quan = quantity; obj.owt = weight(obj);
    return obj;
}
async function check(name, body, gap = false) {
    try { await fresh(); const details = await body(); rows.push({ name, pass: true, ...details }); }
    catch (error) { rows.push({ name, pass: false, error: error.stack }); }
    if (gap) gaps.push(rows.at(-1));
}

await check('existing current ownership and independent view remain native', async () => {
    const mon = await actor(); const before = unchanged();
    assert.equal(api.current(mon.m_id).hp, mon.mhp);
    assert.equal(createMonsterAPI('other').current(mon.m_id), null);
    const view = api.current(mon.m_id); view.hp = -1;
    assert.ok(mon.mhp > 0); noChange(before);
});
await check('flee one becomes two, clears track, and native distress expires it', async () => {
    const mon = await actor(); mon.mflee = 0; mon.mfleetim = 0;
    mon.mtrack = [{ x: 32, y: 10 }, { x: 31, y: 10 }];
    const before = unchanged();
    assert.equal(await api.flee(mon.m_id, 1), true);
    assert.equal(mon.mflee, 1); assert.equal(mon.mfleetim, 2); assert.deepEqual(mon.mtrack, []);
    noChange(before);
    await mcalcdistress(); assert.equal(mon.mfleetim, 1); assert.equal(mon.mflee, 1);
    await mcalcdistress(); assert.equal(mon.mfleetim, 0); assert.equal(mon.mflee, 0);
    assert.deepEqual(rng(), before.rng);
});
for (const [flee, time, request, expected] of [[0, 0, 127, 127], [0, 120, 10, 127],
    [1, 6, 20, 6], [1, 0, 20, 0]])
await check(`flee native first flag ${flee}/${time}/${request}`, async () => {
    const mon = await actor(); mon.mflee = flee; mon.mfleetim = time; mon.mtrack = [{ x: 32, y: 10 }];
    const before = unchanged(); assert.equal(await api.flee(mon.m_id, request), true);
    assert.equal(mon.mflee, 1); assert.equal(mon.mfleetim, expected); assert.deepEqual(mon.mtrack, []);
    noChange(before);
});
await check('invalid flight duration rejects atomically', async () => {
    const mon = await actor(); const saved = structuredClone(mon), before = unchanged();
    for (const n of [0, -1, 128, 1.5, '8', null, undefined, NaN])
        await assert.rejects(api.flee(mon.m_id, n), TypeError);
    assert.deepEqual(mon, saved); noChange(before);
});
await check('three methods reject missing, dead, foreign and changed-current-type actors', async () => {
    const owned = await actor(), native = await actor(PMNAMES.PM_GNOME, 34, 10);
    const obj = await addinv(object(ONAMES.APPLE));
    for (const [target, method] of [[native.m_id, api], [owned.m_id, createMonsterAPI('other')],
        [9999999, api], [String(owned.m_id), api]]) {
        const before = unchanged(), saved = structuredClone(owned);
        assert.equal(await method.flee(target, 8), false);
        assert.equal(await method.anger(target), false);
        assert.equal(await method.take(target, obj.o_id), false);
        assert.deepEqual(owned, saved); assert.ok(g().invent.includes(obj)); noChange(before);
    }
    set_mon_data(owned, g().mons[PMNAMES.PM_GNOME]);
    assert.equal(api.current(owned.m_id), null);
    assert.equal(await api.flee(owned.m_id, 8), false);
    assert.equal(await api.anger(owned.m_id), false);
    assert.equal(await api.take(owned.m_id, obj.o_id), false);
    const dead = await actor('actions:courier', 35, 10); dead.mhp = 0;
    assert.equal(await api.flee(dead.m_id, 8), false);
    assert.equal(await api.anger(dead.m_id), false);
    assert.equal(await api.take(dead.m_id, obj.o_id), false);
});
await check('only current-level actors are reachable', async () => {
    const mon = await actor(), obj = await addinv(object(ONAMES.APPLE));
    // Constructed inactive/migrating membership, without pretending an ordinary trip.
    g().level.monsters.splice(g().level.monsters.indexOf(mon), 1);
    g().migrating_mons = [mon];
    const before = unchanged(), saved = structuredClone(mon);
    assert.equal(await api.flee(mon.m_id, 8), false);
    assert.equal(await api.anger(mon.m_id), false);
    assert.equal(await api.take(mon.m_id, obj.o_id), false);
    assert.deepEqual(mon, saved); noChange(before);
});
await check('anger changes only attitude and native malign, without hero penalties', async () => {
    const mon = await actor(); mon.mpeaceful = 1; mon.mtame = 0; set_malign(mon);
    assert.equal(mon.malign, -9);
    const saved = structuredClone(mon), before = unchanged();
    assert.equal(await api.anger(mon.m_id), true);
    saved.mpeaceful = 0; saved.malign = 3;
    assert.deepEqual(mon, saved); noChange(before);
    assert.equal(await api.anger(mon.m_id), false); assert.deepEqual(mon, saved); noChange(before);
});
await check('anger refuses a tame peaceful actor unchanged', async () => {
    const mon = await actor(); mon.mpeaceful = 1; mon.mtame = 10; set_malign(mon);
    const saved = structuredClone(mon), before = unchanged();
    assert.equal(await api.anger(mon.m_id), false); assert.deepEqual(mon, saved); noChange(before);
});
await check('take whole hero stack clears pickup flag and retains native pack identity', async () => {
    const mon = await actor(), obj = await addinv(object(ONAMES.APPLE, 3));
    obj.pickup_prev = 1; const before = unchanged();
    assert.equal(await api.take(mon.m_id, obj.o_id), true);
    assert.equal(obj.where, OBJ_MINVENT); assert.equal(obj.ocarry, mon); assert.equal(obj.pickup_prev, 0);
    assert.equal(obj.quan, 3); assert.ok(!g().invent.includes(obj)); assert.equal(mon.minvent[0], obj);
    noChange(before);
});
await check('take distant floor object preserves pile links and untaken item', async () => {
    const mon = await actor(), first = object(ONAMES.APPLE), second = object(ONAMES.DAGGER);
    await place_object(first, 35, 11); await place_object(second, 35, 11);
    const before = unchanged();
    assert.equal(await api.take(mon.m_id, first.o_id), true);
    assert.deepEqual(g().level.objectsAt(35, 11), [second]);
    assert.equal(second.nexthere, null); assert.equal(first.nexthere, null);
    assert.equal(first.ocarry, mon); assert.ok(!g().level.objects.includes(first)); noChange(before);
});
for (const carried of [true, false])
await check(`take deeply contained object with ${carried ? 'carried' : 'floor'} root`, async () => {
    const mon = await actor(), box = object(ONAMES.LARGE_BOX), bag = object(ONAMES.SACK);
    const inner = object(ONAMES.SACK), item = object(ONAMES.APPLE, 4);
    await add_to_container(inner, item); await add_to_container(bag, inner); await add_to_container(box, bag);
    container_weight(inner); box.olocked = 1;
    if (carried) await addinv(box); else await place_object(box, 35, 11);
    const before = unchanged(), masses = [box.owt, bag.owt, inner.owt], mass = item.owt;
    assert.equal(await api.take(mon.m_id, item.o_id), true);
    assert.deepEqual(inner.cobj, []); assert.equal(item.ocontainer, null); assert.equal(item.ocarry, mon);
    assert.deepEqual([box.owt, bag.owt, inner.owt], masses.map(n => n - mass));
    assert.equal(box.olocked, 1); assert.equal(box.where, carried ? OBJ_INVENT : OBJ_FLOOR);
    assert.equal(bag.ocontainer, box); assert.equal(inner.ocontainer, bag); noChange(before);
});
await check('take merges compatible stacks while returning success', async () => {
    const mon = await actor(); mon.mtame = 1;
    const held = object(ONAMES.DAGGER, 2), floor = object(ONAMES.DAGGER, 3);
    held.dknown = floor.dknown = 0; held.known = floor.known = 0;
    held.bknown = floor.bknown = 0; held.rknown = floor.rknown = 0;
    await mpickobj(mon, held); await place_object(floor, 35, 11);
    const before = unchanged(); assert.equal(await api.take(mon.m_id, floor.o_id), true);
    assert.deepEqual(mon.minvent, [held]); assert.equal(held.quan, 5); assert.equal(held.owt, weight(held));
    assert.ok(!g().level.objects.includes(floor)); noChange(before);
});
await check('wielded and quivered objects are refused using actual slot owners', async () => {
    const mon = await actor(), weapon = await addinv(object(ONAMES.DAGGER));
    const arrows = await addinv(object(ONAMES.ARROW, 3));
    await setuwep(weapon); await setworn(arrows, W_QUIVER);
    assert.ok(weapon.owornmask && arrows.owornmask);
    const before = unchanged(), inventory = g().invent.slice();
    for (const obj of [weapon, arrows]) assert.equal(await api.take(mon.m_id, obj.o_id), false);
    assert.deepEqual(g().invent, inventory); assert.equal(g().u.uwep, weapon); assert.equal(g().u.uquiver, arrows);
    assert.deepEqual(mon.minvent ?? [], []); noChange(before);
});
await check('take refuses monster packs, their contents, free, buried, migrating and gone objects', async () => {
    const mon = await actor(), other = await actor('actions:courier', 35, 10);
    const box = object(ONAMES.LARGE_BOX), child = object(ONAMES.APPLE);
    await add_to_container(box, child); await mpickobj(other, box);
    const free = object(ONAMES.DAGGER), buried = object(ONAMES.DAGGER), migrating = object(ONAMES.DAGGER);
    buried.where = OBJ_BURIED; (g().level.buriedobjs ||= []).unshift(buried);
    migrating.where = OBJ_MIGRATING; g().migrating_objs = [migrating];
    const before = unchanged();
    for (const oid of [box.o_id, child.o_id, free.o_id, buried.o_id, migrating.o_id, 9999999, null])
        assert.equal(await api.take(mon.m_id, oid), false);
    assert.equal(box.ocarry, other); assert.equal(child.ocontainer, box);
    assert.ok(g().level.buriedobjs.includes(buried)); assert.deepEqual(g().migrating_objs, [migrating]);
    noChange(before);
});
await check('current vrock-derived declared type does not enter native vrock cloud arm', async () => {
    const mon = await actor('actions:vrock'); mon.mspec_used = 0;
    const before = unchanged(); assert.equal(await api.flee(mon.m_id, 8), true);
    assert.equal(mon.mfleetim, 8); assert.equal(mon.mspec_used, 0); noChange(before);
});
await check('native contract exception: fleeing holder releases hero and draws rnd(2)', async () => {
    const mon = await actor('actions:holder'); mon.mspec_used = 0; set_ustuck(mon);
    clearMessages(); const index = getRngLog().length;
    assert.equal(await api.flee(mon.m_id, 8), true);
    const calls = getRngLog().slice(index);
    assert.equal(g().u.ustuck, null); assert.equal(mon.mfleetim, 8);
    assert.equal(calls.length, 1); assert.match(calls[0], /^rnd\(2\)=[12]$/);
    assert.match(messages(), /You get released!/);
    return { contractGap: 'Zero-RNG summary versus explicit monflee/unstuck call', calls };
}, true);
await check('native contract exception: take restarts a cursed figurine timer', async () => {
    const mon = await actor(), fig = object(ONAMES.FIGURINE);
    fig.corpsenm = PMNAMES.PM_SEWER_RAT; await curse(fig); await addinv(fig);
    assert.equal(fig.timed, 1); const oldTid = g().timer_base.find(t => t.arg === fig).tid;
    const index = getRngLog().length; clearMessages();
    assert.equal(await api.take(mon.m_id, fig.o_id), true);
    const calls = getRngLog().slice(index);
    assert.equal(calls.length, 1); assert.match(calls[0], /^rnd\(9000\)=\d+$/);
    const delay = Number(calls[0].split('=')[1]) + 200;
    assert.equal(peek_timer(FIG_TRANSFORM, fig), g().moves + delay);
    assert.equal(fig.timed, 1); assert.equal(fig.ocarry, mon);
    assert.ok(g().timer_base.find(t => t.arg === fig).tid > oldTid);
    assert.equal(messages(), '');
    return { contractGap: 'Zero-RNG summary versus native carry_obj_effects timer', calls };
}, true);

for (const input of inputs.ordinary) {
    const { name, keys, withModule, expectAction, ...config } = input;
    let session;
    try {
        const start = await createEngineSession(withModule ? { ...config, jsModules: [module] } : config);
        session = start.session;
        const observations = [start.observation];
        for (const key of keys) observations.push(await session.step(key));
        const s = g().extensionHost?.states.get('actions')?.snapshot() ?? null;
        if (expectAction) {
            assert.equal(s.producer.carried, true); assert.equal(s.producer.mon.type, 'actions:courier');
            assert.deepEqual(s.results, [true, true, true]);
            const mon = g().level.monsters.find(m => m.m_id === s.producer.mon.mid);
            assert.equal(mon.mpeaceful, 0); assert.equal(mon.mflee, 1); assert.equal(mon.mfleetim, 8);
            assert.ok(mon.minvent.some(o => o.o_id === s.producer.obj.oid));
            assert.ok(!g().invent.some(o => o.o_id === s.producer.obj.oid));
            assert.equal(g().moves, s.producer.turn);
        } else if (withModule) assert.equal(s?.done, undefined);
        const row = { name, pass: true, observations: observations.length,
            wholeSha256: hash(observations), state: s,
            streams: { screen: hash(observations.map(o => o.screen.cells)),
                cursor: hash(observations.map(o => o.screen.cursor)),
                rng: hash(observations.map(o => o.rng.flat())),
                slices: hash(observations.map(o => [o.phase, o.turn, o.rng.length])),
                frames: hash(observations.map(o => o.animationFrames)) } };
        ordinary.push(row);
    } catch (error) { ordinary.push({ name, pass: false, error: error.stack }); }
    finally { await session?.close(); }
}

for (const i of inputs.negativeIndexes) assert.deepEqual(ordinary[i], data.baselineOrdinary[i]);
const passed = rows.every(r => r.pass) && ordinary.every(r => r.pass);
console.log(JSON.stringify({ passed, focused: rows.filter(r => r.pass).length, total: rows.length,
    ordinary, nativeContractExceptions: gaps, failures: rows.filter(r => !r.pass) }));
if (!passed) process.exitCode = 1;
