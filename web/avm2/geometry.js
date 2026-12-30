export class Point {
  constructor(x=0,y=0){this.x=x;this.y=y}
  get length(){return Math.hypot(this.x,this.y)}
  add(p){return new Point(this.x+p.x,this.y+p.y)}
  subtract(p){return new Point(this.x-p.x,this.y-p.y)}
  equals(p){return !!p&&p.x===this.x&&p.y===this.y}
  offset(x,y){this.x+=x;this.y+=y}
  setTo(x,y){this.x=x;this.y=y}
  copyFrom(p){this.x=p.x;this.y=p.y}
  normalize(n){const len=this.length;if(len){this.x*=n/len;this.y*=n/len}}
  clone(){return new Point(this.x,this.y)}
  static distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
  static polar(r,angle){return new Point(Math.cos(angle)*r,Math.sin(angle)*r)}
  static interpolate(a,b,t){return new Point(a.x*t+b.x*(1-t),a.y*t+b.y*(1-t))}
}
export class Rectangle {
  constructor(x=0,y=0,width=0,height=0){this.setTo(x,y,width,height)}
  setTo(x,y,w,h){this.x=x;this.y=y;this.width=w;this.height=h}
  clone(){return new Rectangle(this.x,this.y,this.width,this.height)}
  get left(){return this.x}
  set left(v){this.width+=this.x-v;this.x=v}
  get top(){return this.y}
  set top(v){this.height+=this.y-v;this.y=v}
  get right(){return this.x+this.width}
  set right(v){this.width=v-this.x}
  get bottom(){return this.y+this.height}
  set bottom(v){this.height=v-this.y}
  get topLeft(){return new Point(this.x,this.y)}
  set topLeft(p){this.left=p.x;this.top=p.y}
  get bottomRight(){return new Point(this.right,this.bottom)}
  set bottomRight(p){this.right=p.x;this.bottom=p.y}
  get size(){return new Point(this.width,this.height)}
  set size(p){this.width=p.x;this.height=p.y}
  contains(x,y){return x>=this.x&&x<this.right&&y>=this.y&&y<this.bottom}
  containsPoint(p){return this.contains(p.x,p.y)}
  containsRect(r){return r.left>=this.left&&r.right<=this.right&&r.top>=this.top&&r.bottom<=this.bottom}
  equals(r){return this.x===r.x&&this.y===r.y&&this.width===r.width&&this.height===r.height}
  inflate(x,y){this.x-=x;this.y-=y;this.width+=x*2;this.height+=y*2}
  inflatePoint(p){this.inflate(p.x,p.y)}
  offset(x,y){this.x+=x;this.y+=y}
  offsetPoint(p){this.offset(p.x,p.y)}
  isEmpty(){return this.width<=0||this.height<=0}
  setEmpty(){this.setTo(0,0,0,0)}
  intersects(r){return r.right>this.x&&r.x<this.right&&r.bottom>this.y&&r.y<this.bottom}
  intersection(r){
    if(!this.intersects(r))return new Rectangle()
    const x=Math.max(this.x,r.x),y=Math.max(this.y,r.y)
    return new Rectangle(x,y,Math.min(this.right,r.right)-x,Math.min(this.bottom,r.bottom)-y)
  }
  union(r){
    if(this.isEmpty())return r.clone()
    if(r.isEmpty())return this.clone()
    const x=Math.min(this.x,r.x),y=Math.min(this.y,r.y)
    return new Rectangle(x,y,Math.max(this.right,r.right)-x,Math.max(this.bottom,r.bottom)-y)
  }
}
export class Matrix {
  constructor(a=1,b=0,c=0,d=1,tx=0,ty=0){this.setTo(a,b,c,d,tx,ty)}
  setTo(a,b,c,d,tx,ty){this.a=a;this.b=b;this.c=c;this.d=d;this.tx=tx;this.ty=ty}
  values(){return [this.a,this.b,this.c,this.d,this.tx,this.ty]}
  clone(){return new Matrix(this.a,this.b,this.c,this.d,this.tx,this.ty)}
  identity(){this.setTo(1,0,0,1,0,0)}
  translate(x,y){this.tx+=x;this.ty+=y}
  scale(x,y){this.a*=x;this.c*=x;this.tx*=x;this.b*=y;this.d*=y;this.ty*=y}
  rotate(theta){const a=Math.cos(theta),b=Math.sin(theta);this.concat(new Matrix(a,b,-b,a))}
  createBox(sx,sy,angle=0,tx=0,ty=0){this.identity();this.rotate(angle);this.scale(sx,sy);this.translate(tx,ty)}
  createGradientBox(w,h,rotation=0,x=0,y=0){this.createBox(w/1638.4,h/1638.4,rotation,x+w/2,y+h/2)}
  concat(m){
    const {a,b,c,d,tx,ty}=this
    this.setTo(m.a*a+m.c*b,m.b*a+m.d*b,m.a*c+m.c*d,m.b*c+m.d*d,m.a*tx+m.c*ty+m.tx,m.b*tx+m.d*ty+m.ty)
  }
  invert(){
    const {a,b,c,d,tx,ty}=this,t=a*d-b*c
    if(!t){this.identity();return}
    this.setTo(d/t,-b/t,-c/t,a/t,(c*ty-d*tx)/t,(b*tx-a*ty)/t)
  }
  transformPoint({x,y}){return new Point(this.a*x+this.c*y+this.tx,this.b*x+this.d*y+this.ty)}
  deltaTransformPoint({x,y}){return new Point(this.a*x+this.c*y,this.b*x+this.d*y)}
  bounds(r){
    const x0=r.x*this.a+this.c*r.y+this.tx,y0=r.x*this.b+this.d*r.y+this.ty
    const x1=r.width*this.a,x2=r.height*this.c,y1=r.width*this.b,y2=r.height*this.d
    return new Rectangle(x0+Math.min(x1,0)+Math.min(x2,0),y0+Math.min(y1,0)+Math.min(y2,0),Math.abs(x1)+Math.abs(x2),Math.abs(y1)+Math.abs(y2))
  }
}
export class ColorTransform {
  constructor(redMultiplier=1,greenMultiplier=1,blueMultiplier=1,alphaMultiplier=1,redOffset=0,greenOffset=0,blueOffset=0,alphaOffset=0){
    Object.assign(this,{redMultiplier,greenMultiplier,blueMultiplier,alphaMultiplier,redOffset,greenOffset,blueOffset,alphaOffset})
  }
  values(){return [this.redMultiplier,this.greenMultiplier,this.blueMultiplier,this.alphaMultiplier,this.redOffset,this.greenOffset,this.blueOffset,this.alphaOffset]}
  get color(){return this.redOffset<<16|this.greenOffset<<8|this.blueOffset}
  set color(v){this.redMultiplier=this.greenMultiplier=this.blueMultiplier=0;this.redOffset=v>>16&255;this.greenOffset=v>>8&255;this.blueOffset=v&255}
  concat(c){
    for(const k of ['red','green','blue','alpha']){
      this[k+'Offset']+=c[k+'Offset']*this[k+'Multiplier']
      this[k+'Multiplier']*=c[k+'Multiplier']
    }
  }
}
export const geometry={'flash.geom.Point':Point,'flash.geom.Matrix':Matrix,'flash.geom.Rectangle':Rectangle,'flash.geom.ColorTransform':ColorTransform}
