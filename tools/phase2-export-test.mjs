import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSession } from '../phase2-adapter.mjs';
import { decodeLivesnap, encodeLivesnap } from '../js/livesnap.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { captureScreen } from '../js/phase2_session.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const contract = { schema: read('phase2/state/livesnap.schema.json'), registry: read('phase2/state/nethack-5.0.0.json') };
const example = read('phase2/example/session.json');
const references = { base: read('phase2/example/base.livesnap.json'), quendor: read('phase2/example/quendor.livesnap.json') };
const moduleKey = 'ai.mazesofmenace.phase2.modules.v1';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,disclose:none\n' };

// FIELDS 1: process-local metadata and presentation do not enter the semantic
// export comparison. All remaining gameplay fields are compared below.
function semantic(record) {
    const result = JSON.parse(encodeLivesnap(decodeLivesnap(record, contract), contract));
    const manifest = result.game.manifest, global = result.game.parts.global;
    for (const key of ['gameId', 'generation', 'producer', 'integrity', 'meta', 'presentation']) delete manifest[key];
    for (const key of ['inputSequence', 'turnSequence']) delete manifest.checkpoint[key];
    delete result.game.parts.presentation;
    delete global.identity.gameId;
    delete global.time.turnSequence;
    return result;
}

function sameRecord(actual, expected) {
    const differences = [];
    function compare(a, b, path) {
        if (differences.length >= 12 || Object.is(a, b)) return;
        if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[key], b[key], `${path}.${key}`);
        } else differences.push(path);
    }
    compare(actual, expected, '$');
    assert.deepEqual(differences, []);
}

async function neutralExport(session) {
    const before = contexts(), screen = captureScreen(game.nhDisplay);
    const record = await session.exportLivesnap();
    decodeLivesnap(record, contract);
    assert.deepEqual(contexts(), before);
    assert.deepEqual(captureScreen(game.nhDisplay), screen);
    assert.ok(Buffer.byteLength(JSON.stringify(record)) < 32 * 1024 * 1024);
    return record;
}

test('public base export matches all reference gameplay except the documented two unused glyphs', async () => {
    const input = example.segments[0], { session } = await createSession(input.config);
    try {
        for (const key of input.keys) await session.step(key);
        const actual = semantic(await neutralExport(session)), expected = semantic(references.base);
        for (const field of ['ballUnderlyingGlyph', 'chainUnderlyingGlyph']) {
            const zero = { kind: 'monster', species: 'giant ant', gender: 'male', presentation: 'normal' };
            assert.deepEqual(actual.game.parts.global.hero.punishment[field], zero);
            assert.deepEqual(expected.game.parts.global.hero.punishment[field], { kind: 'unexplored' });
            // Preserve the C zero-initialized native field. The unchanged
            // external record contains -1 for these two unused fields.
            expected.game.parts.global.hero.punishment[field] = zero;
        }
        sameRecord(actual, expected);
    } finally { await session.close(); }
});

test('exports preserve subsequent play, detach results and omit disabled modules and host limits', async () => {
    const launch = { ...config, historyLimit: 2, jsModules: references.quendor.config.jsModules };
    const keys = ['.', '2', 's', 'i', '\x1b', '#', '\x1b', '\x12'];
    async function run(exporting) {
        const { session, observation } = await createSession(launch);
        const observations = [observation]; let current = observation;
        try {
            for (const key of keys) {
                if (exporting && current.phase === 'command') {
                    const record = await neutralExport(session);
                    assert.equal(Object.hasOwn(record.config, 'historyLimit'), false);
                    assert.equal(Object.hasOwn(record.config, 'jsModules'), false);
                    assert.equal(record.game.parts.global.extensions[moduleKey], undefined);
                    const health = game.u.uhp;
                    record.game.parts.global.hero.health.current--;
                    assert.equal(game.u.uhp, health, 'exported records do not alias the running game');
                }
                current = await session.step(key); observations.push(current);
            }
            return observations;
        } finally { await session.close(); }
    }
    assert.equal(hash(await run(true)), hash(await run(false)));
});

test('tutorial export includes separate suspended inventory before actual exit restores it', async () => {
    const { moves, ...launch } = read('tools/phase2/tutorial-state-inputs.json').entryExit;
    const { session } = await createSession(launch); let exported = 0, suspended = 0;
    try {
        for (const key of moves) {
            const current = await session.step(key);
            if (current.phase !== 'command') continue;
            const record = await neutralExport(session), state = decodeLivesnap(record, contract);
            const saved = state.global.tutorial.suspension;
            if (saved) {
                suspended++;
                assert.equal(saved.hero.inventory.length, game.gmst.invent.length);
                for (const id of saved.hero.inventory) {
                    assert.equal(state.global.entities.objects[id].placement.kind, 'free');
                    assert.equal(state.global.hero.inventory.includes(id), false);
                }
            }
            exported++;
        }
        assert.ok(exported >= 2 && suspended >= 1);
        assert.equal(game.gmst_stored, false);
    } finally { await session.close(); }
});

test('Quendor export captures registered types, retained levels and live module closure state', async () => {
    const { session } = await createSession(references.quendor.config);
    try {
        for (const key of example.segments[2].keys.slice(0, 59)) await session.step(key);
        const record = await neutralExport(session), extension = record.game.parts.global.extensions[moduleKey];
        const expected = references.quendor.game.parts.global.extensions[moduleKey];
        for (const field of ['modules', 'objectTypes', 'monsterTypes', 'artifactTypes'])
            assert.deepEqual(extension[field], expected[field]);
        assert.deepEqual(record.config.jsModules, references.quendor.config.jsModules);
        assert.ok(record.game.manifest.levels.length > 1);
        const descriptionKey = 'ai.mazesofmenace.phase2.map-descriptions.v1';
        const level = record.game.manifest.currentLevel;
        const descriptions = record.game.parts[level].extensions[descriptionKey].descriptions;
        assert.deepEqual(descriptions, [...game.level.mapDescriptions]
            .sort((a, b) => a.position[1] - b.position[1] || a.position[0] - b.position[0]));
        assert.ok(record.game.manifest.requirements.includes(descriptionKey));
        const originalText = descriptions[0].text;
        game.level.mapDescriptions.find(d => d.position[0] === descriptions[0].position[0]
            && d.position[1] === descriptions[0].position[1]).text = 'Changed landmark';
        const state = game.extensionHost.states.get('quendor');
        assert.deepEqual(extension.moduleState.quendor, state.snapshot());
        state.api.set('mirror_complete', true);
        const changed = await neutralExport(session);
        assert.equal(changed.game.parts[level].extensions[descriptionKey].descriptions[0].text, 'Changed landmark');
        assert.equal(descriptions[0].text, originalText);
        assert.equal(changed.game.parts.global.extensions[moduleKey].moduleState.quendor.mirror_complete, true);
        assert.equal(extension.moduleState.quendor.mirror_complete, false);
    } finally { await session.close(); }
});

test('host sequence and family metadata remain stable within a game and separate across games', async () => {
    let previous;
    for (let i = 0; i < 2; i++) {
        const { session } = await createSession(config);
        try {
            const first = await neutralExport(session);
            await session.step('.');
            const second = await neutralExport(session);
            assert.equal(first.game.manifest.gameId, second.game.manifest.gameId);
            assert.equal(BigInt(second.game.manifest.generation), BigInt(first.game.manifest.generation) + 1n);
            assert.equal(BigInt(second.game.manifest.checkpoint.inputSequence), 1n);
            assert.notEqual(second.game.manifest.gameId, previous);
            previous = second.game.manifest.gameId;
        } finally { await session.close(); }
    }
});

test('the native undo option determines the exported history preference', async () => {
    for (const enabled of [false, true]) {
        const { session, observation } = await createSession({ ...config,
            nethackrc: config.nethackrc + `OPTIONS=${enabled ? '' : '!'}undo\n` });
        try {
            assert.equal(observation.phase, 'command', 'the recorder option is accepted without a config error');
            assert.equal(game.iflags.undo, enabled);
            const record = await neutralExport(session);
            assert.equal(record.settings.historyEnabled, enabled);
        } finally { await session.close(); }
    }
});
