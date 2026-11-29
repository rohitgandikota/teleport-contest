import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const bytes = path => readFileSync(new URL('../' + path, import.meta.url));
const json = path => JSON.parse(bytes(path));
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v));
assert.equal(sha(bytes('tools/phase2/tutorial-state-inputs.json')), 'd6a3a481301cec6275fa474827811058d2bfc95ac152b612b8ae43295756ab8a');
const inputs = json('tools/phase2/tutorial-state-inputs.json');
assert.equal(inputs.entryExit.moves.length, 15);
assert.equal(inputs.hunger.moves, inputs.entryExit.moves.slice(0, 5) + '.  '.repeat(780));
assert.deepEqual(Object.fromEntries(Object.entries(inputs.hunger).filter(([k]) => k !== 'moves')),
    Object.fromEntries(Object.entries(inputs.entryExit).filter(([k]) => k !== 'moves')));

// Fixed input recipes precede every gameplay import.
const { createSession } = await import('../phase2-adapter.mjs');
const GS = await import('../js/gstate.js');
const { getRngLog } = await import('../js/rng.js');
const { captureTutorialState, projectTutorialState } = await import('../js/livesnap_tutorial.js');
const { nativeTables } = await import('../js/livesnap_native.js');
const { indexNativeEntities } = await import('../js/livesnap_world.js');
const { captureHeroProperties } = await import('../js/livesnap_properties.js');
const { captureHeroScalars } = await import('../js/livesnap_hero.js');
const { decodeLivesnap } = await import('../js/livesnap.js');
const { gamestate_encode, gamestate_decode } = await import('../js/save.js');
const { l_nhcore_init, nh_callback_run, tutorial } = await import('../js/nhlua.js');
const { bind_key } = await import('../js/cmd.js');
const C = await import('../js/const.js');
const { gs_showsyms } = await import('../js/symbols.js');
const { ONAMES } = await import('../js/objects_data.js');
const contract = { registry: json('phase2/state/nethack-5.0.0.json'), schema: json('phase2/state/livesnap.schema.json') };
const report = { groups: [], failures: [], newCRecordings: 0, node: process.version };
async function check(name, fn) {
    try { report.groups.push({ name, passed: true, ...(await fn()) }); }
    catch (e) { report.groups.push({ name, passed: false }); report.failures.push({ name, error: e.message, stack: e.stack?.slice(0, 1900) }); }
}
const contexts = () => digest([GS.game.coreCtx, GS.game.dispCtx, GS.game.luaCtx, getRngLog()]);
const config = tuple => Object.fromEntries(['seed', 'datetime', 'tzOffset', 'nethackrc']
    .filter(k => Object.hasOwn(tuple, k)).map(k => [k, tuple[k]]));
function maps() {
    const g = GS.game, d = g.dungeons[g.u.uz.dnum], id = `level:${d.ledger_start + g.u.uz.dlevel}`;
    const tables = nativeTables(contract.registry, { objects: g.objects, mons: g.mons,
        dungeons: g.dungeons, dungeonKeys: g.dungeon_keys });
    return { tables, entities: indexNativeEntities(g, new Map([[id, g.level]]), g.gmst?.invent || []) };
}
function capture() {
    const { tables, entities } = maps(), before = contexts(), g = GS.game;
    const screen = g.nhDisplay.terminal.serialize();
    const values = digest([g.u, g.gmst, g.disco, g.mvitals, g.spl_book]);
    const record = captureTutorialState(g, tables, entities);
    assert.equal(contexts(), before); assert.equal(g.nhDisplay.terminal.serialize(), screen);
    assert.equal(digest([g.u, g.gmst, g.disco, g.mvitals, g.spl_book]), values);
    return { record, tables, entities };
}
async function reinstall(session, observation) {
    const { record, tables, entities } = capture(), before = contexts();
    const wire = structuredClone(record), staged = projectTutorialState(record, GS.game, tables, entities, gs_showsyms);
    assert.deepEqual(record, wire); assert.equal(contexts(), before);
    const result = await session.restoreCommandBoundary(() => Object.assign(GS.game, staged));
    assert.deepEqual(result, { ...observation, rng: [], animationFrames: [] });
    assert.deepEqual(capture().record, wire); assert.equal(contexts(), before);
    return digest(wire);
}
async function entered(fn) {
    const { session, observation } = await createSession(config(inputs.entryExit));
    const initialInventory = GS.game.invent.map(o => o.o_id);
    let obs = observation;
    try {
        for (const key of inputs.entryExit.moves.slice(0, 5)) obs = await session.step(key);
        assert.equal(obs.phase, 'command'); assert.ok(GS.game.gmst_stored);
        return await fn(session, obs, initialInventory);
    } finally { await session.close(); }
}

await check('both external neutral records stage without input aliases or effects', () => {
    for (const name of ['base', 'quendor']) {
        const state = decodeLivesnap(json(`phase2/example/${name}.livesnap.json`), contract);
        const record = state.global.tutorial, before = structuredClone(record);
        const root = { u: { uz: { dnum: 0 } }, tutorial_dnum: 1 };
        const staged = projectTutorialState(record, root);
        assert.deepEqual(captureTutorialState({ ...root, ...staged }), record);
        assert.deepEqual(record, before); assert.equal(staged.gmst, null);
    }
});

await check('real entry sequesters native free objects, spell list and stripped hero independently', async () => {
    return entered(async (session, obs, initialInventory) => {
        const g = GS.game, { record } = capture(), saved = g.gmst;
        assert.ok(saved.invent.length > 0); assert.ok(record.suspension.hero.spells.length >= 2);
        assert.ok(saved.invent.every(o => o.where === C.OBJ_FREE && !g.invent.includes(o)));
        assert.deepEqual(saved.invent.map(o => o.o_id), [...initialInventory].reverse(), 'C head insertion reverses original inventory');
        assert.equal(record.suspension.hero.level, `level:${g.dungeons[saved.ubak.uz.dnum].ledger_start + saved.ubak.uz.dlevel}`);
        assert.notEqual(saved.ubak.uz.dnum, g.u.uz.dnum);
        assert.equal(record.suspension.hero.travelTarget, null);
        assert.deepEqual(record.suspension.hero.polymorph.appearance, { kind: 'self', value: null, descriptionKnown: false });
        assert.equal(record.suspension.hero.equipment.showBashingReminder, false);
        assert.notEqual(saved.ubak.acurr, g.u.acurr); assert.notEqual(saved.ubak.intrinsic, g.u.intrinsic);
        return { inventory: saved.invent.map(o => o.o_id), suspendedLevel: record.suspension.hero.level,
            spells: record.suspension.hero.spells.length, recordSHA256: digest(record) };
    });
});

await check('detached suspension uses native owners, retains glyphs and rejects contradictory links', async () => {
    return entered(async () => {
        const { record, tables, entities } = capture(), g = GS.game, wire = structuredClone(record);
        const staged = projectTutorialState(record, g, tables, entities, gs_showsyms);
        assert.equal(staged.gmst.invent[0], g.gmst.invent[0]);
        assert.deepEqual(captureTutorialState({ ...g, ...staged }, tables, entities), wire);
        assert.equal(Object.hasOwn(staged.gmst.ubak, 'tx'), false);
        assert.equal(Object.hasOwn(staged.gmst.ubak, 'uwep'), false);
        staged.gmst.ubak.acurr.a[0]++; assert.deepEqual(record, wire);
        for (const mutate of [r => { r.suspension = null; },
            r => { r.suspension.hero.inventory.push(r.suspension.hero.inventory[0]); },
            r => { r.suspension.hero.equipment.primaryWeapon = null; },
            r => { r.suspension.hero.travelTarget = [1, 1]; },
            r => { r.suspension.hero.polymorph.appearance.kind = 'object'; }]) {
            const bad = structuredClone(wire); mutate(bad);
            assert.throws(() => projectTutorialState(bad, g, tables, entities, gs_showsyms));
        }
        const overlap = { ...g, invent: [g.gmst.invent[0]] };
        assert.throws(() => captureTutorialState(overlap, tables, entities), /overlap/);
        const altered = structuredClone(wire);
        altered.suspension.hero.punishment.ballUnderlyingGlyph = { kind: 'monster', species: 'giant ant', gender: 'male', presentation: 'normal' };
        altered.suspension.hero.punishment.chainUnderlyingGlyph = { kind: 'unexplored' };
        altered.suspension.hero.punishment.feltMask = 3;
        const changed = projectTutorialState(altered, g, tables, entities, gs_showsyms);
        assert.equal(changed.gmst.ubak.bglyph.glyph.glyphnum, 0); assert.equal(changed.gmst.ubak.bc_felt, 3);
        assert.deepEqual(captureTutorialState({ ...g, ...changed }, tables, entities), altered);
        return { unchangedWireSHA256: digest(wire), malformedRejections: 6, glyphZeroDistinct: true };
    });
});

await check('constructed saved knowledge, properties, rooms and nested free ownership stay independent', async () => {
    return entered(async () => {
        const g = GS.game, before = contexts(), active = digest([g.u, g.disco, g.mvitals, g.quest_status,
            g.quest_ldrgend, g.quest_nemgend, g.quest_godgend, g.ubirthday, g.objects]);
        const gmst = structuredClone(g.gmst), root = { ...g, gmst }, { tables } = maps();
        const loose = gmst.invent.filter(o => !o.owornmask);
        assert.ok(loose.length >= 2);
        const [container, child] = loose;
        gmst.invent.splice(gmst.invent.indexOf(child), 1);
        container.otyp = ONAMES.SACK; container.cobj = [child];
        child.where = C.OBJ_CONTAINED; child.ocontainer = container;
        const entities = indexNativeEntities(root, new Map(), gmst.invent);
        gmst.ubak.urooms = String.fromCharCode(4, 6);
        gmst.ubak.ushops_left = String.fromCharCode(5);
        gmst.ubak.intrinsic.HSleep_resistance = 100;
        gmst.ubak.blocked = { ...gmst.ubak.blocked, SLEEP_RES: C.W_ARMH };
        gmst.disco = []; gmst.disco[g.bases[g.objects[ONAMES.FOOD_RATION].oc_class]] = ONAMES.FOOD_RATION;
        const pm = tables.index('monster', 'red dragon');
        gmst.mvitals[pm] = { born: 17, died: 4, seen_close: 1, photographed: 1,
            mvflags: C.G_GENOD | C.G_EXTINCT | C.MV_KNOWS_EGG };
        const record = captureTutorialState(root, tables, entities), h = record.suspension.hero;
        assert.equal(entities.objects.get(`object:${child.o_id}`), child);
        assert.ok(!h.inventory.includes(`object:${child.o_id}`));
        assert.deepEqual(h.rooms.currentRooms, ['room:1', 'room:3']);
        assert.deepEqual(h.rooms.leftShops, ['room:2']);
        assert.notEqual(h.level, `level:${g.dungeons[g.u.uz.dnum].ledger_start + g.u.uz.dlevel}`);
        const sleep = tables.key('property', C.SLEEP_RES);
        assert.deepEqual(h.properties[sleep], { intrinsic: '100', extrinsic: '0', blocked: String(C.W_ARMH) });
        assert.deepEqual(record.suspension.objectDiscoveries, [tables.key('object', ONAMES.FOOD_RATION)]);
        assert.deepEqual(record.suspension.monsterVitality['red dragon'], {
            born: 17, died: 4, genocided: true, extinct: true, seenClose: true, photographed: true });
        assert.equal(record.suspension.eggKnowledge['red dragon'], true);
        const staged = projectTutorialState(record, root, tables, entities, gs_showsyms);
        assert.deepEqual(Object.keys(staged).sort(), ['gmst', 'gmst_stored', 'tutorial_hunger_warning_completed']);
        assert.equal(staged.gmst.invent.find(o => o === container).cobj[0], child);
        assert.deepEqual(captureTutorialState({ ...root, ...staged }, tables, entities), record);
        assert.throws(() => captureTutorialState({ ...root, invent: [child] }, tables, entities), /overlap/);
        const savedWhere = container.where; container.where = C.OBJ_INVENT;
        assert.throws(() => captureTutorialState(root, tables, entities), /not free/); container.where = savedWhere;
        const savedContents = container.cobj; container.cobj = [child, child];
        assert.throws(() => captureTutorialState(root, tables, entities), /duplicate/); container.cobj = savedContents;
        const bad = structuredClone(record); delete bad.suspension.monsterVitality['red dragon'];
        assert.throws(() => projectTutorialState(bad, root, tables, entities, gs_showsyms), /absent/);
        staged.gmst.ubak.intrinsic.HSleep_resistance = 99;
        assert.equal(gmst.ubak.intrinsic.HSleep_resistance, 100);
        assert.equal(h.properties[sleep].intrinsic, '100');
        assert.equal(contexts(), before);
        assert.equal(digest([g.u, g.disco, g.mvitals, g.quest_status,
            g.quest_ldrgend, g.quest_nemgend, g.quest_godgend, g.ubirthday, g.objects]), active);
        return { constructed: true, nestedObject: child.o_id, scopedRooms: h.rooms.currentRooms,
            completeVitalityKeys: Object.keys(record.suspension.monsterVitality).length,
            activeNativeOwnersUnchanged: true };
    });
});

await check('direct leave removes hooks before asynchronous restore and closes gates afterward', async () => {
    return entered(async () => {
        const g = GS.game, pending = tutorial(false);
        assert.equal(g.nhcb.cmd_before.includes('tutorial_cmd_before'), false);
        assert.equal(g.nhcb.end_turn.includes('tutorial_turn'), false);
        assert.deepEqual(g.nhcore_call_available, { enter_tutorial: true, leave_tutorial: true });
        await pending;
        assert.deepEqual(g.nhcore_call_available, { enter_tutorial: false, leave_tutorial: false });
        assert.equal(g.gmst_stored, false); assert.equal(g.gmst, null);
        return { constructedDirectOwnerCall: true, callbackOrdering: true };
    });
});

async function roundtrip(restore) {
    const { session, observation } = await createSession(config(inputs.entryExit));
    const initial = GS.game.invent.map(o => o.o_id), output = createHash('sha256');
    let obs = observation, reinstalls = 0, entered = false;
    try {
        output.update(JSON.stringify(obs));
        for (const key of inputs.entryExit.moves) {
            obs = await session.step(key); output.update(JSON.stringify(obs));
            if (obs.phase === 'command' && GS.game.gmst_stored) {
                entered = true;
                if (restore) { await reinstall(session, obs); reinstalls++; }
            }
        }
        assert.ok(entered); assert.equal(obs.phase, 'command'); assert.equal(GS.game.gmst_stored, false);
        assert.equal(GS.game.gmst, null);
        assert.deepEqual([...GS.game.invent.map(o => o.o_id)].sort((a, b) => a - b), [...initial].sort((a, b) => a - b));
        assert.ok(GS.game.u.uwep && GS.game.u.uarmc);
        assert.equal(GS.game.nhcb.end_turn.includes('tutorial_turn'), false);
        return { outputSHA256: output.digest('hex'), inventory: GS.game.invent.map(o => o.o_id),
            propertiesSHA256: digest(captureHeroProperties(GS.game.u, contract.registry)), reinstalls };
    } finally { await session.close(); }
}
await check('unchanged keyboard entry/exit preserves following observations through actual reinstalls', async () => {
    const plain = await roundtrip(false), restored = await roundtrip(true);
    assert.ok(restored.reinstalls > 0);
    assert.deepEqual({ ...restored, reinstalls: 0 }, plain);
    return { ...restored, keys: inputs.entryExit.moves.length };
});

async function hunger(restore) {
    const { session, observation } = await createSession(config(inputs.hunger));
    const output = createHash('sha256'); let obs = observation, first = null, second = null, completed = null, reinstalls = 0;
    let before = null, created = [], flags = [];
    try {
        output.update(JSON.stringify(obs));
        for (let i = 0; i < inputs.hunger.moves.length; i++) {
            obs = await session.step(inputs.hunger.moves[i]); output.update(JSON.stringify(obs));
            if (i === 4) before = new Set(GS.game.level.objects.map(o => o.o_id));
            const line = obs.screen.cells.slice(0, 4).map(row => row.map(c => c.ch).join('')).join('\n');
            if (first === null && line.includes("Looks like you're getting hungry.")) first = i + 1;
            if (second === null && line.includes("Comestibles are eaten with 'e'")) second = i + 1;
            if (completed === null && GS.game.tutorial_hunger_warning_completed) completed = i + 1;
            if ([200, 1000, 2260, 2300].includes(i + 1) && obs.phase === 'command') {
                flags.push([i + 1, !!GS.game.tutorial_hunger_warning_completed]);
                if (restore) { await reinstall(session, obs); reinstalls++; }
            }
        }
        created = GS.game.level.objects.filter(o => !before.has(o.o_id) && o.otyp === ONAMES.FOOD_RATION);
        assert.ok(first !== null && second > first && completed > second);
        assert.equal(created.length, 1); assert.ok(created[0].blessed); assert.ok(!created[0].cursed);
        assert.deepEqual([created[0].ox, created[0].oy], [GS.game.u.ux, GS.game.u.uy]);
        assert.equal(GS.game.gmst_stored, true);
        assert.equal(capture().record.hungerWarningCompleted, true);
        return { outputSHA256: output.digest('hex'), first, second, completed,
            created: created.map(o => [o.o_id, o.otyp, o.blessed, o.ox, o.oy]), flags,
            finalNutrition: GS.game.u.uhunger, reinstalls };
    } finally { await session.close(); }
}
await check('fixed ordinary waiting reaches the one-shot hunger event and paired reinstalls preserve all outputs', async () => {
    const plain = await hunger(false), restored = await hunger(true);
    assert.ok(restored.reinstalls >= 2);
    assert.deepEqual({ ...restored, reinstalls: 0 }, plain);
    return { ...restored, keys: inputs.hunger.moves.length };
});

await check('constructed threshold, key binding, disk lifetime and interpreter reset use real owners', async () => {
    return entered(async (session, obs) => {
        const g = GS.game;
        g.u.uhunger = 148; const count = g.level.objects.length, rng = contexts();
        assert.equal(await nh_callback_run('end_turn'), false);
        assert.equal(g.level.objects.length, count); assert.equal(contexts(), rng);
        bind_key('z'.charCodeAt(0), 'eat'); g.u.uhunger = 147;
        obs = await session.step('.');
        assert.equal(obs.phase, 'prompt'); assert.equal(g.tutorial_hunger_warning_completed, false);
        obs = await session.step(' ');
        const text = obs.screen.cells.slice(0, 4).map(row => row.map(c => c.ch).join('')).join('\n');
        assert.ok(text.includes("Comestibles are eaten with 'z'"));
        assert.equal(g.tutorial_hunger_warning_completed, false);
        obs = await session.step(' '); assert.equal(obs.phase, 'command');
        assert.equal(g.tutorial_hunger_warning_completed, true);
        await reinstall(session, obs);
        const decoded = gamestate_decode(gamestate_encode(g));
        assert.equal(Object.hasOwn(decoded, 'tutorial_hunger_warning_completed'), false);
        const completed = capture().record;
        l_nhcore_init(); assert.equal(g.tutorial_hunger_warning_completed, false);
        Object.assign(g, projectTutorialState(completed, g, maps().tables, maps().entities, gs_showsyms));
        assert.equal(g.tutorial_hunger_warning_completed, true);
        return { constructedNutritionBoundary: true, twoAcknowledgements: true, nativeBinding: 'z', diskOmitted: true };
    });
});

report.passed = report.failures.length === 0;
report.passedGroups = report.groups.filter(g => g.passed).length;
report.totalGroups = report.groups.length;
console.log(JSON.stringify(report));
if (!report.passed) process.exitCode = 1;
