// API.md959-996 constructed native-owner controls, not C extension recordings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixture, content, finish, rng } from './stash-ending-fixture.mjs';
import { game } from '../js/gstate.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { ESCAPED, ASCENDED, GENOCIDED, PANICKED, QUIT } from '../js/end.js';
import { ONAMES } from '../js/objects_data.js';
const rows = [];
async function check(name, action) {
    try { await action(); rows.push({ name, pass:true }); }
    catch (error) { rows.push({ name, pass:false, error:error.message }); }
}
for(const how of [QUIT,GENOCIDED,ESCAPED,ASCENDED]) await check(`ending ${how} uses stash gold in native arithmetic and recursively identifies`,async()=>{
    const {box}=await fixture();const inner=await content(box,ONAMES.LARGE_BOX);
    const gold=await content(inner,ONAMES.GOLD_PIECE,731);const gem=await content(inner,ONAMES.DIAMOND,2);
    const amulet=await content(inner,ONAMES.AMULET_OF_REFLECTION);
    const bell=await content(inner,ONAMES.BELL_OF_OPENING);
    const expectedValuables=2*game.objects[gem.otyp].oc_cost+game.objects[amulet.otyp].oc_cost;
    const artifactPoints=game.objects[bell.otyp].oc_cost*5/2;
    game.u.umoney0=31;game.u.urexp=0;for(const d of game.dungeons)d.dunlev_ureached=0;
    if(how===GENOCIDED){game.wizard=false;game.discover=false;}
    const result=await finish(how);
    const base=how===GENOCIDED?630:700;
    assert.equal(result.money,731);
    assert.equal(result.score,how===ASCENDED?base*2+expectedValuables+artifactPoints:
        how===ESCAPED?base+expectedValuables+artifactPoints:base);
    for(const obj of [box,inner,gold,gem,amulet,bell])assert.ok(obj.known&&obj.bknown&&obj.dknown&&obj.rknown);
    assert.ok(box.cknown&&box.lknown&&inner.cknown&&inner.lknown);
    if(how===ESCAPED||how===ASCENDED){assert.match(result.text,/Bell of Opening/);assert.match(result.text,/diamonds/);}
});
await check('empty inventory still offers possessions; approved disclosure isolates the stash and nested containers',async()=>{
    const {box}=await fixture();const inner=await content(box,ONAMES.LARGE_BOX);await content(inner,ONAMES.GOLD_PIECE,731);
    const sibling=mksobj(ONAMES.CHEST,false,false);await content(sibling,ONAMES.RUBY);await place_object(sibling,32,10);
    const siblingKnown=sibling.known;
    assert.deepEqual(game.invent,[]);
    const result=await finish(QUIT,'y-----');
    assert.match(result.text,/Do you want your possessions identified/);
    assert.match(result.text,/Contents of the trophy case/);assert.match(result.text,/Contents of the large box/);
    assert.doesNotMatch(result.text,/Contents of the chest/);assert.equal(sibling.known,siblingKnown);
});
await check('PANICKED never resolves/identifies/counts a stash',async()=>{
    const {box}=await fixture();const gold=await content(box,ONAMES.GOLD_PIECE,731);
    const known=[box.known,gold.known];
    const result=await finish(PANICKED);assert.equal(result.money,0);assert.deepEqual([box.known,gold.known],known);
});
const quantumRuns=[];
for(let repeat=0;repeat<2;repeat++) await check(`consecutive quantum ending ${repeat+1} observes its box once`,async()=>{
    const {box}=await fixture();const quantum=await content(box,ONAMES.LARGE_BOX);quantum.spe=1;
    const corpse=await content(quantum,ONAMES.CORPSE);
    globalThis.__rng_trace_sites=true;
    const before=rng();const result=await finish(QUIT,'+-----');
    const after=rng();const draws=after[3].slice(before[3].length);
    globalThis.__rng_trace_sites=false;
    const site=fs.readFileSync(new URL('../js/pickup.js',import.meta.url),'utf8').split('\n');
    const markers=site.flatMap((line,i)=>line.includes('const itsalive = !rn2(2)')?[i+1]:[]);
    assert.equal(markers.length,1);
    const observationDraws=draws.filter(s=>s.includes(`@js/pickup.js:${markers[0]}:`));
    quantumRuns.push({draws,observationDraws,spe:quantum.spe,corpseKnown:corpse.known,
        core:after[0],display:after[1],lua:after[2]});
    assert.equal(observationDraws.length,1,'one actual observe_quantum_cat choice, not all unrelated rn2(2) calls');
    assert.ok(corpse.known);assert.match(result.text,/Contents of the large box/);
});
await check('consecutive identical quantum fixtures retain every RNG stream and outcome',()=>{
    assert.equal(quantumRuns.length,2);assert.deepEqual(quantumRuns[1],quantumRuns[0]);
});
console.log(JSON.stringify({kind:'constructed ending controls with passive RNG source attribution',
    passed:rows.filter(r=>r.pass).length,total:rows.length,rows,
    quantum:quantumRuns.map(({draws,observationDraws,spe,corpseKnown})=>({draws,observationDraws,spe,corpseKnown}))},null,2));
if(rows.some(r=>!r.pass))process.exitCode=1;
