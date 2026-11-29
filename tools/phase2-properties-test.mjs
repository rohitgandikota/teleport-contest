import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { captureHeroProperties, installHeroProperties } from '../js/livesnap_properties.js';
import { propertyExtrinsic, setPropertyExtrinsic } from '../js/hero_properties.js';
import { propertynames } from '../js/timeout.js';
import { setworn, setnotworn } from '../js/worn.js';
import { W_ARMC, W_ART, W_RINGL, W_RINGR,
    FROMEXPER, FROMRACE, FROMOUTSIDE, FROMFORM } from '../js/const.js';
import { adjabil } from '../js/attrib.js';
import { setup, clearMessages, messages } from './half-damage-intrinsic-setup.mjs';
import { Hallucination } from '../js/youprop.js';
import { getRngLog } from '../js/rng.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const external = ['base', 'quendor'].map(name =>
    read(`phase2/example/${name}.livesnap.json`).game.parts.global.hero.properties);
const example = read('phase2/example/session.json');
const rngState = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);

test('both external property tables install completely without retaining input records', () => {
    assert.equal(registry.enums.property.length, 68);
    for (const properties of external) {
        const before = structuredClone(properties), u = { uprops: { 0: W_RINGR } };
        installHeroProperties(u, properties, registry);
        assert.deepEqual(captureHeroProperties(u, registry), properties);
        assert.equal(u.uprops[0], W_RINGR, 'the non-property slot is independent');
        u.intrinsic.HCold_resistance = 27;
        assert.equal(captureHeroProperties(u, registry)['cold resistance'].intrinsic, '27');
        assert.deepEqual(properties, before);
    }
    const empty = captureHeroProperties({}, registry);
    assert.equal(Object.keys(empty).length, 68);
    assert.ok(Object.values(empty).every(p => Object.values(p).every(v => v === '0')));
});

test('ordinary official base play produces its entire raw C property table', async () => {
    const { config, keys } = example.segments[0];
    const { session } = await createSession(config);
    try {
        for (const key of keys) await session.step(key);
        const before = structuredClone(game.u), rng = rngState();
        assert.deepEqual(captureHeroProperties(game.u, registry), external[0]);
        assert.deepEqual(game.u, before);
        assert.deepEqual(rngState(), rng);
    } finally { await session.close(); }
});

test('native ability grants retain starting sources and announce only the C source transitions', async () => {
    await setup('Valkyrie', 'OPTIONS=gender:female\n');
    const cold = game.u.intrinsic.HCold_resistance;
    assert.equal(cold & (FROMEXPER | FROMOUTSIDE), FROMEXPER | FROMOUTSIDE);
    const beforeRng = rngState();
    for (const [source, announces] of [[0, true], [13, true], [FROMFORM, true],
        [FROMOUTSIDE, false], [FROMRACE, false]]) {
        clearMessages();
        game.u.intrinsic.HFast = source;
        await adjabil(6, 7);
        assert.equal(game.u.intrinsic.HFast, source | FROMEXPER);
        assert.equal(messages().includes('You feel quick!'), announces);
        clearMessages();
        await adjabil(7, 6);
        assert.equal(game.u.intrinsic.HFast || 0, source);
        assert.equal(messages().includes('You feel slow!'), announces);
    }
    clearMessages();
    await adjabil(1, 0);
    assert.equal(game.u.intrinsic.HCold_resistance & FROMOUTSIDE, FROMOUTSIDE);
    assert.equal(game.u.intrinsic.HCold_resistance & FROMEXPER, 0);
    assert.deepEqual(rngState(), beforeRng);
});

test('all three words stay independent for every property, including overlapping legacy slots', () => {
    const properties = Object.fromEntries(registry.enums.property.map(p => [p.key, {
        intrinsic: String(0x04000000 + p.cIndex),
        extrinsic: String(2 ** 40 + W_ART + p.cIndex),
        blocked: String(2 ** 41 + p.cIndex),
    }]));
    const u = {};
    installHeroProperties(u, properties, registry);
    assert.deepEqual(captureHeroProperties(u, registry), properties);
    for (const token of ['SICK', 'STONED', 'VOMITING', 'SLIMED']) {
        const row = registry.enums.property.find(p => p.cToken === token);
        assert.equal(u.uprops[token], Number(properties[row.key].intrinsic));
        assert.equal(u.extrinsic[token], Number(properties[row.key].extrinsic));
        assert.equal(u.blocked[token], Number(properties[row.key].blocked));
    }
    assert.equal(u.EWounded_legs, Number(properties['wounded legs'].extrinsic));
    u.intrinsic.HHallucination = 3;
    u.uprops.HALLUC = 99; // A stale positive display alias is not the timer.
    u.extrinsic.HALLUC = 17;
    assert.deepEqual(captureHeroProperties(u, registry).hallucination,
        { intrinsic: '3', extrinsic: '17', blocked: properties.hallucination.blocked });
    installHeroProperties(u, captureHeroProperties(u, registry), registry);
    assert.equal(u.uprops.HALLUC, 3);
});

test('missing or inexact property words reject before changing the hero', () => {
    const u = { intrinsic: { HFast: 7 }, uprops: { 0: W_RINGL }, unrelated: 13 };
    for (const field of ['intrinsic', 'extrinsic', 'blocked']) {
        const bad = structuredClone(external[0]);
        bad['life saving'][field] = '9007199254740993';
        const before = structuredClone(u);
        assert.throws(() => installHeroProperties(u, bad, registry), /lose precision/);
        assert.deepEqual(u, before);
    }
    const bad = structuredClone(external[0]);
    delete bad['life saving'];
    const before = structuredClone(u);
    assert.throws(() => installHeroProperties(u, bad, registry), /triple is absent/);
    assert.deepEqual(u, before);
});

test('native wear and loss change extrinsic masks without overwriting timers or high bits', async () => {
    const config = read('tools/phase2/hero-cases.json')[0].config;
    const { session } = await createSession(config);
    try {
        const cloak = game.u.uarmc, type = game.objects[cloak.otyp];
        await setworn(null, W_ARMC);
        const beforeRng = rngState();
        for (const token of ['SICK', 'STONED', 'VOMITING', 'SLIMED', 'HALLUC', 'WOUNDED_LEGS', 'COLD_RES']) {
            const row = registry.enums.property.find(p => p.cToken === token);
            const intrinsic = propertynames.find(p => p.prop_num === row.cIndex).key;
            const owner = intrinsic.startsWith('H') ? (game.u.intrinsic ||= {}) : (game.u.uprops ||= {});
            owner[intrinsic] = 27;
            if (token === 'HALLUC') game.u.uprops.HALLUC = 27;
            type.oc_oprop = row.cIndex;
            setPropertyExtrinsic(game.u, token, 2 ** 40);
            await setworn(cloak, W_ARMC);
            assert.equal(propertyExtrinsic(game.u, token), 2 ** 40 + W_ARMC);
            assert.equal(owner[intrinsic], 27);
            await setnotworn(cloak);
            assert.equal(propertyExtrinsic(game.u, token), 2 ** 40);
            assert.equal(owner[intrinsic], 27);
            setPropertyExtrinsic(game.u, token, 0);
        }
        assert.deepEqual(rngState(), beforeRng);
    } finally { await session.close(); }
});

let reinstalls = 0, hallucinatedReinstalls = 0, observations = 0;
async function trace(config, keys, restore) {
    const { session, observation } = await createSession(config);
    let current = observation;
    const result = [];
    try {
        for (const key of [...keys, null]) {
            result.push(current);
            if (current.phase === 'command') {
                const before = structuredClone(game.u), rng = rngState();
                const properties = captureHeroProperties(game.u, registry);
                assert.deepEqual(game.u, before, 'capture must not materialize lazy slots');
                if (restore) {
                    if (Hallucination()) hallucinatedReinstalls++;
                    const boundary = await session.restoreCommandBoundary(() =>
                        installHeroProperties(game.u, properties, registry));
                    assert.deepEqual(boundary, { ...current, rng: [], animationFrames: [] });
                    assert.deepEqual(captureHeroProperties(game.u, registry), properties);
                    reinstalls++;
                }
                assert.deepEqual(rngState(), rng);
            }
            if (key !== null) current = await session.step(key);
        }
        return result;
    } finally { await session.close(); }
}
test('property reinstalls preserve actual equipment, shape change and hallucination continuations', async () => {
    const recipes = read('tools/phase2/hero-cases.json').map(r => ({ config: r.config,
        keys: r.actions.map(a => a.keys).join('') }));
    for (const { moves, ...config } of read('tools/phase2/resume-cases.json').segments)
        recipes.push({ config, keys: moves });
    for (const { config, keys } of recipes) {
        const expected = await trace(config, keys, false);
        const actual = await trace(config, keys, true);
        assert.deepEqual(actual, expected);
        observations += actual.length;
    }
    assert.ok(hallucinatedReinstalls > 0);
});
process.on('beforeExit', () => console.log(JSON.stringify({ propertyCount: 68, observations,
    reinstalls, hallucinatedReinstalls, fullImport: false })));
