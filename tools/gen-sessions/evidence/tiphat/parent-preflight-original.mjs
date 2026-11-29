import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recordingIntegrityErrors} from '../../tools/gen-sessions/assertions.mjs';
import {decodeScreen} from '../../tools/gen-sessions/screen-decode.mjs';
const file=n=>new URL(n,import.meta.url);
const read=n=>JSON.parse(readFileSync(file(n)));
const sha=n=>createHash('sha256').update(readFileSync(file(n))).digest('hex');
assert.equal(sha('tiphat-source/SEAL.json'),'6ed7006d96bd51562a37aa9b936d916a2d07e6c7625197d4df1c8ecc57893322');
assert.equal(sha('tiphat-source/MANIFEST.json'),read('tiphat-source/SEAL.json').manifestSHA256);
for(const [name,digest] of Object.entries(read('tiphat-source/MANIFEST.json')))
    assert.equal(sha('tiphat-source/'+name),digest,name);
assert.equal(sha('tiphat-parent-native.session.json'),'bb560f2ab00e585855228d94145542284942dcde6fd2bef6c09955abdba678cb');
const primary=read('tiphat-source/recipe.json'),raw=read('tiphat-parent-native.session.json');
const lock=read('tiphat-source/input-lock.json'),pred=read('tiphat-source/native-predicates.json');
assert.equal(raw.source,'c');assert.equal(raw.version,5);
assert.equal(raw.segments.length,7);
for(const [key,value] of Object.entries(primary))if(key!=='segments')assert.deepEqual(raw[key],value);
assert.deepEqual(recordingIntegrityErrors(raw),[]);
const checks=[];
for(const [i,s] of raw.segments.entries()) {
    for(const field of lock.fields) {
        assert.equal(Object.hasOwn(s,field),lock.tuples[i][field].present);
        assert.deepEqual(s[field],lock.tuples[i][field].value);
    }
    assert.deepEqual(s.steps.map(x=>x.key),[null,...s.moves]);
    const text=s.steps.map(s=>decodeScreen(s.screen).join('\n'));
    const p=pred.windows[i];
    for(const message of p.screenIncludes)
        assert.ok(text.slice(p.start,p.end+1).some(s=>s.includes(message)),`${i} ${message}`);
    if(p.wearBefore) assert.ok(text.slice(0,p.start+1).some(s=>s.includes('You are now wearing a fedora.')));
    checks.push({index:i,keys:s.moves.length,boundaries:s.steps.length,requiredWindows:true});
}
const report={passed:true,sourceSealSHA256:sha('tiphat-source/SEAL.json'),
    rawSHA256:sha('tiphat-parent-native.session.json'),exactTuples:true,exactKeys:true,
    integrity:true,allSevenPredicates:true,checks};
if(process.argv.includes('--save'))writeFileSync(file('tiphat-parent-preflight.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
