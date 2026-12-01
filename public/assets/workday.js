(() => {
  'use strict';
  const M=window.MulderMobility,C=window.MulderJourney;
  const states=['Toegewezen','Geaccepteerd','Aangekomen','Uitgevoerd','Afgerond'];
  const closed=job=>['Afgerond','Geannuleerd'].includes(job.status);
  const dateKey=value=>new Date(value).toLocaleDateString('sv-SE');
  const scheduled=job=>Date.parse(job.details['Datum en tijd'])||Number.MAX_SAFE_INTEGER;

  M.renderers.day=async sequence=>{
    M.title('Klaar voor vandaag.','Je ritten, kosten en werkdag bij elkaar.');
    const hero=M.node('div','mw-day-hero',undefined,M.content),copy=M.node('div','',undefined,hero);M.node('small','mw-eyebrow',new Date().toLocaleDateString('nl-NL',{weekday:'long',day:'numeric',month:'long'}).toUpperCase(),copy);M.node('h3','',identity?'Een goede rit, '+identity.name.split(' ')[0]+'.':'Elke dag een nieuwe bestemming.',copy);M.node('p','',identity?'Je volgende stap staat voor je klaar.':'Log in voor je persoonlijke werkdag.',copy);const mark=M.node('span','mw-day-orbit',undefined,hero);mark.innerHTML=M.icon('sun',50);
    if(!M.requireLogin())return;
    const [jobs,parking,expenses,companies]=await Promise.all([M.request('jobs'),M.request('parking'),M.request('expenses'),M.loadCompanies()]);if(sequence!==M.sequence)return;
    const trips=(readStore('trips')||[]).filter(t=>dateKey(t.start)===dateKey(Date.now())),totals=C.tripTotals(trips),open=jobs.filter(j=>!closed(j)).sort((a,b)=>scheduled(a)-scheduled(b)),stats=M.node('div','mw-stats',undefined,M.content);
    for(const [label,value] of [['Vandaag gereden',M.km(totals.meters)+' km'],['Open opdrachten',String(open.length)],['Kosten deze maand',M.money(expenses.filter(x=>x.date.startsWith(C.monthKey(Date.now()))).reduce((n,x)=>n+x.amountCents,0)/100)]]){const card=M.node('div','',undefined,stats);M.node('small','',label,card);M.node('strong','',value,card);}
    const quick=M.actions(M.content);M.button('Plan een route',()=>M.open('routes'),quick,'mw-button primary');M.button('Uitgave toevoegen',async()=>{await M.open('expenses');if(identity)await M.editExpense();},quick);M.button('Mijn ritten',()=>M.open('trips'),quick);
    const active=parking.find(p=>!p.end);if(active){const card=M.card(M.content,'Je voertuig staat bij '+active.name,'Parkeertimer gestart om '+M.time(active.start)+'.');M.button('Open parkeertimer',()=>M.open('parking'),card,'mw-button secondary');}
    const work=M.card(M.content,'Jouw volgende opdrachten');
    if(!open.length)M.empty(work,'Je planning is bijgewerkt','Er staan geen open opdrachten op jouw naam.','check');
    for(const job of open.slice(0,6)){const row=M.node('article','mw-day-job',undefined,work),date=M.node('div','mw-day-job-time',undefined,row);M.node('strong','',scheduled(job)!==Number.MAX_SAFE_INTEGER?M.time(scheduled(job)):'—',date);M.node('small','',scheduled(job)!==Number.MAX_SAFE_INTEGER?M.date(scheduled(job)):'Niet ingepland',date);const text=M.node('div','',undefined,row);M.node('strong','',job.details.Klant,text);M.node('small','',job.details['Laadadres / werkadres'],text);M.node('span','mw-chip',job.status,text);M.button('Open opdracht',()=>M.viewJob(companies.find(c=>c.id===job.companyId),job),row,'mw-button compact');}
    const last=trips.slice().sort((a,b)=>b.start-a.start)[0];if(last){const card=M.card(M.content,'Je laatste rit vandaag',last.destination||'Geregistreerde rit');M.node('p','mw-muted',M.time(last.start)+' – '+M.time(last.end)+' · '+M.km(last.meters)+' kilometer',card);M.button('Bekijk rit',()=>M.editTrip(last),card);}
  };

  const businessRenderer=M.renderers.business;
  M.renderers.business=async sequence=>{
    await businessRenderer(sequence);if(sequence!==M.sequence||!identity)return;
    const company=M.companies.find(c=>c.id===M.companyId);if(!company?.canManage)return;
    const settings=M.card(M.content,'Bedrijfsgegevens'),grid=M.node('div','mw-form-grid',undefined,settings),name=M.field(grid,'Bedrijfsnaam','text',company.name),address=M.field(grid,'Bedrijfsadres','text',company.address||''),email=M.field(grid,'Zakelijk e-mailadres','email',company.email||''),phone=M.field(grid,'Zakelijk telefoonnummer','tel',company.phone||'');
    M.button('Bewaar bedrijfsgegevens',async()=>{await M.request('company-update',{companyId:company.id,name:name.value,address:address.value,email:email.value,phone:phone.value});await M.open('business');M.notice('Bedrijfsgegevens bijgewerkt.');},settings,'mw-button primary');
    if(company.role==='owner'){
      const team=M.card(M.content,'Teamrechten beheren','Planners beheren opdrachten en zien het wagenpark. Chauffeurs zien hun eigen opdrachten.');
      for(const person of company.members.filter(p=>p.role!=='owner')){
        const row=M.node('div','mw-team-editor',undefined,team),who=M.node('div','',undefined,row);M.node('strong','',person.name,who);const role=M.field(row,'Rechten voor '+person.name,'select',person.role,{items:[['driver','Chauffeur'],['planner','Planner']]});
        M.button('Bewaar rechten',async()=>{await M.request('member-role',{companyId:company.id,userId:person.userId,role:role.value});await M.open('business');M.notice('Teamrechten bijgewerkt.');},row,'mw-button compact');
        M.button('Uit team verwijderen',async()=>{await M.request('member-remove',{companyId:company.id,userId:person.userId});await M.open('business');M.notice('Teamlid verwijderd; locatie delen met dit bedrijf is gestopt.');},row,'mw-text-button danger');
      }
      if(company.members.length===1)M.node('p','mw-muted','Je bent nu het enige teamlid. Nodig hierboven je eerste chauffeur uit.',team);
    }
    const invites=await M.request('invites?company='+encodeURIComponent(company.id));if(sequence!==M.sequence)return;
    const list=M.card(M.content,'Uitnodigingen beheren','Nieuwe bedrijfscodes zijn voor één persoon en zeven dagen geldig. Trek een ongebruikte code hier in.');
    if(!invites.length)M.node('p','mw-muted','Nog geen uitnodigingen gemaakt.',list);
    for(const invite of invites){const row=M.node('div','mw-list-row',undefined,list),copy=M.node('div','',undefined,row);M.node('strong','',invite.role==='planner'?'Planner uitnodigen':'Chauffeur uitnodigen',copy);M.node('small','',(invite.active?'Actief tot '+M.date(invite.expires):invite.revoked?'Ingetrokken':invite.uses>=(invite.maxUses||30)?'Gebruikt':'Verlopen')+' · '+invite.uses+'/'+(invite.maxUses||30)+' gebruikt',copy);if(invite.active&&(company.role==='owner'||invite.role!=='planner'))M.button('Code intrekken',async()=>{await M.request('invite-revoke',{companyId:company.id,id:invite.id});await M.open('business');M.notice('Uitnodiging ingetrokken.');},row,'mw-text-button danger');}
  };

  M.renderers.jobs=async sequence=>{
    M.title('Een werkdag die klopt.','Van toewijzing tot een ondertekende werkbon, met de hele geschiedenis erbij.');if(!M.requireLogin())return;
    const companies=await M.loadCompanies();if(sequence!==M.sequence)return;
    if(companies.length)M.companySelector(M.content,companies,()=>M.open('jobs'));
    const company=companies.find(c=>c.id===M.companyId),jobs=await M.request('jobs'+(company?'?company='+company.id:''));if(sequence!==M.sequence)return;
    const stats=M.node('div','mw-stats',undefined,M.content);for(const [label,value] of [['Nieuw',jobs.filter(j=>j.status==='Toegewezen').length],['In uitvoering',jobs.filter(j=>!closed(j)&&j.status!=='Toegewezen').length],['Afgerond',jobs.filter(j=>j.status==='Afgerond').length]]){const card=M.node('div','',undefined,stats);M.node('small','',label,card);M.node('strong','',String(value),card);}
    if(company?.canManage)M.button('Nieuwe opdracht',()=>M.editJob(company),M.content,'mw-button primary');
    const controls=M.node('div','mw-form-grid',undefined,M.content),filter=M.field(controls,'Toon opdrachten','select','open',{items:[['open','Openstaande opdrachten'],['mine','Mijn opdrachten'],['done','Afgerond'],['cancelled','Geannuleerd'],['all','Alle opdrachten']]}),search=M.field(controls,'Zoek opdracht','search','',{placeholder:'Klant, adres of referentie'}),list=M.node('div','mw-jobs-list',undefined,M.content);
    const draw=()=>{
      list.replaceChildren();const query=search.value.trim().toLocaleLowerCase('nl');const visible=jobs.filter(job=>(filter.value==='all'||filter.value==='open'&&!closed(job)||filter.value==='mine'&&job.driver===identity.id||filter.value==='done'&&job.status==='Afgerond'||filter.value==='cancelled'&&job.status==='Geannuleerd')&&(!query||Object.values(job.details).join(' ').toLocaleLowerCase('nl').includes(query))).sort((a,b)=>scheduled(a)-scheduled(b));
      if(!visible.length)M.empty(list,'Je werkdag is overzichtelijk','Geen opdrachten voor deze selectie.','work');
      for(const job of visible){const card=M.card(list,job.details.Klant),meta=M.node('div','mw-job-meta',undefined,card);M.node('span','mw-chip'+(job.status==='Geannuleerd'?' attention':''),job.status,meta);M.node('small','',job.details['Datum en tijd']?new Date(job.details['Datum en tijd']).toLocaleString('nl-NL'):'Nog geen tijd ingepland',meta);M.node('p','mw-job-address',job.details['Laadadres / werkadres'],card);if(job.details['Losadres (optioneel)'])M.node('p','mw-muted','Naar '+job.details['Losadres (optioneel)'],card);M.node('p','mw-fine','Chauffeur: '+(company?.members.find(p=>p.userId===job.driver)?.name||identity.name),card);if(job.details.Referentie)M.node('span','mw-chip',job.details.Referentie,card);M.button('Open werkbon',()=>M.viewJob(company,job),card,'mw-button primary compact');}
    };filter.onchange=draw;search.oninput=draw;draw();
    if(!company)M.button('Bedrijfsomgeving instellen',()=>M.open('business'),M.content);
  };

  function history(job,parent){
    const card=M.card(parent,'Geschiedenis van de opdracht'),events=job.history||[];
    if(!events.length){M.node('p','mw-fine','Deze werkbon is gemaakt voordat de geschiedenis werd bijgehouden. Nieuwe stappen verschijnen hier.',card);return;}
    const list=M.node('ol','mw-history',undefined,card);
    const labels={created:'Opdracht toegewezen',updated:'Opdracht bijgewerkt',proof:'Opleverbewijs vastgelegd',cancelled:'Opdracht geannuleerd',note:'Notitie'};
    for(const event of events.slice().reverse()){const row=M.node('li','',undefined,list);M.node('span','mw-history-dot',undefined,row);const copy=M.node('div','',undefined,row);M.node('strong','',labels[event.type]||event.status,copy);M.node('small','',M.date(event.at)+' · '+M.time(event.at)+' · '+event.name,copy);if(event.note)M.node('p','',event.note,copy);}
  }
  const printJob=(company,job)=>{
    const escape=M.escape;
    return '<p>'+escape(company?.name||'MulderNav')+(company?.address?' · '+escape(company.address):'')+'</p><p>Werkbon '+escape(job.id.slice(0,8).toUpperCase())+' · '+escape(job.status)+'</p><h2>'+escape(job.details.Klant)+'</h2><dl>'+Object.entries(job.details).map(([key,value])=>'<dt>'+escape(key)+'</dt><dd>'+escape(value)+'</dd>').join('')+'</dl>'+(job.proof?'<h3>Opleverbewijs</h3><p>'+escape(job.proof.signer)+' · '+escape(job.proof.signedAt)+'</p><p>'+escape(job.proof.notes)+'</p><img width="350" alt="Handtekening" src="'+escape(job.proof.signature)+'">'+(job.proof.photo?'<h3>Foto bij oplevering</h3><img width="450" src="'+escape(job.proof.photo)+'">':''):'')+((job.history||[]).length?'<h3>Geschiedenis</h3><table>'+job.history.map(event=>'<tr><td>'+escape(M.date(event.at)+' '+M.time(event.at))+'</td><td>'+escape(event.name)+'</td><td>'+escape(event.type==='note'?'Notitie':event.status)+'</td><td>'+escape(event.note)+'</td></tr>').join('')+'</table>':'');
  };
  M.viewJob=(company,job)=>{
    M.content.replaceChildren();M.content.scrollTop=0;M.title(job.details.Klant,'Werkbon '+job.id.slice(0,8).toUpperCase()+' · '+(company?.name||'Mijn opdracht'));
    const progress=M.node('ol','mw-job-progress',undefined,M.content);
    if(job.status==='Geannuleerd')M.node('li','cancelled','Geannuleerd',progress);
    else for(const [index,label] of states.entries()){const item=M.node('li',index<states.indexOf(job.status)?'done':index===states.indexOf(job.status)?'current':'',undefined,progress);M.node('span','',index<states.indexOf(job.status)?'✓':String(index+1),item);M.node('small','',label,item);if(index===states.indexOf(job.status))item.setAttribute('aria-current','step');}
    const card=M.card(M.content),details=M.node('dl','mw-details',undefined,card);for(const [key,value] of Object.entries(job.details)){M.node('dt','',key,details);M.node('dd','',value,details);}
    const actions=M.actions(card);
    if(!closed(job))for(const key of ['Laadadres / werkadres','Losadres (optioneel)'])if(job.details[key])M.button('Navigeer naar '+(key.startsWith('Laad')?'werkadres':'losadres'),()=>{M.close();e('searchopen').value=job.details[key];e('to').value=job.details[key];chosen=null;e('route').click();},actions,'mw-button primary');
    if(company?.canManage&&job.status==='Toegewezen')M.button('Wijzig opdracht',()=>M.editJob(company,job),actions);
    if(job.proof){const proof=M.card(M.content,'Ondertekend opleverbewijs',job.proof.signer+' · '+new Date(job.proof.signedAt).toLocaleString('nl-NL'));if(job.proof.notes)M.node('p','mw-muted',job.proof.notes,proof);for(const [source,alt] of [[job.proof.signature,'Handtekening van de ontvanger'],[job.proof.photo,'Foto bij de oplevering']])if(source){const image=M.node('img','mw-proof',undefined,proof);image.src=source;image.alt=alt;}}
    if(job.driver===identity.id&&!closed(job)){
      const next=states[states.indexOf(job.status)+1];if(job.status==='Uitgevoerd'&&!job.proof)M.signJob(company,job);
      if(next&&(next!=='Afgerond'||job.proof))M.button(({Geaccepteerd:'Accepteer opdracht',Aangekomen:'Aankomst bevestigen',Uitgevoerd:'Werk uitgevoerd',Afgerond:'Rond werkbon af'})[next],async()=>{const updated=await M.request('job-status',{id:job.id,status:next});M.viewJob(company,updated);},M.content,'mw-button primary');
    }
    if(!closed(job)){
      const notes=M.card(M.content,'Een notitie voor het team'),note=M.field(notes,'Notitie bij deze opdracht','textarea','',{maxLength:1000,placeholder:'Bijvoorbeeld een afwijking of afspraak met de klant'});M.button('Notitie bewaren',async()=>{const updated=await M.request('job-note',{id:job.id,note:note.value});M.viewJob(company,updated);},notes);
    }
    history(job,M.content);
    const footer=M.actions(M.content);M.button('Afdrukken / PDF',()=>M.print('MulderNav werkbon '+job.id.slice(0,8),printJob(company,job)),footer);M.button('Terug naar opdrachten',()=>M.open('jobs'),footer);
    if(company?.canManage&&!closed(job)){
      const cancel=M.node('details','mw-disclosure',undefined,M.content);M.node('summary','','Opdracht annuleren',cancel);const reason=M.field(cancel,'Reden van annulering','textarea','',{maxLength:1000});M.button('Annuleer deze opdracht',async()=>{const updated=await M.request('job-cancel',{id:job.id,reason:reason.value});M.viewJob(company,updated);},cancel,'mw-button danger');
    }
  };
  M.signJob=(company,job)=>{
    const card=M.card(M.content,'De uitvoering bevestigen','Laat de ontvanger tekenen. Het opgeslagen bewijs blijft bij deze werkbon.'),name=M.field(card,'Naam ondertekenaar','text','',{maxLength:100}),notes=M.field(card,'Opmerking bij oplevering','textarea','',{maxLength:2000}),canvas=M.node('canvas','mw-signature',undefined,card);canvas.width=900;canvas.height=250;
    const context=canvas.getContext('2d');context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.lineWidth=3;context.lineCap='round';context.strokeStyle='#142435';canvas.setAttribute('aria-label','Teken hier de handtekening van de ontvanger');let drawing=false,drawn=false;
    const point=event=>{const bounds=canvas.getBoundingClientRect();return [(event.clientX-bounds.left)*canvas.width/bounds.width,(event.clientY-bounds.top)*canvas.height/bounds.height];};
    canvas.onpointerdown=event=>{drawing=true;canvas.setPointerCapture(event.pointerId);context.beginPath();context.moveTo(...point(event));};canvas.onpointermove=event=>{if(drawing){context.lineTo(...point(event));context.stroke();drawn=true;}};canvas.onpointerup=canvas.onpointercancel=()=>drawing=false;
    const photo=M.photoField(card,'Foto bij oplevering (optioneel)'),actions=M.actions(card);M.button('Handtekening wissen',()=>{context.fillRect(0,0,canvas.width,canvas.height);drawn=false;},actions);
    M.button('Bewaar opleverbewijs',async()=>{if(!drawn||!name.value.trim())throw Error('Naam en handtekening zijn verplicht.');const updated=await M.request('job-proof',{id:job.id,signer:name.value,notes:notes.value,signature:canvas.toDataURL('image/png'),photo:await photo.get()});M.viewJob(company,updated);},actions,'mw-button primary');
  };

  const adminRenderer=M.renderers.admin;
  M.renderers.admin=async sequence=>{
    await adminRenderer(sequence);if(sequence!==M.sequence||identity?.role!=='admin')return;
    const data=await M.request('admin');if(sequence!==M.sequence)return;
    const grants=M.card(M.content,'Toegang intrekken','Beëindig een afzonderlijk toegekend toegangsrecht. Andere actieve rechten en de proefperiode blijven gelden.');
    for(const grant of data.grants.filter(g=>!g.revoked&&g.expires>Date.now())){const row=M.node('div','mw-list-row',undefined,grants),copy=M.node('div','',undefined,row);M.node('strong','',data.users.find(u=>u.id===grant.userId)?.name||'Account',copy);M.node('small','',grant.features.join(' · ')+' · tot '+M.date(grant.expires),copy);M.button('Intrekken',async()=>{await M.request('admin-grant-revoke',{id:grant.id});await M.open('admin');M.notice('Toegangsrecht ingetrokken.');},row,'mw-text-button danger');}
    const coupons=M.card(M.content,'Activatiecodes stoppen');for(const code of data.coupons.filter(c=>c.expires>Date.now()&&c.usedBy.length<c.maxUses)){const row=M.node('div','mw-list-row',undefined,coupons);M.node('strong','',code.name,row);M.button('Code intrekken',async()=>{await M.request('admin-coupon-revoke',{id:code.id});await M.open('admin');M.notice('De activatiecode kan niet meer worden gebruikt.');},row,'mw-text-button danger');}
  };
})();
