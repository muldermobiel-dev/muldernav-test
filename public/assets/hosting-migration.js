/* Owner-initiated download for the independent PHP/MySQL installation. */
(() => {
  'use strict';
  const M=window.MulderMobility,original=M.renderers.settings;
  M.renderers.settings=async function(...args){
    await original(...args);
    if(identity?.role!=='admin')return;
    const card=M.card(M.content,'Verhuizen naar je eigen hosting','Download je accounts, voertuigen, ritten, bonnen en bedrijfsgegevens voor de PHP/MySQL-installatie op nav.eetbijmulders.nl.');
    M.node('p','mw-fine','De verhuiskopie bevat privégegevens en wachtwoordhashes. Bewaar dit bestand privé en upload het alleen via jouw beveiligde installatiepagina. Nieuwe aanmeldingen zijn na de verhuizing nodig.',card);
    const password=M.field(card,'Bevestig je beheerderswachtwoord','password','',{autocomplete:'current-password'});
    M.button('Download complete verhuiskopie',async()=>{
      const response=await fetch('/api/migration-export',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:password.value,target:'https://nav.eetbijmulders.nl'}),signal:AbortSignal.timeout(30000)});
      const data=await response.json();if(!response.ok)throw Error(data.error||'De verhuiskopie kon niet worden gemaakt.');
      await M.exportText('MulderNav-verhuiskopie-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(data),'application/json');password.value='';M.notice('Verhuiskopie gedownload. Importeer deze bij de eerste installatie op je eigen hosting.');
    },card,'mw-button primary');
  };
})();
