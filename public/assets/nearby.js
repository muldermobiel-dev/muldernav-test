(() => {
  'use strict';
  const M=window.MulderMobility;
  M.renderers.nearby=async sequence=>{
    M.title('Handig dichtbij.','Parkeren, tanken, laden of even pauzeren.');
    const form=M.card(M.content),grid=M.node('div','mw-form-grid',undefined,form),category=M.field(grid,'Wat zoek je?','select','parking',{items:[['parking','Parkeerplaatsen'],['fuel','Tankstations'],['charging','Laadpunten'],['food','Eten & drinken'],['toilets','Toiletten'],['camper','Camperplaatsen'],['marina','Jachthavens']]}),radius=M.field(grid,'Zoekafstand','select','3000',{items:[['1000','1 kilometer'],['3000','3 kilometer'],['10000','10 kilometer']]}),source=M.field(form,'Zoeken rond','select',gps?'gps':'map',{items:[['gps','Mijn locatie'],['map','Deze kaartlocatie'],['destination','Mijn gekozen bestemming']]}),feedback=M.node('p','mw-form-feedback','',form),actions=M.actions(form),results=M.node('div','mw-results',undefined,M.content);
    feedback.setAttribute('role','status');
    const searchButton=M.button('Zoek in de buurt',async()=>{
      feedback.textContent='Plekken ophalen…';feedback.classList.remove('error');searchButton.textContent='Even zoeken…';
      try{
        let coords;
        if(source.value==='gps'){
          coords=gps;
          if(!coords){if(!navigator.geolocation)throw Error('GPS is niet beschikbaar. Kies Deze kaartlocatie.');const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Geen GPS-positie. Geef locatietoegang of kies Deze kaartlocatie.')),{enableHighAccuracy:true,maximumAge:10000,timeout:12000}));gps=[position.coords.longitude,position.coords.latitude];reportLocation(position);coords=gps;}
        }else if(source.value==='destination')coords=chosen?.coords;
        else coords=three&&glmap?[glmap.getCenter().lng,glmap.getCenter().lat]:[map.getCenter().lng,map.getCenter().lat];
        if(!coords)throw Error('Kies eerst een bestemming of zoek rond je locatie of de kaart.');
        const data=await M.request('nearby',{coords,category:category.value,radius:Number(radius.value)});if(sequence!==M.sequence)return;
        results.replaceChildren();feedback.textContent=data.items.length+' plekken gevonden'+(data.stale?' · laatst bekende gegevens':'')+'.';
        if(!data.items.length){M.empty(results,'Geen plekken binnen deze afstand','Probeer een grotere zoekafstand of een andere categorie.','pin');return;}
        M.node('p','mw-fine','Plekken uit OpenStreetMap · geen live bezetting of brandstofprijzen.',results);
        for(const place of data.items){
          const card=M.card(results,place.name,place.address||place.operator||''),chips=M.node('div','mw-chips',undefined,card);M.node('span','mw-chip',place.distance<1000?place.distance+' meter':M.km(place.distance)+' km',chips);if(place.fee)M.node('span','mw-chip',place.fee==='yes'?'Betaald':place.fee==='no'?'Gratis':place.fee,chips);if(place.maxHeight)M.node('span','mw-chip','Hoogte '+place.maxHeight+' m',chips);if(place.openingHours)M.node('p','mw-muted','Openingstijden: '+place.openingHours,card);
          const footer=M.actions(card);M.button('Navigeer',()=>{M.close();gotoPlace({label:place.name+(place.address?', '+place.address:''),coords:place.coords});},footer,'mw-button primary');M.button('Toon op kaart',()=>M.focusPlace(place),footer);M.button('Bewaar plek',()=>{writeStore('favorites',[{label:place.name,coords:place.coords},...(readStore('favorites')||[]).filter(p=>p.label!==place.name)].slice(0,80));M.notice('Plek bewaard bij je favorieten.');},footer);
          if(place.category==='parking')M.button('Parkeertimer',()=>{M.pendingParking=place;M.open('parking');},footer);
        }
      }catch(error){if(sequence===M.sequence){feedback.classList.add('error');feedback.textContent=error.message;}}
      finally{searchButton.textContent='Zoek in de buurt';}
    },actions,'mw-button primary');
  };
})();
