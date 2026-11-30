(() => {
  'use strict';
  const original=document.getElementById('splash');if(!original)return;
  const template=original.cloneNode(true);
  let audioContext=null,stopCurrent=null;
  const enabled=()=>{try{return localStorage.getItem('muldernav.introSound')!=='false';}catch{return true;}};
  function stopAudio(){if(audioContext){audioContext.close().catch(()=>{});audioContext=null;}window.MulderNavIntro?.postMessage('stop');}
  async function cinematicSound(){
    if(!enabled())return;
    if(window.MulderNavIntro){window.MulderNavIntro.postMessage('play');return;}
    try{
      const A=window.AudioContext||window.webkitAudioContext;if(!A)return;
      const ctx=new A();audioContext=ctx;await ctx.resume();if(ctx.state!=='running'){await ctx.close();audioContext=null;return;}
      const t=ctx.currentTime,master=ctx.createGain();master.gain.value=.45;master.connect(ctx.destination);
      const buffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*3),ctx.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),ng=ctx.createGain();noise.buffer=buffer;filter.type='bandpass';filter.Q.value=.7;
      filter.frequency.setValueAtTime(180,t);filter.frequency.exponentialRampToValueAtTime(4200,t+1.35);filter.frequency.exponentialRampToValueAtTime(350,t+2.6);
      ng.gain.setValueAtTime(.001,t);ng.gain.exponentialRampToValueAtTime(.28,t+1.3);ng.gain.exponentialRampToValueAtTime(.001,t+2.8);noise.connect(filter);filter.connect(ng);ng.connect(master);noise.start(t);
      const bass=ctx.createOscillator(),bg=ctx.createGain();bass.type='sine';bass.frequency.setValueAtTime(95,t+1.35);bass.frequency.exponentialRampToValueAtTime(32,t+2.4);bg.gain.setValueAtTime(.001,t+1.35);bg.gain.linearRampToValueAtTime(.75,t+1.39);bg.gain.exponentialRampToValueAtTime(.001,t+2.8);bass.connect(bg);bg.connect(master);bass.start(t+1.35);bass.stop(t+2.9);
      const hit=ctx.createBufferSource(),hg=ctx.createGain();hit.buffer=buffer;hg.gain.setValueAtTime(.3,t+1.35);hg.gain.exponentialRampToValueAtTime(.001,t+1.65);hit.connect(hg);hg.connect(master);hit.start(t+1.35,0,.4);
      setTimeout(()=>{if(audioContext===ctx){ctx.close().catch(()=>{});audioContext=null;}},3300);
    }catch{audioContext=null;}
  }
  function show(existing,withSound=false){
    stopCurrent?.();stopAudio();
    const splash=existing||template.cloneNode(true);if(!existing)document.body.append(splash);
    const start=performance.now(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let closed=false,timer,deadline;
    const close=()=>{if(closed)return;closed=true;clearTimeout(timer);clearTimeout(deadline);window.removeEventListener('load',finish);splash.classList.add('done');splash.setAttribute('aria-hidden','true');setTimeout(()=>splash.remove(),700);};
    const finish=()=>{const label=splash.querySelector('#introStatus');if(label)label.textContent='Jouw wereld. Onderweg.';timer=setTimeout(close,Math.max(0,(reduced?500:6000)-(performance.now()-start)));};
    stopCurrent=()=>{close();splash.remove();};
    splash.querySelector('#introSound').onclick=()=>show(null,true);
    if(withSound||navigator.userAgent.includes('MulderNavAndroid'))cinematicSound();
    if(document.readyState==='complete')finish();else window.addEventListener('load',finish,{once:true});
    deadline=setTimeout(close,reduced?1500:8500);
  }
  window.MulderIntro=()=>show(null,true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAudio();});
  show(original);
})();
