'use strict';
// A slot is an index into the local C2 weapon table, never a clip name,
// a piece of script, a stat multiplier, or a command for the other player.
(() => {
  const basic=Object.freeze([1,15,0,0,0,0]);
  const defaultBelt=Object.freeze([1,15,22,30,37,43]);
  const equipped=x=>x.every((n,i)=>n===basic[i])?defaultBelt.slice():x.slice();
  function accepts(catalog,j,id,rank=1){
    if(!Number.isSafeInteger(id)||id<0||id>61)return false;
    if(id===0)return j>=2&&j<6;
    if(!Object.hasOwn(catalog,id)||!C2.validRank(rank)||!C2.validRank(catalog[id].unlock)||catalog[id].unlock>rank)return false;
    const pistol=id>=8&&id<=18;
    return j===1?pistol:j===0?id===1||id===2:j>=2&&j<6&&id>2&&!pistol;
  }
  function valid(catalog,x,rank=1){
    // The stock picker rejects a repeated weapon in one inventory. An
    // empty slot may recur. Check every element, even for sparse JS arrays.
    if(!Array.isArray(x)||x.length!==6)return false;
    const seen=new Set();
    for(let j=0;j<6;j++){
      const id=x[j];
      if(!accepts(catalog,j,id,rank)||seen.has(id))return false;
      if(id)seen.add(id);
    }
    return true;
  }

  // One mission and two independently edited bags. The room's ordered
  // signalling channel carries only numeric IDs and decisions. 'field'
  // changes on every mission change (including A -> B -> A). A late ready
  // packet can never grant consent for a mission the guest hasn't seen.
  class Draft {
    constructor({host,catalog,mine,mission,rank=1,send,change,launch}){
      if(!valid(catalog,mine,rank)||host&&!C2.canPlay(rank,mission))throw Error('invalid weapon slots');
      Object.assign(this,{host,catalog,rank,send,change,launch});
      this.mine=mine.slice();this.mission=host?mission.slice():null;
      this.connect(false);
    }
    connect(on){
      this.connected=on;this.other=null;this.ack=this.rev=0;
      this.editing=this.ready=this.otherReady=this.locked=false;
      this.field=this.host?1:0;
      if(!this.host){this.mission=null;if(on)this.publish()}
    }
    begin(){
      if(!this.connected||this.locked||!this.mission)return false;
      const cancel=this.ready;
      this.editing=true;this.ready=false;
      if(cancel)this.publish();
      this.change();return true;
    }
    choose(level){
      if(!this.host||!this.editing||!this.connected||this.locked||!C2.canPlay(this.rank,level))return false;
      if(this.mission.join()===level.join())return true;
      this.field++;this.mission=level.slice();
      this.ready=this.otherReady=false;
      this.publish();this.change();return true;
    }
    finish(slots){
      if(!this.connected||!this.editing||this.locked||!this.mission||!valid(this.catalog,slots,this.rank))return false;
      this.mine=slots.slice();this.editing=false;this.ready=true;
      this.publish();this.change();return true;
    }
    get team(){return this.host?[this.mine,this.other]:[this.other,this.mine]}
    get busy(){return !this.otherReady}
    get agreed(){
      return this.connected&&!this.locked&&this.ready&&this.otherReady&&!!this.other&&
        !this.editing&&this.rev>0&&this.ack===this.rev;
    }
    publish(){
      this.ack=0;
      if(!this.connected)return;
      if(!this.host)this.send(['pick',this.mine,this.ready?this.field:0]);
      else if(this.other)this.send(['roster',++this.rev,...this.team,this.mission,this.rank,this.field,this.ready,this.otherReady]);
    }
    start(){
      if(!this.host||!this.agreed)return false;
      this.locked=true;this.send(['lock',this.rev]);this.change();return true;
    }
    receive(m){
      if(!this.connected||!Array.isArray(m))return;
      const [op,k,a,b,level,rank,field,hostOK,guestOK]=m;
      if(this.host){
        if(op==='pick'&&m.length===3&&valid(this.catalog,k,this.rank)&&Number.isSafeInteger(a)&&a>=0&&a<=this.field){
          this.other=k.slice();this.otherReady=a===this.field;
          this.locked=false;this.publish();
        }else if(op==='seen'&&m.length===2&&k===this.rev&&this.other&&this.ready&&this.otherReady){
          this.ack=k;
        }else if(op==='ok'&&m.length===2&&k===this.rev&&this.locked&&k===this.ack&&this.ready&&this.otherReady){
          this.connected=false;this.launch(this.team);return;
        }else return;
      }else{
        if(this.locked)return;
        if(op==='roster'&&m.length===9&&rank===this.rank&&Number.isSafeInteger(k)&&k>this.rev&&
           valid(this.catalog,a,rank)&&valid(this.catalog,b,rank)&&C2.canPlay(rank,level)&&
           Number.isSafeInteger(field)&&field>0&&field>=this.field&&typeof hostOK==='boolean'&&typeof guestOK==='boolean'){
          if(field===this.field&&this.mission.join()!==level.join())return;
          if(field!==this.field){
            // Keep the guest's in-progress weapon selection on screen.
            if(this.ready)this.editing=true;
            this.ready=false;this.field=field;
          }
          this.rev=k;this.ack=0;this.other=a.slice();this.otherReady=hostOK;this.mission=level.slice();
          if(this.ready&&hostOK&&guestOK&&b.join()===this.mine.join()){
            this.ack=k;this.send(['seen',k]);
          }
        }else if(op==='lock'&&m.length===2&&k===this.rev&&this.agreed){
          this.locked=true;this.send(['ok',k]);
        }else return;
      }
      this.change();
    }
  }
  Object.assign(window.C2,{basic,equipped,accepts,validKit:valid,Draft});
})();
