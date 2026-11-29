import assert from 'node:assert/strict';
import '../js/jsmain.js';
import * as core from '../js/extension-core.js';
import { resetGame, game } from '../js/gstate.js';
import { initRng, enableRngLog, getRngLog, rn2, rn2_on_display_rng } from '../js/rng.js';
import { GameDisplay } from '../js/game_display.js';
import { resetInputState, pushKeys } from '../js/input.js';
import { reset_windows } from '../js/tty/wintty.js';
import { cmdq_add_key, cmdq_copy } from '../js/cmd.js';
import { CQ_CANNED, CQ_REPEAT } from '../js/const.js';
import { add_menu_coloring_parsed } from '../js/coloratt.js';
import { createModuleHooks } from '../js/extensions.js';

let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({ name, error: error.message }); }
}
function setup() {
    resetGame(); reset_windows(); resetInputState(); initRng(17); enableRngLog();
    game.nhDisplay = new GameDisplay(null);
    game.iflags.window_inited = true;
    game.flags = { standout: true };
    game.in_role_selection = true;
    game.moves = 37;
    const screens = [];
    game._preNhgetchHook = () => screens.push(structuredClone(game.nhDisplay.grid));
    return screens;
}
const text = grid => grid.map(row => row.map(cell => cell.ch).join('')).join('\n');

await check('core RNG functions are the actual native owners', () => {
    assert.strictEqual(core.rn2, rn2);
    assert.strictEqual(core.displayRn2, rn2_on_display_rng);
});
await check('read-only moves and independent display/core streams', () => {
    setup(); const before = structuredClone(game.coreCtx);
    assert.equal(core.moves(), 37);
    for (let i = 0; i < 7; i++) assert.ok(core.displayRn2(8) < 8);
    assert.deepEqual(game.coreCtx, before); assert.deepEqual(getRngLog(), []);
    core.rn2(5); assert.match(getRngLog()[0], /^rn2\(5\)=\d$/);
    assert.notDeepEqual(game.coreCtx, before); assert.equal(game.moves, 37);
});

for (const [key, answer] of [['y', 'y'], ['Y', 'y'], ['n', 'n'], ['\n', 'n'], [' ', 'n'], ['\x1b', 'n'], ['xy', 'y']])
    await check(`native yn key ${JSON.stringify(key)}`, async () => {
        const screens = setup(); pushKeys(key);
        const before = structuredClone(game.coreCtx);
        assert.equal(await core.yn('Continue?'), answer);
        assert.match(text(screens[0]), /Continue\? \[yn\] \(n\)/);
        assert.equal(screens.length, key.length);
        assert.deepEqual(game.coreCtx, before); assert.equal(game.moves, 37);
    });
await check('yn ignores canned answers and does not record a repeat answer', async () => {
    setup(); cmdq_add_key(CQ_CANNED, 'y'); cmdq_add_key(CQ_REPEAT, 'y');
    const canned = cmdq_copy(CQ_CANNED), repeat = cmdq_copy(CQ_REPEAT);
    pushKeys('n'); assert.equal(await core.yn('Continue?'), 'n');
    assert.deepEqual(cmdq_copy(CQ_CANNED), canned); assert.deepEqual(cmdq_copy(CQ_REPEAT), repeat);
    game.in_doagain = true;
    pushKeys('n'); assert.equal(await core.yn('Continue?'), 'n');
    assert.deepEqual(cmdq_copy(CQ_REPEAT), repeat);
});
await check('pline uses real pending More before yn', async () => {
    const screens = setup();
    await core.pline('A message before the question.');
    pushKeys(' y'); assert.equal(await core.yn('Continue?'), 'y');
    assert.equal(screens.length, 2);
    assert.match(text(screens[0]), /A message before the question\.--More--/);
    assert.match(text(screens[1]), /Continue\? \[yn\] \(n\)/);
    assert.deepEqual(getRngLog(), []);
});

for (const [label, passage, expected] of [
    ['one line', 'A passage.', ['A passage.']],
    ['blank line retained', 'First.\n\nThird.\n', ['First.', '', 'Third.']],
    ['drop only one trailing newline', 'First.\n\n', ['First.', '']],
    ['hard wrap', 'x'.repeat(77), ['x'.repeat(76), 'x']],
    ['space at width', 'x'.repeat(76) + ' next', ['x'.repeat(76), 'next']],
    ['word boundary', 'x'.repeat(68) + ' another word', ['x'.repeat(68) + ' another', 'word']],
    ['leading space boundary', ' ' + 'x'.repeat(77), ['', 'x'.repeat(76), 'x']],
    ['empty passage', '', ['']],
]) await check(`passage ${label}`, async () => {
    const screens = setup();
    game._toplines = 'Previous history'; game._prevmsg = 'Previous history';
    add_menu_coloring_parsed('.*', 1, 1);
    const before = structuredClone(game.coreCtx);
    const originalGrid = structuredClone(game.nhDisplay.grid);
    pushKeys(' '); assert.equal(await core.passage(passage), undefined);
    assert.equal(screens.length, 1);
    const rows = screens[0].map(row => row.map(cell => cell.ch).join('').trim());
    for (let i = 0; i < expected.length; i++) assert.equal(rows[i], expected[i]);
    assert.equal(rows[expected.length], '--More--');
    // Native corner text paint starts at min(40, cols - maxcol - 1),
    // where putstr maxcol includes its trailing byte. The left margin is
    // preserved, apart from row0's separate native message-window clear.
    const offx = Math.max(0, Math.min(40, 78 - Math.max(...expected.map(line => line.length))));
    for (let row = 0; row < expected.length; row++) {
        assert.ok(screens[0][row].slice(offx).every(cell => cell.color === 8 && cell.attr === 0));
        if (row > 0) assert.deepEqual(screens[0][row].slice(0, offx), originalGrid[row].slice(0, offx));
    }
    assert.equal(game._toplines, 'Previous history');
    assert.equal(game._prevmsg, 'Previous history');
    assert.deepEqual(game.coreCtx, before); assert.equal(game.moves, 37);
});
await check('passage native pagination, including invalid key and Escape', async () => {
    const screens = setup();
    pushKeys('x \x1b');
    await core.passage(Array.from({ length: 28 }, (_, i) => `Line ${i}`).join('\n'));
    assert.equal(screens.length, 3);
    assert.equal(text(screens[0]), text(screens[1]));
    assert.match(text(screens[0]), /Line 22/); assert.doesNotMatch(text(screens[0]), /Line 23/);
    assert.match(text(screens[2]), /Line 23/); assert.match(text(screens[2]), /Line 27/);
    assert.deepEqual(getRngLog(), []);
});
for (const value of [null, 1, {}, 'é', '\t', '\r', 'x'.repeat(65537)])
    await check('passage invalid input rejects before display/input/RNG', async () => {
        const screens = setup(), before = structuredClone(game.nhDisplay.grid);
        await assert.rejects(core.passage(value), TypeError);
        assert.equal(screens.length, 0); assert.deepEqual(game.nhDisplay.grid, before);
        assert.deepEqual(getRngLog(), []);
    });
await check('hook execution awaits the native passage input', async () => {
    setup();
    let input, reached;
    const atPrompt = new Promise(resolve => { reached = resolve; });
    game.nhDisplay.readKey = () => new Promise(resolve => { input = resolve; reached(); });
    const hooks = createModuleHooks([{ id: 'sample', enabled: true }]), order = [];
    hooks.on('sample', 'chat', async () => {
        order.push('before'); await core.passage('Native prompt.'); order.push('after'); return true;
    });
    let done = false;
    const running = hooks.dispatch('chat', { mid: 1 }).then(value => { done = true; return value; });
    await atPrompt;
    assert.equal(done, false); assert.deepEqual(order, ['before']);
    input(32); assert.equal(await running, true); assert.deepEqual(order, ['before', 'after']);
    assert.deepEqual(getRngLog(), []); assert.equal(game.moves, 37);
});
console.log(JSON.stringify({ pass: !failures.length, checks, failures,
    constructedNativeOwners: true, ordinaryGameplay: false, CExecuted: false }));
if (failures.length) process.exitCode = 1;
