import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/jsmain.js';
import { game, resetGame } from '../js/gstate.js';
import { GameMap } from '../js/game.js';
import { waterbody_name } from '../js/pager.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { MOAT, POOL, ICE, DRAWBRIDGE_UP, DB_MOAT } from '../js/const.js';
import { PMNAMES } from '../js/monst_data.js';

function setup(names) {
    resetGame();
    game.level = new GameMap();
    game.u = { uz: { dnum: 3, dlevel: 3 }, uprops: {} };
    game.sp_levchn = [{ proto: 'flood-dam-3', dlevel: { ...game.u.uz } }];
    game.extensionHost = { registry: { definitions: [{ owner: 'water', definition: {
        levels: [{ id: 'flood-dam-3', waterNames: names }],
    } }] } };
    for (const column of game.level.locations) for (const cell of column) cell.typ = MOAT;
    initRng(31); enableRngLog();
}

test('declared deep-water names use ordered inclusive absolute areas', () => {
    setup([{ name: 'reservoir', area: [51, 0, 79, 20] }, { name: 'river' }]);
    for (const [x, y, name] of [[50, 0, 'river'], [51, 0, 'reservoir'],
        [79, 20, 'reservoir'], [50, 20, 'river']])
        assert.equal(waterbody_name(x, y), name);
    game.level.at(52, 5).typ = DRAWBRIDGE_UP;
    game.level.at(52, 5).drawbridgemask = DB_MOAT;
    assert.equal(waterbody_name(52, 5), 'reservoir');
    assert.deepEqual(getRngLog(), []);
});

test('unmatched declarations and other terrain keep native descriptions', () => {
    setup([{ name: 'river', area: [10, 5, 20, 10] }]);
    assert.equal(waterbody_name(9, 5), 'moat');
    assert.equal(waterbody_name(10, 5), 'river');
    game.level.at(10, 5).typ = POOL;
    assert.equal(waterbody_name(10, 5), 'pool of water');
    game.level.at(10, 5).typ = ICE;
    assert.equal(waterbody_name(10, 5), 'ice');
    assert.equal(waterbody_name(0, 5), 'drink');
    assert.deepEqual(getRngLog(), []);
});

test('unrelated levels and games without a replacement retain C water names', () => {
    setup([{ name: 'river' }]);
    game.sp_levchn[0].proto = 'native-level';
    assert.equal(waterbody_name(10, 5), 'moat');
    game.medusa_level = { ...game.u.uz };
    assert.equal(waterbody_name(10, 5), 'shallow sea');
    delete game.medusa_level;
    game.juiblex_level = { ...game.u.uz };
    assert.equal(waterbody_name(10, 5), 'swamp');
    delete game.juiblex_level;
    game.urole = { mnum: PMNAMES.PM_SAMURAI }; game.qstart_level = { ...game.u.uz };
    assert.equal(waterbody_name(10, 5), 'pond');
    game.extensionHost = null; game.urole = {};
    assert.equal(waterbody_name(10, 5), 'moat');
    assert.deepEqual(getRngLog(), []);
});

test('hallucinated liquid descriptions and display draws ignore declared names', () => {
    const names = [{ name: 'river' }];
    const sample = enabled => {
        setup(enabled ? names : undefined); game.u.uprops.HALLUC = 20;
        const description = waterbody_name(10, 5);
        return { description, rng: getRngLog(), core: game.coreCtx, display: game.dispCtx };
    };
    assert.deepEqual(sample(true), sample(false));
});
