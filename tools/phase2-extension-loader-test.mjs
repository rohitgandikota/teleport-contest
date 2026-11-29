import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';

let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({ name, error: error.message.slice(0, 500) }); }
}
function record(files, id = 'sample', enabled = true) {
    return { id, entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id, entry: 'index.mjs', version: 1,
            name: id, description: '', defaultEnabled: enabled }), ...files,
    } };
}
async function loaded(records, body) {
    const namespaces = new Map();
    const close = await loadModules(prepareModules(records), (choice, namespace) => {
        namespaces.set(choice.id, namespace);
    });
    try { await body(namespaces, close); } finally { close(); }
}

await check('static relative imports, reexports and live bindings', () => loaded([record({
    'index.mjs': `import { value, change } from './nested/dep.mjs';
        export { value, change }; export { named as renamed } from './leaf.mjs';
        export * from './star.mjs'; export const read = () => value;`,
    'nested/dep.mjs': `export { value, change } from '../leaf.mjs';`,
    'leaf.mjs': `export let value = 3; export function change() { value++; }
        export const named = 7;`,
    'star.mjs': 'export const star = 9;',
})], async modules => {
    const ns = modules.get('sample');
    assert.equal(ns.read(), 3); ns.change(); assert.equal(ns.read(), 4);
    assert.equal(ns.value, 4); assert.equal(ns.renamed, 7); assert.equal(ns.star, 9);
}));
await check('diamond imports preserve one dependency identity', () => loaded([record({
    'index.mjs': `import * as a from './a.mjs'; import * as b from './b.mjs';
        export const equal = a.object === b.object;`,
    'a.mjs': `export { object } from './leaf.mjs';`,
    'b.mjs': `export { object } from './leaf.mjs';`,
    'leaf.mjs': `export const object = {};`,
})], modules => assert.equal(modules.get('sample').equal, true)));
await check('comments, strings, regex and template contents are not imports', () => loaded([record({
    'index.mjs': [
        `// import './missing-comment.mjs'`,
        `const text = "import './missing-string.mjs'";`,
        'const template = `import "./missing-template.mjs"`;',
        `const regex = /import\s+['"]missing['"]/;`,
        `export const valid = text.length > 0 && template.length > 0 && !!regex;`,
    ].join('\n'),
})], modules => assert.equal(modules.get('sample').valid, true)));
await check('escaped import paths and Unicode source text', () => loaded([record({
    'index.mjs': `import { message } from './l\\u0065af.mjs'; export { message };`,
    'leaf.mjs': 'export const message = "é 水 😀";',
})], modules => assert.equal(modules.get('sample').message, 'é 水 😀')));
await check('top-level await remains native', () => loaded([record({
    'index.mjs': `export const value = await Promise.resolve(17);`,
})], modules => assert.equal(modules.get('sample').value, 17)));
await check('literal and computed dynamic imports stay inside files', () => loaded([record({
    'index.mjs': `export const literal = () => import('./leaf.mjs');
        export const computed = name => import(name);`,
    'leaf.mjs': 'export const value = 5;',
})], async modules => {
    const ns = modules.get('sample');
    assert.equal((await ns.literal()).value, 5);
    assert.strictEqual(await ns.literal(), await ns.computed('./leaf.mjs'));
    await assert.rejects(ns.computed('node:fs'), /relative module-tree/);
    await assert.rejects(ns.computed('../outside.mjs'), /escapes/);
}));
await check('dynamic import inside template expression', () => loaded([record({
    'index.mjs': 'export const value = async () => `${(await import("./leaf.mjs")).value}`;',
    'leaf.mjs': 'export const value = 6;',
})], async modules => assert.equal(await modules.get('sample').value(), '6')));
await check('dynamic import trivia does not change its phase', () => loaded([record({
    'index.mjs': `export const value = () => import /* version 1.2 */ ('./leaf.mjs');`,
    'leaf.mjs': 'export const value = 8;',
})], async modules => assert.equal((await modules.get('sample').value()).value, 8)));
await check('dynamic import can revisit its own module', () => loaded([record({
    'index.mjs': `export const again = () => import('./index.mjs');`,
})], async modules => assert.strictEqual(await modules.get('sample').again(), modules.get('sample'))));
await check('closed loader refuses deferred dynamic imports', () => loaded([record({
    'index.mjs': `export const later = name => import(name);`,
    'leaf.mjs': 'export const value = 1;',
})], async (modules, close) => {
    close(); await assert.rejects(modules.get('sample').later('./leaf.mjs'), /closed/);
}));
for (const specifier of ['node:fs', 'https://example.invalid/mod.mjs', '/absolute.mjs', '../outside.mjs', './missing.mjs'])
    await check(`reject invalid import ${specifier} before entry evaluation`, async () => {
        delete globalThis.__extensionLoaderEvaluated;
        await assert.rejects(loadModules(prepareModules([record({
            'index.mjs': `import ${JSON.stringify(specifier)}; globalThis.__extensionLoaderEvaluated = true;`,
        })]), () => {}), TypeError);
        assert.equal(globalThis.__extensionLoaderEvaluated, undefined);
    });
await check('static cycles are an explicit unimplemented limit, before evaluation', async () => {
    delete globalThis.__extensionLoaderEvaluated;
    await assert.rejects(loadModules(prepareModules([record({
        'index.mjs': `import './leaf.mjs'; globalThis.__extensionLoaderEvaluated = true;`,
        'leaf.mjs': `import './index.mjs';`,
    })]), () => {}), /static import cycle/);
    assert.equal(globalThis.__extensionLoaderEvaluated, undefined);
});
await check('disabled and unreachable source files never run', () => loaded([
    record({ 'index.mjs': 'export const value = 1;', 'unused.mjs': 'throw new Error("unused");' }),
    record({ 'index.mjs': 'throw new Error("disabled");' }, 'disabled', false),
], modules => assert.deepEqual([...modules.keys()], ['sample'])));
await check('fresh loader resets native ESM module globals', async () => {
    const config = [record({ 'index.mjs': 'let count = 0; export const next = () => ++count;' })];
    await loaded(config, modules => {
        assert.equal(modules.get('sample').next(), 1);
        assert.equal(modules.get('sample').next(), 2);
    });
    await loaded(config, modules => assert.equal(modules.get('sample').next(), 1));
});
await check('registration finishes before next entry evaluation', async () => {
    globalThis.__extensionLoaderOrder = [];
    const choices = prepareModules([
        record({ 'index.mjs': 'globalThis.__extensionLoaderOrder.push("entry-first");' }, 'first'),
        record({ 'index.mjs': 'globalThis.__extensionLoaderOrder.push("entry-second");' }, 'second'),
    ]);
    const close = await loadModules(choices, async choice => {
        await Promise.resolve(); globalThis.__extensionLoaderOrder.push(`register-${choice.id}`);
    });
    assert.deepEqual(globalThis.__extensionLoaderOrder,
        ['entry-first', 'register-first', 'entry-second', 'register-second']);
    close(); delete globalThis.__extensionLoaderOrder;
});

await check('supplied generic module graph imports and installs real state/listeners', async () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    function filesUnder(dir, prefix = '') {
        const files = {};
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const name = prefix + entry.name, absolute = path.join(dir, entry.name);
            if (entry.isDirectory()) Object.assign(files, filesUnder(absolute, name + '/'));
            else if (name === 'module.json' || name.endsWith('.mjs')) files[name] = fs.readFileSync(absolute, 'utf8');
        }
        return files;
    }
    const records = ['quendor', 'frobozz'].map(id => ({ id, entry: 'index.mjs',
        files: filesUnder(path.join(root, 'phase2/extensions', id)) }));
    const choices = prepareModules(records); parseMods(choices, 'quendor frobozz');
    const hooks = createModuleHooks(choices), states = new Map(), order = [];
    const close = await loadModules(choices, (choice, namespace) => {
        const state = createModuleState(choice.id, choice.version); states.set(choice.id, state);
        assert.equal(typeof namespace.install, 'function');
        const result = namespace.install({ state: state.api,
            on: (event, callback) => hooks.on(choice.id, event, callback) });
        assert.equal(result, undefined); order.push(choice.id);
        if (namespace.definition) assert.equal(namespace.definition.levels.length, 5);
    });
    assert.deepEqual(order, ['quendor', 'frobozz']);
    assert.equal(states.get('quendor').api.get('schema_version'), 5);
    for (const event of ['cmd_before', 'hero_step', 'hero_bump', 'hero_kick', 'hero_climb',
        'monster_lifesave', 'door_message', 'attack_monster', 'hero_attack_monster',
        'object_used', 'pick_lock', 'pickup', 'monster_action', 'monster_attack_hero',
        'monster_killed', 'chat', 'level_leave', 'level_travel', 'end_turn'])
        assert.equal(hooks.has(event), true, event);
    close();
});
console.log(JSON.stringify({ kind: 'module-loader-data-only', checks,
    passed: checks - failures.length, failures, gameplayImports: 0,
    limits: ['static import cycles not implemented', 'browser execution not yet measured',
        'supplied module installation only; no native operations, type construction or level builds'] }, null, 2));
if (failures.length) process.exitCode = 1;
