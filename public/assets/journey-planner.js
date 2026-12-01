(() => {
  'use strict';
  const M=window.MulderMobility;
  let addressSequence=0;
  M.searchAddress=async query=>{
    const data=await M.request('search?q='+encodeURIComponent(query.trim()));
    return data.items;
  };
  M.addressField=(parent,label,value={label:'',coords:null})=>{
    const root=M.node('div','mw-address-field',undefined,parent),input=M.field(root,label,'text',value.label||'',{autocomplete:'off',placeholder:'Zoek en selecteer een adres'}),results=M.node('div','mw-address-results',undefined,root);
    const id='route-address-'+(++addressSequence);results.id=id;results.setAttribute('role','listbox');results.setAttribute('aria-label','Adressen voor '+label);
    input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',id);input.setAttribute('aria-expanded','false');
    let selected=value.coords?value:null,timer,sequence=0,index=-1,items=[];
    const dismiss=()=>{results.replaceChildren();items=[];index=-1;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');};
    const choose=point=>{sequence++;clearTimeout(timer);selected=structuredClone(point);input.value=point.label;dismiss();};
    input.oninput=()=>{
      selected=null;clearTimeout(timer);const next=++sequence,query=input.value.trim();dismiss();if(query.length<3)return;
      timer=setTimeout(async()=>{
        try{
          const found=await M.searchAddress(query);if(next!==sequence||!root.isConnected)return;
          dismiss();items=found;input.setAttribute('aria-expanded',String(!!items.length));
          if(!items.length){M.node('p','mw-fine','Geen adressen gevonden.',results);return;}
          items.forEach((point,i)=>{const button=M.button(point.label,()=>choose(point),results,'mw-address-result');button.id=id+'-'+i;button.setAttribute('role','option');button.setAttribute('aria-selected','false');button.onpointerdown=event=>event.preventDefault();});
        }catch(error){if(next===sequence&&root.isConnected){dismiss();M.node('p','mw-fine',error.message,results);}}
      },550);
    };
    input.onkeydown=event=>{
      if(event.key==='Escape'){dismiss();event.stopPropagation();return;}
      if(!items.length)return;
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();index=(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
        [...results.children].forEach((button,i)=>button.setAttribute('aria-selected',String(index===i)));input.setAttribute('aria-activedescendant',id+'-'+index);results.children[index]?.scrollIntoView({block:'nearest'});
      }else if(event.key==='Enter'&&index>=0){event.preventDefault();choose(items[index]);}
    };
    input.onblur=()=>setTimeout(()=>{if(!root.contains(document.activeElement))dismiss();},180);
    return {root,input,get:()=>selected,set:choose};
  };
  M.renderers.routes=async sequence=>{
    M.title('Een mooie rit begint hier.','Zet je tussenstops in de juiste volgorde en bewaar routes voor later.');
    const profile=M.node('div','mw-route-profile',undefined,M.content);profile.innerHTML=M.icon(selectedNavType(),20);
    M.node('span','',(navProfiles.find(p=>p[0]===selectedNavType())||navProfiles[0])[1],profile);
    M.button('Wijzig voertuig',()=>{M.close();e('navprofilequick').click();},profile,'mw-text-button');
    const editor=M.card(M.content),saved=M.card(M.content,'Bewaarde routes');
    let fields=[],editing=null,checks={},name,editorTitle;
    const snapshot=()=>fields.map(field=>field.get()||{label:field.input.value,coords:null});
    const collect=()=>{
      const points=snapshot();if(points.some(p=>!p.coords))throw Error('Selecteer bij ieder routepunt een gevonden adres.');
      return points;
    };
    const renderStops=points=>{
      const host=editor.querySelector('.mw-stops');host.replaceChildren();fields=[];
      points.forEach((point,index)=>{
        const row=M.node('div','mw-stop-flow',undefined,host),number=M.node('span','mw-stop-number',index===points.length-1?'⚑':String(index+1),row);
        number.setAttribute('aria-hidden','true');
        const field=M.addressField(row,index===0?'Vertrekpunt':index===points.length-1?'Bestemming':'Tussenstop '+index,point);fields.push(field);
        const controls=M.node('div','mw-stop-controls',undefined,row);
        if(index===0)M.button('GPS',()=>{if(!gps){e('gps').click();throw Error('Laat je locatie bepalen en kies daarna opnieuw GPS.');}field.set({label:'Mijn locatie',coords:gps.slice()});},controls,'mw-button compact');
        const up=M.button('↑',()=>renderStops(MulderJourney.moveStop(snapshot(),index,-1)),controls,'mw-button compact');up.disabled=index===0;up.setAttribute('aria-label','Routepunt '+(index+1)+' omhoog');
        const down=M.button('↓',()=>renderStops(MulderJourney.moveStop(snapshot(),index,1)),controls,'mw-button compact');down.disabled=index===points.length-1;down.setAttribute('aria-label','Routepunt '+(index+1)+' omlaag');
        if(points.length>2){const remove=M.button('×',()=>renderStops(snapshot().filter((p,i)=>i!==index)),controls,'mw-button compact');remove.setAttribute('aria-label','Routepunt '+(index+1)+' verwijderen');}
      });
    };
    const loadEditor=plan=>{
      editing=plan?.id||null;editor.replaceChildren();editorTitle=M.node('h3','',editing?'Bewaarde route bewerken':'Route voorbereiden',editor);
      M.node('div','mw-stops',undefined,editor);
      renderStops(plan?.stops||[gps?{label:'Mijn locatie',coords:gps.slice()}:{label:'',coords:null},{label:'',coords:null}]);
      const controls=M.actions(editor);
      M.button('Tussenstop toevoegen',()=>{const points=snapshot();if(points.length>=8)throw Error('Je kunt maximaal acht routepunten gebruiken.');points.splice(points.length-1,0,{label:'',coords:null});renderStops(points);},controls,'mw-button secondary');
      M.button('Retour naar vertrek',()=>{const points=collect();if(points.length>=8)throw Error('Er is ruimte voor maximaal acht routepunten.');points.push(structuredClone(points[0]));renderStops(points);},controls,'mw-button secondary');
      M.button('Volgorde omkeren',()=>renderStops(snapshot().reverse()),controls,'mw-text-button');
      const options=M.node('div','mw-toggle-row',undefined,editor);checks={};
      if(readStore('professional')?.avoid?.length)M.node('p','mw-fine','De vaste vermijdopties van je voertuig gelden ook voor bewaarde routes. Wijzig deze bij Mijn voertuigen.',editor);
      for(const [key,label] of [['motorway','Snelwegen vermijden'],['toll','Tol vermijden'],['ferry','Veerboten vermijden']]){const wrapper=M.node('label','mw-check',undefined,options),input=M.node('input','',undefined,wrapper);input.type='checkbox';const fixed=readStore('professional')?.avoid?.includes(key)||false;input.checked=fixed||(plan?.avoid||[]).includes(key);input.disabled=fixed;wrapper.append(document.createTextNode(label));checks[key]=input;}
      name=M.field(editor,'Routenaam','text',plan?.name||'',{placeholder:'Bijvoorbeeld mijn vaste werkroute'});
      const actions=M.actions(editor),avoid=()=>Object.keys(checks).filter(key=>checks[key].checked);
      M.button('Bereken mijn route',()=>M.planRoute(collect(),avoid()),actions,'mw-button primary');
      M.button('Route bewaren',async()=>{
        if(!identity)throw Error('Log in om je routes te bewaren.');
        await M.request('plan',{id:editing||undefined,name:name.value,stops:collect(),avoid:avoid(),type:selectedNavType()});await M.open('routes');M.notice('Route bewaard in je account.');
      },actions);
      if(editing)M.button('Bewaar als nieuwe route',async()=>{if(!identity)throw Error('Log eerst in.');await M.request('plan',{name:(name.value||'Route')+' (kopie)',stops:collect(),avoid:avoid(),type:selectedNavType()});await M.open('routes');M.notice('Een aparte kopie van de route is bewaard.');},actions,'mw-text-button');
      M.node('p','mw-fine','Vertrek en bestemming zijn vrij te verplaatsen. Vermijdopties zijn afhankelijk van de routeprovider. Het voertuigprofiel blijft gelden.',editor);
    };
    loadEditor();
    if(!identity){M.node('p','mw-muted','Log in om routes op al je apparaten te bewaren.',saved);return;}
    const plans=await M.request('plans');if(sequence!==M.sequence)return;
    if(!plans.length)M.empty(saved,'Je vaste routes komen hier','Bewaar hierboven een rit die je vaker maakt.','map');
    const applyProfile=plan=>{if(document.body.classList.contains('navview'))throw Error('Stop eerst de actieve navigatie.');if(M.activateVehicleType)M.activateVehicleType(plan.type);else writeStore('professional',{...(readStore('professional')||{}),type:plan.type});updateProfileLabel();profile.querySelector('span').textContent=(navProfiles.find(p=>p[0]===plan.type)||navProfiles[0])[1];};
    for(const plan of plans){
      const card=M.node('article','mw-saved-route',undefined,saved),heading=M.node('div','mw-saved-route-heading',undefined,card);M.node('strong','',plan.name,heading);M.node('span','mw-chip',(navProfiles.find(p=>p[0]===plan.type)||navProfiles[0])[1],heading);
      const path=M.node('ol','mw-route-path',undefined,card);for(const stop of plan.stops)M.node('li','',stop.label,path);
      const actions=M.actions(card);M.button('Bereken route',async()=>{applyProfile(plan);await M.planRoute(plan.stops,plan.avoid||[]);},actions,'mw-button primary compact');
      M.button('Bewerken',()=>{applyProfile(plan);loadEditor(plan);M.content.scrollTo({top:0,behavior:'smooth'});},actions,'mw-button compact');
      M.button('Verwijderen',async()=>{await M.request('plan-delete',{id:plan.id});card.remove();M.notice('Bewaarde route verwijderd.');},actions,'mw-text-button danger');
    }
  };
})();
