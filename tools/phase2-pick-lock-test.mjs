// API1347 admission in native pick_lock. Public commands, plus labelled native-record controls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { pick_lock, picklock, reset_pick } from '../js/lock.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { extensionArtifactType } from '../js/extension-types.js';
import { ONAMES } from '../js/objects_data.js';
import { PMNAMES } from '../js/monst_data.js';
import { A_DEX, DOOR, D_LOCKED, D_CLOSED, D_ISOPEN, AUTOUNLOCK_APPLY_KEY, ONAME_LEVEL_DEF } from '../js/const.js';
import { ACURR } from '../js/attrib.js';
import { set_levltyp } from '../js/mkmaze.js';
import { oname } from '../js/do_name.js';
import { getRngLog } from '../js/rng.js';
import { setup, seed, clearMessages } from './half-damage-intrinsic-setup.mjs';
const rows=[],details={};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x,(_k,v)=>typeof v==='bigint'?{bigint:v.toString()}:v)).digest('hex');
const rng=()=>structuredClone([game.coreCtx,game.dispCtx,game.luaCtx]);
const text=o=>o.screen.cells.map(row=>row.map(c=>c.ch).join('')).join('\n');
async function check(name,body){try{await body();rows.push({name,pass:true});}catch(e){rows.push({name,pass:false,error:e.stack});}}
function module(id,source){return{id,entry:'index.mjs',files:{'module.json':JSON.stringify({id,version:1,name:id,description:'Native pick_lock admission test',entry:'index.mjs',defaultEnabled:true}),'index.mjs':source}};}
function modules(spec={}){
 const cfg={target:'box',tool:'lock pick',policy:false,listeners:true,lock:'locked',...spec};
 return [module('sample',`
 export const content={namespace:'sample',objects:[{id:'sample:box',like:'large box',name:'test box',weight:2}],monsters:[],artifacts:[]};
 export const definition={id:'sample',nativeRole:'sokoban',displayName:'Test Room',direction:'up',levels:[{id:'quiet',completionState:'quiet_done',build:async api=>{await api.des.level_init({style:'solidfill',fg:'.',lit:1});await api.des.level_flags('mazelevel','nomongen','noflip');}}]};
 export function install(api){
 const cfg=${JSON.stringify(cfg)};
 const note=(label,event)=>{const rows=api.state.get('events')||[];rows.push({label,event});api.state.set('events',rows);};
 if(cfg.listeners){
  api.on('pick_lock',event=>{note('first',event);return 0;});
  api.on('pick_lock',async event=>{note('handler',event);if(cfg.policy===false)await api.pline('The module refuses this attempt.');return cfg.policy;});
  api.on('pick_lock',event=>{note('last',event);return undefined;});
 }
 api.on('end_turn',async()=>{
  if(!api.state.get('transferred')){api.state.set('transferred',true);await api.transfer('quiet','',[31,10]);return;}
  if(api.state.get('made'))return;api.state.set('made',true);
  const h=api.hero();
  if(cfg.target==='box'){const box=await api.createObject({id:'sample:box'},h.x,h.y);api.state.set('box',box.oid);await api.setLock(box.oid,cfg.lock,true);}
  else await api.des.door(cfg.lock==='unlocked'?'closed':cfg.lock,h.x+1,h.y);
  if(cfg.tool)api.state.set('tool',(await api.createObject({id:cfg.tool})).oid);
 });
 }`),module('tail',`export function install(api){${cfg.listeners?"api.on('pick_lock',event=>{const rows=api.state.get('events')||[];rows.push(event);api.state.set('events',rows);return true;});":''}}`)];
}
const state=()=>game.extensionHost.apis.get('sample').state;
const events=()=>state().get('events')||[];
const tail=()=>game.extensionHost.apis.get('tail').state.get('events')||[];
const box=()=>game.level.objects.find(o=>o.o_id===state().get('box'));
const tool=()=>game.invent.find(o=>o.o_id===state().get('tool'));
const config={seed:42,datetime:'20000110090000',tzOffset:0,
 nethackrc:'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\nOPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none,pauper,nudist,autounlock:apply-key\n'};
async function keys(run,keys){for(const key of keys){run.keys+=key;run.observation=await run.session.step(key);run.trace.push(run.observation);}return run.observation;}
async function more(run){for(let i=0;i<12&&run.observation.phase==='prompt'&&text(run.observation).includes('--More--');i++)await keys(run,' ');}
async function finish(run){await more(run);assert.equal(run.observation.phase,'command',text(run.observation).split('\n').slice(0,3).join('|'));}
async function fresh(spec){const created=await createSession({...config,jsModules:modules(spec)});const run={...created,trace:[created.observation],keys:'',spec};
 await finish(run);await keys(run,'.');await finish(run);await keys(run,'.');await finish(run);
 assert.deepEqual([game.u.ux,game.u.uy],[31,10]);assert.equal(game.level.flags.rndmongen,0);assert.equal(game.level.monsters.length,0);return run;}
async function confirmation(run,automatic=false){
 if(automatic){
  if(run.spec.target==='door')await keys(run,'ol');
  else await keys(run,'#loot\n');
 }else{await keys(run,'a'+tool().invlet);await keys(run,run.spec.target==='door'?'l':'>');}
 await more(run);assert.equal(run.observation.phase,'prompt');
 assert.ok(/(Unlock it|Lock it|here; (pick|unlock|lock))/.test(text(run.observation)),text(run.observation).split('\n')[0]);
}
async function close(run,label){details[label]={keys:run.keys,traceSHA256:hash(run.trace),events:structuredClone(events()),tail:structuredClone(tail()),lastText:text(run.observation).split('\n').slice(0,2),turn:game.moves};await run.session.close();}
for(const target of ['box','door'])for(const automatic of [false,true])await check(`public ${target} ${automatic?'automatic':'apply'}: confirmation then false, no turn/draw/occupation`,async()=>{
 const run=await fresh({target,policy:false});try{
  await confirmation(run,automatic);assert.deepEqual(events(),[]);const before=rng(),turn=game.moves,oldLock=target==='box'?box().olocked:game.level.at(32,10).doormask;
  await keys(run,'y');await finish(run);
  assert.deepEqual(events().map(e=>e.label),['first','handler']);assert.deepEqual(tail(),[]);
  const payload=events()[0].event;assert.equal(payload.target,target);assert.equal(payload.tool.id,'lock pick');assert.deepEqual([payload.x,payload.y],target==='box'?[31,10]:[32,10]);
  if(target==='box')assert.equal(payload.object.oid,box().o_id);else assert.equal(Object.hasOwn(payload,'object'),false);
  assert.equal(target==='box'?box().olocked:game.level.at(32,10).doormask,oldLock);assert.equal(game.moves,turn);assert.ok(!game.occupation);assert.deepEqual(rng(),before);
  assert.ok(text(run.observation).includes('The module refuses this attempt.'));
 }finally{await close(run,`${target}/${automatic}/refuse`);}
});
for(const target of ['box','door'])for(const automatic of [false,true])await check(`public ${target} ${automatic?'automatic':'apply'}: allow preserves whole native observations`,async()=>{
 const execute=async(listeners)=>{const run=await fresh({target,policy:true,listeners});try{
  await confirmation(run,automatic);await keys(run,'y');await finish(run);
  assert.equal(target==='box'?!!box().olocked:!!(game.level.at(32,10).doormask&D_LOCKED),false);
  const result={trace:run.trace,rng:rng(),turn:game.moves,occupation:!!game.occupation,lock:target==='box'?box().olocked:game.level.at(32,10).doormask};
  if(listeners){assert.deepEqual(events().map(e=>e.label),['first','handler','last']);assert.equal(tail().length,1);}
  return result;
 }finally{await close(run,`${target}/${automatic}/${listeners}`);}};
 const control=await execute(false);assert.deepEqual(await execute(true),control);
});
await check('public confirmation n/q and direction Escape never reach hook',async()=>{
 for(const target of ['box','door'])for(const answer of ['n','q']){
  const run=await fresh({target,policy:false});try{await confirmation(run);await keys(run,answer);await finish(run);assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);}
  finally{await close(run,`${target}/${answer}`);}
 }
 const run=await fresh({target:'box',policy:false});try{await keys(run,'a'+tool().invlet+'\x1b');await finish(run);assert.deepEqual(events(),[]);}
 finally{await close(run,'direction-cancel');}
});
await check('public broken boxes, unlocked card targets and open doors refuse before hook',async()=>{
 for(const spec of [{target:'box',lock:'broken'},{target:'box',lock:'unlocked',tool:'credit card'},{target:'door',lock:'unlocked',tool:'credit card'},{target:'door',lock:'open'}]){
  const run=await fresh({...spec,policy:false});try{
   await keys(run,'a'+tool().invlet+(spec.target==='door'?'l':'>'));await more(run);
   if(spec.target==='box'){assert.equal(run.observation.phase,'prompt');assert.deepEqual(events(),[]);await keys(run,'y');}
   await finish(run);assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);assert.ok(!game.occupation);
  }finally{await close(run,`refusal/${JSON.stringify(spec)}`);}
 }
});

// The supplied module files below are loaded unchanged, with real wishes/drop/apply.
const quendorRoot=new URL('../phase2/extensions/quendor/',import.meta.url);
const quendorFiles=Object.fromEntries(fs.readdirSync(quendorRoot,{recursive:true}).filter(n=>n.endsWith('.mjs')||n==='module.json').map(n=>[n,fs.readFileSync(new URL(n,quendorRoot),'utf8')]));
for(const [role,align,keyName,allowed,line] of [
 ['Wizard','neutral','lock pick',false,'You do not have the expertise to open the egg.'],
 ['Rogue','chaotic','skeleton key',false,'You have neither the tools nor the expertise.'],
 ['Rogue','chaotic','lock pick',true,null],
])await check(`supplied Quendor: ${role} + ${keyName}, actual egg admission`,async()=>{
 const watcher=module('watcher',"export function install(api){api.on('pick_lock',event=>{const rows=api.state.get('attempts')||[];rows.push(event);api.state.set('attempts',rows);return true;});}");
 const created=await createSession({...config,nethackrc:config.nethackrc.replace('role:Wizard','role:'+role).replace('align:neutral','align:'+align)+'OPTIONS=mods:quendor+watcher\n',jsModules:[{id:'quendor',entry:'index.mjs',files:quendorFiles},watcher]});
 const run={...created,trace:[created.observation],keys:''};try{
  await finish(run);
  for(const wish of ['locked The Jewel-Encrusted Egg',keyName]){
   await keys(run,'\x17');assert.ok(text(run.observation).includes('For what do you wish?'));await keys(run,wish+'\n');await finish(run);
  }
  const egg=game.invent.find(o=>extensionArtifactType(o.oartifact)?.id==='quendor:egg_artifact');assert.ok(egg);assert.equal(egg.olocked,1);
  const pick=game.invent.find(o=>o.otyp===ONAMES[keyName==='lock pick'?'LOCK_PICK':'SKELETON_KEY']);assert.ok(pick);
  await keys(run,'d'+egg.invlet);await finish(run);assert.ok(game.level.objects.includes(egg));
  await keys(run,'a'+pick.invlet+'>');await more(run);assert.ok(text(run.observation).includes('Jewel-Encrusted Egg'));assert.equal(run.observation.phase,'prompt');
  const turn=game.moves,before=rng();await keys(run,'y');await finish(run);
  const q=game.extensionHost.apis.get('quendor').state,observed=game.extensionHost.apis.get('watcher').state.get('attempts')||[];
  if(allowed){assert.equal(observed.length,1);assert.equal(observed[0].object.artifact,'quendor:egg_artifact');assert.ok(q.get('egg_fixed')===true||Number.isSafeInteger(q.get('egg_pick_started')));}
  else{assert.equal(observed.length,0);assert.equal(egg.olocked,1);assert.equal(game.moves,turn);assert.deepEqual(rng(),before);assert.ok(run.trace.some(o=>text(o).includes(line)));}
  details[`quendor/${role}/${keyName}`]={keys:run.keys,traceSHA256:hash(run.trace),observed,locked:egg.olocked,fixed:q.get('egg_fixed'),started:q.get('egg_pick_started')};
 }finally{await run.session.close();}
});

async function constructed(policy=true){const startup=await setup('Wizard','OPTIONS=!bones\n');game.extensionChoices=prepareModules(modules({policy}));await installGameExtensions();init_objects();reset_mons();reset_mvitals();seed(31);clearMessages();return{api:game.extensionHost.apis.get('sample'),display:startup._display};}
function answer(display,s='y'){for(const c of s)display.pushKey(c.charCodeAt(0));}
await check('constructed native box/door chance table and zero dispatch RNG',async()=>{
 for(const rogue of [false,true])for(const target of ['box','door'])for(const keyName of ['lock pick','credit card','skeleton key'])for(const cursed of target==='box'?[false,true]:[false]){
  const {api,display}=await constructed();if(rogue)game.urole={...game.urole,mnum:PMNAMES.PM_ROGUE};
  const view=await api.createObject({id:keyName}),pick=game.invent.find(o=>o.o_id===view.oid);let cobj=null;
  if(target==='box'){const b=await api.createObject({id:'large box'},game.u.ux,game.u.uy);cobj=game.level.objects.find(o=>o.o_id===b.oid);cobj.olocked=1;cobj.cursed=cursed;}
  else{set_levltyp(game.u.ux+1,game.u.uy,DOOR);game.level.at(game.u.ux+1,game.u.uy).doormask=D_LOCKED;}
  clearMessages();answer(display);const before=rng();const dex=ACURR(A_DEX),bonus=rogue?1:0;
  const expected=target==='box'?{'lock pick':4*dex+25*bonus,'credit card':dex+20*bonus,'skeleton key':75+dex}[keyName]:{'lock pick':3*dex+30*bonus,'credit card':2*dex+20*bonus,'skeleton key':70+dex}[keyName];
  assert.equal(await pick_lock(pick,game.u.ux+(target==='door'?1:0),game.u.uy,cobj),1);
  assert.equal(game.xlock.chance,cursed?Math.trunc(expected/2):expected);assert.equal(game.occupation,picklock);assert.deepEqual(rng(),before);assert.equal(events().length,3);
 }
});
await check('constructed resume retains native context and never dispatches or asks',async()=>{
 const {api}=await constructed(false);const view=await api.createObject({id:'lock pick'}),pick=game.invent.find(o=>o.o_id===view.oid);
 const b=await api.createObject({id:'large box'},game.u.ux,game.u.uy),cobj=game.level.objects.find(o=>o.o_id===b.oid);cobj.olocked=1;
 game.xlock={box:cobj,door:null,usedtime:7,chance:39,picktyp:pick.otyp,magic_key:false};game.occupation=null;const before=rng();
 assert.equal(await pick_lock(pick,0,0,null),1);assert.equal(game.occupation,picklock);assert.equal(game.xlock.usedtime,7);assert.equal(game.xlock.chance,39);assert.deepEqual(events(),[]);assert.deepEqual(rng(),before);
});
await check('constructed null-tool automatic box passes null after confirmation',async()=>{
 const {api,display}=await constructed(false);const b=await api.createObject({id:'large box'},game.u.ux,game.u.uy),cobj=game.level.objects.find(o=>o.o_id===b.oid);cobj.olocked=1;
 game.flags.autounlock=0;clearMessages();answer(display);const before=rng();assert.equal(await pick_lock(null,game.u.ux,game.u.uy,cobj),0);
 assert.equal(events()[0].event.tool,null);assert.equal(events()[0].event.object.oid,cobj.o_id);assert.equal(cobj.olocked,1);assert.deepEqual(rng(),before);assert.ok(!game.occupation);
});
await check('constructed automatic artifact refusal occurs before hook',async()=>{
 const {api,display}=await constructed(false);const k=await api.createObject({id:'skeleton key'}),pick=game.invent.find(o=>o.o_id===k.oid);oname(pick,'The Master Key of Thievery',ONAME_LEVEL_DEF);
 assert.equal(game.urole.mnum,PMNAMES.PM_WIZARD);
 const b=await api.createObject({id:'large box'},game.u.ux,game.u.uy),cobj=game.level.objects.find(o=>o.o_id===b.oid);cobj.olocked=1;
 game.u.uhp=game.u.uhpmax=1000;clearMessages();answer(display);const hp=game.u.uhp;
 assert.ok(pick.oartifact);assert.equal(await pick_lock(pick,game.u.ux,game.u.uy,cobj),1);assert.ok(game.u.uhp<hp);assert.deepEqual(events(),[]);assert.ok(!game.occupation);assert.equal(cobj.olocked,1);
});
console.log(JSON.stringify({groups:rows.length,passed:rows.filter(x=>x.pass).length,rows,details}));
if(rows.some(x=>!x.pass))process.exitCode=1;
