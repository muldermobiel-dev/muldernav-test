/* Same-origin messages to the installed Android Auto / CarPlay companion. */
(() => {
  'use strict';
  const M=window.MulderMobility;
  let previous='',pending=false;
  const native=()=>window.MulderNavCar||window.webkit?.messageHandlers?.MulderNavCar;
  window.MulderCarStatus=state=>{
    if(!state||typeof state!=='object')return;
    M.car={platform:String(state.platform||''),connected:state.connected===true,navigating:state.navigating===true,version:String(state.version||'')};
    document.dispatchEvent(new CustomEvent('muldernav:car-status',{detail:M.car}));
  };
  const speak=window.mulderSpeakGuidance;
  window.mulderSpeakGuidance=(...args)=>{if(!M.car?.navigating)speak?.(...args);};
  function send(force=false){
    if(!native()||!M.accountReady)return;
    const favorite=[];
    for(const [key,name] of [['home','Thuis'],['work','Werk']]){const p=readStore(key);if(p?.coords)favorite.push({...p,name});}
    for(const p of readStore('favorites')||[])if(p?.coords)favorite.push(p);
    const snapshot={kind:'sync',schema:1,account:identity?.id||'guest',favorites:favorite.slice(0,25),type:selectedNavType(),profile:readStore('professional')||{},voice,route:activeRoute||null,destination:{label:e('to').value||chosen?.label||'Bestemming',coords:activeRoute?.geometry?.coordinates?.at(-1)||null},...M.carPlan?.()};
    const value=JSON.stringify(snapshot);if(!force&&value===previous)return;
    if(value.length>2000000)return;previous=value;
    native().postMessage(window.webkit?.messageHandlers?.MulderNavCar?snapshot:value);
  }
  window.MulderCarSync=()=>send(true);
  new MutationObserver(()=>{if(pending)return;pending=true;setTimeout(()=>{pending=false;send();},250);}).observe(document.body,{attributes:true,attributeFilter:['class']});
  setInterval(()=>send(),2000);document.addEventListener('visibilitychange',()=>send(true));setTimeout(()=>send(true),1500);
  M.renderers.car=async()=>{
    M.title('Ook op je autoscherm.','Je route en favoriete plekken, met bediening voor onderweg.');
    const hero=M.card(M.content,'Android Auto & Apple CarPlay','De webfuncties werken in je huidige app. Voor een autoscherm is de nieuwe native app nodig.');
    M.node('span','mw-status-pill',M.car?M.car.platform+' · '+(M.car.connected?'verbonden':'native koppeling aanwezig'):'Je gebruikt de webversie of een eerdere app',hero);
    const grid=M.node('div','mw-two-col',undefined,M.content);
    for(const [title,copy] of [['Android Auto','De Android-testapp bevat een Car App Service met kaart, adreszoeken, favorieten, routeoverdracht en gesproken aanwijzingen. Testen via de Android Auto Desktop Head Unit; Google Play-publicatie en een praktijktest in de auto volgen nog.'],['Apple CarPlay','Het iOS-project bevat een native kaart en CarPlay-navigatieschermen. Voor gebruik in de auto zijn een goedgekeurd Apple CarPlay-entitlement, ondertekening en een iPhone-build nodig.']]){const c=M.card(grid,title,copy);M.node('p','mw-fine','Beschikbaarheid op een echt autoscherm is nog niet bevestigd.',c);}
    const steps=M.card(M.content,'Zo bereid je je rit voor','Kies op je telefoon je voertuigprofiel en stel Thuis, Werk of favorieten in. Open daarna MulderNav op het autoscherm. Start daar de navigatie voor native GPS en spraak.');
    M.button('Voertuigprofiel instellen',()=>{M.close();e('menuprofile')?.click();},steps);
    M.node('p','mw-fine','Navigatie op het autoscherm is een testintegratie. Fleet-locatiedeling staat los hiervan en gaat alleen aan als je daar zelf voor kiest.',steps);
  };
})();
