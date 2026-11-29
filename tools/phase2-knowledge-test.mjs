import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeText } from '../js/livesnap_native.js';
import { projectObjectKnowledge, captureObjectKnowledge } from '../js/livesnap_knowledge.js';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { objects, obj_descr, OCLASSES, ONAMES, NUM_OBJECTS } from '../js/objects_data.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { discover_object } from '../js/o_init.js';
import { record_price_quote } from '../js/shk.js';
import { fruitadd } from '../js/options.js';
import { OBJ_DESCR, OBJ_NAME } from '../js/objnam.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const contract = { registry, schema: read('phase2/state/livesnap.schema.json') };
const examples = ['base', 'quendor'].map(name => read(`phase2/example/${name}.livesnap.json`));
const example = read('phase2/example/session.json');
const baseTables = nativeTables(registry, { objects });
const fresh = () => decodeLivesnap(examples[0], contract).global;
const blocks = g => ({ knowledge: Object.fromEntries(['objectDiscoveries', 'objectTypeKnowledge', 'extensions']
    .map(key => [key, g.knowledge[key]])), staticOverlays: g.staticOverlays });
const project = g => projectObjectKnowledge(g, baseTables, obj_descr);
async function exampleTables(wire) {
    if (!wire.config.jsModules?.length) return { tables: baseTables, descriptions: obj_descr };
    const choices = prepareModules(wire.config.jsModules), declarations = createExtensionRegistry();
    parseMods(choices, choices.map(c => c.id).join(','));
    const hooks = createModuleHooks(choices);
    const close = await loadModules(choices, (choice, namespace) => {
        const state = createModuleState(choice.id, choice.version);
        registerExtensionModule(declarations, choice, namespace,
            { state: state.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
    });
    try {
        const extensionTypes = buildExtensionTypes(declarations), nativeObjects = [...objects], descriptions = [...obj_descr];
        nativeObjects.splice(NUM_OBJECTS, 0, ...extensionTypes.objects.map(t => t.data));
        descriptions.splice(NUM_OBJECTS, 0, ...extensionTypes.objects.map(t => t.descr));
        return { tables: nativeTables(registry, { objects: nativeObjects, extensionTypes }), descriptions };
    } finally { close(); }
}
async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try { for (const key of example.segments[0].keys) await session.step(key); return await action(session); }
    finally { await session.close(); }
}

test('both external records retain all named and unnamed object slots, discoveries and fruits', async () => {
    for (const wire of examples) {
        const { global } = decodeLivesnap(wire, contract), before = structuredClone(global);
        const { tables, descriptions } = await exampleTables(wire);
        const root = projectObjectKnowledge(global, tables, descriptions);
        assert.deepEqual(captureObjectKnowledge(root, tables), blocks(global));
        for (const type of tables.entries('object')) assert.equal(root.objects[type.cIndex].oc_name_idx, type.cIndex);
        root.objects[ONAMES.DAGGER].oc_name_known ^= 1; root.ffruit.fname = 'changed';
        root.obj_descr[ONAMES.DAGGER].oc_name = 'changed';
        assert.deepEqual(global, before);
        assert.equal(descriptions[ONAMES.DAGGER].oc_name, 'dagger');
    }
});

test('shared appearance sources preserve both sides and reject contradictory phrases', async () => {
    await base(() => {
        const g = fresh(), overlays = g.staticOverlays;
        const a = overlays.objectDefinitions['scroll of identify'], b = overlays.appearanceDefinitions['scroll appearance: FOOBIE BLETCH'];
        a.descriptionSource = 'scroll appearance: FOOBIE BLETCH'; a.unidentifiedDescription = 'café label';
        b.descriptionSource = 'scroll of identify'; b.unidentifiedDescription = 'another label';
        // Other shuffled slots can refer to either source. Their rendered
        // phrases must describe that same native obj_descr entry.
        for (const [key, r] of Object.entries({ ...overlays.objectDefinitions, ...overlays.appearanceDefinitions })) {
            const source = r.descriptionSource ?? key;
            if (source === 'scroll appearance: FOOBIE BLETCH') r.unidentifiedDescription = 'café label';
            if (source === 'scroll of identify') r.unidentifiedDescription = 'another label';
        }
        const root = project(g); Object.assign(game, root);
        assert.deepEqual(captureObjectKnowledge(game, baseTables), blocks(g));
        assert.equal(OBJ_DESCR(game.objects[ONAMES.SCR_IDENTIFY]), nativeText('café label'));
        assert.equal(OBJ_NAME(game.objects[ONAMES.SLIME_MOLD]), 'fruit');
        const gem = overlays.objectDefinitions.turquoise;
        gem.descriptionSource = 'scroll appearance: FOOBIE BLETCH'; gem.unidentifiedDescription = 'conflict';
        assert.throws(() => project(g), /shared description phrases disagree/);
    });
});

test('all weapon masks and spell directions have class-specific native meanings', () => {
    const g = fresh(), defs = g.staticOverlays.objectDefinitions;
    const strikes = ['none', 'piercing', 'slashing', 'piercing and slashing', 'whacking',
        'piercing and whacking', 'slashing and whacking', 'piercing, slashing, and whacking'];
    for (const key of ['dagger', 'pick-axe', 'heavy iron ball', 'iron chain']) {
        for (const [mask, value] of strikes.entries()) {
            defs[key].directionBehavior = value;
            const root = project(g);
            assert.equal(root.objects[baseTables.index('object', key)].oc_dir, mask);
            assert.equal(captureObjectKnowledge(root, baseTables).staticOverlays.objectDefinitions[key].directionBehavior, value);
        }
    }
    for (const key of ['wand of nothing', 'spellbook of light'])
        for (const [n, value] of ['not applicable', 'non-directional', 'immediate', 'ray'].entries()) {
            defs[key].directionBehavior = value;
            assert.equal(project(g).objects[baseTables.index('object', key)].oc_dir, n);
        }
    defs['potion of healing'].directionBehavior = 'ray';
    assert.throws(() => project(g), /direction does not apply/);
});

test('discovery order follows native class slots and derived probability totals use saved weights', () => {
    const g = fresh();
    g.knowledge.objectDiscoveries = ['dagger', 'spear', 'potion of healing', 'potion of extra healing'];
    g.staticOverlays.objectDefinitions.diamond.generationProbability = 321;
    const root = project(g), weapons = root.bases[OCLASSES.WEAPON_CLASS], potions = root.bases[OCLASSES.POTION_CLASS];
    assert.deepEqual(root.disco.slice(weapons, weapons + 2), [ONAMES.DAGGER, ONAMES.SPEAR]);
    assert.deepEqual(root.disco.slice(potions, potions + 2), [ONAMES.POT_HEALING, ONAMES.POT_EXTRA_HEALING]);
    for (let c = 0; c < OCLASSES.MAXOCLASSES; c++)
        assert.equal(root.oclass_prob_totals[c], root.objects.slice(root.bases[c], root.bases[c + 1]).reduce((sum, o) => sum + o.oc_prob, 0));
    for (const order of [['potion of healing', 'dagger'], ['dagger', 'dagger'], ['generic weapon']]) {
        g.knowledge.objectDiscoveries = order;
        assert.throws(() => project(g), /discovery order cannot fit/);
    }
});

test('native price, discovery and fruit producers update the installed owners', async () => {
    await base(() => {
        const g = fresh(), root = project(g); Object.assign(game, root); game.disco = [];
        for (const type of [ONAMES.POT_HEALING, ONAMES.DAGGER, ONAMES.POT_EXTRA_HEALING]) {
            game.objects[type].oc_name_known = 0; game.objects[type].oc_encountered = 0;
            discover_object(type, false, true, false);
        }
        record_price_quote(ONAMES.POT_HEALING, 120, true); record_price_quote(ONAMES.POT_HEALING, 70, true);
        record_price_quote(ONAMES.POT_HEALING, 300, false); record_price_quote(ONAMES.POT_HEALING, 75, false);
        game.objects[ONAMES.POT_HEALING].oc_uname = nativeText('café cure');
        const currentFruit = game.context.current_fruit;
        const pear = fruitadd('pear', null), peach = fruitadd('peach', null);
        assert.equal(fruitadd('pear', null), pear);
        const out = captureObjectKnowledge(game, baseTables);
        assert.deepEqual(out.knowledge.objectDiscoveries, ['dagger', 'potion of healing', 'potion of extra healing']);
        assert.deepEqual(out.knowledge.objectTypeKnowledge['potion of healing'], { nameKnown: false, encountered: true,
            userName: 'café cure', sellPriceMinimumSeen: '75', sellPriceMaximumSeen: '300',
            buyPriceMinimumSeen: '70', buyPriceMaximumSeen: '120' });
        assert.deepEqual(out.staticOverlays.fruits.map(f => f.id), [`fruit:${peach}`, `fruit:${pear}`, 'fruit:1']);
        assert.equal(game.context.current_fruit, currentFruit, 'bones fruit allocation leaves the chosen fruit unchanged');
        assert.deepEqual(captureObjectKnowledge(project(out), baseTables), out);
    });
});

test('unseen prices, exact integer bounds and native fruit limits are handled without truncation', () => {
    const g = fresh(), root = project(g), o = root.objects[ONAMES.DAGGER];
    o.oc_buy_minseen = (1n << 64n) - 1n; o.oc_buy_maxseen = 0;
    assert.equal(captureObjectKnowledge(root, baseTables).knowledge.objectTypeKnowledge.dagger.buyPriceMinimumSeen, null);
    o.oc_buy_minseen = 0; o.oc_buy_maxseen = Number.MAX_SAFE_INTEGER;
    assert.equal(captureObjectKnowledge(root, baseTables).knowledge.objectTypeKnowledge.dagger.buyPriceMaximumSeen, '9007199254740991');
    g.knowledge.objectTypeKnowledge.dagger.buyPriceMinimumSeen = '1';
    assert.throws(() => project(g), /price bounds must both/);
    g.knowledge.objectTypeKnowledge.dagger.buyPriceMaximumSeen = '9007199254740993';
    assert.throws(() => project(g), /lose precision/);
    g.knowledge.objectTypeKnowledge.dagger.buyPriceMaximumSeen = '3';
    g.staticOverlays.fruits = [{ id: 'fruit:127', name: 'café pear' }, { id: 'fruit:2', name: 'peach' }];
    assert.deepEqual(captureObjectKnowledge(project(g), baseTables).staticOverlays.fruits, g.staticOverlays.fruits);
    g.staticOverlays.fruits[0].id = 'fruit:128'; assert.throws(() => project(g), /fruit cannot fit/);
    g.staticOverlays.fruits[0] = { id: 'fruit:127', name: 'é'.repeat(16) };
    assert.throws(() => project(g), /fruit cannot fit/);
});

test('ordinary official base state captures complete knowledge and appearances without effects', async () => {
    await base(() => {
        const before = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
        const calls = getRngLog().length, screen = game.nhDisplay.terminal.serialize();
        assert.deepEqual(captureObjectKnowledge(game, baseTables), blocks(fresh()));
        assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], before);
        assert.equal(getRngLog().length, calls); assert.equal(game.nhDisplay.terminal.serialize(), screen);
    });
});

test('object knowledge reinstalls preserve subsequent full observations and every RNG context', async () => {
    const keys = [...'.s#attributes\n \x1b', '\\', '\x1b', 'i', '\x1b']; let restores = 0;
    async function trace(restore) {
        return base(async session => {
            const out = [];
            for (const key of keys) {
                const observation = await session.step(key); out.push(observation);
                if (!restore || observation.phase !== 'command') continue;
                const captured = captureObjectKnowledge(game, baseTables);
                const root = projectObjectKnowledge(captured, nativeTables(registry, { objects: game.objects }), game.obj_descr);
                const before = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]), calls = getRngLog().length;
                const result = await session.restoreCommandBoundary(() => Object.assign(game, root));
                assert.deepEqual(result, { ...observation, rng: [], animationFrames: [] });
                assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], before);
                assert.equal(getRngLog().length, calls); restores++;
            }
            return out;
        });
    }
    assert.deepEqual(await trace(true), await trace(false)); assert.ok(restores >= 3);
    console.log(JSON.stringify({ knowledgeReinstalls: restores, pairedObservations: keys.length }));
});
