import assert from 'node:assert/strict';
import { createModuleHooks } from '../js/extensions.js';

let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({ name, error: error.message }); }
}
const choices = [{ id: 'first', enabled: true }, { id: 'second', enabled: true },
    { id: 'disabled', enabled: false }];
for (const event of ['cmd_before', 'hero_step', 'hero_kick', 'hero_climb', 'pick_lock',
    'monster_action', 'monster_attack_hero', 'attack_monster', 'hero_attack_monster']) {
    await check(`${event}: only false refuses`, async () => {
        const hooks = createModuleHooks(choices), calls = [];
        for (const answer of [0, '', null, true, undefined, false, 'unreached'])
            hooks.on('first', event, () => { calls.push(answer); return answer; });
        assert.equal(await hooks.dispatch(event, { x: 1 }), false);
        assert.deepEqual(calls, [0, '', null, true, undefined, false]);
    });
}
await check('cmd_before handled stops', async () => {
    const hooks = createModuleHooks(choices);
    hooks.on('first', 'cmd_before', () => 'handled');
    hooks.on('second', 'cmd_before', () => assert.fail('must not run'));
    assert.equal(await hooks.dispatch('cmd_before', 'look'), 'handled');
});
for (const event of ['monster_lifesave', 'chat']) await check(`${event}: false continues, true stops`, async () => {
    const hooks = createModuleHooks(choices), calls = [];
    for (const answer of [false, 1, 'true', true, false])
        hooks.on('first', event, () => { calls.push(answer); return answer; });
    assert.equal(await hooks.dispatch(event, { mid: 1 }), true);
    assert.deepEqual(calls, [false, 1, 'true', true]);
});
for (const how of ['apply', 'dip', 'invoke', 'read']) {
    for (const stop of [true, 'used_up']) await check(`object_used ${how}/${stop}`, async () => {
        const hooks = createModuleHooks(choices), calls = [];
        for (const answer of [false, 1, stop, 'unreached'])
            hooks.on('first', 'object_used', () => { calls.push(answer); return answer; });
        assert.equal(await hooks.dispatch('object_used', { how }), stop);
        assert.deepEqual(calls, [false, 1, stop]);
    });
}
for (const [event, payload] of [
    ...['hero_bump', 'pickup', 'monster_killed', 'level_leave', 'level_travel', 'end_turn']
        .map(event => [event, undefined]),
    ['object_used', { how: 'loot' }], ['object_used', { how: 'broken' }],
]) await check(`${event}/${payload?.how || ''}: every observer runs`, async () => {
    const hooks = createModuleHooks(choices), calls = [];
    for (const answer of [false, true, 'used_up', 'handled'])
        hooks.on('first', event, () => { calls.push(answer); return answer; });
    assert.equal(await hooks.dispatch(event, payload), undefined);
    assert.deepEqual(calls, [false, true, 'used_up', 'handled']);
});
await check('door message requires a nonempty string', async () => {
    const hooks = createModuleHooks(choices), calls = [];
    for (const answer of [false, 1, true, '', 'replacement', 'unreached'])
        hooks.on('first', 'door_message', () => { calls.push(answer); return answer; });
    assert.equal(await hooks.dispatch('door_message', { message: 'original' }), 'replacement');
    assert.deepEqual(calls, [false, 1, true, '', 'replacement']);
});
await check('module order, registration order, sequential awaits and fresh payloads', async () => {
    const hooks = createModuleHooks(choices), calls = [], input = { target: { mid: 7 } };
    hooks.on('second', 'end_turn', payload => {
        assert.deepEqual(payload, input); calls.push('second');
    });
    hooks.on('first', 'end_turn', async payload => {
        calls.push('first-start'); payload.target.mid = 8;
        await Promise.resolve(); calls.push('first-end');
    });
    hooks.on('first', 'end_turn', payload => {
        assert.equal(payload.target.mid, 7); calls.push('first-next');
    });
    assert.equal(hooks.has('end_turn'), true); assert.equal(hooks.has('chat'), false);
    await hooks.dispatch('end_turn', input);
    assert.deepEqual(calls, ['first-start', 'first-end', 'first-next', 'second']);
    assert.deepEqual(input, { target: { mid: 7 } });
});
await check('invalid registration rejects without a listener', async () => {
    const hooks = createModuleHooks(choices);
    assert.throws(() => hooks.on('disabled', 'end_turn', () => {}), /disabled/);
    assert.throws(() => hooks.on('first', 'missing', () => {}), /unknown/);
    assert.throws(() => hooks.on('first', 'end_turn', null), /function/);
    assert.equal(hooks.has('end_turn'), false);
});
await check('a thrown listener stops and propagates', async () => {
    const hooks = createModuleHooks(choices);
    hooks.on('first', 'end_turn', async () => { throw new Error('module failure'); });
    hooks.on('second', 'end_turn', () => assert.fail('must not run'));
    await assert.rejects(hooks.dispatch('end_turn', {}), /module failure/);
});
console.log(JSON.stringify({ kind: 'hook-data-only', checks,
    passed: checks - failures.length, failures, gameplayImports: 0 }, null, 2));
if (failures.length) process.exitCode = 1;
