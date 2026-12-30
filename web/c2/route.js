// Old map columns are routinely dropped by the original scrolling stage.
// Remember only the identity, position and frame of each completed column.
// Backtracking restores art and collision, without replaying spawns, gifts,
// boss gates or story scripts. Retain at most the adjacent revived columns.
export function route(r, game) {
  const drawNext=r.draw_next_map
  let epoch, bg, memory, recovered, initial, high, low
  function reset() {
    epoch=r.epoch;bg=r.main.bg;memory=new Map();recovered=new Set()
    initial=high=low=r.main._x
  }
  function ensure() {
    if (epoch!==r.epoch || bg!==r.main.bg) reset()
  }
  function state(clip,depth=0) {
    const children=[]
    for (const [z,c] of clip.__d.kids) {
      if (!c.__d.authored || c.__d.gone) continue
      children.push([z,c.__d.id,c._currentframe,c._visible,c._alpha,
        depth<3 && c.__d.kids.size ? state(c,depth+1):null])
    }
    return children
  }
  function apply(clip,children) {
    // Terrain scripts remove placement markers and randomize decorations.
    // Replay only the resulting display state. No script or clock restarts.
    const depths=new Set(children.map(row=>row[0]))
    for (const [z,c] of clip.__d.kids)
      if (c.__d.authored&&!depths.has(z)) game.detach(c)
    for (const [z,id,frame,visible,alpha,kids] of children) {
      const c=clip.__d.kids.get(z)
      if (!c||c.__d.id!==id)continue
      if (c._totalframes>1&&frame>0) c.gotoAndStop(frame)
      c._visible=visible;c._alpha=alpha
      if (kids) apply(c,kids)
    }
  }
  function remember(clip) {
    if (!clip?.__d || clip.__d.gone || clip.backdrop) return
    if (clip._x+r.main._x>-48 && clip._x+r.main._x<48 && memory.has(clip._name)) return
    memory.set(clip._name,{
      x:clip._x,y:clip._y,frame:clip._currentframe,label:clip.linkLabel,
      name:clip._name,scale:clip._xscale,children:state(clip)
    })
  }
  r.draw_next_map=function(dir,x,y,name) {
    ensure()
    const item=bg[name]
    if (item?.backdrop) return false
    if (Math.abs(dir)===1 && name?.startsWith('bg')) {
      remember(item)
      remember(bg['bg'+(Number(name.slice(2))-1)])
    }
    return drawNext.apply(this,arguments)
  }
  function restore() {
    const m=r.main
    for (const name of recovered) {
      const tile=bg[name]
      if (!tile || tile._x+m._x<=-648 || tile._x+m._x>=648 || Math.abs(tile._y+m._y)>=419) {
        if (tile?.backdrop) tile.removeMovieClip()
        recovered.delete(name)
      }
    }
    for (const col of memory.values()) {
      if (bg[col.name] || col.x+m._x<=-610 || col.x+m._x>=610 || Math.abs(col.y+m._y)>=402) continue
      // Passive decoration only. All attached children inherit the flag.
      game.decorating=true
      try {
        const tile=bg.attachMovie(col.label||'stage'+r.stages+'_bg',col.name,bg.getNextHighestDepth())
        if (!tile) continue
        tile.backdrop=true
        tile._x=col.x;tile._y=col.y;tile._xscale=col.scale
        tile.gotoAndStop(col.frame)
        apply(tile,col.children)
        if (tile.g) tile.g.cacheAsBitmap=true
        recovered.add(col.name)
      } finally { game.decorating=false }
    }
  }
  return function pan(focus,a,b) {
    ensure()
    const m=r.main
    const dir=r['stg_direct_'+r.stages+'_'+r.stages_section]
    const walking=(focus===a||focus===b) && Math.abs(dir)===1 && !r.exiting
    // The runner at the advancing edge can reach an exit or reveal terrain.
    // A scripted bus, camera lock or flight controller retains precedence.
    let lead=walking&&a.live&&b.live&&dir*(b._x-a._x)>0?b:focus
    const x=m._x
    const scripted=m.onEnterFrame!=null && (m.targetX!=null || m.targetY!=null)
    if (walking && !scripted && !r.game_paused) {
      const moving=[a,b].filter(p=>p?.live&&!p.caught)
      // A stationary leading actor should not yank the camera back after
      // the other player retreats. Only pan when there is intent or a
      // screen edge is actually threatened.
      const forward=dir===1?2:1
      const wants=moving.some(p=>(p.keys&(dir===1?1:2))!==0)
      if (moving.length===2 && !moving.some(p=>p.keys&forward) && dir*(lead._x+x-295)<211)
        lead=lead===a?b:a
      const retreat=moving.find(p=>(p.keys&(dir===1?1:2))!==0&&dir*(p._x+x-295)<-61)
      if (wants && retreat) {
        const distance=dir===1?high-x:x-low
        const room=Math.min(...moving.map(p=>dir===1?562-(p._x+x):p._x+x-28))
        const by=Math.max(0,Math.min(distance,room,Math.max(4,Math.abs(retreat.xspeed)||0)))
        if (by>0) {
          m._x=x+dir*by
          if(r.front)r.front._x=m._x
          restore()
        }
        // Do not bounce forward again when already at the first column.
        if (!moving.some(p=>(p.keys&(dir===1?2:1))!==0 && dir*(p._x+x-295)>215) || by>0) return
      }
    }
    r.draw_map(lead)
    if (epoch===r.epoch && m===r.main) {
      high=Math.max(high,m._x)
      low=Math.min(low,m._x)
      if (walking && (recovered.size||m._x>low+.01&&dir===1||m._x<high-.01&&dir===-1)) restore()
    }
  }
}
