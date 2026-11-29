// Constructed source controls for process-static message gates in C.
import assert from 'node:assert/strict';
import { runSegment } from '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { elemental_clog } from '../js/mon.js';
import { m_throw } from '../js/mthrowu.js';
import { makemon } from '../js/makemon.js';
import { mksobj, add_to_minv } from '../js/mkobj.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES, MMFLAGS } from '../js/monst_data.js';
import { ROOM, W_WEP } from '../js/const.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { gamestate_encode, gamestate_decode } from '../js/save.js';

const config = { seed: 1, datetime: '20000110090000', moves: '',
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial\n' };
let checks = 0;
const equal = (actual, expected, message) => {
    assert.deepEqual(actual, expected, message);
    checks++;
};
async function fresh() {
    await runSegment(config);
    // Complete setup, then exercise the actual owners with constructed inputs.
    game._preNhgetchHook = null;
    game.nhDisplay.readKey = async () => 32;
    game.level.monsters = [];
    game.level.monAt = new Map();
}
function clearMessage() {
    game._pending_message = game._toplines = '';
    game._toplin = game._topl_cury = game._topl_curx = 0;
}
async function siege(move) {
    clearMessage();
    game.moves = move;
    initRng(1); enableRngLog();
    await elemental_clog({}); // Astral, with no alternative monster to move.
    return { text: game._toplines, rng: getRngLog().slice() };
}
async function returning(move) {
    clearMessage();
    game.moves = move;
    for (let x = 10; x <= 12; x++) game.level.at(x, 10).typ = ROOM;
    game.level.monsters = [];
    game.level.monAt = new Map();
    const monster = makemon(game.mons[PMNAMES.PM_ORC], 10, 10, MMFLAGS.NO_MINVENT);
    assert.ok(monster);
    const weapon = mksobj(ONAMES.AKLYS, false, false);
    add_to_minv(monster, weapon);
    monster.mw = weapon;
    weapon.owornmask = W_WEP;
    initRng(1); enableRngLog();
    await m_throw(monster, 10, 10, 1, 0, 1, weapon);
    equal(monster.mw, weapon, 'tethered weapon actually returns and is rewielded');
    return { text: game._toplines, rng: getRngLog().slice() };
}

await fresh();
game.u.uz = { ...game.astral_level };
const firstSiege = await siege(10);
equal(firstSiege, { text: 'You feel besieged.', rng: [] }, 'first siege reports without a chance draw');
equal(await siege(210), { text: '', rng: [] }, '200-move boundary is still suppressed');
const expired = await siege(211);
equal(expired.rng.length, 1, '201st move consumes the message chance');
equal(game.elemental_clog_msgmv, 211, 'gate records the move even if its chance fails');
// Install a prior native owner value, as a continuous restore will do.
game.elemental_clog_msgmv = 10;
equal(await siege(211), expired, 'restoring the cooldown reproduces the chance and message');
await fresh();
game.u.uz = { ...game.astral_level };
equal(await siege(10), firstSiege, 'a later game starts with its own siege gate');

await fresh();
const firstReturn = await returning(10);
assert.match(firstReturn.text, /returns to .* hand!/); checks++;
equal(game.do_not_annoy, 10, 'return gate records its actual report move');
const suppressed = await returning(510);
equal(suppressed.text, '', '500-move boundary is still suppressed');
equal(suppressed.rng, firstReturn.rng, 'return message suppression draws no extra RNG');
const lateReturn = await returning(511);
equal(lateReturn, firstReturn, '501st move reports again');
game.do_not_annoy = 10;
equal(await returning(511), lateReturn, 'restoring the cooldown reproduces the return report');
await fresh();
equal(await returning(10), firstReturn, 'a later game starts with its own return gate');

// Continuous state owns these values, but traditional C disk saves omit them.
const disk = gamestate_decode(gamestate_encode({
    do_not_annoy: 77, elemental_clog_msgmv: 88, moves: 99,
}));
equal(disk, { moves: 99 }, 'traditional save path excludes process-static cooldowns');
console.log(JSON.stringify({ passed: true, checks,
    scope: 'Constructed native owner checks, including actual projectile return and sequential games.' }, null, 2));
