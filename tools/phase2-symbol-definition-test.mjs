import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createSession } from '../phase2-adapter.mjs';
import { game } from '../js/gstate.js';
import { gamestate_encode } from '../js/save.js';
import { getRngLog } from '../js/rng.js';
import { primary_symsets, PRIMARYSET, ROGUESET, gs_symset, gs_showsyms, gs_symset_which_set,
    gp_primary_syms, gr_rogue_syms, go_ov_primary_syms, go_ov_rogue_syms,
    project_symbol_set, load_symset, parse_sym_line, parsesymbols } from '../js/symbols.js';
import { gs_sym_customizations, glyphrep_to_custom_map_entries, free_glyphid_cache } from '../js/glyphs.js';
import { collect_config_errors } from '../js/options.js';
import { capturePresentation, projectPresentation, installPresentationOptions } from '../js/livesnap_presentation.js';
import { nativeTables } from '../js/livesnap_native.js';
import { levelWallSet } from '../js/livesnap_glyph.js';
import { defsyms, cmap_names as S } from '../js/drawing_data.js';
import { PMNAMES } from '../js/monst_data.js';

const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const input = read('phase2/example/session.json').segments[0], registry = read('phase2/state/nethack-5.0.0.json');
const hash = v => createHash('sha256').update(JSON.stringify(gamestate_encode({ value:v }),(_,v)=>typeof v==='bigint'?String(v):v)).digest('hex');
const native = () => [gs_symset, gs_showsyms, gs_symset_which_set, gp_primary_syms, gr_rogue_syms,
    go_ov_primary_syms, go_ov_rogue_syms, gs_sym_customizations, game.sym_custom_overrides,
    game.coreCtx, game.dispCtx, game.luaCtx, getRngLog()];
const report = { rows:[], ordinary:[] };
const record = (label, value) => report.rows.push({ label, sha256:hash(value) });
const { session } = await createSession(input.config);
try {
    await session.step(' ');
    const tables = nativeTables(registry,{...game,dungeonKeys:game.dungeon_keys,extensionTypes:game.extensionHost.types});
    const wall = levelWallSet(game,game.u.uz);
    function project(name,slot) {
        const held=hash(native()), identities=[gs_symset[slot],gs_sym_customizations[slot],gs_sym_customizations[slot][1]];
        const out=collect_config_errors(()=>project_symbol_set(name,slot));
        assert.equal(hash(native()),held); assert.equal(gs_symset[slot],identities[0]);
        assert.equal(gs_sym_customizations[slot],identities[1]); assert.equal(gs_sym_customizations[slot][1],identities[2]);
        return out;
    }
    for (const {name} of primary_symsets) for(const slot of [PRIMARYSET,ROGUESET]) {
        const a=project(name,slot), b=project(name,slot); assert.deepEqual(a,b);
        record(`definition:${name}:${slot}`,a);
        a.value.syms[0]=12345; a.value.info.name='changed result';
        if(a.value.custom[1]?.details?.length)a.value.custom[1].details.length=0;
        assert.deepEqual(project(name,slot),b,'returned definitions must be independent');
    }
    for(const name of ['DECgraphics','Enhanced1','IBMgraphics','Enhanced2','DECgraphics']) {
        assert.equal(load_symset(name,PRIMARYSET),1);
        parsesymbols('S_sink:Z,S_boulder:Q',PRIMARYSET);
        parsesymbols('S_sink:Y',ROGUESET);
        gs_symset_which_set.v=PRIMARYSET;
        glyphrep_to_custom_map_entries('G_sink:U+2603/#123456',null);
        const before=hash(native()), out=capturePresentation(game,tables,wall);
        assert.equal(hash(native()),before);
        record(`live overrides:${name}`,out);
        const staged=projectPresentation(out,tables);
        assert.equal(hash(native()),before);
        installPresentationOptions(staged);
        assert.deepEqual(capturePresentation(game,tables,wall),out);
    }
    // Replace live info/customization/override owners with equal fresh identities.
    gs_symset[0]={...gs_symset[0],explicitly:false,desc:'current description'};
    gs_sym_customizations[0]=structuredClone(gs_sym_customizations[0]);
    game.sym_custom_overrides=structuredClone(game.sym_custom_overrides);
    record('fresh identities',project('DECgraphics',0));
    parsesymbols('S_sink:X',PRIMARYSET);
    record('override changed after identity replacement',capturePresentation(game,tables,wall));
    // Current default data must still be read when generating a definition.
    const oldDefault=defsyms[S.S_room].sym;
    try {
        const old=project(null,0); defsyms[S.S_room].sym='!'; const changed=project(null,0);
        assert.notEqual(old.value.syms[S.S_room],changed.value.syms[S.S_room]); record('current default',changed);
    } finally { defsyms[S.S_room].sym=oldDefault; }
    // Ordinary UTF8 group selection re-reads actual current monster classes.
    const species=game.mons[PMNAMES.PM_GIANT_ANT], mlet=species.mlet;
    function group() {
        gs_symset[0].name='live-group';
        return collect_config_errors(()=>{
            parse_sym_line('start:live-group',0); parse_sym_line('handling:UTF8',0);
            parse_sym_line('S_ant:U+2603',0); parse_sym_line('finish',0);
            return structuredClone(gs_sym_customizations[0]);
        });
    }
    try {
        const old=group();species.mlet=0;free_glyphid_cache();const changed=group();
        assert.notDeepEqual(changed,old);record('live class before',old);record('live class after',changed);
    } finally {species.mlet=mlet;free_glyphid_cache();}
    // Keep ordinary errors, name matching and config updates live after warmup.
    for(const name of ['default','Default symbols','dEcGrApHiCs','missing-set'])
        record(`ordinary load:${name}`,collect_config_errors(()=>({result:load_symset(name,0),state:structuredClone([gs_symset,gp_primary_syms,go_ov_primary_syms,gs_sym_customizations])})));
    for(const line of ['nonsense','S_unknown:7','g_sink:U+2603','finish extra','start:probe',
        'handling:UTF8','G_sink:U+2603/red','S_sink = \'#\' # comment','S_armour:Z','finish']) {
        gs_symset[0].name='probe';
        record(`line:${line}`,collect_config_errors(()=>({result:parse_sym_line(line,0),state:structuredClone([gs_symset,gp_primary_syms,gs_sym_customizations])})));
    }
    assert.equal(load_symset('DECgraphics',0),1);
}finally{await session.close();}
// Fresh games reuse the immutable file cache, with actual startup config changes.
for(const symset of ['DECgraphics','IBMgraphics','Enhanced1']) {
    const config={...input.config,nethackrc:input.config.nethackrc.replace('symset:DECgraphics','symset:'+symset)};
    const {session,observation}=await createSession(config),obs=[observation];
    try {for(const key of input.keys)obs.push(await session.step(key));report.ordinary.push({symset,sha256:hash(obs),count:obs.length});}
    finally{await session.close();}
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({rows:report.rows.length,ordinary:report.ordinary.length}));
