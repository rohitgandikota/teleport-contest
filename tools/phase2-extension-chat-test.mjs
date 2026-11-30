// Public commands after unchanged Quendor import or declared test-module setup.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';

const record = JSON.parse(readFileSync(new URL('../phase2/example/quendor.livesnap.json', import.meta.url)));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const text = o => o.screen.cells.map(row => row.map(cell => cell.ch).join('')).join('\n');
const contexts = () => structuredClone([game.coreCtx, game.dispCtx, game.luaCtx]);
const results = [], details = [];
async function check(name, body) {
    try { await body(); results.push({ name, pass: true }); }
    catch (error) { results.push({ name, pass: false, error: error.stack }); }
}
async function keys(session, input) {
    const out = [];
    for (const key of input) out.push(await session.step(key));
    return out;
}
function streams(rows) {
    return { whole: digest(rows), screens: digest(rows.map(o => o.screen)),
        cursors: digest(rows.map(o => o.screen.cursor)), rng: digest(rows.map(o => o.rng)),
        frames: digest(rows.map(o => o.animationFrames)) };
}
for (const [name, direction, phrase, cost] of [
    // mirror.mjs:135,452-595: this time-spending chat triggers a 20-turn hurl.
    ['Guardian dialogue', 'j', 'The stone Guardian maintains a stony silence.', 20],
    ['empty north control', 'k', null, 0],
    ['vertical control', '>', "They won't hear you down there.", 0],
    ['self control', '.', 'Talking to yourself is a bad habit for a dungeoneer.', 0],
]) await check(`Quendor ${name}`, async () => {
    const beforeInput = digest(record), { session, observation } = await importLivesnap(record);
    try {
        assert.equal(observation.phase, 'command');
        const api = game.extensionHost.apis.get('quendor');
        assert.equal(await api.teleport(64, 5), true);
        assert.deepEqual([game.u.ux, game.u.uy], [64, 5]);
        const target = api.monster.current(40);
        assert.equal(target.type, 'quendor:stone_guardian');
        assert.deepEqual([target.x, target.y], [64, 6]);
        const mon = game.level.monsters.find(m => m.m_id === 40);
        assert.ok(mon.mcanmove && !mon.msleeping && !mon.mfrozen && !mon.mundetected);
        const turn = game.moves, rng = contexts();
        const out = await keys(session, '#chat\r' + direction);
        let moreKeys = '';
        for (let n = 0; out.at(-1).phase === 'prompt' && n < 8
            && text(out.at(-1)).includes('--More--'); n++) {
            out.push(await session.step(' ')); moreKeys += ' ';
        }
        const row = { name, input: '#chat\r' + direction + moreKeys, ...streams(out),
            turns: game.moves - turn, phase: out.at(-1).phase,
            phraseSeen: phrase === null ? null : out.some(o => text(o).includes(phrase)),
            state: out.at(-1).phase === 'command' ? digest((await session.exportLivesnap()).game.parts) : null };
        details.push(row);
        assert.equal(row.phase, 'command');
        if (phrase !== null) assert.equal(row.phraseSeen, true);
        assert.equal(row.turns, cost);
        if (name === 'Guardian dialogue') {
            assert.deepEqual([game.u.ux, game.u.uy], [44, 5]);
            assert.equal(game.multi, 0);
            assert.equal(api.state.get('guardian_flight'), true);
            assert.ok(out.some(o => text(o).includes('A stone Guardian seizes you and hurls you back!')));
        }
        if (!cost) assert.deepEqual(contexts(), rng);
    } finally { await session.close(); assert.equal(digest(record), beforeInput); }
});

function moduleFor(mode) {
    const install = `
      api.on('cmd_before', async command => {
        if (command.commandName !== 'look' || api.state.get('ready')) return;
        const h = api.hero();
        await api.des.terrain(h.x+1,h.y,'.');
        const m = await api.des.monster({id:'blue jelly',x:h.x+1,y:h.y,
            peaceful:true,asleep:${mode === 'sleep'}});
        api.state.set('mid',m.mid);api.state.set('ready',true);
        return false;
      });
      const record=(label,who)=>{const log=api.state.get('chat')||[];
        log.push({label,mid:who.mid,type:who.type,called:who.called});api.state.set('chat',log);};
      api.on('chat',who=>{record('first',who);who.called='not shared';return false;});
      api.on('chat',async who=>{record('second',who);
        if (${mode === 'handle'}) {
          api.state.set('answer',await api.yn('Finish the chat?'));
          await api.pline('The listener finishes.');return true;
        }
        return false;
      });
      api.on('chat',who=>{record('third',who);});`;
    return { id: 'chatprobe', entry: 'index.mjs', files: {
        'module.json': JSON.stringify({ id: 'chatprobe', version: 1, name: 'Chat probe',
            description: 'Native chat admission controls', entry: 'index.mjs', defaultEnabled: true }),
        'index.mjs': `export function install(api){${install}}`,
    } };
}
for (const mode of ['handle', 'fallthrough', 'sleep']) await check(`native target ${mode}`, async () => {
    const config = { seed: 42, datetime: '20000110090000', tzOffset: 0,
        jsModules: [moduleFor(mode)], nethackrc: 'OPTIONS=name:Chat,role:Wizard,race:human,gender:male,align:neutral,playmode:debug\nOPTIONS=!autopickup,!legacy,!tutorial,!tips,!bones,pettype:none\n' };
    const original = digest(config);
    const started = await createSession(config), session = started.session;
    let observation = started.observation;
    try {
        for (let i = 0; observation.phase !== 'command' && i < 8; i++) observation = await session.step(' ');
        assert.equal(observation.phase, 'command');
        await session.step(':');
        const state = game.extensionHost.states.get('chatprobe').api;
        assert.equal(state.get('ready'), true);
        const mon = game.level.monsters.find(m => m.m_id === state.get('mid'));
        assert.ok(mon); assert.deepEqual([mon.mx, mon.my], [game.u.ux + 1, game.u.uy]);
        assert.equal(!!mon.msleeping, mode === 'sleep');
        const turn = game.moves, rng = contexts();
        const out = await keys(session, '#chat\rl');
        if (mode === 'handle') {
            assert.ok(text(out.at(-1)).includes('Finish the chat?'));
            assert.equal(game.moves, turn, 'await the answer before spending the turn');
            out.push(await session.step('y'));
            assert.equal(state.get('answer'), 'y');
            assert.ok(out.some(o => text(o).includes('The listener finishes.')));
        }
        const log = state.get('chat') ?? [];
        const want = mode === 'sleep' ? [] : mode === 'handle' ? ['first', 'second'] : ['first', 'second', 'third'];
        assert.deepEqual(log.map(e => e.label), want);
        for (const item of log) {
            assert.equal(item.mid, mon.m_id); assert.equal(item.type, 'blue jelly');
            assert.equal(item.called, null, 'each listener receives a separate payload');
        }
        assert.equal(game.moves - turn, mode === 'handle' ? 1 : 0);
        assert.equal(out.at(-1).phase, 'command');
        if (mode !== 'handle') assert.deepEqual(contexts(), rng);
        if (mode === 'sleep') assert.ok(out.some(o => text(o).includes('seems not to notice you')));
        details.push({ name: mode, ...streams(out), log, turns: game.moves - turn,
            state: digest((await session.exportLivesnap()).game.parts) });
    } finally { await session.close(); assert.equal(digest(config), original); }
});
console.log(JSON.stringify({ passed: results.filter(r => r.pass).length, total: results.length, results, details }, null, 2));
if (results.some(r => !r.pass)) process.exitCode = 1;
