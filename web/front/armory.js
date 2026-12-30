// The original scenes draw their own panel, fasteners, lamps and labels.
// Only the interaction layer is HTML. Keep display and hit testing in the
// same stage coordinates, including at non-integral browser zoom levels.
const $=id=>document.getElementById(id)
const isOn=b=>b.getAttribute('aria-pressed')==='true'
const hot=b=>!b.disabled&&b.matches(':hover,:focus-visible')
const textFont='"Arial Narrow","Helvetica Neue","Microsoft YaHei",Arial,sans-serif'
const heading='"Songti SC","STSong","SimSun",serif'

export function locker(w,owner,p,round){
  const x=w.game==='x', W=x?590:608,H=x?450:400
  const art=(x?w.main:w.packs.get('UI')).art
  const canvas=$('arsenal')
  canvas.width=W*2;canvas.height=H*2
  const ctx=canvas.getContext('2d',{alpha:false})
  const back=$('kitBack'),go=$('confirmKit'),packs=$('packs')
  const body=$('weapons'),copies=$('belt')
  const mirror=[],prev=$('kitPrev'),next=$('kitNext')
  const total=x?1:Math.ceil(body.children.length/6)
  prev.hidden=next.hidden=total<=1
  let page=0
  if(total>1){
    const selected=Array.from(body.children).findIndex(b=>isOn(b))
    page=Math.max(0,Math.floor(selected/6))
    const flip=direction=>{
      if(!p.ready){
        page=(page+direction+total)%total
        p.paint()
      }
    }
    prev.onclick=()=>flip(-1);next.onclick=()=>flip(1)
    box(prev,393,8,65,34);box(next,510,8,65,34)
  }
  ctx.scale(2,2)
  ctx.imageSmoothingEnabled=false
  function box(el,l,t,width,height){
    const s=el.style
    s.left=100*l/W+'%';s.top=100*t/H+'%'
    s.width=100*width/W+'%';s.height=100*height/H+'%'
  }
  function crop(l,t,width,height,fn){
    ctx.save()
    ctx.beginPath();ctx.rect(l,t,width,height);ctx.clip()
    fn();ctx.restore()
  }
  function stamp(id,l=0,t=0,scale=1,sy=scale){
    ctx.save()
    ctx.translate(l,t);ctx.scale(scale,sy)
    art.draw(ctx,id)
    ctx.restore()
  }
  function fill(l,t,width,height,color){
    ctx.fillStyle=color;ctx.fillRect(l,t,width,height)
  }
  // Extend a straight section of a stamped metal part. Rivets, caps,
  // corner shadows and the native border retain their original size.
  function stretch(id,l,t,width,from,to,left,right,height){
    crop(l,t,left,height,()=>stamp(id,l-from,t))
    const z=(width-left-right)/(to-from-left-right)
    crop(l+left,t,width-left-right,height,()=>stamp(id,l+left-(from+left)*z,t,z,1))
    crop(l+width-right,t,right,height,()=>stamp(id,l+width-to,t))
  }
  function label(s,l,t,size,ink='#e8e5c4',align='center',width=W,font=textFont){
    ctx.save()
    ctx.font='bold '+size+'px '+font
    ctx.textAlign=align;ctx.textBaseline='middle'
    ctx.fillStyle='#070804';ctx.fillText(s,l+1,t+1.5,width)
    ctx.fillStyle=ink;ctx.fillText(s,l,t,width)
    ctx.restore()
  }
  function digits(count,l,t){
    if(count==='∞')return x?stamp(4071,l,t):stamp(362,l-13,t)
    const first=x?4051:341
    for(let i=0;i<count.length;i++)stamp(first+2*Number(count[i]),l-5*count.length+10*i,t)
  }
  function picture(button,cx,cy,width,height){
    const pic=button.querySelector('canvas')
    if(!pic)return label(button.dataset.weapon==='48'?'隐形武器':button.getAttribute('aria-label'),cx,cy,12,'#e0d492','center',width)
    // Layout uses the visible dimensions of the gun. A vertical bow
    // and a wide rifle must both fit without distortion or row bleed.
    const a=pic._visible||[0,0,pic.width,pic.height]
    const z=Math.min(width/a[2],height/a[3],(x?1.22:1.92)/(pic._zoom||1))
    ctx.save()
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
    ctx.shadowOffsetX=2;ctx.shadowOffsetY=3;ctx.shadowBlur=4;ctx.shadowColor='#090702e0'
    ctx.drawImage(pic,...a,cx-a[2]*z/2,cy-a[3]*z/2,a[2]*z,a[3]*z)
    ctx.restore()
  }

  const data=x?w.resolve('Data'):null
  const rows=x?new Map(data.getArrData('weaponInfoArr').map(r=>[r[0],r])):null
  const hero=x?w.resolve('Inventory').body(!owner):null
  const seat=owner?0:1
  const lit=i=>i===seat?p.ready:p.otherReady
  const number=i=>(i+1)+'P'
  copies.replaceChildren()
  const backTitle='返回主页'
  back.title=backTitle;back.setAttribute('aria-label',backTitle)
  go.title='准备就绪'
  if(x){
    box(back,545,28,36,36);box(go,347,373,177,28)
    for(let i=0;i<body.children.length;i++){
      const row=body.children[i],meta=rows.get(+row.dataset.weapon)
      box(row,16,119+i*50.5,241,44)
      const b=document.createElement('button')
      b.type='button';b.tabIndex=-1;b.setAttribute('aria-hidden','true')
      b.onclick=()=>row.click()
      if(meta){
        const count=row.querySelector('small').textContent
        row.setAttribute('aria-label',meta[1]+'，弹药 '+(count==='∞'?'无限':count))
        b.title=row.title=meta[1]
      }
      box(b,334,120+i*50,219,44)
      copies.append(b);mirror.push(b)
    }
  }else{
    box(back,90,345,155,40);box(go,366,345,155,40)
    box(packs,393,5,180,42)
    for(const [i,b] of Array.from(packs.children).entries()){
      Object.assign(b.style,{left:100*(1+i*90)/180+'%',top:100*2/42+'%',width:100*86/180+'%',height:100*37/42+'%'})
      b.title=b.textContent
    }
  }
  function supply(){
    stamp(763)
    fill(0,0,W,H,'rgba(6,6,4,.67)')
    stamp(100)
    for(let j=0;j<9;j++)stamp(j?102+2*j:121,15+j*26,81)
    const level=Math.max(1,hero.levelNum|0)
    const sum=data.getArrData('expArr').slice(0,level-1).reduce((a,b)=>a+Number(b),0)
    for(const [value,l] of [[level,344],[sum+(hero.expNum|0),413],[sum+(hero.totalExpNum|0),502]]){
      label(String(value),l,65,14,'#bfcc26','center',65)
    }
    for(let i=0;i<2;i++){
      const l=349+i*112
      stamp(4136+i,l,84,.36)
      label(number(i),l+38,94,14,seat===i?'#ffe567':'#cac8ad','left')
      label(lit(i)?'已就绪':seat===i?'配装中':'等待中',l+38,108,10,lit(i)?'#bbf057':'#cecabb','left')
    }
    stamp(hot(back)?259:257,562,46)
    for(const [i,row] of Array.from(body.children).entries()){
      const name=rows.get(+row.dataset.weapon)?.[1]||'Weapon '+(i+1)
      const left=[141,192,242,293,344][i],right=142+50*i
      const copy=mirror[i],active=isOn(row),count=row.querySelector('small').textContent
      copy.disabled=row.disabled
      const hover=hot(row)||hot(copy)
      if(active||hover){
        stamp(141,135,left+5)
        stamp(234,334,right-22)
        const color=active?'#d4bd45':'#cbcd9c'
        ctx.lineWidth=1
        ctx.strokeStyle=color
        ctx.strokeRect(16.5,left-21.5,239,42)
        fill(17,left-21,238,41,active?'#ccce471b':'#f7edc116')
        fill(334,right-22,219,44,active?'#bcc34620':'#abbd8319')
      }
      picture(row,65,left,83,35)
      label(name,249,left-9,14,active?'#f4d46c':'#c3d4ad','right',137)
      const max=rows.get(+row.dataset.weapon)?.[2]
      label(count+(max>0?' / '+max:''),249,left+9,14,'#e0dfb6','right',128)
      picture(row,414,right,98,36)
      digits(count,506,right-5)
      if(active)label('◀',543,right,14,'#ffdd51')
    }
    // The shop's bottom plate has purchase text baked into it.
    // Sample its blank metal ends to keep a real confirm control.
    const frame=hot(go)?264:262
    crop(347,375,13,24,()=>stamp(frame,347,375))
    crop(511,375,13,24,()=>stamp(frame,347,375))
    crop(360,375,151,24,()=>stamp(frame,360-10*75.5,375,75.5,1))
    label(p.locked?'双方就绪':p.ready?'取消准备':'准备就绪',435,387,13,p.ready?'#d6dd9d':'#ffeb04')
  }
  function missions(){
    stamp(171)
    // Preserve the original heading and match the two new gold glyphs
    // to the game's baked Chinese lettering.
    crop(22,15,87,37,()=>stamp(175,22,15))
    const gold=ctx.createLinearGradient(0,17,0,50)
    gold.addColorStop(0,'#fcf3d5');gold.addColorStop(.45,'#cab37f');gold.addColorStop(.51,'#edd89f');gold.addColorStop(1,'#bf6836')
    ctx.save()
    ctx.font='900 31px '+heading;ctx.textBaseline='middle';ctx.lineJoin='bevel'
    ctx.lineWidth=3;ctx.strokeStyle='#140e08';ctx.strokeText('武器',107,35,68)
    ctx.lineWidth=1.65;ctx.strokeStyle=ctx.fillStyle=gold
    ctx.strokeText('武器',105,33,68);ctx.fillText('武器',105,33,68)
    ctx.restore()
    stamp(163,-12,-45)
    for(let i=0;i<2;i++){
      const l=226+85*i
      stamp(lit(i)?167:165,l,9)
      label(number(i),l+21,36,12,seat===i?'#ffd24c':'#c1bfb4')
    }
    if(p.packs){
      for(const [i,b] of Array.from(packs.children).entries()){
        const l=394+i*90,on=isOn(b)
        crop(l,7,43,39,()=>stamp(148,l,7))
        crop(l+43,7,43,39,()=>stamp(148,l+86-155,7))
        stamp(i?394:396,l+8,12,.79)
        label('配装 '+(i?'B':'A'),l+55,25,12,on?'#ffb736':'#ccc8bd')
        if(on||hot(b)){
          ctx.strokeStyle=on?'#e24624':'#e4decc';ctx.lineWidth=1
          ctx.strokeRect(l+8.5,13.5,69,24)
        }
      }
    }else if(total>1){
      prev.disabled=next.disabled=p.ready
      stamp(hot(prev)?152:151,393,8,65/155,34/40)
      stamp(hot(next)?149:148,510,8,65/155,34/40)
      label((page+1)+' / '+total,484,25,14,'#ffd377')
    }else{
      stamp(seat?394:396,464,10)
      label('战斗背包',509,28,15,'#e2bd7f','left')
    }
    // Continue using the five-column mission panel's original card
    // and ID chip. Do not shrink hit targets as campaign bags grow.
    const width=162
    for(const [index,b] of Array.from(body.children).entries()){
      const i=index-page*6
      b.hidden=i<0||i>=6
      if(b.hidden)continue
      const l=43+i%3*180,t=i<3?63:206
      const ammo=b.querySelector('small').textContent,chosen=isOn(b)
      box(b,l,t,width,128)
      stretch(180,l,t,width,0,79,28,22,128)
      const inside=width-18,cx=l+8+inside/2
      for(let j=0;j<inside;j+=56)
        crop(l+8+j,t+26,Math.min(56,inside-j),91,()=>stamp(180,l+j,t))
      fill(l+8,t+26,inside,91,'#10141a9f')
      if(chosen||hot(b))fill(l+8,t+26,inside,91,chosen?'#ecb94d21':'#7e8c902d')
      if(i<5)stamp([184,199,204,209,214][i],l,t)
      else{
        // Original mission art only numbers five frames. Retain its
        // shell and set later numbers with the stock gold HUD digits.
        stamp(184,l,t)
        fill(l+14,t+7,9,13,'#463120')
        stamp(433,l+14,t+8)
      }
      picture(b,cx,t+60,inside-14,56)
      digits(ammo,cx,t+98)
      if(ammo==='0')stamp(194,l+8-8*inside/61,t,inside/61,1)
      if(chosen||hot(b))stamp(chosen?190:191,l+8+inside-1,t+71,(inside-1)/60,1)
    }
    stamp(hot(back)?152:151,90,345);stamp(hot(go)?149:148,366,345)
    const name=p.locked?'双方就绪':hot(back)?'返回主页':p.ready?'取消准备':hot(go)?'准备就绪':p.otherReady?'队友就绪':'首发武器'
    label(name,305,363,14,p.ready?'#adcf6c':'#edbb62','center',102)
    label(round.n+' - '+round.s,305,380,11,'#d8d0bc')
  }
  return ()=>{
    if(x)supply();else missions()
    const msg=$('kitStatus').textContent
    if(msg.includes('不一致')){
      fill(0,H/2-18,W,36,'#150e08ec')
      label(msg,W/2,H/2,16,'#ffbe7e')
    }
  }
}
