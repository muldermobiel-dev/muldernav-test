/* MulderNav Signature. The shell uses the existing navigation, account and storage APIs. */
const signatureIcons = {
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  home:'<path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/>',
  work:'<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V4h8v3M3 13h18"/>',
  star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  car:'<path d="m5 9 2-5h10l2 5M3 11l2-2h14l2 2v7H3zM5 18v3m14-3v3M6 13h2m8 0h2M4 9H2m20 0h-2"/>',
  truck:'<path d="M2 5h13v13H2zM15 10h4l3 4v4h-7"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>',
  foot:'<circle cx="13" cy="4" r="2"/><path d="m7 21 4-7-2-4 3-3 4 4h4M11 14l5 3v4M9 10l-4 3"/>',
  bike:'<circle cx="5" cy="16" r="4"/><circle cx="19" cy="16" r="4"/><path d="m5 16 5-9 5 9H5m10 0 3-12h-4M7 7h5"/>',
  boat:'<path d="m3 15 9-4 9 4-3 5H6zM6 13V7h12v6M10 7V3h4v4M2 22q3-2 5 0 3-2 5 0 3-2 5 0 3-2 5 0"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  vision:'<path d="M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 12q5-7 10 0-5 7-10 0Z"/><circle cx="12" cy="12" r="1.5"/>',
  mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/>',
  locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  layers:'<path d="m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  volume:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3zM17 9l5 6m0-6-5 6"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon:'<path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18h1a3 3 0 0 0 0-6h-1a2 2 0 0 1 0-4h5a4 4 0 0 0 0-8Z"/><path d="M7 8h.01M6 13h.01M9 17h.01M12 7h.01"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'
};
function uiIcon(name, size=22) {
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(signatureIcons[name]||signatureIcons.map)+'</svg>';
}
function setIcon(id,name,label){const n=e(id);if(!n)return;n.innerHTML=uiIcon(name);n.setAttribute('aria-label',label);n.title=label;}
const shell=document.createElement('div');
shell.id='signatureShell';
shell.innerHTML=`
  <aside id="desktopRail" aria-label="Hoofdnavigatie">
    <img class="rail-brand" src="/assets/brand.svg" alt="MulderNav">
    <div class="rail-links">
      <button class="rail-item active" data-shell="map" aria-label="Kaart" title="Kaart">${uiIcon('map')}</button>
      <button class="rail-item" data-shell="trips" aria-label="Mijn ritten" title="Mijn ritten">${uiIcon('clock')}</button>
      <button class="rail-item" data-shell="vision" aria-label="Vision Pro" title="Vision Pro">${uiIcon('vision')}</button>
      <button class="rail-item" data-shell="shop" aria-label="Personaliseer" title="Personaliseer">${uiIcon('palette')}</button>
    </div>
    <div class="rail-footer"><button class="rail-item" data-shell="settings" aria-label="Instellingen" title="Instellingen">${uiIcon('settings')}</button><button class="rail-item" data-shell="menu" aria-label="Alle functies" title="Alle functies">${uiIcon('grid')}</button></div>
  </aside>
  <header id="masthead">
    <div class="wordmark"><img src="/assets/brand.svg" alt=""><span>Mulder<span>Nav</span><small>JOUW WERELD. ONDERWEG.</small></span></div>
    <div class="masthead-right"><span class="edition">SIGNATURE <span>0.80</span></span><button id="identityShortcut" aria-label="Mijn account">${uiIcon('user')}</button></div>
  </header>
  <main id="journeyhub" aria-label="Plan jouw rit">
    <div class="journey-heading"><div class="eyebrow" id="journeyGreeting">GOED DAT JE ER BENT</div><h1>De wereld ligt <br>voor je<span>.</span></h1><p>Waar brengt vandaag je naartoe?</p></div>
    <div id="searchArea"></div>
    <div id="quickArea"></div>
    <div class="recent-heading"><h2>Jouw bestemmingen</h2><button id="allPlaces">Bekijk alles</button></div>
    <div id="recentJourneys"></div>
    <div id="vehicleArea"></div>
    <div class="journey-footer"><span class="tiny-logo">M</span><span>Elke weg. Op jouw manier.</span><span class="footer-line"></span></div>
  </main>
  <div id="mapTools" role="group" aria-label="Kaartbediening"><div id="viewTools"></div><div class="zoom-tools"><button id="zoomIn" aria-label="Inzoomen">${uiIcon('plus')}</button><button id="zoomOut" aria-label="Uitzoomen">${uiIcon('minus')}</button></div><button id="mapLocate" class="locate-tool" aria-label="Mijn locatie">${uiIcon('locate')}</button></div>
  <div id="locationPill" role="status">${uiIcon('locate',16)}<span id="locationLabel">Locatie zoeken…</span></div>
  <nav id="mobileNav" aria-label="Hoofdnavigatie"><button class="active" data-shell="map">${uiIcon('map')}<span>Kaart</span></button><button data-shell="trips">${uiIcon('clock')}<span>Mijn ritten</span></button><button data-shell="vision">${uiIcon('vision')}<span>Vision</span></button><button data-shell="menu">${uiIcon('grid')}<span>Meer</span></button></nav>
  <button id="reopenJourney" hidden>${uiIcon('search')}<span>Bestemming zoeken</span></button>
  <div id="routeLoading" role="status" hidden><span class="route-spinner"></span><div><strong>Jouw route wordt berekend</strong><small>Een mooi vertrek begint met de juiste weg.</small></div></div>
`;
document.body.append(shell);
e('searchArea').append(e('appmenu'));
e('quickArea').append(e('quickplaces'));
e('vehicleArea').append(e('navprofilequick'));
e('viewTools').append(e('toggle3d'),e('aerialToggle'));
e('appmenu').prepend(Object.assign(document.createElement('span'),{className:'search-symbol',innerHTML:uiIcon('search')}));
e('appmenu').append(e('micsearch'));
setIcon('micsearch','mic','Zoeken met je stem');
setIcon('openplan','menu','Menu openen');
setIcon('quickgps','locate','Mijn locatie');
setIcon('closesheet','close','Menu sluiten');
setIcon('hudexit','close','Navigatie stoppen');
setIcon('recenter','locate','Kaart centreren');
setIcon('visionQuick','vision','Vision Pro openen');
e('searchopen').placeholder='Zoek een adres of plaats';
e('searchopen').setAttribute('enterkeyhint','search');
e('searchopen').setAttribute('role','combobox');
e('searchopen').setAttribute('aria-controls','suggestions');
e('searchopen').setAttribute('aria-autocomplete','list');
e('suggestions').setAttribute('role','listbox');
e('suggestions').setAttribute('aria-label','Gevonden bestemmingen');
const inputActions=e('micsearch');
const menuIcons={visionOpen:'vision',accountOpen:'user',allModules:'grid',plannerOpen:'work',shopopen:'palette',menustudio:'mic',menuplan:'map',menusettings:'settings',menutrips:'clock',menubusiness:'truck',menuprofile:'user'};
for(const [id,icon] of Object.entries(menuIcons)){const b=e(id).querySelector('b');if(b)b.innerHTML=uiIcon(icon);e(id).querySelector('i')?.remove();}
const time=new Date().getHours();
e('journeyGreeting').textContent=time<6?'DE WERELD SLAAPT. JIJ GAAT.':time<12?'GOEDEMORGEN. TIJD VOOR EEN NIEUWE RIT.':time<18?'GOEDEMIDDAG. WAAR GAAN WE HEEN?':'GOEDENAVOND. ER LIGT NOG VAN ALLES VOOR JE.';
e('identityShortcut').onclick=()=>e('accountOpen').click();
e('plannerVehicle').onclick=()=>e('navprofilequick').click();
e('allPlaces').onclick=()=>{e('savedplaces').click();document.body.classList.add('places-open')};
e('mapLocate').onclick=()=>e('quickgps').click();
e('zoomIn').onclick=()=>three&&glmap?glmap.zoomIn():map.zoomIn();
e('zoomOut').onclick=()=>three&&glmap?glmap.zoomOut():map.zoomOut();
for(const btn of shell.querySelectorAll('[data-shell]'))btn.onclick=()=>{
  const action=btn.dataset.shell;
  if(action==='map'){document.querySelectorAll('dialog[open]').forEach(d=>d.close());openSheet(false);preview.hidden=true;pp.hidden=true;suggest.hidden=true;document.body.classList.remove('journey-collapsed');}
  if(action==='trips')e('menutrips').click();
  if(action==='vision')e('visionOpen').click();
  if(action==='settings')e('menusettings').click();
  if(action==='shop')e('shopopen').click();
  if(action==='menu')openSheet(!sheet.classList.contains('open'));
};
function updateRecentJourneys(){
  const root=e('recentJourneys');root.replaceChildren();
  const recent=readStore('recent')||[];
  if(!recent.length){const empty=document.createElement('div');empty.className='empty-recent';empty.innerHTML=uiIcon('pin')+'<div><strong>Er ligt een wereld voor je open</strong><small>Je recente bestemmingen verschijnen hier.</small></div>';root.append(empty);return;}
  for(const p of recent.slice(0,3)){const b=document.createElement('button');b.className='recent-place';const icon=document.createElement('span');icon.className='place-icon';icon.innerHTML=uiIcon('clock',19);const text=document.createElement('span');const title=document.createElement('strong'),sub=document.createElement('small');const parts=p.label.split(',');title.textContent=parts[0];sub.textContent=parts.slice(1).join(',').trim()||'Recente bestemming';text.append(title,sub);b.append(icon,text);b.onclick=()=>gotoPlace(p);root.append(b);}
}
function updateQuickPlaces(){for(const [id,key,name,icon] of [['homeplace','home','Thuis','home'],['workplace','work','Werk','work'],['savedplaces','favorites','Favorieten','star']]){const p=readStore(key),b=e(id);b.replaceChildren();const i=document.createElement('span');i.className='quick-place-icon';i.innerHTML=uiIcon(icon);const label=document.createElement('strong');label.textContent=name;const small=document.createElement('small');small.textContent=key==='favorites'?(p?.length?String(p.length)+' bewaard':'Jouw plekken'):p?'Opgeslagen':'Adres toevoegen';b.append(i,label,small);}}
updateProfileLabel=function(){const type=selectedNavType(),button=e('navprofilequick'),label=(navProfiles.find(p=>p[0]===type)||navProfiles[0])[1];button.replaceChildren();const icon=document.createElement('span');icon.className='profile-icon';icon.innerHTML=uiIcon(['car','foot','bike'].includes(type)?type:['boat','inland'].includes(type)?'boat':'truck');const text=document.createElement('span');const strong=document.createElement('strong');strong.textContent=label;const small=document.createElement('small');small.textContent='Jouw navigatieprofiel';text.append(strong,small);const tag=document.createElement('span');tag.className='profile-edit';tag.textContent='Wijzig';button.append(icon,text,tag);};
const originalWriteStore=writeStore;
// Existing code calls this binding when changing places or the vehicle profile.
writeStore=function(k,v){const ok=originalWriteStore(k,v);if(['recent','home','work','favorites'].includes(k)){updateRecentJourneys();updateQuickPlaces()}return ok;};
updateQuickPlaces();updateRecentJourneys();updateProfileLabel();
const statusText=e('status');
const initialRouteClick=e('route').onclick;
let routeLoadingRun=0;
function resetRouteLoading(){routeLoadingRun++;routeCalculationSerial++;e('routeLoading').hidden=true;e('route').disabled=false;document.body.classList.remove('route-loading');}
e('route').onclick=async()=>{
  const run=++routeLoadingRun;e('searchopen').blur();document.body.classList.remove('searching');
  e('routeLoading').hidden=false;document.body.classList.add('route-loading');
  try{await initialRouteClick();}finally{if(run===routeLoadingRun){e('routeLoading').hidden=true;document.body.classList.remove('route-loading');}}
};
const cancelLoading=document.createElement('button');cancelLoading.type='button';cancelLoading.id='cancelRouteLoading';cancelLoading.textContent='Annuleren';cancelLoading.onclick=()=>window.MulderMobility?.returnToMap();e('routeLoading').append(cancelLoading);
const originalMessage=message;
message=function(t){originalMessage(t);suggest.classList.add('message-panel');};
const originalSuggestions=showSuggestions;
showSuggestions=function(items){originalSuggestions(items);suggest.classList.remove('message-panel');[...suggest.children].forEach((b,i)=>{b.className='search-result';b.setAttribute('role','option');const text=document.createElement('span');const title=document.createElement('strong'),sub=document.createElement('small');const parts=items[i].label.split(',');title.textContent=parts[0];sub.textContent=parts.slice(1).join(',').trim();text.append(title,sub);const marker=document.createElement('span');marker.className='place-icon';marker.innerHTML=uiIcon('pin',20);b.replaceChildren(marker,text);});};
function focusJourney(){document.body.classList.remove('journey-collapsed');requestAnimationFrame(()=>e('searchopen').focus());}
e('reopenJourney').onclick=()=>{preview.hidden=true;focusJourney();};
e('searchopen').addEventListener('focus',()=>{document.body.classList.add('searching');preview.hidden=true;});
e('searchopen').addEventListener('blur',()=>setTimeout(()=>document.body.classList.remove('searching'),180));
function fitPlannedRoute(){window.MulderRouteMap?.fit();}
function selectPlannedRoute(index){
  if(document.body.classList.contains('navview')||!availableRoutes[index])return;
  selectedRoute=index;activeRoute=availableRoutes[index];routeSteps=activeRoute.legs.flatMap(l=>l.steps);stepIndex=0;lastSpoken=-1;
  if(line)line.remove();line=L.geoJSON(activeRoute.geometry,{style:{color:'#409fff',weight:7}}).addTo(map);
  drawChoices();
}
drawChoices=function(){
  preview.replaceChildren();preview.hidden=false;preview.classList.add('route-choice-panel');preview.setAttribute('role','region');preview.setAttribute('aria-label','Routes vergelijken');document.body.classList.add('route-preview');
  const r=availableRoutes[selectedRoute];if(!r){preview.hidden=true;return;}
  const head=document.createElement('div');head.className='route-heading';
  const copy=document.createElement('div');copy.className='route-destination';
  const dest=document.createElement('h2');dest.textContent=e('to').value.split(',')[0]||'Jouw bestemming';
  const address=document.createElement('p');address.className='route-address';address.textContent=e('to').value;address.title=e('to').value;
  copy.append(dest,address);
  const close=document.createElement('button');close.type='button';close.className='icon-button route-close';close.innerHTML=uiIcon('close');close.setAttribute('aria-label','Routevoorbeeld sluiten');close.onclick=()=>{preview.hidden=true;document.body.classList.remove('route-preview');};
  head.append(copy,close);preview.append(head);
  const vehicle=document.createElement('p');vehicle.className='route-profile-summary';vehicle.textContent=window.MulderMobility?.routeProfileText?.()||'';preview.append(vehicle);
  const choices=document.createElement('div');choices.className='route-choices';choices.setAttribute('role','group');choices.setAttribute('aria-label','Beschikbare routes');choices.dataset.count=String(availableRoutes.length);
  for(const item of MulderRouteOverview.describe(availableRoutes)){
    const button=document.createElement('button');button.type='button';button.className='route-option'+(item.index===selectedRoute?' selected':'');button.style.setProperty('--route-color',item.color);button.dataset.routeIndex=String(item.index);button.setAttribute('aria-pressed',String(item.index===selectedRoute));
    const title=document.createElement('span');title.className='route-option-label';
    const dot=document.createElement('span');dot.className='route-color-dot';dot.textContent=String(item.index+1);
    const name=document.createElement('strong');name.textContent=item.delayMinutes?item.delayMinutes+' min file':item.fastest?'Snelste':item.title;if(item.delayMinutes)name.title='Deze filevertraging is al in de reistijd meegerekend.';title.append(dot,name);
    const time=document.createElement('strong');time.className='route-option-time';time.textContent=item.time;
    const meta=document.createElement('span');meta.className='route-option-meta';meta.textContent=item.distance+(item.extraMinutes?' · +'+item.extraMinutes+' min':'');
    const via=document.createElement('span');via.className='route-option-via';via.textContent=item.roads;via.title=item.roads;
    button.append(title,time,meta,via);
    button.onclick=()=>selectPlannedRoute(item.index);choices.append(button);
  }
  preview.append(choices);
  if(r.routePolicy?.restrictions?.length){const note=document.createElement('p');note.className='route-restriction-summary';note.textContent=r.routePolicy.restrictions.map(rule=>rule.name+' uitgesloten').join(' · ');preview.append(note);}
  const actions=document.createElement('div');actions.className='route-actions';
  const save=document.createElement('button');save.type='button';save.className='save-destination';save.innerHTML=uiIcon('star');save.setAttribute('aria-label','Bestemming bewaren');save.onclick=()=>{const p=chosen||{label:e('to').value,coords:r.geometry.coordinates.at(-1)};writeStore('favorites',[p,...(readStore('favorites')||[]).filter(x=>x.label!==p.label)].slice(0,50));save.innerHTML=uiIcon('check');save.setAttribute('aria-label','Bestemming bewaard');};
  const start=document.createElement('button');start.type='button';start.className='startnav';
  const label=document.createElement('strong');label.textContent='Start mijn rit';const eta=document.createElement('small');eta.textContent='Aankomst '+new Date(Date.now()+r.duration*1000).toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'});start.append(label,eta);
  start.onclick=()=>{if(!gps){e('gps').click();navNotice('Geef toegang tot je locatie om te navigeren.');return;}preview.hidden=true;document.body.classList.remove('route-preview');if(watch===null)e('follow').click();navView(true);if(!three)e('toggle3d').click();};
  actions.append(save,start);preview.append(actions);
  sync3d();window.MulderRouteMap?.refresh();requestAnimationFrame(fitPlannedRoute);
};
const distanceLabel=document.createElement('div');distanceLabel.id='hudDistance';e('hudtext').before(distanceLabel);
syncHUD=function(){const raw=e('maneuver').textContent||'GPS volgen';const split=raw.indexOf(' · ');const distance=split>0?raw.slice(0,split):'';e('hudDistance').textContent=/^[0-9]/.test(distance)?distance:'';const instruction=e('hudDistance').textContent?raw.slice(split+3):raw;e('hudtext').textContent=instruction.replace(/^[←→↑↖↗] /,'');e('hudremaining').textContent=e('remaining').textContent;e('hudspeed').textContent=e('speed').textContent;const lower=instruction.toLowerCase();e('hudturn').textContent=lower.includes('links')?'↰':lower.includes('rechts')?'↱':lower.includes('rotonde')?'⟳':lower.includes('bestemming')?'⚑':'↑';};
new MutationObserver(syncHUD).observe(panel,{subtree:true,childList:true,characterData:true});
function paintShellControls(){setIcon('hudvoice',voice?'volume':'mute',voice?'Spraak uitschakelen':'Spraak inschakelen');setIcon('night',document.body.classList.contains('nightmap')?'sun':'moon','Dag- en nachtmodus wisselen');setIcon('aerialToggle','layers',aerialMode?'Kaart tonen':'Luchtfoto tonen');e('aerialToggle').setAttribute('aria-pressed',String(aerialMode));}
e('hudvoice').addEventListener('click',paintShellControls);e('night').addEventListener('click',paintShellControls);e('aerialToggle').addEventListener('click',paintShellControls);
let lastNavigationState=null;
new MutationObserver(()=>{const navigating=document.body.classList.contains('navview');if(lastNavigationState!==navigating){lastNavigationState=navigating;if(!navigating)document.body.classList.remove('route-preview');}paintShellControls();}).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(()=>{document.body.classList.toggle('preview-open',!preview.hidden);}).observe(preview,{attributes:true,attributeFilter:['hidden']});
new MutationObserver(()=>{e('searchopen').setAttribute('aria-expanded',String(!suggest.hidden));document.body.classList.toggle('suggestions-open',!suggest.hidden);}).observe(suggest,{attributes:true,attributeFilter:['hidden']});
document.addEventListener('muldernav:location',ev=>{const c=ev.detail;e('locationLabel').textContent='Locatie actief'+(Number.isFinite(c.accuracy)?' · ± '+Math.round(c.accuracy)+' m':'');e('locationPill').classList.add('location-ready');});
document.addEventListener('muldernav:location-error',ev=>{e('locationLabel').textContent=ev.detail===1?'Locatie toestaan':'Geen GPS-signaal';e('locationPill').classList.remove('location-ready');});
e('locationPill').onclick=()=>e('gps').click();
if(document.documentElement.dataset.gpsError)e('locationLabel').textContent=document.documentElement.dataset.gpsError==='1'?'Locatie toestaan':'Geen GPS-signaal';
else if(gps)e('locationLabel').textContent='Locatie actief';
document.addEventListener('muldernav:map-fallback',()=>{e('toggle3d').title='3D wordt niet ondersteund in deze browser. De 2D-kaart blijft beschikbaar.';});
window.addEventListener('offline',()=>{e('locationLabel').textContent='Geen internetverbinding';e('locationPill').classList.add('offline');});
window.addEventListener('online',()=>{e('locationPill').classList.remove('offline');e('locationLabel').textContent=gps?'Locatie actief':'Locatie zoeken…';});
function restyleSignatureMap(){
  if(!glmap||!glmap.isStyleLoaded()||aerialMode)return;
  const dark=document.body.classList.contains('nightmap');
  for(const layer of glmap.getStyle().layers){const id=layer.id,tag=(id+' '+(layer['source-layer']||'')).toLowerCase();if(/^nav|^pdok/.test(id))continue;try{
    if(layer.type==='background')glmap.setPaintProperty(id,'background-color',dark?'#14202a':'#e7ece8');
    if(layer.type==='fill'){const water=/water/.test(tag),park=/park|grass|wood|forest|garden/.test(tag),building=/building/.test(tag);glmap.setPaintProperty(id,'fill-color',dark?(water?'#0b1b27':park?'#1c3531':building?'#263b48':'#1c2b36'):(water?'#99becb':park?'#bfd4b7':building?'#cdd7d7':'#e4e9e4'));}
    if(layer.type==='fill-extrusion'){glmap.setPaintProperty(id,'fill-extrusion-color',dark?'#324958':'#bac9ca');glmap.setPaintProperty(id,'fill-extrusion-opacity',.88);}
    if(layer.type==='line'&&/road|street|motorway|highway|transport/.test(tag)&&!/rail|path|ferry|cycle|foot|pedestrian/.test(tag)){const casing=/case|casing|outline/.test(id);glmap.setPaintProperty(id,'line-color',dark?(casing?'#14232e':/motorway|trunk/.test(id)?'#8197a8':'#4e6575'):(casing?'#b2bec1':/motorway|trunk/.test(id)?'#f6f7f4':'#fffefb'));}
    if(layer.type==='symbol'&&layer.layout?.['text-field']){glmap.setPaintProperty(id,'text-color',dark?'#c4d3dc':'#485d67');glmap.setPaintProperty(id,'text-halo-color',dark?'#192934':'#f1f4f0');glmap.setPaintProperty(id,'text-halo-width',1.2);}
  }catch{}}
  if(glmap.getLayer('navroute'))glmap.setPaintProperty('navroute','line-color',(themes.find(t=>t[0]===readStore('theme'))||themes[0])[2]);
}
const signatureLight=refreshLight;
refreshLight=function(force){signatureLight(force);restyleSignatureMap();paintShellControls();};
function watchVectorMap(){if(glmap){glmap.on('load',restyleSignatureMap);glmap.on('styledata',()=>{if(!glmap.__signatureLoaded&&glmap.isStyleLoaded()){glmap.__signatureLoaded=true;restyleSignatureMap();}});if(glmap.isStyleLoaded())restyleSignatureMap();}else setTimeout(watchVectorMap,500);}
watchVectorMap();paintShellControls();
showProfile=function(){
  mb.replaceChildren();const intro=document.createElement('p');intro.className='profile-intro';intro.textContent='Op pad, op jouw manier. Kies hoe je reist.';mb.append(intro);
  const p=navigationProfile();let selected=p.type||'car';const cards=document.createElement('div');cards.className='profile-options';
  const fields=document.createElement('div');fields.className='vehicle-fields';
  const needsDimensions=t=>['truck','bus','van','camper','trailer'].includes(t);
  const setSelection=t=>{selected=t;cards.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.type===t);b.setAttribute('aria-pressed',String(b.dataset.type===t));});fields.hidden=!needsDimensions(t);};
  for(const [type,label] of navProfiles){const b=document.createElement('button');b.type='button';b.dataset.type=type;const i=document.createElement('span');i.innerHTML=uiIcon(['car','bike','foot'].includes(type)?type:['boat','inland'].includes(type)?'boat':'truck',25);const strong=document.createElement('strong');strong.textContent=label;const small=document.createElement('small');small.textContent=['car','bike','foot'].includes(type)?'Beschikbaar':['tractor','boat','inland'].includes(type)?'In ontwikkeling':'Beperkte test';b.append(i,strong,small);b.onclick=()=>setSelection(type);cards.append(b);}mb.append(cards);
  const dimensions={};for(const [key,label] of [['height','Hoogte (m)'],['width','Breedte (m)'],['length','Lengte (m)'],['mass','Gewicht (ton)'],['axle','Aslast (ton)']]){const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type='number';input.min='0.1';input.step='0.1';input.inputMode='decimal';input.value=p[key]||'';l.append(input);fields.append(l);dimensions[key]=input;}
  const adr=document.createElement('label');adr.className='adr-option';const check=document.createElement('input');check.type='checkbox';check.checked=!!p.adr;adr.append(check,document.createTextNode('ADR / gevaarlijke stoffen'));fields.append(adr);mb.append(fields);
  const note=document.createElement('p');note.className='profile-note';note.textContent='Speciale voertuigroutering is een beperkte test. Voor tractor en varen is nog geen routeprovider aangesloten.';mb.append(note);
  const save=document.createElement('button');save.className='primary profile-save';save.textContent='Gebruik dit profiel';save.onclick=()=>{if(document.body.classList.contains('navview')){note.textContent='Stop eerst de actieve navigatie om je profiel te wijzigen.';return;}writeStore('professional',{...p,type:selected,...Object.fromEntries(Object.entries(dimensions).map(([k,x])=>[k,x.value])),adr:check.checked});activeRoute=null;availableRoutes=[];preview.hidden=true;if(line){line.remove();line=null;}e('steps').replaceChildren();e('status').textContent='Profiel gewijzigd · kies een bestemming';sync3d();updateProfileLabel();mobility.close();};mb.append(save);setSelection(selected);
};
// Backdrop dismissal and Escape use the native dialog focus behaviour.
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',ev=>{if(ev.target!==dialog)return;const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)dialog.close();}));
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){openSheet(false);pp.hidden=true;suggest.hidden=true;}});
document.addEventListener('pointerdown',ev=>{if(!suggest.hidden&&!e('appmenu').contains(ev.target)&&!suggest.contains(ev.target))suggest.hidden=true;});
const shellNav=navView;
navView=function(on){shellNav(on);document.body.classList.remove('route-preview','journey-collapsed');paintShellControls();};
