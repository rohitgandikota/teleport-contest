// API.md:895-904. Public imported commands plus explicitly constructed
// native achievement calls. Constructed awards are not C gameplay evidence.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { record_achievement, remove_achievement, ACH_SOKO } from '../js/insight.js';
import { ONAMES } from '../js/objects_data.js';
import { LL_ACHIEVE, LL_SPOILER } from '../js/const.js';
const read = name => JSON.parse(readFileSync(new URL('../phase2/example/' + name + '.livesnap.json', import.meta.url)));
const provided = { base: read('base'), quendor: read('quendor') };
const wireEntry = provided.quendor.game.parts.global.history.gameLog.find(e => e.text === 'entered Quendor');
const wireLevel = provided.quendor.game.parts.global.history.gameLog.find(e => e.text === 'entered level 9, Quendor');
if (!wireEntry || !wireLevel) throw new Error('independent supplied Quendor log entries absent');
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const text = o => o.screen.cells.map(r => r.map(c => c.ch).join('')).join('\n');
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const specs = [
    { name: 'provided-quendor', source: 'quendor' },
    { name: 'constructed-quendor-awards', source: 'quendor', awards: true },
    { name: 'constructed-leading-The', source: 'quendor', title: 'The Quendor' },
    { name: 'provided-native', source: 'base', unchanged: true },
    { name: 'constructed-native-awards', source: 'base', awards: true, unchanged: true },
];
const checks = [], cases = [];
let row;
function check(name, actual, expected) {
    const pass = equal(actual, expected);
    checks.push({ case: row.name, name, pass, ...(pass ? {} : { actual, expected }) });
}
for (const spec of specs) {
    const record = structuredClone(provided[spec.source]);
    if (spec.title) {
        const files = record.config.jsModules[0].files;
        if (files['index.mjs'].split("displayName: 'Quendor'").length !== 2)
            throw new Error('expected one branch displayName declaration');
        files['index.mjs'] = files['index.mjs'].replace("displayName: 'Quendor'", `displayName: '${spec.title}'`);
    }
    row = { name: spec.name, constructed: !!(spec.awards || spec.title),
        unchangedControl: !!spec.unchanged, keys: '', quitAnswers: [], observations: 0 };
    cases.push(row);
    const originalHash = hash(record), stream = createHash('sha256');
    let session, current;
    const consume = o => { current = o; row.observations++; stream.update(JSON.stringify(o)); return o; };
    async function type(keys) {
        const observations = [];
        for (const key of keys) {
            row.keys += key;
            observations.push(consume(await session.step(key)));
            if (current.phase === 'terminal') break;
        }
        return observations;
    }
    function sentence(observations, wanted) {
        return observations.some(o => text(o).split('\n').some(line => line.includes(wanted)));
    }
    try {
        const started = await importLivesnap(record); session = started.session; consume(started.observation);
        check('imported command boundary', current.phase, 'command');
        const title = spec.title ?? (spec.source === 'quendor' ? 'Quendor' : 'Sokoban');
        const entered = spec.source === 'quendor' || !!spec.awards;
        const rng = contexts(), turn = current.turn;
        const priorKeys = (record.game.parts.global.hero.achievements ?? []).map(a => a.achievement);
        const expectedKeys = [...priorKeys];
        if (spec.awards) {
            // Constructed direct owner calls, not a claimed live prize pickup.
            remove_achievement(ACH_SOKO);
            const start = game.gamelog.length;
            record_achievement(ACH_SOKO);
            const actual = game.gamelog.at(-1);
            check('entry event flags/turn/name', actual,
                { flags: LL_ACHIEVE, turn: game.moves, text: `entered ${title}` });
            if (spec.source === 'quendor')
                check('entry event text matches supplied wire oracle', actual.text, wireEntry.text);
            record_achievement(ACH_SOKO);
            check('entry event not duplicated', game.gamelog.length, start + 1);
            game.context.achieveo.soko_prize_otyp = ONAMES.BAG_OF_HOLDING;
            record_achievement(11); // include/you.h ACH_SOKO_PRIZE
            check('Sokoban prize event', game.gamelog.at(-1), {
                flags: LL_ACHIEVE | LL_SPOILER, turn: game.moves,
                // API.md:1728-1730 puts a replacement prize before its branch.
                text: spec.source === 'quendor' ? `acquired the bag of holding of ${title}`
                    : `acquired the ${title} bag of holding` });
            game.context.achieveo.mines_prize_otyp = ONAMES.LUCKSTONE;
            record_achievement(10); // unchanged Mines prize control
            check('Mines prize event unchanged', game.gamelog.at(-1), {
                flags: LL_ACHIEVE | LL_SPOILER, turn: game.moves,
                text: "acquired the Mines' End luckstone" });
            // Re-recording entry moves it after the preexisting rank records.
            const i = expectedKeys.indexOf('entered Sokoban');
            if (i >= 0) expectedKeys.splice(i, 1);
            expectedKeys.push('entered Sokoban', 'acquired the Sokoban prize', "acquired the Mines' End prize");
            row.constructedEvents = structuredClone(game.gamelog.slice(start));
        }
        const attributes = await type('\x18\r');
        const location = spec.source === 'quendor'
            ? `You are in ${spec.title ? 'the Quendor' : 'Quendor'}, on level 9.`
            : 'You are in the Dungeons of Doom, on level 1.';
        check('background current branch sentence', sentence(attributes, location), true);
        const conduct = await type('#conduct\r \x1b');
        check('current entry achievement sentence', sentence(conduct, `You have entered ${title}.`), entered);
        check('current prize achievement sentence', sentence(conduct, `You have completed ${title}.`), !!spec.awards);
        check('command menus return to command', current.phase, 'command');
        check('command menus do not advance a turn', current.turn, turn);
        check('owners preserve every RNG context', contexts(), rng);
        check('menu observations emit no RNG', [...attributes, ...conduct].flatMap(o => o.rng), []);
        check('native dungeon identity remains Sokoban', game.dungeons[game.sokoban_dnum].dname, 'Sokoban');
        const saved = await session.exportLivesnap();
        check('native achievement wire keys unchanged', (saved.game.parts.global.hero.achievements ?? []).map(a => a.achievement), expectedKeys);
        if (!spec.awards && spec.source === 'quendor')
            check('original saved log not relabeled', saved.game.parts.global.history.gameLog.find(e => e.text === wireEntry.text), wireEntry);
        const ended = await type('#quit\ry');
        for (let n = 0; n < 24 && current.phase !== 'terminal'; n++) {
            const visible = text(current);
            const key = visible.includes('--More--') ? ' '
                : visible.includes('Dump core?') ? 'n'
                : visible.includes('Do you want')
                    ? (/your conduct|your attributes/.test(visible) ? 'y' : 'n') : ' ';
            row.quitAnswers.push({ key, top: visible.split('\n').slice(0, 2).map(s => s.trimEnd()) });
            ended.push(...await type(key));
        }
        check('actual quit reaches terminal', current.phase, 'terminal');
        check('past background sentence', sentence(ended, location.replace('You are', 'You were')), true);
        check('past entry achievement sentence', sentence(ended, `You entered ${title}.`), entered);
        check('past prize achievement sentence', sentence(ended, `You completed ${title}.`), !!spec.awards);
        check('input record was not mutated', hash(record), originalHash);
    } catch (e) {
        checks.push({ case: row.name, name: 'execution/qualification', pass: false, error: e.stack });
    } finally {
        row.traceSHA256 = stream.digest('hex');
        try { await session?.close(); }
        catch (e) { checks.push({ case: row.name, name: 'close', pass: false, error: e.stack }); }
    }
}
const report = { evidence: 'public imported commands; named/prize variations explicitly constructed, not C references',
    checks: checks.length, passed: checks.filter(c => c.pass).length, results: checks, cases };
console.log(JSON.stringify(report, (_, v) => typeof v === 'bigint' ? String(v) : v, 2));
if (report.passed !== report.checks) process.exitCode = 1;
