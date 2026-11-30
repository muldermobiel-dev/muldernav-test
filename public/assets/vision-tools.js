/* Local camera tools. Recognition candidates never change navigation limits. */
(() => {
  'use strict';
  function findRedRings({data,width,height}) {
    if(!data||width<10||height<10||width*height>1000000)return [];
    const mask=new Uint8Array(width*height),seen=new Uint8Array(width*height),queue=new Int32Array(width*height),rings=[];
    for(let i=0;i<mask.length;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2];mask[i]=r>110&&r>g*1.5&&r>b*1.3&&r-Math.min(g,b)>70?1:0;}
    for(let start=0;start<mask.length;start++){
      if(!mask[start]||seen[start])continue;let head=0,tail=1,count=0,minX=width,minY=height,maxX=0,maxY=0;queue[0]=start;seen[start]=1;
      while(head<tail){const p=queue[head++],x=p%width,y=Math.floor(p/width);count++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);for(const n of [x>0?p-1:-1,x<width-1?p+1:-1,y>0?p-width:-1,y<height-1?p+width:-1])if(n>=0&&mask[n]&&!seen[n]){seen[n]=1;queue[tail++]=n;}}
      const w=maxX-minX+1,h=maxY-minY+1,ratio=w/h,fill=count/(w*h);if(w<22||h<22||ratio<.75||ratio>1.3||fill<.06||fill>.62)continue;
      let white=0,total=0;for(let y=Math.round(minY+h*.25);y<minY+h*.75;y++)for(let x=Math.round(minX+w*.25);x<minX+w*.75;x++){const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];total++;if(Math.min(r,g,b)>120&&Math.max(r,g,b)-Math.min(r,g,b)<70)white++;}
      if(white/(total||1)<.3)continue;rings.push({x:minX,y:minY,width:w,height:h,score:white/(total||1)*Math.min(w,h)});
    }
    return rings.sort((a,b)=>b.score-a.score).slice(0,3);
  }
  function speedCandidate(text,confidence){const value=Number(String(text).replace(/\s/g,''));return /^\d{1,3}$/.test(String(text).replace(/\s/g,''))&&[5,10,15,20,25,30,40,45,50,60,70,80,90,100,110,120,130].includes(value)&&Number(confidence)>=60?{value,confidence:Number(confidence)}:null;}
  if(typeof module!=='undefined'&&module.exports)module.exports={findRedRings,speedCandidate};
  if(typeof document==='undefined')return;
  const M=window.MulderMobility;
  const clipsDB=new Promise((resolve,reject)=>{const req=indexedDB.open('muldernav-camera',1);req.onupgradeneeded=()=>req.result.createObjectStore('clips',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  clipsDB.catch(()=>{});
  async function allClips(){const db=await clipsDB;return new Promise((resolve,reject)=>{const req=db.transaction('clips').objectStore('clips').getAll();req.onsuccess=()=>resolve(req.result.sort((a,b)=>b.createdAt-a.createdAt));req.onerror=()=>reject(req.error);});}
  async function saveClip(clip){const db=await clipsDB;return new Promise((resolve,reject)=>{const tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(clip);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Opname niet opgeslagen.'));});}
  const toolbar=document.createElement('div');toolbar.id='visionTools';toolbar.innerHTML='<div class="vision-tool-heading"><span>VISION LAB</span><small>Stilstaand of als passagier testen</small></div><div class="vision-tool-actions"><button id="visionRecord">Start opname</button><button id="visionScan">Scan snelheidsbord</button><button id="visionClips">Mijn opnames</button></div><p id="visionToolStatus">Beelden blijven op dit apparaat. Experimentele bordscan is geen rijhulp.</p>';e('visionLive').append(toolbar);
  const status=text=>e('visionToolStatus').textContent=text;
  let recorder=null,started=0,chunks=[],recordTimer=null,stopping=false,ocrWorker=null,scanBusy=false;
  function stopRecording(){if(recorder?.state==='recording'){stopping=true;recorder.stop();}clearTimeout(recordTimer);}
  e('visionRecord').onclick=async()=>{
    if(recorder?.state==='recording'){stopRecording();return;}
    try{const access=await api('vision-status');if(!access.active)throw Error('Geen actieve Vision Pro-toegang.');if(!visionStream||!window.MediaRecorder)throw Error('Video-opname wordt op dit apparaat niet ondersteund.');const old=await allClips();if(old.length>=5)throw Error('Je hebt vijf opnames. Verwijder eerst een oude opname.');
      const mime=['video/webm;codecs=vp8','video/webm','video/mp4'].find(type=>MediaRecorder.isTypeSupported(type));if(!mime)throw Error('Geen ondersteund videoformaat gevonden.');
      chunks=[];started=Date.now();stopping=false;recorder=new MediaRecorder(visionStream,{mimeType:mime,videoBitsPerSecond:1500000});
      recorder.ondataavailable=ev=>{if(ev.data.size)chunks.push(ev.data);if(chunks.reduce((n,c)=>n+c.size,0)>30000000)stopRecording();};
      recorder.onerror=()=>{status('De opname is onderbroken. Probeer het opnieuw.');stopRecording();};
      recorder.onstop=async()=>{clearTimeout(recordTimer);e('visionRecord').textContent='Start opname';e('visionRecord').classList.remove('recording');const blob=new Blob(chunks,{type:mime});chunks=[];if(!blob.size){status('Geen video opgenomen.');return;}try{await saveClip({id:crypto.randomUUID(),createdAt:started,duration:Date.now()-started,mime,blob});status('Opname bewaard bij Mijn opnames op dit apparaat.');}catch{status('Opslaan is mislukt. Controleer de vrije opslagruimte.');}finally{stopping=false;recorder=null;}};
      recorder.start(1000);recordTimer=setTimeout(stopRecording,120000);e('visionRecord').textContent='Stop opname';e('visionRecord').classList.add('recording');status('Opname loopt · maximaal twee minuten · alleen video, zonder geluid.');
    }catch(err){status(err.message);}
  };
  e('visionClips').onclick=()=>{stopRecording();stopVision();M.open('recordings');};
  const clipButton=document.createElement('button');clipButton.id='visionSavedClips';clipButton.textContent='Mijn video-opnames';clipButton.onclick=()=>{e('visionDialog').close();M.open('recordings');};e('visionClose').before(clipButton);
  e('visionStop').addEventListener('click',stopRecording);
  new MutationObserver(()=>{if(e('visionLive').hidden)stopRecording();}).observe(e('visionLive'),{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRecording();});
  M.renderers.recordings=async(seq)=>{
    M.title('Jouw opnames. Alleen hier.','Video’s staan lokaal op dit apparaat. Ze worden niet naar andere gebruikers of een server verstuurd.');const clips=await allClips();if(seq!==M.sequence)return;if(!clips.length)M.empty(M.content,'Nog geen opnames','Start de camera via Vision Pro en neem maximaal twee minuten video op.','vision');for(const clip of clips){const c=M.card(M.content,M.date(clip.createdAt)+' · '+M.time(clip.createdAt),Math.round(clip.duration/1000)+' seconden · '+(clip.blob.size/1048576).toFixed(1)+' MB'),a=M.actions(c);M.button('Afspelen',()=>{let video=c.querySelector('video');if(!video){video=M.node('video','mw-clip-video',undefined,c);video.controls=true;video.playsInline=true;const url=URL.createObjectURL(clip.blob);video.src=url;video.onemptied=()=>URL.revokeObjectURL(url);}video.play().catch(()=>{});},a);M.button('Download video',()=>{const url=URL.createObjectURL(clip.blob),link=document.createElement('a');link.href=url;link.download='MulderNav-'+new Date(clip.createdAt).toISOString().slice(0,19).replace(/:/g,'-')+(clip.mime.includes('mp4')?'.mp4':'.webm');link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);},a);M.button('Verwijderen',async()=>{const db=await clipsDB;await new Promise((resolve,reject)=>{const tx=db.transaction('clips','readwrite');tx.objectStore('clips').delete(clip.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});c.remove();},a,'mw-text-button danger');}M.node('p','mw-fine','Downloaden is afhankelijk van de browser. Bewaar belangrijke opnames buiten de app voordat je appgegevens wist.',M.content);
  };
  async function loadOCR(){if(ocrWorker)return ocrWorker;if(!window.Tesseract)await asset('script',{src:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js'});ocrWorker=await Tesseract.createWorker('eng',1,{logger:message=>{if(message.status==='loading language traineddata'||message.status==='initializing api')status('Bordscanner wordt klaargezet. Dit kan de eerste keer wat langer duren.');}});await ocrWorker.setParameters({tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'6'});return ocrWorker;}
  e('visionScan').onclick=async()=>{
    if(scanBusy)return;scanBusy=true;e('visionScan').disabled=true;
    try{const access=await api('vision-status');if(!access.active)throw Error('Geen actieve Vision Pro-toegang.');const video=e('visionVideo');if(!video.videoWidth)throw Error('Open eerst de live camera.');status('Beeld wordt lokaal onderzocht op een rood rond bord…');const capture=document.createElement('canvas');capture.width=480;capture.height=Math.round(480*video.videoHeight/video.videoWidth);const context=capture.getContext('2d',{willReadFrequently:true});context.drawImage(video,0,0,capture.width,capture.height);const rings=findRedRings(context.getImageData(0,0,capture.width,capture.height));if(!rings.length)throw Error('Geen duidelijk rood rond bord gevonden. Test met een stilstaand, goed zichtbaar snelheidsbord.');const r=rings[0],crop=document.createElement('canvas');crop.width=240;crop.height=240;const c=crop.getContext('2d');c.fillStyle='white';c.fillRect(0,0,240,240);c.drawImage(capture,r.x+r.width*.18,r.y+r.height*.18,r.width*.64,r.height*.64,0,0,240,240);const worker=await loadOCR(),result=await worker.recognize(crop),candidate=speedCandidate(result.data.text,result.data.confidence);if(!candidate)throw Error('Het getal is niet duidelijk genoeg. De kaartlimiet wordt niet aangepast.');status('Mogelijk bord: '+candidate.value+' km/u · experimentele herkenning. Controleer zelf het bord; dit resultaat wordt niet als snelheidslimiet gebruikt.');
    }catch(err){status(err.message||'De bordscanner is tijdelijk niet beschikbaar.');}finally{scanBusy=false;e('visionScan').disabled=false;}
  };
  window.dispatchEvent(new Event('muldernav:ready'));
})();
