import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { setImmediate as defer } from 'node:timers/promises';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url));
const json = name => JSON.parse(read(name));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value, (_, v) => typeof v === 'bigint' ? v.toString() : v));
const nativeBytes = gunzipSync(read('tools/phase2/adjabil-source-feedback.session.json.gz'));
assert.equal(sha(nativeBytes), '661eba28d01af2b1123c480bf9ae93b06d38bcb7073d27015d827468dac2e3bb');
const native = JSON.parse(nativeBytes);
assert.equal(native.version, 5); assert.equal(native.source, 'c');
assert.equal(native.segments.length, 6);
let keyCount = 0, boundaries = 0;
for (const segment of native.segments) {
    assert.deepEqual(segment.steps.map(s => s.key), [null, ...segment.moves]);
    keyCount += segment.moves.length; boundaries += segment.steps.length;
}
assert.equal(keyCount, 837); assert.equal(boundaries, 843);

// The unchanged C fixture is checked before the first gameplay import.
const { createSession } = await import('../phase2-adapter.mjs');
const GS = await import('../js/gstate.js'); // Read the live binding after each startup.
const { getRngLog } = await import('../js/rng.js');
const { DEC_TO_UNICODE } = await import('../js/terminal.js');
const { captureHeroProperties } = await import('../js/livesnap_properties.js');
const { InMemoryStorage } = await import('../js/storage.js');
const registry = json('phase2/state/nethack-5.0.0.json');
const report = { preflight: true, keys: keyCount, boundaries, ordinary: [],
    groups: [], failures: [], newCRecordings: 0 };
async function check(name, fn, negative = false) {
    try { report.groups.push({ name, passed: true, negative, ...(await fn()) }); }
    catch (e) { report.groups.push({ name, passed: false, negative });
        report.failures.push({ name, message: e.message, stack: e.stack?.slice(0, 2400) }); }
}
const rngState = () => digest([GS.game.coreCtx, GS.game.dispCtx, GS.game.luaCtx, getRngLog()]);
function snapshot() {
    const g = GS.game, u = g.u;
    const before = digest([u.intrinsic, u.uprops, u.extrinsic, u.blocked]), rng = rngState();
    const properties = captureHeroProperties(u, registry);
    assert.equal(digest([u.intrinsic, u.uprops, u.extrinsic, u.blocked]), before);
    assert.equal(rngState(), rng);
    return { moves: g.moves, level: u.ulevel, wizard: !!g.wizard,
        inventory: (g.invent || []).map(o => [o.otyp, o.invlet, o.owornmask || 0]),
        worn: ['uwep', 'uswapwep', 'uarm', 'uarmc', 'uarmh', 'uarmg', 'uarmf',
            'uarmu', 'uarms', 'uamul', 'uleft', 'uright', 'ublindf'].map(k => [k, u[k]?.otyp ?? null]),
        sleep: { intrinsic: u.intrinsic?.HSleep_resistance || 0,
            extrinsic: u.uprops?.SLEEP_RES || 0, blocked: u.blocked?.SLEEP_RES || 0,
            wire: properties['sleep resistance'] },
        propertiesSHA256: digest(properties),
        shadowTimers: structuredClone(u.wiz_intrinsic_timeouts ?? null),
        shadowBases: structuredClone(u.wiz_intrinsic_base_props ?? null) };
}

// The decoder below is copied byte-for-byte from the fixed maintained comparator.
function decodeReferenceScreen(text, cursor) {
    const cells = Array.from({ length: 24 }, () => Array.from({ length: 80 },
        () => ({ ch: ' ', color: 'default', attr: 0 })));
    let row = 0, col = 0, color = 'default', attr = 0, dec = false;
    for (const token of text.matchAll(/\x1b\[([0-9;]*)([Cm])|[\s\S]/gu)) {
        if (token[2] === 'C') { col += Number(token[1]) || 1; continue; }
        if (token[2] === 'm') {
            const codes = token[1].split(';').map(Number);
            for (let i = 0; i < codes.length; i++) {
                const n = codes[i];
                if (n === 0) { color = 'default'; attr = 0; }
                else if (n === 1) attr |= 2;
                else if (n === 4) attr |= 4;
                else if (n === 7) attr |= 1;
                else if (n === 22) attr &= ~2;
                else if (n === 24) attr &= ~4;
                else if (n === 27) attr &= ~1;
                else if (n === 39) color = 'default';
                else if (n >= 30 && n <= 37) color = n - 30;
                else if (n >= 90 && n <= 97) color = n - 90 + 8;
                else if (n === 38 && codes[i + 1] === 5) { color = codes[i + 2]; i += 2; }
                else if (n === 38 && codes[i + 1] === 2) {
                    color = '#' + codes.slice(i + 2, i + 5)
                        .map(v => v.toString(16).padStart(2, '0')).join('');
                    i += 4;
                }
            }
            continue;
        }
        const ch = token[0];
        if (ch === '\n') { row++; col = 0; continue; }
        if (ch === '\x0e') { dec = true; continue; }
        if (ch === '\x0f') { dec = false; continue; }
        if (row < 24 && col < 80)
            cells[row][col] = { ch: dec ? (DEC_TO_UNICODE[ch] || ch) : ch, color, attr };
        col++;
    }
    return { cells, cursor: { row: cursor[1], col: cursor[0], visible: true } };
}


const windows = new Set([24, 63, 85, 105, 126, 127]);
async function ordinary(index, mode) {
    const input = native.segments[index], config = {};
    for (const key of ['seed', 'datetime', 'tzOffset', 'nethackrc'])
        if (Object.hasOwn(input, key)) config[key] = input[key];
    const { session, observation } = await createSession(config, { storage: new InMemoryStorage() });
    let current = observation;
    const streams = Object.fromEntries(['screen', 'cursor', 'rng', 'animationFrames', 'observation']
        .map(k => [k, createHash('sha256')]));
    const result = { index, name: input.name, mode, states: {}, native: { screens: 0, cursors: 0,
        rng: 0, frames: 0, firstDifference: null }, consumedKeys: 0 };
    try {
        for (let i = 0; i < input.steps.length; i++) {
            const expected = input.steps[i];
            streams.screen.update(JSON.stringify(current.screen.cells) + '\n');
            streams.cursor.update(JSON.stringify(current.screen.cursor) + '\n');
            streams.rng.update(JSON.stringify(current.rng) + '\n');
            streams.animationFrames.update(JSON.stringify(current.animationFrames) + '\n');
            streams.observation.update(JSON.stringify(current) + '\n');
            if (mode === 'observed') {
                const screen = decodeReferenceScreen(expected.screen, expected.cursor);
                const checks = { screens: equal(current.screen.cells, screen.cells),
                    cursors: equal(current.screen.cursor, screen.cursor),
                    rng: equal(current.rng, expected.rng.map(c => c.split(' @')[0])),
                    frames: equal(current.animationFrames, (expected.animation_frames || [])
                        .map(f => decodeReferenceScreen(f.screen, f.cursor))) };
                for (const [key, pass] of Object.entries(checks)) if (pass) result.native[key]++;
                if (!Object.values(checks).every(Boolean) && !result.native.firstDifference)
                    result.native.firstDifference = { boundary: i, checks };
                if (i === 0 || i === input.steps.length - 1 || (index === 5 && windows.has(i)))
                    result.states[i] = snapshot();
            }
            if (i < input.moves.length) {
                if (mode === 'deferred') await defer();
                current = await session.step(input.moves[i]); result.consumedKeys++;
            }
        }
    } finally { await session.close(); }
    assert.equal(result.consumedKeys, input.moves.length);
    result.hashes = Object.fromEntries(Object.entries(streams).map(([k, h]) => [k, h.digest('hex')]));
    return result;
}
for (let i = 0; i < 6; i++) await check(`ordinary ${i}: native streams and passive/deferred neutrality`, async () => {
    const modes = [];
    for (const mode of ['observed', 'plain', 'deferred']) modes.push(await ordinary(i, mode));
    report.ordinary.push(...modes);
    assert.equal(modes[0].native.firstDifference, null);
    assert.deepEqual(modes[1].hashes, modes[0].hashes);
    assert.deepEqual(modes[2].hashes, modes[0].hashes);
    return { boundaries: native.segments[i].steps.length, hashes: modes[0].hashes };
}, i !== 5);

const C = await import('../js/const.js');
const elf = report.ordinary.find(r => r.index === 5 && r.mode === 'observed')?.states;
await check('ordinary elf: complete native timer and source transitions', () => {
    assert.ok(elf, 'complete observed elf case exists');
    const before = elf[24];
    assert.ok(before.wizard); assert.equal(before.level, 3); assert.deepEqual(before.inventory, []);
    assert.ok(before.worn.every(([, type]) => type === null));
    const high = before.sleep.intrinsic & ~C.TIMEOUT;
    for (const [at, level, added] of [[63, 3, 0], [85, 4, C.FROMRACE],
        [105, 3, 0], [126, 3, 0], [127, 3, 0]]) {
        const s = elf[at]; assert.equal(s.level, level); assert.equal(s.moves, before.moves);
        assert.equal(s.sleep.intrinsic, high | added | 100, `H word at boundary ${at}`);
        assert.equal(s.sleep.extrinsic, before.sleep.extrinsic, `E word at boundary ${at}`);
        assert.equal(s.sleep.blocked, before.sleep.blocked);
        assert.deepEqual(s.sleep.wire, { intrinsic: String(high | added | 100),
            extrinsic: String(before.sleep.extrinsic), blocked: String(before.sleep.blocked) });
        assert.equal(s.shadowTimers, null); assert.equal(s.shadowBases, null);
    }
    return { qualifiedBoundaries: [24, 63, 85, 105, 126, 127] };
});

// Constructed boundaries below are source controls, not ordinary reach evidence.
const { setup, clearMessages, messages } = await import('./half-damage-intrinsic-setup.mjs');
const { pushKeys, resetInputState } = await import('../js/input.js');
const { wiz_intrinsic } = await import('../js/wizcmds.js');
const { nh_timeout } = await import('../js/timeout.js');
const { set_itimeout } = await import('../js/potion.js');
const { mksobj } = await import('../js/mkobj.js');
const { addinv } = await import('../js/invent.js');
const { setworn, setnotworn } = await import('../js/worn.js');
const { ONAMES } = await import('../js/objects_data.js');
const props = await import('../js/youprop.js');
async function prepare() {
    await setup(); GS.game.moves = 1; GS.game.u.uinvulnerable = false;
}
async function select(name, amount = '') {
    clearMessages(); resetInputState(); pushKeys(`${amount}:${name}\r\r`);
    const before = rngState(); assert.equal(await wiz_intrinsic(), C.ECMD_OK);
    resetInputState(); return { before, after: rngState() };
}
function words(token, field) {
    return { H: GS.game.u.intrinsic?.[field] || 0, E: GS.game.u.uprops?.[token] || 0,
        B: GS.game.u.blocked?.[token] || 0 };
}
function noShadow() {
    assert.equal(GS.game.u.wiz_intrinsic_timeouts, undefined);
    assert.equal(GS.game.u.wiz_intrinsic_base_props, undefined);
}
const stateDigest = () => digest([captureHeroProperties(GS.game.u, registry),
    messages(), GS.game.nhDisplay.terminal.serialize(), getRngLog()]);

await check('constructed generic default: intrinsic timer and independent raw triples', async () => {
    await prepare(); const r = await select('sleep resistance');
    assert.deepEqual(words('SLEEP_RES', 'HSleep_resistance'), { H: 30, E: 0, B: 0 });
    assert.deepEqual(captureHeroProperties(GS.game.u, registry)['sleep resistance'],
        { intrinsic: '30', extrinsic: '0', blocked: '0' });
    assert.equal(r.after, r.before); assert.match(messages(), /Timeout for sleep resistance set to 30\./);
    noShadow();
});
await check('constructed generic increment preserves source bits and gear mask', async () => {
    await prepare(); const u = GS.game.u;
    const ring = mksobj(ONAMES.RIN_FIRE_RESISTANCE, false, false); await addinv(ring); await setworn(ring, C.W_RINGL);
    u.intrinsic.HFire_resistance = C.FROMOUTSIDE | 7;
    const r = await select('fire resistance', 5);
    assert.deepEqual(words('FIRE_RES', 'HFire_resistance'), { H: C.FROMOUTSIDE | 12, E: C.W_RINGL, B: 0 });
    assert.equal(r.after, r.before); assert.match(messages(), /increased by 5\./); noShadow();
});
await check('constructed generic saturation retains source bits', async () => {
    await prepare(); GS.game.u.intrinsic.HSleep_resistance = C.FROMOUTSIDE | (C.TIMEOUT - 2);
    await select('sleep resistance', 5);
    assert.equal(GS.game.u.intrinsic.HSleep_resistance, C.FROMOUTSIDE | C.TIMEOUT); noShadow();
});
await check('constructed gear acquired during timer survives expiry', async () => {
    await prepare(); await select('fire resistance', 3);
    const ring = mksobj(ONAMES.RIN_FIRE_RESISTANCE, false, false); await addinv(ring); await setworn(ring, C.W_RINGL);
    for (let i = 0; i < 3; i++) await nh_timeout();
    assert.deepEqual(words('FIRE_RES', 'HFire_resistance'), { H: 0, E: C.W_RINGL, B: 0 });
    assert.equal(GS.game.u.uleft, ring); noShadow();
});
await check('constructed gear removed during timer is not restored by expiry', async () => {
    await prepare(); const ring = mksobj(ONAMES.RIN_FIRE_RESISTANCE, false, false);
    await addinv(ring); await setworn(ring, C.W_RINGL); await select('fire resistance', 3); await setnotworn(ring);
    for (let i = 0; i < 3; i++) await nh_timeout();
    assert.deepEqual(words('FIRE_RES', 'HFire_resistance'), { H: 0, E: 0, B: 0 }); noShadow();
});
for (const [token, field, predicate] of [['INVULNERABLE', 'HInvulnerable', 'Invulnerable'],
    ['ADORNED', 'HAdorned', 'Adornment'], ['FIXED_ABIL', 'HFixed_abil', 'Fixed_abil'],
    ['LIFESAVED', 'HLifesaved', 'Lifesaved']]) await check(`constructed canonical countdown: ${token}`, async () => {
    await prepare(); set_itimeout(field, 2); const rng = rngState();
    for (const remaining of [1, 0]) {
        await nh_timeout(); assert.deepEqual(words(token, field), { H: remaining, E: 0, B: 0 });
        assert.equal(props[predicate](), token === 'INVULNERABLE' && remaining > 0);
    }
    assert.equal(rngState(), rng); noShadow();
});
await check('constructed prayer guard freezes and resumes the native timer', async () => {
    await prepare(); set_itimeout('HSleep_resistance', 3); GS.game.u.uinvulnerable = true;
    await nh_timeout(); assert.equal(GS.game.u.intrinsic.HSleep_resistance, 3);
    GS.game.u.uinvulnerable = false; await nh_timeout();
    assert.deepEqual(words('SLEEP_RES', 'HSleep_resistance'), { H: 2, E: 0, B: 0 });
    return { digest: stateDigest() };
}, true);
await check('constructed cancellation changes no property', async () => {
    await prepare(); const before = captureHeroProperties(GS.game.u, registry), rng = rngState();
    clearMessages(); resetInputState(); pushKeys('\x1b');
    assert.equal(await wiz_intrinsic(), C.ECMD_OK); resetInputState();
    assert.deepEqual(captureHeroProperties(GS.game.u, registry), before); assert.equal(rngState(), rng);
    return { digest: stateDigest() };
}, true);
for (const [name, field] of [['blinded', 'HBlinded'], ['deafness', 'HDeaf'],
    ['hallucinating', 'HHallucination'], ['slippery fingers', 'HGlib']])
    await check(`constructed dedicated effect preserved: ${name}`, async () => {
        await prepare(); await select(name, 3); assert.equal(GS.game.u.intrinsic[field] & C.TIMEOUT, 3);
        const active = stateDigest();
        for (let i = 0; i < 3; i++) await nh_timeout();
        assert.equal((GS.game.u.intrinsic[field] || 0) & C.TIMEOUT, 0);
        return { active, ended: stateDigest() };
    }, true);
await check('constructed fatal timer is not extended by a second menu selection', async () => {
    await prepare(); await select('petrifying', 8); await select('petrifying', 5);
    assert.equal(GS.game.u.uprops.STONED & C.TIMEOUT, 8);
    return { digest: stateDigest() };
}, true);

report.passed = report.failures.length === 0;
report.passedGroups = report.groups.filter(g => g.passed).length;
report.totalGroups = report.groups.length;
console.log(JSON.stringify({ passed: report.passed, passedGroups: report.passedGroups,
    totalGroups: report.totalGroups, nativeCases: report.ordinary.filter(r => r.mode === 'observed'
        && !r.native.firstDifference).length, failures: report.failures.map(f => ({ name: f.name, message: f.message })) }));
if (!report.passed) process.exitCode = 1;
