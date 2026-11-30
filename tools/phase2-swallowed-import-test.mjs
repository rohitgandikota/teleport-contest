import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { InMemoryStorage } from '../js/storage.js';

const recipe = JSON.parse(readFileSync(new URL(
    './gen-sessions/recipes/phase2-swallowed-import.json', import.meta.url)));
let compared = 0;
for (let index = 0; index < recipe.segments.length; index++) {
    const { name, moves, ...config } = recipe.segments[index];
    const checkpoint = recipe.checkpoints[index], expected = [];
    assert.equal(moves.slice(checkpoint, checkpoint + 4), '.\x1b\x1b\x1b');
    let saved;
    const source = await createSession(config, { storage: new InMemoryStorage() });
    try {
        for (let i = 0; i < moves.length; i++) {
            const observation = await source.session.step(moves[i]);
            if (i + 1 === checkpoint) {
                assert.equal(observation.phase, 'command', `${name}: source checkpoint`);
                saved = await source.session.exportLivesnap();
                const hero = saved.game.parts.global.hero;
                assert.deepEqual(hero.position, recipe.beforePositions[index]);
                assert.equal(hero.swallowing.active ?? false, recipe.swallowed[index]);
            }
            if (i + 1 >= checkpoint && i + 1 <= checkpoint + 4) expected.push(observation);
            if (i + 1 === checkpoint + 4) {
                assert.equal(observation.phase, 'command', `${name}: source suffix`);
                const after = await source.session.exportLivesnap();
                assert.deepEqual(after.game.parts.global.hero.position, recipe.afterPositions[index]);
                assert.equal(after.game.parts.global.hero.swallowing.active ?? false, recipe.swallowed[index]);
            }
        }
        assert.equal(expected.length, 5);
        if (index === 0) {
            const final = await source.session.exportLivesnap();
            assert.equal(final.game.parts.global.hero.swallowing.active, true);
            assert.notDeepEqual(final.game.parts.global.hero.position, recipe.beforePositions[index]);
        }
    } finally { await source.session.close(); }

    // The same module graph retains the source's final swallowed coordinates.
    // Import must establish the saved position before the next carried move.
    for (const variant of ['supplied', 'missing']) {
        const record = structuredClone(saved);
        if (variant === 'missing') record.game.parts.presentation.drawnGlyphs = null;
        const original = JSON.stringify(record);
        const resumed = await importLivesnap(record, config, { storage: new InMemoryStorage() });
        try {
            assert.equal(JSON.stringify(record), original, `${name}/${variant}: incoming record`);
            assert.deepEqual(resumed.observation, { ...expected[0], rng: [], animationFrames: [] });
            const restored = await resumed.session.exportLivesnap();
            assert.deepEqual(restored.game.parts.global.rng, saved.game.parts.global.rng);
            compared++;
            for (let i = 0; i < 4; i++) {
                const observation = await resumed.session.step(moves[checkpoint + i]);
                assert.deepEqual(observation, expected[i + 1],
                    `${name}/${variant}: full observation at boundary ${checkpoint + i + 1}`);
                compared++;
            }
        } finally { await resumed.session.close(); }
    }
}
console.log(`PASS: swallowed movement and two controls, ${compared} full observations, supplied/missing imports and saved RNG contexts.`);
