// Constructed native-owner controls, not a C comparison or module gameplay run.
import assert from 'node:assert/strict';
import '../js/jsmain.js';
import { game, resetGame } from '../js/gstate.js';
import { initRng, enableRngLog, getRngLog } from '../js/rng.js';
import { objects, obj_descr, ONAMES, NUM_OBJECTS } from '../js/objects_data.js';
import { mons, NUMMONS, MFLAGS } from '../js/monst_data.js';
import { artifact_names, artifact_records, ART_EXCALIBUR } from '../js/artilist_data.js';
import { reset_objects, init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals, makemon, monsndx } from '../js/makemon.js';
import { mksobj } from '../js/mkobj.js';
import { weight } from '../js/invent.js';
import { OBJ_NAME } from '../js/objnam.js';
import { artifact_name, artiname, exist_artifact, artifact_exists, get_artifact,
    discover_artifact, disp_artifact_discoveries, nartifact_exist,
    restrict_name, arti_cost, mk_artifact } from '../js/artifact.js';
import { oname } from '../js/do_name.js';
import { NO_MINVENT, MM_NOMSG, MM_ANGRY, ONAME_LEVEL_DEF,
    ONAME_KNOW_ARTI, A_NONE } from '../js/const.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { setup, seed } from './half-damage-intrinsic-setup.mjs';

let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({name, error: error.stack}); }
}
const registry = createExtensionRegistry();
registerExtensionModule(registry, {id:'sample',version:1}, {
    content: {namespace:'sample',
        objects:[{id:'sample:blade',like:'long sword',name:'sample blade',weight:15,cost:70},
            {id:'sample:box',like:'large box',name:'sample box'},
            {id:'sample:book',like:'novel',name:'sample book'}],
        monsters:[{id:'sample:bird',like:'raven',name:'sample bird',no_corpse:true},
            {id:'sample:giant',like:'stone giant',name:'sample giant',level:5}],
        artifacts:[{id:'sample:relic',object:'sample:blade',name:'The Sample Relic',cost:500},
            {id:'sample:casket',object:'sample:box',name:'The Sample Casket'}]},
    install() {},
}, {});
const types = buildExtensionTypes(registry);
const declarationsBefore = JSON.stringify(types);
const generatedBefore = JSON.stringify({objects,obj_descr,mons,artifact_names,artifact_records});
const attach = () => { game.extensionHost = {registry,types}; };
const initialize = enabled => {
    resetGame(); game.flags = {}; game.context = {ident:2}; initRng(17); enableRngLog();
    if (enabled) attach();
    reset_mvitals(); init_objects(); reset_mons();
};

await check('no modules: original table sizes and terminators', () => {
    initialize(false);
    assert.equal(game.objects.length, objects.length);
    assert.equal(game.obj_descr.length, obj_descr.length);
    assert.equal(game.mons.length, mons.length);
    assert.equal(game.mvitals.length, NUMMONS + 1);
    assert.deepEqual(game.mons, mons);
    assert.equal(artiname(artifact_names.length), '');
});
const noModules = structuredClone({objects:game.objects,descr:game.obj_descr,
    mons:game.mons,mvitals:game.mvitals,bases:game.bases,prob:game.oclass_prob_totals,
    rng:game.coreCtx,log:getRngLog()});
await check('module tables leave native prefixes, shuffle, bases and RNG exact', () => {
    initialize(true);
    assert.deepEqual(game.objects.slice(0, NUM_OBJECTS), noModules.objects.slice(0, NUM_OBJECTS));
    assert.deepEqual(game.obj_descr.slice(0, NUM_OBJECTS), noModules.descr.slice(0, NUM_OBJECTS));
    assert.deepEqual(game.mons.slice(0, NUMMONS), noModules.mons.slice(0, NUMMONS));
    assert.deepEqual(game.mvitals.slice(0, NUMMONS), noModules.mvitals.slice(0, NUMMONS));
    assert.deepEqual(game.bases, noModules.bases);
    assert.deepEqual(game.oclass_prob_totals, noModules.prob);
    assert.deepEqual(game.coreCtx, noModules.rng);
    assert.deepEqual(getRngLog(), noModules.log);
});
await check('new tables precede original terminators', () => {
    assert.equal(game.objects.length, objects.length + types.objects.length);
    assert.equal(game.mons.length, mons.length + types.monsters.length);
    assert.equal(game.mvitals.length, NUMMONS + 1 + types.monsters.length);
    assert.deepEqual(game.objects.at(-1), noModules.objects.at(-1));
    assert.deepEqual(game.obj_descr.at(-1), noModules.descr.at(-1));
    assert.deepEqual(game.mons.at(-1), mons.at(-1));
    assert.deepEqual(game.mvitals.at(-1), noModules.mvitals.at(-1));
});
for (const type of types.objects) await check(`native object table ${type.id}`, () => {
    assert.deepEqual(game.objects[type.index], type.data);
    assert.notStrictEqual(game.objects[type.index], type.data);
    assert.deepEqual(game.obj_descr[type.index], type.descr);
    assert.equal(OBJ_NAME(game.objects[type.index]), type.descr.oc_name);
    assert.equal(game.objects[type.index].oc_prob, 0);
    assert.equal(game.objects[type.index].oc_name_known, 1);
    const before = getRngLog().length;
    const obj = mksobj(type.index, false, false);
    assert.equal(obj.otyp, type.index); assert.notEqual(obj.otyp, type.like);
    assert.equal(obj.oclass, type.data.oc_class); assert.equal(obj.owt, weight(obj));
    assert.equal(obj.quan, 1); assert.equal(obj.spe, 0);
    assert.equal(getRngLog().length - before, 1);
    assert.match(getRngLog()[before], /^rnd\(2\)=/);
});
for (const type of types.monsters) await check(`native species table ${type.id}`, () => {
    assert.deepEqual(game.mons[type.index], type.data);
    assert.notStrictEqual(game.mons[type.index], type.data);
    assert.notStrictEqual(game.mons[type.index].mattk, type.data.mattk);
    assert.equal(monsndx(game.mons[type.index]), type.index);
    assert.deepEqual(game.mvitals[type.index], type.vitality);
    assert.ok(game.mons[type.index].geno & MFLAGS.G_NOGEN);
    assert.equal(game.mons[type.index].geno & MFLAGS.G_GENO, 0);
});
await check('repeated reset discards live changes without mutating declarations', () => {
    game.objects[NUM_OBJECTS].oc_cost = 999;
    game.obj_descr[NUM_OBJECTS].oc_name = 'changed';
    game.mons[NUMMONS].mattk[0][2] = 99;
    game.mvitals[NUMMONS].born = 9;
    reset_objects(); reset_mons(); reset_mvitals();
    assert.deepEqual(game.objects[NUM_OBJECTS], types.objects[0].data);
    assert.equal(OBJ_NAME(game.objects[NUM_OBJECTS]), 'sample blade');
    assert.deepEqual(game.mons[NUMMONS], types.monsters[0].data);
    assert.deepEqual(game.mvitals[NUMMONS], types.monsters[0].vitality);
    assert.equal(JSON.stringify(types), declarationsBefore);
});

await setup(); attach(); reset_objects(); reset_mons(); reset_mvitals(); seed(17);
for (const type of types.monsters) await check(`real makemon ${type.id}`, async () => {
    const mon = await makemon(game.mons[type.index], 33 + type.index - NUMMONS, 10,
        NO_MINVENT | MM_NOMSG | MM_ANGRY);
    assert.ok(mon); assert.equal(mon.mnum, type.index);
    assert.strictEqual(mon.data, game.mons[type.index]);
    assert.equal(game.level.monAt.get(`${mon.mx},${mon.my}`), mon);
    assert.ok(game.level.monsters.includes(mon));
    assert.ok(mon.mhp > 0); assert.equal(mon.mhp, mon.mhpmax);
    assert.equal(game.mvitals[type.index].born, 1);
    assert.equal(game.mvitals[type.like].born, 0);
    assert.ok(!mon.minvent || mon.minvent.length === 0);
});
for (const type of types.artifacts) await check(`native artifact creation ${type.id}`, async () => {
    const before = getRngLog().length;
    const otyp = {v:0};
    assert.equal(artifact_name(type.name, otyp, false), type.name);
    assert.equal(otyp.v, type.otyp);
    assert.equal(artifact_name(type.name.replaceAll(' ', '-').replace(/^The-/, ''), otyp, true), type.name);
    let obj = mksobj(type.otyp, false, false);
    assert.equal(restrict_name(obj, type.name), true);
    assert.equal(exist_artifact(type.otyp, type.name), false);
    obj = await oname(obj, type.name, ONAME_LEVEL_DEF | ONAME_KNOW_ARTI);
    assert.equal(obj.oartifact, type.index); assert.equal(obj.oname, type.name);
    assert.equal(exist_artifact(type.otyp, type.name), true);
    assert.equal(game.artiexist.length, artifact_names.length + types.artifacts.length);
    assert.deepEqual(game.artiexist[type.index], {exists:1,found:1,gift:0,wish:0,named:0,viadip:0,lvldef:1,bones:0,rndm:0});
    assert.equal(artiname(type.index), type.name); assert.strictEqual(get_artifact(obj), type.data);
    assert.equal(arti_cost(obj), type.data.cost);
    discover_artifact(type.index); discover_artifact(type.index);
    assert.equal(game.artidisco.filter(n => n === type.index).length, 1);
    const duplicate = await oname(mksobj(type.otyp, false, false), type.name, ONAME_LEVEL_DEF);
    assert.ok(!duplicate.oartifact); assert.ok(!duplicate.oname);
    assert.equal(getRngLog().length - before, 2);
    assert.ok(getRngLog().slice(before).every(call => /^rnd\(2\)=/.test(call)));
});
await check('complete discovery and existence accounting includes extensions', () => {
    assert.equal(nartifact_exist(), 2);
    assert.equal(disp_artifact_discoveries(-1), 2);
    for (const type of types.artifacts) {
        const obj = mksobj(type.otyp, false, false);
        artifact_exists(obj, type.name, false, 0);
        assert.equal(exist_artifact(type.otyp, type.name), false);
        assert.ok(Object.values(game.artiexist[type.index]).every(value => value === 0));
    }
    assert.equal(nartifact_exist(), 0);
});
await check('random conversion cannot create an extension artifact', () => {
    const obj = mksobj(types.artifacts[0].otyp, false, false), before = structuredClone(game.coreCtx);
    assert.strictEqual(mk_artifact(obj, A_NONE, 99, false), obj);
    assert.ok(!obj.oartifact); assert.deepEqual(game.coreCtx, before);
});
await check('native artifact identity stays the generated record', async () => {
    const sword = await oname(mksobj(ONAMES.LONG_SWORD, false, false), 'Excalibur', ONAME_LEVEL_DEF);
    assert.equal(sword.oartifact, ART_EXCALIBUR);
    assert.strictEqual(get_artifact(sword), artifact_records[ART_EXCALIBUR]);
    assert.equal(artiname(ART_EXCALIBUR), 'Excalibur');
    assert.equal(exist_artifact(ONAMES.LONG_SWORD, 'Excalibur'), true);
});
await check('fresh game drops module records and creation flags', () => {
    initialize(false);
    assert.equal(artifact_name('The Sample Relic', null, false), null);
    assert.equal(artiname(types.artifacts[0].index), '');
    assert.strictEqual(get_artifact({oartifact:types.artifacts[0].index}), artifact_records[0]);
    assert.equal(exist_artifact(ONAMES.LONG_SWORD, 'Excalibur'), false);
    assert.equal(game.artiexist.length, artifact_names.length);
    assert.equal(nartifact_exist(), 0);
    assert.equal(game.objects.length, objects.length); assert.equal(game.mons.length, mons.length);
});
await check('declarations and all generated tables stayed unchanged', () => {
    assert.equal(JSON.stringify(types), declarationsBefore);
    assert.equal(JSON.stringify({objects,obj_descr,mons,artifact_names,artifact_records}), generatedBefore);
});
console.log(JSON.stringify({checks,passed:checks-failures.length,failures,kind:'constructed native owners'}));
if (failures.length) process.exitCode = 1;
