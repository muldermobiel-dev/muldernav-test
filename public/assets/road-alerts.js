/* Shared road reports and the real NDW traffic feed, directly on both map views. */
(() => {
  'use strict';
  const M=window.MulderMobility;
  const labels={hazard:'Gevaar op de weg',accident:'Ongeval',traffic:'File',roadworks:'Werkzaamheden',closure:'Weg afgesloten',camera:'Mobiele controle'};
  const symbols={hazard:'!',accident:'×',traffic:'≋',roadworks:'↟',closure:'⊘',camera:'◎'};
  const colors={hazard:'#f6ae45',accident:'#f26465',traffic:'#ee5966',roadworks:'#eea23c',closure:'#d774e7',camera:'#80baff'};
  let community=[],official=[],trafficState={stale:true,publishedAt:null},busy=false,refreshAgain=false,lastRefresh=0,paintTimer=null,glMarkers=[],lastFix=gps?Date.now():0,accuracy=null;
  const group=L.layerGroup().addTo(map);if(!map.getPane('road-events'))map.createPane('road-events').style.zIndex=440;
  const reportButton=document.createElement('button');reportButton.id='quickRoadReport';reportButton.type='button';reportButton.innerHTML='<span>!</span><strong>Meld</strong>';reportButton.setAttribute('aria-label','Snel een melding op de weg doorgeven');document.body.append(reportButton);
  const statusButton=document.createElement('button');statusButton.id='trafficSource';statusButton.type='button';statusButton.textContent='Verkeer ophalen…';statusButton.setAttribute('aria-label','Verkeersinformatie bekijken');statusButton.onclick=()=>M.open('traffic');document.body.append(statusButton);
  const dialog=document.createElement('dialog');dialog.id='quickReportDialog';document.body.append(dialog);
  const toast=text=>M.dialog.open?M.notice(text):navNotice(text);
  function bounds(){const b=three&&glmap?glmap.getBounds():map.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];}
  function visible(coords,b){return coords[0]>=b[0]&&coords[0]<=b[2]&&coords[1]>=b[1]&&coords[1]<=b[3];}
  function popup(item){
    const root=document.createElement('div');root.className='road-popup';M.node('strong','',labels[item.type]||item.title||'Melding',root);
    if(item.note)M.node('p','',item.note,root);
    if(item.queueMeters)M.node('p','',(item.queueMeters/1000).toLocaleString('nl-NL',{maximumFractionDigits:1})+' km file'+(item.delaySeconds?' · circa '+Math.round(item.delaySeconds/60)+' min vertraging':''),root);
    M.node('small','',item.source==='NDW'?'NDW · bijgewerkt '+M.time(item.updatedAt):'Gebruikersmelding · '+M.time(item.createdAt)+' · '+item.confirmed+' bevestiging(en)',root);
    if(item.source!=='NDW'){
      const actions=M.actions(root);
      if(item.mine)M.button('Melding weghalen',async()=>{await M.request('report-delete',{id:item.id});community=community.filter(r=>r.id!==item.id);paint();toast('Melding verwijderd.');},actions);
      else M.button('Ook gezien',async()=>{try{await M.request('report-confirm',{id:item.id});toast('Melding bevestigd.');await refresh(true);}catch(error){toast(error.message);}},actions);
    }
    return root;
  }
  function markerElement(item){const element=document.createElement('button');element.type='button';element.className='road-event-marker '+item.type+(item.source==='NDW'?' official':' community');element.style.setProperty('--event-color',colors[item.type]||colors.hazard);element.textContent=symbols[item.type]||'!';element.setAttribute('aria-label',(labels[item.type]||'Melding')+' · '+(item.source==='NDW'?'NDW':'gebruiker'));return element;}
  function paint(){
    const box=bounds(),zoom=three&&glmap?glmap.getZoom():map.getZoom(),showCommunity=readStore('showCommunityReports')!==false,showTraffic=readStore('showNDWTraffic')!==false,showWorks=readStore('showRoadworks')===true;
    const choosing=!preview.hidden&&!document.body.classList.contains('navview'),routeQueues=new Set(availableRoutes.flatMap(route=>(route.traffic?.incidents||[]).map(item=>item.id)));
    const entries=[...(showCommunity?community.filter(r=>r.expires>Date.now()):[]),...(showTraffic?official.filter(r=>r.type==='closure'?zoom>=12:!['roadworks','hazard'].includes(r.type)||showWorks&&zoom>=10):[])];
    group.clearLayers();glMarkers.forEach(marker=>marker.remove());glMarkers=[];
    const lineFeatures=[];let points=0;
    for(const item of entries){
      if(choosing&&item.source==='NDW'&&item.type==='traffic'&&!routeQueues.has(item.id))continue;
      const shape=item.geometry||{type:'Point',coordinates:item.coords},coords=item.coords;
      if(shape.type==='LineString'){
        const color=colors[item.type]||colors.hazard;L.polyline(shape.coordinates.map(p=>[p[1],p[0]]),{color,weight:item.type==='traffic'?11:6,opacity:trafficState.stale ? .4 : .72,pane:'road-events'}).bindPopup(()=>popup(item)).addTo(group);
        lineFeatures.push({type:'Feature',properties:{color},geometry:shape});
      }
      if(!visible(coords,box)||points>=90)continue;points++;
      const element=markerElement(item),html=element.outerHTML;
      const marker=L.marker([coords[1],coords[0]],{icon:L.divIcon({className:'road-marker-host',html,iconSize:[34,34],iconAnchor:[17,17]}),title:(labels[item.type]||item.title)}).bindPopup(()=>popup(item)).addTo(group);
      if(three&&glmap&&glmap.isStyleLoaded()){
        const marker3d=new maplibregl.Marker({element}).setLngLat(coords).setPopup(new maplibregl.Popup({offset:22}).setDOMContent(popup(item))).addTo(glmap);glMarkers.push(marker3d);
      }
    }
    if(three&&glmap&&glmap.isStyleLoaded()){
      const data={type:'FeatureCollection',features:lineFeatures},source=glmap.getSource('road-event-lines');
      if(source)source.setData(data);else{glmap.addSource('road-event-lines',{type:'geojson',data});glmap.addLayer({id:'road-event-lines',type:'line',source:'road-event-lines',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['interpolate',['linear'],['zoom'],6,4,14,12],'line-opacity':.7}},glmap.getLayer('navroute')?'navroute':undefined);}
    }
    statusButton.classList.toggle('stale',!!trafficState.stale);statusButton.textContent=trafficState.publishedAt?'NDW '+M.time(trafficState.publishedAt)+(trafficState.stale?' · verouderd':' · actueel'):'NDW tijdelijk niet bereikbaar';
  }
  function schedulePaint(){clearTimeout(paintTimer);paintTimer=setTimeout(paint,250);}
  async function refresh(force=false){
    if(document.hidden)return;if(busy){refreshAgain ||= force;return;}if(!force&&Date.now()-lastRefresh<15000)return;
    busy=true;lastRefresh=Date.now();const center=document.body.classList.contains('navview')&&gps?gps:(three&&glmap?[glmap.getCenter().lng,glmap.getCenter().lat]:[map.getCenter().lng,map.getCenter().lat]),box=bounds();
    try{
      const results=await Promise.allSettled([M.request('reports?lon='+center[0]+'&lat='+center[1]),fetch('/api/traffic?bbox='+box.join(','),{signal:AbortSignal.timeout(18000)}).then(async response=>{if(!response.ok)throw Error('Verkeersbron niet bereikbaar.');return response.json();})]);
      if(results[0].status==='fulfilled')community=results[0].value;
      if(results[1].status==='fulfilled'){trafficState=results[1].value;official=trafficState.items||[];}else trafficState={...trafficState,stale:true};
      paint();
    }finally{busy=false;if(refreshAgain){refreshAgain=false;setTimeout(()=>refresh(true),500);}}
  }
  M.refreshRoadReports=()=>refresh(true);
  reportButton.onclick=()=>{
    M.closeMapPanels?.();dialog.replaceChildren();const header=M.node('div','road-report-header',undefined,dialog);M.node('h2','','Wat wil je melden?',header);M.button('Sluiten',()=>dialog.close(),header,'road-report-close');M.node('p','mw-fine','Voor de passagier of wanneer je veilig stilstaat.',dialog);
    if(!identity){M.node('p','','Log in om een melding met andere weggebruikers te delen.',dialog);M.button('Inloggen',()=>{dialog.close();e('accountOpen').click();},dialog,'primary');dialog.showModal();return;}
    const grid=M.node('div','road-report-grid',undefined,dialog),feedback=M.node('p','mw-form-feedback','',dialog);feedback.setAttribute('role','status');let submitting=false;
    for(const [type,label] of Object.entries(labels)){
      const button=M.button('',async()=>{
        if(submitting)return;submitting=true;feedback.textContent='Melding doorgeven…';grid.querySelectorAll('button').forEach(button=>button.disabled=true);
        try{
          if(!gps||Date.now()-lastFix>90000){const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Geen recente GPS-positie. Controleer de locatietoegang.')),{enableHighAccuracy:true,maximumAge:5000,timeout:12000}));gps=[position.coords.longitude,position.coords.latitude];accuracy=position.coords.accuracy;lastFix=Date.now();reportLocation(position);}
          if(accuracy&&accuracy>250)throw Error('De GPS-positie is te onnauwkeurig om een melding te plaatsen.');
          const item=await M.request('report',{type,coords:gps,note:''});community.push(item);dialog.close();paint();toast(label+' gedeeld op de kaart.');refresh(true);
        }catch(error){feedback.textContent=error.message;}finally{submitting=false;grid.querySelectorAll('button').forEach(button=>button.disabled=false);}
      },grid,'road-report-choice '+type);button.innerHTML='<span>'+symbols[type]+'</span><strong>'+label+'</strong>';
    }
    dialog.showModal();
  };
  M.renderers.traffic=async()=>{
    M.title('Verkeer op je kaart.','Actuele Nederlandse verkeersmeldingen van NDW en meldingen van gebruikers.');
    const preferences=M.card(M.content,'Zichtbaar op de kaart');
    for(const [key,label,initial] of [['autoTrafficRouting','Route aanpassen bij minstens 2 minuten en 8% tijdwinst',true],['showNDWTraffic','Files en incidenten van NDW',true],['showCommunityReports','Meldingen van gebruikers',true],['showRoadworks','Ook werkzaamheden en overige gevaren bij inzoomen',false]]){const wrapper=M.node('label','mw-check',undefined,preferences),input=M.node('input','',undefined,wrapper);input.type='checkbox';input.checked=readStore(key)??initial;wrapper.append(document.createTextNode(label));input.onchange=()=>{writeStore(key,input.checked);paint();if(key==='autoTrafficRouting')M.checkRouteTraffic?.();};}
    M.node('p','mw-fine',trafficState.publishedAt?'Bron: NDW · publicatie '+M.date(trafficState.publishedAt)+' '+M.time(trafficState.publishedAt)+(trafficState.stale?' · oudere gegevens, geen actuele verkeersstatus.':'. Gemelde filevertragingen worden bij routeberekening meegewogen. Niet alle vertraging is in deze feed beschikbaar.'):'De NDW-bron is tijdelijk niet bereikbaar. Gebruikersmeldingen blijven beschikbaar.',preferences);
    M.button('Vernieuw verkeersinformatie',async()=>{await refresh(true);await M.open('traffic');},preferences);const list=M.card(M.content,'In dit kaartgebied');
    for(const item of [...community.filter(r=>r.expires>Date.now()),...official.filter(r=>['traffic','accident'].includes(r.type))].slice(0,40)){const card=M.node('article','mw-report',undefined,list);M.node('h3','',labels[item.type]||item.title,card);M.node('p','mw-muted',item.note||(item.source==='NDW'?'NDW-verkeersmelding':'Gebruikersmelding'),card);M.button('Toon op kaart',()=>{M.close();M.focusPlace({name:labels[item.type],coords:item.coords});},card);}
    if(!list.querySelector('article'))M.node('p','mw-muted','Geen actieve meldingen in dit kaartgebied.',list);
  };
  const oldDraw=drawChoices;drawChoices=function(){oldDraw();const route=availableRoutes[selectedRoute];if(!route)return;const info=document.createElement('p');info.className='route-traffic-summary';info.textContent=route.traffic?.available?(route.traffic.delaySeconds?'NDW · circa '+Math.round(route.traffic.delaySeconds/60)+' min gemelde vertraging meegerekend.':'NDW · geen filevertraging gemeld op deze route.'):'Actuele filevertraging tijdelijk niet beschikbaar.';const footer=preview.querySelector('.route-actions');if(footer)footer.before(info);const note=preview.querySelector('.route-footnote');if(note)note.textContent='NDW-verkeersmeldingen · aankomsttijd blijft een schatting';};
  const oldSync=sync3d;sync3d=function(...args){const result=oldSync(...args);schedulePaint();return result;};
  new MutationObserver(schedulePaint).observe(preview,{attributes:true,attributeFilter:['hidden']});
  map.on('moveend',()=>{if(document.body.classList.contains('navview'))return;schedulePaint();refresh();});document.addEventListener('muldernav:location',event=>{lastFix=Date.now();accuracy=event.detail?.accuracy??accuracy;refresh();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true);});setInterval(()=>refresh(),15000);
  refresh(true);
})();
