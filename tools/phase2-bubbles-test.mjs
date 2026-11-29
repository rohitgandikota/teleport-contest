import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { capture_bubble_state, install_bubble_state, maybe_adjust_hero_bubble,
    reset_mkmaze } from '../js/mkmaze.js';
import { getRngLog, initRng, enableRngLog } from '../js/rng.js';

const input = JSON.parse(await readFile(new URL('./phase2/bubble-case.json', import.meta.url)));
const qualified = { 'water bubbles': 0, 'air clouds': 0, steering: 0 };
let restored = 0;
const costs = [];
async function trace(restore) {
    const { moves, ...config } = input;
    const { session, observation } = await createEngineSession(config);
    const result = [];
    let current = observation;
    try {
        for (const key of [...moves, null]) {
            result.push(current);
            if (restore && current.phase === 'command') {
                const saved = capture_bubble_state();
                if (saved.waterLevel) {
                    qualified[saved.waterLevel.kind]++;
                    if (saved.waterLevel.heroSteeringBubble) qualified.steering++;
                }
                const contexts = structuredClone([game.coreCtx, game.dispCtx]);
                const calls = getRngLog().length;
                const level = structuredClone(game.level);
                const start = performance.now();
                const boundary = await session.restoreCommandBoundary(() => {
                    reset_mkmaze();
                    install_bubble_state(saved);
                });
                costs.push(performance.now() - start);
                restored++;
                assert.deepEqual(capture_bubble_state(), saved);
                assert.deepEqual(game.level, Object.assign(Object.create(Object.getPrototypeOf(game.level)), level),
                    'installation cannot move bubbles, objects, monsters, memory or terrain');
                assert.deepEqual([game.coreCtx, game.dispCtx], contexts);
                assert.equal(getRngLog().length, calls);
                assert.deepEqual(boundary, { ...current, rng: [], animationFrames: [] });
            }
            if (key !== null) current = await session.step(key);
        }
    } finally { await session.close(); }
    return result;
}
const uninterrupted = await trace(false);
assert.deepEqual(await trace(true), uninterrupted, 'every continuation observation remains exact');
assert.ok(qualified['water bubbles'] > 0 && qualified['air clouds'] > 0,
    'ordinary input must reach both real plane producers');
assert.ok(qualified.steering > 0, 'ordinary water movement must produce a steering identity');

// A constructed external owner record isolates overlapping-bubble identity.
// The selected bubble need not be inferred from the final hero coordinate.
game.u.uz = { ...game.water_level };
game.u.dx = 1; game.u.dy = 0;
const external = { traversal: 'reverse', waterLevel: { kind: 'water bubbles',
    bounds: { lowX: 4, highX: 77, lowY: 2, highY: 19 },
    order: ['bubble:1', 'bubble:2'], heroSteeringBubble: 'bubble:2', bubbles: {
        'bubble:1': { id: 'bubble:1', origin: [10, 10], velocity: { dx: 0, dy: 1 },
            width: 2, height: 1, rows: [3], extensions: {} },
        'bubble:2': { id: 'bubble:2', origin: [10, 10], velocity: { dx: 0, dy: -1 },
            width: 2, height: 1, rows: [3], extensions: {} },
    } } };
let steered = 0;
for (const seed of [1, 4]) {
    install_bubble_state(external);
    const before = structuredClone(external);
    initRng(seed); enableRngLog();
    maybe_adjust_hero_bubble();
    const log = getRngLog().slice(), result = capture_bubble_state();
    assert.equal(log.length, 1);
    assert.match(log[0], /^rn2\(2\)=[01]$/);
    assert.deepEqual(result.waterLevel.bubbles['bubble:1'], before.waterLevel.bubbles['bubble:1']);
    if (log[0].endsWith('=0')) {
        steered++;
        assert.deepEqual(result.waterLevel.bubbles['bubble:2'].velocity, { dx: 1, dy: 0 });
    }
    assert.deepEqual(external, before, 'installation and later steering do not mutate the wire record');
    install_bubble_state(before); initRng(seed); enableRngLog();
    maybe_adjust_hero_bubble();
    assert.deepEqual(capture_bubble_state(), result);
    assert.deepEqual(getRngLog(), log);
}
assert.ok(steered > 0);
install_bubble_state(external);
const stable = capture_bubble_state();
for (const edit of [
    s => { s.traversal = 'sideways'; },
    s => { s.waterLevel.order[1] = 'bubble:1'; },
    s => { s.waterLevel.order.pop(); },
    s => { s.waterLevel.heroSteeringBubble = 'bubble:99'; },
    s => { s.waterLevel.kind = 'air clouds'; },
]) {
    const invalid = structuredClone(external); edit(invalid);
    assert.throws(() => install_bubble_state(invalid));
    assert.deepEqual(capture_bubble_state(), stable, 'failed staging leaves old owners intact');
}
install_bubble_state({ traversal: 'forward', waterLevel: null });
assert.deepEqual(capture_bubble_state(), { traversal: 'forward', waterLevel: null },
    'global alternation survives without a current plane');
enableRngLog(); maybe_adjust_hero_bubble();
assert.deepEqual(getRngLog(), [], 'no steering pointer means no chance draw');
costs.sort((a, b) => a - b);
console.log(JSON.stringify({ passed: true, observations: uninterrupted.length,
    animationFrames: uninterrupted.reduce((n, o) => n + o.animationFrames.length, 0),
    restored, qualified, steered,
    restoreMilliseconds: { median: costs[Math.floor(costs.length / 2)], max: costs.at(-1) },
    scope: 'Native bubble owner restoration and actual JS continuations, not full game import or C parity.' }, null, 2));
