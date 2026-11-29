import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createEngineSession } from '../js/phase2_session.js';
import { game, resetGame } from '../js/gstate.js';
import { prepareModules, moduleOptionValue } from '../js/extensions.js';
import { parseNethackrc, parseoptions, optValue } from '../js/options.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';

let checks = 0;
function check(body) { body(); checks++; }
const base = {
    seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial\n',
};
function record(id, extra = {}) {
    return { id, entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id, version: 1, name: id,
            description: `${id} description`, defaultEnabled: false,
            entry: 'index.mjs', ...extra }),
        'index.mjs': 'throw new Error("startup must not evaluate module code");',
    } };
}
const modules = [
    record('first', { defaultEnabled: true, replaces: 'sokoban' }),
    record('second', { replaces: 'sokoban' }), record('independent'),
];
const line = observation => observation.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');

// Use the real RC parser, including right-to-left comma handling and errors.
for (const [rcText, selected, errors] of [
    ['', 'first', []],
    ['OPTIONS=mods:SECOND+independent,time', 'second independent', []],
    ['OPTIONS=mods:second\nOPTIONS=mods:first', 'first', []],
    ['OPTIONS=mods:second,mods:first', 'second', []],
    ['OPTIONS=mods:none', 'none', []],
    ['OPTIONS=mods:second\nOPTIONS=!mods', 'first', []],
    ['OPTIONS=mods:second\nOPTIONS=mods:', 'first', []],
    ['OPTIONS=mods:missing+second+first', 'second', [
        "mods: no extension named 'missing'",
        "mods: 'first' replaces the same branch as 'second'",
    ]],
]) {
    resetGame(); initRng(1); enableRngLog();
    game.extensionChoices = prepareModules(modules);
    const rc = parseNethackrc(rcText);
    check(() => assert.equal(moduleOptionValue(game.extensionChoices), selected));
    check(() => assert.equal(optValue(rc, 'mods'), selected));
    check(() => assert.deepEqual(rc.errors, errors));
    check(() => assert.deepEqual(getRngLog(), []));
    check(() => assert.equal(parseoptions('mods:none', false, false, rc), false));
    check(() => assert.equal(moduleOptionValue(game.extensionChoices), selected));
}
resetGame();
check(() => assert.deepEqual(parseNethackrc('OPTIONS=mods:none').errors, []));

// The first name character opens the selector; repeated visits do not submit
// an empty name or change the exact original page and cursor.
{
    const { session, observation } = await createEngineSession({ ...base, jsModules: modules });
    try {
        check(() => assert.match(line(observation), /Who are you\?/));
        const beforeRng = structuredClone(game.coreCtx);
        for (let i = 0; i < 11; i++) {
            const menu = await session.step('?');
            check(() => assert.match(line(menu), /Enable which game extensions\?/));
            check(() => assert.deepEqual(menu.rng, []));
            const restored = await session.step(i % 2 ? '\x1b' : '\n');
            check(() => assert.deepEqual(restored.screen, observation.screen));
            check(() => assert.deepEqual(restored.rng, []));
        }
        check(() => assert.deepEqual(game.coreCtx, beforeRng));
        await session.step('R');
        const named = await session.step('?');
        check(() => assert.match(line(named), /Who are you\? R_/));
        check(() => assert.doesNotMatch(line(named), /Enable which game extensions\?/));
    } finally { await session.close(); }
}

// Character selection keeps [ynaq], restores it exactly, and exposes accepted
// changes through the same live option value as the RC selection.
{
    const config = { ...base, jsModules: modules,
        nethackrc: 'OPTIONS=name:Porter,role:Valkyrie,race:human,gender:female,!legacy,!tutorial\n' };
    const { session, observation } = await createEngineSession(config);
    try {
        check(() => assert.match(line(observation), /\[ynaq\]/));
        await session.step('?');
        await session.step('b');
        const restored = await session.step('\n');
        check(() => assert.deepEqual(restored.screen, observation.screen));
        check(() => assert.deepEqual(restored.rng, []));
        check(() => assert.equal(optValue(game.rc, 'mods'), 'second'));
        await session.step('?');
        await session.step('a');
        const cancelled = await session.step('\x1b');
        check(() => assert.deepEqual(cancelled.screen, observation.screen));
        check(() => assert.equal(optValue(game.rc, 'mods'), 'second'));
    } finally { await session.close(); }
}

// No configured listing preserves the native interpretation of '?'.
{
    const { session } = await createEngineSession(base);
    try {
        const observation = await session.step('?');
        check(() => assert.match(line(observation), /Who are you\? _/));
    }
    finally { await session.close(); }
}
await assert.rejects(createEngineSession({ ...base, jsModules: [{ id: 'broken' }] }),
    /broken.*missing entry/);
checks++;

async function sources(directory, prefix = '') {
    const files = {};
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = prefix + entry.name;
        if (entry.isDirectory()) Object.assign(files, await sources(new URL(entry.name + '/', directory), path + '/'));
        else if (path === 'module.json' || path.endsWith('.mjs'))
            files[path] = await readFile(new URL(entry.name, directory), 'utf8');
    }
    return files;
}
// Compare the complete selector page against the independent worked example.
// The example's custom version banner never appears on this page.
const example = JSON.parse(await readFile(new URL('../phase2/example/session.json', import.meta.url)));
const configured = example.segments[2].config;
const jsModules = await Promise.all(configured.jsModules.map(async mod => ({
    id: mod.id, entry: mod.entry,
    files: await sources(new URL('../phase2/' + mod.source, import.meta.url)),
})));
{
    const { session, observation } = await createEngineSession({ ...configured, jsModules });
    try {
        const menu = await session.step(example.segments[2].keys[0]);
        check(() => assert.deepEqual(menu.screen, example.reference.screens[12]));
        check(() => assert.deepEqual(menu.rng, []));
        const restored = await session.step(example.segments[2].keys[1]);
        check(() => assert.deepEqual(restored.screen, observation.screen));
        check(() => assert.equal(moduleOptionValue(game.extensionChoices), 'quendor'));
    } finally { await session.close(); }
}
console.log(JSON.stringify({ passed: true, checks, nativeSelectorPages: 1,
    scope: 'RC and both startup selector prompts; no extension gameplay claim.' }, null, 2));
