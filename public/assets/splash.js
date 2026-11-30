(() => {
  'use strict';
  const original=document.getElementById('splash');
  if(!original)return;
  const template=original.cloneNode(true);
  async function sound(){
    try{
      if(localStorage.getItem('muldernav.introSound')==='false')return;
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      const context=new Audio();await context.resume();if(context.state!=='running'){await context.close();return;}
      const master=context.createGain();master.gain.value=.18;master.connect(context.destination);const start=context.currentTime;
      for(const [frequency,delay] of [[196,0],[293.66,.13],[392,.32],[587.33,.48]]){const oscillator=context.createOscillator(),gain=context.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(0,start+delay);gain.gain.linearRampToValueAtTime(.25,start+delay+.07);gain.gain.exponentialRampToValueAtTime(.001,start+delay+1.35);oscillator.connect(gain);gain.connect(master);oscillator.start(start+delay);oscillator.stop(start+delay+1.4);}
      setTimeout(()=>context.close(),2200);
    }catch{}
  }
  function show(existing){
    if(!existing&&document.getElementById('splash'))return;
    const splash=existing||template.cloneNode(true);if(!existing)document.body.append(splash);
    const start=performance.now(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let closed=false,played=false;
    const play=()=>{if(played)return;played=true;sound();};
    const close=()=>{if(closed)return;closed=true;splash.classList.add('done');splash.setAttribute('aria-hidden','true');setTimeout(()=>splash.remove(),700);};
    const finish=()=>{const label=splash.querySelector('#introStatus');if(label)label.textContent='Klaar voor jouw volgende rit.';setTimeout(close,Math.max(0,(reduced?500:3400)-(performance.now()-start)));};
    splash.querySelector('#introSound').onclick=play;
    if(navigator.userAgent.includes('MulderNavAndroid'))play();
    if(document.readyState==='complete')finish();else window.addEventListener('load',finish,{once:true});
    setTimeout(close,reduced?1500:6500);
  }
  window.MulderIntro=()=>show();show(original);
})();
