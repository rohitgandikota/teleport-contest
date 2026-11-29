import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { decodeLivesnap } from '../js/livesnap.js';
import { game } from '../js/gstate.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const contract = { schema: read('phase2/state/livesnap.schema.json'),
    registry: read('phase2/state/nethack-5.0.0.json') };
const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!tutorial,!legacy\n' };

async function checkSave(session, enabled, mode) {
    assert.equal(!!game.iflags.perm_invent, enabled);
    const record = await session.exportLivesnap();
    const display = decodeLivesnap(record, contract).presentation.displayOptions;
    assert.equal(display.persistentInventory, enabled);
    assert.equal(display.persistentInventoryMode, mode);
    return record;
}

test('configured inventory preferences survive a fresh public import', async () => {
    const cases = [
        ['', false, 'none'],
        ['OPTIONS=perm_invent\n', true, 'none'],
        ['OPTIONS=perminv_mode:full\n', true, 'full including gold'],
        ['OPTIONS=perminv_mode:in-use\n', true, 'items in use'],
        ['OPTIONS=perminv_mode:full\nOPTIONS=!perm_invent\n', false, 'full including gold'],
        ['OPTIONS=!perminv_mode\n', false, 'none'],
    ];
    for (const [options, enabled, mode] of cases) {
        let { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc + options });
        let record;
        try {
            assert.equal(observation.phase, 'command');
            record = await checkSave(session, enabled, mode);
        } finally { await session.close(); }
        const imported = await importLivesnap(record);
        session = imported.session;
        try {
            assert.deepEqual(imported.observation.screen, observation.screen);
            assert.deepEqual(imported.observation.rng, []);
            const again = await checkSave(session, enabled, mode);
            assert.deepEqual(again.game.parts, record.game.parts);
        } finally { await session.close(); }
    }
});

test('menu toggles initialize the mode once and preserve it while disabled', async () => {
    const { session } = await createSession(config);
    try {
        for (const enabled of [true, false, true]) {
            let observation;
            // Full options page 3, perm_invent, accept, acknowledge redraw.
            for (const key of 'mO  s\r ') observation = await session.step(key);
            assert.equal(observation.phase, 'command');
            await checkSave(session, enabled, 'all except gold');
        }
    } finally { await session.close(); }
});
