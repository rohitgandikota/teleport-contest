// Native object_used owners: actual public commands and separately constructed edge controls.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { prepareModules } from '../js/extensions.js';
import { installGameExtensions } from '../js/extension-host.js';
import { init_objects } from '../js/o_init.js';
import { reset_mons } from '../js/role.js';
import { reset_mvitals } from '../js/makemon.js';
import { breakchestlock } from '../js/lock.js';
import { seffects } from '../js/read.js';
import { getRngLog } from '../js/rng.js';
import { A_WIS } from '../js/const.js';
import { setup, clearMessages, seed } from './half-damage-intrinsic-setup.mjs';

const results=[],details={};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x,(_k,v)=>typeof v==='bigint'?{bigint:v.toString()}:v)).digest('hex');
const rng=()=>structuredClone([game.coreCtx,game.dispCtx,game.luaCtx]);
const text=o=>o.screen.cells.map(row=>row.map(c=>c.ch).join('')).join('\n');
const content={namespace:'sample',objects:[
 {id:'sample:token',like:'sack',name:'paper token',weight:1},
 {id:'sample:invoke',like:'diamond',name:'invokable stone',invokable:true},
 {id:'sample:book',like:'novel',name:'test paperback'},
 {id:'sample:scroll',like:'scroll of light',name:'test scroll'},
 {id:'sample:box',like:'large box',name:'test chest',weight:2},
],monsters:[],artifacts:[]};
function module(id,source){return{id,entry:'index.mjs',files:{
 'module.json':JSON.stringify({id,version:1,name:id,description:'Native object_used controls',entry:'index.mjs',defaultEnabled:true}),
 'index.mjs':source}};}
function modules(spec={}) {
 const cfg={target:'sample:token',quantity:3,policy:false,...spec};
 return [module('sample',`export const content=${JSON.stringify(content)};
 ${cfg.quiet?`export const definition={id:'sample',nativeRole:'sokoban',displayName:'Test Room',direction:'up',levels:[{id:'quiet',completionState:'quiet_done',build:async api=>{await api.des.level_init({style:'solidfill',fg:'.',lit:1});await api.des.level_flags('mazelevel','nomongen','noflip');}}]};`:''}
 export function install(api){
 const cfg=${JSON.stringify(cfg)};
 function note(label,event){const rows=api.state.get('events')||[];rows.push({label,event,carried:api.hero(event.oid).carries});api.state.set('events',rows);}
 api.on('object_used',event=>{note('first',event);return false;});
 api.on('object_used',async event=>{
  note('handler',event);
  if(cfg.policy==='consume'){api.state.set('consumed',await api.consume(event.oid));return true;}
  return cfg.policy;
 });
 api.on('object_used',event=>{note('last',event);return false;});
 api.on('end_turn',async()=>{
  if(cfg.quiet&&!api.state.get('transferred')){api.state.set('transferred',true);await api.transfer('quiet','',[31,10]);return;}
  if(api.state.get('made'))return;api.state.set('made',true);
  const h=api.hero(),spec={id:cfg.target,quantity:cfg.quantity};
  const obj=cfg.floor?await api.createObject(spec,h.x,h.y):await api.createObject(spec);
  api.state.set('oid',obj.oid);
  if(cfg.target==='sample:box')await api.setLock(obj.oid,'locked',true);
  if(cfg.medium)api.state.set('medium',(await api.createObject({id:'potion of water'})).oid);
  if(cfg.blind)api.state.set('blindfold',(await api.createObject({id:'blindfold'})).oid);
  if(cfg.weapon)api.state.set('weapon',(await api.createObject({id:'long sword',buc:'cursed'})).oid);
 });
 }`),module('tail',`export function install(api){api.on('object_used',event=>{const rows=api.state.get('events')||[];rows.push(event);api.state.set('events',rows);return false;});}`)];
}
const baseConfig={seed:42,datetime:'20000110090000',tzOffset:0,
 nethackrc:'OPTIONS=name:Desired,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\nOPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none,pauper,nudist\n'};
const state=()=>game.extensionHost.states.get('sample').api;
const events=()=>state().get('events')||[];
const tail=()=>game.extensionHost.states.get('tail').api.get('events')||[];
const item=(oid=state().get('oid'))=>game.invent.find(o=>o.o_id===oid)||game.level.objects.find(o=>o.o_id===oid);
async function check(name,body){try{await body();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.stack});}}
async function start(spec={}) {
 const config={...baseConfig,jsModules:modules(spec)};
 const {session,observation}=await createSession(config);
 const run={session,observation,trace:[observation],config};
 await finish(run);await keys(run,'.');await finish(run);
 if(spec.quiet){await keys(run,'.');await finish(run);}
 assert.ok(item(),'public createObject delivered target');
 return run;
}
async function keys(run,s){for(const key of s){run.observation=await run.session.step(key);run.trace.push(run.observation);}return run.observation;}
async function finish(run,{cancel=false}={}){
 for(let i=0;run.observation.phase!=='command'&&i<12;i++){
  const screen=text(run.observation);
  if(screen.includes('--More--'))await keys(run,' ');
  else if(cancel)await keys(run,'\x1b');
  else throw Error('unexpected prompt: '+screen.split('\n').slice(0,3).join('|'));
 }
 assert.equal(run.observation.phase,'command');
}
async function action(run,how,letter=item().invlet){
 const command={apply:'a',invoke:'#invoke\n',dip:'#dip\n',read:'r'}[how];
 await keys(run,command);assert.equal(run.observation.phase,'prompt','object selection');
 await keys(run,letter);await finish(run,{cancel:true});
}
function orders(handled=true){assert.deepEqual(events().map(e=>e.label),handled?['first','handler']:['first','handler','last']);assert.equal(tail().length,handled?0:1);}

for(const how of ['dip','read'])for(const policy of [true,'used_up','consume']){
 const target=how==='invoke'?'sample:invoke':how==='read'?'sample:book':'sample:token';
 await check(`public ${how}: ${policy}, listener stop and one-unit lifetime`,async()=>{
  const run=await start({target,policy});try{
   const obj=item(),old=game.moves,literate=game.u.uconduct.literate||0;
   await action(run,how);orders();
   assert.equal(item()?.quan,policy===true?3:2);assert.equal(game.moves-old,1);
   assert.equal(game.u.uconduct.literate||0,literate+(how==='read'?1:0));
   assert.equal(events()[0].event.how,how);assert.equal(events()[0].event.oid,obj.o_id);assert.equal(events()[0].carried,true);
   if(policy==='consume')assert.equal(state().get('consumed'),true);
   details[`${how}/${policy}`]={trace:hash(run.trace),quantity:item().quan,events:events()};
  }finally{await run.session.close();}
 });
}
for(const policy of [true,'used_up',false])await check(`public scroll read: ${policy}, consumed by doread exactly once`,async()=>{
 const run=await start({target:'sample:scroll',policy});try{
  const turn=game.moves,literate=game.u.uconduct.literate||0;
  await action(run,'read');orders(policy!==false);
  assert.equal(item().quan,2);assert.equal(game.moves-turn,1);assert.equal(game.u.uconduct.literate,literate+1);
  assert.ok(run.trace.some(o=>text(o).includes('As you read the scroll, it disappears.')));
  assert.equal(run.trace.some(o=>text(o).includes('You have a strange feeling for a moment, then it passes.')),policy===false);
  details[`scroll/${policy}`]={trace:hash(run.trace),events:events()};
 }finally{await run.session.close();}
});
for(const [target,how,want,turns] of [
 ['sample:book','read','You have a strange feeling for a moment, then it passes.',1],
])await check(`public unhandled ${target}/${how}: native fallback and return`,async()=>{
 const run=await start({target,quantity:1});try{
  const old=game.moves;await action(run,how);orders(false);assert.equal(game.moves-old,turns);assert.ok(item());
  assert.ok(run.trace.some(o=>text(o).includes(want)),want);
 }finally{await run.session.close();}
});
await check('public dip false reaches the ordinary medium question; cancellation does not consume',async()=>{
 const run=await start({medium:true});try{
  assert.ok(item(state().get('medium')));const old=game.moves;await keys(run,'#dip\n');await keys(run,item().invlet);
  assert.ok(text(run.observation).includes('into?'));orders(false);await keys(run,'\x1b');await finish(run);
  assert.equal(game.moves,old);assert.equal(item().quan,3);
 }finally{await run.session.close();}
});
await check('public blind book refusal precedes read callback and conduct',async()=>{
 const run=await start({target:'sample:book',blind:true,policy:true});try{
  await keys(run,'P'+item(state().get('blindfold')).invlet);await finish(run);
  assert.ok(game.u.ublind);const old=game.moves,literate=game.u.uconduct.literate||0;
  await action(run,'read');assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);
  assert.equal(game.moves,old);assert.equal(game.u.uconduct.literate||0,literate);assert.equal(item().quan,3);
  assert.ok(text(run.observation).includes('Being blind, you cannot read the mystic runes.'));
 }finally{await run.session.close();}
});
await check('public selection cancellation never dispatches',async()=>{
 const run=await start({policy:true});try{
  const old=game.moves;for(const command of ['#dip\n','r']){await keys(run,command);await finish(run,{cancel:true});}
  assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);assert.equal(game.moves,old);assert.equal(item().quan,3);
 }finally{await run.session.close();}
});
await check('public native read/dip do not emit module-only hooks',async()=>{
 for(const [target,how] of [['scroll of blank paper','read'],['diamond','dip']]){
  const run=await start({target,quantity:1,policy:true,medium:true});try{
   await action(run,how);assert.deepEqual(events(),[]);assert.deepEqual(tail(),[]);assert.ok(item());
   details[`native/${how}`]=hash(run.trace);
  }finally{await run.session.close();}
 }
});
await check('public quiet-level #force reaches module box and broken notification after real occupation',async()=>{
 const run=await start({target:'sample:box',quantity:1,floor:true,weapon:true,policy:true,quiet:true});try{
  assert.equal(game.level.flags.rndmongen,0);assert.equal(game.level.monsters.length,0);assert.deepEqual([game.u.ux,game.u.uy],[31,10]);const weapon=item(state().get('weapon'));await keys(run,'w'+weapon.invlet);await finish(run);
  assert.equal(game.u.uwep,weapon);await keys(run,'#force\n');
  assert.ok(text(run.observation).includes('force its lock?'));await keys(run,'y');await finish(run);
  // Occupation runs in the engine. A fixed wait suffix also covers one-step occupation polling.
  for(let i=0;i<50;i++){await keys(run,'.');await finish(run);}
  assert.equal(item().obroken,1);assert.equal(item().olocked,0);assert.equal(item().lknown,1);
  const broken=events().filter(e=>e.event.how==='broken');assert.deepEqual(broken.map(e=>e.label),['first','handler','last']);
  assert.equal(tail().filter(e=>e.how==='broken').length,1);assert.equal(broken[0].event.broken,true);assert.equal(broken[0].event.locked,false);assert.equal(broken[0].carried,false);
  assert.ok(run.trace.some(o=>text(o).includes('You succeed in forcing the lock.')));
  details.forceTrace=hash(run.trace);
 }finally{await run.session.close();}
});
// Constructed source controls use real native owners, no substituted helpers/exports.
async function constructed(policy=true){await setup('Wizard','OPTIONS=!bones\n');game.extensionChoices=prepareModules(modules({policy}));
 await installGameExtensions();init_objects();reset_mons();reset_mvitals();seed(31);clearMessages();return game.extensionHost.apis.get('sample');}
await check('constructed broken: after flags, all listeners, native/destroy negatives, no added RNG',async()=>{
 const api=await constructed();const obj=await api.createObject({id:'sample:box'},game.u.ux,game.u.uy);await api.setLock(obj.oid,'locked',true);
 const box=game.level.objects.find(o=>o.o_id===obj.oid);let seen;
 game.extensionHost.hooks.on('tail','object_used',()=>{seen=[box.olocked,box.obroken,box.lknown,box.cobj];return 'used_up';});
 const before=rng(),turn=game.moves;await breakchestlock(box,false);
 assert.deepEqual(seen,[0,1,1,box.cobj]);assert.deepEqual(rng(),before);assert.equal(game.moves,turn);assert.ok(game.level.objects.includes(box));
 assert.deepEqual(events().map(e=>e.label),['first','handler','last']);assert.equal(tail().length,1);
 const nativeView=await api.createObject({id:'large box'},game.u.ux,game.u.uy),native=game.level.objects.find(o=>o.o_id===nativeView.oid);
 const old=structuredClone(events());await breakchestlock(native,false);assert.deepEqual(events(),old);
 const doomedView=await api.createObject({id:'sample:box'},game.u.ux,game.u.uy),doomed=game.level.objects.find(o=>o.o_id===doomedView.oid);
 await breakchestlock(doomed,true);assert.deepEqual(events(),old);assert.equal(game.level.objects.includes(doomed),false);
});
await check('constructed scroll: callback follows wisdom exercise, leaves quantity to doread',async()=>{
 const api=await constructed(false);const view=await api.createObject({id:'sample:scroll',quantity:3});const scroll=game.invent.find(o=>o.o_id===view.oid);
 assert.equal(game.objects[scroll.otyp].oc_magic,1);const old=game.u.aexe.a[A_WIS],logStart=getRngLog().length;let seen;
 game.extensionHost.hooks.on('sample','object_used',()=>{seen={wisdom:game.u.aexe.a[A_WIS],draws:getRngLog().slice(logStart)};return true;});
 assert.equal(await seffects(scroll),false);assert.equal(scroll.quan,3);
 assert.ok(seen);assert.ok(seen.wisdom>=old);assert.equal(seen.wisdom,game.u.aexe.a[A_WIS]);
 assert.equal(seen.draws.length,1);assert.match(seen.draws[0],/^rn2\(19\)/);
 assert.deepEqual(events().map(e=>e.label),['first','handler','last']);assert.deepEqual(tail(),[]);
});
console.log(JSON.stringify({groups:results.length,passed:results.filter(x=>x.pass).length,results,details}));
if(results.some(x=>!x.pass))process.exitCode=1;
