// API.md stash additions must not alter ordinary endings or count carried gold twice.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fixture, content, finish, rng } from './stash-ending-fixture.mjs';
import { game } from '../js/gstate.js';
import { obj_extract_self, addinv } from '../js/invent.js';
import { mksobj, place_object } from '../js/mkobj.js';
import { ONAMES } from '../js/objects_data.js';
import { QUIT, ESCAPED } from '../js/end.js';
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const rows=[];
const flags=o=>[o.known,o.bknown,o.dknown,o.rknown,o.cknown,o.lknown];
for(const mode of ['undeclared','carried']) {
    const {box,state}=await fixture();const gold=await content(box,ONAMES.GOLD_PIECE,731);
    if(mode==='undeclared')state.set('trophy_case',null);
    else {obj_extract_self(box);await addinv(box);}
    game.u.umoney0=0;game.u.urexp=0;for(const d of game.dungeons)d.dunlev_ureached=0;
    const before=rng(),result=await finish(QUIT,'------'),after=rng();
    assert.equal(result.money,mode==='carried'?731:0);
    assert.deepEqual(after,before,'no RNG added to a nonquantum ending');
    rows.push({name:mode,money:result.money,score:result.score,reads:result.reads,
        textSHA256:digest(result.text),boxFlags:flags(box),goldFlags:flags(gold)});
}
{
    const {box}=await fixture();await content(box,ONAMES.GOLD_PIECE,731);
    const sibling=mksobj(ONAMES.CHEST,false,false),ruby=await content(sibling,ONAMES.RUBY);
    await place_object(sibling,32,10);const before=[flags(sibling),flags(ruby)],random=rng();
    await finish(ESCAPED,'+-----');assert.deepEqual([flags(sibling),flags(ruby)],before);
    assert.deepEqual(rng(),random,'stash discovery and scoring add no RNG');
    rows.push({name:'unrelated sibling and nested ruby',before,after:[flags(sibling),flags(ruby)]});
}
console.log(JSON.stringify({kind:'constructed unchanged-ending controls',passed:3,total:3,rows},null,2));
