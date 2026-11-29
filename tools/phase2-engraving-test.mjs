import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { projectEngraving, captureEngraving } from '../js/livesnap_level.js';
import { nativeText } from '../js/livesnap_native.js';
import { decodeLivesnap, LivesnapError } from '../js/livesnap.js';
import * as owner from '../js/engrave.js';
import * as candidateState from '../js/gstate.js';
import * as candidateSession from '../js/phase2_session.js';
import * as candidateRng from '../js/rng.js';
import { capture_message_history } from '../js/tty/topl.js';
import { DUST, HEADSTONE } from '../js/const.js';

const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const schema = read('phase2/state/livesnap.schema.json');
const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial,playmode:debug\n' };
// tty/getline.c:53 acknowledges the preceding writing message before getlin.
// look_here's terrain/engraving messages also need their fixed acknowledgement.
const ordinaryKeys = ['E- Hi!\r', ': ', 'E-y ?\r', ': '];
const reports = [];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const record = (extra = {}) => ({ id: 'engraving:4:5', position: [4, 5], type: 'dust',
    completionMove: '19', actualText: 'Hi!', rememberedText: 'old', pristineText: 'éHi!',
    recoverableText: 'éHi!', recoverableRememberedText: 'MÉold', guardsObjects: false,
    wipeproof: false, read: false, revealed: false, extensions: {}, ...extra });
const rngState = () => structuredClone([candidateState.game.coreCtx,
    candidateState.game.dispCtx, candidateState.game.luaCtx, candidateRng.getRngLog()]);
async function withGame(fn) {
    const { session, observation } = await candidateSession.createEngineSession(config);
    try {
        assert.equal(observation.phase, 'command');
        await fn(session, candidateState.game, observation);
    } finally { await session.close(); }
}
async function install(session, game, rows) {
    const before = rngState(), terminal = game.nhDisplay.terminal.serialize();
    await session.restoreCommandBoundary(() => { game.level.lev_engr = rows.map(projectEngraving); });
    assert.deepEqual(rngState(), before);
    assert.equal(game.nhDisplay.terminal.serialize(), terminal);
}
const atHero = (game, extra = {}) => record({ id: `engraving:${game.u.ux}:${game.u.uy}`,
    position: [game.u.ux, game.u.uy], ...extra });

test('six types retain arbitrary UTF-8 prefixes and independent byte offsets from current values', () => {
    for (const type of ['dust', 'engraving', 'burn', 'mark', 'blood', 'headstone']) {
        const r = record({ type }), e = projectEngraving(r);
        assert.equal(e.engr_txt_offset, 2); assert.equal(e.engr_remembered_offset, 3);
        assert.equal(e.engr_txt_prefix, nativeText('é'));
        assert.deepEqual(captureEngraving(e), r);
        e.engr_txt = 'changed'; e.engr_txt_remembered = 'new'; e.engr_time = 42;
        assert.deepEqual(captureEngraving(e), { ...r, actualText: 'changed', rememberedText: 'new',
            recoverableText: 'échanged', recoverableRememberedText: 'MÉnew', completionMove: '42' });
    }
    const r = record({ actualText: 'café', rememberedText: '', pristineText: 'a café',
        recoverableText: '  café', recoverableRememberedText: 'x' });
    assert.deepEqual(captureEngraving(projectEngraving(r)), r);
    const noPrefix = record(); delete noPrefix.recoverableText; delete noPrefix.recoverableRememberedText;
    assert.deepEqual(captureEngraving(projectEngraving(noPrefix)), noPrefix);
});

test('document decoding and native projection admit arbitrary prefixes; projection rejects a non-suffix', () => {
    const wire = read('phase2/example/base.livesnap.json'), level = wire.game.parts['level:1'], r = record();
    level.entities.engravings ||= {}; level.ordering.engravings ||= [];
    level.entities.engravings[r.id] = r;
    if (!level.ordering.engravings.includes(r.id)) level.ordering.engravings.push(r.id);
    const decoded = decodeLivesnap(wire, { registry, schema });
    assert.deepEqual(captureEngraving(projectEngraving(decoded.levels.get('level:1').entities.engravings[r.id])), r);
    level.entities.engravings[r.id].recoverableText = 'wrong';
    const bad = decodeLivesnap(wire, { registry, schema }).levels.get('level:1').entities.engravings[r.id];
    assert.throws(() => projectEngraving(bad), LivesnapError);
    assert.throws(() => projectEngraving(record({ recoverableRememberedText: 'wrong' })), LivesnapError);
});

test('real look reads the visible suffix, tests pristine at its byte offset and retains the memory prefix', async () => {
    await withGame(async (session, game) => {
        for (const [pristine, expected] of [['éHi!', 'You read: "Hi!"'], ['éHi?', 'You read: "Hi!".']]) {
            const r = atHero(game, { pristineText: pristine });
            await install(session, game, [r]);
            const observations = [];
            for (const key of ': \x1b') observations.push(await session.step(key));
            assert.equal(observations.at(-1).phase, 'command');
            const history = capture_message_history();
            const messages = [...history.messages, history.pendingMessage].filter(Boolean).map(m => m.text);
            assert.ok(messages.some(m => m.includes(expected)), JSON.stringify(messages));
            if (!expected.endsWith('.')) assert.ok(!messages.some(m => m.includes(expected + '.')));
            const out = captureEngraving(owner.engr_at(game.u.ux, game.u.uy));
            assert.deepEqual(out, { ...r, rememberedText: 'Hi!', recoverableRememberedText: 'MÉHi!', read: true, revealed: true });
            reports.push({ actualRead: expected, actualOffset: 2, memoryOffset: 3,
                observations: observations.length, traceSha256: digest(observations) });
        }
    });
});

test('real wiping advances only the actual prefix, retains old erased spaces and respects protected owners', async () => {
    await withGame(async (session, game) => {
        const r = atHero(game, { actualText: '  Hi!', recoverableText: 'P  Hi!', pristineText: 'P  Hi!',
            completionMove: String(game.moves) });
        await install(session, game, [r]);
        const before = rngState(); owner.wipe_engr_at(game.u.ux, game.u.uy, 0, false);
        const e = owner.engr_at(game.u.ux, game.u.uy);
        assert.deepEqual(captureEngraving(e), { ...r, actualText: 'Hi!' });
        assert.equal(e.engr_txt_prefix, 'P  '); assert.equal(e.engr_txt_offset, 3);
        assert.equal(owner.sengr_at('P', e.x, e.y, false), null);
        assert.equal(owner.sengr_at('Hi!', e.x, e.y, true), e);
        assert.deepEqual(rngState(), before);
        delete e.engr_txt_prefix; e.engr_txt_offset = 2; e.engr_txt = ' Hi!';
        owner.wipe_engr_at(e.x, e.y, 0, false);
        assert.equal(captureEngraving(e).recoverableText, '   Hi!');
        assert.equal(e.engr_txt_offset, 3);
        e.nowipeout = true; const protectedRow = structuredClone(e);
        owner.wipe_engr_at(e.x, e.y, 12, true); assert.deepEqual(e, protectedRow);
        e.nowipeout = false; e.engr_type = HEADSTONE; const headstone = structuredClone(e);
        owner.wipe_engr_at(e.x, e.y, 12, true); assert.deepEqual(e, headstone);
        e.engr_type = DUST; e.engr_txt = '   ';
        owner.wipe_engr_at(e.x, e.y, 0, false); assert.equal(owner.engr_at(e.x, e.y), null);
        assert.deepEqual(rngState(), before);
    });
});

test('real save rewinds exact bytes; restore strips only spaces, resets time and retains written chain order', async () => {
    await withGame(async (session, game) => {
        const a = atHero(game), b = record({ actualText: 'tail', recoverableText: '  tail',
            rememberedText: 'past', recoverableRememberedText: ' past', pristineText: 'tail' });
        assert.notDeepEqual(a.position, b.position);
        await install(session, game, [a, b]);
        const before = rngState(), saved = owner.save_engravings();
        assert.equal(saved[0].engr_txt, nativeText('éHi!'));
        assert.equal(saved[0].engr_txt_remembered, nativeText('MÉold'));
        for (const e of game.level.lev_engr) {
            assert.equal(e.engr_txt_offset, 0); assert.equal(e.engr_remembered_offset, 0);
            assert.equal(e.engr_txt_prefix, ''); assert.equal(e.engr_remembered_prefix, '');
        }
        owner.rest_engravings(JSON.parse(JSON.stringify(saved)));
        const out = game.level.lev_engr.map(captureEngraving);
        const expectedA = { ...a, completionMove: String(game.moves), actualText: 'éHi!', rememberedText: 'MÉold' };
        delete expectedA.recoverableText; delete expectedA.recoverableRememberedText;
        assert.deepEqual(out, [expectedA, { ...b, completionMove: String(game.moves) }]);
        assert.deepEqual(rngState(), before);
        // Historical records have no explicit prefixes; their offsets meant erased spaces.
        const old = game.level.lev_engr[1]; delete old.engr_txt_prefix; delete old.engr_remembered_prefix;
        assert.equal(owner.save_engravings()[1].engr_txt, '  tail');
        assert.equal(old.engr_txt_remembered, ' past');
        // The actual reader now sees the full non-space prefix after rewind/reload.
        const observed = [];
        for (const key of ': \x1b') observed.push(await session.step(key));
        assert.equal(observed.at(-1).phase, 'command');
        const history = capture_message_history();
        assert.ok([...history.messages, history.pendingMessage].filter(Boolean)
            .some(m => m.text.includes(nativeText('You read: "éHi!"'))));
        assert.equal(captureEngraving(game.level.lev_engr[0]).rememberedText, 'éHi!');
        reports.push({ savedOrder: out.map(e => e.id), restoredMove: game.moves, exactBackingBytes: true });
    });
});

test('sanitization changes only the visible actual suffix; make and forget use native owner state', async () => {
    await withGame(async (session, game) => {
        await install(session, game, [atHero(game, { actualText: 'A\x01B', recoverableText: 'X\x02A\x01B' })]);
        const before = rngState(); owner.sanitize_engravings();
        const e = owner.engr_at(game.u.ux, game.u.uy);
        assert.equal(e.engr_txt, 'A.B'); assert.equal(e.engr_txt_prefix, 'X\x02');
        assert.equal(captureEngraving(e).recoverableText, 'X\x02A.B');
        assert.equal(captureEngraving(e).recoverableRememberedText, 'MÉold');
        owner.make_engr_at(e.x, e.y, 'new', null, game.moves, DUST);
        const made = owner.engr_at(e.x, e.y);
        assert.equal(made.engr_txt_prefix, ''); assert.equal(made.engr_remembered_prefix, '');
        assert.equal(made.engr_txt_offset, 0); assert.equal(made.engr_remembered_offset, 0);
        made.eread = made.erevealed = 1; const text = captureEngraving(made);
        owner.forget_engravings();
        assert.deepEqual(captureEngraving(made), { ...text, read: false, revealed: false });
        assert.deepEqual(rngState(), before);
    });
});

test('actual append after external import copies only visible text into a fresh native allocation', async () => {
    await withGame(async (session, game) => {
        await install(session, game, [atHero(game)]);
        const observations = [];
        for (const key of 'E-y ?\r') observations.push(await session.step(key));
        assert.equal(observations.at(-1).phase, 'command');
        const e = owner.engr_at(game.u.ux, game.u.uy);
        assert.ok(e.engr_txt.startsWith('Hi!')); assert.equal(e.engr_txt.length, 4);
        assert.equal(e.engr_txt_prefix, ''); assert.equal(e.engr_remembered_prefix, '');
        assert.equal(e.engr_txt_offset, 0); assert.equal(e.engr_remembered_offset, 0);
        assert.equal(game.occupation, null);
        reports.push({ appendKeys: 'E-y ?\r', actualText: e.engr_txt, traceSha256: digest(observations) });
    });
});

test('ordinary engraving/read/append matches the pinned trace and continuous reinstalls', async () => {
    const histories = [], states = [];
    for (const mode of ['ordinary', 'reinstall']) {
        const api = candidateSession;
        const state = candidateState;
        const { session, observation } = await api.createEngineSession(config), observations = [observation], snapshots = [];
        try {
            assert.equal(observation.phase, 'command');
            const game = state.game;
            assert.ok(!(game.level.lev_engr || []).some(e => e.x === game.u.ux && e.y === game.u.uy));
            for (const keys of ordinaryKeys) {
                for (const key of keys) observations.push(await session.step(key));
                assert.equal(observations.at(-1).phase, 'command', `${mode}/${JSON.stringify(keys)}`);
                const e = game.level.lev_engr.find(e => e.x === game.u.ux && e.y === game.u.uy);
                assert.ok(e && e.engr_type === DUST && e.engr_txt.length >= 3);
                assert.equal(game.occupation, null); assert.ok(game.u.uhp > 0);
                snapshots.push(captureEngraving(e));
                if (mode === 'reinstall') {
                    const all = game.level.lev_engr.map(captureEngraving);
                    await install(session, game, all);
                    assert.deepEqual(game.level.lev_engr.map(captureEngraving), all);
                }
            }
            histories.push(observations); states.push(snapshots);
            reports.push({ ordinary: mode, keys: ordinaryKeys.join('').length, observations: observations.length,
                traceSha256: digest(observations), stateSha256: digest(snapshots) });
        } finally { await session.close(); }
    }
    // Recorded before the owner change, from the isolated baseline graph.
    assert.equal(digest(histories[0]), 'cf635bc6dd8643d3e81c678f5183b48b8d4620801106d44bc34e08b73f253924');
    assert.deepEqual(histories[1], histories[0]);
    assert.deepEqual(states[1], states[0]);
});

process.once('beforeExit', () => console.log('ENGRAVING_REPORT ' + JSON.stringify(reports)));
