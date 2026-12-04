/* Same-origin messages to the installed Android Auto / CarPlay companion. */
(() => {
  'use strict';
  const M=window.MulderMobility;
  let previous='',pending=false;
  const native=()=>window.MulderNavCar||window.webkit?.messageHandlers?.MulderNavCar;
  window.MulderCarStatus=state=>{
    if(!state||typeof state!=='object')return;
    M.car={platform:String(state.platform||''),connected:state.connected===true,projected:state.projected===true,navigating:state.navigating===true,version:String(state.version||''),installSource:typeof state.installSource==='string'?state.installSource:null,playInstalled:state.playInstalled===true,serverOrigin:String(state.serverOrigin||''),ownHosting:state.ownHosting===true};
    document.dispatchEvent(new CustomEvent('muldernav:car-status',{detail:M.car}));
  };
  function paintConnection(){
    const status=e('carConnectionStatus'),installation=e('carInstallationStatus'),car=M.car;
    if(status)status.textContent=!car?'Open deze pagina in de Android-app.':car.connected?'MulderNav is geopend op het autoscherm.':car.projected?'Android Auto is verbonden · MulderNav is nog niet geopend op het autoscherm.':'Er is geen MulderNav-sessie op het autoscherm actief.';
    if(installation)installation.textContent=!car?'Gebruik de Google Play-testversie voor Android Auto.':car.installSource===null?'App '+car.version+' · Werk de app bij om ook de installatiebron te controleren.':'App '+car.version+' · '+(car.playInstalled?'Geïnstalleerd via Google Play.':'Niet via Google Play geïnstalleerd. Voor Android Auto is een vertrouwde testinstallatie nodig.');
  }
  document.addEventListener('muldernav:car-status',paintConnection);
  const speak=window.mulderSpeakGuidance;
  window.mulderSpeakGuidance=(...args)=>{if(!M.car?.navigating)speak?.(...args);};
  function send(force=false){
    if(!native()||!M.accountReady)return;
    const favorite=[];
    for(const [key,name] of [['home','Thuis'],['work','Werk']]){const p=readStore(key);if(p?.coords)favorite.push({...p,name});}
    for(const p of readStore('favorites')||[])if(p?.coords)favorite.push(p);
    const snapshot={kind:'sync',schema:1,serverOrigin:location.origin,account:identity?.id||'guest',favorites:favorite.slice(0,25),type:selectedNavType(),profile:navigationProfile(),voice,route:activeRoute||null,destination:{label:e('to').value||chosen?.label||'Bestemming',coords:activeRoute?.geometry?.coordinates?.at(-1)||null},...M.carPlan?.()};
    const value=JSON.stringify(snapshot);if(!force&&value===previous)return;
    if(value.length>2000000)return;previous=value;
    native().postMessage(window.webkit?.messageHandlers?.MulderNavCar?snapshot:value);
  }
  window.MulderCarSync=()=>send(true);
  new MutationObserver(()=>{if(pending)return;pending=true;setTimeout(()=>{pending=false;send();},250);}).observe(document.body,{attributes:true,attributeFilter:['class']});
  setInterval(()=>send(),2000);document.addEventListener('visibilitychange',()=>send(true));setTimeout(()=>send(true),1500);
  M.renderers.car=async()=>{
    M.title('Je route op het autoscherm.','Controleer de verbinding en bereid je rit voor.');
    const hero=M.card(M.content,'Android Auto','Een werkende telefoon-app betekent nog niet dat MulderNav ook op het autoscherm beschikbaar is.');
    M.node('p','',undefined,hero).id='carConnectionStatus';
    M.node('p','mw-fine',undefined,hero).id='carInstallationStatus';
    paintConnection();
    M.node('p','mw-fine',M.car?.serverOrigin?(M.car.ownHosting?'Server: nav.eetbijmulders.nl · eigen hosting actief.':'De app schakelt na een geslaagde installatie automatisch over naar nav.eetbijmulders.nl. Daarna gebruikt hij uitsluitend je eigen hosting.'):'',hero);
    const grid=M.node('div','mw-two-col',undefined,M.content);
    const android=M.card(grid,'Niet in de Android Auto-apps?','Deze navigatie-app moet voor gebruik in een echte auto via een vertrouwde bron worden geïnstalleerd, bijvoorbeeld de besloten Google Play-testlink. Een los APK-bestand en de Android Auto-optie ‘Onbekende bronnen’ zijn daarvoor onvoldoende.');
    const source=M.node('a','mw-fine','Uitleg van Android Developers',android);source.href='https://developer.android.com/training/cars/testing#test-in-real-vehicles';source.target='_blank';source.rel='noopener';
    M.card(grid,'Apple CarPlay','Voor CarPlay zijn een goedgekeurde Apple-koppeling en een ondertekende iPhone-app nodig. Dit is nog niet beschikbaar om in de auto te testen.');
    const steps=M.card(M.content,'Zo bereid je je rit voor','Installeer de Android Auto-testversie vanuit Google Play. Open MulderNav één keer op je telefoon, geef locatietoegang en kies je voertuigprofiel. Verbind daarna Android Auto en kies MulderNav in het appoverzicht op je autoscherm. Je kunt daar een bestemming zoeken of je voorbereide route starten.');
    M.button('Voertuigprofiel instellen',()=>M.open('vehicles'),steps);
    M.node('p','mw-fine','De autoschermkoppeling is nog in test. Werking in een echte auto is nog niet bevestigd.',steps);
  };
})();
