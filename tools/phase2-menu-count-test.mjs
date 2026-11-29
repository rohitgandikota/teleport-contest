import assert from 'node:assert/strict';
import '../js/jsmain.js';
import { game, resetGame } from '../js/gstate.js';
import { GameDisplay } from '../js/game_display.js';
import { resetInputState, pushKeys } from '../js/input.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { reset_windows, tty_create_nhwindow, tty_start_menu, tty_add_menu,
    tty_end_menu, tty_select_menu, tty_destroy_nhwindow } from '../js/tty/wintty.js';
import { NHW_MENU, PICK_ANY, PICK_ONE, MENU_BEHAVE_STANDARD } from '../js/const.js';
import { NO_COLOR } from '../js/terminal.js';

// win/tty/wintty.c:1117 toggle_menu_curr(), shared by letter and search picks.
const cases = [
    ['search current page', PICK_ANY, '100:needle first\r\r', [[1, 100]]],
    ['search later page', PICK_ANY, '100:needle last\r\r', [[30, 100]]],
    ['search revises a selected count', PICK_ANY, 'a9:needle first\r\r', [[1, 9]]],
    ['search toggles selected without count', PICK_ANY, 'a:needle first\r\r', []],
    ['search selects multiple matches', PICK_ANY, '7:needle\r\r', [[1, 7], [30, 7]]],
    ['single pick search', PICK_ONE, '12:needle last\r', [[30, 12]]],
    ['direct selection count', PICK_ANY, '7a\r', [[1, 7]]],
    ['direct selection revises count', PICK_ANY, 'a9a\r', [[1, 9]]],
    ['cancelled search clears pending count', PICK_ANY, '100:\x1ba\r', [[1, -1]]],
];
const failures = [];
for (const [name, how, keys, expected] of cases) {
    resetGame(); reset_windows(); resetInputState(); initRng(17); enableRngLog();
    game.nhDisplay = new GameDisplay(null); game.iflags.window_inited = true;
    const win = tty_create_nhwindow(NHW_MENU);
    tty_start_menu(win, MENU_BEHAVE_STANDARD);
    for (let i = 1; i <= 30; i++) tty_add_menu(win, null, i, 0, 0, 0, NO_COLOR,
        i === 1 ? 'needle first' : i === 30 ? 'needle last' : `filler ${i}`, 0);
    tty_end_menu(win, 'Choose items');
    pushKeys(keys);
    try {
        const picks = await tty_select_menu(win, how);
        assert.deepEqual(picks.map(id => [id, picks.counts.get(id)]), expected);
        assert.deepEqual(getRngLog(), []);
    } catch (error) { failures.push({ name, message: error.message }); }
    finally { tty_destroy_nhwindow(win); }
}
console.log(JSON.stringify({ passed: !failures.length, checks: cases.length, failures }, null, 2));
if (failures.length) process.exitCode = 1;
