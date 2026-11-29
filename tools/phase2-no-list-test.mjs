import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { decodeLivesnap, encodeLivesnap } from '../js/livesnap.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { Hallucination } from '../js/youprop.js';
import { nativeTables } from '../js/livesnap_native.js';
import { captureRememberedGlyph, projectGlyphNumber, levelWallSet } from '../js/livesnap_glyph.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const contract = { schema: read('phase2/state/livesnap.schema.json'), registry: read('phase2/state/nethack-5.0.0.json') };
const parts = record => Object.fromEntries(Object.entries(JSON.parse(
    encodeLivesnap(decodeLivesnap(record, contract), contract)).game.parts)
    .filter(([name]) => name !== 'presentation'));
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const settled = observation => ({ ...observation, rng: [], animationFrames: [] });
function withoutGlyphs(record, kind) {
    const copy = structuredClone(record);
    if (kind === 'null') copy.game.parts.presentation.drawnGlyphs = null;
    else if (kind === 'omitted') delete copy.game.parts.presentation.drawnGlyphs;
    else { delete copy.game.parts.presentation; delete copy.game.manifest.presentation; }
    return copy;
}

async function imported(record, inspect) {
    const original = structuredClone(record), state = decodeLivesnap(record, contract);
    const { session, observation } = await importLivesnap(record);
    try {
        assert.deepEqual(observation.rng, []);
        assert.deepEqual(observation.animationFrames, []);
        assert.deepEqual(getRngLog(), []);
        assert.deepEqual(contexts(), [state.global.rng.core, state.global.rng.display, state.global.rng.lua]);
        const output = await session.exportLivesnap();
        assert.deepEqual(parts(output), parts(original), 'import preserves every gameplay part, including map and entity knowledge');
        assert.deepEqual(record, original, 'input is not mutated');
        await inspect(session, observation, output);
    } finally { await session.close(); }
}

for (const name of ['base', 'quendor']) {
    test(`${name}: no-list reconstruction and neutral absent presentation`, async () => {
        const record = read(`phase2/example/${name}.livesnap.json`);
        let expected;
        await imported(record, async (_, observation) => { expected = observation; });
        for (const kind of ['null', 'omitted']) {
            await imported(withoutGlyphs(record, kind), async (_, observation, output) => {
                assert.deepEqual(observation, expected, 'reconstructed ordinary view equals the supplied list');
                assert.ok(Array.isArray(output.game.parts.presentation.drawnGlyphs), 'writer emits its actual native buffer');
            });
        }
        await imported(withoutGlyphs(record, 'absent'), async (_, observation, output) => {
            const defaults = Object.fromEntries(Object.entries(contract.schema.$defs.displayOptionsPresentation.properties)
                .map(([key, field]) => [key, field.default]));
            assert.deepEqual(decodeLivesnap(output, contract).presentation.displayOptions, defaults);
            assert.deepEqual(observation.screen.cursor, { col: game.u.ux - 1, row: game.u.uy + 1, visible: true });
        });
    });
}

test('an authoritative empty list paints remembered glyphs, including under the hero', async () => {
    const record = read('phase2/example/base.livesnap.json');
    record.game.parts.presentation.drawnGlyphs = [];
    await imported(record, async (_, observation, output) => {
        const tables = nativeTables(contract.registry, { ...game, dungeonKeys: game.dungeon_keys, extensionTypes: game.extensionHost.types });
        const wallSet = levelWallSet(game, game.u.uz);
        for (let y = 0; y < 21; y++) for (let x = 1; x < 80; x++) {
            const memory = captureRememberedGlyph(game.level.at(x, y).remembered_glyph, tables, wallSet);
            assert.equal(game.gbuf[y][x].disp_glyphnum, projectGlyphNumber(memory, tables));
        }
        assert.deepEqual(output.game.parts.presentation.drawnGlyphs, []);
    });
});

// Reuse the fixed maintained keyboard producer, stopping at its first real
// hallucinated command boundary. This observes state and never changes it.
async function hallucinatedGame() {
    const { name, moves, ...config } = read('tools/phase2/presentation-inputs.json').cases[1];
    const { session } = await createSession(config);
    for (const key of moves) {
        const observation = await session.step(key);
        if (observation.phase === 'command' && Hallucination()) return { session, observation };
    }
    await session.close();
    assert.fail('maintained input did not reach hallucination');
}

test('hallucinated no-list rejection preserves the active session and its continuation', async () => {
    let saved, expected, record;
    const plain = await hallucinatedGame();
    try {
        record = await plain.session.exportLivesnap(); saved = plain.observation;
        expected = [await plain.session.step('.'), await plain.session.step('\x12')];
    } finally { await plain.session.close(); }
    const active = await hallucinatedGame();
    try {
        assert.deepEqual(active.observation, saved, 'independent producer');
        const owner = game, before = parts(await active.session.exportLivesnap());
        const rng = contexts(), log = structuredClone(getRngLog());
        for (const kind of ['null', 'omitted', 'absent']) {
            const input = withoutGlyphs(record, kind), original = structuredClone(input);
            await assert.rejects(importLivesnap(input), error => error.path === 'presentation.drawnGlyphs'
                && error.message.includes('requires a saved glyph list'));
            assert.strictEqual(game, owner);
            assert.deepEqual(input, original);
            assert.deepEqual(contexts(), rng);
            assert.deepEqual(getRngLog(), log);
            assert.deepEqual(parts(await active.session.exportLivesnap()), before);
        }
        assert.deepEqual([await active.session.step('.'), await active.session.step('\x12')], expected);
    } finally { await active.session.close(); }
    await imported(record, async (_, observation, output) => {
        assert.deepEqual(observation, settled(saved), 'saved hallucinated image remains authoritative');
        assert.ok(Hallucination());
        assert.deepEqual(output.game.parts.presentation.drawnGlyphs, record.game.parts.presentation.drawnGlyphs);
    });
});
