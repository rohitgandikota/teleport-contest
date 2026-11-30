// Constructed extension fixture using only the documented public API.
export const definition = {
    id:'stashbranch', nativeRole:'sokoban', displayName:'Stash branch', direction:'up',
    levels:[{id:'stash-home',displayName:'Stash home',completionState:'complete',stashState:'stash_oid',
        async build(api) {
            api.state.set('builds',(api.state.get('builds')||0)+1);
            await api.des.map({x:1,y:0,map:Array(21).fill('.'.repeat(79)).join('\n')});
            await api.des.teleport_region({region:[30,10,30,10]});
            await api.des.stair('down',30,11);
            const box=await api.des.object({id:'large box',x:30,y:10,locked:false,trapped:false,
                contents:async()=>{await api.des.object({id:'gold piece',quantity:731});}});
            api.state.set('stash_oid',box.oid);
        }
    }]
};
export function install() {}
