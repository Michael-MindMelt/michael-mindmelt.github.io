(()=>{
  'use strict';
  let anchor='';
  function setLanguageLink(link,id){
    link.hash=id||'';
  }
  function syncAnchor(){
    anchor=location.hash.slice(1);
    const front=document.body.classList.contains('front');
    if(front && ['meta-cases','results','jinduo','coverage','spellcasting','tutorial'].includes(anchor)){
      location.replace(location.pathname+'drakheir/#'+anchor);
      return;
    }
    if(front && anchor==='recognition')anchor='work';
    document.querySelector('[data-focus]')?.removeAttribute('data-focus');
    let target=anchor&&document.getElementById(anchor);
    if(!target||target===document.documentElement)return;
    target.setAttribute('data-focus','');
    let unfold=false;
    for(let node=target;node;node=node.parentElement){
      if(node.tagName==='DETAILS'&&!node.open){node.open=true;unfold=true;}
    }
    if(unfold||location.hash==='#recognition'&&front)target.scrollIntoView({block:'start',behavior:'instant'});
  }
    function mount(signal) {
    function listen(target,type,fn,options) {
      target.addEventListener(type, fn, { ...options,signal });
    }
    function observe(...args) {
      const observer = new IntersectionObserver(...args);
      signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
      return observer;
    }
    (() => {
  const root = document.documentElement;
  const header = document.querySelector('.header');
  const navLinks = Array.from(document.querySelectorAll('.navlink'));
  const alt=document.querySelector('.locale a');
  const toggle=document.querySelector('.menu');
  const nav=document.querySelector('.links');
  const front=document.body.classList.contains('front');
  const team=document.body.classList.contains('team-page');
  const ids=front?['work','court-results','drak-work','about','career','mobile-games','escape-from-dinov','drift']:
    team?['founders','yongho','boundary-breaker','sources']:
    ['gameplay','combat','production','magic','worlds','meta-cases','spellcasting','tutorial','role','development','timeline','results','statistics','recognition','awards','jinduo','finalists','coverage','all-coverage','gallery'];
  const sections=ids.map(id=>document.getElementById(id)).filter(Boolean);
  const contact=document.getElementById('contact');
  const copyMail=contact.querySelector('.copy-mail');
  const address=contact.querySelector('.mail-address');
  const copyLabel=copyMail.textContent;
  const zh=document.documentElement.lang.startsWith('zh');
  let copyTimer;
  listen(copyMail,'click',async()=>{
    clearTimeout(copyTimer);
    let copied=false;
    try {
      await navigator.clipboard.writeText(address.textContent);
      copied=true;
    } catch {
      const range=document.createRange();
      range.selectNodeContents(address);
      const selection=window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      try {copied=document.execCommand('copy')} catch {}
      if(copied)selection.removeAllRanges();
    }
    copyMail.textContent=copied?(zh?'已复制':'Copied'):(zh?'已选中邮箱':'Email selected');
    copyTimer=setTimeout(()=>{copyMail.textContent=copyLabel},2500);
  });
  signal.addEventListener('abort',()=>clearTimeout(copyTimer),{once:true});
  const isCollapsed=el=>el.tagName==='DETAILS'&&!el.open;
  function showMenu(on) {
    header.classList.toggle('open',on);
    toggle.setAttribute('aria-expanded',String(on));
  }
  toggle.addEventListener('click',()=>showMenu(!header.classList.contains('open')));
  listen(document,'click',e=>{ if(!toggle.contains(e.target)) showMenu(false); });
  listen(document,'keydown',e=>{
    if(e.key==='Escape' && header.classList.contains('open')){showMenu(false);toggle.focus();}
  });
  const art=document.querySelector('.hero-art');
  if(art) {
    const fallback=()=>art.parentElement?.querySelector('source')?.remove();
    if(art.complete&&!art.naturalWidth)fallback();
    else art.addEventListener('error',fallback,{once:true});
  }
  let frame=0;
  function update(){
    frame=0;
    const y=window.scrollY;
    header.classList.toggle('pinned',y>28);
    const h=header.offsetHeight, limit=h+Math.min(120,innerHeight*.21);
    let marker='',idx=front?0:team?3:1;
    const end=y+innerHeight>=root.scrollHeight-4;
    if(y>4){
      const visible=sections.filter(el=>{
        if(!el.getClientRects().length||isCollapsed(el))return false;
        const rect=el.getBoundingClientRect();
        return rect.top<innerHeight-16&&rect.bottom>h;
      });
      let current=visible.filter(el=>el.getBoundingClientRect().top<limit).at(-1);
      const selected=visible.find(el=>el.id===anchor);
      if(end)current=visible.at(-1);
      if(selected && (end||Math.abs(selected.getBoundingClientRect().top-h)<45))current=selected;
      if(current){
        marker=current.id;
        if(front){
          if((marker==='drak-work'||marker==='court-results')&&innerWidth>700&&marker!==anchor)marker='work';
          if((marker==='escape-from-dinov'||marker==='drift')&&innerWidth>700&&marker!==anchor)marker='mobile-games';
        }
        if(marker==='recognition'&&current.querySelector('#results'))marker='results';
        if((marker==='tutorial'||marker==='spellcasting')&&innerWidth>800&&marker!==anchor)marker='meta-cases';
      }
      if(front){
        const past=id=>document.getElementById(id).getBoundingClientRect().top<limit;
        idx=past('about')?2:past('work')?1:0;
        if(past('mobile-games')||marker==='mobile-games'||marker==='drift'||marker==='escape-from-dinov')idx=1;
        if(!marker&&idx)marker=idx===2?'about':'work';
      }
    }
    const anchored=anchor&&document.getElementById(anchor);
    if(end && contact.getBoundingClientRect().top<innerHeight && (anchor==='contact'||!anchored||anchored.getBoundingClientRect().top<h-2)){
      marker='contact';idx=4;
    }
    navLinks.forEach((a,i)=>{if(i===idx)a.setAttribute('aria-current',team&&i===3?'page':'location');else a.removeAttribute('aria-current')});
    if(alt)setLanguageLink(alt,marker);
  }
  function queue(){if(!frame)frame=requestAnimationFrame(()=>{if(!signal.aborted)update()})}
  for(const ev of ['scroll','resize','hashchange','pageshow'])listen(window,ev,queue,{passive:true});
  listen(document,'toggle',queue,{capture:true});
  update();

  // Keep the two original demonstrations and the clips still until requested.
  let stopDemo=null;
  for(const control of document.querySelectorAll('.case-play')){
    const image=control.previousElementSibling;
    const poster=image.getAttribute('src');
    const label=control.getAttribute('aria-label');
    const [play,stop]=control.children;
    const video=control.dataset.clip==='video' ? document.createElement('video') : null;
    let hovering=false, delay=null;
    function cancelPreview(){clearTimeout(delay);delay=null;}
    if(video){
      video.muted=true;
      video.playsInline=true;
      video.hidden=true;
      video.preload='none';
      video.setAttribute('aria-hidden','true');
      image.before(video);
      video.addEventListener('ended',reset);
      video.addEventListener('error',()=>{if(stopDemo===reset)reset()});
      signal.addEventListener('abort',()=>{video.pause();video.removeAttribute('src');video.load()},{once:true});
    }
    function setPlaying(on){
      if(video){
        video.hidden=!on;
        if(on){
          if(!video.hasAttribute('src'))video.src=control.dataset.motion;
          video.currentTime=0;
          video.play().catch(e=>{if(e.name!=='AbortError'&&stopDemo===reset)reset()});
        }else video.pause();
      }else image.src=on?control.dataset.motion:poster;
      control.setAttribute('aria-label',on?control.dataset.stop:label);
      play.hidden=on;
      stop.hidden=!on;
      stopDemo=on?reset:null;
    }
    function reset(){
      cancelPreview();
      hovering=false;
      if(stopDemo===reset)setPlaying(false);
    }
    if(document.body.classList.contains('v2-drak')){
      control.addEventListener('pointerenter',ev=>{
        if(ev.pointerType!=='mouse'||ev.buttons||stopDemo||
          !matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)').matches)return;
        cancelPreview();
        delay=setTimeout(()=>{
          if(!stopDemo&&!signal.aborted&&!document.hidden&&control.matches(':hover')){
            hovering=true;
            setPlaying(true);
          }
        },280);
      });
      control.addEventListener('pointerleave',()=>{
        cancelPreview();
        if(hovering)reset();
      });
      signal.addEventListener('abort',cancelPreview,{once:true});
    }
    control.addEventListener('click',()=>{
      cancelPreview();
      if(stopDemo===reset){reset();return;}
      if(stopDemo)stopDemo();
      setPlaying(true);
    });
    image.addEventListener('error',()=>{
      if(stopDemo===reset){reset();control.hidden=true;}
    });
    if('IntersectionObserver' in window){
      observe(([entry])=>{
        if(!entry.isIntersecting && stopDemo===reset)reset();
      }).observe(control);
    }
    control.hidden=false;
  }
  listen(document,'visibilitychange',()=>{if(document.hidden && stopDemo)stopDemo();});
  const dlg = document.querySelector('dialog');
  if(!dlg)return;
  const thumbs=Array.from(document.querySelectorAll('.shot'));
  const photo=dlg.querySelector('img');
  const caption=dlg.querySelector('figcaption');
  let cur=0, startX, startY;
  function view(i){
    cur=(i+thumbs.length)%thumbs.length;
    const thumb=thumbs[cur];
    photo.src=thumb.href;
    photo.alt=thumb.querySelector('img').alt;
    caption.textContent=photo.alt;
    thumbs.forEach((el,n)=>el.classList.toggle('current-shot',cur===n));
  }
  thumbs.forEach((el,i)=>el.addEventListener('click',ev=>{
    if(!dlg.showModal || ev.metaKey || ev.ctrlKey || ev.shiftKey)return;
    ev.preventDefault();
    view(i); dlg.showModal(); root.classList.add('viewing');
  }));
  for(const link of document.querySelectorAll('[data-shot-index]')){
    link.addEventListener('click',ev=>{
      if(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey||!dlg.showModal)return;
      const i=Number(link.dataset.shotIndex);
      if(thumbs[i]){ev.preventDefault();view(i);dlg.showModal();root.classList.add('viewing')}
    });
  }
  const spellToggle=document.querySelector('#magic .spell-toggle');
  if(spellToggle){
    const triggers=Array.from(document.querySelectorAll('#magic .spell-open'));
    const clips=triggers.map(button=>button.querySelector('video'));
    const visibleClips=new Set();
    const prefersStill=matchMedia('(prefers-reduced-motion: reduce)');
    let pauseAll=prefersStill.matches;
    const viewer=dlg.cloneNode(true);
    viewer.classList.add('spell-dialog');
    viewer.setAttribute('aria-label',zh?'魔法演示':'Spell demos');
    const enlarged=document.createElement('video');
    enlarged.controls=true;
    enlarged.muted=true;
    enlarged.playsInline=true;
    enlarged.loop=true;
    viewer.querySelector('img').replaceWith(enlarged);
    const backClip=viewer.querySelector('.previous'),nextClip=viewer.querySelector('.next');
    backClip.textContent=zh?'上一段':'Previous spell';
    nextClip.textContent=zh?'下一段':'Next spell';
    dlg.after(viewer);
    function syncLoops(){
      if(signal.aborted)return;
      const stopped=pauseAll||document.hidden||viewer.open||dlg.open;
      spellToggle.classList.toggle('paused',pauseAll);
      spellToggle.firstElementChild.textContent=pauseAll?spellToggle.dataset.play:spellToggle.dataset.pause;
      for(const v of clips){
        if(stopped||!visibleClips.has(v))v.pause();
        else if(v.paused){
          v.play().catch(e=>{
            if(e.name==='NotAllowedError'&&!signal.aborted){pauseAll=true;syncLoops()}
          });
        }
      }
    }
    const watchClips=observe(entries=>{
      for(const row of entries){
        if(row.isIntersecting&&row.intersectionRatio>=.1)visibleClips.add(row.target);
        else visibleClips.delete(row.target);
      }
      syncLoops();
    },{threshold:[0,.1]});
    clips.forEach(v=>{v.muted=true;watchClips.observe(v)});
    listen(prefersStill,'change',()=>{pauseAll=prefersStill.matches;syncLoops()});
    spellToggle.addEventListener('click',()=>{pauseAll=!pauseAll;syncLoops()});
    listen(document,'visibilitychange',syncLoops);
    for(const name of ['toggle','close'])dlg.addEventListener(name,syncLoops);
    let currentClip=0;
    function selectClip(i){
      currentClip=(i+clips.length)%clips.length;
      const btn=triggers[currentClip];
      enlarged.src=clips[currentClip].src;
      const title=btn.nextElementSibling.textContent;
      viewer.querySelector('figcaption').textContent=btn.dataset.caption;
      enlarged.setAttribute('aria-label',title);
      enlarged.play().catch(()=>{});
    }
    triggers.forEach((b,i)=>b.addEventListener('click',()=>{
      viewer.showModal();
      root.classList.add('viewing');
      syncLoops();
      selectClip(i);
    }));
    backClip.addEventListener('click',()=>selectClip(currentClip-1));
    nextClip.addEventListener('click',()=>selectClip(currentClip+1));
    viewer.querySelector('.dismiss').addEventListener('click',()=>viewer.close());
    viewer.addEventListener('keydown',ev=>{
      if(ev.target===enlarged)return;
      if(ev.key==='ArrowLeft')selectClip(currentClip-1);
      if(ev.key==='ArrowRight')selectClip(currentClip+1);
    });
    viewer.addEventListener('click',ev=>{if(ev.target===viewer)viewer.close()});
    viewer.addEventListener('close',()=>{
      enlarged.pause();
      enlarged.removeAttribute('src');
      enlarged.load();
      if(!signal.aborted){root.classList.remove('viewing');syncLoops()}
    });
    signal.addEventListener('abort',()=>{
      for(const v of [...clips,enlarged]){v.pause();v.removeAttribute('src');v.load()}
    },{once:true});
    syncLoops();
  }

  dlg.querySelector('.dismiss').addEventListener('click',()=>dlg.close());
  dlg.querySelector('.previous').addEventListener('click',()=>view(cur-1));
  dlg.querySelector('.next').addEventListener('click',()=>view(cur+1));
  dlg.addEventListener('click',ev=>{if(ev.target===dlg)dlg.close()});
  dlg.addEventListener('close',()=>{root.classList.remove('viewing');});
  dlg.addEventListener('keydown',ev=>{
    if(ev.key==='ArrowLeft')view(cur-1);
    if(ev.key==='ArrowRight')view(cur+1);
  });
  dlg.addEventListener('touchstart',e=>{startX=e.touches[0].clientX; startY=e.touches[0].clientY;},{passive:true});
  dlg.addEventListener('touchend',e=>{
    const dx=e.changedTouches[0].clientX-startX, dy=e.changedTouches[0].clientY-startY;
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.3)view(cur+(dx<0?1:-1));
  },{passive:true});
})();

  }

  const life=new AbortController();
  syncAnchor();
  window.addEventListener('hashchange',syncAnchor);
  mount(life.signal);
})();
