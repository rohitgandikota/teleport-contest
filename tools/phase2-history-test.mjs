import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession } from '../phase2-adapter.mjs';
import { game, resetGame } from '../js/gstate.js';
import { GameDisplay } from '../js/game_display.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { pushKeys, resetInputState } from '../js/input.js';
import { reset_windows } from '../js/tty/wintty.js';
import { display_nhwindow_message } from '../js/display.js';
import { getlin } from '../js/cmd.js';
import { update_topl, remember_topl, putmsghistory, tty_yn_function,
    show_topl_nohistory, capture_message_history, install_message_history } from '../js/tty/topl.js';
import { SAVE_SKIP_KEYS } from '../js/save.js';
import { parseNethackrc } from '../js/options.js';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url)));
const example = read('../phase2/example/session.json');
const external = ['base', 'quendor'].map(name =>
    read(`../phase2/example/${name}.livesnap.json`).game.parts.global.history);
const normalize = history => ({
    messages: (history.messages || []).map(({ text, move = null }) => ({ text, move })),
    pendingMessage: history.pendingMessage
        ? { text: history.pendingMessage.text, move: history.pendingMessage.move ?? null } : null,
    messageRecallOffset: history.messageRecallOffset ?? 0,
    oldestAtNextWrite: history.oldestAtNextWrite ?? false,
});
const rng = () => structuredClone([game.coreCtx, game.dispCtx, getRngLog()]);
const screen = () => structuredClone(game.nhDisplay.grid);
function setup(rows = 20) {
    resetGame(); reset_windows(); resetInputState(); initRng(17); enableRngLog();
    game.nhDisplay = new GameDisplay(null);
    game.iflags.window_inited = true;
    game.iflags.msg_history = rows;
    game.flags = {};
    game.program_state = {};
    game.in_role_selection = true;
    game.moves = 37;
    const reads = [];
    game._preNhgetchHook = () => reads.push(screen());
    return reads;
}

test('the official base game reaches the supplied history with exact move stamps', async () => {
    const { config, keys } = example.segments[0];
    const { session, observation } = await createSession(config);
    try {
        let current = observation;
        for (let i = 0; i <= keys.length; i++) {
            assert.deepEqual(current.screen, example.reference.screens[i]);
            if (i < keys.length) current = await session.step(keys[i]);
        }
        assert.equal(current.phase, 'command');
        assert.deepEqual(capture_message_history(), normalize(external[0]));
    } finally { await session.close(); }
});

test('joined messages retain their first move after acknowledgement and commit', async () => {
    setup();
    const before = rng();
    await update_topl('First.');
    game.moves = 38;
    await update_topl('Second.');
    const expected = { text: 'First.  Second.', move: '37' };
    assert.deepEqual(capture_message_history().pendingMessage, expected);
    pushKeys(' '); await display_nhwindow_message();
    assert.deepEqual(capture_message_history().pendingMessage, expected);
    assert.equal(game._pending_message, '');
    remember_topl();
    assert.deepEqual(capture_message_history().messages, [expected]);
    assert.equal(capture_message_history().pendingMessage, null);
    assert.deepEqual(rng(), before);
});

test('actual startup summaries use both god and goddess pronouns', async () => {
    for (const [role, alignment, deity, pronoun] of [
        ['Wizard', 'neutral', 'Thoth', 'Him'],
        ['Tourist', 'neutral', 'The Lady', 'Her'],
        ['Samurai', 'lawful', 'Amaterasu Omikami', 'Her'],
    ]) {
        const { session, observation } = await createSession({ seed: 1,
            datetime: '20000110090000', tzOffset: 0,
            nethackrc: `OPTIONS=name:Porter,role:${role},race:human,gender:male,`
                + `align:${alignment},legacy,!tutorial\n` });
        try {
            assert.equal(observation.phase, 'prompt');
            assert.equal((await session.step(' ')).phase, 'command');
            assert.equal(capture_message_history().messages[0].text,
                `[${deity} has chosen you to recover the Amulet of Yendor for ${pronoun}.]`);
        } finally { await session.close(); }
    }
});

test('question, line-input and quest-summary history have null origin moves', async () => {
    setup();
    await update_topl('Before the prompt.');
    pushKeys(' y');
    assert.equal(await tty_yn_function('Continue?', 'yn', 'n'), 'y');
    assert.deepEqual(capture_message_history().pendingMessage,
        { text: 'Continue? [yn] (n) y', move: null });
    pushKeys('answer\n');
    assert.equal(await getlin('Choose:'), 'answer');
    assert.deepEqual(capture_message_history().pendingMessage,
        { text: 'Choose: answer', move: null });
    putmsghistory('[A quest summary.]');
    const state = capture_message_history();
    assert.deepEqual(state.pendingMessage, { text: '[A quest summary.]', move: null });
    assert.deepEqual(state.messages.map(entry => entry.move), ['37', null, null]);
});

test('the updated C guard acknowledges a no-history prefix before a new message', async () => {
    const reads = setup();
    const before = rng();
    await show_topl_nohistory('Prefix: ');
    assert.equal(capture_message_history().pendingMessage, null);
    pushKeys(' ');
    await update_topl('A message.');
    assert.equal(reads.length, 1, 'the physical prefix needs acknowledgement');
    assert.match(reads[0][0].map(c => c.ch).join(''), /^Prefix: --More--/);
    assert.deepEqual(capture_message_history().pendingMessage,
        { text: 'A message.', move: '37' });
    assert.equal(game.nhDisplay.cursorCol, 'A message.'.length);
    assert.deepEqual(capture_message_history().messages, []);
    assert.deepEqual(rng(), before);
});

test('both external histories install without painting, input, RNG or source mutation', () => {
    for (const history of external) {
        setup();
        const before = { history: structuredClone(history), rng: rng(), screen: screen() };
        install_message_history(normalize(history));
        assert.deepEqual(capture_message_history(), normalize(history));
        assert.deepEqual(history, before.history);
        assert.deepEqual(rng(), before.rng);
        assert.deepEqual(screen(), before.screen);
        remember_topl();
        assert.notDeepEqual(capture_message_history(), normalize(history));
        assert.deepEqual(history, before.history, 'native writes cannot mutate the imported record');
    }
});

test('ring rotation and full-ring overwrite preserve chronological order', () => {
    setup(4);
    for (const text of ['one', 'two', 'three', 'four', 'five']) putmsghistory(text);
    const full = capture_message_history();
    assert.deepEqual(full.messages.map(entry => entry.text), ['one', 'two', 'three', 'four']);
    assert.equal(full.oldestAtNextWrite, true);
    remember_topl();
    const rotated = capture_message_history();
    assert.deepEqual(rotated.messages.map(entry => entry.text), ['two', 'three', 'four', 'five']);
    install_message_history(rotated);
    assert.deepEqual(capture_message_history(), rotated);
    putmsghistory('six'); remember_topl();
    assert.deepEqual(capture_message_history().messages.map(entry => entry.text),
        ['three', 'four', 'five', 'six']);
});

test('an insurance copy stays at next-write without advancing or clearing pending text', () => {
    setup(5);
    putmsghistory('one'); putmsghistory('two'); putmsghistory('pending');
    game.program_state = { in_checkpoint: true };
    remember_topl();
    const state = capture_message_history();
    assert.equal(state.oldestAtNextWrite, true);
    assert.deepEqual(state.messages.map(entry => entry.text), ['pending', 'one', 'two']);
    assert.equal(state.pendingMessage.text, 'pending');
    install_message_history(state);
    assert.deepEqual(capture_message_history(), state);
    game.program_state.in_checkpoint = false;
    putmsghistory('next');
    assert.deepEqual(capture_message_history().messages.map(entry => entry.text),
        ['one', 'two', 'pending']);
});

test('startup applies unsigned msghistory values and the native tty limits', async () => {
    for (const [option, capacity] of [
        ['', 20], ['msghistory:24', 24], ['msghistory:128', 128],
        ['msghistory:0', 20], ['msghistory:19', 20], ['msghistory:129', 128],
        ['msghistory:-1', 128], ['msghistory:24suffix', 24],
        ['msghistory:invalid', 20], ['!msghistory', 20],
    ]) {
        const { session, observation } = await createSession({ seed: 1,
            datetime: '20000110090000', tzOffset: 0,
            nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
                + 'align:neutral,!legacy,!tutorial\nOPTIONS=' + (option || 'checkpoint') + '\n' });
        try {
            assert.equal(observation.phase, 'command', option);
            assert.equal(game.iflags.msg_history, capacity, option);
            if (capacity === 24) {
                const before = rng(), pixels = screen();
                for (let i = 0; i < 26; i++) putmsghistory(`entry ${i}`);
                remember_topl();
                assert.deepEqual(capture_message_history().messages.map(entry => entry.text),
                    Array.from({ length: 24 }, (_, i) => `entry ${i + 2}`));
                assert.deepEqual(rng(), before);
                assert.deepEqual(screen(), pixels);
            }
        } finally { await session.close(); }
    }
    setup();
    const parsed = parseNethackrc('OPTIONS=msghistory:24\nOPTIONS=!msghistory:30\n');
    assert.equal(game.iflags.msg_history, 24);
    assert.deepEqual(parsed.errors,
        ['The msghistory option may not both have a value and be negated.']);
});

test('level changes preserve the insurance history copy only when enabled', async () => {
    const histories = [];
    for (const checkpoint of [false, true]) {
        const { session, observation } = await createSession({ seed: 1,
            datetime: '20000110090000', tzOffset: 0,
            nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
                + 'align:neutral,!legacy,!tutorial,playmode:debug,'
                + (checkpoint ? 'checkpoint' : '!checkpoint') + '\n' });
        try {
            let current = observation;
            for (const key of '\x162\n') current = await session.step(key);
            assert.equal(current.phase, 'command');
            assert.deepEqual(game.u.uz, { dnum: 0, dlevel: 2 });
            const history = capture_message_history();
            assert.equal(history.oldestAtNextWrite, checkpoint);
            assert.deepEqual(history.pendingMessage,
                { text: 'You materialize on a different level!', move: '1' });
            assert.equal(history.messageRecallOffset, 0);
            histories.push(history);
        } finally { await session.close(); }
    }
    assert.deepEqual(histories[1].messages,
        [histories[0].pendingMessage, ...histories[0].messages]);
});

test('invalid native ring relationships reject before changing the owner', () => {
    setup(2);
    putmsghistory('kept');
    const before = capture_message_history();
    for (const bad of [
        { messages: [{ text: 'a' }, { text: 'b' }, { text: 'c' }] },
        { messages: [], messageRecallOffset: 1 },
        { messages: [], oldestAtNextWrite: true },
        { messages: [{ text: 'a' }, { text: 'b' }] },
        { messages: [{ text: 'a' }], oldestAtNextWrite: true, messageRecallOffset: 1 },
        { messages: [{ text: '' }] },
    ]) {
        assert.throws(() => install_message_history(bad), /history|recall/);
        assert.deepEqual(capture_message_history(), before);
    }
});

test('traditional disk saves omit the continuous message stamps', () => {
    assert.ok(SAVE_SKIP_KEYS.has('_msg_history_moves'));
    assert.ok(SAVE_SKIP_KEYS.has('_topline_move'));
});

test('history reinstall preserves actual recall, prompts and continuation in four modes', async () => {
    const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
            + 'align:neutral,!legacy,!tutorial,disclose:none\n' };
    let restored = 0, boundaries = 0;
    async function trace(mode, restore) {
        const { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc + `OPTIONS=msg_window:${mode}\n` });
        const output = [];
        try {
            assert.equal(game.iflags.prevmsg_window, mode);
            let current = observation;
            for (const key of [...'#version\n  \x10 \x10 #\x1bSn.\x10 ', null]) {
                output.push(current);
                if (restore && current.phase === 'command') {
                    const history = capture_message_history(), before = rng();
                    const resumed = await session.restoreCommandBoundary(() => install_message_history(history));
                    assert.deepEqual(resumed, { ...current, rng: [], animationFrames: [] });
                    assert.deepEqual(capture_message_history(), history);
                    assert.deepEqual(rng(), before);
                    restored++;
                }
                if (key !== null) current = await session.step(key);
            }
        } finally { await session.close(); }
        boundaries += output.length;
        return output;
    }
    for (const mode of ['s', 'c', 'f', 'r'])
        assert.deepEqual(await trace(mode, true), await trace(mode, false));
    assert.ok(restored > 20);
    console.log(JSON.stringify({ historyRestores: restored, observations: boundaries / 2,
        scope: 'Message owner and command resumption, not complete native import.' }));
});
