import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { getRngLog } from '../js/rng.js';
import { do_screen_description } from '../js/pager.js';
import { show_glyph_cell } from '../js/display.js';
import { cmap_names } from '../js/drawing_data.js';
import { setup, x, y } from './half-damage-intrinsic-setup.mjs';

function moduleRecord(source = 'export function install() {}') {
    return { id: 'landmarks', entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id: 'landmarks', version: 1, name: 'Landmarks',
            description: '', entry: 'index.mjs', defaultEnabled: true }),
        'index.mjs': source,
    } };
}
async function fresh() {
    await setup();
    game.extensionChoices = prepareModules([moduleRecord()]);
    const host = await installGameExtensions();
    return host.apis.get('landmarks');
}
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const descriptionKey = 'ai.mazesofmenace.phase2.map-descriptions.v1';
const descriptions = record => record.game.parts[record.game.manifest.currentLevel].extensions?.[descriptionKey];

test('runtime descriptions replace, sort, clear and detect exact no-ops', async () => {
    const api = await fresh(), rng = contexts(), turn = game.moves;
    assert.equal(typeof api.map.setDescription, 'function');
    assert.equal(await api.map.setDescription(x + 2, y, 'later', 'yellow', '!'), true);
    assert.equal(await api.map.setDescription(x + 1, y, 'earlier'), true);
    assert.deepEqual(game.level.mapDescriptions.map(entry => entry.position), [[x + 1, y], [x + 2, y]]);
    const before = structuredClone(game.level.mapDescriptions);
    const drawn = structuredClone(game.gbuf);
    assert.equal(await api.map.setDescription(x + 2, y, 'later', 'yellow', '!'), false);
    assert.deepEqual(game.level.mapDescriptions, before);
    assert.deepEqual(game.gbuf, drawn);
    assert.equal(await api.map.setDescription(x + 2, y, 'changed', null, null), true);
    assert.deepEqual(game.level.mapDescriptions[1], { position: [x + 2, y], text: 'changed' });
    assert.equal(await api.map.setDescription(x + 2, y, null), true);
    assert.equal(await api.map.setDescription(x + 2, y, null, null, null), false);
    assert.equal(await api.map.setDescription(x + 1, y, null), true);
    assert.deepEqual(game.level.mapDescriptions, []);
    assert.equal(game.moves, turn);
    assert.deepEqual(contexts(), rng);
    assert.deepEqual(getRngLog(), []);
});

test('invalid edits are atomic, including styles on a cleared description', async () => {
    const api = await fresh();
    assert.equal(typeof api.map.setDescription, 'function');
    await api.map.setDescription(x + 1, y, 'kept', 'yellow', '!');
    const before = structuredClone(game.level.mapDescriptions), drawn = structuredClone(game.gbuf), rng = contexts();
    for (const args of [
        [0, y, 'bad'], [80, y, 'bad'], [x, -1, 'bad'], [x, 21, 'bad'], [x + 0.5, y, 'bad'],
        [x, y, undefined], [x, y, ''], [x, y, 'x'.repeat(161)], [x, y, 'a\0b'],
        [x, y, 'a\nb'], [x, y, 'a\rb'], [x, y, 'bad', 'ultraviolet'],
        [x, y, 'bad', 3], [x, y, 'bad', null, ' '], [x, y, 'bad', null, 'S_missing'],
        [x, y, null, 'yellow'], [x, y, null, null, '!'],
    ]) await assert.rejects(api.map.setDescription(...args), TypeError);
    assert.deepEqual(game.level.mapDescriptions, before);
    assert.deepEqual(game.gbuf, drawn);
    assert.deepEqual(contexts(), rng);
});

test('redrawing uses the existing terrain style and farlook rules', async () => {
    const api = await fresh(), tx = x + 1, loc = game.level.at(tx, y);
    assert.equal(typeof api.map.setDescription, 'function');
    const typ = loc.typ, remembered = structuredClone(loc.remembered_glyph);
    await api.map.setDescription(tx, y, 'a painted marker', 'yellow', '!');
    assert.equal(loc.disp_ch, '!');
    assert.equal(loc.disp_color, 11);
    assert.equal(do_screen_description({ x: tx, y }, true).firstmatch, 'a painted marker');
    assert.equal(loc.typ, typ);
    assert.deepEqual(loc.remembered_glyph, remembered);
    show_glyph_cell(tx, y, 'I', 7, false, 0, { kind: 'invis' });
    assert.equal(loc.disp_ch, 'I');
    show_glyph_cell(tx, y, '^', 3, false, 0, { kind: 'cmap', cmap: cmap_names.S_arrow_trap });
    assert.equal(loc.disp_ch, '^');
    await api.map.setDescription(tx, y, null);
    assert.equal(loc.disp_ch, '.');
    assert.deepEqual(getRngLog(), []);
});

test('ordinary module turns preserve descriptions through undo, redo and fresh import', async () => {
    const mod = moduleRecord(`export function install(api) {
        api.on('end_turn', async () => {
            const stage = (api.state.get('stage') || 0) + 1;
            api.state.set('stage', stage);
            const hero = api.hero(), x = hero.x === 79 ? 78 : hero.x + 1;
            if (stage === 1) await api.map.setDescription(x, hero.y, 'a painted marker', 'yellow', '!');
            else if (stage === 2) await api.map.setDescription(x, hero.y, 'a tree marker', null, 'S_tree');
            else await api.map.setDescription(x, hero.y, null);
        });
    }`);
    const config = { seed: 42, datetime: '20000110090000', tzOffset: 0, jsModules: [mod],
        nethackrc: 'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\n'
            + 'OPTIONS=!legacy,!tutorial,!tips,!bones,pettype:none\n' };
    let { session, observation } = await createSession(config);
    let first, second, secondObservation;
    try {
        for (let i = 0; observation.phase !== 'command' && i < 8; i++) observation = await session.step(' ');
        assert.equal(observation.phase, 'command');
        assert.equal(game.extensionHost.states.get('landmarks').api.get('stage'), undefined);
        const firstObservation = await session.step('.');
        first = await session.exportLivesnap();
        assert.equal(descriptions(first).descriptions[0].text, 'a painted marker');
        secondObservation = await session.step('.');
        second = await session.exportLivesnap();
        assert.equal(descriptions(second).descriptions[0].glyph, 'S_tree');
        assert.deepEqual(await session.step('\x1a'), { ...firstObservation, rng: [], animationFrames: [] });
        assert.deepEqual(descriptions(await session.exportLivesnap()), descriptions(first));
        for (const key of '#redo\r') observation = await session.step(key);
        assert.deepEqual(observation, { ...secondObservation, rng: [], animationFrames: [] });
        await session.step('.');
        const cleared = await session.exportLivesnap();
        assert.equal(descriptions(cleared), undefined);
        assert.ok(!cleared.game.manifest.requirements.includes(descriptionKey));
    } finally { await session.close(); }
    ({ session } = await importLivesnap(first, config));
    try {
        assert.deepEqual(descriptions(await session.exportLivesnap()), descriptions(first));
        assert.deepEqual(await session.step('.'), secondObservation);
        assert.deepEqual(descriptions(await session.exportLivesnap()), descriptions(second));
    } finally { await session.close(); }
});
