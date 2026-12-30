// Keep the native frame, weapon, health, portrait and XP bar. The small
// single-player continue counter would suggest that timed revives run out.
export function lifeDisplay(s){
  const {w,isX}=s,hidden=new Set(),rows=[]
  s.hiddenHUD=hidden
  s.collectHUD=()=>{
    rows.length=0;hidden.clear()
    if(!s.duo?.active||!s.life?.first||!s.seats?.two)return
    const players=[s.duo.p1,s.duo.p2]
    const lost=players.every(p=>p&&s.life.down(p))
    for(const [i,p] of players.entries()){
      const slot=i?s.seats.two:s.seats.one
      if(!p||!slot)continue
      const ui=isX?p._lifeUI?.mc:slot.ui?.$children?.find(c=>c.$symbol?.id===454)
      if(!ui?.stage||!ui.visible)continue
      const count=isX?ui.life3MC:ui.life
      if(!count)continue
      hidden.add(count)
      const timer=s.life.state(p).timer
      if(timer>0){
        if(isX){
          // life1MC/life2MC are masks. Skip their fill artwork, not
          // the masks, or the original fills would draw at full width.
          for(const c of ui.$children)if([3961,3963,3965,3987].includes(c.$symbol?.id))hidden.add(c)
        }else{
          if(ui.hp1)hidden.add(ui.hp1)
          if(ui.hp2)hidden.add(ui.hp2)
        }
      }
      rows.push({i,count,timer,lost})
    }
  }
  s.drawHUD=ctx=>{
    if(!rows.length)return
    ctx.save()
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.lineJoin='round';ctx.lineWidth=2.7
    const label=(t,x,y,shade)=>{
      ctx.strokeStyle='#130c07'
      ctx.strokeText(t,x,y)
      ctx.fillStyle=shade
      ctx.fillText(t,x,y)
    }
    for(const {i,count,timer,lost} of rows){
      const c=count.getBounds(w.stage)
      if(!Number.isFinite(c.x+c.y)||c.width<.5||c.y<-28||c.x<-25)continue
      const x=Math.round(c.x+c.width*.5),y=Math.round(c.y+c.height*.5)
      ctx.font='900 11px Arial, sans-serif'
      label((i+1)+'P',x+2,y+1,i?'#88daff':'#ffbd5b')
      if(timer>0){
        const left=isX?108:i?406:116
        const top=isX?(i?81:26):26
        ctx.font='bold 10px "PingFang SC","Microsoft YaHei",sans-serif'
        label(lost?'倒地':'复活  '+Math.ceil(timer/w.rate)+'s',left,top+1,'#ffe099')
      }
    }
    ctx.restore()
  }
}
