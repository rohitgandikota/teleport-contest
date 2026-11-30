import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { decodeLivesnap, encodeLivesnap, decodeIsaac64, encodeIsaac64,
         resolveLivesnapConfig, LivesnapError } from '../js/livesnap.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const contract = {
    schema: JSON.parse(read('phase2/state/livesnap.schema.json')),
    registry: JSON.parse(read('phase2/state/nethack-5.0.0.json')),
};
const fixtures = {
    base: ['phase2/example/base.livesnap.json', '9e7490c8866bdf6526203a6b96b52feda733122c1e7825c7f23d3a67e7d861ed'],
    quendor: ['phase2/example/quendor.livesnap.json', '814040df3d3af46c74b6d5438ff8b96e7f30029f7d0f77c4e8e031f7535b685f'],
};
const originals = Object.fromEntries(Object.entries(fixtures).map(([name, [path, sha]]) => {
    const bytes = read(path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
    return [name, JSON.parse(bytes)];
}));
const copy = value => structuredClone(value);
const reject = edit => {
    const record = copy(originals.base); edit(record);
    const before = copy(record);
    assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    assert.deepEqual(record, before, 'failed decode changed its input');
};

test('official external records decode independently and canonical export is stable', () => {
    for (const record of Object.values(originals)) {
        const before = copy(record), state = decodeLivesnap(record, contract);
        const first = encodeLivesnap(state, contract);
        const next = decodeLivesnap(first, contract);
        assert.equal(encodeLivesnap(next, contract), first);
        assert.deepEqual(record, before);
        assert.deepEqual(next.global, state.global);
        assert.deepEqual(next.levels, state.levels);
        assert.deepEqual(next.presentation, state.presentation);
    }
});

test('current owner records drive output; no original input blob is replayed', () => {
    const state = decodeLivesnap(originals.base, contract);
    const ref = state.global.hero.equipment.primaryWeapon;
    const weapon = state.entities.resolve(ref, 'global', 'objects');
    assert.equal(weapon, state.entities.byKind.get('objects').get(weapon.id));
    assert.ok(state.inventory.includes(weapon));
    state.global.hero.health.current -= 1;
    weapon.record.enchantment = -2;
    const exported = JSON.parse(encodeLivesnap(state, contract));
    assert.equal(exported.game.parts.global.hero.health.current, 15);
    assert.equal(exported.game.parts.global.entities.objects[weapon.id].enchantment, -2);
    assert.equal(originals.base.game.parts.global.hero.health.current, 16);
});

test('external values beyond Number precision survive document projection', () => {
    const record = copy(originals.base);
    const id = record.game.parts.global.hero.inventory[0];
    record.game.parts.global.entities.objects[id].quantity = '9007199254740993';
    const state = decodeLivesnap(record, contract);
    assert.equal(JSON.parse(encodeLivesnap(state, contract)).game.parts.global.entities.objects[id].quantity,
                 '9007199254740993');
    // This proves wire precision, not that the old Number-based game can run it.
});

test('all three ISAAC contexts preserve every word and cursor without draws', () => {
    const record = originals.base, state = decodeLivesnap(record, contract);
    for (const name of ['core', 'display', 'lua']) {
        const raw = record.game.parts.global.rng[name], ctx = state.global.rng[name];
        assert.deepEqual(encodeIsaac64(ctx), raw);
        assert.deepEqual(decodeIsaac64(raw), ctx);
    }
    const core = state.global.rng.core;
    const prior = core.n;
    // The C ISAAC owner returns r[--n]. Advance just that data cursor, not gameplay.
    assert.ok(prior > 0);
    const nextWord = core.r[--core.n];
    assert.equal(nextWord, BigInt(`0x${record.game.parts.global.rng.core.results[prior - 1]}`));
    const out = JSON.parse(encodeLivesnap(state, contract));
    assert.equal(out.game.parts.global.rng.core.remaining, prior - 1);
    assert.deepEqual(out.game.parts.global.rng.display, record.game.parts.global.rng.display);
    assert.deepEqual(out.game.parts.global.rng.lua, record.game.parts.global.rng.lua);
});

test('explicit defaults and omitted defaults agree, zero RNG words remain required', () => {
    const a = decodeLivesnap(originals.base, contract);
    const record = copy(originals.base);
    record.game.parts.global.hero.inWater = false;
    record.game.parts.global.hero.travelTarget = null;
    assert.equal(encodeLivesnap(a, contract), encodeLivesnap(decodeLivesnap(record, contract), contract));
    reject(r => { delete r.game.parts.global.rng.core.memory; });
    reject(r => { r.game.parts.global.rng.core.results[5] = 'fffffffffffffffff'; });
    reject(r => { r.game.parts.global.rng.core.remaining = 257; });
});

test('missing required fields, unknown core fields and directory disagreements reject', () => {
    reject(r => { delete r.game.parts.global.hero.health.maximum; });
    reject(r => { r.game.parts.global.invented = true; });
    reject(r => { r.game.manifest.currentLevel = 'level:999'; });
    reject(r => { r.game.manifest.levels[0].roomOrder.reverse(); });
    reject(r => { r.game.parts['level:1'].map.columns.terrain.pop(); });
    reject(r => { r.game.parts.global.time.moves = '7'; });
});

test('compact map columns omit only complete arrays of their declared default', () => {
    const state = decodeLivesnap(originals.base, contract), map = state.levels.get('level:1').map;
    const before = encodeLivesnap(state, contract);
    for (const [field, definition] of [['columns', 'mapColumns'], ['memory', 'cellMemoryColumns']]) {
        for (const [key, property] of Object.entries(contract.schema.$defs[definition].properties)) {
            map[field][key] ??= Array.from({ length: 1680 }, () => copy(property['x-livesnap-columnDefault']));
        }
    }
    assert.equal(encodeLivesnap(state, contract), before);
    map.columns.terrainTransitionResidue[0] = 1;
    const columns = JSON.parse(encodeLivesnap(state, contract)).game.parts['level:1'].map.columns;
    assert.equal(columns.terrainTransitionResidue.length, 1680);
    assert.equal(columns.terrainTransitionResidue[0], 1);
    assert.equal(Object.hasOwn(columns, 'graveDisturbed'), false);
});

test('typed references, duplicate IDs, ownership and pile consistency reject', () => {
    reject(r => { r.game.parts.global.hero.equipment.primaryWeapon.$ref = '#/entities/objects/object:9999'; });
    reject(r => {
        const id = Object.keys(r.game.parts['level:1'].entities.monsters)[0];
        r.game.parts.global.hero.equipment.primaryWeapon.$ref = `level:1#/entities/monsters/${id}`;
    });
    reject(r => {
        const obj = Object.values(r.game.parts.global.entities.objects)[0];
        r.game.parts['level:1'].entities.objects[obj.id] = copy(obj);
    });
    reject(r => { r.game.parts.global.hero.inventory.push(r.game.parts.global.hero.inventory[0]); });
    reject(r => { r.game.parts['level:1'].ordering.piles[0].objects = []; });
    reject(r => { r.game.parts.global.scheduler = { timerQueue: ['timer:999'] }; });
});

test('historical identity does not require a live monster', () => {
    const record = copy(originals.base);
    record.game.parts.global.commandContext.startingPet = 'monster:999999';
    const state = decodeLivesnap(record, contract);
    assert.equal(state.global.commandContext.startingPet, 'monster:999999');
});

test('module sources, declarations and null/false/absent state remain distinct', () => {
    const record = copy(originals.quendor);
    const key = 'ai.mazesofmenace.phase2.modules.v1';
    const ext = record.game.parts.global.extensions[key], id = ext.modules[0].id;
    ext.moduleState[id].nil = null;
    ext.moduleState[id].off = false;
    ext.moduleState[id].literal = { $ref: 'plain user JSON, not an entity reference' };
    const state = decodeLivesnap(record, contract);
    const out = JSON.parse(encodeLivesnap(state, contract));
    const data = out.game.parts.global.extensions[key].moduleState[id];
    assert.equal(data.nil, null); assert.equal(data.off, false); assert.equal(Object.hasOwn(data, 'never'), false);
    assert.deepEqual(data.literal, ext.moduleState[id].literal);
    const bad = copy(record); delete bad.config.jsModules;
    assert.throws(() => decodeLivesnap(bad, contract), LivesnapError);
    const badLike = copy(record);
    badLike.game.parts.global.extensions[key].objectTypes[0].like = 'mod:quendor:missing';
    assert.throws(() => decodeLivesnap(badLike, contract), LivesnapError);
});

test('map description fields are semantic data with exact row order', () => {
    const record = copy(originals.quendor), key = 'ai.mazesofmenace.phase2.map-descriptions.v1';
    const level = Object.values(record.game.parts).find(p => p.extensions?.[key]);
    assert.ok(level);
    const invalid = copy(record);
    invalid.game.parts[level.partId].extensions[key].descriptions[0].glyph = null;
    assert.throws(() => decodeLivesnap(invalid, contract), LivesnapError);
    const repeated = copy(record);
    const entries = repeated.game.parts[level.partId].extensions[key].descriptions;
    entries.push(copy(entries[0]));
    assert.throws(() => decodeLivesnap(repeated, contract), LivesnapError);
});

test('map descriptions preserve map symbols and native color-option names', () => {
    const key = 'ai.mazesofmenace.phase2.map-descriptions.v1';
    const record = copy(originals.quendor);
    const level = Object.values(record.game.parts).find(p => p.extensions?.[key]);
    const entry = level.extensions[key].descriptions[0];
    for (const glyph of ['S_stone', 'S_vwall', 'S_hwall', 'S_bars', 'S_corr', 'S_tree', 'S_expl_br']) {
        entry.glyph = glyph;
        const out = JSON.parse(encodeLivesnap(decodeLivesnap(record, contract), contract));
        assert.deepEqual(out.game.parts[level.partId].extensions[key], level.extensions[key]);
    }
    for (const color of ['light green', 'light blue', 'light magenta', 'light cyan',
        'transparent', 'purple', 'light purple', 'bright purple', 'grey', 'bright red']) {
        entry.color = color;
        const out = JSON.parse(encodeLivesnap(decodeLivesnap(record, contract), contract));
        assert.deepEqual(out.game.parts[level.partId].extensions[key], level.extensions[key]);
    }
    for (const glyph of ['S_weapon', 'S_venom', 'S_missing', ' ', null]) {
        entry.glyph = glyph;
        assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    }
    entry.glyph = 'S_bars';
    for (const color of ['ultraviolet', '', null]) {
        entry.color = color;
        assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    }
});

test('timezone and birthday are preserved independently of legacy defaults', () => {
    const record = copy(originals.base);
    record.config.tzOffset = -330;
    record.game.parts.global.time.birthDatetime = '2026-01-15T06:30:00Z';
    const state = decodeLivesnap(record, contract);
    const out = JSON.parse(encodeLivesnap(state, contract));
    assert.equal(out.config.tzOffset, -330);
    assert.equal(out.game.parts.global.time.birthDatetime, '2026-01-15T06:30:00Z');
    assert.equal(decodeLivesnap(originals.base, contract).config.tzOffset, 0);
    reject(r => { r.config.tzOffset = 240; });
    reject(r => { r.game.parts.global.time.birthDatetime = '2026-01-15T12:00:01Z'; });
    reject(r => { r.game.parts.global.time.realTimeSeconds = '1'; });
});

test('import launch settings match before an engine or module is started', () => {
    const saved = copy(originals.base.config);
    saved.configfile_path = '/original/é'.repeat(40);
    const before = copy(saved);
    const launch = resolveLivesnapConfig(saved, { ...saved, historyLimit: 7, jsModules: [] });
    assert.equal(launch.historyLimit, 7);
    assert.equal(launch.configfile_path, saved.configfile_path, 'keep original path, not C truncation');
    assert.deepEqual(saved, before);
    for (const field of ['seed', 'datetime', 'tzOffset', 'nethackrc', 'unix_username', 'configfile_path']) {
        const changed = { ...saved, [field]: ['seed', 'tzOffset'].includes(field) ? 123 : 'different' };
        assert.throws(() => resolveLivesnapConfig(saved, changed), LivesnapError, field);
    }
    assert.deepEqual(resolveLivesnapConfig(saved), { ...saved, tzOffset: saved.tzOffset ?? 0 });
    assert.throws(() => resolveLivesnapConfig(saved, { ...saved, historyLimit: 251 }), LivesnapError);
});

test('installed modules may stay disabled; enabled module bytes and order must match', () => {
    const saved = copy(originals.quendor.config), mod = saved.jsModules[0];
    const other = { id: 'disabled', entry: 'index.mjs', files: {
        'module.json': '{"id":"disabled","version":1}', 'index.mjs': 'export {}',
    } };
    const before = copy(saved);
    const launch = resolveLivesnapConfig(saved, { ...saved, jsModules: [other, ...saved.jsModules] });
    assert.deepEqual(launch.jsModules[0], other);
    assert.deepEqual(saved, before);
    const altered = copy(saved);
    altered.jsModules[0].files[mod.entry] += '\n';
    assert.throws(() => resolveLivesnapConfig(saved, altered), LivesnapError);
    assert.throws(() => resolveLivesnapConfig(saved, { ...saved, jsModules: [other] }), LivesnapError);
    const two = { ...saved, jsModules: [mod, other] };
    assert.throws(() => resolveLivesnapConfig(two, { ...two, jsModules: [other, mod] }), LivesnapError);
    // This tests source agreement only. Manifest validity/loading belongs to the module host.
});

test('forbidden module-state keys are rejected, not merely made inert', () => {
    reject(r => { Object.defineProperty(r.game.parts.global, '__proto__', {
        value: {}, enumerable: true, writable: true, configurable: true,
    }); });
    reject(r => { r.game.parts.global.constructor = {}; });
    const record = copy(originals.quendor);
    const ext = record.game.parts.global.extensions['ai.mazesofmenace.phase2.modules.v1'];
    const id = ext.modules[0].id;
    Object.defineProperty(ext.moduleState[id], '__proto__', {
        value: { poisoned: true }, enumerable: true, writable: true, configurable: true,
    });
    const before = JSON.stringify(record);
    assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    assert.equal(JSON.stringify(record), before);
    assert.equal(Object.prototype.poisoned, undefined);
});

const moduleRecord = edit => {
    const record = copy(originals.quendor);
    const ext = record.game.parts.global.extensions['ai.mazesofmenace.phase2.modules.v1'];
    edit(ext.moduleState[ext.modules[0].id], ext.modules[0]);
    return record;
};
const moduleReject = edit => {
    const record = moduleRecord(edit), before = JSON.stringify(record);
    assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    assert.equal(JSON.stringify(record), before);
};

test('constructor.prototype and nested __proto__ reject on import and export', () => {
    moduleReject(data => { data.constructor = { prototype: null }; });
    moduleReject(data => { data.nested = [{ constructor: { prototype: false } }]; });
    moduleReject(data => { data.nested = JSON.parse('{"__proto__":{"poisoned":true}}'); });
    const allowed = moduleRecord(data => {
        data.constructor = { ordinary: true }; data.prototype = 3;
        data.other = [{ constructor: false }, { constructor: null }];
    });
    const decoded = decodeLivesnap(allowed, contract);
    const ext = decoded.global.extensions['ai.mazesofmenace.phase2.modules.v1'];
    ext.moduleState[ext.modules[0].id].constructor = { prototype: {} };
    assert.throws(() => encodeLivesnap(decoded, contract), LivesnapError);
});

test('module depth counts values from five and rejects the 257th level', () => {
    const nest = count => { let value = null; while (count--) value = [value]; return value; };
    decodeLivesnap(moduleRecord(data => { data.deep = nest(251); }), contract);
    moduleReject(data => { data.deep = nest(252); });
});

test('module string and key limits count code points, not UTF-16 units', () => {
    const limit = 1048576;
    const astral = '\u{10000}'.repeat(limit);
    decodeLivesnap(moduleRecord(data => { data.text = astral; }), contract);
    moduleReject(data => { data.text = astral + 'a'; });
    const key = 'k'.repeat(limit);
    decodeLivesnap(moduleRecord(data => { data[key] = null; }), contract);
    moduleReject(data => { data[key + 'k'] = null; });
    moduleReject(data => { data.nested = { [key + 'k']: false }; });
});

test('module saved version is checked and non-JSON prototypes stay forbidden', () => {
    moduleReject((data, mod) => { data.schema_version = mod.version + 1; });
    const record = moduleRecord(data => { data.classValue = Object.create({ inherited: true }); });
    assert.throws(() => decodeLivesnap(record, contract), LivesnapError);
    const nullPrototype = moduleRecord(data => {
        data.value = Object.assign(Object.create(null), { nullable: null, falseValue: false });
    });
    const state = decodeLivesnap(nullPrototype, contract);
    assert.ok(encodeLivesnap(state, contract));
});
