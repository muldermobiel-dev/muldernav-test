/* Refresh remaining-route traffic without reopening panels or resetting a trip. */
(() => {
  'use strict';
  const M=window.MulderMobility,P=window.MulderRouteProgress;
  let session=0,controller=null,busy=false,lastCheck=0,lastPosition=null,lastFixAt=0,route=null,routeModel=null,minSegment=0,currentTraffic=null,reviewedPosition=null,nextCheck=60000,lastSwitch=0;
  const badge=document.createElement('div');badge.id='routeTrafficStatus';badge.hidden=true;badge.setAttribute('role','status');document.body.append(badge);
  function status(text,stale=false){badge.textContent=text;badge.classList.toggle('stale',stale);badge.hidden=!document.body.classList.contains('navview');}
  const viaKey=()=>JSON.stringify(M.carPlan().via);
  function reset(){session++;controller?.abort();controller=null;busy=false;lastCheck=0;route=null;routeModel=null;minSegment=0;currentTraffic=null;reviewedPosition=null;lastSwitch=0;badge.hidden=true;}
  function progress(){
    if(!activeRoute||!lastPosition)return null;
    if(route!==activeRoute){route=activeRoute;routeModel=P.model(route);minSegment=0;currentTraffic=null;reviewedPosition=null;lastCheck=0;}
    const result=P.remaining(routeModel,[lastPosition.coords.longitude,lastPosition.coords.latitude],{minSegment,accuracy:lastPosition.coords.accuracy});
    if(result&&!result.offRoute)minSegment=Math.max(minSegment,result.segment);
    return result;
  }
  function drawETA(){
    if(!document.body.classList.contains('navview'))return;
    const remaining=progress();if(!remaining||remaining.offRoute)return;
    const fresh=currentTraffic?.available&&Date.now()-currentTraffic.checkedAt<120000&&reviewedPosition&&P.meters(reviewedPosition,[lastPosition.coords.longitude,lastPosition.coords.latitude])<1500;
    // Provider maneuver times are base times. Only current, forward-looking
    // incident delays are added; no permanent delay is written into a maneuver.
    const delay=fresh?currentTraffic.delaySeconds:0,seconds=remaining.baseSeconds+delay,minutes=Math.ceil(seconds/60);
    e('eta').textContent=new Date(Date.now()+seconds*1000).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'});e('triptime').textContent=minutes>=60?Math.floor(minutes/60)+'u '+minutes%60+'m':minutes+' min';e('tripdistance').textContent=(remaining.meters/1000).toFixed(1)+' km';
    if(currentTraffic&&!fresh)status('Filevertraging tijdelijk niet actueel',true);
  }
  function applyRoute(next,saving){
    activeRoute=next;availableRoutes=[next];selectedRoute=0;routeSteps=next.legs.flatMap(leg=>leg.steps);stepIndex=0;lastSpoken=-1;offRouteSince=0;
    if(line)line.remove();line=L.geoJSON(next.geometry,{style:{color:'#398ff6',weight:8}}).addTo(map);sync3d();applyPersonal();
    route=null;progress();currentTraffic={...next.traffic,checkedAt:Date.now()};reviewedPosition=[lastPosition.coords.longitude,lastPosition.coords.latitude];
    status(next.traffic.delaySeconds?'NDW · circa '+Math.ceil(next.traffic.delaySeconds/60)+' min filevertraging':'NDW · geen filevertraging gemeld');
    lastSwitch=lastCheck=Date.now();
    navNotice('Route aangepast · circa '+Math.floor(saving/60)+' min sneller');
    const text='De route is aangepast vanwege verkeer. Ongeveer '+Math.floor(saving/60)+' minuten sneller.';
    if(voice&&window.MulderNavSpeech)window.MulderNavSpeech.postMessage(text);
    else if(voice&&window.speechSynthesis){const utterance=new SpeechSynthesisUtterance(text);utterance.lang='nl-NL';speechSynthesis.speak(utterance);}
    updateGuidance(lastPosition);drawETA();
  }
  async function review(){
    if(busy||document.hidden||!document.body.classList.contains('navview')||!activeRoute||rerouting||M.car?.navigating||!lastPosition)return;
    const now=Date.now(),accuracy=lastPosition.coords.accuracy;if(!Number.isFinite(accuracy)||accuracy>50||now-lastFixAt>20000){status('Wacht op nauwkeurig GPS-signaal',true);return;}
    const remaining=progress();if(!remaining||remaining.offRoute)return;
    if(now-lastCheck<nextCheck)return;lastCheck=now;busy=true;nextCheck=60000;
    const savedSession=session,previous=activeRoute,origin=[lastPosition.coords.longitude,lastPosition.coords.latitude],pointsKey=viaKey(),startedAt=now,profile=navigationProfile(),type=selectedNavType();
    if(['foot','bike','tractor','boat','inland'].includes(type)){busy=false;badge.hidden=true;return;}
    const plan=M.carPlan(),auto=readStore('autoTrafficRouting')!==false&&now-lastSwitch>180000;
    controller=new AbortController();status('Verkeer op je route controleren…');
    try{
      const response=await fetch('/api/route-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({a:origin,b:previous.geometry.coordinates.at(-1),geometry:remaining.geometry,baseSeconds:remaining.baseSeconds,type,profile,avoid:plan.avoid,via:plan.via,auto}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(35000)])});
      if(!response.ok)throw Error('Verkeerscontrole tijdelijk niet bereikbaar.');const data=await response.json();
      if(document.hidden||savedSession!==session||activeRoute!==previous||!document.body.classList.contains('navview'))return;
      if(pointsKey!==viaKey()){nextCheck=15000;return;}
      if(data.blocked){navView(false);navNotice(data.error);M.cancelMapRoute?.();return;}
      if(Date.now()-lastFixAt>20000||P.meters(origin,[lastPosition.coords.longitude,lastPosition.coords.latitude])>150){nextCheck=15000;status('Verkeer wordt verderop opnieuw gecontroleerd',true);return;}
      currentTraffic=data.current;reviewedPosition=origin;
      if(!data.current?.available){status('Filevertraging tijdelijk niet actueel',true);return;}
      const delay=data.current.delaySeconds;status(delay?'NDW · circa '+Math.ceil(delay/60)+' min filevertraging':'NDW · geen filevertraging gemeld');
      drawETA();
      if(data.alternative){
        const upcoming=routeSteps[Math.max(1,stepIndex)]?.maneuver?.location,nextTurn=upcoming?P.meters([lastPosition.coords.longitude,lastPosition.coords.latitude],upcoming):Infinity;
        if(readStore('autoTrafficRouting')!==false&&P.shouldApply({session:savedSession,currentSession:session,route:previous,currentRoute:activeRoute,origin,position:[lastPosition.coords.longitude,lastPosition.coords.latitude],accuracy:lastPosition.coords.accuracy,now:Date.now(),fixAt:lastFixAt,startedAt,moving:(lastPosition.coords.speed||0)>2,nextTurnMeters:nextTurn,viaKey:pointsKey,currentViaKey:viaKey()}))applyRoute(data.alternative,data.savedSeconds);
        else if(readStore('autoTrafficRouting')!==false){nextCheck=15000;status('Snellere route · controle na volgende afslag');}
      }else if(data.reason==='provider-unavailable')status('File '+Math.ceil(delay/60)+' min · routecontrole niet gelukt',true);
    }catch(error){if(savedSession===session&&!controller?.signal.aborted)status('Verkeerscontrole tijdelijk niet bereikbaar',true);}
    finally{if(savedSession===session){busy=false;controller=null;}}
  }
  const originalGuidance=updateGuidance;updateGuidance=function(position){
    if(Number.isFinite(position.timestamp)){lastPosition=position;lastFixAt=position.timestamp;}originalGuidance(position);drawETA();review();
  };
  const originalNav=navView;navView=function(on){reset();originalNav(on);if(on){status('Verkeer op je route controleren…');review();}};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){session++;controller?.abort();controller=null;busy=false;}else{lastCheck=0;review();}});
  setInterval(review,10000);
  M.checkRouteTraffic=()=>{lastCheck=0;return review();};
})();
