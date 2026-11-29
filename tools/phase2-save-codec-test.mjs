import test from 'node:test';
import assert from 'node:assert/strict';
import { gamestate_encode, gamestate_decode } from '../js/save.js';
import { GameMap } from '../js/game.js';
import { GLYPH_UNEXPLORED_OFF } from '../js/const.js';

const roundtrip = value => gamestate_decode(JSON.parse(JSON.stringify(gamestate_encode(value))));

test('undefined, null and an absent own property remain distinct', () => {
    assert.equal(roundtrip(undefined), undefined);
    assert.equal(roundtrip(null), null);
    const value = Object.freeze({ unseen: undefined, stone: null });
    const restored = roundtrip(value);
    assert.deepEqual(restored, value);
    assert(Object.hasOwn(restored, 'unseen'));
    assert(!Object.hasOwn(restored, 'absent'));
});

test('real map cells preserve unexplored, remembered stone and explicit glyphs', () => {
    const level = new GameMap();
    level.locations[1][1].remembered_glyph = null;
    level.locations[2][1].remembered_glyph = { glyph: { kind: 'unexplored', glyphnum: GLYPH_UNEXPLORED_OFF } };
    const restored = roundtrip(level);
    assert(restored instanceof GameMap);
    assert.deepEqual(restored, level);
    assert(Object.hasOwn(restored.locations[0][0], 'remembered_glyph'));
    assert.equal(restored.locations[0][0].remembered_glyph, undefined);
    assert.equal(restored.locations[1][1].remembered_glyph, null);
});

test('arrays, Map and Set preserve undefined alongside null, aliases and cycles', () => {
    const shared = { memory: undefined };
    const value = { shared, array: [undefined, null, shared],
        map: new Map([[undefined, shared], [shared, undefined], [null, null]]),
        set: new Set([undefined, null, shared]) };
    value.self = value;
    const restored = roundtrip(value);
    assert.deepEqual(restored, value);
    assert.equal(restored.self, restored);
    assert.equal(restored.array[2], restored.shared);
    assert.equal(restored.map.get(undefined), restored.shared);
    assert(restored.map.has(restored.shared));
    assert(restored.set.has(restored.shared));
});

test('literal tag-looking properties remain ordinary user data', () => {
    const value = { $undefined: true, nested: { $undefined: true, $ref: 7 },
        $o: { $undefined: true }, present: undefined };
    assert.deepEqual(roundtrip(value), value);
});

test('function omission and nonfinite number handling retain the old contract', () => {
    const callback = () => 1;
    const restored = roundtrip({ callback, array: [callback, NaN, Infinity, -Infinity],
        nan: NaN, finite: 17, text: 'undefined', flag: false });
    assert.deepEqual(restored, { array: [null, null, null, null], nan: null,
        finite: 17, text: 'undefined', flag: false });
    assert(!Object.hasOwn(restored, 'callback'));
});

test('legacy encoded null and reference records still decode unchanged', () => {
    const record = { $id: 0, $o: { memory: null, child: { $id: 1, $o: { value: 7 } },
        alias: { $ref: 1 }, array: { $id: 2, $a: [null, { $ref: 1 }] } } };
    const before = JSON.stringify(record);
    const restored = gamestate_decode(record);
    assert.equal(restored.memory, null);
    assert.equal(restored.alias, restored.child);
    assert.equal(restored.array[1], restored.child);
    assert.equal(JSON.stringify(record), before);
});
