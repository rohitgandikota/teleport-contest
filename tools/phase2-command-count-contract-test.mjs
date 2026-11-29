// C cmd.c get_count/parse: actual active reader, no session interception.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { runSegment } from '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { InMemoryStorage } from '../js/storage.js';
import { resetInputState } from '../js/input.js';
import { getRngLog } from '../js/rng.js';
import { get_count, rhack } from '../js/cmd.js';
import { LARGEST_INT, GC_NOFLAGS } from '../js/const.js';

const cases = [
    { name: 'one digit', keys: '5\x1a', count: 5 },
    { name: 'Backspace to empty', keys: '5\b\x1a', count: 0, echo: ['Count: '] },
    { name: 'DEL to empty', keys: '5\x7f\x1a', count: 0, echo: ['Count: '] },
    { name: 'erase one of two digits', keys: '12\b\x1a', count: 1, echo: ['Count: 12', 'Count: 1'] },
    { name: 'type zero after erase', keys: '5\b0\x1a', count: 0, echo: ['Count: ', 'Count: 0'] },
    { name: 'edit and replace', keys: '12\b3\x1a', count: 13, echo: ['Count: 12', 'Count: 1', 'Count: 13'] },
    { name: 'native bound', keys: '999999999999999999999\x1a', count: LARGEST_INT },
    { name: 'numberpad count', keys: 'n5\b\x1a', count: 0, options: 'number_pad:1' },
    { name: 'numberpad bare count prefix', keys: 'n\x1a', count: 0, options: 'number_pad:1' },
    { name: 'swapped y/z native unbound ^Y', keys: '5\b\x19', count: 0, options: 'number_pad:-1',
        message: "Unknown command '^Y'." },
    { name: 'Esc cancels edited count', keys: '12\b\x1b', count: 0, message: '' },
    { name: 'second Backspace ends empty count', keys: '5\b\b', count: 0,
        message: '' },
    { name: 'Backspace on zero ends count', keys: '0\b', count: 0,
        message: '' },
];
const results = [];
for (const item of cases) await test(item.name, async () => {
    try {
        await runSegment({ seed: 1, datetime: '20000110090000', tzOffset: 0,
            nethackrc: 'OPTIONS=name:Count,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial\n'
                + (item.options ? `OPTIONS=${item.options}\n` : ''),
            moves: '\x1b', storage: new InMemoryStorage() });
        resetInputState();
        const before = [...getRngLog()], kinds = [], echoes = [];
        let used = 0;
        game._preNhgetchHook = kind => { kinds.push(kind); };
        game.nhDisplay.onEmptyQueue = () => {
            echoes.push(game._pending_message);
            assert.ok(used < item.keys.length, 'no read beyond fixed input');
            return item.keys.charCodeAt(used++);
        };
        await rhack(0);
        assert.equal(used, item.keys.length);
        assert.deepEqual(kinds, ['command', ...Array(item.keys.length - 1).fill('count')]);
        assert.equal(game.last_command_count, item.count);
        assert.equal(game.nhDisplay.grid[0].map(cell => cell.ch).join('').trimEnd(), item.message ?? 'Suspend command not available.');
        assert.deepEqual(getRngLog(), before);
        for (const echo of item.echo || []) assert.ok(echoes.includes(echo), JSON.stringify(echo));
        results.push({ name: item.name, pass: true, count: item.count });
    } catch (error) {
        results.push({ name: item.name, pass: false, error: error.message }); throw error;
    }
});
await test('existing get_count helper already handles Backspace', async () => {
    const keys = '5\b\x1a'; let used = 0;
    game.nhDisplay.onEmptyQueue = () => {
        assert.ok(used < keys.length); return keys.charCodeAt(used++);
    };
    const count = {};
    assert.equal(await get_count(null, '', LARGEST_INT, count, GC_NOFLAGS), '\x1a');
    assert.equal(count.value, 0); assert.equal(used, keys.length);
    results.push({ name: 'existing get_count helper already handles Backspace', pass: true });
});
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({
    total: results.length, passed: results.filter(r => r.pass).length, results,
}, null, 2) + '\n', { flag: 'wx' });
