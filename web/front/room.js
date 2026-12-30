import {lastFrames} from '../shared/poses.js'
import {makePlayer,unlock} from './stage.js'
import {chapterPacks,drawKit,deploy} from './kit.js'
import {locker} from './armory.js'
import {localInput} from './local.js'
import {soloSession} from './solo.js'

const $=id=>document.getElementById(id)
const show=(id,on)=>{$(id).hidden=!on}
const text=(id,s)=>{$(id).textContent=s}
const now=()=>performance.now()
const settings={
 x:{width:590,height:450,fps:35,title:'二战前线 X',ends:[1,1,1,1,1]},
 '3':{width:608,height:400,fps:40,title:'二战前线 3',ends:[6,6,7,7,8]}
}
function freshID(bytes=16){
 return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
const session=freshID()
const mode='online'
const local=false,pad=localInput(),progress=local?'progress-local':'progress'
const flow={since:0,waiting:false,key:'',sent:0,good:0,echoed:0,previous:''}
const keys={KeyA:1,ArrowLeft:1,KeyD:2,ArrowRight:2,KeyW:4,ArrowUp:4,KeyS:8,ArrowDown:8,KeyQ:32,KeyE:64,Space:4,KeyB:128}
const machine={owner:false,titles:0,issues:[],peerTitles:null,version:'',paired:false,game:'x',room:'',joined:false,playing:false,paused:false,round:null,rtt:0,localReady:false,remoteReady:false,userPause:false,flags:0,ending:null,terminal:null,carry:''}
const controls={bits:0,x:408,y:183,tap:0}
const heldKeys=new Set()
const floorEdges=[]
function floorEdge(value){
 // X requires an actual released game step between two presses. Preserve
 // that edge even when a fast key-up and key-down share a browser frame.
 // The game still decides whether the character can descend here.
 floorEdges.push(value)
 if(floorEdges.length>4)floorEdges.splice(1,2)
}
const wire={ticks:0,received:0,last:0,remote:'0,420,189',head:'',own:'',other:'',calls:0,errors:[],inBytes:0,outBytes:0,press:0,down:0,latest:'',applied:0}
let ws,player,muted=false,manual=false,retries=0,ready=false
let invite='',loadTimer,loadIssue='',allowLoad,prepared=false,peerPrepared=false,retryRound=null
function resetInput(){
 pad.clear()
 heldKeys.clear()
 floorEdges.length=0
 controls.bits=controls.tap=0
 controls.prev=0;controls.downAt=-20;controls.sPress=0;controls.firePoint=null;wire.offer=null
 controls.resetButtons=true
}
// Distinguish the two S presses on their owner's clock. A jittery link may
// deliver the release and the next press to the peer on the same game tick.
function inputBits(tick){
 let bits=controls.bits|controls.tap
 controls.tap=0
 if(machine.game==='x'&&floorEdges.length)bits=(bits&~8)|floorEdges.shift()
 if(machine.game==='3'){
    const rise=bits&~controls.prev
    // A real release and a second keydown can both fall between samples.
    // Count physical rising edges (aliases share a button), with a fallback
    // for input producers that only supply a sampled bitmask.
    const taps=controls.sPress||((rise&8)?1:0)
    controls.sPress=0
    for(let i=0;i<taps;i++){
       if(tick-controls.downAt<=10){bits|=2048;controls.downAt=-20}
       else controls.downAt=tick
    }
    if(rise&7)controls.downAt=-20
    controls.prev=bits&255
 }
 return bits
}
function telemetry(msg){if(wire.errors.length<5)wire.errors.push(msg);console.error(msg)}
const campaign={enabled:false,slots:{},picked:null,chain:false,replay:false,writes:0,problem:'',queued:Promise.resolve(),recent:[],message:''}
function ruleBits(){return machine.flags&(machine.game==='3'?15:7)}
function slot(){return campaign.slots[machine.game+'-'+ruleBits()]}
function pointName(g,n,s){
 return g==='x'?['简单','普通','困难','地狱','最终战'][n-1]:n+'-'+s
}
function displayCheckpoint(){
 restrict()
 const ok=campaign.enabled&&machine.owner&&!machine.playing
 const c=slot(),can=!!(ok&&!campaign.writes&&!campaign.problem&&c&&!c.complete)
 show('saved',can)
 if(can){
   const picked=campaign.picked===c
   $('saved').setAttribute('aria-pressed',String(picked))
   $('saved').disabled=!ready||!(available()&(machine.game==='x'?1:2))
   text('saved',(picked?'已选择存档':'继续战役')+'　·　'+pointName(c.g,c.n,c.s))
 }
 const info=campaign.problem||(campaign.writes?'正在保存战役…':c?.complete?'此战役已通关，从首关开战可重新记录进度。':'')
 show('saveNote',ok&&!!info)
 text('saveNote',info)
}
async function readProgress(enabled){
 campaign.enabled=!!enabled
 if(!enabled)return
 await campaign.queued
 try{
   const r=await fetch(progress,{cache:'no-store'})
   if(!r.ok)throw Error()
   const data=await r.json()
   if(data.version!==1||!data.slots)throw Error()
   campaign.slots=data.slots;campaign.picked=null;campaign.problem=''
 }catch{campaign.problem='暂时无法读取存档，已保留原进度。'}
}
function pickCheckpoint(){
 const c=slot()
 if(!machine.owner||machine.playing||!ready||!c||c.complete||campaign.problem||campaign.writes)return
 retryRound=null
 if(campaign.picked===c){campaign.picked=null;displayCheckpoint();return}
 campaign.picked=c
 $('chapter').value=c.n;showScene();$('scene').value=c.s
 displayCheckpoint()
}
function saveVictory(){
 if(!machine.owner||!campaign.enabled||machine.ending!==1||wire.pendingEnd)return
 const r=machine.round,carry=machine.carry,replay=campaign.replay,after=following()
 if(campaign.recent.includes(r.id)){text('saveResult',campaign.message);return}
 campaign.recent.push(r.id)
 if(campaign.recent.length>16)campaign.recent.shift()
 const message=t=>{
   if(r.id===machine.round?.id){
      campaign.message=t
      text('saveResult',t)
   }
 }
 if(!campaign.chain||campaign.problem){message(campaign.problem||'自由选关，战役进度保持不变');return}
 message('正在保存战役…')
 const key=r.g+'-'+r.flags
 campaign.writes++
 campaign.queued=campaign.queued.then(async()=>{
   if(campaign.problem){message(campaign.problem);return}
   const old=campaign.slots[key]
   const replace=replay&&old&&!old.complete&&after&&old.n===after[0]&&old.s===after[1]
   if(!replace&&(old&&!old.complete?(old.n!==r.n||old.s!==r.s||old.carry!==r.carry):r.n!==1||r.s!==1)){
      message('战役进度保持不变');return
   }
   const update={g:r.g,n:r.n,s:r.s,flags:r.flags,carry,rev:old?.rev||0}
   if(replace)update.replay=true
   const res=await fetch(progress,{method:'POST',keepalive:true,
     headers:{'Content-Type':'application/json','X-Duo-Local':'save'},body:JSON.stringify(update)})
   if(!res.ok)throw Error(res.status===409?'newer':'failed')
   const data=await res.json(),next=data.slots[key]
   if(data.version!==1||next.rev!==update.rev+1)throw Error()
   campaign.slots=data.slots
   message(next.complete?'已记录通关':'战役已保存')
 }).catch(e=>{
   campaign.problem=e.message==='newer'?'另一窗口已更新进度，请重新打开房主程序。':'未能保存进度，可继续游戏。'
   message(campaign.problem)
 }).finally(()=>{campaign.writes--;if(!machine.playing)menu()})
}
let transition=null,cancelledRound=''
function stopAdvance(){
 transition=null
 show('stopNext',false)
 text('cue','')
}
function cancelAdvance(){
 cancelledRound=machine.round?.id
 stopAdvance()
}
function restartRound(){
 if(!machine.owner||!machine.playing||!machine.paired||wire.pendingEnd)return
 if(machine.ending===1)campaign.replay=true
 openBattle(machine.round.n,machine.round.s,machine.round.carry)
}
function advanceRound(){
 const n=following()
 if(!chapterDone()&&n&&machine.playing&&machine.paired&&machine.ending===1&&!wire.pendingEnd){
    campaign.replay=false
    openBattle(...n,machine.game==='x'||n[0]===machine.round.n?machine.carry:'')
 }
}
function scheduleAdvance(){
 stopAdvance()
 const n=following()
 if(!machine.owner||chapterDone()||machine.ending!==1||!n||!$('autoNext').checked||cancelledRound===machine.round.id)return
 const task=transition={id:machine.round.id,left:5,last:now()}
 show('stopNext',true)
 function count(){
   if(transition!==task)return
   if(!machine.playing||!machine.paired||task.id!==machine.round?.id||machine.ending!==1||wire.pendingEnd){
      stopAdvance();return
   }
   const time=now()
   if(!document.hidden&&!$('settings').open)task.left-=Math.min(.35,(time-task.last)/1000)
   task.last=time
   if(task.left<=0){stopAdvance();advanceRound();return}
   text('cue',Math.ceil(task.left)+' 秒后进入 '+pointName(machine.game,...n))
   setTimeout(count,175)
 }
 count()
}
function configure(){
 displayCheckpoint()
 show('tuning',machine.owner&&!machine.playing)
 for(const b of document.querySelectorAll('[data-rule]')){
   const mask=+b.dataset.rule
   b.hidden=mask===8&&machine.game!=='3'
   b.setAttribute('aria-pressed',(machine.flags&mask)?'true':'false')
   b.onclick=()=>{if(machine.owner&&!machine.playing){campaign.picked=null;machine.flags^=mask;configure()}}
 }
}
function notice(label,detail=''){
 stopAdvance();text('saveResult','')
 if($('notice').dataset)$('notice').dataset.result=''
 text('headline',label);text('detail',detail);show('notice',true)
 const canPick=machine.owner&&machine.playing&&machine.paired
 show('restart',canPick);show('resume',machine.paused&&machine.paired&&!flow.waiting&&machine.ending===null)
 show('next',canPick&&machine.ending===1&&!!following()&&!chapterDone())
 show('regroup',machine.ending===1&&chapterDone()&&machine.paired)
 show('summary',machine.ending!==null)
 show('rearm',machine.ending===1&&!chapterDone()&&machine.paired)
 if(machine.ending!==null)scorecard()
 show('select',canPick&&(machine.paused||machine.ending!==null))
}
function showScene(){
 const c=+$('chapter').value
 $('scene').replaceChildren()
 for(let i=machine.game==='3'&&c===4?2:1;i<=settings[machine.game].ends[c-1];i++)$('scene').add(new Option(c+'-'+i,i))
}
function choose(g){
 if(!(g in settings)||machine.playing)return
 campaign.picked=null
 machine.game=g
 for(const b of document.querySelectorAll('[data-game]')){b.classList.toggle('picked',b.dataset.game===g);b.setAttribute('aria-pressed',b.dataset.game===g?'true':'false')}
 skin(g)
 $('chapter').replaceChildren()
 for(let i=1;i<=5;i++)$('chapter').add(new Option(g==='x'?['简单','普通','困难','地狱','最终战'][i-1]:'第 '+i+' 章',i))
 show('sceneLabel',g==='3');showScene()
 configure()
}
function following(){
 const r=machine.round
 if(!r)return null
 if(r.s<settings[r.g].ends[r.n-1])return [r.n,r.s+1]
 if(r.n<5)return [r.n+1,r.g==='3'&&r.n===3?2:1]
 return null
}
// Keep just the last authoritative frame. A room can lose its transport
// after the game has stopped producing new frames but before the other
// player has applied that final sample. The next round must not race it.
function retryFinal(ticket,ms=640){
 setTimeout(()=>{
   if(ticket!==wire.pendingEnd||!machine.playing||!machine.paired||ticket.id!==machine.round?.id)return
   if(wire.finalPacket)send(wire.finalPacket)
   signal(ticket)
   retryFinal(ticket,Math.min(ms*2,3200))
 },ms)
}
function finalMessage(){
 if(chapterDone())return '战役暂停，可返回主页换装'
 return machine.ending?'两名队员已完成本关':'可以重新挑战或选择其他关卡'
}
function acknowledge(tick){
 signal({t:'settled',id:machine.round.id,tick,code:machine.ending})
}
function lockRoundChoices(locked){
 for(const id of ['restart','next','select'])$(id).disabled=locked
}
// Deliberately leaving the room remains available. Choosing another
// stage retains this connection, so the old pose must be confirmed first.
function selectRound(){
 if(machine.owner&&machine.paired&&!wire.pendingEnd&&machine.paused)backToRoom()
}
function finish(code){
 if(!machine.playing||machine.ending!==null||![0,1].includes(code))return
 machine.ending=code
 machine.terminal=null
 if(local){
   wire.pendingEnd=null;lockRoundChoices(false)
 }else if(machine.owner){
   const ticket=wire.pendingEnd={t:'end',id:machine.round.id,code,tick:wire.ticks}
   signal(ticket)
   retryFinal(ticket)
   lockRoundChoices(true)
 }else acknowledge(wire.finalTick)
 const status=code?(following()?'任务完成':'战役完成'):'任务失败'
 hold(status)
 if($('notice').dataset)$('notice').dataset.result=code?'win':'loss'
 resetInput()
 if(!code&&player?.world?.rules.fallen.some(Boolean)){
   const surface=player,w=surface.world,id=machine.round.id
   show('notice',false)
   lastFrames(()=>surface===player&&machine.round?.id===id&&machine.ending===0,
     n=>w.render(surface.ctx,n),w.rate,()=>{show('notice',true);wipe()})
 }else wipe()
 text('detail',local?finalMessage():machine.owner?'等待队友确认结算…':chapterDone()?'战役暂停，可返回主页换装':'等待房主选择下一步')
 if(local&&code===1){saveVictory();scheduleAdvance()}
}
function lastPose(msg){
 // A signalling message alone is never proof that the game saw the pose.
 if(!machine.playing||!Number.isSafeInteger(msg.tick)||msg.tick<=0||
    msg.tick!==wire.finalTick||msg.code!==wire.finalCode)return
 if(machine.ending!==null){acknowledge(msg.tick);return}
 machine.terminal=msg
 if(+wire.own.split('|')[3]?.split(',')[3]===msg.tick){finish(msg.code);return}
 if(machine.paused&&machine.paired){clearFlow();unpause()}
}
function backToRoom(notify=true){
 if(!machine.playing)return
 stopAdvance()
 closeLocker()
 wipe()
 if(notify&&machine.owner)signal({t:'select',id:machine.round.id})
 clearTimeout(loadTimer)
 allowLoad?.();allowLoad=null
 prepared=peerPrepared=false
 if(machine.localReady)try{player?.suspend()}catch{}
 resetInput();clearFlow();clearRemoteButtons()
 machine.playing=false;machine.ending=null;machine.terminal=null;machine.paused=machine.userPause=false
 machine.localReady=machine.remoteReady=false
 $('surface').replaceChildren();player=null
 if($('settings').open)$('settings').close()
 wire.pendingEnd=wire.finalPacket=null
 show('pause',false);show('leave',false);menu()
}
function loadFailure(id,cause,fromPeer=false){
 if(!machine.playing||machine.round?.id!==id||machine.ending!==null)return
 // A peer can still fail native initialization after sending "loaded".
 // Preserve this entry checkpoint even if our own first tick has run.
 // Chapter boundaries intentionally start with an empty loadout.
 if(machine.owner)retryRound=machine.round
 if(!fromPeer)signal({t:'loadFailed',id,cause})
 loadIssue=fromPeer?'对方载入失败。房间已保留，等待重新开战。':
   cause==='time'?'载入超时，请重新开战。':
   cause==='read'?'本机载入中断，请重试。':
   cause==='copy'?'关卡载入失败。':
   '关卡载入失败，房间已保留。'
 backToRoom(false)
 if(!fromPeer)scanLibrary(true)
}
function armLoading(id){
 clearTimeout(loadTimer)
 loadTimer=setTimeout(()=>{
    if(machine.paired&&(!machine.localReady||!machine.remoteReady))loadFailure(id,'time')
 },45000)
}
function available(){
 return machine.titles&(machine.paired?machine.peerTitles:3)
}
function menu(){
 const mask=available()
 const usable=mask||machine.titles
 if(usable&&!(usable&(machine.game==='x'?1:2)))choose((usable&1)?'x':'3')
 for(const b of document.querySelectorAll('[data-game]')){
   b.disabled=!(usable&(b.dataset.game==='x'?1:2))
 }
 configure()
 show('home',true);show('notice',false);show('field',false)
 show('single',false)
 $('single').disabled=!ready
 show('choose',false)
 if(machine.owner&&machine.paired)signal({t:'form',g:machine.game})
 show('missions',machine.owner);show('join',!machine.owner&&!machine.paired)
 show('choose',false)
 show('invitation',machine.owner&&!!machine.room)
 show('cancel',!!ws)
 const leave=local?'返回首页':machine.owner?'关闭房间':'离开房间'
 text('cancel',machine.room||machine.paired?leave:'取消连接')
 text('exit',leave);text('leave',leave)
 $('code').disabled=!!ws||!!invite
 show('scan',machine.titles!==3||!!loadIssue)
 $('scan').disabled=!ready
 $('start').disabled=campaign.writes>0||(!machine.paired&&!!ws)||(!machine.owner&&machine.paired)||!ready||!mask
 text('start',machine.owner?(machine.paired?'选择武器':machine.room?'等待加入':'创建房间'):(machine.paired?'已加入房间':'加入房间'))
 text('state',local?'本地双人':machine.paired?(machine.owner?'同伴已加入':'等待房主选择任务'):machine.room?'等待另一位玩家加入':ws?'正在连接中转…':'')
 if(loadIssue)text('state',loadIssue)
 else if(machine.paired&&machine.peerTitles===null)text('state','正在核对双方版本…')
 else if(machine.paired&&!mask)text('state','暂时无法匹配双方的版本')
 text('copy',(machine.room.match(/.{1,4}/g)||[]).join('-'))
}
function send(s){
 if(ws?.readyState!==1)return false
 // Only shed superseded motion when the local socket is congested.
 // A pause, transition, or final pose has no future sample to replace it.
 if(ws.bufferedAmount>220000){
   if(s[0]==='S'&&s[1]!=='{')return false
   if(s[0]==='F'){
      const fields=s.split('|',4)[3]?.split(',').length
      if(fields!==(machine.game==='x'?10:14))return false
   }
 }
 ws.send(s);return true
}
function signal(msg){send('S'+JSON.stringify(msg))}
// The transport can stay connected while one gameplay stream stops.
// Suspend both games, then exchange two fresh probes through the *gameplay*
// directions before the host lets either player move again. A pong on the
// signalling channel alone cannot resume combat.
function clearFlow(){
 Object.assign(flow,{since:0,waiting:false,key:'',sent:0,good:0,echoed:0})
}
function canFreeze(){
 return !local&&!cabinet?.open&&machine.playing&&machine.paired&&machine.ending===null&&!machine.terminal&&
        machine.localReady&&machine.remoteReady&&!machine.userPause
}
function freezeFlow(key=''){
 if(!canFreeze()||machine.paused&&!flow.waiting)return
 if(flow.waiting&&(!key||key===flow.key))return
 if(machine.owner)key=freshID(4)
 if(key&&(!/^[a-f0-9]{8}$/.test(key)||key===flow.previous))return
 Object.assign(flow,{waiting:true,key,good:0,sent:0,echoed:0})
 hold('等待网络恢复','stream')
 if(machine.owner)signal({t:'freeze',id:machine.round.id,key})
 else if(!key)signal({t:'stalled',id:machine.round.id})
}
function thawFlow(key){
 if(!flow.waiting||!key||key!==flow.key||!canFreeze())return
 flow.previous=key
 clearFlow();unpause()
}
function flowProbe(data){
 if(!flow.waiting||!flow.key||!canFreeze()||document.hidden)return
 const [id,key,num]=data.slice(1).split('.')
 if(id!==machine.round.id||key!==flow.key||!/^\d{1,9}$/.test(num))return
 if(!machine.owner){send('S'+data);return}
 const n=+num
 if(n<=flow.echoed||n>flow.sent||flow.sent-n>Math.max(6,Math.ceil(machine.rtt/120)+2))return
 flow.echoed=n
 if(++flow.good<2)return
 signal({t:'thaw',id,key});thawFlow(key)
}
setInterval(()=>{
 if(!canFreeze())return
 if(flow.waiting){
   if(machine.owner&&!document.hidden){
      if(flow.sent%5===0)signal({t:'freeze',id:machine.round.id,key:flow.key})
      send('F!'+machine.round.id+'.'+flow.key+'.'+(++flow.sent))
   }else if(!machine.owner&&!flow.key)signal({t:'stalled',id:machine.round.id})
   return
 }
 if(machine.paused||!flow.since)return
 const deadline=wire.received?Math.max(660,Math.min(1750,2*machine.rtt+250)):3500
 if(now()-Math.max(flow.since,wire.last)>deadline)freezeFlow()
},125)
let retrySince=null,retryTimer
function retryLink(){
 if(manual)return false
 if(retrySince===null)retrySince=now()
 const delay=Math.min(2400,500*++retries)
 // The relay retains the host session for 40 seconds after transport loss.
 // A fast connection refusal should not exhaust the entire window.
 if(now()-retrySince+delay> (machine.playing?39500:15000))return false
 clearTimeout(retryTimer)
 retryTimer=setTimeout(()=>{if(!manual&&!ws)connect()},delay)
 return true
}
function connect(){
 if(manual||ws&&ws.readyState<2)return
 clearTimeout(retryTimer)
 const code=machine.owner?'':invite||$('code').value.toUpperCase().replace(/[\s-]/g,'')
 if(!machine.owner&&!/^[A-Z2-7]{12}$/.test(code)){text('state','邀请码应有 12 位');return}
 if(!machine.owner)invite=code
 const s=ws=new WebSocket(new URL('link3',location.href).href.replace(/^http/,'ws'))
 if(!machine.playing)menu()
 s.onopen=()=>s.send('A'+JSON.stringify({Role:machine.owner?'host':'guest',Code:code,Session:session}))
 s.onmessage=e=>{if(ws===s)receive(e.data)}
 s.onerror=()=>{}
 s.onclose=()=>{
  if(s!==ws||manual)return
  ws=null;machine.paired=false;machine.peerTitles=null
  if(machine.playing)hold('正在重新连接')
  else menu()
  if(!retryLink()){retrySince=null;retries=0;invite='';if(machine.playing)notice('连接已断开','返回大厅后重新配对');else{menu();text('state','无法连接中转')}}
 }
}
function receive(s){
 const k=s[0],data=s.slice(1)
 if(k==='E'){
   const why=({invite:'邀请码无效或已过期',expired:'邀请码已过期，请房主重新创建房间',denied:'房主密钥不匹配',busy:'中转房间已被占用',full:'房间已满',version:'请使用相同版本的程序。本机为 '+machine.version,offline:'无法连接中转服务器',owner:'缺少房主密钥'})[data]||'连接失败'
   if(ws){const old=ws;ws=null;old.close()}
   machine.paired=false;machine.peerTitles=null
   if(data==='offline'&&retryLink()){
     if(machine.playing)hold('正在重新连接')
   }else{
     retrySince=null;retries=0
     if(!machine.owner&&(data==='invite'||data==='expired')&&machine.playing){
        invite='';$('code').value=''
        backToRoom(false)
        text('state','原房间已关闭或过期，请输入新的邀请码')
     }else if(machine.playing)hold(why)
     else{machine.room='';invite='';menu();text('state',why)}
   }
 }else if(k==='W'){
   retrySince=null;retries=0
   const replaced=machine.owner&&machine.room&&machine.room!==data
   machine.room=data
   if(replaced)retryRound=null
   if(replaced&&machine.playing)backToRoom()
   if(!machine.playing)menu()
 }else if(k==='N'){
   machine.paired=data==='paired'
   if(machine.paired){
     retrySince=null;retries=0;signal({t:'titles',mask:machine.titles})
     if(machine.owner&&!machine.playing)signal({t:'lobby'})
   }
   else machine.peerTitles=null
   if(!machine.playing)menu()
   else if(!machine.paired)hold('等待另一位玩家')
   else if(machine.owner){
     // The peer may have missed the transition itself. Re-send the same
     // id before resume, only while waiting for the first preparation.
     // An already loading guest treats this as a duplicate.
     if(!peerPrepared&&!machine.localReady&&!machine.remoteReady&&wire.ticks===0&&machine.ending===null)
        signal(machine.round)
     signal({t:'resume',id:machine.round.id,paused:machine.userPause,end:machine.ending})
   }
 }else if(k==='M'){
   [wire.outBytes,wire.inBytes]=data.split(',').map(Number)
 }else if(k==='P')send('R'+data)
 else if(k==='R')machine.rtt=Math.max(0,Math.round(now()-(+data)))
 else if(k==='S'&&data[0]==='{'){
   let msg
   try{msg=JSON.parse(data)}catch{return}
   if(!msg||typeof msg!=='object')return
   if(msg.t==='form'&&!machine.owner&&!machine.playing&&(msg.g==='x'||msg.g==='3')){
     choose(msg.g)
     return
   }
   if(msg.t==='lobby'&&!machine.owner){backToRoom(false);return}
   if(msg.t==='titles'&&[0,1,2,3].includes(msg.mask)){
     machine.peerTitles=msg.mask
     if(!machine.playing)menu()
     return
   }
   if(msg.t==='resume'&&!machine.owner&&(!machine.playing||msg.id!==machine.round?.id)){
     if(machine.playing)backToRoom()
     signal({t:'fresh',id:msg.id});return
   }
   if(msg.t==='launch'&&!machine.owner&&validRound(msg)&&machine.round?.id!==msg.id)launch(msg)
   else if(machine.playing&&msg.id&&msg.id===machine.round?.id) {
     if(cabinetMessage(msg))return
     if(msg.t==='loadFailed'){loadFailure(msg.id,msg.cause,true);return}
     if(msg.t==='freeze'&&!machine.owner&&typeof msg.key==='string')freezeFlow(msg.key)
     if(msg.t==='stalled'&&machine.owner)freezeFlow()
     if(msg.t==='thaw'&&!machine.owner)thawFlow(msg.key)
     if(msg.t==='end'&&!machine.owner)lastPose(msg)
     if(msg.t==='settled'&&machine.owner&&wire.pendingEnd&&msg.tick===wire.pendingEnd.tick&&msg.code===machine.ending){
       wire.pendingEnd=null
       lockRoundChoices(false)
       text('detail',finalMessage())
       if(machine.ending===1){saveVictory();scheduleAdvance();if(returning)regroup()}
     }
     if(msg.t==='select'&&!machine.owner)backToRoom()
     if(msg.t==='prepared'){peerPrepared=true;allowLoad?.();allowLoad=null}
     if(msg.t==='loaded'){machine.remoteReady=true;begin()}
     if(msg.t==='go'&&!machine.owner){machine.remoteReady=true;begin()}
     if(msg.t==='fresh'&&machine.owner&&machine.playing){backToRoom();return}
     if(msg.t==='resume'&&!machine.owner){
       const paused=msg.paused===true||machine.userPause
       signal({t:'resumed',id:msg.id,paused})
       restoreLink(paused,msg.end)
     }
     if(msg.t==='resumed'&&machine.owner)restoreLink(machine.userPause||msg.paused===true,machine.ending)
     if(msg.t==='halt'&&machine.ending===null){machine.userPause=true;hold('战斗暂停')}
     if(msg.t==='continue')unpause()
   }
 }else if((k==='F'&&!machine.owner)||(k==='S'&&machine.owner)){
   if(!machine.playing||data.length>80000)return
   if(data[0]==='!'){flowProbe(data);return}
   const a=data.split(';')
   if(a[0]!==machine.round.id||!/^\d{1,4},\d{1,3},\d{1,3}$/.test(a[1])||!a[2]||!/^[\d,|.\-:]+$/.test(a[2]))return
   const fields=a[2].split('|')
   if(a.length!==3&&(machine.owner||a.length!==4)||fields.length<4||machine.owner&&fields.length!==4)return
   if(fields.length>4&&!validState(fields,machine.game))return
   const tick=+fields[0]
   if(!Number.isSafeInteger(tick)||tick<=wire.received)return
   if(a.length===4&&!machine.owner)player?.world?.rules.receive(a[3],tick)
   const keys=a[1].split(',')
   const subject=fields[machine.owner?2:1].split(',')
   // Inputs from different lives or vehicles must never be combined, even
   // when several updates land during a single local simulation step.
   const knocked=Number(subject[7])>0
   const life=[subject[8],subject[10],subject[11],fields[3].split(',')[2]].join(':')
   const body=life+(knocked?':down':':live')
   if(body!==wire.body){
      // A delayed burst can contain both a final valid trigger and the
      // guest's first down frame. Preserve just those accepted permits
      // until the host consumes them. Never copy movement across the KO.
      const frozen=machine.owner&&knocked&&wire.body===life+':live'
      const issued=frozen?wire.actions.filter(a=>a.permitted):[]
      const discard=wire.discard
      clearRemoteButtons();wire.body=body
      if(frozen){wire.actions=issued;wire.discard=discard}
   }
   const raw=Number(keys[0])
   const down=knocked?0:raw&(machine.game==='x'?2047:255)
   if(!knocked&&machine.game==='3'&&(raw&2056)===2056)wire.press|=2056
   keys[0]=down
   // Direction and action bits can accumulate across several messages,
   // but a direct weapon choice is a number. The latest selection wins.
   wire.press|=(down&~wire.down)&255
   if(down&1792)wire.press=(wire.press&255)|(down&1792)
   // Store native trigger decisions with the exact camera, body and gun.
   // When two clicks arrive together, preserve the release between them.
   const shot=()=>({tap:wire.press,keys:keys.join(','),sample:fields.slice(0,4).join('|')})
   const rise=(down&16)&&!(wire.down&16)
   if(machine.owner){
     const m=fields[3].split(',')
     const permitted=m.length===(machine.game==='x'?10:14)&&+m.at(-1)>0
     if(!(down&16)&&(wire.down&16))wire.release=shot()
     if(rise||(down&16)&&permitted){
        if(rise&&wire.release&&wire.actions.length)wire.actions.push(wire.release)
        wire.release=null
        wire.actions.push({...shot(),permitted});wire.press=0
        // Allow an entire delayed burst including interleaved button-up
        // events. Under overload discard a non-firing edge first. Generation
        // changes and the 420 ms idle guard still clear all pending input.
        if(wire.actions.length>48){
           while(wire.actions.length>48){
              const skip=wire.actions.findIndex(a=>!a.permitted)
              wire.actions.splice(Math.max(0,skip),1)
           }
        }
     }
   }else if(rise&&!wire.shot)wire.shot=shot()
   wire.down=down
   wire.received=tick;wire.last=now();wire.remote=keys.join(',');wire.other=a[2]
   if(!machine.owner&&fields.length>4){
     const meta=fields[3].split(',')
     // A newer pose can arrive before the game consumes these actors.
     // Keep the pending-wave count with its own world sample, never
     // with the later pose. This extra field stays inside this client.
     if(machine.game==='3')fields[4]+=','+meta[12]
     wire.latest=fields.slice(4).join('|')
     if(meta.length===(machine.game==='x'?10:14)&&['0','1'].includes(meta.at(-1))){
       wire.finalTick=tick;wire.finalCode=+meta.at(-1)
       lastPose({id:a[0],tick,code:wire.finalCode})
     }
   }
 }
}
function validState(f,game){
 const x=game==='x'
 if(f.length!==(x?11:9))return false
 const h=f[4].split(',').map(Number)
 if(h.length!==7||h[0]!==+f[0]||!h.every(Number.isSafeInteger))return false
 if(!x&&!/^\d{1,5}$/.test(f[3].split(',')[12]))return false
 const rows=f[5]?f[5].split(':'):[]
 const live=new Set()
 let actors=0,shots=0,sum=0
 for(const row of rows){
   const a=row.split(',').map(Number)
   if((x?a.length!==16:![9,10,13].includes(a.length)&&!(a[1]===7&&a[8]===102&&a.length>=20&&a.length<=44&&a.length%2===0))||!a.every(Number.isFinite))return false
   if(!(a[0]>0)||live.has(a[0]))return false
   live.add(a[0])
   if(!x&&a[1]===10){shots++;continue}
   actors++
   sum+=x?a[8]:Math.max(0,a[5])
 }
 if(x){
   const p=f[6]?f[6].split(':'):[]
   shots=p.length
   for(const r of p)if(r.split(',').length!==7)return false
 }
 return actors===h[x?4:1]&&sum===h[x?5:2]&&shots===h[x?6:3]
}
function validRound(c){
 return Number.isInteger(c.flags)&&c.flags>=0&&c.flags<=(c.g==='3'?15:7)&&(!c.carry||typeof c.carry==='string'&&/^[0-9,:|.\-]{1,1600}$/.test(c.carry))&&['x','3'].includes(c.g)&&Number.isInteger(c.n)&&c.n>=1&&c.n<=5&&Number.isInteger(c.s)&&c.s>=(c.g==='3'&&c.n===4?2:1)&&c.s<=settings[c.g].ends[c.n-1]&&/^[a-z0-9]{8}$/.test(c.id)
}
function start(){
 if(solo.active||machine.playing||!ready||!machine.titles||campaign.writes)return
 if(!machine.paired){connect();return}
 if(!machine.owner)return
 const n=+$('chapter').value,s=+$('scene').value
 const retry=retryRound&&retryRound.g===machine.game&&retryRound.n===n&&retryRound.s===s&&
    retryRound.flags===(machine.flags&(machine.game==='3'?15:7))
 const saved=slot(),resume=saved&&!saved.complete&&saved===campaign.picked&&saved.n===n&&saved.s===s
 if(!retry){
    campaign.chain=!!resume||n===1&&s===1&&(!saved||saved.complete)
    campaign.replay=false
 }
 openBattle(n,s,retry?retryRound.carry:resume?saved.carry:'')
}
function openBattle(n,s,carry=''){
 if(!machine.owner||!machine.paired||wire.pendingEnd||!(available()&(machine.game==='x'?1:2)))return
 const msg={t:'launch',id:freshID(4),g:machine.game,n,s,carry,kit:!machine.playing||machine.ending!==1||n!==machine.round.n,flags:machine.flags&(machine.game==='3'?15:7)}
 if(validRound(msg)){signal(msg);launch(msg)}
}
async function launch(round){
 wipe()
 skin(round.g)
 cabinet=round.kit===true?{id:round.id,open:false,local:0,other:0,ready:false,rev:0,otherRev:0,type:0,otherType:0}:null
 returning=false;machine.kit=null;machine.kitTypes=null
 show('kit',false)
 show('soloBack',false)
 stopAdvance();cancelledRound='';campaign.picked=null;campaign.message=''
 retryRound=null
 loadIssue=''
 armLoading(round.id)
 allowLoad?.();allowLoad=null;prepared=peerPrepared=false
 resetInput();clearRemoteButtons();clearFlow()
 machine.game=round.g;machine.round=round;machine.userPause=false;machine.terminal=null;machine.ending=null;machine.carry=''
 if(machine.owner){
   $('chapter').value=round.n;showScene();$('scene').value=round.s
 }
 machine.localReady=machine.remoteReady=machine.paused=false
 machine.playing=true
 if($('settings').open)$('settings').close()
 configure()
 lockRoundChoices(false)
 Object.assign(wire,{readRetries:0,finalTick:0,finalCode:-1,finalPacket:null,pendingEnd:null,ticks:0,received:0,last:0,remote:'0,420,189',head:'',own:'',other:'',calls:0,errors:[],press:0,down:0,latest:'',applied:0})
 const f=settings[round.g]
 show('home',false);show('field',true);show('pause',true);show('leave',true)
 $('field').style.setProperty('--ratio',f.width/f.height)
 $('surface').replaceChildren()
 player=null
 notice('正在载入 · '+f.title,round.g==='x'?'任务 '+round.n:'第 '+round.n+'-'+round.s+' 节')
 if($('notice').dataset)$('notice').dataset.result='loading'
 show('restart',false)
 try{
   const loadingID=round.id
   const loading=makePlayer()
   prepared=true
   signal({t:'prepared',id:round.id})
   if(!local&&!peerPrepared)await new Promise(resolve=>{allowLoad=resolve})
   if(machine.round?.id!==round.id||!machine.playing)return
   player=loading
   $('surface').append(loading)
   loading.volume=muted?0:.65
   await loading.load(round.g,'duo',{
     local,transport:{c2frame:window.c2frame,c2view:window.c2view,c2config:window.c2config},
     stepped:world=>watchRound(world,loadingID),
     failed:error=>broken(loadingID,error)
   })
   if(machine.round?.id!==round.id||loading!==player||!machine.playing)return
   loading.volume=muted?0:.65
 }catch(err){broken(round.id,err)}
}
function restoreLink(stillPaused,ending){
 if(cabinet?.open){show('notice',false);show('kit',true);announceKit();return}
 if(!machine.localReady||!machine.remoteReady)armLoading(machine.round.id)
 if(ending===0||ending===1){
   machine.ending=null
   if(machine.owner){
     if(wire.finalPacket)send(wire.finalPacket)
     finish(ending)
   }else if(wire.finalTick&&wire.finalCode===ending){
     lastPose({id:machine.round.id,tick:wire.finalTick,code:ending})
   }else hold('等待同步结算')
   return
 }
 if(stillPaused){machine.userPause=true;hold('战斗暂停');return}
 if(prepared)signal({t:'prepared',id:machine.round.id})
 if(machine.localReady)signal({t:'loaded',id:machine.round.id})
 unpause()
}
function begin(){
 if(!machine.localReady||!machine.remoteReady||!machine.paired||machine.paused||cabinet?.open)return
 clearTimeout(loadTimer)
 if(machine.owner)signal({t:'go',id:machine.round.id})
 if(!flow.since){flow.since=now();wipe()}
 show('notice',false)
}
function hold(title,why=''){
 if(why!=='stream')clearFlow()
 resetInput();machine.paused=true;wire.last=-Infinity;clearRemoteButtons()
 if(player)player.suspend()
 notice(title)
}
function unpause(){
 if(cabinet?.open||!machine.paused||!machine.paired||machine.ending!==null||flow.waiting)return
 machine.userPause=false
 flow.since=now()
 resetInput();clearRemoteButtons();wire.last=-Infinity;machine.paused=false
 if(player)player.resume()
 show('notice',false)
}
function pause(){
 if(cabinet?.open||machine.paused||!machine.playing||!machine.paired||!machine.localReady||!machine.remoteReady)return
 machine.userPause=true
 signal({t:'halt',id:machine.round.id});hold('战斗暂停')
}
function exit(){
 manual=true;send('Cbye');ws?.close();location.assign('./')
}
function saveCarry(data){if(machine.owner&&typeof data==='string'&&/^[0-9,:|.\-]{1,1600}$/.test(data))machine.carry=data}
window.c2config=()=>[machine.round.n,machine.round.s,machine.owner?1:2,machine.round.flags].join(',')+';'+(machine.round.carry||'')
window.c2view=s=>{
 if(s.startsWith('permit ')){
    const [,tick,on]=s.split(' ')
    sealInput(Number(tick),Number(on));return
 }
 if(s.startsWith('carry ')){saveCarry(s.slice(6));return}
 if(s.includes(' error ')){
    telemetry(s)
    const id=machine.round?.id
    if(!machine.localReady||wire.ticks<1)queueMicrotask(()=>loadFailure(id,'player'))
    else notice('游戏运行异常',s.split('\n')[0])
 }
 else if(s.startsWith('result ')&&machine.owner){
   const id=machine.round.id
   queueMicrotask(()=>{if(id===machine.round?.id)finish(Number(s.slice(7)))})
 }
 else console.debug(s)
}
// The guest simulates the button first. Our native callbacks seal its
// packet in the same game step, on the stock weapon's own cooldown clock.
function sealInput(tick,accepted){
 const hold=wire.offer
 if(!hold||hold.tick!==tick)return
 wire.offer=null
 if(machine.playing&&!machine.paused&&machine.round?.id===hold.id)
    send(hold.packet+','+(Number.isInteger(accepted)&&accepted>0&&accepted<=131071?accepted:0))
}
window.c2frame=state=>{
 if(!machine.playing)return ''
 if(state==='!'){
   if(!machine.localReady){
      machine.localReady=true;if(local)machine.remoteReady=true;signal({t:'loaded',id:machine.round.id})
      text('detail','等待另一位玩家载入…');begin()
   }
   return machine.paired&&machine.remoteReady?'go':''
 }
 wire.ticks=parseInt(state,10);wire.own=state;wire.calls++
 if(machine.game==='3'){
    const self=state.split('|',3)[machine.owner?1:2]?.split(',')||[]
    const body=[self[8],self[10],self[11],+self[7]>0].join(':')
    if(controls.body!==body){
       controls.downAt=-20;controls.prev=controls.bits&255;controls.sPress=0;controls.body=body
    }
 }
 const own=[inputBits(wire.ticks),...(controls.firePoint||[controls.x,controls.y])].join(',')
 controls.firePoint=null
 if(local)return own+','+pad.sample(player.world).join(',')+';'
 const term=machine.terminal
 if(term&&Number(state.split('|')[3]?.split(',')[3])>=term.tick){
   queueMicrotask(()=>{if(machine.terminal===term)finish(term.code)})
 }
 const id=machine.round.id
 const header=(machine.owner?'F':'S')+id+';'+own+';'+state
 if(wire.offer)sealInput(wire.offer.tick,0)
 if(machine.owner){
    const rules=player.world.rules
    const transmit=()=>{
       if(!machine.playing||id!==machine.round?.id)return
       const extra=rules.exportFrame()
       const packet=extra?header+';'+extra:header
       if(state.split('|',4)[3]?.split(',').length===(machine.game==='x'?10:14))wire.finalPacket=packet
       send(packet)
    }
    if(rules.sealAfterMove)rules.sealAfterMove(transmit)
    else transmit()
 }else if(parseInt(own,10)&16)wire.offer={tick:wire.ticks,id,packet:header}
 else send(header)
 const [remote,moving]=peerSample()
 const snapshot=wire.latest?'|'+wire.latest:''
 wire.latest=''
 // The extra fields stay in this game. A new press after pause or blur
 // must not inherit the last held key from before the interruption.
 const clearRemote=wire.discard&&machine.owner
 const discard=controls.resetButtons?','+(clearRemote?1:0)+',1':clearRemote?',1':''
 controls.resetButtons=wire.discard=false
 return (machine.owner?own+','+remote:remote+','+own)+discard+';'+moving+snapshot
}
function clearRemoteButtons(){
 wire.down=wire.press=0;wire.shot=null;wire.actions=[];wire.release=null;wire.body='';wire.discard=true
}
function pressed(keys,taps){
 if(!taps)return keys
 const cols=keys.split(','),mask=Number(cols[0])
 cols[0]=((mask|taps)&(2048|255))|((taps&1792)||(mask&1792))
 return cols.join(',')
}
function peerSample(){
 const moving=wire.other.split('|').slice(0,4).join('|')
 if(machine.paused||now()-wire.last>=420){
   clearRemoteButtons()
   return ['0,420,189',moving]
 }
 const shot=machine.owner?wire.actions.shift():wire.shot
 wire.shot=null
 if(shot&&machine.owner){
   // Newer input remains pending for the next step. The ack must follow
   // the consumed sample, not the highest tick already in the socket.
   return [pressed(shot.keys,shot.tap),shot.sample]
 }
 let remote=pressed(wire.remote,wire.press)
 wire.press=0
 if(shot&&shot.sample!==moving){
   // Never rewind a received world snapshot just to animate the other gun.
   // Preserve its firing point in world space in the current viewport.
   const at=shot.sample.split('|')[3].split(',').map(Number)
   const current=moving.split('|')[3].split(',').map(Number)
   const coords=shot.keys.split(',').map(Number)
   if([at[0],at[1],current[0],current[1]].every(Number.isFinite))
     remote=[remote.split(',')[0],Math.round(coords[1]+(current[0]-at[0])/10),Math.round(coords[2]+(current[1]-at[1])/10)].join(',')
 }
 return [remote,moving]
}
function continueGame(){signal({t:'continue',id:machine.round.id});unpause()}
function key(e,b){
 if(cabinet?.open&&!$('settings').open&&!$('kit').hidden){
   if(b&&!e.repeat&&!e.isComposing&&!e.metaKey&&!e.altKey&&!e.ctrlKey&&!cabinet.ready){
     const slot=/^(?:Digit|Numpad)([1-6])$/.exec(e.code)
     const target=slot?$('weapons').querySelectorAll('button:not([hidden])')[+slot[1]-1]:
      e.code==='PageUp'?$('kitPrev'):e.code==='PageDown'?$('kitNext'):null
     if(target&&!target.hidden&&!target.disabled){e.preventDefault();target.click()}
   }
   return
 }
 if(cabinet?.open||!machine.playing||$('settings').open||!machine.localReady||!machine.remoteReady)return
 if(e.code==='Escape'){
    e.preventDefault();e.stopPropagation()
    if(!b||e.repeat)return
    if(!machine.paused)pause()
    else if(machine.paired&&machine.userPause&&!flow.waiting&&machine.ending===null)continueGame()
    return
 }
 if(machine.paused)return
 if(local&&pad.key(e,b))return
 if(e.code==='KeyB'&&machine.game!=='x')return
 if(machine.game==='x'&&/^Digit[1-5]$/.test(e.code)){
   e.preventDefault();e.stopPropagation()
   if(b&&!e.repeat)controls.tap=(controls.tap&255)|(Number(e.code.slice(-1))<<8)
   return
 }
 if(keys[e.code]){
   e.preventDefault();e.stopPropagation()
   if(b){
      if(e.repeat)return
      if(keys[e.code]===8&&!(controls.bits&8)){
         if(machine.game==='3')controls.sPress=Math.min(2,(controls.sPress||0)+1)
         else floorEdge(8)
      }
      heldKeys.add(e.code)
      controls.bits|=keys[e.code];controls.tap|=keys[e.code]
   }else{
      const wasDown=heldKeys.delete(e.code)
      for(const code of heldKeys)if(keys[code]===keys[e.code])return
      if(wasDown&&keys[e.code]===8&&machine.game==='x')floorEdge(0)
      controls.bits&=~keys[e.code]
   }
 }
}
addEventListener('keydown',e=>key(e,true),true)
addEventListener('keyup',e=>key(e,false),true)
addEventListener('blur',resetInput)
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetInput()})
const field=$('field')
function point(e){
 const r=field.getBoundingClientRect(),f=settings[machine.game]
 const x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))
 controls.x=Math.round(x*f.width);controls.y=Math.round(y*f.height)
 $('pointer').style.left=x*100+'%';$('pointer').style.top=y*100+'%'
}
field.addEventListener('pointermove',point)
field.addEventListener('pointerdown',e=>{if(e.button===0&&!machine.paused&&machine.localReady&&machine.remoteReady){point(e);controls.firePoint??=[controls.x,controls.y];controls.bits|=16;controls.tap|=16}})
addEventListener('pointerup',e=>{if(e.button===0)controls.bits&=~16})
addEventListener('pointercancel',resetInput)
field.addEventListener('wheel',e=>{
 e.preventDefault()
 if(!machine.paused&&!$('settings').open&&machine.localReady&&machine.remoteReady&&e.deltaY!==0)
    controls.tap=(controls.tap&~96)|(e.deltaY<0?32:64)
},{passive:false})
field.addEventListener('contextmenu',e=>e.preventDefault())
for(const b of document.querySelectorAll('[data-game]'))b.onclick=()=>choose(b.dataset.game)
$('chapter').onchange=()=>{campaign.picked=null;showScene();displayCheckpoint()}
$('scene').onchange=()=>{campaign.picked=null;displayCheckpoint()}
$('saved').onclick=pickCheckpoint
$('stopNext').onclick=cancelAdvance
$('start').onclick=start
$('code').onkeydown=e=>{if(e.key==='Enter')start()}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(machine.room);text('state','已复制邀请码')}catch{text('state','请选择并复制上方邀请码')}}
$('cancel').onclick=$('leave').onclick=$('exit').onclick=()=>solo.active?solo.leave():exit()
$('settings').onclose=()=>{resetInput();solo.settingsClosed()}
$('options').onclick=()=>{resetInput();solo.suspend();$('settings').showModal()}
$('back').onclick=()=>$('settings').close()
$('pause').onclick=()=>{$('settings').close();pause()}
$('resume').onclick=continueGame
$('restart').onclick=restartRound
$('select').onclick=selectRound
$('next').onclick=advanceRound
$('sound').onclick=()=>{muted=!muted;text('sound',muted?'声音　关':'声音　开');if(player)player.volume=muted?0:.65;solo.sound(muted)}
show('full',!!document.fullscreenEnabled&&typeof document.documentElement.requestFullscreen==='function')
$('full').onclick=async()=>{
 try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
 }catch{text('full','无法全屏，请使用浏览器菜单')}
}
setInterval(()=>{if(ws?.readyState===1&&machine.paired)send('P'+Math.round(now()))},1500)
setInterval(()=>fetch('keep').catch(()=>{}),25000)
choose(new URLSearchParams(location.search).get('game')==='3'?'3':'x')
async function libraryInfo(){
 const r=await fetch('info',{cache:'no-store'})
 if(!r.ok)throw new Error('local launcher')
 return r.json()
}
async function scanLibrary(keepIssue=false){
 if(machine.playing)return
 if(!keepIssue)loadIssue=''
 ready=false;$('scan').disabled=true;$('start').disabled=true
 text('state','正在读取战役进度…')
 try{
   const v=await libraryInfo()
   await readProgress(local||v.owner&&mode!=='guest')
   ready=true
   if(machine.playing)return
   machine.owner=local||v.owner&&mode!=='guest';machine.titles=v.titles&3;
   if(local){machine.paired=true;machine.peerTitles=3}
   machine.version=v.build;text('version',v.build)
   machine.issues=Array.isArray(v.issues)?v.issues:[]
   if(machine.paired)signal({t:'titles',mask:machine.titles})
   if(machine.owner&&slot()&&!slot().complete&&!retryRound)pickCheckpoint()
   if(firstPage){firstPage=false;await solo.open(machine.game)}else menu()
 }catch{
   if(!machine.playing){show('home',true);text('state','本机启动器未连接，请重新打开程序。');show('scan',true);$('scan').disabled=false}
 }
}
$('scan').onclick=()=>scanLibrary()
// Only the host writes a campaign. The chapter boundary has no countdown.
// Returning to the hub keeps the invitation, then both pick independently.
let cabinet=null,returning=false
for(const event of ['pointerover','pointerout','focusin','focusout']){
 $('kit').addEventListener(event,e=>{if(e.target.closest('button'))cabinet?.paint?.()})
}
function closeLocker(){
 cabinet=null
 $('weapons').replaceChildren()
 $('belt').replaceChildren()
 for(const el of [...$('packs').children,$('kitPrev'),$('kitNext')])el.onclick=null
 show('kit',false)
}
function skin(g){
 document.body.dataset.game=g
 document.title=settings[g].title+' · 战役'
 $('logo').src='menu/'+(g==='x'?'x':'c3')+'-logo.png'
 $('logo').alt=settings[g].title
}
function wipe(){
 const layer=$('cut')
 layer.getAnimations().forEach(a=>a.cancel())
 if(matchMedia('(prefers-reduced-motion:reduce)').matches)return
 layer.animate([{opacity:.84},{opacity:1,offset:.15},{opacity:0}],{duration:480,easing:'ease-out'})
}
function chapterDone(){
 const r=machine.round
 return !!(r&&machine.ending===1&&r.s===settings[r.g].ends[r.n-1])
}
function scorecard(){
 const r=machine.round,w=player?.world
 if(!r||!w)return
 const d=w.rules.duo
 const count=w.rules.feedbackCounts
 const score=r.g==='3'?d.d?.score:d.g?.money
 text('summaryName',settings[r.g].title+'　·　'+pointName(r.g,r.n,r.s))
 text('summaryValue',(r.g==='3'?'积分　':'军费　')+(Number(score)||0).toLocaleString('zh-CN'))
 for(const i of [0,1]){
   text('u'+i,count.hit[i]+' 次命中')
   text('v'+i,count.hurt[i]+' 次受击')
 }
}
function restrict(){
 if(!machine.owner||machine.playing||!ready)return
 const c=slot()
 const chapter=c?.complete?5:c?.n??1
 const select=$('chapter')
 for(const option of select.options)option.disabled=+option.value>chapter
 if(+select.value>chapter){select.value=chapter;showScene();return}
 const scene=$('scene')
 for(const opt of scene.options)opt.disabled=!c?.complete&&+select.value===chapter&&+opt.value>(c?.s??1)
 if(scene.selectedOptions[0]?.disabled)scene.value=c?.s??1
}
async function regroup(){
 if(!machine.playing||!machine.paired||!machine.owner||machine.ending!==1)return
 if(wire.pendingEnd){returning=true;return}
 stopAdvance()
 const r=machine.round,n=following()
 returning=false
 await campaign.queued
 if(!machine.playing||r!==machine.round)return
 backToRoom()
 if(n){
    $('chapter').value=n[0];showScene();$('scene').value=n[1]
    const c=slot()
    if(c&&!c.complete&&c.n===n[0]&&c.s===n[1])campaign.picked=c
    const nextCarry=machine.game==='x'||n[0]===r.n?machine.carry:''
    if(campaign.problem){
       retryRound={g:machine.game,n:n[0],s:n[1],flags:r.flags,carry:nextCarry}
    }
 }else{$('chapter').value=r.n;showScene();$('scene').value=r.s}
 displayCheckpoint()
 text('state',n?'队伍已返回主页，准备好后可重新配装':'战役已完成')
}
function requestRegroup(){
 if(!machine.playing||!machine.paired||machine.ending!==1)return
 stopAdvance()
 if(machine.owner)regroup()
 else {signal({t:'regroup',id:machine.round.id});text('detail','正在返回主页…')}
}
function broken(id,error){
 if(machine.round?.id!==id)return
 telemetry(String(error?.stack||error).slice(0,650))
 signal({t:'loadFailed',id,cause:'player'})
 loadFailure(id,'player',true)
}
function watchRound(w,id){
 if(!cabinet||id!==cabinet.id||cabinet.open||!machine.paired||machine.paused||machine.ending!==null)return
 const {duo,link}=w.rules
 if(!duo?.active||!duo.p1||!duo.p2||!link.control()||!wire.ticks)return
 const p=cabinet
 p.open=true
 resetInput();clearRemoteButtons();clearFlow()
 player.suspend()
 show('notice',false);show('kit',true)
 text('seat',machine.owner?'1P':'2P')
 text('missionName',settings[machine.game].title+'　·　'+pointName(machine.game,machine.round.n,machine.round.s))
 p.packs=chapterPacks(w,machine.round)
 show('packs',!!p.packs)
 const variants=Array.from($('packs').children)
 function selectPack(type){
   if(cabinet!==p||p.ready||p.paint&&type===p.type)return
   p.type=type
   p.local=drawKit(w,!machine.owner,$('weapons'),value=>{p.local=value;p.paint?.()},p.packs?.[type])
   for(const [index,button] of variants.entries())button.setAttribute('aria-pressed',String(index===type))
   p.paint?.()
 }
 for(const [index,button] of variants.entries()){
   button.disabled=false
   button.onclick=()=>selectPack(index)
 }
 selectPack(0)
 show('localKit',local)
 if(local)p.other=drawKit(w,true,$('weapons2'),value=>{p.other=value})
 text('kitStatus','选择首发武器')
 $('confirmKit').disabled=false
 text('confirmKit','准备就绪')
 p.paint=locker(w,machine.owner,p,machine.round)
 refreshLocker()
 wipe()
 }
// These controls run only while the first playable frame is suspended.
// Keep choices local until ready, then identify each consent by revision.
// The second acknowledgement prevents a late withdrawal from splitting
// the room into one fighting player and one player still at the locker.
function refreshLocker(){
 const p=cabinet
 if(!p?.open)return
 const status=p.locked?'双方已就绪':p.ready?'等待队友选择武器…':p.otherReady?'队友已就绪，请选择首发武器':'选择首发武器'
 text('kitStatus',status)
 const action=p.locked?'双方已就绪':p.ready?'取消准备':'准备就绪'
 $('kitBack').disabled=!!p.locked
 $('confirmKit').disabled=!!p.locked
 $('confirmKit').title=action
 text('confirmKit',action)
 for(const b of [...$('weapons').children,...$('packs').children])b.disabled=p.ready||!!b.dataset.empty
 p.paint?.()
}
function announceKit(){
 const p=cabinet
 if(!p?.open||!machine.paired)return
 if(!p.ready){
    if(p.rev)signal({t:'kitEdit',id:p.id,rev:p.rev})
    return
 }
 signal({t:'kitReady',id:p.id,rev:p.rev,gun:p.local,type:p.type})
 if(p.otherReady&&machine.owner){
   if(!p.locked){p.locked=true;refreshLocker()}
   signal({t:'kitCheck',id:p.id,host:p.rev,guest:p.otherRev})
 }
}
function enterBattle(picks,types){
 if(!cabinet?.open||!cabinet.ready||!Array.isArray(picks)||picks.length!==2)return
 const w=player.world
 const index=machine.owner?0:1
 if(picks[index]!==cabinet.local||types?.[index]!==cabinet.type)return
 if(!deploy(w,cabinet.packs,types,picks)){
   $('kitBack').disabled=false
   text('kitStatus','两端背包不一致，请返回主页后重试')
   cabinet.paint?.()
   return
 }
 if(machine.owner&&!local)signal({t:'kitOn',id:cabinet.id,picks,types})
 machine.kit=picks;machine.kitTypes=types
 closeLocker()
 // Both sides have stopped on their first controllable step. The
 // pre-deployment packet still contains the default weapon.
 resetInput();clearRemoteButtons()
 wire.other=wire.latest='';wire.last=0;wire.received=0
 flow.since=now()
 show('kit',false);show('notice',false)
 machine.paused=machine.userPause=false
 wipe();player.resume()
}
function cabinetMessage(msg){
 if(msg.t==='regroup'&&machine.owner&&machine.ending===1){regroup();return true}
 if(msg.t==='kitBack'&&machine.owner&&cabinet){backToRoom();return true}
 if(!cabinet){
    if(msg.t==='kitReady'&&machine.owner&&machine.kit)signal({t:'kitOn',id:msg.id,picks:machine.kit,types:machine.kitTypes})
    return false
 }
 const p=cabinet
 if(msg.t==='kitReady'||msg.t==='kitEdit'){
   if(!Number.isSafeInteger(msg.rev)||msg.rev<1||msg.rev<p.otherRev)return true
   if(msg.t==='kitReady'&&!((msg.type===0||msg.type===1)&&Number.isInteger(msg.gun)&&msg.gun>=0&&msg.gun<=200))return true
   if(msg.rev===p.otherRev)return true
   p.otherRev=msg.rev;p.otherReady=msg.t==='kitReady'
   p.other=p.otherReady?msg.gun:0;p.otherType=p.otherReady?msg.type:0
   p.locked=false
   refreshLocker()
   if(p.ready&&machine.owner&&p.otherReady)announceKit()
   return true
 }
 if(msg.t==='kitCheck'&&!machine.owner){
   if(p.open&&p.ready&&p.otherReady&&msg.host===p.otherRev&&msg.guest===p.rev){
     if(!p.locked){p.locked=true;refreshLocker()}
     signal({t:'kitAck',id:p.id,host:msg.host,guest:msg.guest})
   }else announceKit()
   return true
 }
 if(msg.t==='kitAck'&&machine.owner){
   if(p.ready&&p.otherReady&&p.locked&&msg.host===p.rev&&msg.guest===p.otherRev)
     enterBattle([p.local,p.other],[p.type,p.otherType])
   return true
 }
 if(msg.t==='kitOn'&&!machine.owner){
   if(p.locked&&p.otherReady&&msg.picks?.[0]===p.other&&msg.types?.[0]===p.otherType)
     enterBattle(msg.picks,msg.types)
   return true
 }
 return false
}
$('regroup').onclick=$('rearm').onclick=requestRegroup
$('confirmKit').onclick=()=>{
 const p=cabinet
 if(!p?.open||p.locked)return
 p.ready=!p.ready
 p.rev++
 if(local){enterBattle([p.local,p.other],[p.type,p.otherType]);return}
 refreshLocker();announceKit()
}
$('kitBack').onclick=()=>{
 if(!cabinet)return
 if(machine.owner)backToRoom()
 else signal({t:'kitBack',id:cabinet.id})
}
setInterval(()=>{if(cabinet?.open&&cabinet.ready)announceKit()},1800)
let firstPage=true
const solo=soloSession({$,text,show,makePlayer,settings,wipe,menu,
 duo(){if(machine.owner)start();else $('code').focus({preventScroll:true})},volume:()=>muted?0:.65,notify:message=>text('state',message)})
$('single').onclick=()=>{
 if(ws||machine.playing||!ready)return
 solo.open(machine.game)
}
$('start').addEventListener('click',e=>unlock(machine.game,'duo',e),true)
$('code').addEventListener('keydown',e=>{if(e.key==='Enter')unlock(machine.game,'duo',e)})
scanLibrary()

