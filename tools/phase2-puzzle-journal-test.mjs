import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from '../js/gstate.js';
import { deltrap, maybe_finish_sokoban } from '../js/trap.js';
import { PIT, HOLE, LL_MINORAC, LL_DUMP } from '../js/const.js';
import { getRngLog } from '../js/rng.js';
import { setup, x, y } from './half-damage-intrinsic-setup.mjs';

async function puzzle(name, ordinal = 1) {
    await setup();
    if (name) game.extensionHost.registry.definitions.push({
        owner: 'journal', definition: { nativeRole: 'sokoban', displayName: name },
    });
    const dnum = game.sokoban_dnum;
    game.u.uz = { dnum, dlevel: game.dungeons[dnum].entry_lev - ordinal + 1 };
    game.level.flags.sokoban_rules = 1;
    game.gamelog = [];
    game.level.traps = [
        { tx: x, ty: y, ttyp: PIT, conjoined: 0 },
        { tx: x + 1, ty: y, ttyp: HOLE, conjoined: 0 },
        { tx: x + 2, ty: y, ttyp: PIT, conjoined: 0, madeby_u: 1 },
    ];
}

for (const name of [null, 'Quendor', 'The Foo']) {
    for (const [ordinal, suffix] of [[1, 'st'], [2, 'nd'], [3, 'rd'], [4, 'th']]) {
        test(`${name ?? 'Sokoban'}: the last original pit logs the ${ordinal}${suffix} floor once`, async () => {
            await puzzle(name, ordinal);
            const turn = game.moves;
            deltrap(game.level.traps[0]);
            assert.equal(game.level.flags.sokoban_rules, 1);
            assert.deepEqual(game.gamelog, []);
            deltrap(game.level.traps[0]);
            assert.equal(game.level.flags.sokoban_rules, 0);
            assert.deepEqual(game.gamelog, [{ flags: LL_MINORAC | LL_DUMP, turn,
                text: `completed ${ordinal}${suffix} ${name === 'The Foo' ? 'Foo' : name ?? 'Sokoban'} level` }]);
            // A remaining hero-made pit does not prevent completion, and
            // deleting it afterwards must not create a second achievement.
            deltrap(game.level.traps[0]);
            maybe_finish_sokoban();
            assert.equal(game.gamelog.length, 1);
            assert.equal(game.moves, turn);
            assert.deepEqual(getRngLog(), []);
        });
    }
}

for (const duringCreation of [false, true]) {
    test(`no journal event outside an active puzzle, duringCreation=${duringCreation}`, async () => {
        await puzzle('Quendor');
        game.level.traps = [];
        game.level.flags.sokoban_rules = duringCreation ? 1 : 0;
        game.in_mklev = duringCreation;
        maybe_finish_sokoban();
        assert.deepEqual(game.gamelog, []);
        assert.equal(game.level.flags.sokoban_rules, duringCreation ? 1 : 0);
        assert.deepEqual(getRngLog(), []);
    });
}
