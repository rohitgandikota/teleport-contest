import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeLivesnap, encodeLivesnap } from '../js/livesnap.js';
import { projectGameplayState, captureGameplayState } from '../js/livesnap_gameplay.js';
import { installIdentityState } from '../js/livesnap_identity.js';
import { objects, obj_descr } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { defsyms, def_oc_syms, def_monsyms } from '../js/drawing_data.js';
import { def_warnsyms } from '../js/const.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { capture_bubble_state, install_bubble_state } from '../js/mkmaze.js';
import { topologize, somexy, add_subroom } from '../js/mklev.js';
import { selection_from_mkroom, selection_getpoint } from '../js/selvar.js';
import { inside_room } from '../js/sp_lev.js';
import { roomIndex } from '../js/game.js';
import { ROOMOFFSET, MAXNROFROOMS } from '../js/const.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const contract = { registry, schema };
const fixtures = Object.fromEntries(['base', 'quendor'].map(name =>
    [name, decodeLivesnap(read(`phase2/example/${name}.livesnap.json`), contract)]));
const symbols = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
const canonical = state => JSON.parse(encodeLivesnap(state, contract));
function sameRecord(actual, expected) {
    const differences = [];
    function compare(a, b, path) {
        if (differences.length >= 12 || Object.is(a, b)) return;
        if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(a[key], b[key], `${path}.${key}`);
        } else differences.push({ path, actual: Array.isArray(a) ? `array(${a.length})` : a,
            expected: Array.isArray(b) ? `array(${b.length})` : b });
    }
    compare(actual, expected, '$');
    assert.deepEqual(differences, []);
}

async function launchFor(state) {
    const launch = { currentSeed: state.config.seed, flags: { legacy: true },
        objects: [...objects], mons: [...mons], obj_descr: [...obj_descr] };
    if (state.config.jsModules?.length) {
        const choices = prepareModules(state.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const registry = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, ns) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(registry, choice, ns, { state: owned.api, on: (event, fn) => hooks.on(choice.id, event, fn) });
        });
        try { launch.extensionTypes = buildExtensionTypes(registry); } finally { close(); }
        for (const type of launch.extensionTypes.objects) {
            launch.objects[type.index] = type.data; launch.obj_descr[type.index] = type.descr;
        }
        for (const type of launch.extensionTypes.monsters) launch.mons[type.index] = type.data;
    }
    return launch;
}

// Only the tested gameplay slice replaces fields here. Envelope metadata,
// history, tutorial and module closures are independently owned, not captured
// by this component. Canonical encoding also checks all cross-part links.
function combined(state, captured) {
    return { ...state, global: { ...state.global, ...captured.global },
        levels: new Map([...captured.levels].map(([id, level]) => [id, { ...state.levels.get(id), ...level }])) };
}

test('all assembled gameplay owners reproduce both complete external component sets', async () => {
    for (const state of Object.values(fixtures)) {
        const launch = await launchFor(state), before = canonical(state), rng = contexts();
        const projected = projectGameplayState(state, registry, launch, symbols);
        assert.deepEqual(contexts(), rng); assert.deepEqual(canonical(state), before);
        installIdentityState(projected.root, projected.identity);
        const captured = captureGameplayState(projected.root, registry, projected.bubbles);
        const emitted = canonical(combined(state, captured));
        sameRecord(emitted, before);
        assert.equal(projected.root.context.ident, Number(state.global.identity.nextEntity));
        assert.equal(projected.root.u.uwep, projected.entities.objects.get(`object:${projected.root.u.uwep.o_id}`));
        assert.equal(captured.current, state.manifest.currentLevel);
        assert.deepEqual(contexts(), rng);
    }
});

test('staging isolates mutable native owners, saved records and all RNG streams', async () => {
    const state = fixtures.base, launch = await launchFor(state), before = canonical(state);
    const a = projectGameplayState(state, registry, launch, symbols);
    const b = projectGameplayState(state, registry, launch, symbols);
    a.root.u.uhp--; a.root.invent[0].quan++;
    a.root.objects[0].oc_name_known = 1;
    a.root.coreCtx.m[0] ^= 1n; a.root.dispCtx.r[0] ^= 1n; a.root.luaCtx.n--;
    assert.equal(b.root.u.uhp, state.global.hero.health.current);
    assert.notEqual(a.root.invent[0].quan, b.root.invent[0].quan);
    assert.notEqual(a.root.coreCtx.m[0], b.root.coreCtx.m[0]);
    assert.notEqual(a.root.dispCtx.r[0], b.root.dispCtx.r[0]);
    assert.notEqual(a.root.luaCtx.n, b.root.luaCtx.n);
    assert.deepEqual(canonical(state), before);
});

test('ordinary base gameplay matches the supplied state apart from its documented zero-glyph discrepancy', async () => {
    const input = read('phase2/example/session.json').segments[0];
    const { session } = await createEngineSession(input.config);
    try {
        for (const key of input.keys) await session.step(key);
        game.gameId = fixtures.base.global.identity.gameId;
        const rng = contexts(), screen = game.nhDisplay.terminal.serialize();
        const captured = captureGameplayState(game, registry, capture_bubble_state());
        const expected = canonical(fixtures.base);
        // u_init_misc zeroes struct you; FIELDS 5 explicitly requires glyph 0
        // even without punishment. The supplied example instead stores -1.
        // Check this disagreement explicitly, without changing the fixture or
        // native values. Both external records still round trip exactly above.
        for (const [native, wire] of [['bglyph', 'ballUnderlyingGlyph'], ['cglyph', 'chainUnderlyingGlyph']]) {
            assert.equal(game.u[native] ?? 0, 0);
            assert.deepEqual(expected.game.parts.global.hero.punishment[wire], { kind: 'unexplored' });
            const zero = { kind: 'monster', species: 'giant ant', gender: 'male', presentation: 'normal' };
            assert.deepEqual(captured.global.hero.punishment[wire], zero);
            expected.game.parts.global.hero.punishment[wire] = zero;
        }
        sameRecord(canonical(combined(fixtures.base, captured)), expected);
        assert.deepEqual(contexts(), rng); assert.equal(game.nhDisplay.terminal.serialize(), screen);
    } finally { await session.close(); }
});

test('joint gameplay replacement preserves subsequent observations without any replay or RNG', async () => {
    const input = read('phase2/example/session.json').segments[0];
    const keys = ['.', '2', 's', 'i', '\u001b', '\u0012', '.']; let reinstalls = 0;
    async function run(restore) {
        const { session } = await createEngineSession(input.config); let current;
        try {
            for (const key of input.keys) current = await session.step(key);
            game.gameId = fixtures.base.global.identity.gameId;
            const observations = [current];
            for (const key of keys) {
                if (restore && current.phase === 'command') {
                    const captured = captureGameplayState(game, registry, capture_bubble_state());
                    const state = combined(fixtures.base, captured);
                    const rng = contexts(), staged = projectGameplayState(state, registry, game, symbols);
                    assert.deepEqual(contexts(), rng);
                    const result = await session.restoreCommandBoundary(() => {
                        // This component replaces gameplay fields. Keep the
                        // presentation/host fields sharing flags and iflags,
                        // including the existing initialized window system.
                        const { flags, iflags, ...root } = staged.root;
                        Object.assign(game.flags, flags); Object.assign(game.iflags, iflags);
                        Object.assign(game, root); installIdentityState(game, staged.identity);
                        install_bubble_state(staged.bubbles);
                    });
                    assert.deepEqual(result, { ...current, rng: [], animationFrames: [] });
                    assert.deepEqual(captureGameplayState(game, registry, capture_bubble_state()).global.rng, captured.global.rng);
                    assert.deepEqual(getRngLog(), rng[3]); reinstalls++;
                }
                current = await session.step(key); observations.push(current);
            }
            return observations;
        } finally { await session.close(); }
    }
    sameRecord(await run(true), await run(false));
    assert.ok(reinstalls > 0); console.log(JSON.stringify({ reinstalls, observations: keys.length + 1 }));
});

test('room consumers use sorted slots while creation indices remain saved', async () => {
    const { session } = await createEngineSession(read('phase2/example/session.json').segments[0].config);
    try {
        const level = game.level, slot = 2, room = level.rooms[slot];
        assert.equal(room.roomnoidx, 3); assert.equal(roomIndex(level, room), slot);
        level.at(room.lx, room.ly).roomno = 0;
        topologize(room);
        assert.equal(level.at(room.lx, room.ly).roomno, slot + ROOMOFFSET);
        const selected = selection_from_mkroom(room);
        assert.equal(selection_getpoint(room.lx, room.ly, selected), 1);
        room.irregular = true;
        assert.equal(inside_room(room, room.lx, room.ly), true);
        const position = {};
        assert.equal(somexy(room, position), true);
        assert.equal(level.at(position.x, position.y).roomno, slot + ROOMOFFSET);
        room.irregular = false;
        const sub = add_subroom(room, room.lx, room.ly, room.lx + 1, room.ly + 1, false, 0, true);
        topologize(sub);
        assert.equal(roomIndex(level, sub), MAXNROFROOMS + 1);
        assert.equal(level.at(sub.lx, sub.ly).roomno, MAXNROFROOMS + 1 + ROOMOFFSET);
        assert.equal(room.roomnoidx, 3);
    } finally { await session.close(); }
});
