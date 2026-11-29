import assert from 'node:assert/strict';
import '../js/jsmain.js'; // Preserve the canonical gameplay import order.
import { resetGame, game } from '../js/gstate.js';
import { GameDisplay } from '../js/game_display.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { pushKeys, resetInputState } from '../js/input.js';
import { reset_windows, tty_base_pos, tty_curs_base } from '../js/tty/wintty.js';
import { prepareModules, moduleOptionValue } from '../js/extensions.js';
import { selectGameExtensions } from '../js/extension-menu.js';

let checks = 0;
const failures = [];
function check(name, body) {
    checks++;
    try { body(); } catch (error) { failures.push({ name, error: error.message }); }
}
function listing(id, extra = {}) {
    return { id, entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id, entry: 'index.mjs', version: 1,
            name: id, description: '', defaultEnabled: false, ...extra }),
        'index.mjs': 'throw new Error("selector must not evaluate modules");',
    } };
}
function setup() {
    resetGame(); reset_windows(); resetInputState(); initRng(17); enableRngLog();
    const display = game.nhDisplay = new GameDisplay(null);
    game.in_role_selection = true;
    game.iflags.window_inited = true;
    game.moves = 0;
    game._pending_message = 'saved prompt';
    game._toplin = 2;
    game._topl_curx = 13; game._topl_cury = 0;
    game._topline_physical_prefix = '';
    game.ttyDisplay = { lastwin: 3, rawprint: 2, inread: 1 };
    for (let row = 0; row < 24; row++)
        for (let col = 0; col < 80; col++)
            display.setCell(col, row, (row + col) % 7 ? ' ' : 'X',
                (row + col) % 16, (row * col) % 8);
    display.putstr(0, 12, 'Who are you? ', 8, 4);
    display.setCursor(13, 12); display.cursSet(1);
    tty_curs_base(14, 12);
    return display;
}
function savedState(display) {
    const keys = ['_pending_message', '_toplin', '_topl_curx', '_topl_cury',
                  '_topline_physical_prefix', '_win_stop', 'bot_disabled'];
    return {
        grid: structuredClone(display.grid), base: tty_base_pos(),
        cursor: [display.cursorCol, display.cursorRow, display.cursorVisible],
        fields: keys.map(key => [key, Object.getOwnPropertyDescriptor(game, key)]),
        tty: structuredClone(game.ttyDisplay), moves: game.moves,
        rng: structuredClone(game.coreCtx),
    };
}
async function run(name, records, keys, expected, cancelled = false) {
    const display = setup();
    const before = savedState(display), choices = prepareModules(records), screens = [];
    game._preNhgetchHook = () => screens.push(structuredClone(display.grid));
    pushKeys(keys);
    const accepted = await selectGameExtensions(choices);
    check(`${name}: acceptance`, () => assert.equal(accepted, !cancelled));
    check(`${name}: selection`, () => assert.equal(moduleOptionValue(choices), expected));
    check(`${name}: complete physical and native prompt restoration`, () =>
        assert.deepEqual(savedState(display), before));
    check(`${name}: exact number of native reads`, () => assert.equal(screens.length, keys.length));
    check(`${name}: no RNG`, () => assert.deepEqual(getRngLog(), []));
    check(`${name}: native prompt and headers`, () => {
        const rows = screens[0].map(row => row.map(cell => cell.ch).join(''));
        assert.ok(rows.some(row => row.includes('Enable which game extensions?')));
        assert.ok(rows.some(row => row.includes('Selected extensions are enabled for this game.')));
    });
    return screens;
}

const records = [
    listing('first', { name: 'First branch', defaultEnabled: true, replaces: 'sokoban',
        description: 'First description' }),
    listing('second', { name: 'Second branch', replaces: 'sokoban', description: 'Second description' }),
    listing('independent', { name: 'Independent module', defaultEnabled: true }),
];
const first = await run('accept new replacement', records, 'b\n', 'second independent');
check('selected native marks and indented description', () => {
    const rows = first[0].map(row => row.map(cell => cell.ch).join(''));
    assert.ok(rows.some(row => row.includes('a * First branch')));
    assert.ok(rows.some(row => row.includes('b - Second branch')));
    assert.ok(rows.some(row => row.includes('    First description')));
});
check('whole old page cleared before selector', () => {
    assert.ok(first[0].every(row => row.every(cell => !cell.attr && cell.color === 8)));
});
await run('cancel after toggle', records, 'b\x1b', 'first independent', true);
await run('deselect all', records, '-\n', 'none');
await run('accept unchanged', records, '\n', 'first independent');

const long = await run('description wraps', [listing('long', {
    description: 'a'.repeat(72) + ' ' + 'b'.repeat(72) + ' cccccccccccccc',
})], '\n', 'none');
check('72 character description rows preserved', () => {
    const rows = long[0].map(row => row.map(cell => cell.ch).join(''));
    assert.ok(rows.some(row => row.includes('    ' + 'a'.repeat(72))));
    assert.ok(rows.some(row => row.includes('    ' + 'b'.repeat(72))));
    assert.ok(rows.some(row => row.includes('    cccccccccccccc')));
});
const many = Array.from({ length: 28 }, (_, index) => listing(`entry${index}`));
const pages = await run('native pagination', many, '>\n', 'none');
check('pagination paints both pages', () => {
    const text = pages.map(grid => grid.map(row => row.map(cell => cell.ch).join('')).join('\n'));
    assert.match(text[0], /\(1 of 2\)/);
    assert.match(text[1], /\(2 of 2\)/);
});

{
    const display = setup(), before = savedState(display);
    check('unconfigured no-op', () => assert.equal(prepareModules().length, 0));
    assert.equal(await selectGameExtensions([]), false);
    check('unconfigured exact page and RNG preserved', () => assert.deepEqual(savedState(display), before));
}
{
    const display = setup(); display.cursSet(0);
    const before = savedState(display), choices = prepareModules(records);
    const closed = new Error('Session closed');
    display.readKey = () => Promise.reject(closed);
    await assert.rejects(selectGameExtensions(choices), error => error === closed);
    check('close while suspended restores hidden cursor and prompt state', () =>
        assert.deepEqual(savedState(display), before));
    check('close while suspended leaves choices unchanged', () =>
        assert.equal(moduleOptionValue(choices), 'first independent'));
}
console.log(JSON.stringify({ pass: !failures.length, checks, failures,
    nativeMenu: true, constructedStartup: true, gameplayExecuted: false }));
if (failures.length) process.exitCode = 1;
