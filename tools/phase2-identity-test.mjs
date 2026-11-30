import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables } from '../js/livesnap_native.js';
import { projectDungeonState } from '../js/livesnap_dungeon.js';
import { captureIdentityState, projectIdentityState, installIdentityState } from '../js/livesnap_identity.js';
import { createEngineSession } from '../js/phase2_session.js';
import { game, resetGame } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { reset_commands, cmdbind_get, bind_key, update_rest_on_space } from '../js/cmd.js';
import { extcmdlist, EXTCMD_FLAGS } from '../js/extcmd_data.js';
import { mons } from '../js/monst_data.js';
import { objects, ONAMES, SKILLS } from '../js/objects_data.js';
import { regex_match } from '../js/posixregex.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const records = ['base', 'quendor'].map(name => read(`phase2/example/${name}.livesnap.json`));
const states = records.map(record => decodeLivesnap(record, { registry, schema }));
const digest = value => createHash('sha256').update(JSON.stringify(value, (_, v) => typeof v === 'bigint' ? v.toString() : v)).digest('hex');
const blocks = g => Object.fromEntries(['identity', 'time', 'player', 'gameplayFlags'].map(k => [k, g[k]]));
const launch = state => ({ currentSeed: state.config.seed, flags: { legacy: true }, catname: '', dogname: '', horsename: '' });
function nativeRoot() {
    return { flags: {}, iflags: {}, context: {}, svp: {},
        mons: mons.map(m => ({ ...m })), objects: objects.map(o => ({ ...o })) };
}
const nativeRng = () => digest([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
function materialize(global, state = states[0]) {
    const staged = projectIdentityState(global, registry, launch(state)), root = nativeRoot();
    installIdentityState(root, staged); return { staged, root };
}
for (let i = 0; i < states.length; i++) await test(`external ${i}: all four expanded blocks`, () => {
    const global = states[i].global, before = digest(global);
    const { root } = materialize(global, states[i]);
    assert.deepEqual(captureIdentityState(root, registry), blocks(global));
    assert.equal(digest(global), before, 'input untouched');
    assert.equal(root.objects[ONAMES.SPE_LIGHT].oc_skill, SKILLS.P_DIVINATION_SPELL);
    return { flags: Object.keys(global.gameplayFlags).length, sha256: digest(blocks(global)) };
});

await test('native mutations change identity, time, player and flags without a wire shadow', () => {
    const g = states[0].global, { root } = materialize(g);
    root.context.ident += 17; root.timer_id += 2; root.branch_id = 99;
    Object.assign(root, projectDungeonState(states[0], nativeTables(registry, {})).root);
    root.hero_seq += 8; root.moves += 1; root.plname = 'Changed';
    root.flags.female = false; root.pl_character = 'Valkyrie'; root.svp.pl_fruit = 'pear';
    root.flags.autodig = true; root.flags.autopickup = true;
    root.flags.dropped_nopick = false; root.flags.checkpoint = false;
    root.flags.end_top = 9; root.flags.paranoia_bits = 0x1001;
    root.iflags.cmdassist = false; root.iflags.wc_eight_bit_input = true;
    const out = captureIdentityState(root, registry);
    assert.equal(out.identity.nextEntity, String(Number(g.identity.nextEntity) + 17));
    assert.equal(out.identity.nextLightSource, out.identity.nextEntity);
    assert.equal(out.identity.nextTimer, String(Number(g.identity.nextTimer) + 2));
    assert.equal(out.identity.nextDungeonBranch, '99', 'counter is not recomputed from branch topology');
    assert.equal(out.identity.heroSequence, String(Number(g.identity.heroSequence) + 8));
    assert.equal(out.time.moves, String(Number(g.time.moves) + 1));
    assert.equal(out.time.turnSequence, out.time.moves);
    assert.equal(out.player.name, 'Changed'); assert.equal(out.player.gender, 'male');
    assert.equal(out.player.fruitName, 'pear');
    assert.equal(out.gameplayFlags.autoDig, true); assert.equal(out.gameplayFlags.pickup, true);
    assert.equal(out.gameplayFlags.pickupDropped, true); assert.equal(out.gameplayFlags.insuranceCheckpoint, false);
    assert.equal(out.gameplayFlags.commandAssistance, false); assert.equal(out.gameplayFlags.eightBitInput, true);
    assert.equal(out.gameplayFlags.scoreListTop, 9); assert.equal(out.gameplayFlags.paranoidConfirmations, '4097');
});

await test('all boolean flags retain both values, scalar enums and class ordering', () => {
    for (const enabled of [false, true]) {
        const global = structuredClone(states[0].global);
        for (const [key, value] of Object.entries(global.gameplayFlags)) if (typeof value === 'boolean') global.gameplayFlags[key] = enabled;
        Object.assign(global.gameplayFlags, { pickupBurden: 'overloaded', lootSort: 'full', menuStyle: 'partial', runDisplayMode: 'crawl',
            discoverySort: 'alphabetical across classes', lootLetterStyle: 'a/b/c',
            pickupClasses: ['weapon', 'coin'], inventoryClassOrder: ['coin', 'weapon', 'armor'],
            menuInvertBehavior: 'never toggle protected rows', previousMessageDisplay: 'reversed history', messageHistoryLimit: 24,
            disclosurePolicy: { inventory: 'always', attributes: 'prompt yes', vanquished: 'always choose order',
                genocided: 'prompt choose order', conduct: 'never', overview: 'prompt no' } });
        const { root } = materialize(global);
        assert.deepEqual(captureIdentityState(root, registry), blocks(global));
        assert.equal(root.flags.pickup_types, ')$'); assert.equal(root.flags.end_disclose, '+y#?-n');
    }
});

await test('six layouts use the real reset owner, bindings survive and change native dispatch', () => {
    const layouts = schema.$defs.gameplayFlags.properties.directionKeyLayout.enum;
    const dirs = ['hykulnjb><', 'hzkulnjb><', '47896321><', '47896321><', '41236987><', '41236987><'];
    for (let i = 0; i < layouts.length; i++) {
        const global = structuredClone(states[0].global);
        Object.assign(global.gameplayFlags, { directionKeyLayout: layouts[i], restOnSpace: true,
            commandBindings: [{ key: '<space>', command: 'inventory' }, { key: 'i', command: 'nothing' }, { key: 'M-x', command: 'inventory' }] });
        const { root } = materialize(global);
        assert.equal(root.Cmd.dirchars, dirs[i]);
        assert.equal(cmdbind_get(32, root).cmd.ef_funct, 'ddoinv');
        assert.equal(cmdbind_get(105, root), null);
        assert.equal(cmdbind_get(248, root).cmd.ef_txt, 'inventory');
        assert.deepEqual(captureIdentityState(root, registry).gameplayFlags.commandBindings, global.gameplayFlags.commandBindings);
        assert.equal(captureIdentityState(root, registry).gameplayFlags.directionKeyLayout, layouts[i]);
    }
});

await test('ordered compiled native rules and actual autocomplete flags', () => {
    const global = structuredClone(states[0].global);
    global.gameplayFlags.autopickupExceptions = [{ pattern: '^a dagger$', action: 'never pick up' }, { pattern: 'dagger', action: 'always pick up' }];
    global.gameplayFlags.messageRules = [{ pattern: '^You', action: 'hide' }, { pattern: 'door', action: 'stop for acknowledgement' },
        { pattern: 'again', action: 'suppress repeats' }, { pattern: '.', action: 'show' }];
    const changed = extcmdlist.filter(c => !(c.flags & EXTCMD_FLAGS.INTERNALCMD)).slice(2, 4);
    global.gameplayFlags.commandAutocompletions = changed.map(c => ({ command: c.ef_txt,
        enabled: !(c.flags & EXTCMD_FLAGS.AUTOCOMPLETE) }));
    const { root } = materialize(global);
    assert.equal(regex_match('a dagger', root.apelist[0].regex), true);
    assert.equal(root.apelist.find(r => regex_match('a dagger', r.regex)).grab, false);
    assert.equal(root.plinemsg_types.find(r => regex_match('You open a door', r.regex)).msgtype, 2);
    assert.equal(root.plinemsg_types[1].msgtype, 3); assert.equal(root.plinemsg_types[2].msgtype, 1);
    assert.deepEqual(captureIdentityState(root, registry).gameplayFlags, global.gameplayFlags);
    for (const override of global.gameplayFlags.commandAutocompletions) {
        const cmd = extcmdlist.find(c => c.ef_txt === override.command);
        assert.equal(!!(cmd.flags & EXTCMD_FLAGS.AUTOCOMPLETE), override.enabled);
    }
    resetGame(); game.flags = {}; game.iflags = {}; reset_commands(true);
    assert.equal(extcmdlist.some(c => c.flags & EXTCMD_FLAGS.AUTOCOMP_ADJ), false, 'fresh game resets imported autocomplete state');
});

await test('Priest derivation uses no RNG and preserves saved quest genders', () => {
    const global = structuredClone(states[0].global);
    Object.assign(global.player, { role: 'priest', characterCode: 'Priest' });
    global.gameplayFlags.selectedPantheon = 'valkyrie';
    const staged = projectIdentityState(global, registry, launch(states[0])), root = nativeRoot();
    root.quest_ldrgend = 1; root.quest_nemgend = 0; root.quest_godgend = 1;
    const before = nativeRng(); installIdentityState(root, staged);
    assert.equal(nativeRng(), before);
    assert.equal(root.objects[ONAMES.SPE_LIGHT].oc_skill, SKILLS.P_CLERIC_SPELL);
    assert.equal(root.urole.ngod, 'Odin');
    assert.deepEqual([root.quest_ldrgend, root.quest_nemgend, root.quest_godgend], [1, 0, 1]);
    assert.equal(root.mons[root.urole.ldrnum].maligntyp, 0);
    assert.equal(root.mons[root.urole.neminum].maligntyp, mons[root.urole.neminum].maligntyp,
        'role_init does not overwrite the nemesis alignment');
    assert.deepEqual(captureIdentityState(root, registry), blocks(global));
});

await test('native hidden command backups reject instead of losing future behavior', () => {
    const { root } = materialize(states[0].global);
    bind_key(32, 'inventory', true, root);
    root.flags.rest_on_space = true; update_rest_on_space(root);
    assert.equal(cmdbind_get(32, root).cmd.ef_txt, 'wait');
    assert.equal(root.Cmd.unrestonspace.ef_txt, 'inventory');
    assert.throws(() => captureIdentityState(root, registry), /hidden rest-on-space/);
    const second = materialize(states[0].global).root;
    second.iflags.num_pad = true; reset_commands(false, second);
    bind_key(104, 'inventory', true, second);
    second.iflags.num_pad = false; reset_commands(false, second);
    assert.equal(second.Cmd.back_dir_cmd.find(b => b.key === 104).cmd.ef_txt, 'inventory');
    assert.throws(() => captureIdentityState(second, registry), /hidden direction/);
});

await test('canonical control keys, real parameter command and RC pet disambiguation', () => {
    const global = structuredClone(states[0].global);
    global.gameplayFlags.commandBindings = [{ key: '^F', command: 'toggle(time)' }];
    const { root } = materialize(global);
    assert.equal(cmdbind_get(6, root).cmd.ef_funct, 'dotoggleoption');
    assert.equal(cmdbind_get(6, root).param, 'time');
    assert.deepEqual(captureIdentityState(root, registry).gameplayFlags.commandBindings, global.gameplayFlags.commandBindings);
    for (const [native, wire] of [['n', null], ['\0', null], ['d', 'little dog'], ['c', 'kitten'], ['h', 'pony']]) {
        global.player.preferredPet = wire;
        const staged = projectIdentityState(global, registry, { ...launch(states[0]), preferred_pet: native });
        const target = nativeRoot(); installIdentityState(target, staged);
        assert.equal(target.preferred_pet, native);
        assert.equal(captureIdentityState(target, registry).player.preferredPet, wire);
    }
    root.u = { umonnum: 1, umonster: 2, mfemale: true }; root.flags.female = false;
    assert.equal(captureIdentityState(root, registry).player.gender, 'male');
    assert.equal(root.u.mfemale, true, 'capture preserves the separate parked human gender');
});

await test('invalid data rejects before installation and leaves the live table untouched', () => {
    const bad = [
        g => { g.identity.nextEntity = g.identity.nextLightSource = '4294967296'; },
        g => { g.identity.heroSequence = '9007199254740993'; },
        g => { g.time.turnSequence = '17'; }, g => { g.time.elapsedSimulationSeconds = '1'; },
        g => { g.time.birthDatetime = '2026-01-15T12:00:00+00:00'; },
        g => { g.gameplayFlags.autopickupExceptions = [{ pattern: '[', action: 'never pick up' }]; },
        g => { g.gameplayFlags.messageRules = [{ pattern: 'x', action: 'unknown' }]; },
        g => { g.gameplayFlags.commandBindings = [{ key: 'ESC', command: 'inventory' }]; },
        g => { g.gameplayFlags.commandBindings = [{ key: 'x', command: 'inventories' }]; },
        g => { g.gameplayFlags.commandBindings = [{ key: 'x', command: 'inventory(x)' }]; },
        g => { g.gameplayFlags.commandBindings = [{ key: 'x', command: 'inventory' }, { key: 'x', command: 'wait' }]; },
        g => { g.gameplayFlags.commandAutocompletions = [{ command: 'unknown', enabled: true }]; },
        g => { g.gameplayFlags.disclosurePolicy.inventory = 'always choose order'; },
        g => { g.player.dogName = 'Not in the launch RC'; },
        g => { g.player.preferredPet = 'kitten'; },
        g => { g.gameplayFlags.messageHistoryLimit = 1; },
    ];
    const before = digest([game, extcmdlist]), rng = nativeRng();
    for (const change of bad) {
        const global = structuredClone(states[0].global); change(global);
        assert.throws(() => projectIdentityState(global, registry, launch(states[0])));
        assert.equal(digest([game, extcmdlist]), before); assert.equal(nativeRng(), rng);
    }
    return { rejections: bad.length };
});

await test('ordinary official base prefix, detached reinstall and exact following observations', async () => {
    const { config, keys } = read('phase2/example/session.json').segments[0];
    const runs = [];
    for (const reinstall of [false, true]) {
        const { session, observation } = await createEngineSession(config);
        const observations = [observation]; let captures = 0, reinstalls = 0;
        try {
            for (const key of keys) observations.push(await session.step(key));
            const before = nativeRng(), screen = game.nhDisplay.terminal.serialize();
            const out = captureIdentityState(game, registry, 'game:phase2-example-base'); captures++;
            assert.deepEqual(out, blocks(states[0].global));
            assert.equal(nativeRng(), before); assert.equal(game.nhDisplay.terminal.serialize(), screen);
            for (const key of ['l', 's', '.']) {
                if (reinstall) {
                    const current = captureIdentityState(game, registry, 'game:phase2-example-base');
                    const staged = projectIdentityState({ ...current, hero: { polymorph: {
                        baseSpecies: 'valkyrie', currentSpecies: 'valkyrie' } } }, registry, game);
                    const rng = nativeRng();
                    const same = await session.restoreCommandBoundary(() => installIdentityState(game, staged));
                    assert.equal(nativeRng(), rng, 'install/resume consumed no RNG');
                    assert.deepEqual(same, { ...observations.at(-1), rng: [], animationFrames: [] },
                        'restore publishes the same screen and boundary with no new draw/frame batch');
                    assert.deepEqual(captureIdentityState(game, registry), current); reinstalls++;
                }
                observations.push(await session.step(key));
            }
            runs.push({ observations, captures, reinstalls });
        } finally { await session.close(); }
    }
    assert.deepEqual(runs[1].observations, runs[0].observations);
    console.log(JSON.stringify({ observations: runs[0].observations.length * 2, captures: 2, reinstalls: 3,
        observationSha256: digest(runs[0].observations), externalBlockSha256: digest(blocks(states[0].global)) }));
});
