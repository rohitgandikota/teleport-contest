import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { NUM_OBJECTS } from '../js/objects_data.js';
import { NUMMONS } from '../js/monst_data.js';

async function sources(directory, prefix = '') {
    const files = {};
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = prefix + entry.name;
        if (entry.isDirectory()) Object.assign(files,
            await sources(new URL(entry.name + '/', directory), path + '/'));
        else if (path === 'module.json' || path.endsWith('.mjs'))
            files[path] = await readFile(new URL(entry.name, directory), 'utf8');
    }
    return files;
}

const example = JSON.parse(await readFile(new URL('../phase2/example/session.json', import.meta.url)));
const segment = example.segments[2];
const jsModules = await Promise.all(segment.config.jsModules.map(async mod => ({
    id: mod.id, entry: mod.entry,
    files: await sources(new URL('../phase2/' + mod.source, import.meta.url)),
})));
const config = { ...segment.config, jsModules };
// The supplied example flattens its streams. Segment 3 starts at screen 11
// and RNG call 2907. This prefix reaches the first lever approach after level
// adjustment, wizard teleport and movement outside the Mirror Box.
const keys = segment.keys.slice(0, 57);
// The worked example uses its own Reference banner. The pinned C build's
// banner has separate exact recordings. Do not replace it with example text.
const bannerRows = new Map([[0, 6], [2, 6], [3, 6], [4, 6], [15, 0]]);
const withoutBanner = (screen, i) => screen.cells.filter((row, y) => y !== bannerRows.get(i));
let referenceScreens = 0, cursors = 0;

async function enterBranch() {
    const { session, observation } = await createSession(config);
    const observations = [observation];
    try {
        for (const key of keys) observations.push(await session.step(key));
        for (const [i, actual] of observations.entries()) {
            const expected = example.reference.screens[11 + i];
            assert.deepEqual(actual.animationFrames, [], `frames at ${i}`);
            assert.deepEqual(actual.screen.cursor, expected.cursor, `cursor at ${i}`);
            assert.deepEqual(withoutBanner(actual.screen, i), withoutBanner(expected, i), `cells at ${i}`);
            if (!bannerRows.has(i)) referenceScreens++;
            cursors++;
        }
        const rng = observations.flatMap(observation => observation.rng);
        assert.equal(rng.length, 2523);
        assert.deepEqual(rng, example.reference.rng.slice(2907, 5430));
        assert.equal(observations.at(-1).phase, 'command');
        assert.deepEqual(game.u.uz, { dnum: game.sokoban_dnum, dlevel: 5 });
        assert.equal(game.extensionHost.apis.get('quendor').hero().level, 'colossal-cave');
        assert.equal(game.dungeons[game.sokoban_dnum].dname, 'Sokoban');
        assert.equal(game.objects.length, NUM_OBJECTS + 7); // Six types and the terminator.
        assert.equal(game.mons.length, NUMMONS + 6); // Five types and the terminator.
        assert.equal(game.extensionHost.apis.get('quendor').state.get('mirror_complete'), false);
        game.extensionHost.apis.get('quendor').state.set('mirror_complete', true);
        return observations;
    } finally { await session.close(); }
}

const first = await enterBranch();
// A subsequent ordinary launch retains no registered types, state or builders.
{
    const { session } = await createSession({ ...example.segments[0].config, jsModules });
    try {
        await session.step(' ');
        assert.equal(game.extensionHost.registry.modules.length, 0);
        assert.equal(game.extensionHost.states.size, 0);
        assert.equal(game.extensionHost.builders.size, 0);
        assert.equal(game.objects.length, NUM_OBJECTS + 1);
        assert.equal(game.mons.length, NUMMONS + 1);
    } finally { await session.close(); }
}
assert.deepEqual(await enterBranch(), first, 'fresh enabled game after disabled game');
console.log(JSON.stringify({ passed: true, boundaries: 116, exactScreens: referenceScreens,
    exactCursors: cursors, rngCallsPerEnabledGame: 2523, sequentialGames: 3,
    bannerRowsExcluded: 10, scope: 'Public startup through first lever approach; box movement, saves and undo pending.' }, null, 2));
