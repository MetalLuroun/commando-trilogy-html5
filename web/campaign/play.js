'use strict';
(() => {
 const $=id=>document.getElementById(id);
 const show=(id,yes)=>$(id).hidden=!yes;
 const text=(el,s)=>{if(typeof el==='string')el=$(el);s=String(s);if(el.textContent!==s)el.textContent=s};
 const fmt=c=>String(c||'').match(/.{1,4}/g)?.join('-')||'';
 const now=()=>performance.now();
 let info,manifest,mode='local',game=null,settings=null,muted=false;
 const ends=[0,3,7,16,24];
 // Only five of the nine boss encounters have unique stock nameplates.
 // The same BOSS2 sprite also appears twice in chapter four. Two giant
 // enemies have health but no stock name artwork. Keep their native names.
 const encounters={'1-3':0,'2-7':1,'3-16':2,'4-2':1,'4-6':5,'4-9':6,'4-21':1,'4-23':3,'4-24':4};
 const nameplates=['武装投石车','断水流大师','双钳屠戮者','末日拖车','战国暴君','巨型机器人','巨型武士'];
 const teamRank=()=>mode==='guest'?(game?.rank||1):C2.campaign.rank;
 function missions(latest=false){
   const rank=C2.campaign.rank,at=Math.min(rank,12)-1;
   const d=latest?Math.floor(at/4):Math.min(+$('difficulty').value,Math.floor(at/4));
   for(const [n,option]of [...$('difficulty').options].entries())option.disabled=n*4>=rank;
   $('difficulty').value=String(d);
   let chapter=latest?at%4+1:Number($('startAt').value.split(',')[0]);
   if(!chapter||chapter+4*d>rank)chapter=1;
   $('startAt').replaceChildren();
   for(let n=1;n<=4;n++){
     const lock=n+4*d>rank;
     const o=new Option('第 '+n+' 章'+(lock?' · 未解锁':''),n+',1');
     o.disabled=lock;$('startAt').append(o)
   }
   $('startAt').value=chapter+',1'
 }
 $('difficulty').onchange=()=>missions();
 const b1=$('hud1'),b2=$('hud2'),art=C2.original;
 let desk;
 [b1,b2].forEach(art.initBar);
 const input=new C2.Input($('surface'),{
   playing:()=>!!game?.running,
   inSession:()=>!!game,
   togglePause:()=>pauseToggle(),full:()=>fullscreen(),lost:()=>lostFocus(),
   point:pt=>{if(game?.running)position($(game.role==='guest'?'aim2':'aim1'),pt.x,pt.y)}
 });
 function choose(role){
   mode=role; input.mode=role;
   $('home').dataset.mode=role;
   document.querySelectorAll('[data-mode]').forEach(el=>{
     const active=el.dataset.mode===role;
     el.setAttribute('aria-pressed',String(active));el.classList.toggle('active',active)
   });
   const guest=role==='guest',host=role==='host';
   text('setupLabel',guest?'房间邀请码':'选择任务');
   $('setupLabel').htmlFor=guest?'roomCode':'startAt';
   updateGearButton();
   show('enterCode',guest);show('mission',!guest);show('workshop',!guest);show('directRow',role!=='local');
   text($('start').firstElementChild,guest?'加入房间':host?'创建房间':'开始双打');
   infoText();
   const blocked=host&&!info?.owner;
   text('error',blocked?'这台电脑没有房主密钥。可选择加入房间。':'');
   $('start').disabled=blocked||!info?.ready||(!guest&&!C2.campaign.readable);
   $('loadout').disabled=guest||!C2.campaign.readable;
   if(guest)$('roomCode').focus();
 }
 const basic=C2.basic, heavy=[[2,18,26,39,54,61],[2,11,25,32,47,59]];
 const support=[[2,18,51,60,54,61],[2,11,60,51,58,61]];
 const stock=[basic,basic];
 // Keep only locally selected defaults between games. A remote roster never
 // overwrites either person's local preferences, even on guest replacement.
 const kit=[basic.slice(),basic.slice()];
 const gearNames={1:'军刀',2:'长剑',3:'手雷',4:'燃烧瓶',15:'手枪',22:'机枪'};
 function label(id){
   return gearNames[id]||manifest?.weapons?.[id]?.name||'武器 '+id;
 }
 let icons=null;
 async function readIcons(){
   // The only source is the pinned, local C2 library. A missing icon should
   // never prevent native select controls from working.
   try{
     const r=await fetch('armory');
     if(!r.ok)return;
     const raw=await r.json(),parts=Object.keys(manifest.weapons);
     if(!parts.every(k=>typeof raw[k]==='string'&&raw[k].startsWith('iVBORw0KGgo')&&raw[k].length<32000))return;
     icons=Object.fromEntries(parts.map(k=>[k,'data:image/png;base64,'+raw[k]]))
   }catch(_){}
 }
 function picture(id){
   if(!id||!icons?.[id]){
     const blank=document.createElement('span');blank.className='emptyWeapon';text(blank,'＋');return blank
   }
   const img=document.createElement('img');img.alt=label(id);img.src=icons[id];img.draggable=false;
   const png=atob(icons[id].split(',')[1].slice(0,32));
   img.style.setProperty('--iw',png.charCodeAt(18)*256+png.charCodeAt(19));
   const point=manifest.rack?.[id];
   if(point){
     img.style.setProperty('--ox',point[0]/5.9+'cqw');
     img.style.setProperty('--oy',point[1]/5.9+'cqw')
   }
   return img
 }
 function refreshPreview(select){
   const id=+select.value,preview=$(select.id+'-preview');
   select.dataset.chosen=String(id);
   if(!preview)return;
   preview.replaceChildren(picture(id));
   const phrase=(id?label(id):'留空')+' · 看图选择';
   preview.title=phrase;
   preview.setAttribute('aria-label',select.getAttribute('aria-label')+' · '+phrase);
 }
 // Picking a gun already in this column moves it here, keeping the
 // existing weapon in the vacated slot. The other player is independent.
 function changeSlot(select){
   const previous=select.dataset.chosen,chosen=select.value;
   if(chosen!=='0'&&chosen!==previous){
     const prior=Array.from(select.closest('section').querySelectorAll('select')).find(s=>s!==select&&s.value===chosen);
     if(prior){prior.value=previous;refreshPreview(prior)}
   }
   refreshPreview(select);
   if(desk){
     const i=+select.closest('section').dataset.side;
     desk.memory[i].slot=+select.id.split('-')[1]-1;
     desk.focus(i)
   }
 }
 function openCatalog(i,j,select){
   if(desk){desk.memory[i].slot=j;desk.focus(i)}
   const win=$('catalog'),grid=$('choices');
   win.className=i?'case two':'case one';grid.replaceChildren();
   text('catalogTitle',(i+1)+'P · 槽位 '+(j+1));
   text('category',j===0?'近战武器':j===1?'手枪':'可选武器');
   for(const option of select.options){
     const id=+option.value,entry=manifest.weapons[id];
     const tile=document.createElement('button'),name=document.createElement('span'),art=document.createElement('div');
     tile.type='button';tile.dataset.weapon=id;tile.setAttribute('aria-pressed',String(select.value===option.value));
     const current=id?Array.from(select.closest('section').querySelectorAll('select')).findIndex(s=>s!==select&&+s.value===id):-1;
     tile.title=current<0?option.textContent:option.textContent+' · 与槽位 '+(current+1)+' 交换';
     if(current>=0){
       const swap=document.createElement('b');swap.className='swapSlot';text(swap,'⇄ '+(current+1));tile.append(swap)
     }
     art.append(picture(id));text(name,id?label(id):'留空');tile.append(art,name);
     if(id){
       const count=document.createElement('small');
       text(count,entry.max>=9999?'∞':entry.max);
       tile.append(count)
     }
     tile.onclick=()=>{
       select.value=option.value;changeSlot(select);win.close();
     };
     grid.append(tile)
   }
   win.showModal();
   grid.querySelector('[aria-pressed="true"]')?.focus();
 }
 $('closeCatalog').onclick=()=>$('catalog').close();
 function updateGearButton(){
   if(mode==='guest'){text('loadout','入房后配装');return}
   const players=mode==='local'?[0,1]:mode==='guest'?[1]:[0];
   const custom=players.some(n=>kit[n].join()!==basic.join());
   text('loadout',(mode==='local'?'':mode==='guest'?'2P · ':'1P · ')+'选择武器'+(custom?' ✓':''));
 }
 function fillKit(n,slots){
   slots.forEach((value,j)=>{const el=$('kit'+(n+1)+'-'+(j+1));if(el){el.value=String(C2.accepts(manifest.weapons,j,value,teamRank())?value:basic[j]);refreshPreview(el)}});
   if(desk?.who===n)desk.refresh();
 }
 function renderKits(){
   const row=$('kits');row.replaceChildren();
   const local=mode==='local',own=mode==='guest'?1:0;
   $('supply').classList.toggle('single',!local);
   text('armoryTitle',local?'选择武器':(own+1)+'P · 选择武器');
   text('presetTitle',local?'双人预设':(own+1)+'P 预设');
   const list=Object.keys(manifest.weapons).map(Number).sort((a,b)=>a-b);
   for(const i of local?[0,1]:[own]){
     const col=document.createElement('section');col.className=i?'two':'one';col.dataset.side=i;
     const head=document.createElement('div');head.className='levelRow';
     const heading=document.createElement('h3');const toggle=document.createElement('button');
     text(toggle,(i+1)+'P');toggle.title='编辑 '+(i+1)+'P 的背包';toggle.onclick=()=>desk.focus(i);
     heading.append(toggle);head.append(heading);
     if(local){
       const quick=document.createElement('div');quick.className='personalPresets';
       for(const [name,preset]of [['默认',stock],['重火力',heavy],['持续火力',support]]){
         const button=document.createElement('button');text(button,name);button.type='button';
         button.setAttribute('aria-label',(i+1)+'P '+name);
         button.onclick=()=>{fillKit(i,preset[i]);desk.focus(i)};quick.append(button)
       }
       head.append(quick);
     }
     col.append(head);
     for(let j=0;j<6;j++){
       const line=document.createElement('div'), num=document.createElement('b'), select=document.createElement('select');
       select.id='kit'+(i+1)+'-'+(j+1);select.setAttribute('aria-label',(i+1)+'P 武器 '+(j+1));
       text(num,j+1);
       if(j>=2)select.append(new Option('留空','0'));
       for(const id of list){
         if(!C2.accepts(manifest.weapons,j,id,teamRank()))continue;
         const w=manifest.weapons[id],count=w.max>=9999?'∞':w.max;
         select.append(new Option((gearNames[id]?gearNames[id]+' · ':'')+w.name+'  /  '+count,id));
       }
       line.className='equipmentRow';select.value=String(kit[i][j]);line.append(num);
       if(icons){
         const preview=document.createElement('button');preview.className='preview';preview.id=select.id+'-preview';
         preview.type='button';preview.onclick=()=>openCatalog(i,j,select);
         preview.setAttribute('aria-haspopup','dialog');line.append(preview);
       }
       select.onchange=()=>changeSlot(select);
       select.title='从列表选择 '+(i+1)+'P 第 '+(j+1)+' 格';
       line.append(select);col.append(line)
     }
     row.append(col);col.querySelectorAll('select').forEach(refreshPreview)
   }
   for(const [id,name]of [['resetKit','恢复默认'],['heavyKit','重火力预设'],['supportKit','持续火力预设']]){
     $(id).title=(local?'两人':'')+name
   }
   let mission=[...$('startAt').value.split(',').map(Number),Number($('difficulty').value)];
   if(game?.plan)mission=game.plan.mission;
   else if(game?.w)mission=[...(game.proceed||[game.w.stage,game.w.section]),game.w.difficulty];
   else if(mode==='guest')mission=null;
   desk=new art.Armory({picture,change:changeSlot,catalog:manifest.weapons,rank:teamRank(),local,who:own,mission,editable:!!game?.plan?.host||!game&&mode!=='guest'});
   if(game?.plan){
     const peer=document.createElement('button');
     peer.type='button';peer.tabIndex=-1;peer.disabled=true;
     peer.dataset.player=2-own;peer.className=(own?'one':'two')+' partner';
     peer.textContent=(2-own)+'P';$('actors').append(peer);
     if(!$('kitWait')){
       const note=document.createElement('span');
       note.id='kitWait';note.setAttribute('role','status');$('cloth').append(note)
     }
   }
 }
 function refreshDesk(p){
   if(!desk||!p||!$('armory').open)return;
   if(!p.host&&p.mission){desk.mission=p.mission.slice();desk.showMission()}
   const held=p.ready||p.locked;
   $('missions').inert=held;$('cloth').inert=held;
   $('cancelKit').disabled=p.locked;
   const go=$('applyKit');
   go.dataset.action=held?'cancel':'start';go.disabled=p.locked;
   text(go,held?'取消准备':'开始作战');
   go.title=held?'取消准备，继续配装':'确认配装，双方准备好后开战';
   const label=p.locked?'正在开战…':held?(p.otherReady?'双方已就绪':'等待 '+(p.host?'2P':'1P')+' 就绪…'):p.otherReady?(p.host?'2P':'1P')+' 已就绪':'';
   text('kitWait',label);
   for(const face of $('actors').children){
     const own=+face.dataset.player===(p.host?1:2),ready=own?p.ready:p.otherReady;
     face.classList.toggle('checked',ready);
     face.title=face.dataset.player+'P'+(own?' · 自己':' · 队友')+(ready?' · 已就绪':' · 配装中');
     face.setAttribute('aria-label',face.title)
   }
 }
 function dismissDesk(){
   closePrefs();
   if($('catalog').open)$('catalog').close();
   if($('armory').open)$('armory').close();
   desk=null;
   $('armory').classList.remove('online');
   $('cloth').inert=$('missions').inert=false;
   $('applyKit').disabled=$('cancelKit').disabled=false;
   delete $('applyKit').dataset.action;
   text('applyKit','确认配装');$('applyKit').title='保存本次调整';
   if($('kitWait'))text('kitWait','')
 }
 // The host edits the original mission thumbnails. The guest receives
 // the selection while choosing guns, without resetting their rack.
 $('missions').addEventListener('click',e=>{
   const p=game?.plan;
   if(p?.host&&p.editing&&desk&&e.target.closest('button[data-mission]:enabled'))p.choose(desk.mission)
 });
 function pickWeapons(){
   if(mode==='guest'&&(!game?.plan||!game.connected||game.awaitPlan))return;
   if(!manifest?.weapons||$('armory').open)return;
   if(game&&mode!=='local'){
     const p=game.plan;
     if(!p||p.showing||!p.mission||!p.connected||p.locked)return;
     p.showing=true;
     if(!p.begin()){p.showing=false;return}
   }
   if(game&&mode==='local'&&!game.result)return;
   renderKits();
   $('armory').classList.toggle('online',!!game?.plan);
   $('armory').showModal();
   if(game?.plan){
     refreshDesk(game.plan);
     if(!matchMedia('(prefers-reduced-motion:reduce)').matches)
       $('armory').animate([{opacity:0},{opacity:1}],{duration:260,easing:'ease-out'})
   }
 }
 function closeWeapons(apply){
   if(!$('armory').open)return;
   const p=game?.plan;
   if(p?.locked)return;
   closePrefs();
   if(p&&!apply){leave();return}
   if(p?.ready){p.begin();return}
   if(apply){
     const changes=Array.from($('kits').children,section=>[
       +section.dataset.side,Array.from(section.querySelectorAll('select'),s=>Number(s.value))
     ]);
     if(changes.some(([i,a])=>!C2.validKit(manifest.weapons,a,teamRank())||mode!=='local'&&i!==Number(mode==='guest')))return;
     for(const [i,slots]of changes)kit[i]=slots;
     desk?.commit();
     updateGearButton()
   }
   if(p){p.finish(kit[mode==='guest'?1:0]);return}
   dismissDesk();
   if(game&&mode==='local'&&game.result){
      configure(game,kit);finish(game)
   }
 }
 $('armory').oncancel=e=>{e.preventDefault();closeWeapons(false)};
 window.addEventListener('keydown',e=>{
   // The rack replaces its buttons after a choice. Focus may temporarily
   // return to the page until the next click inside this modal.
   if(!desk||game?.plan?.ready||!$('armory').open||$('catalog').open||$('prefs').open||e.target.closest?.('input,select')||
      e.defaultPrevented||e.isComposing||e.metaKey||e.altKey||e.ctrlKey)return;
   const slot=/^(Digit|Numpad)([1-6])$/.exec(e.code),tab=/^Key([A-I])$/.exec(e.code);
   if(!slot&&!tab)return;
   e.preventDefault();
   if(e.repeat)return;
   if(slot){
     if(desk.local)desk.focus(slot[1]==='Numpad'?1:0);
     const b=$('pack').children[+slot[2]-1];b.focus();b.click()
   }else{
     const b=$('letters').children['ABCDEFGHI'.indexOf(tab[1])];b.focus();b.click()
   }
 });
 $('loadout').onclick=$('roomKit').onclick=pickWeapons;
 $('applyKit').onclick=()=>closeWeapons(true);
 $('cancelKit').onclick=()=>closeWeapons(false);
 for(const [id,preset]of [['resetKit',stock],['heavyKit',heavy],['supportKit',support]]){
   $(id).onclick=()=>preset.forEach((slots,i)=>fillKit(i,slots));
 }
 function configure(g,team){
   const parts=g.config.split(',');
   g.roster=team.map(slots=>slots.slice());
   parts.splice(6,12,...team.map(C2.equipped).flat());
   g.config=parts.join(',');
 }
 function teamOf(g){
   if(g.roster)return g.roster;
   const s=g.config.split(',').map(Number);
   return [s.slice(6,12),s.slice(12,18)]
 }
 function selectedStart(){
   const [level,section]=$('startAt').value.split(',').map(Number);
   return [level,section,...(settings||[0,0,0,0]),...kit.map(C2.equipped).flat(),Number($('difficulty').value)].join(',');
 }
 function infoText(){
   $('home').classList.toggle('workshopActive',!!(mode!=='guest'&&settings));
   text('readyText',mode!=='guest'&&settings?
      '工坊角色配置已启用 · 生命 '+(settings[0]||100)+' / '+(settings[2]||100):
      'HTML5 版已就绪。选择游玩方式即可开始。');
   text('workshop',settings?'恢复默认角色':'导入工坊配置');
   $('workshop').classList.toggle('stock',!settings);
   text('workshopState',settings&&mode!=='guest'?$('readyText').textContent:'');
 }
 async function boot(){
   try{
    [info,manifest]=await Promise.all(['info','assets.json'].map(k=>fetch(k).then(r=>r.json())));
    if(info.ready){
      await Promise.all([art.loadArt(),icons?null:readIcons(),C2.campaign.refresh().catch(()=>C2.campaign.warn('无法读取双人进度，已保护原文件。')),C2.profile.refresh().catch(()=>C2.profile.warn('无法读取单人存档，已保护原文件。'))]);
      $('singleMode').disabled=!C2.profile.readable;missions(true);
    }
    show('launching',false);
    show('setup',info.ready);
    text('version','H5 '+info.edition+' · '+info.build.toUpperCase());
    if($('coopTitle')){
      mode=info.owner?'host':'guest'
      if(C2.profile.readable)$('singleMode').click()
      else {choose(mode);infoText()}
    }else {choose(mode);infoText()}
   }catch(e){
     show('launching',true);
     text('launching',info?.ready?'本机界面素材读取失败。请重新打开双打程序。':'无法连接本机启动器，请重新打开双打程序。');
     console.error('无法读取界面',e)
   }
 }
 async function readWorkshop(){
   const el=$('dataFile'),f=el.files[0];if(!f)return;
   try{
    if(f.size>3000000)throw Error();
    const data=JSON.parse((await f.text()).replace(/^\uFEFF/,'')).PlayerData;
    if(!data||typeof data!=='object')throw Error();
    const result=[];
    for(const slot of [1,2])for(const field of ['health','speed']){
     const v=data['player'+slot+'_'+field];
     if(v===undefined){result.push(0);continue}
     if((typeof v!=='number'&&typeof v!=='string')||!Number.isFinite(+v)||+v<1||+v>(field==='health'?1000:10))throw Error();
     result.push(field==='health'?Math.round(+v):+v);
    }
    if(!result.some(Boolean))throw Error();
    const hp=result[0]||result[2],speed=result[1]||result[3]
    settings=[hp,speed,hp,speed];infoText();text('error','')
   }catch(_){text('error','需要工坊 JSON 的 PlayerData。支持生命 1–1000，移速 1–10。')}
   finally{el.value='';if($('error').textContent)text('workshopState',$('error').textContent)}
 }
 function position(el,x,y){
    el.style.left=(x/5.9).toFixed(3)+'%';el.style.top=(y/4).toFixed(3)+'%';
 }
 function hud(e,p,t){
   e.classList.toggle('hurt',p.flash>0);
   e.classList.toggle('alert',p.hp>0&&p.hp<=.25*p.maxHP);
   art.bar(e,p,picture,!!(activeRules()&4));
   if(t)art.held(t-1,p,picture,!!(activeRules()&4));
   const gear=e.querySelector('.gun');
   text(gear,p.respawn?'复活':((p.slot??0)+1)+' · '+label(p.gun));
   const title=manifest?.weapons?.[p.gun]?.name||'';
   if(gear.title!==title)gear.title=title;
   if(e.title!==title)e.title=title;
 }
 function aimAt(el,x,y,ax,ay){
   const dx=ax-x,dy=ay-y;let k=1;
   if(dx>0)k=Math.min(k,(581-x)/dx);if(dx<0)k=Math.min(k,(9-x)/dx);
   if(dy>0)k=Math.min(k,(391-y)/dy);if(dy<0)k=Math.min(k,(9-y)/dy);
   position(el,C2.limit(x+k*dx,6,584),C2.limit(y+k*dy,6,394));
 }
 // Near the top edge a tag flips below its owner. Characters a full jump
 // apart can then have identical label positions. Compare the final centers
 // after viewport clamping and the guest's predicted displacement.
 function playerTags(w,shift){
   function tag(p,dx){
     const x=p.x+w.mx+dx,y=p.y+w.my,head=y-(p.state==='crouch'?53:75);
     const under=head<45;
     return {x,y,head,under,hidden:!p.hp||x<0||x>590||y<0||y>422,
       left:C2.limit(x,14,576),top:C2.limit(under?Math.max(y+15,51):head,11,384)}
   }
   const a=tag(w.a,0),b=tag(w.b,shift);
   if(!a.hidden&&!b.hidden&&Math.abs(a.left-b.left)<32&&
        (Math.abs(a.y-b.y)<43||Math.abs(a.top-b.top)<23)){
     const mid=C2.limit((a.left+b.left)*.5,29,561),d=a.x<=b.x?15:-15;
     a.left=mid-d;b.left=mid+d
   }
   return [a,b]
 }
 function drawMarkers(g,w,passenger=0){
   const local=g.role==='local',guest=g.role==='guest';
   const tags=playerTags(w,guest?g.scenes.offset:passenger);
   let clearLeft=false,clearRight=false,clearMiddle=false,clearPause=false;
   for(const n of [1,2]){
     const t=$('tag'+n),pt=$('aim'+n),p=n===1?w.a:w.b;
     const {x,y,head,under,hidden,left,top}=tags[n-1];
     const own=guest?n===2:n===1;
     t.hidden=hidden;
     pt.hidden=!p.hp||!(local||own);
     if(!pt.hidden){
      if(own)position(pt,input.mouse.x,input.mouse.y)
      else aimAt(pt,x,y-30,p.aimx+w.mx,p.aimy+w.my)
     }
     if(!t.hidden){
       t.classList.toggle('under',under);
       if(under){
         clearLeft||=x<274;clearRight||=x>316;clearMiddle||=x>226&&x<364;
       }
       clearPause||=x<85&&head<73;
       position(t,left,top);
       text(t,n+'P'+(p.guard>0?' +':''));
     }
   }
   b1.classList.toggle('clearView',clearLeft);b2.classList.toggle('clearView',clearRight);
   $('score').classList.toggle('clearView',clearMiddle);$('pause').classList.toggle('clearView',clearPause);
 }
 function draw(g,w,passenger=0){
   const guest=g.role==='guest';
   g.w=w;
   g.player?.engine?.poses?.sample(w);
   text('where',w.stage+'-'+w.section);
   text('tier',['简单','普通','困难'][w.difficulty]);
   art.score(String(w.score||0).padStart(8,'0'));
   C2.cuts.battle(w);
   hud(b1,w.a,1);hud(b2,w.b,2);
   for(const panel of [b1,b2])panel.classList.toggle('defeated',w.end<0)
   for (const [id,dir,x,y] of [['turn',w.arrow,w.ax,w.ay],['turn2',w.arrow2,w.ax2,w.ay2]]){
     show(id,!!dir);
     if(dir){
       position($(id),C2.limit(x,22,568),C2.limit(y,25,373));
       $(id).style.setProperty('--bearing',(dir===-1?180:dir===2?90:dir===-2?-90:0)+'deg')
     }
   }
   show('boss',w.boss>0);
   if(w.boss>0){
     const index=encounters[w.stage+'-'+w.section]??-1;
     const field=$('boss'),title=nameplates[index]||'首领';
     if(+field.dataset.name!==index)field.dataset.name=String(index);
     if(+field.dataset.phase!==w.phase)field.dataset.phase=String(w.phase||0);
     field.classList.toggle('caption',index<0||index>4);
     text(field.querySelector('b'),w.phase?'火箭 '+w.phase+'/4':title);
     $('boss').querySelector('i').style.width=C2.limit(w.boss/10,0,100)+'%';
   }
   drawMarkers(g,w,passenger);
   if(w.end&&!g.result){
     g.result=w.end;
     // Cover the last predicted pose in the same browser task that accepts
     // the result. Let The renderer consume the host's final frame underneath it.
     if(guest){g.finishAfterDraw=true;resultDialog(g)}
     else finish(g)
   }
 }
 function meter(g){
   if(!g.net){text('conn',input.gamepad?'本地 · 手柄':'本地双打');return}
   const n=g.net;
   const rate=Math.round((g.role==='guest'?n.down:n.up)/1024);
   text('conn',(g.role==='host'?'1P':'2P')+' · '+(n.paired?n.route+' '+(n.rtt||'–')+' ms'+(n.usingDirect?'':' · '+rate+' KB/s'):'等待连接'));
 }
 function audio(g){
   if(g?.player)g.player.volume=muted?0:0.72;
   setSwitch('sound',!muted);
 }
 // Re-pairing clears the scene queue but preserves the guest's
 // actor. No display tick should advance its jump without an input step.
 // The network and its timeout stay live while the movie is stationary.
 function resumeMovie(g){
   if(g.suspended&&!g.waitForScene){g.player.resume();g.suspended=false}
 }
 function suspend(g){
   if(!g?.player||g.suspended)return;
   queueMicrotask(()=>{
     if(game!==g||(g.running&&!g.waitForScene)||!g.player||g.suspended||g.finishAfterDraw)return;
     const movie=g.player;
     // The renderer runs a clip's shooting callback before the root movie
     // sees the next frame. Disarm it now, outside the render callback.
     if(g.started&&!g.result&&g.role!=='local'&&movie.callExternalInterface)
       movie.callExternalInterface('coFreezeKeys');
     movie.suspend();g.suspended=true;
   });
 }
 function freeze(g){
   // The renderer may suspend before the engine sees a neutral frame. The next host
   // step explicitly forgets held triggers, even after an instant resume.
   if(g.running&&!g.result&&g.role!=='guest')g.dropInput=true;
   g.running=false;input.reset();g.remote.clear();
   if(g.engineReady)suspend(g)
 }
 // Load the host only once both clients acknowledge exactly the same
 // selections. A running battle never accepts a new set of equipment.
 function prepare(g){
   if(g.role==='local'){load(g);return}
   const host=g.role==='host',parts=g.config.split(',').map(Number);
   g.plan=new C2.Draft({
     host,catalog:manifest.weapons,rank:g.rank,mine:kit[host?0:1],
     mission:[parts[0],1,parts[18]],
     send:m=>g.net.send('S','L'+JSON.stringify(m)),
     change:()=>lobby(g),
     launch:team=>{
       if(g!==game||!g.connected||!g.peerReady||!host||!g.plan)return;
       const [stage,section,tier]=g.plan.mission;
       const config=g.config.split(',');
       config[0]=stage;config[1]=section;config[18]=tier;
       g.config=config.join(',');
       configure(g,team);dismissDesk();
       g.plan=null;g.autoStart=true;load(g)
     }
   });
   g.plan.connect(g.connected);
   if(host){clearField(g);lobby(g)}else load(g);
 }
 function gearPanel(g){
   const p=g.plan,local=g.role==='local';
   const visible=local&&g.result<0;
   $('play').classList.toggle('planning',!!p&&!g.failed);show('roster',visible);
   $('overlay').classList.toggle('withGear',visible);
   if(!visible)return;
   const root=$('lineup');root.replaceChildren();
   const players=local?kit:p.team;
   const status=p?.mission;
   if(desk&&status&&$('armory').open&&!desk.editable){desk.mission=status;desk.showMission()}
   text('gearStatus',local?'下一局武器':status?status[0]+'-'+status[1]+' · '+['简单','普通','困难'][status[2]]+'　出战武器':'出战武器');
   $('roomKit').disabled=!!p?.locked||g.role==='guest'&&(!g.connected||g.awaitPlan);
   text('roomKit',local?'选择武器':(p.host?'1P':'2P')+' · 选择武器');
   for(const [n,slots] of players.entries()){
     const line=document.createElement('div');line.className=n?'two':'one';
     const who=document.createElement('b'),names=document.createElement('span');
     text(who,(n+1)+'P');
     const words=slots?.map(k=>k?label(k):'空');
     text(names,(!n||!p?.busy)&&words?words.join('   /   '):p?.busy?'正在选择武器…':'等待同伴配置');
     names.title=words?.map((s,j)=>(j+1)+' · '+s).join('\n')||'';
     if(slots)line.dataset.weapons=slots.join(',');
     if(p){
       const bar=n?b2:b1;
       const count=slots?.filter(Boolean).length;
       const ready=n?p.busy||!slots:!slots;
       text(bar.querySelector('.gun'),(n?'队员':'房主')+' · '+(ready?'准备中':'已选 '+count+' 件'));
       if(status){text('where',status[0]+'-'+status[1]);text('tier',['简单','普通','困难'][status[2]])}
     }
     if(icons&&slots&&(!n||!p?.busy)){
       const tiles=document.createElement('div');tiles.className='miniGear';
       slots.forEach((id,j)=>{
         const slot=document.createElement('div');
         slot.dataset.slot=j+1;slot.title=(j+1)+' · '+(id?label(id):'留空');
         slot.setAttribute('aria-label',slot.title);
         if(id)slot.append(picture(id));else slot.className='noSlot';
         tiles.append(slot)
       });
       line.append(who,tiles)
     }else line.append(who,names);
     root.append(line);
   }
 }
 function draftLobby(g){
   const p=g.plan;
   if(!g.connected)return false;
   if(p.locked){
     // A guest can still withdraw an in-flight consent. Keep the host's
     // chosen mission and belt visible until the final acknowledgement.
     if(p.host&&p.showing){refreshDesk(p);return true}
     if(p.showing){dismissDesk();p.showing=false}
     dialog(g,'DEPLOYING','正在准备作战','双方配装已确认，正在载入战场。');
     return true
   }
   if(g.awaitPlan||!p.other||!p.mission){
     dialog(g,'CONNECTED','双方已连接','正在同步任务与武器…');
     return true
   }
   // The picker replaces the roster interstitial. Leaving it open while
   // waiting allows either player to cancel readiness until the lock.
   show('overlay',false);
   if(!p.showing)pickWeapons();
   else refreshDesk(p);
   if(p.host&&p.agreed&&g.peerReady)p.start();
   return true
 }
 function dialog(g,k,title,detail,button='',invite=false,retry=false,back=true){
   if(game!==g)return;
   if($('overlay').hidden){
     if(k==='PAUSED')C2.cuts.reveal(155,.55);
     else if(k==='MISSION FAILED')C2.cuts.reveal(475);
     else if(k!=='MISSION COMPLETE')C2.cuts.reveal(240);
   }
   art.dialogArt(g,k);
   gearPanel(g);show('overlay',true);text('kicker',k);text('title',title);text('detail',detail);
   show('invite',invite&&g.net?.code);text($('invite').firstElementChild,fmt(g.net?.code));
   show('go',!!button);text('go',button);show('again',retry);show('back',back);
   show('pauseSettings',k==='PAUSED');
   $('pause').disabled=!g.started||g.result!==0||!g.connected;
 }
 function lobby(g){
   if(game!==g||g.running||g.result||g.failed||g.opening)return;
   if(g.plan&&draftLobby(g))return;
   if(!g.engineReady&&!g.plan){dialog(g,'LOADING','正在载入战场','使用本机的原版素材');return}
   if(g.role==='local'){run(g);return}
   const host=g.role==='host';
   if(!g.connected){
     if(g.reconnecting){dialog(g,'RECONNECT','正在重连','双方操作已暂停，恢复连接后再继续。');return}
     if(host&&g.net?.code)dialog(g,'PRIVATE ROOM','等待同伴加入','把下方邀请码发给同伴。','',true);
     else dialog(g,'CONNECTING','正在连接中转','已在本机载入游戏，正在等待配对。');
     return;
   }
   if(!g.peerReady){dialog(g,'CONNECTED','双方已连接','等待另一台电脑载入战场…');return}
   if(host&&g.autoStart&&!g.plan){deploy(g);return}
   if(host)dialog(g,'TEAM READY','两人就绪',g.started?'连接已恢复，可以继续本局。':'两名队员已准备好。',g.started?'继续战斗':'开始作战');
   else dialog(g,'TEAM READY','已加入房间','等待房主开始作战。')
 }
 function cancelOpening(g){
   if(!g.opening)return
   g.opening=null
   $('play').classList.remove('opening')
   if(g.suspended)g.player?.suspend()
 }
 function deploy(g){
   if(g.role!=='host'||!g.connected||!g.engineReady||!g.peerReady||g.opening)return
   const [chapter,section]=g.config.split(',').map(Number)
   if(!g.started&&section===1){
     const id=crypto.randomUUID()
     if(signal(g,['opening',id,chapter]))playOpening(g,id,chapter)
   }else if(g.net.send('C','start'))run(g)
 }
 function startTogether(g){
   if(g.opening?.done&&g.opening.peer&&g.connected&&g.net.send('C','start'))run(g)
 }
 async function playOpening(g,id,chapter){
   const ticket=g.opening={id,done:false,peer:false}
   const alive=()=>game===g&&g.connected&&!g.failed&&g.opening===ticket
   g.player.suspend();g.suspended=true
   closePrefs();input.reset()
   $('play').classList.remove('planning');$('play').classList.add('opening')
   show('roster',false);show('overlay',false)
   C2.cuts.reset(315)
   try{
     await g.player.opening(chapter,alive)
     if(!alive())return
     ticket.done=true
     if(g.role==='guest')signal(g,['opened',id])
     else startTogether(g)
   }catch(e){
     if(alive()){console.error(e);fault(g,'章节开场载入失败，请返回房间后重试。')}
   }
 }
 function run(g){
   if(g.opening&&!g.opening.done)return
   cancelOpening(g)
   if(game!==g||!g.engineReady||!g.connected||g.failed||g.result)return;
   if(document.hidden){g.net?.send('C','pause');paused(g,'页面处于后台');return}
   closePrefs();
   if(g.role==='guest'&&g.plan?.team.every(v=>C2.validKit(manifest.weapons,v,g.rank)))g.roster=g.plan.team.map(v=>v.slice());
   if(!g.started){art.equip(teamOf(g)?.map(C2.equipped),picture);C2.cuts.reset(345)}
   else C2.cuts.reveal(170,.52);
   g.plan=null;g.autoStart=false;show('roster',false);$('play').classList.remove('planning');
   g.started=true;g.running=true;g.paused=false;g.since=now();g.remote.clear();input.reset();
   show('overlay',false);$('pause').disabled=false;
   resumeMovie(g);
   $('surface').focus({preventScroll:true});audio(g);
   g.owner.resume();
   if(g.role==='guest')sendInput(g);
 }
 function paused(g,why){
   freeze(g);g.paused=true;
   dialog(g,'PAUSED','战斗暂停',why||'','继续战斗',false,g.role!=='guest');
 }
 function pauseToggle(){
   const g=game;if(!g||!g.connected||g.failed||g.result||!g.started)return;
   if(g.running){g.net?.send('C','pause');paused(g)}
   else if(g.paused){g.net?.send('C','resume');run(g)}
 }
 function lostFocus(){
   const g=game;
   if(!g?.running||g.result)return;
   g.net?.send('C','pause');
   paused(g,'窗口已失去焦点。')
 }
 function finish(g){
   const shown=g.finishAfterDraw;
   g.finishAfterDraw=false;freeze(g);
   if(!shown)resultDialog(g)
 }
 // Only the owner of this campaign commits progress. The final F packet
 // precedes a compact, replayable receipt for a guest joining at the cut.
 function signal(g,m){return g.net?.send('S','L'+JSON.stringify(m))}
 function stopTransition(g){
   g.cut=null;g.advance=null;g.receipt=null;
   $('overlay').classList.remove('closing','revealing')
 }
 function chapterAt(id){return [(id-1)%4+1,1,Math.floor((id-1)/4)]}
 function showClear(g){
   const cut=g.cut;if(!cut)return;
   const w=g.w,last=cut.id===12,lead=g.role!=='guest',next=last?null:chapterAt(cut.id+1);
   const nextName=next?['简单','普通','困难'][next[2]]+' · 第 '+next[0]+' 章':'';
   text('again','从起点重开');
   const canContinue=!last&&g.connected&&!cut.ready&&!cut.error&&(!lead||cut.saved)
   const message=cut.error?'未能保存进度，请重试。':last?'全部十二项任务已完成':
     !g.connected?'等待同伴重新加入':lead&&!cut.saved?'正在记录战果…':
     cut.ready?'已准备，等待同伴确认':cut.peer?'同伴已准备好　·　'+nextName:'下一战　·　'+nextName
   dialog(g,'MISSION COMPLETE',last?'战役完成':'第 '+w.stage+' 章完成',message,
     cut.error&&lead?'重试保存':canContinue?'前往配装':'',!g.connected&&g.role==='host',last&&lead,true);
   const strip=$('unlocks');strip.replaceChildren();
   if(cut.before===cut.id){
     const ids=Object.keys(manifest.weapons).map(Number).filter(id=>manifest.weapons[id].unlock===cut.id+1);
     if(ids.length){const label=document.createElement('b');text(label,'新武器');strip.append(label);
       for(const id of ids){const el=picture(id);el.title=el.alt;strip.append(el)}}
   }
 }
 function attemptNext(g){
   const cut=g.cut;
   if(!cut||g!==game||g.failed||!g.connected||!cut.ready||cut.id>=12||cut.leaving)return;
   if(g.role==='guest'){signal(g,['readyNext',cut.id]);return}
   if(!cut.saved||g.role==='host'&&!cut.peer)return;
   const next=chapterAt(cut.id+1);
   if(!C2.canPlay(g.rank,next))return;
   if(g.role==='host'&&(!signal(g,['next',cut.id,g.rank])||!g.net.send('C','restart')))return;
   cut.leaving=true;
   const c=g.config.split(',');c[0]=next[0];c[1]=1;c[18]=next[2];g.config=c.join(',');
   reloadGame(g,true)
 }
 async function commitVictory(g){
   const cut=g.cut;
   if(!cut||cut.busy||g.role==='guest'||cut.saved)return;
   cut.busy=true;cut.error=false;
   const ok=await C2.campaign.complete(cut.id);
   if(g!==game||g.cut!==cut)return;
   cut.busy=false;cut.error=!ok;cut.saved=ok;
   if(!ok){showClear(g);return}
   g.rank=C2.campaign.rank;
   showClear(g);attemptNext(g)
 }
 function resultDialog(g){
   const w=g.w,lead=g.role!=='guest',sec=w.stage+'-'+w.section;
   if(g.result<0){
     if(!g.endFrames&&g.player?.defeat){
       g.endFrames=true
       const current=g.player
       current.defeat(()=>{if(g===game&&g.player===current&&g.result<0)resultDialog(g)})
       return
     }
     g.proceed=lead?[w.stage,w.section]:null;
     text('again','从起点重开');
     dialog(g,'MISSION FAILED','两人均已倒地','1P 倒地 '+w.a.deaths+' 次　·　2P 倒地 '+w.b.deaths+' 次'+(lead?'':'\n等待房主选择下一步。'),lead&&g.connected?'重试 '+sec:'',false,lead);
     return
   }
   if(g.cut){showClear(g);attemptNext(g);return}
   const id=C2.mission([w.stage,1,w.difficulty]);
   if(!id||id>g.rank){fault(g,'关卡与房间进度不一致。');return}
   const cut=g.cut={id,before:g.rank};
   g.proceed=null;
   if(g.role==='host'){
     g.receipt=['cleared',id,g.rank,w.score,w.a.hits,w.a.deaths,w.b.hits,w.b.deaths];
     signal(g,g.receipt)
   }
   showClear(g);$('overlay').classList.add('revealing');
   if(lead)commitVictory(g);
   // No timer advances a chapter. Both people explicitly opt in.
 }
 function receipt(g,m){
   const [,id,before,score,ah,ad,bh,bd]=m;
   if(g.role!=='guest'||m.length!==8||!m.slice(1).every(n=>Number.isSafeInteger(n)&&n>=0)||!C2.validRank(before)||id<1||id>12||id>before)return;
   if(g.cut){if(g.cut.id===id)attemptNext(g);return}
   const [stage,,difficulty]=chapterAt(id);
   g.rank=before;g.result=1;g.waitForScene=false;
   g.w={stage,difficulty,section:ends[stage],score,a:{hits:ah,deaths:ad},b:{hits:bh,deaths:bd}};
   g.finishAfterDraw=false;finish(g)
 }
 function fault(g,msg){
   if(game!==g)return;
   if(g.plan?.showing)dismissDesk();
   cancelOpening(g);stopTransition(g);g.failed=true;g.finishAfterDraw=false;freeze(g);g.net?.close();
   dialog(g,'SESSION','本局已暂停',msg);
   $('pause').disabled=true;
 }
 function ready(g){
   if(g.engineReady||g.failed||g!==game)return;
   g.engineReady=true;
   clearTimeout(g.loading);
   queueMicrotask(()=>{
    if(g!==game)return;
    if(g.net?.paired&&!g.awaitPlan)g.net.send('C','ready');
    audio(g);
    lobby(g);
    if(!g.running)suspend(g)
   })
 }
 window.c2config=()=>game?.config ? game.config+(activeRules()?','+activeRules():'') : '1,1,0,0,0,0';
 window.c2frame=(data,scene,passenger=0)=>{
   const g=game;
   if(!g||g.role==='guest'||g.failed)return '';
   const remote=g.role==='host',idle=C2.neutral+'|'+C2.neutral+'|pause||'+(remote?'1':'0');
   try{
     const w=C2.state(data);
     if(!g.engineReady)ready(g);
     if(!g.running)return idle;
     if(remote&&scene){
       const fields=data.split('|')
       const packet=fields.slice(0,3).join('|')+'~'+scene+g.owner.envelope(w,fields[3]);
       // Keep the last authoritative picture on the ordered control path.
       if(w.end)g.net.pipe('F'+packet,true);
       // The owner packet below has been accepted but this picture still
       // predates its ammo, event and input acknowledgements. A new client
       // joining now must start from the next committed picture.
       else if(!(g.dropInput&&g.owner.pending))g.net.send('F',packet);
     }
     draw(g,w,remote&&w.stage===3&&w.section===16&&Number.isFinite(+passenger)?+passenger:0);
     if(!g.running)return idle;
     const pair=input.sample();
     if(!remote&&w.tick%35===0)meter(g);
     const late=g.remote.late;
     const move=remote?g.owner.take():'';
     if(remote)pair[1]=g.owner.key?C2.neutral:g.remote.next();
     const command=g.dropInput?'resume':g.remote.late!==late?'timeout2':'play';
     g.dropInput=false;
     return pair.join('|')+'|'+(move==='-'?'timeout2':command)+'|'+(move==='-'?'':move)+'|'+(remote?'1':'0')+'|'+activeRules();
   }catch(e){queueMicrotask(()=>fault(g,'游戏状态解析失败，请重新开局。'));console.error(e);return idle}
 };
 window.c2view=(last,missing,owner,actor,errors,lost)=>{
   const g=game;
   if(!g||g.role!=='guest'||g.failed||g.waitForScene)return '';
   if(!g.engineReady)ready(g);
   if(owner!=null&&g.running)return g.owner.submit(g,owner,actor,errors,lost,draw)
   g.lastDraw=+last;g.missing=+missing;
   if(g.finishAfterDraw&&+last===g.w.tick){finish(g);return ''}
   if(!g.running)return '';
   if(g.owner.key)return g.owner.view(g,input,draw)
   const frame=g.scenes.take(true);
   if(frame&&g.scenes.presented){
     // Label positions must refer to the actual drawn scene, even during
     // brief catch-up or local-only motion before an input is acknowledged.
     if(frame.startsWith('@'))drawMarkers(g,g.scenes.presented);
     else draw(g,g.scenes.presented)
   }
   return frame;
 };
 function sendInput(g){
   if(g!==game||!g.running||g.role!=='guest')return;
   if(g.waitForScene||g.owner.key)return;
   const cmd=input.guest(g.w);
   g.scenes.noteInput(cmd);g.net.send('I',cmd);
 }
 function connectionEvent(g,k,val){
   if(game!==g||g.failed)return;
   if(k==='meter'){meter(g);return}
   if(k==='error'){fault(g,val);return}
   if(k==='invite'){
     g.reconnecting=false;
     if(!g.connected)lobby(g);
     return;
   }
   if(['paired','waiting','reconnecting'].includes(k)){
     cancelOpening(g)
     g.connected=k==='paired';g.reconnecting=k==='reconnecting';g.peerReady=false;g.paused=false;
     // A discarded scene cannot send a final paint acknowledgement.
     if(g.result)g.finishAfterDraw=false;
     // A normal pause keeps the presented world and can resume immediately.
     g.waitForScene=g.role==='guest'&&g.started&&g.owner.key&&!g.result&&
       (g.waitForScene||{epoch:g.scenes.epochs,tick:g.scenes.latest});
     freeze(g);g.remote.reset();g.scenes.reset();meter(g);
     if(g.connected)g.owner.newPair();
     if(g.cut){g.cut.peer=false;g.cut.ready=false}
     // The restart command may have been lost as the previous socket
     // closed. Confirm the host's phase before acknowledging a movie.
     g.awaitPlan=g.role==='guest'&&g.connected;
     if(g.plan){
       if(g.plan.showing)dismissDesk();
       g.plan.showing=false;
       g.plan.connect(g.connected)
     }
     if(g.connected&&g.role==='host'){
       signal(g,g.plan?['draft',g.rank]:['active',...teamOf(g),g.rank,g.autoStart?1:0]);
       if(g.receipt)signal(g,g.receipt);
     }
     if(g.cut){showClear(g);attemptNext(g)}
     else if(g.result){
       if(g.role==='host'&&g.connected)show('go',!!g.proceed);
       if(g.role==='host'&&!g.connected&&g.net?.code){
         dialog(g,'PRIVATE ROOM','等待同伴加入','重新配对后可从本局结算处继续。','',true,true);
       }
     }
     if(g.connected)announceRules(g);
     if(g.connected&&g.engineReady&&!g.awaitPlan)g.net.send('C','ready');
     lobby(g);return;
   }
   if(k==='gear'){
     if(!g.connected)return;
     if(val[0]==='opening'){
       if(g.role==='guest'&&g.engineReady&&!g.started&&!g.opening&&(!g.plan||g.plan.locked)&&
          val.length===3&&typeof val[1]==='string'&&/^[a-f0-9-]{36}$/.test(val[1])&&[1,2,3,4].includes(val[2]))
         playOpening(g,val[1],val[2])
       return
     }
     if(val[0]==='opened'){
       if(g.role==='host'&&g.opening&&val[1]===g.opening.id){g.opening.peer=true;startTogether(g)}
       return
     }
     if(val[0]==='rules'){
       if(g.role==='guest'&&val.length===2&&Number.isInteger(val[1])&&val[1]>=0&&val[1]<=7){
         g.rules=val[1];
         refreshRules()
       }
       return;
     }
     if(val[0]==='cleared'){receipt(g,val);return}
     if(val[0]==='readyNext'&&g.role==='host'&&g.cut&&val[1]===g.cut.id){
       g.cut.peer=true;showClear(g);attemptNext(g);return
     }
     if(val[0]==='next'&&g.role==='guest'&&g.cut?.ready&&val[1]===g.cut.id&&C2.validRank(val[2])&&val[2]>val[1]){
       g.advance=val[2];return
     }
     if(g.role==='guest'&&g.awaitPlan&&val[0]==='draft'&&val.length===2&&C2.validRank(val[1])){
       g.rank=val[1];
       g.awaitPlan=false;
       // A guest still choosing weapons already published their selection
       // or editing state on pair. Preserve that unfinished selection.
       if(!C2.validKit(manifest.weapons,kit[1],g.rank))kit[1]=basic.slice();
       if(!g.plan){reloadGame(g);return}
       g.plan.rank=g.rank;
       if(!C2.validKit(manifest.weapons,g.plan.mine,g.rank)){g.plan.mine=kit[1].slice();g.plan.publish()}
       lobby(g);
       if(g.engineReady)g.net.send('C','ready');
       return;
     }
     if(g.role==='guest'&&g.awaitPlan&&val[0]==='active'&&val.length===5&&C2.validRank(val[3])&&val.slice(1,3).every(v=>C2.validKit(manifest.weapons,v,val[3]))){
       // A returning guest may have no previous lobby. Restore both belts
       // from the host. This does not touch either locally saved inventory.
       g.awaitPlan=false;
       g.rank=val[3];g.roster=val.slice(1,3).map(v=>v.slice());kit[1]=g.roster[1].slice();g.plan=null;desk=null;closePrefs();
       if($('catalog').open)$('catalog').close();
       if($('armory').open)$('armory').close();
       if(g.result&&val[4]===1){reloadGame(g,true);return}
       if(g.engineReady)g.net.send('C','ready');
       lobby(g);
     }else if(g.plan)g.plan.receive(val);
     return;
   }
   if(k!=='ctrl')return;
   if(val==='ready'){g.peerReady=true;if(g.result&&g.role==='host')finish(g);else if(!g.running&&!g.paused)lobby(g)}
   if(val==='start'&&g.role==='guest'&&!g.running&&(!g.plan||g.plan.locked)){g.peerReady=true;run(g)}
   if(val==='pause'&&g.started&&!g.result)paused(g,'同伴暂停了战斗。');
   if(val==='resume'&&g.started&&g.paused)run(g);
   if(val==='restart'&&g.role==='guest'){
     const automatic=!!g.advance;if(automatic)g.rank=g.advance;
     reloadGame(g,automatic)
   }
 }
 function spawn(role,code){
   const backup=kit[1].slice();if(role==='guest')kit[1]=basic.slice();
   const g=game={role,rank:role==='guest'?1:C2.campaign.rank,backup,config:selectedStart(),owner:new C2.Authority(manifest,role==='host'),remote:new C2.RemoteInput(),scenes:new C2.Scenes(manifest),result:0,started:false,connected:role==='local',running:false};
   input.mode=role;input.reset();
   C2.cuts.reset();show('home',false);show('play',true);document.body.classList.add('active');
   if(role!=='local'){
     g.net=new C2.Link(role,code,$('direct').checked,{
       event:(k,x)=>connectionEvent(g,k,x),
       owner:d=>{if(g.running&&role==='host')g.owner.receive(d,g.remote)},
       input:d=>{if(g.running&&role==='host'&&!g.owner.key)g.remote.add(d)},
       frame:d=>{
         if(!g.running||role!=='guest')return;
         const last=d.lastIndexOf('~'),has=last!==d.indexOf('~')
         const w=g.scenes.parse(has?d.slice(0,last):d);
         const floor=g.waitForScene;
         // A retained callback can refer to the last picture on the old
         // connection. Reject it before changing the owner or its credits.
         if(floor&&w&&(w.epoch<floor.epoch||(w.epoch===floor.epoch&&
            (w.tick<floor.tick||(w.tick===floor.tick&&!w.end))))){
           g.scenes.reset();
           return;
         }
         if(w&&has)g.owner.attach(w,d.slice(last+1))
         if(floor&&w){
           // Parsing also advances the queue. A scene with unusable owner
           // data must not prevent the next complete frame from opening it.
           if(g.scenes.pending?.w!==w||(!w.end&&(!w.da||w.da.id!==g.owner.key))){
             g.scenes.reset();
             return;
           }
           g.waitForScene=false;
           resumeMovie(g);
         }
         if(w&&w.end)draw(g,w);
         if(g.scenes.errors>30)fault(g,'画面数据不匹配，请确认双方使用同一版本。');
       }
     });
     if(role==='guest')g.timer=setInterval(()=>sendInput(g),16);
     g.watch=setInterval(()=>{
       if(!g.running||g.result||now()-g.since<3000)return;
       const t=role==='guest'?(g.waitForScene?g.since:g.scenes.at):g.remote.at;
       if(now()-(t||g.since)>1600){
         g.net.send('C','pause');paused(g,'暂时收不到同伴的数据，请检查网络后继续。')
       }
     },250)
   }
   meter(g);prepare(g);
 }
 function reloadGame(g,automatic=false){
   C2.cuts.reset(automatic?430:285);
   stopTransition(g);closePrefs();
   freeze(g);g.started=false;g.result=0;g.proceed=null;text('again','重开本局');g.paused=false;g.finishAfterDraw=false;g.w=null;
   g.waitForScene=false;g.scenes.reset();g.owner.clear();g.peerReady=false;g.autoStart=automatic&&g.role==='host';g.awaitPlan=false;
   g.autoStart=false
   prepare(g)
 }
 function clearField(g){
   cancelOpening(g)
   clearTimeout(g.loading);g.dropInput=false;g.engineReady=false;g.suspended=false;g.player=null;g.endFrames=false;
   $('engine').replaceChildren();
   text('again','重开本局');
   for(const el of ['turn','turn2','boss','tag1','tag2','aim1','aim2'])show(el,false);
   art.equip(null,picture);
   text('tier','');art.score('00000000');text('where',g.role==='guest'?'2P':g.config.split(',').slice(0,2).join('-'));
   for(const e of [b1,b2])hud(e,{hp:100,maxHP:100,gun:15,max:99999});
 }
 async function load(g){
   clearField(g);lobby(g);
   g.loading=setTimeout(()=>{if(!g.engineReady)fault(g,'载入超时。请重新打开游戏。')},25000);
   try{
    const p=g.player=document.createElement('c2-stage');
    $('engine').append(p);
    p.addEventListener('stageerror',()=>fault(g,'游戏暂停。请返回首页后重试。'));
    await p.load(g.role==='guest'?'view':'host');
   }catch(e){console.error(e);fault(g,'游戏加载失败，请重新打开启动器。')}
 }
 function start(){
   if(!info?.ready||game)return;
   const code=$('roomCode').value.trim().replace(/[\s-]/g,'').toUpperCase();
   if(mode==='guest'&&!/^[A-Z2-7]{12}$/.test(code)){text('error','请填写 12 位邀请码。');return}
   if(mode!=='guest'&&(!C2.campaign.readable||!C2.canPlay(teamRank(),[...$('startAt').value.split(',').map(Number),+$('difficulty').value])||!kit.every(v=>C2.validKit(manifest.weapons,v,teamRank())))){text('error','当前进度尚未解锁所选关卡或武器。');return}
   text('error','');spawn(mode,code)
 }
 function leave(){
   if(!game)return;
   const g=game;cancelOpening(g);dismissDesk();game=null;desk=null;stopTransition(g);if(g.role==='guest')kit[1]=g.backup;
   missions(true);g.net?.close();input.reset();closePrefs();
   if($('catalog').open)$('catalog').close();
   if($('armory').open)$('armory').close();
   clearInterval(g.timer);clearInterval(g.watch);clearTimeout(g.loading);
   C2.cuts.reset(360);$('engine').replaceChildren();show('play',false);show('home',true);
   document.body.classList.remove('active');window.dispatchEvent(new Event('c2-end'));
   choose(mode);infoText();
 }
 // These are C2's shared game options, independent of each player's gear.
 // The guest can view the host switches but cannot set them. Local sound and
 // display changes never cross the relay. Re-publish on every new pairing.
 let rules=0;
 const flags=['god','power','infinite'];
 function activeRules(){return mode==='guest'?(game?.rules||0):rules}
 function announceRules(g){
   if(g?.role==='host'&&g.connected)g.net.send('S','L'+JSON.stringify(['rules',rules]))
 }
 function setSwitch(id,on){
   const el=$(id);
   el.setAttribute('aria-checked',String(!!on));text(el.lastElementChild,on?'开':'关')
 }
 function refreshRules(){
   const guest=mode==='guest',state=activeRules();
   flags.forEach((key,n)=>{
     $(key).disabled=guest;setSwitch(key,state&(1<<n))
   });
   text('scope',guest?(game?.connected?'由房主设置 · 两人共用':'等待房主设置'):'两人共用');
   if(game?.w&&!game.running){
     hud(b1,game.w.a,1);hud(b2,game.w.b,2)
   }
 }
 function pane(name){
   for(const btn of $('panes').children){
     const here=btn.dataset.pane===name;
     btn.setAttribute('aria-pressed',String(here));show(btn.dataset.pane+'Pane',here)
   }
 }
 function openPrefs(){
   if($('prefs').open||$('catalog').open||game?.running)return;
   const editing=$('armory').open&&!game?.plan?.ready,held=!editing&&!!game?.started;
   const gear=$('panes').querySelector('[data-pane=gear]');
   gear.hidden=!editing&&!held;
   text(gear,editing?'武器预设':'作战背包');
   show('supply',editing);show('missionNote',editing);
   show('belts',held);
   const home=!game&&!editing;
   show('directRow',home&&mode!=='local');
   show('workshop',home&&mode!=='guest');show('workshopState',home&&mode!=='guest');
   show('sessionInfo',!!game);
   if(game)meter(game);
   setSwitch('sound',!muted);
   setSwitch('full',!!document.fullscreenElement);
   refreshRules();pane(editing?'gear':'battle');
   $('prefs').showModal();
   $('panes').querySelector('[aria-pressed=true]').focus({preventScroll:true})
 }
 function closePrefs(){if($('prefs').open)$('prefs').close()}
 flags.forEach((key,n)=>{
    $(key).onclick=()=>{
      if(mode==='guest'||game?.running||!$('prefs').open)return;
      rules^=1<<n;refreshRules();announceRules(game)
    }
 });
 for(const e of $('panes').children)e.onclick=()=>pane(e.dataset.pane);
 for(const id of ['homeSettings','armorySettings','battleSettings','pauseSettings'])$(id).onclick=openPrefs;
 $('prefsBack').onclick=closePrefs;
 function fullscreen(){
   const request=document.fullscreenElement?document.exitFullscreen?.():document.documentElement.requestFullscreen?.();
   request?.catch(()=>setSwitch('full',!!document.fullscreenElement))
 }
 document.addEventListener('fullscreenchange',()=>setSwitch('full',!!document.fullscreenElement));
 document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>{choose(el.dataset.mode);infoText()});
 let openingRoom=false
 if($('coopTitle')){
   $('coopTitle').onclick=async()=>{
     if(openingRoom||!C2.solo.active||!C2.solo.ready)return
     openingRoom=true
     try{
       await C2.solo.leave()
       choose(info.owner?'host':'guest')
       if(info.owner)start()
     }finally{openingRoom=false}
   }
 }
 $('singleMode').onclick=()=>{
   if(!info?.ready||game||!C2.profile.readable)return;
   input.reset();C2.solo.open(()=>{
     if($('coopTitle')&&!openingRoom&&!$('error').textContent){location.assign('./');return}
     choose(mode);infoText()
   },muted);
 };
 $('start').onclick=start;
 $('roomCode').onkeydown=e=>{if(e.key==='Enter')start()};
 $('workshop').onclick=()=>{if(settings){settings=null;infoText();text('error','')}else $('dataFile').click()};
 $('dataFile').onchange=readWorkshop;
 $('sound').onclick=()=>{muted=!muted;audio(game)};
 $('full').onclick=fullscreen;
 $('pause').onclick=pauseToggle;
 $('back').onclick=leave;
 $('go').onclick=()=>{
   const g=game;if(!g||g.running||g.failed)return;
   if(g.cut){
     if(g.cut.error){commitVictory(g);showClear(g);return}
     if(!g.connected||g.cut.id===12||g.cut.ready||g.role!=='guest'&&!g.cut.saved)return
     g.cut.ready=true;showClear(g);attemptNext(g);return
   }
   if(g.result&&g.proceed&&g.connected&&g.role!=='guest'){
     g.config=[...g.proceed,...g.config.split(',').slice(2)].join(',');
     g.net?.send('C','restart');reloadGame(g);return
   }
   if(g.plan){if(g.role==='host'&&g.connected&&g.peerReady)g.plan.start();return}
   if(g.paused){pauseToggle();return}
   if(g.role==='host'&&g.connected&&g.peerReady)deploy(g)
 };
 $('again').onclick=()=>{
   if(!game||game.role==='guest'||game.plan||game.cut&&game.cut.id<12)return;
   game.net?.send('C','restart');reloadGame(game);
 };
 $('invite').onclick=async()=>{
   if(!game?.net)return;
   const label=$('invite').lastElementChild;
   try{await navigator.clipboard.writeText(fmt(game.net.code));text(label,'已复制')}
   catch(_){text(label,'请手动抄录')}
   setTimeout(()=>text(label,'复制'),1800)
 };
 window.addEventListener('pagehide',()=>game?.net?.close());
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 setInterval(()=>fetch('keep').catch(()=>{}),25000);
 boot();
})();
