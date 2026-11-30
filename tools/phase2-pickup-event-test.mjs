// API.md:1352-1358: floor pickup observes the merged stack and picked count.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { obj_extract_self, weight } from '../js/invent.js';
import { add_to_container } from '../js/mkobj.js';
import { OBJ_CONTAINED, OBJ_INVENT } from '../js/obj.js';

const text = observation => observation.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');
const state = () => game.extensionHost.apis.get('pickups').state;
const events = () => state().get('events') || [];
const tail = () => game.extensionHost.apis.get('tail').state.get('events') || [];
function module(id, source) {
    return { id, entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id, entry: 'index.mjs', version: 1,
            name: id, description: 'Pickup controls', defaultEnabled: true }),
        'index.mjs': source,
    } };
}
function modules(options) {
    const config = { id: 'apple', held: 3, floor: 2, notify: true, ask: false, ...options };
    return [module('pickups', `
        export const content = { namespace: 'pickups', objects: [
            { id: 'pickups:token', like: 'diamond', name: 'test token' }
        ], monsters: [], artifacts: [] };
        export function install(api) {
            const config = ${JSON.stringify(config)};
            function record(label, item) {
                const rows = api.state.get('events') || [];
                rows.push({ label, item, held: api.hero().inventory.find(o => o.oid === item.oid) });
                api.state.set('events', rows);
            }
            if (config.notify) {
                api.on('pickup', async item => {
                    record('first', item);
                    item.quantity = 9999;
                    if (config.ask) api.state.set('answer', await api.yn('Keep the pickup?'));
                    return true;
                });
                api.on('pickup', item => { record('second', item); return 'used_up'; });
            }
            api.on('end_turn', async () => {
                if (api.state.get('made')) return;
                api.state.set('made', true);
                const spec = { id: config.id, buc: 'uncursed' }, hero = api.hero();
                if (config.held) api.state.set('held',
                    (await api.createObject({ ...spec, quantity: config.held })).oid);
                if (config.floor) api.state.set('floor',
                    (await api.createObject({ ...spec, quantity: config.floor }, hero.x, hero.y)).oid);
            });
        }
    `), module('tail', `export function install(api) {
        ${config.notify ? `api.on('pickup', item => {
            const rows = api.state.get('events') || [];
            rows.push(item); api.state.set('events', rows); return true;
        });` : ''}
    }`)];
}

async function launched(options, body) {
    const { session, observation } = await createSession({ seed: 42,
        datetime: '20000110090000', tzOffset: 0, jsModules: modules(options),
        nethackrc: 'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\n'
            + 'OPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none,pauper,nudist\n'
            + (options.nethackrc || '') });
    const run = { observation, trace: [observation] };
    run.keys = async keys => {
        for (const key of keys) {
            run.observation = await session.step(key);
            run.trace.push(run.observation);
        }
    };
    run.more = async () => {
        for (let i = 0; text(run.observation).includes('--More--') && i < 10; i++) await run.keys(' ');
    };
    try {
        await run.more();
        assert.equal(run.observation.phase, 'command');
        await run.keys('.'); await run.more();
        assert.equal(run.observation.phase, 'command');
        assert.equal(state().get('made'), true);
        return await body(run);
    } finally { await session.close(); }
}

test('merged pickup reports the surviving ID and picked count to every listener', async () => {
    await launched({}, async run => {
        const held = state().get('held'), floor = state().get('floor');
        await run.keys(','); await run.more();
        assert.equal(run.observation.phase, 'command');
        assert.equal(game.invent.find(o => o.o_id === held).quan, 5);
        assert.equal(game.level.objects.some(o => o.o_id === floor), false);
        assert.deepEqual(events().map(e => e.label), ['first', 'second']);
        for (const row of events()) {
            assert.equal(row.item.oid, held); assert.equal(row.item.quantity, 2);
            assert.equal(row.held.quantity, 5);
        }
        assert.deepEqual(tail(), [events()[0].item]);
    });
});

test('counted pickup reports only the portion lifted and leaves the floor remainder', async () => {
    await launched({ floor: 5 }, async run => {
        await run.keys('2,'); await run.more();
        assert.equal(run.observation.phase, 'command');
        assert.equal(game.level.objects.find(o => o.o_id === state().get('floor')).quan, 3);
        assert.equal(events()[0].item.quantity, 2);
        assert.equal(events()[0].held.quantity, 5);
    });
});

test('module objects use the same pickup event', async () => {
    await launched({ id: 'pickups:token', held: 0, floor: 1 }, async run => {
        await run.keys(','); await run.more();
        assert.equal(events()[0].item.type, 'pickups:token');
        assert.equal(events()[0].item.oid, state().get('floor'));
        assert.equal(events()[0].item.quantity, 1);
    });
});

test('an awaited listener runs after acquisition and before later listeners', async () => {
    await launched({ ask: true }, async run => {
        await run.keys(','); await run.more();
        assert.equal(run.observation.phase, 'prompt');
        assert.ok(text(run.observation).includes('Keep the pickup?'));
        assert.equal(game.invent.find(o => o.o_id === state().get('held')).quan, 5);
        assert.deepEqual(events().map(e => e.label), ['first']);
        assert.deepEqual(tail(), []);
        await run.keys('y'); await run.more();
        assert.equal(run.observation.phase, 'command');
        assert.equal(state().get('answer'), 'y');
        assert.deepEqual(events().map(e => e.label), ['first', 'second']);
        assert.equal(tail().length, 1);
    });
});

test('observation callbacks preserve complete native output and RNG', async () => {
    const traces = [];
    for (const notify of [false, true]) traces.push(await launched({ notify }, async run => {
        await run.keys(','); await run.more();
        return run.trace;
    }));
    assert.deepEqual(traces[1], traces[0]);
});

test('empty floor pickup emits nothing', async () => {
    await launched({ held: 0, floor: 0 }, async run => {
        await run.keys(','); await run.more();
        assert.deepEqual(events(), []); assert.deepEqual(tail(), []);
    });
});

test('constructed container extraction uses its own native path without a pickup event', async () => {
    await launched({ held: 0, floor: 0,
        nethackrc: 'OPTIONS=menustyle:partial,!lootabc\n' }, async run => {
        const api = game.extensionHost.apis.get('pickups'), hero = api.hero();
        const boxView = await api.createObject({ id: 'large box' }, hero.x, hero.y);
        const itemView = await api.createObject({ id: 'apple', quantity: 2 }, hero.x, hero.y);
        const box = game.level.objects.find(o => o.o_id === boxView.oid);
        const item = game.level.objects.find(o => o.o_id === itemView.oid);
        await obj_extract_self(item); await add_to_container(box, item);
        box.owt = weight(box); assert.equal(item.where, OBJ_CONTAINED);
        await run.keys('#loot\n'); await run.more();
        assert.ok(text(run.observation).includes('take something out'));
        await run.keys('o');
        assert.ok(text(run.observation).includes('Take out what?'));
        await run.keys('a\n'); await run.more();
        assert.equal(run.observation.phase, 'command');
        assert.equal(item.where, OBJ_INVENT);
        assert.deepEqual(events(), []); assert.deepEqual(tail(), []);
    });
});
