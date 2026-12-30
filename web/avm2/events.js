// Registration, capture, target and bubbling are local to one simulation.
// Each listener sees a stable, ordered registration list for this phase.
export class GameEvent {
  constructor(type,bubbles=false,cancelable=false) {GameEvent.initNative(this,type,bubbles,cancelable)}
  static initNative(o,type,bubbles=false,cancelable=false) {
    Object.assign(o,{type,bubbles,cancelable,target:null,currentTarget:null,eventPhase:2,stopped:false,immediate:false,prevented:false})
  }
  stopPropagation(){this.stopped=true}
  stopImmediatePropagation(){this.stopped=true;this.immediate=true}
  preventDefault(){if(this.cancelable)this.prevented=true}
  isDefaultPrevented(){return !!this.prevented}
  clone(){return Object.assign(new this.constructor(this.type),this)}
  updateAfterEvent(){}
}
Object.assign(GameEvent,{ADDED:'added',ADDED_TO_STAGE:'addedToStage',REMOVED:'removed',REMOVED_FROM_STAGE:'removedFromStage',
  ENTER_FRAME:'enterFrame',FRAME_CONSTRUCTED:'frameConstructed',EXIT_FRAME:'exitFrame',COMPLETE:'complete',
  CHANGE:'change',INIT:'init',SOUND_COMPLETE:'soundComplete',RESIZE:'resize',DEACTIVATE:'deactivate',
  ACTIVATE:'activate',OPEN:'open',UNLOAD:'unload',RENDER:'render',CLOSE:'close',SELECT:'select',MOUSE_LEAVE:'mouseLeave'})
export class MouseEvent extends GameEvent {
  constructor(type,bubbles=true,cancelable=false,x=0,y=0,relatedObject=null,ctrlKey=false,altKey=false,shiftKey=false,buttonDown=false,delta=0){
    super(type,bubbles,cancelable)
    Object.assign(this,{localX:x,localY:y,stageX:x,stageY:y,relatedObject,ctrlKey,altKey,shiftKey,buttonDown,delta})
  }
}
Object.assign(MouseEvent,{CLICK:'click',DOUBLE_CLICK:'doubleClick',MOUSE_DOWN:'mouseDown',MOUSE_UP:'mouseUp',
 MOUSE_MOVE:'mouseMove',MOUSE_OUT:'mouseOut',MOUSE_OVER:'mouseOver',ROLL_OUT:'rollOut',ROLL_OVER:'rollOver',MOUSE_WHEEL:'mouseWheel'})
export class KeyboardEvent extends GameEvent {
  constructor(type,bubbles=true,cancelable=false,charCode=0,keyCode=0,keyLocation=0,ctrlKey=false,altKey=false,shiftKey=false){
    super(type,bubbles,cancelable);Object.assign(this,{charCode,keyCode,keyLocation,ctrlKey,altKey,shiftKey})
  }
}
Object.assign(KeyboardEvent,{KEY_DOWN:'keyDown',KEY_UP:'keyUp'})
export class ProgressEvent extends GameEvent {
  constructor(type,b=false,c=false,bytesLoaded=0,bytesTotal=0){super(type,b,c);Object.assign(this,{bytesLoaded,bytesTotal})}
}
ProgressEvent.PROGRESS='progress'
export class TimerEvent extends GameEvent {}
Object.assign(TimerEvent,{TIMER:'timer',TIMER_COMPLETE:'timerComplete'})
export class Dispatcher {
  constructor(){
    Object.defineProperty(this,'$listeners',{value:new Map()})
  }
  addEventListener(type,fn,capture=false,priority=0,weak=false) {
    if(typeof fn!=='function')throw TypeError('Invalid listener '+type)
    const list=this.$listeners.get(type)||[]
    if(list.some(x=>x.fn===fn&&x.capture===capture))return
    list.push({fn,capture,priority});list.sort((a,b)=>b.priority-a.priority)
    this.$listeners.set(type,list)
    this.$watch?.(type,true)
  }
  removeEventListener(type,fn,capture=false) {
    const list=this.$listeners.get(type)
    if(!list)return
    const idx=list.findIndex(x=>x.fn===fn&&x.capture===capture)
    if(idx>=0)list.splice(idx,1)
    if(!list.length) { this.$listeners.delete(type);this.$watch?.(type,false) }
  }
  hasEventListener(type){return this.$listeners.has(type)}
  willTrigger(type){for(let p=this;p;p=p.parent)if(p.hasEventListener(type))return true;return false}
  $emit(evt,phase){
    const listeners=this.$listeners.get(evt.type)
    if(!listeners?.length)return
    evt.currentTarget=this;evt.eventPhase=phase
    if(evt instanceof MouseEvent&&this.globalToLocal){
      const pos=this.globalToLocal({x:evt.stageX,y:evt.stageY})
      evt.localX=pos.x;evt.localY=pos.y
    }
    for(const entry of listeners.slice()) {
      if(entry.capture!==(phase===1)||!listeners.includes(entry)) continue
      entry.fn.call(this,evt)
      if(evt.immediate)return
    }
  }
  dispatchEvent(event) {
    const evt=event.target&&event.target!==this?event.clone():event
    evt.target=this
    if(!evt.bubbles){this.$emit(evt,2);return !evt.prevented}
    const chain=[]
    for(let p=this.parent;p;p=p.parent)chain.push(p)
    for(let k=chain.length-1;k>=0&&!evt.stopped;k--)chain[k].$emit(evt,1)
    if(!evt.stopped)this.$emit(evt,2)
    for(let k=0;k<chain.length&&!evt.stopped;k++)chain[k].$emit(evt,3)
    return !evt.prevented
  }
}
export const events={
 'flash.events.Event':GameEvent,'flash.events.MouseEvent':MouseEvent,'flash.events.KeyboardEvent':KeyboardEvent,
 'flash.events.EventDispatcher':Dispatcher,'flash.events.TimerEvent':TimerEvent,'flash.events.ProgressEvent':ProgressEvent,
 'flash.events.AsyncErrorEvent':class AsyncErrorEvent extends GameEvent {},
 'flash.events.StatusEvent':class StatusEvent extends GameEvent {}
}
