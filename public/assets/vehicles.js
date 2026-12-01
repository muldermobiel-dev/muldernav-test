(() => {
  'use strict';
  const M=window.MulderMobility;
  const dimensionTypes=['truck','bus','van','camper','trailer'];
  const labels={motorway:'Snelwegen vermijden',toll:'Tolwegen vermijden',ferry:'Veerponten vermijden'};
  const category=type=>(navProfiles.find(p=>p[0]===type)||navProfiles[0])[1];
  M.navigationVehicles=()=>{
    let list=readStore('vehicles');if(Array.isArray(list)&&list.length)return list;
    const old=readStore('professional')||{type:'car'};
    list=[{...old,id:old.id||crypto.randomUUID(),name:old.name||category(old.type||'car'),type:old.type||'car',avoid:old.avoid||[]}];
    if(old.type!=='car')list.push({id:crypto.randomUUID(),name:'Auto',type:'car',avoid:[]});
    writeStore('vehicles',list);return list;
  };
  M.useNavigationVehicle=(vehicle,quiet=false)=>{
    if(document.body.classList.contains('navview'))throw Error('Stop eerst de actieve navigatie om van voertuig te wisselen.');
    M.cancelMapRoute?.();
    const list=M.navigationVehicles().map(v=>v.id===vehicle.id?{...vehicle,lastUsedAt:Date.now()}:v);writeStore('vehicles',list);
    writeStore('activeVehicleId',vehicle.id);writeStore('professional',{...vehicle});
    activeRoute=null;availableRoutes=[];routeSteps=[];preview.hidden=true;if(line){line.remove();line=null;}sync3d();updateProfileLabel();
    e('status').textContent=vehicle.name+' geselecteerd · bereken een nieuwe route';if(!quiet)M.notice(vehicle.name+' is actief, inclusief de eigen routevoorkeuren.');
  };
  M.activateVehicleType=type=>{
    const current=readStore('professional')||{};if(current.type===type)return current;
    const vehicle=M.navigationVehicles().filter(v=>v.type===type).sort((a,b)=>(b.lastUsedAt||0)-(a.lastUsedAt||0))[0];
    if(vehicle){M.useNavigationVehicle(vehicle,true);return vehicle;}
    if(dimensionTypes.includes(type))throw Error('Stel eerst je '+category(type).toLowerCase()+' in bij Mijn voertuigen.');
    const created={id:crypto.randomUUID(),name:category(type),type,avoid:[]};writeStore('vehicles',[...M.navigationVehicles(),created]);M.useNavigationVehicle(created,true);return created;
  };
  const originalLabel=updateProfileLabel;updateProfileLabel=function(){originalLabel();const profile=readStore('professional')||{};if(profile.name){e('navprofilequick').querySelector('strong').textContent=profile.name;e('navprofilequick').querySelector('small').textContent=category(profile.type)+(profile.avoid?.length?' · '+profile.avoid.map(x=>({ferry:'geen pont',toll:'geen tol',motorway:'geen snelweg'})[x]).join(', '):'');}};
  M.renderers.vehicles=async()=>{
    M.title('Jouw voertuig. Jouw route.','Bewaar voertuigen apart, met eigen afmetingen en routevoorkeuren.');
    const vehicles=M.navigationVehicles(),active=readStore('professional')||{},list=M.node('div','mw-vehicle-cards',undefined,M.content);
    for(const vehicle of vehicles){
      const card=M.card(list,vehicle.name,category(vehicle.type)),chips=M.node('div','mw-chips',undefined,card);
      if(vehicle.id===(readStore('activeVehicleId')||active.id)||!active.id&&vehicle.type===active.type)M.node('span','mw-chip active','Actief',chips);
      for(const avoid of vehicle.avoid||[])M.node('span','mw-chip',labels[avoid],chips);
      if(dimensionTypes.includes(vehicle.type))M.node('p','mw-muted',[vehicle.height?vehicle.height+' m hoog':'Hoogte nog invullen',vehicle.mass?vehicle.mass+' ton':'Gewicht nog invullen'].join(' · '),card);
      if(['tractor','boat','inland'].includes(vehicle.type))M.node('p','mw-fine','Voor deze categorie is nog geen geschikte routekaart aangesloten.',card);
      const actions=M.actions(card);M.button('Gebruik voertuig',()=>{M.useNavigationVehicle(vehicle);M.close();},actions,'mw-button primary');M.button('Instellen',()=>M.editNavigationVehicle(vehicle),actions);
    }
    M.button('Voertuig toevoegen',()=>M.editNavigationVehicle(),M.content,'mw-button secondary');
    if(!identity)M.node('p','mw-fine','Je voertuigen staan op dit apparaat. Log in om ze met je account te synchroniseren.',M.content);
  };
  M.editNavigationVehicle=(vehicle,defaults={})=>{
    M.content.replaceChildren();M.content.scrollTop=0;M.title(vehicle?'Voertuig instellen.':'Een eigen voertuig.','De instellingen gelden alleen voor dit voertuig.');
    const value=vehicle||defaults,card=M.card(M.content),name=M.field(card,'Voertuignaam','text',value.name||'',{placeholder:'Bijvoorbeeld mijn bus met aanhanger',maxLength:100}),type=M.field(card,'Voertuigcategorie','select',value.type||'car',{items:navProfiles});
    const dimensions=M.node('div','mw-form-grid',undefined,card),fields={};
    for(const [id,label,step] of [['height','Totale hoogte (m)',.01],['width','Totale breedte (m)',.01],['length','Totale lengte (m)',.1],['mass','Totaalgewicht (ton)',.1],['axle','Hoogste aslast (ton)',.1]])fields[id]=M.field(dimensions,label,'number',value[id]??'',{min:'.01',max:'200',step:String(step)});
    const adrLabel=M.node('label','mw-check',undefined,card),adr=M.node('input','',undefined,adrLabel);adr.type='checkbox';adr.checked=!!value.adr;adrLabel.append(document.createTextNode('Gevaarlijke stoffen / ADR'));
    M.node('h3','','Routevoorkeuren',card);const options=M.node('div','mw-toggle-row',undefined,card),checks={};
    for(const [id,label] of Object.entries(labels)){const wrapper=M.node('label','mw-check',undefined,options),input=M.node('input','',undefined,wrapper);input.type='checkbox';input.checked=value.avoid?.includes(id)||false;wrapper.append(document.createTextNode(label));checks[id]={input,wrapper};}
    const availability=M.node('p','mw-fine','',card),feedback=M.node('p','mw-form-feedback','',card);feedback.setAttribute('role','alert');
    const showFields=()=>{dimensions.hidden=adrLabel.hidden=!dimensionTypes.includes(type.value);for(const id of ['motorway','toll'])checks[id].wrapper.hidden=['foot','bike'].includes(type.value);availability.textContent=['tractor','boat','inland'].includes(type.value)?'Voor deze categorie is geen betrouwbare routeprovider aangesloten. Er wordt geen autoroute als vervanging gebruikt.':dimensionTypes.includes(type.value)?'Vul de werkelijke totale afmetingen en gewichten van deze combinatie in.':'Je eigen routevoorkeuren worden bij iedere nieuwe route en herberekening toegepast.';};type.onchange=showFields;showFields();
    const footer=M.node('div','mw-actions mw-form-footer',undefined,card);
    M.button('Bewaar en gebruik voertuig',async()=>{
      try{
        if(!name.value.trim())throw Error('Vul een herkenbare voertuignaam in.');const record={...value,id:vehicle?.id||crypto.randomUUID(),name:name.value.trim(),type:type.value,adr:adr.checked,avoid:Object.keys(checks).filter(key=>checks[key].input.checked&&!checks[key].wrapper.hidden)};
        for(const [id,input] of Object.entries(fields)){if(dimensionTypes.includes(type.value)){const number=Number(input.value);if(!Number.isFinite(number)||number<=0||number>200)throw Error('Vul alle afmetingen, totaalgewicht en aslast in.');record[id]=number;}else delete record[id];}
        const all=M.navigationVehicles();if(!vehicle&&all.length>=25)throw Error('Je kunt maximaal 25 voertuigen bewaren.');writeStore('vehicles',[...all.filter(v=>v.id!==record.id),record]);M.useNavigationVehicle(record,true);if(identity)await M.pushProfile();await M.open('vehicles');M.notice('Voertuig en routevoorkeuren bewaard.');
      }catch(error){feedback.textContent=error.message;throw error;}
    },footer,'mw-button primary');
    M.button('Terug',()=>M.open('vehicles'),footer);
    if(vehicle)M.button('Voertuig verwijderen',async()=>{const remaining=M.navigationVehicles().filter(v=>v.id!==vehicle.id);if(!remaining.length)remaining.push({id:crypto.randomUUID(),name:'Auto',type:'car',avoid:[]});writeStore('vehicles',remaining);if(readStore('professional')?.id===vehicle.id)M.useNavigationVehicle(remaining[0],true);await M.open('vehicles');},footer,'mw-text-button danger');
  };
  e('navprofilequick').onclick=()=>M.open('vehicles');e('plannerVehicle').onclick=()=>M.open('vehicles');
  const companyRenderer=M.renderers.business;M.renderers.business=async seq=>{await companyRenderer(seq);if(seq!==M.sequence)return;const company=M.companies.find(c=>c.id===M.companyId);if(!company)return;const rows=M.content.querySelectorAll('.mw-vehicle-row');company.vehicles.forEach((v,index)=>{if(rows[index])M.button('Navigatie instellen',()=>{const saved=M.navigationVehicles().find(p=>p.companyVehicleId===v.id);M.editNavigationVehicle(saved,{name:v.name+(v.plate?' · '+v.plate:''),type:v.type,companyVehicleId:v.id});},rows[index],'mw-button compact');});};
  updateProfileLabel();
})();
