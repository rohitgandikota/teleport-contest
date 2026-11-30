// Native disappearance controls, src/mon.c:2747,3280 and steal.c:814,858.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup, seed, x, y } from './half-damage-intrinsic-setup.mjs';
import { game } from '../js/gstate.js';
import { makemon } from '../js/makemon.js';
import { mksobj } from '../js/mkobj.js';
import { mpickobj } from '../js/steal.js';
import { mongone, m_at } from '../js/mon.js';
import { begin_burn } from '../js/timeout.js';
import { set_levltyp } from '../js/mkmaze.js';
import { getRngLog } from '../js/rng.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES } from '../js/monst_data.js';
import { OBJ_FLOOR } from '../js/obj.js';
import { NO_MINVENT, MM_NOMSG, POOL, MON_DETACH, TERRAIN_FALLOUT_MASK } from '../js/const.js';

async function carrier() {
    await setup();
    const mon = await makemon(game.mons[PMNAMES.PM_HUMAN], x + 1, y, NO_MINVENT | MM_NOMSG);
    assert.ok(mon);
    assert.equal(mon.minvent?.length || 0, 0);
    return mon;
}

for (const wet of [false, true]) {
    test(`disappearance drops the lit Candelabrum onto ${wet ? 'water' : 'dry ground'}`, async () => {
        const mon = await carrier();
        const obj = mksobj(ONAMES.CANDELABRUM_OF_INVOCATION, false, false);
        obj.spe = 7;
        obj.age = 100;
        await mpickobj(mon, obj);
        await begin_burn(obj, false);
        assert.equal(obj.lamplit, 1);
        assert.ok(obj.timed);
        obj.dknown = 0;
        if (wet) assert.equal(set_levltyp(mon.mx, mon.my, POOL), true);
        seed(17);
        const turn = game.moves;
        await mongone(mon);
        assert.equal(obj.where, OBJ_FLOOR);
        assert.ok(game.level.objects.includes(obj));
        assert.equal(obj.dknown, 1, 'native distant_name observes a nearby dropped item');
        assert.equal(!!obj.lamplit, !wet, 'native floor effects extinguish the candles in water');
        assert.equal(!!obj.timed, !wet);
        assert.equal(game.moves, turn);
        assert.deepEqual(getRngLog(), []);
        assert.equal(m_at(mon.mx, mon.my), null);
    });
}

test('detaching a monster clears pending terrain fallout without advancing play', async () => {
    const mon = await carrier();
    const previous = mon.mstate || 0;
    mon.mstate = previous | TERRAIN_FALLOUT_MASK;
    const turn = game.moves, xp = game.u.uexp, purge = game.iflags.purge_monsters || 0;
    seed(17);
    await mongone(mon);
    assert.equal(mon.mstate, (previous & ~TERRAIN_FALLOUT_MASK) | MON_DETACH);
    assert.equal(game.iflags.purge_monsters, purge + 1);
    assert.equal(game.moves, turn);
    assert.equal(game.u.uexp, xp);
    assert.deepEqual(getRngLog(), []);
    assert.ok(game.level.monsters.includes(mon), 'native purge owns final list removal');
});
