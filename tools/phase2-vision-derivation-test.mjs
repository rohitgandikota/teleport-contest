// Constructed cache derivation and fixed ordinary continuation controls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { game, resetGame } from '../js/gstate.js';
import { init_vision_globals, vision_reset, vision_recalc, derive_vision,
    cansee, couldsee, COULD_SEE, IN_SIGHT, TEMP_LIT, block_point } from '../js/vision.js';
import { gamestate_encode } from '../js/save.js';
import { getRngLog } from '../js/rng.js';
import { setup, x, y } from './half-damage-intrinsic-setup.mjs';
import { set_levltyp } from '../js/mkmaze.js';
import { make_blinded, make_hallucinated } from '../js/potion.js';
import { Blind, Hallucination } from '../js/youprop.js';
import { makemon } from '../js/makemon.js';
import { mons, PMNAMES } from '../js/monst_data.js';
import { objects, obj_descr, ONAMES } from '../js/objects_data.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { addinv } from '../js/invent.js';
import { begin_burn } from '../js/timeout.js';
import { create_region, add_region } from '../js/region.js';
import { COLNO, ROWNO, ROOM, HWALL, DOOR, D_CLOSED, POOL, TT_PIT,
    ROOMOFFSET, M_AP_OBJECT, def_warnsyms } from '../js/const.js';
import { createEngineSession } from '../js/phase2_session.js';
import { decodeLivesnap } from '../js/livesnap.js';
import { projectGameplayState, captureGameplayState } from '../js/livesnap_gameplay.js';
import { installIdentityState } from '../js/livesnap_identity.js';
import { defsyms, def_oc_syms, def_monsyms } from '../js/drawing_data.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
const inputs = read('tools/phase2/vision-derivation-inputs.json'), results = [], details = [];
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const hash = value => createHash('sha256').update(JSON.stringify(value,
    (_, v) => typeof v === 'bigint' ? { bigint: v.toString() } : v)).digest('hex');
const cacheKeys = new Set(inputs.cacheExclusions.filter(k => !k.includes('.')));
function nativeState() {
    // Include the whole native object graph, including presentation and host
    // data. Only the explicitly rebuilt vision caches are outside this check.
    const root = Object.fromEntries(Object.entries(game).filter(([k]) => !cacheKeys.has(k)));
    root.iflags = { ...root.iflags }; delete root.iflags.vision_inited;
    return hash(gamestate_encode({ root })); // wrapper prevents disk-save omissions
}
const rng = () => hash(gamestate_encode({ value: [game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()] }));
const arrays = () => ({ rows: game.viz_array.map(r => [...r]),
    min: [...game._viz_rmin], max: [...game._viz_rmax] });
const counts = a => Object.fromEntries([['couldSee',COULD_SEE],['inSight',IN_SIGHT],['tempLit',TEMP_LIT]]
    .map(([name, bit]) => [name,a.rows.flat().filter(v => v & bit).length]));
async function check(name, fn) {
    try { await fn(); results.push({ name, pass: true }); }
    catch (e) { results.push({ name, pass: false, error: e.stack }); console.error(name + ': ' + e.message); }
}
async function makeCase(name) {
    await setup();
    game.light_sources = [];
    const dark = ['dark','xray-two','xray-zero','rogue-dark','floor-light','carried-light','monster-light'].includes(name);
    for (let xx = 1; xx < COLNO; xx++) for (let yy = 0; yy < ROWNO; yy++) {
        set_levltyp(xx, yy, ROOM);
        Object.assign(game.level.at(xx, yy), { lit: +!dark, roomno: 0 });
    }
    if (name === 'blind' || name === 'underwater-blind') await make_blinded(1000, false);
    if (name === 'hallucinated') {
        const mon = await makemon(game.mons[PMNAMES.PM_BLUE_JELLY], x + 2, y, 0);
        assert.ok(mon?.m_id && game.level.monsters.includes(mon));
        await make_hallucinated(1000, false);
        assert.ok(Hallucination());
    }
    if (name.startsWith('xray')) {
        game.u.xray_range = name === 'xray-two' ? 2 : 0;
        for (let yy = 0; yy < ROWNO; yy++) set_levltyp(x + 1, yy, HWALL);
    }
    if (name === 'pit') { game.u.utrap = 2; game.u.utraptype = TT_PIT; }
    if (name === 'swallowed') {
        game.u.ustuck = await makemon(game.mons[PMNAMES.PM_PURPLE_WORM], x + 1, y, 0);
        assert.ok(game.u.ustuck?.m_id && game.level.monsters.includes(game.u.ustuck)); game.u.uswallow = true;
    }
    if (name.startsWith('rogue')) {
        game.rogue_level = { ...game.u.uz };
        game.level.rooms = [{ lx: x - 4, hx: x + 4, ly: y - 3, hy: y + 3, rlit: name === 'rogue-lit' }];
        game.level.at(x, y).roomno = ROOMOFFSET;
        set_levltyp(x, y, DOOR);
    }
    if (name.startsWith('underwater') || name === 'water-plane') {
        game.u.uinwater = true;
        for (const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1]]) set_levltyp(x + dx, y + dy, POOL);
        if (name === 'water-plane') game.water_level = { ...game.u.uz };
    }
    if (name === 'floor-light' || name === 'carried-light') {
        const lamp = mksobj(ONAMES.OIL_LAMP, false, false); lamp.age = 1000;
        if (name === 'floor-light') await place_object(lamp, x + 3, y);
        else addinv(lamp);
        await begin_burn(lamp, false);
        assert.ok(lamp.lamplit && game.light_sources.some(s => s.id === lamp.o_id));
    }
    if (name === 'monster-light') {
        const mon = await makemon(game.mons[PMNAMES.PM_YELLOW_LIGHT], x + 3, y, 0);
        assert.ok(mon && game.light_sources.some(s => s.id === mon.m_id));
    }
    if (name === 'geometry-blockers') {
        set_levltyp(x + 2, y, DOOR); game.level.at(x + 2,y).doormask = D_CLOSED;
        await place_object(mksobj(ONAMES.BOULDER, false, false), x - 2, y);
        const mimic = await makemon(game.mons[PMNAMES.PM_SMALL_MIMIC], x, y + 2, 0);
        assert.ok(mimic?.m_id && game.level.monsters.includes(mimic));
        mimic.m_ap_type = M_AP_OBJECT; mimic.mappearance = ONAMES.BOULDER;
        const reg = create_region([{ lx:x - 1, hx:x + 1, ly:y - 2, hy:y - 2 }], 1);
        reg.visible = true; add_region(reg);
    }
    init_vision_globals(); vision_reset();
}

for (const name of inputs.constructed.cases) await check('cleared caches: ' + name, async () => {
    await makeCase(name);
    const beforeOrdinary = nativeState(), beforeRng = rng();
    vision_recalc();
    const expected = arrays(), ordinaryChangedState = nativeState() !== beforeOrdinary;
    const ordinaryChangedRng = rng() !== beforeRng;
    if (name === 'blind' || name === 'underwater-blind') {
        assert.ok(Blind()); assert.equal(counts(expected).inSight, 0); assert.ok(counts(expected).couldSee > 0);
    }
    if (name === 'swallowed') assert.equal(counts(expected).couldSee + counts(expected).inSight, 0);
    if (name === 'pit') assert.equal(counts(expected).couldSee, 9);
    if (name === 'underwater') assert.equal(counts(expected).couldSee, 6);
    if (name === 'rogue-dark') assert.equal(counts(expected).inSight, 9);
    if (name.endsWith('-light')) assert.ok(counts(expected).tempLit > 0);
    if (name === 'xray-two') assert.ok(cansee(x + 2, y) && !couldsee(x + 2, y));
    // Authoritative memory is independent of geometry. These fixed constructed
    // sentinels expose even writes which an already-seen ordinary map would hide.
    for (let xx = 1; xx < COLNO; xx++) for (let yy = 0; yy < ROWNO; yy++) {
        const loc = game.level.at(xx, yy);
        loc.seenv = (xx + yy) % 255; loc.waslit = +!loc.lit;
    }
    init_vision_globals();
    assert.ok(game.viz_array.every(row => row.every(v => v === 0)));
    block_point(x + 1, y + 1); // stale geometry must also be rebuilt
    const before = nativeState(), beforeDeriveRng = rng();
    derive_vision();
    assert.deepEqual(arrays(), expected);
    assert.equal(nativeState(), before); assert.equal(rng(), beforeDeriveRng);
    assert.equal(game.vision_full_recalc, 0); assert.equal(game.iflags.vision_inited, true);
    derive_vision();
    assert.deepEqual(arrays(), expected);
    assert.equal(nativeState(), before); assert.equal(rng(), beforeDeriveRng);
    details.push({ kind:'constructed', name, ...counts(expected), arrayHash:hash(expected),
        stateHash:before, rngHash:beforeDeriveRng, ordinaryChangedState, ordinaryChangedRng });
});

const symbols = { P:defsyms.map(s => ({ ch:s.sym, dec:false })), O:def_oc_syms, M:def_monsyms,
    W:def_warnsyms.map(s => s.ch), X:[' ',' ','`','I','',''] };
for (const name of inputs.external) await check('fresh external native owners: ' + name, async () => {
    resetGame();
    const wire = read(`phase2/example/${name}.livesnap.json`), original = hash(wire);
    const state = decodeLivesnap(wire, {registry,schema});
    const launch = { currentSeed:state.config.seed, flags:{legacy:true}, objects:[...objects], mons:[...mons], obj_descr:[...obj_descr] };
    if (state.config.jsModules?.length) {
        const choices = prepareModules(state.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, ns) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, ns, {state:owned.api,on:(event,fn) => hooks.on(choice.id,event,fn)});
        });
        try { launch.extensionTypes = buildExtensionTypes(declarations); } finally { close(); }
        for (const t of launch.extensionTypes.objects) { launch.objects[t.index] = t.data; launch.obj_descr[t.index] = t.descr; }
        for (const t of launch.extensionTypes.monsters) launch.mons[t.index] = t.data;
    }
    const stage = projectGameplayState(state, registry, launch, symbols);
    Object.assign(game, stage.root); installIdentityState(game, stage.identity);
    init_vision_globals();
    const before = nativeState(), beforeRng = rng();
    const capture = hash(captureGameplayState(game, registry, stage.bubbles));
    assert.equal(game.nhDisplay, undefined); assert.equal(game.gbuf, undefined);
    derive_vision(); const a = arrays();
    assert.ok(counts(a).couldSee > 0); assert.equal(cansee(game.u.ux,game.u.uy),true);
    assert.equal(nativeState(),before); assert.equal(rng(),beforeRng);
    assert.equal(hash(captureGameplayState(game, registry, stage.bubbles)),capture);
    assert.equal(hash(wire),original); assert.equal(game.nhDisplay,undefined); assert.equal(game.gbuf,undefined);
    details.push({kind:'external',name,...counts(a),arrayHash:hash(a),stateHash:before,gameplayHash:capture,rngHash:beforeRng});
});

for (const input of inputs.ordinary) await check('ordinary continuation: ' + input.name, async () => {
    async function run(derive) {
        const {moves,name,...config} = input;
        const {session,observation} = await createEngineSession(config);
        const observations = [observation]; let current = observation, boundaries = 0, hallucinated = 0;
        try {
            for (const key of moves) {
                if (current.phase === 'command') {
                    boundaries++; if (Hallucination()) hallucinated++;
                    if (derive) {
                        const state = nativeState(), contexts = rng();
                        derive_vision();
                        assert.equal(nativeState(),state); assert.equal(rng(),contexts);
                    }
                }
                current = await session.step(key); observations.push(current);
            }
            return { observations, boundaries, hallucinated, rng:rng() };
        } finally { await session.close(); }
    }
    const plain = await run(false), derived = await run(true);
    assert.deepEqual(derived,plain); assert.ok(plain.boundaries > 0);
    if (input.name === 'hallucination-display-rng') assert.ok(plain.hallucinated > 0);
    details.push({kind:'ordinary',name:input.name,boundaries:plain.boundaries,hallucinated:plain.hallucinated,
        observations:plain.observations.length,observationHash:hash(plain.observations),rngHash:plain.rng});
});

console.log(JSON.stringify({checks:results.length,passed:results.filter(r => r.pass).length,results,details},null,2));
process.exitCode = results.some(r => !r.pass) ? 1 : 0;
