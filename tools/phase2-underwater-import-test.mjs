import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { InMemoryStorage } from '../js/storage.js';

const recipe = JSON.parse(readFileSync(new URL(
    './gen-sessions/recipes/phase2-underwater-import.json', import.meta.url)));
const { name, moves, ...config } = recipe.segments[0];
const checkpoint = recipe.checkpoint;
assert.equal(moves.slice(checkpoint), 'h\x1b\x1b\x1b');
const expected = [];
let saved;
const source = await createSession(config, { storage: new InMemoryStorage() });
try {
    for (let i = 0; i < moves.length; i++) {
        const observation = await source.session.step(moves[i]);
        if (i + 1 === checkpoint) {
            assert.equal(observation.phase, 'command');
            saved = await source.session.exportLivesnap();
            const hero = saved.game.parts.global.hero;
            assert.deepEqual(hero.position, [61, 15]);
            assert.equal(hero.inWater, true);
            assert.equal(hero.polymorph.currentSpecies, 'water nymph');
            const map = saved.game.parts[saved.game.manifest.currentLevel].map;
            assert.deepEqual([60, 61, 62].map(x => map.columns.terrain[15 * map.width + x]),
                ['pool', 'pool', 'pool']);
            assert.notEqual(observation.screen.cells[16][61].ch, ' ');
        }
        if (i + 1 >= checkpoint) expected.push(observation);
    }
    assert.equal(expected.length, 5);
    assert.equal(expected[1].screen.cells[16][61].ch, ' ');
    const final = await source.session.exportLivesnap();
    assert.deepEqual(final.game.parts.global.hero.position, [60, 15]);
} finally { await source.session.close(); }

// The source ended on a different square. Keeping this same module graph is
// intentional: an importer must replace its old derived underwater position.
const failures = [];
for (const variant of ['supplied', 'missing']) {
    const record = structuredClone(saved);
    if (variant === 'missing') record.game.parts.presentation.drawnGlyphs = null;
    const original = JSON.stringify(record);
    let resumed;
    try {
        resumed = await importLivesnap(record, config, { storage: new InMemoryStorage() });
        assert.equal(JSON.stringify(record), original, `${variant}: incoming record`);
        assert.deepEqual(resumed.observation, { ...expected[0], rng: [], animationFrames: [] },
            `${variant}: restored observation`);
        const restored = await resumed.session.exportLivesnap();
        assert.deepEqual(restored.game.parts.global.rng, saved.game.parts.global.rng,
            `${variant}: all saved RNG contexts`);
        for (let i = checkpoint; i < moves.length; i++) {
            const observation = await resumed.session.step(moves[i]);
            assert.deepEqual(observation, expected[i - checkpoint + 1],
                `${variant}: full observation at boundary ${i + 1}`);
        }
    } catch (error) { failures.push(error.message.split('\n')[0]); }
    finally { if (resumed) await resumed.session.close(); }
}
assert.deepEqual(failures, [], failures.join('; '));
console.log('PASS: supplied/missing underwater imports, 10 full observations and all saved RNG contexts.');
