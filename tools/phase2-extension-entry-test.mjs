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
// and RNG call 2907. This prefix pulls the first lever after level adjustment,
// wizard teleport and movement outside the Mirror Box. Undo is the next key.
const keys = segment.keys.slice(0, 59);
// The worked example uses its own Reference banner. The pinned C build's
// banner has separate exact recordings. Do not replace it with example text.
const bannerRows = new Map([[0, 6], [2, 6], [3, 6], [4, 6], [15, 0]]);
const withoutBanner = (screen, i) => screen.cells.filter((row, y) => y !== bannerRows.get(i));
let referenceScreens = 0, cursors = 0, frames = 0;

async function enterBranch() {
    const { session, observation } = await createSession(config);
    const observations = [observation];
    try {
        for (const key of keys) observations.push(await session.step(key));
        const displayed = observations.flatMap(o => [...o.animationFrames, o.screen]);
        for (const [i, actual] of displayed.entries()) {
            const expected = example.reference.screens[11 + i];
            assert.deepEqual(actual.cursor, expected.cursor, `cursor at ${i}`);
            assert.deepEqual(withoutBanner(actual, i), withoutBanner(expected, i), `cells at ${i}`);
            if (!bannerRows.has(i)) referenceScreens++;
            cursors++;
        }
        const rng = observations.flatMap(observation => observation.rng);
        assert.equal(rng.length, 2557);
        assert.deepEqual(rng, example.reference.rng.slice(2907, 5464));
        const animation = observations.flatMap(o => o.animationFrames);
        assert.equal(animation.length, 5);
        frames += animation.length;
        assert.equal(observations.at(-1).phase, 'command');
        assert.deepEqual(game.u.uz, { dnum: game.sokoban_dnum, dlevel: 5 });
        assert.equal(game.extensionHost.apis.get('quendor').hero().level, 'colossal-cave');
        assert.equal(game.extensionHost.apis.get('quendor').state.get('box_slot'), 2);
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
console.log(JSON.stringify({ passed: true, boundaries: 120, exactScreens: referenceScreens,
    exactCursors: cursors, animationFrames: frames, rngCallsPerEnabledGame: 2557, sequentialGames: 3,
    bannerRowsExcluded: 10, scope: 'Public startup through first lever and its animation; later puzzles, saves and undo pending.' }, null, 2));
