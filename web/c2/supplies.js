import {canRefill,refill} from '../shared/rules.js'

export function magazines(p) {
  const out=[]
  for(let i=0;i<6;i++){
    const pair=p.gun_amr?.[i]
    // C2 stores an unlimited knife or pistol as a 99999 round magazine.
    if(!pair||!p.gun_array?.[i]||pair[1]>=99999)continue
    out.push({count:pair[0],capacity:pair[1],equipped:i===p.gun_point,write:n=>pair[0]=n})
  }
  return out
}
export function needsSupplies(p){return canRefill(magazines(p))}

// Leave the spring-out, landing, animation and expiry timeline intact.
// Only replace the contact callback of a normal ammunition box.
export function registerCrate(r,item){
  if(item.coCrate||item.type!=null||item.linkLabel!=='各种奖励'||!item.timerBomb||
     !item.find_player||r.game_infiammo||r.gameMode===2)return
  item.coCrate=true
  item.find_player=function(){
    this.onEnterFrame=function(){
      if(r.game_paused||this.consumed)return
      r.enemy_check_ground(this)
      const p=this.targeter
      if(p?.live&&refill(magazines(p))){
        this.consumed=this.taken=true
        p.pickups++
        r.adjust_current_amr(p,false)
        this.gotoAndPlay('go')
        this.full_hint_mc?.removeMovieClip()
        this.remove_mc?.removeMovieClip()
        this._alpha=100
        r.play_soundAction('补充弹药')
        delete this.onEnterFrame
        return
      }
      r.present_disappear(this,250)
    }
  }
}
export function dropRules(r) {
  // pre1...pre9 are score-only trinkets on the campaign table.
  // Keep food, ammunition, actual weapons and survival currency intact.
  const present=r.add_present
  r.add_present=function(owner,label,...args){
    if(r.gameMode===1&&/^pre[1-9]$/.test(label))return
    return present.call(this,owner,label,...args)
  }
}
