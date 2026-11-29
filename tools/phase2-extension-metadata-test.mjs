import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    prepareModules, parseMods, selectModules, moduleOptionValue,
    enabledModuleRecords, extensionVersionLine, createModuleState,
} from '../js/extensions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const failures = [];
function check(name, body) {
    checks++;
    try { body(); } catch (error) { failures.push({ name, error: error.message }); }
}
function moduleRecord(id = 'first', fields = {}) {
    return { id, entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id, version: 1, name: id,
            description: '', defaultEnabled: false, entry: 'index.mjs', ...fields }),
        'index.mjs': 'throw new Error("metadata must never evaluate this file");',
    } };
}
function changeListing(item, change) {
    const value = JSON.parse(item.files['module.json']);
    change(value);
    item.files['module.json'] = JSON.stringify(value);
    return item;
}

check('empty configuration is ordinary', () => {
    const choices = prepareModules();
    assert.equal(moduleOptionValue(choices), undefined);
    assert.equal(extensionVersionLine(choices), null);
    assert.deepEqual(enabledModuleRecords(choices), []);
});
for (const field of ['id', 'entry', 'files']) check(`required config ${field}`, () => {
    const item = moduleRecord(); delete item[field];
    assert.throws(() => prepareModules([item]), TypeError);
});
for (const field of ['id', 'version', 'name', 'description', 'defaultEnabled', 'entry'])
    check(`required listing ${field}`, () => assert.throws(() => prepareModules([
        changeListing(moduleRecord(), value => { delete value[field]; }),
    ]), TypeError));
for (const [field, value] of [
    ['id', 'other'], ['entry', 'other.mjs'], ['version', 0],
    ['version', 1.5], ['version', 2 ** 53], ['name', ''], ['name', 'x'.repeat(61)],
    ['name', '\n'], ['name', 'é'], ['description', 'x'.repeat(161)],
    ['defaultEnabled', 1], ['unknown', true], ['replaces', 'unknown'],
    ['replaces', 'mines'], ['adds', 'unconnected'], ['adds', 'other'],
]) check(`invalid listing ${field}=${String(value).slice(0, 20)}`, () => {
    assert.throws(() => prepareModules([moduleRecord('first', { [field]: value })]),
        error => error instanceof TypeError && error.message.includes('first'));
});
check('exclusive branch fields', () => assert.throws(() => prepareModules([
    moduleRecord('first', { replaces: 'sokoban', adds: 'unconnected' }),
]), /exclusive/));
check('extra config key', () => assert.throws(() => prepareModules([
    { ...moduleRecord(), extra: true },
]), /extra field/));
check('duplicate identities rejected', () => assert.throws(() => prepareModules([
    moduleRecord(), moduleRecord(),
]), /duplicate module id/));
for (const id of ['x', 'Upper', '_wrong', 'a'.repeat(33)])
    check(`invalid id ${id}`, () => assert.throws(() => prepareModules([moduleRecord(id)]), /id must/));
for (const name of ['/outside.mjs', '../outside.mjs', 'a/../b.mjs', 'a.js', 'a\\b.mjs', 'x:foo.mjs'])
    check(`invalid file ${name}`, () => {
        const item = moduleRecord(); item.files[name] = '';
        assert.throws(() => prepareModules([item]), /invalid file path/);
    });
check('missing source entry', () => {
    const item = moduleRecord(); delete item.files['index.mjs'];
    assert.throws(() => prepareModules([item]), /entry is missing/);
});
check('malformed listing', () => {
    const item = moduleRecord(); item.files['module.json'] = '{';
    assert.throws(() => prepareModules([item]), /valid JSON/);
});
check('source text copied without evaluation', () => {
    const item = moduleRecord(); const choices = prepareModules([item]);
    item.files['index.mjs'] = 'changed';
    assert.match(choices[0].files['index.mjs'], /must never evaluate/);
});
check('a .mjs filename needs no extra stem', () => {
    const item = moduleRecord(); item.entry = '.mjs';
    item.files['.mjs'] = item.files['index.mjs']; delete item.files['index.mjs'];
    changeListing(item, listing => { listing.entry = '.mjs'; });
    assert.equal(prepareModules([item])[0].entry, '.mjs');
});

function selection() {
    return prepareModules([
        moduleRecord('first', { defaultEnabled: true, replaces: 'sokoban' }),
        moduleRecord('second', { defaultEnabled: true, replaces: 'sokoban' }),
        moduleRecord('independent', { defaultEnabled: true }),
    ]);
}
check('defaults resolve branch conflicts in installed order', () => {
    const choices = selection();
    assert.equal(moduleOptionValue(choices), 'first independent');
});
check('mods list, case, duplicates, errors and installed output order', () => {
    const choices = selection();
    assert.deepEqual(parseMods(choices, 'INDEPENDENT + second second + first missing'), [
        "mods: 'first' replaces the same branch as 'second'",
        "mods: no extension named 'missing'",
    ]);
    assert.equal(moduleOptionValue(choices), 'second independent');
});
check('later mods replaces entire choice', () => {
    const choices = selection(); parseMods(choices, 'independent'); parseMods(choices, 'second');
    assert.equal(moduleOptionValue(choices), 'second');
});
check('none and default resets', () => {
    const choices = selection(); parseMods(choices, 'NoNe');
    assert.equal(moduleOptionValue(choices), 'none');
    parseMods(choices, ''); assert.equal(moduleOptionValue(choices), 'first independent');
    parseMods(choices, 'second'); parseMods(choices, '', true);
    assert.equal(moduleOptionValue(choices), 'first independent');
});
check('selector newly enabled wins without dropping unrelated selection', () => {
    const choices = selection(); selectModules(choices, ['first', 'second', 'independent']);
    assert.equal(moduleOptionValue(choices), 'second independent');
});
check('selector multiple new choices use installed order', () => {
    const choices = selection(); parseMods(choices, 'none');
    selectModules(choices, ['second', 'first']);
    assert.equal(moduleOptionValue(choices), 'first');
});
check('selected source records preserve original bytes and omit metadata additions', () => {
    const item = moduleRecord('first', { defaultEnabled: true, name: 'A title' });
    const choices = prepareModules([item]);
    assert.deepEqual(enabledModuleRecords(choices), [item]);
    assert.equal(extensionVersionLine(choices), 'Extensions: A title 1');
    const exported = enabledModuleRecords(choices); exported[0].files['index.mjs'] = 'changed';
    assert.deepEqual(enabledModuleRecords(choices), [item]);
});

check('state clones on write and read, preserving absent/null/false', () => {
    const state = createModuleState('first', 1), value = { list: [1] };
    state.api.set('value', value); value.list.push(2);
    const read = state.api.get('value'); read.list.push(3);
    assert.deepEqual(state.api.get('value'), { list: [1] });
    assert.equal(state.api.get('absent'), undefined);
    assert.equal(state.api.get('__proto__'), undefined);
    state.api.set('null', undefined); state.api.set('false', false);
    assert.equal(state.api.get('null'), null); assert.equal(state.api.get('false'), false);
});
check('JSON number, hole and omitted-member rules', () => {
    const state = createModuleState('first', 1);
    state.api.set('value', { absent: undefined, list: [NaN, Infinity, , -0] });
    assert.deepEqual(state.api.get('value'), { list: [null, null, null, 0] });
});
for (const [name, value, error] of [
    ['BigInt', 1n, TypeError], ['function', () => {}, SyntaxError],
    ['symbol', Symbol('x'), SyntaxError],
    ['proto member', JSON.parse('{"__proto__":1}'), TypeError],
    ['constructor prototype', { constructor: { prototype: {} } }, TypeError],
]) check(`state rejects ${name} without changing previous value`, () => {
    const state = createModuleState('first', 1); state.api.set('value', 3);
    assert.throws(() => state.api.set('value', value), error);
    assert.equal(state.api.get('value'), 3);
});
check('cycle rejects atomically', () => {
    const state = createModuleState('first', 1), cycle = {}; cycle.self = cycle;
    assert.throws(() => state.api.set('cycle', cycle), TypeError);
    assert.equal(state.api.get('cycle'), undefined);
});
check('dangerous top-level keys', () => {
    const state = createModuleState('first', 1);
    assert.throws(() => state.api.set('__proto__', {}), TypeError);
    assert.throws(() => state.api.set('constructor', { prototype: {} }), TypeError);
});
check('depth counts value at fifth level', () => {
    const state = createModuleState('first', 1);
    let value = null;
    for (let i = 0; i < 251; i++) value = [value];
    state.api.set('value', value);
    assert.throws(() => state.api.set('value', [value]), TypeError);
});
check('string limit counts code points, not UTF16 units', () => {
    const state = createModuleState('first', 1), max = '😀'.repeat(1048576);
    state.api.set('value', max);
    assert.throws(() => state.api.set('value', max + 'x'), TypeError);
    assert.equal(state.api.get('value'), max);
});
check('restore replaces install defaults and preserves source map independence', () => {
    const state = createModuleState('first', 2); state.api.set('default', true);
    const saved = { __host_enabled: true, schema_version: 2, value: [4] };
    state.restore(saved); saved.value.push(5);
    assert.equal(state.api.get('default'), undefined);
    assert.deepEqual(state.snapshot(), { __host_enabled: true, schema_version: 2, value: [4] });
});
check('restore rejects wrong schema atomically with versions in error', () => {
    const state = createModuleState('first', 2); state.api.set('prior', 1);
    assert.throws(() => state.restore({ __host_enabled: true, schema_version: 1 }), /first.*1.*2/);
    assert.equal(state.api.get('prior'), 1);
});

for (const id of ['quendor', 'frobozz']) check(`supplied ${id} listing, no code import`, () => {
    const dir = path.join(root, 'phase2/extensions', id);
    const listing = fs.readFileSync(path.join(dir, 'module.json'), 'utf8');
    const entry = JSON.parse(listing).entry;
    const choices = prepareModules([{ id, entry, files: {
        'module.json': listing, [entry]: fs.readFileSync(path.join(dir, entry), 'utf8'),
    } }]);
    assert.equal(choices[0].id, id); assert.equal(choices[0].enabled, false);
});

console.log(JSON.stringify({ kind: 'metadata-state-data-only', checks,
    passed: checks - failures.length, failures, gameplayImports: 0 }, null, 2));
if (failures.length) process.exitCode = 1;
