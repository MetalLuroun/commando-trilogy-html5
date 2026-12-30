import {canRefill,refill} from '../shared/rules.js'

// X stores a pickup by reference in the active seat's bag. Keep the
// negative unlimited counter and the slot/tier metadata exactly as issued.
export function beltX(s,p) {
  const seat=p===s.duo.p2?s.seats.two:s.seats.one
  return (seat?.bag||[]).map(row=>({
    count:row[1],capacity:row[2],equipped:row[0]===p?._data?.weaponOrder,
    write:n=>row[1]=n
  }))
}
export function belt3(s,weapon) {
  const store=s.w.resolve('Inventory'),out=[],seen=new Set()
  for(const info of weapon._weapon_all_info||[]){
    if(!info)continue
    for(const mag of [info,store.paired(info)]){
      if(!mag||seen.has(mag))continue
      seen.add(mag)
      out.push({
        count:mag.bullet_total_nonce,capacity:mag.bullet_max,
        equipped:info===weapon._r_weapon_info||mag===weapon._l_weapon_info,
        write:n=>mag.bullet_total_nonce=n
      })
    }
  }
  return out
}
export function supplies(s){
  const {hook,on}=s
  if(s.isX){
    // Reinforcements share one treasury. Both seats can call them and
    // simultaneous presses spend only once, even when the guest leads.
    on('Seats','input',(o,args,go)=>{
      if(!s.link?.host||!s.duo?.active||!s.life.first)return go()
      const a=s.seats
      if(!s.live(s.duo.p1)&&args[0]){
        const row=args[0].split(',')
        row[0]=Number(row[0])&~128
        args[0]=row.join(',')
      }
      const result=go()
      const ordered=(a.bits1&128)&&!(a.prev1&128)
      if(!ordered&&(a.bits2&128)&&!(a.prev2&128)&&s.live(s.duo.p2))s.duo.doc.sysConter.buyAllied()
      return result
    })
    on('Seats','needsAmmo',(o,[p],go)=>s.duo.active?canRefill(beltX(s,p)):go())
    hook(1329,(box,args,go)=>{
      if(!s.duo?.active||box.items?.currentLabel?.split('_')[0]!=='bullet')return go()
      const g=s.duo.g,p=g.hero
      if(!s.link.host||!s.live(p)||box.$usedAmmo||!refill(beltX(s,p)))return
      box.$usedAmmo=true
      g.itemNum++
      p.updateCurrentBulletUI()
      g.removeEnterFrame(box)
      box.gotoAndPlay('go')
      g.playSound('手枪上子弹',0)
    })
  }else{
    // Returning true lets the native pickup play its own sound and exit.
    // A weapon drop uses setNewWeapon instead and keeps its original rules.
    hook(222,(weapon,args,go)=>{
      if(!s.duo?.active||!s.life?.first)return go()
      const store=s.w.resolve('Inventory')
      for(const second of [false,true]){
        if(store.body(second)?.getWeapon?.()!==weapon)continue
        const actor=second?s.duo.p2:s.duo.p1
        return s.link.host&&s.live(actor)&&refill(belt3(s,weapon))>0
      }
      return go()
    })
  }
}
