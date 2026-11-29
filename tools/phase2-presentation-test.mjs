import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodeLivesnap } from '../js/livesnap.js';
import { nativeTables, nativeLevel, nativeText } from '../js/livesnap_native.js';
import { projectPresentation, capturePresentation, installPresentationOptions, installPresentationWindow } from '../js/livesnap_presentation.js';
import { projectLevelOwners } from '../js/livesnap_level_owners.js';
import { projectDungeonState } from '../js/livesnap_dungeon.js';
import { createEngineSession, captureScreen } from '../js/phase2_session.js';
import { game } from '../js/gstate.js';
import { getRngLog } from '../js/rng.js';
import { gamestate_encode } from '../js/save.js';
import { objects } from '../js/objects_data.js';
import { mons } from '../js/monst_data.js';
import { prepareModules, parseMods, createModuleState, createModuleHooks } from '../js/extensions.js';
import { loadModules } from '../js/extension-loader.js';
import { createExtensionRegistry, registerExtensionModule } from '../js/extension-declarations.js';
import { buildExtensionTypes } from '../js/extension-types.js';
import { gs_showsyms, gs_symset, go_ov_primary_syms, go_ov_rogue_syms, load_symset, project_symbol_set } from '../js/symbols.js';
import { gs_sym_customizations, canonical_glyph_number } from '../js/glyphs.js';
import { capture_message_history, install_message_history } from '../js/tty/topl.js';
import { capture_status_hilites, install_status_time_shown } from '../js/botl.js';
import { get_menu_coloring } from '../js/windows.js';
import { do_screen_description } from '../js/pager.js';
import { glyphmap, show_glyph_image, stored_glyph_image, paint_saved_glyphs } from '../js/display.js';
import { projectRememberedGlyph } from '../js/livesnap_glyph.js';
import { Hallucination } from '../js/youprop.js';
import { BL_TIME, NH_BASIC_COLOR, GLYPH_SWALLOW_OFF, TOPLINE_EMPTY } from '../js/const.js';
import { NO_COLOR, ATR_INVERSE as TERM_INVERSE } from '../js/terminal.js';

const root = new URL('../', import.meta.url);
const read = p => JSON.parse(readFileSync(new URL(p, root)));
const registry = read('phase2/state/nethack-5.0.0.json'), schema = read('phase2/state/livesnap.schema.json');
const inputText = readFileSync(new URL('./phase2/presentation-inputs.json', import.meta.url), 'utf8');
assert.equal(createHash('sha256').update(inputText).digest('hex'), '420612cf72d25988ec0eced90e0dea4a6d24ea957fff3cfa255ab56303895e62');
const inputs = JSON.parse(inputText), reports = [];
const sha = v => createHash('sha256').update(JSON.stringify(v, (_, n) => typeof n === 'bigint' ? { bigint: n.toString() } : n)).digest('hex');
const nativeHash = v => sha(gamestate_encode({ value: v }));
const contexts = () => nativeHash([game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()]);
const liveTables = () => nativeTables(registry, { objects: game.objects, mons: game.mons,
    dungeons: game.dungeons, dungeonKeys: game.dungeon_keys, extensionTypes: game.extensionTypes });
const liveSymbols = () => nativeHash([gs_showsyms, gs_symset, go_ov_primary_syms, go_ov_rogue_syms,
    gs_sym_customizations, game.sym_custom_overrides, game.blstats_thresholds, game.cond_hilites, game.iflags]);

async function external(name) {
    const wire = read(`phase2/example/${name}.livesnap.json`), state = decodeLivesnap(wire, { registry, schema });
    const nativeObjects = [...objects], nativeMonsters = [...mons]; let extensionTypes;
    if (wire.config.jsModules?.length) {
        const choices = prepareModules(wire.config.jsModules); parseMods(choices, choices.map(c => c.id).join(','));
        const declarations = createExtensionRegistry(), hooks = createModuleHooks(choices);
        const close = await loadModules(choices, (choice, namespace) => {
            const owned = createModuleState(choice.id, choice.version);
            registerExtensionModule(declarations, choice, namespace,
                { state: owned.api, on: (event, callback) => hooks.on(choice.id, event, callback) });
        });
        try { extensionTypes = buildExtensionTypes(declarations); } finally { close(); }
        for (const t of extensionTypes.objects) nativeObjects[t.index] = t.data;
        for (const t of extensionTypes.monsters) nativeMonsters[t.index] = t.data;
    }
    let tables = nativeTables(registry, { objects: nativeObjects, mons: nativeMonsters, extensionTypes });
    const { root: dungeon } = projectDungeonState(state, tables);
    tables = { ...tables, dungeons: dungeon.dungeons, dungeonKeys: dungeon.dungeon_keys };
    return { state, tables, dungeon, hero: { ux: state.global.hero.position[0], uy: state.global.hero.position[1],
        uz: nativeLevel(state.manifest.currentLevel, tables) } };
}
async function withGame(fn, config = inputs.config) {
    const { session, observation } = await createEngineSession(config);
    try { assert.equal(observation.phase, 'command'); await fn(session, observation); }
    finally { await session.close(); }
}

test('detached staging works before a game has started', async () => {
    assert.equal(game.level, undefined);
    const rng=contexts(), owners=liveSymbols();
    for(const name of ['base','quendor']) {
        const {state,tables,hero}=await external(name);
        const stage=projectPresentation(state.presentation,tables);
        assert.equal(contexts(),rng);assert.equal(liveSymbols(),owners);
        assert.ok(projectLevelOwners(state,tables,stage.symbols,hero).levels.size>0);
    }
    assert.equal(game.level,undefined);
    reports.push({group:'fresh-staging',examples:2,gameNotStarted:true,rngUnchanged:true});
});

test('both external records stage detached P/O/M/W/X and install real component owners without RNG', async () => {
    for (const name of ['base', 'quendor']) await withGame(async () => {
        const { state, tables, dungeon, hero } = await external(name);
        const before = contexts(), owners = liveSymbols(), record = structuredClone(state.presentation);
        const stage = projectPresentation(record, tables);
        assert.equal(contexts(), before); assert.equal(liveSymbols(), owners);
        for (const symbols of [stage.primarySymbols, stage.rogueSymbols])
            for (const field of ['P','O','M','W','X']) assert.ok(Array.isArray(symbols[field]));
        const world = projectLevelOwners(state, tables, stage.symbols, hero);
        assert.notEqual(stage.symbols.P, gs_showsyms.P);
        game.objects = tables.objects; game.mons = tables.mons; Object.assign(game, dungeon);
        game.level = world.levels.get(state.manifest.currentLevel); Object.assign(game.u, hero);
        game._toplines = record.messageWindow.stagedMessages[0] || '';
        const history = nativeHash(capture_message_history());
        installPresentationOptions(stage); installPresentationWindow(stage, tables, { paintStatus: false });
        assert.equal(contexts(), before); assert.equal(nativeHash(capture_message_history()), history);
        assert.deepEqual(capturePresentation(game, tables), record);
        assert.deepEqual(state.presentation, record);
        game.flags.color = !record.displayOptions.useColor;
        assert.equal(capturePresentation(game, tables).displayOptions.useColor, !record.displayOptions.useColor);
        reports.push({ group: 'external', name, drawn: record.drawnGlyphs?.length, detachedTables: true, rngUnchanged: true });
    });
});

test('canonical parsers, RGB and retained named overrides feed native consumers', async () => {
    await withGame(async () => {
        const tables = liveTables(), record = capturePresentation(game, tables), d = record.displayOptions;
        d.primarySymbolSet = 'DECgraphics'; d.rogueSymbolSet = 'IBMgraphics';
        d.primarySymbolOverrides = [{symbol:'S_sink',codePoint:90}];
        d.rogueSymbolOverrides = [{symbol:'S_sink',codePoint:89}];
        d.primaryCustomGlyphOverrides = [{symbolSet:'DECgraphics',glyph:'g_sink',color:'#123456'},
            {symbolSet:'Enhanced1',glyph:'g_sink',codePoint:0x2603,color:'black'}];
        d.statusHighlightRules = ['hitpoints/<50%/red&bold', 'condition/Blind/red&bold'];
        d.statusHighlightTurns = 5; d.statusConditionSort = 'ranking';
        d.menuColorRules = [{pattern:'apple',colorSpec:'red&bold'},{pattern:'apple',colorSpec:'green&underline'}];
        d.useMenuColor = true; d.menuObjectSymbols = 'headers and entries';
        const rng = contexts(), native = liveSymbols();
        const stage = projectPresentation(record, tables);
        assert.equal(liveSymbols(), native); assert.equal(contexts(), rng);
        installPresentationOptions(stage);
        const captured = capturePresentation(game, tables);
        assert.deepEqual(captured.displayOptions, d);
        assert.deepEqual(get_menu_coloring('an apple'), { color: 2, attr: 4 });
        assert.equal(game.iflags.menu_head_objsym, true); assert.equal(game.iflags.use_menu_glyphs, true);
        assert.equal(game.gc.condmenu_sortorder, 1);
        const g = canonical_glyph_number('g_sink');
        assert.equal(glyphmap()[g].customcolor, 0x123456);
        assert.equal(load_symset('Enhanced1', 0), 1);
        assert.equal(glyphmap()[g].customcolor, NH_BASIC_COLOR);
        assert.equal(glyphmap()[g].u.utf32ch, 0x2603);
        assert.equal(load_symset('DECgraphics', 0), 1);
        assert.equal(capturePresentation(game,tables).displayOptions.primarySymbolOverrides[0].codePoint, 90);
        assert.equal(contexts(), rng);
        reports.push({ group:'native-parsers', retainedNamedSets:2, menuLastMatch:true, rngUnchanged:true });
    });
});

test('warning aliases affect look-up but never rendered warning symbols', async () => {
    await withGame(async () => {
        const tables = liveTables(), record = capturePresentation(game,tables), { ux:x, uy:y } = game.u;
        const before = [...gs_showsyms.W];
        record.displayOptions.warningCodePoints = [65,66,67,68,69,70];
        installPresentationOptions(projectPresentation(record,tables));
        assert.deepEqual(gs_showsyms.W,before);
        const cell = projectRememberedGlyph({kind:'warning',level:2},tables,gs_showsyms);
        show_glyph_image(x,y,stored_glyph_image(cell)); paint_saved_glyphs();
        const aliased = do_screen_description({x,y},true,'2');
        game.warnsyms[2] = 50;
        const defaulted = do_screen_description({x,y},true,'2');
        assert.notDeepEqual(aliased,defaulted);
        assert.deepEqual(gs_showsyms.W,before);
        reports.push({group:'warning-alias',renderedUnchanged:true,lookupChanged:true});
    });
});

test('physical message window and acknowledgement preserve logical history and native time', async () => {
    await withGame(async () => {
        const tables=liveTables(), record=capturePresentation(game,tables);
        const history={...capture_message_history(),pendingMessage:{text:nativeText('logical café'),move:17}};
        install_message_history(history);
        const saved=nativeHash(capture_message_history()), rng=contexts(), moves=game.moves;
        record.messageWindow={currentMessages:['first visible\nsecond │ ·'],requiresAcknowledgement:true,stagedMessages:['ignored']};
        record.statusTimeShown=String(moves-1); game.flags.time=true;
        const stage=projectPresentation(record,tables);
        installPresentationOptions(stage); installPresentationWindow(stage,tables);
        const actual=capturePresentation(game,tables);
        // FIELDS: staged text repeats the authoritative pending message.
        // Presentation must not reinterpret the bytes installed into history.
        assert.deepEqual(actual.messageWindow,{...record.messageWindow,stagedMessages:[history.pendingMessage.text]});
        assert.equal(actual.statusTimeShown,record.statusTimeShown);
        assert.equal(game.blstats[game.now_or_before_idx||0][BL_TIME].a,moves-1);
        assert.equal(game.moves,moves); assert.equal(contexts(),rng);
        assert.equal(nativeHash(capture_message_history()),saved);
        record.messageWindow.currentMessages=[]; record.messageWindow.requiresAcknowledgement=false;
        installPresentationWindow(projectPresentation(record,tables),tables,{paintStatus:false});
        assert.equal(game._toplin,TOPLINE_EMPTY);
        assert.equal(capturePresentation(game,tables).messageWindow.currentMessages.length,0);
        assert.equal(nativeHash(capture_message_history()),saved);
        reports.push({group:'message-and-time',historyUnchanged:true,rngUnchanged:true});
    },{...inputs.config,nethackrc:inputs.config.nethackrc+'OPTIONS=time\n'});
});

test('saved swallowed glyph identities render without selecting a new monster', async () => {
    await withGame(async () => {
        const tables=liveTables(),record=capturePresentation(game,tables), {ux,uy}=game.u;
        const species=tables.key('monster',0), offsets=[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];
        const first=registry.enums.mapSymbol.find(r=>r.key==='swallow top left').cIndex;
        record.drawnGlyphs=offsets.map(([dx,dy],i)=>({x:ux+dx,y:uy+dy,glyph:{kind:'swallow',species,
            symbol:tables.key('mapSymbol',first+i)}}));
        const rng=contexts(), stage=projectPresentation(record,tables);
        installPresentationOptions(stage);installPresentationWindow(stage,tables,{paintStatus:false});
        assert.equal(contexts(),rng);assert.deepEqual(capturePresentation(game,tables).drawnGlyphs,record.drawnGlyphs);
        for(const [i,r] of record.drawnGlyphs.entries())assert.equal(game.gbuf[r.y][r.x].disp_glyphnum,GLYPH_SWALLOW_OFF+i);
        reports.push({group:'swallow',savedGlyphs:8,rngUnchanged:true});
    });
});

test('invalid parser input does not leak live native state, messages or RNG', async () => {
    await withGame(async () => {
        const tables=liveTables(), record=capturePresentation(game,tables), rng=contexts(), owners=liveSymbols(), screen=sha(captureScreen(game.nhDisplay));
        for(const mutate of [r=>r.displayOptions.primarySymbolSet='absent',
            r=>r.displayOptions.statusHighlightRules=['no_such_field/always/red'],
            r=>r.displayOptions.menuColorRules=[{pattern:'[',colorSpec:'red'}],
            r=>r.displayOptions.primarySymbolOverrides=[{symbol:'not_a_symbol',codePoint:65}]]){
            const bad=structuredClone(record);mutate(bad);assert.throws(()=>projectPresentation(bad,tables));
            assert.equal(liveSymbols(),owners);assert.equal(contexts(),rng);assert.equal(sha(captureScreen(game.nhDisplay)),screen);
        }
        const a=game.blstats_thresholds,b=game.cond_hilites;delete game.blstats_thresholds;delete game.cond_hilites;
        assert.deepEqual(capture_status_hilites(),[]);assert.ok(!Object.hasOwn(game,'blstats_thresholds'));assert.ok(!Object.hasOwn(game,'cond_hilites'));
        game.blstats_thresholds=a;game.cond_hilites=b;
        reports.push({group:'rejection',cases:4,liveOwnersUnchanged:true});
    });
});

test('native monochrome, inverse and pet precedence survive saved-map repaint', async () => {
    await withGame(async () => {
        const tables=liveTables(), record=capturePresentation(game,tables), {ux,uy}=game.u;
        record.displayOptions.useColor=false;
        record.drawnGlyphs=[{x:ux,y:uy,glyph:{kind:'monster',species:tables.key('monster',0),gender:'female',presentation:'detected'}}];
        const rng=contexts();
        let stage=projectPresentation(record,tables);installPresentationOptions(stage);installPresentationWindow(stage,tables,{paintStatus:false});
        assert.equal(game.gbuf[uy][ux].disp_color,NO_COLOR);
        assert.equal(game.nhDisplay.grid[uy+1][ux-1].attr,TERM_INVERSE);
        record.displayOptions.useInverse=false;
        stage=projectPresentation(record,tables);installPresentationOptions(stage);installPresentationWindow(stage,tables,{paintStatus:false});
        assert.equal(game.nhDisplay.grid[uy+1][ux-1].attr,0);
        record.mapWindow.highlightPets=true;record.mapWindow.petHighlightAttribute='inverse';
        record.drawnGlyphs[0].glyph.presentation='pet';
        stage=projectPresentation(record,tables);installPresentationOptions(stage);installPresentationWindow(stage,tables,{paintStatus:false});
        assert.equal(game.nhDisplay.grid[uy+1][ux-1].attr,TERM_INVERSE);
        assert.equal(contexts(),rng);
        const zero=structuredClone(record);zero.displayOptions.primarySymbolOverrides=[{symbol:'S_sink',codePoint:0}];
        assert.throws(()=>projectPresentation(zero,tables),/native zero removes an override/);
        reports.push({group:'native-map-attributes',monochrome:true,inverse:true,petPrecedence:true,rngUnchanged:true,
            zeroOverride:'explicit unsupported native deviation'});
    });
});

async function trace(input,variant){
    const {name,moves,...config}=input,start=createEngineSession;
    const {session,observation}=await start(config);const rows=[];let restored=0,hallucinated=0,current=observation;
    try{
        for(const key of [...moves,null]){
            rows.push(current);
            if(variant==='restore'&&current.phase==='command'){
                const tables=liveTables(),rng=contexts(),history=nativeHash(capture_message_history());
                const record=capturePresentation(game,tables),stage=projectPresentation(record,tables);
                assert.equal(contexts(),rng);if(Hallucination())hallucinated++;
                const boundary=await session.restoreCommandBoundary(()=>{
                    installPresentationOptions(stage);installPresentationWindow(stage,tables);
                });
                assert.equal(contexts(),rng);assert.equal(nativeHash(capture_message_history()),history);
                assert.deepEqual(capturePresentation(game,tables),record,`${name} presentation round trip ${rows.length}`);
                assert.deepEqual(boundary,{...current,rng:[],animationFrames:[]},`${name} boundary ${rows.length}`);
                restored++;
            }
            if(key!==null)current=await session.step(key);
        }
    }finally{await session.close();}
    const result={group:'ordinary',name,variant,observations:rows.length,reportSha256:sha(rows),restored,hallucinated};reports.push(result);
    return rows;
}
// Complete observation hashes from the independent, fixed baseline runtime.
const baselineHashes = {
    "ordinary-symbol-status-history": "4be3ca3398ecbfacbd73dc532d2dac136ef09752a0416b18fa2fbec45292465b",
    "hallucination-display-rng": "0d9b0a79949d2e9e98c704bca9f4306fefd02e4a45d78e603cdca17a2b504dca"
};
for(const input of inputs.cases)test(`paired actual gameplay: ${input.name}`,async()=>{
    const plain=await trace(input,'candidate'),restored=await trace(input,'restore');
    assert.equal(sha(plain),baselineHashes[input.name],'unchanged observation stream from the recorded baseline');
    assert.equal(sha(restored),sha(plain),'continued actual input after install');
    if(input.name.includes('hallucination'))assert.ok(reports.at(-1).hallucinated>0);
});
after(()=>console.log('PRESENTATION_REPORT '+JSON.stringify(reports)));
