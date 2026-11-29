import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const hash = value => createHash('sha256').update(value).digest('hex');
const mod = name => import(pathToFileURL(resolve(root, 'js', name)));
const { runSegment } = await mod('jsmain.js');
const state = await mod('gstate.js');
const rng = await mod('rng.js');
const { GameMap } = await mod('game.js');
const { add_room } = await mod('mklev.js');
const { create_des_coder } = await mod('sp_lev.js');
const { level_difficulty } = await mod('dungeon.js');
const { THEMEROOM, STRAT_WAITFORU } = await mod('const.js');
const { ONAMES } = await mod('objects_data.js');
const { PMNAMES } = await mod('monst_data.js');
const fills = await mod('themerms.js');
const data = await mod('themerms_data.js');
const checks = [];
const check = (name, value) => checks.push({ name, passed: !!value });
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const rows = [];
const fixtures = [
    { seed: 1, depth: 8, fill: 'Meat' },
    { seed: 1, depth: 9, fill: 'Meat' },
    { seed: 2, depth: 9, fill: 'Meat' },
    { seed: 3, depth: 20, fill: 'Meat' },
    { seed: 2, depth: 9, fill: 'Ice room' },
    { seed: 2, depth: 9, fill: 'Statuary' },
];
check('sixteenth default-frequency Meat metadata', same(data.themeroom_fills.at(-1),
    {index:16,name:'Meat',frequency:1,mindiff:null,maxdiff:null}));
check('sixteen metadata/dispatch entries', data.themeroom_fills.length === 16
    && Object.keys(fills.themeroom_fill_contents).length === 16);

for (const fixture of fixtures) {
    const row = { ...fixture, checks: [], error: null };
    const start = checks.length;
    try {
        const fn = fills.themeroom_fill_contents[fixture.fill];
        check(`${fixture.fill}/${fixture.seed}/${fixture.depth} exists`, typeof fn === 'function');
        if (typeof fn !== 'function') { rows.push(row); continue; }
        await runSegment({ seed:1, datetime:'20000110090000', moves:'',
            nethackrc:'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!legacy,!tutorial\n' });
        const g = state.game;
        // Constructed source fixture. It is not an ordinary level producer.
        g.level = new GameMap();
        g.fmon = null;
        g.u.uz = { dnum:0, dlevel:fixture.depth };
        g.in_mklev = true;
        g.coder = null;
        add_room(10,5,30,15,true,THEMEROOM,false);
        create_des_coder();
        const room = g.level.rooms[0];
        g.coder.croom = room;
        rng.initRng(fixture.seed);
        rng.enableRngLog();
        globalThis.__rng_trace_sites = true;
        check('exact constructed difficulty', level_difficulty() === fixture.depth);
        await fn({ _mkroom:room, lit:true, region:{x1:10,y1:5,x2:30,y2:15} });
        const trace = rng.getRngLog();
        delete globalThis.__rng_trace_sites;
        const objects = g.level.objects.map(o => ({
            type:o.otyp, quantity:o.quan, x:o.ox,y:o.oy,
            blessed:o.blessed,cursed:o.cursed,weight:o.owt,
        }));
        const monsters = g.level.monsters.map(m => ({
            type:m.mnum,x:m.mx,y:m.my,hp:m.mhp,maxhp:m.mhpmax,strategy:m.mstrategy,
        }));
        const physical = { objects, monsters,
            terrain:g.level.locations.map(col=>col.map(c=>c.typ)) };
        row.physicalSHA256 = hash(JSON.stringify(physical));
        row.rngSHA256 = hash(JSON.stringify(trace));
        row.calls = trace.length;
        row.objects = objects;
        row.monsters = monsters;
        if (fixture.fill === 'Meat') {
            const luaDraws = trace.filter(t=>t.includes('@') && t.includes('js/nhlua.js:')
                && t.startsWith('rn2(5)='));
            const values = luaDraws.map(t=>Number(/^rn2\(5\)=(\d+)/.exec(t)[1])+1);
            row.dice = values.slice(0,5);
            row.indices = values.slice(5);
            check('five initial dice precede all object work', trace.slice(0,5)
                .every(t=>t.startsWith('rn2(5)=') && t.includes('js/nhlua.js:')));
            let remainder = row.dice.reduce((a,b)=>a+b,0);
            check('loop starts with five dice', row.dice.length === 5 && remainder >= 5 && remainder <= 25);
            for (const index of row.indices) {
                check('one-based index while budget positive', remainder > 0 && index >=1 && index <=5);
                remainder -= index;
            }
            check('stop exactly after budget exhausted', remainder <= 0 && row.indices.length > 0);
            const ids = [ONAMES.MEATBALL, ONAMES.MEATBALL, ONAMES.MEAT_RING,
                ONAMES.MEAT_STICK, ONAMES.ENORMOUS_MEATBALL];
            check('all floor objects are source meat types', objects.length > 0
                && objects.every(o=>ids.includes(o.type)));
            for (const id of new Set(ids)) {
                const needed = row.indices.filter(i=>ids[i-1]===id).length;
                check('objects cover each selected type', objects.filter(o=>o.type===id)
                    .reduce((n,o)=>n+o.quantity,0) >= needed);
            }
            const chances = trace.filter(t=>t.startsWith('rn2(100)=') && t.includes('js/nhlua.js:'));
            row.chances = chances.map(t=>Number(/^rn2\(100\)=(\d+)/.exec(t)[1]));
            check('difficulty short-circuits golem chance', chances.length === (fixture.depth>8 ? 1 : 0));
            const expected = fixture.depth>8 && row.chances[0]<75 ? 1 : 0;
            check('golem created only when chance passes', monsters.length === expected);
            check('real flesh golem waits', monsters.every(m=>m.type===PMNAMES.PM_FLESH_GOLEM
                && (m.strategy & STRAT_WAITFORU)!==0));
        }
    } catch (error) { row.error = String(error.stack || error); check('fixture completed', false); }
    finally { delete globalThis.__rng_trace_sites; row.checks = checks.slice(start); }
    rows.push(row);
}
const failures = checks.filter(check => !check.passed);
console.log(JSON.stringify({ scope: 'Constructed source controls; native coverage is checked separately.',
    passed: failures.length === 0, checks: checks.length, failures,
    errors: rows.filter(row => row.error).map(row => row.error.split('\n')[0]),
    fixtures: rows.map(({ seed, depth, fill, calls, physicalSHA256, rngSHA256 }) =>
        ({ seed, depth, fill, calls, physicalSHA256, rngSHA256 })) }, null, 2));
if (failures.length) process.exitCode = 1;
