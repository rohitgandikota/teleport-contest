// Constructed source controls through existing public owners, not native reach.
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {setImmediate} from 'node:timers/promises';
import {createHash} from 'node:crypto';

async function controls() {
    const root = new URL('../', import.meta.url);
    const base = { seed: 1, datetime: '20000110090000', tzOffset: 0,
        nethackrc: 'OPTIONS=name:Porter,role:Wizard,race:human,gender:male,align:neutral,!tutorial,!legacy\n' };
    const {runSegment}=await import(new URL('js/jsmain.js',root));
    const state=await import(new URL('js/gstate.js',root));
    const {resetInputState}=await import(new URL('js/input.js',root));
    const {getRngLog}=await import(new URL('js/rng.js',root));
    const {display_nhwindow_message,TOPLINE_EMPTY}=await import(new URL('js/display.js',root));
    const {tty_yn_function}=await import(new URL('js/tty/topl.js',root));
    const {list_vanquished, list_genocided}=await import(new URL('js/insight.js',root));
    const {tty_get_nhwindow}=await import(new URL('js/tty/wintty.js',root));
    const q=await import(new URL('js/cmd.js',root));
    const C=await import(new URL('js/const.js',root));
    const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
    const results=[],cases=[];
    const check=(name,a,b)=>results.push({name,pass:isDeepStrictEqual(a,b),
        ...(isDeepStrictEqual(a,b)?{}:{actual:a,expected:b})});
    let reads,frames,run;
    function feed(keys) {
        reads=0;frames=[];
        run._display.onEmptyQueue=async()=>{
            await setImmediate();
            assert(reads<keys.length,'source control exhausted its fixed keys');
            const g=state.game,w=tty_get_nhwindow(g.ttyDisplay?.lastwin),items=[];
            if(w?.active)for(let p=w.mlist;p;p=p.next)
                if(p.identifier)items.push({key:p.identifier,selected:p.selected,text:p.str});
            frames.push({screenSHA256:hash(g.nhDisplay.terminal.serialize()),items});
            return keys.charCodeAt(reads++);
        };
    }
    async function boot() {
        run=await runSegment({...base,moves:' ',nethackrc:base.nethackrc+'OPTIONS=query_menu\n'});
        state.game._preNhgetchHook=null;resetInputState();feed('        ');
        await display_nhwindow_message();
        q.cmdq_clear(C.CQ_REPEAT);q.cmdq_clear(C.CQ_CANNED);
    }
    const table=[
        {name:'yn nondefault beats preselected first',resp:'yn',def:'y',keys:'n',answer:'n',menu:['y','n']},
        {name:'yn selected default toggles to zero picks',resp:'yn',def:'y',keys:'y',answer:'y',menu:['y','n']},
        {name:'ynq cancel uses n default not q',resp:'ynq',def:'n',keys:'\x1b',answer:'n',menu:['y','n','q']},
        {name:'ynq enter keeps q',resp:'ynq',def:'q',keys:'\r',answer:'q',menu:['y','n','q']},
        {name:'ynaq all',resp:'ynaq',def:'n',keys:'a',answer:'a',menu:['y','n','a','q']},
        {name:'rightleft null default',resp:'rl',def:'\0',keys:'\x1b',answer:'\0',menu:['r','l']},
        {name:'hidespin nondefault',resp:'hsq',def:'q',keys:'s',answer:'s',menu:['h','s','q']},
        {name:'invalid inputs stay pending',resp:'ynq',def:'q',keys:'XZn',answer:'n',menu:['y','n','q']},
        {name:'menu count cancellation needs another ESC',resp:'ynq',def:'q',keys:'9\x1b\x1b',answer:'q',menu:['y','n','q']},
        {name:'menu disabled inline',resp:'ynq',def:'n',keys:'\x1b',answer:'q',menu:null,enabled:false},
        {name:'uninitialized windows inline',resp:'ynq',def:'n',keys:'\x1b',answer:'q',menu:null,window:false},
        {name:'copied response explicit noncanonical',resp:'ynaq',def:'n',keys:'a',answer:'a',menu:null,canonical:false},
        {name:'hidden choices stay inline',resp:'ynq\x1ba',def:'q',keys:'a',answer:'a',menu:null},
        {name:'numeric choices stay inline',resp:'yn#',def:'n',keys:'#12\r',answer:'#',menu:null,number:12},
        {name:'arbitrary response stays inline',resp:null,def:'\0',keys:'Z',answer:'Z',menu:null},
    ];
    for(const t of table) {
        try {
            await boot();const g=state.game;
            g.flags.query_menu=t.enabled!==false;g.iflags.window_inited=t.window!==false;g.yn_number=17;
            feed(t.keys);const rng=hash(getRngLog());
            const answer=await tty_yn_function('Choose?',t.resp,t.def,false,t.canonical!==false);
            check(t.name+' answer',answer,t.answer);check(t.name+' reads',reads,t.keys.length);
            check(t.name+' RNG unchanged',hash(getRngLog()),rng);
            check(t.name+' menu',frames[0]?.items.map(i=>i.key)||[],t.menu||[]);
            if(t.menu) {
                check(t.name+' preselected',frames[0]?.items.filter(i=>i.selected).map(i=>i.key),t.def==='\0'?[]:[t.def]);
                check(t.name+' cleared message',g._toplin,TOPLINE_EMPTY);
                check(t.name+' retained answered query',g._toplines,'Choose? '+(t.answer==='\0'?'^@':t.answer));
                check(t.name+' does not run tty yn_number reset',g.yn_number,17);
            } else check(t.name+' ordinary yn_number',g.yn_number,t.number||0);
            if(t.name==='invalid inputs stay pending')check(t.name+' exact pending screen',frames.map(x=>x.screenSHA256),Array(3).fill(frames[0].screenSHA256));
            cases.push({name:t.name,answer,reads,frames});
        } catch(e){results.push({name:t.name+' execution',pass:false,error:e.stack});}
    }
    for(const kind of ['canned-key','canned-direction','repeat-key','user-input']) {
        try {
            await boot();const g=state.game;feed(kind==='user-input'?'y':'');
            if(kind==='canned-key')q.cmdq_add_key(C.CQ_CANNED,'y');
            if(kind==='canned-direction'){q.cmdq_add_dir(C.CQ_CANNED,1,0,0);q.cmdq_add_key(C.CQ_CANNED,'y');}
            if(kind==='repeat-key'){q.cmdq_add_key(C.CQ_REPEAT,'y');g.in_doagain=true;}
            if(kind==='user-input')q.cmdq_add_userinput(C.CQ_CANNED);
            const before=hash(g.nhDisplay.terminal.serialize()),rng=hash(getRngLog());
            const answer=await tty_yn_function('Queued?', 'yn','n',true);
            check(kind+' answer',answer,kind==='canned-direction'?'n':'y');
            check(kind+' reads',reads,kind==='user-input'?1:0);
            check(kind+' RNG unchanged',hash(getRngLog()),rng);
            if(kind!=='user-input')check(kind+' no UI',hash(g.nhDisplay.terminal.serialize()),before);
            if(kind==='user-input') {
                check(kind+' menu shown',frames[0]?.items.map(i=>i.key),['y','n']);
                check(kind+' one saved answer',q.cmdq_copy(C.CQ_REPEAT),[{typ:C.CMDQ_KEY,key:'y'}]);
            } else if(kind==='repeat-key')check(kind+' consumed without requeue',q.cmdq_copy(C.CQ_REPEAT),[]);
            else check(kind+' no repeat pollution',q.cmdq_copy(C.CQ_REPEAT),null);
            if(kind==='canned-direction')check(kind+' invalid queue cleared',q.cmdq_copy(C.CQ_CANNED),null);
            g.in_doagain=false;
        }catch(e){results.push({name:kind+' execution',pass:false,error:e.stack});}
    }
    // C passes a copied/literal response here, so query_menu must stay inline.
    for (const [name, owner, field, value] of [
        ['vanquished', list_vanquished, 'died', 1],
        ['genocided', list_genocided, 'mvflags', C.G_GENOD],
    ]) {
        await boot();
        state.game.mvitals[0][field] = value;
        state.game.mvitals[1][field] = value;
        feed('n');
        const rng = hash(getRngLog());
        await owner('n', true);
        check(name + ' one input', reads, 1);
        check(name + ' inline prompt', frames[0].items, []);
        check(name + ' retained answer', state.game._prevmsg.endsWith(' [ynaq] (n) '), true);
        check(name + ' repeat answer', q.cmdq_copy(C.CQ_REPEAT), [{ typ: C.CMDQ_KEY, key: 'n' }]);
        check(name + ' RNG unchanged', hash(getRngLog()), rng);
    }
    return {evidence:'constructed source controls; no C reach claim',checks:results.length,passed:results.filter(x=>x.pass).length,results,cases};
}

const result = await controls();
console.log(JSON.stringify({ checks: result.checks, passed: result.passed,
    failures: result.results.filter(row => !row.pass) }, null, 2));
if (result.passed !== result.checks) process.exitCode = 1;
