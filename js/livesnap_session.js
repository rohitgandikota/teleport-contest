// Assemble a portable record from the installed native owners at a command
// boundary. No previous record, input replay or gameplay producer is used.
import schema from '../phase2/state/livesnap.schema.json' with { type: 'json' };
import registry from '../phase2/state/nethack-5.0.0.json' with { type: 'json' };
import { game } from './gstate.js';
import { encodeLivesnap } from './livesnap.js';
import { captureGameplayState } from './livesnap_gameplay.js';
import { captureHistoryState } from './livesnap_history.js';
import { captureTutorialState } from './livesnap_tutorial.js';
import { capturePresentation } from './livesnap_presentation.js';
import { capture_bubble_state } from './mkmaze.js';
import { levelWallSet } from './livesnap_glyph.js';
import { enabledModuleRecords } from './extensions.js';

const ruleset = { name: 'NetHack', version: '5.0.0', variant: 'upstream' };
const moduleKey = 'ai.mazesofmenace.phase2.modules.v1';
const part = (partId, kind) => ({ partId, format: `nethack-livesnap-${kind}-1` });

function captureModules(tables) {
    const choices = (game.extensionChoices || []).filter(c => c.enabled);
    if (!choices.length) return {};
    const host = game.extensionHost;
    const types = (kind, values) => values.map(t => ({ key: t.key, like: tables.key(kind, t.like) }));
    return { [moduleKey]: {
        modules: host.registry.modules.map(({ id, namespace, version }) => ({ id, namespace, version })),
        objectTypes: types('object', host.types.objects),
        monsterTypes: types('monster', host.types.monsters),
        artifactTypes: host.types.artifacts.map(t => ({ key: t.key })),
        moduleState: Object.fromEntries([...host.states].map(([id, state]) => [id, state.snapshot()])),
    } };
}

export function captureSessionRecord(launch, inputSequence, generation) {
    const captured = captureGameplayState(game, registry, capture_bubble_state(), game.gmst?.invent || []);
    const global = { ...part('global', 'global'), schemaVersion: 1, ruleset,
        ...captured.global, history: captureHistoryState(registry),
        tutorial: captureTutorialState(game, captured.tables, captured.entities),
        extensions: captureModules(captured.tables) };
    const levels = new Map([...captured.levels].map(([id, level]) => [id, {
        ...part(id, 'level'), schemaVersion: 1, ruleset, ...level,
    }]));
    const requirements = [...new Set([Object.keys(global.extensions),
        ...[...levels.values()].map(level => Object.keys(level.extensions))].flat())].sort();
    const manifest = { format: 'nethack-livesnap-manifest-1', schemaVersion: 1,
        profile: 'continuous', ruleset, gameId: game.gameId, generation: String(generation),
        checkpoint: { kind: 'top-level-command-boundary', moves: global.time.moves,
            inputSequence: String(inputSequence), turnSequence: global.time.turnSequence },
        currentLevel: captured.current, global: part('global', 'global'),
        levels: [...levels].map(([id, level]) => ({ levelId: id, part: part(id, 'level'), roomOrder: level.roomOrder })),
        presentation: part('presentation', 'presentation'), requirements, extensions: {} };
    const config = { seed: launch.seed, datetime: launch.datetime,
        tzOffset: launch.tzOffset ?? 0, nethackrc: launch.nethackrc };
    for (const key of ['unix_username', 'configfile_path'])
        if (Object.hasOwn(launch, key)) config[key] = launch[key];
    const modules = enabledModuleRecords(game.extensionChoices || []);
    if (modules.length) config.jsModules = modules;
    const state = { config, settings: { historyEnabled: game.iflags.undo ?? true },
        manifest, global, levels,
        presentation: capturePresentation(game, captured.tables, levelWallSet(game, game.u.uz)) };
    return JSON.parse(encodeLivesnap(state, { schema, registry }));
}
