import {lifeDisplay} from './life-display.js'
import {poses} from './poses.js'
import {supplies} from './supplies.js'
import {interactions} from './interactions.js'
import {bridge} from './bridge.js'
import {feedback} from './feedback.js'
import {combat} from './combat.js'
import {directSeats} from './local.js'
import {together} from './together.js'
import {ThreatTable} from '../shared/threat.js'

export function installDuo(w) {
  const isX=w.game==='x'
  const rules=w.rules={w,isX,before:[],after:[],threats:new ThreatTable(w.rate)}
  const bind=(label,id,fn)=>{
    const hooks=w.hooks[label]??={}
    const prior=hooks[id]
    hooks[id]=prior?(o,a,go,u)=>fn(o,a,()=>prior(o,a,go,u),u):fn
  }
  rules.hook=(id,fn)=>bind(isX?'C2x':'C3',id,fn)
  rules.on=(cls,key,fn)=>{
    const def=w.domain.defs.get(cls)
    const entry=def?.statics.find(row=>row[0]===key&&row[1]===1)
    if(!entry)throw Error('Unavailable shared method '+cls+'.'+key)
    bind('Adapter',entry[2],fn)
  }
  rules.live=p=>!!p&&!!rules.life?.first&&!rules.life.down(p)&&
    (isX?p.myHp>0:p.parent!=null&&rules.life.hp(p)>0)
  rules.scrolling=()=>!isX&&rules.mounts.scrolling()
  rules.on('Duo','attach',(o,a,go)=>{
    Object.assign(rules,{duo:w.resolve('Duo'),link:w.resolve('Link'),life:w.resolve('Life'),
      mounts:w.resolve('Mounts'),seats:w.resolve('Seats')})
    return go()
  })
  together(rules)
  combat(rules)
  feedback(rules)
  interactions(rules)
  bridge(rules)
  supplies(rules)
  poses(rules)
  lifeDisplay(rules)
  if(w.options.local)directSeats(rules)
  return rules
}
