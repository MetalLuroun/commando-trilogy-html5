'use strict';
(() => {
  const $=id=>document.getElementById(id),save=C2.profile;
  let player=null,ready=false,timer=0,done=null,leaving=false;
  function call(name,...args){
    if(!player||!ready)return;
    try{return player.callExternalInterface(name,...args)}catch(_){}
  }
  function flush(){return call('c2SoloSave')}
  async function leave(){
    if(!player||leaving)return;
    leaving=true;clearInterval(timer);
    call('c2SoloKey','reset',false);flush();
    await save.queue;
    C2.cuts.reset(345);
    const old=player;player=null;ready=false;
    old.remove();window.dispatchEvent(new Event('c2-end'));$('solo').hidden=true;
    $('home').hidden=false;document.body.classList.remove('single');
    leaving=false;
    done?.();
  }
  window.c2SoloData=()=>JSON.parse(JSON.stringify(save.state.native));
  window.c2SoloNew=()=>1;
  window.c2SoloStore=(data,active)=>!!player&&save.native(data,active);
  window.c2SoloExit=()=>queueMicrotask(leave);
  let lastCut=0;
  window.c2SoloCut=type=>{
    if(!player||leaving)return;
    lastCut=performance.now();
    if(type==='depart')C2.cuts.cover('solo');else C2.cuts.reveal(335);
  };
  window.c2SoloReady=()=>{
    if(!player)return;
    ready=true;$('soloLoading').hidden=true;C2.cuts.reveal(355);
    queueMicrotask(()=>{if(player)player.focus({preventScroll:true})});
  };
  async function open(finished,muted){
    if(player||leaving||!save.readable)return;
    done=finished;C2.cuts.reset();lastCut=performance.now();
    $('home').hidden=true;$('solo').hidden=false;document.body.classList.add('single');
    $('soloLoading').hidden=false;$('soloBack').hidden=false;
    try{
      const p=player=document.createElement('c2-stage');
      $('nativePlayer').replaceChildren(p);
      p.addEventListener('stageerror',async()=>{
        if(player!==p)return;
        await leave();
        $('error').textContent='单人战役已暂停，请重新打开游戏。';
      });
      await p.load('solo');
      if(player!==p)return;
      p.volume=muted?0:0.8;
      let count=0,scene='',page='',candidate='';
      timer=setInterval(()=>{
        if(!ready||player!==p)return;
        const s=String(call('c2SoloStatus')||'').split(',');
        const ingame=!!s[8]&&Number.isFinite(Number(s[8]));
        // Ignore moving timeline frames. Menus must settle before a cut.
        const next=ingame?'play/'+s[5]+'/'+s[6]+'/'+s[7]:'menu/'+s[0];
        const stable=ingame?'':s[0]+'/'+s[1];
        const changed=scene&&next!==scene&&(ingame||scene.startsWith('play/'));
        const stopped=stable&&stable===candidate&&page!==stable;
        if((changed||stopped)&&performance.now()-lastCut>355) {
          C2.cuts.reveal(ingame?265:235,ingame ? .85 : .68);
          lastCut=performance.now()
        }
        if(stopped)page=stable;
        if(ingame)page='';
        candidate=stable;scene=next;
        $('soloBack').hidden=ingame&&s[7]!=='true';
        if(!ingame&&s[0]!=='100')call('c2SoloKey','reset',false);
        // Score reels retain their original, player-operated Next control.
        if(++count%15===0)flush()
      },120);
    }catch(e){
      console.error('读取单人游戏失败',e);
      if(player)await leave();
      $('error').textContent='未能载入单人游戏，请重新打开应用。';
    }
  }
  function key(e){
    if(e.isComposing||e.keyCode===229||player?.composing||!player||!ready||!(e.code==='Space'||e.code==='Escape'))return;
    const isDown=e.type==='keydown';
    const state=String(call('c2SoloStatus')||'').split(',');
    const combat=Number.isFinite(Number(state[8]))&&state[8]!=='';
    if(e.code==='Space'&&!combat)return;
    e.stopImmediatePropagation();e.preventDefault();
    if(e.repeat)return;
    if(e.code==='Escape'){
      if(!isDown)return;
      if(!combat){leave();return}
      call('c2SoloKey','pause',true);
    }else call('c2SoloKey','jump',isDown);
  }
  for(const type of ['keydown','keyup'])window.addEventListener(type,key,true);
  function lost(){if(ready){call('c2SoloKey','lost',false);flush()}}
  window.addEventListener('blur',lost);
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)lost()});
  $('soloBack').onclick=leave;
  C2.solo={open,leave,get active(){return !!player},get ready(){return ready}};
})();
