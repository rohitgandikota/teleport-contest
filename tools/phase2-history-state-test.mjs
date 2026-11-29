import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession } from '../phase2-adapter.mjs';
import { decodeLivesnap } from '../js/livesnap.js';
import { captureHistoryState, installHistoryState } from '../js/livesnap_history.js';
import { game, resetGame } from '../js/gstate.js';
import { GameDisplay } from '../js/game_display.js';
import { initRng, getRngLog } from '../js/rng.js';
import { resetInputState } from '../js/input.js';
import { reset_windows } from '../js/tty/wintty.js';
import { wish_history_add } from '../js/zap.js';
import { livelog_printf } from '../js/pline.js';
import { first_weapon_hit } from '../js/uhitm.js';
import { SAVE_SKIP_KEYS } from '../js/save.js';
import { LL_CONDUCT, LL_SPOILER, LL_ARTIFACT } from '../js/const.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const contract = { schema: read('phase2/state/livesnap.schema.json'),
    registry: read('phase2/state/nethack-5.0.0.json') };
const registry = contract.registry;
const external = ['base', 'quendor'].map(name =>
    decodeLivesnap(read(`phase2/example/${name}.livesnap.json`), contract).global.history);
const example = read('phase2/example/session.json');
const rng = () => structuredClone([game.coreCtx, game.dispCtx, getRngLog()]);
function setup() {
    resetGame(); reset_windows(); resetInputState(); initRng(17);
    game.nhDisplay = new GameDisplay(null);
    game.iflags.window_inited = true;
    game.flags = {}; game.program_state = {}; game.moves = 37;
}

test('the ordinary official base example produces its entire supplied history', async () => {
    const { config, keys } = example.segments[0];
    const { session } = await createSession(config);
    try {
        for (const key of keys) await session.step(key);
        assert.deepEqual(captureHistoryState(registry), external[0]);
    } finally { await session.close(); }
});

test('both external histories install without changing pixels, RNG or source data', () => {
    for (const history of external) {
        setup();
        const before = { history: structuredClone(history), rng: rng(),
            screen: structuredClone(game.nhDisplay.grid) };
        installHistoryState(history, registry);
        assert.deepEqual(captureHistoryState(registry), history);
        assert.deepEqual(rng(), before.rng);
        assert.deepEqual(game.nhDisplay.grid, before.screen);
        livelog_printf(LL_CONDUCT, 'another event');
        assert.equal(captureHistoryState(registry).gameLog.at(-1).text, 'another event');
        assert.deepEqual(history, before.history);
    }
});

test('all history fields retain non-neutral values, ordered flags and historical identities', () => {
    setup();
    const history = { ...structuredClone(external[0]),
        repeatSuppressionMessage: 'A trailing space: ',
        lastMessageKind: 'not a specific message', lastHidingMonster: 'monster:4294967295',
        whatDoesIntroShown: true, versionInformationInitialized: true, simpleOptionsHelpEnabled: true,
        warningArtifactVisibleMonsterCount: 7, autoSelectHintWithoutConfirmationCount: 9,
        autoSelectHintWithConfirmationCount: 11, returningWeaponMessageCooldownMove: '4294967300',
        elementalSiegeMessageCooldownMove: '4294967301', lastCannibalismCheckMove: '4294967302',
        nextCleaverSweepDirection: 'clockwise', pendingDelayedShapeChange: 'lycanthropy',
        lastMentionedDecor: 'ice', wishHistory: ['dagger', 'food ration'],
        gameLog: [
            { move: '4294967303', text: 'all flags', attributes: registry.enums.gameLogAttribute.map(a => a.key) },
            { move: '4294967303', text: 'same turn, later event', attributes: [] },
        ],
    };
    installHistoryState(history, registry);
    assert.deepEqual(captureHistoryState(registry), history);
    assert.equal(game.iflags.last_msg, 12);
    assert.equal(game.mvl_change, 2);
    assert.equal(game.gamelog[0].flags, 65535);
    assert.equal(game.gamelog[1].flags, 0);
    game.moves = 4294967310;
    livelog_printf(LL_ARTIFACT | LL_CONDUCT, 'large absolute move');
    assert.deepEqual(captureHistoryState(registry).gameLog.at(-1),
        { move: '4294967310', text: 'large absolute move', attributes: ['conduct', 'artifact'] });
    for (const kind of contract.schema.$defs.historyState.properties.lastMessageKind.enum) {
        installHistoryState({ ...history, lastMessageKind: kind }, registry);
        assert.equal(captureHistoryState(registry).lastMessageKind, kind);
    }
    installHistoryState({ ...history, pendingDelayedShapeChange: 'polymorph' }, registry);
    assert.equal(game.mvl_change, 1);
});

test('unrepresentable history rejects atomically before overwriting a live owner', () => {
    setup(); installHistoryState(external[0], registry);
    const before = captureHistoryState(registry);
    for (const bad of [
        { returningWeaponMessageCooldownMove: '9007199254740993' },
        { lastHidingMonster: 'monster:4294967296' },
        { gameLog: [{ move: '9007199254740993', text: 'large', attributes: [] }] },
        { messageRecallOffset: 100 },
    ]) {
        assert.throws(() => installHistoryState({ ...external[1], ...bad }, registry), /history|recall/);
        assert.deepEqual(captureHistoryState(registry), before);
    }
    game.iflags.last_msg = 13;
    assert.throws(() => captureHistoryState(registry), /lastMessageKind/);
});

test('wizard wishes use a bounded prefix-deduplicated chronological ring', () => {
    setup();
    wish_history_add('dagger');
    assert.equal(game.wish_history, undefined, 'ordinary wishes are not retained');
    game.wizard = true;
    wish_history_add('DaGgEr'); wish_history_add('dagger named One');
    wish_history_add('dag'); // The comparison is asymmetric: the older entry is the prefix.
    assert.deepEqual(game.wish_history, ['DaGgEr', 'dag']);
    for (let i = 0; i < 23; i++) wish_history_add(`wish ${i};`);
    assert.deepEqual(game.wish_history, Array.from({ length: 20 }, (_, i) => `wish ${i + 3};`));
    wish_history_add(''); wish_history_add('blocked by the empty prefix');
    assert.equal(game.wish_history.at(-1), '');
    assert.equal(game.wish_history.length, 20);
    for (const key of ['wish_history', '_lua_ver_known']) assert.ok(SAVE_SKIP_KEYS.has(key));
});

test('native conduct producers retain flags and the chronicle hides spoilers outside debug mode', async () => {
    for (const wizard of [false, true]) {
        const { session } = await createSession({ seed: 1, datetime: '20000110090000',
            nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
                + 'align:neutral,!legacy,!tutorial' + (wizard ? ',playmode:debug' : '') + '\n' });
        try {
            first_weapon_hit(game.u.uwep);
            assert.equal(game.gamelog.at(-1).flags, LL_CONDUCT);
            assert.match(game.gamelog.at(-1).text, /first time/);
            game.gamelog = [{ flags: LL_SPOILER, turn: 37, text: 'secret event' }];
            const current = await session.step('v');
            const text = current.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');
            assert.match(text, /Logged events:/);
            if (wizard) assert.match(text, /37: secret event/);
            else {
                assert.match(text, / none/);
                assert.doesNotMatch(text, /secret event/);
            }
            assert.equal((await session.step(' ')).phase, 'command');
        } finally { await session.close(); }
    }
});

test('real wish menus and journal continuation survive history reinstalls', async () => {
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
            + 'align:neutral,!legacy,!tutorial,playmode:debug\n' };
    let restores = 0;
    async function trace(restore) {
        const { session, observation } = await createSession(config);
        const output = [];
        try {
            let current = observation;
            for (const key of [...'\x17food ration\n\x17dagger\nm\x17a\x17nothing\n#version\n  v ', null]) {
                output.push(current);
                if (restore && current.phase === 'command') {
                    const history = captureHistoryState(registry), before = rng();
                    await session.restoreCommandBoundary(() => installHistoryState(history, registry));
                    assert.deepEqual(captureHistoryState(registry), history);
                    assert.deepEqual(rng(), before); restores++;
                }
                if (key !== null) current = await session.step(key);
            }
            assert.deepEqual(game.wish_history, ['food ration', 'dagger']);
            assert.ok(output.some(o => o.screen.cells.some(row =>
                row.map(c => c.ch).join('').includes('Wish what?'))));
            assert.equal(game._lua_ver_known, true);
            assert.deepEqual(game.gamelog.map(entry => entry.flags), [2, 33, 1, 1, 1]);
        } finally { await session.close(); }
        return output;
    }
    assert.deepEqual(await trace(true), await trace(false));
    assert.ok(restores >= 5);
    console.log(JSON.stringify({ historyStateRestores: restores }));
});
