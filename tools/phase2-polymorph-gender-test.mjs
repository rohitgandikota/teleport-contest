import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { decodeLivesnap } from '../js/livesnap.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { PMNAMES } from '../js/monst_data.js';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url)));
const input = read('phase2/polymorph-gender-inputs.json');
const contract = { schema: read('../phase2/state/livesnap.schema.json'), registry: read('../phase2/state/nethack-5.0.0.json') };
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const parts = record => record.game.parts;
const facts = () => ({ activeFemale: !!game.flags.female, savedHumanFemale: !!game.u.mfemale,
    initialGender: game.flags.initgend, currentSpecies: game.u.umonnum, baseSpecies: game.u.umonster,
    // C initializes u with zeroes; the native JS scalar may be absent before polymorph.
    underwater: !!game.u.uinwater, remainingTurns: game.u.mtimedone ?? 0, move: game.moves });
let currentCase = null, boundary = 0, checks = 0;
const rows = [];
function eq(a, b, why) { checks++; assert.deepEqual(a, b, why); }
function fatal(error) {
    console.log(JSON.stringify({ pass: false, checks, rows, currentCase, boundary,
        facts: game?.u ? facts() : null, error: String(error.stack || error) }));
    process.exit(1);
}
process.on('unhandledRejection', fatal);
process.on('uncaughtException', fatal);
const selected = process.argv[2] === undefined ? [0, 1] : [Number(process.argv[2])];
assert.ok(selected.every(i => i === 0 || i === 1));

function checkGender(record, native, i, cp) {
    const state = decodeLivesnap(record, contract);
    eq(state.global.player.gender, native.activeFemale ? 'female' : 'male', 'current native female flag');
    eq(state.global.hero.polymorph.savedHumanGender, native.savedHumanFemale ? 'female' : 'male', 'independent parked gender');
    eq(state.global.player.initialGender, i ? 'female' : 'male', 'unchanged creation selection');
    if (cp === 59) {
        eq(native.currentSpecies, native.baseSpecies, 'actual human prefix');
        eq(native.activeFemale, !!i, 'original RC gender');
    } else {
        eq(native.currentSpecies, PMNAMES.PM_WATER_NYMPH, 'actual water-nymph form');
        eq(native.activeFemale, true, 'C M2_FEMALE branch');
        eq(native.savedHumanFemale, !!i, 'C saved original human gender');
        eq(native.underwater, true, 'original submerged producer');
    }
}

for (const i of selected) {
    currentCase = input.labels[i]; boundary = 0;
    const { name, moves, ...config } = input.inputs[i];
    const observations = [], saved = [], states = [], beforeChecks = checks;
    let session, final;
    try {
        const opened = await createSession(config); session = opened.session;
        observations.push(opened.observation);
        for (const key of moves) {
            boundary++;
            const observation = await session.step(key); observations.push(observation);
            if (input.checkpoints.includes(boundary)) {
                eq(observation.phase, 'command', 'fixed original checkpoint');
                const native = facts(), rng = contexts(), log = structuredClone(getRngLog());
                const record = await session.exportLivesnap();
                eq(facts(), native, 'export does not change gender/form state');
                eq(contexts(), rng, 'export does not draw RNG'); eq(getRngLog(), log, 'export adds no hidden draw');
                checkGender(record, native, i, boundary);
                saved.push({ cp: boundary, record, native, observation }); states.push({ boundary, ...native });
            }
        }
        eq(boundary, 121, 'all original keys');
        for (const key of input.followingKeys) observations.push(await session.step(key));
        final = await session.exportLivesnap();
    } finally { await session?.close(); }
    const imports = [];
    for (const { cp, record, native, observation } of saved) {
        const original = structuredClone(record), state = decodeLivesnap(record, contract);
        let imported;
        try {
            const opened = await importLivesnap(record); imported = opened.session;
            eq(opened.observation, { ...observation, rng: [], animationFrames: [] }, 'full saved observation');
            eq(facts(), native, 'current and parked native fields survive import independently');
            eq(contexts(), [state.global.rng.core, state.global.rng.display, state.global.rng.lua], 'three restored RNG streams');
            eq(getRngLog(), [], 'no import RNG');
            const reexport = await imported.exportLivesnap();
            eq(parts(reexport), parts(record), 'every public game part survives');
            eq(record, original, 'source record unchanged');
            checkGender(reexport, facts(), i, cp);
            const tail = moves.slice(cp) + input.followingKeys;
            const output = [];
            for (let n = 0; n < tail.length; n++) {
                const next = await imported.step(tail[n]); output.push(next);
                eq(next, observations[cp + n + 1], `independent forward observation ${cp + n + 1}`);
            }
            eq(parts(await imported.exportLivesnap()), parts(final), 'entire continued game parts');
            imports.push({ boundary: cp, continuationKeys: tail.length, observationSHA256: hash(output) });
        } finally { await imported?.close(); }
    }
    rows.push({ name, label: currentCase, checks: checks - beforeChecks, keys: moves.length,
        states, imports, forwardSHA256: hash(observations.slice(0, 122)), finalPartsSHA256: hash(parts(final)),
        fullObservationsSHA256: hash(observations), originalStreams: {
            screens: hash(observations.slice(0, 122).map(x => x.screen.cells)),
            cursors: hash(observations.slice(0, 122).map(x => x.screen.cursor)),
            rng: hash(observations.slice(0, 122).map(x => x.rng)),
            frames: hash(observations.slice(0, 122).map(x => x.animationFrames)),
            phases: hash(observations.slice(0, 122).map(x => x.phase)),
        } });
}
console.log(JSON.stringify({ pass: true, checks, rows }));
