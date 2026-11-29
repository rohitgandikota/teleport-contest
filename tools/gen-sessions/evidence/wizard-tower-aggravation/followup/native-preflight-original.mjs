import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {branchAssertionErrors,recordingIntegrityErrors} from '../../tools/gen-sessions/assertions.mjs';
import {decodeScreen,renderCell} from '../../frozen/screen-decode.mjs';
const file=n=>new URL(n,import.meta.url);
const read=n=>JSON.parse(readFileSync(file(n)));
const sha=b=>createHash('sha256').update(b).digest('hex');
const meta='wizard-tower-aggravation-followup-native-input/';
const source='wizard-tower-aggravation-followup-source/';
const lock=read(meta+'input-lock.json');
for(const [n,h] of Object.entries(lock.files)) assert.equal(sha(readFileSync(file(n))),h,n);
const recipe=read(meta+'primary-recipe.json'), original=read(source+'recipe.json');
const reverse={...recipe};
for(const key of lock.rootAdditions) {assert.ok(!Object.hasOwn(original,key));delete reverse[key];}
assert.deepEqual(reverse,original);
const plans=read(source+'predictions.json'), input=read(source+'input-lock.json');
const tuples=s=>input.fields.map(field=>({field,present:Object.hasOwn(s,field),value:s[field]}));
assert.deepEqual(recipe.segments.map(tuples),original.segments.map(tuples));
assert.deepEqual(branchAssertionErrors(recipe),[]);
assert.equal(recipe.segments.reduce((n,s)=>n+s.moves.length,0),323);
assert.equal(process.argv.length,4,'raw path and independently pinned raw SHA required');
const rawBytes=readFileSync(process.argv[2]);
assert.equal(sha(rawBytes),process.argv[3]);
const raw=JSON.parse(rawBytes);
assert.equal(raw.source,'c');assert.equal(raw.version,5);
assert.deepEqual(Object.keys(raw).sort(),Object.keys(recipe).sort());
for(const key of Object.keys(recipe).filter(k=>k!=='segments'))assert.deepEqual(raw[key],recipe[key]);
assert.deepEqual(raw.segments.map(tuples),recipe.segments.map(tuples));
assert.deepEqual(recordingIntegrityErrors(raw),[]);
assert.deepEqual(branchAssertionErrors(recipe,raw),[]);
const windows=[];
for(const [i,part] of raw.segments.entries()) {
    const plan=plans[i];
    assert.deepEqual(part.steps.map(s=>s.key),[null,...recipe.segments[i].moves]);
    const steps=part.steps.slice(plan.actionEnd,plan.final+1);
    const text=steps.map(s=>decodeScreen(s.screen).map(row=>row.map(renderCell).join('').trimEnd()).join('\n')).join('\n');
    const ownerCalls=steps.flatMap(s=>s.rng).filter(s=>s.includes('@ peffect_invisibility(potion.c:'));
    assert.ok(ownerCalls.length,part.name+': real invisibility effect in fixed action window');
    assert.equal(text.includes('For some reason, you feel your presence is known.'),plan.cursed,part.name);
    windows.push({index:i,from:plan.actionEnd,to:plan.final,cursedMessage:plan.cursed,ownerCalls});
}
console.log(JSON.stringify({pass:true,beforeGameplayImports:true,rawSHA256:sha(rawBytes),cases:3,keys:323,
    boundaries:326,exactInputFieldsAndPresence:true,exactKeys:true,integrity:true,windows,
    limits:['Native output does not expose sleeping flags or tower coordinates; those have passive JS proof and complete C producer/owner source attribution.']}));
