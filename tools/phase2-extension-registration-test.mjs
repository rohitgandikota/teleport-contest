import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../js/jsmain.js';
import { resetGame, game } from '../js/gstate.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { objects, obj_descr, NUM_OBJECTS, ONAMES } from '../js/objects_data.js';
import { mons, NUMMONS, MFLAGS, ATTKS } from '../js/monst_data.js';
import { artifact_names, artifact_records } from '../js/artilist_data.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const enums = JSON.parse(fs.readFileSync(new URL('./phase2-extension-enums.json', import.meta.url)));
let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({ name, error: error.message }); }
}
const choice = { id: 'sample', version: 1 };
const minimalDefinition = () => ({ id: 'example', nativeRole: 'sokoban', displayName: 'Example',
    direction: 'up', levels: [{ id: 'first-level', completionState: 'first_complete', build() {} }] });
function register(namespace, picked = choice) {
    const registry = createExtensionRegistry();
    registerExtensionModule(registry, picked, { install() {}, ...namespace }, {});
    return registry;
}
function types(kind, spec) {
    const content = { namespace: 'sample', objects: [], monsters: [], artifacts: [], [kind]: [spec] };
    if (kind === 'artifacts') content.objects = [{ id: 'sample:box', like: 'large box' }];
    return buildExtensionTypes(register({ content }));
}
resetGame(); initRng(17); enableRngLog();
const rngBefore = structuredClone(game.coreCtx);
const nativeBefore = JSON.stringify({ objects, obj_descr, mons, artifact_names, artifact_records });

await check('complete install declaration ordering', () => {
    const registry = createExtensionRegistry(), order = [];
    const namespace = {
        get content() { order.push('content'); return { namespace: 'sample', objects: [], monsters: [] }; },
        get definition() { order.push('definition'); return minimalDefinition(); },
        get levels() { order.push('levels'); return { oracle() {} }; },
        install(api) {
            order.push('install');
            assert.equal(registry.definitions.length, 1);
            assert.equal(registry.levels.size, 1);
            assert.equal(registry.notices.length, 0);
            assert.equal(api.token, 3);
        },
        get notices() { order.push('notices'); return [{ title: 'License', text: 'Text\n' }]; },
    };
    registerExtensionModule(registry, choice, namespace, { token: 3 });
    assert.ok(order.indexOf('content') < order.indexOf('definition'));
    assert.ok(order.indexOf('definition') < order.indexOf('levels'));
    assert.ok(order.indexOf('levels') < order.indexOf('install'));
    assert.ok(order.indexOf('install') < order.indexOf('notices'));
    assert.deepEqual(registry.modules, [{ id: 'sample', version: 1, namespace: 'sample' }]);
    assert.equal(registry.notices[0].text, 'Text\n');
});
await check('module without content retains explicit null namespace', () =>
    assert.deepEqual(register({}).modules, [{ id: 'sample', version: 1, namespace: null }]));
await check('identical type is shared; different text rejects second owner', () => {
    const content = { namespace: 'sample', objects: [{ id: 'sample:box', like: 'large box' }], monsters: [] };
    const registry = register({ content });
    registerExtensionModule(registry, { id: 'second', version: 1 }, { content, install() {} }, {});
    assert.equal(registry.objects.length, 1);
    assert.deepEqual(registry.objects[0].owners, ['sample', 'second']);
    assert.throws(() => registerExtensionModule(registry, { id: 'third', version: 1 }, {
        content: { ...content, objects: [{ ...content.objects[0], cost: 1 }] }, install() {},
    }, {}), /conflicting type/);
});
await check('template validation follows every synchronous install', () => {
    let installed = false;
    const registry = register({ content: { namespace: 'sample', objects: [{ id: 'sample:bad', like: 'no such type' }], monsters: [] },
        install() { installed = true; } });
    assert.equal(installed, true);
    assert.throws(() => buildExtensionTypes(registry), /native object/);
});
await check('async install is refused', () => assert.throws(() => register({ async install() {} }), /synchronous/));

for (const [label, change] of [
    ['missing id', d => { delete d.id; }], ['short id', d => { d.id = 'a'; }],
    ['missing display', d => { delete d.displayName; }], ['empty display', d => { d.displayName = ''; }],
    ['extra definition', d => { d.unknown = 1; }], ['other branch', d => { d.nativeRole = 'mines'; }],
    ['downward branch', d => { d.direction = 'down'; }], ['empty levels', d => { d.levels = []; }],
    ['six levels', d => { d.levels = Array.from({ length: 6 }, (_, i) => ({ ...d.levels[0], id: `level${i}` })); }],
    ['missing level id', d => { delete d.levels[0].id; }], ['missing completion key', d => { delete d.levels[0].completionState; }],
    ['extra level field', d => { d.levels[0].x = 1; }], ['nonfunction builder', d => { d.levels[0].build = 1; }],
    ['invalid optional state', d => { d.levels[0].floatState = null; }],
    ['duplicate level', d => { d.levels.push({ ...d.levels[0] }); }],
    ['native oracle collision', d => { d.levels[0].id = 'oracle'; }],
    ['native variant collision', d => { d.levels[0].id = 'medusa-1'; }],
    ['duplicate completion', d => { d.levels.push({ ...d.levels[0], id: 'second-level' }); }],
    ['water outside map', d => { d.levels[0].waterNames = [{ name: 'river', area: [0, 0, 80, 20] }]; }],
    ['uppercase water', d => { d.levels[0].waterNames = [{ name: 'River' }]; }],
    ['empty water', d => { d.levels[0].waterNames = []; }],
    ['missing conduct state', d => { d.conducts = [{ text: 'honest' }]; }],
    ['duplicate conduct key', d => { d.conducts = [{ state: 'first_complete', text: 'honest' }]; }],
]) await check(`definition rejects ${label}`, () => {
    const definition = minimalDefinition(); change(definition);
    assert.throws(() => register({ definition }), TypeError);
});
for (const levels of [{ bad: 0 }, { '../wrong': () => {} }, { ['a'.repeat(32)]: () => {} }])
    await check('invalid native level builder', () => assert.throws(() => register({ levels }), TypeError));
for (const notice of [{ title: '', text: 'text' }, { title: 'Good', text: 'x'.repeat(80) },
                      { title: 'Good', text: '\t' }, { title: 'Good', text: 'é' }])
    await check('invalid notice', () => assert.throws(() => register({ notices: [notice] }), TypeError));

await check('object native copy and new identity', () => {
    const item = types('objects', { id: 'sample:new_box', like: 'large box', weight: 0,
        cost: 30000, material: 'gold', holds: false, fixed: 'Fixed.', invokable: true }).objects[0];
    assert.equal(item.index, NUM_OBJECTS); assert.equal(item.like, ONAMES.LARGE_BOX);
    assert.equal(item.key, 'mod:sample:new_box'); assert.equal(item.descr.oc_name, 'new box');
    assert.equal(item.descr.oc_descr, null); assert.equal(item.data.oc_uname, null);
    assert.equal(item.data.oc_name_idx, NUM_OBJECTS); assert.equal(item.data.oc_descr_idx, NUM_OBJECTS);
    assert.equal(item.data.oc_weight, 0); assert.equal(item.data.oc_cost, 30000);
    assert.equal(item.data.oc_material, 15); assert.equal(item.holds, false);
    assert.equal(item.invokable, true); assert.equal(item.fixed, 'Fixed.');
    assert.equal(item.data.oc_name_known, 1); assert.equal(item.data.oc_encountered, 1);
    assert.equal(item.data.oc_prob, 0); assert.equal(item.data.oc_unique, 0);
    for (const key of ['oc_subtyp', 'oc_uses_known', 'oc_delay', 'oc_nutrition', 'oc_color'])
        assert.equal(item.data[key], objects[ONAMES.LARGE_BOX][key]);
});
await check('wand copy is always NODIR', () => {
    const item = types('objects', { id: 'sample:wand', like: 'wand of striking' }).objects[0];
    assert.equal(item.data.oc_dir, 1);
    assert.equal(item.data.oc_oprop, objects[ONAMES.WAN_STRIKING].oc_oprop);
});
for (const [material, expected] of Object.entries(enums.materials)) await check(`material ${material}`, () =>
    assert.equal(types('objects', { id: 'sample:box', like: 'large box', material }).objects[0].data.oc_material, expected.value));
for (const like of ['spellbook of force bolt', 'gold piece', 'heavy iron ball', 'iron chain', 'blinding venom', 'sample:box'])
    await check(`forbidden object template ${like}`, () => assert.throws(() => types('objects', { id: 'sample:bad', like }), TypeError));
for (const [like, index] of [['pair of speed boots', ONAMES.SPEED_BOOTS],
    ['set of gray dragon scales', ONAMES.GRAY_DRAGON_SCALES], ['flint stone', ONAMES.FLINT],
    ['jade stone', ONAMES.JADE], ['ruby', ONAMES.RUBY], ['novel', ONAMES.SPE_NOVEL]])
    await check(`native qualified template ${like}`, () =>
        assert.equal(types('objects', { id: 'sample:new_type', like }).objects[0].like, index));
await check('non-string object template is never a null generic slot', () =>
    assert.throws(() => types('objects', { id: 'sample:new_type', like: null }), TypeError));
await check('native unique spellbook name still rejects its class', () =>
    assert.throws(() => types('objects', { id: 'sample:new_type', like: 'Book of the Dead' }), /forbidden/));
for (const [key, value] of [['weight', -1], ['weight', 30001], ['cost', 30001], ['cost', 0.5],
    ['material', 'wood'], ['holds', 0], ['invokable', 1], ['fixed', ''], ['fixed', 'x'.repeat(81)],
    ['name', 'bad:name'], ['name', 'x'.repeat(41)], ['unknown', 1]])
    await check(`object rejects ${key}=${String(value).slice(0, 20)}`, () => assert.throws(() =>
        types('objects', { id: 'sample:box', like: 'large box', [key]: value }), TypeError));
await check('holds rejects non-box prototype', () => assert.throws(() =>
    types('objects', { id: 'sample:bag', like: 'sack', holds: false }), /holds/));

await check('monster native flags, attacks, gender and new index', () => {
    const item = types('monsters', { id: 'sample:gremlin_copy', like: 'gremlin' }).monsters[0];
    const proto = mons[item.like];
    assert.equal(item.index, NUMMONS); assert.equal(item.data.pmidx, NUMMONS);
    assert.deepEqual(item.data.pmnames, [null, null, 'gremlin copy']);
    assert.deepEqual(item.data.mattk, proto.mattk); assert.notStrictEqual(item.data.mattk, proto.mattk);
    assert.equal(item.data.geno, (proto.geno & ~MFLAGS.G_GENO) | MFLAGS.G_NOGEN);
    for (const key of ['mlet', 'msize', 'mconveys', 'mflags2', 'mflags3', 'mflags1'])
        assert.equal(item.data[key], proto[key]);
    assert.equal(item.vitality.mvflags, item.data.geno & MFLAGS.G_NOCORPSE);
});
for (const [word, expected] of Object.entries(enums.groups.attackTypes)) await check(`attack ${word}`, () => {
    const data = types('monsters', { id: 'sample:new_monster', like: 'gnome',
        attacks: [{ type: word, dice: 2, sides: 3 }] }).monsters[0].data;
    assert.deepEqual(data.mattk[0], [expected.value, 0, 2, 3]);
    assert.deepEqual(data.mattk.slice(1), Array.from({ length: 5 }, () => [0, 0, 0, 0]));
});
for (const [word, expected] of Object.entries(enums.groups.damageTypes)) await check(`damage ${word}`, () =>
    assert.equal(types('monsters', { id: 'sample:new_monster', like: 'gnome', attacks: [{ type: 'touch', damage: word, dice: 1, sides: 1 }] }).monsters[0].data.mattk[0][1], expected.value));
for (const [word, expected] of Object.entries(enums.groups.resistances)) await check(`resistance ${word}`, () =>
    assert.equal(types('monsters', { id: 'sample:new_monster', like: 'gnome', resistances: [word] }).monsters[0].data.mresists, expected.value));
for (const [word, expected] of Object.entries(enums.groups.sounds)) await check(`sound ${word}`, () =>
    assert.equal(types('monsters', { id: 'sample:new_monster', like: 'gnome', sound: word }).monsters[0].data.msound, expected.value));
for (const [word, expected] of Object.entries(enums.colors)) await check(`color ${word}`, () => {
    const body = () => types('monsters', { id: 'sample:new_monster', like: 'gnome', color: word }).monsters[0].data.mcolor;
    if (expected.monsterAllowed) assert.equal(body(), expected.value);
    else assert.throws(body, /color/);
});
await check('empty attacks/resistances replace rather than merge', () => {
    const data = types('monsters', { id: 'sample:new_monster', like: 'gremlin', attacks: [], resistances: [] }).monsters[0].data;
    assert.equal(data.mresists, 0); assert.deepEqual(data.mattk, Array.from({ length: 6 }, () => [0, 0, 0, 0]));
});
await check('bit clearing and unsigned metal diet', () => {
    const data = types('monsters', { id: 'sample:new_monster', like: 'chickatrice', flying: false,
        breathless: true, no_corpse: true, diet: 'metal' }).monsters[0].data;
    assert.equal(data.mflags1 & MFLAGS.M1_FLY, 0);
    assert.ok(data.mflags1 & MFLAGS.M1_BREATHLESS);
    assert.ok(data.geno & MFLAGS.G_NOCORPSE);
    assert.equal((data.mflags1 & MFLAGS.M1_METALLIVORE) >>> 0, 2147483648);
    assert.equal(data.mflags1 >>> 0, data.mflags1);
});
for (const [key, value] of [['like', 'Wizard of Yendor'], ['name', 'gnome'], ['name', 'bad:name'],
    ['level', 50], ['speed', 61], ['ac', -41], ['ac', 11], ['magic_resistance', 101],
    ['alignment', -21], ['weight', 30001], ['nutrition', -1], ['flying', 1],
    ['diet', 'vegan'], ['resistances', ['fire', 'fire']], ['resistances', ['water']],
    ['killer', 'bad:name'], ['sound', 'other'], ['color', '8'],
    ['attacks', Array.from({ length: 7 }, () => ({ type: 'claw', dice: 1, sides: 1 }))],
    ['attacks', [{ type: 'claw', dice: 101, sides: 1 }]], ['attacks', [{ type: 'magic', dice: 1, sides: 1 }]]])
    await check(`monster rejects ${key}=${JSON.stringify(value).slice(0, 24)}`, () =>
        assert.throws(() => types('monsters', { id: 'sample:new_monster', like: 'gnome', [key]: value }), TypeError));

await check('artifact native defaults and stable independent identity', () => {
    const result = types('artifacts', { id: 'sample:artifact', object: 'sample:box', name: 'The Sample', identified: true });
    const item = result.artifacts[0];
    assert.equal(item.index, 34); assert.equal(item.otyp, NUM_OBJECTS);
    assert.equal(item.data.spfx, 3); assert.equal(item.data.align, 'A_NONE');
    assert.equal(item.data.role, 'NON_PM'); assert.equal(item.data.race, 'NON_PM');
    assert.equal(item.data.attk, 'NO_ATTK'); assert.equal(item.data.defn, 'NO_DFNS');
    assert.equal(item.data.cost, result.objects[0].data.oc_cost);
    assert.equal(item.identified, true); assert.equal(item.key, 'mod:sample:artifact');
});
for (const [key, value] of [['object', 'large box'], ['name', 'Excalibur'], ['name', 'bad:name'], ['cost', 100001], ['identified', 1]])
    await check(`artifact rejects ${key}`, () => assert.throws(() => types('artifacts', {
        id: 'sample:artifact', object: 'sample:box', name: 'The Sample', [key]: value,
    }), TypeError));
await check('native artifact leading article cannot evade identity conflict', () =>
    assert.throws(() => types('artifacts', { id: 'sample:artifact', object: 'sample:box', name: 'The Excalibur' }), /already exists/));

function moduleTree(directory) {
    const files = {};
    function visit(current, relative = '') {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const key = relative + entry.name, filename = path.join(current, entry.name);
            if (entry.isDirectory()) visit(filename, key + '/');
            else if (key === 'module.json' || key.endsWith('.mjs')) files[key] = fs.readFileSync(filename, 'utf8');
        }
    }
    visit(directory);
    const metadata = JSON.parse(files['module.json']);
    return { id: metadata.id, entry: metadata.entry, files };
}
await check('supplied module real registration, install and all native type records', async () => {
    const choices = prepareModules([moduleTree(path.join(root, 'phase2/extensions/quendor'))]);
    parseMods(choices, 'quendor');
    const registry = createExtensionRegistry(), hooks = createModuleHooks(choices);
    let state;
    const close = await loadModules(choices, (choice, namespace) => {
        state = createModuleState(choice.id, choice.version);
        registerExtensionModule(registry, choice, namespace,
            { state: state.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
    });
    try {
        const result = buildExtensionTypes(registry);
        assert.deepEqual([result.objects.length, result.monsters.length, result.artifacts.length], [6, 5, 1]);
        assert.deepEqual(result.monsters.map(item => item.data.difficulty), [10, 7, 18, 50, 12]);
        assert.deepEqual(result.objects.map(item => item.index), [481, 482, 483, 484, 485, 486]);
        assert.deepEqual(result.monsters.map(item => item.index), [383, 384, 385, 386, 387]);
        assert.equal(result.artifacts[0].index, 34); assert.equal(result.artifacts[0].otyp, 481);
        assert.equal(registry.definitions[0].definition.levels.length, 5);
        assert.equal(registry.notices.length, 2); assert.equal(state.snapshot().schema_version, 5);
        assert.ok(hooks.has('end_turn')); assert.ok(hooks.has('chat'));
    } finally { close(); }
});
await check('all native tables byte-identical after builds and rejected declarations', () =>
    assert.equal(JSON.stringify({ objects, obj_descr, mons, artifact_names, artifact_records }), nativeBefore));
await check('no gameplay or display RNG consumed', () => {
    assert.deepEqual(game.coreCtx, rngBefore); assert.deepEqual(getRngLog(), []);
    assert.equal(game.dispCtx, undefined);
});
console.log(JSON.stringify({ pass: !failures.length, checks, failures,
    constructedDeclarations: true, suppliedInstall: true, gameplayExecuted: false }));
if (failures.length) process.exitCode = 1;
