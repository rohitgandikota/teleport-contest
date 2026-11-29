import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { com_pager_core, stinky_nemesis } from '../js/questpgr.js';
import { gamestate_encode, gamestate_decode, SAVE_SKIP_KEYS } from '../js/save.js';

const config = { seed: 6104, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:wizard,role:Wizard,race:human,gender:male,'
        + 'align:neutral,playmode:debug,!legacy,!tutorial,!tips\n' };

for (const order of ['missing-first', 'raw-first']) {
    test(`one quest interpreter serves failed and raw queries: ${order}`, async () => {
        const { session } = await createSession(config);
        try {
            assert.equal(!!game.questlua, false);
            const sequence = order === 'missing-first'
                ? ['missing', 'missing', 'raw'] : ['raw', 'raw', 'missing'];
            for (const [i, kind] of sequence.entries()) {
                const start = getRngLog().length;
                const result = kind === 'raw' ? stinky_nemesis()
                    : await com_pager_core('__source_control_missing__', 'killed_nemesis', false);
                assert.equal(result, false);
                assert.equal(getRngLog().length - start, i ? 0 : 2);
                assert.equal(game.questlua, true);
            }
            assert.ok(SAVE_SKIP_KEYS.has('questlua'));
            assert.equal(Object.hasOwn(gamestate_decode(gamestate_encode(game)), 'questlua'), false);
        } finally { await session.close(); }
    });
}

test('fresh games reset quest readiness and legacy initializes it before the first command', async () => {
    for (const legacy of [true, false, true, false]) {
        const { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc.replace('!legacy', legacy ? 'legacy' : '!legacy') });
        try {
            assert.equal(!!game.questlua, legacy);
            assert.equal(observation.phase, legacy ? 'prompt' : 'command');
            if (legacy) assert.equal((await session.step(' ')).phase, 'command');
        } finally { await session.close(); }
    }
});
