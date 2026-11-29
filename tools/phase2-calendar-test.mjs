import assert from 'node:assert/strict';
import { createEngineSession } from '../js/phase2_session.js';
import { runSegment } from '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { getnow_seconds, getlt, night, midnight } from '../js/calendar.js';

const config = {
    seed: 1, datetime: '20000110001500',
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial\n',
};
const wall = Date.UTC(2000, 0, 10, 0, 15) / 1000;
let checks = 0;
let first;
for (const tzOffset of [undefined, 0, 300, -330, 345]) {
    const launch = { ...config };
    if (tzOffset !== undefined) launch.tzOffset = tzOffset;
    const { session, observation } = await createEngineSession(launch);
    try {
        assert.equal(getnow_seconds(), wall + (tzOffset ?? 0) * 60); checks++;
        assert.equal(game.ubirthday, wall + (tzOffset ?? 0) * 60); checks++;
        const t = getlt();
        assert.deepEqual([t.tm_year, t.tm_mon, t.tm_mday, t.tm_hour, t.tm_min], [100, 0, 10, 0, 15]); checks++;
        assert.equal(night(), 1); checks++;
        assert.equal(midnight(), 1); checks++;
        if (!first) first = observation;
        else { assert.deepEqual(observation, first); checks++; }
    } finally { await session.close(); }
}
// Preserve the old runner's explicit UTC-4 recording convention.
await runSegment(config);
assert.equal(game.ubirthday, wall + 240 * 60); checks++;
await runSegment({ ...config, tzOffset: -330 });
assert.equal(game.ubirthday, wall - 330 * 60); checks++;
console.log(JSON.stringify({ passed: true, checks, offsets: ['omitted', 0, 300, -330, 345],
    legacyClockPreserved: true, localCalendarUnchanged: true }, null, 2));
