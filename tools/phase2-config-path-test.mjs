import assert from 'node:assert/strict';
import { createEngineSession } from '../js/phase2_session.js';
import { get_configfile } from '../js/cfgfiles.js';
import { option_help_lines } from '../js/options.js';
import { getnow_seconds } from '../js/calendar.js';
import { gamestate_decode } from '../js/save.js';
import { game } from '../js/gstate.js';

const config = { seed: 1, datetime: '20000110090000',
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial\n' };
const prefix = 'Set options as OPTIONS=<options> in ';
const paths = [
    [undefined, '/home/rodney/.nethackrc'],
    ['', ''],
    ['/tmp/one/.nethackrc', '/tmp/one/.nethackrc'],
    ['/tmp/two/.nethackrc', '/tmp/two/.nethackrc'],
    ['x'.repeat(300), 'x'.repeat(255)],
    ['x'.repeat(254) + '\u00e9', 'x'.repeat(254) + '\xc3'],
    ['/tmp/config\0ignored', '/tmp/config'],
];
let checks = 0;
for (const [path, expected] of paths) {
    const launch = { ...config };
    if (path !== undefined) launch.configfile_path = path;
    const { session } = await createEngineSession(launch);
    try {
        assert.equal(get_configfile(), expected); checks++;
        assert.equal(option_help_lines()[3], (prefix + expected).slice(0, 255)); checks++;
        await session.step('?');
        const help = await session.step('g');
        const lines = help.screen.cells.map(row => row.map(cell => cell.ch).join('').trimEnd());
        if (prefix.length + expected.length >= 80) {
            // tty_putstr breaks at the last space before column 80; the
            // unbroken pathname on the next line displays up to column 79.
            assert.ok(lines.includes(prefix.trimEnd())); checks++;
            assert.ok(lines.includes(expected.slice(0, 79))); checks++;
        } else {
            assert.ok(lines.includes((prefix + expected).trimEnd())); checks++;
        }
    } finally { await session.close(); }
}

// Disk saves restore the hero's birthday, but use the new process's filename
// and clock. These launch settings must not leak through the saved game root.
const entries = new Map();
const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
    key: index => [...entries.keys()][index] ?? null,
    get length() { return entries.size; },
};
let launched = await createEngineSession({ ...config, tzOffset: 300,
    configfile_path: '/tmp/before/.nethackrc' }, { storage });
const birthday = game.ubirthday;
try {
    assert.equal((await launched.session.step('S')).phase, 'prompt'); checks++;
    assert.equal((await launched.session.step('y')).phase, 'terminal'); checks++;
} finally { await launched.session.close(); }
const saved = gamestate_decode(JSON.parse(storage.getItem('save:Porter')));
assert.equal(Object.hasOwn(saved, 'configfile_path'), false); checks++;
assert.equal(Object.hasOwn(saved, 'fixed_tzOffset'), false); checks++;
launched = await createEngineSession({ ...config, tzOffset: -330,
    configfile_path: '/tmp/after/.nethackrc' }, { storage });
try {
    assert.equal(launched.observation.phase, 'command'); checks++;
    assert.equal(get_configfile(), '/tmp/after/.nethackrc'); checks++;
    assert.equal(getnow_seconds(), Date.UTC(2000, 0, 10, 9) / 1000 - 330 * 60); checks++;
    assert.equal(game.ubirthday, birthday); checks++;
} finally { await launched.session.close(); }
console.log(JSON.stringify({ passed: true, checks, pathCases: paths.length,
    helpOutput: true, byteLimits: true, savedHostSettingsExcluded: true }, null, 2));
