// Documented extension, real keyboard travel and quit. Not a Quendor/C recording.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { OBJ_FLOOR, OBJ_MIGRATING, MIGR_RANDOM, In_endgame } from '../js/const.js';
import { ONAMES } from '../js/objects_data.js';
import { getRngLog } from '../js/rng.js';

const input = JSON.parse(fs.readFileSync(new URL('stash-ending-inputs.json', import.meta.url)));
const files = {
    'index.mjs': fs.readFileSync(new URL('stash-portability-module.mjs', import.meta.url), 'utf8'),
    'module.json': JSON.stringify({ id:'stash', version:1, name:'Stash fixture',
        description:'Documented stash ownership controls', defaultEnabled:true,
        entry:'index.mjs', replaces:'sokoban' }),
};
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = observation => observation.screen.cells.map(row => row.map(c => c.ch).join('')).join('\n');
const flags = obj => [obj.known, obj.bknown, obj.dknown, obj.rknown, obj.cknown, obj.lknown];
const gold = list => list.reduce((sum, obj) => sum
    + (obj.otyp === ONAMES.GOLD_PIECE ? obj.quan : 0) + gold(obj.cobj || []), 0);
const rows = [];

for (const item of input.cases) {
    const row = { name:item.name, checks:[], prefixHashes:[], endingHashes:[], keys:'' };
    let session, observation, box;
    const check = (name, action) => {
        try { action(); row.checks.push({ name, pass:true }); }
        catch (error) { row.checks.push({ name, pass:false, error:error.message }); }
    };
    const screens = [];
    const key = async (ch, prefix = false) => {
        observation = await session.step(ch);
        row.keys += ch;
        (prefix ? row.prefixHashes : row.endingHashes).push(hash(observation));
        if (!prefix) screens.push(text(observation));
    };
    try {
        ({ session, observation } = await createSession({ ...item.config,
            jsModules:[{ id:'stash', entry:'index.mjs', files }] }));
        row.prefixHashes.push(hash(observation));
        const state = () => game.extensionHost.apis.get('stash').state;
        // The shared entry prefix is unchanged from the qualified retention route.
        const entry = input.cases[0].prefix;
        assert.ok(item.prefix.startsWith(entry));
        for (const ch of entry) await key(ch, true);
        const oid = state().get('stash_oid'), address = { ...game.u.uz };
        box = game.level.objects.find(obj => obj.o_id === oid);
        check('actual entry builds the floor stash once', () => {
            assert.equal(observation.phase, 'command');
            assert.equal(state().get('builds'), 1);
            assert.ok(Number.isSafeInteger(oid) && oid > 0);
            assert.equal(box?.where, OBJ_FLOOR);
            assert.equal(gold(box?.cobj || []), 731);
        });
        if (!row.checks.at(-1).pass) throw Error('unqualified entry');
        for (const ch of item.prefix.slice(entry.length)) await key(ch, true);
        if (item.name === 'inactive')
            box = game.saved_levels.get(`${address.dnum}:${address.dlevel}`)?.level.objects.find(obj => obj.o_id === oid);
        else if (item.name === 'migrating')
            box = game.migrating_objs.find(obj => obj.o_id === oid);
        else box = game.level.objects.find(obj => obj.o_id === oid);
        check('pre-ending actual native owner and contents qualify', () => {
            assert.equal(observation.phase, 'command');
            assert.equal(state().get('builds'), 1);
            assert.equal(row.keys, item.prefix);
            assert.ok(box);
            assert.equal(gold(box.cobj || []), 731);
            if (item.name === 'current') {
                assert.deepEqual(game.u.uz, address);
                assert.equal(box.where, OBJ_FLOOR);
            } else if (item.name === 'inactive') {
                assert.notDeepEqual(game.u.uz, address);
                assert.equal(game.saved_levels.get(`${address.dnum}:${address.dlevel}`).kind, 'native level');
                assert.equal(box.where, OBJ_FLOOR);
            } else {
                assert.ok(In_endgame(game.u.uz));
                assert.deepEqual([box.where, box.owornmask, box.ox, box.oy,
                    box.omigr_from_dnum, box.omigr_from_dlevel],
                    [OBJ_MIGRATING, MIGR_RANDOM, address.dnum, address.dlevel, address.dnum, address.dlevel]);
            }
        });
        if (!row.checks.at(-1).pass) throw Error('unqualified pre-ending owner');
        const beforeRng = [...getRngLog()], beforeMoves = game.moves;
        const inventoryGold = gold(game.invent || []);
        row.pre = { oid, address, where:box.where, inventoryGold, stashGold:gold(box.cobj),
            flags:flags(box), childFlags:box.cobj.map(flags), moves:beforeMoves,
            rngSHA256:hash(beforeRng), rngCalls:beforeRng.length };
        for (const ch of item.quit) await key(ch);
        check('fixed quit path answers the wizard and possessions prompts', () => {
            assert.ok(screens.some(s => s.includes('Really quit')));
            assert.ok(screens.some(s => s.includes('Dump core?')));
            assert.ok(screens.some(s => s.includes('Do you want your possessions identified')));
        });
        let acknowledgements = 0;
        while (observation.phase !== 'terminal' && acknowledgements < item.maxAcknowledgements) {
            await key(input.acknowledgement);
            acknowledgements++;
        }
        check('terminal completion within fixed acknowledgement budget', () => {
            assert.equal(observation.phase, 'terminal');
            assert.equal(row.keys, item.prefix + item.quit + input.acknowledgement.repeat(acknowledgements));
        });
        check('stash gold feeds native ending money', () => assert.equal(game.done_money, inventoryGold + 731));
        check('stash and contents identified before disclosure', () => {
            for (const obj of [box, ...box.cobj]) assert.ok(obj.known && obj.bknown && obj.dknown && obj.rknown);
            assert.ok(box.cknown && box.lknown);
        });
        check('contents displayed separately after inventory', () => {
            assert.ok(screens.some(s => s.includes('Contents of the large box')));
            assert.ok(screens.some(s => s.includes('731 gold pieces')));
        });
        check('nonquantum ending adds no RNG or turns', () => {
            assert.deepEqual(getRngLog(), beforeRng);
            assert.equal(game.moves, beforeMoves);
        });
        row.post = { phase:observation.phase, acknowledgements, money:game.done_money,
            score:game.u.urexp, flags:flags(box), childFlags:box.cobj.map(flags),
            moves:game.moves, rngSHA256:hash(getRngLog()), rngCalls:getRngLog().length,
            relevantRows:[...new Set(screens.flatMap(s => s.split('\n'))
                .filter(s => /Really quit|Dump core|possessions identified|Contents of|731 gold|You quit/.test(s)))] };
    } catch (error) {
        row.checks.push({ name:'case exception', pass:false, error:error.message, stack:error.stack });
    } finally { await session?.close(); }
    row.passed = row.checks.filter(check => check.pass).length;
    row.total = row.checks.length;
    rows.push(row);
}
console.log(JSON.stringify({ kind:'public extension API with keyboard traversal and ending; no native C oracle',
    passed:rows.reduce((n, row) => n + row.passed, 0), total:rows.reduce((n, row) => n + row.total, 0), rows }, null, 2));
if (rows.some(row => row.passed !== row.total)) process.exitCode = 1;
