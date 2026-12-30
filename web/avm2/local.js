// A single simulation needs no permission/replay buffer for the second
// seat. Both controllers run the original weapon scheduler on this world.
export function directSeats(s){
  const {on,w}=s
  on('Link','receive',(o,[text])=>{
    s.seats.input(text.split(';')[0])
    s.link.remoteTick=s.duo.ticks
    w.resolve('Inventory').changed()
  })
  on('Fire','buttons',(o,[p,b])=>b)
  on('Fire','group',()=>false)
  on('Trigger','buttons',(o,[p,b])=>b)
}
