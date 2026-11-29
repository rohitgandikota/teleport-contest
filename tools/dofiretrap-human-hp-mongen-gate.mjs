// C trap.c4282-4299: preserve the human maximum and apply conditional level loss.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {branchAssertionErrors,recordingIntegrityErrors} from './gen-sessions/assertions.mjs';
import {decodeScreen,renderCell} from '../frozen/screen-decode.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
assert.ok(process.argv.length<=3 && !process.argv[2]?.startsWith('--'),
    'usage: dofiretrap-human-hp-mongen-gate.mjs [new-report.json]');
const reportPath=process.argv[2];
assert.ok(!reportPath || !existsSync(reportPath),'report must be a new file');
const evidence=new URL('gen-sessions/evidence/dofiretrap-human-hp-mongen/',import.meta.url);
const evidencePins={
    "README.md": "3699e1e7f879e1feba813475145e572380c4e87f4ca86ceb4229e493c9309050",
    "assertion-preservation.json": "2bb65fd1b260045a82b8463458d49e52b28f953945cf2e5df46014ac0b8fa899",
    "baseline32/MANIFEST.json": "a8ad9671d1dfe99f32ad1461ef38d5ca6324d2f7e669e9eacb803235285d58bf",
    "baseline32/SEAL.json": "6073d196ca8a79ae1bc3d1b08de37a058020986c23dd2431641ca642d15fcad1",
    "baseline32/native-predicates.json": "17e2a5232ee2e3e8536da70398aafb1a4c84c184f672e09445d43a8030145331",
    "baseline32/parent-input-lock.json": "f96dada0af5bc2f82a877b30ee9146af176cf4d2adc95cb91bdaeeed4f044eb1",
    "baseline32/parent-recording.json": "b7033d903407954e882f1b65a885ad004a1ad98cc7a86dc0700d2b20acec45d6",
    "baseline32/preparation-error.json": "346e512144266dff9c72e07b2b23f6f80042ce89b117cb646b0e6161b328f96f",
    "baseline32/reports/baseline-facts.json": "fee8774e87d65a6768f2215eae5df87d9b26523724e7b1ab5e89c121e03d170b",
    "baseline32/reports/batch-receipt.json": "f451c709ce054089f61cb758ce042a91980477b3f534e084897f823eb199894e",
    "baseline32/reports/preflight.json": "23ca186daaf41acf8fa318725d2fa219e843f9ff3cd5b30c3ff4c0663644c659",
    "branch-requirements-additions.json": "a99f16ee61db565b4774afcdf8bf53b0b3c80653ec35a886b990539c63145030",
    "candidate368/MANIFEST.json": "2d81bc832b8977af6eae63d61e5569d8e0824ad57088a751862be94115cac419",
    "candidate368/SEAL.json": "87d9476095b46dc6b99333b44f57473e74f061b4cec2a5562cb4fa35a1ae1e0b",
    "candidate368/SOURCE-REVIEW.md": "2a7750ee7790e20a677b937f15f7b40d4e7345494b7cd500dcf7edb119cf71c5",
    "candidate368/VALIDATION.md": "a7da514ed0e431e5e34e2ff549a8bd64090a1026fb3479d9518351874631b29e",
    "candidate368/edit-receipt.json": "769810a57ae5f623f9075a71451ac1891ca69ed0a07400e938af6ab01e4d2d65",
    "candidate368/pre-edit-lock.json": "9d4dca5102b6cfc24f10f3b71b43254f3217bf4bfa8b46f6d72477380d52e402",
    "candidate368/review/assertion-preservation.json": "6f17c0035964ee6485ba84322206f9db083cf42646bc89599e0d7a96ea10b7b9",
    "candidate368/review/batch-receipt.json": "77c35b770a0c162e6cffafb45b593501904c215aeb0c929d85133f0d1d5a6be5",
    "candidate368/review/candidate-native.json": "9c4d8356349d8ff895f36f248ba8c81b478bdaf198ccfc0d0efc161cda614c93",
    "candidate368/review/causal-windows.json": "2952393728801afe3e99a5646b6e0681c9dd5b2b88257c6b70fb01c73047ebb2",
    "candidate368/review/initial-setup/batch-receipt.json": "1139630995cff25c0144f21b42e7f7ccab71488220269b2eb89b6d7964b67918",
    "candidate368/review/initial-setup/batch.log": "81d1d5c2822a714c6fc5335a7897d78de961cccd37f2b25607d4edb80280c310",
    "candidate368/review/ordinary-negatives.json": "b665e2003c992dcbb0ad04c9219127c599560c87904a68584e9889eb1e5a12f0",
    "candidate368/review/validation.json": "40ebecb1626c5b63b623dbe918f5d4c6bed5fd8040d230d7339cfdbf782ced51",
    "candidate368/setup-correction.json": "c3e50f46653e07384501eb6d5f81970c6beb1ddf7684e51a1085a5eb5035162e",
    "evidence/minotaur-hashes.json": "d32cf273a9c5a27b007a23a0be0149f57709d6e1c17e80ae8d7c9b756a5c4d2c",
    "evidence/prior-family/review/case-2.json": "df989a4f95ca8b3836ac75926216f1e64b79568972f28a05644110480e28142d",
    "evidence/prior-family/review/case-3.json": "07303326dde7e43ccc9498dd6bd47c62aa7ed0c6f847e7bc2883d275a9dfbc70",
    "evidence/prior-family/review/case-4.json": "f530467c17bb5fcaf3b61875a1eee3be497ec2b154c9599d1c6a17dd07d63d01",
    "expected-observations.json": "69eee27ac4b62163faca7f49cdab7369af9f1178a4137e2ef59871f2955f43ed",
    "metadata7/MANIFEST.json": "6a08c362b6c177264e7014f861592d44a9c806b3b5be77eba8d2c7dea4a6c11b",
    "metadata7/SEAL.json": "45bf4229dd624498fb0bcae01e0d338ee86e5d3a4757aeabf4306b521b28edf7",
    "metadata7/derivation.json": "3f9f11aa642926842baacfd8c0fc9a026b299622f17eb426bcc504f15914d618",
    "metadata7/primary-recipe.json": "016225075151a41edca9363f6f879644fcd0c67b869bb0e21048702122ddfbda",
    "proposal16/MANIFEST.json": "3a5bdc499465e97702d213b561931a4b0afe159fbacce5b0d3e14073f8be66b1",
    "proposal16/NEXT-PLAN.md": "edc07dbce57aebce45f13a74a7d344ceae8a08bf5d3562ec1b89133d3e875ffe",
    "proposal16/SEAL.json": "103f09d37908889e6657b53a2b8d02da84bf20f238718947df1497907876187e",
    "recipe-derivation.json": "dcf1be3043343aa7f7be623bfe6071f924dd19ec4918e619f2a0d7ca583873ee",
    "source44/HANDOFF.md": "928e595013f14cfa1c960bd9ff37df286e09f960ccfb42d9282a9eafb0d1fabb",
    "source44/MANIFEST.json": "59d416a73bfc4cb307b414ef99dda41b7235939f4f5060d37e1cd9d08b346a24",
    "source44/POST-BATCH-REVIEW.md": "1a95397e216cf488a593da24d47af4de5e0b9115d55e42b10d997323e6a49c88",
    "source44/SEAL.json": "9a21db538f8a73cdbc5804f90c1d9688bee946e901be920b4706ee45328e1310",
    "source44/SOURCE-REVIEW.md": "cf9cb5e0cc1902182e80b8c91ed088326b4d0c3f271ae71f164d45ca55b9a77c",
    "source45/HANDOFF.md": "2f8fb7ec195d4c4eda9fbbdc9e965ec26309b902c2e0f721919b216f0a89d55a",
    "source45/MANIFEST.json": "e401ec9bb378b941535ba5b12e9ebd3fe6953ef3bbc653d4a8840b4b14c20e53",
    "source45/SEAL.json": "99118d82f1f675fd3c607771440862a6ab88db5ae86283332af14c826266420c",
    "source45/SOURCE-REVIEW.md": "dff6c9e32f52a5ccf3ac4af11e552a25e1d6381c8fb3276b1ca6db16e37fa1c3",
    "source45/negative-hashes.json": "3a9f0aa53c3b8aa3f2f5425133dbf40c40ad8994093520a7e2cf5bcda3ff153f",
    "source45/review/summary.json": "f25bcd913b42da43077f1a4ca0a10efa0a817fb9da94cb508bbab8ae868b7215",
    "source54/HANDOFF.md": "e5c4b4a3dcbf2d4887810ae02a0e987e8ae8e7e57f6c7ed9418b4cf92a595471",
    "source54/MANIFEST.json": "32857eef1ef1e7227831c650cdf9632b0a45be051747fce46825ee1b94ae3ec4",
    "source54/RESULTS.md": "8de47c540e8eed3d46ddf4b55f05fc82201f56093f9d4702d51882a5735bca25",
    "source54/SEAL.json": "596100885b74ac727295dbd4eb0b3f4ad0cd6a39dfa32ebf3489cfb048a42cb5",
    "source54/input-lock.json": "1c6e0ac8d32fbe25fa1d187a04c0903610211e581a610c80a4d24d0648d962f4",
    "source54/negative-hashes.json": "4285ea7f7998d103a65a4490df28362e0216ae160559dd78a3ae4f97856515e7",
    "source54/predictions.json": "17556ff80128323573fbb7360ede0e6caaf52d0ee225d16f12e7ad03f1fc98ad",
    "source54/probe.mjs": "7563da75381e7a8612fd07e943a128b2404f6ecc8b22cce90c27d83eb5ad69f7",
    "source54/producer-provenance.json": "649d3ade3aa8074f247f9bce4c5a5a066fd75e34bf1b33385de139d4bb17b819",
    "source54/recipe.json": "1fbcbeffb47a149abba743f4d43850b10d84afd9a1087270ade690d9cf79cab8",
    "source54/review/control-comparisons.json": "51f079b4fae5a91dda233fb3c2ea4e3b4c52b9209ff5d51a755e27c9b9c86b93",
    "source54/review/serialized-control-comparisons.json": "0c3c17a130ac0d373240a7f936aa056c05f128ee8a36e5ad0160b0dffbc83403",
    "source54/review/summary.json": "23646ed5e51539358ca581aa27484321f136185e98669d864841f03c5134a58c"
};
for(const [name,digest] of Object.entries(evidencePins))
    assert.equal(sha(readFileSync(new URL(name,evidence))),digest,`evidence: ${name}`);
const supportPins={
    "gen-sessions/assertions.mjs": "aed2dfe01e18cb2e8b0d62e389ab9d8a9c02b0e3e98d4e427fcead4c228e3adc",
    "gen-sessions/screen-decode.mjs": "0831fd4db121dab1d3c8f80efac29c68ce50f67fedbb49f2bd7c21371244dae0",
    "half-damage-reader-observe.mjs": "201cdafe4409d5d58414c1d0ebc0449c32b29834cdf35c72c151a555d9031d07",
    "../frozen/screen-decode.mjs": "cb4a0fbfed3dda28c14736e6ae9c8b9eb8c87d75916c50d6df80f40eb0368cbe"
};
for(const [name,digest] of Object.entries(supportPins))
    assert.equal(sha(readFileSync(new URL(name,import.meta.url))),digest,`support: ${name}`);
const read=name=>JSON.parse(readFileSync(new URL(name,evidence)));
const recipeBytes=readFileSync(new URL('gen-sessions/recipes/dofiretrap-human-hp-mongen.json',import.meta.url));
const recipeSHA256=sha(recipeBytes);
assert.equal(recipeSHA256,'de0dc782ece7accddb0d323a5a177fe230d0308d6f6192222f9eb9815669b3bf','canonical recipe SHA256');
const recipe=JSON.parse(recipeBytes),primary=read('metadata7/primary-recipe.json');
const derivation=read('recipe-derivation.json');
assert.equal(derivation.canonicalRecipeSHA256,recipeSHA256);
assert.equal(derivation.recordedPrimarySHA256,evidencePins['metadata7/primary-recipe.json']);
const reconstructed=structuredClone(recipe);
assert.deepEqual(derivation.onlyAddedRootFields,['coverage','branches','requireBranchAssertions','branchAssertions']);
for(const field of derivation.onlyAddedRootFields){assert.ok(Object.hasOwn(reconstructed,field));delete reconstructed[field];}
assert.deepEqual(reconstructed,primary,'recorded root metadata reconstruction');
assert.equal(JSON.stringify(reconstructed,null,2)+'\n',readFileSync(new URL('metadata7/primary-recipe.json',evidence),'utf8'));
assert.deepEqual(recipe.coverage,['mode.debug','traps.projectile-physical']);
assert.equal(recipe.branches.length,5);assert.equal(recipe.branchAssertions.length,5);
assert.equal(recipe.requireBranchAssertions,true);
const requirements=read('branch-requirements-additions.json');
assert.deepEqual(requirements.map(r=>r.id),recipe.branches);
assert.ok(requirements.every(r=>r.cFile==='src/trap.c'&&r.cFunction==='dofiretrap'));

const sourceSeal=read('source54/SEAL.json'),sourceManifest=read('source54/MANIFEST.json');
const candidateSeal=read('candidate368/SEAL.json'),candidateManifest=read('candidate368/MANIFEST.json');
assert.equal(sourceSeal.members,54);assert.equal(candidateSeal.members,368);
assert.equal(sha(readFileSync(new URL('source54/MANIFEST.json',evidence))),sourceSeal.manifestSHA256);
assert.equal(sha(readFileSync(new URL('candidate368/MANIFEST.json',evidence))),candidateSeal.manifestSHA256);
assert.equal(sourceSeal.checks,'1185/1193');assert.equal(candidateSeal.ordinary,'1193/1193');
assert.equal(candidateSeal.nativeBefore,'4/5');assert.equal(candidateSeal.nativeAfter,'5/5');
const lock=read('source54/input-lock.json');
assert.equal(evidencePins['source54/input-lock.json'],sourceSeal.inputLockSHA256);
assert.deepEqual(lock.fields,['name','seed','datetime','nethackrc','moves']);
assert.deepEqual(recipe.segments,read('source54/recipe.json').segments);
const tuples=parts=>parts.map(part=>lock.fields.map(field=>({field,
    present:Object.hasOwn(part,field),...(Object.hasOwn(part,field)?{value:part[field]}:{})})));
assert.deepEqual(tuples(recipe.segments),lock.tuples);
assert.equal(sha(JSON.stringify(tuples(recipe.segments))),lock.tuplesSHA256);
const metadata=read('metadata7/derivation.json');
assert.equal(metadata.sourcePacketSealSHA256,evidencePins['source54/SEAL.json']);
assert.equal(metadata.originalInputLockSHA256,evidencePins['source54/input-lock.json']);
assert.equal(metadata.derivedRecipeSHA256,evidencePins['metadata7/primary-recipe.json']);
const rawBytes=readFileSync(new URL('gen-sessions/generated/dofiretrap-human-hp-mongen.session.json',import.meta.url));
const rawSHA256=sha(rawBytes);
assert.equal(rawSHA256,'a4288ae68cdb12f9fda42f3bf92be1614124cc6b4d6fe84e3ab2deb2bc3a20dd','canonical raw SHA256');
assert.equal(rawBytes.length,7678482);
const native=JSON.parse(rawBytes),receipt=read('baseline32/parent-recording.json');
assert.equal(receipt.rawSha256,rawSHA256);assert.equal(receipt.exit,0);assert.equal(receipt.cExecutedOnce,true);
assert.equal(receipt.primaryRecipeSHA256,evidencePins['metadata7/primary-recipe.json']);
assert.equal(native.version,5);assert.equal(native.source,'c');assert.equal(native.segments.length,5);
assert.deepEqual(Object.fromEntries(Object.entries(native).filter(([k])=>k!=='segments')),
    Object.fromEntries(Object.entries(primary).filter(([k])=>k!=='segments')));
assert.deepEqual(tuples(native.segments),lock.tuples);
for(const [index,part] of primary.segments.entries()){
    assert.deepEqual(Object.fromEntries(Object.entries(native.segments[index]).filter(([k])=>k!=='steps')),part);
    assert.deepEqual(native.segments[index].steps.map(s=>s.key),[null,...part.moves]);
}
assert.equal(sha(JSON.stringify(native.segments.map(p=>p.steps.map(s=>s.key)))),lock.allKeysSHA256);
assert.equal(recipe.segments.reduce((n,p)=>n+p.moves.length,0),18165);
assert.equal(native.segments.reduce((n,p)=>n+p.steps.length,0),18170);
assert.equal(native.segments.reduce((n,p)=>n+p.steps.reduce((m,s)=>m+(s.rng||[]).length,0),0),20237);
assert.equal(native.segments.reduce((n,p)=>n+p.steps.reduce((m,s)=>m+(s.animation_frames||[]).length,0),0),0);
assert.deepEqual(recordingIntegrityErrors(native),[]);
assert.deepEqual(branchAssertionErrors(recipe,native),[]);
const predicates=read('baseline32/native-predicates.json');
assert.equal(evidencePins['baseline32/native-predicates.json'],'17e2a5232ee2e3e8536da70398aafb1a4c84c184f672e09445d43a8030145331');
assert.equal(predicates.beforeC,true);assert.ok(predicates.createdAt<receipt.startedAt);
assert.equal(predicates.primaryRecipeSHA256,receipt.primaryRecipeSHA256);
assert.equal(predicates.checks.length,5);
for(const p of predicates.checks){
    const text=native.segments[p.segment].steps.slice(p.start,p.end+1)
        .map(s=>decodeScreen(s.screen).map(r=>r.map(renderCell).join('')).join('\n')).join('\n');
    for(const phrase of p.screenIncludes)assert.ok(text.includes(phrase),`${p.segment}: ${phrase}`);
    for(const phrase of p.screenExcludes)assert.ok(!text.includes(phrase),`${p.segment}: excluded ${phrase}`);
}

const expected=read('expected-observations.json'),predictions=read('source54/predictions.json');
assert.equal(expected.length,5);assert.equal(predictions.length,5);
assert.equal(evidencePins['source54/predictions.json'],sourceManifest.files['predictions.json']);
assert.equal(evidencePins['source54/probe.mjs'],sourceManifest.files['probe.mjs']);
for(const row of expected){
    assert.equal(row.completeSerializedRowSHA256,candidateManifest.files[`review/case-${row.index}.json`]);
    if(row.index>0)assert.equal(row.completeSerializedRowSHA256,sourceManifest.files[`review/case-${row.index}.json`]);
}
const oldNegatives=read('source54/negative-hashes.json');
assert.deepEqual(oldNegatives,expected.filter(r=>r.index>0).map(r=>({index:r.index,producerValid:r.producer,outputHashes:r.outputHashes})));
const serializedProof=read('source54/review/serialized-control-comparisons.json');
assert.deepEqual(serializedProof.initialInMemoryFailuresPreserved,[2,3]);
assert.deepEqual(serializedProof.rows.map(r=>r.index),[2,3,4]);
for(const row of serializedProof.rows){
    assert.equal(row.completeSerializedBytesEqual,true);assert.equal(row.allFiveHashesEqual,true);
    assert.equal(row.sha256,expected[row.index].completeSerializedRowSHA256);
}
for(const index of [2,3,4])
    assert.equal(evidencePins[`evidence/prior-family/review/case-${index}.json`],expected[index].completeSerializedRowSHA256);
const nativeAfter=read('candidate368/review/candidate-native.json');
assert.equal(nativeAfter.length,5);
assert.ok(nativeAfter.every(r=>r.fullStyleExact&&r.frozenScreenCursorExact&&r.fullRngExact&&r.animationExact));
assert.equal(evidencePins['candidate368/review/candidate-native.json'],read('candidate368/review/validation.json').native.reportSHA256);
const sourceOriginal=readFileSync(new URL('source54/probe.mjs',evidence),'utf8');
const bodyContract=read('assertion-preservation.json');
assert.equal(sha(sourceOriginal),bodyContract.originalProbeSHA256);
const originalBody=sourceOriginal.slice(sourceOriginal.indexOf(bodyContract.start),sourceOriginal.indexOf(bodyContract.end,sourceOriginal.indexOf(bodyContract.start)));
assert.equal(sha(originalBody),bodyContract.bodySHA256);
const self=readFileSync(new URL(import.meta.url),'utf8');
const currentBody=self.slice(self.indexOf('\nconst item=')+1,self.indexOf('\n// End preserved source54 ordinary body.'));
assert.equal(currentBody,originalBody,'original1193 assertion bodies are unchanged');

// Reports remain in memory. Only an explicitly requested new compact report is written.
const saved=new Map();
const save=(name,value)=>{assert.ok(!saved.has(name));saved.set(name,value);};

// Tested current-repository modules are imported only after all data preflight checks.
const {runSegment}=await import('../js/jsmain.js');
const {InMemoryStorage}=await import('../js/storage.js');
const {Upolyd,FIRE_TRAP,ROOM,W_ARMS,TOPLINE_SPECIAL_PROMPT}=await import('../js/const.js');
const {Fire_resistance,Drain_resistance,Fumbling,Underwater,Flying,Levitation}=await import('../js/youprop.js');
const {can_reach_floor}=await import('../js/pickup.js');
const {ONAMES}=await import('../js/objects_data.js');
const {PMNAMES}=await import('../js/monst_data.js');
const {outputs,hashes,deferred}=await import('./half-damage-reader-observe.mjs');

const item=o=>o?{id:o.o_id,type:o.otyp,letter:o.invlet,quantity:o.quan,
    cursed:!!o.cursed,blessed:!!o.blessed,worn:o.owornmask||0,proof:!!o.oerodeproof}:null;
const rows=[];
// BEGIN MONGEN comparison collection
const controlComparisons=[];
// END MONGEN comparison collection
for(const [index,part] of recipe.segments.entries()){
    const p=predictions[index], states=new Map(), checks=[], events=[];
    const wanted=new Set([part.moves.length]);
    function collectSteps(value){
        if(!value||typeof value!=='object')return;
        for(const [key,v] of Object.entries(value)){
            if(['start','end','prompt','select','cleanup','levelReady'].includes(key)&&typeof v==='number')wanted.add(v);
            else if(typeof v==='object')collectSteps(v);
        }
    }
    collectSteps(p);
    // BEGIN MONGEN checkpoint collection
    if(p.mongen)for(const step of Object.values(p.mongen))wanted.add(step);
    // END MONGEN checkpoint collection
    const check=(kind,name,body)=>{
        try{body();checks.push({kind,name,pass:true});return true;}
        catch(e){checks.push({kind,name,pass:false,error:e.message});return false;}
    };
    const previous=Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot');
    let out=null,error=null;
    try{
        globalThis.__step_snapshot={step:'*',cb(g,step){
            if(!wanted.has(step)||!g.u||!g.level?.at)return;
            const u=g.u,cell=g.level.at(u.ux,u.uy),t=g.level.traps.find(t=>t.tx===u.ux&&t.ty===u.uy);
            states.set(step,{step,turn:g.moves,hp:u.uhp,max:u.uhpmax,level:u.ulevel,peak:u.uhppeak,
                hpLossForNextLevel:u.uhpinc?.[u.ulevel-1]??null,
                mh:u.mh,mhmax:u.mhmax,form:u.umonnum,polymorphed:!!Upolyd(u),
                mortality:u.umortality||0,gameover:!!g.program_state?.gameover,
                drain:!!Drain_resistance(),fire:!!Fire_resistance(),fumbling:!!Fumbling(),
                underwater:!!Underwater(),flying:!!Flying(),levitating:!!Levitation(),
                canReachFloor:!!can_reach_floor(false),utrap:u.utrap||0,
                xy:[u.ux,u.uy],terrain:cell?.typ??null,
                trap:t?{type:t.ttyp,seen:!!t.tseen}:null,
                floor:g.level.objectsAt(u.ux,u.uy).map(item),
                living:g.level.monsters.filter(m=>m.mhp>0).length,
                nearby:g.level.monsters.filter(m=>m.mhp>0&&Math.max(Math.abs(m.mx-u.ux),Math.abs(m.my-u.uy))<=1).length,
                lycanthrope:u.ulycn??-1,weapon:item(u.uwep),armor:item(u.uarm),gloves:item(u.uarmg),shield:item(u.uarms),
                inventory:(g.invent||[]).map(item),
                // BEGIN MONGEN passive flags
                ...(p.mongen?{wizard:!!g.wizard,fuzzer:!!g.iflags?.debug_fuzzer,
                    mongenRaw:g.iflags?.debug_mongen??null,mongenEnabled:!!g.iflags?.debug_mongen}:{}),
                // END MONGEN passive flags
                phase:{toplin:g._toplin??null,inGetlin:g.program_state?.in_getlin??null,
                    inRead:g.ttyDisplay?.inread??null,inMore:g.ttyDisplay?.inmore??null,
                    menuRequested:g.iflags?.menu_requested??null,forceInvmenu:g.iflags?.force_invmenu??null,
                    prompt:g._pending_message??null,history:g._toplines??null,
                    cursor:[g.nhDisplay?.cursorCol??null,g.nhDisplay?.cursorRow??null]}});
        }};
        out=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
    }catch(e){error=String(e.stack||e).slice(0,2000);}
    finally{
        if(previous)Object.defineProperty(globalThis,'__step_snapshot',previous);
        else delete globalThis.__step_snapshot;
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis,'__step_snapshot'),previous);
    const at=step=>states.get(step)??null;
    const screenLines=step=>out?.screens[step] ? decodeScreen(out.screens[step]).map(r=>r.map(renderCell).join('').trimEnd()):[];
    // Phase text comes from this invocation's displayed frame, not cached expectations.
    for(const [step,s] of states){
        const lines=screenLines(step);
        s.phase.topRows=lines.slice(0,3);
        s.phase.visibleMore=lines.some(t=>t.includes('--More--'));
        s.phase.statusRows=lines.slice(22);
    }
    const settled=s=>{
        assert.ok(s,'missing live snapshot');assert.ok(!s.gameover);
        assert.ok(!s.phase.inGetlin&&!s.phase.inRead);
        assert.notEqual(s.phase.toplin,TOPLINE_SPECIAL_PROMPT);
        assert.equal(s.phase.visibleMore,false);
    };
    const prompt=(s,text)=>{
        assert.ok(s,'missing live prompt');
        assert.ok(s.phase.topRows.join('\n').includes(text),`actual prompt does not contain ${text}`);
        assert.equal(s.phase.toplin,TOPLINE_SPECIAL_PROMPT);
    };
    const completion=check('producer','all fixed keys and boundaries complete',()=>{
        assert.equal(error,null);assert.equal(out.screens.length,part.moves.length+1);
        assert.equal(at(part.moves.length).step,part.moves.length);assert.deepEqual(out.slices.flat(),out.calls);
    });
    let baseOK=true;
    if(p.human){
        baseOK=check('producer','C-confirmed prefix reaches a human level30 clear room and empty inventory',()=>{
            const s=at(p.cleanup);settled(s);assert.equal(s.level,30);assert.equal(s.polymorphed,false);
            assert.equal(s.terrain,ROOM);assert.deepEqual(s.floor,[]);assert.deepEqual(s.inventory,[]);assert.equal(s.living,0);
        });
        baseOK=check('producer','real level adjustment and shield wish/wear finish through actual prompts',()=>{
            assert.ok(baseOK);const ready=at(p.levelReady);settled(ready);assert.equal(ready.level,p.initialLevel);
            prompt(at(p.shieldWish.prompt),'For what do you wish?');
            const acquired=at(p.shieldWish.end);settled(acquired);
            const shield=acquired.inventory.find(o=>o.letter==='b');
            assert.equal(shield.type,p.resistant?ONAMES.SHIELD_OF_DRAIN_RESISTANCE:ONAMES.SMALL_SHIELD);
            assert.equal(shield.quantity,1);assert.equal(shield.proof,true);assert.equal(shield.cursed,false);
            prompt(at(p.wear.select),'What do you want to wear?');
            const worn=at(p.wear.end);settled(worn);assert.equal(worn.shield.id,shield.id);assert.ok(worn.shield.worn&W_ARMS);
            assert.equal(worn.drain,p.resistant);assert.equal(worn.fumbling,false);assert.equal(worn.gloves,null);
        })&&baseOK;
        // BEGIN MONGEN menu producer
        if(p.mongen)baseOK=check('producer','real wizard menu enables monster suppression',()=>{
            assert.ok(baseOK,'earlier producer failed');
            const m=p.mongen,before=at(m.before),committed=at(m.committed),after=at(m.end);
            settled(before);assert.equal(before.wizard,true);assert.equal(before.fuzzer,false);
            assert.equal(before.mongenEnabled,false);assert.equal(before.living,0);
            assert.ok(at(m.menu).phase.topRows.join('\n').includes('Set what options?'));
            prompt(at(m.search),'Search for:');assert.ok(at(m.search).phase.inRead>0);
            prompt(at(m.typed),'Search for: debug_mongen');assert.ok(at(m.typed).phase.inRead>0);
            assert.equal(at(m.selected).mongenEnabled,false);
            assert.equal(committed.mongenRaw,true);assert.equal(committed.mongenEnabled,true);
            assert.ok(Array.from({length:m.end-m.committed+1},(_,n)=>m.committed+n)
                .some(step=>screenLines(step).join('\n').includes("'debug_mongen' option toggled on.")));
            settled(after);assert.equal(after.mongenRaw,true);assert.equal(after.mongenEnabled,true);
            assert.equal(after.wizard,true);assert.equal(after.fuzzer,false);assert.equal(after.living,0);
            assert.equal(after.level,before.level);assert.deepEqual(after.inventory,before.inventory);
            assert.deepEqual(after.xy,before.xy);
        })&&baseOK;
        // END MONGEN menu producer
        for(const c of p.cycles){
            const b=at(c.fire.start),a=at(c.fire.end);
            // BEGIN MONGEN persistent producer
            if(p.mongen)baseOK=check('producer',`cycle${c.index}: actual suppression persists through real producers`,()=>{
                assert.ok(baseOK,'earlier producer failed');
                for(const step of [c.wish.start,c.quaff.start,c.quaff.end,c.trapWish.end,c.fire.start,c.fire.end]){
                    const state=at(step);assert.ok(state,'missing live flag snapshot');
                    assert.equal(state.wizard,true);assert.equal(state.fuzzer,false);
                    assert.equal(state.mongenRaw,true);assert.equal(state.mongenEnabled,true);
                }
            })&&baseOK;
            // END MONGEN persistent producer
            const acquisition=check('producer',`cycle${c.index}: actual wish, selection, consumption and heal`,()=>{
                assert.ok(baseOK,'earlier producer failed');settled(at(c.wish.start));
                prompt(at(c.wish.prompt),'For what do you wish?');
                const before=at(c.quaff.start),selection=at(c.quaff.select),after=at(c.quaff.end);
                settled(before);prompt(selection,'What do you want to drink?');settled(after);
                const potion=before.inventory.find(o=>o.letter===c.letter);
                assert.equal(potion.type,ONAMES.POT_FULL_HEALING);assert.equal(potion.quantity,1);
                assert.equal(potion.cursed,c.cursed);assert.equal(potion.blessed,false);
                assert.equal(selection.inventory.find(o=>o.id===potion.id).letter,c.letter);
                assert.ok(!after.inventory.some(o=>o.id===potion.id));
                assert.equal(after.max,before.max+(before.hp+400>before.max?(c.cursed?0:4):0));
                assert.equal(after.hp,after.max);assert.equal(after.level,before.level);
            });
            const dispatch=check('producer',`cycle${c.index}: unseen floor trap and unimpeded human dispatch`,()=>{
                assert.ok(acquisition);prompt(at(c.trapWish.prompt),'For what do you wish?');settled(b);settled(a);
                assert.deepEqual(b.trap,{type:FIRE_TRAP,seen:false});assert.equal(b.terrain,ROOM);assert.deepEqual(b.floor,[]);
                assert.equal(b.canReachFloor,true);assert.equal(b.flying,false);assert.equal(b.levitating,false);assert.equal(b.utrap,0);
                assert.equal(b.underwater,false);assert.equal(b.fumbling,false);assert.equal(b.polymorphed,false);assert.equal(b.fire,false);
                assert.equal(b.drain,p.resistant);assert.equal(b.weapon,null);assert.equal(b.armor,null);assert.equal(b.lycanthrope,-1);
                assert.equal(b.gloves,null);assert.ok(b.shield.worn&W_ARMS);assert.equal(b.shield.proof,true);
                assert.equal(b.living,0);assert.equal(b.nearby,0);assert.equal(b.hp,b.max);assert.ok(b.hp>0);
                assert.deepEqual(b.xy,at(p.cleanup).xy);assert.deepEqual(a.xy,b.xy);
                assert.ok(Array.from({length:c.fire.end-c.fire.start},(_,j)=>c.fire.start+1+j)
                    .some(step=>screenLines(step).join('\n').includes('A tower of flame erupts from the floor!')));
            });
            let reduction=null,sourceStatus='skipped: producer or RNG prerequisite failed';
            const calls=out?.slices.slice(c.fire.start+1,c.fire.end+1).flat()??[];
            const parsed=dispatch&&check('producer',`cycle${c.index}: attributable human damage/reduction RNG`,()=>{
                const hits=calls.map((v,i)=>/^d\(2,4\)=\d+/.test(v)?i:-1).filter(i=>i>=0);
                assert.equal(hits.length,2);assert.equal(hits[1],hits[0]+1);
                const damage=Number(/^d\(2,4\)=(\d+)/.exec(calls[hits[1]])[1]);
                const H=b.max,L=Math.max(b.level,1);assert.ok(H>=L);
                let r=0,bound=null;
                if(H>L){const draw=/^rn2\((\d+)\)=(\d+)/.exec(calls[hits[1]+1]);assert.ok(draw);
                    bound=Number(draw[1]);r=Number(draw[2]);assert.equal(bound,Math.min(H,damage+1));assert.ok(r>=0&&r<bound);}
                reduction={H,L,damage,bound,loss:r,reducedMaximum:H-r,crossing:H-r<L,
                    sliceStart:c.fire.start+1,localCallIndex:hits[0],calls:calls.slice(hits[0],hits[1]+(H>L?2:1))};
                if(reduction.crossing){assert.ok(L>1&&H>L&&H<=L+7);}
            });
            if(parsed){
                const cross=reduction.crossing,drains=cross&&!b.drain;
                let expectedMax=Math.max(reduction.reducedMaximum,reduction.L);
                if(drains){assert.equal(typeof b.hpLossForNextLevel,'number');
                    expectedMax=Math.min(expectedMax,Math.max(expectedMax-b.hpLossForNextLevel,Math.max(b.level-1,10)));}
                if(a.mortality>b.mortality)expectedMax=Math.max(expectedMax,Math.max(b.level-(drains?1:0),10));
                const levelOK=check('source',`cycle${c.index}: C conditional experience loss`,()=>assert.equal(a.level,b.level-(drains?1:0)));
                const maxOK=check('source',`cycle${c.index}: C maximum restoration and loss`,()=>assert.equal(a.max,expectedMax));
                sourceStatus=levelOK&&maxOK?'pass':'source-predicted failure';
            }
            events.push({cycle:c.index,acquisition,dispatch,parsed:!!parsed,reduction,sourceStatus,
                before:b,after:a,transitions:{wishPrompt:at(c.wish.prompt),potionReady:at(c.quaff.start),
                    selection:at(c.quaff.select),healed:at(c.quaff.end),trapPrompt:at(c.trapWish.prompt)}});
        }
        check('reach',p.requiresCrossing?'verified human floor crossing required':'no-cross control after valid dispatch',()=>{
            assert.ok(baseOK&&events.every(e=>e.acquisition&&e.dispatch&&e.parsed),'all real producers required');
            const crossings=events.filter(e=>e.reduction?.crossing);
            if(p.requiresCrossing)assert.ok(crossings.length>0);else assert.equal(crossings.length,0);
            if(index===2)assert.ok(events[0].before.max>=events[0].before.level+8);
        });
    }else{
        check('producer','retained actual minotaur fire dispatch',()=>{
            const b=at(p.fire.start),a=at(p.fire.end);settled(b);settled(a);
            assert.equal(b.form,PMNAMES.PM_MINOTAUR);assert.equal(b.polymorphed,true);assert.equal(b.fire,false);
            assert.equal(b.trap.type,FIRE_TRAP);assert.deepEqual(b.floor,[]);assert.equal(b.fumbling,true);
            assert.ok(a.mh<b.mh);assert.equal(a.hp,b.hp);assert.equal(a.max,b.max);assert.equal(a.level,b.level);
        });
        check('retained','all five original minotaur hashes unchanged',()=>assert.deepEqual(hashes(out),read('evidence/minotaur-hashes.json')['3']));
    }
    let plainHashes=null,deferredHashes=null;
    try{
        const plain=structuredClone(outputs(await runSegment({...part,storage:new InMemoryStorage()})));
        plainHashes=hashes(plain);check('neutrality','observed equals plain, all five streams',()=>assert.deepEqual(out,plain));
        const delayed=await deferred(part);deferredHashes=hashes(delayed);
        check('neutrality','deferred pending EOF consumes all keys and matches',()=>assert.deepEqual(out,delayed));
    }catch(e){checks.push({kind:'neutrality',name:'plain/deferred completion',pass:false,error:String(e.stack||e).slice(0,2000)});}
    const row={index,name:part.name,negative:p.negative,error,checks,
        producer:completion&&checks.filter(c=>c.kind==='producer').every(c=>c.pass),
        verifiedHumanCrossings:events.filter(e=>e.dispatch&&e.parsed&&e.reduction.crossing).map(e=>e.cycle),
        validHumanDispatches:events.filter(e=>e.dispatch).length,
        noCrossControl:p.human&&!p.requiresCrossing,
        sourceChecksSkipped:events.filter(e=>!e.parsed).length,
        events,setup:p.human?{cleanup:at(p.cleanup),levelReady:at(p.levelReady),shieldWish:at(p.shieldWish.prompt),
            shieldReady:at(p.shieldWish.end),wearPrompt:at(p.wear.select),worn:at(p.wear.end)}:{before:at(p.fire.start),after:at(p.fire.end)},
        final:at(part.moves.length),snapshotsSHA256:sha(JSON.stringify([...states.values()])),
        // BEGIN MONGEN menu evidence
        ...(p.mongen?{mongen:Object.fromEntries(Object.entries(p.mongen).map(([name,step])=>[name,at(step)]))}:{}),
        // END MONGEN menu evidence
        outputHashes:out?hashes(out):null,plainHashes,deferredHashes,
        boundaries:out?.screens.length??0,calls:out?.calls.length??0,frames:out?.frames.flat().length??0};
    save(`review/case-${index}.json`,row);rows.push(row);
    // BEGIN MONGEN complete unchanged controls
    if(index>=2){
        const previous=read(`evidence/prior-family/review/case-${index}.json`);
        const comparison={index,fullCompactRowExact:false,allFiveHashesExact:false};
        try{assert.deepEqual(row,previous);comparison.fullCompactRowExact=true;}
        catch(e){comparison.rowError=e.message.slice(0,1800);}
        try{assert.deepEqual(row.outputHashes,previous.outputHashes);comparison.allFiveHashesExact=true;}
        catch(e){comparison.hashError=e.message.slice(0,1800);}
        controlComparisons.push(comparison);
    }
    // END MONGEN complete unchanged controls
    console.log(JSON.stringify({index,producer:row.producer,humanDispatches:row.validHumanDispatches,
        crossings:row.verifiedHumanCrossings,checks:checks.length,passed:checks.filter(c=>c.pass).length}));
}
// End preserved source54 ordinary body.
const allChecks=rows.flatMap(r=>r.checks);
assert.equal(allChecks.length,1193);
assert.ok(allChecks.every(c=>c.pass),'all1193 original ordinary assertions must pass');
assert.ok(rows.every(r=>r.producer&&r.sourceChecksSkipped===0));
assert.equal(allChecks.filter(c=>c.kind==='neutrality'&&c.pass).length,10);
for(const [index,row] of rows.entries()){
    assert.deepEqual(row.outputHashes,expected[index].outputHashes,`all five output hashes: ${index}`);
    assert.equal(sha(JSON.stringify(row,null,2)+'\n'),expected[index].completeSerializedRowSHA256,`complete fresh row: ${index}`);
    assert.equal(sha(JSON.stringify(row.checks)),expected[index].checksSHA256,`all original checks: ${index}`);
}
assert.deepEqual(rows.filter(r=>r.negative).map(r=>({index:r.index,producerValid:r.producer,outputHashes:r.outputHashes})),oldNegatives);
const diagnostics=controlComparisons.filter(r=>!r.fullCompactRowExact);
assert.deepEqual(diagnostics.map(r=>r.index),[2,3]);
assert.ok(controlComparisons.every(r=>r.allFiveHashesExact));
const summary={cases:5,checks:1193,passed:allChecks.filter(c=>c.pass).length,producers:5,
    neutrality:10,completeFreshRowsExact:5,completeNegativeRowsExact:4,negativeHashesExact:20,
    originalNegativeHashesExact:15,primaryAssertions:5,originalWindowPredicates:5,
    keys:18165,boundaries:18170,rawSHA256,recipeSHA256,
    inheritedComparisonDiagnosticsPreserved:diagnostics.length,
    nativeComparison:'archived candidate5/5; no native replay in this gate'};
const compactRows=rows.map(r=>({index:r.index,name:r.name,producer:r.producer,
    checks:r.checks.length,passed:r.checks.filter(c=>c.pass).length,
    crossings:r.verifiedHumanCrossings,outputHashes:r.outputHashes,
    plainHashes:r.plainHashes,deferredHashes:r.deferredHashes,snapshotsSHA256:r.snapshotsSHA256,
    completeSerializedRowSHA256:sha(JSON.stringify(r,null,2)+'\n'),
    boundaries:r.boundaries,calls:r.calls,frames:r.frames}));
const report={summary,rows:compactRows,currentTrapSHA256:sha(readFileSync(new URL('../js/trap.js',import.meta.url)))};
if(reportPath)writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report));
