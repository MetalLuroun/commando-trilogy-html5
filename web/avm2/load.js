import {World,libraries} from './world.js'
import {Art} from '../art.js'
import {AudioBank} from '../audio.js'

const soundBanks=new Set(['C2x','C3','SFX'])
async function json(url) {
  const response=await fetch(url,{mode:'same-origin'})
  if(!response.ok)throw Error('Cannot read game data at '+url.pathname)
  return response.json()
}
export async function loadPacks(game,base='./',progress=()=>{},profile='js',banks=null) {
  const root=new URL(base,document.baseURI)
  const main=game==='x'?'C2x':game==='3'?'C3':null
  if(!main||root.origin!==location.origin)throw Error('Invalid episode or location')
  const names=game==='x'?[main]:[main,...libraries]
  const packs=new Map(names.map(name=>[name,null]))
  let done=0, i=0
  async function read() {
    while(i<names.length){
      const name=names[i++],dir=new URL('assets/'+name+'/',root)
      const [doc,source,art,bank]=await Promise.all([
        json(new URL('timeline.json',dir)),
        import(new URL((main===name?profile:'js')+'/'+name+'.mjs',root).href),
        new Art().load(dir.href),
        soundBanks.has(name)?(banks?.get(name)??new AudioBank()).load(new URL('audio/',dir)):null
      ])
      packs.set(name,{name,doc,source:source.default,art,bank,audio:bank?.index})
      progress(++done,names.length)
    }
  }
  await Promise.all([read(),read()])
  if(profile==='duo')packs.get(main).adapter=(await import(new URL('duo/Adapter.mjs',root).href)).default
  return packs
}
// A title and its corresponding network match share a verified art
// library. Switch only the main program. Never retain a previous World,
// save store, game state, or the duo hooks on a single-player return.
export async function reprofile(game,base,profile,packs){
  const root=new URL(base,document.baseURI)
  const name=game==='x'?'C2x':game==='3'?'C3':null
  if(!packs.has(name)||root.origin!==location.origin||!['duo','js'].includes(profile))throw Error('Invalid program')
  const [source,adapter]=await Promise.all([
    import(new URL(profile+'/'+name+'.mjs',root).href),
    profile==='duo'?import(new URL('duo/Adapter.mjs',root).href):null
  ])
  const next=new Map(packs)
  next.set(name,{...packs.get(name),source:source.default,adapter:adapter?.default})
  return next
}
export async function startWorld(game,options={},base,progress,profile) {
  const packs=await loadPacks(game,base,progress,profile)
  const world=new World(game,packs,options)
  world.mount()
  return world
}
