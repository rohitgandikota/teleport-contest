import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';

const example = JSON.parse(readFileSync(new URL('../phase2/example/quendor.livesnap.json', import.meta.url)));
const moduleKey = 'ai.mazesofmenace.phase2.modules.v1';

// Only the declared completion value changes. The supplied save reaches the
// real Quendor floor and the ordinary overview command renders its status.
for (const value of [false, true, null, 'true']) {
    test(`overview completion requires the boolean true, got ${JSON.stringify(value)}`, async () => {
        const record = structuredClone(example);
        record.game.parts.global.extensions[moduleKey].moduleState.quendor.mirror_complete = value;
        const { session } = await importLivesnap(record);
        try {
            const state = game.extensionHost.states.get('quendor').api;
            assert.deepEqual(state.get('mirror_complete'), value);
            const rng = structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
            let observation;
            for (const key of '#overview\r') observation = await session.step(key);
            const text = observation.screen.cells.map(row => row.map(cell => cell.ch).join('')).join('\n');
            assert.match(text, /Quendor/);
            assert.match(text, value === true ? /\bSolved\./ : /\bUnsolved\./);
            assert.deepEqual(state.get('mirror_complete'), value);
            assert.deepEqual([game.coreCtx, game.dispCtx, game.luaCtx], rng);
            assert.deepEqual(getRngLog(), []);
        } finally { await session.close(); }
    });
}
