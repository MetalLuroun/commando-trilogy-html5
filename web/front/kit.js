import {slots,identity,matrix,at,colors} from '../movie.js'

// Walk the original weapon display frame as data. Do not instantiate a
// pickup or run its level, weapon, ammo or sound callbacks to draw an icon.
export function icon(w,id,canvas) {
  const x=w.game==='x',pack=x?w.main:w.packs.get('Goods')
  const symbol=x?4049:pack.doc.links.PropsWeapon
  const bounds=[Infinity,Infinity,-Infinity,-Infinity],list=[]
  function collect(id,n,m,c,depth) {
    if(depth>12)return
    const t=pack.doc.clips[id]
    if(t){
      if(n<1||n>t.count)return
      for(const r of slots(t,n).values())if(!r.clipDepth)collect(r.id,1,matrix(m,r.matrix),colors(c,r.cx),depth+1)
      return
    }
    const b=pack.art.bounds(id)
    if(!b)return
    list.push([id,m,c])
    for(const x of [b[0],b[2]])for(const y of [b[1],b[3]]){
      const [u,v]=at(m,x,y)
      bounds[0]=Math.min(bounds[0],u);bounds[1]=Math.min(bounds[1],v)
      bounds[2]=Math.max(bounds[2],u);bounds[3]=Math.max(bounds[3],v)
    }
  }
  collect(symbol,id,identity(),null,0)
  const [l,t,r,b]=bounds
  if(!list.length||b<=t||r<=l)return false
  const ctx=canvas.getContext('2d')
  canvas.width=244;canvas.height=116
  const zoom=Math.min(218/(r-l),100/(b-t),3.8)
  const width=(r-l)*zoom,height=(b-t)*zoom
  canvas._visible=[122-width/2,58-height/2,width,height]
  canvas._zoom=zoom
  ctx.translate(122,58);ctx.scale(zoom,zoom);ctx.translate(-(l+r)*.5,-(t+b)*.5)
  for(const [key,m,c] of list){
    ctx.save();ctx.transform(...m);pack.art.draw(ctx,key,c);ctx.restore()
  }
  return true
}
export function inventory(w,second) {
  return decodeBag(w,w.resolve('Inventory').slot(second))
}

function decodeBag(w,raw){
  if(!raw)return []
  const set=raw.split(':').map(a=>a.split(',').map(Number))
  if(w.game==='x')set.shift()
  return set.map(([id,count,left])=>({id,count:count<0?Infinity:count+(w.game==='3'&&left>0?left:0)}))
}

export function equip(w,picks) {
  const s=w.rules,store=w.resolve('Inventory')
  for(let n=0;n<=1;n++){
    const second=!!n,id=picks[n],p=store.body(second)
    if(!p||!inventory(w,second).some(v=>v.id===id&&v.count>0))continue
    if(s.isX){
      const seat=second?s.seats.two:s.seats.one
      try{
        s.seats.useX(seat)
        store.selectX(p,seat.bag,id)
      }finally{s.seats.useX(s.seats.one)}
    }else{
      const gun=p.getWeapon()
      if(!gun)continue
      const ids=gun._weapon_all
      const pivot=ids?.indexOf(id)
      if(pivot>0)store.rebind(gun,ids.slice(pivot).concat(ids.slice(0,pivot)))
    }
  }
}

// The two original hero loadouts differ by chapter. Use the exact two
// initial packs as issued, without granting either player the union of guns.
// The immutable snapshots matter: the first choice must not change the second.
export function chapterPacks(w,round) {
  if(w.game!=='3'||!round||round.carry||round.s!==(round.n===4?2:1))return null
  const store=w.resolve('Inventory')
  const packs=[store.slot(false),store.slot(true)]
  if(!packs.every(raw=>decodeBag(w,raw).length===6))return null
  return Object.freeze(packs)
}

// A peer sends just the chosen pack index and the starting weapon ID. Ammo
// and weapon data always come from this game's copy of the original chapter.
export function deploy(w,packs,choices,picks) {
  if(!Array.isArray(picks)||picks.length!==2||!Array.isArray(choices)||choices.length!==2)return false
  const store=w.resolve('Inventory')
  for(let k=0;k<2;k++){
    const id=picks[k],type=choices[k]
    if(type!==0&&!(type===1&&packs))return false
    const items=packs?decodeBag(w,packs[type]):inventory(w,!!k)
    if(!Number.isInteger(id)||!(id===0?!items.some(a=>a.count>0):items.some(a=>a.id===id&&a.count>0)))return false
    if(packs&&!store.body(!!k)?.getWeapon?.())return false
  }
  if(packs)for(let k=0;k<2;k++){
    const raw=packs[choices[k]]
    if(raw!==store.slot(!!k))store.apply3(!!k,store.body(!!k),raw.split(':'),true)
  }
  equip(w,picks)
  return true
}

export function drawKit(w,second,buttons,change,bag=null) {
  const items=bag?decodeBag(w,bag):inventory(w,second)
  let selected=items.find(it=>it.count>0)?.id??0
  buttons.replaceChildren()
  for(const [j,v] of items.entries()){
    const button=document.createElement('button')
    const pic=document.createElement('canvas')
    button.type='button';button.dataset.weapon=v.id
    const count=Number.isFinite(v.count)?v.count:'∞'
    if(icon(w,v.id,pic))button.append(pic)
    else button.append('武器 '+(j+1))
    const label=document.createElement('small')
    label.textContent=count
    button.append(label)
    button.setAttribute('aria-label','武器 '+(j+1)+'，弹药 '+(count==='∞'?'无限':count))
    button.disabled=v.count===0
    if(button.disabled)button.dataset.empty='1'
    button.setAttribute('aria-pressed',String(v.id===selected))
    button.onclick=()=>{
      selected=v.id
      for(const b of buttons.children)b.setAttribute('aria-pressed',String(b===button))
      change(selected)
    }
    buttons.append(button)
  }
  return selected
}
