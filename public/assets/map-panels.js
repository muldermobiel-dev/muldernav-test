/* One active map panel at a time, with an explicit way back to the map. */
(() => {
  'use strict';
  const M=window.MulderMobility;
  let changing=false;
  let routeIntent=0,routeDismissed=false;
  M.cancelMapRoute=()=>{routeDismissed=true;routeIntent++;};
  const originalRouteClick=e('route').onclick;
  e('route').onclick=async()=>{routeDismissed=false;routeIntent++;return originalRouteClick();};
  const originalCalculate=M.planRoute;
  M.planRoute=async(...args)=>{routeDismissed=false;routeIntent++;return originalCalculate(...args);};
  const originalRequest=requestRoute;
  requestRoute=async(...args)=>{
    const intent=routeIntent;if(routeDismissed)throw Error('Routekeuze gesloten.');
    const response=await originalRequest(...args);
    if(routeDismissed||intent!==routeIntent)throw Error('Routekeuze gesloten.');return response;
  };
  const panels={places:pp,search:suggest,route:preview};
  function closePanels(keep){
    if(changing)return;changing=true;
    try{
      for(const [name,panel] of Object.entries(panels))if(name!==keep)panel.hidden=true;
      openSheet(false);document.body.classList.remove('places-open');if(keep!=='search')document.body.classList.remove('searching');
      if(keep!=='route')document.body.classList.remove('route-preview','preview-open');
      if(keep!=='search'){clearTimeout(searchTimer);searchAbort?.abort();searchSeq++;}
    }finally{changing=false;}
  }
  M.closeMapPanels=closePanels;
  const returnToMap=()=>{
    if(!document.body.classList.contains('navview'))M.cancelMapRoute();
    closePanels();document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    document.body.classList.remove('journey-collapsed');e('routeLoading').hidden=true;
    resetRouteLoading();pendingSave=null;search.placeholder='Zoek een adres of plaats';
    map.invalidateSize();
  };
  M.returnToMap=returnToMap;
  const closeButton=(panel,label)=>{
    if(panel.querySelector('.map-panel-close'))return;
    const button=document.createElement('button');button.type='button';button.className='map-panel-close';button.innerHTML=uiIcon('close',19);button.setAttribute('aria-label',label);button.title=label;button.onclick=returnToMap;panel.prepend(button);
  };
  const placesObserver=new MutationObserver(()=>{
    if(pp.hidden)return;closePanels('places');closeButton(pp,'Opgeslagen plaatsen sluiten');
  });placesObserver.observe(pp,{attributes:true,attributeFilter:['hidden'],childList:true});
  const originalPlaces=renderPlaces;renderPlaces=function(){closePanels('places');originalPlaces();closeButton(pp,'Opgeslagen plaatsen sluiten');};
  for(const id of ['homeplace','workplace']){
    const original=e(id).onclick;e(id).onclick=()=>{closePanels('places');original();if(!pp.hidden)closeButton(pp,'Adresvenster sluiten');};
  }
  const originalGo=gotoPlace;gotoPlace=function(...args){closePanels();const result=originalGo(...args);openSheet(false);return result;};
  const originalDraw=drawChoices;drawChoices=function(){if(routeDismissed)return;closePanels('route');originalDraw();const close=preview.querySelector('.route-close');if(close)close.onclick=returnToMap;};
  const originalSuggestions=showSuggestions;showSuggestions=function(items){closePanels('search');originalSuggestions(items);closeButton(suggest,'Zoekresultaten sluiten');};
  const originalMessage=message;message=function(text){if(routeDismissed&&text.startsWith('Route niet berekend:'))return;closePanels('search');originalMessage(text);closeButton(suggest,'Bericht sluiten');};
  const originalOpen=M.open;M.open=async function(...args){if(!document.body.classList.contains('navview'))M.cancelMapRoute();closePanels();return originalOpen(...args);};
  const originalNav=navView;navView=function(on){closePanels();return originalNav(on);};
  for(const button of document.querySelectorAll('[data-shell="map"]'))button.onclick=returnToMap;
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){if(document.querySelector('dialog[open]'))return;returnToMap();}});
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest('dialog,#placepanel,#suggestions,#routepreview,#sheet,#appmenu,#quickplaces,#allPlaces'))return;
    if(document.body.classList.contains('preview-open')&&event.target.closest('#map,#map3d'))return;
    if(event.target.closest('#map,.maplibregl-canvas-container'))closePanels();
  },{capture:true});
  // Loading, error and close states may never leave a transparent hit target.
  const exit=document.createElement('button');exit.id='clearMapPanels';exit.type='button';exit.innerHTML=uiIcon('close',19)+'<span>Sluit vensters</span>';exit.onclick=returnToMap;exit.hidden=true;document.body.append(exit);
  const updateExit=()=>{exit.hidden=document.body.classList.contains('navview')||document.querySelector('dialog[open]')||Object.values(panels).every(panel=>panel.hidden);};
  for(const panel of Object.values(panels))new MutationObserver(updateExit).observe(panel,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(updateExit).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('muldernav:workspace',updateExit);
  document.querySelectorAll('dialog').forEach(dialog=>{dialog.addEventListener('close',updateExit);dialog.addEventListener('cancel',updateExit);});
  closePanels();
})();
