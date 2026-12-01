(() => {
  'use strict';
  const M=window.MulderMobility,C=window.MulderJourney;
  const categories={fuel:'Brandstof',charging:'Laden',parking:'Parkeren',toll:'Tol & veerboot',maintenance:'Onderhoud',other:'Overig'};
  const today=()=>{const date=new Date();return new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  M.photoField=(parent,label,current='')=>{
    const root=M.node('div','mw-photo-field',undefined,parent),input=M.field(root,label,'file','',{accept:'image/jpeg,image/png,image/webp'}),preview=M.node('img','mw-receipt-preview',undefined,root),status=M.node('p','mw-fine','',root);
    preview.alt=label;preview.hidden=!current;if(current)preview.src=current;
    let value=current,pending=Promise.resolve(),failure=null;
    const remove=M.button('Foto verwijderen',()=>{value='';input.value='';preview.removeAttribute('src');preview.hidden=true;failure=null;status.textContent='Geen foto toegevoegd.';},root,'mw-text-button');
    input.onchange=()=>{
      const file=input.files[0];if(!file)return;
      failure=null;status.textContent='Foto wordt klaargemaakt…';remove.disabled=true;
      pending=(async()=>{
        if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('Kies een JPG-, PNG- of WebP-foto van maximaal 12 MB.');
        let image;
        if(window.createImageBitmap)image=await createImageBitmap(file);
        else image=await new Promise((resolve,reject)=>{const picture=new Image(),url=URL.createObjectURL(file);picture.onload=()=>{URL.revokeObjectURL(url);resolve(picture);};picture.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Deze foto kon niet worden geopend.'));};picture.src=url;});
        const canvas=document.createElement('canvas'),context=canvas.getContext('2d');let size=Math.min(1,1400/Math.max(image.width,image.height)),result='';
        for(let attempt=0;attempt<7;attempt++){
          canvas.width=Math.max(1,Math.round(image.width*size));canvas.height=Math.max(1,Math.round(image.height*size));context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);result=canvas.toDataURL('image/jpeg',.78);
          if(result.length<=125000)break;size*=.76;
        }
        image.close?.();if(result.length>125000)throw Error('Kies een kleinere of duidelijkere foto.');
        value=result;preview.src=result;preview.hidden=false;status.textContent='Foto toegevoegd. Controleer of de tekst leesbaar is.';
      })().catch(error=>{failure=error;status.textContent=error.message;}).finally(()=>remove.disabled=false);
    };
    return {get:async()=>{await pending;if(failure)throw failure;return value;}};
  };
  M.renderers.expenses=async sequence=>{
    M.title('Alles bij je rit.','Kosten en bonnetjes overzichtelijk bewaren en exporteren.');if(!M.requireLogin())return;
    const records=await M.request('expenses');if(sequence!==M.sequence)return;
    const pending=M.pendingExpenseTrip;M.pendingExpenseTrip=null;
    if(pending){await M.editExpense(null,pending);return;}
    const controls=M.card(M.content),actions=M.actions(controls);M.button('Uitgave toevoegen',()=>M.editExpense(),actions,'mw-button primary');
    const grid=M.node('div','mw-form-grid',undefined,controls),month=M.field(grid,'Periode','month',C.monthKey(Date.now())),kind=M.field(grid,'Soort uitgave','select','all',{items:[['all','Alle uitgaven'],['Zakelijk','Zakelijk'],['Privé','Privé']]}),category=M.field(grid,'Categorie','select','all',{items:[['all','Alle categorieën'],...Object.entries(categories)]}),search=M.field(grid,'Zoek leverancier of notitie','search','',{placeholder:'Bijvoorbeeld tanken of parkeergarage'});
    const stats=M.node('div','mw-stats',undefined,M.content),results=M.node('div','mw-expense-list',undefined,M.content);let filtered=[];
    const draw=()=>{
      const query=search.value.trim().toLocaleLowerCase('nl');filtered=records.filter(r=>(!month.value||r.date.startsWith(month.value))&&(kind.value==='all'||r.kind===kind.value)&&(category.value==='all'||r.category===category.value)&&(!query||[r.vendor,r.note].join(' ').toLocaleLowerCase('nl').includes(query)));
      stats.replaceChildren();results.replaceChildren();
      for(const [label,value] of [['Uitgaven',M.money(filtered.reduce((n,r)=>n+r.amountCents,0)/100)],['Zakelijk',M.money(filtered.filter(r=>r.kind==='Zakelijk').reduce((n,r)=>n+r.amountCents,0)/100)],['Met bonfoto',String(filtered.filter(r=>r.hasReceipt).length)]]){const card=M.node('div','',undefined,stats);M.node('small','',label,card);M.node('strong','',value,card);}
      if(!filtered.length){M.empty(results,'Je administratie staat klaar','Voeg een uitgave toe of kies een andere periode.','work');return;}
      for(const record of filtered){const card=M.node('article','mw-expense-row',undefined,results),icon=M.node('span','mw-expense-icon',undefined,card);icon.innerHTML=M.icon(record.category==='parking'?'car':record.category==='maintenance'?'settings':'work',23);const copy=M.node('div','',undefined,card);M.node('strong','',record.vendor,copy);M.node('small','',M.date(record.date+'T12:00:00')+' · '+categories[record.category]+' · '+record.kind+(record.hasReceipt?' · Bonfoto':''),copy);if(record.note)M.node('p','mw-muted',record.note,copy);M.node('strong','mw-expense-amount',M.money(record.amountCents/100),card);M.button('Details',async()=>{const full=await M.request('expense?id='+encodeURIComponent(record.id));await M.editExpense(full);},card,'mw-button compact');}
    };
    month.onchange=kind.onchange=category.onchange=draw;search.oninput=draw;draw();
    const exports=M.card(M.content,'Een overzicht voor je administratie','De export volgt de periode en filters hierboven. Bedragen zijn de door jou ingevoerde totaalbedragen.'),buttons=M.actions(exports);
    const rows=()=>[['Datum','Leverancier','Categorie','Soort','Bedrag EUR','Rit','Bonfoto','Notitie'],...filtered.map(r=>[r.date,r.vendor,categories[r.category],r.kind,(r.amountCents/100).toFixed(2),r.tripId||'',r.hasReceipt?'Ja':'Nee',r.note])];
    M.button('CSV voor Excel',()=>M.exportText('MulderNav-kosten-'+(month.value||'alles')+'.csv',M.csv(rows())),buttons);
    M.button('Afdrukken / PDF',()=>{const table=rows();return M.print('MulderNav kostenoverzicht','<p>'+M.escape(identity.name)+' · '+M.escape(month.value||'Alle perioden')+'</p><p>Totaal: '+M.escape(M.money(filtered.reduce((n,r)=>n+r.amountCents,0)/100))+'</p><table>'+table.map((row,index)=>'<tr>'+row.map(value=>'<'+(index?'td':'th')+'>'+M.escape(value)+'</'+(index?'td':'th')+'>').join('')+'</tr>').join('')+'</table>');},buttons);
  };
  M.editExpense=async(record,trip)=>{
    const sequence=M.sequence,cloudTrips=await M.request('trips');if(sequence!==M.sequence)return;
    M.content.replaceChildren();M.title(record?'Uitgave & bon.':'Een uitgave bewaren.','Bewaar het bedrag, een notitie en eventueel een foto van de bon.');
    const form=M.card(M.content),grid=M.node('div','mw-form-grid',undefined,form),date=M.field(grid,'Datum','date',record?.date||today()),vendor=M.field(grid,'Leverancier','text',record?.vendor||'',{maxLength:100,placeholder:'Bijvoorbeeld tankstation of garage'}),category=M.field(grid,'Categorie','select',record?.category||'fuel',{items:Object.entries(categories)}),amount=M.field(grid,'Totaalbedrag (€)','number',record?(record.amountCents/100).toFixed(2):'',{min:'.01',max:'1000000',step:'.01'}),kind=M.field(grid,'Soort','select',record?.kind||trip?.kind||'Zakelijk',{items:[['Zakelijk','Zakelijk'],['Privé','Privé']]}),linked=M.field(grid,'Koppelen aan rit','select',record?.tripId||trip?.id||'',{items:[['','Geen rit gekoppeld'],...cloudTrips.map(t=>[t.id,M.date(t.start)+' · '+(t.destination||'Geregistreerde rit')+' · '+M.km(t.meters)+' km'])]}),note=M.field(form,'Notitie','textarea',record?.note||'',{maxLength:2000}),photo=M.photoField(form,'Bonfoto (optioneel)',record?.receipt||''),actions=M.actions(form);
    M.button('Bewaar uitgave',async()=>{
      const amountCents=C.moneyCents(amount.value);if(!amountCents)throw Error('Vul een bedrag groter dan nul met maximaal twee decimalen in.');if(!vendor.value.trim()||!date.value)throw Error('Vul datum en leverancier in.');
      await M.request('expense',{id:record?.id,date:date.value,vendor:vendor.value,category:category.value,amountCents,kind:kind.value,tripId:linked.value||null,note:note.value,receipt:await photo.get()});await M.open('expenses');M.notice('Uitgave en eventuele bonfoto bewaard.');
    },actions,'mw-button primary');
    M.button('Terug',()=>M.open('expenses'),actions);
    if(record){
      M.button('Afdrukken / PDF',async()=>M.print('MulderNav bon','<h2>'+M.escape(vendor.value)+'</h2><p>'+M.escape(date.value)+' · '+M.escape(categories[category.value])+' · '+M.escape(kind.value)+'</p><p>Bedrag: '+M.escape(M.money((C.moneyCents(amount.value)||0)/100))+'</p><p>'+M.escape(note.value)+'</p>'+((await photo.get())?'<img alt="Bonfoto" src="'+M.escape(await photo.get())+'">':'')),actions);
      M.button('Uitgave verwijderen',async()=>{await M.request('expense-delete',{id:record.id});await M.open('expenses');M.notice('Uitgave verwijderd.');},actions,'mw-text-button danger');
    }
  };
})();
