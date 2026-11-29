// Direct API/native-owner controls on a constructed quiet native game.
import assert from 'node:assert/strict';
import '../js/jsmain.js';
import { game } from '../js/gstate.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { createObject, objects_at, objectView } from '../js/extension-objects.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { weight, ddoinv, obj_extract_self, obfree, fully_identify_obj } from '../js/invent.js';
import { doname, xname, obj_is_pname, not_fully_identified } from '../js/objnam.js';
import { oname } from '../js/do_name.js';
import { Is_box, Is_container, OBJ_INVENT, OBJ_FLOOR } from '../js/obj.js';
import { artifact_name, exist_artifact, nartifact_exist } from '../js/artifact.js';
import { temporary_object_glyph, pline } from '../js/display.js';
import { ONAMES, NUM_OBJECTS } from '../js/objects_data.js';
import { ONAME_LEVEL_DEF, ONAME_KNOW_ARTI } from '../js/const.js';
import { getRngLog } from '../js/rng.js';
import { pushKeys } from '../js/input.js';
import { setup, clearMessages, messages, seed } from './half-damage-intrinsic-setup.mjs';

let checks = 0;
const failures = [];
async function check(name, body) {
    checks++;
    try { await body(); } catch (error) { failures.push({name,error:error.stack}); }
}
const registry = createExtensionRegistry();
registerExtensionModule(registry, {id:'sample',version:1}, {content:{namespace:'sample',
    objects:[
        {id:'sample:blade',like:'long sword',name:'sample blade',weight:15,cost:70},
        {id:'sample:box',like:'large box',name:'small casket',holds:false,material:'gold'},
        {id:'sample:sack',like:'sack',name:'folded object'},
        {id:'sample:book',like:'novel',name:'sample leaflet'},
        {id:'sample:dart',like:'dart',name:'sample dart',weight:1},
        {id:'sample:boulder',like:'boulder',name:'sample rock'},
    ],monsters:[],artifacts:[
        {id:'sample:known',object:'sample:box',name:'The Sample Casket',identified:true},
        {id:'sample:unknown',object:'sample:blade',name:'The Sample Blade'},
    ]},install(){}},{});
const types = buildExtensionTypes(registry);
const type = id => types.objects.find(t => t.id === id);
const live = view => [...game.invent,...game.level.objects].find(obj => obj.o_id === view.oid);
async function ready() {
    const run = await setup();
    game.extensionHost = {registry,types}; init_objects(); reset_mons(); reset_mvitals(); seed(17);
    return run;
}
await ready();
await check('floor API creates native-backed custom object and copied semantic view', async () => {
    const before = getRngLog().length;
    const view = await createObject({id:'sample:blade',quantity:2,spe:3,buc:'blessed'},33,10);
    const obj = live(view);
    assert.equal(obj.where,OBJ_FLOOR);assert.equal(obj.otyp,type('sample:blade').index);
    assert.equal(obj.blessed,1);assert.equal(obj.cursed,0);assert.equal(obj.spe,3);
    assert.equal(obj.owt,30);assert.equal(weight(obj),30);
    assert.deepEqual(view,{oid:obj.o_id,id:'sample blade',type:'sample:blade',quantity:2,
        class:')',material:'iron',called:null,eroded:0,artifact:null,locked:false,broken:false});
    assert.equal(getRngLog().length-before,1);assert.match(getRngLog()[before],/^rnd\(2\)=/);
    view.quantity=999;view.type='changed';assert.equal(obj.quan,2);assert.equal(objectView(obj).type,'sample:blade');
});
await check('floor query is oldest global placement order, not local boulder order', async () => {
    const a=await createObject({id:'sample:dart'},34,10);
    const b=await createObject({id:'boulder'},34,10);
    const c=await createObject({id:'sample:book'},34,10);
    const before=structuredClone(game.coreCtx);
    assert.deepEqual(objects_at(34,10).map(o=>o.oid),[a.oid,b.oid,c.oid]);
    assert.equal(game.level.objectAt(34,10).o_id,b.oid);
    assert.deepEqual(game.coreCtx,before);
});
await check('invalid floor queries have no effect or RNG', () => {
    const before=structuredClone(game.coreCtx);
    for(const [x,y] of [[0,10],[80,10],[33,-1],[33,21],[33.5,10],['33',10],[null,10]])
        assert.deepEqual(objects_at(x,y),[]);
    assert.deepEqual(game.coreCtx,before);
});
for(const [spec,x,y] of [[null],[{id:'missing'}],[{id:'sample:blade',quantity:0}],
    [{id:'sample:blade',spe:128}],[{id:'sample:blade',buc:'bad'}],
    [{id:'sample:blade',artifact:'sample:known'}],[{id:'sample:box',artifact:'missing'}],
    [{id:'sample:blade'},0,10],[{id:'sample:blade'},33],[{id:'sample:blade'},33,21]])
await check(`invalid creation ${JSON.stringify([spec,x,y])}`,async()=>{
    const rng=structuredClone(game.coreCtx),ident=game.context.ident,objects=game.level.objects.length;
    await assert.rejects(createObject(spec,x,y),TypeError);
    assert.deepEqual(game.coreCtx,rng);assert.equal(game.context.ident,ident);
    assert.equal(game.level.objects.length,objects);
});
await check('held object merges through native inventory and returns merged quantity',async()=>{
    clearMessages();
    const a=await createObject({id:'sample:dart',quantity:2});
    const b=await createObject({id:'sample:dart',quantity:3});
    assert.equal(a.oid,b.oid);assert.equal(b.quantity,5);assert.equal(live(b).quan,5);
    assert.equal(live(b).where,OBJ_INVENT);assert.match(messages(),/sample dart/);
    assert.equal(a.quantity,2);assert.equal(objectView(live(b),true).lit,false);
});
await check('native heavy-object failure drops and returns null',async()=>{
    clearMessages();const before=game.level.objects.length;
    assert.equal(await createObject({id:'boulder'}),null);
    assert.equal(game.level.objects.length,before+1);
    const obj=game.level.objectAt(game.u.ux,game.u.uy);
    assert.equal(obj.otyp,ONAMES.BOULDER);assert.equal(obj.where,OBJ_FLOOR);
    assert.match(messages(),/Oops!  The boulder slips out of your grasp!/);
});
await check('box/novel exceptions preserve their custom identities',async()=>{
    const box=live(await createObject({id:'sample:box'},35,10));
    const sack=live(await createObject({id:'sample:sack'},36,10));
    const book=live(await createObject({id:'sample:book'},37,10));
    assert.equal(Is_box(box),true);assert.equal(Is_container(box),true);
    assert.equal(Is_box(sack),false);assert.equal(Is_container(sack),false);
    box.cknown=1;box.lknown=1;box.olocked=1;
    assert.match(doname(box),/locked small casket/);assert.doesNotMatch(doname(box),/empty/);
    assert.equal(xname(book),'sample leaflet');assert.equal(book.oname,undefined);
    assert.equal(book.otyp,type('sample:book').index);
    const nativeBox=mksobj(ONAMES.LARGE_BOX,false,false);nativeBox.cknown=1;
    assert.match(doname(nativeBox),/empty/);
});
await check('custom object glyph uses prototype while identity remains custom',()=>{
    for(const spec of types.objects){
        const obj=mksobj(spec.index,false,false),proto=mksobj(spec.like,false,false);
        obj.dknown=proto.dknown=1;
        const drawn=temporary_object_glyph(obj),native=temporary_object_glyph(proto);
        assert.equal(drawn.ch,native.ch);assert.equal(drawn.color,native.color);
        assert.equal(drawn.glyph.glyphnum,native.glyph.glyphnum);
        assert.equal(drawn.glyph.actual_otyp,spec.index);
    }
});
await check('known artifact uses proper name but preserves unknown curse status',async()=>{
    const view=await createObject({id:'sample:box',artifact:'sample:known',buc:'cursed'},38,10);
    const obj=live(view);obj.olocked=1;
    assert.equal(view.artifact,'sample:known');assert.equal(view.called,'The Sample Casket');
    assert.equal(obj.bknown,0);assert.equal(obj.cursed,1);
    for(const field of ['known','dknown','rknown','cknown','lknown']) assert.equal(obj[field],1);
    assert.equal(obj_is_pname(obj),true);assert.equal(not_fully_identified(obj),true);
    assert.equal(doname(obj),'the locked Sample Casket');
    obj.lknown=0;assert.equal(doname(obj),'the Sample Casket');assert.equal(obj.lknown,0);
    const saved=structuredClone(obj);obj.known=0;assert.equal(obj_is_pname(obj),false);Object.assign(obj,saved);
    fully_identify_obj(obj);assert.equal(obj.bknown,1);assert.match(doname(obj),/cursed/);
});
await check('unidentified artifact keeps native identification requirements',async()=>{
    const view=await createObject({id:'sample:blade',artifact:'sample:unknown'},39,10),obj=live(view);
    assert.equal(obj.bknown,0);assert.equal(obj_is_pname(obj),false);
    assert.match(doname(obj),/sample blade named the Sample Blade/);
    fully_identify_obj(obj);assert.equal(obj_is_pname(obj),true);
});
await check('duplicate artifact still allocates and draws before disposal',async()=>{
    const before=getRngLog().length,ident=game.context.ident,count=game.level.objects.length;
    assert.equal(await createObject({id:'sample:box',artifact:'sample:known'},40,10),null);
    assert.equal(getRngLog().length-before,1);assert.match(getRngLog()[before],/^rnd\(2\)=/);
    assert.ok(game.context.ident>ident);assert.equal(game.level.objects.length,count);
    assert.equal(nartifact_exist(),2);
});
await check('oname applies artifact identity on non-API creation too',async()=>{
    const artifact=types.artifacts[0],obj=game.level.objects.find(o=>o.oartifact===artifact.index);
    await obj_extract_self(obj);await obfree(obj);
    // Constructed saved kept state: API defines existence/found with no origin.
    const flags=game.artiexist[artifact.index];
    Object.assign(flags,{exists:1,found:1,gift:0,wish:0,named:0,viadip:0,lvldef:0,bones:0,rndm:0});
    const view=await createObject({id:'sample:box',artifact:'sample:known'},40,10);
    assert.equal(view.artifact,'sample:known');assert.equal(flags.lvldef,1);assert.equal(flags.exists,1);
    const typeIndex=type('sample:box').index;
    assert.equal(exist_artifact(typeIndex,artifact.name),true);
    const {artifact_exists}=await import('../js/artifact.js');
    artifact_exists(live(view),artifact.name,false,0);
    const native=mksobj(typeIndex,false,false);native.bknown=1;
    await oname(native,artifact.name,ONAME_LEVEL_DEF|ONAME_KNOW_ARTI);
    assert.equal(native.bknown,1);assert.equal(native.lknown,1);assert.equal(native.rknown,1);
});
await check('native inventory window lists real API-created custom stack',async()=>{
    clearMessages();const screens=[];
    game._preNhgetchHook=()=>screens.push(game.nhDisplay.grid.map(row=>row.map(cell=>cell.ch).join('')).join('\n'));
    pushKeys('\x1b');await ddoinv();game._preNhgetchHook=null;
    assert.ok(screens.some(screen=>screen.includes('sample darts')));
});
await check('API awaits real pending More before inventory feedback',async()=>{
    clearMessages();const prior='Before creation: '+'x'.repeat(45);await pline(prior);const screens=[];
    game._preNhgetchHook=()=>screens.push(game.nhDisplay.grid.map(row=>row.map(cell=>cell.ch).join('')).join('\n'));
    pushKeys(' ');const made=await createObject({id:'sample:book'});game._preNhgetchHook=null;
    assert.ok(made);assert.ok(screens.some(screen=>screen.includes(prior+'--More--')));
    assert.match(messages(),/sample leaflet/);
});
console.log(JSON.stringify({checks,passed:checks-failures.length,failures,
    kind:'constructed direct API and native owner integration'}));
if(failures.length)process.exitCode=1;
