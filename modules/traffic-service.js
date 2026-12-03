'use strict';
const {gunzipSync}=require('node:zlib');
const {XMLParser}=require('fast-xml-parser');
const FEED='https://opendata.ndw.nu/actueel_beeld.xml.gz';
const MAX_AGE=10*60000;
const array=value=>value===undefined?[]:Array.isArray(value)?value:[value];
function descendants(value,key,out=[]){
  if(!value||typeof value!=='object')return out;
  if(Object.hasOwn(value,key))out.push(...array(value[key]));
  for(const [name,child] of Object.entries(value))if(name!==key&&!name.startsWith('@_'))for(const item of array(child))if(item&&typeof item==='object')descendants(item,key,out);
  return out;
}
const scalar=value=>typeof value==='object'?String(value?.['#text']??''):String(value??'');
const first=(value,key)=>scalar(descendants(value,key)[0]);
const stamp=value=>{const time=Date.parse(value);return Number.isFinite(time)?time:null;};
function geometry(record){
  const lines=descendants(record,'gmlLineString');
  for(const line of lines){
    const values=first(line,'posList').trim().split(/\s+/).map(Number),points=[];
    if(values.length<4||values.length%2)continue;
    for(let i=0;i<values.length;i+=2){const lat=values[i],lon=values[i+1];if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;points.push([lon,lat]);}
    const stride=Math.max(1,Math.ceil(points.length/240)),coords=points.filter((p,i)=>i%stride===0);if(coords.at(-1)!==points.at(-1))coords.push(points.at(-1));
    return {type:'LineString',coordinates:coords};
  }
  const lat=Number(first(record,'latitude')),lon=Number(first(record,'longitude'));
  if(first(record,'latitude')&&first(record,'longitude')&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)return {type:'Point',coordinates:[lon,lat]};
  return null;
}
function parseTraffic(xml,now=Date.now()){
  if(Buffer.byteLength(xml)>12*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Ongeldig verkeersbestand.');
  const parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,processEntities:false,ignoreDeclaration:true});
  const root=parser.parse(xml),publishedAt=stamp(first(root,'publicationTime'));
  if(!publishedAt||publishedAt>now+5*60000)throw Error('Geen geldige publicatietijd in verkeersbestand.');
  const items=[],seen=new Set();
  for(const record of descendants(root,'situationRecord').slice(0,6000)){
    const id=scalar(record['@_id']),recordType=scalar(record['@_type']).split(':').at(-1);
    if(!id||seen.has(id))continue;seen.add(id);
    const start=stamp(first(record,'overallStartTime')),end=stamp(first(record,'overallEndTime'));
    if(first(record,'validityStatus')==='suspended'||start&&start>now||end&&end<=now)continue;
    const periods=descendants(record,'validPeriod');
    if(periods.length&&periods.every(p=>first(p,'startOfPeriod')&&first(p,'endOfPeriod'))&&!periods.some(p=>(stamp(first(p,'startOfPeriod'))||0)<=now&&(stamp(first(p,'endOfPeriod'))||0)>now))continue;
    const shape=geometry(record);if(!shape)continue;
    const management=first(record,'roadOrCarriagewayOrLaneManagementType');
    const type=recordType==='AbnormalTraffic'?'traffic':recordType==='Accident'?'accident':recordType==='RoadOrCarriagewayOrLaneManagement'?(/^(roadClosed|carriagewayClosures|roadBlocked)$/.test(management)?'closure':'roadworks'):['VehicleObstruction','GeneralObstruction'].includes(recordType)?'hazard':null;
    if(!type)continue;
    const labels={traffic:'File',accident:'Ongeval',closure:'Weg afgesloten',roadworks:'Werkzaamheden',hazard:'Hinder op de weg'};
    const comments=descendants(record,'generalPublicComment').flatMap(c=>descendants(c,'value')).filter(v=>!v?.['@_lang']||v['@_lang']==='nl').map(scalar).filter(Boolean);
    const points=shape.type==='Point'?[shape.coordinates]:shape.coordinates;
    items.push({id:'ndw:'+id,type,source:'NDW',title:labels[type],note:comments.join(' · ').slice(0,800),geometry:shape,coords:points[Math.floor(points.length/2)],updatedAt:stamp(first(record,'situationRecordVersionTime'))||publishedAt,start,end,queueMeters:Math.max(0,Number(first(record,'queueLength'))||0),delaySeconds:Math.max(0,Math.min(7200,Number(first(record,'delayTimeValue'))||0))});
  }
  return {source:'NDW',sourceUrl:'https://opendata.ndw.nu/',publishedAt,fetchedAt:now,stale:now-publishedAt>MAX_AGE,items};
}
function createTrafficService({fetchImpl=(...args)=>fetch(...args),now=()=>Date.now()}={}){
  let cached=null,pending=null,retryAfter=0,lastError=null;
  async function snapshot(){
    if(cached&&now()-cached.fetchedAt<60000)return {...cached,stale:now()-cached.publishedAt>MAX_AGE};
    if(pending)return pending;
    if(now()<retryAfter)return cached?{...cached,stale:true,error:lastError}:{source:'NDW',publishedAt:null,stale:true,items:[],error:lastError};
    pending=(async()=>{
      try{
        const response=await fetchImpl(FEED,{headers:{'User-Agent':'MulderNav/0.77','Cache-Control':'no-cache'},signal:AbortSignal.timeout(14000)});
        if(!response.ok)throw Error('NDW reageert tijdelijk niet.');
        const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>2*1024*1024)throw Error('Verkeersbestand te groot.');chunks.push(chunk);}
        let bytes=Buffer.concat(chunks);if(bytes[0]===0x1f&&bytes[1]===0x8b)bytes=gunzipSync(bytes,{maxOutputLength:12*1024*1024});
        cached=parseTraffic(bytes.toString('utf8'),now());lastError=null;return cached;
      }catch(error){lastError='Actuele verkeersgegevens tijdelijk niet bereikbaar.';retryAfter=now()+30000;return cached?{...cached,stale:true,error:lastError}:{source:'NDW',publishedAt:null,stale:true,items:[],error:lastError};}
      finally{pending=null;}
    })();return pending;
  }
  return {snapshot};
}
function routeTraffic(route,traffic){
  if(!traffic||traffic.stale)return {available:false,delaySeconds:0,incidents:[],publishedAt:traffic?.publishedAt||null};
  const coords=route.geometry?.coordinates||[],incidents=[];
  if(coords.length<2)return {available:true,delaySeconds:0,incidents:[],publishedAt:traffic.publishedAt};
  // Match a reported queue against the route's direction as well as proximity.
  for(const item of traffic.items){
    if(item.type!=='traffic'||item.geometry.type!=='LineString'||!item.delaySeconds)continue;
    const line=item.geometry.coordinates;let matched=0,samples=0,routeIndex=Infinity;
    for(let n=0;n<line.length-1;n+=Math.max(1,Math.floor(line.length/10))){
      const point=line[n],next=line[Math.min(n+1,line.length-1)],k=Math.cos(point[1]*Math.PI/180);samples++;
      for(let j=1;j<coords.length;j++){
        const a=coords[j-1],b=coords[j],x=(b[0]-a[0])*k,y=b[1]-a[1],px=(point[0]-a[0])*k,py=point[1]-a[1],length=x*x+y*y;
        const t=Math.max(0,Math.min(1,(px*x+py*y)/(length||1))),near=Math.hypot(px-t*x,py-t*y)*111000;
        const dx=(next[0]-point[0])*k,dy=next[1]-point[1],alignment=(x*dx+y*dy)/(Math.hypot(x,y)*Math.hypot(dx,dy)||1);
        if(near<45&&alignment>.5){matched++;routeIndex=Math.min(routeIndex,j);break;}
      }
    }
    // A clipped remaining route may start inside the final part of a queue.
    // Allow a partial overlap only when its start is closely on the queue and
    // both geometries agree on direction; a nearby crossing is insufficient.
    let startsInside=false;
    if(matched&&matched/samples<.5){
      const p=coords[0],q=coords[1],k=Math.cos(p[1]*Math.PI/180),rx=(q[0]-p[0])*k,ry=q[1]-p[1];
      for(let j=1;j<line.length;j++){const a=line[j-1],b=line[j],x=(b[0]-a[0])*k,y=b[1]-a[1],px=(p[0]-a[0])*k,py=p[1]-a[1],t=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y||1)));if(Math.hypot(px-t*x,py-t*y)*111000<15&&(x*rx+y*ry)/(Math.hypot(x,y)*Math.hypot(rx,ry)||1)>.8){startsInside=true;break;}}
    }
    if(samples&&(matched/samples>=.5||startsInside))incidents.push({id:item.id,type:item.type,delaySeconds:Math.round(item.delaySeconds*matched/samples),queueMeters:item.queueMeters,coords:coords[routeIndex]});
  }
  return {available:true,publishedAt:traffic.publishedAt,delaySeconds:Math.min(10800,incidents.reduce((n,x)=>n+x.delaySeconds,0)),incidents,estimated:true};
}
module.exports={parseTraffic,createTrafficService,routeTraffic,geometry};
