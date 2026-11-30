/* User-requested Android exports and printing. No files are sent over the network. */
(() => {
  'use strict';
  const M=window.MulderMobility,bridge=window.MulderNavDevice;
  M.exportBlob=async(name,blob)=>{
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  if(!bridge)return;
  const requests=new Map();let sequence=0,exporting=false;
  bridge.onmessage=event=>{let reply;try{reply=JSON.parse(event.data);}catch{return;}const pending=requests.get(reply.id);if(!pending)return;requests.delete(reply.id);clearTimeout(pending.timer);if(reply.ok)pending.resolve(reply.data||{});else pending.reject(Error(reply.error||'Deze app-functie is niet beschikbaar.'));};
  const rpc=(action,args={},timeout=15000)=>new Promise((resolve,reject)=>{
    const id='device-'+(++sequence),timer=timeout?setTimeout(()=>{requests.delete(id);reject(Error('De app reageert niet. Probeer het opnieuw.'));},timeout):null;
    requests.set(id,{resolve,reject,timer});bridge.postMessage(JSON.stringify({id,action,...args}));
  });
  rpc('capabilities').then(value=>{M.nativeDevice=value;document.dispatchEvent(new CustomEvent('muldernav:device-ready',{detail:value}));}).catch(()=>{});
  const base64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Het bestand kon niet worden gelezen.'));reader.readAsDataURL(blob);});
  M.exportBlob=async(name,blob)=>{
    if(exporting)throw Error('Rond het opslaan van het vorige bestand eerst af.');
    if(!blob.size||blob.size>40*1024*1024)throw Error('De app kan bestanden tot 40 MB opslaan.');
    exporting=true;let key;
    try{
      const start=await rpc('export-begin',{name,mime:(blob.type||'text/plain').split(';')[0],size:blob.size});key=start.key;
      const size=256*1024;for(let offset=0,part=0;offset<blob.size;offset+=size,part++)await rpc('export-part',{key,part,base64:await base64(blob.slice(offset,offset+size))});
      await rpc('export-finish',{key},0);if(M.dialog.open)M.notice('Bestand opgeslagen.');else navNotice('Bestand opgeslagen.');
    }catch(error){if(key)rpc('export-cancel').catch(()=>{});throw error;}finally{exporting=false;}
  };
  M.exportText=(name,text,mime='text/csv;charset=utf-8')=>M.exportBlob(name,new Blob([text],{type:mime}));
  M.print=(title,content)=>{
    const html='<!doctype html><html lang="nl"><head><meta charset="utf-8"><style>body{font:12px sans-serif;color:#142435;padding:20px}h1{font-size:23px}table{border-collapse:collapse;width:100%;font-size:9px}td,th{border-bottom:1px solid #ccd5dc;text-align:left;padding:6px;overflow-wrap:anywhere}dt{font-weight:bold;margin-top:12px}dd{margin:4px 0 10px}img{max-width:100%}tr{break-inside:avoid}</style></head><body><h1>'+M.escape(title)+'</h1>'+content+'</body></html>';
    return rpc('print',{title,html});
  };
})();
