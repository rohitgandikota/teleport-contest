import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeText, wireLevel } from '../js/livesnap_native.js';
import { projectCommandContext, captureCommandContext, commandContextFreeObjects } from '../js/livesnap_context.js';
import { projectEntityMaps, indexNativeEntities } from '../js/livesnap_world.js';
import { projectDungeonState } from '../js/livesnap_dungeon.js';
import { objects, ONAMES } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { defsyms, def_oc_syms, def_monsyms } from '../js/drawing_data.js';
import { def_warnsyms, CQ_REPEAT, DOOR, D_LOCKED, D_CLOSED } from '../js/const.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { hands_obj } from '../js/invent.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { picklock } from '../js/lock.js';
import { engrave, engr_at } from '../js/engrave.js';
import { newuhs } from '../js/eat.js';
import { cmdq_add_ec, cmdq_add_key, cmdq_add_dir, cmdq_add_int, cmdq_add_userinput } from '../js/cmd.js';
import { extcmdlist } from '../js/extcmd_data.js';
import { setup as quiet, clearMessages, messages, seed } from './half-damage-intrinsic-setup.mjs';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json');
const contract = { registry, schema: read('phase2/state/livesnap.schema.json') };
const fixtures = ['base', 'quendor'].map(name => read(`phase2/example/${name}.livesnap.json`));
const example = read('phase2/example/session.json');
const symbols = { P: defsyms.map(s => ({ ch: s.sym, dec: false })), O: def_oc_syms, M: def_monsyms,
    W: def_warnsyms.map(s => s.ch), X: [' ', ' ', '`', 'I', '', ''] };
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
async function setup(wire = fixtures[0]) {
    const state = decodeLivesnap(wire, contract), nativeObjects = [...objects], nativeMonsters = [...mons];
    let extensionTypes;
    if (wire.config.jsModules?.length) {
        const choices = prepareModules(wire.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, ns) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, ns, { state: owned.api, on: (e, fn) => hooks.on(choice.id, e, fn) });
        });
        try { extensionTypes = buildExtensionTypes(declarations); } finally { close(); }
        for (const t of extensionTypes.objects) nativeObjects[t.index] = t.data;
        for (const t of extensionTypes.monsters) nativeMonsters[t.index] = t.data;
    }
    const dungeon = projectDungeonState(state, nativeTables(registry, {})).root;
    const tables = nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes,
        dungeons: dungeon.dungeons, dungeonKeys: dungeon.dungeon_keys });
    const world = projectEntityMaps(state, tables, symbols);
    const stage = (mode = 'continuous') => ({ ...dungeon, ...world.root, moves: Number(state.manifest.checkpoint.moves),
        level: world.levels.get(state.manifest.currentLevel), ...projectCommandContext(state, tables, world, dungeon, mode) });
    return { state, tables, world, dungeon, stage, capture: root => captureCommandContext(root, tables, world.entities) };
}
function live() {
    const tables = nativeTables(registry, { objects: game.objects, mons: game.mons, dungeons: game.dungeons, dungeonKeys: game.dungeon_keys });
    const id = wireLevel(game.u.uz, tables), levels = new Map([[id, game.level]]);
    const entities = indexNativeEntities(game, levels, commandContextFreeObjects(game));
    const record = captureCommandContext(game, tables, entities);
    const state = { global: { commandContext: record }, manifest: { currentLevel: id, checkpoint: { moves: String(game.moves) } },
        entities: { resolve(ref, part, kind) {
            const id = ref.$ref.split('/').at(-1); assert.ok(entities[kind].has(id)); return { id };
        } } };
    return { record, tables, entities, stage: mode => projectCommandContext(state, tables, { entities, levels }, game, mode) };
}
function install(staged) {
    const { context, iflags, ...rest } = staged;
    Object.assign(game.context, context); Object.assign(game.iflags, iflags); Object.assign(game, rest);
}
async function base(action) {
    const { session } = await createSession(example.segments[0].config);
    try { for (const key of example.segments[0].keys) await session.step(key); return await action(session); }
    finally { await session.close(); }
}

test('both complete external contexts use native owners without aliases or effects', async () => {
    for (const wire of fixtures) {
        const s = await setup(wire), before = structuredClone(s.state.global.commandContext);
        const rng = contexts(), calls = getRngLog().length, root = s.stage();
        assert.deepEqual(s.capture(root), before);
        root.context.digging.pos.x = 42; root.context.tribute.enabled = false;
        assert.deepEqual(s.state.global.commandContext, before);
        assert.deepEqual(contexts(), rng); assert.equal(getRngLog().length, calls);
    }
});

test('nonneutral scalar memory, raw masks, historical identities and UTF-8 text survive', async () => {
    const s = await setup(), r = s.state.global.commandContext;
    for (const key of Object.keys(r)) {
        if (typeof r[key] === 'boolean') r[key] = true;
        else if (typeof r[key] === 'number') r[key] = 7;
        else if (typeof r[key] === 'string' && /^\d+$/.test(r[key])) r[key] = '123';
    }
    Object.assign(r, { runMode: 'automatic travel', startingPet: 'monster:70001', startingPetSpecies: 'orc',
        currentFruit: 'fruit:127', tipsShown: '15', jingle: 'café', lastPushedBoulder: 'object:70002',
        savedMealHungerCategory: 'hungry', lastReportedBurden: 'overloaded', lastHitPosition: [71, 19],
        rememberedTravelTarget: [65, 18], monsterAlignmentCacheMove: '0' });
    r.digging = { effort: 19, level: 'level:1', position: [7, 8], lastDigMove: '100', down: true, chewing: true, warned: true, quiet: true };
    r.tin.usedTurns = 3; r.tin.requiredTurns = 11; r.spellbook.remainingDelay = -17;
    Object.assign(r.meal, { usedTurns: 4, requiredTurns: 8, nutritionPerTurnCode: -25,
        couldChoke: true, fullWarningGiven: true, eating: true, resetAtTurnEnd: true });
    r.takeoff = { remainingMask: '4294967295', currentMask: '1', remainingDelay: 3, cancelledPuttingOn: true, verb: 'disarming' };
    r.engraving = { text: 'café', nextCharacterIndex: 3, stylus: null, type: 'dust', position: [7, 8], actionCount: 2 };
    r.warningTarget = { objectTraits: ['undead', 'elf', 'giant'], polymorphedTraits: ['orc', 'demon'], species: 'vampire' };
    r.splitObjects = { parent: 'object:70003', child: 'object:70004' };
    r.tribute = { enabled: false, bookStocked: true, deathNoticed: true };
    r.novel = { object: 'object:70005', passageCount: 3, passageIndices: [12, 7, 28] };
    r.achievementTracking = { minesPrize: 'object:70006', minesPrizeType: 'luckstone', sokobanPrize: 'object:70007',
        sokobanPrizeType: 'bag of holding', castlePrize: 'object:70008', castlePrizeType: 'wand of wishing', minetownReached: true };
    r.lifeLists = { seenUpClose: '123456789012', photographed: '9999999999' };
    const root = s.stage(); assert.deepEqual(s.capture(root), r);
    for (const mode of registry.enums.commandRunMode) {
        r.runMode = mode.key; assert.equal(s.stage().context.run, mode.cValue);
        assert.equal(s.capture(s.stage()).runMode, mode.key);
    }
    assert.equal(root.context.engraving.text, nativeText('café')); assert.equal(root.context.engraving.stylus, hands_obj);
    assert.equal(root.context.warntype.species, s.tables.mons[s.tables.index('monster', 'vampire')]);
    assert.equal(root.context.achieveo.castle_prize_old, 70008); assert.equal(root.context.novel.pasg.length, 30);
    root.context.startingpet_mid = 80000; root.context.seer_turn++;
    const changed = s.capture(root); assert.equal(changed.startingPet, 'monster:80000'); assert.equal(changed.nextClairvoyanceMove, '124');
});

test('all lock methods retain independent object and door targets, including zero elapsed turns', async () => {
    const s = await setup(), r = s.state.global.commandContext;
    const object = { $ref: '#/entities/objects/object:47' }, door = [7, 8];
    const methods = ['skeleton key', 'lock pick', 'credit card'].map(tool => ({ kind: 'picking', tool }))
        .concat(['blade', 'blunt'].map(force => ({ kind: 'forcing', force })));
    let checks = 0;
    for (const method of methods) for (const box of [null, object]) for (const at of [null, door]) for (const usedTurns of [0, 7]) {
        r.lockAttempt = { usedTurns, successChance: -21, magicKey: true, method, box, door: at };
        const root = s.stage();
        assert.deepEqual(s.capture(root).lockAttempt, box || at || usedTurns ? r.lockAttempt : null);
        if (box) assert.equal(root.xlock.box, s.world.entities.objects.get('object:47'));
        if (at) assert.equal(root.xlock.door, root.level.at(...at));
        checks++;
    }
    r.lockAttempt = { usedTurns: 1, successChance: 42, magicKey: false, method: methods[0], box: null, door: null,
        target: { kind: 'door', position: door } };
    const { target, ...current } = r.lockAttempt;
    assert.deepEqual(s.capture(s.stage()).lockAttempt, { ...current, door });
    console.log(JSON.stringify({ lockCombinations: checks }));
});

test('interrupted operations share authoritative entities and ignore stale disk relink identifiers', async () => {
    const s = await setup(), r = s.state.global.commandContext, ref = { $ref: '#/entities/objects/object:47' };
    r.tin.object = ref; r.spellbook.object = ref; r.meal.object = ref; r.engraving.stylus = ref;
    const mon = [...s.world.entities.monsters.keys()][0];
    r.polearm.lastTarget = { $ref: `${s.world.entities.parts.get(mon)}#/entities/monsters/${mon}` };
    const root = s.stage(), obj = s.world.entities.objects.get('object:47');
    for (const v of [root.context.tin.tin, root.context.spbook.book, root.context.victual.piece, root.context.engraving.stylus]) assert.equal(v, obj);
    root.context.tin.o_id = 9000; root.context.polearm.m_id = 9001;
    assert.deepEqual(s.capture(root), r);
    root.context.digging.level = { dnum: 0, dlevel: -1 }; root.context.digging.effort = 12;
    assert.equal(s.capture(root).digging.level, null); assert.equal(s.capture(root).digging.effort, 12);
});

test('repeat queues preserve native command identity and historical C-load resets only specified facts', async () => {
    const s = await setup(), r = s.state.global.commandContext;
    r.repeatCommand = [{ kind: 'command', command: 'apply' }, { kind: 'key', character: 'a' },
        { kind: 'direction', direction: { dx: -1, dy: 1, dz: 0 } }, { kind: 'user input' }, { kind: 'integer', value: 17 }];
    r.lastHitPosition = [7, 8]; r.lastMonsterCorpseDestroyed = true; r.savedMealHungerCategory = 'weak';
    const root = s.stage(); assert.deepEqual(s.capture(root), r);
    assert.equal(root.command_queue[CQ_REPEAT][0].ec_entry, extcmdlist.find(e => e.ef_txt === 'apply'));
    const loaded = s.capture(s.stage('c-load'));
    assert.deepEqual(loaded, { ...r, repeatCommand: [], lastHitPosition: [0, 0], lastMonsterCorpseDestroyed: false, savedMealHungerCategory: null });
    root.command_queue[0] = [{}]; assert.throws(() => s.capture(root), /canned queue/);
    root.command_queue[0] = null; root.in_doagain = true; assert.throws(() => s.capture(root), /repeat/);
    root.in_doagain = false; root.command_queue[1][0].ec_entry = { ...root.command_queue[1][0].ec_entry };
    assert.throws(() => s.capture(root), /native table identity/);
});

test('alignment cache shares a departed special level in the same move and drops stale cache facts', async () => {
    const s = await setup(), r = s.state.global.commandContext;
    const special = s.dungeon.sp_levchn.find(l => wireLevel(l.dlevel, s.tables) !== s.state.manifest.currentLevel);
    r.monsterAlignmentCacheMove = s.state.manifest.checkpoint.moves;
    r.monsterAlignmentCacheSpecialLevel = wireLevel(special.dlevel, s.tables);
    const root = s.stage(); assert.equal(root._align_shift_cache.slev, special); assert.deepEqual(s.capture(root), r);
    root.moves++; const stale = s.capture(root);
    assert.equal(stale.monsterAlignmentCacheMove, '0'); assert.equal(stale.monsterAlignmentCacheSpecialLevel, null);
    root.moves--; root._align_shift_cache.slev = { ...special };
    assert.throws(() => s.capture(root), /native identity/);
});

test('native lock continuation mutates the original box and map cell after context reinstallation', async () => {
    for (const target of ['box', 'door']) {
        await quiet(); const box = mksobj(ONAMES.LARGE_BOX, false, false);
        await place_object(box, game.u.ux, game.u.uy); box.olocked = 1; box.otrapped = 0;
        const door = game.level.at(game.u.ux + 1, game.u.uy); Object.assign(door, { typ: DOOR, doormask: D_LOCKED });
        game.u.dx = 1; game.u.dy = 0;
        game.xlock = { usedtime: 2, chance: 100, magic_key: false, picktyp: ONAMES.LOCK_PICK,
            box: target === 'box' ? box : null, door: target === 'door' ? door : null };
        const c = live(), before = contexts(), calls = getRngLog().length;
        install(c.stage()); assert.deepEqual(contexts(), before); assert.equal(getRngLog().length, calls);
        clearMessages(); seed(); assert.equal(await picklock(), 0);
        if (target === 'box') { assert.equal(box.olocked, 0); assert.equal(box.lknown, 1); assert.equal(game.xlock.box, box); }
        else { assert.equal(door.doormask, D_CLOSED); assert.equal(game.xlock.door, door); }
        assert.match(messages(), /succeed in/); assert.ok(getRngLog().some(line => line.startsWith('rn2(100)=')));
    }
});

test('native finger engraving, meal warning and queue producers consume restored context owners', async () => {
    await quiet();
    game.context.engraving = { text: 'hello world again', nextc: 0, stylus: hands_obj, type: 1,
        pos: { x: game.u.ux, y: game.u.uy }, actionct: 0 };
    install(live().stage()); assert.equal(game.context.engraving.stylus, hands_obj);
    assert.equal(await engrave(), 1); assert.ok(game.context.engraving.nextc > 0);
    install(live().stage()); assert.equal(await engrave(), 0);
    assert.equal(game.context.engraving.actionct, 2); assert.equal(game.context.engraving.nextc, 0);
    assert.equal(engr_at(game.u.ux, game.u.uy).engr_txt, 'hello world again');
    install(live().stage()); assert.equal(game.context.engraving.stylus, null);
    game.saved_hs = true; game.save_hs = 3; game.u.uhs = 2; game.u.uhunger = 100;
    install(live().stage()); clearMessages(); await newuhs(false);
    assert.equal(game.saved_hs, false); assert.equal(game.u.uhs, 2); assert.match(messages(), /only feel hungry now/);
    game.command_queue = [null, null]; cmdq_add_ec(CQ_REPEAT, extcmdlist.find(e => e.ef_txt === 'apply'));
    cmdq_add_key(CQ_REPEAT, 'b'); cmdq_add_dir(CQ_REPEAT, 1, 0, 0); cmdq_add_userinput(CQ_REPEAT); cmdq_add_int(CQ_REPEAT, 23);
    const expected = live().record.repeatCommand; install(live().stage()); assert.deepEqual(live().record.repeatCommand, expected);
    const free = mksobj(ONAMES.TIN, false, false);
    game.context.tin = { tin: free, usedtime: 1, reqtime: 8 }; game.context.victual = { piece: free };
    assert.deepEqual(commandContextFreeObjects(game), [free]);
    const c = live(); assert.equal(c.entities.parts.get(`object:${free.o_id}`), 'global');
    install(c.stage()); assert.equal(game.context.tin.tin, free); assert.equal(game.context.victual.piece, free);
});

test('unrepresentable context facts reject without silently dropping pending work', async () => {
    const s = await setup(), root = s.stage();
    s.state.global.commandContext.repeatCommand = [{ kind: 'key', character: 'é' }];
    assert.throws(() => s.stage(), /one byte/); s.state.global.commandContext.repeatCommand = [];
    s.state.global.commandContext.jingle = '你好'; assert.throws(() => s.stage(), /five bytes/);
    root.occupation = () => {}; assert.throws(() => s.capture(root), /active occupation/); root.occupation = null;
    root.context.extensionTransfer = { dnum: 1, dlevel: 2, at: [4, 5] };
    assert.throws(() => s.capture(root), /pending extension transfer/); delete root.context.extensionTransfer;
    root.context.tips = 16; assert.throws(() => s.capture(root), /unregistered tip/); root.context.tips = 0;
    root.context.warntype.obj = 1; assert.throws(() => s.capture(root), /warning traits/); root.context.warntype.obj = 0;
    root.context.no_of_wizards = 1; root.context.seer_turn = Number.MAX_SAFE_INTEGER + 1;
    assert.throws(() => s.capture(root), /lose precision/); root.context.seer_turn = 0;
    root.xlock = { usedtime: 1, picktyp: 0, door: { ...root.level.at(7, 8) } };
    assert.throws(() => s.capture(root), /current-level cell/);
});

test('ordinary context matches the external record and reinstalls preserve repeat commands and following play', async () => {
    const expected = decodeLivesnap(fixtures[0], contract).global.commandContext;
    const keys = [...'.\x01s\x01#attributes\n \x1b']; let restores = 0;
    async function trace(restore) {
        return base(async session => {
            assert.deepEqual(live().record, expected); const out = [];
            for (const key of keys) {
                const observation = await session.step(key); out.push(observation);
                if (!restore || observation.phase !== 'command') continue;
                const c = live(), before = contexts(), calls = getRngLog().length, ident = game.context.ident;
                const staged = c.stage();
                const result = await session.restoreCommandBoundary(() => install(staged));
                assert.deepEqual(result, { ...observation, rng: [], animationFrames: [] });
                assert.deepEqual(live().record, c.record); assert.equal(game.context.ident, ident);
                assert.deepEqual(contexts(), before); assert.equal(getRngLog().length, calls); restores++;
            }
            return out;
        });
    }
    assert.deepEqual(await trace(true), await trace(false)); assert.ok(restores >= 5);
    console.log(JSON.stringify({ contextReinstalls: restores, pairedObservations: keys.length }));
});
