// Remembered landmarks survive temporary animation cleanup without changing map memory.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const root = new URL('../', import.meta.url), repo = root;
const read = (name, base = root) => JSON.parse(fs.readFileSync(new URL(name, base)));
const json = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? `${v}n` : v);
const hash = value => crypto.createHash('sha256').update(json(value)).digest('hex');
const input = read('tools/phase2/landmark-paint-inputs.json');
const example = read('phase2/example/session.json', repo);
const record = read('phase2/example/quendor.livesnap.json', repo);
assert.deepEqual(input.nativePrefixKeys, example.segments[2].keys.slice(0, 59));
assert.deepEqual(input.continuationKeys, example.segments[3].keys);
assert.equal(input.nativePrefixKeys.length, 59);
assert.equal(input.continuationKeys.length, 30);
await import(new URL('js/jsmain.js', root));
const { setup, messages } = await import(new URL('tools/half-damage-intrinsic-setup.mjs', root));
const { remembered_glyph_image, stored_glyph_image, stone_glyph_image, map_background,
    show_glyph_image, gbuf_at, map_object } = await import(new URL('js/display.js', root));
const { mksobj, place_object } = await import(new URL('js/mkobj.js', root));
const { ONAMES } = await import(new URL('js/objects_data.js', root));
const { ROOM } = await import(new URL('js/const.js', root));
const { cmap_names: CM } = await import(new URL('js/drawing_data.js', root));
const { showsym } = await import(new URL('js/symbols.js', root));
const { set_levltyp } = await import(new URL('js/mkmaze.js', root));
const { getRngLog } = await import(new URL('js/rng.js', root));
const { NO_COLOR, CLR_RED } = await import(new URL('js/terminal.js', root));
const { createSession, importLivesnap } = await import(new URL('phase2-adapter.mjs', root));

const focused = [], ordinary = [];
await setup('Wizard', 'OPTIONS=!bones\n');
const { game } = await import(new URL('js/gstate.js', root));
const x = 33, y = 10, loc = game.level.at(x, y);
const sideEffects = () => structuredClone({ core: game.coreCtx, display: game.dispCtx,
    lua: game.luaCtx, log: getRngLog(), memory: loc.remembered_glyph,
    moves: game.moves, x: game.u.ux, y: game.u.uy, messages: messages() });
const clean = () => {
    set_levltyp(x, y, ROOM); loc.seenv = 255; loc.waslit = 1; loc.lit = 1;
    game.flags.color = true; game.level.mapDescriptions = [];
    map_background(x, y, 0);
};
const description = extra => game.level.mapDescriptions = [{ position: [x, y], text: 'a native landmark', ...extra }];
async function check(name, body, negative = false) {
    clean();
    try { const result = await body(); focused.push({ name, negative, pass: true, ...result }); }
    catch (e) { focused.push({ name, negative, pass: false, error: e.stack }); }
}
async function expectImage(style) {
    const original = stored_glyph_image(loc.remembered_glyph), before = sideEffects();
    const expected = { ...original, ...style };
    const actual = remembered_glyph_image(x, y);
    assert.deepEqual(actual, expected);
    assert.deepEqual(sideEffects(), before);
    return { imageSha256: hash(actual), memorySha256: hash(loc.remembered_glyph) };
}
await check('literal landmark and color retain exact native memory and identity', async () => {
    description({ glyph: '#', color: 'red' });
    return expectImage({ disp_ch: '#', disp_decgfx: false, disp_color: CLR_RED });
});
await check('named landmark follows active symbols', async () => {
    description({ glyph: 'S_corr' }); const symbol = showsym(CM.S_corr);
    return expectImage({ disp_ch: symbol.ch, disp_decgfx: !!symbol.dec });
});
await check('darkroom over room qualifies for its landmark', async () => {
    description({ glyph: '#', color: 'red' });
    loc.remembered_glyph.glyph = { kind: 'cmap', cmap: CM.S_darkroom };
    return expectImage({ disp_ch: '#', disp_decgfx: false, disp_color: CLR_RED });
});
await check('color-only landmark preserves background character', async () => {
    description({ color: 'red' }); return expectImage({ disp_color: CLR_RED });
});
await check('color-off preserves native color policy with literal landmark', async () => {
    description({ glyph: '#', color: 'red' }); game.flags.color = false;
    return expectImage({ disp_ch: '#', disp_decgfx: false, disp_color: NO_COLOR });
});
await check('no description leaves complete native image unchanged', () => expectImage({}), true);
await check('unseen background does not disclose the landmark', async () => {
    description({ glyph: '#', color: 'red' }); loc.seenv = 0;
    return expectImage({});
}, true);
await check('a trap memory remains a native trap over described floor', async () => {
    description({ glyph: '#', color: 'red' });
    loc.remembered_glyph = { ch: '^', color: NO_COLOR,
        glyph: { kind: 'cmap', cmap: CM.S_arrow_trap } };
    return expectImage({});
}, true);
await check('different remembered terrain remains native', async () => {
    description({ glyph: '#', color: 'red' });
    loc.remembered_glyph = { ch: '+', color: NO_COLOR,
        glyph: { kind: 'cmap', cmap: CM.S_vcdoor } };
    return expectImage({});
}, true);
await check('actual object memory is not replaced by the terrain landmark', async () => {
    const object = mksobj(ONAMES.DAGGER, false, false);
    await place_object(object, x, y); map_object(object, 0);
    description({ glyph: '#', color: 'red' });
    assert.equal(loc.remembered_glyph.glyph.kind, 'obj');
    return expectImage({});
}, true);
for (const [name, cell] of [
    ['monster', { ch: 'a', color: NO_COLOR, glyph: { kind: 'mon', mnum: 0, glyphnum: 0 } }],
    ['remembered invisible', { ch: 'I', color: NO_COLOR, glyph: { kind: 'invis' } }],
    ['unexplored', { ch: ' ', color: NO_COLOR, glyph: { kind: 'unexplored' } }],
]) await check(`${name} glyph is not replaced by the terrain landmark`, async () => {
    description({ glyph: '#', color: 'red' }); loc.remembered_glyph = structuredClone(cell);
    return expectImage({});
}, true);
await check('missing native memory remains the cleanup stone image', async () => {
    description({ glyph: '#', color: 'red' }); loc.remembered_glyph = null;
    const before = sideEffects(), image = remembered_glyph_image(x, y);
    assert.deepEqual(image, stone_glyph_image()); assert.deepEqual(sideEffects(), before);
    return { imageSha256: hash(image) };
}, true);
await check('a captured source landmark paints elsewhere without destination substitution', async () => {
    description({ glyph: '#', color: 'red' });
    game.level.mapDescriptions.push({ position: [34, y], text: 'destination', glyph: '!' });
    const before = sideEffects(), image = remembered_glyph_image(x, y);
    show_glyph_image(34, y, image);
    assert.equal(gbuf_at(34, y).disp_ch, '#');
    assert.equal(gbuf_at(34, y).disp_color, CLR_RED);
    assert.deepEqual(sideEffects(), before);
});

function differences(a, b) {
    const out = [];
    const visit = (a, b, path) => {
        if (Object.is(a, b) || out.length === 12) return;
        if (a && b && typeof a === 'object' && typeof b === 'object'
            && Array.isArray(a) === Array.isArray(b))
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
                visit(a[key], b[key], `${path}.${key}`);
        else out.push({ path, actual: a, expected: b });
    };
    visit(a, b, '$'); return out;
}
const reference = process.argv.includes('--reference');
if (reference) {
const continuation = [];
for (const importing of [false, true]) {
    let session;
    try {
        let start = importing ? await importLivesnap(record)
            : await createSession({ ...example.segments[2].config, jsModules: record.config.jsModules });
        session = start.session; let observation = start.observation;
        if (!importing) for (const key of input.nativePrefixKeys) observation = await session.step(key);
        const observations = [{ ...observation, rng: [], animationFrames: [] }];
        for (const key of input.continuationKeys) observations.push(await session.step(key));
        continuation.push(observations);
        const screens = observations.flatMap(o => [...o.animationFrames, o.screen]);
        const calls = observations.flatMap(o => o.rng);
        const expectedScreens = example.reference.screens.slice(input.referenceScreenOffset);
        const expectedCalls = example.reference.rng.slice(input.referenceRngOffset);
        const perScreen = screens.map((s, i) => hash(s) === hash(expectedScreens[i]));
        const rngExact = json(calls) === json(expectedCalls);
        ordinary.push({ name: importing ? 'fresh-import-continuation' : 'native-prefix-continuation',
            pass: perScreen.every(Boolean) && rngExact, observations: observations.length,
            screens: screens.length, exactScreens: perScreen.filter(Boolean).length,
            firstMismatch: perScreen.indexOf(false), calls: calls.length, rngExact,
            frames: observations.reduce((n, o) => n + o.animationFrames.length, 0),
            screenDifferences: differences(screens, expectedScreens), rngDifferences: differences(calls, expectedCalls),
            streams: { screen: hash(screens.map(s => s.cells)), cursor: hash(screens.map(s => s.cursor)),
                rng: hash(calls), slices: hash(observations.map(o => [o.phase, o.turn, o.rng.length])),
                frames: hash(observations.map(o => o.animationFrames)) },
            wholeSha256: hash(observations), screenHashes: screens.map(hash) });
    } finally { await session?.close(); }
}
assert.deepEqual(continuation[0], continuation[1]);
}
const report = { node: process.version, focused,
    focusedPassed: focused.filter(r => r.pass).length, focusedChecks: focused.length,
    ordinary, nativeImportExact: reference ? true : null,
    passed: focused.every(r => r.pass) && ordinary.every(r => r.pass) };
console.log(JSON.stringify(report));
if (!report.passed) process.exitCode = 1;
