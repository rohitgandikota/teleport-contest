// Constructed parser/host-interface controls using real startup, tty and hooks.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { runSegment } from '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { InMemoryStorage } from '../js/storage.js';
import { resetInputState } from '../js/input.js';
import { getRngLog } from '../js/rng.js';
import { bind_key, doextcmd, extcmds_match, rhack } from '../js/cmd.js';
import { extcmdlist, EXTCMD_FLAGS as F } from '../js/extcmd_data.js';

const results = [];
const base = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Parser,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial\n' };
const entry = `export function install(api) {
    api.on('cmd_before', ({commandName}) => {
        api.state.set('seen', [...(api.state.get('seen') || []), commandName]);
        if (commandName === api.state.get('veto')) return false;
        if (commandName === api.state.get('handled')) return 'handled';
    });
}`;
const module = { id: 'parser', entry: 'index.mjs', files: {
    'index.mjs': entry,
    'module.json': JSON.stringify({ id: 'parser', version: 1, name: 'Parser',
        description: 'Passive command admission controls', defaultEnabled: true, entry: 'index.mjs' }),
} };
let api;
async function boot(options = '') {
    await runSegment({ ...base, nethackrc: base.nethackrc + options,
        moves: '\x1b', storage: new InMemoryStorage(), jsModules: [module] });
    resetInputState();
    game.opt_need_redraw = game.opt_need_glyph_reset = game.opt_symset_changed = false;
    api = game.extensionHost.apis.get('parser');
    api.state.set('seen', []);
}
async function press(keys, { throwing = false, direct = false, bridge = true } = {}) {
    const calls = [], screens = [], beforeRng = [...getRngLog()];
    const signal = Object.freeze({ historyControl: true });
    let used = 0, canceled = 0, caught = null;
    if (bridge) game._historyCommand = (action, count) => {
        calls.push({ action, count, inread: game.ttyDisplay.inread });
        if (throwing) throw signal;
    };
    else delete game._historyCommand;
    game._historyCancel = () => { canceled++; };
    game.nhDisplay.onEmptyQueue = async () => {
        screens.push(game.nhDisplay.terminal.serialize());
        assert.ok(used < keys.length, 'read beyond the fixed command');
        return keys.charCodeAt(used++);
    };
    try { await (direct ? doextcmd() : rhack(0)); }
    catch (error) { if (error !== signal) throw error; caught = error; }
    assert.equal(used, keys.length, 'all and only the locked keys were read');
    assert.deepEqual(getRngLog(), beforeRng, 'the parser/bridge draws no RNG');
    return { calls, canceled, caught, signal, screens, seen: api.state.get('seen') || [] };
}
async function check(name, fn) {
    await test(name, async () => {
        try { await fn(); results.push({ name, pass: true }); }
        catch (error) { results.push({ name, pass: false, error: error.message }); throw error; }
    });
}

await check('patch007 table flags, order and matching', async () => {
    await boot();
    for (const [name, previous, next, description] of [
        ['undo', 'twoweapon', 'untrap', 'take back the last move'],
        ['redo', 'read', 'redraw', 'take back an undo'],
    ]) {
        const index = extcmdlist.findIndex(row => row.ef_txt === name);
        assert.ok(index > 0, name);
        assert.deepEqual(extcmdlist[index], { ef_txt: name, ef_desc: description,
            ef_funct: 'do' + name, key: 0, flags: F.IFBURIED | F.GENERALCMD, f_text: null });
        assert.equal(extcmdlist[index - 1].ef_txt, previous);
        assert.equal(extcmdlist[index + 1].ef_txt, next);
        assert.deepEqual(extcmds_match(name, F.ECM_NOFLAGS), []);
        assert.deepEqual(extcmds_match(name.toUpperCase(), F.ECM_IGNOREAC | F.ECM_EXACTMATCH), [index]);
    }
    assert.deepEqual(extcmds_match('u', F.ECM_NOFLAGS).map(i => extcmdlist[i].ef_txt), ['untrap']);
    assert.deepEqual(extcmds_match('r', F.ECM_NOFLAGS).map(i => extcmdlist[i].ef_txt), ['ride', 'rub']);
});

for (const [keys, action, count] of [
    ['#undo\r', 'undo', 1], ['#redo\r', 'redo', 1],
    ['#undo 87\r', 'undo', 87], ['#redo 002\r', 'redo', 2],
    ['#UNDO   003  \r', 'undo', 3], ['#   redo 4\r', 'redo', 4],
    ['3#undo\r', 'undo', 1], ['12#redo 2\r', 'redo', 2],
    ['#undo 999999999999999999999\r', 'undo', Number('999999999999999999999')],
]) await check(`history syntax ${JSON.stringify(keys)}`, async () => {
    await boot();
    const result = await press(keys, { throwing: true });
    assert.deepEqual(result.calls, [{ action, count, inread: 0 }]);
    assert.equal(result.caught, result.signal, 'private control signal escapes the command stack');
    assert.equal(result.canceled, 0);
    assert.deepEqual(result.seen, ['#'], 'named action bypasses hooks, native # hook remains');
    assert.equal(game._last_extcmd_name, null, 'no history action enters repeat');
});

for (const answer of ['undo 0', 'redo 000', 'undo x', 'redo +2', 'undo -1',
    'undo 1x', 'redo 1.5', 'undo 1 2', 'redo1', 'undo\u00a02', 'r', 'und'])
await check(`unknown history syntax ${JSON.stringify(answer)}`, async () => {
    await boot();
    const result = await press('#' + answer + '\r');
    assert.deepEqual(result.calls, []);
    assert.equal(result.canceled, 0);
    assert.equal(game._pending_message, `#${answer}: unknown extended command.`);
    assert.deepEqual(result.seen, ['#']);
});

for (const action of ['undo', 'redo']) {
    await check(`disabled bare ${action} still notifies host`, async () => {
        await boot('OPTIONS=!undo\n');
        assert.equal(game.iflags.undo, false);
        const result = await press('#' + action + '\r', { throwing: true });
        assert.deepEqual(result.calls, [{ action, count: 1, inread: 0 }]);
        assert.equal(result.caught, result.signal);
    });
    await check(`disabled counted ${action} is unknown`, async () => {
        await boot('OPTIONS=!undo\n');
        const result = await press('#' + action + ' 1\r');
        assert.deepEqual(result.calls, []);
        assert.equal(result.canceled, 0);
        assert.equal(game._pending_message, `#${action} 1: unknown extended command.`);
    });
}

for (const keys of ['#\x1b', '#\r', '#  \r', '#undo\x1b\x1b', '#undo\x15\r'])
await check(`cancellation ${JSON.stringify(keys)}`, async () => {
    await boot();
    const result = await press(keys);
    assert.equal(result.canceled, 1);
    assert.deepEqual(result.calls, []);
});

await check('first Esc clears text and permits a new action', async () => {
    await boot();
    const result = await press('#undo\x1bredo\r', { throwing: true });
    assert.deepEqual(result.calls, [{ action: 'redo', count: 1, inread: 0 }]);
    assert.equal(result.canceled, 0);
});
await check('help search lists undo then reprompt cancellation notifies once', async () => {
    await boot();
    const result = await press('#?\r:undo\r\x1b\x1b');
    assert.ok(result.screens.some(s => s.includes('take back the last move')));
    assert.equal(result.canceled, 1);
    assert.deepEqual(result.seen, ['#', '?']);
});
await check('help may be followed by a history action', async () => {
    await boot();
    const result = await press('#?\r\x1bredo 2\r', { throwing: true });
    assert.deepEqual(result.calls, [{ action: 'redo', count: 2, inread: 0 }]);
    assert.equal(result.canceled, 0);
    assert.deepEqual(result.seen, ['#', '?']);
});

for (const keys of ['#\x1b', '#r\x1b\x1b'])
await check(`extmenu root/backout ${JSON.stringify(keys)}`, async () => {
    await boot('OPTIONS=extmenu\n');
    const result = await press(keys);
    assert.ok(result.screens.some(s => s.includes('Extended Command:')));
    assert.ok(result.screens.every(s => !s.includes('take back')));
    if (keys.includes('r')) assert.ok(result.screens.some(s => s.includes('Extended Command: r')));
    assert.equal(result.canceled, 1);
    assert.deepEqual(result.calls, []);
});
await check('extmenu picks the real untrap command, excluding undo', async () => {
    await boot('OPTIONS=extmenu\n');
    api.state.set('veto', 'untrap');
    const result = await press('#u');
    assert.deepEqual(result.seen, ['#', 'untrap']);
    assert.equal(result.canceled, 0);
    assert.deepEqual(result.calls, []);
});
await check('ordinary #u still completes to untrap', async () => {
    await boot(); api.state.set('veto', 'untrap');
    const result = await press('#u\r');
    assert.deepEqual(result.seen, ['#', 'untrap']);
    assert.equal(result.canceled, 0);
});
await check('named bridge precedes even a module veto of undo', async () => {
    await boot(); api.state.set('veto', 'undo');
    const result = await press('undo\r', { direct: true, throwing: true });
    assert.equal(result.caught, result.signal);
    assert.deepEqual(result.seen, []);
});
await check('native # admission can still veto before the prompt', async () => {
    await boot(); api.state.set('veto', '#');
    const result = await press('#');
    assert.deepEqual(result.seen, ['#']);
    assert.equal(result.canceled, 0);
    assert.deepEqual(result.calls, []);
});
await check('returning or absent callback is a free native no-op', async () => {
    for (const bridge of [true, false]) {
        await boot();
        const result = await press('#undo\r', { bridge });
        assert.equal(result.calls.length, bridge ? 1 : 0);
        assert.equal(game.context.move, 0);
        assert.equal(game._pending_message, '');
        assert.ok(!game.unported?.has('extcmd:undo'));
    }
});
await check('full-options undo toggle changes counted recognition', async () => {
    await boot();
    await press('#optionsfull\r:undo\r\r');
    assert.equal(game.iflags.undo, false);
    await press('#undo 1\r');
    assert.equal(game._pending_message, '#undo 1: unknown extended command.');
});
await check('rebinding the extended-command initiator keeps the bridge', async () => {
    await boot(); bind_key('~'.charCodeAt(0), '#');
    const result = await press('~undo 2\r', { throwing: true });
    assert.equal(result.caught, result.signal);
    assert.deepEqual(result.calls, [{ action: 'undo', count: 2, inread: 0 }]);
});

if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({
    passed: results.filter(r => r.pass).length, total: results.length, results,
}, null, 2) + '\n', { flag: 'wx' });
