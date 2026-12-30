// Native Canvas drawing library. Only the offline exporter reads the supplied
// movie. Browser inputs are PNGs, JPEGs, paths, glyphs and local transforms.
const IDENTITY = [1, 1, 1, 1, 0, 0, 0, 0]
const black = [0, 0, 0, 255]
const unit = n => Math.max(0, Math.min(1, n))
const byte = n => Math.max(0, Math.min(255, Math.round(n)))
const fraction = ratio => unit((ratio || 0) / 65535)
const mix = (a, b, t) => a + (b-a)*t
const blend = (a, b, t) => !t || !b ? a : a.map((x,i) => mix(x,b[i],t))
const rgb = c => (c[0]<<16) | (c[1]<<8) | c[2]
const channel = (color, cx) => cx ? color.map((n,i) => byte(n*cx[i]+cx[i+4])) : color
const css = ([r,g,b,a]) => 'rgba('+r+','+g+','+b+','+a/255+')'
const NS = {left:0, right:1, center:2, justify:3}
const html = value => value.replace(/<br\s*\/?>|<\/p>\s*<p\b[^>]*>/gi,'\n')
  .replace(/<[^>]+>/g,'').replace(/&(amp|lt|gt|quot|nbsp|apos|#\d+);/gi,(_,code) =>
    code.startsWith('#') ? String.fromCharCode(+code.slice(1)) :
      ({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'",nbsp:' '})[code.toLowerCase()])

function canvas(w=1,h=1) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w,h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function renderPath(dest, commands) {
  for (let i=0; i<commands.length;) {
    const op = commands[i++]
    if (op===0) dest.moveTo(commands[i++],commands[i++])
    else if (op===1) dest.lineTo(commands[i++],commands[i++])
    else if (op===2) dest.quadraticCurveTo(commands[i++],commands[i++],commands[i++],commands[i++])
    else if (op===3) dest.closePath()
    else throw Error('Unknown Canvas path operation')
  }
  return dest
}

function line(ctx, width) {
  ctx.lineCap='round'
  ctx.lineJoin='round'
  if (width) ctx.lineWidth=width
  else {
    const m=ctx.getTransform()
    ctx.lineWidth=1/(Math.hypot(m.a,m.b)||1)
  }
}

// Only animated colors and sampled bitmaps need private pixel buffers.
// Native HTMLImageElement storage can be evicted by the browser as usual.
class Pixels {
  constructor(bytes) {
    this.limit=bytes
    this.bytes=0
    this.map=new Map()
  }
  get(key, size, build) {
    const found=this.map.get(key)
    if (found) {
      this.map.delete(key)
      this.map.set(key,found)
      return found.value
    }
    const value=build()
    if (size>this.limit) return value
    while (this.bytes+size>this.limit) {
      const first=this.map.keys().next().value
      const victim=this.map.get(first)
      this.bytes-=victim.size
      this.map.delete(first)
      if (victim.value.getContext) victim.value.width=0
    }
    this.map.set(key,{size,value})
    this.bytes+=size
    return value
  }
}

async function parallel(list, width, fn) {
  let cursor=0
  async function work() {
    while (cursor<list.length) await fn(list[cursor++])
  }
  await Promise.all(Array.from({length:Math.min(width,list.length)},work))
}

async function openImage(blob, id, [w,h,kind,start,length]) {
  const data=blob.slice(start,start+length,kind==='jpg'?'image/jpeg':'image/png')
  const url=URL.createObjectURL(data)
  try {
    const image=new Image()
    image.decoding='sync'
    await new Promise((ok,bad)=>{
      image.onload=ok
      image.onerror=()=>bad(Error('Cannot read local image '+id))
      image.src=url
    })
    image.onload=image.onerror=null
    if (image.naturalWidth!==w || image.naturalHeight!==h) throw Error('Image size mismatch '+id)
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

function invert(m, x, y) {
  const [a,b,c,d,tx,ty]=m, det=a*d-b*c
  if (!det) return null
  return [((x-tx)*d-(y-ty)*c)/det,((y-ty)*a-(x-tx)*b)/det]
}

function paintGradient(ctx,row,cx) {
  const [a,b,c,d,x,y]=row.m
  const u=16384
  let g
  if (row.gradient===16) {
    g=ctx.createLinearGradient(x-u*a,y-u*b,x+u*a,y+u*b)
  } else {
    const r=u*Math.hypot(a,b)
    g=ctx.createRadialGradient(x+u*row.focus*a,y+u*row.focus*b,0,x,y,r)
  }
  for (const [pos,...color] of row.stops) g.addColorStop(pos/255,css(channel(color,cx)))
  return g
}

function gradientAt(row,x,y) {
  const q=invert(row.m,x,y)
  if (!q) return null
  const f=unit(row.gradient===16 ? (q[0]/16384+1)/2 : Math.hypot(...q)/16384)*255
  let prev=row.stops[0]
  for (const next of row.stops) {
    if (next[0]>=f) return blend(prev.slice(1),next.slice(1),unit((f-prev[0])/(next[0]-prev[0]||1))).map(byte)
    prev=next
  }
  return prev.slice(1)
}

function glyphPath(view, offset) {
  // Uploaded paths are converted to signed coordinate deltas at build time.
  function delta() {
    let v=0, shift=0, n
    do {
      n=view.getUint8(offset++)
      v|=(n&127)<<shift
      shift+=7
    } while (n&128)
    return (v>>>1)^-(v&1)
  }
  let x=0, y=0, code
  const path=new Path2D()
  while ((code=view.getUint8(offset++))) {
    x+=delta()
    y+=delta()
    if (code===1) path.moveTo(x,y)
    else if (code===2) path.lineTo(x,y)
    else if (code===3) {
      const a=x,b=y
      x+=delta()
      y+=delta()
      path.quadraticCurveTo(a,b,x,y)
    } else throw Error('Glyph outline')
  }
  return path
}

// C2 applies these effects to entire display objects. A shadow on every
// child separately would darken overlapping limbs and cut letters apart.
function colorMatrix(pixels,m) {
  for(let i=0;i<pixels.length;i+=4) {
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3]
    if (!a && !m[19]) continue
    pixels[i]   = m[0]*r +m[1]*g +m[2]*b +m[3]*a +m[4]
    pixels[i+1] = m[5]*r +m[6]*g +m[7]*b +m[8]*a +m[9]
    pixels[i+2] = m[10]*r+m[11]*g+m[12]*b+m[13]*a+m[14]
    pixels[i+3] = m[15]*r+m[16]*g+m[17]*b+m[18]*a+m[19]
  }
}

// A separable box filter with fractional end weights. For example a
// two-pixel kernel is 1/4, 1/2, 1/4 and has no half-pixel phase shift.
function blurPass(src,dst,length,lines,stride,step,span) {
  const radius=Math.floor((span-1)/2)
  const weight=(span-2*radius-1)/2
  const outside=radius+1
  for(let l=0,base=0;l<lines;l++,base+=step) {
    let sum=0
    for(let j=0;j<=radius && j<length;j++) sum+=src[base+j*stride]
    for(let j=0,i=base;j<length;j++,i+=stride) {
      const left=j>=outside?src[i-outside*stride]:0
      const right=j+outside<length?src[i+outside*stride]:0
      dst[i]=(sum+weight*(left+right))/span
      sum+=right-(j>=radius?src[i-radius*stride]:0)
    }
  }
}

function sampleAlpha(mask,w,h,x,y) {
  if (x<=-1 || y<=-1 || x>=w || y>=h) return 0
  const ix=Math.floor(x),iy=Math.floor(y),dx=x-ix,dy=y-iy
  const i=iy*w+ix
  const top=iy<0?0:(ix<0?0:mask[i]*(1-dx))+(ix+1<w?mask[i+1]*dx:0)
  const bottom=iy+1>=h?0:(ix<0?0:mask[i+w]*(1-dx))+(ix+1<w?mask[i+w+1]*dx:0)
  return top*(1-dy)+bottom*dy
}

function shade(pixels,w,h,f,scale,buffers) {
  const n=w*h
  if (!buffers.a || buffers.a.length<n) {
    buffers.a=new Float32Array(n)
    buffers.b=new Float32Array(n)
  }
  let a=buffers.a,b=buffers.b
  for (let i=0;i<n;i++) a[i]=pixels[4*i+3]
  const blurX=Math.max(1,f.blurX*scale),blurY=Math.max(1,f.blurY*scale)
  const bevel=f.type===7
  const passes=Math.max(1,f.flags&(bevel?15:31))
  for(let k=0;k<passes;k++) {
    if (blurX>1) {blurPass(a,b,w,h,1,w,blurX);[a,b]=[b,a]}
    if (blurY>1) {blurPass(a,b,h,w,w,1,blurY);[a,b]=[b,a]}
  }
  const dx=scale*(f.distance||0)*Math.cos(f.angle||0)
  const dy=scale*(f.distance||0)*Math.sin(f.angle||0)
  const strength=f.strength??1
  let color=f.color
  // C2's two bevels use a transparent center stop with different edge
  // colors. All other recorded outer effects are a solid shadow or glow.
  for(let y=0,i=0;y<h;y++) {
    for(let x=0;x<w;x++,i+=4) {
      const alpha=pixels[i+3]
      if (alpha===255) continue
      let cover=sampleAlpha(a,w,h,x-dx,y-dy)
      if (bevel) {
        const diff=cover-sampleAlpha(a,w,h,x+dx,y+dy)
        cover=Math.abs(diff)
        color=diff<0?f.colors[0]:f.colors[2]
      }
      if (!cover) continue
      const back=unit(cover*strength/255)*color[3]*(1-alpha/255)
      if (!back) continue
      const sum=alpha+back
      pixels[i]=(pixels[i]*alpha+color[0]*back)/sum
      pixels[i+1]=(pixels[i+1]*alpha+color[1]*back)/sum
      pixels[i+2]=(pixels[i+2]*alpha+color[2]*back)/sum
      pixels[i+3]=sum
    }
  }
}

function filterRegion(ctx,filters,bounds,scale) {
  const m=ctx.getTransform(),[x0,y0,x1,y1]=bounds
  const xA=m.a*x0, xB=m.a*x1, xC=m.c*y0, xD=m.c*y1
  const yA=m.b*x0, yB=m.b*x1, yC=m.d*y0, yD=m.d*y1
  let pad=1
  for(const f of filters) {
    if(f.type===6 && f.matrix?.length===20) continue
    if(![0,2,7].includes(f.type) || f.flags!==33) return null
    if(f.type===7 && (f.colors?.length!==3 || f.colors[1][3]!==0)) return null
    if(f.type!==7 && !f.color) return null
    pad+=Math.ceil(scale*(Math.abs(f.distance||0)+Math.max(f.blurX,f.blurY)))
  }
  const x=Math.max(-pad, Math.floor(m.e+Math.min(xA,xB)+Math.min(xC,xD))-pad)
  const y=Math.max(-pad, Math.floor(m.f+Math.min(yA,yB)+Math.min(yC,yD))-pad)
  const right=Math.min(ctx.canvas.width+pad,Math.ceil(m.e+Math.max(xA,xB)+Math.max(xC,xD))+pad)
  const bottom=Math.min(ctx.canvas.height+pad,Math.ceil(m.f+Math.max(yA,yB)+Math.max(yC,yD))+pad)
  if (![x,y,right,bottom].every(Number.isFinite)) return null
  if (right<=0 || bottom<=0 || x>=ctx.canvas.width || y>=ctx.canvas.height) return false
  return {x,y,w:right-x,h:bottom-y,m}
}

export class Art {
  constructor() {
    this.images=new Map()
    this.shapes={}
    this.texts={}
    this.fonts={}
    this.glyphs=new Map()
    this.letters=new Map()
    this.cache=new WeakMap()
    this.textPaths=new Map()
    this.samples=new Pixels(8*1024*1024)
    this.tinted=new Pixels(12*1024*1024)
    this.filtersEnabled=true
    this.filterScale=1
    this.filterPixelLimit=262144
    this.filterStats={drawn:0,offscreen:0,fallback:0,peakPixels:0}
    this.layerDepth=0
    this.layers=[]
    this.blurStorage={}
    this.missing=new Set()
    this.ready=false
  }

  async load(base='art/') {
    if (this.ready) return this
    const directory=new URL(base.endsWith('/')?base:base+'/',document.baseURI)
    const fetchOne=async (path,type)=>{
      const r=await fetch(new URL(path,directory))
      if (!r.ok) throw Error('Cannot load '+path+' ('+r.status+')')
      return r[type]()
    }
    const [index,pack,bytes]=await Promise.all([
      fetchOne('index.json','json'),fetchOne('images.bin','blob'),fetchOne('fonts.bin','arrayBuffer')
    ])
    if (index.version!==1) throw Error('Canvas art format')
    this.shapes=index.shapes
    this.texts=index.texts
    this.fonts=index.fonts
    this.data=new DataView(bytes)
    const entries=Object.entries(index.images)
    await parallel(entries,16,async ([id,spec])=>{
      this.images.set(+id,await openImage(pack,id,spec))
    })
    this.ready=true
    return this
  }

  // Optional decoder warm-up for a known next scene. load() already waits
  // for every bitmap's load event so ordinary draw() never needs to queue.
  async warm(ids) {
    const selected=new Set()
    for (const id of ids) {
      if (this.images.has(+id)) selected.add(+id)
      for (const item of this.shapes[id]?.p || []) if (item.bitmap) selected.add(item.bitmap)
    }
    await parallel([...selected],4,id=>this.bitmap(id).decode())
    return selected.size
  }

  bitmap(id) { return this.images.get(+id) || null }
  text(id) { return this.texts[id] || null }
  bounds(id,ratio=0) {
    const shape=this.shapes[id]
    if (shape) return blend(shape.b,shape.to,fraction(ratio))
    const img=this.bitmap(id)
    if (img) return [0,0,img.naturalWidth,img.naturalHeight]
    return this.text(id)?.bounds || null
  }

  // Resolve a glyph by Unicode scalar. Three embedded Chinese alphabets
  // stay in the binary table. Only used characters become native paths.
  letter(font, code) {
    const key=font*0x110000+code
    if (this.letters.has(key)) return this.letters.get(key)
    const f=this.fonts[font], table=this.data
    let lo=0, hi=f.count-1
    while (lo<=hi) {
      const i=(lo+hi)>>>1, c=table.getUint16(f.at+8*i,true)
      if (c===code) {
        this.letters.set(key,i)
        return i
      }
      if (c<code) lo=i+1
      else hi=i-1
    }
    const fallback=code===63 ? -1 : this.letter(font,63)
    this.letters.set(key,fallback)
    return fallback
  }

  glyph(font, idx) {
    if (idx<0) return null
    const key=font*65536+idx
    let g=this.glyphs.get(key)
    if (g) return g
    const f=this.fonts[font]
    if (!f || idx>=f.count) return null
    const i=f.at+idx*8
    g={
      advance:this.data.getInt16(i+2,true),
      outline:glyphPath(this.data,this.data.getUint32(i+4,true))
    }
    if (this.glyphs.size>=2048) this.glyphs.delete(this.glyphs.keys().next().value)
    this.glyphs.set(key,g)
    return g
  }

  // Build rendered text paths in the field's own coordinates. A caller can
  // supply just a string or {text, textColor, height, align, font}.
  layout(id,value) {
    const def=this.text(id)
    if (!def) return []
    const style=value && typeof value==='object' ? value : {}
    const src=(typeof value==='object'?style.text:value) ?? def.text ?? ''
    const key=JSON.stringify([src,style.textColor,style.color,style.height,style.size,style.align,style.font,style.htmlText])
    const old=this.textPaths.get(+id)
    if (old && old.key===key) return old.items
    const items=[]
    const append=(out,font,index,size,x,y)=>{
      const g=this.glyph(font,index)
      if (!g) return
      const s=size/this.fonts[font].em
      out.addPath(g.outline,new DOMMatrix([s,0,0,s,x,y]))
    }
    if (def.static) {
      for (const row of def.runs) {
        const raw=new Path2D(), path=new Path2D()
        for (const [idx,x] of row.glyphs) append(raw,row.font,idx,row.height,x,row.y)
        path.addPath(raw,new DOMMatrix(def.matrix))
        items.push({path,color:row.color})
      }
    } else {
      const font=this.fonts[style.font]?+style.font:def.font
      const size=+style.height || +style.size || def.height
      const fm=this.fonts[font], scale=size/fm.em
      const plain=style.htmlText!=null?html(String(style.htmlText)):
        (def.flags&2 && (value==null || String(src).includes('<'))?html(String(src)):String(src))
      const [x0,y0,x1,y1]=def.bounds
      const left=x0+2+(def.leftMargin||0),right=x1-2-(def.rightMargin||0)
      const align=NS[style.align]??style.align??def.align??0
      const height=(fm.ascent+fm.descent)*scale+(def.leading||0)
      let y=y0+2+fm.ascent*scale
      const path=new Path2D()
      const paras=plain.replace(/\r\n?/g,'\n').split('\n')
      const wrap=!!(def.flags&0x4000)
      for (const paragraph of paras) {
        const glyphs=Array.from(paragraph,c=>{
          const code=c.codePointAt(0)
          const idx=this.letter(font,code)
          const advance=idx<0?0:this.data.getInt16(fm.at+8*idx+2,true)*scale
          return {code,idx,advance}
        })
        let at=0
        do {
          const indent=at===0?(def.indent||0):0
          const available=right-left-indent
          let i=at,width=0,prev=0,breakAt=0,breakWidth=0
          while (i<glyphs.length) {
            const q=glyphs[i]
            q.kern=(fm.kern?.[prev*65536+q.code]||0)*scale
            if (q.code===32 && i>at) {breakAt=i+1; breakWidth=width}
            if (wrap && i>at && width+q.kern+q.advance>available) {
              if (breakAt>at) {i=breakAt;width=breakWidth}
              break
            }
            width+=q.kern+q.advance
            prev=q.code
            i++
          }
          let x=left+indent+(align===1?available-width:align===2?(available-width)/2:0)
          const stops=[x]
          while (at<i) {
            const q=glyphs[at++]
            x+=q.kern
            append(path,font,q.idx,size,x,y)
            x+=q.advance
            if(q.code>65535)stops.push(x)
            stops.push(x)
          }
          items.caret={x,y:y-fm.ascent*scale,height:height-(def.leading||0),width,stops}
          y+=height
        } while (at<glyphs.length && y-fm.ascent*scale<y1)
      }
      let color=style.color??style.textColor??def.color??black
      // The inventory assigns hexadecimal strings, while profile entries
      // assign decimal numbers. Both are legitimate dynamic text colors.
      if (typeof color==='string') {
        const v=color.trim()
        if (/^(?:0x[0-9a-f]{1,6}|[0-9]{1,8})$/i.test(v)) color=Number(v)
        else if (/^#[0-9a-f]{6}$/i.test(v)) color=parseInt(v.slice(1),16)
      }
      if (typeof color==='number') color=[(color>>16)&255,(color>>8)&255,color&255,def.color?.[3]??255]
      if (!Array.isArray(color)) color=def.color??black
      if (color.length===3) color=[...color,255]
      items.push({path,color})
    }
    this.textPaths.set(+id,{key,items})
    return items
  }

  resolve(row,t) {
    if (!row.end) t=0
    let r=this.cache.get(row)
    if (r && r.at===t) return r
    const commands=blend(row.d,row.end,t)
    const path=renderPath(new Path2D(),commands)
    r={at:t,path,commands,color:blend(row.color,row.endColor,t),
       line:row.endLine===undefined?row.line:mix(row.line,row.endLine,t)}
    if (row.rect) {
      const x0=Math.min(commands[1],commands[7]), x1=Math.max(commands[1],commands[7])
      const y0=Math.min(commands[2],commands[8]), y1=Math.max(commands[2],commands[8])
      r.box=[x0,y0,x1,y1]
      if (row.bitmap && !row.repeat) {
        const [a,b,c,d,e,f]=row.m
        const img=this.bitmap(row.bitmap)
        const w=img.naturalWidth,h=img.naturalHeight
        // A rectangular fill that already covers the whole bitmap needs
        // no antialiased clip. This also avoids lines between map tiles.
        r.direct=[[0,0],[w,0],[0,h],[w,h]].every(([u,v])=>{
          const x=u*a+v*c+e,y=u*b+v*d+f
          return x>=x0-1e-8 && x<=x1+1e-8 && y>=y0-1e-8 && y<=y1+1e-8
        })
      }
    }
    this.cache.set(row,r)
    return r
  }

  path(id,ratio=0,value) {
    const path=new Path2D()
    const shape=this.shapes[id]
    if (shape) {
      const t=fraction(ratio)
      for (const row of shape.p) if (row.line===undefined) path.addPath(this.resolve(row,t).path)
    } else if (this.text(id)) {
      for (const q of this.layout(id,value)) path.addPath(q.path)
    } else {
      const image=this.bitmap(id)
      if (image) path.rect(0,0,image.naturalWidth,image.naturalHeight)
    }
    return path
  }

  // Compound sprite masks call beginPath() and clip() once in the parent.
  // The caller's current transform applies when each local contour is added.
  addPath(ctx,id,ratio=0) {
    const shape=this.shapes[id]
    if (!shape) {
      const b=this.bounds(id)
      if (!b) return false
      ctx.rect(b[0],b[1],b[2]-b[0],b[3]-b[1])
      return true
    }
    const t=fraction(ratio)
    for (const row of shape.p) {
      if (row.line===undefined) renderPath(ctx,this.resolve(row,t).commands)
    }
    return true
  }

  sampleImage(id) {
    const img=this.bitmap(id)
    const w=img.naturalWidth, h=img.naturalHeight
    return this.samples.get(id,w*h*4,()=>{
      const c=canvas(w,h)
      const ctx=c.getContext('2d',{willReadFrequently:true})
      ctx.drawImage(img,0,0)
      const output=ctx.getImageData(0,0,w,h)
      c.width=0
      return output
    })
  }

  source(id,cx) {
    const img=this.bitmap(id)
    if (!cx || cx===IDENTITY ||
       (cx[0]===1 && cx[1]===1 && cx[2]===1 && !cx[4] && !cx[5] && !cx[6] && !cx[7])) return img
    const w=img.naturalWidth,h=img.naturalHeight
    const [r,g,b,a,ro,go,bo,ao]=cx
    const key=[id,r,g,b,ro,go,bo,ao,ao?a:1].join('/')
    return this.tinted.get(key,w*h*4,()=>{
      const src=this.sampleImage(id).data
      const temp=canvas(w,h),ctx=temp.getContext('2d')
      const out=ctx.createImageData(w,h),dst=out.data
      for (let i=0; i<src.length; i+=4) {
        const alpha=src[i+3]
        if (!alpha && !ao) continue
        dst[i]=src[i]*r+ro
        dst[i+1]=src[i+1]*g+go
        dst[i+2]=src[i+2]*b+bo
        dst[i+3]=ao ? alpha*a+ao : alpha
      }
      ctx.putImageData(out,0,0)
      return temp
    })
  }

  drawImage(ctx,id,cx,row,r,rule) {
    const source=this.source(id,cx)
    ctx.save()
    if (cx && !cx[7]) ctx.globalAlpha*=unit(cx[3])
    ctx.imageSmoothingEnabled=!!row?.smooth
    if (row?.repeat) {
      const pattern=ctx.createPattern(source,'repeat')
      pattern.setTransform(new DOMMatrix(row.m))
      ctx.fillStyle=pattern
      ctx.fill(r.path,rule)
    } else {
      if (row) {
        if (!r.direct) ctx.clip(r.path,rule)
        ctx.transform(...row.m)
      }
      // At exact half scale every output centre can be a nearest-neighbour
      // tie. Prefer the right texel, and centre odd-height 1:1 sprites when
      // it is the parent that halves them. Do not shift edges or collisions.
      const m=ctx.getTransform()
      const half=!row?.smooth&&!m.b&&!m.c&&m.a===.5&&m.d===.5
      const sx=half&&Number.isInteger(2*m.e)?-1/1024:0
      const sy=half&&Number.isInteger(2*m.f)&&(source.height&1)&&row?.m[0]===1&&row.m[3]===1?-1/1024:0
      ctx.drawImage(source,sx,sy)
    }
    ctx.restore()
  }

  // bounds are local. draw() receives a context with exactly the caller's
  // transform, shifted only by the intermediate surface's device origin.
  // Ancestor masks and opacity apply once, as the finished group is drawn.
  filtered(ctx,filters,bounds,draw) {
    if (!this.filtersEnabled || !filters?.length || !bounds) return draw(ctx)
    const scale=Math.max(.125,Math.min(8,this.filterScale||1))
    const region=filterRegion(ctx,filters,bounds,scale)
    const counts=this.filterStats
    if (region===false) {counts.offscreen++;return false}
    if (!region || region.w*region.h>this.filterPixelLimit || this.layerDepth>=5) {
      counts.fallback++
      return draw(ctx)
    }
    const {x,y,w,h,m}=region
    const index=this.layerDepth++
    const layer=this.layers[index]??(this.layers[index]=canvas())
    // Bounded reuse at each nesting depth. No retained copy per sprite.
    if (layer.width<w) layer.width=Math.ceil(w/16)*16
    if (layer.height<h) layer.height=Math.ceil(h/16)*16
    if (layer.width*layer.height>2*this.filterPixelLimit) {
      layer.width=w
      layer.height=h
    }
    const local=layer.getContext('2d',{willReadFrequently:true})
    if(!local) {
      this.layerDepth--
      counts.fallback++
      return draw(ctx)
    }
    try {
      local.save()
      local.beginPath()
      let result
      try {
        local.setTransform(1,0,0,1,0,0)
        local.clearRect(0,0,w,h)
        local.imageSmoothingEnabled=ctx.imageSmoothingEnabled
        local.setTransform(m.a,m.b,m.c,m.d,m.e-x,m.f-y)
        result=draw(local)
      } finally {local.restore()}
      const pixels=local.getImageData(0,0,w,h)
      for (const f of filters) {
        if(f.type===6) colorMatrix(pixels.data,f.matrix)
        else shade(pixels.data,w,h,f,scale,this.blurStorage)
      }
      local.putImageData(pixels,0,0)
      ctx.save()
      try {
        ctx.setTransform(1,0,0,1,0,0)
        ctx.drawImage(layer,0,0,w,h,x,y,w,h)
      } finally {ctx.restore()}
      counts.drawn++
      counts.peakPixels=Math.max(counts.peakPixels,w*h)
      return result
    } finally {
      this.layerDepth--
    }
  }

  draw(ctx,id,cx=null,ratio=0,text=undefined) {
    if (!this.ready) throw Error('Await art.load() before drawing')
    if (cx && cx[3]<=0 && cx[7]<=0) return true
    const shape=this.shapes[id]
    if (shape) {
      const t=fraction(ratio)
      const rule=shape.winding?'nonzero':'evenodd'
      let pushed=false
      for (const row of shape.p) {
        const r=this.resolve(row,t)
        if (row.bitmap) {
          this.drawImage(ctx,row.bitmap,cx,row,r,rule)
        } else {
          if (!pushed) {ctx.save();pushed=true}
          const paint=row.endStops?{...row,m:blend(row.m,row.endMatrix,t),stops:row.stops.map((v,i)=>blend(v,row.endStops[i],t))}:row
          const color=row.gradient?paintGradient(ctx,paint,cx):css(channel(r.color,cx))
          if (row.line!==undefined) {
            line(ctx,r.line)
            if(row.lineFlags){ctx.lineJoin=['round','bevel','miter'][(row.lineFlags>>12)&3]||'round';ctx.lineCap=['round','butt','square'][row.lineFlags>>14]||'round'}
            ctx.strokeStyle=color
            ctx.stroke(r.path)
          } else {
            ctx.fillStyle=color
            ctx.fill(r.path,rule)
          }
        }
      }
      if (pushed) ctx.restore()
      return true
    }
    if (this.images.has(+id)) {
      this.drawImage(ctx,+id,cx)
      return true
    }
    const field=this.text(id)
    if (field) {
      ctx.save()
      if (!field.static && !(field.flags&64)) {
        const b=field.bounds,p=new Path2D()
        p.rect(b[0],b[1],b[2]-b[0],b[3]-b[1])
        ctx.clip(p)
      }
      for (const item of this.layout(id,text)) {
        ctx.fillStyle=css(channel(item.color,cx))
        ctx.fill(item.path,'evenodd')
      }
      ctx.restore()
      return true
    }
    this.missing.add(id)
    return false
  }

  texel(id,x,y,repeat=false) {
    const img=this.bitmap(id)
    if (!img) return null
    const w=img.naturalWidth,h=img.naturalHeight
    x=Math.floor(x)
    y=Math.floor(y)
    if (repeat) {
      x=(x%w+w)%w
      y=(y%h+h)%h
    } else if (x<0 || y<0 || x>=w || y>=h) return null
    const i=(y*w+x)*4, raw=this.sampleImage(id).data
    return raw[i+3]?[raw[i],raw[i+1],raw[i+2],raw[i+3]]:null
  }

  query(id,x,y,ratio,geometry,text) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const b=this.bounds(id,ratio)
    if (!b || x<b[0] || y<b[1] || x>b[2] || y>b[3]) return null
    if (this.bitmap(id)) return this.texel(+id,x,y)
    if (!this.probe) this.probe=canvas().getContext('2d')
    const ctx=this.probe
    const shape=this.shapes[id]
    if (!shape) {
      for (const item of this.layout(id,text)) {
        if (ctx.isPointInPath(item.path,x,y,'evenodd')) return item.color
      }
      return null
    }
    const t=fraction(ratio), rule=shape.winding?'nonzero':'evenodd'
    for (let i=shape.p.length-1;i>=0;i--) {
      const row=shape.p[i],r=this.resolve(row,t)
      let hit
      if (r.box) {
        const [x0,y0,x1,y1]=r.box
        hit=x>=x0 && x<x1 && y>=y0 && y<y1
      } else if (row.line!==undefined) {
        line(ctx,r.line)
        hit=ctx.isPointInStroke(r.path,x,y)
      } else hit=ctx.isPointInPath(r.path,x,y,rule)
      if (!hit) continue
      // Authored hit boxes may have no alpha and are deliberately not
      // rendered on stage. Their path still participates in shape tests.
      if (geometry) return black
      if (row.bitmap) {
        const uv=invert(row.m,x,y)
        const color=uv && this.texel(row.bitmap,uv[0],uv[1],row.repeat)
        if (color) return color
      } else if (row.gradient) return gradientAt(row,x,y)
      else if (r.color[3]) return r.color
    }
    return null
  }

  hit(id,x,y,ratio=0,text=undefined) {
    return this.query(id,x,y,ratio,true,text)!==null
  }

  // Collision colors are sampled in shape space. A camera transform, alpha
  // fade, screen filter or antialiased edge cannot corrupt an authored code.
  pixel(id,x,y,ratio=0,text=undefined) {
    const color=this.query(id,x,y,ratio,false,text)
    return color?rgb(color):null
  }
}
