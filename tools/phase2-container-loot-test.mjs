// API.md:1331-1345. Native container actions with real module listeners.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from '../js/gstate.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { mksobj, place_object, add_to_container } from '../js/mkobj.js';
import { objectView } from '../js/extension-objects.js';
import { use_container, tipcontainer, tipcontainer_checks } from '../js/pickup.js';
import { pushKeys } from '../js/input.js';
import { ONAMES } from '../js/objects_data.js';
import { ECMD_OK, ECMD_TIME, OBJ_FLOOR } from '../js/const.js';
import { setup, seed, x, y } from './half-damage-intrinsic-setup.mjs';

const module = { id: 'loottest', entry: 'index.mjs', files: {
    'module.json': JSON.stringify({ id: 'loottest', version: 1, name: 'Loot test',
        description: '', entry: 'index.mjs', defaultEnabled: true }),
    'index.mjs': `export const content = { namespace: 'loottest',
        objects: [{ id: 'loottest:box', like: 'large box', name: 'test box' }],
        monsters: [], artifacts: [] };
    export function install(api) {
        api.on('object_used', event => {
            api.state.set('events', [...(api.state.get('events') || []), event]);
            event.oid = -1;
            return true;
        });
        api.on('object_used', event => api.state.set('last', event));
    }`,
} };
async function fresh(native = false) {
    await setup();
    game.extensionChoices = prepareModules([module]);
    const host = await installGameExtensions(); init_objects();
    const type = native ? ONAMES.LARGE_BOX : host.types.objects[0].index;
    const box = mksobj(type, false, false); box.lknown = 1; box.olocked = box.otrapped = 0;
    await place_object(box, x, y);
    const state = host.apis.get('loottest').state;
    return { box, state };
}
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
function notified(state, expected) {
    assert.deepEqual(state.get('events'), [expected]);
    assert.deepEqual(state.get('last'), expected); // true did not stop later listeners
}

for (const known of [false, true]) test(`inspection notifies once after cancellation, known=${known}`, async () => {
    const { box, state } = await fresh();
    await add_to_container(box, mksobj(ONAMES.DAGGER, false, false));
    box.cknown = +known;
    const expected = { ...objectView(box), how: 'loot' };
    seed(); const rng = contexts(), turn = game.moves;
    pushKeys(': \x1b');
    assert.equal(await use_container({ o: box }, false, false), known ? ECMD_OK : ECMD_TIME);
    assert.equal(box.cknown, 1); assert.equal(box.cobj.length, 1);
    notified(state, expected);
    assert.deepEqual(contexts(), rng); assert.equal(game.moves, turn);
});

test('canceling without inspection and native-container inspection emit no event', async () => {
    for (const native of [false, true]) {
        const { box, state } = await fresh(native);
        await add_to_container(box, mksobj(ONAMES.DAGGER, false, false));
        box.cknown = 0;
        pushKeys(native ? ': \x1b' : '\x1b');
        assert.equal(await use_container({ o: box }, false, false), native ? ECMD_TIME : ECMD_OK);
        assert.equal(state.get('events'), undefined);
        assert.equal(box.cknown, +native);
    }
});

test('tipping an empty module box notifies after knowledge is set and preserves refusal', async () => {
    const { box, state } = await fresh(); box.cknown = 0;
    seed(); const rng = contexts(), turn = game.moves;
    assert.equal(await tipcontainer_checks(box, null, false), 4); // TIPCHECK_EMPTY
    assert.equal(box.cknown, 1);
    notified(state, { ...objectView(box), how: 'loot' });
    assert.deepEqual(contexts(), rng); assert.equal(game.moves, turn);
});

test('allowed empty destination and locked module box do not notify', async () => {
    const { box, state } = await fresh();
    assert.equal(await tipcontainer_checks(box, null, true), 0); // TIPCHECK_OK
    box.olocked = 1;
    assert.equal(await tipcontainer_checks(box, null, false), 1); // TIPCHECK_LOCKED
    assert.equal(state.get('events'), undefined);
});

test('tipping contents notifies once after ordinary floor placement', async () => {
    const { box, state } = await fresh();
    const dagger = mksobj(ONAMES.DAGGER, false, false);
    await add_to_container(box, dagger);
    seed(); const rng = contexts(), turn = game.moves;
    await tipcontainer(box);
    assert.equal(box.cobj.length, 0); assert.equal(box.cknown, 1);
    assert.equal(dagger.where, OBJ_FLOOR); assert.ok(game.level.objectsAt(x, y).includes(dagger));
    notified(state, { ...objectView(box), how: 'loot' });
    assert.deepEqual(contexts(), rng); assert.equal(game.moves, turn);
});
