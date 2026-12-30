import {events,Dispatcher,GameEvent} from './events.js'
import {Matrix,Point,ColorTransform,Rectangle,geometry} from './geometry.js'

const DEG=Math.PI/180
const limit=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const pathTo=(o,reference)=>{
  const m=new Matrix()
  for(let p=o;p&&p!==reference;p=p.parent)m.concat(p.$m)
  if(reference && !reference.contains(o)){
    const inverse=pathTo(reference,null)
    inverse.invert();m.concat(inverse)
  }
  return m
}
export function rectangle(b) {
  if(!b)return new Rectangle()
  return new Rectangle(b[0],b[1],b[2]-b[0],b[3]-b[1])
}
function rgba(n,opacity){return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+opacity+')'}
function dispatchAcross(obj,event) {
  if (obj.hasEventListener(event)) obj.dispatchEvent(new GameEvent(event))
  for(const c of obj.$children.slice()) dispatchAcross(c,event)
}
class Graphics {
  constructor(){this.clear()}
  clear(){this.ops=[];this.rect=null;this.fill=null;this.line=null}
  point(x,y) {
    const b=new Rectangle(x,y,0.01,0.01)
    this.rect=this.rect?this.rect.union(b):b
  }
  lineStyle(width=NaN,color=0,alpha=1){this.ops.push(['stroke',width,rgba(color,alpha)])}
  beginFill(color,alpha=1){this.ops.push(['fill',rgba(color,alpha)])}
  beginBitmapFill(b,m,repeat=true,smooth=false){this.ops.push(['image',b,m,repeat,smooth])}
  beginGradientFill(type,colors,alpha,ratios,m){this.ops.push(['gradient',type,colors,alpha,ratios,m])}
  endFill(){this.ops.push(['end'])}
  moveTo(x,y){this.point(x,y);this.ops.push(['moveTo',x,y])}
  lineTo(x,y){this.point(x,y);this.ops.push(['lineTo',x,y])}
  curveTo(a,b,c,d){this.point(c,d);this.ops.push(['quadraticCurveTo',a,b,c,d])}
  drawRect(x,y,w,h){this.point(x,y);this.point(x+w,y+h);this.ops.push(['rect',x,y,w,h])}
  drawRoundRect(x,y,w,h,dx,dy){this.point(x,y);this.point(x+w,y+h);this.ops.push(['roundRect',x,y,w,h,(dx||0)/2])}
  drawCircle(x,y,r){this.point(x-r,y-r);this.point(x+r,y+r);this.ops.push(['arc',x,y,r,0,Math.PI*2])}
  drawEllipse(x,y,w,h){this.point(x,y);this.point(x+w,y+h);this.ops.push(['ellipse',x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2])}
  clipPath(mask,owner){
    // Runtime polygons, including breakable building pieces, have an
    // arbitrary outline. Project their paths into the painted object's
    // coordinates, even when the mask is its own child.
    if(!this.ops.length||mask.$children.length)return null
    const outline=new Path2D()
    let paint=false,traced=false
    for(const [op,...a] of this.ops){
      if(op==='fill'||op==='image'||op==='gradient'){paint=true;continue}
      if(op==='end'){paint=false;continue}
      if(!paint||op==='stroke')continue
      outline[op](...a)
      if(op!=='moveTo')traced=true
    }
    if(!traced)return null
    const path=new Path2D()
    path.addPath(outline,new DOMMatrix(pathTo(mask,owner).values()))
    return path
  }
  draw(ctx){
    let fill=false,stroke=false
    const flush=()=>{if(fill)ctx.fill();if(stroke)ctx.stroke();ctx.beginPath()}
    ctx.beginPath()
    for(const [op,...a] of this.ops){
      if(op==='fill'){flush();fill=true;ctx.fillStyle=a[0]}
      else if(op==='stroke'){flush();stroke=Number.isFinite(a[0]);ctx.lineWidth=a[0]||1;ctx.strokeStyle=a[1]}
      else if(op==='end'){flush();fill=false}
      else if(op==='image'){
        flush();const pat=ctx.createPattern(a[0].canvas,a[2]?'repeat':'no-repeat')
        if(pat&&a[1])pat.setTransform(new DOMMatrix(a[1].values()))
        if(pat){fill=true;ctx.fillStyle=pat}
      }else if(op==='gradient'){
        flush();const [type,cs,as,rs,m]=a
        const g=type==='radial'?ctx.createRadialGradient(m.tx,m.ty,0,m.tx,m.ty,Math.abs(819.2*m.a)||1):ctx.createLinearGradient(m.tx-m.a*819.2,m.ty-m.b*819.2,m.tx+m.a*819.2,m.ty+m.b*819.2)
        cs.forEach((color,i)=>g.addColorStop(limit(rs[i]/255,0,1),rgba(color,as[i])))
        fill=true;ctx.fillStyle=g
      }else ctx[op](...a)
    }
    flush()
  }
}
class Transform {
  constructor(target){this.o=target}
  get matrix(){return this.o.$m.clone()}
  set matrix(m){this.o.$matrix(m)}
  get colorTransform(){return new ColorTransform(...this.o.$cx.values())}
  set colorTransform(c){this.o.$cx=new ColorTransform(...c.values())}
  get concatenatedMatrix(){return pathTo(this.o,null)}
  get concatenatedColorTransform(){
    let c=this.colorTransform
    for(let p=this.o.parent;p;p=p.parent){const old=c;c=p.transform.colorTransform;c.concat(old)}
    return c
  }
  get pixelBounds(){return this.o.getBounds(null)}
}
export function nativeDisplay(world) {
  let serial=0
  class DisplayObject extends Dispatcher {
    constructor() {
      super()
      this.$m=new Matrix()
      this.$sx=1;this.$sy=1;this.$r=0;this.$cx=new ColorTransform()
      this.$children=[];this.$name='instance'+(++serial);this.$parent=null;this.$symbol=null
      this.$hidden=false;this.$mask=null;this.$masked=null;this.$scroll=null
      this.$filters=[];this.$transform=new Transform(this)
      this.$world=world
      this.blendMode='normal';this.cacheAsBitmap=false;this.opaqueBackground=null
    }
    $watch(name,enable){world.watch?.(this,name,enable)}
    get name(){return this.$name}
    set name(v){this.$name=String(v)}
    get parent(){return this.$parent}
    get stage(){
      for(let p=this;p;p=p.$parent)if(p.$stage)return p
      return this.$root?world.stage:null
    }
    get root(){
      for(let p=this;p;p=p.$parent)if(p.$root)return p
      return this.stage?world.root:null
    }
    get loaderInfo(){return this.$loaderInfo||world.info}
    get mouseX(){return this.globalToLocal(world.pointer||new Point()).x}
    get mouseY(){return this.globalToLocal(world.pointer||new Point()).y}
    get x(){return this.$m.tx}
    set x(v){this.$m.tx=+v}
    get y(){return this.$m.ty}
    set y(v){this.$m.ty=+v}
    get rotation(){return this.$r}
    set rotation(v){this.$r=((v+180)%360+360)%360-180;this.$sync()}
    get scaleX(){return this.$sx}
    set scaleX(v){this.$sx=+v;this.$sync()}
    get scaleY(){return this.$sy}
    set scaleY(v){this.$sy=+v;this.$sync()}
    get transform(){return this.$transform}
    set transform(v){this.$matrix(v.matrix);this.$transform.colorTransform=v.colorTransform}
    get visible(){return !this.$hidden}
    set visible(v){this.$hidden=!v}
    get alpha(){return this.$cx.alphaMultiplier}
    set alpha(v){this.$cx.alphaMultiplier=+v}
    get mask(){return this.$mask}
    set mask(o){if(this.$mask)this.$mask.$masked=null;this.$mask=o;if(o)o.$masked=this}
    get filters(){return this.$filters.slice()}
    set filters(a){this.$filters=a?.slice()||[]}
    get scrollRect(){return this.$scroll?.clone()||null}
    set scrollRect(v){this.$scroll=v?.clone()||null}
    get width(){return this.$m.bounds(this.$bounds()).width}
    set width(v){const w=this.$bounds().width;if(w)this.scaleX=v/w}
    get height(){return this.$m.bounds(this.$bounds()).height}
    set height(v){const h=this.$bounds().height;if(h)this.scaleY=v/h}
    $sync(){
      const m=this.$m,rad=DEG*this.$r,c=Math.cos(rad),s=Math.sin(rad)
      m.a=this.$sx*c;m.b=this.$sx*s;m.c=-this.$sy*s;m.d=this.$sy*c
    }
    $matrix(m) {
      this.$m=m.clone()
      this.$sx=Math.hypot(m.a,m.b);this.$sy=Math.hypot(m.c,m.d)
      if(m.a*m.d-m.b*m.c<0)this.$sy*=-1
      this.$r=Math.atan2(m.b,m.a)/DEG
    }
    $bounds() {
      let box=this.$box?.clone()||new Rectangle()
      if (this.$graphics?.rect)box=box.union(this.$graphics.rect)
      for(const c of this.$children){
        const b=c.$m.bounds(c.$bounds())
        if(!b.isEmpty())box=box.union(b)
      }
      return this.$scroll?box.intersection(this.$scroll):box
    }
    getBounds(target){return target===this?this.$bounds():pathTo(this,target).bounds(this.$bounds())}
    getRect(target){return this.getBounds(target)}
    localToGlobal(p){return pathTo(this,null).transformPoint(p)}
    globalToLocal(p){const m=pathTo(this,null);m.invert();return m.transformPoint(p)}
    hitTestPoint(x,y,shape=false){
      const p=this.globalToLocal({x,y})
      if(!this.$bounds().contains(p.x,p.y))return false
      if(shape&&world.hit)return !!world.hit(this,p)
      return true
    }
    hitTestObject(o){return o!=null&&this.getBounds(null).intersects(o.getBounds(null))}
    contains(o){for(let p=o;p;p=p.$parent)if(p===this)return true;return false}
    toString(){return '[object '+this.constructor.name+']'}
  }
  class InteractiveObject extends DisplayObject {
    constructor(){super();this.mouseEnabled=true;this.tabEnabled=false;this.doubleClickEnabled=false}
  }
  class DisplayObjectContainer extends InteractiveObject {
    constructor(){super();this.mouseChildren=true;this.tabChildren=true}
    get numChildren(){return this.$children.length}
    getChildAt(i){return this.$children[i]??null}
    getChildByName(s){return this.$children.find(o=>o.name===s)??null}
    getChildIndex(c){return this.$children.indexOf(c)}
    addChild(c){return this.addChildAt(c,this.numChildren)}
    addChildAt(c,i){
      if(!c||c===this||c.contains?.(this))throw TypeError('Invalid child in '+this.name)
      if(c.$parent===this){this.setChildIndex(c,Math.min(i,this.numChildren-1));return c}
      if(c.$parent)c.$parent.removeChild(c)
      c.$parent=this
      this.$children.splice(limit(i,0,this.numChildren),0,c)
      if(c.willTrigger('added'))c.dispatchEvent(new GameEvent('added',true))
      if(this.stage)dispatchAcross(c,'addedToStage')
      return c
    }
    removeChild(c) {
      const i=this.$children.indexOf(c)
      if(i<0)return c
      if(c.willTrigger('removed'))c.dispatchEvent(new GameEvent('removed',true))
      if(this.stage)dispatchAcross(c,'removedFromStage')
      const idx=this.$children.indexOf(c)
      if(idx>=0)this.$children.splice(idx,1)
      if(c.$parent===this)c.$parent=null
      return c
    }
    removeChildAt(i){return this.removeChild(this.getChildAt(i))}
    removeChildren(first=0,last=this.numChildren-1){for(let i=Math.min(last,this.numChildren-1);i>=first;i--)this.removeChildAt(i)}
    setChildIndex(c,i){const p=this.getChildIndex(c);if(p<0)return;this.$children.splice(p,1);this.$children.splice(i,0,c)}
    swapChildren(a,b){this.swapChildrenAt(this.getChildIndex(a),this.getChildIndex(b))}
    swapChildrenAt(i,j){const list=this.$children;if(i>=0&&j>=0)[list[i],list[j]]=[list[j],list[i]]}
    getObjectsUnderPoint(p){return this.$children.filter(c=>c.hitTestPoint(p.x,p.y,true))}
  }
  class Sprite extends DisplayObjectContainer {
    constructor(){super();this.buttonMode=false;this.useHandCursor=true;this.hitArea=null}
    get graphics(){return this.$graphics??=new Graphics()}
    startDrag(lock=false,bounds=null){world.drag={item:this,lock,bounds}}
    stopDrag(){world.drag=null}
  }
  class Shape extends DisplayObject {get graphics(){return this.$graphics??=new Graphics()}}
  class FrameLabel {constructor(name,frame){this.name=name;this.frame=frame}}
  class MovieClip extends Sprite {
    constructor(){
      super()
      this.$frame=1;this.$scripts=new Map();this.$playing=true;this.$labels=[];this.$frames=1;this.$track=null
    }
    get currentFrame(){return this.$frame}
    get totalFrames(){return this.$frames}
    get framesLoaded(){return this.$frames}
    get currentLabels(){return this.$labels.slice()}
    get currentLabel(){return this.$labels.findLast(x=>x.frame<=this.$frame)?.name??null}
    get currentFrameLabel(){return this.$labels.find(x=>x.frame===this.$frame)?.name??null}
    get isPlaying(){return this.$playing}
    stop(){this.$playing=false}
    play(){this.$playing=true}
    gotoAndPlay(frame){this.$seek(frame,true)}
    gotoAndStop(frame){this.$seek(frame,false)}
    nextFrame(){this.$seek(Math.min(this.totalFrames,this.currentFrame+1),false)}
    prevFrame(){this.$seek(Math.max(1,this.currentFrame-1),false)}
    $seek(frame,playing){
      const to=Number.isNaN(+frame)?this.$labels.find(l=>l.name===frame)?.frame:+frame
      if(to==null)return
      this.$playing=playing
      const f=limit(to|0,1,this.$frames)
      if(f!==this.$frame||this.$first)world.seek?.(this,f)
    }
    addFrameScript(...items){
      for(let i=0;i<items.length;i+=2) {
        const n=+items[i]+1
        if(items[i+1])this.$scripts.set(n,items[i+1])
        else this.$scripts.delete(n)
      }
    }
  }
  class Stage extends DisplayObjectContainer {
    constructor(width,height,rate){
      super();this.$stage=true;this.stageWidth=width;this.stageHeight=height;this.frameRate=rate
      this.quality='high';this.scaleMode='noScale';this.align='TL';this.displayState='normal';this.focus=null
    }
    invalidate(){}
  }
  class SimpleButton extends InteractiveObject {
    constructor(upState=null,overState=null,downState=null,hitTestState=null) {
      super();Object.assign(this,{upState,overState,downState,hitTestState,enabled:true,useHandCursor:true})
    }
  }
  class TextFormat {
    constructor(font=null,size=null,color=null,bold=null,italic=null,underline=null,url=null,target=null,align=null,leftMargin=null,rightMargin=null,indent=null,leading=null){
      Object.assign(this,{font,size,color,bold,italic,underline,url,target,align,leftMargin,rightMargin,indent,leading})
    }
  }
  class TextField extends InteractiveObject {
    constructor(){
      super();this.$box=new Rectangle(0,0,100,100)
      this.$format=new TextFormat('Arial',12,0)
      this.$text='';this.selectable=true;this.autoSize='none';this.wordWrap=false;this.multiline=false
    }
    get text(){return this.$text}
    set text(v){this.$text=v==null?'':String(v);this.$dirty=true}
    set htmlText(v){this.$html=v;this.text=String(v).replace(/<br\s*\/?>/ig,'\n').replace(/<[^>]+>/g,'')}
    get htmlText(){return this.$html??this.text}
    get textColor(){return this.$format.color}
    set textColor(v){this.$format.color=v;this.$dirty=true}
    get defaultTextFormat(){return Object.assign(new TextFormat(),this.$format)}
    set defaultTextFormat(f){this.setTextFormat(f)}
    setTextFormat(f){for(const [k,v] of Object.entries(f))if(v!=null)this.$format[k]=v;this.$dirty=true}
    getTextFormat(){return this.defaultTextFormat}
    get length(){return this.$text.length}
    get textWidth(){return Math.max(...this.text.split('\n').map(l=>Array.from(l).reduce((n,c)=>n+(c.charCodeAt(0)>=256?1:.56)*this.$format.size,0)))}
    get textHeight(){return this.text.split('\n').length*(this.$format.size+3)}
    get width(){return this.$box.width}
    set width(w){this.$box.width=w}
    get height(){return this.$box.height}
    set height(h){this.$box.height=h}
    appendText(v){this.text+=v}
    setSelection(a,b){this.selectionBeginIndex=a;this.selectionEndIndex=b}
  }
  const classes={Graphics,DisplayObject,InteractiveObject,DisplayObjectContainer,Shape,Sprite,MovieClip,SimpleButton,FrameLabel,Stage,TextField,TextFormat}
  world.classes=classes
  return {...events,...geometry,...Object.fromEntries(Object.entries(classes).map(([name,value])=>['flash.'+(name.startsWith('Text')?'text':'display')+'.'+name,value])),
    'flash.display.StageDisplayState':{FULL_SCREEN:'fullScreen',NORMAL:'normal'},
    'flash.display.BlendMode':{NORMAL:'normal',SCREEN:'screen',ADD:'add',MULTIPLY:'multiply',ERASE:'erase',LAYER:'layer'},
    'flash.text.TextFormatAlign':{LEFT:'left',RIGHT:'right',CENTER:'center'},
    'flash.text.GridFitType':{PIXEL:'pixel',SUBPIXEL:'subpixel'},
    'flash.text.AntiAliasType':{ADVANCED:'advanced',NORMAL:'normal'}
  }
}
