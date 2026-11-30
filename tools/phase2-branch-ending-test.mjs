import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';

const read = async name => JSON.parse(await readFile(new URL('../phase2/example/' + name, import.meta.url)));
const quendor = await read('quendor.livesnap.json');
const base = await read('base.livesnap.json');
const example = await read('session.json');
const screenText = observation => observation.screen.cells.map(row => row.map(cell => cell.ch).join('')).join('\n');

for (const [name, record] of [['Quendor', quendor], ['The Foo', quendor], ['The Dungeons of Doom', base]]) {
    test(`actual quit names ${name} in the ending`, async () => {
        const { session } = await importLivesnap(record);
        try {
            // Only this article control constructs a different declaration.
            if (name === 'The Foo') game.extensionHost.registry.definitions[0].definition.displayName = name;
            const screens = [];
            let observation;
            for (const key of '#quit\ry') {
                observation = await session.step(key);
                screens.push(screenText(observation));
            }
            if (game.wizard) {
                // The wizard's default q suppresses the ending entirely.
                assert.match(screenText(observation), /Dump core\?/);
                observation = await session.step('n');
                screens.push(screenText(observation));
            }
            // Default no to disclosures and advance each final text page.
            for (let i = 0; i < 24 && observation.phase !== 'terminal'; i++) {
                observation = await session.step(' ');
                screens.push(screenText(observation));
            }
            assert.equal(observation.phase, 'terminal');
            assert.ok(screens.some(text => text.includes(`You quit in ${name} on dungeon level`)),
                `ending must name ${name}`);
        } finally { await session.close(); }
    });
}

test('original public Quendor entry records the supplied first-visit location', async () => {
    const segment = example.segments[2];
    const jsModules = quendor.config.jsModules;
    const { session } = await createSession({ ...segment.config, jsModules });
    try {
        for (const key of segment.keys.slice(0, 59)) await session.step(key);
        const locations = rows => rows.filter(row => row.text.startsWith('entered level ')).map(row => row.text);
        assert.deepEqual(locations(game.gamelog), locations(quendor.game.parts.global.history.gameLog));
        assert.deepEqual(locations(game.gamelog), ['entered level 9, Quendor']);
        assert.equal(game.dungeons[game.sokoban_dnum].dname, 'Sokoban');
    } finally { await session.close(); }
});
