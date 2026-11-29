import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { getRngLog } from '../js/rng.js';

const read = name => JSON.parse(readFileSync(new URL(`phase2/${name}-inputs.json`, import.meta.url)));
const recipes = read('tourist-updates').segments.filter(({ name }) =>
    ['load-Tou-strt', 'load-Tou-fila', 'load-Tou-loca', 'quest-arrival'].includes(name));
recipes.push({ ...read('monk-locate').segments[0], name: 'Monk locate' });
recipes.push({ ...read('monk-pool').segments[0], name: 'Monk pool conversion' });

// Reach the changed levels through the same keys as the independent C traces.
// Then check a fresh import and continuation, including named NPCs and statues.
for (const { name, moves, ...config } of recipes) {
    test(`quest save preserves state and subsequent play: ${name}`, async () => {
        let session, observation, boundary, record;
        const keys = '\x12...', following = [];
        try {
            ({ session, observation } = await createSession(config));
            for (const key of moves) observation = await session.step(key);
            assert.equal(observation.phase, 'command');
            boundary = structuredClone(observation);
            const rng = [...getRngLog()];
            record = await session.exportLivesnap();
            assert.deepEqual(getRngLog(), rng);
            for (const key of keys) following.push(await session.step(key));
        } finally { await session?.close(); }

        try {
            ({ session, observation } = await importLivesnap(record));
            assert.deepEqual(observation, { ...boundary, rng: [], animationFrames: [] });
            assert.deepEqual(getRngLog(), []);
            const expected = structuredClone(record);
            expected.game.manifest.generation = String(BigInt(expected.game.manifest.generation) + 1n);
            assert.deepEqual(await session.exportLivesnap(), expected);
            for (let i = 0; i < keys.length; i++)
                assert.deepEqual(await session.step(keys[i]), following[i], `continuation ${i}`);
        } finally { await session?.close(); }
    });
}
