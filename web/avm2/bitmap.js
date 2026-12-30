import {Point,Rectangle,Matrix} from './geometry.js'

function surface(w,h){
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h)
  if(typeof document!=='undefined'){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
  return null
}
function rgba(n,alpha){return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+(alpha?(n>>>24)/255:1)+')'}
// A runtime Bitmap can be painted into another BitmapData as a collision
// stencil. Transform source RGBA before blending, never the destination.
// In particular, opaque white and transparent holes have different
// physical meanings on a fallen section of scenery.
export function paintBitmap(ctx,source,cx) {
  const image=source.canvas
  if(!cx){ctx.drawImage(image,0,0);return}
  const [r,g,b,a,ro,go,bo,ao]=cx
  const opacity=Math.max(0,Math.min(1,a))
  if(!ao&&a<=1&&r===1&&g===1&&b===1&&!ro&&!go&&!bo){
    ctx.globalAlpha*=opacity
    ctx.drawImage(image,0,0)
    return
  }
  const w=source.width,h=source.height
  if(!w||!h)return
  const temp=surface(w,h),c=temp?.getContext('2d')
  if(!c)return
  // Saturation to white preserves the exact alpha silhouette without a
  // per-pixel readback, even on a transparent rotated fragment.
  if(!ao&&a===1&&ro>=255&&go>=255&&bo>=255&&r>=0&&g>=0&&b>=0){
    c.drawImage(image,0,0)
    c.globalCompositeOperation='source-in'
    c.fillStyle='#fff'
    c.fillRect(0,0,w,h)
  }else{
    c.drawImage(image,0,0)
    const pixels=c.getImageData(0,0,w,h),data=pixels.data
    for(let i=0;i<data.length;i+=4){
      data[i]=data[i]*r+ro
      data[i+1]=data[i+1]*g+go
      data[i+2]=data[i+2]*b+bo
      data[i+3]=data[i+3]*a+ao
    }
    c.putImageData(pixels,0,0)
  }
  ctx.drawImage(temp,0,0)
}
export function bitmaps(world){
  class BitmapData {
    constructor(width=1,height=1,transparent=true,fill=0xffffffff){
      this.$init(width,height,transparent,fill)
    }
    $init(width,height,transparent,fill) {
      this.width=Math.max(1,width|0);this.height=Math.max(1,height|0)
      if(this.width*this.height>24*1024*1024)throw RangeError('Bitmap exceeds frame budget')
      this.transparent=!!transparent
      this.canvas=surface(this.width,this.height)
      this.ctx=this.canvas?.getContext('2d',{willReadFrequently:true})
      if(fill!==0)this.fillRect(this.rect,fill)
    }
    static initNative(self,w,h,transparent,fill){if(!self.$symbol)self.$init(w,h,transparent,fill)}
    get rect(){return new Rectangle(0,0,this.width,this.height)}
    draw(source,matrix=null,color=null,blend=null,clip=null,smooth=false){
      const ctx=this.ctx
      if(!ctx)return
      ctx.save()
      try {
        if(clip){ctx.beginPath();ctx.rect(clip.x,clip.y,clip.width,clip.height);ctx.clip()}
        if(matrix)ctx.transform(...matrix.values())
        ctx.imageSmoothingEnabled=!!smooth
        if(blend==='erase')ctx.globalCompositeOperation='destination-out'
        if(source?.canvas)paintBitmap(ctx,source,color?.values())
        else world.paint(source,ctx,color?.values(),true)
      } finally {ctx.restore();this.$pixels=null}
    }
    fillRect(r,color){
      if(!this.ctx)return
      const c=this.ctx
      c.clearRect(r.x,r.y,r.width,r.height)
      if(!this.transparent||(color>>>24)!==0){c.fillStyle=rgba(color,this.transparent);c.fillRect(r.x,r.y,r.width,r.height)}
      this.$pixels=null
    }
    getPixel32(x,y){
      x|=0;y|=0
      if(!this.ctx||x<0||y<0||x>=this.width||y>=this.height)return 0
      const small=this.width*this.height<=2000000
      const a=small?(this.$pixels??=this.ctx.getImageData(0,0,this.width,this.height).data):this.ctx.getImageData(x,y,1,1).data
      const i=small?4*(x+y*this.width):0
      return ((a[i+3]<<24)|(a[i]<<16)|(a[i+1]<<8)|a[i+2])>>>0
    }
    getPixel(x,y){return this.getPixel32(x,y)&0xffffff}
    setPixel(x,y,v){this.setPixel32(x,y,(v&0xffffff)|(this.getPixel32(x,y)&0xff000000))}
    setPixel32(x,y,v){this.fillRect(new Rectangle(x|0,y|0,1,1),v)}
    noise(seed,low=0,high=255,channels=7,gray=false){
      if(!this.ctx)return
      const image=this.ctx.createImageData(this.width,this.height),data=image.data
      let n=(seed|0)||1
      const next=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return low+Math.floor((high-low+1)*n/4294967296)}
      for(let i=0;i<data.length;i+=4){
        const v=next()
        data[i]=gray||channels&1?v:0
        data[i+1]=gray?v:channels&2?next():0
        data[i+2]=gray?v:channels&4?next():0
        data[i+3]=this.transparent&&channels&8?next():255
      }
      this.ctx.putImageData(image,0,0)
      this.$pixels=image.data
    }
    lock(){}
    unlock(){}
    dispose(){this.$pixels=null;if(this.canvas)this.canvas.width=this.canvas.height=1;this.width=this.height=0;this.ctx=null;this.canvas=null}
    clone(){const b=new BitmapData(this.width,this.height,this.transparent,0);b.draw(this);return b}
    copyPixels(source,rect,pt,alpha=null,at=null,merge=false){
      if(!this.ctx||!source?.canvas)return
      const x=pt.x|0,y=pt.y|0
      const w=rect.width|0,h=rect.height|0
      if(w<=0||h<=0)return
      // Breakable scenery shares an irregular mask between its artwork
      // and the solid map. Crop and mask before replacing the destination.
      let image=source.canvas,sx=rect.x|0,sy=rect.y|0
      if(alpha||image===this.canvas){
        const tile=surface(w,h),c=tile?.getContext('2d')
        if(!c||alpha&&!alpha.ctx)return
        c.drawImage(image,sx,sy,w,h,0,0,w,h)
        if(alpha){
          c.globalCompositeOperation='destination-in'
          c.drawImage(alpha.canvas,-(at?.x|0),-(at?.y|0))
        }
        image=tile;sx=sy=0
      }
      if(!merge)this.ctx.clearRect(x,y,w,h)
      this.ctx.drawImage(image,sx,sy,w,h,x,y,w,h)
      this.$pixels=null
    }
    copyChannel(source,rect,pt,sc,dc){
      if(!this.ctx||!source?.ctx)return
      const a=source.ctx.getImageData(rect.x,rect.y,rect.width,rect.height),b=this.ctx.getImageData(pt.x,pt.y,rect.width,rect.height)
      const sourceIndex=Math.log2(sc),destIndex=Math.log2(dc)
      for(let i=0;i<b.data.length;i+=4)b.data[i+destIndex]=a.data[i+sourceIndex]
      this.ctx.putImageData(b,pt.x,pt.y);this.$pixels=null
    }
    hitTest(first,threshold,other,second=new Point(),threshold2=1){
      if(other instanceof Point)return (this.getPixel32(other.x-first.x,other.y-first.y)>>>24)>=threshold
      const area=new Rectangle(first.x,first.y,this.width,this.height).intersection(
        other instanceof Rectangle?other:new Rectangle(second.x,second.y,other.width,other.height))
      for(let y=area.top;y<area.bottom;y++)for(let x=area.left;x<area.right;x++)
        if((this.getPixel32(x-first.x,y-first.y)>>>24)>=threshold&&
          (other instanceof Rectangle||(other.getPixel32(x-second.x,y-second.y)>>>24)>=threshold2))return true
      return false
    }
    getColorBoundsRect(mask,color,match=true) {
      let l=this.width,r=0,t=this.height,b=0
      for(let y=0;y<this.height;y++)for(let x=0;x<this.width;x++)
        if((((this.getPixel32(x,y)&mask)>>>0)===(color>>>0))===match){
          l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1)
        }
      return r>l?new Rectangle(l,t,r-l,b-t):new Rectangle()
    }
    scroll(dx,dy){if(this.ctx){this.ctx.drawImage(this.canvas,dx,dy);this.$pixels=null}}
    applyFilter(src,r,pt,filter){this.copyPixels(src,r,pt)}
  }
  class Bitmap extends world.classes.DisplayObject {
    constructor(bitmapData=null,pixelSnapping='auto',smoothing=false){super();Object.assign(this,{bitmapData,pixelSnapping,smoothing})}
    $bounds(){return this.bitmapData?.rect||new Rectangle()}
  }
  Object.assign(world.classes,{BitmapData,Bitmap})
  return {'flash.display.BitmapData':BitmapData,'flash.display.Bitmap':Bitmap,
    'flash.display.BitmapDataChannel':{RED:1,GREEN:2,BLUE:4,ALPHA:8}}
}
