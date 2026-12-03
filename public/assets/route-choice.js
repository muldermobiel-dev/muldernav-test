/* Compare complete routes above the actual preview sheet, in either map engine. */
(() => {
  'use strict';
  const O=MulderRouteOverview,body=document.body;
  const bar=document.createElement('div');bar.id='routeMapBar';bar.hidden=true;
  const heading=document.createElement('div'),title=document.createElement('strong'),hint=document.createElement('small');title.textContent='Kies je route';heading.append(title,hint);
  const overview=document.createElement('button');overview.type='button';overview.innerHTML=uiIcon('map',19)+'<span>Overzicht</span>';overview.setAttribute('aria-label','Alle routes volledig in beeld');bar.append(heading,overview);body.append(bar);
  const dismiss=document.createElement('button');dismiss.id='searchDismiss';dismiss.type='button';dismiss.innerHTML=uiIcon('close');dismiss.setAttribute('aria-label','Zoeken sluiten');dismiss.onclick=()=>{search.blur();window.MulderMobility?.returnToMap();};body.append(dismiss);
  suggest.addEventListener('pointerdown',event=>{if(event.target.closest('.search-result'))event.preventDefault();});
  const previousMessage=message;message=function(text){previousMessage(text);if(text.startsWith('Route niet berekend:'))body.classList.add('searching');};
  if(!map.getPane('route-choices'))map.createPane('route-choices').style.zIndex=450;
  const layer=L.layerGroup().addTo(map),vectorMarkers=[],leafletLabels=[],vectorLabels=[],boundMaps=new WeakSet(),vectorState=new WeakMap();
  let fitTimer,revision=0,renderedRoutes=null,renderedSelection=-1,renderedOpen=false;
  const open=()=>!preview.hidden&&availableRoutes.length>0&&!body.classList.contains('navview');
  const markers=()=>{vectorMarkers.splice(0).forEach(marker=>marker.remove());vectorLabels.length=0;};
  function choose(index,event){if(event?.originalEvent)L.DomEvent.stopPropagation(event.originalEvent);if(event?.stopPropagation)event.stopPropagation();selectPlannedRoute(index);}
  function routeButton(item){
    const button=document.createElement('button');button.type='button';button.className='route-map-label'+(item.index===selectedRoute?' selected':'');button.style.setProperty('--route-color',item.color);button.textContent=(item.index+1)+' · '+item.time;button.setAttribute('aria-label',item.title+', '+item.time+', '+item.roads+', kiezen op kaart');button.onclick=event=>choose(item.index,event);return button;
  }
  function endpoint(letter){const node=document.createElement('span');node.className='route-endpoint '+(letter==='B'?'destination':'');node.textContent=letter;node.setAttribute('aria-label',letter==='A'?'Vertrek':'Bestemming');return node;}
  function buildLeaflet(items,anchors){
    layer.clearLayers();leafletLabels.length=0;if(line)line.setStyle({opacity:0});
    const ordered=items.slice().sort((a,b)=>(a.index===selectedRoute)-(b.index===selectedRoute));
    for(const item of ordered){
      const selected=item.index===selectedRoute,coords=availableRoutes[item.index].geometry.coordinates.map(p=>[p[1],p[0]]);
      L.polyline(coords,{pane:'route-choices',color:'#081c2c',weight:selected?11:8,opacity:.95,interactive:false}).addTo(layer);
      L.polyline(coords,{pane:'route-choices',color:item.color,weight:selected?7:4,opacity:selected?1:.85,interactive:false}).addTo(layer);
      L.polyline(coords,{pane:'route-choices',color:item.color,weight:24,opacity:.01,bubblingMouseEvents:false}).on('click',event=>choose(item.index,event)).addTo(layer);
      if(anchors[item.index]){const marker=L.marker([anchors[item.index][1],anchors[item.index][0]],{keyboard:false,zIndexOffset:3000,icon:L.divIcon({className:'route-label-host',html:routeButton(item),iconSize:[116,34],iconAnchor:[58,17]})}).addTo(layer);leafletLabels.push({index:item.index,marker,candidates:[anchors[item.index],...O.candidates(availableRoutes[item.index])]});}
    }
    const coordinates=availableRoutes[selectedRoute]?.geometry.coordinates||[];
    for(const [letter,point] of [['A',coordinates[0]],['B',coordinates.at(-1)]])if(point)L.marker([point[1],point[0]],{keyboard:false,interactive:false,icon:L.divIcon({className:'route-endpoint-host',html:endpoint(letter),iconSize:[26,26],iconAnchor:[13,13]})}).addTo(layer);
  }
  function legacyVisibility(visible){
    if(!glmap?.isStyleLoaded())return;
    const state=vectorState.get(glmap)||{};
    if(!state.visibility)state.visibility=new Map();
    for(const id of ['navglow','navoutline','navroute'])if(glmap.getLayer(id)){
      if(!visible){if(!state.visibility.has(id))state.visibility.set(id,glmap.getLayoutProperty(id,'visibility')||'visible');glmap.setLayoutProperty(id,'visibility','none');}
      else if(state.visibility.has(id)){glmap.setLayoutProperty(id,'visibility',state.visibility.get(id));state.visibility.delete(id);}
    }
    vectorState.set(glmap,state);
  }
  function buildVector(){
    if(!glmap?.isStyleLoaded()||!open())return;
    if(!boundMaps.has(glmap)){
      boundMaps.add(glmap);
      glmap.on('style.load',()=>{if(open()){revision++;buildVector();scheduleFit();}});
      glmap.on('moveend',positionLabels);
      glmap.on('click','route-choice-hit',event=>{const index=Number(event.features?.[0]?.properties.index);if(open()&&Number.isInteger(index))choose(index);});
      glmap.on('mouseenter','route-choice-hit',()=>{if(open())glmap.getCanvas().style.cursor='pointer';});
      glmap.on('mouseleave','route-choice-hit',()=>{glmap.getCanvas().style.cursor='';});
      scheduleFit();
    }
    const state=vectorState.get(glmap)||{};
    if(state.revision===revision&&glmap.getSource('route-choices')){legacyVisibility(false);return;}
    const items=O.describe(availableRoutes),anchors=O.anchors(availableRoutes),ordered=items.slice().sort((a,b)=>(a.index===selectedRoute)-(b.index===selectedRoute));
    const data={type:'FeatureCollection',features:ordered.map(item=>({type:'Feature',properties:{index:item.index,color:item.color,selected:item.index===selectedRoute},geometry:availableRoutes[item.index].geometry}))};
    if(glmap.getSource('route-choices'))glmap.getSource('route-choices').setData(data);
    else {
      glmap.addSource('route-choices',{type:'geojson',data});
      glmap.addLayer({id:'route-choice-outline',type:'line',source:'route-choices',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#081c2c','line-width':['case',['get','selected'],11,8]}});
      glmap.addLayer({id:'route-choice-lines',type:'line',source:'route-choices',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['case',['get','selected'],7,4],'line-opacity':.95}});
      glmap.addLayer({id:'route-choice-hit',type:'line',source:'route-choices',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':24,'line-opacity':0}});
    }
    for(const id of ['route-choice-outline','route-choice-lines','route-choice-hit'])glmap.setLayoutProperty(id,'visibility','visible');
    markers();
    for(const item of items)if(anchors[item.index]){const marker=new maplibregl.Marker({element:routeButton(item),anchor:'center'}).setLngLat(anchors[item.index]).addTo(glmap);vectorMarkers.push(marker);vectorLabels.push({index:item.index,marker,candidates:[anchors[item.index],...O.candidates(availableRoutes[item.index])]});}
    const coords=availableRoutes[selectedRoute]?.geometry.coordinates||[];
    for(const [letter,point] of [['A',coords[0]],['B',coords.at(-1)]])if(point)vectorMarkers.push(new maplibregl.Marker({element:endpoint(letter),anchor:'center'}).setLngLat(point).addTo(glmap));
    state.revision=revision;vectorState.set(glmap,state);legacyVisibility(false);
  }
  function positionLabels(){
    if(!open())return;
    const vector=three&&glmap;if(vector&&!glmap.isStyleLoaded())return;
    const panel=preview.getBoundingClientRect(),header=bar.getBoundingClientRect(),wide=panel.width>innerWidth*.65;
    const area={left:wide?8:panel.right+8,right:innerWidth-8,top:header.bottom+8,bottom:wide?panel.top-8:innerHeight-8},used=[];
    const routePoints=availableRoutes[selectedRoute]?.geometry.coordinates||[];
    for(const point of [routePoints[0],routePoints.at(-1)])if(point){const p=vector?glmap.project(point):map.latLngToContainerPoint([point[1],point[0]]);used.push({left:p.x-20,right:p.x+20,top:p.y-20,bottom:p.y+20});}
    const labels=(vector?vectorLabels:leafletLabels).slice().sort((a,b)=>(b.index===selectedRoute)-(a.index===selectedRoute));
    for(const label of labels){
      let chosen=label.candidates[0],box=null;
      for(const point of label.candidates){
        const p=vector?glmap.project(point):map.latLngToContainerPoint([point[1],point[0]]),b={left:p.x-58,right:p.x+58,top:p.y-17,bottom:p.y+17};
        if(b.left<area.left||b.right>area.right||b.top<area.top||b.bottom>area.bottom)continue;
        if(used.some(a=>b.left<a.right+8&&b.right>a.left-8&&b.top<a.bottom+8&&b.bottom>a.top-8))continue;
        chosen=point;box=b;break;
      }
      if(box)used.push(box);
      if(vector)label.marker.setLngLat(chosen);else label.marker.setLatLng([chosen[1],chosen[0]]);
    }
  }
  function fit(){
    clearTimeout(fitTimer);if(!open())return;
    const bounds=O.bounds(availableRoutes);if(!bounds)return;
    const panel=preview.getBoundingClientRect(),header=bar.getBoundingClientRect(),padding=O.padding(innerWidth,innerHeight,panel,header);
    if(innerWidth-padding.left-padding.right<100||innerHeight-padding.top-padding.bottom<100)return;
    if(three&&glmap){
      if(!glmap.isStyleLoaded())return;
      buildVector();glmap.stop();glmap.jumpTo({pitch:0,bearing:0,padding:{top:0,bottom:0,left:0,right:0}});
      glmap.fitBounds(bounds,{padding,pitch:0,bearing:0,maxZoom:16,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:300});
    }else{
      map.stop();map.invalidateSize({pan:false});map.fitBounds([[bounds[0][1],bounds[0][0]],[bounds[1][1],bounds[1][0]]],{paddingTopLeft:[padding.left,padding.top],paddingBottomRight:[padding.right,padding.bottom],maxZoom:16,animate:false});
      positionLabels();
    }
    document.documentElement.style.setProperty('--route-map-bottom',(panel.width>innerWidth*.65?innerHeight-panel.top+12:14)+'px');
  }
  function scheduleFit(){clearTimeout(fitTimer);fitTimer=setTimeout(fit,80);}
  function refresh(){
    if(!open())return clear();
    bar.hidden=false;hint.textContent=availableRoutes.length===1?'1 route naar je bestemming':availableRoutes.length+' routes · tik om te kiezen';
    const items=O.describe(availableRoutes),anchors=O.anchors(availableRoutes);buildLeaflet(items,anchors);revision++;buildVector();
    renderedRoutes=availableRoutes;renderedSelection=selectedRoute;renderedOpen=true;
    requestAnimationFrame(()=>{if(!open())return;const row=preview.querySelector('.route-choices'),selected=row?.querySelector('[aria-pressed="true"]');if(row&&selected){const a=row.getBoundingClientRect(),b=selected.getBoundingClientRect();if(b.right>a.right)row.scrollLeft+=b.right-a.right+2;else if(b.left<a.left)row.scrollLeft-=a.left-b.left+2;}});
    scheduleFit();
  }
  function clear(){
    bar.hidden=true;clearTimeout(fitTimer);if(!renderedOpen)return;
    renderedOpen=false;renderedRoutes=null;renderedSelection=-1;layer.clearLayers();markers();if(line)line.setStyle({opacity:1});
    legacyVisibility(true);
    if(glmap?.isStyleLoaded()){
      for(const id of ['route-choice-outline','route-choice-lines','route-choice-hit'])if(glmap.getLayer(id))glmap.setLayoutProperty(id,'visibility','none');
      if(!body.classList.contains('navview'))glmap.setPadding({top:0,bottom:0,left:0,right:0});
    }
  }
  function state(){if(open()){if(!renderedOpen||renderedRoutes!==availableRoutes||renderedSelection!==selectedRoute)refresh();}else clear();}
  const sync=sync3d;sync3d=function(...args){const result=sync(...args);if(open())buildVector();return result;};
  new MutationObserver(state).observe(preview,{attributes:true,attributeFilter:['hidden'],childList:true});
  new MutationObserver(state).observe(body,{attributes:true,attributeFilter:['class']});
  new ResizeObserver(()=>{if(open())scheduleFit();}).observe(preview);
  preview.addEventListener('animationend',event=>{if(event.target===preview)scheduleFit();});
  preview.addEventListener('transitionend',event=>{if(event.target===preview)scheduleFit();});
  map.on('moveend',positionLabels);
  addEventListener('resize',scheduleFit);window.visualViewport?.addEventListener('resize',scheduleFit);
  overview.onclick=fit;window.MulderRouteMap={fit,refresh};
})();
