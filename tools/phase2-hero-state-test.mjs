import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables } from '../js/livesnap_native.js';
import { projectDungeonState } from '../js/livesnap_dungeon.js';
import { projectEntityMaps, indexNativeEntities } from '../js/livesnap_world.js';
import { projectHeroState, captureHeroState, heroFreeObjects } from '../js/livesnap_hero.js';
import { captureGlyphNumber } from '../js/livesnap_glyph.js';
import { objects } from '../js/objects_data.js';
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
import { punish, unpunish } from '../js/read.js';
import { unplacebc } from '../js/ball.js';
import { setup as quiet } from './half-damage-intrinsic-setup.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const symbols = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);

async function external(name = 'base') {
    const state = decodeLivesnap(read(`phase2/example/${name}.livesnap.json`), { registry, schema });
    const nativeObjects = [...objects], nativeMonsters = [...mons]; let extensionTypes;
    if (state.config.jsModules?.length) {
        const choices = prepareModules(state.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, ns) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, ns, { state: owned.api, on: (event, fn) => hooks.on(choice.id, event, fn) });
        });
        try { extensionTypes = buildExtensionTypes(declarations); } finally { close(); }
        for (const type of extensionTypes.objects) nativeObjects[type.index] = type.data;
        for (const type of extensionTypes.monsters) nativeMonsters[type.index] = type.data;
    }
    const dungeon = projectDungeonState(state, nativeTables(registry, {})).root;
    const tables = nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes,
        dungeons: dungeon.dungeons, dungeonKeys: dungeon.dungeon_keys });
    const world = projectEntityMaps(state, tables, symbols);
    return { state, tables, entities: world.entities,
        stage: () => projectHeroState(state, tables, symbols, world.entities),
        capture: root => captureHeroState(root, tables, world.entities, 'main', false) };
}

test('both external records reconstruct the complete hero with shared equipment and no effects', async () => {
    for (const name of ['base', 'quendor']) {
        const s = await external(name), before = structuredClone(s.state.global.hero), rng = contexts();
        const root = s.stage();
        assert.deepEqual(s.capture(root), before);
        assert.equal(root.u.uwep, s.entities.objects.get(`object:${root.u.uwep.o_id}`));
        root.u.uhp--; root.u.bc_felt = 3;
        assert.equal(s.capture(root).health.current, before.health.current - 1);
        assert.equal(s.capture(root).punishment.feltMask, 3);
        assert.deepEqual(s.state.global.hero, before); assert.deepEqual(contexts(), rng);
    }
});

test('registered extension species use their native table identities in hero forms and disguises', async () => {
    const s = await external('quendor');
    const added = [...s.tables.entries('monster')].filter(t => t.key.startsWith('mod:'));
    assert.ok(added.length > 0);
    for (const type of added) {
        const poly = s.state.global.hero.polymorph;
        poly.currentSpecies = poly.chameleonBaseSpecies = type.key;
        poly.appearance = { kind: 'monster', value: type.key, descriptionKnown: true };
        const root = s.stage();
        assert.equal(root.youmonst.data, s.tables.mons[type.cIndex]);
        assert.deepEqual(s.capture(root), s.state.global.hero);
    }
});

test('all disguise arms preserve detail and known-description flags without stale residue', async () => {
    const s = await external(), h = s.state.global.hero;
    const symbol = token => registry.enums.mapSymbol.find(row => row.cToken === token).key;
    const appearances = [{ kind: 'self', value: null }, { kind: 'monster', value: 'giant ant' },
        { kind: 'map feature', value: symbol('S_room') },
        ...['unaligned', 'chaotic', 'neutral', 'lawful'].map(altarAlignment =>
            ({ kind: 'map feature', value: symbol('S_altar'), altarAlignment })),
        { kind: 'object', value: 'long sword' }, { kind: 'object', value: 'slime mold', fruit: 'fruit:1' },
        ...['corpse', 'statue', 'figurine', 'egg', 'tin'].flatMap(value => [null, 'giant ant'].map(objectSpecies =>
            ({ kind: 'object', value, objectSpecies })))];
    for (const appearance of appearances) for (const descriptionKnown of [false, true]) {
        h.polymorph.appearance = { ...appearance, descriptionKnown };
        const root = s.stage(); assert.deepEqual(s.capture(root), h);
        if (appearance.kind === 'self') {
            root.youmonst.mcorpsenm = root.youmonst.mextra.mcorpsenm = 100;
            assert.deepEqual(s.capture(root).polymorph.appearance, h.polymorph.appearance);
        }
    }
    console.log(JSON.stringify({ disguiseCases: appearances.length * 2 }));
});

test('zeroed, NO_GLYPH and cached under-glyphs stay distinct after unpunishment', async () => {
    const s = await external(), root = s.stage();
    delete root.u.bglyph; root.u.cglyph = -1;
    const p = s.capture(root).punishment;
    assert.deepEqual(p.ballUnderlyingGlyph, captureGlyphNumber(0, s.tables));
    assert.deepEqual(p.chainUnderlyingGlyph, { kind: 'unexplored' });
    const glyphs = [{ kind: 'nothing' }, { kind: 'invisible monster' }, { kind: 'warning', level: 5 },
        { kind: 'monster', species: 'giant ant', gender: 'female', presentation: 'pet' },
        { kind: 'object', detail: { kind: 'object', object: 'long sword' }, pileTop: true }];
    for (const glyph of glyphs) {
        Object.assign(s.state.global.hero.punishment, { ballUnderlyingGlyph: glyph,
            chainUnderlyingGlyph: glyph, displayOrder: [], feltMask: 3 });
        assert.deepEqual(s.capture(s.stage()), s.state.global.hero);
    }
    s.state.global.hero.punishment.displayOrder = ['ball'];
    assert.throws(s.stage, /ball and chain order/);
    s.state.global.hero.punishment.displayOrder = ['ball', 'chain'];
    assert.throws(s.stage, /share a floor square/);
});

function live() {
    const tables = nativeTables(registry, { objects: game.objects, mons: game.mons,
        dungeons: game.dungeons, dungeonKeys: game.dungeon_keys, extensionTypes: game.extensionTypes });
    const current = `level:${game.dungeons[game.u.uz.dnum].ledger_start + game.u.uz.dlevel}`;
    const entities = indexNativeEntities(game, new Map([[current, game.level]]), heroFreeObjects(game));
    const hero = captureHeroState(game, tables, entities, 'main', !!game.context.travel);
    const state = { global: { hero, time: { birthDatetime: new Date(game.ubirthday * 1000).toISOString().replace('.000Z', 'Z') } },
        entities: { resolve(ref) { return { id: ref.$ref.split('/').at(-1) }; } } };
    return { hero, entities, stage: () => projectHeroState(state, tables, symbols, entities) };
}

test('actual punishment ownership and glyph producers remain connected through restoration', async () => {
    await quiet(); await punish(null);
    const ball = game.u.uball, chain = game.u.uchain, first = live(), rng = contexts();
    const staged = first.stage(); assert.equal(staged.u.uball, ball); assert.equal(staged.u.uchain, chain);
    assert.deepEqual(first.hero.punishment.displayOrder, ['ball', 'chain']);
    Object.assign(game, staged); assert.deepEqual(live().hero, first.hero); assert.deepEqual(contexts(), rng);
    unplacebc();
    assert.deepEqual(new Set(heroFreeObjects(game)), new Set([ball, chain]));
    const loose = live(); assert.equal(loose.entities.objects.get(`object:${ball.o_id}`), ball);
    assert.equal(loose.stage().u.uchain, chain);
    assert.deepEqual(loose.hero.punishment.displayOrder, []);
    // The native memory outlives the attached objects.
    const before = loose.hero.punishment;
    unpunish();
    const after = live().hero.punishment;
    assert.equal(after.ball, null); assert.equal(after.chain, null);
    assert.deepEqual(after.displayOrder, []);
    assert.deepEqual(after.ballUnderlyingGlyph, before.ballUnderlyingGlyph);
    assert.deepEqual(after.chainUnderlyingGlyph, before.chainUnderlyingGlyph);
});

test('complete hero replacement preserves ordinary command continuation and all RNG contexts', async () => {
    const config = read('phase2/example/session.json').segments[0].config;
    const keys = ['.', 'i', '\u001b', '2', 's', '\u0012', '.', 'i', '\u001b'];
    let reinstalls = 0;
    async function run(restore) {
        const { session, observation } = await createEngineSession(config); let current = observation;
        const out = [current];
        try {
            for (const key of keys) {
                if (restore && current.phase === 'command') {
                    const before = live(), rng = contexts(), staged = before.stage();
                    const restored = await session.restoreCommandBoundary(() => Object.assign(game, staged));
                    assert.deepEqual(restored, { ...current, rng: [], animationFrames: [] });
                    assert.deepEqual(live().hero, before.hero); assert.deepEqual(contexts(), rng); reinstalls++;
                }
                current = await session.step(key); out.push(current);
            }
        } finally { await session.close(); }
        return out;
    }
    assert.deepEqual(await run(true), await run(false));
    assert.ok(reinstalls > 0); console.log(JSON.stringify({ reinstalls, observations: keys.length + 1 }));
});
