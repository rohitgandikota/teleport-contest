import assert from 'node:assert/strict';
import { createSession, importLivesnap } from '../phase2-adapter.mjs';
import { InMemoryStorage } from '../js/storage.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';

const config = { seed: 1, datetime: '20000110090000', tzOffset: 0,
    nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,'
        + 'align:neutral,!legacy,!tutorial,disclose:none\n' };
const storage = new InMemoryStorage();
const { session, observation } = await createSession(config, { storage });
assert.equal(observation.phase, 'command');
assert.equal(typeof session.exportLivesnap, 'function');
const before = structuredClone([game.coreCtx, game.dispCtx]);
const calls = getRngLog().length;
const record = await session.exportLivesnap();
assert.equal(record.format, 'mazes-phase2-session-3');
assert.equal(record.game.parts.global.identity.gameId, game.gameId);
assert.equal(record.game.manifest.checkpoint.moves, String(game.moves));
await assert.rejects(importLivesnap({}, config, { storage }), /Livesnap/);
await assert.rejects(importLivesnap(record, config, { storage }), /Close the active session/);
assert.deepEqual([game.coreCtx, game.dispCtx], before);
assert.equal(getRngLog().length, calls);
assert.deepEqual(game.nhDisplay.grid.map(r => r.map(c => c.ch)),
    observation.screen.cells.map(r => r.map(c => c.ch)));
assert.equal((await session.step('S')).phase, 'prompt');
await assert.rejects(session.exportLivesnap(), /waiting command boundary/);
const terminal = await session.step('y');
assert.equal(terminal.phase, 'terminal', 'traditional save exits through the public driver');
assert.ok(storage.length > 0, 'traditional save uses the supplied persistent store');
await assert.rejects(session.step('.'), /not accepting input/);
await assert.rejects(session.exportLivesnap(), /waiting command boundary/);
await session.close();

// A saved game resumes directly at its command prompt on the next launch.
const reopened = await createSession(config, { storage });
assert.equal(reopened.observation.phase, 'command');
assert.equal(reopened.observation.turn, terminal.turn);
assert.equal(storage.getItem('save:Porter'), null, 'restore consumes the saved file');
assert.equal((await reopened.session.step('.')).phase, 'command');
await reopened.session.close();
const fresh = await createSession(config, { storage: new InMemoryStorage() });
assert.deepEqual(fresh.observation, observation, 'close clears the active public session');
await fresh.session.close();
console.log(JSON.stringify({ passed: true, traditionalSaveRestore: true,
    sequentialLaunch: true, exportDoesNotAdvanceRng: true,
    scope: 'Public export and base adapter; fresh import and undo remain incomplete.' }, null, 2));
