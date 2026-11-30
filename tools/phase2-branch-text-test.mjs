import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from '../js/gstate.js';
import { stairs_description } from '../js/stairs.js';
import { describe_level } from '../js/botl.js';
import { depth } from '../js/dungeon.js';
import { test_move } from '../js/hack.js';
import { topten } from '../js/topten.js';
import { captureScreen } from '../js/phase2_session.js';
import { getRngLog } from '../js/rng.js';
import { HWALL, W_NONPASSWALL, DO_MOVE, QUIT } from '../js/const.js';
import { setup, clearMessages, messages, x, y } from './half-damage-intrinsic-setup.mjs';

// Constructed metadata controls over ordinary native startup. These isolate
// the required sentence names without changing the internal dungeon identity.
async function namedBranch(displayName) {
    await setup();
    if (displayName) game.extensionHost.registry.definitions.push({
        owner: 'names', definition: { nativeRole: 'sokoban', displayName },
    });
    return { dnum: game.sokoban_dnum, dlevel: 1 };
}

for (const name of [null, 'Quendor', 'The Foo']) {
    const title = name ?? 'Sokoban';
    const sentence = name === 'The Foo' ? 'the Foo' : title;
    const adjective = name === 'The Foo' ? 'Foo' : title;

    test(`${title}: known stairs and annotation descriptions use the branch title`, async () => {
        const branch = await namedBranch(name);
        game.u.uz = { dnum: 0, dlevel: 6 };
        const stair = { tolev: branch, up: true, isladder: false, u_traversed: true };
        assert.equal(stairs_description(stair, true), `branch staircase up to ${sentence}`);
        assert.equal(describe_level(2, branch).text, `level ${depth(branch)}, ${sentence}`);
        assert.equal(stairs_description({ ...stair, u_traversed: false }, true), 'staircase up');
        assert.equal(describe_level(2, game.u.uz).text, 'level 6, the Dungeons of Doom');
        assert.equal(game.dungeons[branch.dnum].dname, 'Sokoban');
        assert.deepEqual(getRngLog(), []);
    });

    test(`${title}: wall refusal drops a leading article before the noun`, async () => {
        const branch = await namedBranch(name);
        game.u.uz = branch;
        game.u.uprops.PASSES_WALLS = 1;
        Object.assign(game.level.at(x + 1, y), { typ: HWALL, wall_info: W_NONPASSWALL });
        clearMessages();
        assert.equal(await test_move(x, y, 1, 0, DO_MOVE), false);
        assert.equal(messages().trim(), `The ${adjective} walls resist your ability.`);
        assert.deepEqual(getRngLog(), []);
    });

    test(`${title}: high-score text uses the replacement without changing the score record`, async () => {
        const branch = await namedBranch(name);
        game.u.uz = branch;
        game.wizard = game.discover = false;
        game.u.urexp = 12;
        game.killer = { format: 2, name: 'quit' };
        game.iflags.window_inited = false;
        game.ttyDisplay = null;
        game.rawPrintPosition = null;
        await topten(QUIT);
        const text = captureScreen(game.nhDisplay).cells.map(row => row.map(cell => cell.ch).join('')).join('\n');
        assert.ok(text.includes(`quit in ${title}`), text);
        assert.equal(game.topten_record[0].deathdnum, game.sokoban_dnum);
        assert.equal(game.dungeons[game.sokoban_dnum].dname, 'Sokoban');
        assert.deepEqual(getRngLog(), []);
    });
}
