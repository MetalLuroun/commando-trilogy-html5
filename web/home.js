const back=()=>document.body.classList.remove('leaving')
addEventListener('pageshow',back)
for(const link of document.querySelectorAll('.game'))link.addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.button!==0)return
  e.preventDefault()
  if(document.body.classList.contains('leaving'))return
  document.body.classList.add('leaving')
  setTimeout(()=>location.assign(link.href),matchMedia('(prefers-reduced-motion:reduce)').matches?16:255)
})
setInterval(()=>{if(!document.hidden)fetch('keep').catch(()=>{})},25000)
