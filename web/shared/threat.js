// One table per host. Keys disappear with defeated enemies and do not cross
// a section boundary. Targets change only at decision points, never mid-shot.
export class ThreatTable {
  constructor(rate) {
    this.rate=rate
    this.entries=new WeakMap()
  }
  damage(unit,slot,damage,now) {
    if (!unit || (slot!==1 && slot!==2)) return
    const t=this.sample(unit,now)
    const i=slot-1
    t.hate[i]=Math.min(260,t.hate[i]+38+Math.min(66,Math.sqrt(Math.max(0,damage||0))*6))
  }
  sample(unit,now) {
    let t=this.entries.get(unit)
    if (!t || now<t.at) {
      t={at:now,since:now,slot:0,hate:[0,0]}
      this.entries.set(unit,t)
    }
    if (now>t.at) {
      const decay=2**((t.at-now)/(this.rate*1.15))
      t.hate[0]*=decay
      t.hate[1]*=decay
      t.at=now
    }
    return t
  }
  select(unit,now,d1,d2,preferred=0,boss=false) {
    const t=this.sample(unit,now),age=now-t.since
    const alive=[Number.isFinite(d1),Number.isFinite(d2)]
    const current=t.slot||preferred
    if (!alive[0]&&!alive[1]) return 0
    let next=alive[0]?1:2
    if (alive[0]&&alive[1]) {
      if (t.slot && age<this.rate*(boss?.65:.36)) return t.slot
      const score=[d1-t.hate[0],d2-t.hate[1]]
      if (current) score[current-1]-=36
      if (boss && current && age>=this.rate*3.2 && Math.abs(d1-d2)<=185)
        score[current-1]+=Math.min(210,90+(age/this.rate-3.2)*57)
      next=score[1]<score[0]?2:1
    }
    if (t.slot!==next) {t.slot=next;t.since=now}
    return t.slot
  }
}
